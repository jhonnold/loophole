<script lang="ts">
  import type { Leaderboard } from "../daily/api.ts";
  import BoardRows from "./BoardRows.svelte";

  interface Props {
    /** The board; null when it couldn't be read, undefined while loading. */
    board: Leaderboard | null | undefined;
    /** The line next to the heading, e.g. "49 cells · today". */
    caption: string;
  }

  let { board, caption }: Props = $props();
</script>

<!-- 番付 Leaderboard on the Solved screen (Solved artboard, PRD FR-23). -->
<section class="board" aria-labelledby="lb-h">
  <div class="head">
    <h2 id="lb-h">番付 Leaderboard</h2>
    <span class="caption">{caption}</span>
  </div>
  <div class="rows"><BoardRows {board} /></div>
  <p class="note">Ranked by time within puzzles of the same area. Solves that used a hint are not listed.</p>
</section>

<style>
  .board {
    background: var(--sheet);
    border: 2px solid var(--ink);
    border-radius: 6px;
    display: flex;
    flex-direction: column;
  }

  .head {
    padding: 12px 14px 8px;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    border-bottom: 2px solid var(--hairline);
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 19px;
  }

  .caption {
    font-size: 13px;
    color: var(--ink-soft);
  }

  .rows {
    padding: 4px;
  }

  .note {
    margin: 0;
    padding: 10px 14px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--ink-soft);
    border-top: 2px solid var(--hairline);
  }
</style>
