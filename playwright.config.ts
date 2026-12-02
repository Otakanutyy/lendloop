import { defineConfig, devices } from "@playwright/test";

/**
 * UI tests run against the preview build (real pages, fake Convex and Clerk;
 * see preview/scenario.ts). Set CHROME_PATH to use an installed Chrome instead
 * of the one `npx playwright install chromium` downloads.
 */
const executablePath = process.env.CHROME_PATH;

export default defineConfig({
  testDir: "tests/ui",
  fullyParallel: true,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    {
      name: "phone",
      use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true },
    },
  ],
  webServer: {
    command: "npm run preview:build && npm run preview:start",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
