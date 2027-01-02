# Development

This guide shows how to run each part of Loophole on your machine. It also lists every script. Before you start, install the dependencies ([README](../README.md#getting-started)). Run all commands from the repo root, because Bun loads `.env` from the folder a command runs in.

For a production site, see [Operations](OPERATIONS.md).

- [Web app](#web-app)
- [Local services](#local-services)
- [Server](#server)
- [Accounts](#accounts)
- [Publishing puzzles](#publishing-puzzles)
- [Saved progress](#saved-progress)
- [Daily puzzles](#daily-puzzles)
- [Tests in a browser](#tests-in-a-browser)
- [Scripts](#scripts)
- [Repository layout](#repository-layout)

## Web app

```sh
bun run dev:web
```

Open http://localhost:5173. Puzzles come from the API ([Server](#server)), and Vite forwards `/api` to it. Without the API you can still open the built-in boards by address, for example http://localhost:5173/play/medium-10.

To build the static site and look at the result:

```sh
bun run --cwd apps/web build      # writes apps/web/build/
bun run --cwd apps/web preview    # serves that build
```

## Local services

Garage is the blob storage. It speaks the S3 protocol. Start it, then create its bucket and key:

```sh
docker compose up -d
./scripts/garage-init.sh
cp .env.example .env
```

You can run the init script again at any time. `.env` holds the development settings.

| Service | Address | Notes |
|---|---|---|
| Garage S3 API | http://localhost:3900 | Region `garage`, bucket `loophole-dev`. The credentials are in `.env.example`. |
| Garage admin API | http://localhost:3903 | `/health` is open. `/metrics` needs `Authorization: Bearer loophole-dev-metrics-token`. |

These credentials are for local development only.

`docker compose down` stops the services. `docker compose down -v` also deletes their data, so run the init script again after it.

## Server

Start the local services first. Then start the API and the worker, each in its own terminal:

```sh
bun run dev:api      # http://localhost:3000
bun run dev:worker
```

Both restart when a file changes. They share the SQLite database at `data/loophole.sqlite`, which the first start creates. They keep solutions in Garage.

### Ask for a puzzle

Send a job, ask for its status until it is done, then get the puzzle. `level` is `easy`, `medium` or `hard`. The default is `hard`.

```sh
curl -s -X POST localhost:3000/api/jobs/generate -H 'content-type: application/json' -d '{"width":10,"height":10,"level":"easy"}'
curl -s localhost:3000/api/jobs/<job id>        # status, progress, then result.puzzleId
curl -s localhost:3000/api/puzzles/<puzzle id>  # clues only, and the level
curl -s -X POST localhost:3000/api/puzzles/<puzzle id>/hint -H 'content-type: application/json' -d '{"edges":"<edge string>"}'
```

The hint route takes the player's board in the edge-state encoding ([Wire format](FORMAT.md)). It answers with one of these:

- a mark that is wrong
- the next line that the rules reach, with the crosses it rests on
- a line from the solution, when no rule applies
- "solved"

[`openapi.yaml`](../openapi.yaml) describes the whole API.

### Order of jobs

The worker takes verifications first, then daily puzzles, then players' generations. In each group it takes the oldest first. Verifications run in a lane of their own, so they never wait for a long generation.

### Limits

Over a limit, the API answers 429. The limits per address also send `Retry-After`.

| What | Limit |
|---|---|
| Generations that wait or run at once, for each player (for guests, each address) | 3 (`MAX_PENDING_GENERATIONS`) |
| Requests from one address | 600 a minute |
| Hints for one address | 30 a minute |
| Generations for one address | 30 an hour |

An IPv6 address counts by its /56. Sign-up and login have limits of their own. The API keeps the counts per address in memory, so a restart clears them.

A puzzle that a player asks for can have at most 720 cells, for example 20×36.

### Serve the web app from the API

In production the API serves the built web app. To do the same on your machine:

1. Build the web app: `bun run --cwd apps/web build`.
2. Set `WEB_DIR=apps/web/build` in `.env`.
3. Restart the API. Do this after every build, because the API reads `200.html` only when it starts.

## Accounts

Start the API and `bun run dev:web`, then open http://localhost:5173/signup. A new account waits until an admin approves it on the admin page (`/admin`). Nothing tells the admins that someone waits, so they must look at the page. There they also make password reset links and see system health and reported puzzles.

To make the first admin, sign up and run the first of these commands:

```sh
bun run admin <username>            # approve the account, if it still waits, and make it an admin
bun run admin <username> --revoke   # no longer an admin
bun run reset-link <username>       # print a one-time password reset link, when no admin can log in
```

Reset links start with `PUBLIC_URL`. `docs/DECISIONS.md` (WT33) lists the limits that keep spam down. In development, restart the API to clear the ones it counts per address.

The session cookie is always `Secure`. Chromium and curl accept it on `http://localhost`, so development needs no HTTPS. For HTTPS and the reverse proxy in production, see [Operations](OPERATIONS.md#reverse-proxy).

## Publishing puzzles

Start the API, the worker and `bun run dev:web`. Log in and open http://localhost:5173/create.

1. The editor checks the draft in the browser as you work. It keeps the draft on this device.
2. Publish sends the draft to the API.
3. The worker verifies it. It has `VERIFY_TIMEOUT_MS` to do so, 45 s by default.
4. If the puzzle has exactly one solution, the worker publishes it and the page shows the link to share.

Your account page lists your puzzles and their verdicts. Each account can submit 20 puzzles an hour.

## Saved progress

A guest's progress stays in the browser.

For a logged-in player, the browser keeps a copy of each board under the account. It sends the board to the API a few seconds after each change, and when the player hides or closes the tab. If a save fails, the browser sends it again later.

When the player opens a puzzle, the board comes from the API. If the player is offline, it comes from the browser's copy. When the player returns to a tab, the page loads a board that another device saved in the meantime.

After login, Home and the account page offer to add the guest progress in this browser to the account. Nothing moves until the player agrees. `docs/DECISIONS.md` has the rules for saves that conflict.

## Daily puzzles

When the worker starts, it makes the daily puzzles for today and the next two days. Every minute it makes sure that they are there. `DAILY_DAYS_AHEAD` sets the number of days. It counts today, and the default is 3.

The seeds come from `DAILY_SEED_SECRET`. The value in `.env.example` is for development only. The API and the worker refuse it unless `PUBLIC_URL` is on localhost.

The API serves a daily from 00:00 UTC on its day. It sends the clues and never the seed:

```sh
curl -s localhost:3000/api/daily                        # today's puzzle ids by size
curl -s 'localhost:3000/api/daily?day=2026-10-24'       # an earlier day's
curl -s localhost:3000/api/leaderboards/daily/<puzzle id>
curl -s 'localhost:3000/api/leaderboards/areas/49?level=hard'
```

A ranked attempt needs a logged-in player and two requests:

1. `POST /api/users/<user id>/attempts/<puzzle id>` starts the clock.
2. `POST /api/users/<user id>/attempts/<puzzle id>/finish` with `{"edges": …, "elapsedMs": …}` sends the solved board.

`docs/DECISIONS.md` has the timing rules.

## Tests in a browser

`bun run check` doesn't run these tests. They need Chromium, so install it once:

```sh
cd apps/web && bunx playwright install chromium
```

| Command | What it tests | Needs Garage |
|---|---|---|
| `bun run test:e2e` | The built web app, without an API | No |
| `bun run test:e2e:auth` | Accounts, publishing, saved progress and dailies, with the real API and worker | Yes, except the account test |
| `bun run test:e2e:stories` | One test for each user story in the PRD (§6), on the same stack | Yes |
| `bun run test:perf` | Frame times and the time to first interaction | No |

Tests that need Garage skip themselves when it isn't there. CI runs `test:e2e`.

**`test:e2e`** uses the design kit's phone sizes (360×560 and 390×664) and a desktop. It includes accessibility checks on the main screens in both themes: axe-core's WCAG 2.2 A and AA rules, contrast included. It serves the build on port 4173. To use another port, for example when another checkout runs its tests, set `E2E_PORT`.

**`test:e2e:auth`** starts the API on port 4174 and a worker, with a new database. Set `E2E_AUTH_PORT` to change the port. Its tests do this:

- Account: sign up, get approval, log in, use a reset link and log out.
- Publishing: publish a puzzle from the editor and open its link.
- Progress: play a generated puzzle in one browser, continue in another, and bring a guest's progress into an account.
- Dailies: wait for the worker to make today's puzzles, solve the 5×5 ranked and check its rank.

**`test:e2e:stories`** covers these stories:

- A guest starts a puzzle in one tap on a phone and solves it.
- A player continues on another device.
- A hint names its rule and explains it.
- A ranked solve shows its rank among boards of the same size.
- A creator learns whether a puzzle has one answer, none or several, and publishes it.
- A daily solve starts a streak.

**`test:perf`** slows the CPU down to stand in for a mid-range phone. It measures drawing and zooming on large boards. It also measures the time to first interaction on a slow network, which must stay under 2 s (PRD §10). The results depend on the machine, so run it when nothing else runs. On 2027-01-01 a puzzle took its first move after 1.7 s and Home was ready after 1.7 s (p95). Only the fonts' Latin subsets hold up the first paint (`docs/DECISIONS.md`, "Time to first interaction").

## Scripts

### Every day

| Command | What it does |
|---|---|
| `bun run check` | Runs lint, type checks in every workspace, the API contract check and all tests. CI runs this. |
| `bun run format` | Applies Biome's fixes |
| `bun run lint` | Checks lint and format with Biome |
| `bun run typecheck` | Runs each workspace's `typecheck` script |
| `bun run test` | Runs all tests with `bun test` |
| `bun run dev:web` | Starts the web app's dev server on port 5173 |
| `bun run dev:api` | Starts the HTTP API on port 3000 and restarts it on changes |
| `bun run dev:worker` | Starts the job worker and restarts it on changes |
| `bun run gen:api` | Generates `openapi.yaml` and the API client again from the server's routes |
| `bun run check:api` | Fails if `openapi.yaml` or the API client is out of date. Part of the check. |

The browser tests are [above](#tests-in-a-browser).

### Accounts and data

| Command | What it does |
|---|---|
| `bun run admin <username>` | Approves an account and makes it an admin. `--revoke` takes admin away. |
| `bun run reset-link <username>` | Prints a one-time password reset link |
| `./scripts/backup-sqlite.sh [folder]` | Backs up the SQLite database (see [Backups](OPERATIONS.md#backups)) |
| `bun run reset-puzzles` | Says what a fresh start would delete: every puzzle, daily, result, saved board, report and job, but no account. `--yes` deletes it. |

Before you run `bun run reset-puzzles --yes`, back up the database and the bucket, and stop the API and the worker. The worker makes new dailies when it starts.

### Audits and measurements

`bun run check` runs none of these.

| Command | What it does |
|---|---|
| `bun run audit:deps` | Fails on a known advisory, high or critical, in what `bun.lock` installs. CI runs this on pull requests and once a day. |
| `./scripts/test-under-load.sh [copies] [rounds]` | Runs `bun test` several times at once to find tests that depend on timing |
| `bun run bench:jobs` | Times generations and verifications as the worker runs them. Fails when they miss the budgets of NFR-1. Takes about 3 minutes, or less with `--quick`. |
| `bun run --cwd packages/core bench` | Times puzzle verification on boards from 10×10 to 100×100 |
| `bun run --cwd packages/core bench:generate` | Times puzzle generation on boards from 7×7 to 100×100. Measures loop shape, acceptance, clue density and the rules that hints use. |
| `bun run --cwd packages/core bench:clue-gaps` | On generated puzzles from 5×5 to 20×20, measures which clues the rule solver needs, against how few clues one solution allows |

The last two measure the hard level. `--level=` picks another. `bench:clue-gaps` has three more options: `--rules=` and `--no-lookahead` measure other rules, and `--write-corpus` writes the test corpus again.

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
