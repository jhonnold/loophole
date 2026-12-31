<script lang="ts">
  import { type LibraryEntry, levelName } from "../puzzles/index.ts";
  import { puzzleHref, squareLine } from "../puzzles/label.ts";
  import PuzzlePreview from "./PuzzlePreview.svelte";
  import Seal from "./Seal.svelte";

  interface Props {
    puzzle: LibraryEntry;
    /** The player's board: the account's, or a guest's from this device. */
    progress: LibraryEntry["progress"];
    /** The logged-in player's username. */
    me: string | null;
  }

  let { puzzle, progress, me }: Props = $props();
</script>

<!-- A puzzle in the book on Puzzles: drawn as it stands, with a seal once solved. -->
<a href={puzzleHref(puzzle.id, puzzle.daily)}>
  <span class="figure">
    <PuzzlePreview
      width={puzzle.width}
      height={puzzle.height}
      clues={puzzle.clues}
      edges={progress?.edges ?? null}
      solved={progress?.solved === true}
    />
    {#if progress?.solved}
      <span class="seal"><Seal size={38} late={progress.late} /></span>
    {/if}
  </span>
  <span class="text">
    <b>{puzzle.width}×{puzzle.height} {levelName(puzzle.level)}{#if progress?.solved}<span class="visually-hidden">, solved</span>{/if}</b>
    <span class="line">{squareLine(puzzle, progress, me)}</span>
  </span>
</a>

<style>
  a {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .figure {
    position: relative;
    aspect-ratio: 1;
    min-height: 0;
    padding: 4px;
    border: 2px solid var(--ink);
    background: var(--sheet);
  }

  .seal {
    position: absolute;
    right: -8px;
    top: -9px;
    display: flex;
  }

  .text {
    min-height: 38px;
    display: flex;
    flex-direction: column;
    line-height: 1.3;
  }

  b {
    font-size: 15px;
  }

  .line {
    overflow: hidden;
    font-size: 14px;
    color: var(--ink-soft);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
