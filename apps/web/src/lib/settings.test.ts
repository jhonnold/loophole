import { expect, test } from "bun:test";
import { DEFAULT_SETTINGS, readSettings, SETTINGS_KEY, saveSettings } from "./settings.ts";
import { memoryStorage } from "./test-support/memory-storage.ts";

test("defaults to both crosses off and mistakes as they happen", () => {
  expect(readSettings(memoryStorage())).toEqual({
    crossClues: false,
    crossDots: false,
    mistakes: "live",
  });
  expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
});

test("remembers what was saved", () => {
  const s = memoryStorage();
  saveSettings(s, { crossClues: false, crossDots: true, mistakes: "ask" });
  expect(readSettings(s)).toEqual({ crossClues: false, crossDots: true, mistakes: "ask" });
});

test("a bad or missing field takes its default", () => {
  const s = memoryStorage();
  s.data.set(
    SETTINGS_KEY,
    JSON.stringify({ crossClues: "no", mistakes: "sometimes", crossDots: true }),
  );
  expect(readSettings(s)).toEqual({ crossClues: false, crossDots: true, mistakes: "live" });
  s.data.set(SETTINGS_KEY, "not json");
  expect(readSettings(s)).toEqual(DEFAULT_SETTINGS);
  s.data.set(SETTINGS_KEY, "null");
  expect(readSettings(s)).toEqual(DEFAULT_SETTINGS);
});

test("storage that throws never breaks play", () => {
  const broken = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {},
  };
  expect(readSettings(broken)).toEqual(DEFAULT_SETTINGS);
  expect(() => saveSettings(broken, DEFAULT_SETTINGS)).not.toThrow();
});
