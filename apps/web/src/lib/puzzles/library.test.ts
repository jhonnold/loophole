import { describe, expect, test } from "bun:test";
import { createApiClient } from "@loophole/api-client";
import { createLibrary, filtersFrom, filtersQuery } from "./library.ts";

describe("filters in the URL", () => {
  test("read the four filters, dropping values the page doesn't offer", () => {
    const params = new URLSearchParams("size=8-15&level=expert&source=generated&status=solved&x=1");
    expect(filtersFrom(params)).toEqual({ size: "8-15", source: "generated", status: "solved" });
    expect(filtersFrom(new URLSearchParams("size=31%2B"))).toEqual({});
  });

  test("write them back in the page's order, and nothing for none", () => {
    expect(filtersQuery({ status: "in-progress", size: "31-100" })).toBe(
      "?size=31-100&status=in-progress",
    );
    expect(filtersQuery({})).toBe("");
    const query = "?size=5-7&level=easy&source=builtin&status=not-started";
    expect(filtersQuery(filtersFrom(new URLSearchParams(query)))).toBe(query);
  });
});

describe("createLibrary", () => {
  function setup(status = 200) {
    const urls: string[] = [];
    const fetch = (async (input: Request) => {
      const url = new URL(input.url);
      urls.push(url.pathname + url.search);
      const body = status === 200 ? { items: [], total: 64 } : { title: "Error" };
      return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" },
      });
    }) as typeof globalThis.fetch;
    const library = createLibrary(createApiClient({ baseUrl: "http://api.test", fetch }));
    return { library, urls };
  }

  test("asks for a page with the filters, sending status only for a logged-in player", async () => {
    const { library, urls } = setup();
    const filters = { level: "easy", status: "solved" } as const;
    expect(await library.page(filters, true, 20)).toEqual({ items: [], total: 64 });
    await library.page(filters, false, 0);
    expect(urls).toEqual([
      "/api/puzzles?level=easy&status=solved&offset=20&limit=20",
      "/api/puzzles?level=easy&offset=0&limit=20",
    ]);
  });

  test("is null when the server refuses or can't be reached", async () => {
    expect(await setup(500).library.page({}, false, 0)).toBeNull();
    const down = createLibrary(
      createApiClient({
        baseUrl: "http://api.test",
        fetch: (async () => {
          throw new TypeError("offline");
        }) as unknown as typeof globalThis.fetch,
      }),
    );
    expect(await down.page({}, false, 0)).toBeNull();
  });
});
