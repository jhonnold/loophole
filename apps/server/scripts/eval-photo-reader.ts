/**
 * Measures how well the photo reader reads real photos, to choose its model, its reasoning effort
 * and the largest grid to offer (`PHOTO_MAX_SIDE`). Every read is a PAID OpenRouter call, so run it
 * by hand (from the repo root, with OPENROUTER_API_KEY in .env); it is not part of the check.
 *
 *   bun apps/server/scripts/eval-photo-reader.ts [--effort=low,high] [--only=10x10] [--budget=5]
 *
 * It reads `data/photo-eval/<width>x<height>-<name>.jpg` (git-ignored: photos of printed puzzles
 * are not ours to publish) with the right clues in the `.txt` of the same name: a line per row,
 * 0-3 or '.' per cell. `apps/web/scripts/photo-fixtures.ts` makes some and shrinks real photos.
 * A board passes with at most two wrong cells; an unreadable cell ('?') counts as wrong.
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  OpenRouterPhotoReader,
  type PhotoReadUsage,
} from "../src/adapters/vision/openrouter-photo-reader.ts";
import { loadConfig } from "../src/config.ts";

const DIR = "data/photo-eval";
const MAX_WRONG = 2;
const CONCURRENCY = 4;
const EFFORTS = ["none", "low", "high"] as const;
type Effort = (typeof EFFORTS)[number];

interface Board {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly rows: readonly string[];
}

interface Result {
  readonly board: Board;
  readonly effort: Effort;
  /** Wrong cells, or why there is no board to compare. */
  readonly wrong: number | string;
  readonly unreadable: number;
  readonly usage: PhotoReadUsage | null;
}

const flag = (name: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function loadBoards(only: string): Promise<Board[]> {
  if (!existsSync(DIR)) fail(`There is no ${DIR}.`);
  const boards: Board[] = [];
  for (const file of readdirSync(DIR).sort()) {
    const match = file.match(/^((\d+)x(\d+)-.+)\.jpg$/);
    if (match === null || !file.includes(only)) continue;
    const [, name, w, h] = match;
    const [width, height] = [Number(w), Number(h)];
    const answer = Bun.file(join(DIR, `${name}.txt`));
    if (!(await answer.exists())) fail(`${name}.txt, the right clues of ${file}, is missing.`);
    const rows = (await answer.text()).trim().split(/\s+/);
    if (rows.length !== height || rows.some((r) => r.length !== width || /[^0-3.]/.test(r))) {
      fail(`${name}.txt is not ${height} rows of ${width} cells (0-3 or '.').`);
    }
    boards.push({ name, width, height, rows });
  }
  return boards;
}

/** The value at `q` (0 to 1) of the sorted `values`. */
function quantile(values: readonly number[], q: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
}

const { photoImport } = loadConfig(process.env);
if (photoImport === null) fail("Set OPENROUTER_API_KEY in .env.");
const { apiKey, model } = photoImport;
const budget = Number(flag("budget") ?? 5);
const efforts = (flag("effort") ?? "low,high").split(",").map((name) => {
  const effort = EFFORTS.find((e) => e === name);
  return effort ?? fail(`--effort takes ${EFFORTS.join(", ")}.`);
});
const boards = await loadBoards(flag("only") ?? "");
if (boards.length === 0) fail(`No <width>x<height>-<name>.jpg in ${DIR}.`);

let spent = 0;

async function evaluate(board: Board, effort: Effort): Promise<Result> {
  let usage: PhotoReadUsage | null = null;
  const reader = new OpenRouterPhotoReader({
    apiKey,
    model,
    effort,
    onUsage: (u) => {
      usage = u;
      spent += u.cost ?? 0;
    },
  });
  const jpeg = await Bun.file(join(DIR, `${board.name}.jpg`)).bytes();
  const signal = new AbortController().signal;
  const read = await reader.read(jpeg, board.width, board.height, signal);
  const base = { board, effort, usage, unreadable: 0 };
  if (read.kind !== "read") return { ...base, wrong: read.kind };
  const { rows } = read;
  if (rows.length !== board.height || rows.some((r) => r.length !== board.width)) {
    const widths = [...new Set(rows.map((r) => r.length))].join("/");
    return { ...base, wrong: `size ${widths}x${rows.length}` };
  }
  const cells = rows.flat();
  const right = board.rows.join("");
  return {
    ...base,
    wrong: cells.filter((cell, i) => cell !== right[i]).length,
    unreadable: cells.filter((cell) => cell === "?").length,
  };
}

const todo = efforts.flatMap((effort) => boards.map((board) => ({ board, effort })));
const results: Result[] = [];
console.log(`${model}: ${boards.length} boards, effort ${efforts.join(" and ")}`);
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let next = todo.shift(); next !== undefined; next = todo.shift()) {
      if (spent >= budget) return;
      const r = await evaluate(next.board, next.effort);
      results.push(r);
      const u = r.usage;
      const took =
        u === null
          ? ""
          : `${(u.ms / 1000).toFixed(1)}s  ${u.outputTokens} out (${u.reasoningTokens} reasoning)  $${u.cost ?? "?"}  ${u.provider ?? "?"}`;
      const wrong =
        typeof r.wrong === "number" ? `${r.wrong} wrong (${r.unreadable} '?')` : r.wrong;
      console.log(`${r.effort.padEnd(5)} ${r.board.name.padEnd(24)} ${wrong.padEnd(20)} ${took}`);
    }
  }),
);
if (todo.length > 0) console.log(`\nStopped at the budget: ${todo.length} reads left out.`);

const passed = (r: Result) => typeof r.wrong === "number" && r.wrong <= MAX_WRONG;
for (const effort of efforts) {
  const mine = results.filter((r) => r.effort === effort);
  const share = (rs: readonly Result[]) => `${rs.filter(passed).length}/${rs.length}`;
  const seconds = mine.flatMap((r) => (r.usage === null ? [] : [r.usage.ms / 1000]));
  console.log(
    `\n${effort}: ${share(mine)} boards pass; p50 ${quantile(seconds, 0.5).toFixed(1)}s, p95 ${quantile(seconds, 0.95).toFixed(1)}s`,
  );
  const sides = [...new Set(boards.map((b) => Math.max(b.width, b.height)))].sort((a, b) => a - b);
  for (const side of sides) {
    const ofSide = mine.filter((r) => Math.max(r.board.width, r.board.height) === side);
    console.log(`  side ${side}: ${share(ofSide)}`);
  }
}
console.log(`\nSpent $${spent.toFixed(4)}`);
