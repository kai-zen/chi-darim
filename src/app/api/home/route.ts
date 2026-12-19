import { home } from "@/lib/server/home";
import { noStore } from "@/lib/server/errors";
import { failure } from "@/lib/server/requests";

export function GET(request: Request) {
  try {
    const data = home(Object.fromEntries(new URL(request.url).searchParams));
    return Response.json({ data }, { headers: noStore });
  } catch (error) { return failure(error); }
}
