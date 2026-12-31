import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { E2E_AUTH_PORT } from "./ports.ts";

// The settings of the stack that playwright.auth.config.ts starts, shared with the server scripts
// the tests run on its database (accounts.ts).

// A fresh database file for every run, shared by the API and the worker. Playwright loads this
// file in the runner and again in each worker process; the runner makes the folder once and the
// child processes inherit it, and globalTeardown removes it.
process.env.LOOPHOLE_E2E_DIR ??= mkdtempSync(join(tmpdir(), "loophole-e2e-"));

export const AUTH_ENV = {
  DATABASE_PATH: join(process.env.LOOPHOLE_E2E_DIR, "e2e.sqlite"),
  PUBLIC_URL: `http://localhost:${E2E_AUTH_PORT}`,
  // An address gets 3 sign-ups a day, and every test comes from this machine: each sign-up sends an
  // X-Forwarded-For of its own.
  TRUST_PROXY: "true",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1025",
  // Garage's development bucket and key (scripts/garage-init.sh, .env.example).
  S3_ENDPOINT: "http://localhost:3900",
  S3_REGION: "garage",
  S3_BUCKET: "loophole-dev",
  S3_ACCESS_KEY_ID: "GK1a2b3c4d5e6f708192a3b4c5",
  S3_SECRET_ACCESS_KEY: "8b339f8231fe89196b07eb8766bf6f079805f64a9be09934697b94e0b1aa0a0b",
  // Today's daily puzzles only, so the worker is soon free for the tests' own jobs.
  DAILY_DAYS_AHEAD: "1",
  // No metrics listeners: a developer's .env may turn them on for the dev servers' ports.
  API_METRICS_PORT: "0",
  WORKER_METRICS_PORT: "0",
};
