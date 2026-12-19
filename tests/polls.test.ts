import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { database } from "../src/lib/server/db";
import { createProposal } from "../src/lib/server/proposals";
import { writePlan } from "../src/lib/server/plan";
import { readPoll } from "../src/lib/server/polls";
import { GET, POST } from "../src/app/api/polls/route";
import { GET as home } from "../src/app/api/home/route";
import { POST as offer } from "../src/app/api/polls/[id]/options/route";
import { PUT as vote, DELETE as retract } from "../src/app/api/polls/[id]/vote/route";
import { POST as close } from "../src/app/api/polls/[id]/close/route";
import { POST as cancel } from "../src/app/api/polls/[id]/cancel/route";
import type { Poll } from "../src/lib/shared/polls";

const base = "http://localhost/api/";
const mealDate = "2026-03-21";
function request(actor: number, body?: unknown, method = "POST") {
  return new Request(base + "polls", { method, headers: { "X-Actor-Id": String(actor) }, body: JSON.stringify(body) });
}
async function result(response: Response, status: number): Promise<Poll> {
  const json = await response.json();
  assert.equal(response.status, status, JSON.stringify(json));
  return json.data;
}
async function start(date = mealDate, proposalIds = [1,2], status = 201) {
  return result(await POST(request(1, { mealDate: date, mealSlot: "lunch", proposalIds })), status);
}
async function act(route: typeof vote, poll: Poll, actor: number, input?: unknown, status = 200) {
  const req = request(actor, input, route === retract ? "DELETE" : route === vote ? "PUT" : "POST");
  return result(await route(req, { params: Promise.resolve({ id: String(poll.id) }) }), status);
}

test("poll lifecycle, transactional close and home", async t => {
  const dir = mkdtempSync(join(tmpdir(), "poll-test-"));
  process.env.DATABASE_PATH = join(dir, "test.sqlite");
  process.env.FAMILY_TIME_ZONE = "Asia/Tehran";
  const flags = ["--conditions=react-server", "--import", "tsx"];
  execFileSync(process.execPath, [...flags, "scripts/migrate.ts"]);
  const db = database();
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });
  const events = (name: string) => db.prepare("SELECT count(*) FROM messages WHERE event_type=?").pluck().get(name);
  for (let i=1; i<=9; i++) createProposal(2, { kind: "home", title: "غذا " + i });
  createProposal(3, { kind: "out", title: "بیرون", proposedDate: mealDate, proposedSlot: "dinner" });
  await start(mealDate, [1], 400);
  await start(mealDate, [1,1], 400);
  await start(mealDate, [1,10], 400);
  await start(mealDate, [1,999], 404);
  assert.equal(events("poll.created"), 0);
  const poll = await start();
  const other = await start("2026-03-22");
  const a = { optionId: poll.options[0].id };
  const b = { optionId: poll.options[1].id };
  const winner = { winningOptionId: b.optionId };

  await t.test("one open poll, offers, membership and immutable cancellation", async () => {
    await start(mealDate, [1,2], 409);
    await act(offer,poll,4,{ proposalId: 1 },409);
    const added = await act(offer,poll,4,{ proposalId: 3 },201);
    assert.equal(added.options[2].addedBy,4);
    assert.equal(added.options[2].proposedBy,2);
    await act(vote,other,1,a,400);
    await act(close,other,1,winner,400);
    for (let n=3; n<=8; n++) await act(offer,other,3,{ proposalId: n },201);
    await act(offer,other,3,{ proposalId: 9 },409);
    await act(vote,other,1,{ optionId: other.options[0].id });
    const cancelled = await act(cancel,other,2);
    assert.equal(cancelled.state,"cancelled");
    assert.equal(cancelled.options.length,8);
    assert.equal(cancelled.voteCount,1);
    await act(retract,other,1,undefined,409);
    await act(offer,other,1,{ proposalId: 9 },409);
    assert.equal(db.prepare("SELECT count(*) FROM meal_plan").pluck().get(),0);
  });

  await t.test("repeat, change, retract, 2–2 at four votes stays open", async () => {
    const before = Number(events("vote.cast"));
    await act(vote,poll,1,a);
    await act(vote,poll,1,a);
    assert.equal(events("vote.cast"),before+1);
    const changed = await act(vote,poll,1,b);
    assert.equal(changed.voteCount,1);
    assert.equal(changed.options[0].count,0);
    assert.equal(events("vote.changed"),1);
    await act(retract,poll,1);
    await act(retract,poll,1);
    assert.equal(events("vote.removed"),1);
    for (const actor of [1,2,3,4]) await act(vote,poll,actor,actor < 3 ? a : b);
    const tied = readPoll(poll.id);
    assert.equal(tied.state,"open");
    assert.deepEqual(tied.options.map(o => o.count),[2,2,0]);
    assert.deepEqual(tied.options[1].voters.map(v => v.name),["من","داداش"]);
    assert.equal(db.prepare("SELECT count(*) FROM meal_plan").pluck().get(),0);
  });

  await t.test("failure of final event rolls back winner, plan and earlier event", async () => {
    db.exec("CREATE TRIGGER fail_close BEFORE INSERT ON messages WHEN NEW.event_type='poll.closed' BEGIN SELECT RAISE(ABORT,'forced'); END");
    await act(close,poll,3,winner,500);
    assert.equal(readPoll(poll.id).state,"open");
    assert.equal(events("plan.changed"),0);
    assert.equal(db.prepare("SELECT count(*) FROM meal_plan").pluck().get(),0);
    db.exec("DROP TRIGGER fail_close");
  });

  await t.test("two processes close simultaneously, one winner and one conflict", { timeout: 15000 }, async () => {
    const workers = [3,4].map((actor,index) => fork("tests/close-worker.ts",
      [String(poll.id),String(actor),String(poll.options[index].id)], { execArgv: flags }));
    try {
      await Promise.all(workers.map(worker => once(worker,"message")));
      const statuses = await Promise.all(workers.map(async worker => {
        worker.send("go");
        return (await once(worker,"message"))[0];
      }));
      assert.deepEqual([...statuses].sort(),[200,409]);
      const closed = readPoll(poll.id);
      const index = statuses.indexOf(200);
      assert.equal(closed.closedBy,index+3);
      assert.equal(closed.winningOptionId,poll.options[index].id);
      assert.equal(closed.voteCount,4);
      assert.deepEqual(db.prepare("SELECT proposal_id,source_poll_id,created_by FROM meal_plan").all(),
        [{ proposal_id: index+1,source_poll_id: poll.id,created_by: index+3 }]);
      assert.equal(events("poll.closed"),1);
      assert.equal(events("plan.changed"),1);
      await act(vote,poll,2,a,409);
      await act(close,poll,2,winner,409);
    } finally { workers.forEach(worker => worker.kill()); }
  });

  await t.test("same proposal different source needs confirmation, eaten protected, explicit zero-vote close", async () => {
    const next = await start();
    const previous = readPoll(poll.id);
    const previousId = previous.options.find(o => o.id === previous.winningOptionId)!.proposalId;
    const choice = { winningOptionId: next.options.find(o => o.proposalId === previousId)!.id };
    await act(close,next,2,choice,409);
    assert.equal(readPoll(next.id).state,"open");
    const slot = { date: mealDate, slot: "lunch" };
    writePlan("PATCH",1,slot,{ state: "eaten" });
    const confirmed = { ...choice, replaceExistingPlan: true };
    await act(close,next,2,confirmed,409);
    writePlan("PATCH",1,slot,{ state: "planned" });
    const closed = await act(close,next,2,confirmed);
    assert.equal(closed.voteCount,0);
    assert.equal(closed.closedBy,2);
    assert.equal(readPoll(poll.id).winningOptionId,previous.winningOptionId);
    assert.equal(db.prepare("SELECT source_poll_id FROM meal_plan").pluck().get(),next.id);
  });

  await t.test("history, date limits and bounded home preview", async () => {
    assert.equal(GET(new Request(base+"polls?from=2026-01-01&to=2026-02-01")).status,400);
    const history = await GET(new Request(base+"polls?from="+mealDate+"&to="+mealDate+"&state=closed")).json();
    assert.equal(history.data.length,2);
    await start("2026-03-20");
    await start("2026-03-27");
    await start("2026-03-28");
    const response = home(new Request(base+"home?date="+mealDate));
    assert.equal(response.headers.get("cache-control"),"no-store");
    const { data } = await response.json();
    assert.equal(data.todayPlan.length,1);
    assert.equal(data.openPolls.length,1);
    assert.equal(data.openPolls[0].mealDate,"2026-03-27");
    assert.equal(data.proposals.length,4);
    assert.equal(data.shoppingPendingCount,null);
  });
});
