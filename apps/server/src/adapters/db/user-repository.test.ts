import { describe, expect, test } from "bun:test";
import { testUser } from "../../test-support/fakes.ts";
import { openDatabase } from "./database.ts";
import { SqliteUserRepository } from "./user-repository.ts";

describe("SqliteUserRepository", () => {
  test("get and getByUsername return what insert stored; unknown ones are null", () => {
    const repo = new SqliteUserRepository(openDatabase(":memory:"));
    const u = testUser("u1", { username: "Kuroneko", approvedAt: null });
    expect(repo.insert(u)).toBe(true);
    expect(repo.get("u1")).toEqual(u);
    expect(repo.getByUsername("kuroNEKO")).toEqual(u);
    expect(repo.get("nope")).toBeNull();
    expect(repo.getByUsername("tsuru")).toBeNull();
  });

  test("insert refuses a taken username, ignoring case, and keeps the first user", () => {
    const repo = new SqliteUserRepository(openDatabase(":memory:"));
    repo.insert(testUser("u1", { username: "tsuru" }));
    expect(repo.insert(testUser("u2", { username: "Tsuru", approvedAt: null }))).toBe(false);
    expect(repo.get("u2")).toBeNull();
    expect(repo.getByUsername("TSURU")?.id).toBe("u1");
  });

  test("updates one user's password hash and admin flag", () => {
    const repo = new SqliteUserRepository(openDatabase(":memory:"));
    repo.insert(testUser("u1"));
    repo.insert(testUser("u2"));
    repo.setPasswordHash("u1", "new-hash");
    repo.setAdmin("u1", true);
    expect(repo.get("u1")).toMatchObject({ passwordHash: "new-hash", isAdmin: true });
    expect(repo.get("u2")).toEqual(testUser("u2"));
    repo.setAdmin("u1", false);
    expect(repo.get("u1")?.isAdmin).toBe(false);
  });

  test("lists waiting users oldest first, and approves or deletes only those", () => {
    const repo = new SqliteUserRepository(openDatabase(":memory:"));
    const waiting = (id: string, createdAt: number) =>
      repo.insert(testUser(id, { approvedAt: null, createdAt }));
    repo.insert(testUser("old"));
    waiting("w2", 20);
    waiting("w1", 10);
    waiting("w3", 30);
    expect(repo.listRequests().map((u) => u.id)).toEqual(["w1", "w2", "w3"]);
    expect(repo.countRequests()).toBe(3);

    expect(repo.approve("w1", 99)).toBe(true);
    expect(repo.get("w1")?.approvedAt).toBe(99);
    expect(repo.approve("w1", 100)).toBe(false);
    expect(repo.get("w1")?.approvedAt).toBe(99);
    expect(repo.deleteRequest("w1")).toBe(false);
    expect(repo.deleteRequest("w3")).toBe(true);
    expect(repo.deleteRequest("w3")).toBe(false);

    repo.deleteRequestsBefore(19);
    expect(repo.countRequests()).toBe(1);
    repo.deleteRequestsBefore(20);
    expect(repo.countRequests()).toBe(0);
    expect([repo.get("old")?.id, repo.get("w1")?.id]).toEqual(["old", "w1"]);
  });

  test("delete removes the user together with their sessions and reset link", () => {
    const db = openDatabase(":memory:");
    const repo = new SqliteUserRepository(db);
    for (const id of ["u1", "u2"]) {
      repo.insert(testUser(id));
      db.run(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, 0, 1)",
        [`s-${id}`, id],
      );
      db.run("INSERT INTO reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, 1)", [
        `r-${id}`,
        id,
      ]);
    }
    repo.delete("u1");
    expect(repo.get("u1")).toBeNull();
    for (const table of ["sessions", "reset_tokens"]) {
      expect(db.query(`SELECT user_id FROM ${table}`).all()).toEqual([{ user_id: "u2" }]);
    }
  });
});
