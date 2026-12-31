<script lang="ts">
  import type { SavedBoard, WeekPuzzle } from "../daily/api.ts";
  import { addDays, countdown, dailyPath, weekday, weekdayDate } from "../daily/days.ts";
  import type { PageStatus } from "../daily/view.ts";
  import { bookPath } from "../daily/week.ts";
  import DailyPuzzle from "./DailyPuzzle.svelte";
  import PageTurn from "./PageTurn.svelte";

  interface Props {
    day: string;
    today: string;
    /** The level's name. */
    level: string;
    puzzles: readonly {
      readonly puzzle: WeekPuzzle;
      readonly saved: SavedBoard | null;
      readonly status: PageStatus;
    }[];
    /** The days to turn to; null at the ends of the book. */
    back: string | null;
    next: string | null;
    /** How long until the next day's puzzles come out. */
    msLeft: number;
    /** Which part of the day this is: all of it on a phone, half of a spread when wide. */
    part: "whole" | "left" | "right";
  }

  let { day, today, level, puzzles, back, next, msLeft, part }: Props = $props();

  const wide = $derived(part !== "whole");
</script>

{#snippet turn(to: string, forward: boolean)}
  <PageTurn
    href={bookPath(to, today)}
    {forward}
    words={to === today ? "Today" : weekdayDate(to, !wide)}
    data-sveltekit-replacestate
    data-sveltekit-keepfocus
    data-sveltekit-noscroll
  />
{/snippet}

<!-- A day in the book of dailies (Today artboards): its date and level, its puzzles, and the links
     that turn to the days beside it. -->
<div class="top" class:wide>
  {#if part !== "right"}<h2>{weekdayDate(day, !wide, true)}</h2>{/if}
  {#if part !== "left"}<span class="level">{level}</span>{/if}
</div>
{#each puzzles as { puzzle, saved, status } (puzzle.size)}
  <div class="puzzle" class:wide>
    <DailyPuzzle
      size={puzzle.size}
      {status}
      href={dailyPath(day, puzzle.size)}
      clues={puzzle.clues}
      edges={saved?.edges ?? null}
      solved={saved?.solved === true}
      {wide}
    />
  </div>
{/each}
<div class="foot" class:wide>
  {#if part !== "right" && back}{@render turn(back, false)}{:else}<span></span>{/if}
  {#if part !== "left" && next}
    {@render turn(next, true)}
  {:else if part !== "left"}
    <span class="next" role="timer">{weekday(addDays(today, 1))} opens in {countdown(msLeft)}</span>
  {/if}
</div>

<style>
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 19px;
    line-height: 1.2;
  }

  .level {
    margin-left: auto;
    font-size: 15px;
    font-weight: 700;
  }

  .wide h2,
  .wide .level {
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 22px;
    line-height: 1.2;
  }

  .puzzle.wide {
    align-self: center;
  }

  .puzzle:not(.wide) + .puzzle {
    padding-top: 14px;
    border-top: 2px solid var(--hairline);
  }

  .foot {
    min-height: 44px;
    margin-top: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .next {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    text-align: right;
    color: var(--ink-soft);
  }

  .wide .next {
    font-size: 15px;
  }
</style>
