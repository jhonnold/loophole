# WT38 `seo` — found by search engines and AI assistants

## Goal

Before this, every address answered 200 with the same empty page, so a crawler that doesn't run scripts saw nothing. Afterwards the public pages can be read without scripts, each says what it is, addresses with nothing behind them are 404s, and a shared puzzle link shows what it is.

## What search engines may list

| Pages | HTML | Listed |
|---|---|---|
| `/`, `/puzzles`, `/standings`, `/techniques`, `/how-to-play`, `/create`, `/privacy`, `/contact` | prerendered | yes, in the sitemap |
| `/play/:id`, `/daily/:day/:size` | `200.html`, head from the API | no, but named for link previews |
| log in, sign up, account, settings, reset password, admin | `200.html` | no |
| anything else | `200.html` | no, 404 |

## Parts

1. `robots.txt`, the sitemap and the link preview image.
2. Prerendered pages, and the API's status and head for the others (`api/pages.ts`).
3. How to play, the paragraph on Today, all captions in the HTML, structured data.

The reasons are in `docs/DECISIONS.md` (WT38).

## After the deploy

- Verify the site in Google Search Console and Bing Webmaster Tools by a DNS record (a tag or script would break the Privacy page's promise), and submit the sitemap there.
- Check that the proxy's CrowdSec doesn't ban AI crawlers: it bans an address that opens over 40 different pages quickly.
- After 4 and 8 weeks, count crawlers and visitors from search engines and AI assistants in the proxy's access log.

## Left out

`llms.txt` and `agents.txt` (no large AI company is known to read them), a page per technique, and a preview image per puzzle.
