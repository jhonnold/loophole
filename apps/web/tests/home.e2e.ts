import { expect, type Page, test } from "@playwright/test";
import { scrollsSideways } from "./board.ts";
import { attempt, inProgressList, mockDailyApi } from "./daily-mocks.ts";

// Home v2 (HomeV2, HomeV2Guest and HomeV2Desktop artboards; PRD FR-21, FR-22) and the In progress
// page, against the daily and progress stand-ins (daily-mocks.ts).

const deleted = (page: Page, puzzleId: string) =>
  page.waitForRequest(
    (r) => r.method() === "DELETE" && r.url().endsWith(`/api/users/u1/progress/${puzzleId}`),
  );

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a player's Continue shows the newest three and the count; × drops one", async ({
    page,
  }) => {
    await mockDailyApi(page, { user: true, progressList: inProgressList() });
    await page.goto("/");
    const section = page.getByRole("region", { name: "Continue" });
    await expect(section.getByRole("listitem")).toHaveCount(3);
    await expect(
      section.getByRole("link", { name: "Practice · Hard 10×10 12:30" }),
    ).toHaveAttribute("href", "/play/p10");
    await expect(
      section.getByRole("link", { name: "Daily · 28 Nov · Small 7×7 04:51" }),
    ).toHaveAttribute("href", "/daily/2026-11-28/7");
    await expect(section.getByRole("link", { name: "All in progress (7)" })).toHaveAttribute(
      "href",
      "/in-progress",
    );
    // The streak is a line under the heading here, with its seven days.
    await expect(page.getByLabel("Streak")).toContainText("12 day streak");
    const gone = deleted(page, "p10");
    await section
      .getByRole("button", { name: "Remove Practice · Hard 10×10 from Continue" })
      .click();
    await gone;
    await expect(section.getByRole("listitem")).toHaveCount(2);
    await expect(section.getByRole("link", { name: "All in progress (6)" })).toBeVisible();
    expect(await scrollsSideways(page)).toBe(false);
  });

  test("the button under the covers resumes a daily in progress", async ({ page }) => {
    await mockDailyApi(page, { user: true, attempt: attempt({ elapsedMs: 30_000 }) });
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Resume Small · 7×7" })).toBeVisible();
  });

  test("All in progress lists every unsolved puzzle, each with ×", async ({ page }) => {
    await mockDailyApi(page, { user: true, progressList: inProgressList() });
    await page.goto("/");
    await page.getByRole("link", { name: "All in progress (7)" }).click();
    await expect(page).toHaveURL(/\/in-progress$/);
    await expect(page.getByRole("heading", { name: "In progress" })).toBeVisible();
    const rows = page.getByRole("listitem");
    await expect(rows).toHaveCount(7);
    await expect(rows.nth(4)).toContainText("Daily · 26 Nov · Large 20×20");
    const gone = deleted(page, "d26");
    await page
      .getByRole("button", { name: "Remove Daily · 26 Nov · Large 20×20 from In progress" })
      .click();
    await gone;
    await expect(rows).toHaveCount(6);
    await page.reload();
    await expect(rows).toHaveCount(6);
    await page.getByRole("link", { name: "Today", exact: true }).first().click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("a guest gets the account and New to Slitherlink cards, and no Continue", async ({
    page,
  }) => {
    await mockDailyApi(page);
    await page.goto("/");
    await expect(page.getByText("With an account, your daily solves are ranked")).toBeVisible();
    await expect(page.getByRole("link", { name: /New to Slitherlink/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Browse puzzles/ })).toHaveAttribute(
      "href",
      "/puzzles",
    );
    await expect(page.getByRole("heading", { name: "Continue" })).toHaveCount(0);
    await expect(page.getByLabel("Streak")).toHaveCount(0);
    await page.goto("/in-progress");
    await expect(page.getByText("Log in to see the puzzles you have in progress")).toBeVisible();
  });
});

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("two columns: the day's puzzles left; the streak, Continue and Techniques right", async ({
    page,
  }) => {
    await mockDailyApi(page, { user: true, progressList: inProgressList() });
    await page.goto("/");
    const covers = await page.getByRole("list", { name: "Today's daily puzzles" }).boundingBox();
    const streak = await page.getByLabel("Streak").boundingBox();
    const resume = await page.getByRole("region", { name: "Continue" }).boundingBox();
    const techniques = await page.getByRole("link", { name: /^Techniques 28 rules/ }).boundingBox();
    if (!covers || !streak || !resume || !techniques) throw new Error("missing a section");
    for (const box of [streak, resume, techniques]) {
      expect(box.x).toBeGreaterThan(covers.x + covers.width);
    }
    expect(streak.y).toBeLessThan(resume.y);
    expect(resume.y).toBeLessThan(techniques.y);
    // New puzzle's size and level sit side by side.
    const size = await page.getByRole("group", { name: "Size" }).boundingBox();
    const level = await page.getByRole("group", { name: "Level" }).boundingBox();
    expect(level?.y).toBe(size?.y);
    expect(level?.x).toBeGreaterThan((size?.x ?? 0) + (size?.width ?? 0));
  });
});
