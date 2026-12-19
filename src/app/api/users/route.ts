import { users } from "@/lib/server/users";
import { errorResponse, noStore } from "@/lib/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  try {
    return Response.json({ data: users() }, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}
