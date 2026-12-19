"use client";

import { useContext, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Actor } from "./family-shell";
import { Button, Dialog } from "./ui";
import { Results, useList } from "./meal-ui";
import { ProposalForm } from "./proposal-form";
import { api } from "@/lib/client/api";
import { jalali } from "@/lib/shared/date";
import { kinds, type Proposal } from "@/lib/shared/meals";
import { slots, type Slot } from "@/lib/shared/plan";
import type { Poll } from "@/lib/shared/polls";

const digits = new Intl.NumberFormat("fa-IR");
const count = (n: number) => digits.format(n);

export function usePolls(from?: string, to?: string) {
  return useQuery({
    queryKey: ["polls", from, to], enabled: !!from && !!to, retry: false,
    queryFn: () => api<Poll[]>(`/api/polls?from=${from}&to=${to}`),
  });
}

function usePollWrite(done?: () => void) {
  const actor = useContext(Actor)!;
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", body }: {
      path: string; method?: "POST" | "PUT" | "DELETE"; body?: unknown;
    }) => api<Poll>(`/api/polls${path}`, { method, actorId: actor.id, body }),
    retry: false,
    onSettled: async (data) => {
      await Promise.all(["polls", "plan", "home"].map(key => client.invalidateQueries({ queryKey: [key] })));
      if (data) done?.();
    },
  });
}

function ErrorText({ error }: { error: Error | null }) {
  return error && <p role="alert">{"code" in error ? error.message : "اتصال برقرار نیست. فهرست را دوباره بررسی کنید."}</p>;
}

type BuilderProps = { date: string; slot?: Slot; proposal?: Proposal; poll?: Poll; dismiss: () => void };

export function PollBuilder({ date, slot = "lunch", proposal, poll, dismiss }: BuilderProps) {
  const [day, setDay] = useState(proposal?.proposedDate ?? date);
  const [meal, setMeal] = useState(proposal?.proposedSlot ?? slot);
  const [creating, create] = useState(false);
  const [ids, select] = useState<number[]>(proposal ? [proposal.id] : []);
  const list = useList<Proposal>("proposals", { state: "active" });
  const current = usePolls(day, day);
  const existing = current.data?.find(p => p.state === "open" && p.mealSlot === meal);
  const offered = (id: number) => existing?.options.some(o => o.proposalId === id);
  const eligible = list.rows.filter(p => (!p.proposedDate || p.proposedDate === day && p.proposedSlot === meal) && !offered(p.id));
  const selected = ids.filter(id => !offered(id));
  const save = usePollWrite(dismiss);
  const full = existing?.options.length === 8;
  const reset = () => select(proposal ? [proposal.id] : []);
  const back = () => create(false);
  if (creating) return <ProposalForm initial="home" meal={{ date: day, slot: meal }} close={back} done={back} />;
  return <Dialog title={existing ? "افزودن گزینه" : "شروع رأی‌گیری"} dismiss={dismiss} busy={save.isPending}>
    <fieldset disabled={save.isPending}>
      <label>تاریخ وعده<input type="date" dir="ltr" max="9999-12-31" value={day} disabled={!!poll || !!proposal?.proposedDate}
        onChange={e => { setDay(e.target.value); reset(); }} /></label>
      <label>وعده<select value={meal} disabled={!!poll || !!proposal?.proposedSlot}
        onChange={e => { setMeal(e.target.value as Slot); reset(); }}>
        <option value="lunch">ناهار</option><option value="dinner">شام</option>
      </select></label>
      {day && <strong>{slots[meal]} · {jalali(day)}</strong>}
      <ErrorText error={current.error} />
      {current.isError && <Button onClick={() => current.refetch()}>تلاش دوباره</Button>}
      {current.data && (poll && existing?.id !== poll.id ? <p>این رأی‌گیری دیگر باز نیست.</p> : full ?
        <p>هر هشت گزینه ثبت شده‌اند.</p> : <>
        <p>{existing ? "رأی‌گیری باز است. یک گزینه اضافه کنید." : "بین دو تا هشت پیشنهاد انتخاب کنید."}</p>
        {proposal && offered(proposal.id) && <p>این پیشنهاد قبلاً اضافه شده است.</p>}
        <Button className="outline" onClick={() => create(true)}>پیشنهاد جدید</Button>
        <Results list={list} empty="هنوز پیشنهادی ثبت نشده است.">
          {!eligible.length && <p>در این صفحه پیشنهاد دیگری برای این وعده نیست.</p>}
          {eligible.map(p => <Button className="poll-choice" key={p.id} aria-pressed={selected.includes(p.id)}
            disabled={!existing && selected.length >= 8 && !selected.includes(p.id)}
            onClick={() => select(existing ? [p.id] : selected.includes(p.id) ?
              selected.filter(id => id !== p.id) : [...selected, p.id])}>
            {p.title} · {kinds[p.kind]}<small>پیشنهاد {p.creatorName}</small>
          </Button>)}
        </Results>
        <Button disabled={current.isFetching || (existing ? selected.length !== 1 : selected.length < 2)}
          onClick={() => save.mutate(existing ?
            { path: "/" + existing.id + "/options", body: { proposalId: selected[0] } } :
            { path: "", body: { mealDate: day, mealSlot: meal, proposalIds: selected } })}>
          {existing ? "ثبت گزینه" : "ایجاد رأی‌گیری"}
        </Button>
      </>)}
      <ErrorText error={save.error} />
    </fieldset>
  </Dialog>;
}

function tally(poll: Poll) {
  const max = Math.max(...poll.options.map(o => o.count));
  return { max, tied: max > 0 && poll.options.filter(o => o.count === max).length > 1 };
}

function Finalize({ id, cancel, dismiss }: { id: number; cancel: boolean; dismiss: () => void }) {
  const current = useQuery({ queryKey: ["polls", id], queryFn: () => api<Poll>(`/api/polls/${id}`), retry: false });
  const [winner, choose] = useState<number>();
  const [approved, approve] = useState<string>();
  const save = usePollWrite(dismiss);
  const poll = current.data;
  const plan = poll?.existingPlan;
  const selected = poll?.options.find(o => o.id === winner);
  const stats = poll && tally(poll);
  const confirmed = !!plan && approved === plan.updatedAt;
  return <Dialog title={cancel ? "لغو رأی‌گیری" : "انتخاب برنده"} dismiss={dismiss} busy={save.isPending}>
    {current.isFetching && <p>در حال دریافت نتیجه…</p>}
    {current.isError && <Button onClick={() => current.refetch()}>تلاش دوباره</Button>}
    {poll && stats && (poll.state !== "open" ? <p>رأی‌گیری پایان یافته است.</p> :
      <fieldset disabled={save.isPending || current.isFetching || current.isError}>
        <strong>{slots[poll.mealSlot]} · {jalali(poll.mealDate)}</strong>
        {cancel ? <>
          <p>رأی‌گیری لغو شود؟ گزینه‌ها و رأی‌ها در سابقه می‌مانند.</p>
          <Button className="button danger" onClick={() => save.mutate({ path: "/" + id + "/cancel" })}>تأیید لغو رأی‌گیری</Button>
        </> : <>
          {poll.options.map(o => <Button className="poll-choice" key={o.id} aria-pressed={winner === o.id}
            onClick={() => { choose(o.id); approve(undefined); }}>{o.title} · {kinds[o.kind]} · {count(o.count)} رأی</Button>)}
          {!poll.voteCount && <p role="alert">هنوز کسی رأی نداده است. انتخاب شما بدون رأی ثبت می‌شود.</p>}
          {stats.tied && <p role="alert">رأی‌ها مساوی است. انتخاب شما نتیجه را تعیین می‌کند.</p>}
          {selected && selected.count < stats.max && <p role="alert">گزینهٔ انتخابی بیشترین رأی را ندارد.</p>}
          {plan?.state === "eaten" ? <p role="alert">ابتدا وعدهٔ خورده‌شده را در برنامه برگردانید.</p> :
            plan && <Button className="poll-choice" aria-pressed={confirmed}
              onClick={() => approve(confirmed ? undefined : plan.updatedAt)}>
              {confirmed ? "✓ " : ""}جایگزینی «{plan.title}» را تأیید می‌کنم</Button>}
          <Button disabled={!selected || (!!plan && !confirmed)}
            onClick={() => save.mutate({ path: "/" + id + "/close", body: { winningOptionId: winner, replaceExistingPlan: confirmed } })}>
            تأیید و ثبت در برنامه
          </Button>
        </>}
      </fieldset>)}
    <ErrorText error={save.error} />
  </Dialog>;
}

export function PollCard({ poll, heading }: { poll: Poll; heading?: ReactNode }) {
  const actor = useContext(Actor)!;
  const [mode, show] = useState<"offer" | "close" | "cancel">();
  const dismiss = () => show(undefined);
  const save = usePollWrite();
  const open = poll.state === "open";
  const { max, tied } = tally(poll);
  const myVote = poll.options.find(o => o.voters.some(v => v.id === actor.id));
  const vote = (optionId?: number) => save.mutate({
    path: "/" + poll.id + "/vote", method: optionId ? "PUT" : "DELETE", body: optionId ? { optionId } : undefined,
  });
  return <section className="poll-card" aria-busy={save.isPending}>
    <div className="line">{heading ?? <strong>{slots[poll.mealSlot]} · {jalali(poll.mealDate)}</strong>}
      <span className="badge">{count(poll.voteCount)} از ۴ رأی</span></div>
    <p>آغازگر {poll.creatorName} · {open ? (tied ? "تساوی" : "باز") :
      (poll.state === "closed" ? "بسته شده توسط " : "لغو شده توسط ") + poll.closerName}</p>
    {poll.options.map(o => <Button className="poll-choice" key={o.id} aria-pressed={myVote?.id === o.id}
      disabled={!open || save.isPending} onClick={() => vote(o.id)}>
      <span className="line"><strong>{o.id === poll.winningOptionId && "برنده · "}{o.title}</strong>
        <span>{open && max && max === o.count && !tied ? "پیشتاز · " : ""}{count(o.count)} رأی</span></span>
      <small>{kinds[o.kind]} · پیشنهاد {o.proposerName}{o.proposedBy !== o.addedBy && " · افزودهٔ " + o.offererName}</small>
      {!!o.count && <span>{o.voters.map(v => v.name).join("، ")}</span>}
    </Button>)}
    <ErrorText error={save.error} />
    {open && <div className="poll-actions">
      {myVote && <Button onClick={() => vote()} disabled={save.isPending}>پس گرفتن رأی</Button>}
      {poll.options.length < 8 && <Button onClick={() => show("offer")}>افزودن گزینه</Button>}
      <Button onClick={() => show("close")} disabled={save.isPending}>انتخاب برنده</Button>
      <Button className="button danger" onClick={() => show("cancel")}>لغو رأی‌گیری</Button>
    </div>}
    {mode === "offer" && <PollBuilder poll={poll} date={poll.mealDate} slot={poll.mealSlot} dismiss={dismiss} />}
    {(mode === "close" || mode === "cancel") && <Finalize id={poll.id} cancel={mode === "cancel"} dismiss={dismiss} />}
  </section>;
}
