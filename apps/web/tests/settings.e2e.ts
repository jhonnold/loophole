import { createGrid, hEdgeIndex, vEdgeIndex } from "@loophole/core";
import { expect, type Page, test } from "@playwright/test";
import { boardView, crosses, dotAt, edgePoint, lines, NO_CROSSES, playSettings } from "./board.ts";

// small-7: the 1 at row 0, column 1; a clueless dot at row 6, column 2.
const grid7 = createGrid(7, 7);

async function click(page: Page, edge: number) {
  const p = await edgePoint(page, grid7, edge);
  await page.mouse.click(p.x, p.y);
}

test.describe("settings page (FR-33)", () => {
  test("the switches and Show mistakes are remembered", async ({ page }) => {
    await page.goto("/settings");
    const clues = page.getByRole("switch", { name: "Cross finished clues" });
    const dots = page.getByRole("switch", { name: "Cross full dots" });
    await expect(clues).toHaveAttribute("aria-checked", "false");
    await expect(dots).toHaveAttribute("aria-checked", "false");
    await clues.click();
    await page.getByRole("button", { name: "When I ask" }).click();
    await page.reload();
    await expect(clues).toHaveAttribute("aria-checked", "true");
    await expect(dots).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("button", { name: "When I ask" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("a guest reaches it from the Log in page", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    // The theme switch lives here now, not in the header.
    await expect(page.getByRole("banner").getByRole("button", { name: "夜 Night" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "夜 Night" })).toBeVisible();
  });
});

test.describe("automatic crosses (FR-33)", () => {
  test("a finished clue's other sides are crossed; one undo takes them back", async ({ page }) => {
    await playSettings(page, { crossClues: true });
    await page.goto("/play/small-7");
    await click(page, hEdgeIndex(grid7, 0, 1));
    await expect(lines(page)).toHaveCount(1);
    await expect(crosses(page)).toHaveCount(3);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(lines(page)).toHaveCount(0);
    await expect(crosses(page)).toHaveCount(0);
  });

  test("a dot with two lines has its other edges crossed", async ({ page }) => {
    await playSettings(page, { crossDots: true });
    await page.goto("/play/small-7");
    await click(page, hEdgeIndex(grid7, 6, 1));
    await expect(crosses(page)).toHaveCount(0);
    await click(page, hEdgeIndex(grid7, 6, 2));
    await expect(lines(page)).toHaveCount(2);
    await expect(crosses(page)).toHaveCount(2);
  });

  test("tapping through line to cross takes the crosses back", async ({ page }) => {
    await playSettings(page, { crossClues: true, crossDots: true });
    await page.goto("/play/small-7");
    await click(page, hEdgeIndex(grid7, 0, 1));
    await expect(crosses(page)).toHaveCount(3);
    await click(page, hEdgeIndex(grid7, 0, 1));
    await expect(lines(page)).toHaveCount(0);
    await expect(crosses(page)).toHaveCount(1);
  });

  test("off by default: nothing is crossed", async ({ page }) => {
    await page.goto("/play/small-7");
    await click(page, hEdgeIndex(grid7, 0, 1));
    await expect(lines(page)).toHaveCount(1);
    await expect(crosses(page)).toHaveCount(0);
  });
});

test.describe("show mistakes (FR-33)", () => {
  const threeAtADot = [hEdgeIndex(grid7, 3, 2), hEdgeIndex(grid7, 3, 3), vEdgeIndex(grid7, 3, 3)];

  test("as I go: no Check button", async ({ page }) => {
    await page.goto("/play/small-7");
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Check/ })).toHaveCount(0);
  });

  test("when I ask: errors wait for Check, and the next change hides them", async ({ page }) => {
    await playSettings(page, { ...NO_CROSSES, mistakes: "ask" });
    await page.goto("/play/small-7");
    for (const e of threeAtADot) await click(page, e);
    await expect(lines(page)).toHaveCount(3);
    const error = page.getByText("Three lines meet at a dot.");
    await expect(error).toHaveCount(0);
    await expect(page.locator("[role=application] .bad")).toHaveCount(0);

    await page.getByRole("button", { name: /^Check/ }).click();
    await expect(error).toBeVisible();
    await click(page, hEdgeIndex(grid7, 0, 1));
    await expect(error).toHaveCount(0);
    await page.keyboard.press("c");
    await expect(error).toBeVisible();
  });

  test("when I ask: a clean board says nothing breaks the rules", async ({ page }) => {
    await playSettings(page, { mistakes: "ask" });
    await page.goto("/play/small-7");
    await click(page, hEdgeIndex(grid7, 0, 1));
    await page.getByRole("button", { name: /^Check/ }).click();
    await expect(page.getByText("Nothing breaks the rules so far.")).toBeVisible();
  });
});

test.describe("show mistakes on a canvas board (FR-33)", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("when I ask: the canvas draws the ring only after Check", async ({ page }) => {
    await playSettings(page, { ...NO_CROSSES, mistakes: "ask" });
    await page.goto("/play/giant-100");
    await expect(page.locator("[role=application] canvas")).toBeVisible();
    const v = await boardView(page);
    const row = Math.round((v.y + v.box.height / 2 - v.margin) / v.cell);
    const col = Math.round((v.x + v.box.width / 2 - v.margin) / v.cell);
    const a = await dotAt(page, row, col);
    // Shu pixels in the two cells around the dot, read from the canvas.
    const shuPixels = () =>
      page.evaluate(
        ({ x, y, half }) => {
          const canvas = document.querySelector("[role=application] canvas") as HTMLCanvasElement;
          const r = devicePixelRatio;
          const d = canvas
            .getContext("2d")
            ?.getImageData(
              Math.round((x - half) * r),
              Math.round((y - half) * r),
              Math.round(2 * half * r),
              Math.round(2 * half * r),
            ).data;
          let n = 0;
          for (let i = 0; d && i < d.length; i += 4)
            if (d[i] > 150 && d[i + 1] < 110 && d[i + 2] < 90) n++;
          return n;
        },
        { x: a.x - v.box.x, y: a.y - v.box.y, half: v.cell },
      );
    for (const p of [
      { x: a.x - v.cell / 2, y: a.y },
      { x: a.x + v.cell / 2, y: a.y },
      { x: a.x, y: a.y + v.cell / 2 },
    ]) {
      await page.mouse.click(p.x, p.y);
    }
    // Three lines meet at the dot, but no ring yet.
    await expect.poll(shuPixels).toBe(0);
    await page.keyboard.press("c");
    await expect(page.getByText("Three lines meet at a dot.")).toBeVisible();
    await expect.poll(shuPixels).toBeGreaterThan(0);
    await page.mouse.click(a.x, a.y - v.cell / 2);
    await expect.poll(shuPixels).toBe(0);
  });
});
