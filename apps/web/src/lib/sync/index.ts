import { createApiClient, type Schemas } from "@loophole/api-client";
import { createGrid, encodeEdges, type Grid } from "@loophole/core";
import type { AuthState } from "../auth/auth.ts";
import { auth } from "../auth/index.ts";
import { browserStorage, createProgressStore } from "../game/progress.ts";
import { guestSaves, type ImportSummary, importGuestSaves } from "./guest.ts";
import { openSaves as open, type PuzzleSaves, settled } from "./saves.ts";
import {
  createProgressSync,
  forgetSynced,
  forgetUser,
  type ProgressPage,
  type ProgressSync,
  type RemoteListener,
} from "./sync.ts";

export type { PuzzleSaves } from "./saves.ts";
export type { ProgressPage } from "./sync.ts";

// The app's saved progress: guest storage for guests, and for a logged-in player one
// ProgressSync, replaced whenever the logged-in account changes.

const client = createApiClient();
const storage = browserStorage();
const guest = createProgressStore(storage);
let current: ProgressSync | null = null;

/** A random id for this browser, kept in storage (a new one per page if storage is blocked). */
function deviceId(): string {
  const key = "loophole:device";
  try {
    const id = storage?.getItem(key);
    if (id) return id;
    const fresh = crypto.randomUUID();
    storage?.setItem(key, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}
const device = deviceId();

function syncFor(state: AuthState): ProgressSync | null {
  if (state.status !== "user") {
    current?.close();
    current = null;
    return null;
  }
  if (current?.userId !== state.user.id) {
    current?.close();
    current = createProgressSync({
      client,
      storage,
      userId: state.user.id,
      device,
      // The session ended or changed in another tab: find out who is logged in now.
      onAuthLost: () => void auth.refresh(),
    });
  }
  return current;
}

// Saves made offline, or before a page closed, go out once the account is known again.
auth.subscribe((state) => {
  if (state.status !== "loading") void syncFor(state)?.pushPending();
});
if (typeof window !== "undefined") {
  window.addEventListener("online", () => void current?.pushPending());
}

async function account(): Promise<ProgressSync | null> {
  return syncFor(await settled(auth));
}

/** Saving and restoring one puzzle for the play screen. */
export function openSaves(puzzleId: string, grid: Grid, onremote: RemoteListener): PuzzleSaves {
  return open({ account, guest }, puzzleId, grid, onremote);
}

/** A puzzle's saved board on this device, for a list: the account's copy, or the guest's. */
export async function localBoard(
  puzzleId: string,
  width: number,
  height: number,
): Promise<Schemas["SavedBoard"] | null> {
  const grid = createGrid(width, height);
  const sync = await account();
  const saved = sync === null ? guest.load(puzzleId, grid) : sync.peek(puzzleId, grid);
  if (saved === null) return null;
  return { edges: encodeEdges(saved.edges), elapsedMs: saved.elapsedMs, solved: saved.solved };
}

/**
 * The logged-in account's `limit` most recent unsolved puzzles from the server, with how many there
 * are in all; null for a guest or when the server can't be reached.
 */
export async function inProgress(limit: number): Promise<ProgressPage | null> {
  return (await account())?.list(limit) ?? null;
}

/** Forgets a puzzle's saved board on this device and on the account (Put away on the desk). */
export async function dropProgress(puzzleId: string): Promise<void> {
  (await account())?.clear(puzzleId);
}

/** How many guest saves in this browser could be brought into an account. */
export function importableGuestSaves(): number {
  return guestSaves(storage).length;
}

/**
 * Brings this browser's guest saves into the account logged in as `userId`, only when the player
 * asks. Refuses if that is no longer who is logged in.
 */
export async function importGuestProgress(userId: string): Promise<ImportSummary> {
  const sync = await account();
  if (sync === null || sync.userId !== userId) {
    return { imported: 0, kept: 0, skipped: 0, failed: true };
  }
  return importGuestSaves((id, saved) => sync.importGuest(id, saved), storage);
}

function stopSync(userId: string): void {
  if (current?.userId !== userId) return;
  current.close();
  current = null;
}

/** After logout: drops this browser's copy of the account's synced boards, keeping unsent saves. */
export function forgetSyncedProgress(userId: string): void {
  stopSync(userId);
  forgetSynced(storage, userId);
}

/** Removes this device's copy of a deleted account's progress (NFR-6). */
export function forgetAccount(userId: string): void {
  stopSync(userId);
  forgetUser(storage, userId);
}
