import "server-only";
import { z } from "zod";
import type { Profile } from "@/lib/shared/contracts";
import { database } from "./db";
import { ApiError } from "./errors";

export function users() {
  return database().prepare<[], Profile>(
    "SELECT id, name, role, avatar_key AS avatarKey FROM users ORDER BY id"
  ).all();
}

const actorHeader = z.string().regex(/^[1-4]$/);
export function requireActor(request: Request) {
  const actor = actorHeader.safeParse(request.headers.get("X-Actor-Id"));
  if (!actor.success || !database().prepare("SELECT id FROM users WHERE id = ?").get(Number(actor.data))) {
    throw new ApiError(400, "INVALID_ACTOR", "کاربر معتبر نیست.");
  }
  return Number(actor.data);
}
