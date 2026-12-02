<script lang="ts">
  import { auth } from "$lib/auth/index.ts";
  import ProgressList from "$lib/components/ProgressList.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import { dropProgress, inProgress, type ProgressPage } from "$lib/sync/index.ts";

  /** How many rows a page asks for; Load more asks for the next ones. */
  const PAGE = 50;

  // Every unsolved puzzle on the account, newest first (InProgress artboard). Undefined while
  // loading; null for a guest or when the server can't be reached.
  let list: ProgressPage | null | undefined = $state(undefined);
  let loadingMore = $state(false);

  let loadedFor: string | null = null;
  $effect(() => {
    if ($auth.status === "loading") return;
    const who = $auth.status === "user" ? $auth.user.id : "guest";
    if (who === loadedFor) return;
    loadedFor = who;
    list = undefined;
    void inProgress(0, PAGE).then((page) => {
      list = page;
    });
  });

  async function more() {
    if (list === null || list === undefined) return;
    loadingMore = true;
    const page = await inProgress(list.items.length, PAGE);
    loadingMore = false;
    if (page === null || list === null || list === undefined) return;
    const seen = new Set(list.items.map((p) => p.puzzleId));
    list = { items: [...list.items, ...page.items.filter((p) => !seen.has(p.puzzleId))], total: page.total };
  }

  async function remove(puzzleId: string) {
    if (list === null || list === undefined) return;
    list = {
      items: list.items.filter((p) => p.puzzleId !== puzzleId),
      total: Math.max(0, list.total - 1),
    };
    await dropProgress(puzzleId);
  }
</script>

<svelte:head>
  <title>In progress · Loophole</title>
</svelte:head>

<SiteHeader />

<main class="page">
  <a class="back" href="/">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    Today
  </a>
  <div class="intro">
    <h1>In progress</h1>
    <p>Unsolved puzzles on your account, most recent first. Solved ones leave the list on their own; × drops one and its saved board.</p>
  </div>

  {#if $auth.status === "guest"}
    <p class="card">Log in to see the puzzles you have in progress on any device. <a href="/login">Log in</a></p>
  {:else if list === null}
    <p class="card">Couldn't reach the server. Check your connection and try again.</p>
  {:else if list !== undefined}
    {#if list.items.length === 0}
      <p class="card">Nothing in progress. <a href="/puzzles">Browse puzzles</a></p>
    {:else}
      <ProgressList items={list.items} from="In progress" onremove={remove} />
      {#if list.items.length < list.total}
        <button type="button" class="more" aria-disabled={loadingMore} onclick={more}>Load more</button>
      {/if}
    {/if}
  {/if}
</main>

<style>
  .page {
    max-width: 960px;
    margin: 0 auto;
    padding: 16px 16px calc(28px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .back {
    align-self: flex-start;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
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

  .intro p {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--ink-soft);
  }

  .card {
    margin: 0;
    padding: 10px 14px;
    background: var(--sheet);
    border: 2px solid var(--ink);
    border-radius: 6px;
    font-size: 14px;
    line-height: 1.5;
  }

  .card a {
    font-weight: 700;
    color: var(--ai);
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
</style>
