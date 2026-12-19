import { detailRoute, editRoute } from "@/lib/server/requests";
import { readShoppingItem, updateItem } from "@/lib/server/shopping";

export const GET = detailRoute(readShoppingItem);
export const PATCH = editRoute(updateItem("edit"));
export const DELETE = editRoute(updateItem("remove"), true);
