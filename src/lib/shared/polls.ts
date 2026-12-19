import type { Kind, Proposal } from "./meals";
import type { PlanEntry, Slot } from "./plan";
import type { ShoppingItem } from "./shopping";

export type Option = {
  id: number; proposalId: number; title: string; kind: Kind;
  proposedBy: number; proposerName: string; addedBy: number; offererName: string;
  voters: { id: number; name: string }[]; count: number;
};
export type Poll = {
  id: number; mealDate: string; mealSlot: Slot; state: "open" | "cancelled" | "closed";
  createdBy: number; creatorName: string; createdAt: string;
  closedBy: number | null; closerName: string | null; closedAt: string | null;
  winningOptionId: number | null; options: Option[]; voteCount: number;
  existingPlan: Pick<PlanEntry, "id" | "title" | "state" | "updatedAt"> | null;
};
export type HomeSummary = {
  date: string; todayPlan: PlanEntry[]; upcomingPlan: PlanEntry[];
  nextMeal: { date: string; slot: Slot };
  shoppingPreview: ShoppingItem[];
  openPolls: Poll[]; proposals: Proposal[]; shoppingPendingCount: number;
};
