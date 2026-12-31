# WT35 `hardening` — implementation plan

A stack of five pull requests on main after WT34, and one in the homelab repository. Phase 4 of `29-public-launch.md` (Hardening). PRD: NFR-4, NFR-6, FR-7, FR-11. DECISIONS: the WT35 entries.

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
5. **`hardening/05-containers`**: `compose.prod.yml`. Last, because autodeploy holds a change to that file until the homelab's own Compose file has it too.

## Limits by address

| What | Limit |
|---|---|
| Everything under `/api` | 600 a minute |
| Hints | 30 a minute |
| Generations | 30 an hour, and 3 waiting or running as before |

## GitHub settings

- Dependabot alerts and private vulnerability reports are on.
- Once the first pull request is on main: actions must be pinned to a commit, and the ruleset `main` is active. It wants a pull request, needs no approval, requires `check`, `e2e` and `audit` to be green, and refuses force pushes and deletion. Nobody bypasses it.
