import { expect, type Page, test } from "@playwright/test";
import { FIXTURE_SOLUTIONS } from "../src/lib/test-support/solutions.ts";
import { scrollsSideways } from "./board.ts";
import { mockDailyApi } from "./daily-mocks.ts";
import { mockLibraryApi } from "./library-mocks.ts";

// The puzzle library (Puzzles and PuzzlesDesktop artboards) against a stand-in for
// `GET /api/puzzles` (library-mocks.ts).

const PROGRESS = {
  "lib-2": { solved: false, elapsedMs: 220_000 },
  "small-7": { solved: true, elapsedMs: 58_000 },
};

const cards = (page: Page) => page.getByRole("list", { name: "Puzzles" }).getByRole("listitem");
const summary = (page: Page) => page.getByRole("region", { name: "Results" }).getByRole("status");

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("filters change the URL and the results; Load more adds the next page", async ({ page }) => {
    await mockDailyApi(page, { user: true });
    const queries = await mockLibraryApi(page, { user: true, progress: PROGRESS });
    await page.goto("/puzzles");
    await expect(summary(page)).toContainText("47 puzzles · newest first");
    await expect(summary(page)).toContainText("Showing 1–20");
    await expect(cards(page)).toHaveCount(20);
    const first = cards(page).first();
    await expect(first).toContainText("12×12");
    await expect(first).toContainText("Player-made · by tsuru · 30 Nov");
    await expect(first.getByRole("link")).toHaveAttribute("href", "/play/lib-1");
    await expect(cards(page).nth(1)).toContainText("In progress · 03:40");
    expect(await scrollsSideways(page)).toBe(false);

    await page.getByRole("button", { name: "Load more" }).click();
    await expect(summary(page)).toContainText("Showing 1–40");
    await page.getByRole("button", { name: "Load more" }).click();
    await expect(summary(page)).toContainText("Showing 1–47");
    await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
    expect(queries.slice(0, 3)).toEqual([
      "?offset=0&limit=20",
      "?offset=20&limit=20",
      "?offset=40&limit=20",
    ]);

    await page.getByLabel("Size").selectOption({ label: "8–15" });
    await expect(page).toHaveURL(/\/puzzles\?size=8-15$/);
    await expect(summary(page)).toContainText("21 puzzles");
    await page.getByLabel("Source").selectOption({ label: "Built-in" });
    await expect(page).toHaveURL(/\/puzzles\?size=8-15&source=builtin$/);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toContainText("10×10");
    await expect(cards(page).first()).toContainText("Built-in");
    await page.getByLabel("Size").selectOption({ label: "Any" });
    await expect(page).toHaveURL(/\/puzzles\?source=builtin$/);
    await expect(summary(page)).toContainText("7 puzzles");
    await page.getByLabel("Status").selectOption({ label: "Solved" });
    await expect(page).toHaveURL(/\/puzzles\?source=builtin&status=solved$/);
    await expect(summary(page)).toContainText("1 puzzle ·");
    await expect(cards(page).first()).toContainText("Solved · 00:58");
    expect(queries.at(-1)).toBe("?source=builtin&status=solved&offset=0&limit=20");

    // The filters follow the URL back.
    await page.goBack();
    await expect(page).toHaveURL(/\/puzzles\?source=builtin$/);
    await expect(page.getByLabel("Status")).toHaveValue("");
    await expect(page.getByLabel("Source")).toHaveValue("builtin");
    await expect(cards(page)).toHaveCount(7);
  });

  test("a guest has no status filter, and sees each puzzle's status from this device", async ({
    page,
  }) => {
    await mockDailyApi(page);
    const queries = await mockLibraryApi(page);
    await page.goto("/");
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [
        "loophole:progress:small-7",
        JSON.stringify({
          v: 1,
          edges: FIXTURE_SOLUTIONS["small-7"],
          elapsedMs: 12_000,
          solved: true,
        }),
      ],
    );
    // A status in the URL is left out of the request: the API needs a login for it.
    await page.goto("/puzzles?source=builtin&status=solved");
    await expect(page.getByLabel("Status")).toHaveCount(0);
    await expect(page.getByLabel("Source")).toHaveValue("builtin");
    await expect(cards(page)).toHaveCount(7);
    await expect(cards(page).filter({ hasText: "7×7" })).toContainText("Solved · 00:12");
    await expect(cards(page).filter({ hasText: "40×40" })).toContainText(
      "New · best on a big screen",
    );
    expect(queries).toEqual(["?source=builtin&offset=0&limit=20"]);
  });
});

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the filters sit beside the results, two cards to a row", async ({ page }) => {
    await mockDailyApi(page, { user: true });
    await mockLibraryApi(page, { user: true });
    await page.goto("/puzzles");
    const filters = await page.getByRole("form", { name: "Filter puzzles" }).boundingBox();
    const first = await cards(page).nth(0).boundingBox();
    const second = await cards(page).nth(1).boundingBox();
    if (!filters || !first || !second) throw new Error("missing the filters or a card");
    expect(first.x).toBeGreaterThan(filters.x + filters.width);
    expect(second.y).toBe(first.y);
    expect(second.x).toBeGreaterThan(first.x + first.width);
  });
});
