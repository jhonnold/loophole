import { describe, expect, test } from "bun:test";
import { createPuzzle, gradeLevel, LEVELS, parsePuzzle, serializePuzzle } from "@loophole/core";
import { runTask } from "./run-task.ts";

describe("runTask", () => {
  test("generate is deterministic per seed and reports rising progress below 1", () => {
    const task = { kind: "generate", input: { width: 8, height: 6, seed: "run-task" } } as const;
    const seen: number[] = [];
    const a = runTask(task, (p) => seen.push(p));
    const b = runTask(task, () => {});
    expect(a).toEqual(b);
    if (a.kind !== "generate") throw new Error("expected generate output");
    expect(a.generated.puzzle).toMatchObject({ v: 1, width: 8, height: 6, seed: "run-task" });
    expect(a.generated.solution).toMatch(/^[12]+$/);
    expect(a.generated.steps.length).toBeGreaterThan(0);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.length).toBeLessThanOrEqual(90);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]);
    expect(seen.at(-1)).toBeLessThanOrEqual(0.9);
  });

  test("generate makes the puzzle at the level asked for, and hard without one (FR-7)", () => {
    const at = (level?: "easy" | "medium" | "hard") => {
      const out = runTask(
        { kind: "generate", input: { width: 6, height: 6, seed: "run-task-level", level } },
        () => {},
      );
      if (out.kind !== "generate") throw new Error("expected generate output");
      return out.generated;
    };
    expect(at("easy").puzzle.meta?.level).toBe("easy");
    expect(at("medium").puzzle.meta?.level).toBe("medium");
    // Hard is the default, and the generator leaves `meta.level` out for it.
    expect(at("hard").puzzle.meta?.level).toBeUndefined();
    expect(at()).toEqual(at("hard"));
  });

  test("a daily and a practice puzzle both play at their level (FR-22, FR-29)", () => {
    for (const level of LEVELS) {
      for (let i = 0; i < 10; i++) {
        const make = (day?: string) =>
          runTask(
            { kind: "generate", input: { width: 5, height: 5, seed: `daily-${i}`, level, day } },
            () => {},
          );
        const daily = make("2026-10-25");
        if (daily.kind !== "generate") throw new Error("expected generate output");
        expect(gradeLevel(parsePuzzle(daily.generated.puzzle))).toBe(level);
        expect(make()).toEqual(daily);
      }
    }
  });

  test("a daily that can't play at its level fails, so the stock tries the next seed", () => {
    const task = (day?: string) =>
      ({
        kind: "generate",
        input: { width: 1, height: 1, seed: "s", level: "easy", day },
      }) as const;
    expect(() => runTask(task("2026-10-25"), () => {})).toThrow(
      "the daily came out hard, not easy",
    );
    expect(runTask(task(), () => {}).kind).toBe("generate");
  });

  test("verify reports unique with the solution, and multiple", () => {
    const unique = serializePuzzle(createPuzzle(2, 2, [2, 2, 2, 2]));
    expect(runTask({ kind: "verify", input: { puzzle: unique } }, () => {})).toEqual({
      kind: "verify",
      verified: {
        status: "unique",
        solutions: ["112211121121"],
        steps: expect.arrayContaining([expect.objectContaining({ rule: expect.any(String) })]),
        level: "medium",
      },
    });
    const open = serializePuzzle(createPuzzle(2, 2));
    const out = runTask({ kind: "verify", input: { puzzle: open } }, () => {});
    expect(out.kind === "verify" && out.verified.status).toBe("multiple");
    expect(out.kind === "verify" && out.verified.steps).toEqual([]);
    expect(out.kind === "verify" && out.verified.level).toBeNull();
  });

  test("bad input throws the core's error", () => {
    expect(() =>
      runTask({ kind: "generate", input: { width: 0, height: 5, seed: "s" } }, () => {}),
    ).toThrow(RangeError);
  });
});
