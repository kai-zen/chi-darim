import { writePlan } from "@/lib/server/plan";
import { body, failure } from "@/lib/server/requests";
import { requireActor } from "@/lib/server/users";

type Context = { params: Promise<{ date: string; slot: string }> };

function handler(method: "PUT" | "PATCH") {
  return async (request: Request, context: Context) => {
    try {
      const { data, status } = writePlan(method, requireActor(request), await context.params, await body(request));
      return Response.json({ data }, { status });
    } catch (error) { return failure(error); }
  };
}

export const PUT = handler("PUT");
export const PATCH = handler("PATCH");
