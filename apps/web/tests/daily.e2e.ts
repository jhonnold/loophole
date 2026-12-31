import { createGrid } from "@loophole/core";
import { expect, type Page, test } from "@playwright/test";
import { dayHeading, shortDay } from "../src/lib/daily/days.ts";
import { FIXTURE_SOLUTIONS } from "../src/lib/test-support/solutions.ts";
import { board, edgePoint, lines, scrollsSideways } from "./board.ts";
import { attempt, BOARD, DAILY_ID, dayAfter, mockDailyApi, TODAY } from "./daily-mocks.ts";

// Daily puzzles, ranked play and leaderboards against a stand-in for the API (daily-mocks.ts):
// `bun run test:e2e` runs with no server. The real API is covered by daily.auth-e2e.ts.

const grid5 = createGrid(5, 5);
const SOLUTION = FIXTURE_SOLUTIONS["tiny-5"];

test.describe("home on a phone (HomeV2 artboards, FR-22, FR-24)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("today's puzzles as covers, the countdown and a new puzzle; a guest is offered an account", async ({
    page,
  }) => {
    await mockDailyApi(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Today's puzzles" })).toBeVisible();
    await expect(page.getByRole("timer")).toContainText("new puzzles in");
    const covers = page.getByRole("list", { name: "Today's daily puzzles" });
    const small = covers.getByRole("link", { name: /Small.*New · not started/ });
    await expect(small).toHaveAttribute("href", `/daily/${TODAY}/5`);
    await expect(small).toHaveCSS("background-color", "rgb(242, 196, 206)");
    // The dailies' level, said once for both (PRD FR-7, FR-22).
    await expect(page.getByText("All hard · same for everyone")).toBeVisible();
    await expect(covers.getByText("Not ready yet")).toHaveCount(1);
    // The button under the covers starts the first daily ready.
    await expect(page.getByRole("link", { name: "Start Small · 5×5" })).toHaveAttribute(
      "href",
      `/daily/${TODAY}/5`,
    );
    await expect(page.getByText("With an account, your daily solves are ranked")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");
    await expect(page.getByRole("heading", { name: "New puzzle 練習" })).toBeVisible();
    expect(await scrollsSideways(page)).toBe(false);
  });

  test("a logged-in player sees their streak and their solved daily", async ({ page }) => {
    await mockDailyApi(page, {
      user: true,
      attempt: attempt({ status: "finished", elapsedMs: 198_000, ranked: true, rank: 214 }),
    });
    await page.goto("/");
    await expect(page.getByLabel("Streak")).toContainText("12 day streak");
    const covers = page.getByRole("list", { name: "Today's daily puzzles" });
    await expect(covers.getByRole("link", { name: /Small.*Solved · 03:18/ })).toBeVisible();
  });

  test("an unfinished daily under Continue opens its daily page, not practice (FR-22)", async ({
    page,
  }) => {
    await mockDailyApi(page, { user: true, inProgress: true });
    await page.goto("/");
    const resume = page.getByRole("link", { name: `Daily · ${shortDay(TODAY)} · Small 5×5` });
    await expect(resume).toHaveAttribute("href", `/daily/${TODAY}/5`);
    await expect(page.locator(`a[href="/play/${DAILY_ID}"]`)).toHaveCount(0);
  });

  test("the covers and the countdown roll over at 00:00 UTC (FR-22)", async ({ page }) => {
    const served = { current: TODAY };
    await mockDailyApi(page, { day: served });
    await page.clock.install({ time: new Date(`${TODAY}T23:59:50.000Z`) });
    await page.goto("/");
    await expect(page.getByRole("timer")).toContainText("new puzzles in 0m");
    // Midnight passes but the server still has today's set (a device clock ahead of the server's):
    // the page keeps asking.
    await page.clock.fastForward(40_000);
    await expect(page.getByRole("timer")).toContainText("new puzzles in 0m");
    // The server gets the next day's set, and the next ask shows it.
    served.current = dayAfter(TODAY);
    await page.clock.fastForward(40_000);
    await expect(page.locator(".heading .date")).toHaveText(dayHeading(dayAfter(TODAY)));
    await expect(page.getByRole("timer")).toContainText("new puzzles in 23h 58m");
  });

  test("without the server, Home says so and still offers the techniques", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Daily puzzles need the server")).toBeVisible();
    await expect(page.getByRole("link", { name: /New to Slitherlink/ })).toHaveAttribute(
      "href",
      "/techniques",
    );
  });
});

test.describe("daily play", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("a guest plays today's daily unranked", async ({ page }) => {
    await mockDailyApi(page);
    await page.goto(`/daily/${TODAY}/5`);
    await expect(page.getByRole("heading", { name: "Small · 5×5" })).toBeVisible();
    await expect(page.getByText(/^Daily · .* · Hard$/).first()).toBeVisible();
    await expect(board(page)).toBeVisible();
    await expect(page.getByText("Playing unranked.")).toBeVisible();
  });

  test("a ranked solve: start, solve, the server's rank on the Solved screen (FR-17, FR-25)", async ({
    page,
  }) => {
    await mockDailyApi(page, {
      user: true,
      // Solved earlier, unranked: a ranked attempt still starts from an empty board.
      progress: SOLUTION,
      finished: attempt({
        status: "finished",
        elapsedMs: 198_000,
        ranked: true,
        rank: 214,
        finishedAt: new Date().toISOString(),
      }),
    });
    await page.goto(`/daily/${TODAY}/5`);
    await expect(page.getByRole("heading", { name: "Ranked solve" })).toBeVisible();
    await expect(board(page)).toHaveCount(0);
    await expect(page.getByText("Starting clears any unranked progress")).toBeVisible();
    await page.getByRole("button", { name: "Start" }).click();
    await expect(board(page)).toBeVisible();
    await expect(lines(page)).toHaveCount(0);
    // A ranked clock never pauses.
    await expect(page.getByRole("button", { name: /Pause/ }).first()).toBeDisabled();
    const finish = page.waitForRequest((r) => r.url().endsWith(`/attempts/${DAILY_ID}/finish`));
    for (let e = 0; e < SOLUTION.length; e++) {
      if (SOLUTION[e] !== "1") continue;
      const p = await edgePoint(page, grid5, e);
      await page.touchscreen.tap(p.x, p.y);
    }
    const sent = (await finish).postDataJSON() as { edges: string; elapsedMs: number };
    expect(sent.edges.replaceAll("2", "0")).toBe(SOLUTION.replaceAll("2", "0"));
    await expect(page.getByRole("img", { name: "Solved", exact: true })).toBeVisible();
    await expect(page.getByText("Rank today")).toBeVisible();
    await expect(page.getByText("#214")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "You" })).toContainText("03:18");
  });

  test("a hint during a ranked attempt makes it unranked, and the clock starts from the server's time (FR-12)", async ({
    page,
  }) => {
    await mockDailyApi(page, { user: true, attempt: attempt({ elapsedMs: 30_000 }) });
    await page.goto(`/daily/${TODAY}/5`);
    await expect(page.getByRole("timer")).toContainText("00:3");
    await page.getByRole("button", { name: "Hint" }).click();
    await expect(page.getByText("Hint used · unranked").first()).toBeVisible();
  });

  test("a ranked solve the server never got is sent again (FR-17)", async ({ page }) => {
    await mockDailyApi(page, {
      user: true,
      attempt: attempt(),
      // The board is solved on reopening, as if the answer was lost with the tab.
      progress: SOLUTION,
      finished: attempt({
        status: "finished",
        elapsedMs: 198_000,
        ranked: true,
        rank: 214,
        finishedAt: new Date().toISOString(),
      }),
    });
    let lost = false;
    await page.route(`**/api/users/u1/attempts/${DAILY_ID}/finish`, (route) => {
      if (lost) return route.fallback();
      lost = true;
      return route.abort();
    });
    await page.goto(`/daily/${TODAY}/5`);
    await expect(page.getByText("Couldn't reach the server")).toBeVisible();
    await expect(page.getByRole("img", { name: "Solved", exact: true })).toBeVisible({
      timeout: 15_000,
    });
    expect(lost).toBe(true);
  });

  test("a Start refused because the day ended plays on unranked (FR-22)", async ({ page }) => {
    await mockDailyApi(page, { user: true, endsOnStart: true });
    await page.goto(`/daily/${TODAY}/5`);
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByText("This daily's day is over")).toBeVisible();
    await expect(board(page)).toBeVisible();
  });
});

test.describe("Solved screen (Solved artboard, FR-23, FR-24)", () => {
  test.use({ viewport: { width: 390, height: 900 }, hasTouch: true, isMobile: true });

  test("stamp, time, rank, best and the leaderboard around the player", async ({ page }) => {
    await mockDailyApi(page, {
      user: true,
      attempt: attempt({ status: "finished", elapsedMs: 198_000, ranked: true, rank: 214 }),
      progress: SOLUTION,
    });
    await page.goto(`/daily/${TODAY}/5`);
    await expect(page.getByRole("img", { name: "Solved", exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: "Your solved board" })).toBeVisible();
    await expect(page.getByText("03:18").first()).toBeVisible();
    await expect(page.getByText("#214")).toBeVisible();
    await expect(page.getByText("02:51")).toBeVisible();
    await expect(page.getByRole("heading", { name: "番付 Leaderboard" })).toBeVisible();
    await expect(page.getByText("25 cells · today")).toBeVisible();
    const rows = page.getByRole("listitem");
    await expect(rows.filter({ hasText: "kuroneko" })).toContainText("01:12");
    await expect(rows.filter({ hasText: "You" })).toContainText("214");
    await expect(rows.filter({ hasText: "bamboo" })).toContainText("213");
    await expect(page.getByRole("link", { name: /Next: Regular 10×10/ })).toHaveAttribute(
      "href",
      `/daily/${TODAY}/10`,
    );
    await expect(page.getByRole("link", { name: "All-time board" })).toHaveAttribute(
      "href",
      "/standings?size=5&scope=all&level=hard",
    );
    expect(await scrollsSideways(page)).toBe(false);

    await page.getByRole("button", { name: "Play again, unranked" }).click();
    await expect(page.getByText("Playing again for practice")).toBeVisible();
  });

  test("share copies the result when the phone cannot share it, and says so", async ({ page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined }));
    await mockDailyApi(page, {
      user: true,
      attempt: attempt({ status: "finished", elapsedMs: 198_000, ranked: true, rank: 214 }),
      progress: SOLUTION,
    });
    await page.goto(`/daily/${TODAY}/5`);
    await page.getByRole("button", { name: "Share result" }).click();
    await expect(page.getByRole("status")).toHaveText("Result copied.");
  });

  test("share hands the result to the phone's share sheet and says it was shared", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: async () => {}, configurable: true });
    });
    await mockDailyApi(page, {
      user: true,
      attempt: attempt({ status: "finished", elapsedMs: 198_000, ranked: true, rank: 214 }),
      progress: SOLUTION,
    });
    await page.goto(`/daily/${TODAY}/5`);
    await page.getByRole("button", { name: "Share result" }).click();
    await expect(page.getByRole("status")).toHaveText("Result shared.");
  });
});

/** Both of today's dailies are made; the mock's own set has no 10×10 yet. */
const bothReady = (page: Page) =>
  page.route("**/api/daily", (route) =>
    route.fulfill({
      json: {
        day: TODAY,
        live: true,
        nextAt: `${dayAfter(TODAY)}T00:00:00.000Z`,
        puzzles: [
          { size: 5, level: "hard", puzzleId: DAILY_ID },
          { size: 10, level: "hard", puzzleId: "e2e-daily-10" },
        ],
      },
    }),
  );

test.describe("standings on a phone (PhoneStandings artboard, FR-23)", () => {
  test.use({ viewport: { width: 360, height: 560 }, hasTouch: true, isMobile: true });

  test("a tab per size, with the player's place on each", async ({ page }) => {
    await mockDailyApi(page, { user: true });
    await bothReady(page);
    await page.route("**/api/leaderboards/daily/e2e-daily-10*", (route) =>
      route.fulfill({
        json: { ...BOARD, area: 100, total: 311, me: null, entries: BOARD.entries.slice(0, 2) },
      }),
    );
    await page.goto("/standings");
    await expect(page.getByRole("heading", { name: "Standings" })).toBeVisible();
    await expect(page.getByText("You're 214th of 480")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "You" })).toContainText("214");
    const tabs = page.getByRole("group", { name: "Size" });
    await expect(tabs.getByRole("button", { name: "Small 5×5 214th" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await tabs.getByRole("button", { name: "Regular 10×10 –" }).click();
    await expect(page).toHaveURL(/\?size=10$/);
    await expect(page.getByText("311 solved, not you yet")).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveCount(2);
    expect(await scrollsSideways(page)).toBe(false);
  });

  test("a daily that isn't made yet has no board", async ({ page }) => {
    await mockDailyApi(page);
    await page.goto("/standings?size=10");
    await expect(page.getByText("Today's Regular puzzle isn't ready yet.")).toBeVisible();
  });

  test("all time has boards per level, opening on today's", async ({ page }) => {
    await mockDailyApi(page);
    const asked: string[] = [];
    await page.route("**/api/leaderboards/areas/**", (route) => {
      const url = new URL(route.request().url());
      asked.push(`${url.pathname.split("/").at(-1)} ${url.searchParams.get("level")}`);
      return route.fallback();
    });
    await page.goto("/standings?size=10&scope=all");
    const levels = page.getByRole("group", { name: "Level" });
    await expect(levels.getByRole("button", { name: "Hard" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect.poll(() => asked).toEqual(["25 hard", "100 hard"]);
    await levels.getByRole("button", { name: "Easy" }).click();
    await expect(page).toHaveURL(/\?size=10&scope=all&level=easy$/);
    // The level stays when the size changes, which asks for nothing new, and Today has none.
    await page.getByRole("button", { name: /^Small 5×5/ }).click();
    await expect(page).toHaveURL(/\?size=5&scope=all&level=easy$/);
    await expect(page.getByRole("listitem").filter({ hasText: "tsuru" })).toBeVisible();
    expect(asked).toEqual(["25 hard", "100 hard", "25 easy", "100 easy"]);
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page).toHaveURL(/\?size=5$/);
    await expect(levels).toHaveCount(0);
    expect(await scrollsSideways(page)).toBe(false);
  });

  test("an earlier daily of a past size links to that size's all-time board", async ({ page }) => {
    await mockDailyApi(page);
    await page.route("**/api/daily?day=2026-10-25", (route) =>
      route.fulfill({
        json: {
          day: "2026-10-25",
          live: false,
          nextAt: new Date(Date.now() + 3_600_000).toISOString(),
          puzzles: [{ size: 7, level: "hard", puzzleId: DAILY_ID }],
        },
      }),
    );
    await page.goto("/daily/2026-10-25/7");
    await page.getByRole("link", { name: "Standings" }).click();
    await expect(page).toHaveURL(/\?size=7&scope=all&level=hard$/);
    await expect(page.getByRole("region", { name: "Small 7×7" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Size" })).toHaveCount(0);
    // It has no board for today: that is the smallest current size's.
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.getByRole("region", { name: "Small 5×5" })).toBeVisible();
  });

  test("an answer to an earlier choice does not replace the board on screen", async ({ page }) => {
    await mockDailyApi(page);
    // The all-time answers are held back, then arrive after the player has chosen Today again.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/leaderboards/areas/**", async (route) => {
      await held;
      await route.fulfill({
        json: {
          ...BOARD,
          me: null,
          entries: [{ rank: 1, name: "slowpoke", timeMs: 1, me: false }],
        },
      });
    });
    await page.goto("/standings");
    const tsuru = page.getByRole("listitem").filter({ hasText: "tsuru" });
    await expect(tsuru).toBeVisible();
    await page.getByRole("button", { name: "All time" }).click();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(tsuru).toBeVisible();
    const late = page.waitForResponse("**/api/leaderboards/areas/25?*");
    release();
    await late;
    // Let the page handle the late answer (two frames) before checking it was ignored.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await expect(tsuru).toBeVisible();
    await expect(page.getByText("slowpoke")).toHaveCount(0);
  });

  test("the old leaderboard address leads here, with its query", async ({ page }) => {
    await mockDailyApi(page);
    await page.goto("/leaderboard?size=5&scope=all&level=easy");
    await expect(page).toHaveURL(/\/standings\?size=5&scope=all&level=easy$/);
    await expect(page.getByRole("heading", { name: "Standings" })).toBeVisible();
  });
});

test("standings on a desktop show both sizes side by side (WideStandings artboard)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockDailyApi(page, { user: true });
  await page.goto("/standings");
  const small = page.getByRole("region", { name: "Small 5×5" });
  await expect(small).toContainText("You're 214th of 480");
  await expect(page.getByRole("region", { name: "Regular 10×10" })).toContainText("isn't ready");
  await expect(page.getByRole("group", { name: "Size" })).toHaveCount(0);
});

test("the header keeps to one row at 360 px, for a guest too", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 560 });
  await mockDailyApi(page);
  await page.goto("/standings");
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  expect((await page.getByRole("banner").boundingBox())?.height).toBe(58);
  expect(await scrollsSideways(page)).toBe(false);
});
