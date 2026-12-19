export type Message = {
  id: number;
  userId: number;
  kind: "text" | "event";
  body: string;
  createdAt: string;
  clientId: string | null;
  eventType: string | null;
  targetType: string | null;
  targetId: number | null;
};
