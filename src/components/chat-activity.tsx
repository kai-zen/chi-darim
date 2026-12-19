"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, CookingPot, ShoppingBasket, Vote } from "lucide-react";
import { api, planWeek } from "@/lib/client/api";
import { jalali } from "@/lib/shared/date";
import { kinds, type Proposal } from "@/lib/shared/meals";
import { slots, type Slot } from "@/lib/shared/plan";
import type { Poll } from "@/lib/shared/polls";
import type { ShoppingItem } from "@/lib/shared/shopping";
import { MapLink } from "./meal-ui";
import { MealDialog } from "./meal-dialog";
import { PollBuilder, PollCard } from "./polls";
import { ShoppingCard, useShoppingWrite } from "./shopping";
import { Button, Dialog } from "./ui";

const targets = {
  proposal: { label: "پیشنهاد غذا", icon: CookingPot },
  poll: { label: "رأی‌گیری", icon: Vote },
  shopping: { label: "قلم خرید", icon: ShoppingBasket },
};
type Target = keyof typeof targets;
export type Selection = { type: Target; id: number };

export function ActivityLink({
  type,
  id,
  open,
}: {
  type: string | null;
  id: number | null;
  open: (target: Selection) => void;
}) {
  if (!id || (type !== "proposal" && type !== "poll" && type !== "shopping"))
    return null;
  const { label, icon: Icon } = targets[type];
  return (
    <Button className="activity-link" onClick={() => open({ type, id })}>
      <Icon size={16} aria-hidden />
      مشاهدهٔ {label}
      <ChevronLeft size={16} aria-hidden />
    </Button>
  );
}

// Only the selected target mounts a query. Never enable actions from a previous opening.
function Current<T>({
  resource,
  id,
  children,
}: {
  resource: "polls" | "proposals" | "shopping";
  id: number;
  children: (value: T) => ReactNode;
}) {
  const query = useQuery({
    queryKey: [resource, id],
    queryFn: () => api<T>(`/api/${resource}/${id}`),
    retry: false,
    refetchOnMount: "always",
  });
  if (query.error)
    return (
      <>
        <p role="alert">
          {"code" in query.error
            ? query.error.message
            : "دریافت وضعیت فعلی ممکن نشد."}
        </p>
        <Button onClick={() => query.refetch()} disabled={query.isFetching}>
          تلاش دوباره
        </Button>
      </>
    );
  if (!query.isFetchedAfterMount || !query.data)
    return <p role="status">در حال دریافت وضعیت فعلی…</p>;
  return (
    <fieldset disabled={query.isFetching}>{children(query.data)}</fieldset>
  );
}

function ShoppingDetail({ item }: { item: ShoppingItem }) {
  const write = useShoppingWrite();
  return (
    <div className="meals groceries">
      <ShoppingCard item={item} write={write} />
      {write.error}
    </div>
  );
}

function ProposalDetail({
  proposal,
  dismiss,
}: {
  proposal: Proposal;
  dismiss: () => void;
}) {
  const [action, show] = useState<"plan" | "offer">();
  const [date, setDate] = useState(proposal.proposedDate);
  const [slot, setSlot] = useState<Slot>(proposal.proposedSlot ?? "lunch");
  const [confirm, setConfirm] = useState(false);
  const active = proposal.state === "active";
  const week = useQuery({
    queryKey: ["plan", date],
    queryFn: () => planWeek(date),
    enabled: active && (action === "plan" || (action === "offer" && !date)),
    retry: false,
  });
  const day = date ?? week.data?.today;
  const entry = week.data?.entries.find(
    (row) => row.mealDate === day && row.mealSlot === slot,
  );
  const back = () => {
    setConfirm(false);
    show(undefined);
  };
  return (
    <>
      <strong>
        {proposal.title} · {kinds[proposal.kind]}
      </strong>
      <span>پیشنهاد {proposal.creatorName}</span>
      {proposal.proposedDate && proposal.proposedSlot && (
        <span>
          {slots[proposal.proposedSlot]} · {jalali(proposal.proposedDate)}{" "}
          <bdi>{proposal.proposedTime}</bdi>
        </span>
      )}
      {proposal.note && <span className="message-text">{proposal.note}</span>}
      <MapLink url={proposal.locationUrl} />
      {!active ? (
        <strong>
          {proposal.state === "archived" ? "بایگانی شده" : "پس گرفته شده"}
        </strong>
      ) : !action ? (
        <>
          <Button onClick={() => show("plan")}>افزودن به برنامه</Button>
          <Button className="outline" onClick={() => show("offer")}>
            افزودن به رأی‌گیری
          </Button>
        </>
      ) : week.isError ? (
        <Button onClick={() => week.refetch()}>دریافت دوبارهٔ برنامه</Button>
      ) : !day ? (
        <span>در حال دریافت برنامه…</span>
      ) : action === "offer" ? (
        <PollBuilder date={day} proposal={proposal} dismiss={back} />
      ) : (
        <>
          {!proposal.proposedDate && (
            <>
              <label>
                تاریخ وعده
                <input
                  type="date"
                  dir="ltr"
                  max="9999-12-31"
                  value={day}
                  onChange={(event) => setDate(event.target.value || null)}
                />
              </label>
              <label>
                وعده
                <select
                  value={slot}
                  onChange={(event) => setSlot(event.target.value as Slot)}
                >
                  <option value="lunch">ناهار</option>
                  <option value="dinner">شام</option>
                </select>
              </label>
            </>
          )}
          {entry?.state === "eaten" ? (
            <p>این وعده خورده شده است. ابتدا آن را در برنامه برگردانید.</p>
          ) : (
            <Button disabled={week.isFetching} onClick={() => setConfirm(true)}>
              بررسی و ثبت
            </Button>
          )}
          <Button className="text-action" onClick={back}>
            بازگشت
          </Button>
          {confirm && (
            <MealDialog
              address={{ date: day, slot }}
              entry={entry}
              preset={proposal}
              close={() => setConfirm(false)}
              done={dismiss}
            />
          )}
        </>
      )}
    </>
  );
}

export function ActivityDialog({
  target,
  dismiss,
}: {
  target: Selection;
  dismiss: () => void;
}) {
  return (
    <Dialog title={targets[target.type].label} dismiss={dismiss}>
      {target.type === "poll" && (
        <Current<Poll> resource="polls" id={target.id}>
          {(poll) => <PollCard poll={poll} />}
        </Current>
      )}
      {target.type === "shopping" && (
        <Current<ShoppingItem> resource="shopping" id={target.id}>
          {(item) => <ShoppingDetail item={item} />}
        </Current>
      )}
      {target.type === "proposal" && (
        <Current<Proposal> resource="proposals" id={target.id}>
          {(proposal) => (
            <ProposalDetail proposal={proposal} dismiss={dismiss} />
          )}
        </Current>
      )}
    </Dialog>
  );
}
