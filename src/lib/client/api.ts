import type { ApiResult } from "@/lib/shared/contracts";
import type { Page } from "@/lib/shared/meals";
import type { PlanEntry } from "@/lib/shared/plan";
import { addDays } from "@/lib/shared/date";

type Write = { method: "POST" | "PUT" | "PATCH" | "DELETE"; actorId: number; body?: unknown };
type Read = { method: "GET"; actorId: number };

async function request<T>(path: `/api/${string}`, action?: Write | Read, signal?: AbortSignal) {
  const response = await fetch(path, action && action.method !== "GET" ? {
    method: action.method,
    headers: { "Content-Type": "application/json", "X-Actor-Id": String(action.actorId) },
    body: JSON.stringify(action.body),
  } : {
    cache: "no-store", signal,
    headers: action && { "X-Actor-Id": String(action.actorId) },
  });
  const result: ApiResult<T> = await response.json();
  if ("error" in result) throw Object.assign(new Error(result.error.message), { code: result.error.code });
  if (!response.ok) throw new Error("درخواست انجام نشد.");
  return { result, headers: response.headers };
}

export async function api<T>(path: `/api/${string}`, action?: Write | Read, signal?: AbortSignal): Promise<T> {
  return (await request<T>(path, action, signal)).result.data;
}

export async function apiPage<T>(path: `/api/${string}`, signal?: AbortSignal): Promise<Page<T>> {
  return (await request<T[]>(path, undefined, signal)).result as Page<T>;
}

export async function planWeek(from: string | null) {
  const { result, headers } = await request<PlanEntry[]>(from ?
    `/api/plan?from=${from}&to=${addDays(from, 6)}` : "/api/plan");
  const today = headers.get("X-Family-Date");
  if (!today) throw new Error("تاریخ خانواده دریافت نشد.");
  return { entries: result.data, today };
}
