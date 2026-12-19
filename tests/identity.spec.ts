import { test as base, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";

// Own the Node process directly so Windows can stop it without killing a shell tree.
const test = base.extend({
  page: async ({ page, baseURL }, runTest, info) => {
    const url = new URL(baseURL!);
    const env = { ...process.env, DATABASE_PATH: info.outputPath("family.sqlite"), FAMILY_TIME_ZONE: "Asia/Tehran" };
    execFileSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/migrate.ts"], { env });
    const server = spawn(process.execPath, [
      require.resolve("next/dist/bin/next"), "start", "-H", url.hostname, "-p", url.port,
    ], { env, stdio: "inherit" });
    const stopped = once(server, "exit");
    try {
      await expect.poll(async () => {
        const response = await fetch(new URL("/api/users", url)).catch(() => undefined);
        return response?.status;
      }).toBe(200);
      expect(server.exitCode).toBeNull();
      await runTest(page);
    } finally {
      server.kill();
      await stopped;
    }
  },
});

test("four profiles, refresh, switch, navigation and invalid storage at 360px", async ({ page }) => {
  const key = "chi-darim:user-id:v1";
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const choices = page.getByRole("button");
  await expect(choices).toHaveCount(4);
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await fits();
  await page.getByRole("button", { name: "بابا" }).click();
  const current = page.locator("header button");
  await expect(current).toContainText("بابا");
  await page.reload();
  await expect(current).toContainText("بابا");
  await current.click();
  await page.getByRole("dialog").getByRole("button", { name: "مامان" }).click();
  await expect(current).toContainText("مامان");
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe("2");
  await expect(page.locator("nav a")).toHaveCount(5);
  for (const path of ["/plan", "/bank", "/shopping", "/chat", "/"]) {
    await page.locator('nav a[href="' + path + '"]').click();
    await expect(page.locator("nav [aria-current]")).toHaveAttribute("href", path);
    await expect(current).toContainText("مامان");
    await fits();
  }
  await page.evaluate(k => localStorage.setItem(k, "99"), key);
  await page.reload();
  await expect(choices).toHaveCount(4);
  await page.getByRole("button", { name: "داداش" }).click();
  await expect(current).toContainText("داداش");
});

test("family members share catalog and suggestions at 360px", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click({ timeout: 4000 });
  const link = (name: string) => page.getByRole("link", { name }).click();
  const dialog = page.getByRole("dialog");
  const submit = async (label: string) => {
    await click(label);
    await expect(dialog).toBeHidden();
  };
  await page.goto("/");
  await click("بابا");
  await link("بانک غذا");
  await click("افزودن غذا");
  await dialog.getByLabel("نام غذا").fill("کوکو");
  await submit("ذخیره");
  await page.getByLabel("جستجو").fill("كوكو");
  await expect(page.locator("article")).toContainText("افزودهٔ بابا");
  await click("پیشنهاد");
  await submit("ثبت پیشنهاد");
  await click("رستوران‌ها");
  await click("افزودن رستوران");
  await dialog.getByLabel("نام رستوران").fill("کافه گل");
  await submit("ذخیره");
  await page.locator("header button").click();
  await click("مامان");
  await click("ویرایش");
  await dialog.getByLabel("نام غذا").fill("کوکو سبزی");
  await submit("ذخیره");
  await expect(page.locator("article")).toContainText("افزودهٔ بابا");
  await click("بایگانی");
  await submit("تأیید بایگانی");
  await expect(page.locator("article")).toHaveCount(0);
  await page.getByLabel("نمایش بایگانی").check();
  await expect(page.locator("article")).toContainText("کوکو سبزی");
  await link("خانه");
  await click("بریم بیرون؟");
  await expect(button("بیرون")).toHaveAttribute("aria-pressed", "true");
  await click("انتخاب از رستوران‌ها");
  await click("کافه گل");
  await dialog.getByLabel("تاریخ پیشنهادی").fill("2028-03-01");
  await dialog.getByLabel("وعده").selectOption("dinner");
  await submit("ثبت پیشنهاد");
  await page.reload();
  await expect(page.locator("article").filter({ hasText: "کافه گل" })).toContainText("پیشنهاد مامان");
  await expect(page.locator("article").filter({ hasText: "کوکو" })).toContainText("پیشنهاد بابا");
  await expect(page.getByText("کوکو سبزی")).toHaveCount(0);
  await click("پیشنهاد غذا");
  await click("سفارش");
  await dialog.getByLabel("عنوان پیشنهاد").fill("پیتزا");
  await submit("ثبت پیشنهاد");
  await click("همه پیشنهادها");
  await click("سفارش");
  await expect(page.locator("article")).toContainText("پیتزا");
  await click("پس گرفتن");
  await submit("تأیید پس گرفتن");
  await expect(page.locator("article")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("bread retains its creator, conflicting purchase refreshes, undo and removal survive reload", async ({ page, browser, baseURL }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const bread = page.locator("article").filter({ hasText: "نان" });
  await page.goto("/");
  await button("مامان").click();
  await page.getByRole("link", { name: /افزودن به خرید/ }).click();
  await page.getByLabel("نام کالا").fill("نان");
  await page.getByLabel("مقدار").fill("۲ عدد");
  await page.getByLabel("یادداشت").fill("تازه");
  await button("افزودن به خرید").click();
  await expect(bread).toContainText("اضافه کرده: مامان");
  await button("ویرایش").click();
  await page.getByRole("dialog").getByLabel("یادداشت").fill("سنگک");
  await button("ذخیره").click();
  await expect(bread).toContainText("سنگک");
  await page.locator('nav a[href="/"]').click();
  await expect(page.getByText("۱ قلم مانده")).toBeVisible();
  await page.locator("header button").click();
  await button("داداش").click();
  await page.locator('nav a[href="/shopping"]').click();
  const other = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } });
  try {
    await other.goto("/shopping");
    await other.getByRole("button", { name: "بابا" }).click();
    const stale = other.getByRole("checkbox", { name: "خریدم" });
    await expect(stale).toBeVisible();
    await page.getByRole("checkbox", { name: "خریدم" }).click();
    await expect(bread).toContainText("خریده: داداش");
    await expect(bread).toContainText("اضافه کرده: مامان");
    const conflict = other.waitForResponse(r => r.url().endsWith("/buy"));
    await stale.click();
    expect((await conflict).status()).toBe(409);
    await expect(other.locator("main").getByRole("alert")).toContainText("داداش");
    await expect(other.locator("article")).toContainText("خریده: داداش");
    await other.getByRole("button", { name: "لغو خرید" }).click();
    await expect(stale).toBeVisible();
    await other.reload();
    await expect(stale).toBeVisible();
  } finally { await other.close(); }
  await page.reload();
  await expect(bread).toContainText("۲ عدد");
  await expect(bread).not.toContainText("خریده");
  await button("حذف").click();
  await button("تأیید حذف").click();
  await expect(bread).toHaveCount(0);
  await page.reload();
  await button("حذف‌شده‌ها").click();
  await expect(bread).toContainText("حذف کرده: داداش");
  await expect(bread).toContainText("اضافه کرده: مامان");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.locator('nav a[href="/"]').click();
  await expect(page.getByText("۰ قلم مانده")).toBeVisible();
});

test.describe("weekly plan", () => {
  test.use({ timezoneId: "America/Los_Angeles" });
  test("family dates, two actors, assignment, replacement and state changes at 360px", async ({ page }) => {
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const click = (name: string) => button(name).click({ timeout: 4000 });
    const dialog = page.getByRole("dialog");
    const lunch = page.locator(".meal-slot").first();
    const submit = async (label: string) => {
      await click(label);
      await expect(dialog).toBeHidden();
    };
    await page.goto("/plan");
    await click("بابا");
    await expect(page.locator(".day")).toHaveCount(7);
    await expect(page.locator(".meal-slot")).toHaveCount(14);
    await expect(page.locator(".day h2").first()).toContainText("شنبه");
    await expect(page.locator(".day h2").last()).toContainText("جمعه");
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran" }).format(new Date());
    await expect(page.locator('.day[aria-current="date"] time')).toHaveAttribute("datetime", today);
    await click("هفته بعد");
    await expect(page.locator(".day")).toHaveCount(7);
    await expect(page.locator('.day[aria-current="date"]')).toHaveCount(0);
    await click("این هفته");
    await expect(page.locator('.day[aria-current="date"]')).toHaveCount(1);
    await lunch.click();
    await click("پیشنهاد جدید");
    await dialog.getByLabel("عنوان پیشنهاد").fill("عدس پلو");
    await click("ثبت پیشنهاد");
    await dialog.getByText("عدس پلو").click();
    await submit("ثبت در برنامه");
    await expect(lunch).toContainText("ثبت بابا");
    await page.locator("header button").click();
    await click("مامان");
    await lunch.click();
    await click("تغییر غذا");
    await click("پیشنهاد جدید");
    await dialog.getByLabel("عنوان پیشنهاد").fill("ماکارونی");
    await click("ثبت پیشنهاد");
    await dialog.getByText("ماکارونی").click();
    await expect(lunch).toContainText("عدس پلو");
    await submit("تأیید جایگزینی");
    await page.reload();
    await expect(lunch).toContainText("ماکارونی");
    await expect(lunch).toContainText("ثبت بابا · آخرین تغییر مامان");
    await lunch.click();
    await submit("خورده شد");
    await lunch.click();
    await expect(button("تغییر غذا")).toHaveCount(0);
    await submit("بازگرداندن به برنامه");
    await lunch.click();
    await click("لغو وعده");
    await submit("تأیید لغو");
    await expect(lunch).toContainText("لغو شده");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});

test("four browser profiles vote, explicitly resolve a tie and review history", async ({ browser, page, baseURL }) => {
  const people = ["بابا","مامان","من","داداش"];
  const others = await Promise.all(people.slice(1).map(() => browser.newPage({ baseURL, viewport: { width: 360, height: 740 } })));
  const pages = [page,...others];
  try {
    for (const title of ["عدسی","کباب","ماهی"]) {
      const response = await page.request.post("/api/proposals", {
        headers: { "X-Actor-Id": "2" }, data: { kind: "home", title },
      });
      expect(response.status()).toBe(201);
    }
    await page.goto("/");
    await page.getByRole("button", { name: people[0], exact: true }).click();
    await page.getByText("شروع رأی‌گیری", { exact: true }).click();
    const dialog = page.getByRole("dialog");
    for (const title of ["عدسی","کباب"]) await dialog.locator(".poll-choice").filter({ hasText: title }).click();
    await dialog.getByText("ایجاد رأی‌گیری").click();
    await expect(dialog).toBeHidden();
    await page.getByText("افزودن گزینه").click();
    await dialog.locator(".poll-choice").filter({ hasText: "ماهی" }).click();
    await dialog.getByText("ثبت گزینه").click();
    await expect(dialog).toBeHidden();
    for (const [index,member] of pages.entries()) {
      if (index) {
        await member.goto("/");
        await member.getByRole("button", { name: people[index], exact: true }).click();
      }
      const card = member.locator(".poll-card");
      await card.locator(".poll-choice").filter({ hasText: index < 2 ? "عدسی" : "کباب" }).click();
      await expect(card.getByText("پس گرفتن رأی")).toBeEnabled();
      if (index === 0) {
        await card.getByText("پس گرفتن رأی").click();
        await expect(card).toContainText("۰ از ۴ رأی");
        await card.locator(".poll-choice").filter({ hasText: "عدسی" }).click();
        await expect(card.getByText("پس گرفتن رأی")).toBeEnabled();
      }
    }
    const closer = pages[3];
    const card = closer.locator(".poll-card");
    await expect(card).toContainText("۴ از ۴ رأی");
    await expect(card).toContainText("تساوی");
    await card.getByText("انتخاب برنده").click();
    const final = closer.getByRole("dialog");
    await expect(final).toContainText("مساوی");
    await expect(final.getByText("تأیید و ثبت در برنامه")).toBeDisabled();
    await final.locator(".poll-choice").filter({ hasText: "ماهی" }).click();
    await expect(final).toContainText("بیشترین رأی را ندارد");
    await final.locator(".poll-choice").filter({ hasText: "کباب" }).click();
    await final.getByText("تأیید و ثبت در برنامه").click();
    await expect(closer.locator(".today-meal").first()).toContainText("کباب");
    await closer.locator('nav a[href="/plan"]').click();
    await expect(closer.locator(".poll-card")).toContainText("برنده · کباب");
    await expect(closer.locator(".poll-card")).toContainText("بسته شده توسط داداش");
    await expect(closer.locator(".poll-card .poll-choice").first()).toBeDisabled();
    await page.reload();
    await page.getByText("شروع رأی‌گیری", { exact: true }).click();
    for (const title of ["عدسی","کباب"]) await dialog.locator(".poll-choice").filter({ hasText: title }).click();
    await dialog.getByText("ایجاد رأی‌گیری").click();
    await page.locator(".poll-card").getByText("انتخاب برنده").click();
    await expect(dialog).toContainText("بدون رأی");
    await dialog.locator(".poll-choice").filter({ hasText: "عدسی" }).click();
    await expect(dialog.getByText("تأیید و ثبت در برنامه")).toBeDisabled();
    await dialog.getByText(/جایگزینی/).click();
    await dialog.getByText("تأیید و ثبت در برنامه").click();
    await expect(page.locator(".today-meal").first()).toContainText("عدسی");
    await page.getByText("شروع رأی‌گیری", { exact: true }).click();
    await dialog.getByRole("combobox", { name: "وعده" }).selectOption("dinner");
    for (const title of ["عدسی","کباب"]) await dialog.locator(".poll-choice").filter({ hasText: title }).click();
    await dialog.getByText("ایجاد رأی‌گیری").click();
    await page.locator(".poll-card").getByText("لغو رأی‌گیری").click();
    await dialog.getByText("تأیید لغو رأی‌گیری").click();
    await expect(page.locator(".poll-card")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  } finally { await Promise.all(others.map(p => p.close())); }
});
