import type { ApiResult } from "@/lib/shared/contracts";

type Write = { method: "POST" | "PUT" | "PATCH" | "DELETE"; actorId: number; body?: unknown };

export async function api<T>(path: `/api/${string}`, write?: Write): Promise<T> {
  const response = await fetch(path, write ? {
    method: write.method,
    headers: { "Content-Type": "application/json", "X-Actor-Id": String(write.actorId) },
    body: JSON.stringify(write.body),
  } : { cache: "no-store" });
  const result: ApiResult<T> = await response.json();
  if ("error" in result) throw Object.assign(new Error(result.error.message), { code: result.error.code });
  if (!response.ok) throw new Error("درخواست انجام نشد.");
  return result.data;
}
