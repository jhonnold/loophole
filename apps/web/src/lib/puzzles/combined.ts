import type { PuzzleSource } from "./source.ts";

/**
 * The built-in puzzles first, then the server's. Built-in ids are looked up locally, so they keep
 * working (and the end-to-end and frame-time tests keep their boards) with no server running.
 * Lists of puzzles don't come through here: the server stores the built-in puzzles too, and lists
 * them with the rest.
 */
export function withServer(local: PuzzleSource, server: PuzzleSource): PuzzleSource {
  return {
    async get(id) {
      return (await local.get(id)) ?? (await server.get(id));
    },
    async hint(id, puzzle, edges) {
      const source = (await local.get(id)) !== null ? local : server;
      return source.hint(id, puzzle, edges);
    },
  };
}
