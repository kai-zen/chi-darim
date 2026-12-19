import "server-only";
import Database from "better-sqlite3";

export function connect(create = false) {
  const path = process.env.DATABASE_PATH;
  if (!path) throw new Error("DATABASE_PATH is required");
  const db = new Database(path, { fileMustExist: !create });
  try {
    db.pragma("busy_timeout = 5000");
    db.pragma("foreign_keys = ON");
    db.pragma("journal_mode = WAL");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

const shared = globalThis as typeof globalThis & { familyDb?: Database.Database };
export function database() {
  return shared.familyDb ??= connect();
}
