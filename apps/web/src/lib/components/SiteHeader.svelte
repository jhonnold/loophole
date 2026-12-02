<script lang="ts">
  import { page } from "$app/state";
  import { NAV, navCurrent } from "../nav.ts";
  import AccountLink from "./AccountLink.svelte";
  import ThemeSwitch from "./ThemeSwitch.svelte";

  // The editor's page (`wide`) and the Home and Puzzles pages (`broad`) are wider than the play
  // pages; the header lines up with the page content.
  let { wide = false, broad = false }: { wide?: boolean; broad?: boolean } = $props();
</script>

<header class="top">
  <div class="top-inner" class:wide class:broad>
    <div class="start">
      <a class="brand" href="/">
        <svg width="24" height="30" viewBox="0 0 196 252" aria-hidden="true">
          <polyline points="14,14 182,14 182,126 126,126 126,238 70,238 70,126 14,126" fill="none" stroke="currentColor" stroke-width="24" stroke-linecap="round" stroke-linejoin="round" />
          <line x1="14" y1="126" x2="14" y2="14" stroke="var(--shu)" stroke-width="24" stroke-linecap="round" />
        </svg>
        <span class="wordmark">Loophole</span>
      </a>
      <nav class="main" aria-label="Main">
        {#each NAV as item (item.href)}
          <a href={item.href} aria-current={navCurrent(item, page.url.pathname)}>{item.label}</a>
        {/each}
      </nav>
    </div>
    <div class="account"><AccountLink /></div>
    <!-- Wraps onto a row of its own when the first is full (phones), at its right. -->
    <div class="theme"><ThemeSwitch /></div>
  </div>
</header>

<style>
  .top {
    background: var(--sheet);
    border-bottom: 2px solid var(--ink);
  }

  .top-inner {
    max-width: 960px;
    margin: 0 auto;
    min-height: 56px;
    padding: 6px 16px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
  }

  .top-inner.wide {
    max-width: 1280px;
  }

  .top-inner.broad {
    max-width: 1200px;
  }

  /* These pages have 24px gutters from 900px up; the header lines up with them. */
  @media (min-width: 900px) {
    .top-inner.wide,
    .top-inner.broad {
      padding-left: 24px;
      padding-right: 24px;
    }
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 24px;
    letter-spacing: -0.01em;
  }

  .start {
    flex: 1 1 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 16px;
  }

  .main {
    display: flex;
    gap: 4px;
  }

  /* Main navigation (Editor artboard): the current page's section is underlined in shu. */
  .main a {
    height: 44px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
    border-bottom: 3px solid transparent;
  }

  .main a[aria-current] {
    color: var(--ink);
    border-bottom-color: var(--shu);
  }

  .account,
  .theme {
    display: flex;
  }

  .theme {
    margin-left: auto;
  }

  /* Phones (HomeV2 artboard): the logo alone, a screen reader still hears its name, and tighter
     links, so the four items and the logo keep to one row at 360px. */
  @media (max-width: 599px) {
    .top-inner {
      padding: 6px 12px;
    }

    .start {
      gap: 0 10px;
    }

    .wordmark {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }

    .main {
      gap: 2px;
    }

    .main a {
      padding: 0 4px;
    }

    /* "Log in" a little narrower, so it fits beside the four items at 360px. */
    .account :global(.account:not(.icon)) {
      padding: 0 12px;
    }
  }
</style>
