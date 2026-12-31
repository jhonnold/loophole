import { generate, gradeLevel, serializePuzzle } from "@loophole/core";
import { expect, test } from "@playwright/test";
import { garageRuns, logInApi, NEEDS_GARAGE, newPlayer } from "./accounts.ts";
import { E2E_AUTH_PORT } from "./ports.ts";

test.beforeAll(async () => {
  // Publishing also needs the worker (started by the config) and Garage for the solution.
  test.skip(!(await garageRuns()), NEEDS_GARAGE);
});

test("a player publishes a unique puzzle and opens its share link (FR-27)", async ({ page }) => {
  // Sign up and log in through the API; the account test covers those pages.
  await logInApi(page.request, await newPlayer(page.request));

  // A new unique puzzle every time, so a retry or a repeat isn't answered "Already published".
  const { puzzle } = generate({ width: 5, height: 5, seed: crypto.randomUUID() });
  const { clues } = serializePuzzle(puzzle);
  await page.addInitScript(
    (text) => {
      localStorage.setItem("loophole:editor-draft", text);
    },
    JSON.stringify({ v: 1, width: 5, height: 5, clues }),
  );
  await page.goto("/create");
  await expect(page.getByText("Exactly one answer", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published", { exact: true })).toBeVisible({ timeout: 30_000 });

  const link = await page.getByLabel("Link to share").inputValue();
  expect(link).toMatch(new RegExp(`^http://localhost:${E2E_AUTH_PORT}/play/[0-9a-f-]{36}$`));
  const stored = await page.request.get(`/api/puzzles/${link.split("/").at(-1)}`);
  expect(await stored.json()).toMatchObject({ origin: "submitted", level: gradeLevel(puzzle) });
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Player-made · 5×5" })).toBeVisible();
  await expect(page.getByRole("application")).toBeVisible();

  await page.goto("/account");
  await expect(page.getByText("Published · Play")).toBeVisible();
});
