"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import type { HomeSummary } from "@/lib/shared/polls";
import { PollBuilder } from "@/components/polls";
import { CalendarDays, ChevronLeft, CookingPot, Utensils } from "lucide-react";
import { HomeMeals } from "./home-meals";
import { HomeShopping } from "./home-shopping";
import { Button } from "@/components/ui";
import {
  Editor,
  MapLink,
  Results,
  useFeedback,
  useList,
} from "@/components/meal-ui";
import { ProposalForm } from "@/components/proposal-form";
import { kinds, type Kind, type Proposal } from "@/lib/shared/meals";
import { jalali } from "@/lib/shared/date";
import "./home.css";

const icons = { home: "🏠", out: "🍽️", delivery: "🛵" };

function when(p: Proposal) {
  if (!p.proposedDate) return null;
  const date = jalali(p.proposedDate);
  return (
    <p>
      {p.proposedSlot === "lunch" ? "ناهار" : "شام"} · {date}
      {p.proposedTime && (
        <bdi>
          {" "}
          · {p.proposedTime.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])}
        </bdi>
      )}
    </p>
  );
}

export default function Home() {
  const [full, expand] = useState(false);
  const [filter, setFilter] = useState<Kind | "">("");
  const [initial, suggest] = useState<Kind>();
  const [change, confirm] = useState<{
    proposal: Proposal;
    state: "withdrawn" | "archived";
  }>();
  const [builder, build] = useState<{ proposal?: Proposal }>();
  const summary = useQuery({
    queryKey: ["home"],
    queryFn: () => api<HomeSummary>("/api/home"),
    retry: false,
  });
  const home = summary.data;
  const list = useList<Proposal>(
    "proposals",
    { kind: filter, limit: "30" },
    full || summary.isError,
  );
  const rows = !full && home ? home.proposals : list.rows;
  const { toast, setMessage } = useFeedback();
  const close = () => {
    suggest(undefined);
    confirm(undefined);
  };
  const actions = {
    close,
    done(message: string) {
      if (initial) setFilter("");
      close();
      setMessage(message);
    },
  };
  const verb = change?.state === "archived" ? "بایگانی" : "پس گرفتن";

  if (summary.isPending)
    return <p className="loading" role="status">در حال دریافت برنامه…</p>;

  return (
    <section className="meals home">
      {home && (
        <div className="line home-date">
          <time dateTime={home.date}>
            <CalendarDays size={18} />
            {new Intl.DateTimeFormat("fa-IR", { weekday: "long", timeZone: "UTC" }).format(new Date(home.date))}، {jalali(home.date)}
          </time>
          <Link className="text-action" href="/plan">برنامه هفتگی <ChevronLeft size={17} /></Link>
        </div>
      )}
      {summary.isError && (
        <p role="alert">
          {"code" in summary.error
            ? summary.error.message
            : "اتصال برقرار نیست"}
          <Button onClick={() => summary.refetch()}>تلاش دوباره</Button>
        </p>
      )}
      <div className="home-columns">
        {home && (
          <>
            <HomeMeals home={home} startPoll={() => build({})} done={setMessage} />
            <HomeShopping home={home} done={setMessage} />
          </>
        )}
        <section className="home-food">
          <div className="line">
            <h2>{full ? "پیشنهادها" : "پیشنهادهای اخیر"}</h2>
            <Button className="text-action" onClick={() => expand(!full)}>
              {full ? "بازگشت" : "همه پیشنهادها"}
              <ChevronLeft size={18} />
            </Button>
          </div>
          <div className="pair quick">
            <Button onClick={() => suggest("home")}>
              <CookingPot size={19} />
              پیشنهاد غذا
            </Button>
            <Button onClick={() => suggest("out")}>
              <Utensils size={18} />
              بریم بیرون؟
            </Button>
          </div>
          {full && (
            <div className="tabs">
              <Button aria-pressed={!filter} onClick={() => setFilter("")}>
                همه
              </Button>
              {(Object.keys(kinds) as Kind[]).map((k) => (
                <Button
                  key={k}
                  aria-pressed={filter === k}
                  onClick={() => setFilter(k)}
                >
                  {kinds[k]}
                </Button>
              ))}
            </div>
          )}
          <Results
            list={list}
            preview={!full}
            previewRows={home?.proposals}
            empty={full && filter ? "پیشنهادی با این نوع نداریم." : "هنوز پیشنهادی نداریم."}
          >
            <div className="entries">
              {rows.map((p) => (
                <article key={p.id}>
                  <div className="line">
                    <h2>{p.title}</h2>
                    <span className="badge">
                      {icons[p.kind]} {kinds[p.kind]}
                    </span>
                  </div>
                  <p>پیشنهاد {p.creatorName}</p>
                  {when(p)}
                  {p.note && <p>{p.note}</p>}
                  <MapLink url={p.locationUrl} />
                  {full && (
                    <footer>
                      {home && (
                        <Button onClick={() => build({ proposal: p })}>
                          افزودن به رأی‌گیری
                        </Button>
                      )}
                      <Button
                        onClick={() =>
                          confirm({ proposal: p, state: "withdrawn" })
                        }
                      >
                        پس گرفتن
                      </Button>
                      <Button
                        onClick={() =>
                          confirm({ proposal: p, state: "archived" })
                        }
                      >
                        بایگانی
                      </Button>
                    </footer>
                  )}
                </article>
              ))}
            </div>
          </Results>
        </section>
      </div>
      {home && builder && (
        <PollBuilder
          {...home.nextMeal}
          proposal={builder.proposal}
          dismiss={() => build(undefined)}
        />
      )}
      {initial && <ProposalForm initial={initial} {...actions} />}
      {change && (
        <Editor
          {...actions}
          resource="proposals"
          id={change.proposal.id}
          title={verb + " پیشنهاد"}
          submit={"تأیید " + verb}
          fields={() => ({ state: change.state })}
        >
          <p>
            «{change.proposal.title}» از فهرست پیشنهادهای فعال کنار گذاشته شود؟
          </p>
        </Editor>
      )}
      {toast}
    </section>
  );
}
