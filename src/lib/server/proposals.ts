import "server-only";
import { z } from "zod";
import { kinds, type Proposal } from "@/lib/shared/meals";
import { database } from "./db";
import { activity } from "./activity";
import { ApiError } from "./errors";
import { locationUrl, note, page, pagination, title } from "./requests";

const kind = z.enum(["home", "out", "delivery"]);
const query = z.strictObject({
  ...pagination, kind: kind.or(z.literal("")).optional(),
  state: z.enum(["active", "archived", "withdrawn"]).default("active"),
});
const reference = z.int().positive().nullish();
const create = z.strictObject({
  kind, title, foodId: reference, restaurantId: reference, note, locationUrl,
  proposedDate: z.iso.date().refine(value => !value.startsWith("0000")).nullish(),
  proposedSlot: z.enum(["lunch","dinner"]).nullish(),
  proposedTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullish(),
}).refine(p => Boolean(p.proposedDate) === Boolean(p.proposedSlot) && (!p.proposedTime || p.proposedDate))
  .refine(p => p.kind === "home" ? !p.restaurantId && !p.locationUrl : !p.foodId);

const select = `SELECT p.id,p.title,p.kind,p.note,p.state,p.food_id AS foodId,
  p.restaurant_id AS restaurantId,p.created_by AS createdBy,u.name AS creatorName,
  p.created_at AS createdAt,p.location_url AS locationUrl,p.proposed_date AS proposedDate,
  p.proposed_slot AS proposedSlot,p.proposed_time AS proposedTime
  FROM proposals p JOIN users u ON u.id=p.created_by`;

export function readProposal(id: number) {
  const row = database().prepare<[number], Proposal>(select + " WHERE p.id=?").get(id);
  if (!row) throw new ApiError(404, "NOT_FOUND", "پیشنهاد پیدا نشد.");
  return row;
}

export function proposals(input: unknown) {
  const { kind, state, beforeId, limit } = query.parse(input);
  const rows = database().prepare<unknown[], Proposal>(select + `
    WHERE p.state=? AND p.id < ? AND (? IS NULL OR p.kind=?)
    ORDER BY p.id DESC LIMIT ?`).all(state, beforeId ?? Number.MAX_SAFE_INTEGER, kind || null, kind || null, limit + 1);
  return page(rows, limit);
}

export function createProposal(actor: number, input: unknown) {
  const p = create.parse(input);
  const db = database();
  return db.transaction(() => {
    const ref = p.foodId ?? p.restaurantId;
    if (ref) {
      const table = p.kind === "home" ? "foods" : "restaurants";
      const entry = db.prepare<[number], { archived: number }>(`SELECT archived FROM ${table} WHERE id=?`).get(ref);
      if (!entry) throw new ApiError(404, "NOT_FOUND", "انتخاب شما در بانک پیدا نشد.");
      if (entry.archived) throw new ApiError(409, "ARCHIVED", "انتخاب شما بایگانی شده است.");
    }
    const result = db.prepare(`INSERT INTO proposals
      (kind,title,food_id,restaurant_id,note,location_url,proposed_date,proposed_slot,proposed_time,created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(p.kind, p.title, p.foodId ?? null, p.restaurantId ?? null,
        p.note || null, p.locationUrl ?? null, p.proposedDate ?? null, p.proposedSlot ?? null, p.proposedTime ?? null, actor);
    const id = Number(result.lastInsertRowid);
    activity(actor, "proposal", id, "created", `«${p.title}» را برای غذای ${kinds[p.kind]} پیشنهاد داد.`);
    return readProposal(id);
  }).immediate();
}

export function changeProposal(actor: number, input: unknown, id: number) {
  const { state } = z.strictObject({ state: z.enum(["withdrawn", "archived"]) }).parse(input);
  const db = database();
  return db.transaction(() => {
    const old = readProposal(id);
    if (old.state === state) return old;
    if (old.state !== "active") throw new ApiError(409, "INACTIVE", "این پیشنهاد دیگر فعال نیست.");
    if (db.prepare(`SELECT 1 FROM poll_options o JOIN polls p ON p.id=o.poll_id
        WHERE o.proposal_id=? AND p.state='open'
        UNION ALL SELECT 1 FROM meal_plan WHERE proposal_id=? AND state='planned'`).get(id, id)) {
      throw new ApiError(409, "IN_USE", "این پیشنهاد در رأی‌گیری یا برنامه فعال است.");
    }
    db.prepare("UPDATE proposals SET state=? WHERE id=?").run(state, id);
    activity(actor, "proposal", id, state,
      `پیشنهاد «${old.title}» را ${state === "archived" ? "بایگانی کرد" : "پس گرفت"}.`);
    return readProposal(id);
  }).immediate();
}
