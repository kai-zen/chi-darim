import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, database } from "../src/lib/server/db";
import * as food from "../src/app/api/foods/route";
import * as restaurant from "../src/app/api/restaurants/route";
import * as proposal from "../src/app/api/proposals/route";
import { PATCH as editFood } from "../src/app/api/foods/[id]/route";
import { PATCH as editRestaurant } from "../src/app/api/restaurants/[id]/route";
import { PATCH as change } from "../src/app/api/proposals/[id]/route";

const url = "http://localhost/api/";
function write(actor: number, body: unknown, method = "POST") {
  return new Request(url, { method, headers: { "X-Actor-Id": String(actor) }, body: JSON.stringify(body) });
}
async function result(response: Response | Promise<Response>, status = 201) {
  const resolved = await response;
  const json = await resolved.json();
  assert.equal(resolved.status, status, JSON.stringify(json));
  return json;
}
function patch(handler: typeof change, actor: number, id: number, input: unknown, status = 200) {
  return result(handler(write(actor, input, "PATCH"), { params: Promise.resolve({ id: String(id) }) }), status);
}
function list(route: typeof food, query = "", status = 200) {
  const response = route.GET(new Request(url + "?" + query));
  assert.equal(response.headers.get("cache-control"), "no-store");
  return result(response, status);
}

test("meal routes on a migrated temporary file", async t => {
  const dir = mkdtempSync(join(tmpdir(), "meals-"));
  process.env.DATABASE_PATH = join(dir, "test.sqlite");
  execFileSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/migrate.ts"]);
  const db = database();
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });
  const count = () => db.prepare("SELECT count(*) FROM messages").pluck().get();
  const post = (body: unknown, status = 201) => result(proposal.POST(write(2, body)), status);

  await t.test("strict actor, field, URL and pagination validation", async () => {
    await result(food.POST(write(0, { name: "test" })), 400);
    for (const payload of [{ name: " " }, { name: "a", createdBy: 1 }, { name: "a", imagePath: "../x" }]) {
      await result(food.POST(write(1, payload)), 400);
    }
    await result(restaurant.POST(write(1, { name: "a", locationUrl: "javascript:alert(1)" })), 400);
    await list(food, "limit=101", 400);
    assert.equal(count(), 0);
  });

  await t.test("normalized search and duplicates, original author and immutable title survive edits and archive", async () => {
    const { data: item } = await result(food.POST(write(1, { name: "  كوكو سيب  " })));
    assert.equal(item.name, "كوكو سيب");
    assert.equal((await list(food, "q=کوکو سیب")).data.length, 1);
    await result(food.POST(write(3, { name: "کوکو سیب" })), 409);
    const { data: idea } = await post({ kind: "home", title: item.name, foodId: item.id });
    assert.equal(idea.createdBy, 2);
    const edited = await patch(editFood, 4, item.id, { name: "کوکو" });
    assert.equal(edited.data.createdBy, 1);
    await patch(editFood, 3, item.id, { archived: true });
    await patch(editFood, 3, item.id, { archived: true });
    assert.equal(count(), 4);
    assert.equal((await list(food)).data.length, 0);
    assert.equal((await list(food, "includeArchived=true")).data[0].archived, true);
    assert.equal((await list(proposal)).data[0].title, item.name);
    await post({ kind: "home", title: "x", foodId: item.id }, 409);
    const events = db.prepare("SELECT user_id,event_type,body FROM messages ORDER BY id").all() as
      { user_id: number; event_type: string; body: string }[];
    assert.deepEqual(events.map(e => e.user_id), [1,2,4,3]);
    assert.equal(events[1].event_type, "proposal.created");
    assert.ok(events[1].body.includes("مامان") && events[1].body.includes(item.name));
  });

  await t.test("incompatible references, dates, slots, times and actor spoofing rejected", async () => {
    const before = count();
    for (const invalid of [
      { restaurantId: 1 }, { kind: "out", foodId: 1 }, { kind: "delivery", foodId: 1 },
      { proposedDate: "2025-02-29", proposedSlot: "lunch" }, { proposedSlot: "dinner" },
      { proposedDate: "2026-02-28" }, { proposedTime: "14:00" }, { createdBy: 4 },
      { proposedDate: "2026-01-01", proposedSlot: "dinner", proposedTime: "24:00" },
    ]) await post({ kind: "home", title: "test", ...invalid }, 400);
    await post({ kind: "home", foodId: 999, title: "x" }, 404);
    await post({ kind: "out", restaurantId: 999, title: "x" }, 404);
    assert.equal(count(), before);
  });

  await t.test("restaurant attribution, delivery, free text, cursor, withdrawal and archive", async () => {
    await result(restaurant.POST(write(3, { name: "کافه", locationUrl: "https://example.org" })));
    const edited = await patch(editRestaurant, 1, 1, { description: "عالی" });
    assert.equal(edited.data.createdBy, 3);
    assert.equal((await list(restaurant, "q=كافه")).data.length, 1);
    await post({ kind: "out", title: "کافه", restaurantId: 1, proposedDate: "2028-02-29", proposedSlot: "dinner", proposedTime: "20:30" });
    await post({ kind: "delivery", title: "پیتزا", restaurantId: 1 });
    await patch(editRestaurant, 4, 1, { archived: true });
    await post({ kind: "out", title: "x", restaurantId: 1 }, 409);
    await post({ kind: "delivery", title: "کباب" });
    const first = await list(proposal, "kind=delivery&limit=1");
    assert.equal(first.page.hasMore, true);
    const next = await list(proposal, "kind=delivery&limit=1&beforeId=" + first.page.nextCursor);
    assert.equal(next.data[0].title, "پیتزا");
    const id = first.data[0].id;
    const updated = await patch(change, 4, id, { state: "withdrawn" });
    assert.equal(updated.data.createdBy, 2);
    await patch(change, 3, id, { state: "archived" }, 409);
    await patch(change, 1, next.data[0].id, { state: "archived" });
    assert.equal((await list(proposal, "kind=delivery")).data.length, 0);
    assert.equal((await list(proposal, "state=archived")).data.length, 1);
  });

  await t.test("forced activity failure rolls back creates, updates and state transitions", async () => {
    const before = count();
    db.exec("CREATE TRIGGER fail_event BEFORE INSERT ON messages BEGIN SELECT RAISE(ABORT, 'forced'); END");
    await result(food.POST(write(1, { name: "roll back" })), 500);
    await patch(editRestaurant, 1, 1, { name: "roll back" }, 500);
    await post({ kind: "home", title: "roll back" }, 500);
    await patch(change, 4, 1, { state: "withdrawn" }, 500);
    assert.equal((await list(food)).data.length, 0);
    assert.equal((await list(restaurant, "includeArchived=true")).data[0].name, "کافه");
    assert.equal((await list(proposal, "kind=home")).data[0].title, "كوكو سيب");
    assert.equal((await list(proposal, "kind=home")).data.length, 1);
    assert.equal(count(), before);
  });

  await t.test("activity and title snapshots persist on reopening", () => {
    db.close();
    const reopened = connect();
    try {
      const event = reopened.prepare(`SELECT body FROM messages WHERE user_id=2
        AND target_type='proposal' AND target_id=1 AND event_type='proposal.created'`).pluck().get();
      assert.match(String(event), /مامان.*كوكو سيب/);
      assert.equal(reopened.prepare("SELECT title FROM proposals WHERE id=1").pluck().get(), "كوكو سيب");
    } finally { reopened.close(); }
  });
});
