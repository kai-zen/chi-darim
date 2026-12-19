import { test } from "./browser";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("family screens fit phone and desktop widths", async ({ page }) => {
  test.setTimeout(120000);
  async function review(name: string) {
    await page.evaluate(() => document.fonts.ready);
    for (const [width,height] of [[360,740],[390,844],[430,932],[1280,900]]) {
      await page.setViewportSize({width,height});
      if (name === "chat") {
        await expect(page.locator(".bubble.mine")).toBeInViewport({ratio: 1});
        const composer = await page.locator(".composer").boundingBox();
        const nav = await page.locator("nav").boundingBox();
        expect(composer!.y + composer!.height).toBeLessThanOrEqual(width < 700 ? nav!.y : height);
      }
      if (name === "form") {
        expect(await page.getByRole("dialog").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth),name).toBeLessThanOrEqual(width);
      if (process.env.REVIEW) await page.screenshot({path: ".next/review/"+name+width+".png",animations:"disabled"});
    }
  }
  await page.goto("/");
  const mom = page.getByRole("button",{name:"مامان",exact:true});
  await mom.waitFor();
  await review("picker");
  await mom.click();
  await page.locator(".today-meal").first().waitFor();
  await review("empty");
  async function create(path:string,data:unknown,actor=1,method="POST") {
    const response = await page.request.fetch("/api/"+path,{method,headers:{"X-Actor-Id":String(actor)},data});
    expect(response.ok(),path).toBeTruthy();
    return (await response.json()).data;
  }
  const date = (await (await page.request.get("/api/home")).json()).data.date;
  const ids = [];
  for (const title of ["قورمه‌سبزی","عدس پلو با کشمش","کوکو سبزی"]) ids.push((await create("proposals",{title,kind:"home"},ids.length+1)).id);
  await create("foods",{name:"قورمه‌سبزی"});
  await create("plan/"+date+"/lunch",{proposalId:ids[0]},2,"PUT");
  const poll = await create("polls",{mealDate:date,mealSlot:"dinner",proposalIds:ids.slice(1)});
  await create("polls/"+poll.id+"/vote",{optionId:poll.options[0].id},2,"PUT");
  await create("shopping",{name:"نان سنگک",quantity:"۲ عدد"},2);
  await create("messages",{clientId:randomUUID(),body:"شام چی بخوریم؟"},4);
  await create("messages",{clientId:randomUUID(),body:"بچه‌ها رأی بدین 😊"},2);
  for (const [name,selector] of [["home",".poll-choice"],["plan",".day"],["bank",".entries article"],["shopping","article"],["chat",".bubble"]]) {
    await page.goto(name==="home"?"/":"/"+name);
    await page.locator(selector).first().waitFor({timeout:5000});
    await review(name);
    if(name==="home") {
      await page.getByRole("button",{name:"پیشنهاد غذا",exact:true}).click();
      await page.getByRole("dialog").waitFor();
      await review("form");
    }
  }
});
