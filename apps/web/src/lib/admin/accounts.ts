import type { ApiClient, Schemas } from "@loophole/api-client";
import { failureMessage, OFFLINE, run } from "../auth/auth.ts";

export type Signup = Schemas["Signup"];
export type ResetLink = Schemas["ResetLink"];

/** The admins' side of accounts: answering sign-ups and making reset links (PRD FR-19, FR-20). */
export function createAdminAccounts(client: ApiClient) {
  return {
    /** The sign-ups waiting for an admin, or null when they can't be read (not an admin, offline). */
    async waiting(): Promise<Signup[] | null> {
      try {
        return (await client.GET("/api/admin/signups")).data?.items ?? null;
      } catch {
        return null;
      }
    },

    /** Fails for a sign-up that no longer waits: it may have been declined, or have expired. */
    approve: (id: string) =>
      run(() => client.POST("/api/admin/signups/{id}/approve", { params: { path: { id } } })),

    /** A 404 is fine: the sign-up doesn't wait any more. */
    decline: (id: string) =>
      run(async () => {
        const result = await client.DELETE("/api/admin/signups/{id}", { params: { path: { id } } });
        return result.response.status === 404 ? { response: new Response() } : result;
      }),

    /** A new one-time link that sets a password for `username`; their earlier one stops working. */
    async resetLink(
      username: string,
    ): Promise<{ ok: true; link: ResetLink } | { ok: false; message: string }> {
      try {
        const { data, error, response } = await client.POST("/api/admin/reset-links", {
          body: { username },
        });
        return data === undefined
          ? { ok: false, message: failureMessage(response.status, error) }
          : { ok: true, link: data };
      } catch {
        return { ok: false, message: OFFLINE };
      }
    },
  };
}
