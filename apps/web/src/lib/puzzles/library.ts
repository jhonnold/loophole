import type { ApiClient, Schemas } from "@loophole/api-client";
import type { Choice } from "./tags.ts";

export type LibraryEntry = Schemas["PuzzleSummary"];
export type LibraryPage = Schemas["PuzzleList"];

/** The puzzle library: `GET /api/puzzles`. */
export function createLibrary(client: ApiClient) {
  return {
    /**
     * The puzzles from `offset` that match what is picked. Null when the server can't be reached or
     * refuses, as it does a guest who asks for a status or their own puzzles.
     */
    async page(
      { kind, status, size, level }: Omit<Choice, "page">,
      offset: number,
      limit: number,
    ): Promise<LibraryPage | null> {
      try {
        const { data } = await client.GET("/api/puzzles", {
          params: { query: { kind, status, size, level, offset, limit } },
        });
        return data ?? null;
      } catch {
        return null;
      }
    },
  };
}
