import type { Kind } from "./meals";

export const slots = { lunch: "ناهار", dinner: "شام" };
export type Slot = keyof typeof slots;
export const statuses = { planned: "برنامه‌ریزی شده", eaten: "خورده شد", cancelled: "لغو شده" };
export type PlanState = keyof typeof statuses;
export type PlanEntry = {
  id: number;
  mealDate: string;
  mealSlot: Slot;
  proposalId: number;
  title: string;
  kind: Kind;
  proposedTime: string | null;
  sourcePollId: number | null;
  state: PlanState;
  createdBy: number;
  creatorName: string;
  updatedBy: number;
  updaterName: string;
  createdAt: string;
  updatedAt: string;
};
