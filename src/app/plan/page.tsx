"use client";

import { Suspense, useContext, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Moon, Plus, Sun } from "lucide-react";
import { Actor } from "@/components/family-shell";
import { PollBuilder, PollCard, usePolls } from "@/components/polls";
import { Button, Dialog } from "@/components/ui";
import { ProposalForm } from "@/components/proposal-form";
import { Results, useFeedback, useList } from "@/components/meal-ui";
import { api, planWeek } from "@/lib/client/api";
import { addDays, jalali, weekOf } from "@/lib/shared/date";
import { kinds, type Proposal } from "@/lib/shared/meals";
import { slots, statuses, type PlanEntry, type PlanState, type Slot } from "@/lib/shared/plan";
import "./plan.css";

const weekdays = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
type Address = { date: string; slot: Slot };
type Change = { proposalId: number; replaceExistingPlan: boolean } | { state: PlanState };

function Choices({ date, slot, choose, create }: Address & {
  choose: (p: Proposal) => void; create: () => void;
}) {
  const list = useList<Proposal>("proposals", { state: "active" });
  const eligible = list.rows.filter(p => !p.proposedDate || (p.proposedDate === date && p.proposedSlot === slot));
  return <>
    <Button className="outline" onClick={create}>پیشنهاد جدید</Button>
    <Results list={list} empty="هنوز پیشنهادی ثبت نشده است.">
      {!eligible.length && <p>در این صفحه پیشنهاد مناسبی برای این وعده نیست.</p>}
      {eligible.map(p => <Button className="plan-option" key={p.id} onClick={() => choose(p)}>
        <strong>{p.title}</strong><small>{kinds[p.kind]} · پیشنهاد {p.creatorName}</small>
      </Button>)}
    </Results>
  </>;
}

function MealDialog({ address, entry, close, done }: {
  address: Address; entry?: PlanEntry; close: () => void; done: (message: string) => void;
}) {
  const { date, slot } = address;
  const [mode, setMode] = useState<"actions" | "select" | "new">(entry ? "actions" : "select");
  const [choice, choose] = useState<Proposal>();
  const [cancel, confirmCancel] = useState(false);
  const actor = useContext(Actor)!;
  const client = useQueryClient();
  const refresh = async () => {
    await Promise.all(["plan", "home", "polls"].map(key => client.invalidateQueries({ queryKey: [key] })));
  };
  const save = useMutation({
    mutationFn: (body: Change) => api<PlanEntry>(`/api/plan/${date}/${slot}`, {
      method: "state" in body ? "PATCH" : "PUT", actorId: actor.id, body,
    }),
    retry: false,
    onSuccess: async () => { await refresh(); done("برنامه به‌روز شد."); },
    onError: async () => {
      choose(undefined);
      confirmCancel(false);
      await refresh();
    },
  });
  const select = () => { choose(undefined); setMode("select"); };
  if (mode === "new") return <ProposalForm initial="home" meal={address} close={select} done={select} />;
  return <Dialog title={slots[slot] + " · " + jalali(date)} dismiss={close} busy={save.isPending}>
    <fieldset className="meal-actions" disabled={save.isPending}>
      {save.error && <p role="alert">{"code" in save.error ? save.error.message : "نتیجه مشخص نیست. برنامه را دوباره بررسی کنید."}</p>}
      {choice ? <>
        <p>{entry ? <>«{choice.title}» جایگزین «{entry.title}» شود؟</> : <>«{choice.title}» برای این وعده ثبت شود؟</>}</p>
        <Button onClick={() => save.mutate({ proposalId: choice.id, replaceExistingPlan: !!entry })}>
          {entry ? "تأیید جایگزینی" : "ثبت در برنامه"}
        </Button>
        <Button className="text-action" onClick={select}>بازگشت</Button>
      </> : cancel ? <>
        <p>وعدهٔ «{entry?.title}» لغو شود؟</p>
        <Button onClick={() => save.mutate({ state: "cancelled" })}>تأیید لغو</Button>
        <Button className="text-action" onClick={() => confirmCancel(false)}>بازگشت</Button>
      </> : mode === "select" || !entry ?
        <Choices {...address} choose={choose} create={() => setMode("new")} /> :
        <>
          <strong>{entry.title} · {statuses[entry.state]}</strong>
          {entry.state === "planned" ? <>
            <Button onClick={() => save.mutate({ state: "eaten" })}>خورده شد</Button>
            <Button className="text-action" onClick={() => confirmCancel(true)}>لغو وعده</Button>
          </> : <Button onClick={() => save.mutate({ state: "planned" })}>بازگرداندن به برنامه</Button>}
          {entry.state !== "eaten" && <Button className="outline" onClick={select}>تغییر غذا</Button>}
        </>}
    </fieldset>
  </Dialog>;
}

export default function Plan() {
  return <Suspense fallback={<p>در حال دریافت برنامه…</p>}><Week /></Suspense>;
}

function Week() {
  const requested = useSearchParams().get("date");
  const [from, go] = useState<string | null>(() =>
    requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && addDays(requested, 0) === requested ?
      weekOf(requested)[0] : null);
  const [editing, edit] = useState<Address>();
  const { toast, setMessage } = useFeedback();
  const plan = useQuery({ queryKey: ["plan", from], queryFn: () => planWeek(from), retry: false });
  const days = plan.data ? weekOf(from ?? plan.data.today) : [];
  const polls = usePolls(days[0], days[6]);
  const [start, build] = useState<string>();
  const positioned = useRef(false);
  useEffect(() => {
    if (!plan.data || positioned.current) return;
    positioned.current = true;
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [plan.data]);
  function entry(date: string, slot: Slot) {
    return plan.data?.entries.find(row => row.mealDate === date && row.mealSlot === slot);
  }
  return <section className="weekly">
    <div className="line"><h1>برنامه هفتگی</h1>
      <Button className="text-action" onClick={() => from ? go(null) : plan.refetch()}>این هفته</Button>
    </div>
    {plan.isPending && <p role="status">در حال دریافت برنامه…</p>}
    {plan.error && <p role="alert">{"code" in plan.error ? plan.error.message : "اتصال برقرار نیست"}
      <Button onClick={() => plan.refetch()}>تلاش دوباره</Button></p>}
    {plan.data && <>
      <div className="week-controls">
        <Button aria-label="هفته قبل" onClick={() => go(addDays(days[0], -7))}><ChevronRight /></Button>
        <strong>{jalali(days[0])} تا {jalali(days[6])}</strong>
        <Button aria-label="هفته بعد" onClick={() => go(addDays(days[0], 7))}><ChevronLeft /></Button>
      </div>
      {days.map((date, index) => <section key={date} id={"day-" + date} className="day" aria-current={date === plan.data.today ? "date" : undefined}>
        <h2>{weekdays[index]} <time dateTime={date}>{jalali(date)}</time>
          {date === plan.data.today && <span>امروز</span>}</h2>
        <div className="day-slots">
          {(["lunch","dinner"] as const).map(slot => {
            const meal = entry(date, slot);
            const Icon = slot === "lunch" ? Sun : Moon;
            return <Button key={slot} className="meal-slot" onClick={() => edit({ date, slot })}>
              <span className="slot-label"><Icon size={18}/>{slots[slot]}</span>
              {meal ? <span className="meal-detail">
                <strong>{meal.title}</strong>
                <span>{kinds[meal.kind]} · <b data-state={meal.state}>{statuses[meal.state]}</b></span>
                <span>ثبت {meal.creatorName} · آخرین تغییر {meal.updaterName}</span>
              </span> : <span className="schedule"><Plus size={17}/>انتخاب غذا</span>}
            </Button>;
          })}
        </div>
        {polls.data?.filter(p => p.state === "open" && p.mealDate === date).map(p =>
          <a className="day-poll" key={p.id} href={"#poll-" + p.id}>رأی‌گیری {slots[p.mealSlot]}</a>)}
        <Button className="day-poll" onClick={() => build(date)}>شروع رأی‌گیری</Button>
      </section>)}
      <section id="polls" className="poll-history">
        <h2>رأی‌گیری‌ها و سابقهٔ این هفته</h2>
        {polls.isError && <Button onClick={() => polls.refetch()}>دریافت دوبارهٔ رأی‌گیری‌ها</Button>}
        {polls.data?.length === 0 && <p>برای این هفته رأی‌گیری ثبت نشده است.</p>}
        {polls.data?.map(p => <div key={p.id} id={"poll-" + p.id}><PollCard poll={p} /></div>)}
      </section>
      {start && <PollBuilder date={start} dismiss={() => build(undefined)} />}
    </>}
    {editing && <MealDialog address={editing} entry={entry(editing.date, editing.slot)}
      close={() => edit(undefined)} done={message => { edit(undefined); setMessage(message); }} />}
    {toast}
  </section>;
}
