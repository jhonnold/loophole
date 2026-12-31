import { EdgeState, parsePuzzle, verify } from "@loophole/core";
import { expect, test } from "@playwright/test";
import { garageRuns, logInApi, NEEDS_GARAGE, newPlayer } from "./accounts.ts";
import { board, edgePoint } from "./board.ts";

// Today's daily puzzles from the real worker and a ranked solve validated by the real API (PRD
// FR-17, FR-22, FR-23, FR-25), with the stack playwright.auth.config.ts starts.

test.beforeAll(async () => {
  test.skip(!(await garageRuns()), NEEDS_GARAGE);
});

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

test("a player solves today's 5×5 ranked and sees their rank", async ({ page }) => {
  test.setTimeout(90_000);
  // Sign up and log in through the API; the account test covers those pages.
  await logInApi(page.request, await newPlayer(page.request));

  // The worker generates today's puzzles when it starts.
  let puzzleId = "";
  let day = "";
  await expect
    .poll(
      async () => {
        const set = (await (await page.request.get("/api/daily")).json()) as {
          day: string;
          puzzles: { size: number; puzzleId: string | null }[];
        };
        day = set.day;
        puzzleId = set.puzzles.find((p) => p.size === 5)?.puzzleId ?? "";
        return puzzleId;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");

  // The puzzle comes without its seed or generator version, and the solution is worked out here
  // from the clues, as anyone could.
  const served = (await (await page.request.get(`/api/puzzles/${puzzleId}`)).json()) as {
    puzzle: Record<string, unknown>;
  };
  // Only an easy or medium day's puzzle has `meta`, and then only the level.
  const { meta, ...clues } = served.puzzle;
  expect(Object.keys(clues).sort()).toEqual(["clues", "height", "v", "width"]);
  if (meta !== undefined) expect(meta).toEqual({ level: expect.any(String) });
  const puzzle = parsePuzzle(served.puzzle);
  const [solution] = verify(puzzle).solutions;

  await page.goto("/");
  const small = page.getByRole("article", { name: "Small 5×5" });
  await expect(page.getByLabel("Streak")).toContainText("0 days in a row");
  await expect(small).toContainText("One ranked try");
  await small.getByRole("link", { name: /^Open/ }).click();
  await expect(page).toHaveURL(`/daily/${day}/5`);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(board(page)).toBeVisible();
  const started = Date.now();

  const lines = [...solution.keys()].filter((e) => solution[e] === EdgeState.Line);
  for (const e of lines.slice(0, -1)) {
    const p = await edgePoint(page, puzzle.grid, e);
    await page.touchscreen.tap(p.x, p.y);
  }
  // A solve faster than the loop can be drawn (5 s for 25 cells) isn't ranked.
  await page.waitForTimeout(Math.max(0, 6_000 - (Date.now() - started)));
  const last = await edgePoint(page, puzzle.grid, lines[lines.length - 1]);
  await page.touchscreen.tap(last.x, last.y);

  await expect(page.getByText("Rank today")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("#1", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "You" })).toContainText("1");

  await page.goto("/");
  await expect(page.getByLabel("Streak")).toContainText("1 day in a row");
  await expect(small).toContainText(/Solved in 00:\d\d, 1st of 1\./);
});
