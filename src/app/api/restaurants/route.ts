import { createRoute, listRoute } from "@/lib/server/requests";
import { catalog, saveItem } from "@/lib/server/catalog";

export const GET = listRoute(query => catalog("restaurants", query));
export const POST = createRoute((actor, input) => saveItem("restaurants", actor, input));
