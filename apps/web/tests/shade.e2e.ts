import { expect, type Page, test } from "@playwright/test";
import { board, boardView, crosses, dotAt, lines, touchDrag } from "./board.ts";

/** The centre of cell (row, col): halfway between its top-left and bottom-right dots. */
async function cellPoint(page: Page, row: number, col: number) {
  const a = await dotAt(page, row, col);
  const b = await dotAt(page, row + 1, col + 1);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

const shades = (page: Page) => page.locator("[role=application] .shade");
const outside = (page: Page) => page.locator("[role=application] .shade.side-out");

for (const [width, height] of [
  [360, 560],
  [390, 664],
] as const) {
  test.describe(`phone ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("shade mode: a tap cycles a cell in, out, none; a drag shades a run; undo and reload keep up", async ({
      page,
    }) => {
      await page.goto("/play/small-7");
      await expect(board(page)).toBeVisible();
      const before = await board(page).boundingBox();
      const toggle = page.getByRole("button", { name: "Shade" });
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-pressed", "true");
      // The tray takes the fifth button without moving the board.
      expect(await board(page).boundingBox()).toEqual(before);
      await expect(page.getByText("Shading: tap a cell")).toBeVisible();
      const c = await cellPoint(page, 2, 2);
      await page.touchscreen.tap(c.x, c.y);
      await expect(shades(page)).toHaveCount(1);
      await expect(outside(page)).toHaveCount(0);
      await page.touchscreen.tap(c.x, c.y);
      await expect(outside(page)).toHaveCount(1);
      await page.touchscreen.tap(c.x, c.y);
      await expect(shades(page)).toHaveCount(0);
      // No edge was marked by any of it.
      await expect(page.locator("[role=application] .line")).toHaveCount(0);

      // A drag along a row shades each cell it passes, as one undo step.
      const from = await cellPoint(page, 4, 1);
      const to = await cellPoint(page, 4, 4);
      await touchDrag(page, [from, { x: (from.x + to.x) / 2, y: from.y }, to]);
      await expect(shades(page)).toHaveCount(4);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(shades(page)).toHaveCount(0);
      await page.getByRole("button", { name: "Redo" }).click();
      await expect(shades(page)).toHaveCount(4);

      // Shade mode off: taps mark edges again. The shades are saved with the board.
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-pressed", "false");
      await page.reload();
      await expect(board(page)).toBeVisible();
      await expect(shades(page)).toHaveCount(4);
      // Clear takes them away too.
      await page.getByRole("button", { name: "Clear" }).click();
      await expect(shades(page)).toHaveCount(0);
    });
  });
}

/** Opens a puzzle and waits until it takes keys: the saved board has loaded. */
async function open(page: Page, id: string) {
  await page.goto(`/play/${id}`);
  await expect(board(page)).toHaveAttribute("tabindex", "0");
}

/** The saved edges and shades of puzzle `id`, which a canvas board can't show. */
async function saved(page: Page, id: string): Promise<{ edges: string; shades?: string }> {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{"edges":""}'),
    `loophole:progress:${id}`,
  );
}

test("S turns shade mode on and off from the keyboard", async ({ page }) => {
  await open(page, "small-7");
  const toggle = page.getByRole("button", { name: "Shade" });
  await page.keyboard.press("s");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("s");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
});

test.describe("shade-mode keys (NFR-5)", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("arrows move a cell cursor; Space cycles the shade, Backspace clears it, X does nothing", async ({
    page,
  }) => {
    await open(page, "small-7");
    const before = await board(page).boundingBox();
    const keys = page.getByRole("region", { name: "Keyboard" });
    await expect(keys).toContainText("move the edge cursor");
    await board(page).focus();
    await page.keyboard.press("s");
    await expect(keys).toContainText("move the cell cursor");
    await expect(keys).toContainText("inside → outside → none");
    await expect(board(page)).toHaveAccessibleName(/cell cursor/);
    // Neither the key help nor the note under the clock changes the board's size.
    expect(await board(page).boundingBox()).toEqual(before);

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    const label = page.locator("#board-cursor");
    await expect(label).toHaveText(/^Row 2 · column 2 · (clue \d · )?not shaded$/);
    // The cursor is a square around that cell.
    const cursor = await page.locator("rect.cursor").boundingBox();
    const cell = await cellPoint(page, 1, 1);
    if (cursor === null) throw new Error("no cursor");
    expect(cursor.x + cursor.width / 2).toBeCloseTo(cell.x, 0);
    expect(cursor.y + cursor.height / 2).toBeCloseTo(cell.y, 0);

    await page.keyboard.press("Space");
    await expect(label).toHaveText(/· inside$/);
    await expect(shades(page)).toHaveCount(1);
    await expect(outside(page)).toHaveCount(0);
    await page.keyboard.press("x");
    await expect(label).toHaveText(/· inside$/);
    await page.keyboard.press("Space");
    await expect(label).toHaveText(/· outside$/);
    await expect(outside(page)).toHaveCount(1);
    await page.keyboard.press("Space");
    await expect(shades(page)).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(shades(page)).toHaveCount(1);
    await page.keyboard.press("Backspace");
    await expect(shades(page)).toHaveCount(0);
    // Each key is its own undo step.
    await page.keyboard.press("z");
    await expect(shades(page)).toHaveCount(1);
    await expect(lines(page)).toHaveCount(0);
    await expect(crosses(page)).toHaveCount(0);

    // Shading off: the cursor is on an edge of the same cell, and Space draws again.
    await page.keyboard.press("s");
    await expect(label).toHaveText("Row 2 · between columns 2 and 3 · empty");
    await page.keyboard.press("Space");
    await expect(lines(page)).toHaveCount(1);
    await expect(shades(page)).toHaveCount(1);
  });

  test("a click in shade mode brings the cell cursor along", async ({ page }) => {
    await open(page, "small-7");
    await page.keyboard.press("s");
    const c = await cellPoint(page, 3, 4);
    await page.mouse.click(c.x, c.y);
    await expect(shades(page)).toHaveCount(1);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#board-cursor")).toHaveText(/^Row 4 · column 6 ·/);
  });

  test("on a canvas board the cell cursor stays in view and no key marks an edge", async ({
    page,
  }) => {
    await open(page, "giant-100");
    await expect(page.locator("[role=application] canvas")).toBeVisible();
    await board(page).focus();
    const inView = async () => {
      const cursor = await page.locator("rect.cursor").boundingBox();
      const { box } = await boardView(page);
      if (cursor === null) throw new Error("no cursor");
      expect(cursor.x).toBeGreaterThanOrEqual(box.x);
      expect(cursor.y).toBeGreaterThanOrEqual(box.y);
      expect(cursor.x + cursor.width).toBeLessThanOrEqual(box.x + box.width);
      expect(cursor.y + cursor.height).toBeLessThanOrEqual(box.y + box.height);
    };
    // S keeps the place of an edge cursor far from the corner.
    for (let i = 0; i < 60; i++) await page.keyboard.press("ArrowRight");
    await page.keyboard.press("s");
    const label = page.locator("#board-cursor");
    await expect(label).toHaveText(/^Row 1 · column 61 ·/);
    await inView();
    for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowDown");
    await expect(label).toHaveText(/^Row 41 · column 61 ·/);
    await inView();

    await page.keyboard.press("x");
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await page.keyboard.press("Backspace");
    await expect(label).toHaveText(/^Row 41 · column 63 · (clue \d · )?not shaded$/);
    const at = 40 * 100 + 60;
    await expect
      .poll(async () => (await saved(page, "giant-100")).shades?.slice(at, at + 3))
      .toBe("120");
    const progress = await saved(page, "giant-100");
    expect(progress.edges).toMatch(/^0+$/);
    expect(progress.shades?.replaceAll("0", "")).toBe("12");

    // Back to edges, still in place and in view.
    await page.keyboard.press("s");
    await expect(label).toHaveText("Row 41 · between columns 63 and 64 · empty");
    await inView();
  });
});
