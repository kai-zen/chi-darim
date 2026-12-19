import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { test } from "./browser";

async function open(page: Page, name: string) {
  await page.goto("/chat");
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByLabel("متن پیام")).toBeEnabled();
  await expect(page.locator(".chat-log p").filter({ hasText: "دریافت" })).toHaveCount(0);
}

function observe(page: Page) {
  const reads: { url: string; at: number }[] = [];
  page.on("request", r => {
    const url = new URL(r.url());
    if (r.method() === "GET" && url.pathname === "/api/messages") reads.push({ url: url.search, at: Date.now() });
  });
  return reads;
}

test("the second tab shows live unread text per profile and remembers reads", async ({ page }) => {
  async function send(actor: string) {
    const response = await page.request.post("/api/messages", {
      headers: { "X-Actor-Id": actor },
      data: { body: "سلام", clientId: randomUUID() },
    });
    expect(response.status()).toBe(201);
  }
  await send("2");
  await send("4");
  await page.goto("/");
  await page.getByRole("button", { name: "مامان" }).click();
  const chat = page.locator('nav a[href="/chat"]');
  const badge = chat.locator(".unread-badge");
  await expect(badge).toHaveText("۱");
  expect(await page.locator("nav a").evaluateAll(links => links.map(link => link.getAttribute("href"))))
    .toEqual(["/", "/chat", "/shopping", "/plan", "/bank"]);
  await send("4");
  await expect(badge).toHaveText("۲", { timeout: 8000 });
  await expect(chat).toHaveAccessibleName("گپ، ۲ پیام خوانده‌نشده");
  await chat.click();
  await expect(page.locator(".bubble")).toHaveCount(3);
  await expect(badge).toHaveCount(0);
  await page.locator('nav a[href="/shopping"]').click();
  await expect(page).toHaveURL(/\/shopping$/);
  const refreshed = page.waitForResponse(r => r.url().endsWith("/api/messages/unread") && r.request().method() === "GET");
  await page.reload();
  expect(await (await refreshed).json()).toEqual({ data: 0 });
  await expect(badge).toHaveCount(0);
  await page.locator("header button").click();
  await page.getByRole("dialog").getByRole("button", { name: "عرشیا" }).click();
  await expect(badge).toHaveText("۱");
});

test("message sides and sender labels follow the active profile", async ({ page }) => {
  for (const [actor, body] of [["2", "شام چی بخوریم؟"], ["4", "عدس پلو 😊"]]) {
    const response = await page.request.post("/api/messages", {
      headers: { "X-Actor-Id": actor },
      data: { body, clientId: randomUUID() },
    });
    expect(response.status()).toBe(201);
  }
  await open(page, "مامان");
  const mine = page.locator(".bubble.mine");
  const incoming = page.locator(".bubble.incoming");
  await expect(mine.locator(".author")).toContainText("مامان (شما)");
  await expect(incoming.locator(".author")).toContainText("عرشیا");
  await expect(incoming.locator(".avatar")).toBeVisible();
  await expect(mine.locator(".avatar")).toHaveCount(0);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    const sent = await mine.boundingBox();
    const received = await incoming.boundingBox();
    expect(sent!.x + sent!.width / 2).toBeGreaterThan(width / 2);
    expect(received!.x + received!.width / 2).toBeLessThan(width / 2);
  }
  await page.locator("header button").click();
  await page.getByRole("dialog").getByRole("button", { name: "عرشیا" }).click();
  await expect(mine.locator(".author")).toContainText("عرشیا (شما)");
  await expect(mine.locator(".message-text")).toHaveText("عدس پلو 😊");
  await expect(incoming.locator(".message-text")).toHaveText("شام چی بخوریم؟");
});

test("two clients, lost response, same UUID, live cadence and sender", async ({ browser, page, baseURL }) => {
  const sender = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } });
  try {
    await open(sender, "مامان");
    const reads = observe(page);
    await open(page, "عرشیا");
    const attempts: string[] = [];
    await sender.route("**/api/messages", async route => {
      const request = route.request();
      if (request.method() !== "POST") return route.continue();
      attempts.push(request.postDataJSON().clientId);
      if (attempts.length === 1) {
        const response = await route.fetch();
        expect(response.status()).toBe(201);
        return route.abort("failed");
      }
      return route.continue();
    });
    const text = "سلام خانواده\n<em>نان</em>";
    await sender.getByLabel("متن پیام").fill(text);
    const send = sender.getByRole("button", { name: "ارسال", exact: true });
    await send.click();
    await expect(sender.locator(".chat [role=alert]")).toBeVisible();
    await send.click();
    await expect(sender.locator(".mine")).toHaveCount(1);
    expect(attempts).toEqual([attempts[0], attempts[0]]);
    const incoming = page.locator(".bubble");
    await expect(incoming).toHaveCount(1, { timeout: 8000 });
    await expect(incoming).toContainText("مامان");
    await expect(incoming.locator(".message-text")).toHaveText(text);
    await expect(incoming.locator("em")).toHaveCount(0);
    await expect(incoming.locator("time")).toHaveAttribute("datetime", /Z$/);
    expect(reads[0].url).toBe("?limit=30");
    expect(reads[1].url).toBe("?afterId=0&limit=100");
    await expect.poll(() => reads.length, { timeout: 7500 }).toBe(3);
    expect(reads[2].url).toBe("?afterId=1&limit=100");
    const intervals = [reads[1].at - reads[0].at, reads[2].at - reads[1].at];
    console.log("Receiver GETs",reads,"intervals ms",intervals,"POST attempts",attempts.length);
    for (const interval of intervals) {
      expect(interval).toBeGreaterThanOrEqual(4900);
      expect(interval).toBeLessThan(6500);
    }
    await expect(sender.locator(".bubble")).toHaveCount(1);
    const stream = await (await page.request.get("/api/messages")).json();
    expect(stream.data).toHaveLength(1);
    expect(stream.data[0].userId).toBe(2);
    expect(stream.data[0].clientId).toBe(attempts[0]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  } finally { await sender.close(); }
});

test("older scroll anchor, incoming indicator, activity and cursor drain across own send", async ({ page }) => {
  async function seed(start: number, end: number) {
    for (let n=start; n<=end; n++) {
      const response = await page.request.post("/api/messages", {
        headers: { "X-Actor-Id": "1" }, data: { body: "پیام " + n, clientId: randomUUID() },
      });
      expect(response.status()).toBe(201);
    }
  }
  await seed(1,61);
  const reads = observe(page);
  await open(page,"علی");
  const messages = page.locator("[data-message]");
  await expect(messages).toHaveCount(30);
  const log = page.getByRole("log");
  await page.evaluate(() => document.fonts.ready);
  await log.evaluate(el => { el.scrollTop = 0; });
  const first = page.locator('[data-message="32"]');
  const top = await first.evaluate(el => el.getBoundingClientRect().top);
  await page.getByText("پیام‌های قدیمی‌تر").click();
  await expect(messages).toHaveCount(60);
  const delta = await first.evaluate(el => el.getBoundingClientRect().top) - top;
  expect(Math.abs(delta)).toBeLessThan(2);
  await log.evaluate(el => { el.scrollTop = 0; });
  await page.getByText("پیام‌های قدیمی‌تر").click();
  await expect(messages).toHaveCount(61);
  const readingPosition = await log.evaluate(el => el.scrollTop);
  await seed(62,265);
  await page.request.post("/api/shopping", { headers: { "X-Actor-Id": "2" }, data: { name: "نان" } });
  await page.getByLabel("متن پیام").fill("پیام خودم");
  await page.getByRole("button", { name: "ارسال" }).click();
  await expect(page.locator(".mine")).toHaveCount(1);
  const focus = Date.now();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(messages).toHaveCount(267);
  await expect(page.locator(".activity")).toContainText("مامان");
  await expect(page.locator(".activity")).toContainText("نان");
  const ids = await messages.evaluateAll(nodes => nodes.map(node => Number(node.getAttribute("data-message"))));
  expect(ids).toEqual(Array.from({ length: 267 },(_,i) => i+1));
  expect(reads.map(r => r.url)).toEqual(["?limit=30","?beforeId=32&limit=30","?beforeId=2&limit=30",
    "?afterId=61&limit=100","?afterId=161&limit=100","?afterId=261&limit=100"]);
  console.log("History and catch-up",reads,"anchor shift px",delta,"focus ms",reads[3].at-focus);
  expect(reads[3].at-focus).toBeLessThan(1000);
  expect(reads[5].at-reads[3].at).toBeLessThan(2000);
  expect(await log.evaluate(el => el.scrollTop)).toBe(readingPosition);
  const badge = page.locator("nav .unread-badge");
  await expect(badge).toHaveText("۹۹+", { timeout: 7500 });
  await expect(page.locator('nav a[href="/chat"]')).toHaveAccessibleName("گپ، ۲۰۴ پیام خوانده‌نشده");
  await page.getByText("پیام جدید").click();
  await expect(badge).toHaveCount(0);
  await expect(page.getByText("پیام جدید")).toHaveCount(0);
  expect(await log.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(2);
});

test("hidden and unmounted suppression, immediate resume, delayed GET lock", async ({ page }) => {
  test.setTimeout(40000);
  const reads = observe(page);
  await open(page, "بابا");
  // Exercise the visibility API explicitly since headless pages can both be visible.
  async function visibility(value: "hidden" | "visible") {
    await page.evaluate(state => {
      Object.defineProperty(document,"visibilityState",{ configurable: true, value: state });
      document.dispatchEvent(new Event("visibilitychange"));
    },value);
  }
  await visibility("hidden");
  const hidden = reads.length;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(5400);
  expect(reads.length - hidden).toBe(0);
  let outstanding = 0;
  let peak = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/messages?*", async route => {
    outstanding++;
    peak = Math.max(peak,outstanding);
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
    outstanding--;
  });
  const resume = Date.now();
  await visibility("visible");
  await expect.poll(() => outstanding).toBe(1);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("online"));
  });
  await page.waitForTimeout(5300);
  expect(reads.length).toBe(hidden+1);
  release();
  await expect.poll(() => outstanding).toBe(0);
  const online = Date.now();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => reads.length).toBe(hidden+2);
  await expect.poll(() => outstanding).toBe(0);
  expect(peak).toBe(1);
  expect(reads[hidden].at - resume).toBeLessThan(1000);
  expect(reads[hidden+1].at - online).toBeLessThan(1000);
  await page.locator('nav a[href="/bank"]').click();
  await expect(page.getByRole("log")).toHaveCount(0);
  const away = reads.length;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(5400);
  expect(reads.length - away).toBe(0);
  console.log("Hidden 5400ms: 0 GET, away 5400ms: 0 GET, peak",peak,
    "resume ms",reads[hidden].at-resume,"online ms",reads[hidden+1].at-online);
});

test("failed requests keep the cursor and back off to 60s, success restores 5s", async ({ page }) => {
  await page.request.post("/api/messages", {
    headers: { "X-Actor-Id": "4" }, data: { body: "آزمایش", clientId: randomUUID() },
  });
  const reads = observe(page);
  await page.clock.install({ time: new Date("2026-03-21T00:00:00Z") });
  await open(page, "علی");
  await page.clock.pauseAt(new Date("2026-03-21T00:00:04Z"));
  let failures = 5;
  await page.route("**/api/messages?afterId=*", async route => {
    if (failures-- > 0) return route.fulfill({ status: 503, json: { error: { code: "DB_BUSY", message: "busy" } } });
    await route.continue();
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".chat [role=alert]")).toBeVisible();
  const delays = [10000,20000,40000,60000,60000,5000];
  for (const delay of delays) {
    const previous = reads.length;
    await page.clock.fastForward(delay-1);
    expect(reads.length).toBe(previous);
    const finished = page.waitForEvent("requestfinished", r => r.url().includes("/api/messages?"));
    await page.clock.fastForward(1);
    await finished;
    await page.waitForTimeout(80);
    expect(reads.length).toBe(previous + 1);
    expect(reads.at(-1)?.url).toBe("?afterId=1&limit=100");
  }
  await expect(page.locator(".chat [role=alert]")).toHaveCount(0);
  console.log("Virtual clock intervals ms",delays,"cursor remains afterId=1");
});
