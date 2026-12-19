import { createRoute, listRoute } from "@/lib/server/requests";
import { proposals, createProposal } from "@/lib/server/proposals";

export const GET = listRoute(proposals);
export const POST = createRoute(createProposal);
