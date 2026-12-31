<script lang="ts">
  import { formatClock } from "../game/timer.ts";
  import { puzzleHref } from "../puzzles/label.ts";
  import type { ProgressPage } from "../sync/index.ts";
  import PuzzlePreview from "./PuzzlePreview.svelte";

  interface Props {
    /** The newest puzzles in progress, and how many there are in all. */
    page: ProgressPage;
    /** Forgets a puzzle's saved board. */
    onputaway: (puzzleId: string) => void;
  }

  let { page, onputaway }: Props = $props();
</script>

<!-- The player's unsolved puzzles, newest first (Today artboards, PRD FR-21). The row scrolls. -->
<section aria-labelledby="desk-h">
  <div class="head">
    <h2 id="desk-h">Still on your desk</h2>
    <a class="all" href="/puzzles?status=in-progress">All {page.total}</a>
  </div>
  <ul>
    {#each page.items as p (p.puzzleId)}
      {@const size = `${p.width}×${p.height}`}
      {@const time = formatClock(p.elapsedMs)}
      <li>
        <a class="board" href={puzzleHref(p.puzzleId, p.daily)} aria-label="Carry on with {size}, {time} so far">
          <PuzzlePreview width={p.width} height={p.height} clues={p.clues} edges={p.edges} solved={false} />
        </a>
        <div class="foot">
          <span class="words"><b>{size}</b><span>{time}</span></span>
          <button type="button" aria-label="Put away {size}" onclick={() => onputaway(p.puzzleId)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
          </button>
        </div>
      </li>
    {/each}
  </ul>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 22px;
    line-height: 1.2;
  }

  .all {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    color: var(--ai);
    font-size: 15px;
    font-weight: 700;
    text-decoration: underline;
  }

  /* On a phone the row runs off the edge. The padding leaves room for the focus ring. */
  ul {
    margin: -5px -16px;
    padding: 5px 16px;
    list-style: none;
    display: flex;
    gap: 12px;
    overflow-x: auto;
  }

  li {
    flex: 0 0 104px;
  }

  .board {
    display: block;
    aspect-ratio: 1;
    padding: 2px;
    border: 2px solid var(--ink);
    background: var(--sheet);
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .words {
    display: flex;
    flex-direction: column;
    font-size: 13px;
    line-height: 1.25;
    color: var(--ink-soft);
  }

  b {
    font-size: 14px;
    color: var(--ink);
  }

  button {
    width: 44px;
    height: 44px;
    margin-right: -12px;
    padding: 0;
    border: 0;
    background: none;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  @media (min-width: 900px) {
    ul {
      margin: -5px;
      padding: 5px;
      gap: 24px;
    }

    li {
      flex-basis: 142px;
    }
  }
</style>
