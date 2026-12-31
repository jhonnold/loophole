# Loophole design kit

UI design for the Loophole web app (see [`PRD.md`](../PRD.md)). The look is a Japanese pencil-puzzle book: warm paper, sumi ink, round dots, rounded display type. The inspiration is Nikoli's スリザーリンク pocket books.

## Viewing

Open [`index.html`](index.html) for a gallery of every screen, or open any `*.dc.html` file on its own. Opened alone, `Play.dc.html` is fully playable.

If your browser blocks pages under `file://`, serve the folder:

```sh
python3 -m http.server -d docs/design
```

The artboards came from a Claude design canvas. Their format is `<x-dc>` markup with a `class Component` script. [`support.js`](support.js) is a small stand-in runtime so they render in a normal browser. It only covers what these files use and is not meant for the app itself.

## Screens

Sizes are the artboards' sizes on the canvas. Phone pages taller than 664 scroll; the desktop boards are fluid and shown at 1440 wide.

| File | Size | Shows | PRD |
|---|---|---|---|
| `Main.dc.html` | 1280×1900 | Style sheet: logo, colours, type, board anatomy (shades included), pieces | §13, NFR-5 |
| `Home.dc.html` | 390×1960 | The first Home, replaced by Home v2 (below): today's daily puzzles as book covers, streak, Continue, Practice, the built-in library | FR-21, FR-22, FR-24 |
| `Play.dc.html` | 390×664 | Playable 7×7 practice: tap to cycle edges, undo/redo, Shade, Hint, clear, pause, timer, errors, solve detection, print | FR-12–17 |
| `Hint.dc.html` | 390×664 | Hint card with steps, apply or draw it yourself; the rule pattern at 72px | FR-12 |
| `Solved.dc.html` | 390×1060 | Ranked daily solved: stamp, time, rank, best, leaderboard for the area bucket | FR-23, FR-24 |
| `Night.dc.html` | 390×664 | Dark theme, zoomed 10×10 filling the spare height, overview map and two rule errors | FR-13, FR-15, FR-16 |
| `Small.dc.html` | 360×560 | Smallest supported phone: 7×7 at 44px cells, shorter tip | NFR-2, FR-13 |
| `Ranked.dc.html` | 390×664 | Ranked start: one try, the clock runs from Start | FR-17, FR-23, FR-25 |
| `Techniques.dc.html` | 390×1440 | Techniques: every rule by level, a step at a time | FR-31 |
| `Account.dc.html` | 390×1220 | Account: name on leaderboards, your puzzles, delete the account | FR-23, FR-27, NFR-6 |
| `Login.dc.html` | 390×844 | Log in; sign up and reset use the same form | FR-18, FR-20 |
| `Desktop.dc.html` | fluid, 1440×980 shown | Desktop practice play: keyboard cursor and shortcuts, copy link, report | NFR-5, FR-28 |
| `Editor.dc.html` | fluid, 1440×900 shown | Puzzle editor; the verifier reports `multiple` with both answers | FR-26, FR-27 |
| `HomeDesktop.dc.html` | fluid, 1440×1260 shown | The first Home on a desktop, replaced by Home v2 | FR-22, FR-24 |
| `Leaderboards.dc.html` | fluid, 1440×900 shown | Ranks: leaderboards by size, today or all time | FR-23 |

The last row of the canvas, "Home v2 & Puzzles", is built (WT26c): Home v2 replaces `Home` and `HomeDesktop`, which stay for reference, and the puzzle library is FR-32. Where the app departs from these boards: the library also lists generated puzzles (a third source), its desktop filters are selects rather than chips, a guest has no status filter, and the header keeps the theme switch, on a second row on phones.

| File | Size | Shows | PRD |
|---|---|---|---|
| `HomeV2.dc.html` | 390×1430 | Home v2, logged in: streak line, daily covers, resume, Continue with ×, New puzzle, Browse puzzles, Techniques | FR-21, FR-22, FR-24 |
| `HomeV2Guest.dc.html` | 390×1310 | Home v2 for a guest: sign-up and "New to Slitherlink?" cards, no Continue | FR-22, FR-31 |
| `InProgress.dc.html` | 390×844 | Every puzzle in progress, newest first, each with × | FR-21 |
| `HomeV2Desktop.dc.html` | fluid, 1440×900 shown | Home v2 on a desktop, two columns | FR-21, FR-22, FR-24 |
| `Puzzles.dc.html` | 390×1200 | Puzzles: browse by size, level, source and status | FR-32 |
| `PuzzlesDesktop.dc.html` | fluid, 1440×900 shown | Puzzles on a desktop, filters beside the results | FR-32 |

The row "Layout, part one" is phase 3 of the public launch ([`34-layout-one.md`](../plans/34-layout-one.md)). It replaces Home v2, All in progress, Puzzles and Leaderboards, which stay for reference. The boards are drawn in the light theme only.

| File | Size | Shows | PRD |
|---|---|---|---|
| `PhoneToday.dc.html` | 390×820 | Today: the book of dailies, one page a day, the week's tabs, streak, Still on your desk | FR-21, FR-22, FR-24 |
| `PhoneGuest.dc.html` | 390×832 | Today for a guest: the rules in one line, a way into Learn, sign-up | FR-22, FR-31 |
| `PhonePuzzles.dc.html` | 390×952 | Puzzles: tags, drawn previews, level tabs, the blank square | FR-21, FR-29, FR-32 |
| `PhoneStandings.dc.html` | 390×610 | Standings: a tab per size, today or all time | FR-23 |
| `WideToday.dc.html` | fluid, 1440×1040 shown | Today on a desktop: the 5×5 on the left page, the 10×10 on the right | FR-22, FR-24 |
| `WidePuzzles.dc.html` | fluid, 1440×752 shown | Puzzles on a desktop, two pages at a time | FR-32 |
| `WideStandings.dc.html` | fluid, 1440×660 shown | Standings on a desktop, both sizes side by side | FR-23 |

All puzzles shown are real and have exactly one solution. The editor's example is a real puzzle with one clue removed, which leaves two solutions.

## Colour

Colours that must be told apart also differ in lightness or shape, not just hue.

| Role | Paper (light) | Night (dark) |
|---|---|---|
| Ground | Washi `#F4EFE3` | Yoru `#111827` |
| Puzzle sheet | `#FFFDF8` | `#1A2438` |
| Lines, clues, dots | Sumi `#1E1C19` | Gofun `#ECE4D3` |
| Secondary text | Usuzumi `#5B554B` | Mist `#A7AFBF` |
| Crosses (×) | Pencil `#8C8476` | `#6F7A8F` |
| Dividers | Hairline `#DDD3C0` | `#2C3850` |
| Errors, seals, the logo's closing stroke | Shu 朱 `#C23B22` | `#F2785E` |
| Hints, keyboard focus | Ai 藍 `#2E4C8A` | `#8FB1F0` |
| Solved inside wash | `#F8E1E6` | — |
| A book's closed tabs | `#E8DFC4` | `#2C3850` |
| The band across an unopened daily, its text `#FFFDF8` in both themes | `#23355E` | `#2E4C8A` |
| Hint and shade: inside the loop | Kohaku (ochre) `rgb(201 138 30 / 0.3)` | `rgb(232 176 82 / 0.26)` |
| Hint and shade: outside the loop (hatched, `rgb(30 28 25 / 0.35)` / `rgb(236 228 211 / 0.35)`) | Nezumi (slate) `rgb(92 104 122 / 0.2)` | `rgb(167 175 191 / 0.16)` |
| Hint: sides known only relative to each other (the second hatched the other way) | Ai `rgb(46 76 138 / 0.16)` | `rgb(143 177 240 / 0.2)` |
| Hint: the marks a side chain runs along | Ai `rgb(46 76 138 / 0.3)` | `rgb(143 177 240 / 0.34)` |

Covers get a pale tint by size: Sakura `#F2C4CE` (up to 7, the daily 5×5), Kinari `#E8DFC4` (up to 15, the daily 10×10), Sora `#C8DAE6` (up to 20), Wakaba `#D5E3C2` (above). Text on covers is always ink.

## Type

- **Display:** Zen Maru Gothic 900, for headlines, size badges and the wordmark.
- **Interface:** Zen Kaku Gothic New 400/500/700.
- **Clues:** Zen Kaku Gothic New 500, at 0.56 × cell size.
- **Timers:** tabular figures.

## Board

All sizes scale with the cell size `S`.

- **Dot:** round, `max(4px, 0.11·S)`.
- **Line:** about `0.11·S` thick (5px at 46px cells), rounded ends. It overruns each dot by half its thickness so corners join cleanly.
- **Cross:** a pencil-coloured `×` at `0.36·S`.
- **Error:** a 2px shu ring around the offending clue (`0.68·S`) or dot (`0.52·S`). A loop that closes too early is drawn dashed in shu. Only definite rule breaks are flagged (FR-15).
- **Hint:** an ai wash on the cells or dots involved; the forced move is a dashed ai ghost line or ×. A hint with crosses before its line pages through its steps from the first: each page washes that step's cells or dots and ghosts every move up to it, so the move builds up to the line. A try-and-see (lookahead) step first pages through its supposition: the supposed marks are a dotted ai line or a thinner ai ×, at 70% (`--what-if`), building up page by page, and the page where they break the rules washes the clue, dot or closed loop in shu at 30% (34% at night, `--conflict-wash`). Neither is part of the move, and both are gone from the step's own page on.
- **Inside and outside:** a parity or colouring hint tints the cells it places, on every page of its step: ochre inside the loop, slate hatched outside, when their chain reaches the board's edge; otherwise ai, plain on one side and hatched the other way (down to the right) on the other, so it never reads as outside by colour alone. The cells the step is about (its clue, the cells by its edge, the neighbours its words name) are tinted whole; the cells along a chain get a smaller square. The marks the chains run along sit on a soft ai band 3.5 lines wide. The card's words come in two pages for a colouring step: what the marks show ("Off the board is outside; a × keeps the side, a line switches it. The 2 above is inside, the cell to the right outside."), then what the clue makes of it.
- **Player shades:** in shade mode (the tray's Shade button, lit in ai while on, or S) a tap cycles a cell inside, outside, none, and a drag shades a run; the arrow keys, Space and Backspace do the same from the keyboard. Shades use the hint's inside and outside tints, whole cells, under everything else, and go once the puzzle is solved.
- **Solved:** the inside of the loop is washed pink, then the 完 seal appears.
- **Keyboard focus:** an ai capsule around the current edge, or in shade mode a rounded ai square around the current cell, never under 20px.
- **Touch targets:** each edge's tap area is a diamond centred on the edge. The diamonds tile the board with no gaps, so every tap selects the nearest edge. Cells are at least 44px, or at least 30px when that shows the whole board, as a 10×10 on a phone (FR-13); such a board can be pinched larger. Boards that would need smaller cells open at 44px and zoom instead.
- **Zoom controls:** the − and + buttons sit in a 48px strip under the board, inside its frame, and only on boards too large to show whole. The overview map is on the board only while it is zoomed in far enough to be pulled out from under it. Nothing covers a board that is shown whole. (The Night artboard still has the buttons on the board.)

## Mobile web rules

The PRD rules out native and installable (PWA) apps, so phones always run Loophole in a browser tab:

- **No fixed bottom bars.** iOS Safari and Android Chrome keep their own controls at the bottom of the screen. Main navigation lives in the header; the puzzle tools sit in a tray directly under the board.
- **Size the play screen to the visible area:** use `100dvh`, plus `env(safe-area-inset-bottom)` padding. The board takes whatever height is left, with the smallest cells given under Touch targets.
- **Hints replace the tool tray**, rather than sliding up from the bottom edge.
- **Touch settings:**
  - `touch-action: none` on the board, so drawing and pinching don't scroll or zoom the page.
  - `touch-action: manipulation` on buttons, so quick taps aren't read as double-tap zoom.
  - `overscroll-behavior: none` on the play screen, so dragging doesn't trigger pull-to-refresh.

## Assumptions and open items

- **Daily sizes:** the artboards show 7×7, 10×10, 20×20 and 40×40. The dailies are 5×5 and 10×10 (PRD FR-22).
- **Viewport heights:** 664px (iPhone Safari with browser bars) and 560px (small Android) are estimates, not measurements.
- **Sample data:** leaderboard names, times and ranks are made up.
- **Not prototyped:** drag-to-draw (FR-13) is specified but not built into the mock.
