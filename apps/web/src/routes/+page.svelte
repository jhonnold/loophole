<script lang="ts">
  import { createGrid, RULE_IDS } from "@loophole/core";
  import { onMount } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { auth } from "$lib/auth/index.ts";
  import BookCover from "$lib/components/BookCover.svelte";
  import GuestImport from "$lib/components/GuestImport.svelte";
  import NewPuzzle from "$lib/components/NewPuzzle.svelte";
  import ProgressList from "$lib/components/ProgressList.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import StreakCard from "$lib/components/StreakCard.svelte";
  import type { DailySet, DailySummary } from "$lib/daily/api.ts";
  import {
    countdown,
    DAILY_SIZES,
    dailyPath,
    dailyRefreshDue,
    dayHeading,
    msToNextDay,
    sizeName,
    utcDay,
  } from "$lib/daily/days.ts";
  import { daily } from "$lib/daily/index.ts";
  import { type CoverStatus, coverStatus, dailyNote, nextDaily } from "$lib/daily/view.ts";
  import { dropProgress, inProgress, localProgress, type ProgressPage } from "$lib/sync/index.ts";

  /** How many unsolved puzzles Continue shows; the rest are on the In progress page. */
  const CONTINUE_ROWS = 3;

  // Home v2 (HomeV2, HomeV2Guest and HomeV2Desktop artboards): one column on phones, two from
  // 900px, with the streak, Continue and Techniques (or a guest's cards) on the right.
  const wide = new MediaQuery("min-width: 900px");

  // A logged-in player's unsolved puzzles from the server, so they can carry on from any device.
  let continuing: ProgressPage | null = $state(null);
  // Today's daily puzzles: undefined while loading, null when the server can't be reached.
  let today = $state<DailySet | null | undefined>(undefined);
  let summary: DailySummary | null = $state(null);
  let dailyStatuses: Record<number, CoverStatus> = $state({});
  let now = $state(Date.now());
  // When the daily set was last asked for (ms), so the rollover retries are spaced out.
  let fetchedAt = 0;

  const day = $derived(today?.day ?? utcDay(now));
  const dailyCovers: { size: number; puzzleId: string | null }[] = $derived(
    today?.puzzles ?? DAILY_SIZES.map((size) => ({ size, puzzleId: null })),
  );
  const msLeft = $derived(today ? Math.max(0, Date.parse(today.nextAt) - now) : msToNextDay(now));
  const next = $derived(today ? nextDaily(today.puzzles, dailyStatuses) : null);
  const guest = $derived($auth.status === "guest");

  // The day's set doesn't depend on who is logged in, so it's asked for as soon as the page mounts.
  async function refreshDaily() {
    fetchedAt = Date.now();
    today = await daily.day();
    await refreshCovers();
  }

  // The streak and the covers' states depend on who is logged in.
  async function refreshCovers() {
    const user = $auth.status === "user" ? $auth.user : null;
    summary = user === null ? null : await daily.summary(user.id);
    for (const p of today?.puzzles ?? []) {
      const attempt = summary?.attempts.find((a) => a.puzzleId === p.puzzleId);
      const progress =
        p.puzzleId === null ? null : await localProgress(p.puzzleId, createGrid(p.size, p.size));
      dailyStatuses[p.size] = coverStatus({ size: p.size, ready: p.puzzleId !== null, attempt, progress });
    }
  }

  async function refreshContinue() {
    continuing = await inProgress(0, CONTINUE_ROWS);
  }

  async function remove(puzzleId: string) {
    if (continuing !== null) {
      continuing = {
        items: continuing.items.filter((p) => p.puzzleId !== puzzleId),
        total: Math.max(0, continuing.total - 1),
      };
    }
    await dropProgress(puzzleId);
    await refreshCovers();
  }

  onMount(() => {
    void refreshDaily();
    // New puzzles come out at 00:00 UTC (`nextAt`). The device's clock can run ahead of or behind
    // the server's, so once that time has passed, ask again every 30 s until the server answers
    // with the new day. It also asks every 30 s while the server is unreachable or a size class
    // isn't ready yet, so a cover doesn't stay "Not ready yet" after the worker catches up.
    const tick = setInterval(() => {
      now = Date.now();
      if (dailyRefreshDue(today, now) && now - fetchedAt >= 30_000) void refreshDaily();
    }, 1000);
    return () => clearInterval(tick);
  });

  // Covers, the streak and Continue depend on who is logged in, so load them once that is known.
  let loadedFor: string | null = null;
  $effect(() => {
    if ($auth.status === "loading") return;
    const who = $auth.status === "user" ? $auth.user.id : "guest";
    if (who === loadedFor) return;
    loadedFor = who;
    void refreshCovers();
    void refreshContinue();
  });
</script>

<svelte:head>
  <title>Loophole</title>
</svelte:head>

{#snippet chevron()}
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
{/snippet}

{#snippet streak()}
  {#if $auth.status === "user" && summary !== null}
    {#if $auth.user.emailVerified}
      <StreakCard streak={summary.streak} week={summary.week} inline={!wide.current} />
    {:else}
      <p class="card">Confirm your email to play daily puzzles ranked and keep a streak.</p>
    {/if}
  {/if}
{/snippet}

{#snippet heading()}
  <div class="heading">
    <span class="date-line"><span class="date">{dayHeading(day)}</span> · <span class="next" role="timer">new puzzles in {countdown(msLeft)}</span></span>
    <h1>Today's puzzles</h1>
    {#if !wide.current}{@render streak()}{/if}
  </div>
{/snippet}

{#snippet guestCards()}
  <p class="card">With an account, your daily solves are ranked and you keep a streak. <a href="/signup">Sign up</a></p>
  <a class="link-card blue" href="/techniques">
    <span class="technique-icon" aria-hidden="true"><span></span></span>
    <span class="link-text"><b>New to Slitherlink?</b><span>The rules, then every technique the hints use, one picture at a time.</span></span>
    <span class="chevron">{@render chevron()}</span>
  </a>
{/snippet}

{#snippet dailySection()}
  <section class="section" aria-labelledby="daily-h">
    <div class="section-head">
      <h2 id="daily-h">Daily <span class="jp">今日の問題</span></h2>
      {#if today}<span class="soft">{dailyNote(today.puzzles.map((p) => p.level))}</span>{/if}
    </div>
    {#if today === null}
      <p class="card">Daily puzzles need the server, which can't be reached right now.</p>
    {:else}
      <!-- Until the set arrives, the four covers keep their place, hidden, so nothing below moves. -->
      <ul class="covers" class:pending={today === undefined} aria-busy={today === undefined} aria-label="Today's daily puzzles">
        {#each dailyCovers as p (p.size)}
          <li>
            <BookCover
              href={p.puzzleId === null ? null : dailyPath(day, p.size)}
              width={p.size}
              height={p.size}
              name={sizeName(p.size)}
              status={dailyStatuses[p.size] ?? coverStatus({ size: p.size, ready: p.puzzleId !== null })}
            />
          </li>
        {/each}
      </ul>
      {#if next !== null}
        <a class="cta" href={dailyPath(day, next.size)}>{next.verb} {sizeName(next.size)} · {next.size}×{next.size}{@render chevron()}</a>
      {/if}
    {/if}
  </section>
{/snippet}

{#snippet continueSection()}
  {#if $auth.status === "user" && continuing !== null && continuing.items.length > 0}
    <section class="section" aria-labelledby="continue-h">
      <div class="section-head">
        <h2 id="continue-h">Continue</h2>
        <a class="all" href="/in-progress">All in progress ({continuing.total})</a>
      </div>
      <ProgressList items={continuing.items} from="Continue" onremove={remove} />
    </section>
  {/if}
{/snippet}

{#snippet browse()}
  <a class="link-card" href="/puzzles">
    <span class="tints" aria-hidden="true"><span></span><span></span><span></span><span></span></span>
    <span class="link-text"><b>Browse puzzles</b><span>Built-in, player-made and generated, by size and level.</span></span>
    <span class="chevron">{@render chevron()}</span>
  </a>
{/snippet}

{#snippet techniques()}
  <a class="link-card blue" href="/techniques">
    <span class="technique-icon" aria-hidden="true"><span></span></span>
    <span class="link-text"><b>Techniques</b><span>{RULE_IDS.length} rules the hints use, from the easiest to the hardest.</span></span>
    <span class="chevron">{@render chevron()}</span>
  </a>
{/snippet}

<SiteHeader broad />

<main class="page" class:wide={wide.current}>
  <GuestImport dismissible onimported={refreshContinue} />

  {#if wide.current}
    <div class="column">
      {@render heading()}
      {@render dailySection()}
      <NewPuzzle />
      {@render browse()}
    </div>
    <div class="side">
      {#if guest}
        {@render guestCards()}
      {:else}
        {@render streak()}
        {@render continueSection()}
        {@render techniques()}
      {/if}
    </div>
  {:else}
    {@render heading()}
    {#if guest}{@render guestCards()}{/if}
    {@render dailySection()}
    {@render continueSection()}
    <NewPuzzle />
    {@render browse()}
    {#if !guest}{@render techniques()}{/if}
  {/if}
</main>

<style>
  .page {
    max-width: 960px;
    margin: 0 auto;
    padding: 16px 16px calc(28px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  /* HomeV2Desktop artboard: the day's puzzles on the left, the player's own things on the right. */
  .page.wide {
    max-width: 1200px;
    padding: 24px 24px 40px;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 28px 40px;
  }

  .wide > :global(.offer) {
    flex: 1 1 100%;
  }

  .column {
    flex: 999 1 560px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .side {
    flex: 1 1 320px;
    max-width: 380px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .heading {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .date-line {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .next {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 30px;
    line-height: 1.15;
  }

  .wide h1 {
    font-size: 34px;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 20px;
  }

  .jp {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  .soft {
    font-size: 13px;
    color: var(--ink-soft);
  }

  .all {
    font-size: 14px;
    font-weight: 700;
    color: var(--ai);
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

  .covers {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  /* Two by two on phones (HomeV2 artboard), one row on wide screens. */
  @media (min-width: 720px) {
    .covers {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  .covers.pending {
    visibility: hidden;
  }

  .cta {
    height: 52px;
    border-radius: 999px;
    background: var(--ink);
    color: var(--on-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 16px;
    font-weight: 700;
  }

  .cta:hover {
    color: var(--on-ink);
  }

  .link-card {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--sheet);
    border: 2px solid var(--ink);
  }

  .link-card.blue {
    border-color: var(--ai);
  }

  .link-text {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .link-text b {
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 17px;
  }

  .link-text span {
    font-size: 14px;
    line-height: 1.4;
    color: var(--ink-soft);
  }

  .chevron {
    flex: 0 0 auto;
    display: flex;
  }

  .blue .chevron {
    color: var(--ai);
  }

  /* The four daily cover tints, the same in both themes. */
  .tints {
    flex: 0 0 auto;
    display: grid;
    grid-template-columns: repeat(2, 18px);
    gap: 4px;
  }

  .tints span {
    height: 18px;
    border-radius: 3px;
  }

  .tints span:nth-child(1) {
    background: #f2c4ce;
  }

  .tints span:nth-child(2) {
    background: #e8dfc4;
  }

  .tints span:nth-child(3) {
    background: #c8dae6;
  }

  .tints span:nth-child(4) {
    background: #d5e3c2;
  }

  /* A cell with three sides drawn, the shu one closing the loop. */
  .technique-icon {
    position: relative;
    flex: 0 0 auto;
    width: 44px;
    height: 44px;
    border-radius: 6px;
    background: var(--ground);
  }

  .technique-icon span {
    position: absolute;
    left: 10px;
    top: 10px;
    width: 24px;
    height: 24px;
    border: 3px solid var(--ink);
    border-left-color: var(--shu);
    border-radius: 2px;
  }
</style>
