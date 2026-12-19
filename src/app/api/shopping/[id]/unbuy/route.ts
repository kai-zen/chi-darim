import { editRoute } from "@/lib/server/requests";
import { updateItem } from "@/lib/server/shopping";

export const POST = editRoute(updateItem("unbuy"), true);
