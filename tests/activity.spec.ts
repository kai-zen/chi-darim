import { expect, type Page } from "@playwright/test";
import { test } from "./browser";
import type { Message } from "../src/lib/shared/messages";

async function open(page: Page, name: string, route = "/chat") {
  await page.goto(route);
  await page.getByRole("button", { name, exact: true }).click();
}

async function change(page: Page, path: string, actor: number, data?: unknown, method = "POST") {
  const response = await page.request.fetch("/api/" + path, {
    method, data, headers: { "X-Actor-Id": String(actor) },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()).data;
}

async function events(page: Page): Promise<Message[]> {
  return (await (await page.request.get("/api/messages?limit=100")).json()).data;
}

test("immutable shopping snapshot, one selected detail per batch, buy and undo from chat", async ({ page }) => {
  const item = await change(page, "shopping", 2, { name: "نان" });
  const path = "shopping/" + item.id;
  for (let i=1; i<=12; i++) await change(page, path, 1, { name: "سنگک", quantity: String(i) }, "PATCH");
  const reads: string[] = [];
  page.on("request", r => {
    const url = new URL(r.url());
    if (r.method() === "GET" && url.pathname.startsWith("/api/")) reads.push(url.pathname);
  });
  await open(page, "عرشیا");
  const cards = page.locator(".activity");
  await expect(cards).toHaveCount(13);
  expect(reads).toEqual(["/api/users","/api/messages"]);
  const first = cards.first();
  const original = await first.locator(".message-text").innerText();
  expect(original).toContain("نان");
  await first.getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("سنگک");
  await expect(dialog).toContainText("اضافه کرده: مامان");
  for (const note of ["یک","دو","سه"]) await change(page, path, 2, { note }, "PATCH");
  await change(page, "shopping", 1, { name: "نمک" });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(dialog).toContainText("سه");
  expect(reads.filter(r => r.startsWith("/api/shopping"))).toEqual(["/api/"+path,"/api/"+path]);
  console.log("13 initial events, 1 profile list, 0 automatic detail GETs. Open plus four-event batch:", reads);
  await dialog.getByRole("checkbox").click();
  await expect(dialog).toContainText("خریده: عرشیا");
  await dialog.getByText("لغو خرید").click();
  await expect(dialog.getByRole("checkbox")).toBeEnabled();
  const history = (await events(page)).slice(-2);
  expect(history.map(e => [e.eventType,e.targetId,e.userId])).toEqual([
    ["shopping.bought",item.id,4],["shopping.unbought",item.id,4],
  ]);
  await dialog.getByLabel("بستن").click();
  await change(page,path,1,undefined,"DELETE");
  await first.getByRole("button").click();
  await expect(dialog).toContainText("حذف کرده: بابا");
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  expect(await first.locator(".message-text").innerText()).toBe(original);
});

test("chat and shopping screen race on the same purchase endpoint", async ({ page, browser, baseURL }) => {
  const item = await change(page,"shopping",2,{ name: "نان" });
  const other = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } });
  try {
    await open(page,"عرشیا");
    await page.locator(".activity button").click();
    await open(other,"بابا","/shopping");
    const path = "/api/shopping/" + item.id + "/buy";
    let release!: () => void;
    const barrier = new Promise<void>(resolve => { release = resolve; });
    const actors: string[] = [];
    for (const client of [page,other]) {
      await client.route("**" + path, async route => {
        actors.push(route.request().headers()["x-actor-id"]);
        if (actors.length === 2) release();
        await barrier;
        await route.continue();
      });
    }
    const statuses = await Promise.all([page,other].map(async client => {
      const response = client.waitForResponse(r => r.url().endsWith(path));
      await client.getByRole("checkbox", { name: "خریدم" }).click();
      return (await response).status();
    }));
    expect(actors.sort()).toEqual(["1","4"]);
    expect([...statuses].sort()).toEqual([200,409]);
    const buyer = statuses[0] === 200 ? 4 : 1;
    const name = buyer === 4 ? "عرشیا" : "بابا";
    await expect(page.getByRole("dialog")).toContainText("خریده: " + name);
    await expect(other.locator("article")).toContainText("خریده: " + name);
    const purchases = (await events(page)).filter(e => e.eventType === "shopping.bought");
    expect(purchases).toHaveLength(1);
    expect(purchases[0].userId).toBe(buyer);
    const stored = await (await page.request.get("/api/shopping/" + item.id)).json();
    expect(stored.data).toMatchObject({ createdBy: 2, boughtBy: buyer, updatedBy: buyer });
    console.log("Buy race [chat,list]",statuses,"stored buyer",buyer,"purchase events",purchases.length);
  } finally { await other.close(); }
});

test("chat vote, repeated vote, change, retract and close during vote", async ({ page }) => {
  const today = (await (await page.request.get("/api/home")).json()).data.date;
  const ids = [];
  for (const title of ["آش","سوپ"]) ids.push((await change(page,"proposals",2,{ kind:"home", title })).id);
  const poll = await change(page,"polls",1,{ mealDate:today, mealSlot:"lunch",proposalIds:ids });
  const path = "/api/polls/" + poll.id;
  await open(page,"علی");
  const card = page.locator(".activity").filter({ hasText: "آغاز کرد" });
  await card.getByRole("button").click();
  const dialog = page.getByRole("dialog");
  const options = dialog.locator(".poll-choice");
  async function vote(index: number, expected: number) {
    const response = page.waitForResponse(r => r.url().endsWith(path+"/vote") && r.request().method()==="PUT");
    await options.nth(index).click();
    const result = await response;
    expect(result.request().headers()["x-actor-id"]).toBe("3");
    expect(result.status()).toBe(expected);
    if (expected === 200) await expect(options.nth(index)).toBeEnabled();
  }
  await vote(0,200);
  await vote(0,200);
  await vote(1,200);
  await expect(options.nth(1)).toHaveAttribute("aria-pressed","true");
  await dialog.getByText("پس گرفتن رأی").click();
  await expect(dialog).toContainText("۰ از ۴ رأی");
  await page.route("**"+path+"/vote", async route => {
    await change(page,"polls/"+poll.id+"/close",4,{ winningOptionId:poll.options[0].id });
    await route.continue();
  }, { times: 1 });
  await vote(1,409);
  await expect(dialog).toContainText("بسته شده توسط عرشیا");
  await expect(options.first()).toBeDisabled();
  const votes = (await events(page)).filter(e => e.eventType?.startsWith("vote."));
  expect(votes.map(e => [e.eventType,e.userId,e.targetType,e.targetId])).toEqual([
    ["vote.cast",3,"poll",poll.id],["vote.changed",3,"poll",poll.id],["vote.removed",3,"poll",poll.id],
  ]);
  await dialog.getByLabel("بستن").click();
  await card.getByRole("button").click();
  await expect(dialog).toContainText("برنده · آش");
  await expect(options.last()).toBeDisabled();
});

test("proposal details support direct planning and respect later withdrawal", async ({ page }) => {
  const first = await change(page,"proposals",1,{ kind:"home", title:"عدسی" });
  const second = await change(page,"proposals",2,{ kind:"home", title:"کوکو" });
  await change(page,"proposals/"+second.id,2,{ state:"withdrawn" },"PATCH");
  await open(page,"عرشیا");
  const cards = page.locator(".activity");
  await cards.nth(1).getByRole("button").click();
  await expect(page.getByRole("dialog")).toContainText("پس گرفته شده");
  await expect(page.getByText("افزودن به برنامه")).toHaveCount(0);
  await page.getByLabel("بستن").click();
  await cards.first().getByRole("button").click();
  await page.getByText("افزودن به برنامه").click();
  await page.getByText("بررسی و ثبت").click();
  await page.getByRole("button",{ name: "ثبت در برنامه",exact:true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const plan = await (await page.request.get("/api/plan")).json();
  expect(plan.data[0]).toMatchObject({ proposalId: first.id, createdBy:4, mealSlot:"lunch" });
});
