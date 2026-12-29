import { describe, expect, test } from "bun:test";
import { createRng } from "@loophole/core";
import type { PhotoCell, PhotoPoint, PhotoReading } from "../ports.ts";
import { placeDigits } from "./photo-grid.ts";

const WIDTH = 10;
const HEIGHT = 8;
const ROWS = [
  "3.2..1.0.2",
  ".1..2...3.",
  "2..0..1..3",
  "..3..2..1.",
  "1....0.2.3",
  ".2.3....1.",
  "0..1..2..2",
  "3.2...1.3.",
];
const CLUES = ROWS.join("");

/** Where the grid point (`x`, `y`) is in a photo taken at an angle. */
function photographed({ x, y }: PhotoPoint): PhotoPoint {
  const depth = 1 + 0.03 * x + 0.02 * y;
  return { x: (0.1 + 0.09 * x + 0.004 * y) / depth, y: (0.12 + 0.005 * x + 0.1 * y) / depth };
}

/**
 * A reading of `ROWS` whose places are up to `noise` cells off. `corners` moves the four corners,
 * in cells, clockwise from the top left one.
 */
function reading(
  options: { seed?: string; noise?: number; corners?: [number, number][] } = {},
): PhotoReading {
  const rng = createRng(options.seed ?? "a");
  const off = () => (options.noise ?? 0) * (2 * rng.float() - 1);
  const corner = (i: number, x: number, y: number) => {
    const [dx, dy] = options.corners?.[i] ?? [0, 0];
    return photographed({ x: x + dx, y: y + dy });
  };
  return {
    upright: true,
    corners: [corner(0, 0, 0), corner(1, WIDTH, 0), corner(2, WIDTH, HEIGHT), corner(3, 0, HEIGHT)],
    digits: [...CLUES].flatMap((c, i) => {
      if (c === ".") return [];
      const x = (i % WIDTH) + 0.5 + off();
      const y = Math.floor(i / WIDTH) + 0.5 + off();
      return [{ clue: c as "0" | "1" | "2" | "3", ...photographed({ x, y }) }];
    }),
  };
}

/** `reading` with another clue for its digit number `index`. */
function misread(from: PhotoReading, index: number, clue: "0" | "?"): PhotoReading {
  return { ...from, digits: from.digits.map((d, i) => (i === index ? { ...d, clue } : d)) };
}

const placed = (cells: string) => ({ kind: "placed" as const, cells: [...cells] as PhotoCell[] });

describe("placeDigits", () => {
  test("finds each digit's cell in a photo taken at an angle, with places a bit off", async () => {
    const readings = ["a", "b", "c"].map((seed) => reading({ seed, noise: 0.25 }));
    expect(await placeDigits(readings, WIDTH, HEIGHT)).toEqual(placed(CLUES));
  });

  test("corners up to a cell off don't move the digits", async () => {
    const corners: [number, number][] = [
      [0.9, 0],
      [0, 0.9],
      [-0.8, -0.5],
      [0.3, -0.9],
    ];
    const readings = [reading({ corners }), reading({ corners: corners.toReversed() })];
    expect(await placeDigits(readings, WIDTH, HEIGHT)).toEqual(placed(CLUES));
  });

  test("most readings win a cell; without a majority it is unreadable", async () => {
    const good = reading();
    const wrong = misread(good, 0, "0");
    expect(await placeDigits([good, wrong, good], WIDTH, HEIGHT)).toEqual(placed(CLUES));
    expect(await placeDigits([good, wrong], WIDTH, HEIGHT)).toEqual(placed(`?${CLUES.slice(1)}`));
    const unread = misread(good, 0, "?");
    expect(await placeDigits([unread, unread, good], WIDTH, HEIGHT)).toEqual(
      placed(`?${CLUES.slice(1)}`),
    );
  });

  test("a reading whose digits are all over the place has no vote", async () => {
    const rng = createRng("nonsense");
    const nonsense = {
      ...reading(),
      digits: Array.from({ length: 60 }, () => ({
        clue: "1" as const,
        x: rng.float(),
        y: rng.float(),
      })),
    };
    const good = reading();
    const readings = [nonsense, good, nonsense, good, nonsense];
    expect(await placeDigits(readings, WIDTH, HEIGHT)).toEqual(placed(CLUES));
    expect(await placeDigits([nonsense, good, nonsense], WIDTH, HEIGHT)).toEqual({
      kind: "no-fit",
    });
  });

  test("a grid larger than the given size doesn't fit it", async () => {
    const readings = [reading(), reading()];
    expect(await placeDigits(readings, WIDTH - 1, HEIGHT)).toEqual({ kind: "no-fit" });
    expect(await placeDigits(readings, WIDTH, HEIGHT - 1)).toEqual({ kind: "no-fit" });
  });

  test("a smaller grid is named by its corners", async () => {
    const readings = [reading(), reading()];
    const smaller = { kind: "smaller" as const, width: WIDTH, height: HEIGHT };
    expect(await placeDigits(readings, WIDTH + 1, HEIGHT)).toEqual(smaller);
    expect(await placeDigits(readings, WIDTH, HEIGHT + 2)).toEqual(smaller);
    expect(await placeDigits(readings, WIDTH + 2, HEIGHT + 1)).toEqual(smaller);
  });

  test("readings without digits fit nothing", async () => {
    const empty = { ...reading(), digits: [] };
    expect(await placeDigits([empty, empty], WIDTH, HEIGHT)).toEqual({ kind: "no-fit" });
  });
});
