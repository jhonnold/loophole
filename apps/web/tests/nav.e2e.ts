import { expect, test } from "@playwright/test";
import { mockDailyApi, TODAY } from "./daily-mocks.ts";

// The header's main navigation underlines the current page's section (docs/DECISIONS.md, "The
// header marks the current page's section"): its own page is aria-current="page", the rest of the
// section aria-current="true".

const SHU = "rgb(194, 59, 34)";

for (const [path, label, current] of [
  ["/", "Today", "page"],
  ["/puzzles", "Puzzles", "page"],
  ["/in-progress", "Puzzles", "page"],
  ["/create", "Create", "page"],
  ["/standings", "Today", "true"],
  ["/techniques", "Learn", "page"],
  ["/how-to-play", "Learn", "true"],
  [`/daily/${TODAY}/5`, "Today", "true"],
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

for (const name of ["Account", "Privacy", "Contact"]) {
  test(`the ${name.toLowerCase()} page underlines nothing`, async ({ page }) => {
    await mockDailyApi(page, { user: true });
    await page.goto(`/${name.toLowerCase()}`);
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Main" }).locator("[aria-current]"),
    ).toHaveCount(0);
  });
}

test("a guest finds privacy and contact from Today, and contact from a lost password", async ({
  page,
}) => {
  await mockDailyApi(page);
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { name: "Privacy", exact: true })).toBeVisible();
  await page.goto("/login");
  await page.getByRole("link", { name: "Ask an admin for a reset link" }).click();
  await expect(page.getByRole("link", { name: "Loophole server on Discord" })).toHaveAttribute(
    "href",
    /^https:\/\/discord\.gg\//,
  );
});
