import { expect, test } from "bun:test";
import { analyzeBoard, bruteForceSolutions, EdgeState, hasViolations } from "@loophole/core";
import { EXAMPLE } from "./example.ts";

test("the example has one solution, and every step is part of it", () => {
  const { puzzle } = EXAMPLE[0];
  const solutions = bruteForceSolutions(puzzle, 2 ** 24);
  expect(solutions).toHaveLength(1);
  const [solution] = solutions;
  for (const { edges, marks } of EXAMPLE) {
    for (const [e, state] of marks.ghosts) {
      expect(edges[e]).toBe(EdgeState.Unknown);
      expect(solution[e]).toBe(state);
    }
    expect(hasViolations(analyzeBoard(puzzle, edges).violations)).toBe(false);
  }
  // Nothing is left open at the end.
  expect([...(EXAMPLE.at(-1)?.edges ?? [])]).toEqual([...solution]);
});
