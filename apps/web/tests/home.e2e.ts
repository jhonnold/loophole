import type { Schemas } from "@loophole/api-client";
import { expect, type Page, test } from "@playwright/test";
import { FIXTURE_SOLUTIONS } from "../src/lib/test-support/solutions.ts";
import { scrollsSideways, seedProgress } from "./board.ts";
import { attempt, DAILY_ID, inProgressList, mockDailyApi } from "./daily-mocks.ts";

// Today: the book of dailies (PhoneToday, PhoneGuest and WideToday artboards; PRD FR-21, FR-22,
// FR-24), against the daily and progress stand-ins (daily-mocks.ts). It is always the artboards'
// Wednesday, 9 hours and 14 minutes before the next day.

const WEDNESDAY = "2026-12-30";
const SOLVED = FIXTURE_SOLUTIONS["tiny-5"] ?? "";
const EMPTY_10 = "0".repeat(220);

/** The artboards' week: Monday solved, Tuesday half solved, today's 10×10 started. */
const WEEK: Record<string, Partial<Schemas["WeekPuzzle"]>> = {
  "2026-12-28/5": {
    solvers: 502,
    attempt: attempt({ status: "finished", elapsedMs: 33_000, ranked: true, rank: 96 }),
    progress: { solved: true, elapsedMs: 33_000, edges: SOLVED },
  },
  "2026-12-28/10": {
    progress: { solved: true, elapsedMs: 310_000, edges: EMPTY_10 },
  },
  "2026-12-29/5": {
    progress: { solved: false, elapsedMs: 200_000, edges: "0".repeat(60) },
  },
  [`${WEDNESDAY}/10`]: {
    puzzleId: "today-10",
    clues: ".".repeat(100),
    attempt: attempt({ puzzleId: "today-10", elapsedMs: 252_000 }),
    progress: { solved: false, elapsedMs: 252_000, edges: EMPTY_10 },
  },
};

const book = (page: Page) => page.getByRole("region", { name: "Book of dailies" });
const small = (page: Page) => page.getByRole("article", { name: "Small 5×5" });
const regular = (page: Page) => page.getByRole("article", { name: "Regular 10×10" });
const tab = (page: Page, name: RegExp) =>
  page.getByRole("group", { name: "Days this week" }).getByRole("button", { name });

test.beforeEach(({ page }) => page.clock.install({ time: new Date(`${WEDNESDAY}T14:46:00.000Z`) }));

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("today's page: the streak, a puzzle to open and one under way", async ({ page }) => {
    await mockDailyApi(page, { user: true, day: { current: WEDNESDAY }, week: WEEK });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Wed 30 December" })).toBeVisible();
    await expect(page.getByLabel("Streak")).toContainText("12 days in a row");
    // The clues wait for the ranked try to start.
    await expect(small(page)).toContainText("One ranked try");
    await expect(small(page)).toContainText("480 solved it. Fastest 00:19.");
    await expect(small(page).locator("svg text")).toHaveCount(0);
    await expect(small(page).getByRole("link", { name: "Open, Small 5×5" })).toHaveAttribute(
      "href",
      `/daily/${WEDNESDAY}/5`,
    );
    await expect(regular(page)).toContainText("Started. The clock is still running.");
    await expect(regular(page).getByRole("link", { name: /^Carry on,/ })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText("Thursday opens in 9h 14m");
    await expect(page.getByRole("link", { name: "Standings" })).toHaveAttribute(
      "href",
      "/standings",
    );
    expect(await scrollsSideways(page)).toBe(false);
  });

  test("earlier days by their tabs and by turning back, into last week too", async ({ page }) => {
    await mockDailyApi(page, { user: true, day: { current: WEDNESDAY }, week: WEEK });
    await page.goto("/");
    await tab(page, /^Tuesday 29 December, Easy, 0 of 2 solved$/).click();
    await expect(page).toHaveURL("/?day=2026-12-29");
    await expect(small(page)).toContainText("In progress, 03:20.");
    await expect(regular(page)).toContainText("Missed on the day.");
    await expect(regular(page).getByRole("link", { name: /^Play it/ })).toHaveAttribute(
      "href",
      "/daily/2026-12-29/10",
    );
    await page.getByRole("link", { name: "Mon 28" }).click();
    await expect(small(page)).toContainText("Solved in 00:33, 96th of 502.");
    await expect(small(page).locator("svg text")).toHaveCount(1);
    await expect(regular(page)).toContainText("Solved later, in 05:10.");
    await expect(tab(page, /^Monday 28 December, Easy, 2 of 2 solved$/)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Monday turns back into last week, whose tabs then show.
    await page.getByRole("link", { name: "Sun 27" }).click();
    await expect(page.getByRole("heading", { name: "Sun 27 December" })).toBeVisible();
    await expect(tab(page, /^Monday 21 December/)).toBeVisible();
    await page.getByRole("link", { name: "Mon 28" }).click();
    await page.getByRole("link", { name: "Tue 29" }).click();
    await book(page).getByRole("link", { name: "Today" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: "Wed 30 December" })).toBeVisible();
  });

  test("the book starts at the first day, and a day it doesn't have opens today", async ({
    page,
  }) => {
    const day = { current: WEDNESDAY };
    await mockDailyApi(page, { user: true, day, firstDay: "2026-12-29" });
    await page.goto("/?day=2026-12-29");
    await expect(page.getByRole("heading", { name: "Tue 29 December" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Mon 28" })).toHaveCount(0);
    await expect(tab(page, /^Monday/)).toHaveCount(0);
    for (const asked of ["2026-12-31", "2027-02-01", "2026-12-28", "soon"]) {
      await page.goto(`/?day=${asked}`);
      await expect(page).toHaveURL("/");
      await expect(page.getByRole("heading", { name: "Wed 30 December" })).toBeVisible();
    }
  });

  test("a guest gets the rules, the way into Learn and an account (FR-31)", async ({ page }) => {
    await mockDailyApi(page, { day: { current: WEDNESDAY } });
    await page.goto("/");
    await expect(page.getByText("Draw one loop.")).toBeVisible();
    await expect(small(page)).toContainText("Same for everyone");
    await expect(regular(page)).toContainText("Not ready yet.");
    await expect(regular(page).getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "See the moves" })).toHaveAttribute(
      "href",
      "/techniques",
    );
    await expect(page.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");
    await expect(page.getByLabel("Streak")).toHaveCount(0);
    await tab(page, /^Monday 28 December, Easy$/).click();
    await expect(small(page)).toContainText("Yours to play any time.");
    expect(await scrollsSideways(page)).toBe(false);
  });

  test("a guest's board is this device's, on today's puzzle too", async ({ page }) => {
    await mockDailyApi(page, { day: { current: WEDNESDAY } });
    await seedProgress(page, DAILY_ID, {
      edges: "0".repeat(60),
      elapsedMs: 65_000,
      solved: false,
    });
    await page.goto("/");
    await expect(small(page)).toContainText("In progress, 01:05.");
    await expect(small(page).locator("svg text")).toHaveCount(1);
  });

  test("the book moves on at 00:00 UTC (FR-22)", async ({ page }) => {
    const served = { current: WEDNESDAY };
    await mockDailyApi(page, { day: served });
    await page.goto("/");
    await expect(page.getByRole("timer")).toBeVisible();
    await page.clock.fastForward("09:13:50");
    await expect(page.getByRole("timer")).toHaveText(/^Thursday opens in 0m/);
    // Midnight passes but the server still has today's (a device clock ahead of the server's): the
    // page keeps asking.
    await page.clock.fastForward(40_000);
    await expect(page.getByRole("timer")).toHaveText(/^Thursday opens in 0m/);
    // The server moves on, and the next ask shows the new day.
    served.current = "2026-12-31";
    await page.clock.fastForward(40_000);
    await expect(page.getByRole("heading", { name: "Thu 31 December" })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText("Friday opens in 23h 58m");
  });

  test("the new day brings the player's streak and desk up to date", async ({ page }) => {
    const served = { current: WEDNESDAY };
    await mockDailyApi(page, { user: true, day: served, progressList: inProgressList() });
    await page.goto("/");
    await expect(page.getByLabel("Streak")).toBeVisible();
    await expect(page.getByRole("region", { name: "Still on your desk" })).toBeVisible();
    const asked = Promise.all([
      page.waitForRequest("**/api/users/u1/daily"),
      page.waitForRequest("**/api/users/u1/progress?*"),
    ]);
    served.current = "2026-12-31";
    await page.clock.fastForward("09:15:00");
    await expect(page.getByRole("heading", { name: "Thu 31 December" })).toBeVisible();
    await asked;
  });

  test("turning to another day keeps a refresh that is on its way", async ({ page }) => {
    const served = { current: WEDNESDAY };
    await mockDailyApi(page, { user: true, day: served });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Wed 30 December" })).toBeVisible();
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route("**/api/daily/week*", async (route) => {
      await held;
      await route.fallback();
    });
    served.current = "2026-12-31";
    const asked = page.waitForRequest("**/api/daily/week*");
    await page.clock.fastForward("09:15:00");
    await asked;
    await tab(page, /^Tuesday/).click();
    await expect(page.getByRole("heading", { name: "Tue 29 December" })).toBeVisible();
    answer();
    await expect(tab(page, /^Thursday 31 December/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tue 29 December" })).toBeVisible();
  });

  test("without the server, it says so and still offers the moves", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Daily puzzles need the server")).toBeVisible();
    await expect(page.getByRole("link", { name: "See the moves" })).toBeVisible();
  });

  test("the desk has the puzzles in progress; × puts one away (FR-21)", async ({ page }) => {
    const day = { current: WEDNESDAY };
    await mockDailyApi(page, { user: true, day, progressList: inProgressList() });
    await page.goto("/");
    const desk = page.getByRole("region", { name: "Still on your desk" });
    await expect(desk.getByRole("listitem")).toHaveCount(7);
    await expect(
      desk.getByRole("link", { name: "Carry on with 10×10, 12:30 so far" }),
    ).toHaveAttribute("href", "/play/p10");
    // An earlier daily opens on its own page.
    await expect(
      desk.getByRole("link", { name: "Carry on with 7×7, 04:51 so far" }),
    ).toHaveAttribute("href", "/daily/2026-11-28/7");
    await expect(desk.getByRole("link", { name: "All 7" })).toHaveAttribute(
      "href",
      "/puzzles?status=in-progress",
    );
    const gone = page.waitForRequest(
      (r) => r.method() === "DELETE" && r.url().endsWith("/api/users/u1/progress/p10"),
    );
    await desk.getByRole("button", { name: "Put away 10×10" }).first().click();
    await gone;
    await expect(desk.getByRole("listitem")).toHaveCount(6);
    await expect(desk.getByRole("link", { name: "All 6" })).toBeVisible();
    expect(await scrollsSideways(page)).toBe(false);
    // The way to the rest stays when all that lie here are put away.
    const list = inProgressList();
    const more = list.map((p) => ({ ...p, puzzleId: `more-${p.puzzleId}` }));
    await mockDailyApi(page, { user: true, day, progressList: [...list, ...more] });
    await page.reload();
    await expect(desk.getByRole("link", { name: "All 14" })).toBeVisible();
    for (let left = 7; left > 0; left--) {
      await desk
        .getByRole("button", { name: /^Put away/ })
        .first()
        .click();
      await expect(desk.getByRole("listitem")).toHaveCount(left - 1);
    }
    await expect(desk.getByRole("link", { name: "All 7" })).toBeVisible();
  });

  test("the header takes a second row on a screen narrower than most phones", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await mockDailyApi(page, { day: { current: WEDNESDAY } });
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
    expect(await scrollsSideways(page)).toBe(false);
  });
});

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a spread: the 5×5 left, the 10×10 right, with its clock running", async ({ page }) => {
    await mockDailyApi(page, { user: true, day: { current: WEDNESDAY }, week: WEEK });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Wednesday 30 December" })).toBeVisible();
    const left = await small(page).boundingBox();
    const right = await regular(page).boundingBox();
    if (!left || !right) throw new Error("missing a page");
    expect(right.y).toBe(left.y);
    expect(right.x).toBeGreaterThan(left.x + left.width);
    await expect(regular(page).getByRole("link")).toContainText("Carry on from 04:1");
    await page.clock.fastForward(60_000);
    await expect(regular(page).getByRole("link")).toContainText("Carry on from 05:1");
    await expect(book(page).getByRole("link", { name: "Tuesday 29" })).toBeVisible();
    await tab(page, /^Monday/).click();
    await expect(small(page).getByRole("link", { name: /^See your solve/ })).toBeVisible();
  });
});
