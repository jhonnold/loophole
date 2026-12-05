# WT27 `settings` — implementation plan

Branch `feat/settings`, on main after WT26c. Builds the design kit's Settings artboard (`Settings.dc.html`), except its Reminders section (the streak email), which is left for later. PRD: FR-33 (new: player settings), FR-15 (error highlighting), FR-16 (theme). DECISIONS: the three WT27 entries.

## Goal

1. **Settings module**: `lib/settings.ts` holds `PlaySettings { crossClues, crossDots, mistakes: "live" | "ask" }`. The defaults are both crosses on and mistakes `"live"`. `readSettings` and `saveSettings` keep one JSON value under `loophole:settings`, following `theme.ts`. A bad or missing field takes its default, and blocked storage never throws. The theme keeps `loophole:theme`.
2. **Automatic crosses**: `lib/game/assists.ts`, `autoCrosses(puzzle, edgesAfter, changes, options)`. Only edges the move sets to a line trigger it.
   - A dot of such an edge that now has two lines gets its empty edges crossed.
   - A clue beside such an edge that now has all its lines gets its empty sides crossed.
   - It never changes the move's own edges or existing marks. A 0 is never crossed.
   - One pass is enough, and a property test pins that.
3. **Play screen**:
   - `edit()` adds the crosses to the move, so undo, drags and applied hints carry them.
   - In "ask" mode, a `shown` analysis with empty violations goes to `BoardView` and the error card, until Check. Check lasts while the `Board` is unchanged.
   - Check with nothing broken says "Nothing breaks the rules so far."
   - Solve detection and the clue count use the real analysis.
   - Nothing marks an attempt as assisted.
4. **Tray and keys**:
   - `ToolBar` has an optional Check button after Hint. The phone tray grows to as many columns as buttons; on desktop the 2-column grid gets a third row.
   - `screenCommand` maps C to `check`; Ctrl/⌘+C stays copy. The keyboard legend lists C in "ask" mode.
5. **Settings page and entry points**:
   - `/settings` has a back link (Account for a logged-in player, Today for a guest) and two cards:
     - Theme, with `ThemeSwitch` restyled as the artboard's full-width segmented control.
     - While you play, with two `role="switch"` toggles, the Show mistakes control and the artboard's notes.
   - The site header loses the theme switch.
   - The account page links to Settings, and so does the Log in page for guests. A gear beside "Log in" was tried first and dropped: it wrapped the phone header to two rows (DECISIONS).
6. **Tests**:
   - Unit tests for `settings.ts`, `assists.ts` and the C key.
   - `settings.e2e.ts`: persistence, the guest link from Log in, clue and dot crosses with undo, both off, Check in "ask" mode (button, C, hidden again after an edit), the clean-check message, and the same on a canvas board (`giant-100`, shu pixels around the dot before and after Check).
   - The blocked-storage test also opens `/settings`.
   - An a11y screen for `/settings`.
   - The theme tests moved to `/settings`.
   - `playSettings(page, NO_CROSSES)` in `tests/board.ts` for tests that tap edges for other reasons: the FR-15 dot test, desktop keys, one zoom error test.
   - `nav.e2e.ts`'s Account heading match made exact. It raced with "Delete account" once the session loaded.
7. **Docs**: PRD FR-33, DECISIONS, the README status, the web CLAUDE.md.

Out of scope:
- the Reminders section and anything on the server (settings are per browser)
- a settings link from the play screen

## Validated (this machine, Bun 1.3.13)

- `bun run check`: lint (one existing warning, the print sheet's `!important`), typecheck, API check and 1031 unit tests.
- `bun run test:e2e`:
  - The first full run had 6 failures, all from this change and all fixed: the header theme tests, and taps that met an automatic cross.
  - The second run had 231 passed and 1 failed. The failure was a race in `nav.e2e.ts`: "Account" also matched "Delete account" once the session loaded. Fixed with an exact match.
  - Last, with the Log in link in place of the gear: 466 of 466 over two passes (`--repeat-each 2`).
  - `shade.e2e.ts`'s S-key test failed once in each of two earlier full runs, while other jobs loaded the host. It passed 15 of 15 on its own, 4 of 4 in the final passes, and 2 of 2 on main.
    - The test presses S as soon as the board shows, which can be before the saved board has loaded and the screen takes keys.
    - This change doesn't touch that path, so the test was left alone.
- `test:e2e:stories` passed 6 of 6 and `test:e2e:auth` 5 of 5, against the local Garage and Mailpit.
- Header height with the session answering after 1.5s: 58px (one row) while loading and after, for a guest and a logged-in player, at 360 and 390.
- Screenshots checked by eye in both themes at 360×560 and 1280×900:
  - `/settings`
  - the play tray with Check: six buttons at 360 with no sideways scroll
  - on desktop, the button grid in three rows, with C in the legend
