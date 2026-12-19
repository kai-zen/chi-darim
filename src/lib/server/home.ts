import "server-only";
import { z } from "zod";
import { addDays } from "@/lib/shared/date";
import type { HomeSummary } from "@/lib/shared/polls";
import type { PlanEntry } from "@/lib/shared/plan";
import { database } from "./db";
import { mealDate, readPlan, familyToday } from "./plan";
import { polls } from "./polls";
import { proposals } from "./proposals";
import { pendingCount, shopping } from "./shopping";

export function nextMeal(date: string, time: string,
  plan: Pick<PlanEntry, "mealDate" | "mealSlot" | "state" | "proposedTime">[],
): HomeSummary["nextMeal"] {
  // Keep a late meal in focus through its scheduled time, even past the usual cutoff.
  const cutoffs = { lunch: "15:00", dinner: "22:00" };
  for (let offset = 0; offset < 7; offset++) {
    const day = addDays(date, offset);
    for (const slot of ["lunch", "dinner"] as const) {
      const entry = plan.find(p => p.mealDate === day && p.mealSlot === slot);
      if (entry && entry.state !== "planned") continue;
      if (offset === 0 && time >= cutoffs[slot] && (!entry?.proposedTime || time > entry.proposedTime)) continue;
      return { date: day, slot };
    }
  }
  return { date: addDays(date, 7), slot: "lunch" };
}

export function home(query: unknown): HomeSummary {
  const now = new Date();
  const today = familyToday(now);
  const date = z.strictObject({ date: mealDate.optional() }).parse(query).date ?? today;
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: process.env.FAMILY_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now);
  const range = { from: date, to: addDays(date, 6) };
  return database().transaction(() => {
    const plan = readPlan(range).data;
    return {
      date, todayPlan: plan.filter(p => p.mealDate === date),
      nextMeal: nextMeal(date, date === today ? time : "00:00", plan),
      shoppingPreview: shopping({ state: "pending", limit: "4" }).data,
      upcomingPlan: plan.filter(p => p.mealDate !== date && p.state === "planned").slice(0, 10),
      openPolls: polls({ ...range, state: "open" }, 10),
      proposals: proposals({ limit: "4" }).data, shoppingPendingCount: pendingCount(),
    };
  })();
}
