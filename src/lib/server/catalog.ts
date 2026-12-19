import "server-only";
import { z } from "zod";
import type { Catalog, Item } from "@/lib/shared/meals";
import { activity } from "./activity";
import { database } from "./db";
import { ApiError } from "./errors";
import { locationUrl, note, page, pagination, title } from "./requests";

const query = z.strictObject({
  ...pagination, q: z.string().trim().max(120).default(""),
  includeArchived: z.enum(["true", "false"]).default("false"),
});

const base = { name: title, description: note };
// No bundled meal photos yet. Never accept arbitrary file paths.
const food = z.strictObject({ ...base, imagePath: z.null().optional() });
const restaurant = z.strictObject({ ...base, locationUrl });
const searchName = "lower(replace(replace(c.name,'ي','ی'),'ك','ک'))";
function normalize(value: string) {
  return value.replaceAll("ي", "ی").replaceAll("ك", "ک");
}

function select(table: Catalog) {
  const extras = table === "foods" ? "image_path AS imagePath, NULL AS locationUrl"
    : "NULL AS imagePath, location_url AS locationUrl";
  return `SELECT c.id,c.name,c.description,c.archived,c.created_by AS createdBy,
    c.created_at AS createdAt,u.name AS creatorName,${extras}
    FROM ${table} c JOIN users u ON u.id=c.created_by`;
}

type Row = Omit<Item, "archived"> & { archived: number };
function item(row: Row): Item {
  return { ...row, archived: Boolean(row.archived) };
}

function get(table: Catalog, id: number) {
  const row = database().prepare<[number], Row>(select(table) + " WHERE c.id=?").get(id);
  if (!row) throw new ApiError(404, "NOT_FOUND", "آیتم پیدا نشد.");
  return item(row);
}

export function catalog(table: Catalog, input: unknown) {
  const { beforeId, limit, q, includeArchived } = query.parse(input);
  const rows = database().prepare<unknown[], Row>(select(table) + `
    WHERE (? OR c.archived=0) AND c.id < ? AND instr(${searchName}, lower(?)) > 0
    ORDER BY c.id DESC LIMIT ?`).all(Number(includeArchived === "true"), beforeId ?? Number.MAX_SAFE_INTEGER,
      normalize(q), limit + 1);
  return page(rows.map(item), limit);
}

export function saveItem(table: Catalog, actor: number, input: unknown, id?: number) {
  const schema = table === "foods" ? food : restaurant;
  const fields = id ? schema.partial().extend({ archived: z.boolean().optional() }).parse(input) : schema.parse(input);
  if (!Object.keys(fields).length) throw new ApiError(400, "EMPTY_PATCH", "تغییری وارد نشده است.");
  const db = database();
  return db.transaction(() => {
    const old = id ? get(table, id) : undefined;
    const name = fields.name ?? old?.name;
    if (!name) throw new ApiError(400, "NAME_REQUIRED", "نام را وارد کنید.");
    const description = fields.description === undefined ? old?.description ?? null : fields.description || null;
    const url = "locationUrl" in fields ? fields.locationUrl ?? null : old?.locationUrl ?? null;
    const image = "imagePath" in fields ? null : old?.imagePath ?? null;
    const archived = "archived" in fields ? Boolean(fields.archived) : old?.archived ?? false;
    if (old && old.name === name && old.description === description && old.archived === archived &&
        old.locationUrl === url && old.imagePath === image) return old;

    if (table === "foods" && old?.name !== name &&
        db.prepare(`SELECT 1 FROM foods c WHERE ${searchName}=lower(?) AND id<>?`).get(normalize(name), id ?? 0)) {
      throw new ApiError(409, "DUPLICATE_FOOD", "این غذا قبلاً ثبت شده است.");
    }
    const extra = table === "foods" ? "image_path" : "location_url";
    const value = table === "foods" ? image : url;
    const savedId = id ?? Number(db.prepare(`INSERT INTO ${table}(name,description,${extra},created_by)
      VALUES (?,?,?,?)`).run(name, description, value, actor).lastInsertRowid);
    if (id) db.prepare(`UPDATE ${table} SET name=?,description=?,${extra}=?,archived=? WHERE id=?`)
      .run(name, description, value, Number(archived), id);

    const verb = !old ? "اضافه کرد" : archived !== old.archived ?
      (archived ? "بایگانی کرد" : "برگرداند") : "ویرایش کرد";
    const isFood = table === "foods";
    activity(actor, isFood ? "food" : "restaurant", savedId, old ? "updated" : "created",
      `${isFood ? "غذای" : "رستوران"} «${name}» را ${verb}.`);
    return get(table, savedId);
  }).immediate();
}
