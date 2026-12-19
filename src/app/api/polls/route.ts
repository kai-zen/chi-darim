import { polls, createPoll } from "@/lib/server/polls";
import { noStore } from "@/lib/server/errors";
import { failure, createRoute } from "@/lib/server/requests";

export function GET(request: Request) {
  try {
    const data = polls(Object.fromEntries(new URL(request.url).searchParams));
    return Response.json({ data }, { headers: noStore });
  } catch (error) { return failure(error); }
}

export const POST = createRoute(createPoll);
