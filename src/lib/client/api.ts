import type { ApiResult } from "@/lib/shared/contracts";
import type { Page } from "@/lib/shared/meals";

type Write = { method: "POST" | "PUT" | "PATCH" | "DELETE"; actorId: number; body?: unknown };

async function request<T>(path: `/api/${string}`, write?: Write) {
  const response = await fetch(path, write ? {
    method: write.method,
    headers: { "Content-Type": "application/json", "X-Actor-Id": String(write.actorId) },
    body: JSON.stringify(write.body),
  } : { cache: "no-store" });
  const result: ApiResult<T> = await response.json();
  if ("error" in result) throw Object.assign(new Error(result.error.message), { code: result.error.code });
  if (!response.ok) throw new Error("درخواست انجام نشد.");
  return result;
}

export async function api<T>(path: `/api/${string}`, write?: Write): Promise<T> {
  return (await request<T>(path, write)).data;
}

export async function apiPage<T>(path: `/api/${string}`): Promise<Page<T>> {
  return await request<T[]>(path) as Page<T>;
}
