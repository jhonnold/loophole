import type { KeyValueStorage } from "./game/progress.ts";

/**
 * The player's play settings (FR-33), kept in this browser like the theme. "live" shows rule breaks
 * as they happen; "ask" hides them until the player presses Check.
 */
export interface PlaySettings {
  /** Cross a clue's other sides once it has all its lines. */
  readonly crossClues: boolean;
  /** Cross a dot's other edges once two lines meet there. */
  readonly crossDots: boolean;
  readonly mistakes: "live" | "ask";
}

// The crosses are off until the player turns them on: they change how a tap plays.
export const DEFAULT_SETTINGS: PlaySettings = {
  crossClues: false,
  crossDots: false,
  mistakes: "live",
};

export const SETTINGS_KEY = "loophole:settings";

/** The saved settings; a missing or bad field takes its default. */
export function readSettings(storage: KeyValueStorage | null): PlaySettings {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? "{}");
    if (typeof parsed === "object" && parsed !== null) saved = parsed as Record<string, unknown>;
  } catch {
    // Storage blocked or unreadable: the defaults.
  }
  return {
    crossClues:
      typeof saved.crossClues === "boolean" ? saved.crossClues : DEFAULT_SETTINGS.crossClues,
    crossDots: typeof saved.crossDots === "boolean" ? saved.crossDots : DEFAULT_SETTINGS.crossDots,
    mistakes:
      saved.mistakes === "live" || saved.mistakes === "ask"
        ? saved.mistakes
        : DEFAULT_SETTINGS.mistakes,
  };
}

export function saveSettings(storage: KeyValueStorage | null, settings: PlaySettings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // The settings still apply for this visit.
  }
}
