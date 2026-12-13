import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  webServer: [
    {
      command: "node services/portal/scripts/mock-bff.mjs",
      port: 18001,
      cwd: "/Users/mac/projects/priceforcast",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "BFF_URL=http://localhost:18001 pnpm dev",
      port: 3000,
      cwd: "/Users/mac/projects/priceforcast/services/portal",
      reuseExistingServer: !process.env.CI,
    },
  ],
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});