import "server-only";
import { z } from "zod";
import type { Page } from "@/lib/shared/meals";
import { ApiError, errorResponse, noStore } from "./errors";
import { requireActor } from "./users";

export const title = z.string().trim().min(1).max(120);
export const note = z.string().trim().max(500).nullish();
export const locationUrl = z.string().trim().max(2048).pipe(z.url({ protocol: /^https?$/ })).nullish();
const integer = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive());
export const pagination = {
  beforeId: integer.optional(),
  limit: integer.pipe(z.number().max(100)).default(50),
};

export function page<T extends { id: number }>(rows: T[], limit: number): Page<T> {
  const data = rows.slice(0, limit);
  return { data, page: { hasMore: rows.length > limit, nextCursor: data.at(-1)?.id ?? null } };
}

export function failure(error: unknown) {
  if (error instanceof z.ZodError) {
    return errorResponse(new ApiError(400, "INVALID_INPUT", "اطلاعات واردشده را بررسی کنید."));
  }
  return errorResponse(error);
}

export function listRoute(list: (query: unknown) => Page<{ id: number }>) {
  return (request: Request) => {
    try {
      return Response.json(list(Object.fromEntries(new URL(request.url).searchParams)), { headers: noStore });
    } catch (error) { return failure(error); }
  };
}

export async function body(request: Request, allowEmpty = false) {
  try {
    const text = await request.text();
    return allowEmpty && !text ? {} : JSON.parse(text);
  }
  catch { throw new ApiError(400, "INVALID_JSON", "درخواست نامعتبر است."); }
}

export function detailRoute(read: (id: number) => unknown) {
  return async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    try {
      const id = integer.parse((await context.params).id);
      return Response.json({ data: read(id) }, { headers: noStore });
    } catch (error) { return failure(error); }
  };
}

export function createRoute(create: (actor: number, input: unknown) => unknown) {
  return async (request: Request) => {
    try {
      const data = create(requireActor(request), await body(request));
      return Response.json({ data }, { status: 201 });
    } catch (error) { return failure(error); }
  };
}

export function editRoute(edit: (actor: number, input: unknown, id: number) => unknown, allowEmpty = false) {
  return async (request: Request, context: { params: Promise<{ id: string }> }) => {
    try {
      const id = integer.parse((await context.params).id);
      return Response.json({ data: edit(requireActor(request), await body(request, allowEmpty), id) });
    } catch (error) { return failure(error); }
  };
}
