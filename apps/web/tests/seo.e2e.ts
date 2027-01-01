import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { SITE_ORIGIN } from "../src/lib/site.ts";
import { EXAMPLE } from "../src/lib/techniques/example.ts";
import { LESSONS } from "../src/lib/techniques/lessons.ts";
import { mockDailyApi } from "./daily-mocks.ts";
import { mockLibraryApi } from "./library-mocks.ts";

// What search engines and AI crawlers get (docs/DECISIONS.md, "Pages that crawlers can read"): the
// HTML as it is sent, since most AI crawlers don't run scripts. The head of the other pages is the
// API's work, tested in apps/server/src/api/pages.test.ts.

const ROUTES = join(dirname(fileURLToPath(import.meta.url)), "../src/routes");

/** The paths of the pages that set `prerender`. */
const PRERENDERED = readdirSync(ROUTES, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith("+page.ts"))
  .filter((f) => readFileSync(join(ROUTES, f), "utf8").includes("prerender = true"))
  .map((f) => `/${f.replace("(site)/", "").replace(/\/?\+page\.ts$/, "")}`);

const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((m) => m[1]);
const sent = async (request: APIRequestContext, path: string) => (await request.get(path)).text();

for (const path of PRERENDERED) {
  test(`${path} says what it is without scripts`, async ({ request }) => {
    const html = await sent(request, path);
    expect(all(html, /<h1[^>]*>([^<]+)/g)).toHaveLength(1);
    const [title, ...more] = all(html, /<title>([^<]+)/g);
    expect(more).toEqual([]);
    expect(title).toMatch(/^.{1,52} · Loophole$/);
    expect(all(html, /<meta name="description" content="([^"]{40,170})"/g)).toHaveLength(1);
    const url = SITE_ORIGIN + path;
    expect(all(html, /<link rel="canonical" href="([^"]+)"/g)).toEqual([url]);
    expect(all(html, /<meta property="og:url" content="([^"]+)"/g)).toEqual([url]);
    expect(all(html, /<meta property="og:title" content="([^"]+)"/g)).toEqual([title]);
    expect(html).not.toContain("noindex");
  });
}

test("no two pages share a title or a description", async ({ request }) => {
  const pages = await Promise.all(PRERENDERED.map((path) => sent(request, path)));
  for (const pattern of [/<title>([^<]+)/g, /<meta name="description" content="([^"]+)"/g]) {
    expect(new Set(pages.flatMap((html) => all(html, pattern))).size).toBe(PRERENDERED.length);
  }
});

test("the sitemap lists the prerendered pages, and robots.txt names it", async ({ request }) => {
  const listed = all(await sent(request, "/sitemap.xml"), /<loc>([^<]+)<\/loc>/g);
  const expected = PRERENDERED.map((path) => SITE_ORIGIN + path);
  expect(listed.sort()).toEqual(expected.sort());
  const robots = await sent(request, "/robots.txt");
  expect(robots).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  expect(robots).not.toContain("Disallow");
});

test("the lessons' words are all there without scripts", async ({ request }) => {
  const captions = async (path: string) =>
    all(await sent(request, path), /<p class="caption[^>]*>([^<]+)/g);
  expect(await captions("/techniques")).toHaveLength(LESSONS.flatMap((l) => l.frames).length);
  expect(await captions("/how-to-play")).toHaveLength(EXAMPLE.length);
});

test("structured data is valid JSON about this site", async ({ request }) => {
  for (const [path, type] of [
    ["/", "WebApplication"],
    ["/how-to-play", "BreadcrumbList"],
    ["/techniques", "BreadcrumbList"],
  ]) {
    const html = await sent(request, path);
    const found = all(html, /<script type="application\/ld\+json">(.*?)<\/script>/g);
    expect(found).toHaveLength(1);
    expect(JSON.parse(found[0])["@context"]).toBe("https://schema.org");
    expect(found[0]).toContain(`"${type}"`);
    expect(found[0]).toContain(SITE_ORIGIN);
  }
});

test("the link preview's image is there", async ({ request }) => {
  const [image] = all(await sent(request, "/"), /<meta property="og:image" content="([^"]+)"/g);
  expect(image.startsWith(`${SITE_ORIGIN}/`)).toBe(true);
  const res = await request.get(image.slice(SITE_ORIGIN.length));
  expect(res.headers()["content-type"]).toBe("image/png");
});

test("Home asks the API once for what its head preloads", async ({ page }) => {
  await mockDailyApi(page);
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  await page.goto("/");
  await expect(page.locator("[aria-busy=false]")).toBeVisible();
  const times = (path: string) => asked.filter((p) => p === path).length;
  expect([times("/api/daily/week"), times("/api/session")]).toEqual([1, 1]);
  // Coming back, it asks for the week again but still knows who is here.
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { name: "Privacy", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Today" }).click();
  await expect(page.locator("[aria-busy=false]")).toBeVisible();
  expect([times("/api/daily/week"), times("/api/session")]).toEqual([2, 1]);
});

test("a logged-in player never sees Home's words for newcomers", async ({ page }) => {
  await mockDailyApi(page, { user: true });
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/session", async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto("/");
  const about = page.locator(".about");
  await expect(about).toHaveCount(1);
  await expect(about).toBeHidden();
  answer();
  await expect(page.getByRole("link", { name: "Account" })).toBeVisible();
  await expect(about).toHaveCount(0);
});

// The HTML is written for a narrow screen and an address without a query: the app puts it right.
for (const [path, heading] of [
  ["/?day=2026-12-29", "Book of dailies"],
  ["/puzzles?level=hard", "Puzzles"],
  ["/standings?scope=all&level=hard", "Standings"],
]) {
  test(`${path} takes over the prerendered page on a wide screen`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockDailyApi(page);
    await mockLibraryApi(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(path);
    await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByRole("banner")).toHaveCount(1);
    await expect(page.getByRole("main")).toHaveCount(1);
    if (path.includes("level=hard")) {
      const pressed = page.getByRole("button", { name: /^Hard/, pressed: true });
      await expect(pressed).toHaveCount(1);
    }
    expect(errors).toEqual([]);
  });
}
