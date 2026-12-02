import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, trackErrors } from "./helpers";

test("the integration API reference renders every endpoint", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/api-docs");
  await expect(page.getByRole("heading", { name: "Integration API", exact: true })).toBeVisible();
  for (const path of [
    "/automation/notifications",
    "/automation/overdue-loans",
    "/automation/reminder-status",
    "/automation/workflow-failures",
    "/webhook/lendloop/request-events",
  ]) {
    await expect(page.locator(".opblock-summary-path", { hasText: path })).toBeVisible();
  }
  // Read-only: no "Try it out" button anywhere.
  await page.locator(".opblock-summary-path", { hasText: "/automation/notifications" }).click();
  await expect(page.getByText("schema NotificationClaim", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try it out" })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  expect(errors).toEqual([]);
});

test("the spec itself is served", async ({ request }) => {
  const response = await request.get("/openapi.yaml");
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain("openapi: 3.1.0");
});
