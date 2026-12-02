import { describe, expect, test } from "bun:test";
import { BUILTIN_PUZZLES } from "./builtins.ts";
import { parsePuzzle } from "./format.ts";
import { verify } from "./verify.ts";

describe("built-in puzzles", () => {
  test("ids are unique and fit the server's id rule (1 to 64 characters)", () => {
    const ids = BUILTIN_PUZZLES.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.length).toBeWithin(1, 65);
  });

  test("each has exactly one solution", () => {
    for (const b of BUILTIN_PUZZLES) {
      const status = verify(parsePuzzle(b.wire), { maxNodes: 100_000 }).status;
      expect([b.id, status]).toEqual([b.id, "unique"]);
    }
  });
});
