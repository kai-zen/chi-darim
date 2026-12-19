import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET } from "../src/app/api/plan/route";
import { PUT, PATCH } from "../src/app/api/plan/[date]/[slot]/route";
import { connect, database } from "../src/lib/server/db";
import { createProposal } from "../src/lib/server/proposals";
import { nextMeal } from "../src/lib/server/home";
import { addDays, familyDate, jalali, weekOf } from "../src/lib/shared/date";

test("family midnight crosses Friday into Saturday and Nowruz", () => {
  const before = new Date("2026-03-20T20:29:59.999Z");
  const after = new Date("2026-03-20T20:30:00Z");
  assert.equal(familyDate(before, "Asia/Tehran"), "2026-03-20");
  assert.equal(familyDate(after, "Asia/Tehran"), "2026-03-21");
  assert.equal(familyDate(after, "America/Los_Angeles"), "2026-03-20");
  assert.equal(weekOf("2026-03-20")[6], "2026-03-20");
  assert.equal(weekOf("2026-03-21")[0], "2026-03-21");
  assert.equal(jalali("2026-03-21"), "۱ فروردین ۱۴۰۵");
  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addDays("2026-01-01", -1), "2025-12-31");
  assert.deepEqual(weekOf("2026-01-01"), [
    "2025-12-27", "2025-12-28", "2025-12-29", "2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02",
  ]);
});

const url = "http://localhost/api/plan";
const day = "2026-03-21";

test("home advances after meal cutoffs and skips finished or cancelled meals", () => {
  const lunch = { date: day, slot: "lunch" };
  const dinner = { date: day, slot: "dinner" };
  const tomorrow = { date: addDays(day, 1), slot: "lunch" };
  assert.deepEqual(nextMeal(day, "14:59", []), lunch);
  assert.deepEqual(nextMeal(day, "15:00", []), dinner);
  assert.deepEqual(nextMeal(day, "21:59", []), dinner);
  assert.deepEqual(nextMeal(day, "22:00", []), tomorrow);
  const eaten = { mealDate: day, mealSlot: "lunch", state: "eaten", proposedTime: null } as const;
  assert.deepEqual(nextMeal(day, "13:00", [eaten]), dinner);
  assert.deepEqual(nextMeal(day, "13:00", [eaten,
    { ...eaten, mealSlot: "dinner", state: "cancelled" },
  ]), tomorrow);
  assert.deepEqual(nextMeal(day, "15:30", [
    { ...eaten, state: "planned", proposedTime: "16:00" },
  ]), lunch);
});

function read(query = "") {
  return GET(new Request(url + query));
}
async function write(handler: typeof PUT, actor: number, body: unknown, status = 200, date = day, slot = "lunch") {
  const response = await handler(new Request(url + "/" + date + "/" + slot, {
    method: handler === PUT ? "PUT" : "PATCH",
    headers: { "X-Actor-Id": String(actor) }, body: JSON.stringify(body),
  }), { params: Promise.resolve({ date, slot }) });
  const result = await response.json();
  assert.equal(response.status, status, JSON.stringify(result));
  return result.data;
}

test("weekly routes and meal_plan integrity", async t => {
  const dir = mkdtempSync(join(tmpdir(), "plan-"));
  process.env.DATABASE_PATH = join(dir, "test.sqlite");
  process.env.FAMILY_TIME_ZONE = "Asia/Tehran";
  execFileSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/migrate.ts"]);
  const db = database();
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });
  const first = createProposal(1, { kind: "home", title: "کوکو" });
  const second = createProposal(2, { kind: "delivery", title: "پیتزا" });
  const dated = createProposal(3, { kind: "out", title: "کافه", proposedDate: day, proposedSlot: "dinner" });
  const original = { proposalId: first.id };
  const replace = { proposalId: second.id, replaceExistingPlan: true };
  const events = () => db.prepare("SELECT count(*) FROM messages WHERE target_type='plan'").pluck().get();

  await t.test("range limits, real dates, actors and proposal compatibility", async () => {
    assert.equal(read("?from=2026-01-01&to=2026-01-31").status, 200);
    for (const q of ["?from=2026-01-01&to=2026-02-01", "?from=2026-03-01&to=2026-02-28",
      "?from=2026-02-29&to=2026-03-01", "?to=2026-01-01"]) assert.equal(read(q).status, 400);
    await write(PUT, 5, original, 400);
    await write(PUT, 1, { ...original, createdBy: 2 }, 400);
    await write(PUT, 1, original, 400, "2026-02-29");
    await write(PUT, 1, original, 400, day, "breakfast");
    await write(PUT, 1, { proposalId: 999 }, 404);
    await write(PUT, 1, { proposalId: dated.id }, 400);
    await write(PUT, 1, { proposalId: dated.id }, 400, "2026-03-22", "dinner");
    await write(PATCH, 1, { state: "eaten" }, 404);
    assert.equal(events(), 0);
  });

  await t.test("one row per slot, confirmation, no-op and creator preserved", async () => {
    const saved = await write(PUT, 1, original, 201);
    assert.deepEqual(await write(PUT, 2, original), saved);
    await write(PUT, 2, { proposalId: second.id }, 409);
    assert.equal(events(), 1);
    const changed = await write(PUT, 3, replace);
    assert.equal(changed.id, saved.id);
    assert.equal(changed.createdAt, saved.createdAt);
    assert.equal(changed.createdBy, 1);
    assert.equal(changed.updatedBy, 3);
    assert.equal(changed.updaterName, "علی");
    assert.equal(changed.title, second.title);
    await write(PUT, 4, { proposalId: dated.id }, 201, day, "dinner");
    assert.equal(db.prepare("SELECT count(*) FROM meal_plan").pluck().get(), 2);
    assert.equal(events(), 3);
  });

  await t.test("cancel, restore and eaten protections including no-op retries", async () => {
    const cancelled = await write(PATCH, 4, { state: "cancelled" });
    await write(PATCH, 1, { state: "eaten" }, 409);
    await write(PUT, 1, { proposalId: second.id }, 409);
    assert.deepEqual(await write(PATCH, 2, { state: "cancelled" }), cancelled);
    assert.equal(events(), 4);
    assert.equal((await read("?from=" + day + "&to=" + day).json()).data[0].state, "cancelled");
    assert.equal((await write(PUT, 3, replace)).state, "planned");
    const eaten = await write(PATCH, 2, { state: "eaten" });
    await write(PATCH, 1, { state: "cancelled" }, 409);
    await write(PUT, 4, { ...original, replaceExistingPlan: true }, 409);
    assert.deepEqual(await write(PUT, 4, replace), eaten);
    const meals = await read("?from=" + day + "&to=" + day).json();
    assert.equal(meals.data[0].state, "eaten");
    assert.equal(meals.data[1].mealSlot, "dinner");
    await write(PATCH, 4, { state: "planned" });
    await write(PUT, 4, { ...original, replaceExistingPlan: true });
    const action = db.prepare("SELECT body FROM messages WHERE event_type='plan.state_changed' AND user_id=2").pluck().get();
    assert.match(String(action), /مامان.*پیتزا.*خورده شد/);
    await write(PATCH, 3, { state: "cancelled" }, 200, day, "dinner");
    const restored = await write(PATCH, 4, { state: "planned" }, 200, day, "dinner");
    assert.equal(restored.state, "planned");
  });

  await t.test("default week obeys configured timezone at midnight", async t => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-03-20T20:30Z") });
    const response = read();
    assert.equal(response.headers.get("X-Family-Date"), day);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal((await response.json()).data.length, 2);
    process.env.FAMILY_TIME_ZONE = "America/Los_Angeles";
    assert.equal((await read().json()).data.length, 0);
    delete process.env.FAMILY_TIME_ZONE;
    assert.equal(read().status, 500);
    process.env.FAMILY_TIME_ZONE = "Asia/Tehran";
  });

  await t.test("open slot conflict, inactive reference and activity rollback", async () => {
    const before = events();
    db.prepare("INSERT INTO polls(meal_date,meal_slot,created_by) VALUES (?,'lunch',1)").run(day);
    await write(PUT, 2, replace, 409);
    db.prepare("UPDATE proposals SET state='withdrawn' WHERE id=?").run(second.id);
    await write(PUT, 1, replace, 409, "2026-03-22");
    db.exec("CREATE TRIGGER fail_plan BEFORE INSERT ON messages BEGIN SELECT RAISE(ABORT, 'forced'); END");
    await write(PATCH, 2, { state: "eaten" }, 500);
    await write(PUT, 1, original, 500, "2026-03-22");
    assert.equal(events(), before);
  });

  db.close();
  const reopened = connect();
  try {
    assert.equal(reopened.prepare("SELECT count(*) FROM meal_plan").pluck().get(), 2);
    assert.deepEqual(reopened.prepare("SELECT proposal_id,state,created_by,updated_by FROM meal_plan WHERE meal_slot='lunch'").get(),
      { proposal_id: first.id, state: "planned", created_by: 1, updated_by: 4 });
    assert.equal(reopened.prepare("SELECT count(*) FROM messages WHERE target_type='plan'").pluck().get(), 10);
  } finally { reopened.close(); }
});
