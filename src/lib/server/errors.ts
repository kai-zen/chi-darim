import "server-only";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export const noStore = { "Cache-Control": "no-store" };

export function errorResponse(cause: unknown) {
  const busy = cause instanceof Error && "code" in cause && cause.code === "SQLITE_BUSY";
  const { status, code, message } = cause instanceof ApiError ? cause :
    busy ? new ApiError(503, "DB_BUSY", "کمی بعد دوباره تلاش کنید.") :
      new ApiError(500, "INTERNAL_ERROR", "خطایی در سرور رخ داد.");
  return Response.json({ error: { code, message } }, { status, headers: noStore });
}
