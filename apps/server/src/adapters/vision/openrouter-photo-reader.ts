// Only the parts used: the SDK's index loads every OpenRouter endpoint, twice the memory.
import { OpenRouterCore } from "@openrouter/sdk/core.js";
import { responsesSend } from "@openrouter/sdk/funcs/responsesSend.js";
import { HTTPClient } from "@openrouter/sdk/lib/http.js";
import type { OpenResponsesResult } from "@openrouter/sdk/models";
import { OpenRouterError } from "@openrouter/sdk/models/errors/openroutererror.js";
import { z } from "zod";
import type { PhotoReadResult, PuzzlePhotoReader } from "../../ports.ts";

const PointSchema = z.object({ x: z.int(), y: z.int() });

/**
 * The model's answer. It gives places in the photo and not a grid: asked for rows of cells, the
 * model skips empty ones and the columns shift (DECISIONS "Reading photos: places, not cells").
 */
const AnswerSchema = z.object({
  found: z.boolean(),
  digit_tops_point_to: z.enum(["top", "right", "bottom", "left"]),
  corners: z.object({
    top_left: PointSchema,
    top_right: PointSchema,
    bottom_right: PointSchema,
    bottom_left: PointSchema,
  }),
  digits: z.array(z.object({ v: z.enum(["0", "1", "2", "3", "?"]), x: z.int(), y: z.int() })),
});

const ANSWER_FORMAT = {
  type: "json_schema" as const,
  name: "slitherlink_grid",
  strict: true,
  schema: z.toJSONSchema(AnswerSchema),
};

/** The model's places run from 0 to this along each edge. */
const PLACE_SCALE = 1000;

const INSTRUCTIONS = `You find the printed digits of a Slitherlink puzzle in a photo.

A Slitherlink grid is a rectangle of square cells marked out by dots at the corners. A cell holds one printed digit, 0, 1, 2 or 3, or is empty. Ignore lines, crosses and other marks drawn by hand, headings, page numbers, and other grids at the edge of the photo.

Give positions as x and y from 0 to ${PLACE_SCALE}, x from the photo's left edge to its right edge and y from its top edge to its bottom edge, whichever way the page is turned.

Answer with:
- found: whether the photo shows a Slitherlink grid. If not, use zeros and no digits.
- digit_tops_point_to: the edge of the photo that the tops of the printed digits point to. It is "top" when the page is upright, "right" when the page is turned clockwise, "left" when it is turned counterclockwise.
- corners: the grid's four outermost corner dots, named by where they are in the photo.
- digits: every printed digit in the grid with the position of its centre, going along the rows. Use "?" for one you can't read. Don't leave any out, and don't guess from the puzzle's rules.`;

/** Caps what one read can cost. A 24×24 grid has some 260 digits, about 20 tokens each. */
const MAX_OUTPUT_TOKENS = 12_000;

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
  /** Default the global `fetch`. Tests pass their own. */
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
  readonly onUsage?: (usage: PhotoReadUsage) => void;
}

/** Reads puzzle photos with a vision model through OpenRouter (PRD FR-34). */
export class OpenRouterPhotoReader implements PuzzlePhotoReader {
  readonly #client: OpenRouterCore;
  readonly #model: string;
  readonly #timeoutMs: number;
  readonly #onUsage: (usage: PhotoReadUsage) => void;

  constructor(options: OpenRouterPhotoReaderOptions) {
    const doFetch = options.fetch ?? fetch;
    this.#client = new OpenRouterCore({
      apiKey: options.apiKey,
      httpClient: new HTTPClient({ fetcher: (input, init) => doFetch(input, init) }),
      // The caller decides how many calls to pay for: the SDK would repeat one that failed.
      retryConfig: { strategy: "none" },
    });
    this.#model = options.model;
    this.#timeoutMs = options.timeoutMs ?? 45_000;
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
                  text: `The grid is ${width} cells wide and ${height} cells high when the digits are upright.`,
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
          // Reasoning made it no better: slower, costlier, and often cut off before the answer.
          reasoning: { effort: "none" },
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

/** What a finished response says. Checked here too: not every provider enforces the schema. */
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
  const { found, digit_tops_point_to, corners, digits } = answer.data;
  if (!found) return { kind: "not-found" };
  const place = ({ x, y }: { x: number; y: number }) => ({
    x: x / PLACE_SCALE,
    y: y / PLACE_SCALE,
  });
  return {
    kind: "read",
    reading: {
      upright: digit_tops_point_to === "top",
      corners: [
        place(corners.top_left),
        place(corners.top_right),
        place(corners.bottom_right),
        place(corners.bottom_left),
      ],
      digits: digits.map((digit) => ({ clue: digit.v, ...place(digit) })),
    },
  };
}
