# Public launch: redesign, accounts and hosting

The high-level spec for taking Loophole from an internal site to a public one at `loophole.honnold.me`. It says what to build, why, and in what order. Each phase gets its own detailed plan in this folder before it is built, and updates the PRD as it lands.

**Design:** [Loophole layout proposal](https://claude.ai/artifact/L52Qz4iKpB1FYoszHTmVAc), an interactive canvas with a Phone page and a Desktop page. It is private to its owner until shared. Names, times and counts on it are sample data. Screens it doesn't have yet are listed under [Still to draw](#still-to-draw).

The visual style (colours, type, ink lines, seals) stays as it is in the [design kit](../design/README.md). Layout and interaction change.

## Decisions

| Topic | Decision |
|---|---|
| Navigation | Today, Puzzles, Learn, Create. Standings are reached from Today, not the menu. |
| In progress | No page of its own. It becomes a tag on the Puzzles page. |
| Daily sizes | 5×5 and 10×10 only |
| Daily levels | Monday and Tuesday easy, Wednesday to Friday medium, Saturday and Sunday hard (UTC days) |
| Dailies | Shown as a book, one spread a day |
| Puzzle categories | Tags, not separate books. Dailies carry the tag Daily. |
| Accounts | Username and password, approved by an admin. No player email, no CAPTCHA, no single sign-on. |
| Hosting | At home, behind the existing public proxy, at `loophole.honnold.me` |
| Data | The public site starts with an empty database |
| Photo import | On at launch |
| Launch point | After phase 6. The rest of the redesign follows. **Launched 2026-12-31** ([36-launch.md](36-launch.md)). |

## Phases

| # | Phase | Depends on |
|---|---|---|
| 1 | [Rules](#1-rules): shade-mode keys, new dailies | – |
| 2 | [Accounts](#2-accounts): approval instead of email, CAPTCHA and single sign-on | Its screens being drawn |
| 3 | [Layout, part one](#3-layout-part-one): menu, Today, Puzzles | 1 |
| 4 | [Hardening](#4-hardening) | 2, for the privacy page |
| 5 | [Home hosting](#5-home-hosting) | 2 |
| 6 | [Launch](#6-launch) | 1 to 5 |
| 7 | [After launch](#7-after-launch): month calendar, Play, Create, Learn, You | 6 |

Phases 2 and 3 can run side by side, as can 4 and 5.

## 1. Rules

### Shade-mode keys

With shading on, the arrow keys still move along edges, and Space, X and Backspace still mark them, although edges aren't meant to be markable until shading is off.

- Arrow keys move a square cursor from cell to cell.
- Space cycles the cell's shade. Backspace clears it.
- The cursor is visible, is announced to screen readers, and scrolls into view on large boards.
- The on-screen key help matches the mode.

**Done when** no key changes an edge while shading is on, on both the SVG and the canvas board.

### New dailies

- Each UTC day has a Small 5×5 and a Regular 10×10, at the level its weekday gives. These replace the 7×7, 10×10, 20×20 and 40×40, which are all hard.
- The stock of upcoming dailies, home, standings and solved screens follow the two sizes and the day's level.
- The generator retries a daily until it needs a technique of its level. In a sample of 60 at each level, only 31 "hard" 5×5s needed a hard technique and 48 "medium" ones a medium technique. In samples of 25, every 10×10 did. Without the retry, weekends wouldn't feel harder at 5×5.
- All-time standings and best times are already kept by size and level, so each size now has three: easy, medium and hard.
- A finished daily counts for the streak as it does today.

**Done when** a full stocked week has the right sizes and levels, and each puzzle needs its level's techniques.

## 2. Accounts

Accounts become simple enough to run by hand for a small group, and stop depending on mail delivery or outside login and CAPTCHA services.

### Signing up and approval

- A player picks a username and password. (A note saying who they are was planned and dropped.)
- The username is also the name on standings and on puzzles they make. Approving the account approves the name, so players can't rename themselves at first.
- Until approved, the player has what a guest has: they can play everything, with progress kept in the browser. Logging in tells them they are still waiting.
- Approval unlocks ranked attempts, streaks, synced progress, publishing and photo import. Their browser progress can then join the account through the existing "Add to my account" button.
- An admin approves or declines on a requests page. Declining deletes the request.
- Later: the admin gets an email when requests are waiting, with a link to that page. It never approves by itself, because mail scanners open links. Until that is built, the admin looks at the page, and Loophole sends no mail (`33-accounts.md`).

### Keeping spam down

- Sign-ups are limited per address, and the waiting list has a maximum size. When it is full, sign-up says to try later.
- A hidden field in the form catches simple bots.
- Notifications, once built, are grouped, at most one an hour.
- Requests nobody answers are deleted after two weeks.

### Lost passwords

An admin makes a one-time link that expires, and passes it on. Using it logs the account out everywhere. The admin has to judge whether the person asking is really the player. That works for people the admin knows. A large public site would need optional email.

### What goes

- **Single sign-on (Authelia):** the login button, routes, settings, the stored identities, and accounts without a password. The homelab's client and secret for it go once this version is deployed there.
- **Player email:** confirmation, reset mail and the email column.
- **CAPTCHA:** the Turnstile widget, its check and its keys.

**Done when** someone can sign up, wait, be approved, play a ranked daily, lose their password and get back in, with no email address stored for them.

## 3. Layout, part one

### Menu

Today, Puzzles, Learn, Create, plus the account button. One row on phones.

### Today: the book of dailies

*Canvas: Today; Today, a page back; Today, guest.*

- The book opens at today. On desktop the 5×5 is the left page and the 10×10 the right. On phones both share one page.
- Tabs down the edge turn to the other days of this week. Days to come are dashed and closed.
- The arrows at the foot turn a day at a time, also past Monday into the week before. The tabs then show that page's week.
- An unopened daily hides its clues behind a band. Opening it starts the one ranked attempt.
- A red seal means solved on the day. A grey seal means solved later.
- Earlier days can be played at any time, unranked.
- The streak sits above the book, with links to Standings. "Still on your desk" below it holds unfinished puzzles, each of which can be put away.
- Guests get the same book, a one-line explanation of the rules and a way into Learn.

This needs the API to answer for several days at once, with the player's results. The book's Contents button arrives with the month calendar (phase 7). Until then, older dailies are found through the Daily tag.

### Puzzles: one book, filtered by tags

*Canvas: Puzzles.*

- Every puzzle is in one book, with a drawn preview of each board. Turning pages replaces "Load more".
- Tags narrow it, in three groups:
  - **Kind:** Daily, Player-made, Made by you.
  - **Status:** In progress, Not started, Solved.
  - **Size:** 5 to 7, 8 to 15, 16 to 30, over 30.
- Tags from different groups add up (Daily and Solved). Two from the same group swap.
- All, Easy, Medium and Hard are tabs on the book's edge.
- The first page has a blank square for making a new puzzle: pick a size, and it is made at the tab's level (medium under All).
- A daily joins, tagged Daily, once its day is over. Its clues stay out of the book until then.
- Guests don't see the status tags or Made by you.
- Tags and page stay in the address, so a view can be linked and Back works.

Every tag comes from data the server already has, so there is no tag storage and players can't make their own. The list API needs the Daily and Made by you filters, and has to send clues and the player's lines for the previews.

### Standings

*Canvas: Standings.*

Both sizes, for today or all time. All time has a choice of level.

**Done when** the old home, library, in-progress and ranks pages are gone, old links lead somewhere sensible, and the new screens pass the accessibility checks in both themes at 360 px wide and up.

## 4. Hardening

What a public site needs before anyone is invited.

| Area | What to build |
|---|---|
| Request limits | Per-address limits on every costly route, hints included, with a general ceiling for the rest |
| Puzzle generation | A maximum size for puzzles players ask for, well below 100×100, so a few requests can't hold up the worker |
| Browser protections | A content security policy, HTTPS only, no framing by other sites, no content sniffing, and a strict referrer policy |
| Containers | Read-only file systems, no extra privileges, and memory, CPU and process limits |
| Dependencies | Known advisories cleared, automatic alerts and update PRs, and an audit in CI |
| Repository | Changes to main only through a PR with green checks. CI actions pinned to exact versions. |
| Photo import | Stays on for approved accounts, with its limits per account and per day. The provider key's own daily spending cap is the last stop. |
| Pages | Privacy: what is stored, and that photos go to an outside AI service. Contact: how to report a problem or ask for a reset. |

Existing protections stay: hashed passwords, secure cookies, cross-site request checks, login limits, account deletion, and ranked solutions kept on the server.

**Done when** each row has a test or a recorded check.

## 5. Home hosting

- **Public site:** a new container in the homelab's DMZ, the network for internet-facing services, with an empty database and secrets of its own. Nothing is copied from the internal site.
- **Address:** `loophole.honnold.me`, through the existing public proxy, which handles certificates and blocks known attackers.
- **Admin:** the admin pages and their API are refused from the internet. Admins use the home network or VPN, and a second login with two factors in front of Loophole's own.
- **Internal site:** gone. There is one site, the public one, and it follows main by itself. (First planned: the internal site stays as a test site, and versions are promoted by hand.)
- **Monitoring:** metrics, logs and alerts as on the internal site, reachable only from inside, plus a check of the public address.
- **Backups:** the homelab's nightly backup of the whole container, which also goes off site. (First planned: a database copy of its own.)

The homelab side is a separate change in the homelab repository. The cost of hosting at home is that the site is down whenever the home connection or power is. An outside server was considered, but the one available is too small to share.

**Done when** the public address works from outside, admin doesn't, and a version can be rolled back.

## 6. Launch

1. Security review of the app and the public setup. Fix what it finds.
2. Open sign-ups at once, with approval by an admin.

Dropped when the phase was planned: restoring a backup, a load test, and inviting a first group.

**Done when** a week with the first players passes without an outage or a serious open issue.

## 7. After launch

### Month calendar

*Canvas: Dailies: the month.* The book's Contents page. A month at a glance, with two marks a day for the two sizes and the levels across the top. Picking a day shows its puzzles and results. It needs an API for a month of days with the player's results.

### Play

*Canvas: Play (before you open it, solving, hint, solved; shading by keyboard on desktop).* One screen from start to result. The board never moves. Only the strip under it changes, from tools to hint to result. On desktop the tools sit beside a larger board. Line, Cross and Shade are pens. Solving the 5×5 offers the 10×10 next.

### Create

*Canvas: Create.* When a draft has two answers, the player switches between them on the board and places the clue that settles it.

### Learn

*Canvas: Learn; Learn: one technique.* The techniques page becomes practice: each lesson asks for the move before it explains it, and hints link to their lesson.

### You

*Canvas: You.* Streak, best times by size and level, puzzles you made, play settings and theme, and the account, on one page. Settings must stay reachable for guests.

### Security, soon after

- Two-factor login for admins.
- Refusing passwords known from leaks.
- Admin tools to remove a name or a suspicious time.

### If traffic or abuse grows

- A protective network such as Cloudflare in front of the site.
- A host outside the home.
- Optional player email, for password resets.
- Stronger checks on ranked times. Today's stop only casual cheating.

## PRD changes

| Requirement | Change | Phase |
|---|---|---|
| FR-22, FR-29 | Two daily sizes; the level follows the weekday; home becomes the book | 1, 3 |
| FR-18 | Username instead of email | 2 |
| FR-19, FR-20 | CAPTCHA and email verification replaced by admin approval; resets through an admin | 2 |
| FR-30 | Removed | 2 |
| FR-34 | Approved accounts instead of a confirmed email | 2 |
| NFR-6 | Stores a username instead of an email | 2 |
| FR-21, FR-32 | In progress becomes a tag; the library is the tagged book and includes past dailies | 3 |
| NFR-4 | Adds the hardening list | 4 |
| FR-31, FR-33 | Techniques become Learn; settings move to You | 7 |

## Still to draw

Phase 2's screens (sign up, waiting, requests, reset link) were built in the current style without a drawing.

- The You page.
- Privacy and contact pages.

## Open questions

1. Are lost passwords through an admin acceptable for launch? Answered: yes, built in phase 2.
2. Is reaching admin only from home or over VPN acceptable? This spec assumes yes. The alternative is a public admin page with two-factor login, built before launch.
3. How long is the sign-up note kept after approval? Dropped: sign-up has no note.
4. What is the largest puzzle a player may ask to have made? Answered: 720 cells, such as 20×36, built in phase 4. The app still offers up to 15×15.
