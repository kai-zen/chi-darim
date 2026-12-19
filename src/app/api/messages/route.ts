import { messages, sendText } from "@/lib/server/messages";
import { body, failure, listRoute } from "@/lib/server/requests";
import { requireActor } from "@/lib/server/users";

export const GET = listRoute(messages);

export async function POST(request: Request) {
  try {
    const { data, status } = sendText(requireActor(request), await body(request));
    return Response.json({ data }, { status });
  } catch (error) { return failure(error); }
}
