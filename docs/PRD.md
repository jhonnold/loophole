# Loophole — Product Requirements Document

| | |
|---|---|
| **Status** | Draft 0.2 |
| **Author** | Jay Honnold |
| **Last updated** | 2026-10-21 |
| **Repo** | GitHub (name TBD: `loophole`) |
| **Target release** | TBD |

> Structure follows the common PRD sections (summary, problem, goals/non-goals, users, requirements with acceptance criteria, technical considerations, metrics, milestones, risks, open questions).

## 1. Summary

Loophole is a responsive web app and server for Slitherlink. It generates puzzles that are verified to have exactly one solution, lets people play them in the browser (touch-first), and gives them a daily puzzle, leaderboards, and the ability to submit their own puzzles.

## 2. Problem and opportunity

Existing Slitherlink sites and apps are either ad-heavy, desktop-oriented, limited in grid size, or do not guarantee uniqueness for user-made puzzles. Players who want large grids, fair hints, and a competitive daily puzzle have no good home.

## 3. Goals

- G1. Every published puzzle has exactly one solution, proven by the server.
- G2. Good play experience on phones, tablets, and desktops, with light and dark themes.
- G3. Square grids up to 100 cells per side.
- G4. A daily puzzle with leaderboards bucketed by size and level.
- G5. Anyone can submit a puzzle, and it is published once proven unique.

## 4. Non-goals (v1)

- Non-square tilings (hex, triangle, etc.).
- Native apps, offline/PWA install, real-time multiplayer.
- Monetization.
- Human moderation of submissions.
- Size limits on submissions beyond the 100-per-side cap (deferred; small user base).

## 5. Users

| Persona | Needs |
|---|---|
| **Guest** | Play immediately; progress kept locally. |
| **Player** (registered) | Synced progress, history, leaderboard entries, can submit puzzles. |
| **Creator** (a Player who submits) | Enter clues, learn whether the puzzle is unique, share it. |
| **Admin** | Approve players and make password reset links; remove abusive or broken content; view system health. |

## 6. User stories

- As a guest, I can start a puzzle in one tap and solve it on my phone.
- As a player, I can leave a puzzle and resume it on another device.
- As a player, I can ask for a hint and understand why the move is forced.
- As a player, I can see how my solve time ranks among puzzles of the same size and level.
- As a creator, I can enter clues and be told if the puzzle is unique, has no solution, or has several.
- As a player, I can play today's daily puzzle and keep a streak.

## 7. Functional requirements

Priority: **P0** = required for launch, **P1** = soon after.

### 7.1 Rules and model
- FR-1 (P0). The puzzle is a rectangular grid of W×H cells, 1 ≤ W,H ≤ 100, with optional clues 0–3 per cell. A solution is a set of edges forming a single closed loop satisfying every clue.
- FR-2 (P0). Wire format for a puzzle: width, height, clue string (row-major, `.` for empty), plus optional seed and metadata. Specified and versioned in `docs/FORMAT.md`.

### 7.2 Solver and verifier
- FR-3 (P0). A rule-based solver applies named deductions (clue-0, clue-satisfied/saturated, dot degree 0/2, corner and adjacent/diagonal 3 patterns, inside/outside parity, premature-loop prevention, bounded lookahead) until stuck, recording which rule fired at each step. Rule groups (corner rules, colouring, connectivity), parity and lookahead can be left out, so a difficulty level can use a smaller set: easy uses only the local rules (clues, dots, the 3s and corner patterns, premature loop), medium adds parity and the corner rules, hard uses every rule. Lookahead is for hints on puzzles players submit; generated puzzles never need it (updated 2026-12-31).
- FR-4 (P0). A verifier returns one of: `unique`, `none`, `multiple`, or `unknown` (time/size budget exhausted). Only `unique` puzzles can be published.
- FR-5 (P0). Verification must be correct: a property-based test suite compares it against brute force on all small grids.
- FR-6 (P1). The solver's step record powers hints (see FR-12).

### 7.3 Generator
- FR-7 (P0). Generation inputs: width, height, optional seed (a puzzle a player asks for has at most 720 cells, such as 20×36; updated 2026-12-31), optional level (easy, medium or hard; default hard). Output: clue grid, solution, and the solver result. A level decides which rules judge each clue removal and solve the result, how many clues stay (at least 67% of cells at easy, 48% at medium, 47% at hard; 58% at medium above 225 cells), and how the puzzle must play: the generator makes puzzles until one needs as many harder steps, and leaves as little to find at a time, as book puzzles of that level (updated 2026-12-31, `docs/DECISIONS.md`). No generated puzzle needs try-and-see. Above 225 cells it tries only 5 and keeps the closest. The puzzle records the level it is graded at (`meta.level`, `docs/FORMAT.md`), which on a large board can differ from the one asked for.
- FR-8 (P0). The generator builds a random loop and rejects loops that are too small or thin. Defaults (tunable): the loop must enclose at least ~40% of cells, and its bounding box must span at least ~80% of both dimensions. Thresholds live in config and have tests. Loops are shaped towards those of book puzzles: about 59% of cells inside, 91% of dots on the loop, and few solid 2×2 blocks (updated 2026-12-31).
- FR-9 (P0). Clues are derived from the loop and then removed while uniqueness still holds, so the final puzzle has the same solution and is `unique`.
- FR-10 (P0). Generation is deterministic for a given seed and version.
- FR-11 (P0). Large grids are generated by background jobs with progress and a timeout; they are never generated in the request path. Verifications and daily puzzles go ahead of players' generations, and each player (or guest address) may have only a few generations waiting or running at once and an address may ask for 30 an hour.

### 7.4 Player client
- FR-12 (P1). Hint: highlights the cells involved in the next forced line and the forced crosses it rests on, using only the rules of the puzzle's level, and explains each step's rule in words, one step at a time. Using a hint marks the solve as assisted and excludes it from ranked leaderboards.
- FR-13 (P0). Input: tap/click an edge to cycle line → X → empty; drag to draw. On touch devices cells are at least 44px, or at least 30px when that shows the whole board (a 10×10 on a phone); larger grids open at 44px and pinch-zoom and pan.
- FR-14 (P0). Undo/redo, timer, pause, and clear.
- FR-15 (P0). Error highlighting only for definite violations: a dot with 3+ lines, a cell with more lines than its clue, a closed loop that is not a full solution, or a clue that can no longer be satisfied. Merely-wrong guesses are not flagged.
- FR-16 (P0). Light and dark themes (follow system, user override).
- FR-17 (P0). Completion is detected client-side and confirmed server-side for ranked puzzles.

### 7.5 Accounts
- FR-18 (P0). Username + password sign-up and login (updated 2026-12-30; email before). The username is public, on leaderboards and published puzzles, and can't be changed. Passwords hashed with argon2id.
- FR-19 (P0). An admin approves each sign-up; until then the player has what a guest has (updated 2026-12-30; a CAPTCHA before). Sign-ups are limited per address, the waiting list has a maximum size, and sign-ups nobody answers are deleted after two weeks.
- FR-20 (P0). A player who lost their password gets a one-time link from an admin, who makes it on the admin page; using it logs the account out everywhere (updated 2026-12-30; email verification and reset mail before).
- FR-30. Removed (2026-12-30): single sign-on through an OpenID Connect provider.
- FR-31 (P2). A techniques page explains every rule the solver uses, grouped by the level that first needs it and ordered from easiest to hardest, each with a small picture the player steps through: the position, the reason, the forced move and the move drawn in (added 2026-11-25). A hint links to the rule it uses there. A How to play page has the rules, a small puzzle solved step by step and common questions, for people who don't know Slitherlink (added 2027-01-01).
- FR-21 (P0). Auto-saved in-progress state per puzzle, synced across devices; guests use local storage and can migrate to an account.

### 7.6 Daily puzzle and leaderboards
- FR-22 (P0). A 5×5 and a 10×10 daily puzzle, the same for everyone, switching at 00:00 UTC (sizes and levels updated 2026-12-30). The UTC weekday sets the level of both: Monday and Tuesday easy, Wednesday to Friday medium, Saturday and Sunday hard. A daily can't be solved with an easier level's techniques alone. Today is a book with a page per day, back to the first daily, and the open week's days as tabs. A day shows both puzzles as they stand for the player, with how many solved each and the fastest time, or the player's own time and rank. Today's clues stay covered until the puzzle is opened, since that starts the one ranked try. An earlier day's puzzles can still be played, for neither rank nor streak. Below the book are a logged-in player's seven newest unsolved puzzles (Still on your desk, each with × to put it away, and every one of them under the In progress tag of Puzzles, FR-32; FR-21); a guest gets the way into the techniques (FR-31) and an invitation to sign up instead (updated 2026-12-31).
- FR-23 (P0). Leaderboards are bucketed by area (W×H, so 10×15 and 5×30 share a bucket) and level. Rank is by solve time. Hint-assisted solves are excluded. The Standings page shows both daily sizes at once (a tab each on phones), for today or for all time at a level, and says where the player stands on each; it is reached from Today, not from the menu (updated 2026-12-31).
- FR-24 (P1). Streaks and personal bests.
- FR-25 (P0). For ranked puzzles the server does not send the solution; it validates a submitted solution and sanity-checks timing.

### 7.7 User-submitted puzzles
- FR-26 (P0). An editor lets users set grid size and clues, with live feedback from the solver.
- FR-27 (P0). On submit, the server verifies uniqueness (FR-4). `unique` puzzles are published immediately with no moderation. `none`, `multiple`, and `unknown` are rejected with an explanation.
- FR-28 (P1). Users can report puzzles; admins can unpublish.
- FR-34 (P2). A logged-in player can make a puzzle from a photo (added 2026-12-28): they give the grid's size, a vision model reads the clues, and the board opens in the editor, where the verifier checks and rates it. The player compares it with the photo, corrects it and confirms it before it can be published, which works as in FR-27. Reads are limited per account and for the whole site.

### 7.8 Levels
- FR-29 (P1). Puzzles have a level: easy, medium or hard (FR-3, FR-7). Every puzzle is graded the same way, generated or submitted (updated 2026-12-31): easy when the easy rules solve it; medium when the medium rules do and it takes fewer than 11 harder steps per 100 lines of the loop, where a harder step is one taken because the easy rules found nothing; hard otherwise. Above 720 cells the rules alone decide. The player sees a puzzle's level in the library (FR-32) and while playing. The editor shows the level of a puzzle with one answer before it is published. Players choose the level of a new practice puzzle; the blank square on Puzzles makes one at the open tab's level, or medium under All. The weekday sets the daily puzzles' level (FR-22), and leaderboards are bucketed by it (FR-23), so each daily size has an all-time board per level.

### 7.9 Puzzle library
- FR-32 (P1). A Puzzles page lists every published puzzle: player-made, generated, and each daily once its day is over, newest first (added 2026-12-02; dailies and the book since 2026-12-31). Today's dailies and their clues stay out. The page is a book: six drawn puzzles to a page, one page on a phone and two on a wide screen, with a tab per level. Tags narrow it by kind (daily, player-made, made by you), status (in progress, not started, solved) and size (by the larger side: 5 to 7, 8 to 15, 16 to 30, over 30), one of each at a time; the status tags and Made by you need a login. The tags, the tab and the page are part of the address. Each puzzle shows its board as the player left it, its size, its level, its day or its maker's username, and a seal once solved: grey for a daily solved after its day, red otherwise. The first square is blank and makes a new puzzle (FR-7).
- FR-33 (P1). A Settings page, kept per browser so guests have it too, holds the theme override (FR-16, moved from the header) and how play behaves (added 2026-12-05): "Cross finished clues" crosses a clue's other sides once it has all its lines, "Cross full dots" crosses a dot's other edges once two lines meet there (both off by default; the crosses are part of the move that caused them, so one undo takes them back, and they go again once nothing forces them, as when the next tap turns their line into a cross), and "Show mistakes" is either as they happen (default) or when the player asks, which hides the error highlighting of FR-15 until a Check button shows it. These apply to ranked dailies too and do not mark a solve as assisted, since they only mark what the clues already force.

## 8. Non-functional requirements

- NFR-1 Performance: generation runs as a background job with progress (FR-11), so it may take longer than a request (decided 2026-10-26): p95 under 10 s for ≤ 30×30 and under 30 s at 40×40, and a 100×100 finishes within the worker's generation time limit (default 30 min). Verification of a submitted 100×100 puzzle completes or returns `unknown` within a fixed time budget (default 30 s).
- NFR-2 Responsiveness: usable at 360 px width with no horizontal page scroll; 60 fps drawing on mid-range phones for grids up to 30×30; large grids use canvas rendering and viewport culling.
- NFR-3 Correctness: solver, verifier, and generator are covered by unit and property tests; CI blocks merges on failure.
- NFR-4 Security: argon2id, CSRF protection, secure cookies, rate limits on auth endpoints, parameterized queries, input validation of puzzle uploads. For the public site (added 2026-12-31): limits per address on hints, generations and the whole API; a content security policy, HTTPS only, no framing by other sites, no content sniffing and a strict referrer policy; known advisories in dependencies cleared and checked daily; and containers with a read-only file system, no Linux capabilities and limits on memory, CPU and processes.
- NFR-5 Accessibility: keyboard play on desktop, sufficient contrast in both themes, no information conveyed by color alone.
- NFR-6 Privacy: store only the username, password hash and gameplay data. Provide account deletion. IP addresses are kept only in memory, for the request limits, and with a guest's puzzle generation until it ends. The Privacy page says all of this, with what the reverse proxy logs, and the Contact page says where to reach an admin. A photo sent to be read (FR-34) goes to OpenRouter and the model's provider, chosen among those that don't keep or train on it, and Loophole neither stores nor logs it.
- NFR-7 Findability (added 2027-01-01): the pages that explain or list something (Today, Puzzles, Standings, Learn with How to play, Create, Privacy, Contact) can be read without running scripts, each with its own title and description, and are in the sitemap. Single puzzles and account pages stay out of search results; a link to a puzzle still shows a named preview. An address with nothing behind it answers 404. AI crawlers may read everything a guest may.

## 9. Technical considerations

- **Language:** TypeScript end to end.
- **Shared package** (`packages/core`): grid model, rules, solver, verifier, format parsing. Used by the server for generation/verification and by the client for hints and validation.
- **Server:** Node or Bun, REST API, Postgres, and a worker pool (worker threads) for generation and verification with hard timeouts.
- **Client:** SvelteKit, SVG for small grids and canvas for large ones.
- **Anti-cheat:** ranked solutions never sent to the client; server validates.
- **Hosting:** at the owner's home, in a container of its own on the network for public services, behind a reverse proxy with CrowdSec, at `loophole.honnold.me` (WT36). It is down when the home's power or internet is.
- **Scale risk:** exhaustive uniqueness proofs do not scale to 100×100 in general. The generator therefore targets puzzles that the rule-based solver (with bounded lookahead) can solve without guessing, because that proves uniqueness. User submissions use the same solver within a time budget and are rejected as `unknown` if not provable.
- **Repo layout (proposed):** `packages/core`, `apps/server`, `apps/web`, `docs/`.

## 10. Success metrics

- 100% of published puzzles are verified `unique` (zero known counterexamples).
- Generator acceptance: ≥ 95% of generated loops meet the coverage thresholds without manual intervention.
- p95 time-to-first-interaction on a mid-range phone under 2 s.
- Day-7 retention and daily-puzzle completion rate (targets set after launch data exists).
- Fraction of submissions rejected as `unknown` (to tune the time budget).

## 11. Milestones

1. **M1 Core:** format, grid model, rule solver, verifier, brute-force cross-check tests.
2. **M2 Generator:** loop generation with coverage thresholds, clue removal, determinism, benchmarks.
3. **M3 Playable client:** guest mode, input, undo/redo, error highlighting, themes, mobile layout.
4. **M4 Server and accounts:** API, database, sign-up with CAPTCHA, verification, saved progress.
5. **M5 Hints.**
6. **M6 Daily puzzle and leaderboards.**
7. **M7 Submissions:** editor and verification flow.
8. **M8 Launch:** hardening, monitoring, deployment, account deletion.

## 12. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Uniqueness proof too slow on large grids | Large puzzles can't be published | Rule-based generation, time budgets, `unknown` rejection |
| Spam/abuse without moderation or rate limits | Junk content, load | Admin approval of accounts (FR-19), rate limits, reporting (FR-28) |
| Generated puzzles are dull (thin or tiny loops) | Poor quality | Coverage thresholds (FR-8), review sample sets |
| Cheating on leaderboards | Rankings lose meaning | Server-side validation, timing checks, hint exclusion |
| Performance on phones with large grids | Bad mobile experience | Canvas, viewport culling, pinch-zoom |

## 13. Name and branding

Working name: **Loophole** (pun on the loop you draw and the "way out" of a logic trap). Logo concept: a dot grid with one continuous line closing into a keyhole shape; dark theme uses a pale line on deep navy, light theme ink on warm white, with one accent color on the closing segment. Domain and trademark are unchecked. Alternatives: Fence Sitter, Knot Quite, Dotty.

## 14. Open questions

1. Difficulty: which techniques define levels? Answered (WT20 and WT21, `docs/DECISIONS.md`): three levels, easy, medium and hard, set by the rules the solver may use, how many clues stay and how often a player needs more than the easy rules (FR-3, FR-7, FR-29); the server stores and serves each puzzle's level, and players pick one for practice puzzles (FR-29). The dailies' level follows the weekday (WT31, FR-22).
2. Hosting target and database choice (Postgres assumed). Answered: SQLite, and hosting at home (WT36, §9).
3. CAPTCHA provider. Dropped (WT33): an admin approves accounts instead.
4. SMTP provider for verification and reset emails. Dropped (WT33): Loophole sends no mail.
5. Exact thresholds for loop coverage (FR-8) and the verification time budget (NFR-1).
6. Which size classes get a daily puzzle? Answered (WT31): 5×5 and 10×10 (FR-22).
7. Will submission limits and reporting be needed before launch?

## References

- PRD section conventions: [Pendo PRD template](https://pendo.io/product-led/artifacts/product-requirements-document-prd-template), [SafetyCulture PRD template](https://safetyculture.com/library/information-technology/product-requirements-document-template), [Techsy markdown PRD template](https://techsy.io/en/blog/product-requirements-document-template).
