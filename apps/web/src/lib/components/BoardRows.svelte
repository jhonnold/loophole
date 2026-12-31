<script lang="ts">
  import type { Leaderboard } from "../daily/api.ts";
  import { boardRows, rowName } from "../daily/view.ts";
  import { formatClock } from "../game/timer.ts";

  interface Props {
    /** The board; null when it couldn't be read, undefined while loading. */
    board: Leaderboard | null | undefined;
  }

  let { board }: Props = $props();

  const rows = $derived(board ? boardRows(board.entries) : []);
</script>

<!-- A leaderboard's rows (Standings artboards, PRD FR-23): the top times, a gap, then the player's
     row and its neighbours. The player's row is outlined in ai and says "You". -->
{#if board === undefined}
  <p role="status">Loading…</p>
{:else if board === null}
  <p role="status">Couldn't load the leaderboard.</p>
{:else if rows.length === 0}
  <p>No ranked solves yet.</p>
{:else}
  <ol>
    {#each rows as row (row.kind === "gap" ? `gap-${row.after}` : row.entry.rank)}
      {#if row.kind === "gap"}
        <li class="gap" aria-hidden="true"><span class="rank">…</span></li>
      {:else}
        <li class:me={row.entry.me}>
          <span class="rank">{row.entry.rank}</span>
          <span class="name">{rowName(row.entry)}</span>
          <span class="time">{formatClock(row.entry.timeMs)}</span>
        </li>
      {/if}
    {/each}
  </ol>
{/if}

<style>
  p {
    margin: 0;
    padding: 10px;
    color: var(--ink-soft);
  }

  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    min-height: 42px;
    padding: 0 10px;
    display: flex;
    align-items: center;
    border-bottom: 1px solid var(--hairline);
  }

  .gap {
    min-height: 26px;
    border-bottom: 0;
  }

  .me {
    margin: -1px -2px 0;
    border: 2px solid var(--ai);
    border-radius: 6px;
    background: var(--ai-wash);
    font-weight: 700;
  }

  .rank {
    width: 50px;
    flex: 0 0 auto;
    font-variant-numeric: tabular-nums;
    color: var(--ink-soft);
  }

  .name {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .time {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
</style>
