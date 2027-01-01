// Single-page app: pages render in the browser from 200.html, except those that turn these on for
// themselves because crawlers should read them (docs/DECISIONS.md, "Pages that crawlers can read").
export const ssr = false;
export const prerender = false;
