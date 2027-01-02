# Development

How to run each part of Loophole on your machine, and what every script does. Install the dependencies first ([README](../README.md#getting-started)), and run the commands from the repo root. For a production site, see [Operations](OPERATIONS.md).

## Web app

```sh
bun run dev:web
```

Then open http://localhost:5173. Puzzles come from the API (see Server below; Vite forwards `/api` to it). Without it, the built-in boards still open by address, for example http://localhost:5173/play/medium-10. `bun run --cwd apps/web build` writes the static site to `apps/web/build/`; `bun run --cwd apps/web preview` serves that build.

The end-to-end tests drive the built app in Chromium at the design kit's phone sizes (360×560 and 390×664) and on a desktop. They are not part of `bun run check`. The first time, install the browser:

```sh
cd apps/web && bunx playwright install chromium
```

Then run them from the repo root:

```sh
bun run test:e2e
```

They serve the build on port 4173; set `E2E_PORT` to use another, for example while another checkout runs its own tests.

They include accessibility checks (axe-core's WCAG 2.2 A and AA rules, contrast among them) on the main screens in both themes, and CI runs them too.

`bun run test:perf` runs the frame-time checks for drawing and zooming large boards, with the CPU slowed to stand in for a mid-range phone, and the time to first interaction on a phone with a slow network (PRD §10). They are kept apart because their timings depend on the machine; run them on an idle host. A puzzle takes its first move in about 1.2 s there, and Home, once its session and today's set have answered, in about 1.9 s, under the 2 s target; only the fonts' Latin subsets hold up the first paint (`docs/DECISIONS.md`, "Time to first interaction").

## Local services

Start Garage (S3-compatible blob storage), then bootstrap its bucket and key:

```sh
docker compose up -d
./scripts/garage-init.sh
```

The init script is safe to run again. To pick up the dev settings, copy `.env.example` to `.env` at the repo root. Bun loads `.env` from the directory a command runs in, so run the scripts below from the repo root.

| Service | Address | Notes |
|---|---|---|
| Garage S3 API | http://localhost:3900 | Region `garage`, bucket `loophole-dev`; credentials in `.env.example` |
| Garage admin API | http://localhost:3903 | `/health`; `/metrics` needs `Authorization: Bearer loophole-dev-metrics-token` |

All of these credentials are for local development only. `docker compose down` stops the services. `docker compose down -v` also deletes their data, so run the init script again afterwards.

## Server

With the local services running and `.env` in place, start the API and the worker, each in its own terminal, from the repo root:

```sh
bun run dev:api      # http://localhost:3000
bun run dev:worker
```

Both restart when a file changes. They share the SQLite database at `data/loophole.sqlite` (created on first start) and keep solutions in Garage. Ask for a puzzle (`level` is `easy`, `medium` or `hard`, the default), poll the job, then fetch the puzzle:

```sh
curl -s -X POST localhost:3000/api/jobs/generate -H 'content-type: application/json' -d '{"width":10,"height":10,"level":"easy"}'
curl -s localhost:3000/api/jobs/<job id>        # status, progress, then result.puzzleId
curl -s localhost:3000/api/puzzles/<puzzle id>  # clues only, and the level
curl -s -X POST localhost:3000/api/puzzles/<puzzle id>/hint -H 'content-type: application/json' -d '{"edges":"<edge string>"}'
```

The worker claims verifications first, then daily puzzles, then players' generations, oldest first in each, and runs verifications in a second lane of their own, so a submission's check never waits for a long generation. Each player, or each address for guests, may have 3 generations waiting or running at once (`MAX_PENDING_GENERATIONS`); more are refused with 429. A player's puzzle has at most 720 cells, such as 20×36.

The API also limits each address (an IPv6 one by its /56): 600 requests a minute in all, 30 hints a minute and 30 generations an hour, besides the limits on signing up and logging in. Over a limit it answers 429 with `Retry-After`. The counts are in memory, so restarting the API clears them.

The hint takes the player's board in the edge-state encoding (docs/FORMAT.md) and answers with a wrong mark, the next line the rules reach and the crosses before it that it rests on, a line from the solution when no rule applies, or "solved". The API is described in [`openapi.yaml`](../openapi.yaml). To serve the built web app from the API as in production, build it (`bun run --cwd apps/web build`) and set `WEB_DIR=apps/web/build` in `.env`. Restart the API after each build: it reads the page for the other addresses (`200.html`) once, when it starts.

## Accounts in development

With the API and `bun run dev:web` running, open http://localhost:5173/signup. A sign-up waits until an admin approves it on the admin page (`/admin`), where an admin also makes password reset links and sees system health and reported puzzles. To make the first admin, sign up and run from the repo root:

```sh
bun run admin <username>            # approve the account, if it still waits, and make it an admin
bun run admin <username> --revoke   # no longer an admin
bun run reset-link <username>       # print a one-time password reset link, when no admin can log in
```

Links start with `PUBLIC_URL`. Nothing tells the admins that someone is waiting: they look at the page. `docs/DECISIONS.md` (WT33) has the limits that keep spam down; in development, restarting the API clears those counted per address.

The session cookie is always `Secure`. Chromium and curl accept it on `http://localhost`, so development needs no HTTPS. In production, serve the site over HTTPS, and set `TRUST_PROXY=true` when a reverse proxy sits in front of the API, so rate limits see each client's own address. Set it only when the API is reachable solely through that proxy (bind `HOST` to loopback or the internal network): otherwise a client can send its own `X-Forwarded-For` and choose its rate-limit address.

## Publishing puzzles in development

Run the API and the worker (Server above) and `bun run dev:web`, log in and open http://localhost:5173/create. The editor checks the draft in the browser as you go and keeps it on this device. Publish sends it to the API, and the worker verifies it (within `VERIFY_TIMEOUT_MS`, 45 s by default) and publishes it if it has exactly one solution; the page waits for the verdict and then shows the link to share. Your account page lists your puzzles and their verdicts. Each account can submit 20 puzzles an hour.

`bun run test:e2e:auth` builds the web app, starts the API serving it on port 4174 (`E2E_AUTH_PORT` to change it) and a worker, sharing a fresh database, and goes through sign-up, approval, login, a reset link and logout, then publishes a puzzle from the editor and opens its link, in Chromium. The publishing, progress and daily tests need Garage and skip themselves without it. The progress test plays a generated puzzle in one browser and carries on in another, and brings a guest's progress into an account. The daily test waits for the worker to generate today's puzzles, solves the 5×5 ranked and checks its rank.

`bun run test:e2e:stories` runs one test for each user story in the PRD (§6) on the same stack: a guest starts and solves a puzzle in one tap on a phone; a player resumes on another device; a hint names and explains its rule; a ranked solve shows its rank among boards of the same size; a creator is told when a puzzle has one answer, none or several, and publishes it; a daily solve starts a streak. It needs Garage and skips itself without it.

## Saved progress

Guests' progress stays in the browser, as before. For a logged-in player, progress on every puzzle is kept in the browser under their account and sent to the API a couple of seconds after each change, and when the tab is hidden or closed; saves that fail are sent again later. Opening a puzzle takes the account's board from the API (or the browser's copy when offline), and coming back to a tab picks up a board saved meanwhile on another device. After logging in, the home page and the account page offer to add progress saved as a guest in this browser to the account; nothing moves until the player says so. `docs/DECISIONS.md` has the rules for conflicting saves.

## Daily puzzles in development

The worker generates today's daily puzzles and those of the next two days when it starts, and checks every minute that they are there (`DAILY_DAYS_AHEAD`, 3 by default, counts today). Their seeds are derived from `DAILY_SEED_SECRET`: the value in `.env.example` is for development only, and the API and the worker refuse it unless `PUBLIC_URL` is on localhost, so set a long random string (`openssl rand -base64 32`) in production and keep it secret. A daily is served with its clues only (no seed), and only from 00:00 UTC on its day:

```sh
curl -s localhost:3000/api/daily                        # today's puzzle ids by size
curl -s 'localhost:3000/api/daily?day=2026-10-24'       # an earlier day's
curl -s localhost:3000/api/leaderboards/daily/<puzzle id>
curl -s 'localhost:3000/api/leaderboards/areas/49?level=hard'
```

Ranked attempts need a logged-in player: `POST /api/users/<user id>/attempts/<puzzle id>` starts the clock, and `POST /api/users/<user id>/attempts/<puzzle id>/finish` with `{"edges": …, "elapsedMs": …}` sends the solved board. `docs/DECISIONS.md` has the timing rules.

## Scripts

| Command | What it does |
|---|---|
| `bun run check` | Lint, typecheck every workspace, check the API contract is current and run all tests. CI runs this. |
| `bun run lint` | Biome lint and format check |
| `bun run format` | Apply Biome fixes |
| `bun run typecheck` | Run each workspace's `typecheck` script |
| `bun run test` | Run all tests with `bun test` |
| `bun run dev:web` | Start the web app's dev server on port 5173 |
| `bun run dev:api` | Start the HTTP API on port 3000, restarting on changes |
| `bun run dev:worker` | Start the job worker, restarting on changes |
| `bun run gen:api` | Regenerate `openapi.yaml` and the API client from the server's routes |
| `bun run check:api` | Fail if `openapi.yaml` or the API client is out of date (part of the check) |
| `bun run test:e2e` | Build the web app and run its Playwright tests |
| `bun run test:perf` | Build the web app and run its frame-time checks |
| `bun run test:e2e:auth` | Build the web app, serve it from the API with a worker and run the account, publishing, progress and daily end-to-end tests (all but the account test need Garage) |
| `bun run test:e2e:stories` | The same stack, running one end-to-end test per PRD §6 user story (needs Garage) |
| `bun run admin <username>` | Approve an account and make it an admin; `--revoke` takes admin away |
| `bun run reset-link <username>` | Print a one-time password reset link |
| `bun run reset-puzzles` | Say what a fresh start would delete: every puzzle, daily, result, saved board, report and job, but no account. `--yes` deletes it. Back up the database and the bucket first and stop the API and the worker; the worker makes new dailies when it starts. |
| `bun run audit:deps` | Fail on a known advisory, high or critical, in what `bun.lock` installs. CI runs this on pull requests and once a day. |
| `bun run bench:jobs` | Time generations and verifications as the worker runs them and fail if NFR-1's budgets are missed (about 3 minutes; `--quick` for a shorter run; not part of the check) |
| `./scripts/test-under-load.sh [copies] [rounds]` | Run `bun test` several times at once to shake out timing-sensitive tests |
| `./scripts/backup-sqlite.sh [folder]` | Back up the SQLite database (see [Backups](OPERATIONS.md#backups)) |
| `bun run --cwd packages/core bench` | Time puzzle verification on 10×10 to 100×100 boards (not part of the check) |
| `bun run --cwd packages/core bench:generate` | Time puzzle generation on 7×7 to 100×100 boards and measure loop shape, acceptance, clue density and which rules the hints use (`--level=` for a level other than hard; not part of the check) |
| `bun run --cwd packages/core bench:clue-gaps` | Measure which kept clues the rule solver needs on generated 5×5 to 20×20 puzzles, against how few clues one solution allows (`--level=` for a level other than hard, `--rules=` and `--no-lookahead` measure other rules, `--write-corpus` rewrites the test corpus; not part of the check) |

## Repository layout

```
packages/core        Puzzle engine shared by server and web
packages/api-client  Typed API client generated from openapi.yaml
apps/server          HTTP API and job worker
apps/web             Player web app (SvelteKit, single-page)
openapi.yaml         The API contract, generated from the server's routes
Dockerfile           Production image (API and worker)
compose.prod.yml     Production services: API, worker, Garage
infra/garage/        Garage config for development and production
ops/                 Sample Prometheus scrape config and alert rules
scripts/             Helper scripts (Garage setup, backups, tests under load)
docs/PRD.md          Product requirements
docs/FORMAT.md       Puzzle and board-state wire format
docs/design/         Design kit; open docs/design/index.html
docs/plans/          Implementation plan for each phase
docs/TESTING.md      How tests are organized
docs/DECISIONS.md    Log of decisions made during the build
docs/DEVELOPMENT.md  This guide
docs/OPERATIONS.md   Hosting, monitoring and backups
docs/images/         The README's logo and screenshots
```
