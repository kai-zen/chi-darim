import "server-only";
import { z } from "zod";
import { jalali } from "@/lib/shared/date";
import { slots } from "@/lib/shared/plan";
import type { Option, Poll } from "@/lib/shared/polls";
import { activity } from "./activity";
import { database } from "./db";
import { ApiError } from "./errors";
import { dateRange, mealDate, validateProposal, writePlan } from "./plan";

const id = z.int().positive();
const create = z.strictObject({
  mealDate, mealSlot: z.enum(["lunch", "dinner"]),
  proposalIds: z.array(id).min(2).max(8).refine(ids => new Set(ids).size === ids.length),
});
const filter = z.enum(["open", "closed", "cancelled"]).optional();
const finish = z.strictObject({ winningOptionId: id, replaceExistingPlan: z.boolean().default(false) });

function detail(pollId: number): Poll {
  const db = database();
  const poll = db.prepare<[number], Omit<Poll, "options" | "voteCount" | "existingPlan">>(`
    SELECT p.id,p.meal_date AS mealDate,p.meal_slot AS mealSlot,p.state,p.created_by AS createdBy,
    p.created_at AS createdAt,u.name AS creatorName,p.closed_by AS closedBy,c.name AS closerName,
    p.closed_at AS closedAt,p.winning_option_id AS winningOptionId FROM polls p
    JOIN users u ON u.id=p.created_by LEFT JOIN users c ON c.id=p.closed_by WHERE p.id=?`).get(pollId);
  if (!poll) throw new ApiError(404, "POLL_NOT_FOUND", "رأی‌گیری پیدا نشد.");
  const rows = db.prepare<[number], Omit<Option, "count" | "voters">>(`
    SELECT o.id,o.proposal_id AS proposalId,p.title,p.kind,p.created_by AS proposedBy,
    a.name AS proposerName,o.added_by AS addedBy,b.name AS offererName FROM poll_options o
    JOIN proposals p ON p.id=o.proposal_id JOIN users a ON a.id=p.created_by
    JOIN users b ON b.id=o.added_by WHERE o.poll_id=? ORDER BY o.id`).all(pollId);
  const votes = db.prepare<[number], { id: number; name: string; optionId: number }>(`
    SELECT u.id,u.name,v.option_id AS optionId FROM votes v JOIN users u ON u.id=v.user_id
    WHERE v.poll_id=? ORDER BY u.id`).all(pollId);
  const options = rows.map(row => {
    const voters = votes.filter(v => v.optionId === row.id).map(({ id, name }) => ({ id, name }));
    return { ...row, voters, count: voters.length };
  });
  const existingPlan = db.prepare<[string, string], NonNullable<Poll["existingPlan"]>>(`
    SELECT m.id,p.title,m.state,m.updated_at AS updatedAt FROM meal_plan m
    JOIN proposals p ON p.id=m.proposal_id WHERE m.meal_date=? AND m.meal_slot=?`)
    .get(poll.mealDate, poll.mealSlot) ?? null;
  return { ...poll, options, voteCount: votes.length, existingPlan };
}

export function readPoll(pollId: number) {
  return database().transaction(detail)(pollId);
}

export function polls({ state, ...query }: Record<string, string>, limit = -1) {
  const { from, to } = dateRange(query);
  const status = filter.parse(state || undefined) ?? null;
  const db = database();
  return db.transaction(() => db.prepare<unknown[], { id: number }>(`
    SELECT id FROM polls WHERE meal_date BETWEEN ? AND ? AND (? IS NULL OR state=?)
    ORDER BY meal_date,meal_slot='dinner',id DESC LIMIT ?`)
    .all(from, to, status, status, limit).map(row => detail(row.id)))();
}

function label(poll: Pick<Poll, "mealDate" | "mealSlot">) {
  return slots[poll.mealSlot] + " " + jalali(poll.mealDate);
}

function add(pollId: number, actor: number, proposalId: number, date: string, slot: string) {
  validateProposal(proposalId, date, slot);
  const db = database();
  const duplicate = db.prepare(`SELECT 1 FROM poll_options o JOIN proposals p ON p.id=o.proposal_id
    JOIN proposals n ON n.id=? WHERE o.poll_id=? AND p.kind=n.kind AND
    lower(replace(replace(p.title,'ي','ی'),'ك','ک'))=lower(replace(replace(n.title,'ي','ی'),'ك','ک'))`)
    .get(proposalId, pollId);
  if (duplicate) throw new ApiError(409, "DUPLICATE_OPTION", "این گزینه از قبل وجود دارد.");
  db.prepare("INSERT INTO poll_options(poll_id,proposal_id,added_by) VALUES(?,?,?)").run(pollId, proposalId, actor);
}

export function createPoll(actor: number, input: unknown) {
  const p = create.parse(input);
  const db = database();
  return db.transaction(() => {
    if (db.prepare("SELECT 1 FROM polls WHERE meal_date=? AND meal_slot=? AND state='open'").get(p.mealDate,p.mealSlot)) {
      throw new ApiError(409, "OPEN_POLL", "برای این وعده رأی‌گیری باز وجود دارد.");
    }
    const pollId = Number(db.prepare("INSERT INTO polls(meal_date,meal_slot,created_by) VALUES (?,?,?)")
      .run(p.mealDate,p.mealSlot,actor).lastInsertRowid);
    for (const proposalId of p.proposalIds) add(pollId,actor,proposalId,p.mealDate,p.mealSlot);
    activity(actor, "poll", pollId, "created", `رأی‌گیری ${label(p)} را آغاز کرد.`);
    return detail(pollId);
  }).immediate();
}

function option(poll: Poll, optionId: number) {
  const match = poll.options.find(o => o.id === optionId);
  if (!match) throw new ApiError(400, "INVALID_OPTION", "گزینه متعلق به این رأی‌گیری نیست.");
  return match;
}

export type Action = "offer" | "vote" | "retract" | "close" | "cancel";

export function updatePoll(action: Action, pollId: number, actor: number, input: unknown) {
  const db = database();
  return db.transaction(() => {
    const poll = detail(pollId);
    if (poll.state !== "open") throw new ApiError(409, "POLL_CLOSED", "رأی‌گیری پایان یافته است.");
    const meal = label(poll);
    if (action === "offer") {
      const { proposalId } = z.strictObject({ proposalId: id }).parse(input);
      if (poll.options.length >= 8) throw new ApiError(409, "POLL_FULL", "حداکثر هشت گزینه مجاز است.");
      add(pollId, actor, proposalId, poll.mealDate, poll.mealSlot);
      const updated = detail(pollId);
      activity(actor, "poll", pollId, "option_added", `«${updated.options.at(-1)!.title}» را به رأی‌گیری ${meal} افزود.`);
      return updated;
    }
    if (action === "vote" || action === "retract") {
      const previous = poll.options.find(o => o.voters.some(v => v.id === actor));
      if (action === "retract") {
        z.strictObject({}).parse(input);
        if (!previous) return poll;
        db.prepare("DELETE FROM votes WHERE poll_id=? AND user_id=?").run(pollId,actor);
        activity(actor, "poll", pollId, "vote.removed", `رأی خود به «${previous.title}» برای ${meal} را پس گرفت.`);
      } else {
        const chosen = option(poll, z.strictObject({ optionId: id }).parse(input).optionId);
        if (previous?.id === chosen.id) return poll;
        db.prepare(`INSERT INTO votes(poll_id,user_id,option_id) VALUES (?,?,?)
          ON CONFLICT(poll_id,user_id) DO UPDATE SET option_id=excluded.option_id,
          updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`).run(pollId,actor,chosen.id);
        activity(actor, "poll", pollId, previous ? "vote.changed" : "vote.cast", previous ?
          `رأی ${meal} را از «${previous.title}» به «${chosen.title}» تغییر داد.` : `برای ${meal} به «${chosen.title}» رأی داد.`);
      }
    } else {
      const close = action === "close" ? finish.parse(input) : null;
      if (!close) z.strictObject({}).parse(input);
      const winner = close && option(poll, close.winningOptionId);
      db.prepare(`UPDATE polls SET state=?,closed_by=?,closed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        winning_option_id=? WHERE id=?`).run(close ? "closed" : "cancelled", actor, winner?.id ?? null, pollId);
      if (winner && close) {
        // writePlan uses a savepoint on this connection. The outer transaction owns the commit.
        writePlan("PUT", actor, { date: poll.mealDate, slot: poll.mealSlot },
          { proposalId: winner.proposalId, replaceExistingPlan: close.replaceExistingPlan }, pollId);
        activity(actor, "poll", pollId, "closed", `رأی‌گیری ${meal} را با انتخاب «${winner.title}» بست.`);
      } else {
        activity(actor, "poll", pollId, "cancelled", `رأی‌گیری ${meal} را لغو کرد.`);
      }
    }
    return detail(pollId);
  }).immediate();
}
