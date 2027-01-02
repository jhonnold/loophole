// Deletes every puzzle and everything about puzzles: dailies, attempts, progress, submissions,
// reports, jobs, and the solutions and traces in the blob store. Accounts stay. For a fresh start
// after the generator changes what a level means. The worker makes new dailies when it starts again.
// Back up the database and the bucket first (docs/OPERATIONS.md, "Backups"), and stop the API and the worker.
//   bun run reset-puzzles         say what would be deleted
//   bun run reset-puzzles --yes   delete it
import type { Database } from "bun:sqlite";
import { S3BlobStore } from "../src/adapters/blob/s3-blob-store.ts";
import { openDatabase } from "../src/adapters/db/database.ts";
import { loadConfig } from "../src/config.ts";
import type { BlobStore } from "../src/ports.ts";

/** Every table about puzzles, each before the ones it references. */
const TABLES = [
  "reports",
  "submissions",
  "progress",
  "attempts",
  "dailies",
  "jobs",
  "puzzles",
] as const;

/** How many rows each of the tables holds. */
export function countRows(db: Database): Record<string, number> {
  return Object.fromEntries(
    TABLES.map((t) => [
      t,
      db.query<{ n: number }, []>(`SELECT count(*) AS n FROM ${t}`).get()?.n ?? 0,
    ]),
  );
}

/**
 * Deletes the blobs, then the rows in one transaction. In that order a run that fails half way still
 * has the rows that name the blobs left, so running it again finishes the job. Returns the number of
 * blobs deleted.
 */
export async function resetPuzzles(db: Database, blobs: BlobStore): Promise<number> {
  const keys = db
    .query<{ key: string }, []>(
      "SELECT solution_key AS key FROM puzzles UNION SELECT trace_key FROM puzzles WHERE trace_key IS NOT NULL",
    )
    .all();
  for (const { key } of keys) await blobs.delete(key);
  db.transaction(() => {
    for (const t of TABLES) db.run(`DELETE FROM ${t}`);
  })();
  return keys.length;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.some((a) => a !== "--yes")) {
    console.error("Usage: bun run reset-puzzles [--yes]");
    process.exit(2);
  }
  const config = loadConfig(process.env);
  const db = openDatabase(config.databasePath);
  const users = db.query<{ n: number }, []>("SELECT count(*) AS n FROM users").get()?.n;
  console.log(`${config.databasePath}: ${users} accounts, which stay. Rows to delete:`);
  console.table(countRows(db));
  if (args.includes("--yes")) {
    const blobs = await resetPuzzles(db, new S3BlobStore(config.s3));
    console.log(`Deleted them and ${blobs} blobs.`);
  } else {
    console.log("Nothing deleted. Run it again with --yes to delete them.");
  }
  db.close();
}
