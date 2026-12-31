import { expect, type Page, test } from "@playwright/test";
import { FIXTURE_SOLUTIONS } from "../src/lib/test-support/solutions.ts";
import { scrollsSideways } from "./board.ts";
import { mockDailyApi } from "./daily-mocks.ts";
import { mockLibraryApi } from "./library-mocks.ts";

// The Puzzles book (PhonePuzzles and WidePuzzles artboards, PRD FR-32) against a stand-in for
// `GET /api/puzzles` (library-mocks.ts): 47 puzzles.

const PROGRESS = {
  "lib-2": { elapsedMs: 220_000 },
  "lib-3": { solved: true, late: true },
  "small-7": { solved: true, edges: FIXTURE_SOLUTIONS["small-7"] },
};

const book = (page: Page) => page.getByRole("region", { name: "Puzzles" });
const squares = (page: Page) => book(page).locator('a[href^="/play"], a[href^="/daily"]');
const count = (page: Page) => page.locator(".count");
const tag = (page: Page, name: string) =>
  page.getByRole("group", { name: "Tags" }).getByRole("button", { name });
const level = (page: Page, name: string) =>
  page.getByRole("group", { name: "Level" }).getByRole("button", { name });

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a page has the blank square and five puzzles; turning it is in the history", async ({
    page,
  }) => {
    await mockDailyApi(page, { user: true });
    const queries = await mockLibraryApi(page, { user: true, progress: PROGRESS });
    await page.goto("/puzzles");
    await expect(count(page)).toHaveText("47 puzzles");
    await expect(page.getByRole("heading", { name: "New medium" })).toBeVisible();
    await expect(squares(page)).toHaveCount(5);
    await expect(squares(page).nth(0)).toHaveText(/12×12 Hard\s*by tsuru/);
    await expect(squares(page).nth(0)).toHaveAttribute("href", "/play/lib-1");
    await expect(squares(page).nth(1)).toContainText("by inkwell, 03:40");
    await expect(squares(page).nth(2)).toContainText("15×15 Easy, solved");
    await expect(squares(page).nth(4)).toContainText("by you");
    await expect(book(page).getByText("1 of 8")).toBeVisible();
    await expect(book(page).getByRole("link", { name: "Back" })).toHaveCount(0);
    expect(await scrollsSideways(page)).toBe(false);

    await book(page).getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(/\/puzzles\?page=2$/);
    await expect(book(page).getByText("2 of 8")).toBeVisible();
    await expect(squares(page)).toHaveCount(6);
    // A daily opens on its own page.
    await expect(squares(page).first()).toHaveAttribute("href", "/daily/2026-11-29/10");
    await expect(squares(page).first()).toContainText("Daily, 29 Nov");
    expect(queries).toEqual(["?offset=0&limit=5", "?offset=5&limit=6"]);
    await page.goBack();
    await expect(book(page).getByText("1 of 8")).toBeVisible();
  });

  test("tags and level tabs filter, start at page one, and follow the address", async ({
    page,
  }) => {
    await mockDailyApi(page, { user: true });
    const queries = await mockLibraryApi(page, { user: true, progress: PROGRESS });
    await page.goto("/puzzles?page=3");
    await expect(book(page).getByText("3 of 8")).toBeVisible();
    await tag(page, "8 to 15").click();
    await expect(page).toHaveURL(/\/puzzles\?size=8-15$/);
    await expect(tag(page, "8 to 15")).toHaveAttribute("aria-pressed", "true");
    // The blank square offers the sizes that fit.
    await expect(page.getByRole("button", { name: /^Make a medium/ })).toHaveCount(2);
    await level(page, "Hard").click();
    await expect(page).toHaveURL(/\/puzzles\?size=8-15&level=hard$/);
    await tag(page, "Solved").click();
    await expect(page).toHaveURL(/\/puzzles\?status=solved&size=8-15&level=hard$/);
    await expect(page.getByRole("heading", { name: /^New/ })).toHaveCount(0);
    await expect(
      page.getByText("No puzzle has all of these tags. Take one off to see more."),
    ).toBeVisible();
    expect(queries.at(-1)).toBe("?status=solved&size=8-15&level=hard&offset=0&limit=6");

    // Pressing a tag again takes it off; Clear tags leaves the level.
    await tag(page, "8 to 15").click();
    await expect(count(page)).toHaveText("1 puzzle");
    await expect(squares(page).first()).toContainText("7×7 Hard, solved");
    await page.getByRole("button", { name: "Clear tags" }).click();
    await expect(page).toHaveURL(/\/puzzles\?level=hard$/);
    await page.goBack();
    await expect(tag(page, "Solved")).toHaveAttribute("aria-pressed", "true");
  });

  test("old addresses still open: in progress, player-made, and a page past the end", async ({
    page,
  }) => {
    await mockDailyApi(page, { user: true });
    await mockLibraryApi(page, { user: true, progress: PROGRESS });
    await page.goto("/in-progress");
    await expect(page).toHaveURL(/\/puzzles\?status=in-progress$/);
    await expect(count(page)).toHaveText("1 puzzle");
    await page.goto("/puzzles?source=submitted");
    await expect(tag(page, "Player-made")).toHaveAttribute("aria-pressed", "true");
    await page.goto("/puzzles?page=99");
    await expect(page).toHaveURL(/\/puzzles\?page=8$/);
    await expect(book(page).getByText("8 of 8")).toBeVisible();
    await expect(squares(page)).toHaveCount(6);
  });

  test("a guest has no status tags, and sees this device's boards", async ({ page }) => {
    await mockDailyApi(page);
    const queries = await mockLibraryApi(page);
    await page.addInitScript(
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
    // What needs an account is left out of the request.
    await page.goto("/puzzles?kind=mine&status=solved&size=5-7&page=2");
    await expect(squares(page).filter({ hasText: "7×7" })).toContainText("7×7 Hard, solved");
    await expect(tag(page, "Solved")).toHaveCount(0);
    await expect(tag(page, "Made by you")).toHaveCount(0);
    expect(queries).toEqual(["?size=5-7&offset=5&limit=6"]);
  });

  test("says so when the server can't be reached", async ({ page }) => {
    await mockDailyApi(page);
    await page.route("**/api/puzzles?*", (route) => route.abort());
    await page.goto("/puzzles");
    await expect(book(page).getByText("Couldn't reach the server.")).toBeVisible();
  });
});

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("two pages lie open, with the level tabs and their counts on the right", async ({
    page,
  }) => {
    await mockDailyApi(page, { user: true });
    const queries = await mockLibraryApi(page, { user: true });
    // The second page is on the right of the first pair.
    await page.goto("/puzzles?page=2");
    await expect(squares(page)).toHaveCount(11);
    await expect(level(page, "All")).toHaveText(/All\s*47 puzzles/);
    const left = await page.getByRole("list", { name: "Page 1" }).boundingBox();
    const right = await page.getByRole("list", { name: "Page 2" }).boundingBox();
    const tab = await level(page, "All").boundingBox();
    // An 8×12 board is centred in a square like the others.
    const tall = await squares(page).filter({ hasText: "8×12" }).locator("svg").boundingBox();
    expect(tall?.height).toBeCloseTo(tall?.width ?? 0, 0);
    if (!left || !right || !tab) throw new Error("missing a page or the tabs");
    expect(right.y).toBe(left.y);
    expect(right.x).toBeGreaterThan(left.x + left.width);
    expect(tab.x).toBeGreaterThan(right.x + right.width);

    await book(page).getByRole("link", { name: "Turn the page" }).click();
    await expect(page).toHaveURL(/\/puzzles\?page=3$/);
    await expect(squares(page)).toHaveCount(12);
    await book(page).getByRole("link", { name: "Turn back" }).click();
    await expect(page).toHaveURL(/\/puzzles$/);
    expect(queries).toEqual(["?offset=0&limit=11", "?offset=11&limit=12", "?offset=0&limit=11"]);
  });
});
