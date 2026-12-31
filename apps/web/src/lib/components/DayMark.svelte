<script lang="ts">
  import type { PageStatus } from "../daily/view.ts";
  import Seal from "./Seal.svelte";

  interface Props {
    kind: PageStatus["kind"];
    /** The side in CSS pixels. */
    size: number;
  }

  let { kind, size }: Props = $props();
</script>

<!-- How one of a day's puzzles stands, on the day's tab. The tab's name says it in words. -->
{#if kind === "solved" || kind === "late"}
  <Seal {size} late={kind === "late"} lean={-5} />
{:else}
  <span class={kind} aria-hidden="true" style:width="{size}px" style:height="{size}px"></span>
{/if}

<style>
  span {
    flex: 0 0 auto;
    border: 2px solid var(--ink);
    border-radius: 4px;
    background: var(--sheet);
  }

  .playing {
    background: var(--ai);
  }

  .missed,
  .missing {
    border: 2px dashed var(--pencil);
    background: none;
  }
</style>
