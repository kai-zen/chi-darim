import { noStore } from "@/lib/server/errors";
import { markRead, unreadCount } from "@/lib/server/messages";
import { body, failure } from "@/lib/server/requests";
import { requireActor } from "@/lib/server/users";

export function GET(request: Request) {
  try {
    const data = unreadCount(requireActor(request));
    return Response.json({ data }, { headers: noStore });
  } catch (error) { return failure(error); }
}

export async function PUT(request: Request) {
  try {
    const data = markRead(requireActor(request), await body(request));
    return Response.json({ data });
  } catch (error) { return failure(error); }
}
