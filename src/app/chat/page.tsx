"use client";

import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { ArrowDown, Send } from "lucide-react";
import { Actor, Avatar, Family, SwitchingProfile } from "@/components/family-shell";
import {
  ActivityDialog,
  ActivityLink,
  type Selection,
} from "@/components/chat-activity";
import { Button } from "@/components/ui";
import { api } from "@/lib/client/api";
import { startChat } from "@/lib/client/chat";
import { useChatRead } from "@/lib/client/unread";
import type { Message } from "@/lib/shared/messages";
import "./chat.css";

const dayFormat = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  dateStyle: "long",
});
const timeFormat = new Intl.DateTimeFormat("fa-IR", {
  timeStyle: "short",
});

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // randomUUID requires a secure context, but getRandomValues also works on a private HTTP LAN.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (b, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0"),
  ).join("");
}

export default function Chat() {
  const actor = useContext(Actor)!;
  const users = useContext(Family);
  const switching = useContext(SwitchingProfile);
  const client = useQueryClient();
  const pathname = usePathname();
  const [rows, setRows] = useState<Message[]>([]);
  const [selected, select] = useState<Selection>();
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const [draft, setDraft] = useState("");
  const retry = useRef<{ body: string; clientId: string } | null>(null);
  const feed = useRef<ReturnType<typeof startChat> | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const messages = useRef(new Map<number, Message>());
  const [following, setFollowing] = useState(true);
  const [throughId, setThroughId] = useState(0);
  const anchor = useRef<{ node: HTMLElement; top: number } | null>(null);

  useChatRead(actor.id, throughId, pathname === "/chat" && following && !selected && !switching);

  const receive = useCallback((page: Message[], older: boolean) => {
    const index = messages.current;
    const fresh = page.filter((row) => !index.has(row.id));
    if (!fresh.length) return;
    if (older) {
      const first = log.current?.querySelector<HTMLElement>("[data-message]");
      if (first)
        anchor.current = {
          node: first,
          top: first.getBoundingClientRect().top,
        };
    }
    for (const row of fresh) index.set(row.id, row);
    setRows([...index.values()].sort((a, b) => a.id - b.id));
  }, []);

  const receivePage = useEffectEvent((page: Message[], older: boolean) => {
    receive(page, older);
    setReady(true);
    // A send response can skip incoming messages still waiting in the feed.
    // Only advance through pages retrieved in order by the reader.
    if (!older && page.length) {
      setThroughId(page[page.length - 1].id);
      if (!following && page.some(row => row.userId !== actor.id)) setUnseen(true);
    }
  });

  useEffect(() => {
    if (pathname !== "/chat") return;
    const reader = startChat(client, {
      receive: receivePage,
      history: setHistory,
      loading: setBusy,
      failure: setFailed,
    });
    feed.current = reader;
    return () => {
      reader.stop();
      feed.current = null;
    };
  }, [client, pathname]);

  useLayoutEffect(() => {
    const list = log.current;
    if (!list) return;
    // Keep the latest message in view on resize unless someone is reading history.
    const observer = new ResizeObserver(() => {
      if (following && !anchor.current)
        list.scrollTop = list.scrollHeight;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [following]);

  useLayoutEffect(() => {
    const list = log.current;
    if (!list) return;
    if (anchor.current) {
      const { node, top } = anchor.current;
      list.scrollTop += node.getBoundingClientRect().top - top;
      anchor.current = null;
    } else if (following) list.scrollTop = list.scrollHeight;
  }, [rows, history, following]);

  const send = useMutation({
    mutationFn: (body: { body: string; clientId: string }) =>
      api<Message>("/api/messages", {
        method: "POST",
        actorId: actor.id,
        body,
      }),
    retry: false,
    onSuccess(message) {
      receive([message], false);
      setDraft("");
      retry.current = null;
    },
  });

  return (
    <section className="chat">
      <div className="line">
        <h1>گپ خانوادگی</h1>
        {failed && (
          <div role="alert">
            اتصال برقرار نیست{" "}
            <Button
              className="text-action"
              onClick={() => feed.current?.retry()}
            >
              تلاش دوباره
            </Button>
          </div>
        )}
      </div>
      <div className="chat-frame">
        <div
          className="chat-log"
          ref={log}
          role="log"
          aria-label="پیام‌های خانواده"
          tabIndex={0}
          onScroll={(event) => {
            const el = event.currentTarget;
            const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 4;
            setFollowing(atBottom);
            if (atBottom) setUnseen(false);
          }}
        >
          {history && (
            <Button
              className="older"
              disabled={busy}
              onClick={() => feed.current?.older()}
            >
              پیام‌های قدیمی‌تر
            </Button>
          )}
          {!ready && !failed && (
            <p className="loading" role="status">
              در حال دریافت پیام‌ها…
            </p>
          )}
          {ready && !rows.length && (
            <p className="empty">اولین پیام خانواده را بنویسید.</p>
          )}
          {rows.map((row, index) => {
            const user = users.find((member) => member.id === row.userId)!;
            const event = row.kind === "event";
            const mine = row.userId === actor.id;
            const sent = new Date(row.createdAt);
            const day = dayFormat.format(sent);
            const previous = rows[index - 1];
            const newDay =
              !previous || day !== dayFormat.format(new Date(previous.createdAt));
            return (
              <Fragment key={row.id}>
                {newDay && <div className="chat-day">{day}</div>}
                <article
                  data-message={row.id}
                  className={`${event ? "activity" : "bubble"} ${mine ? "mine" : "incoming"}`}
                >
                  {!mine && <Avatar user={user} />}
                  <div className="author">
                    <strong>
                      {user.name}{mine && " (شما)"}
                    </strong>
                    <time dateTime={row.createdAt} title={day}>
                      {timeFormat.format(sent)}
                    </time>
                  </div>
                  <div className="message-text" dir="auto">
                    {row.body}
                  </div>
                  {event && (
                    <ActivityLink
                      type={row.targetType}
                      id={row.targetId}
                      open={select}
                    />
                  )}
                </article>
              </Fragment>
            );
          })}
        </div>
        {unseen && (
          <Button
            className="jump"
            onClick={() => {
              if (log.current) log.current.scrollTop = log.current.scrollHeight;
              setFollowing(true);
              setUnseen(false);
            }}
          >
            <ArrowDown size={16} />
            پیام جدید
          </Button>
        )}
      </div>
      {send.error && (
        <div role="alert">
          ارسال تأیید نشد. برای تلاش دوباره، پیام را دوباره بفرستید.
        </div>
      )}
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          const body = draft.trim();
          if (!ready || !body || send.isPending) return;
          if (retry.current?.body !== body)
            retry.current = { body, clientId: uuid() };
          send.mutate(retry.current);
        }}
      >
        <textarea
          rows={1}
          maxLength={2000}
          aria-label="متن پیام"
          placeholder="پیام بنویسید…"
          value={draft}
          disabled={send.isPending}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button
          type="submit"
          disabled={!ready || !draft.trim() || send.isPending}
        >
          <Send size={18} />
          {send.isPending ? "در حال ارسال" : "ارسال"}
        </Button>
      </form>
      {selected && (
        <ActivityDialog target={selected} dismiss={() => select(undefined)} />
      )}
    </section>
  );
}
