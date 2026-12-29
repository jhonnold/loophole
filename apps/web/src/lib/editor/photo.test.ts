import { describe, expect, test } from "bun:test";
import { createApiClient } from "@loophole/api-client";
import { createDraft } from "./draft.ts";
import { checkCell, createPhotos, reviewText, sentSize } from "./photo.ts";

const JPEG = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });

/** Photos over a fetch that answers `status` and `body`, and the requests it got. Asking first gets a yes. */
function setup(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
  allowed?: Response,
) {
  const requests: { url: string; type: string | null; bytes: number[] }[] = [];
  const fetch = (async (input: Request) => {
    input.signal.throwIfAborted();
    const bytes = input.method === "POST" ? [...new Uint8Array(await input.arrayBuffer())] : [];
    requests.push({ url: input.url, type: input.headers.get("Content-Type"), bytes });
    if (input.method === "GET" && input.url.endsWith("/api/puzzle-photos")) {
      return allowed ?? new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", ...headers },
    });
  }) as typeof globalThis.fetch;
  const photos = createPhotos(createApiClient({ baseUrl: "http://api.test", fetch }));
  return { photos, requests, read: () => photos.read(JPEG, 2, 2, new AbortController().signal) };
}

describe("reading a photo", () => {
  test("sends the JPEG with the size and makes a draft of the answer", async () => {
    const { requests, read } = setup(200, { clues: "3..1", unreadable: [2] });
    expect(await read()).toEqual({
      ok: true,
      draft: { width: 2, height: 2, clues: new Int8Array([3, -1, -1, 1]) },
      unreadable: [2],
    });
    expect(requests).toEqual([
      { url: "http://api.test/api/puzzle-photos", type: null, bytes: [] },
      {
        url: "http://api.test/api/puzzle-photos?width=2&height=2",
        type: "image/jpeg",
        bytes: [0xff, 0xd8, 0xff],
      },
    ]);
  });

  test("a refusal comes back with the server's explanation", async () => {
    const { read } = setup(422, { title: "Photo turned", detail: "Turn the photo." });
    expect(await read()).toEqual({ ok: false, message: "Turn the photo." });
  });

  test("a limit says when to try again", async () => {
    for (const [seconds, words] of [
      ["20", "in 1 minute."],
      ["1500", "in 25 minutes."],
      ["3600", "in 1 hour."],
      ["80000", "in 23 hours."],
    ]) {
      const { read } = setup(429, { title: "Too many requests" }, { "Retry-After": seconds });
      expect(await read()).toEqual({ ok: false, message: expect.stringContaining(words) });
    }
    const { read } = setup(429, { detail: "Another photo of yours is still being read." });
    expect(await read()).toMatchObject({ message: "Another photo of yours is still being read." });
  });

  test("a photo over a limit isn't sent", async () => {
    const limited = Response.json(
      { title: "Too many requests" },
      { status: 429, headers: { "Retry-After": "1500" } },
    );
    const { requests, read } = setup(200, { clues: "3..1", unreadable: [] }, {}, limited);
    expect(await read()).toEqual({ ok: false, message: expect.stringContaining("in 25 minutes.") });
    expect(requests.map((r) => r.bytes)).toEqual([[]]);
  });

  test("an answer that isn't a board of that size is an error, not a draft", async () => {
    const { read } = setup(200, { clues: "3..", unreadable: [] });
    expect(await read()).toMatchObject({ ok: false });
  });

  test("cancelling gives nothing", async () => {
    const { photos } = setup(200, { clues: "3..1", unreadable: [] });
    expect(await photos.read(JPEG, 2, 2, AbortSignal.abort())).toBeNull();
  });

  test("says how large a grid may be, or that photos are off", async () => {
    expect(await setup(200, { photoImport: { maxCells: 400 } }).photos.maxCells()).toBe(400);
    expect(await setup(200, { photoImport: null }).photos.maxCells()).toBeNull();
    expect(await setup(200, {}).photos.maxCells()).toBeNull();
    expect(await setup(500, {}).photos.maxCells()).toBeNull();
  });
});

describe("the review", () => {
  test("a cell counts as checked once the player sets it", () => {
    const review = { photo: JPEG, before: createDraft(2, 2), unreadable: [1, 3] };
    expect(checkCell(review, 0)).toBe(review);
    expect(checkCell(review, 3).unreadable).toEqual([1]);
    expect(reviewText(review)).toStartWith("2 cells couldn't be read for sure and are marked");
    expect(reviewText(checkCell(review, 1))).toStartWith("1 cell couldn't be read for sure and is");
    expect(reviewText({ ...review, unreadable: [] })).toStartWith("Compare every number");
  });
});

describe("sentSize", () => {
  test("shrinks to the longest edge and to the pixels, and never enlarges", () => {
    expect(sentSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(sentSize(5000, 1000)).toEqual({ width: 2576, height: 515 });
    expect(sentSize(10_000, 1)).toEqual({ width: 2576, height: 1 });
    const phone = sentSize(3024, 4032);
    expect(phone.width * phone.height).toBeLessThanOrEqual(3_702_000);
    expect(phone.height / phone.width).toBeCloseTo(4 / 3, 2);
  });
});
