import { test as base, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";

// Own the Node process directly so Windows can stop it without killing a shell tree.
export const test = base.extend({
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
