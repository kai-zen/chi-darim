import "server-only";
import { z } from "zod";
import type { Message } from "@/lib/shared/messages";
import { database } from "./db";
import { ApiError } from "./errors";
import { pagination, page } from "./requests";

const query = z.strictObject({
  beforeId: pagination.beforeId,
  afterId: z.string().regex(/^(0|[1-9]\d*)$/).transform(Number).pipe(z.int().nonnegative()).optional(),
  limit: pagination.limit.default(30),
}).refine(value => value.beforeId === undefined || value.afterId === undefined);
const text = z.strictObject({
  body: z.string().trim().min(1).max(2000),
  clientId: z.uuid().toLowerCase(),
});
const position = z.strictObject({ throughId: z.int().positive() });

export function unreadCount(actor: number) {
  return database().prepare<[number, number], number>(`
    SELECT count(*) FROM messages
    WHERE kind = 'text' AND user_id <> ?
      AND id > (SELECT last_read_message_id FROM users WHERE id = ?)
  `).pluck().get(actor, actor)!;
}

export function markRead(actor: number, input: unknown) {
  const { throughId } = position.parse(input);
  const db = database();
  return db.transaction(() => {
    if (!db.prepare("SELECT 1 FROM messages WHERE id = ?").get(throughId)) {
      throw new ApiError(400, "INVALID_MESSAGE", "پیام معتبر نیست.");
    }
    // A delayed request from another device must never move the position back.
    db.prepare(`UPDATE users SET last_read_message_id = ?
      WHERE id = ? AND last_read_message_id < ?`).run(throughId, actor, throughId);
    return unreadCount(actor);
  }).immediate();
}

const select = `SELECT id,user_id AS userId,kind,body,created_at AS createdAt,client_id AS clientId,
  event_type AS eventType,target_type AS targetType,target_id AS targetId FROM messages`;

export function messages(input: unknown) {
  const { beforeId, afterId, limit } = query.parse(input);
  const forward = afterId !== undefined;
  const clause = forward ? " WHERE id > ? ORDER BY id ASC" : " WHERE id < ? ORDER BY id DESC";
  const rows = database().prepare<[number,number], Message>(select + clause + " LIMIT ?")
    .all(afterId ?? beforeId ?? Number.MAX_SAFE_INTEGER, limit + 1);
  // Compute the exclusive cursor in fetch order before returning chronological rows.
  const result = page(rows, limit);
  if (!forward) result.data.reverse();
  return result;
}

export function sendText(actor: number, input: unknown) {
  const { body, clientId } = text.parse(input);
  const db = database();
  return db.transaction(() => {
    const existing = db.prepare<[number,string], Message>(select + " WHERE user_id=? AND client_id=?").get(actor,clientId);
    if (existing) {
      if (existing.body !== body) throw new ApiError(409, "CLIENT_ID_CONFLICT", "شناسهٔ پیام قبلاً برای متن دیگری استفاده شده است.");
      return { data: existing, status: 200 };
    }
    const row = db.prepare("INSERT INTO messages(user_id,kind,body,client_id) VALUES (?,'text',?,?)")
      .run(actor, body, clientId);
    const data = db.prepare<[number], Message>(select + " WHERE id=?").get(Number(row.lastInsertRowid))!;
    return { data, status: 201 };
  }).immediate();
}
