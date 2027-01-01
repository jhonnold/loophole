import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/**
 * The content security policy's hashes of the inline scripts in app.html, which SvelteKit doesn't
 * add by itself.
 * @returns {`sha256-${string}`[]}
 */
function inlineScriptHashes() {
  const html = readFileSync(new URL("./src/app.html", import.meta.url), "utf8");
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, script]) =>
      /** @type {const} */ (`sha256-${createHash("sha256").update(script).digest("base64")}`),
  );
}

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // The pages that explain or list something are written out as HTML (`prerender` in their
    // +page.ts), so search engines and AI crawlers can read them. Every other route is rendered in
    // the browser from this fallback page, whose title and description the API adds (pages.ts).
    adapter: adapter({ fallback: "200.html" }),
    prerender: {
      // Home preloads two API answers, and there is no API during a build. Any other dead link fails it.
      handleHttpError: ({ path, message }) => {
        if (!path.startsWith("/api/")) throw new Error(message);
      },
    },
    // The fallback page is served at every depth, so asset URLs must be absolute.
    paths: { relative: false },
    // Written into the page as a <meta>, with the hash of SvelteKit's own inline script, so it holds
    // under `vite preview` too. The API sends what a <meta> can't carry (security-headers.ts).
    csp: {
      mode: "hash",
      directives: {
        "default-src": ["self"],
        "script-src": ["self", ...inlineScriptHashes()],
        // The photo a player picked in the editor.
        "img-src": ["self", "blob:"],
        // Vite inlines the smallest font files.
        "font-src": ["self", "data:"],
        "style-src": ["self"],
        // SvelteKit's page announcer and app.html have a style attribute.
        "style-src-attr": ["unsafe-inline"],
        "object-src": ["none"],
        "base-uri": ["none"],
        "form-action": ["self"],
      },
    },
  },
};

export default config;
