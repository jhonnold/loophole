import { afterEach, beforeEach, describe, expect, type Mock, spyOn, test } from "bun:test";
import { OpenRouterPhotoReader, type PhotoReadUsage } from "./openrouter-photo-reader.ts";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

/** A finished response as OpenRouter sends it, whose answer is `text`. */
function response(text: string, overrides: Record<string, unknown> = {}) {
  return {
    id: "gen-1",
    object: "response",
    created_at: 1,
    completed_at: 2,
    status: "completed",
    model: "vendor/model",
    error: null,
    incomplete_details: null,
    instructions: null,
    metadata: null,
    frequency_penalty: null,
    presence_penalty: null,
    temperature: null,
    top_p: null,
    parallel_tool_calls: true,
    tool_choice: "auto",
    tools: [],
    output: [
      {
        type: "message",
        id: "msg-1",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text, annotations: [] }],
      },
    ],
    usage: {
      input_tokens: 1200,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens: 300,
      output_tokens_details: { reasoning_tokens: 100 },
      total_tokens: 1500,
      cost: 0.0004,
    },
    ...overrides,
  };
}

const ANSWER = {
  found: true,
  digit_tops_point_to: "top",
  corners: {
    top_left: { x: 100, y: 200 },
    top_right: { x: 900, y: 210 },
    bottom_right: { x: 890, y: 800 },
    bottom_left: { x: 110, y: 790 },
  },
  digits: [
    { v: "3", x: 300, y: 350 },
    { v: "?", x: 700, y: 650 },
  ],
};

/** A reader whose calls answer `status` and `body`, and the requests it sent. */
function setup(status: number, body: unknown) {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const usage: PhotoReadUsage[] = [];
  const fake = (async (input: Request) => {
    sent.push({
      url: input.url,
      headers: input.headers,
      body: (await input.json()) as Record<string, unknown>,
    });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }) as unknown as typeof fetch;
  const reader = new OpenRouterPhotoReader({
    apiKey: "the-key",
    model: "vendor/model",
    fetch: fake,
    onUsage: (u) => usage.push(u),
  });
  return { sent, usage, read: () => reader.read(JPEG, 2, 2, new AbortController().signal) };
}

describe("OpenRouterPhotoReader", () => {
  let log: Mock<typeof console.error>;
  beforeEach(() => {
    log = spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    log.mockRestore();
  });

  test("sends the photo with the size, the schema and the provider rules, and reads the digits", async () => {
    const { sent, usage, read } = setup(200, response(JSON.stringify(ANSWER)));
    expect(await read()).toEqual({
      kind: "read",
      reading: {
        upright: true,
        corners: [
          { x: 0.1, y: 0.2 },
          { x: 0.9, y: 0.21 },
          { x: 0.89, y: 0.8 },
          { x: 0.11, y: 0.79 },
        ],
        digits: [
          { clue: "3", x: 0.3, y: 0.35 },
          { clue: "?", x: 0.7, y: 0.65 },
        ],
      },
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://openrouter.ai/api/v1/responses");
    expect(sent[0].headers.get("Authorization")).toBe("Bearer the-key");
    const { input, ...rest } = sent[0].body;
    expect(rest).toMatchObject({
      model: "vendor/model",
      reasoning: { effort: "none" },
      stream: false,
      text: {
        format: {
          type: "json_schema",
          strict: true,
          schema: { required: ["found", "digit_tops_point_to", "corners", "digits"] },
        },
      },
      provider: { require_parameters: true, data_collection: "deny", quantizations: ["fp8"] },
    });
    expect(input).toMatchObject([
      {
        role: "user",
        content: [
          { type: "input_text", text: expect.stringContaining("2 cells wide and 2 cells high") },
          { type: "input_image", image_url: "data:image/jpeg;base64,/9j/4A==" },
        ],
      },
    ]);
    expect(usage).toMatchObject([
      {
        model: "vendor/model",
        inputTokens: 1200,
        outputTokens: 300,
        reasoningTokens: 100,
        cost: 0.0004,
      },
    ]);
  });

  test("a turned page is not upright", async () => {
    for (const edge of ["right", "bottom", "left"]) {
      const answer = JSON.stringify({ ...ANSWER, digit_tops_point_to: edge });
      expect(await setup(200, response(answer)).read()).toMatchObject({
        reading: { upright: false },
      });
    }
  });

  test("no grid in the photo", async () => {
    const answer = JSON.stringify({ ...ANSWER, found: false, digits: [] });
    expect(await setup(200, response(answer)).read()).toEqual({ kind: "not-found" });
  });

  test("answers that don't fit the schema, are cut off, refused or empty are failed reads", async () => {
    const refusal = {
      type: "message",
      id: "msg-1",
      role: "assistant",
      status: "completed",
      content: [{ type: "refusal", refusal: "no" }],
    };
    for (const body of [
      response("Here is the grid: 3."),
      response(JSON.stringify({ ...ANSWER, digits: [{ v: "4", x: 1, y: 1 }] })),
      response(JSON.stringify({ ...ANSWER, corners: undefined })),
      response(JSON.stringify(ANSWER).slice(0, 80), {
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
      }),
      response("", { output: [refusal] }),
      response("", { output: [] }),
      "not json",
    ]) {
      expect(await setup(200, body).read()).toEqual({ kind: "failed" });
    }
  });

  test("used-up credit, limits and a refused key mean unavailable; other errors a failed read", async () => {
    const error = (code: number) => ({ error: { code, message: "the reason" } });
    for (const status of [401, 402, 403, 404, 429, 503]) {
      const { sent, read } = setup(status, error(status));
      expect(await read()).toEqual({ kind: "unavailable" });
      expect(sent).toHaveLength(1);
    }
    for (const status of [400, 500, 502]) {
      const { sent, read } = setup(status, error(status));
      expect(await read()).toEqual({ kind: "failed" });
      // Never repeated by itself: each call is paid for.
      expect(sent).toHaveLength(1);
    }
    expect(log.mock.calls.flat().join(" ")).not.toContain("the-key");
  });

  test("stops at the time limit, and when the player cancels", async () => {
    const hang = ((input: Request) =>
      new Promise((_, reject) => {
        const stop = () => reject(input.signal.reason);
        if (input.signal.aborted) stop();
        input.signal.addEventListener("abort", stop);
      })) as unknown as typeof fetch;
    const options = { apiKey: "k", model: "m", fetch: hang };
    const slow = new OpenRouterPhotoReader({ ...options, timeoutMs: 20 });
    expect(await slow.read(JPEG, 2, 2, new AbortController().signal)).toEqual({ kind: "failed" });
    expect(log).toHaveBeenCalledTimes(1);
    const cancel = new AbortController();
    const reading = new OpenRouterPhotoReader(options).read(JPEG, 2, 2, cancel.signal);
    cancel.abort();
    expect(await reading).toEqual({ kind: "failed" });
    // The player's own doing: nothing to log.
    expect(log).toHaveBeenCalledTimes(1);
  });
});
