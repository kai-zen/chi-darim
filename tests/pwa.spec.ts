import { expect } from "@playwright/test";
import { test } from "./browser";

test("the Persian install manifest and home-screen icons load", async ({ page }) => {
  await page.goto("/");
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute("href");
  const response = await page.request.get(manifestUrl!);
  expect(response.headers()["content-type"]).toContain("application/manifest+json");
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    name: "چی داریم؟", lang: "fa", dir: "rtl", start_url: "/", display: "standalone",
  });
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", manifest.theme_color);
  expect(manifest.icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ sizes: "192x192" }),
    expect.objectContaining({ sizes: "512x512" }),
    expect.objectContaining({ purpose: "maskable" }),
  ]));

  const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((links: HTMLLinkElement[]) => links.map(link => ({
      src: link.href, sizes: link.sizes.value,
    })));
  expect(icons).toHaveLength(2);
  for (const icon of [...icons, ...manifest.icons]) {
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, icon.src);
    expect(size, icon.src).toBe(icon.sizes);
  }
});
