// Only the parts used: the SDK's index loads every OpenRouter endpoint, twice the memory.
import { OpenRouterCore } from "@openrouter/sdk/core.js";
import { responsesSend } from "@openrouter/sdk/funcs/responsesSend.js";
import { HTTPClient } from "@openrouter/sdk/lib/http.js";
import type { OpenResponsesResult } from "@openrouter/sdk/models";
import { OpenRouterError } from "@openrouter/sdk/models/errors/openroutererror.js";
import { z } from "zod";
import type { PhotoReadResult, PuzzlePhotoReader } from "../../ports.ts";

/** The model's answer. One entry per cell, not a string per row, so the columns stay aligned. */
const AnswerSchema = z.object({
  found: z.boolean().describe("Whether the photo shows a Slitherlink grid."),
  rows: z
    .array(z.array(z.enum(["0", "1", "2", "3", ".", "?"])))
    .describe("The grid's rows from top to bottom, one entry per cell from left to right."),
});

const ANSWER_FORMAT = {
  type: "json_schema" as const,
  name: "slitherlink_grid",
  strict: true,
  schema: z.toJSONSchema(AnswerSchema),
};

const INSTRUCTIONS = `You copy printed Slitherlink puzzles from photos.

A Slitherlink grid is a rectangle of square cells marked out by dots at the corners. A cell holds one digit, 0, 1, 2 or 3, or is empty.

Report the grid exactly as it appears in the photo:
- One row of the answer for each row of cells, from top to bottom, with one entry for each cell from left to right. Every row has the same number of entries.
- "0", "1", "2" or "3" for a cell with that digit, "." for an empty cell, "?" for a cell you can't read, such as one that is blurred, covered or cut off.
- Turn the photo in your mind until the digits are upright.
- Count cells, not dots: a grid with 8 dots across has 7 cells across.
- Ignore lines, crosses and other pencil marks someone drew while solving, and anything outside the grid.
- Don't solve the puzzle, and don't guess a digit from its neighbours or from the rules.
- If several grids are visible, report the one that fills most of the photo.
- If there is no Slitherlink grid, answer with found false and no rows.`;

/**
 * Caps what one read can cost. A 30×30 grid is 900 entries, a few thousand tokens; the rest is for
 * the model's reasoning.
 */
const MAX_OUTPUT_TOKENS = 32_000;

/** Answers that mean "not now" rather than "this read failed": key, credit, limits, no provider. */
const UNAVAILABLE_STATUSES = new Set([401, 402, 403, 404, 429, 503]);

/** What one call took, for the log and the evaluation script. Never holds the photo or the answer. */
export interface PhotoReadUsage {
  readonly model: string;
  /** The provider OpenRouter picked, when it says. */
  readonly provider: string | null;
  readonly ms: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  /** In US dollars; null when OpenRouter didn't say. */
  readonly cost: number | null;
}

export interface OpenRouterPhotoReaderOptions {
  readonly apiKey: string;
  /** An OpenRouter model id that takes images and JSON schemas. */
  readonly model: string;
  /** How much the model reasons before it answers. */
  readonly effort: "none" | "low" | "high";
  /** Default the global `fetch`. Tests pass their own. */
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
  readonly onUsage?: (usage: PhotoReadUsage) => void;
}

/** Reads puzzle photos with a vision model through OpenRouter (PRD FR-34). */
export class OpenRouterPhotoReader implements PuzzlePhotoReader {
  readonly #client: OpenRouterCore;
  readonly #model: string;
  readonly #effort: OpenRouterPhotoReaderOptions["effort"];
  readonly #timeoutMs: number;
  readonly #onUsage: (usage: PhotoReadUsage) => void;

  constructor(options: OpenRouterPhotoReaderOptions) {
    const doFetch = options.fetch ?? fetch;
    this.#client = new OpenRouterCore({
      apiKey: options.apiKey,
      httpClient: new HTTPClient({ fetcher: (input, init) => doFetch(input, init) }),
      // One click is one paid call: the SDK would repeat a call that failed with a 5xx.
      retryConfig: { strategy: "none" },
    });
    this.#model = options.model;
    this.#effort = options.effort;
    this.#timeoutMs = options.timeoutMs ?? 120_000;
    this.#onUsage = options.onUsage ?? (() => {});
  }

  async read(
    jpeg: Uint8Array,
    width: number,
    height: number,
    signal: AbortSignal,
  ): Promise<PhotoReadResult> {
    const start = performance.now();
    const sent = await responsesSend(
      this.#client,
      {
        xOpenRouterMetadata: "enabled",
        responsesRequest: {
          model: this.#model,
          instructions: INSTRUCTIONS,
          input: [
            {
              role: "user",
              content: [
                // Text before the image, as OpenRouter's image guide advises.
                {
                  type: "input_text",
                  text: `Copy the grid in this photo. It should be ${width} cells wide and ${height} cells high; if you see another size, report the grid you see and don't pad or trim it.`,
                },
                {
                  type: "input_image",
                  detail: "high",
                  imageUrl: `data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}`,
                },
              ],
            },
          ],
          text: { format: ANSWER_FORMAT },
          reasoning: { effort: this.#effort },
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          stream: false,
          provider: {
            // Some of the model's providers ignore a JSON schema; skip them.
            requireParameters: true,
            // No provider that keeps photos or trains on them.
            dataCollection: "deny",
            // The cheapest providers run 4-bit versions; one precision keeps reads alike.
            quantizations: ["fp8"],
          },
        },
      },
      { signal: AbortSignal.any([signal, AbortSignal.timeout(this.#timeoutMs)]) },
    ).catch((err: unknown) => ({
      // It answers most errors with a result, but throws when a body isn't JSON or is cut off.
      ok: false as const,
      error: err instanceof Error ? err : new Error(String(err)),
    }));
    if (sent.ok) {
      this.#report(sent.value, performance.now() - start);
      return parseAnswer(sent.value);
    }
    const err = sent.error;
    if (signal.aborted) return { kind: "failed" };
    // The body can quote the request, so only the status and the message are logged.
    const message = err.message.slice(0, 200);
    if (err instanceof OpenRouterError) {
      console.error(`OpenRouter answered HTTP ${err.statusCode}: ${message}`);
      return { kind: UNAVAILABLE_STATUSES.has(err.statusCode) ? "unavailable" : "failed" };
    }
    console.error(`Reading a photo failed: ${err.name}: ${message}`);
    return { kind: "failed" };
  }

  #report(result: OpenResponsesResult, ms: number): void {
    const { usage, openrouterMetadata } = result;
    const endpoints = openrouterMetadata?.endpoints.available ?? [];
    this.#onUsage({
      model: result.model,
      provider: endpoints.find((e) => e.selected)?.provider ?? null,
      ms: Math.round(ms),
      inputTokens: usage?.inputTokens ?? 0,
      outputTokens: usage?.outputTokens ?? 0,
      reasoningTokens: usage?.outputTokensDetails.reasoningTokens ?? 0,
      cost: usage?.cost ?? null,
    });
  }
}

/** The grid in a finished response. Checked here too: not every provider enforces the schema. */
function parseAnswer(result: OpenResponsesResult): PhotoReadResult {
  if (result.status !== "completed") {
    console.error(
      `Reading a photo ended as ${result.status} (${result.incompleteDetails?.reason ?? result.error?.code ?? "no reason"})`,
    );
    return { kind: "failed" };
  }
  const message = result.output.findLast((item) => item.type === "message");
  const text = message?.content.findLast((part) => part.type === "output_text")?.text;
  if (text === undefined) {
    console.error("Reading a photo gave no text (refused, or reasoning only)");
    return { kind: "failed" };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  const answer = AnswerSchema.safeParse(json);
  if (!answer.success) {
    console.error("Reading a photo gave an answer that doesn't fit the schema");
    return { kind: "failed" };
  }
  return answer.data.found ? { kind: "read", rows: answer.data.rows } : { kind: "not-found" };
}
