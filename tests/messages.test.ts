import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET, POST } from "../src/app/api/messages/route";
import { database } from "../src/lib/server/db";
import { addItem } from "../src/lib/server/shopping";
import type { Message } from "../src/lib/shared/messages";
import type { Page } from "../src/lib/shared/meals";

const url = "http://localhost/api/messages";
async function get(query = "", status = 200): Promise<Page<Message>> {
  const response = GET(new Request(url + "?" + query));
  assert.equal(response.status,status);
  assert.equal(response.headers.get("cache-control"),"no-store");
  return response.json();
}
async function send(actor: number, input: unknown, status = 201): Promise<Message> {
  const response = await POST(new Request(url, {
    method: "POST", headers: actor ? { "X-Actor-Id": String(actor) } : {}, body: JSON.stringify(input),
  }));
  assert.equal(response.status,status);
  return (await response.json()).data;
}

test("family message stream", async t => {
  const dir = mkdtempSync(join(tmpdir(), "chat-test-"));
  process.env.DATABASE_PATH = join(dir, "test.sqlite");
  execFileSync(process.execPath, ["--conditions=react-server","--import","tsx","scripts/migrate.ts"]);
  const db = database();
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });

  await t.test("empty and malformed cursors, invalid actors and forged events", async () => {
    assert.deepEqual(await get("afterId=0"), { data: [], page: { hasMore: false, nextCursor: null } });
    for (const query of ["afterId=0&beforeId=1","beforeId=0","afterId=-1","afterId=2.2","limit=0","limit=101"]) {
      await get(query,400);
    }
    const input = { body: "سلام", clientId: randomUUID() };
    await send(0,input,400);
    await send(5,input,400);
    for (const bad of [{ clientId: "x" },{ body: " " },{ body: "ت".repeat(2001) },{ kind: "event" },
      { userId: 1 },{ createdAt: "yesterday" },{ eventType: "shopping.added" }]) {
      await send(2,{ ...input,...bad },400);
    }
    assert.equal((await get()).data.length,0);
  });

  await t.test("UUID is scoped to the sender, retry returns original timestamp and ID", async () => {
    const input = { body: " سلام\nخانواده ", clientId: randomUUID() };
    const saved = await send(2,input);
    assert.equal(saved.userId,2);
    assert.equal(saved.kind,"text");
    assert.equal(saved.body,"سلام\nخانواده");
    assert.ok(saved.createdAt.endsWith("Z"));
    assert.deepEqual(await send(2,input,200),saved);
    await send(2,{ ...input,body: "متفاوت" },409);
    const another = await send(4,input);
    assert.notEqual(saved.id,another.id);
    addItem(1,{ name: "نان" });
    const stream = (await get()).data;
    assert.equal(stream.length,3);
    assert.equal(stream[2].userId,1);
    assert.equal(stream[2].eventType,"shopping.added");
    assert.match(stream[2].body,/بابا.*نان/);
  });

  await t.test("latest 30, backward pages and forward catch-up span the same ordered IDs", async () => {
    for (let i=0; i<213; i++) await send(3,{ body: String(i), clientId: randomUUID() });
    let cursor = await get();
    assert.equal(cursor.data.length,30);
    assert.equal(cursor.page.nextCursor,187);
    const history = cursor.data.map(m => m.id);
    while (cursor.page.hasMore) {
      cursor = await get("beforeId=" + cursor.page.nextCursor + "&limit=30");
      history.unshift(...cursor.data.map(m => m.id));
    }
    assert.deepEqual(history, Array.from({ length: 216 },(_,i) => i+1));
    const forward: number[] = [];
    do {
      cursor = await get("afterId=" + (forward.at(-1) ?? 0) + "&limit=100");
      forward.push(...cursor.data.map(m => m.id));
      assert.equal(cursor.page.nextCursor,forward.at(-1));
    } while (cursor.page.hasMore);
    assert.deepEqual(forward,history);
    assert.equal((await get("afterId=216")).page.nextCursor,null);
    assert.equal((await get("beforeId=1")).page.nextCursor,null);
  });
});
