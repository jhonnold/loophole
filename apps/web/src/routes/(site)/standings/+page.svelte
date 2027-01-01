<script lang="ts">
  import { isLevel, LEVELS, type Level } from "@loophole/core";
  import { MediaQuery } from "svelte/reactivity";
  import { goto } from "$app/navigation";
  import { auth } from "$lib/auth/index.ts";
  import BoardRows from "$lib/components/BoardRows.svelte";
  import PageHead from "$lib/components/PageHead.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import type { DailySet, Leaderboard } from "$lib/daily/api.ts";
  import { coverTint, DAILY_SIZES, PAST_DAILY_SIZES, sizeName, standingsPath } from "$lib/daily/days.ts";
  import { daily } from "$lib/daily/index.ts";
  import { ordinal, standing } from "$lib/daily/view.ts";
  import { levelName } from "$lib/puzzles/source.ts";
  import { searchParams } from "$lib/search-params.ts";

  // Standings (PhoneStandings and WideStandings artboards, PRD FR-23): both daily sizes, today's or
  // of all time. What is shown comes from the address, so it can be linked:
  // ?size=10&scope=all&level=easy. The size only picks the tab that is open on a phone.
  const wide = new MediaQuery("min-width: 720px");

  const asked = $derived(Number(searchParams().get("size")));
  const scope = $derived(searchParams().get("scope") === "all" ? "all" : "today");
  // Dailies of a past size link to its all-time board, which is then the only one shown.
  const past = $derived(scope === "all" && PAST_DAILY_SIZES.includes(asked));
  const size = $derived(past || DAILY_SIZES.includes(asked) ? asked : DAILY_SIZES[0]);
  const askedLevel = $derived.by(() => {
    const level = searchParams().get("level");
    return isLevel(level) ? level : null;
  });

  // The level of today's dailies, which All time opens on; null until the server has said.
  let todayLevel = $state<Level | null>(null);
  const level = $derived(askedLevel ?? todayLevel);

  /** Each size's board: null when it couldn't be read, "missing" when today's puzzle isn't made. */
  let boards = $state<Record<number, Leaderboard | "missing" | null>>({});
  const sizes = $derived(past ? [size] : DAILY_SIZES);
  const shown = $derived(wide.current ? sizes : [size]);
  /** On a phone each size has a tab, which takes the place of its board's heading. */
  const tabbed = $derived(!wide.current && !past);

  // Today's dailies, kept while they are current: switching between Today and All time needs them.
  let dailies: DailySet | null = null;

  async function todays() {
    const current =
      dailies !== null &&
      Date.now() < Date.parse(dailies.nextAt) &&
      dailies.puzzles.every((p) => p.puzzleId !== null);
    if (!current) dailies = await daily.day();
    return dailies;
  }

  // Only the latest choice's answers are shown: a slower answer to an earlier choice is dropped.
  let loads = 0;

  async function load(forSizes: readonly number[], forScope: string, forLevel: Level | null) {
    const token = ++loads;
    boards = {};
    const show = (s: number, board: Leaderboard | "missing" | null) => {
      if (token === loads) boards[s] = board;
    };
    // All-time boards whose level is in the address need nothing from today's set.
    const today = forScope === "all" && forLevel !== null ? null : await todays();
    if (token !== loads) return;
    todayLevel = today?.puzzles[0]?.level ?? null;
    const wanted = forLevel ?? todayLevel;
    for (const s of forSizes) {
      if (forScope === "all") {
        // One board per area and level (PRD FR-23).
        if (wanted === null) show(s, null);
        else void daily.bucketBoard(s * s, wanted).then((board) => show(s, board));
        continue;
      }
      const puzzleId = today?.puzzles.find((p) => p.size === s)?.puzzleId;
      if (today === null) show(s, null);
      else if (!puzzleId) show(s, "missing");
      else void daily.puzzleBoard(puzzleId).then((board) => show(s, board));
    }
  }

  // Reload when the boards chosen change, and when who is logged in is known (their own row). A
  // size that only opens a tab leaves `sizes` as it was.
  $effect(() => {
    if ($auth.status !== "loading") void load(sizes, scope, askedLevel);
  });

  function choose(nextSize: number, nextScope: "today" | "all", nextLevel = askedLevel) {
    void goto(standingsPath(nextSize, nextScope, nextLevel), { replaceState: true, keepFocus: true, noScroll: true });
  }

  const readable = (s: number) => {
    const board = boards[s];
    return board === "missing" ? null : board;
  };
</script>

<PageHead
  title="Daily Slitherlink standings"
  description="The fastest solves of today's 5×5 and 10×10 daily Slitherlink puzzles, and the best times of all at each level."
/>

{#snippet place(s: number)}
  {@const board = readable(s)}
  {#if board}
    {@const { rank, text } = standing(board, $auth.status === "user")}
    {#if rank === null}{text}{:else}You're <b>{ordinal(rank)}</b> {text}{/if}
  {/if}
{/snippet}

{#snippet rows(s: number)}
  {#if boards[s] === "missing"}
    <p class="missing">Today's {sizeName(s)} puzzle isn't ready yet.</p>
  {:else}
    <BoardRows board={readable(s)} />
  {/if}
{/snippet}

<SiteHeader broad />

<main class="page">
  <div class="top">
    <h1>Standings</h1>
    <div class="choices">
      {#if scope === "all"}
        <fieldset class="segments level">
          <legend class="visually-hidden">Level</legend>
          {#each LEVELS as l (l)}
            <button type="button" aria-pressed={l === level} onclick={() => choose(size, "all", l)}>{levelName(l)}</button>
          {/each}
        </fieldset>
      {/if}
      <fieldset class="segments period">
        <legend class="visually-hidden">Period</legend>
        <button type="button" aria-pressed={scope === "today"} onclick={() => choose(size, "today")}>Today</button>
        <button type="button" aria-pressed={scope === "all"} onclick={() => choose(size, "all")}>All time</button>
      </fieldset>
    </div>
  </div>

  <div class="boards" class:single={shown.length === 1}>
    {#if tabbed}
      <fieldset class="tabs">
        <legend class="visually-hidden">Size</legend>
        {#each DAILY_SIZES as s (s)}
          {@const me = readable(s)?.me}
          <button type="button" class="tab" style:background={coverTint(s)} aria-pressed={s === size} onclick={() => choose(s, scope)}>
            <span>{sizeName(s)} {s}×{s}</span>
            <b>{me ? ordinal(me.rank) : "–"}</b>
          </button>
        {/each}
      </fieldset>
    {/if}
    {#each shown as s (s)}
      <section class="board" aria-label="{sizeName(s)} {s}×{s}">
        {#if !tabbed}
          <div class="head" style:background={coverTint(s)}>
            <h2>{sizeName(s)} <span>{s}×{s}</span></h2>
            <p>{@render place(s)}</p>
          </div>
        {/if}
        <div class="sheet">
          {#if tabbed}<p class="line">{@render place(s)}</p>{/if}
          {@render rows(s)}
        </div>
      </section>
    {/each}
  </div>

  <p class="note">
    {scope === "all" ? "Each player's best time on any daily of this size and level." : "Ranked by time."}
    Solves that used a hint aren't listed.
  </p>
</main>

<style>
  .page {
    max-width: 960px;
    margin: 0 auto;
    box-sizing: border-box;
    padding: 14px 16px calc(24px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .top,
  .choices {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  /* On phones the level has a row of its own under the heading. */
  .choices {
    display: contents;
  }

  h1,
  h2,
  .tab b {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
  }

  h1 {
    font-size: 28px;
    line-height: 1.1;
  }

  .segments {
    margin: 0;
    min-width: 0;
    box-sizing: border-box;
    padding: 1px;
    border: 2px solid var(--ink);
    border-radius: 10px;
    background: var(--sheet);
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 2px;
  }

  .period {
    width: 180px;
  }

  .level {
    order: 1;
    width: 100%;
  }

  .segments button {
    height: 42px;
    padding: 0 4px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
  }

  .segments button[aria-pressed="true"] {
    background: var(--ink);
    color: var(--on-ink);
  }

  .tabs {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: end;
    gap: 6px;
  }

  /* The tints are the same in both themes, so what is on them is always ink. */
  .tab,
  .head {
    border: 2px solid var(--ink);
    border-bottom: 0;
    border-radius: 6px 6px 0 0;
    color: #1e1c19;
  }

  .tab {
    height: 60px;
    padding: 0 4px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
  }

  .tab[aria-pressed="true"] {
    height: 72px;
  }

  .tab b {
    font-size: 20px;
    line-height: 1.1;
  }

  .sheet {
    padding: 8px;
    background: var(--sheet);
    border: 2px solid var(--ink);
  }

  .line,
  .head p {
    margin: 0;
    /* Its room is kept while the board loads. */
    min-height: 21px;
    font-size: 15px;
  }

  .line {
    padding: 6px 10px 8px;
  }

  .head {
    padding: 14px 18px;
  }

  h2 {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    font-size: 26px;
  }

  h2 span {
    font-family: var(--font-ui);
    font-size: 16px;
    font-weight: 700;
  }

  .missing,
  .note {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
  }

  .missing {
    padding: 10px;
  }

  @media (min-width: 720px) {
    .page {
      padding: 26px 24px 32px;
      gap: 20px;
    }

    h1 {
      font-size: 36px;
    }

    .choices {
      display: flex;
      gap: 12px;
    }

    .period {
      width: 220px;
    }

    .level {
      order: 0;
      width: 300px;
    }

    .boards {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
    }

    .boards.single {
      grid-template-columns: minmax(0, 444px);
    }

    .sheet {
      min-height: 322px;
    }
  }
</style>
