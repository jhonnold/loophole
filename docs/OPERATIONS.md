# Operations

This guide shows how to host Loophole, watch it and back it up. To run it on your machine, see [Development](DEVELOPMENT.md).

- [Production](#production)
- [Puzzles from photos](#puzzles-from-photos)
- [Monitoring](#monitoring)
- [Backups](#backups)

## Production

Loophole is one Docker image with two commands: the API and the worker. The API also serves the built web app. Both run on one host beside Garage, with `compose.prod.yml`.

You choose the host. It needs Docker with Compose, and a reverse proxy with TLS such as Caddy or nginx.

### Install

1. Copy the two settings files:

   ```sh
   cp .env.production.example .env.production
   cp .env.garage.example .env.garage
   ```

2. Set every value in both. Each file says how to make its values.
   - `.env.production` is for the API and the worker. It needs the https `PUBLIC_URL`, a random `DAILY_SEED_SECRET` (`openssl rand -base64 32`) and your own Garage key for the app. Keep the secret private.
   - `.env.garage` is for Garage's own secrets. Only Garage reads it.

   The API and the worker don't start with development values: the development daily secret, Garage's development key or an http `PUBLIC_URL`.

3. Put your own address in the files that search engines and link previews use. No setting changes these: `apps/web/src/lib/site.ts`, `apps/web/src/app.html`, and `robots.txt` and `sitemap.xml` in `apps/web/static/`.

4. Build the image and start Garage. Then create its layout, the app's key and the bucket:

   ```sh
   export COMPOSE_FILE=compose.prod.yml APP_VERSION=$(git rev-parse --short HEAD)
   docker compose build
   docker compose up -d garage
   set -a; . ./.env.production; set +a
   ./scripts/garage-init.sh
   ```

5. Start everything and check it:

   ```sh
   docker compose up -d
   curl -s localhost:3000/api/health/ready   # {"status":"ok","database":true,"blobs":true}
   ```

6. Set up the [reverse proxy](#reverse-proxy).

7. Sign up on the site, then make that account the first admin:

   ```sh
   docker compose exec api bun run admin <username>
   ```

You can also use a published image and skip the build. Every push to main publishes `ghcr.io/jhonnold/loophole:<short sha>` and `:main`. In the Compose file, set `image:` to the tag with the commit and remove `build:`.

### Reverse proxy

**Only the proxy may reach port 3000.** The API trusts the last `X-Forwarded-For` entry, because the Compose file sets `TRUST_PROXY=true`. A client that reaches the API directly can send its own entry and choose the address that its limits count for. For this reason Compose publishes the port on 127.0.0.1 only. If the proxy runs on another machine, publish the port on the private interface that the proxy uses. Never publish it on 0.0.0.0. If you run the API without Compose, bind `HOST` to loopback or the internal network before you set `TRUST_PROXY=true`.

Send the site to `127.0.0.1:3000` with TLS and compression. For Caddy:

```
reverse_proxy 127.0.0.1:3000
encode zstd gzip
```

The site needs HTTPS. The session cookie is always `Secure`. The API also sends `Strict-Transport-Security`, so a browser that has seen the site refuses plain http for a year.

If you turn on [puzzles from photos](#puzzles-from-photos), the proxy needs two more settings.

### Update

Pull the code, then build and start again:

```sh
docker compose build
docker compose up -d
```

`up -d` updates the API and the worker together. Always update both. Each runs the database migrations when it starts, and after a migration the older one can fail a few writes until it is replaced too.

When the worker stops (an update or `docker compose stop`), it lets its current job finish for up to `WORKER_DRAIN_MS`, 60 s by default. The Compose file's `stop_grace_period` is 90 s. A job that still runs after that, such as a large generation, goes back to the queue and starts again on the new worker.

### Limits and data

| Container | Memory | CPUs |
|---|---|---|
| API | 512 MB | 2 |
| Worker | 1 GB | 2 |
| Garage | 512 MB | 1 |

Each container can have 256 processes. If one runs out of memory, Docker restarts it.

The containers have no Linux capabilities, and their file system is read-only. They can write only to the volumes. The API and the worker also have a 64 MB `/tmp` in memory.

The database is `/data/loophole.sqlite` in the `loophole-data` volume. The blobs are in `garage-data` and `garage-meta`.

### Health and logs

- `GET /api/health` says that the process is up.
- `GET /api/health/ready` also checks the database and Garage. It answers 503 when one of them fails. The Compose health checks use this one.

`docker compose logs api` shows the logs, one JSON object per line. Each request has an id, which the API also sends back as `X-Request-Id`. Logs never hold tokens, passwords or sign-up notes.

## Puzzles from photos

Players can make a puzzle from a photo of a printed one. This is optional, and it is off until you set `OPENROUTER_API_KEY`.

The API sends the photo through [OpenRouter](https://openrouter.ai) to a vision model (`PHOTO_MODEL`). It uses only providers that don't keep the photo or train on it. The API stores neither the photo nor the answer.

**Each photo costs money.** The API asks the model five times and compares the answers. That cost about $0.003 a photo when measured. Make a key for this site alone, and give it a daily credit limit at OpenRouter. That limit is the real cap on spending, because the API keeps the limits below in memory and a restart clears them:

| Who | At once | An hour | A day |
|---|---|---|---|
| One player | 1 | 10 | 30 |
| The whole site | 4 | no limit | 100 (`PHOTO_DAILY_LIMIT`) |

Failed photos count too.

The reverse proxy must do two things on `/api/puzzle-photos`:

- wait at least a minute for an answer
- let bodies of 3 MB through

It should also pass a body on as it arrives, so that the API can refuse a photo before all of it is there. Caddy does this. For nginx, set `proxy_request_buffering off`.

To compare models on real photos, use `apps/server/scripts/eval-photo-reader.ts`. Each run costs money.

## Monitoring

The API, the worker and Garage serve Prometheus metrics on ports of their own, which are not part of the public site:

| From | Address in production | Notes |
|---|---|---|
| API | `127.0.0.1:9470/metrics` | |
| Worker | `127.0.0.1:9471/metrics` | Also answers `/health` |
| Garage | `127.0.0.1:3903/metrics` | Needs `Authorization: Bearer <GARAGE_METRICS_TOKEN>` |

In development the API's and the worker's metrics are off. To turn them on, set `API_METRICS_PORT` and `WORKER_METRICS_PORT` in `.env`.

Two files help you start:

- `ops/prometheus.yml` is a sample scrape config for a Prometheus on the same host.
- `ops/alerts.yml` has example alerts for targets that are down, the dailies, the job queue, server errors, rate-limit floods and many auth failures. Those for the dailies fire when today's is missing, the stock is low or generations fail. Those for the queue fire on timeouts, lost jobs and a backlog.

There are no ready-made dashboards. Admins see a summary at `/admin`: the database and Garage checks with their errors, the job queue, the daily stock, recent failed jobs and the versions.

### API metrics

| Metric | What it counts |
|---|---|
| `loophole_http_requests_total{method,route,status}` | Answered requests by route template (`/api/puzzles/:id`). A 429 shows rate limiting. |
| `loophole_http_request_duration_seconds{method,route}` | Time to answer |
| `loophole_auth_failures_total{reason}` | Refused logins, sign-ups by bots, reset links and cross-site requests |
| `loophole_rate_limit_evictions_total` | Rate-limit counters that the API dropped during a flood of new clients |
| `loophole_photo_reads_total{outcome}` | Requests to read a puzzle photo |

The outcomes of a photo are `read`, `not-found`, `sideways`, `wrong-size`, `failed`, `unavailable` and `cancelled` (by the player). `limited` and `busy` are photos that the API refused before it paid for anything.

### Worker metrics

| Metric | What it counts |
|---|---|
| `loophole_jobs_finished_total{kind,status}` | Jobs whose end this worker stored: done, failed or timeout |
| `loophole_job_duration_seconds{kind,status}` | How long those jobs ran |
| `loophole_jobs_lost_total` | Jobs that failed for good because their worker stopped on every attempt |
| `loophole_jobs{status}` | Jobs in the queue and jobs that run now |
| `loophole_daily_days_stocked{size}` | Days in a row, from today, that have their daily puzzle. 0 means that today's is missing. |
| `loophole_daily_generation_failures_total{size}` | Daily generations that failed and will run again |
| `loophole_submissions{verdict}` | Decided player submissions by verdict (PRD §10: the share rejected as `unknown`) |

Lost jobs are not in `loophole_jobs_finished_total`. When recovery takes a job back, the worker counts that job after it runs again.

Both the API and the worker also export `loophole_build_info{version,runtime}`, which says which build runs, and the standard process metrics (CPU, memory, event loop).

## Backups

**Back up the database first and the bucket second.** The database points at blobs in Garage, which hold each puzzle's solution and solver steps. The server writes a blob before the row that points at it, and blobs never change. In this order, every puzzle in the database backup has its blobs in the bucket backup.

If a puzzle's blobs are lost, you can still play it, but its hints and ranked checks fail.

### Database

```sh
./scripts/backup-sqlite.sh [folder]
```

The script copies the database with SQLite's `VACUUM INTO`, while the API and the worker continue to run. It checks the copy and writes it to the folder with gzip. The default folder is `backups/`. It keeps the newest 14 copies, or as many as you set in `KEEP`.

In production, set `COMPOSE_FILE=compose.prod.yml`. For example, for a daily backup with cron:

```sh
15 3 * * * cd /srv/loophole && COMPOSE_FILE=compose.prod.yml ./scripts/backup-sqlite.sh /srv/backups/loophole
```

### Bucket

Make a read-only key once. The first command prints its key id and secret key:

```sh
docker compose exec garage /garage key create loophole-backup
docker compose exec garage /garage bucket allow --read loophole --key <key id>
```

Then copy the bucket with rclone over the Compose network:

```sh
docker run --rm --network loophole-prod_default -v /srv/backups/loophole-blobs:/data rclone/rclone:1.75.1 \
  sync :s3:loophole /data --s3-provider Other --s3-endpoint http://garage:3900 --s3-region garage \
  --s3-access-key-id <key id> --s3-secret-access-key <secret key>
```

You can also stop Garage and archive the `garage-data` and `garage-meta` volumes. Garage itself saves a snapshot of its metadata every 6 hours in `/var/lib/garage/meta/snapshots` (`infra/garage/garage.prod.toml`).

### Restore the database

Stop the API and the worker, put the backup in place, and start them again:

```sh
export COMPOSE_FILE=compose.prod.yml
docker compose stop api worker
docker compose run --rm -T --no-deps api bun apps/server/scripts/restore-db.ts - \
  </srv/backups/loophole/loophole-<time>.sqlite.gz
docker compose start api worker
```

The shell streams the backup into the container, so the container's user doesn't need permission to read the file.

In development, stop the dev servers and run this. It restores to `DATABASE_PATH`:

```sh
bun apps/server/scripts/restore-db.ts backups/loophole-<time>.sqlite.gz
```
