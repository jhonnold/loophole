# WT35 `hardening` — implementation plan

A stack of six pull requests on main after WT34, and one in the homelab repository. Phase 4 of `29-public-launch.md` (Hardening). PRD: NFR-4, NFR-6, FR-7, FR-11. DECISIONS: the WT35 entries.

## Goal

What a public site needs before anyone is invited. Each row of the spec's table ends with a test or a recorded check.

| Row | Before | After |
|---|---|---|
| Request limits | Login and sign-up by address, some routes by account | Also hints, generation and the whole API by address |
| Puzzle generation | Up to 100×100 for anyone | Up to 720 cells, such as 20×36 |
| Browser protections | None | Content security policy, HTTPS only, no framing, no sniffing, strict referrer |
| Containers | Not root | Read-only, no capabilities, limits on memory, CPU and processes |
| Dependencies | 16 known advisories, nothing watching | Cleared, a daily audit, update pull requests |
| Repository | Open main, actions on moving tags | Pull requests with green checks only, actions pinned |
| Photo import | Limits per account and per day | The same; the key's own daily limit confirmed |
| Pages | None | Privacy and contact |

Out of scope: closing the admin pages to the internet, the proxy and off-site backups (phase 5), the load test and the security review (phase 6).

## The stack

Main deploys to the internal site, so every pull request works alone.

1. **`hardening/01-dependencies`**: updates, the audit workflow, Dependabot, pinned actions.
2. **`hardening/02-limits`**: limits by address and the largest puzzle to ask for.
3. **`hardening/03-browser`**: the content security policy and the other headers.
4. **`hardening/04-pages`**: `/privacy` and `/contact`, linked from a footer.
5. **`hardening/05-containers`**: `compose.prod.yml`. After the others, because autodeploy holds a change to that file until the homelab's own Compose file has it too.
6. **`hardening/06-plain-text`**: every text that players see, in short and direct sentences.

## Limits by address

| What | Limit |
|---|---|
| Everything under `/api` | 600 a minute |
| Hints | 30 a minute |
| Generations | 30 an hour, and 3 waiting or running as before |

## GitHub settings

- Dependabot alerts and private vulnerability reports are on.
- Actions must be pinned to a commit, and the ruleset `main` is active. It wants a pull request, needs no approval, requires `check`, `e2e` and `audit` to be green, and refuses force pushes and deletion. Nobody bypasses it.

## How each row was checked

On 2026-12-31. The container checks ran `compose.prod.yml` on the desktop under a project name of its own.

| Row | Test or check |
|---|---|
| Request limits | `app.test.ts`: each limit at and over its value, addresses apart, `Retry-After`, login counts untouched |
| Puzzle generation | `app.test.ts`: 20×36 is queued, 721 cells and 100×100 get 400. 90 generations of up to 720 cells: 0.6 s at most |
| Browser protections | `csp.e2e.ts`: an injected script is blocked. `a11y.e2e.ts`: no violation on any screen. `app.test.ts`: the headers on pages and errors. Also read with `curl -I` from the built image |
| Containers | Writing to `/` and `/app` is refused and no capability is left. Then, at once: nine hard 20×36 generations, a 100×100 to verify and 200 logins. Nothing ran out of memory; peaks were 103 MB and 17 processes for the API, 158 MB and 18 for the worker, 29 MB and 16 for Garage. A backup was restored over an emptied database. Garage 2.6.0, which the homelab runs, starts under the same limits. After the deploy, the internal site's three containers were healthy with these limits, and a backup ran |
| Dependencies | The `Audit` workflow; `bun run audit:deps` finds nothing |
| Repository | Every action is pinned. The settings above are on, and GitHub refused a direct push to main |
| Photo import | The existing tests for the limits per account and per day. The key's daily credit limit at OpenRouter: confirmed by Jay |
| Pages | `a11y.e2e.ts` and `nav.e2e.ts`. Each statement on the Privacy page was compared with the migrations and the code |
