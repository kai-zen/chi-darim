import type { QueryClient } from "@tanstack/react-query";
import type { Message } from "@/lib/shared/messages";
import { apiPage } from "./api";

type Listener = {
  receive: (messages: Message[], older: boolean) => void;
  history: (available: boolean) => void;
  loading: (busy: boolean) => void;
  failure: (failed: boolean) => void;
};

const resources: Record<string, string[]> = {
  food: ["foods"], restaurant: ["restaurants"], shopping: ["shopping","home"],
  proposal: ["proposals","home"], poll: ["polls","home"], plan: ["plan","polls","home"],
};

function invalidate(client: QueryClient, rows: Message[]) {
  const changed = new Set<string>();
  const targets = new Set<string>();
  for (const row of rows) {
    if (row.kind !== "event" || !row.targetType || !row.targetId) continue;
    const affected = resources[row.targetType];
    if (!Array.isArray(affected)) continue;
    for (const resource of affected) changed.add(resource);
    targets.add(affected[0] + ":" + row.targetId);
  }
  // A poll embeds its current plan. Plan IDs and poll IDs are independent.
  if (changed.size) void client.invalidateQueries({
    predicate: ({ queryKey: [resource, id] }) => {
      if (typeof id !== "number") return changed.has(String(resource));
      return targets.has(resource + ":" + id) || (resource === "polls" && changed.has("plan"));
    },
    refetchType: "active",
  });
}

// A single reader owns both directions. POST responses never move the read cursor.
export function startChat(client: QueryClient, listener: Listener) {
  let latest: number | undefined;
  let oldest: number | null = null;
  let timer: number | undefined;
  let controller: AbortController | undefined;
  let readingHistory = false;
  let stopped = false;
  let resume = false;
  let delay = 5000;
  let due = 0;

  function visible() {
    return !stopped && document.visibilityState === "visible" && navigator.onLine;
  }

  async function read(older = false) {
    if (!visible() || controller || (older && !oldest)) return;
    window.clearTimeout(timer);
    const started = Date.now();
    readingHistory = older;
    controller = new AbortController();
    const { signal } = controller;
    listener.loading(true);
    try {
      do {
        const first = latest === undefined;
        const params = older ? "beforeId=" + oldest + "&limit=30" :
          first ? "limit=30" : "afterId=" + latest + "&limit=100";
        const result = await client.fetchQuery({
          queryKey: ["messages", params],
          queryFn: () => apiPage<Message>(`/api/messages?${params}`, signal),
          gcTime: 0, staleTime: 0, retry: false, networkMode: "always",
        });
        if (signal.aborted || !visible()) return;
        listener.receive(result.data, older);
        if (first || older) {
          oldest = result.page.hasMore ? result.page.nextCursor : null;
          listener.history(oldest !== null);
        }
        if (older) break;
        invalidate(client, result.data);
        latest = result.data.at(-1)?.id ?? latest ?? 0;
        delay = 5000;
        listener.failure(false);
        if (first || !result.page.hasMore || !result.data.length) break;
      } while (visible());
      if (!older) {
        // Keep the cadence independent of normal response latency. Skip missed ticks.
        const now = Date.now();
        due = started + delay > now ? started + delay : now + delay;
      }
    } catch {
      if (!signal.aborted && !stopped) {
        listener.failure(true);
        delay = Math.min(delay * 2, 60000);
        due = Date.now() + delay;
      }
    } finally {
      controller = undefined;
      if (!stopped) listener.loading(false);
      if (visible()) {
        const wait = resume ? 0 : Math.max(0, due - Date.now());
        resume = false;
        timer = window.setTimeout(() => void read(), wait);
      }
    }
  }

  function pause() {
    resume = false;
    window.clearTimeout(timer);
    controller?.abort();
  }

  function wake() {
    if (!visible()) {
      pause();
      if (!navigator.onLine && !stopped) listener.failure(true);
    } else if (controller) {
      // A visibility change can race abort completion. Coalesce focus events.
      if (controller.signal.aborted || readingHistory) resume = true;
    } else {
      void read();
    }
  }

  document.addEventListener("visibilitychange", wake);
  window.addEventListener("focus", wake);
  window.addEventListener("online", wake);
  window.addEventListener("offline", wake);
  queueMicrotask(wake);
  return {
    older: () => void read(true),
    retry: wake,
    stop() {
      stopped = true;
      pause();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", wake);
    },
  };
}
