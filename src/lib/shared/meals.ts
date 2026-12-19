export type Catalog = "foods" | "restaurants";
export const kinds = { home: "خونگی", out: "بیرون", delivery: "سفارش" };
export type Kind = keyof typeof kinds;
export type Page<T> = { data: T[]; page: { hasMore: boolean; nextCursor: number | null } };

type Attribution = {
  id: number;
  createdBy: number;
  creatorName: string;
  createdAt: string;
  locationUrl: string | null;
};

export type Item = Attribution & {
  name: string;
  description: string | null;
  imagePath: string | null;
  archived: boolean;
};

export type Proposal = Attribution & {
  title: string;
  kind: Kind;
  foodId: number | null;
  restaurantId: number | null;
  note: string | null;
  proposedDate: string | null;
  proposedSlot: "lunch" | "dinner" | null;
  proposedTime: string | null;
  state: "active" | "withdrawn" | "archived";
};
