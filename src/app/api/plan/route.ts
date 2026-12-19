import { readPlan } from "@/lib/server/plan";
import { noStore } from "@/lib/server/errors";
import { failure } from "@/lib/server/requests";

export function GET(request: Request) {
  try {
    const { data, today } = readPlan(Object.fromEntries(new URL(request.url).searchParams));
    return Response.json({ data }, { headers: { ...noStore, "X-Family-Date": today } });
  } catch (error) { return failure(error); }
}
