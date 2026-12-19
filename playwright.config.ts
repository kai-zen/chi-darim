import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3147";
export default defineConfig({
  testMatch: "tests/*.spec.ts",
  use: {
    baseURL, viewport: { width: 360, height: 740 },
    channel: process.platform === "win32" ? "msedge" : "chromium",
  },
});
