import { editRoute } from "@/lib/server/requests";
import { updateItem } from "@/lib/server/shopping";

export const PATCH = editRoute(updateItem("edit"));
export const DELETE = editRoute(updateItem("remove"), true);
