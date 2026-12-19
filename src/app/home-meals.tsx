import Link from "next/link";
import { useState } from "react";
import {
  CalendarDays, ChevronDown, ChevronLeft, Clock3, CookingPot,
  Moon, Pencil, Sun, Vote,
} from "lucide-react";
import { MealDialog, type Address } from "@/components/meal-dialog";
import { PollCard } from "@/components/polls";
import { Button } from "@/components/ui";
import { addDays, jalali } from "@/lib/shared/date";
import { kinds } from "@/lib/shared/meals";
import { slots, statuses } from "@/lib/shared/plan";
import type { HomeSummary } from "@/lib/shared/polls";

export function HomeMeals({ home, startPoll, done }: {
  home: HomeSummary;
  startPoll: () => void;
  done: (message: string) => void;
}) {
  const [editing, edit] = useState<Address>();
  const { date, slot } = home.nextMeal;
  const entries = [...home.todayPlan, ...home.upcomingPlan];
  const entryFor = (address: Address) => entries.find(
    p => p.mealDate === address.date && p.mealSlot === address.slot,
  );
  const meal = entryFor(home.nextMeal);
  const featured = home.openPolls.find(p => p.mealDate === date && p.mealSlot === slot);
  const active = featured ?? home.openPolls[0];
  const others = home.openPolls.filter(p => p !== active);
  const Icon = slot === "lunch" ? Sun : Moon;
  const day = (value: string) => value === home.date ? "امروز"
    : value === addDays(home.date, 1) ? "فردا" : jalali(value);
  const label = `${slots[slot]} ${day(date)}`;
  const remaining = entries.filter(p => p !== meal).slice(0, 4);

  return (
    <div className="home-meals">
      <section className="today-meal">
        {featured ? (
          <PollCard key={featured.id} poll={featured} heading={
            <div>
              <span className="meal-label"><Vote size={20} /> رأی‌گیری وعده بعدی</span>
              <h1>{label}</h1>
              {meal && <p>برنامه فعلی · {meal.title}</p>}
            </div>
          } />
        ) : (
          <>
            <div className="meal-heading">
              <div>
                <span className="meal-label"><Icon size={20} />{label}</span>
                <h1>{meal?.title ?? "چی بخوریم؟"}</h1>
                {meal && (
                  <>
                    <div className="meal-meta">
                      {kinds[meal.kind]} · {statuses[meal.state]}
                      {meal.proposedTime && <>
                        <Clock3 size={15} />
                        <bdi>{meal.proposedTime.replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])}</bdi>
                      </>}
                    </div>
                    <p>
                      ثبت {meal.creatorName}
                      {meal.updatedBy !== meal.createdBy && <> · آخرین تغییر {meal.updaterName}</>}
                    </p>
                  </>
                )}
              </div>
              <div className="meal-art" aria-hidden />
            </div>
            <div className="meal-buttons">
              <Button onClick={() => edit(home.nextMeal)}>
                {meal ? <Pencil size={18} /> : <CookingPot size={20} />}
                {meal ? "مدیریت وعده" : "انتخاب غذا"}
              </Button>
              <Button className="start-poll" onClick={startPoll}>
                <Vote size={19} /> شروع رأی‌گیری
              </Button>
            </div>
          </>
        )}
      </section>
      {active && !featured && (
        <section className="active-poll">
          <h2><Vote size={20} />رأی‌گیری فعال</h2>
          <PollCard key={active.id} poll={active} heading={
            <strong>{slots[active.mealSlot]} {day(active.mealDate)}</strong>
          } />
        </section>
      )}
      {others.length > 0 && (
        <section className="other-polls">
          <h2><Vote size={20} />رأی‌گیری‌های دیگر</h2>
          {others.map(poll => (
            <details key={poll.id}>
              <summary>{slots[poll.mealSlot]} {day(poll.mealDate)}<ChevronDown size={18} /></summary>
              <PollCard poll={poll} />
            </details>
          ))}
        </section>
      )}
      {remaining.length > 0 && (
        <section className="other-meals">
          <h2><CalendarDays size={20} />سایر وعده‌ها</h2>
          {remaining.map(p => (
            <Link key={p.id} href={`/plan?date=${p.mealDate}#day-${p.mealDate}`}>
              <span>
                {slots[p.mealSlot]} {day(p.mealDate)}
                <strong>{p.title}</strong>
              </span>
              <span data-state={p.state}>{statuses[p.state]}</span>
              <ChevronLeft size={17} />
            </Link>
          ))}
        </section>
      )}
      {editing && (
        <MealDialog address={editing} entry={entryFor(editing)}
          close={() => edit(undefined)}
          done={(message) => { edit(undefined); done(message); }}
        />
      )}
    </div>
  );
}
