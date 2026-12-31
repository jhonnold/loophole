<script lang="ts">
  import type { Level } from "@loophole/core";
  import { onDestroy } from "svelte";
  import { goto } from "$app/navigation";
  import { generator, jobStatusText, levelName } from "../puzzles/index.ts";

  interface Props {
    level: Level;
    /** The sizes on offer. */
    sizes: readonly number[];
  }

  let { level, sizes }: Props = $props();

  const words = $derived(levelName(level).toLowerCase());
  let busy = $state(false);
  let status = $state("");
  let error = $state("");
  // Stops following the job when the square goes; the worker still makes the puzzle.
  const controller = new AbortController();
  onDestroy(() => controller.abort());

  async function make(size: number) {
    if (busy) return;
    busy = true;
    error = "";
    status = "Asking for a puzzle…";
    const result = await generator.generate(size, size, level, {
      signal: controller.signal,
      onJob: (job) => {
        status = jobStatusText(job);
      },
    });
    if (controller.signal.aborted) return;
    busy = false;
    status = "";
    if (result.ok) await goto(`/play/${encodeURIComponent(result.puzzleId)}`);
    else error = result.message;
  }
</script>

<!-- The blank square that starts the book on Puzzles: a new puzzle from the worker at the open
     tab's level (PRD FR-7, FR-11). -->
<div class="blank">
  <div class="figure">
    <h2>New {words}</h2>
    <fieldset aria-label="Make one this size">
      {#each sizes as size (size)}
        <!-- aria-disabled, not disabled, so keyboard focus stays on the button while it works. -->
        <button type="button" aria-label="Make {level === "easy" ? "an" : "a"} {words} {size}×{size}" aria-disabled={busy} onclick={() => make(size)}>{size}</button>
      {/each}
    </fieldset>
  </div>
  <!-- Always rendered, so a screen reader is already watching it when the text changes. -->
  <p role="status">{status || (error ? "" : "Pick a size to start")}</p>
  {#if error}<p role="alert">{error}</p>{/if}
</div>

<style>
  .blank {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .figure {
    aspect-ratio: 1;
    padding: 8px;
    border: 2px dashed var(--ink);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 4px;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 16px;
    line-height: 1.15;
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  button {
    height: 44px;
    padding: 0;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: none;
    color: var(--ink);
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
    touch-action: manipulation;
  }

  button[aria-disabled="true"] {
    cursor: default;
    opacity: 0.6;
  }

  p {
    margin: 0;
    font-size: 14px;
    line-height: 1.3;
  }

  p:empty {
    display: none;
  }

  [role="alert"] {
    color: var(--shu);
  }
</style>
