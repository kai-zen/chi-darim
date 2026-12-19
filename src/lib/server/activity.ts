import "server-only";
import { database } from "./db";

export function activity(actor: number, target: "food" | "restaurant" | "proposal" | "plan",
  id: number, action: "created" | "updated" | "withdrawn" | "archived" | "changed" | "state_changed", detail: string) {
  const db = database();
  if (!db.inTransaction) throw new Error("Activity must share the mutation transaction");
  const name = db.prepare("SELECT name FROM users WHERE id=?").pluck().get(actor);
  db.prepare(`INSERT INTO messages(user_id,kind,body,event_type,target_type,target_id)
    VALUES (?, 'event', ?, ?, ?, ?)`).run(actor, name + " " + detail, target + "." + action, target, id);
}
