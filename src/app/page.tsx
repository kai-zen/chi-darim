"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import { slots, statuses, type Slot } from "@/lib/shared/plan";
import type { HomeSummary } from "@/lib/shared/polls";
import { PollBuilder, PollCard } from "@/components/polls";
import {
  CookingPot,
  Utensils,
  ChevronLeft,
  ShoppingBasket,
  Sun,
  Moon,
  Vote,
} from "lucide-react";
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

  return (
    <section className="meals home">
      <div className="line">
        <h1>چی بخوریم؟</h1>
        {home && <time dateTime={home.date}>{jalali(home.date)}</time>}
      </div>
      {summary.isPending && (
        <p className="loading" role="status">
          در حال دریافت برنامه…
        </p>
      )}
      {summary.isError && (
        <p role="alert">
          {"code" in summary.error
            ? summary.error.message
            : "اتصال برقرار نیست"}
          <Button onClick={() => summary.refetch()}>تلاش دوباره</Button>
        </p>
      )}
      {home && (
        <div className="pair today">
          {(["lunch", "dinner"] as Slot[]).map((slot) => {
            const meal = home.todayPlan.find((p) => p.mealSlot === slot);
            const Icon = slot === "lunch" ? Sun : Moon;
            return (
              <Link
                key={slot}
                className="today-meal"
                data-state={meal?.state}
                href={"/plan#day-" + home.date}
              >
                <strong>
                  <Icon size={20} aria-hidden />
                  {slots[slot]} امروز
                  <ChevronLeft size={16} aria-hidden />
                </strong>
                {meal ? (
                  <>
                    <b>
                      {icons[meal.kind]} {meal.title}
                    </b>
                    <span>
                      {statuses[meal.state]}{" "}
                      {meal.proposedTime && <bdi>{meal.proposedTime}</bdi>}
                    </span>
                    <small>
                      ثبت {meal.creatorName} · آخرین تغییر {meal.updaterName}
                    </small>
                  </>
                ) : (
                  <b className="schedule-link">
                    برای {slots[slot]} برنامه بریز
                  </b>
                )}
              </Link>
            );
          })}
        </div>
      )}
      <div className="home-columns">
        {home && (
          <div className="home-polls">
            <div className="line">
              <h2>رأی‌گیری‌های باز</h2>
              <Link className="history-link" href="/plan#polls">
                سابقه و برنامه
              </Link>
            </div>
            {!home.openPolls.length && (
              <p>برای هفت روز پیش رو رأی‌گیری فعالی نداریم.</p>
            )}
            {home.openPolls.map((p) => (
              <PollCard key={p.id} poll={p} />
            ))}
            <Button className="outline start-poll" onClick={() => build({})}>
              <Vote size={20} />
              شروع رأی‌گیری
            </Button>
          </div>
        )}
        <div className="home-food">
          <div className="pair quick">
            <Button onClick={() => suggest("home")}>
              <CookingPot />
              پیشنهاد غذا
            </Button>
            <Button onClick={() => suggest("out")}>
              <Utensils />
              بریم بیرون؟
            </Button>
          </div>
          {home && (
            <Link className="today-meal shopping-link" href="/shopping">
              <span className="line">
                <b className="flex items-center gap-2">
                  <ShoppingBasket size={20} />
                  افزودن به خرید
                </b>
                <span className="badge">
                  {home.shoppingPendingCount.toLocaleString("fa-IR")} قلم مانده
                </span>
              </span>
            </Link>
          )}
          <div className="line">
            <h2>{full ? "پیشنهادها" : "پیشنهادهای اخیر"}</h2>
            <Button className="text-action" onClick={() => expand(!full)}>
              {full ? "بازگشت" : "همه پیشنهادها"}
              <ChevronLeft size={18} />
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
            empty={
              <>
                <strong>
                  {full && filter
                    ? "پیشنهادی با این نوع نداریم."
                    : "هنوز پیشنهادی نداریم."}
                </strong>
                <Button
                  className="text-action"
                  onClick={() => suggest((full && filter) || "home")}
                >
                  اولین غذا رو پیشنهاد بده!
                </Button>
              </>
            }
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
          {home && (
            <>
              <div className="line">
                <h2>وعده‌های بعدی</h2>
                <Link className="history-link" href="/plan">
                  برنامه هفتگی
                </Link>
              </div>
              {!home.upcomingPlan.length && (
                <p>برای روزهای بعد وعده‌ای ثبت نشده است.</p>
              )}
              {home.upcomingPlan.slice(0, 4).map((p) => (
                <Link
                  className="today-meal"
                  href={`/plan?date=${p.mealDate}#day-${p.mealDate}`}
                  key={p.id}
                >
                  {slots[p.mealSlot]} · {jalali(p.mealDate)} · {p.title}
                </Link>
              ))}
              {builder && (
                <PollBuilder
                  date={home.date}
                  proposal={builder.proposal}
                  dismiss={() => build(undefined)}
                />
              )}
            </>
          )}
        </div>
      </div>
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
