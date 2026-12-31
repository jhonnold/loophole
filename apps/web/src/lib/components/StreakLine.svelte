<script lang="ts">
  import Seal from "./Seal.svelte";

  interface Props {
    streak: number;
    /** The last seven days, oldest first; the last one is today. */
    week: readonly { readonly finished: boolean }[];
    wide: boolean;
  }

  let { streak, week, wide }: Props = $props();

  // Each seal leans its own way, as if stamped by hand.
  const LEANS = [-6, 4, -3, 5, -5, 3, -4];

  const size = $derived(wide ? 28 : 20);
  const done = $derived(week.at(-1)?.finished === true);
  // The days up to today, or up to yesterday until today's is solved, as the streak counts them.
  const seals = $derived(Math.min(streak, done ? 7 : 6));
  const label = $derived(
    seals === 0
      ? "Not solved today yet"
      : `Solved on ${seals === 1 ? "the last day" : `each of the last ${seals} days`}`,
  );
</script>

<!-- The streak (PRD FR-24): how many days in a row, a seal for each of the last ones, and a dashed
     square for today until one of its puzzles is solved. -->
<section class:wide aria-label="Streak">
  <span class="count"><b>{streak} {streak === 1 ? "day" : "days"}</b> in a row</span>
  <span class="seals" role="img" aria-label={label}>
    {#each LEANS.slice(0, seals) as lean (lean)}<Seal {size} {lean} />{/each}
    {#if !done}<span class="today" style:width="{size}px" style:height="{size}px"></span>{/if}
  </span>
</section>

<style>
  section {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }

  .count {
    font-size: 15px;
  }

  .wide .count {
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 20px;
  }

  .wide b {
    font-weight: inherit;
  }

  .seals {
    display: flex;
    gap: 3px;
  }

  .today {
    border: 2px dashed var(--pencil);
    border-radius: 4px;
  }
</style>
