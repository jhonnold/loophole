import { defineConfig } from "@playwright/test";
import { AUTH_ENV } from "./tests/auth-env.ts";
import { E2E_AUTH_PORT } from "./tests/ports.ts";

// End-to-end tests of accounts, publishing and saved progress against the real API, which also
// serves the built app (as in production), and the job worker, with the settings in
// tests/auth-env.ts. Publishing, progress and daily puzzles need Garage (`docker compose up -d`);
// those tests skip themselves without it. Run with `bun run test:e2e:auth` from this package; set
// E2E_AUTH_PORT to serve on another port than 4174.

export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.auth-e2e.ts",
  globalTeardown: "./tests/auth-teardown.ts",
  reporter: "list",
  use: {
    baseURL: `http://localhost:${E2E_AUTH_PORT}`,
    browserName: "chromium",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      // From the repo root, like the other server scripts.
      command: "bun run build && cd ../.. && bun apps/server/src/api/main.ts",
      url: `http://localhost:${E2E_AUTH_PORT}/api/health`,
      reuseExistingServer: false,
      env: { ...AUTH_ENV, PORT: String(E2E_AUTH_PORT), WEB_DIR: "apps/web/build" },
    },
    {
      command: "cd ../.. && bun apps/server/src/worker/main.ts",
      wait: { stdout: /polling for jobs/ },
      reuseExistingServer: false,
      env: AUTH_ENV,
    },
  ],
});
