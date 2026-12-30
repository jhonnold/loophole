# WT33 `accounts` — implementation plan

A stack of three pull requests on main after WT32. Phase 2 of `29-public-launch.md` (Accounts). PRD: FR-18 to FR-20, FR-30, FR-34, NFR-6. DECISIONS: the WT33 entries.

## Goal

One admin can run the accounts by hand, with no mail, CAPTCHA or outside login.

- A player signs up with a username, a password and a note saying who they are. An admin approves or declines on the admin page.
- An admin makes a one-time link for a player who lost their password.
- Spam is kept down at sign-up.

Out of scope: telling the admin that requests are waiting (they look at `/admin`), the contact and privacy pages, and closing the admin pages to the internet (phase 5).

## The stack

1. **`accounts/01-remove-sso`**: single sign-on goes (`012_drop_identities.sql`).
2. **`accounts/02-usernames`**: usernames, approval, reset links and the sign-up limits. Email, its confirmation and the CAPTCHA go.
3. **`accounts/03-remove-mail`**: the mail code, its settings and Mailpit go. On its own, so that a revert brings it back when notifications are built.

## How it works

- One `users` table. A row with no `approved_at` is a request, so the database keeps usernames unique over both.
- Only an approved account gets a session. A waiting player is a guest everywhere, and no route checks for approval.
- The username is the public name. It replaces the leaderboard name, with the same rules, and can't be changed.

| Event | Answer |
|---|---|
| Sign up | 204. Name taken 409, name not allowed 400, list full 503, over a limit 429 |
| Log in while waiting, right password | 403, still waiting |
| Log in with a wrong password, an unknown name or a declined request | the same 401 |
| Approve | the account can log in; the note is deleted |
| Decline | the request is deleted |
| Reset link used | new password, logged out everywhere, link gone |

| Limit at sign-up | Value |
|---|---|
| Attempts per address | 10 an hour |
| Requests taken per address | 3 a day |
| Waiting list | 50 |
| Request nobody answers | deleted after 14 days |
| Hidden form field filled in | answered as usual, nothing stored |

## Rollout on the internal site

- The merge changes `.env.production.example`, so autodeploy holds it. Settings left over from before are ignored.
- Existing accounts stay and count as approved. Their username is their leaderboard name, or `player-` and the first 8 characters of their id. Sessions last, so the account page shows it.
- Accounts made through Authelia need a reset link before their session ends.
- An older build can't read the new schema: rolling back past `013` needs the backup made before the deploy.
