import type { ApiClient, Schemas } from "@loophole/api-client";
import { run } from "../auth/auth.ts";

export type ReportedPuzzle = Schemas["ReportedPuzzle"];

/** Reporting puzzles, and the admins' side of reports (PRD FR-28). */
export function createReports(client: ApiClient) {
  return {
    report: (puzzleId: string, reason: string) =>
      run(() =>
        client.POST("/api/puzzles/{id}/report", {
          params: { path: { id: puzzleId } },
          body: { reason },
        }),
      ),

    /** Reported puzzles for an admin, or null when they can't be read (not an admin, offline). */
    async list(): Promise<ReportedPuzzle[] | null> {
      try {
        const { data } = await client.GET("/api/admin/reports");
        return data?.items ?? null;
      } catch {
        return null;
      }
    },

    unpublish: (puzzleId: string) =>
      run(() =>
        client.POST("/api/admin/puzzles/{id}/unpublish", { params: { path: { id: puzzleId } } }),
      ),

    dismiss: (puzzleId: string) =>
      run(() =>
        client.DELETE("/api/admin/puzzles/{id}/reports", { params: { path: { id: puzzleId } } }),
      ),
  };
}
