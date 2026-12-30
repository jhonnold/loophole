import { expect, test } from "@playwright/test";
import { mockAdminApi } from "./admin-mocks.ts";
import { scrollsSideways } from "./board.ts";
import { USER } from "./daily-mocks.ts";

// The admin page: sign-ups and reset links (FR-19, FR-20) and system health (PRD §5), against the
// stand-in in admin-mocks.ts.

test.use({ viewport: { width: 360, height: 560 }, hasTouch: true, isMobile: true });

test("approves and declines the players who wait", async ({ page }) => {
  await mockAdminApi(page);
  await page.goto("/admin");
  const tsuru = page.getByRole("listitem").filter({ hasText: "tsuru" });
  await expect(tsuru).toContainText(/asked 2d 0h ago/);
  expect(await scrollsSideways(page)).toBe(false);
  const approved = page.waitForRequest("**/api/admin/signups/w1/approve");
  await page.getByRole("button", { name: "Approve tsuru" }).click();
  expect((await approved).method()).toBe("POST");
  await expect(tsuru).toHaveCount(0);
  const declined = page.waitForRequest("**/api/admin/signups/w2");
  await page.getByRole("button", { name: "Decline buy_cheap_loops" }).click();
  expect((await declined).method()).toBe("DELETE");
  await expect(page.getByText("No one is waiting.")).toBeVisible();
});

test("says so when a player it approves no longer waits", async ({ page }) => {
  await mockAdminApi(page);
  await page.goto("/admin");
  const approve = page.getByRole("button", { name: "Approve tsuru" });
  await expect(approve).toBeVisible();
  // Another admin declines tsuru meanwhile.
  await page.route("**/api/admin/signups", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/admin/signups/w1/approve", (route) => {
    const detail = "This sign-up is no longer waiting.";
    const json = { title: "Sign-up not found", status: 404, detail };
    return route.fulfill({ status: 404, contentType: "application/problem+json", json });
  });
  await approve.click();
  await expect(page.getByRole("alert")).toHaveText("This sign-up is no longer waiting.");
  await expect(page.getByText("No one is waiting.")).toBeVisible();
});

test("makes a reset link to copy, or says that nobody has the name", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockAdminApi(page);
  await page.goto("/admin");
  await page.getByLabel("Username").fill("nobody");
  await page.getByRole("button", { name: "Make a link" }).click();
  await expect(page.getByRole("alert")).toHaveText("No approved account has this username.");
  await page.getByLabel("Username").fill("kuroneko");
  await page.getByRole("button", { name: "Make a link" }).click();
  const link = page.getByLabel("Reset link");
  await expect(link).toHaveValue(/\/reset-password#token=t+$/);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await link.inputValue());
  expect(await scrollsSideways(page)).toBe(false);
});

test("shows system health in words: checks, queue, daily stock, failures, versions", async ({
  page,
}) => {
  await mockAdminApi(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "System health" })).toBeVisible();
  const health = page.locator("dl.health");
  await expect(health).toContainText("Database");
  await expect(health).toContainText("OK");
  await expect(health).toContainText("Down: No answer within 2000 ms");
  await expect(health).toContainText(/2 waiting \(oldest 2m \d\ds\), 1 running/);
  await expect(health).toContainText("Small 5×5: 3 days ahead");
  await expect(health).toContainText("Large 20×20: today only");
  await expect(health).toContainText("Giant 40×40: today's is missing");
  await expect(health).toContainText("app 4f8cb61, generator 1, bun 1.3.13");
  await expect(page.getByText(/generate · timeout · 10m \d\ds ago/)).toBeVisible();
  await expect(page.getByText("Stopped after the 60 s time limit.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Reported puzzles" })).toBeVisible();
  await expect(page.getByText("No open reports.")).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
});

test("a player who isn't an admin sees nothing of it", async ({ page }) => {
  await page.route("**/api/session", (route) => route.fulfill({ json: { user: USER } }));
  await page.route("**/api/admin/health", (route) => route.fulfill({ status: 403, json: {} }));
  await page.goto("/admin");
  await expect(page.getByText("Admins only.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "System health" })).toHaveCount(0);
});

test("a guest sees nothing of it either", async ({ page }) => {
  await page.route("**/api/session", (route) => route.fulfill({ json: { user: null } }));
  await page.goto("/admin");
  await expect(page.getByText("Admins only.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "System health" })).toHaveCount(0);
});
