import { useEffect, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

const path = "/api/messages/unread";
const unreadKey = (actorId: number) => ["unread", actorId];

function subscribe(update: () => void) {
  document.addEventListener("visibilitychange", update);
  return () => document.removeEventListener("visibilitychange", update);
}

function useVisible() {
  return useSyncExternalStore(subscribe, () => document.visibilityState === "visible", () => false);
}

export function useUnreadCount(actorId: number, enabled: boolean) {
  const visible = useVisible();
  return useQuery({
    queryKey: unreadKey(actorId),
    queryFn: ({ signal }) => api<number>(path, { method: "GET", actorId }, signal),
    enabled: enabled && visible,
    refetchInterval: 5000,
    retry: false,
  }).data;
}

export function useChatRead(actorId: number, throughId: number, reading: boolean) {
  const client = useQueryClient();
  const visible = useVisible();
  // While reading history the badge stays live, even on a second device.
  useUnreadCount(actorId, !reading);
  const { mutate } = useMutation({
    scope: { id: "chat-read" },
    mutationFn: (id: number) =>
      api<number>(path, { method: "PUT", actorId, body: { throughId: id } }),
    retry: 2,
    async onSuccess(count) {
      const queryKey = unreadKey(actorId);
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, count);
      void client.invalidateQueries({ queryKey });
    },
  });

  useEffect(() => {
    if (reading && visible && throughId) mutate(throughId);
  }, [mutate, reading, throughId, visible]);
}
