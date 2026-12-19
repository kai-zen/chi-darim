import { expect } from "@playwright/test";
import { test } from "./browser";
import type { HomeSummary } from "../src/lib/shared/polls";

test("home plans the next meal, opens the matching vote and checks off shopping", async ({ page }) => {
  const headers = { "X-Actor-Id": "1" };
  for (const title of ["زرشک پلو با مرغ", "کشک بادمجان"]) {
    const response = await page.request.post("/api/proposals", {
      headers, data: { kind: "home", title },
    });
    expect(response.ok()).toBe(true);
  }
  for (const name of ["نان", "زعفران", "مرغ", "زرشک"]) {
    const response = await page.request.post("/api/shopping", {
      headers, data: { name, quantity: "۲ عدد" },
    });
    expect(response.ok()).toBe(true);
  }
  await page.goto("/");
  await page.getByRole("button", { name: "مامان" }).click();
  const { nextMeal }: HomeSummary = (await (await page.request.get("/api/home")).json()).data;
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "انتخاب غذا" }).click();
  await dialog.getByText("زرشک پلو با مرغ").click();
  await dialog.getByText("ثبت در برنامه").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("زرشک پلو با مرغ");

  const shopping = page.getByRole("region", { name: "لیست خرید" });
  await shopping.getByRole("textbox").fill("تخم مرغ");
  await shopping.getByRole("button", { name: "افزودن به خرید" }).click();
  await expect(shopping).toContainText("۵ قلم مانده");
  await expect(shopping.getByRole("checkbox")).toHaveCount(4);
  const added = shopping.getByRole("checkbox", { name: /تخم مرغ/ });
  await added.click();
  await expect(shopping).toContainText("۴ قلم مانده");
  await shopping.getByText("لغو خرید").click();
  await expect(added).toBeVisible();
  await expect(shopping).toContainText("۵ قلم مانده");

  await page.evaluate(() => window.scrollTo(0, 0));
  for (const width of [360, 700, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (process.env.REVIEW) {
      await page.screenshot({ path: `.next/review/planned${width}.png`, animations: "disabled" });
    }
  }

  await page.getByRole("button", { name: "شروع رأی‌گیری" }).click();
  await expect(dialog.getByLabel("تاریخ وعده")).toHaveValue(nextMeal.date);
  await expect(dialog.getByRole("combobox")).toHaveValue(nextMeal.slot);
  await dialog.getByText(/زرشک پلو/).click();
  await dialog.getByText(/کشک بادمجان/).click();
  await dialog.getByText("ایجاد رأی‌گیری").click();
  await expect(page.locator(".today-meal .poll-card")).toContainText("برنامه فعلی · زرشک پلو با مرغ");
  await expect(page.getByRole("button", { name: "شروع رأی‌گیری" })).toHaveCount(0);
  await expect(shopping.getByRole("checkbox")).toHaveCount(4);
});
