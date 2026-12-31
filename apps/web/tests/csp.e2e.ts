import { expect, test } from "@playwright/test";
import { cspViolations } from "./csp.ts";

// The content security policy (svelte.config.js, PRD NFR-4) at work. That it blocks nothing the app
// needs is checked on every screen in a11y.e2e.ts.

test("a script, style or image that isn't the site's own is blocked", async ({ page }) => {
  // Were the request made, it would still not leave this machine.
  await page.route("https://elsewhere.test/**", (route) => route.fulfill({ body: "" }));
  const blocked = await cspViolations(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  expect(blocked).toEqual([]);
  await page.evaluate(() => {
    const add = (tag: string, set: Record<string, string>) =>
      document.body.append(Object.assign(document.createElement(tag), set));
    add("script", { textContent: "window.injected = true" });
    add("script", { src: "https://elsewhere.test/x.js" });
    add("style", { textContent: "body { display: none }" });
    add("img", { src: "https://elsewhere.test/x.png" });
  });
  await expect
    .poll(() => [...blocked].sort())
    .toEqual([
      "img-src: https://elsewhere.test/x.png",
      "script-src-elem: https://elsewhere.test/x.js",
      "script-src-elem: inline",
      "style-src-elem: inline",
    ]);
  expect(await page.evaluate(() => "injected" in window)).toBe(false);
});

test("a saved theme still applies before the app loads", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("loophole:theme", "dark"));
  // Without the app's own scripts, only the one in the page can have set it.
  await page.route("**/_app/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
