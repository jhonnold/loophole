import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { MemoryBlobStore } from "../adapters/blob/memory-blob-store.ts";
import { openDatabase } from "../adapters/db/database.ts";
import { SqlitePuzzleRepository } from "../adapters/db/puzzle-repository.ts";
import { PuzzleManager } from "../managers/puzzle-manager.ts";
import { dailyDeps, SMALL_DAILY, storeDaily } from "../test-support/daily.ts";
import { FakeClock } from "../test-support/fakes.ts";
import { pageInfo, withHead } from "./pages.ts";

const ROUTES = join(import.meta.dir, "../../../web/src/routes");

async function setup() {
  const db = openDatabase(":memory:");
  const clock = new FakeClock(Date.UTC(2027, 0, 1, 12));
  const puzzles = new PuzzleManager({
    puzzles: new SqlitePuzzleRepository(db),
    blobs: new MemoryBlobStore(),
    clock,
  });
  const daily = dailyDeps(db, clock, puzzles);
  await puzzles.saveGenerated("p1", SMALL_DAILY);
  for (const day of ["2026-12-31", "2027-01-01", "2027-01-02"]) {
    await storeDaily(daily.dailyRepo, puzzles, day, `daily-${day}`);
  }
  return { puzzles, page: (path: string) => pageInfo(path, { puzzles, dailies: daily.dailies }) };
}

describe("pages the browser renders", () => {
  test("a puzzle is named for a link preview and kept out of search results", async () => {
    const { page } = await setup();
    expect(page("/play/p1")).toEqual({
      status: 200,
      title: "2×2 hard Slitherlink puzzle · Loophole",
      description:
        "Play this hard Slitherlink puzzle free in your browser. It has exactly one solution.",
    });
  });

  test("a daily is named by its size and day", async () => {
    const { page } = await setup();
    expect(page("/daily/2027-01-01/5")).toMatchObject({
      status: 200,
      title: "Daily 5×5 Slitherlink, 1 January 2027 · Loophole",
    });
    expect(page("/daily/2026-12-31/5").status).toBe(200);
  });

  test("today's daily has a page before its puzzle is made", async () => {
    const { page } = await setup();
    expect(page("/daily/2027-01-01/10").status).toBe(200);
  });

  test("a day to come is answered like one that doesn't exist", async () => {
    const { page } = await setup();
    const nothing = page("/nowhere");
    expect(nothing).toEqual({ status: 404, title: "Loophole" });
    for (const path of [
      "/daily/2027-01-02/5",
      "/play/daily-2027-01-02",
      "/daily/2030-01-01/5",
      "/daily/2026-02-30/5",
      "/daily/today/5",
    ]) {
      expect(page(path)).toEqual(nothing);
    }
  });

  test("what isn't there is a 404", async () => {
    const { page, puzzles } = await setup();
    puzzles.unpublish("p1");
    for (const path of [
      "/play/p1",
      "/play/nope",
      "/play",
      "/play/p1/more",
      "/daily",
      "/daily/2026-12-31",
      "/daily/2026-12-31/10",
      "/daily/2026-12-31/x",
      "/daily/2020-01-01/5",
      "/constructor",
      "/login/x",
    ]) {
      expect(page(path)).toMatchObject({ status: 404 });
    }
  });

  // A page missing from the list would still open, but as a 404.
  test("every page of the web app is prerendered or known here", async () => {
    const { page } = await setup();
    const folders = readdirSync(ROUTES, { recursive: true, encoding: "utf8" })
      .filter((f) => /\+page\.(svelte|ts)$/.test(f))
      .map((f) => f.replace(/\/?\+page\.\w+$/, ""));
    const prerendered = async (folder: string) => {
      const file = join(ROUTES, folder, "+page.ts");
      return existsSync(file) && (await Bun.file(file).text()).includes("prerender = true");
    };
    expect(folders.length).toBeGreaterThan(10);
    for (const folder of new Set(folders)) {
      const path = `/${folder.replace(/\(site\)\/?/, "")}`
        .replace("[id]", "p1")
        .replace("[day]/[size]", "2027-01-01/5");
      const known = (await prerendered(folder)) || page(path).status === 200;
      expect({ path, known }).toEqual({ path, known: true });
    }
  });
});

describe("withHead", () => {
  const html = "<html><head><meta></head><body></body></html>";

  test("writes noindex, the title and the description at the end of the head", () => {
    const out = withHead(html, { status: 200, title: "T", description: "D" });
    expect(out).toBe(
      `<html><head><meta><meta name="robots" content="noindex">
<title>T</title>
<meta property="og:title" content="T">
<meta name="description" content="D">
<meta property="og:description" content="D">
</head><body></body></html>`,
    );
  });

  test("escapes what it writes, and takes $ as it is", () => {
    const out = withHead(html, { status: 200, title: `</title>"&$'` });
    expect(out).toContain("<title>&lt;/title>&quot;&amp;$'</title>");
  });
});
