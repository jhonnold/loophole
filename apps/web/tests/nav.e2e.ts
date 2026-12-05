import { expect, test } from "@playwright/test";
import { mockDailyApi, TODAY } from "./daily-mocks.ts";

// The header's main navigation underlines the current page's section (docs/DECISIONS.md, "The
// header marks the current page's section"): its own page is aria-current="page", the rest of the
// section aria-current="true".

const SHU = "rgb(194, 59, 34)";

for (const [path, label, current] of [
  ["/", "Today", "page"],
  ["/puzzles", "Puzzles", "page"],
  ["/in-progress", "Today", "true"],
  ["/create", "Create", "page"],
  ["/leaderboard", "Ranks", "page"],
  ["/techniques", "Today", "true"],
  [`/daily/${TODAY}/7`, "Today", "true"],
] as const) {
  test(`${path} underlines ${label}`, async ({ page }) => {
    await mockDailyApi(page, { user: true });
    await page.goto(path);
    const nav = page.getByRole("navigation", { name: "Main" });
    const item = nav.getByRole("link", { name: label });
    await expect(item).toHaveAttribute("aria-current", current);
    await expect(item).toHaveCSS("border-bottom-color", SHU);
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
  });
}

test("the account page underlines nothing", async ({ page }) => {
  await mockDailyApi(page, { user: true });
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Account", exact: true })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Main" }).locator("[aria-current]"),
  ).toHaveCount(0);
});
