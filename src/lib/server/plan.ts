import "server-only";
import { z } from "zod";
import { daysBetween, familyDate, jalali, weekOf } from "@/lib/shared/date";
import { slots, statuses, type PlanEntry } from "@/lib/shared/plan";
import { activity } from "./activity";
import { database } from "./db";
import { ApiError } from "./errors";

export const mealDate = z.iso.date().refine(value => !value.startsWith("0000"));
const date = mealDate;
const address = z.strictObject({ date, slot: z.enum(["lunch", "dinner"]) });
const range = z.strictObject({ from: date, to: date });
const assignment = z.strictObject({
  proposalId: z.int().positive(),
  replaceExistingPlan: z.boolean().default(false),
});
const transition = z.strictObject({ state: z.enum(["planned", "eaten", "cancelled"]) });

const select = `SELECT m.id,m.meal_date AS mealDate,m.meal_slot AS mealSlot,
  m.proposal_id AS proposalId,m.source_poll_id AS sourcePollId,m.state,
  m.created_by AS createdBy,m.updated_by AS updatedBy,m.created_at AS createdAt,m.updated_at AS updatedAt,
  c.name AS creatorName,u.name AS updaterName,p.title,p.kind,p.proposed_time AS proposedTime
  FROM meal_plan m JOIN proposals p ON p.id=m.proposal_id
  JOIN users c ON c.id=m.created_by JOIN users u ON u.id=m.updated_by`;

export function familyToday(instant = new Date()) {
  try {
    return familyDate(instant, process.env.FAMILY_TIME_ZONE ?? "");
  } catch {
    throw new ApiError(500, "TIME_ZONE", "منطقهٔ زمانی خانواده در سرور تنظیم نشده یا نامعتبر است.");
  }
}

export function dateRange(query: Record<string, string>, today?: string) {
  if (!Object.keys(query).length) {
    const week = weekOf(today ?? familyToday());
    return { from: week[0], to: week[6] };
  }
  const { from, to } = range.parse(query);
  if (from > to || daysBetween(from, to) > 30) {
    throw new ApiError(400, "INVALID_RANGE", "بازهٔ برنامه باید بین ۱ تا ۳۱ روز باشد.");
  }
  return { from, to };
}

export function readPlan(query: Record<string, string>) {
  const today = familyToday();
  const { from, to } = dateRange(query, today);
  const data = database().prepare<[string, string], PlanEntry>(select + `
    WHERE m.meal_date BETWEEN ? AND ? ORDER BY m.meal_date, m.meal_slot='dinner'`).all(from, to);
  return { today, data };
}

function conflict(message: string): never {
  throw new ApiError(409, "PLAN_CONFLICT", message);
}

export function validateProposal(id: number, date: string, slot: string) {
  const proposal = database().prepare<[number], {
    state: string; proposed_date: string | null; proposed_slot: string | null;
  }>("SELECT state,proposed_date,proposed_slot FROM proposals WHERE id=?").get(id);
  if (!proposal) throw new ApiError(404, "NOT_FOUND", "پیشنهاد پیدا نشد.");
  if (proposal.state !== "active") conflict("پیشنهاد دیگر فعال نیست.");
  if (proposal.proposed_date && (proposal.proposed_date !== date || proposal.proposed_slot !== slot)) {
    throw new ApiError(400, "SLOT_MISMATCH", "این پیشنهاد برای تاریخ یا وعدهٔ دیگری است.");
  }
}

export function writePlan(method: "PUT" | "PATCH", actor: number, params: unknown, input: unknown,
  sourcePollId: number | null = null) {
  const { date, slot } = address.parse(params);
  const change = method === "PUT" ? assignment.parse(input) : transition.parse(input);
  const db = database();
  const current = db.prepare<[string, string], PlanEntry>(select + " WHERE m.meal_date=? AND m.meal_slot=?");
  return db.transaction(() => {
    const old = current.get(date, slot);
    if ("proposalId" in change) {
      if (db.prepare("SELECT 1 FROM polls WHERE meal_date=? AND meal_slot=? AND state='open'").get(date, slot)) {
        conflict("ابتدا رأی‌گیری باز این وعده را ببندید یا لغو کنید.");
      }
      if (!sourcePollId && old?.proposalId === change.proposalId && old.state !== "cancelled") return { data: old, status: 200 };
      if (old?.state === "eaten") conflict("ابتدا وعدهٔ خورده‌شده را به برنامه برگردانید.");
      if (old && !change.replaceExistingPlan) conflict("جایگزینی این وعده به تأیید نیاز دارد.");
      validateProposal(change.proposalId, date, slot);
      if (old) {
        db.prepare(`UPDATE meal_plan SET proposal_id=?,source_poll_id=?,state='planned',
          updated_by=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`)
          .run(change.proposalId, sourcePollId, actor, old.id);
      } else {
        db.prepare(`INSERT INTO meal_plan(meal_date,meal_slot,proposal_id,source_poll_id,created_by,updated_by)
          VALUES (?,?,?,?,?,?)`).run(date, slot, change.proposalId, sourcePollId, actor, actor);
      }
    } else {
      if (!old) throw new ApiError(404, "NOT_FOUND", "این وعده هنوز برنامه ندارد.");
      if (old.state === change.state) return { data: old, status: 200 };
      if (old.state !== "planned" && change.state !== "planned") conflict("ابتدا وعده را به برنامه برگردانید.");
      if (change.state === "planned") validateProposal(old.proposalId, date, slot);
      db.prepare(`UPDATE meal_plan SET state=?,updated_by=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id=?`).run(change.state, actor, old.id);
    }
    const saved = current.get(date, slot)!;
    const label = `${slots[slot]} ${jalali(date)}`;
    if ("proposalId" in change) {
      const replacement = old && old.proposalId !== saved.proposalId ? ` به جای «${old.title}»` : "";
      activity(actor, "plan", saved.id, "changed", `«${saved.title}» را${replacement} برای ${label} ثبت کرد.`);
    } else {
      activity(actor, "plan", saved.id, "state_changed",
        `وضعیت «${saved.title}» برای ${label} را به «${statuses[saved.state]}» تغییر داد.`);
    }
    return { data: saved, status: old ? 200 : 201 };
  }).immediate();
}
