import { editRoute } from "@/lib/server/requests";
import { changeProposal } from "@/lib/server/proposals";

export const PATCH = editRoute(changeProposal);
