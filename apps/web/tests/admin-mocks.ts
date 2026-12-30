import type { Schemas } from "@loophole/api-client";
import type { Page } from "@playwright/test";
import { USER } from "./daily-mocks.ts";

// A stand-in for the admin API, so the admin page can be checked with no server.

/** Built per call, so the ages it implies are measured from when the test runs, not from import. */
function health(): Schemas["AdminHealth"] {
  return {
    database: { ok: true, ms: 1, error: null },
    blobs: { ok: false, ms: 2000, error: "No answer within 2000 ms" },
    jobs: { queued: 2, running: 1, oldestQueuedAt: new Date(Date.now() - 125_000).toISOString() },
    dailies: [
      { size: 5, days: 3 },
      { size: 10, days: 3 },
      { size: 20, days: 1 },
      { size: 40, days: 0 },
    ],
    failures: [
      {
        id: "j9",
        kind: "generate",
        status: "timeout",
        error: "Stopped after the 60 s time limit.",
        finishedAt: new Date(Date.now() - 600_000).toISOString(),
      },
    ],
    versions: { app: "4f8cb61", generator: "1", runtime: "bun 1.3.13" },
    startedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  };
}

/** Logs in as an admin; two players wait for approval, and there are no reports. */
export async function mockAdminApi(page: Page) {
  let waiting: Schemas["Signup"][] = [
    {
      id: "w1",
      username: "tsuru",
      createdAt: new Date(Date.now() - 2 * 86_400_000 - 60_000).toISOString(),
    },
    {
      id: "w2",
      username: "buy_cheap_loops",
      createdAt: new Date(Date.now() - 300_000).toISOString(),
    },
  ];
  await page.route("**/api/admin/signups", (route) => route.fulfill({ json: { items: waiting } }));
  // Approve (POST …/approve) and decline (DELETE) both take the sign-up off the list.
  await page.route("**/api/admin/signups/**", (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[4];
    waiting = waiting.filter((s) => s.id !== id);
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/admin/reset-links", (route) => {
    const { username } = route.request().postDataJSON() as { username: string };
    if (username !== "kuroneko") {
      const detail = "No approved account has this username.";
      const json = { title: "Account not found", status: 404, detail };
      return route.fulfill({ status: 404, contentType: "application/problem+json", json });
    }
    return route.fulfill({
      status: 201,
      json: {
        username,
        url: `http://localhost/reset-password#token=${"t".repeat(43)}`,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      },
    });
  });
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { user: { ...USER, isAdmin: true } } }),
  );
  await page.route("**/api/admin/health", (route) => route.fulfill({ json: health() }));
  await page.route("**/api/admin/reports", (route) => route.fulfill({ json: { items: [] } }));
}
