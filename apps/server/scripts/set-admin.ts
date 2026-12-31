// Grants or revokes admin rights (PRD §5: admins approve players, unpublish content and view system
// health). There is no UI for this on purpose. Granting also approves the account if it is still
// waiting, which is how a new site gets its first admin. Run from the repo root, so the root
// settings apply:
//   bun run admin <username>            grant
//   bun run admin <username> --revoke   revoke
import { openDatabase } from "../src/adapters/db/database.ts";
import { SqliteUserRepository } from "../src/adapters/db/user-repository.ts";
import { loadConfig } from "../src/config.ts";

const args = process.argv.slice(2);
const revoke = args.includes("--revoke");
const usernames = args.filter((a) => a !== "--revoke");
if (usernames.length !== 1) {
  console.error("Usage: bun run admin <username> [--revoke]");
  process.exit(2);
}

const db = openDatabase(loadConfig(process.env).databasePath);
const users = new SqliteUserRepository(db);
const user = users.getByUsername(usernames[0]);
if (user === null) {
  console.error(`No account named ${usernames[0]}.`);
  process.exit(1);
}
if (revoke && !user.isAdmin) {
  console.error(`${user.username} isn't an admin.`);
  process.exit(1);
}
if (!revoke) users.approve(user.id, Date.now());
users.setAdmin(user.id, !revoke);
db.close();
console.log(`${user.username} is ${revoke ? "no longer an admin" : "now an admin"}.`);
