# WT28 `photo-import` — implementation plan

A stack of three PRs: `feat/submission-levels` → `feat/photo-reader` → `feat/photo-editor`. PRD: FR-34 (new: a puzzle from a photo), FR-27 (publishing), FR-29 (levels), NFR-6 (privacy). DECISIONS: the WT28 entries.

## Goal

A player with a puzzle on paper gives its size and a photo instead of typing every clue. A vision model reads the numbers, the app checks and rates the board, and the player compares it with the photo before it can be published.

1. **Rating** (PR 1): core's `gradeLevel`; the worker stores the level of every new submission and the editor shows it.
2. **Reading** (PR 2):
   - `POST /api/puzzle-photos`, for confirmed accounts, off without `OPENROUTER_API_KEY`.
   - `OpenRouterPhotoReader`: one look at the photo gives the place of each digit and of the grid's corners.
   - `PhotoImportManager`: the limits, five looks at once, and `placeDigits`, which fits the grid to the digits and lets the readings vote on each cell.
   - `scripts/eval-photo-reader.ts` measures it on the photos in `data/photo-eval` (git-ignored).
3. **Editor** (PR 3):
   - `PhotoImport`: choose or take a photo, turn it, read it, cancel. The photo is redrawn smaller first, which drops its location data.
   - `PhotoReviewCard`: the photo beside the board, unclear cells marked, "It matches my photo" or "Discard". Nothing is saved or published before that.

Out of scope:
- finding the size or the turn of the page by itself
- grids over 400 cells
- keeping the photo with the puzzle

## Validated (this machine, Bun 1.3.13)

- `bun run check`: green, 1079 pass, 2 skip (with Garage running).
- `bun run test:e2e`: 250 passed. `bun run test:e2e:auth`: 5 of 5.
- The evaluation, 26 boards and $0.08: 19 of the 20 up to 400 cells pass (at most two wrong cells), all 5 photos of printed books among them, in 3 to 16 s; the twentieth (20×20 at a steep angle) is refused. None of the six at 24×24 and 30×30 pass, hence the limit.
- By hand, the real API, worker and model behind the built app: a book photo lying on its side is refused, turned in the app, refused as 12×10 with its true size named, read as 10×10 in 4 s with every clue right, confirmed, published as medium and opened from its link.
- Screenshots of the photo card and the review at 1440×1000 (light) and 390×844 (dark), checked by eye.
