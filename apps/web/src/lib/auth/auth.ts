import type { ApiClient, Schemas } from "@loophole/api-client";
import { type Readable, writable } from "svelte/store";

export type User = Schemas["User"];

/** Who is using the app. "loading" until the first answer from the API. */
export type AuthState =
  | { readonly status: "loading" }
  | { readonly status: "guest" }
  | { readonly status: "user"; readonly user: User };

/** Outcome of an account action, with a message to show when it failed. */
export type AuthResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface SignUp {
  readonly username: string;
  readonly password: string;
  /** The hidden field: empty unless a bot filled in the form. */
  readonly topic: string;
}

/** The logged-in user as a store, plus the account actions (PRD FR-18 to FR-20, NFR-6). */
export interface Auth extends Readable<AuthState> {
  /** Asks the API who is logged in. Anything but an answer (no server, say) counts as a guest. */
  refresh(): Promise<void>;
  /** Asks for an account, which then waits for an admin. Doesn't log in. */
  signUp(request: SignUp): Promise<AuthResult>;
  logIn(username: string, password: string): Promise<AuthResult>;
  logOut(): Promise<AuthResult>;
  resetPassword(token: string, password: string): Promise<AuthResult>;
  /** Deletes the account, confirmed by its password. */
  deleteAccount(password: string): Promise<AuthResult>;
}

export const OFFLINE = "Couldn't reach the server. Check your connection and try again.";
const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const TOO_MANY_SIGN_UPS = "Too many sign-ups from your connection. Try again later.";

/** The message for a failed request, from its problem details; `tooMany` is the one for a 429. */
export function failureMessage(status: number, problem: unknown, tooMany = TOO_MANY): string {
  if (status === 429) return tooMany;
  const p = (problem ?? {}) as { title?: unknown; detail?: unknown };
  if (status === 400 && p.title === "Invalid request") return "Check the form and try again.";
  if (typeof p.detail === "string") return p.detail;
  if (typeof p.title === "string") return p.title;
  return `Something went wrong (HTTP ${status}).`;
}

/** The token in a reset link's fragment (`#token=…`), or null. */
export function tokenFromHash(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return token === null || token === "" ? null : token;
}

/** Sends a request whose answer has nothing to read; `tooMany` is the message for a 429. */
export async function run(
  request: () => Promise<{ response: Response; error?: unknown }>,
  tooMany?: string,
): Promise<AuthResult> {
  try {
    const { response, error } = await request();
    return response.ok
      ? { ok: true }
      : { ok: false, message: failureMessage(response.status, error, tooMany) };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

export function createAuth(client: ApiClient): Auth {
  const state = writable<AuthState>({ status: "loading" });
  const guest = () => state.set({ status: "guest" });

  async function refresh(): Promise<void> {
    try {
      const { data } = await client.GET("/api/session");
      if (data?.user) state.set({ status: "user", user: data.user });
      else guest();
    } catch {
      guest();
    }
  }

  return {
    subscribe: state.subscribe,
    refresh,

    signUp: (request) =>
      run(() => client.POST("/api/auth/signup", { body: request }), TOO_MANY_SIGN_UPS),

    async logIn(username, password) {
      try {
        const { data, error, response } = await client.POST("/api/auth/login", {
          body: { username, password },
        });
        if (data === undefined)
          return { ok: false, message: failureMessage(response.status, error) };
        state.set({ status: "user", user: data });
        return { ok: true };
      } catch {
        return { ok: false, message: OFFLINE };
      }
    },

    async logOut() {
      // Only a logout the server confirmed ends the local login; otherwise the cookie may still work.
      const result = await run(() => client.POST("/api/auth/logout"));
      if (result.ok) guest();
      return result;
    },

    async resetPassword(token, password) {
      const result = await run(() =>
        client.POST("/api/auth/reset-password", { body: { token, password } }),
      );
      // A reset logs its account out everywhere, but this browser may be logged in to another one.
      if (result.ok) await refresh();
      return result;
    },

    async deleteAccount(password) {
      const result = await run(() => client.DELETE("/api/account", { body: { password } }));
      if (result.ok) guest();
      return result;
    },
  };
}
