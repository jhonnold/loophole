<script lang="ts">
  import { sizeName } from "../daily/days.ts";
  import type { PageStatus } from "../daily/view.ts";
  import PuzzlePreview from "./PuzzlePreview.svelte";
  import Seal from "./Seal.svelte";

  interface Props {
    size: number;
    status: PageStatus;
    href: string;
    /** Wire strings (`docs/FORMAT.md`); not drawn under a band. */
    clues: string | null;
    edges: string | null;
    solved: boolean;
    wide: boolean;
  }

  let { size, status, href, clues, edges, solved, wide }: Props = $props();

  const covered = $derived(status.band !== null);
  const name = $derived(`${sizeName(size)} ${size}×${size}`);
  const words = $derived(wide ? status.button?.long : status.button?.short);
  const filled = $derived(status.kind === "new" || status.kind === "playing");
</script>

<!-- One of a day's puzzles in the book of dailies (Today artboards): the board as it stands, how it
     went, and the way in. A row on a phone, a column on a wide screen. -->
<article class:wide aria-label={name}>
  <h3>{sizeName(size)} <span>{size}×{size}</span></h3>
  <div class="board">
    <PuzzlePreview width={size} height={size} clues={covered ? null : clues} edges={covered ? null : edges} {solved} />
    {#if covered}
      <span class="band">{status.band}</span>
    {:else if status.kind === "solved" || status.kind === "late"}
      <span class="seal"><Seal size={wide ? 68 : 42} late={status.kind === "late"} /></span>
    {/if}
  </div>
  <p>{status.line}</p>
  {#if words}
    <a class:filled {href} aria-label="{words}, {name}">{words}</a>
  {/if}
</article>

<style>
  article {
    display: grid;
    grid-template: auto auto 1fr / auto minmax(0, 1fr);
    grid-template-areas:
      "board name"
      "board line"
      "board button";
    gap: 4px 12px;
  }

  h3 {
    grid-area: name;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 8px;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 20px;
    line-height: 1.1;
  }

  h3 span {
    font-family: var(--font-ui);
    font-size: 15px;
    font-weight: 700;
  }

  .board {
    grid-area: board;
    position: relative;
    align-self: start;
    /* 142px from 390px up, less on the smallest phones. */
    width: clamp(112px, calc(38vw - 6px), 142px);
    aspect-ratio: 1;
    border: 2px solid var(--ink);
    background: var(--sheet);
  }

  .band {
    position: absolute;
    top: 54%;
    left: -2px;
    right: -2px;
    height: 34px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--band);
    color: #fffdf8;
    font-size: 13px;
    font-weight: 700;
  }

  .seal {
    position: absolute;
    top: -10px;
    right: -10px;
    display: flex;
  }

  p {
    grid-area: line;
    margin: 0;
    font-size: 13px;
    line-height: 1.35;
  }

  a {
    grid-area: button;
    align-self: end;
    min-height: 44px;
    border: 2px solid var(--ink);
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .filled,
  .filled:hover {
    background: var(--ink);
    color: var(--on-ink);
  }

  .wide {
    width: 296px;
    grid-template: none;
    grid-template-areas:
      "name"
      "board"
      "line"
      "button";
    gap: 14px;
  }

  .wide h3 {
    font-size: 26px;
  }

  .wide h3 span {
    font-size: 18px;
  }

  .wide .board {
    width: 296px;
  }

  .wide .band {
    height: 62px;
    font-size: 17px;
  }

  .wide .seal {
    top: -16px;
    right: -16px;
  }

  .wide p {
    min-height: 45px;
    font-size: 16px;
    line-height: 1.4;
  }

  .wide a {
    min-height: 48px;
    font-size: 16px;
  }
</style>
