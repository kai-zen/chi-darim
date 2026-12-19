import "server-only";
import { z } from "zod";
import { addDays } from "@/lib/shared/date";
import type { HomeSummary } from "@/lib/shared/polls";
import { database } from "./db";
import { mealDate, readPlan, familyToday } from "./plan";
import { polls } from "./polls";
import { proposals } from "./proposals";
import { pendingCount } from "./shopping";

export function home(query: unknown): HomeSummary {
  const date = z.strictObject({ date: mealDate.optional() }).parse(query).date ?? familyToday();
  const range = { from: date, to: addDays(date, 6) };
  return database().transaction(() => {
    const plan = readPlan(range).data;
    return {
      date, todayPlan: plan.filter(p => p.mealDate === date),
      upcomingPlan: plan.filter(p => p.mealDate !== date && p.state === "planned").slice(0, 10),
      openPolls: polls({ ...range, state: "open" }, 10),
      proposals: proposals({ limit: "4" }).data, shoppingPendingCount: pendingCount(),
    };
  })();
}
