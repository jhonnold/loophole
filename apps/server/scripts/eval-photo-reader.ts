/**
 * Measures how well puzzle photos are read, to choose the model and the largest grid to offer
 * (`PHOTO_MAX_CELLS`). Each photo goes through `PhotoImportManager` as in the app, and every read is
 * a PAID OpenRouter call, so run it by hand (from the repo root, with OPENROUTER_API_KEY in .env);
 * it is not part of the check.
 *
 *   bun apps/server/scripts/eval-photo-reader.ts [--only=10x10] [--budget=5]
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
import { PhotoImportManager } from "../src/managers/photo-import-manager.ts";

const DIR = "data/photo-eval";
const MAX_WRONG = 2;
/** As many photos at once as the app reads. */
const CONCURRENCY = 4;

interface Board {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly clues: string;
}

interface Result {
  readonly board: Board;
  /** Wrong cells, or the error the player would see. */
  readonly wrong: number | string;
  readonly unreadable: number;
  readonly seconds: number;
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
    boards.push({ name, width, height, clues: rows.join("") });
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
const boards = await loadBoards(flag("only") ?? "");
if (boards.length === 0) fail(`No <width>x<height>-<name>.jpg in ${DIR}.`);

const reads: PhotoReadUsage[] = [];
const spent = () => reads.reduce((sum, u) => sum + (u.cost ?? 0), 0);
const manager = new PhotoImportManager({
  reader: new OpenRouterPhotoReader({
    apiKey,
    model,
    onUsage: (u) => {
      if (u.cost === null) fail("OpenRouter gave no cost for a read, so the budget can't be kept.");
      reads.push(u);
    },
  }),
  limiter: { hit: () => ({ allowed: true }), peek: () => ({ allowed: true }) },
  dailyLimit: Number.POSITIVE_INFINITY,
});

async function evaluate(board: Board): Promise<Result> {
  const { name, width, height, clues } = board;
  const jpeg = await Bun.file(join(DIR, `${name}.jpg`)).bytes();
  const start = performance.now();
  const outcome = await manager
    .read(name, jpeg, width, height, new AbortController().signal)
    .catch((err: Error) => err);
  const seconds = (performance.now() - start) / 1000;
  if (outcome instanceof Error) return { board, wrong: outcome.name, unreadable: 0, seconds };
  const unreadable = new Set(outcome.unreadable);
  const wrong = [...clues].filter((c, i) => unreadable.has(i) || outcome.clues[i] !== c).length;
  return { board, wrong, unreadable: unreadable.size, seconds };
}

console.log(`${model}: ${boards.length} boards`);
const todo = [...boards];
const results: Result[] = [];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (spent() < budget) {
      const board = todo.shift();
      if (board === undefined) return;
      const r = await evaluate(board);
      results.push(r);
      const wrong =
        typeof r.wrong === "number" ? `${r.wrong} wrong (${r.unreadable} '?')` : r.wrong;
      console.log(`${board.name.padEnd(28)} ${wrong.padEnd(20)} ${r.seconds.toFixed(1)}s`);
    }
  }),
);
if (todo.length > 0) console.log(`\nStopped at the budget: ${todo.length} boards left out.`);

const share = (rs: readonly Result[]) => {
  const passed = rs.filter((r) => typeof r.wrong === "number" && r.wrong <= MAX_WRONG);
  return `${passed.length}/${rs.length}`;
};
const seconds = results.map((r) => r.seconds);
console.log(
  `\n${share(results)} boards pass; p50 ${quantile(seconds, 0.5).toFixed(1)}s, p95 ${quantile(seconds, 0.95).toFixed(1)}s`,
);
const sideOf = (board: Board) => Math.max(board.width, board.height);
for (const side of [...new Set(boards.map(sideOf))].sort((a, b) => a - b)) {
  console.log(`  side ${side}: ${share(results.filter((r) => sideOf(r.board) === side))}`);
}
console.log(
  `\n${reads.length} reads, $${spent().toFixed(4)}, $${(spent() / Math.max(1, results.length)).toFixed(4)} a photo`,
);
