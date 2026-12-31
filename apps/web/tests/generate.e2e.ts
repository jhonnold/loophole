import { expect, type Route, test } from "@playwright/test";
import { FIXTURES } from "../src/lib/puzzles/fixtures.ts";
import { mockLibraryApi } from "./library-mocks.ts";

// A new puzzle from the blank square on Puzzles (PRD FR-7, FR-11), against a stand-in for the library,
// job and puzzle routes: `bun run test:e2e` runs with no server.

const medium10 = FIXTURES.find((f) => f.id === "medium-10");
if (medium10 === undefined) throw new Error("medium-10 fixture missing");

const JOB = {
  id: "j1",
  kind: "generate",
  status: "queued",
  progress: 0,
  result: null,
  error: null,
  createdAt: "2026-10-26T12:00:00.000Z",
  startedAt: null,
  finishedAt: null,
};

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: status < 400 ? "application/json" : "application/problem+json",
    body: JSON.stringify(body),
  });

test.describe("the blank square on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("takes the level from the open tab, waits for the worker, then opens the puzzle", async ({
    page,
  }) => {
    let polls = 0;
    await page.route("**/api/jobs/generate", (route) => json(route, JOB, 202));
    await page.route("**/api/jobs/j1", (route) =>
      json(
        route,
        ++polls < 2
          ? { ...JOB, status: "running", progress: 0.5 }
          : { ...JOB, status: "done", progress: 1, result: { puzzleId: "p-easy" } },
      ),
    );
    await page.route("**/api/puzzles/p-easy", (route) =>
      json(route, {
        id: "p-easy",
        puzzle: { ...medium10.wire, meta: { generator: "6", level: "easy" } },
        origin: "generated",
        level: "easy",
        createdAt: "2026-10-26T12:00:01.000Z",
      }),
    );
    await mockLibraryApi(page);
    await page.goto("/puzzles");
    await expect(page.getByRole("heading", { name: "New medium" })).toBeVisible();
    await page.getByRole("button", { name: "Easy", exact: true }).click();
    const sent = page.waitForRequest("**/api/jobs/generate");
    await page.getByRole("button", { name: "Make an easy 10×10" }).click();
    expect((await sent).postDataJSON()).toEqual({ width: 10, height: 10, level: "easy" });
    await expect(page.getByText("Making the puzzle… 50%")).toBeVisible();
    await page.waitForURL("**/play/p-easy");
    await expect(page.getByRole("heading", { name: "Generated · 10×10" })).toBeVisible();
    await expect(page.getByText("Practice · 練習 · Easy")).toBeVisible();
  });

  test("a refusal is shown in the server's words", async ({ page }) => {
    const detail =
      "You already have 3 puzzles being generated. Wait for one to finish, then try again.";
    await page.route("**/api/jobs/generate", (route) =>
      json(route, { title: "Too many generations in progress", status: 429, detail }, 429),
    );
    await mockLibraryApi(page);
    await page.goto("/puzzles?level=hard");
    const seven = page.getByRole("button", { name: "Make a hard 7×7" });
    await seven.click();
    await expect(page.getByRole("alert")).toHaveText(detail);
    await expect(seven).toHaveAttribute("aria-disabled", "false");
  });
});
