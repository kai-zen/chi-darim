import "server-only";
import { z } from "zod";
import { noStore } from "./errors";
import { body, failure } from "./requests";
import { requireActor } from "./users";
import { readPoll, updatePoll, type Action } from "./polls";

type Context = { params: Promise<{ id: string }> };
const identifier = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive());

export function pollRoute(action: Action | "get") {
  return async (request: Request, context: Context) => {
    try {
      const id = identifier.parse((await context.params).id);
      if (action === "get") return Response.json({ data: readPoll(id) }, { headers: noStore });
      const actor = requireActor(request);
      const input = await body(request, action === "cancel" || action === "retract");
      const data = updatePoll(action, id, actor, input);
      return Response.json({ data }, { status: action === "offer" ? 201 : 200 });
    } catch (error) { return failure(error); }
  };
}
