import { type Browser, expect, test } from "@playwright/test";
import { logIn, newAdmin, newUsername, ownAddress, PASSWORD } from "./accounts.ts";

// An account's life on the real API and database: sign-up, approval, login and a password reset
// (PRD FR-18 to FR-20). It needs no other services.

/** A page with a session of its own. */
const newPage = async (browser: Browser) => (await browser.newContext()).newPage();

test("sign up, wait, get approved, log in, and reset the password with an admin's link", async ({
  page,
  browser,
}) => {
  const username = newUsername();
  await page.setExtraHTTPHeaders(ownAddress());
  await page.goto("/");
  await page.getByRole("link", { name: "Log in" }).click();
  await page.getByRole("link", { name: "Sign up" }).click();
  // The login page has the same fields; wait for the sign-up page before typing.
  await expect(page.getByRole("heading", { name: "Sign up" })).toBeVisible();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel("Type it again").fill(PASSWORD);
  await page.getByRole("button", { name: "Ask for an account" }).click();
  await expect(page.getByRole("status")).toContainText(
    "An admin must approve your account by hand",
  );

  await logIn(page, username);
  await expect(page.getByRole("alert")).toContainText("hasn't approved your account yet");

  const admin = await newPage(browser);
  await logIn(admin, await newAdmin(admin.request));
  await expect(admin.getByRole("link", { name: "Account" })).toBeVisible();
  await admin.goto("/admin");
  const request = admin.getByRole("listitem").filter({ hasText: username });
  await expect(request).toContainText("asked");
  await admin.getByRole("button", { name: `Approve ${username}` }).click();
  await expect(request).toHaveCount(0);

  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Account" }).click();
  await expect(page.getByText(`Logged in as ${username}.`)).toBeVisible();

  // The player forgets the password; the admin makes a link and passes it on.
  await admin.getByLabel("Username").fill(username.toUpperCase());
  await admin.getByRole("button", { name: "Make a link" }).click();
  const link = await admin.getByLabel("Reset link").inputValue();
  const other = await newPage(browser);
  await other.goto(link);
  await expect(other.getByRole("heading", { name: "New password" })).toBeVisible();
  expect(new URL(other.url()).hash).toBe(""); // the token is gone from the address bar
  await other.getByLabel("New password").fill("new-hunter22");
  await other.getByLabel("Type it again").fill("new-hunter22");
  await other.getByRole("button", { name: "Change password" }).click();
  await expect(other.getByRole("status")).toContainText("You have a new password");

  // That ended the old session, and the old password and the link no longer work.
  await page.reload();
  await expect(page.getByText("You're not logged in.")).toBeVisible();
  await logIn(page, username);
  await expect(page.getByRole("alert")).toHaveText("The username or password is wrong.");
  await other.goto("/");
  await other.goto(link);
  await other.getByLabel("New password").fill("again-hunter22");
  await other.getByLabel("Type it again").fill("again-hunter22");
  await other.getByRole("button", { name: "Change password" }).click();
  await expect(other.getByRole("alert")).toBeVisible();

  await logIn(page, username, "new-hunter22");
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Account" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL("/");
  await page.reload();
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  await admin.context().close();
  await other.context().close();
});
