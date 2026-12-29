/**
 * Pictures for `apps/server/scripts/eval-photo-reader.ts`, written to the git-ignored
 * `data/photo-eval`: generated puzzles drawn as a printed page and photographed badly (tilt,
 * perspective, blur, uneven light), each with its clues in a `.txt`; and every photo in
 * `data/photo-eval/originals`, shrunk to the size the app sends. Run from the repo root (it needs
 * Playwright's Chromium):
 *
 *   bun apps/web/scripts/photo-fixtures.ts
 */
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { generate, serializePuzzle } from "@loophole/core";
import { chromium, type Page } from "@playwright/test";

const DIR = "data/photo-eval";
const ORIGINALS = join(DIR, "originals");
/** The most the app sends: pixels along the longer edge, and in all. */
const MAX_EDGE = 2576;
const MAX_PIXELS = 3_700_000;

const SIZES = [
  [7, 7],
  [10, 10],
  [12, 8],
  [15, 15],
  [20, 20],
  [24, 24],
  [30, 30],
] as const;

/** Ways a photo can be taken. */
const SHOTS = {
  flat: { transform: "none", blur: 0, shade: 0.05 },
  tilted: { transform: "rotate(4deg)", blur: 0.6, shade: 0.35 },
  angled: {
    transform: "perspective(2200px) rotateX(18deg) rotateY(-12deg) rotate(-3deg)",
    blur: 0.9,
    shade: 0.45,
  },
} as const;

function pageHtml(width: number, height: number, clues: string, shot: keyof typeof SHOTS): string {
  const { transform, blur, shade } = SHOTS[shot];
  const cell = Math.floor(1100 / Math.max(width, height));
  const dots: string[] = [];
  for (let y = 0; y <= height; y++) {
    for (let x = 0; x <= width; x++) {
      dots.push(`<circle cx="${x * cell}" cy="${y * cell}" r="${Math.max(2, cell * 0.05)}"/>`);
    }
  }
  const digits = [...clues].flatMap((clue, i) => {
    if (clue === ".") return [];
    const x = ((i % width) + 0.5) * cell;
    const y = (Math.floor(i / width) + 0.5) * cell;
    return [`<text x="${x}" y="${y}" font-size="${cell * 0.62}">${clue}</text>`];
  });
  return `<!doctype html><style>
    body { margin: 0; width: 1500px; height: 1500px; background: #6b5a48; display: grid; place-items: center; overflow: hidden; }
    .paper { background: #f4efe4; padding: 90px; transform: ${transform}; filter: blur(${blur}px); }
    svg { overflow: visible; display: block; font-family: serif; text-anchor: middle; dominant-baseline: central; fill: #1c1a18; }
    .light { position: fixed; inset: 0; background: linear-gradient(120deg, transparent 30%, rgb(0 0 0 / ${shade})); }
  </style>
  <div class="paper"><svg width="${width * cell}" height="${height * cell}">${dots.join("")}${digits.join("")}</svg></div>
  <div class="light"></div>`;
}

/** `bytes`, any image Chromium can open, turned upright, shrunk and saved as a JPEG. */
async function shrink(page: Page, bytes: Uint8Array): Promise<Uint8Array> {
  const base64 = await page.evaluate(
    async ({ source, maxEdge, maxPixels }) => {
      const bitmap = await createImageBitmap(await (await fetch(source)).blob());
      const { width, height } = bitmap;
      const scale = Math.min(
        1,
        maxEdge / Math.max(width, height),
        Math.sqrt(maxPixels / (width * height)),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
    },
    {
      source: `data:application/octet-stream;base64,${Buffer.from(bytes).toString("base64")}`,
      maxEdge: MAX_EDGE,
      maxPixels: MAX_PIXELS,
    },
  );
  return Buffer.from(base64, "base64");
}

mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1500 } });
for (const [width, height] of SIZES) {
  for (const shot of Object.keys(SHOTS) as (keyof typeof SHOTS)[]) {
    const name = `${width}x${height}-made-${shot}`;
    const { puzzle } = generate({ width, height, seed: name, level: "medium" });
    const { clues } = serializePuzzle(puzzle);
    await page.setContent(pageHtml(width, height, clues, shot));
    await page.screenshot({ path: join(DIR, `${name}.jpg`), type: "jpeg", quality: 80 });
    const rows = Array.from({ length: height }, (_, y) => clues.slice(y * width, (y + 1) * width));
    await Bun.write(join(DIR, `${name}.txt`), `${rows.join("\n")}\n`);
    console.log(name);
  }
}
if (existsSync(ORIGINALS)) {
  await page.goto("about:blank");
  for (const file of readdirSync(ORIGINALS).sort()) {
    const name = basename(file, extname(file));
    const jpeg = await shrink(page, await Bun.file(join(ORIGINALS, file)).bytes());
    await Bun.write(join(DIR, `${name}.jpg`), jpeg);
    console.log(`${name}: ${Math.round(jpeg.length / 1024)} KB`);
  }
}
await browser.close();
