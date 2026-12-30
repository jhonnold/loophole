import { describe, expect, test } from "bun:test";
import {
  CellShade,
  cellIndex,
  createGrid,
  EdgeState,
  hEdgeIndex,
  NO_CLUE,
  vEdgeIndex,
} from "@loophole/core";
import fc from "fast-check";
import {
  boardCommand,
  cellBeside,
  type Direction,
  edgeBeside,
  edgeLabel,
  type KeyInput,
  moveCell,
  moveCursor,
  screenCommand,
  shadeLabel,
} from "./keyboard.ts";

const grid = createGrid(3, 2);
const DIRECTIONS: Direction[] = ["up", "down", "left", "right"];

describe("moveCursor", () => {
  test("left and right move along the row", () => {
    expect(moveCursor(grid, hEdgeIndex(grid, 1, 0), "right")).toBe(hEdgeIndex(grid, 1, 1));
    expect(moveCursor(grid, vEdgeIndex(grid, 0, 3), "left")).toBe(vEdgeIndex(grid, 0, 2));
  });

  test("down alternates between horizontal and vertical edges in one column", () => {
    let e = hEdgeIndex(grid, 0, 1);
    const seen = [e];
    for (let i = 0; i < 4; i++) {
      e = moveCursor(grid, e, "down");
      seen.push(e);
    }
    expect(seen).toEqual([
      hEdgeIndex(grid, 0, 1),
      vEdgeIndex(grid, 0, 1),
      hEdgeIndex(grid, 1, 1),
      vEdgeIndex(grid, 1, 1),
      hEdgeIndex(grid, 2, 1),
    ]);
  });

  test("the rightmost vertical edge steps to the last horizontal edge", () => {
    expect(moveCursor(grid, vEdgeIndex(grid, 0, 3), "down")).toBe(hEdgeIndex(grid, 1, 2));
    expect(moveCursor(grid, vEdgeIndex(grid, 0, 3), "up")).toBe(hEdgeIndex(grid, 0, 2));
  });

  test("stops at the sides", () => {
    expect(moveCursor(grid, hEdgeIndex(grid, 0, 0), "up")).toBe(hEdgeIndex(grid, 0, 0));
    expect(moveCursor(grid, hEdgeIndex(grid, 0, 0), "left")).toBe(hEdgeIndex(grid, 0, 0));
    expect(moveCursor(grid, hEdgeIndex(grid, 2, 2), "down")).toBe(hEdgeIndex(grid, 2, 2));
    expect(moveCursor(grid, vEdgeIndex(grid, 1, 3), "right")).toBe(vEdgeIndex(grid, 1, 3));
  });

  test("reaches every edge from the first one", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 12 }), (w, h) => {
        const g = createGrid(w, h);
        const seen = new Set([0]);
        const queue = [0];
        while (queue.length > 0) {
          const e = queue.pop() as number;
          for (const d of DIRECTIONS) {
            const next = moveCursor(g, e, d);
            expect(next >= 0 && next < g.edgeCount).toBe(true);
            if (!seen.has(next)) {
              seen.add(next);
              queue.push(next);
            }
          }
        }
        expect(seen.size).toBe(g.edgeCount);
      }),
      { numRuns: 30 },
    );
  });
});

describe("moveCell", () => {
  test("moves one cell and stops at the sides", () => {
    expect(moveCell(grid, 0, "right")).toBe(1);
    expect(moveCell(grid, 0, "down")).toBe(3);
    expect(moveCell(grid, 0, "up")).toBe(0);
    expect(moveCell(grid, 0, "left")).toBe(0);
    expect(moveCell(grid, 5, "right")).toBe(5);
    expect(moveCell(grid, 5, "down")).toBe(5);
    expect(moveCell(grid, 5, "up")).toBe(2);
  });
});

describe("handing the cursor over between edges and cells", () => {
  test("an edge gives the cell below or right of it, or the one cell on the border", () => {
    expect(cellBeside(grid, hEdgeIndex(grid, 1, 2), 0)).toBe(cellIndex(grid, 1, 2));
    expect(cellBeside(grid, vEdgeIndex(grid, 1, 1), 0)).toBe(cellIndex(grid, 1, 1));
    expect(cellBeside(grid, hEdgeIndex(grid, 2, 1), 0)).toBe(cellIndex(grid, 1, 1));
    expect(cellBeside(grid, vEdgeIndex(grid, 0, 3), 0)).toBe(cellIndex(grid, 0, 2));
  });

  test("a cell already beside the edge stays, and so does a side of the cell", () => {
    const above = cellIndex(grid, 0, 2);
    const between = hEdgeIndex(grid, 1, 2);
    expect(cellBeside(grid, between, above)).toBe(above);
    expect(edgeBeside(grid, above, between)).toBe(between);
  });

  test("a cell the edge is not a side of gives its top side", () => {
    expect(edgeBeside(grid, cellIndex(grid, 1, 2), hEdgeIndex(grid, 0, 0))).toBe(
      hEdgeIndex(grid, 1, 2),
    );
  });

  test("the cell is always beside the edge, and going back without moving returns the edge", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 12 }),
        fc.nat(),
        fc.nat(),
        (w, h, e, c) => {
          const g = createGrid(w, h);
          const edge = e % g.edgeCount;
          const cell = cellBeside(g, edge, c % g.cellCount);
          expect(cell >= 0 && cell < g.cellCount).toBe(true);
          expect([...g.cellEdges.slice(cell * 4, cell * 4 + 4)]).toContain(edge);
          expect(edgeBeside(g, cell, edge)).toBe(edge);
        },
      ),
    );
  });
});

describe("boardCommand", () => {
  test("maps the Desktop artboard keys", () => {
    expect(boardCommand("ArrowLeft")).toEqual({ type: "move", direction: "left" });
    expect(boardCommand(" ")).toEqual({ type: "cycle" });
    expect(boardCommand("Enter")).toEqual({ type: "cycle" });
    expect(boardCommand("x")).toEqual({ type: "cross" });
    expect(boardCommand("Backspace")).toEqual({ type: "erase" });
    expect(boardCommand("q")).toBeNull();
  });
});

describe("screenCommand", () => {
  const key = (k: string, mods: Partial<KeyInput> = {}): KeyInput => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...mods,
  });

  test("maps Z, Y and P with and without modifiers", () => {
    expect(screenCommand(key("z"))).toEqual({ type: "undo" });
    expect(screenCommand(key("Y"))).toEqual({ type: "redo" });
    expect(screenCommand(key("p"))).toEqual({ type: "pause" });
    expect(screenCommand(key("z", { ctrlKey: true }))).toEqual({ type: "undo" });
    expect(screenCommand(key("z", { metaKey: true, shiftKey: true }))).toEqual({ type: "redo" });
    expect(screenCommand(key("y", { ctrlKey: true }))).toEqual({ type: "redo" });
  });

  test("maps S to shade mode", () => {
    expect(screenCommand(key("s"))).toEqual({ type: "shade" });
    expect(screenCommand(key("S", { shiftKey: true }))).toEqual({ type: "shade" });
    expect(screenCommand(key("s", { ctrlKey: true }))).toBeNull();
  });

  test("maps C to a check, leaving Ctrl/⌘+C to copy", () => {
    expect(screenCommand(key("c"))).toEqual({ type: "check" });
    expect(screenCommand(key("C", { shiftKey: true }))).toEqual({ type: "check" });
    expect(screenCommand(key("c", { ctrlKey: true }))).toBeNull();
    expect(screenCommand(key("c", { metaKey: true }))).toBeNull();
  });

  test("maps H to a hint and Escape to closing it", () => {
    expect(screenCommand(key("h"))).toEqual({ type: "hint" });
    expect(screenCommand(key("H", { shiftKey: true }))).toEqual({ type: "hint" });
    expect(screenCommand(key("Escape"))).toEqual({ type: "close" });
    expect(screenCommand(key("h", { ctrlKey: true }))).toBeNull();
  });

  test("ignores other keys and Alt combinations", () => {
    expect(screenCommand(key("p", { ctrlKey: true }))).toBeNull();
    expect(screenCommand(key("z", { altKey: true }))).toBeNull();
    expect(screenCommand(key("a"))).toBeNull();
  });
});

describe("edgeLabel", () => {
  test("names edges by 1-based dot rows and columns", () => {
    const g = createGrid(10, 10);
    expect(edgeLabel(g, hEdgeIndex(g, 7, 3), EdgeState.Unknown)).toBe(
      "Row 8 · between columns 4 and 5 · empty",
    );
    expect(edgeLabel(g, vEdgeIndex(g, 1, 3), EdgeState.Cross)).toBe(
      "Column 4 · between rows 2 and 3 · cross",
    );
  });
});

describe("shadeLabel", () => {
  test("names the cell, its clue if it has one, and its shade", () => {
    const cell = cellIndex(grid, 1, 2);
    expect(shadeLabel(grid, cell, 2, CellShade.Inside)).toBe("Row 2 · column 3 · clue 2 · inside");
    expect(shadeLabel(grid, cell, 0, CellShade.Outside)).toBe(
      "Row 2 · column 3 · clue 0 · outside",
    );
    expect(shadeLabel(grid, cell, NO_CLUE, CellShade.None)).toBe("Row 2 · column 3 · not shaded");
  });
});
