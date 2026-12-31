# WT36 `launch` — public hosting and launch

Phases 5 and 6 of `29-public-launch.md` (Home hosting, Launch), done together on 2026-12-31. Five pull requests here (#73, #74, #75, #77 and this one) and two in the homelab repository. PRD: NFR-4, §9 Hosting, §14 question 2. DECISIONS: the WT36 entries.

## Goal

Loophole is on the internet at `https://loophole.honnold.me`, with sign-ups open and an admin approving each one.

| | Before | After |
|---|---|---|
| Sites | One, internal | One, public. The internal one is shut down |
| Host | A container on the home network | A new container on the network for public services, with an empty database and new secrets |
| Players | At home only | Internet → reverse proxy with CrowdSec → app |
| Admins | The same name as players | A name that works at home or over VPN, behind a two-factor login. `/admin` and `/api/admin` are 404 on the public name |
| Deploys | Main, by itself | The same, now to the public site |
| Backups | A nightly database copy and the homelab's | The homelab's, plus a copy before each new version |

Out of scope: a load test, restoring a backup, inviting a first group, and a notice when sign-ups wait.

## Changes to the app

1. **#73**: a missing file is a 404 instead of the home page, so that CrowdSec sees scanners. Files named by their content are cached for a year.
2. **#74**: a made-up username can't use up another player's login attempts.
3. **#75**: Bun 1.4.5, pinned by digest, and no shared build cache for the image.
4. **#77**: odd paths, bodies in chunks and stalled photos are refused cheaply. Container logs have a size limit.

## Review before the launch

Three reviewers read the app separately: accounts and admin; inputs, limits and jobs; web, image and CI. Every finding of medium severity or higher was reproduced first, then fixed.

| Severity | Finding | Fixed in |
|---|---|---|
| High | A path full of dots held the API's only thread for 66 ms. #73 had added this | #77 |
| Medium | Bodies that never finish, from three addresses, ran the API out of memory | #77 |
| Medium | Requests could fill the disk with logs | #77 |
| Medium | Two published advisories for Bun 1.3.13 | #75 |

The minor ones that stay open are in DECISIONS.

## How it was checked

| Check | Result |
|---|---|
| Admin from the internet | About 60 ways to write the path, the host or a rewrite header, through the live proxy: none reached it |
| Ports | From AWS, of 22 ports only 443 answers |
| Reach of the container | Only the two proxies and monitoring reach the app. It reaches none of the five addresses tried on the home network, only the log server |
| Uploads that never finish | 3,290 at once from six addresses: the API peaked at 301 MB and kept answering |
| CrowdSec | A quick player with 5 wrong passwords and 48 puzzles in a row isn't banned. A scanner is, after 11 missing pages, and so was the AWS host after three admin paths |
| Browser | A guest's visit to every page, a hint and a sign-up on the public name, with no error but the expected refusal to log in |
| Player | An approved account on the public name: a photo of a 7×7 read with 49 of 49 cells right in 2.6 s, today's 5×5 ranked, a reset link that names the public site and ends the old session, and the account deleted with its times |
| Rollback | One version back and forward again, with a request a second from AWS: all 150 answered |
