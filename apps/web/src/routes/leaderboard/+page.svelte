<script lang="ts">
  import { isLevel, LEVELS, type Level } from "@loophole/core";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { auth } from "$lib/auth/index.ts";
  import LeaderboardCard from "$lib/components/LeaderboardCard.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import type { Leaderboard } from "$lib/daily/api.ts";
  import { DAILY_SIZES, leaderboardPath, PAST_DAILY_SIZES, sizeName } from "$lib/daily/days.ts";
  import { daily } from "$lib/daily/index.ts";
  import { levelName } from "$lib/puzzles/source.ts";

  // The board shown comes from the address, so it can be linked:
  // ?size=10&scope=all&level=easy.
  const asked = $derived(Number(page.url.searchParams.get("size")));
  const scope = $derived(page.url.searchParams.get("scope") === "all" ? "all" : "today");
  // Dailies of a past size link to its all-time board, which has no size button here.
  const sizes = $derived(scope === "all" ? [...DAILY_SIZES, ...PAST_DAILY_SIZES] : DAILY_SIZES);
  const size = $derived(sizes.includes(asked) ? asked : DAILY_SIZES[0]);
  const askedLevel = $derived.by(() => {
    const level = page.url.searchParams.get("level");
    return isLevel(level) ? level : null;
  });

  // The level of today's dailies, which All time opens on; null until the server has said.
  let todayLevel = $state<Level | null>(null);
  const level = $derived(askedLevel ?? todayLevel);

  let board = $state<Leaderboard | null | undefined>(undefined);
  let missing = $state(false);

  const caption = $derived(
    scope === "today"
      ? `${size * size} cells · today`
      : `${size * size} cells${level === null ? "" : ` · ${level}`} · all time`,
  );

  // Only the latest choice's answers are shown: a slower answer to an earlier choice is dropped.
  let loads = 0;

  async function load(forSize: number, forScope: string, forLevel: Level | null) {
    const token = ++loads;
    const latest = () => token === loads;
    board = undefined;
    missing = false;
    // An all-time board whose level is in the address needs nothing from today's set.
    const today = forScope === "all" && forLevel !== null ? null : await daily.day();
    if (!latest()) return;
    const ofSize = today?.puzzles.find((p) => p.size === forSize);
    todayLevel = ofSize?.level ?? null;
    if (forScope === "all") {
      // One board per area and level (PRD FR-23).
      const wanted = forLevel ?? todayLevel;
      const result = wanted === null ? null : await daily.bucketBoard(forSize * forSize, wanted);
      if (latest()) board = result;
      return;
    }
    const puzzleId = ofSize?.puzzleId ?? null;
    if (today !== null && puzzleId === null) {
      missing = true;
      board = null;
      return;
    }
    const result = puzzleId === null ? null : await daily.puzzleBoard(puzzleId);
    if (latest()) board = result;
  }

  // Reload when the board chosen changes, and when who is logged in is known (their own row).
  $effect(() => {
    if ($auth.status !== "loading") void load(size, scope, askedLevel);
  });

  function choose(nextSize: number, nextScope: "today" | "all", nextLevel = askedLevel) {
    void goto(leaderboardPath(nextSize, nextScope, nextLevel), { replaceState: true, keepFocus: true, noScroll: true });
  }
</script>

<svelte:head>
  <title>Leaderboard · Loophole</title>
</svelte:head>

<SiteHeader />

<main class="page">
  <h1>Leaderboards</h1>

  <fieldset class="choices">
    <legend class="visually-hidden">Size</legend>
    {#each DAILY_SIZES as s (s)}
      <button type="button" class="chip" aria-pressed={s === size} onclick={() => choose(s, scope)}>
        {sizeName(s)} {s}×{s}
      </button>
    {/each}
  </fieldset>
  <fieldset class="choices">
    <legend class="visually-hidden">Period</legend>
    <button type="button" class="chip" aria-pressed={scope === "today"} onclick={() => choose(size, "today")}>Today</button>
    <button type="button" class="chip" aria-pressed={scope === "all"} onclick={() => choose(size, "all")}>All time</button>
  </fieldset>
  {#if scope === "all"}
    <fieldset class="choices">
      <legend class="visually-hidden">Level</legend>
      {#each LEVELS as l (l)}
        <button type="button" class="chip" aria-pressed={l === level} onclick={() => choose(size, "all", l)}>{levelName(l)}</button>
      {/each}
    </fieldset>
  {/if}

  {#if missing}
    <p class="soft">Today's {sizeName(size)} puzzle isn't ready yet.</p>
  {:else}
    <LeaderboardCard --rank-width="52px" {board} {caption} />
  {/if}
  {#if scope === "all"}
    <p class="soft">Each player's best time on any daily puzzle of this size and level.</p>
  {/if}
</main>

<style>
  .page {
    max-width: 640px;
    margin: 0 auto;
    padding: 16px 16px calc(24px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  /* Leaderboards artboard. */
  @media (min-width: 900px) {
    .page {
      padding-top: 20px;
      padding-bottom: calc(40px + env(safe-area-inset-bottom));
    }
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 32px;
    line-height: 1.15;
  }

  .choices {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  /* Size chips (Home artboard, Practice). */
  .chip {
    flex: 0 0 auto;
    height: 44px;
    padding: 0 14px;
    border-radius: 8px;
    border: 2px solid var(--hairline);
    background: var(--sheet);
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
  }

  .chip[aria-pressed="true"] {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--on-ink);
  }

  .soft {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
  }
</style>
