import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { type APIRequestContext, expect, type Page, request } from "@playwright/test";
import { AUTH_ENV } from "./auth-env.ts";

// Accounts for the end-to-end tests on the real API: sign-up, and approval by an admin made with
// the server's own script.

export const PASSWORD = "hunter22-e2e";

/** Whether `url` answers at all within two seconds. */
async function reachable(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) });
    return true;
  } catch {
    return false;
  }
}

/** Whether Garage, which holds the puzzles' solutions, runs. */
export const garageRuns = () => reachable("http://localhost:3903/health");
export const NEEDS_GARAGE = "needs Garage (docker compose up -d, scripts/garage-init.sh)";

export function newUsername(): string {
  return `e2e-${crypto.randomUUID().slice(0, 12)}`;
}

/** Makes a sign-up come from an address of its own (`TRUST_PROXY` in auth-env.ts). */
export function ownAddress(): { "X-Forwarded-For": string } {
  return { "X-Forwarded-For": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}` };
}

async function signUp(api: APIRequestContext): Promise<string> {
  const username = newUsername();
  const res = await api.post("/api/auth/signup", {
    data: { username, password: PASSWORD },
    headers: ownAddress(),
  });
  expect(res.status()).toBe(204);
  return username;
}

/** A new admin's username, made as on a new site: `bun run admin` approves the first sign-up. */
export async function newAdmin(api: APIRequestContext): Promise<string> {
  const username = await signUp(api);
  execFileSync("bun", ["run", "admin", username], {
    cwd: new URL("../../..", import.meta.url).pathname,
    env: { ...process.env, ...AUTH_ENV },
  });
  return username;
}

let admin: Promise<APIRequestContext> | null = null;

/** An admin's logged-in API client, one for each Playwright worker. */
async function adminApi(): Promise<APIRequestContext> {
  const api = await request.newContext({ baseURL: AUTH_ENV.PUBLIC_URL });
  await logInApi(api, await newAdmin(api));
  return api;
}

/** Signs up through the API and has an admin approve it. Returns the username. */
export async function newPlayer(api: APIRequestContext): Promise<string> {
  const username = await signUp(api);
  admin ??= adminApi();
  const boss = await admin;
  const { items } = (await (await boss.get("/api/admin/signups")).json()) as {
    items: { id: string; username: string }[];
  };
  const id = items.find((s) => s.username === username)?.id;
  expect((await boss.post(`/api/admin/signups/${id}/approve`)).status()).toBe(204);
  return username;
}

/** Logs in through the API. */
export async function logInApi(api: APIRequestContext, username: string): Promise<void> {
  const data = { username, password: PASSWORD };
  expect((await api.post("/api/auth/login", { data })).status()).toBe(200);
}

/** Fills in and sends the login page, as a player would; the caller checks how it went. */
export async function logIn(page: Page, username: string, password = PASSWORD): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/** Logs in through the login page and waits until the app shows it. */
export async function logInPlayer(page: Page, username: string): Promise<void> {
  await logIn(page, username);
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Account" })).toBeVisible();
}
