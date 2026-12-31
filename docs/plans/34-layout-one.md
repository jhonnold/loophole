# WT34 `layout-one` — implementation plan

A stack of pull requests on main after WT33. Phase 3 of `29-public-launch.md` (Layout, part one). PRD: FR-21 to FR-23, FR-29, FR-32. DECISIONS: the WT34 entries.

## Goal

The canvas layout replaces the old Home, library, In progress and Ranks pages. Colours, type and ink lines stay.

| | Before | After |
|---|---|---|
| Menu | Today, Puzzles, Create, Ranks | Today, Puzzles, Learn, Create |
| Home | Covers, Continue, New puzzle and link cards | A book of dailies: a page a day on phones, a spread when wide |
| Puzzles | Selects, text cards, Load more | Tags, drawn previews in a book, level tabs, page turning |
| In progress | A page of its own | A tag on Puzzles |
| Ranks | One board at a time | Standings: both sizes, today or all time |

Out of scope, phase 7: Play, Create, Learn, You and the month calendar. Learn opens the techniques page until then.

## The stack

Main deploys to the internal site, so every pull request works alone.

1. **Menu and Standings.** `/standings?scope=&level=&size=` loads both sizes; `size` only picks the phone's tab. `/leaderboard` redirects there with its query.
2. **Library API.** `014_listed_at.sql` adds the moment a puzzle joins the library: a daily when its day ends, others when they are made. `GET /api/puzzles` gains `kind`, clues, the player's lines and the counts per level.
3. **Puzzles book.** `/puzzles?kind=&status=&size=&level=&page=`, with a blank square for a new puzzle. `/in-progress` redirects to the tag.
4. **A week of dailies.** `GET /api/daily/week?day=`: seven days, with solvers, fastest time and the player's result for each puzzle.
5. **Today.** `/?day=` shows the book, with the streak above it and "Still on your desk" below.

## Rules

- **Today's clues stay hidden.** The week sends them only to a player with an attempt, and never to a guest. The library lists a daily from 00:00 UTC after its day.
- **A page of Puzzles is 6 squares.** The blank square takes one of them on page 1. A wide book shows the pair of pages that holds `page`, so a link works at both widths.
- **The blank square** is hidden under a Kind or Status tag. It offers the sizes that fit the Size tag, at the tab's level, or medium under All.
- **Guests** have no Status tags and no Made by you. Previews and seals come from the saves on their device.

| A daily's state | Board | Line | Button |
|---|---|---|---|
| Today, unopened | Dots and a band: "One ranked try", for a guest "Same for everyone" | 480 solved it. Fastest 00:19. | Open |
| Attempt running | Clues and lines | Started. The clock is still running. | Carry on |
| Attempt finished | Solved, red seal | Solved in 00:29, 71st of 495. | See it |
| Earlier, untouched | Clues | Missed on the day. It no longer counts for rank or streak. | Play it |
| Earlier, started unranked | Clues and lines | In progress, 03:20. | Carry on |
| Earlier, solved later | Solved, grey seal | Solved later, in 05:10. | See it |
| Not made yet | Dots and a band | Not ready yet. | none |

## Assumptions

- "Solved it" counts ranked solves, as Standings do.
- A red seal is a finished ranked attempt, also one finished after midnight, because that is what the streak counts. A guest's seals are always red: their saves hold no date.
- "Made by you" is what the player published from the editor. Puzzles made with the blank square have no owner stored.
- Built-in and Generated stop being filters. Those puzzles stay in the book.
