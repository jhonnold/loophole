# WT30 `shade-mode-keys` — implementation plan

Branch `feat/shade-mode-keys`, on main after the public launch spec. The first half of phase 1 in `29-public-launch.md` (Shade-mode keys); the new dailies get their own plan. PRD: NFR-5 (keyboard play), no change to its text. DECISIONS: the WT30 entry.

## Goal

With shading on, no board key changes an edge. `BoardView` is the one input surface over the SVG and the canvas board, so one change covers both. Nothing changes in core, the server or the save format.

| Key, shading on | Does |
|---|---|
| Arrows | move a square cursor from cell to cell, stopping at the sides |
| Space, Enter | none → inside → outside → none, as a tap does |
| Backspace, Delete | clear the shade |
| X | nothing |
| + / − | zoom around the cell cursor |

1. **`lib/game/keyboard.ts`**: `moveCell` moves here from the editor's module, which now imports it. New: `shadeLabel`, and `cellBeside` and `edgeBeside`, which hand the cursor over when S changes the mode.
2. **`BoardView.svelte`**: a cell cursor beside the edge cursor. The label, the ring, panning into view, zooming and the board's accessible name follow the mode. The ring is never under 20px, so it shows on a board zoomed far out.
3. **`PlayScreen.svelte`**: the keyboard card's words follow the mode. The rows stay the same, because the side column's height can change the board's fit.
4. **Tests**:
   - Unit tests for the three new functions, with a property test that S twice returns the same edge.
   - `shade.e2e.ts`: the keys on `small-7` (SVG) and `giant-100` (canvas, checked in the saved progress), the cursor staying in view, a click bringing the cursor along, `+` zooming around it, S ending a press or drag still held, and the board keeping its size.
   - The older S test now waits until the board takes keys. It had failed now and then because it pressed S before the saved board loaded (`27-settings.md`).
   - An a11y screen for play with shading on.

Out of scope: the Line, Cross and Shade pens (phase 7).

## Validated

- `bun run check` passes.
- `bun run test:e2e`: 262 of 262. `shade.e2e.ts` with `--repeat-each 5`: 35 of 35.
- Screenshots checked by eye at 1280×800: the cursor on plain, inside and outside cells, on SVG and canvas boards, and on `giant-100` zoomed all the way out. Both themes were covered between them.
