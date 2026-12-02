<script lang="ts">
  import { LEVELS, type Level } from "@loophole/core";
  import { onDestroy } from "svelte";
  import { goto } from "$app/navigation";
  import { generator, jobStatusText, levelName, NEW_PUZZLE_SIZES } from "../puzzles/index.ts";

  let size = $state(7);
  let level = $state<Level>("hard");
  let busy = $state(false);
  let status = $state("");
  let error = $state("");
  // Stops following the job when Home is left; the worker still makes the puzzle.
  const controller = new AbortController();
  onDestroy(() => controller.abort());

  async function make() {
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

<!-- A new practice puzzle from the worker (HomeV2 artboards, New puzzle): a size and a level
     (PRD FR-7), each a segmented control, then the button. -->
<section class="new-puzzle" aria-labelledby="new-h">
  <div class="head">
    <h2 id="new-h">New puzzle <span class="jp">練習</span></h2>
    <span class="soft">Made for you now, proven to have one answer. Unranked.</span>
  </div>
  <div class="choices">
  <fieldset class="field">
    <legend class="label">Size</legend>
    <div class="segments">
      {#each NEW_PUZZLE_SIZES as s (s)}
        <button type="button" aria-pressed={s === size} disabled={busy} onclick={() => (size = s)}>{s}×{s}</button>
      {/each}
    </div>
  </fieldset>
  <fieldset class="field">
    <legend class="label">Level</legend>
    <div class="segments">
      {#each LEVELS as l (l)}
        <button type="button" aria-pressed={l === level} disabled={busy} onclick={() => (level = l)}>{levelName(l)}</button>
      {/each}
    </div>
  </fieldset>
  </div>
  <!-- aria-disabled, not disabled, so keyboard focus stays on the button while it works. -->
  <button type="button" class="primary" aria-disabled={busy} onclick={make}>Make {level === "easy" ? "an" : "a"} {levelName(level).toLowerCase()} {size}×{size} puzzle</button>
  <!-- Always rendered, so a screen reader is already watching it when the text arrives. -->
  <p class="status" role="status">{status}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .new-puzzle {
    padding: 16px;
    background: var(--sheet);
    border: 2px solid var(--ink);
    border-radius: 10px;
    box-shadow: 4px 4px 0 var(--frame-shadow);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  /* Wide screens (HomeV2Desktop artboard): size and level side by side, the button under them. */
  @media (min-width: 900px) {
    .choices {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px;
    }

    .primary {
      align-self: flex-start;
      padding: 0 32px;
    }
  }

  .head {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 20px;
  }

  .jp {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .soft {
    font-size: 14px;
    color: var(--ink-soft);
  }

  .field {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .label {
    margin-bottom: 6px;
    padding: 0;
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .segments {
    display: flex;
    gap: 2px;
    padding: 3px;
    border: 2px solid var(--ink);
    border-radius: 9px;
    background: var(--ground);
  }

  .segments button {
    flex: 1 1 0;
    min-width: 0;
    height: 40px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink);
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
    touch-action: manipulation;
  }

  .segments button[aria-pressed="true"] {
    background: var(--ink);
    color: var(--on-ink);
  }

  .segments button:disabled {
    cursor: default;
  }

  .primary {
    height: 52px;
    border: 0;
    border-radius: 999px;
    background: var(--ink);
    color: var(--on-ink);
    font-size: 16px;
    font-weight: 700;
    cursor: pointer;
    touch-action: manipulation;
  }

  .primary[aria-disabled="true"] {
    cursor: default;
    opacity: 0.6;
  }

  .status {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
  }

  /* Empty, the live region takes no room: cancel the gap above it. */
  .status:empty {
    margin-top: -14px;
  }

  .error {
    margin: 0;
    padding: 10px 12px;
    border-left: 4px solid var(--shu);
    background: var(--ground);
  }
</style>
