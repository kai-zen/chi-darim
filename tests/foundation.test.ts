import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET } from "../src/app/api/users/route";
import { database } from "../src/lib/server/db";
import { errorResponse } from "../src/lib/server/errors";
import { requireActor } from "../src/lib/server/users";
import { api } from "../src/lib/client/api";
import { familyDate } from "../src/lib/shared/date";

test("migration survives restart, users route and actor validation use real SQLite", async t => {
  const dir = mkdtempSync(join(tmpdir(), "chi-test-"));
  process.env.DATABASE_PATH = join(dir, "test.sqlite");
  const migrate = () => execFileSync(process.execPath, [
    "--conditions=react-server", "--import", "tsx", "scripts/migrate.ts",
  ]);
  migrate();
  const db = database();
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true });
  });
  assert.equal(db.pragma("journal_mode", { simple: true }), "wal");
  assert.equal(db.pragma("foreign_keys", { simple: true }), 1);
  assert.equal(db.pragma("busy_timeout", { simple: true }), 5000);
  const response = GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { data } = await response.json();
  assert.deepEqual(data.map((u: { name: string }) => u.name), ["بابا", "مامان", "علی", "عرشیا"]);
  assert.equal(data[0].avatarKey, "father");

  const actor = (value: string) => requireActor(new Request("http://localhost", {
    method: "POST", headers: value ? { "X-Actor-Id": value } : {},
  }));
  for (const id of [1, 2, 3, 4]) assert.equal(actor(String(id)), id);
  for (const bad of ["", "0", "01", "5", "1.5", "1x", "1, 2"]) {
    assert.throws(() => actor(bad), error => errorResponse(error).status === 400);
  }
  db.exec("DELETE FROM users WHERE id=4");
  assert.throws(() => actor("4"), { code: "INVALID_ACTOR" });
  db.exec("UPDATE users SET name='persistent' WHERE id=1");
  db.close();
  migrate();
  const { connect } = await import("../src/lib/server/db");
  const reopened = connect();
  try {
    assert.equal(reopened.prepare("SELECT name FROM users WHERE id=1").pluck().get(), "persistent");
    assert.equal(reopened.prepare("SELECT count(*) FROM schema_migrations").pluck().get(), 3);
  } finally { reopened.close(); }
});

test("writes capture the initiating actor", async t => {
  const headers: (string | null)[] = [];
  t.mock.method(globalThis, "fetch", async (_path: string, init: RequestInit) => {
    headers.push(new Headers(init.headers).get("X-Actor-Id"));
    return Response.json({ data: true });
  });
  const action = { method: "POST" as const, actorId: 1 };
  const pending = api("/api/test", action);
  action.actorId = 2;
  await Promise.all([pending, api("/api/test", action)]);
  assert.deepEqual(headers, ["1", "2"]);
});

test("Gregorian family date follows the explicit zone at midnight", () => {
  const instant = new Date("2026-01-01T20:30:00Z");
  assert.equal(familyDate(instant, "Asia/Tehran"), "2026-01-02");
  assert.equal(familyDate(instant, "UTC"), "2026-01-01");
});
