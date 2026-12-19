"use client";

import { useState } from "react";
import { CookingPot, Utensils, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui";
import { Editor, MapLink, Results, useFeedback, useList } from "@/components/meal-ui";
import { ProposalForm } from "@/components/proposal-form";
import { kinds, type Kind, type Proposal } from "@/lib/shared/meals";

const icons = { home: "🏠", out: "🍽️", delivery: "🛵" };
const calendar = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" });

function when(p: Proposal) {
  if (!p.proposedDate) return null;
  const [year, month, day] = p.proposedDate.split("-").map(Number);
  // Use UTC for both construction and formatting so the civil date never shifts.
  const civil = new Date(0);
  civil.setUTCFullYear(year, month - 1, day);
  const date = calendar.format(civil);
  return <p>{p.proposedSlot === "lunch" ? "ناهار" : "شام"} · {date}
    {p.proposedTime && <bdi> · {p.proposedTime.replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])}</bdi>}</p>;
}

export default function Home() {
  const [full, expand] = useState(false);
  const [filter, setFilter] = useState<Kind | "">("");
  const [initial, suggest] = useState<Kind>();
  const [change, confirm] = useState<{ proposal: Proposal; state: "withdrawn" | "archived" }>();
  const list = useList<Proposal>("proposals", { kind: full ? filter : "", limit: full ? "30" : "4" });
  const { toast, setMessage } = useFeedback();
  const close = () => { suggest(undefined); confirm(undefined); };
  const actions = { close, done(message: string) {
    if (initial) setFilter("");
    close();
    setMessage(message);
  } };
  const verb = change?.state === "archived" ? "بایگانی" : "پس گرفتن";

  return <section className="meals">
    <h1>چی بخوریم؟</h1>
    <div className="pair quick">
      <Button onClick={() => suggest("home")}><CookingPot/>پیشنهاد غذا</Button>
      <Button onClick={() => suggest("out")}><Utensils/>بریم بیرون؟</Button>
    </div>
    <div className="line"><h2>{full ? "پیشنهادها" : "پیشنهادهای اخیر"}</h2>
      <Button className="text-action" onClick={() => expand(!full)}>{full ? "بازگشت" : "همه پیشنهادها"}<ChevronLeft size={18}/></Button>
    </div>
    {full && <div className="tabs">
      <Button aria-pressed={!filter} onClick={() => setFilter("")}>همه</Button>
      {(Object.keys(kinds) as Kind[]).map(k => <Button key={k} aria-pressed={filter === k}
        onClick={() => setFilter(k)}>{kinds[k]}</Button>)}
    </div>}
    <Results list={list} preview={!full} empty={<>
      <strong>{full && filter ? "پیشنهادی با این نوع نداریم." : "هنوز پیشنهادی نداریم."}</strong>
      <Button className="text-action" onClick={() => suggest(full && filter || "home")}>اولین غذا رو پیشنهاد بده!</Button>
    </>}>
      <div className="entries">{list.rows.map(p => <article key={p.id}>
        <div className="line"><h2>{p.title}</h2><span className="badge">{icons[p.kind]} {kinds[p.kind]}</span></div>
        <p>پیشنهاد {p.creatorName}</p>
        {when(p)}
        {p.note && <p>{p.note}</p>}
        <MapLink url={p.locationUrl} />
        {full && <footer>
          <Button onClick={() => confirm({ proposal: p, state: "withdrawn" })}>پس گرفتن</Button>
          <Button onClick={() => confirm({ proposal: p, state: "archived" })}>بایگانی</Button>
        </footer>}
      </article>)}</div>
    </Results>
    {initial && <ProposalForm initial={initial} {...actions} />}
    {change && <Editor {...actions} resource="proposals" id={change.proposal.id}
      title={verb + " پیشنهاد"} submit={"تأیید " + verb} fields={() => ({ state: change.state })}>
      <p>«{change.proposal.title}» از فهرست پیشنهادهای فعال کنار گذاشته شود؟</p>
    </Editor>}
    {toast}
  </section>;
}
