import { editRoute } from "@/lib/server/requests";
import { saveItem } from "@/lib/server/catalog";

export const PATCH = editRoute((actor, input, id) => saveItem("restaurants", actor, input, id));
