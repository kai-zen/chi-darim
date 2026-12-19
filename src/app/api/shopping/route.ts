import { createRoute, listRoute } from "@/lib/server/requests";
import { addItem, shopping } from "@/lib/server/shopping";

export const GET = listRoute(shopping);
export const POST = createRoute(addItem);
