import { describe, expect, test } from "bun:test";
import type { ResetTokenRecord } from "../../domain.ts";
import { testUser } from "../../test-support/fakes.ts";
import { openDatabase } from "./database.ts";
import { SqliteResetTokenRepository } from "./reset-token-repository.ts";
import { SqliteUserRepository } from "./user-repository.ts";

function setup() {
  const db = openDatabase(":memory:");
  const users = new SqliteUserRepository(db);
  for (const id of ["u1", "u2"]) users.insert(testUser(id));
  return new SqliteResetTokenRepository(db);
}

const token = (tokenHash: string, userId = "u1", expiresAt = 100): ResetTokenRecord => ({
  tokenHash,
  userId,
  expiresAt,
});

describe("SqliteResetTokenRepository", () => {
  test("take returns a token once", () => {
    const repo = setup();
    repo.replace(token("a"));
    expect(repo.take("nope")).toBeNull();
    expect(repo.take("a")).toEqual(token("a"));
    expect(repo.take("a")).toBeNull();
  });

  test("replace drops that user's earlier token only", () => {
    const repo = setup();
    repo.replace(token("a"));
    repo.replace(token("b", "u2"));
    repo.replace(token("c"));
    expect(repo.take("a")).toBeNull();
    expect(repo.take("b")?.userId).toBe("u2");
    expect(repo.take("c")?.userId).toBe("u1");
  });

  test("take still returns an expired token (the manager rejects it); deleteExpired drops it", () => {
    const repo = setup();
    repo.replace(token("old", "u1", 50));
    repo.replace(token("live", "u2", 51));
    repo.deleteExpired(50);
    expect(repo.take("old")).toBeNull();
    expect(repo.take("live")?.expiresAt).toBe(51);
    repo.replace(token("late", "u1", 10));
    expect(repo.take("late")?.expiresAt).toBe(10);
  });
});
