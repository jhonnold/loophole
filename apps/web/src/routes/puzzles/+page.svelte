<script lang="ts">
  import { createGrid, encodeEdges, isLevel, LEVELS } from "@loophole/core";
  import { MediaQuery } from "svelte/reactivity";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { auth } from "$lib/auth/index.ts";
  import BlankSquare from "$lib/components/BlankSquare.svelte";
  import Book from "$lib/components/Book.svelte";
  import PuzzleSquare from "$lib/components/PuzzleSquare.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import { type LibraryPage, levelName, library, NEW_PUZZLE_SIZES } from "$lib/puzzles/index.ts";
  import {
    blankSizes,
    type Choice,
    choiceFrom,
    choicePath,
    guestChoice,
    PAGE_SQUARES,
    pageCount,
    type Spread,
    spreadAt,
    tagsFor,
    toggleTag,
  } from "$lib/puzzles/tags.ts";
  import { localProgress } from "$lib/sync/index.ts";

  // The Puzzles book (PhonePuzzles and WidePuzzles artboards, PRD FR-32): tags on top, a tab per
  // level, the newest puzzles first. What is picked and the open page are kept in the address.
  const wide = new MediaQuery("min-width: 900px");

  const known = $derived($auth.status !== "loading");
  const signedIn = $derived($auth.status === "user");
  const asked = $derived(choiceFrom(page.url.searchParams));
  const choice = $derived(signedIn ? asked : guestChoice(asked));
  const tags = $derived(tagsFor(signedIn, wide.current));
  const tagged = $derived(tags.some((t) => choice[t.group] === t.value));
  const sizes = $derived(blankSizes(choice, NEW_PUZZLE_SIZES));

  interface Shown extends LibraryPage {
    readonly spread: Spread;
    readonly blank: boolean;
  }
  // The pages lying open: undefined at first, null when the server can't be reached. They stay up
  // while the next ones load.
  let shown = $state.raw<Shown | null | undefined>(undefined);
  let loading = $state(true);
  let loads = 0;

  const open = (to: Choice, options = {}) =>
    void goto(choicePath(to), { keepFocus: true, noScroll: true, ...options });

  /** A guest's progress on each puzzle is on this device. */
  async function withSaves(items: LibraryPage["items"]): Promise<LibraryPage["items"]> {
    return Promise.all(
      items.map(async (p) => {
        const saved = await localProgress(p.id, createGrid(p.width, p.height));
        if (saved === null) return p;
        const { edges, elapsedMs, solved } = saved;
        return { ...p, progress: { edges: encodeEdges(edges), elapsedMs, solved, late: false } };
      }),
    );
  }

  async function load(from: Choice, spread: Spread, blank: boolean, guest: boolean) {
    const token = ++loads;
    loading = true;
    const found = await library.page(from, spread.offset, spread.limit);
    const items = found === null ? [] : guest ? await withSaves(found.items) : found.items;
    if (token !== loads) return;
    // A page past the end opens the last one instead.
    const last = pageCount(found?.total ?? 0, blank) - 1;
    if (found !== null && spread.first > last) {
      open({ ...from, page: last }, { replaceState: true });
      return;
    }
    loading = false;
    shown = found === null ? null : { ...found, items, spread, blank };
  }

  $effect(() => {
    if (!known) return;
    const blank = sizes.length > 0;
    void load(choice, spreadAt(choice.page, wide.current, blank), blank, !signedIn);
  });

  const pages = $derived(shown ? pageCount(shown.total, shown.blank) : 1);
  const countOf = (n: number) => `${n} ${n === 1 ? "puzzle" : "puzzles"}`;
  const tabs = $derived.by(() => {
    const levels = shown?.levels;
    const all = levels && levels.easy + levels.medium + levels.hard;
    return [
      { key: "", ready: true, name: "All", count: all },
      ...LEVELS.map((l) => ({ key: l, ready: true, name: levelName(l), count: levels?.[l] })),
    ];
  });

  /** The puzzles on the open pages' `i`-th, which has one place fewer beside the blank square. */
  function squares({ items, spread, blank }: Shown, i: number) {
    const taken = blank && spread.first === 0 ? 1 : 0;
    return items.slice(Math.max(0, i * PAGE_SQUARES - taken), (i + 1) * PAGE_SQUARES - taken);
  }
</script>

<svelte:head>
  <title>Puzzles · Loophole</title>
</svelte:head>

{#snippet turn(to: number, words: string, forward: boolean)}
  {#if to >= 0 && to < pages}
    <a class="turn" href={choicePath({ ...choice, page: to })} data-sveltekit-keepfocus>
      {#if forward}{words}{/if}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={forward ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} /></svg>
      {#if !forward}{words}{/if}
    </a>
  {:else}
    <span></span>
  {/if}
{/snippet}

{#snippet sheet(i: number)}
  <div class="sheet">
    {#if shown === null}
      {#if i === 0}<p>Couldn't reach the server. Check your connection and try again.</p>{/if}
    {:else if shown}
      {@const { first, count } = shown.spread}
      {#if i === 0 && shown.total === 0 && tagged}
        <p>No puzzle has all of these tags. Take one off to see more.</p>
      {/if}
      <ul aria-label="Page {first + i + 1}">
        {#if i === 0 && first === 0 && sizes.length > 0}
          <li><BlankSquare level={choice.level ?? "medium"} {sizes} /></li>
        {/if}
        {#each squares(shown, i) as p (p.id)}
          <li><PuzzleSquare puzzle={p} progress={p.progress} me={$auth.status === "user" ? $auth.user.username : null} /></li>
        {/each}
      </ul>
      <div class="foot">
        {#if count === 1}
          {@render turn(first - 1, "Back", false)}
          <span class="number">{first + 1} of {pages}</span>
          {@render turn(first + 1, "Next", true)}
        {:else if i === 0}
          {@render turn(first - 2, "Turn back", false)}
          <span class="number">Page {first + 1}</span>
        {:else}
          <span class="number">{first + 1 < pages ? `Page ${first + 2}` : ""}</span>
          {@render turn(first + 2, "Turn the page", true)}
        {/if}
      </div>
    {/if}
  </div>
{/snippet}
{#snippet left()}{@render sheet(0)}{/snippet}
{#snippet right()}{@render sheet(1)}{/snippet}

<SiteHeader broad />

<main class="page">
  <div class="head">
    <h1>Puzzles</h1>
    <span class="count" role="status">{shown ? countOf(shown.total) : ""}</span>
    {#if tagged}
      <button type="button" class="clear" onclick={() => open({ level: choice.level, page: 0 })}>Clear tags</button>
    {/if}
  </div>

  <fieldset class="tags" aria-label="Tags">
    {#each tags as t, i (t.value)}
      <button type="button" class:gap={i > 0 && tags[i - 1].group !== t.group} aria-pressed={choice[t.group] === t.value} onclick={() => open(toggleTag(choice, t))}>{t.label}</button>
    {/each}
  </fieldset>

  <div aria-busy={loading}>
    <Book
      label="Puzzles"
      pages={wide.current ? [left, right] : [left]}
      {tabs}
      tabsLabel="Level"
      open={choice.level ?? ""}
      onopen={(key) => open({ ...choice, level: isLevel(key) ? key : undefined, page: 0 })}
      side={wide.current ? "right" : "top"}
      wide={wide.current}
    >
      {#snippet tab(t)}
        <b>{t.name}</b>
        {#if wide.current && t.count !== undefined}<span class="in-tab">{countOf(t.count)}</span>{/if}
      {/snippet}
    </Book>
  </div>
</main>

<style>
  .page {
    max-width: 1200px;
    margin: 0 auto;
    padding: 10px 16px calc(20px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .head {
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 14px;
  }

  h1 {
    flex: 1 1 auto;
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 28px;
    line-height: 1.1;
  }

  .count {
    font-size: 15px;
    color: var(--ink-soft);
  }

  .clear {
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ai);
    font-size: 15px;
    font-weight: 700;
    text-decoration: underline;
    cursor: pointer;
  }

  /* On a phone the row runs off the edge and scrolls. */
  .tags {
    min-width: 0;
    margin: 0 -16px;
    padding: 0 16px 2px;
    border: 0;
    display: flex;
    gap: 8px;
    overflow-x: auto;
  }

  .tags button {
    flex: 0 0 auto;
    min-height: 44px;
    padding: 0 15px;
    border: 2px solid var(--ink);
    border-radius: 999px;
    background: var(--sheet);
    color: var(--ink);
    font-size: 15px;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
  }

  .tags button[aria-pressed="true"] {
    background: var(--ink);
    color: var(--on-ink);
  }

  b {
    font-size: 15px;
  }

  .in-tab {
    font-size: 13px;
  }

  .sheet {
    flex: 1 1 auto;
    min-height: 690px;
    padding: 16px 14px 4px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sheet p {
    margin: 0;
    line-height: 1.45;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px 16px;
  }

  .foot {
    min-height: 44px;
    margin-top: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .number {
    font-size: 14px;
    color: var(--ink-soft);
  }

  .turn {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 15px;
    font-weight: 700;
  }

  @media (min-width: 900px) {
    .page {
      padding: 20px 24px 40px;
      gap: 16px;
    }

    h1 {
      font-size: 36px;
    }

    .tags {
      margin: 0;
      padding: 0;
      flex-wrap: wrap;
    }

    .gap {
      margin-left: 10px;
    }

    b {
      font-size: 16px;
    }

    .sheet {
      min-height: 490px;
      padding: 26px 28px 10px;
    }

    ul {
      gap: 18px 20px;
    }
  }

  /* Three squares across once the blank one has room for its buttons. */
  @media (min-width: 1200px) {
    ul {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
