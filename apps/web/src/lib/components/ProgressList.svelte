<script lang="ts">
  import type { Schemas } from "@loophole/api-client";
  import { formatClock } from "../game/timer.ts";
  import { progressLabel, puzzleHref } from "../puzzles/label.ts";

  interface Props {
    items: readonly Schemas["ProgressSummary"][];
    /** Where the rows are, for the × button's name: "Remove … from Continue". */
    from: string;
    onremove: (puzzleId: string) => void;
  }

  let { items, from, onremove }: Props = $props();
</script>

<!-- Saved, unsolved puzzles (HomeV2 Continue, InProgress artboards): the puzzle and its clock, then
     a × that drops the saved board. -->
<ul class="rows">
  {#each items as p (p.puzzleId)}
    {@const label = progressLabel(p)}
    <li>
      <a href={puzzleHref(p.puzzleId, p.daily)}><b>{label}</b><span class="clock">{formatClock(p.elapsedMs)}</span></a>
      <button type="button" aria-label="Remove {label} from {from}" onclick={() => onremove(p.puzzleId)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </li>
  {/each}
</ul>

<style>
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  li {
    display: flex;
    align-items: stretch;
    border: 2px solid var(--ink);
    border-radius: 6px;
    background: var(--sheet);
  }

  a {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 60px;
    padding: 6px 4px 6px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  b {
    font-size: 15px;
  }

  .clock {
    font-size: 14px;
    color: var(--ink-soft);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  button {
    flex: 0 0 auto;
    width: 44px;
    padding: 0;
    border: 0;
    border-left: 2px solid var(--hairline);
    border-radius: 0 4px 4px 0;
    background: transparent;
    color: var(--ink-soft);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    touch-action: manipulation;
  }

  button:hover {
    color: var(--shu);
  }
</style>
