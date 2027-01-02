import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { FIXTURE_SOLUTIONS } from "../src/lib/test-support/solutions.ts";
import { mockAdminApi } from "./admin-mocks.ts";
import { board } from "./board.ts";
import { cspViolations } from "./csp.ts";
import { attempt, inProgressList, mockDailyApi, TODAY } from "./daily-mocks.ts";
import { mockLibraryApi } from "./library-mocks.ts";
import { choosePhoto, mockPhotoApi } from "./photo-mocks.ts";

// Automated accessibility checks (PRD NFR-5): axe-core's WCAG 2.2 A and AA rules, contrast
// included, on the main screens in both themes, on a phone and a desktop. Screens that need the
// API get the daily and admin stand-ins. Since they visit every screen, they also check that the
// content security policy (NFR-4) blocks nothing there.

interface Screen {
  readonly name: string;
  readonly path: string;
  /** Before the page loads: API stand-ins. */
  readonly mock?: (page: Page) => Promise<void>;
  /** After it loads: get the screen into the state to check. */
  readonly act?: (page: Page) => Promise<void>;
}

const FINISHED = attempt({ status: "finished", elapsedMs: 198_000, ranked: true, rank: 214 });

const SCREENS: Screen[] = [
  { name: "home, guest", path: "/", mock: (p) => mockDailyApi(p) },
  {
    name: "home, player",
    path: "/",
    mock: (p) => mockDailyApi(p, { user: true, progressList: inProgressList() }),
  },
  {
    name: "home, an earlier day",
    path: "/?day=2026-12-29",
    mock: (p) =>
      mockDailyApi(p, {
        user: true,
        day: { current: "2026-12-30" },
        week: {
          "2026-12-28/5": { attempt: FINISHED },
          "2026-12-29/10": {
            progress: { solved: true, elapsedMs: 310_000, edges: "0".repeat(220) },
          },
        },
      }),
  },
  {
    name: "puzzles, guest",
    path: "/puzzles",
    mock: async (p) => {
      await mockDailyApi(p);
      await mockLibraryApi(p);
    },
  },
  {
    name: "puzzles, player",
    path: "/puzzles",
    mock: async (p) => {
      await mockDailyApi(p, { user: true });
      await mockLibraryApi(p, {
        user: true,
        progress: {
          "lib-2": { elapsedMs: 1000 },
          "lib-1": { solved: true },
          "lib-3": { solved: true, late: true },
        },
      });
    },
  },
  {
    name: "puzzles, no match",
    path: "/puzzles?kind=daily&size=5-7",
    mock: async (p) => {
      await mockDailyApi(p, { user: true });
      await mockLibraryApi(p, { user: true });
    },
  },
  { name: "play", path: "/play/small-7" },
  {
    name: "play, shading",
    path: "/play/small-7",
    act: async (p) => {
      await expect(board(p)).toHaveAttribute("tabindex", "0");
      await board(p).focus();
      await p.keyboard.press("s");
      await p.keyboard.press("Space");
      await expect(p.locator("rect.cursor")).toBeVisible();
    },
  },
  {
    name: "play, hint card",
    path: "/play/small-7",
    act: async (p) => {
      await board(p).focus();
      await p.keyboard.press("h");
      await expect(p.getByRole("button", { name: "Apply" })).toBeVisible();
    },
  },
  {
    name: "play, paused",
    path: "/play/small-7",
    act: async (p) => {
      await p.getByRole("button", { name: "Pause" }).first().click();
      await expect(p.getByText("一時停止")).toBeVisible();
    },
  },
  { name: "create", path: "/create" },
  {
    name: "create, photo chosen",
    path: "/create",
    mock: async (p) => {
      await mockPhotoApi(p);
    },
    act: async (p) => {
      await choosePhoto(p);
      await expect(p.getByRole("button", { name: "Read as 7×7" })).toBeVisible();
    },
  },
  {
    name: "create, checking a photo",
    path: "/create",
    mock: async (p) => {
      await mockPhotoApi(p);
    },
    act: async (p) => {
      await choosePhoto(p);
      await p.getByRole("button", { name: "Read as 7×7" }).click();
      await expect(p.getByText("A number was probably misread.")).toBeVisible();
    },
  },
  { name: "techniques", path: "/techniques" },
  { name: "how to play", path: "/how-to-play" },
  { name: "settings", path: "/settings" },
  { name: "privacy", path: "/privacy" },
  { name: "contact", path: "/contact" },
  { name: "log in", path: "/login" },
  { name: "sign up", path: "/signup" },
  {
    name: "sign up, waiting",
    path: "/signup",
    mock: async (p) => {
      await p.route("**/api/auth/signup", (route) => route.fulfill({ status: 204 }));
    },
    act: async (p) => {
      await p.getByLabel("Username").fill("tsuru");
      await p.getByLabel("Password").fill("hunter22-e2e");
      await p.getByLabel("Type it again").fill("hunter22-e2e");
      await p.getByRole("button", { name: "Ask for an account" }).click();
      await expect(p.getByRole("status")).toBeVisible();
    },
  },
  { name: "reset password", path: "/reset-password#token=t" },
  {
    name: "daily, ranked start",
    path: `/daily/${TODAY}/5`,
    mock: (p) => mockDailyApi(p, { user: true }),
  },
  {
    name: "daily, solved",
    path: `/daily/${TODAY}/5`,
    mock: (p) =>
      mockDailyApi(p, { user: true, attempt: FINISHED, progress: FIXTURE_SOLUTIONS["tiny-5"] }),
  },
  { name: "standings", path: "/standings", mock: (p) => mockDailyApi(p, { user: true }) },
  {
    name: "standings, all time",
    path: "/standings?scope=all",
    mock: (p) => mockDailyApi(p, { user: true }),
  },
  { name: "account", path: "/account", mock: (p) => mockDailyApi(p, { user: true }) },
  {
    name: "admin",
    path: "/admin",
    mock: mockAdminApi,
    act: async (p) => {
      await expect(p.getByRole("button", { name: "Approve tsuru" })).toBeVisible();
      await p.getByLabel("Username").fill("kuroneko");
      await p.getByRole("button", { name: "Make a link" }).click();
      await expect(p.getByLabel("Reset link")).toBeVisible();
    },
  },
];

for (const theme of ["light", "dark"] as const) {
  for (const viewport of [
    { width: 390, height: 664 },
    { width: 1280, height: 800 },
  ]) {
    test.describe(`${theme} theme, ${viewport.width}×${viewport.height}`, () => {
      test.use({ viewport });

      for (const screen of SCREENS) {
        test(`${screen.name} has no WCAG A or AA violations (NFR-5)`, async ({ page }) => {
          await page.addInitScript((t) => localStorage.setItem("loophole:theme", t), theme);
          const blocked = await cspViolations(page);
          await screen.mock?.(page);
          await page.goto(screen.path);
          await page.waitForLoadState("networkidle");
          await screen.act?.(page);
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          const found = violations.flatMap((v) =>
            v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} — ${n.failureSummary ?? ""}`),
          );
          expect(found).toEqual([]);
          expect(blocked).toEqual([]);
        });
      }
    });
  }
}
