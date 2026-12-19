import { test as base, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";

// Own the Node process directly so Windows can stop it without killing a shell tree.
const test = base.extend({
  page: async ({ page, baseURL }, runTest, info) => {
    const url = new URL(baseURL!);
    const env = { ...process.env, DATABASE_PATH: info.outputPath("family.sqlite") };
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
