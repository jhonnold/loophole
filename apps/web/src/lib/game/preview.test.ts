import { describe, expect, test } from "bun:test";
import { preview } from "./preview.ts";

describe("preview", () => {
  test("draws the dots, each digit in its cell, and the lines", () => {
    // 2×2: h edges 0-5, then v edges 6-11. The top-left edge and the left edge of row 1 are lines.
    const p = preview(2, 2, "3..0", "100000000100", false);
    expect(p.viewBox).toBe("-0.35 -0.35 2.7 2.7");
    expect(p.dots.match(/h0/g)).toHaveLength(9);
    expect(p.dots.startsWith("M0 0h0M1 0h0M2 0h0M0 1h0")).toBe(true);
    expect(p.lines).toBe("M0 0h1M0 1v1");
    expect(p.digits).toEqual({ x: "0.5 1.5", y: "0.71 1.71", text: "30" });
    expect(p.wash).toBe("");
  });

  test("a wide board keeps its own shape", () => {
    const p = preview(3, 1, "..2", null, false);
    expect(p.viewBox).toBe("-0.35 -0.35 3.7 1.7");
    expect(p.digits).toEqual({ x: "2.5", y: "0.71", text: "2" });
  });

  test("washes the inside only once solved", () => {
    const loop = "112211121121";
    expect(preview(2, 2, "....", loop, false).wash).toBe("");
    expect(preview(2, 2, "....", loop, true).wash).toBe(
      "M0 0h1v1h-1zM1 0h1v1h-1zM0 1h1v1h-1zM1 1h1v1h-1z",
    );
  });

  test("an unopened daily is dots alone", () => {
    const p = preview(5, 5, null, null, false);
    expect(p.digits).toBeNull();
    expect(p.lines).toBe("");
  });

  test("bigger boards get heavier strokes, and none over 30 shows digits", () => {
    const at = (n: number) => preview(n, n, "1".repeat(n * n), null, false);
    expect([at(10), at(15), at(16)].map((p) => p.dotWidth)).toEqual([0.13, 0.17, 0.2]);
    expect(at(30).digits?.text).toHaveLength(900);
    expect(at(31).digits).toBeNull();
  });
});
