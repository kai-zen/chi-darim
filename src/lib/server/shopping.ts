import "server-only";
import { z } from "zod";
import type { ShoppingItem } from "@/lib/shared/shopping";
import { activity } from "./activity";
import { database } from "./db";
import { ApiError } from "./errors";
import { title, note, pagination, page } from "./requests";

const fields = z.strictObject({ name: title, quantity: z.string().trim().max(60).nullish(), note });
const patch = fields.partial().refine(value => Object.keys(value).length > 0);
const empty = z.strictObject({});
const query = z.strictObject({
  ...pagination, state: z.enum(["pending", "bought", "removed"]).default("pending"),
});
const filters = {
  pending: "s.removed_at IS NULL AND s.bought_at IS NULL",
  bought: "s.removed_at IS NULL AND s.bought_at IS NOT NULL",
  removed: "s.removed_at IS NOT NULL",
};
const select = `SELECT s.id,s.name,s.quantity,s.note,s.created_by AS createdBy,c.name AS creatorName,
  s.created_at AS createdAt,s.updated_by AS updatedBy,s.updated_at AS updatedAt,
  s.bought_by AS boughtBy,b.name AS buyerName,s.bought_at AS boughtAt,
  s.removed_by AS removedBy,r.name AS removerName,s.removed_at AS removedAt
  FROM shopping_items s JOIN users c ON c.id=s.created_by
  LEFT JOIN users b ON b.id=s.bought_by LEFT JOIN users r ON r.id=s.removed_by`;
const now = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

export function pendingCount() {
  const row = database().prepare<[], { total: number }>(
    "SELECT count(*) AS total FROM shopping_items s WHERE " + filters.pending).get();
  return row!.total;
}

export function shopping(input: unknown) {
  const { state, beforeId, limit } = query.parse(input);
  const rows = database().prepare<[number, number], ShoppingItem>(select +
    ` WHERE ${filters[state]} AND s.id < ? ORDER BY s.id DESC LIMIT ?`)
    .all(beforeId ?? Number.MAX_SAFE_INTEGER, limit + 1);
  return page(rows, limit);
}

export function readShoppingItem(id: number) {
  const item = database().prepare<[number], ShoppingItem>(select + " WHERE s.id=?").get(id);
  if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "این قلم خرید پیدا نشد.");
  return item;
}

function label(item: ShoppingItem) {
  return item.quantity ? `«${item.name}، ${item.quantity}»` : `«${item.name}»`;
}

export function addItem(actor: number, input: unknown) {
  const value = fields.parse(input);
  const db = database();
  return db.transaction(() => {
    const row = db.prepare(`INSERT INTO shopping_items(name,quantity,note,created_by,updated_by)
      VALUES (?,?,?,?,?)`).run(value.name, value.quantity || null, value.note || null, actor, actor);
    const item = readShoppingItem(Number(row.lastInsertRowid));
    activity(actor, "shopping", item.id, "added", label(item) + " را به لیست خرید اضافه کرد.");
    return item;
  }).immediate();
}

export function updateItem(action: "edit" | "buy" | "unbuy" | "remove") {
  return (actor: number, input: unknown, id: number) => {
    const changes = action === "edit" ? patch.parse(input) : undefined;
    if (!changes) empty.parse(input);
    const db = database();
    return db.transaction(() => {
      const item = readShoppingItem(id);
      if (item.removedAt) {
        if (action === "remove") return item;
        throw new ApiError(409, "ITEM_REMOVED", label(item) + " از لیست حذف شده است.");
      }

      if (action === "remove") {
        db.prepare(`UPDATE shopping_items SET removed_by=?,removed_at=${now},updated_by=?,updated_at=${now}
          WHERE id=?`).run(actor, actor, id);
        activity(actor, "shopping", id, "removed", label(item) + " را از لیست خرید حذف کرد.");
      } else if (action === "unbuy") {
        if (!item.boughtBy) return item;
        db.prepare(`UPDATE shopping_items SET bought_by=NULL,bought_at=NULL,updated_by=?,updated_at=${now}
          WHERE id=?`).run(actor, id);
        activity(actor, "shopping", id, "unbought",
          `ثبت خرید ${label(item)} توسط ${item.buyerName} را لغو کرد.`);
      } else {
        if (item.boughtBy) {
          if (action === "buy" && item.boughtBy === actor) return item;
          throw new ApiError(409, "ALREADY_BOUGHT", `${item.buyerName} قبلاً ${label(item)} را خریده است.`);
        }
        if (changes) {
          const name = changes.name ?? item.name;
          const quantity = changes.quantity === undefined ? item.quantity : changes.quantity || null;
          const note = changes.note === undefined ? item.note : changes.note || null;
          if (name === item.name && quantity === item.quantity && note === item.note) return item;
          db.prepare(`UPDATE shopping_items SET name=?,quantity=?,note=?,updated_by=?,updated_at=${now}
            WHERE id=?`).run(name, quantity, note, actor, id);
          const edited = readShoppingItem(id);
          activity(actor, "shopping", id, "edited", label(edited) + " را در لیست خرید ویرایش کرد.");
          return edited;
        }
        // BEGIN IMMEDIATE holds the writer lock from the read through the event insert.
        db.prepare(`UPDATE shopping_items SET bought_by=?,bought_at=${now},updated_by=?,updated_at=${now}
          WHERE id=? AND bought_at IS NULL AND removed_at IS NULL`).run(actor, actor, id);
        activity(actor, "shopping", id, "bought", label(item) + " را خرید.");
      }
      return readShoppingItem(id);
    }).immediate();
  };
}
