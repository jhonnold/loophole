<script lang="ts">
  import { createGrid } from "@loophole/core";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { auth } from "$lib/auth/index.ts";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import { coverTint } from "$lib/daily/days.ts";
  import {
    FILTERS,
    type Filters,
    filtersFrom,
    filtersQuery,
    type LibraryPage,
    levelName,
    library,
  } from "$lib/puzzles/index.ts";
  import { libraryStatus, puzzleHref, sourceLine } from "$lib/puzzles/label.ts";
  import { localProgress } from "$lib/sync/index.ts";

  // The puzzle library (Puzzles and PuzzlesDesktop artboards): four filters kept in the URL, the
  // newest puzzles first, a page at a time.

  const filters = $derived(filtersFrom(page.url.searchParams));
  const signedIn = $derived($auth.status === "user");
  // A guest has no status filter: the API needs a login for it, and saves on this device can't
  // page the server's list (DECISIONS). Their cards still show it, from the saves here.
  const shown = $derived(FILTERS.filter((f) => f.name !== "status" || signedIn));

  // Undefined while loading; null when the server can't be reached.
  let result: LibraryPage | null | undefined = $state(undefined);
  let loadingMore = $state(false);
  // A guest's progress on each listed puzzle, from this device.
  let saved: Record<string, { solved: boolean; elapsedMs: number } | null> = $state({});
  let request = 0;

  async function readSaves(items: LibraryPage["items"]) {
    if (signedIn) return;
    for (const p of items) saved[p.id] = await localProgress(p.id, createGrid(p.width, p.height));
  }

  $effect(() => {
    if ($auth.status === "loading") return;
    const query = filters;
    const user = signedIn;
    const n = ++request;
    result = undefined;
    void library.page(query, user, 0).then((p) => {
      if (n !== request) return;
      result = p;
      if (p !== null) void readSaves(p.items);
    });
  });

  async function more() {
    if (!result || loadingMore) return;
    loadingMore = true;
    const n = request;
    const p = await library.page(filters, signedIn, result.items.length);
    loadingMore = false;
    if (n !== request || !result || p === null) return;
    const seen = new Set(result.items.map((e) => e.id));
    const fresh = p.items.filter((e) => !seen.has(e.id));
    result = { items: [...result.items, ...fresh], total: p.total };
    void readSaves(fresh);
  }

  function choose(name: keyof Filters, value: string) {
    const next: Record<string, string | undefined> = { ...filters, [name]: value || undefined };
    void goto(`/puzzles${filtersQuery(next as Filters)}`, { keepFocus: true, noScroll: true });
  }
</script>

<svelte:head>
  <title>Puzzles · Loophole</title>
</svelte:head>

<SiteHeader broad />

<main class="page">
  <div class="intro">
    <h1>Puzzles <span class="jp">問題集</span></h1>
    <p>Built-in, player-made and generated puzzles, each proven to have one answer. For a fresh one at your size and level, use <a href="/#new-h">New puzzle</a>.</p>
  </div>

  <div class="layout">
    <form class="filters" aria-label="Filter puzzles" onsubmit={(e) => e.preventDefault()}>
      {#each shown as f (f.name)}
        <label>
          {f.label}
          <select value={filters[f.name] ?? ""} onchange={(e) => choose(f.name, e.currentTarget.value)}>
            <option value="">Any</option>
            {#each f.options as [value, words] (value)}
              <option {value}>{words}</option>
            {/each}
          </select>
        </label>
      {/each}
    </form>

    <section class="results" aria-label="Results" aria-busy={result === undefined}>
      {#if result === null}
        <p class="card">Couldn't reach the server. Check your connection and try again.</p>
      {:else if result !== undefined}
        <div class="summary" role="status">
          {#if result.total === 0}
            <span>No puzzles match these filters.</span>
          {:else}
            <span><b>{result.total}</b> {result.total === 1 ? "puzzle" : "puzzles"} · newest first</span>
            <span>Showing 1–{result.items.length}</span>
          {/if}
        </div>
        <ul class="cards" aria-label="Puzzles">
          {#each result.items as p (p.id)}
            {@const status = libraryStatus(signedIn ? p.progress : (saved[p.id] ?? null), p.width, p.height)}
            {@const dims = `${p.width}×${p.height}`}
            <li>
              <a href={puzzleHref(p.id, p.daily)}>
                <span class="thumb" class:short={dims.length <= 3} style:background={coverTint(Math.max(p.width, p.height))} aria-hidden="true">{dims}</span>
                <span class="text">
                  <span class="title"><b>{dims}</b><span class="level">{levelName(p.level)}</span></span>
                  <span class="source">{sourceLine(p)}</span>
                  <span class="status">
                    {#if status.kind === "solved"}
                      <span class="stamp" aria-hidden="true">完</span>
                    {:else if status.kind === "playing"}
                      <span class="dot" aria-hidden="true"></span>
                    {:else}
                      <span class="dot hollow" aria-hidden="true"></span>
                    {/if}
                    {status.text}
                  </span>
                </span>
              </a>
            </li>
          {/each}
        </ul>
        {#if result.items.length < result.total}
          <button type="button" class="more" aria-disabled={loadingMore} onclick={more}>Load more</button>
        {/if}
      {/if}
    </section>
  </div>
</main>

<style>
  .page {
    max-width: 960px;
    margin: 0 auto;
    padding: 16px 16px calc(28px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .intro {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 30px;
    line-height: 1.15;
  }

  .jp {
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .intro p {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--ink-soft);
  }

  .intro a {
    font-weight: 700;
    color: var(--ai);
  }

  .layout {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .filters {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  select {
    width: 100%;
    height: 44px;
    padding: 0 10px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: var(--sheet);
    color: var(--ink);
    font-size: 15px;
    font-weight: 700;
  }

  .results {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .summary {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    font-size: 14px;
    color: var(--ink-soft);
  }

  .summary b {
    color: var(--ink);
  }

  .cards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }

  .cards a {
    min-height: 72px;
    padding: 8px 12px 8px 8px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: var(--sheet);
    display: flex;
    align-items: center;
    gap: 12px;
  }

  /* The size on its daily cover tint, which is the same in both themes, so its text is always ink. */
  .thumb {
    flex: 0 0 auto;
    width: 56px;
    height: 56px;
    border-radius: 5px;
    color: #1e1c19;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 14px;
  }

  .thumb.short {
    font-size: 16px;
  }

  .text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .title {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .title b {
    font-size: 16px;
  }

  /* The level as a word in an outlined pill, never a colour alone (NFR-5). */
  .level {
    padding: 1px 7px;
    border: 1.5px solid var(--ink);
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.3;
  }

  .source {
    font-size: 13px;
    color: var(--ink-soft);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .status {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 700;
  }

  .dot {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ai);
  }

  .dot.hollow {
    background: none;
    border: 1.5px solid var(--ink);
  }

  .stamp {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    border: 2px solid var(--shu);
    border-radius: 4px;
    color: var(--shu);
    font-family: var(--font-display);
    font-size: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .card {
    margin: 0;
    padding: 10px 14px;
    background: var(--sheet);
    border: 2px solid var(--ink);
    border-radius: 6px;
    font-size: 14px;
  }

  .more {
    align-self: center;
    height: 48px;
    padding: 0 28px;
    border: 2px solid var(--ink);
    border-radius: 999px;
    background: var(--sheet);
    color: var(--ink);
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
  }

  /* PuzzlesDesktop artboard: the filters in a card beside the results, two cards to a row. */
  @media (min-width: 900px) {
    .page {
      max-width: 1200px;
      padding: 24px 24px 40px;
      gap: 20px;
    }

    h1 {
      font-size: 34px;
    }

    .layout {
      flex-direction: row;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 24px 32px;
    }

    .filters {
      flex: 1 1 240px;
      max-width: 280px;
      padding: 16px;
      background: var(--sheet);
      border: 2px solid var(--ink);
      border-radius: 8px;
      grid-template-columns: minmax(0, 1fr);
      gap: 18px;
    }

    .results {
      flex: 999 1 560px;
    }

    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
  }
</style>
