import { detailRoute, editRoute } from "@/lib/server/requests";
import { changeProposal, readProposal } from "@/lib/server/proposals";

export const GET = detailRoute(readProposal);
export const PATCH = editRoute(changeProposal);
