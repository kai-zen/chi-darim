import { pollRoute } from "@/lib/server/poll-routes";

export const PUT = pollRoute("vote");
export const DELETE = pollRoute("retract");
