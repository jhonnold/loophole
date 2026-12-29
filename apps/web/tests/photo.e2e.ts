import { expect, type Page, test } from "@playwright/test";
import { board, boardView, scrollsSideways } from "./board.ts";
import { USER } from "./daily-mocks.ts";
import { choosePhoto, mockPhotoApi, PHOTO_CLUES } from "./photo-mocks.ts";

// Making a puzzle from a photo (PRD FR-34), with a stand-in for the API.

const DRAFT = { v: 1, width: 7, height: 7, clues: `33${".".repeat(47)}` };

async function open(page: Page) {
  await page.addInitScript((text) => {
    if (!localStorage.getItem("loophole:editor-draft"))
      localStorage.setItem("loophole:editor-draft", text);
  }, JSON.stringify(DRAFT));
  await page.goto("/create");
  await expect(board(page)).toBeVisible();
}

const savedClues = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("loophole:editor-draft") ?? "{}").clues);

const readButton = (page: Page) => page.getByRole("button", { name: "Read as 7×7" });
const review = (page: Page) => page.getByRole("region", { name: "Check it against your photo" });
/** The size of the picture shown under this name; [0, 0] while it hasn't loaded. */
const shape = (page: Page, name: string) =>
  page
    .getByRole("img", { name, exact: true })
    .evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight]);
const marks = (page: Page) => page.locator("[role=application] rect.mark");

/** Places a 3 in row 6, column 5, the cell the stand-in couldn't read. */
async function fixGap(page: Page) {
  await page.getByRole("button", { name: "3", exact: true }).click();
  await board(page).scrollIntoViewIfNeeded();
  const v = await boardView(page);
  await page.mouse.click(v.box.x + v.margin + 4.5 * v.cell, v.box.y + v.margin + 5.5 * v.cell);
}

for (const [width, height] of [
  [1440, 900],
  [390, 664],
] as const) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    test("read, correct, confirm, and only then publish", async ({ page }) => {
      const sent = await mockPhotoApi(page);
      await open(page);
      await choosePhoto(page);
      await readButton(page).click();

      await expect(review(page)).toBeVisible();
      await expect(review(page)).toBeInViewport();
      await expect.poll(() => shape(page, "Your puzzle")).toEqual([300, 200]);
      expect(sent[0].url.search).toBe("?width=7&height=7");
      expect(sent[0].type).toBe("image/jpeg");
      expect(sent[0].jpeg?.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));

      await expect(review(page)).toContainText("1 cell couldn't be read for sure");
      await expect(marks(page)).toHaveCount(1);
      await expect(page.getByText("A number was probably misread.")).toBeVisible();
      await expect(page.getByRole("button", { name: /^Publish/ })).toBeDisabled();
      expect(await scrollsSideways(page)).toBe(false);

      await fixGap(page);
      await expect(marks(page)).toHaveCount(0);
      await expect(page.getByText("Exactly one answer")).toBeVisible();
      await expect(page.getByText(/^Rated (Easy|Medium|Hard)\.$/)).toBeVisible();
      const publish = page.getByRole("button", { name: "Publish — check the photo first" });
      await expect(publish).toBeDisabled();
      expect(await savedClues(page)).toBe(DRAFT.clues);

      await page.getByRole("button", { name: "It matches my photo" }).click();
      await expect(review(page)).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeEnabled();
      await expect.poll(() => savedClues(page)).toBe(PHOTO_CLUES);
    });
  });
}

test("Discard brings the old draft back, and so does leaving halfway", async ({ page }) => {
  await mockPhotoApi(page);
  await open(page);
  for (const leave of [
    () => page.getByRole("button", { name: "Discard" }).click(),
    () => page.reload(),
  ]) {
    await choosePhoto(page);
    await readButton(page).click();
    await expect(page.getByText("17 clues · 7×7")).toBeVisible();
    await leave();
    await expect(review(page)).toHaveCount(0);
    await expect(page.getByText("2 clues · 7×7")).toBeVisible();
    expect(await savedClues(page)).toBe(DRAFT.clues);
  }
});

test("Turn sends the photo turned, and the photo enlarges", async ({ page }) => {
  const sent = await mockPhotoApi(page);
  await open(page);
  await choosePhoto(page);
  await expect.poll(() => shape(page, "The puzzle to read")).toEqual([300, 200]);
  await page.getByRole("button", { name: "Turn" }).click();
  await expect.poll(() => shape(page, "The puzzle to read")).toEqual([200, 300]);
  await readButton(page).click();
  await page.getByRole("button", { name: "Enlarge the photo" }).click();
  await expect(page.getByRole("img", { name: "Your puzzle, enlarged" })).toBeVisible();
  await expect.poll(() => shape(page, "Your puzzle, enlarged")).toEqual([200, 300]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(sent).toHaveLength(1);
});

test("refusals are explained and leave the draft alone", async ({ page }) => {
  const answers = [
    {
      status: 422,
      json: { title: "Another grid size", detail: "The photo looks like 10×10." },
    },
    { status: 429, headers: { "Retry-After": "1500" }, json: { title: "Too many requests" } },
  ];
  await mockPhotoApi(page, { answer: (route) => route.fulfill(answers.shift() ?? {}) });
  await open(page);
  await choosePhoto(page);
  await readButton(page).click();
  await expect(page.getByRole("alert")).toHaveText("The photo looks like 10×10.");
  await readButton(page).click();
  await expect(page.getByRole("alert")).toContainText("Try again in 25 minutes.");
  await expect(page.getByText("2 clues · 7×7")).toBeVisible();
});

test("Cancel stops the read", async ({ page }) => {
  // Never answered: the request ends when the page drops it.
  await mockPhotoApi(page, { answer: () => Promise.resolve() });
  await open(page);
  await choosePhoto(page);
  const dropped = page.waitForEvent("requestfailed", (r) => r.url().includes("puzzle-photos"));
  await readButton(page).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await dropped;
  await expect(readButton(page)).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a file that isn't a picture and a grid that is too large are caught before sending", async ({
  page,
}) => {
  const sent = await mockPhotoApi(page);
  await open(page);
  await page
    .getByLabel("Photo of a puzzle")
    .setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from("no picture") });
  await expect(page.getByRole("alert")).toContainText("can't open that file");
  await page.getByLabel("Width").fill("21");
  await page.getByLabel("Height").fill("20");
  await page.getByLabel("Height").blur();
  await choosePhoto(page);
  await expect(page.getByRole("button", { name: "Read as 21×20" })).toBeDisabled();
  await expect(page.getByText("Photos are read up to 400 cells")).toBeVisible();
  expect(sent).toHaveLength(0);
});

test("guests and unconfirmed players get a link; a site without a reader shows nothing", async ({
  page,
}) => {
  await mockPhotoApi(page, { user: null });
  await open(page);
  await expect(page.getByRole("link", { name: "Log in to use a photo" })).toBeVisible();
  await mockPhotoApi(page, { user: { ...USER, emailVerified: false } });
  await page.reload();
  await expect(page.getByRole("link", { name: "Confirm your email to use a photo" })).toBeVisible();
  await mockPhotoApi(page, { on: false });
  await page.reload();
  await expect(page.getByRole("button", { name: "Publish", exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "From a photo" })).toHaveCount(0);
});
