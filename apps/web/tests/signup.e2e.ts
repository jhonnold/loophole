import { expect, type Page, test } from "@playwright/test";
import { scrollsSideways } from "./board.ts";

// The sign-up page (PRD FR-18, FR-19) against a stand-in API; accounts.auth-e2e.ts signs up for real.

test.use({ viewport: { width: 360, height: 560 }, hasTouch: true, isMobile: true });

/** Answers sign-ups with `status` and `problem`, and collects what was sent. */
async function mockSignUp(page: Page, status: number, problem?: object) {
  const sent: unknown[] = [];
  await page.route("**/api/session", (route) => route.fulfill({ json: { user: null } }));
  await page.route("**/api/auth/signup", (route) => {
    sent.push(route.request().postDataJSON());
    return problem === undefined
      ? route.fulfill({ status })
      : route.fulfill({ status, contentType: "application/problem+json", json: problem });
  });
  return sent;
}

test("asks for a name and a password, then says to wait", async ({ page }) => {
  const sent = await mockSignUp(page, 204);
  await page.goto("/signup");
  // The keyboard goes from field to field, past the hidden one.
  await page.getByLabel("Username").focus();
  await page.keyboard.type("tsuru");
  await page.keyboard.press("Tab");
  await page.keyboard.type("hunter22-e2e");
  await page.keyboard.press("Tab");
  await page.keyboard.type("hunter22-e2e");
  await page.keyboard.press("Tab");
  const submit = page.getByRole("button", { name: "Ask for an account" });
  await expect(submit).toBeFocused();
  expect(await scrollsSideways(page)).toBe(false);
  await submit.press("Enter");
  await expect(page.getByRole("status")).toContainText("Thanks, tsuru.");
  await expect(page.getByRole("status")).toContainText(
    "An admin must approve your account by hand",
  );
  expect(sent).toEqual([{ username: "tsuru", password: "hunter22-e2e", topic: "" }]);
});

test("a name with characters that can't be used is not sent", async ({ page }) => {
  const sent = await mockSignUp(page, 204);
  await page.goto("/signup");
  const username = page.getByLabel("Username");
  await page.getByLabel("Password").fill("hunter22-e2e");
  await page.getByLabel("Type it again").fill("hunter22-e2e");
  for (const name of ["José M", "_.-"]) {
    await username.fill(name);
    await page.getByRole("button", { name: "Ask for an account" }).click();
    await expect(username).toBeFocused();
    expect(await username.evaluate((el: HTMLInputElement) => el.validity.patternMismatch)).toBe(
      true,
    );
  }
  expect(sent).toEqual([]);
  await username.fill("a-b_c.9 ");
  await page.getByRole("button", { name: "Ask for an account" }).click();
  await expect(page.getByRole("status")).toContainText("Thanks, a-b_c.9.");
});

test("two different passwords are not sent", async ({ page }) => {
  const sent = await mockSignUp(page, 204);
  await page.goto("/signup");
  await page.getByLabel("Username").fill("tsuru");
  await page.getByLabel("Password").fill("hunter22-e2e");
  await page.getByLabel("Type it again").fill("hunter23-e2e");
  const submit = page.getByRole("button", { name: "Ask for an account" });
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText("The two passwords don't match.");
  expect(sent).toEqual([]);
  await page.getByLabel("Type it again").fill("hunter22-e2e");
  await submit.click();
  await expect(page.getByRole("status")).toContainText("Thanks, tsuru.");
  expect(sent).toEqual([{ username: "tsuru", password: "hunter22-e2e", topic: "" }]);
});

test("a taken name keeps the form as it was", async ({ page }) => {
  await mockSignUp(page, 409, {
    title: "Username taken",
    status: 409,
    detail: "That username is taken. Choose another one.",
  });
  await page.goto("/signup");
  await page.getByLabel("Username").fill("tsuru");
  await page.getByLabel("Password").fill("hunter22-e2e");
  await page.getByLabel("Type it again").fill("hunter22-e2e");
  await page.getByRole("button", { name: "Ask for an account" }).click();
  await expect(page.getByRole("alert")).toHaveText("That username is taken. Choose another one.");
  await expect(page.getByLabel("Username")).toHaveValue("tsuru");
});
