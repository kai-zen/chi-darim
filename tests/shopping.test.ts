import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET, POST } from "../src/app/api/shopping/route";
import { DELETE, PATCH } from "../src/app/api/shopping/[id]/route";
import { POST as buy } from "../src/app/api/shopping/[id]/buy/route";
import { POST as undo } from "../src/app/api/shopping/[id]/unbuy/route";
import { GET as home } from "../src/app/api/home/route";
import { connect, database } from "../src/lib/server/db";
import type { ShoppingItem } from "../src/lib/shared/shopping";

const url = "http://localhost/api/shopping";
async function write(handler: typeof PATCH, actor: number, id: number, body?: unknown, expected = 200) {
  const request = new Request(url, {
    method: handler === PATCH ? "PATCH" : handler === DELETE ? "DELETE" : "POST",
    headers: actor ? { "X-Actor-Id": String(actor) } : {}, body: JSON.stringify(body),
  });
  const response = await handler(request, { params: Promise.resolve({ id: String(id) }) });
  const json = await response.json();
  assert.equal(response.status, expected, JSON.stringify(json));
  return json.data as ShoppingItem;
}
async function list(query = "") {
  const response = GET(new Request(url + "?" + query));
  assert.equal(response.headers.get("cache-control"), "no-store");
  return response.json();
}
async function count() {
  const response = home(new Request("http://localhost/api/home"));
  return (await response.json()).data.shoppingPendingCount;
}

test("shared shopping list on isolated SQLite", async t => {
  const dir = mkdtempSync(join(tmpdir(), "shopping-test-"));
  process.env.DATABASE_PATH = join(dir, "test.sqlite");
  process.env.FAMILY_TIME_ZONE = "Asia/Tehran";
  const flags = ["--conditions=react-server", "--import", "tsx"];
  execFileSync(process.execPath, [...flags, "scripts/migrate.ts"]);
  const db = database();
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });
  const events = (id: number) => db.prepare<[number], { actor: number; type: string; body: string }>(
    "SELECT user_id AS actor,event_type AS type,body FROM messages WHERE target_type='shopping' AND target_id=? ORDER BY id"
  ).all(id);

  await t.test("validation, unknown actors and protected fields", async () => {
    await write(POST,0,0,{ name: "نان" },400);
    for (const body of [{ name: " " }, { name: "x", createdBy: 1 }, { name: "x", quantity: "x".repeat(61) },
      { name: "x", note: "x".repeat(501) }, { name: "x", boughtAt: "yesterday" }]) {
      await write(POST,2,0,body,400);
    }
    await write(buy,1,999,undefined,404);
    assert.equal(GET(new Request(url + "?state=unknown")).status,400);
    assert.equal(GET(new Request(url + "?limit=101")).status,400);
    assert.equal(await count(),0);
  });

  const bread = await write(POST,2,0,{ name: " نان ", quantity: "۲ عدد", note: "تازه" },201);
  const id = bread.id;
  await t.test("mother creates bread, another actor edits, brother buys, other buyer gets conflict", async () => {
    assert.equal(bread.name,"نان");
    assert.equal(await count(),1);
    await write(PATCH,3,id,{ createdBy: 3 },400);
    await write(buy,3,id,{ boughtBy: 2 },400);
    const edited = await write(PATCH,3,id,{ note: "سنگک" });
    assert.equal(edited.createdBy,2);
    assert.equal(edited.updatedBy,3);
    const bought = await write(buy,4,id);
    assert.equal(bought.creatorName,"مامان");
    assert.equal(bought.buyerName,"عرشیا");
    assert.equal(bought.createdAt,bread.createdAt);
    assert.equal(bought.updatedBy,4);
    assert.equal(bought.boughtAt,bought.updatedAt);
    assert.ok(bought.boughtAt?.endsWith("Z"));
    assert.deepEqual(await write(buy,4,id),bought);
    await write(buy,1,id,undefined,409);
    await write(PATCH,2,id,{ name: "تغییر" },409);
    assert.deepEqual((await list("state=bought")).data,[bought]);
    assert.equal((await list()).data.length,0);
    assert.equal(await count(),0);
    assert.deepEqual(events(id).map(e => e.actor),[2,3,4]);
  });

  await t.test("undo retains both identities in one snapshot, then removal is permanent history", async () => {
    const pending = await write(undo,1,id);
    assert.equal(pending.boughtBy,null);
    assert.equal(pending.boughtAt,null);
    assert.equal(pending.createdBy,2);
    assert.equal(pending.updatedBy,1);
    assert.deepEqual(await write(undo,3,id),pending);
    assert.equal(await count(),1);
    const event = events(id).at(-1)!;
    assert.equal(event.type,"shopping.unbought");
    assert.equal(event.actor,1);
    assert.match(event.body,/بابا.*نان.*عرشیا/);
    const removed = await write(DELETE,3,id);
    assert.deepEqual(await write(DELETE,1,id),removed);
    assert.equal(events(id).length,5);
    assert.equal(await count(),0);
    await write(buy,1,id,undefined,409);
    await write(undo,1,id,undefined,409);
    await write(PATCH,1,id,{ note: null },409);
  });

  const milk = await write(POST,2,0,{ name: "شیر" },201);
  await t.test("two SQLite writers race, one purchase survives even after removal", { timeout: 15000 }, async () => {
    const actors = [4,1];
    const workers = actors.map(actor => fork("tests/buy-worker.ts", [String(milk.id),String(actor)], { execArgv: flags }));
    try {
      await Promise.all(workers.map(worker => once(worker,"message")));
      const statuses = await Promise.all(workers.map(async worker => {
        worker.send("go");
        return (await once(worker,"message"))[0];
      }));
      assert.deepEqual([...statuses].sort(),[200,409]);
      const winner = actors[statuses.indexOf(200)];
      const purchased = (await list("state=bought")).data[0];
      assert.equal(purchased.boughtBy,winner);
      assert.equal(purchased.createdBy,2);
      assert.deepEqual(events(milk.id).map(e => e.type),["shopping.added","shopping.bought"]);
      assert.equal(events(milk.id)[1].actor,winner);
      const removed = await write(DELETE,2,milk.id);
      assert.equal(removed.boughtAt,purchased.boughtAt);
      assert.equal(removed.boughtBy,winner);
      assert.equal((await list("state=bought")).data.length,0);
      const first = await list("state=removed&limit=1");
      assert.equal(first.page.hasMore,true);
      assert.equal(first.data[0].id,milk.id);
      assert.equal((await list("state=removed&beforeId=" + first.page.nextCursor)).data[0].id,id);
    } finally { workers.forEach(worker => worker.kill()); }
  });

  await t.test("failed event rolls back purchase", async () => {
    const next = await write(POST,2,0,{ name: "نان" },201);
    db.exec("CREATE TRIGGER reject_event BEFORE INSERT ON messages BEGIN SELECT RAISE(ABORT,'forced'); END");
    await write(buy,4,next.id,undefined,500);
    assert.deepEqual((await list()).data,[next]);
    assert.equal(events(next.id).length,1);
  });

  db.close();
  const reopened = connect();
  try {
    assert.deepEqual(reopened.prepare("SELECT created_by,bought_by,removed_by FROM shopping_items WHERE id=?").get(id),
      { created_by: 2,bought_by: null,removed_by: 3 });
    assert.equal(reopened.prepare("SELECT count(*) FROM shopping_items WHERE removed_at IS NOT NULL").pluck().get(),2);
  } finally { reopened.close(); }
});
