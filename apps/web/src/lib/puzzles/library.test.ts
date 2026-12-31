import { describe, expect, test } from "bun:test";
import { createApiClient } from "@loophole/api-client";
import { createLibrary } from "./library.ts";

describe("createLibrary", () => {
  function setup(status = 200) {
    const urls: string[] = [];
    const fetch = (async (input: Request) => {
      const url = new URL(input.url);
      urls.push(url.pathname + url.search);
      const body =
        status === 200
          ? { items: [], total: 64, levels: { easy: 0, medium: 0, hard: 64 } }
          : { title: "Error" };
      return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" },
      });
    }) as typeof globalThis.fetch;
    const library = createLibrary(createApiClient({ baseUrl: "http://api.test", fetch }));
    return { library, urls };
  }

  test("asks for the puzzles that match, naming only what is picked", async () => {
    const { library, urls } = setup();
    expect(await library.page({ kind: "mine", status: "solved" }, 11, 12)).toEqual({
      items: [],
      total: 64,
      levels: { easy: 0, medium: 0, hard: 64 },
    });
    await library.page({ size: "5-7", level: "easy" }, 0, 5);
    expect(urls).toEqual([
      "/api/puzzles?kind=mine&status=solved&offset=11&limit=12",
      "/api/puzzles?size=5-7&level=easy&offset=0&limit=5",
    ]);
  });

  test("is null when the server refuses or can't be reached", async () => {
    expect(await setup(500).library.page({}, 0, 6)).toBeNull();
    const down = createLibrary(
      createApiClient({
        baseUrl: "http://api.test",
        fetch: (async () => {
          throw new TypeError("offline");
        }) as unknown as typeof globalThis.fetch,
      }),
    );
    expect(await down.page({}, 0, 6)).toBeNull();
  });
});
