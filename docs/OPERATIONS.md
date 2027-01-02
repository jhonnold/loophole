# Operations

How to host Loophole, watch it and back it up. To run it on your machine, see [Development](DEVELOPMENT.md).

## Production

Loophole runs as one Docker image with two commands, the API (which also serves the built web app) and the worker, next to Garage, all on one host with `compose.prod.yml`. Hosting is up to you (PRD §14); the host needs Docker with Compose and a TLS reverse proxy such as Caddy or nginx. Every push to main also publishes the image as `ghcr.io/jhonnold/loophole:<short sha>` (and `:main`), for a deployment that pulls a pinned image instead of building one: set `image:` to that tag and drop `build:`.

1. Copy `.env.production.example` to `.env.production` and `.env.garage.example` to `.env.garage`, and fill in every value: in the first, the https `PUBLIC_URL`, a random `DAILY_SEED_SECRET` and a Garage key of your own for the app; in the second, Garage's own secrets (each file says how to make its values). The address that search engines and link previews are given is not a setting: for a site of your own, change it in `apps/web/src/lib/site.ts`, `apps/web/src/app.html` and `apps/web/static/` (`robots.txt`, `sitemap.xml`). Only the API and the worker read `.env.production`, and only Garage reads `.env.garage`. The API and the worker refuse to start with development values (the development daily secret, Garage's development key, an http `PUBLIC_URL`).
2. Build the image and start Garage, then create its layout, the app's key and bucket:

   ```sh
   export COMPOSE_FILE=compose.prod.yml APP_VERSION=$(git rev-parse --short HEAD)
   docker compose build
   docker compose up -d garage
   set -a; . ./.env.production; set +a
   ./scripts/garage-init.sh
   ```

3. Start everything and check it:

   ```sh
   docker compose up -d
   curl -s localhost:3000/api/health/ready   # {"status":"ok","database":true,"blobs":true}
   docker compose exec api bun run admin <username>   # after signing up: the site's first admin
   ```

4. Point the reverse proxy at `127.0.0.1:3000` with TLS (browsers that have seen the site refuse plain http for a year, by its `Strict-Transport-Security` header) and compression on (for Caddy: `reverse_proxy 127.0.0.1:3000` and `encode zstd gzip`). The API trusts the last `X-Forwarded-For` entry (`TRUST_PROXY=true` in the Compose file), so nothing but the proxy may reach port 3000: Compose publishes it on 127.0.0.1 only. If the proxy runs on another machine, publish it on the private interface the proxy uses, never on 0.0.0.0.

The containers run with a read-only file system (only the volumes, and a 64 MB `/tmp` in memory for the API and the worker, can be written), without Linux capabilities, and with limits: 512 MB and 2 CPUs for the API, 1 GB and 2 CPUs for the worker, 512 MB and 1 CPU for Garage, 256 processes each. Docker restarts one that runs out of memory.

The database lives in the `loophole-data` volume (`/data/loophole.sqlite`), blobs in `garage-data` and `garage-meta`. To update, pull the code, run `docker compose build` and `docker compose up -d`; migrations run when the API and the worker start, so update both together (`up -d` does): a migration can leave the older of the two failing a few writes until it too is replaced. Stopping the worker (a deploy, `docker compose stop`) lets the job it is running finish for up to `WORKER_DRAIN_MS` (60 s by default; the Compose file's `stop_grace_period` is 90 s); a job still running then, such as a large generation, goes back to the queue and starts again on the new worker. `GET /api/health` says the process is up; `GET /api/health/ready` also checks the database and Garage and answers 503 when either fails, which the Compose health checks use. Logs are one JSON object per line (`docker compose logs api`), with a request id that the API also sends back as `X-Request-Id`; they never hold tokens, passwords or sign-up notes.

## Puzzles from photos

Reading a puzzle from a photo is optional and off until `OPENROUTER_API_KEY` is set. The API sends the photo to a vision model through [OpenRouter](https://openrouter.ai) (`PHOTO_MODEL`), only to providers that don't keep or train on it, and stores neither the photo nor the answer. It asks five times for each photo and compares the answers, which came to about $0.003 a photo when measured. Each one costs money, so:

- make a key for this site alone and give it a daily credit limit at OpenRouter. That is the real cap on spending: the limits below are counted in memory and start again when the API restarts;
- a player may have one photo read at a time, 10 an hour and 30 a day, and the site four at a time and `PHOTO_DAILY_LIMIT` (100) a day. Failed ones count.

A reverse proxy in front of the API must wait at least a minute for an answer and let 3 MB bodies through on `/api/puzzle-photos`. It should pass them on as they arrive, as Caddy does (nginx: `proxy_request_buffering off`), so a refused photo needn't arrive whole. To compare models on real photos, see `apps/server/scripts/eval-photo-reader.ts` (each run is paid).

## Monitoring

The API and the worker each serve Prometheus metrics on a port of their own, off the public site: in `compose.prod.yml` the API's on `127.0.0.1:9470/metrics` and the worker's on `127.0.0.1:9471/metrics` (the worker's also answers `/health`). In development they are off; set `API_METRICS_PORT` and `WORKER_METRICS_PORT` in `.env` to turn them on. Garage's own metrics are on its admin port, `127.0.0.1:3903/metrics`, with `Authorization: Bearer <GARAGE_METRICS_TOKEN>`.

| Metric | From | What it counts |
|---|---|---|
| `loophole_http_requests_total{method,route,status}` | API | Answered requests by route template (`/api/puzzles/:id`), so 429s show rate limiting |
| `loophole_http_request_duration_seconds{method,route}` | API | Time to answer |
| `loophole_auth_failures_total{reason}` | API | Refused logins, sign-ups by bots, reset links and cross-site requests |
| `loophole_rate_limit_evictions_total` | API | Rate-limit counters dropped during a flood of new clients |
| `loophole_photo_reads_total{outcome}` | API | Requests to read a puzzle photo: `read`, `not-found`, `sideways`, `wrong-size`, `failed`, `unavailable`, `cancelled` by the player, and `limited` or `busy` for those refused before anything was paid for |
| `loophole_jobs_finished_total{kind,status}`, `loophole_job_duration_seconds{kind,status}` | worker | Jobs whose end this worker stored (done, failed, timeout) and how long they ran; a job taken back by recovery is counted when it is run again |
| `loophole_jobs_lost_total` | worker | Jobs failed for good because their worker stopped on every attempt. Not in `loophole_jobs_finished_total`, which counts only the ends this worker stored |
| `loophole_jobs{status}` | worker | Jobs queued and running now |
| `loophole_daily_days_stocked{size}` | worker | Days in a row, from today, whose daily puzzle is generated (0: today's is missing) |
| `loophole_daily_generation_failures_total{size}` | worker | Daily generations that failed and will be retried |
| `loophole_submissions{verdict}` | worker | Decided player submissions by verdict (PRD §10: the share rejected as `unknown`) |
| `loophole_build_info{version,runtime}` | both | Which build is running |

Both also export the standard process metrics (CPU, memory, event loop). `ops/prometheus.yml` is a sample scrape config for a Prometheus on the same host and `ops/alerts.yml` has example alerts (a target down, today's daily missing or the stock low, daily generations failing, job timeouts, jobs lost on their last attempt, a queue backlog, server errors, rate-limit floods, many auth failures). Dashboards are left to you. Admins also see a summary at `/admin`: the database and Garage checks with their errors, the job queue, the daily stock, recent failed jobs and the versions.

## Backups

`./scripts/backup-sqlite.sh [folder]` copies the database while the API and the worker keep running (SQLite's `VACUUM INTO`), checks the copy and gzips it into the folder (`backups/` by default), keeping the newest 14 (`KEEP` to change). Run it with `COMPOSE_FILE=compose.prod.yml` in production, for example daily from cron:

```sh
15 3 * * * cd /srv/loophole && COMPOSE_FILE=compose.prod.yml ./scripts/backup-sqlite.sh /srv/backups/loophole
```

To restore, stop the API and the worker, put the backup in place and start them again:

```sh
export COMPOSE_FILE=compose.prod.yml
docker compose stop api worker
docker compose run --rm -T --no-deps api bun apps/server/scripts/restore-db.ts - \
  </srv/backups/loophole/loophole-<time>.sqlite.gz
docker compose start api worker
```

The backup is streamed into the container, so it needs no read access for the container's user.

In development, `bun apps/server/scripts/restore-db.ts backups/loophole-<time>.sqlite.gz` does the same for `DATABASE_PATH`, with the dev servers stopped.

Garage holds each puzzle's solution and solver steps, which the database points at. Blobs are written before the row that points at them and never change, so back the database up first and the bucket second: every puzzle in that database backup then has its blobs in the bucket backup. Copy the bucket with rclone over the Compose network, with a read-only key made once:

```sh
docker compose exec garage /garage key create loophole-backup          # note its Key ID and Secret key
docker compose exec garage /garage bucket allow --read loophole --key <key id>
docker run --rm --network loophole-prod_default -v /srv/backups/loophole-blobs:/data rclone/rclone:1.75.1 \
  sync :s3:loophole /data --s3-provider Other --s3-endpoint http://garage:3900 --s3-region garage \
  --s3-access-key-id <key id> --s3-secret-access-key <secret key>
```

Or stop Garage and archive the `garage-data` and `garage-meta` volumes. `infra/garage/garage.prod.toml` also has Garage snapshot its metadata every 6 hours under `/var/lib/garage/meta/snapshots`. A puzzle whose blobs are lost still plays, but its hints and ranked checks fail.
