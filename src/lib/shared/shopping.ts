export type ShoppingItem = {
  id: number;
  name: string;
  quantity: string | null;
  note: string | null;
  createdBy: number;
  creatorName: string;
  createdAt: string;
  updatedBy: number;
  updatedAt: string;
  boughtBy: number | null;
  buyerName: string | null;
  boughtAt: string | null;
  removedBy: number | null;
  removerName: string | null;
  removedAt: string | null;
};
