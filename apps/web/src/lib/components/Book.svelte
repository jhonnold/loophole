<script lang="ts" module>
  export interface BookTab {
    readonly key: string;
    /** What a screen reader calls the tab, when its own words don't say enough. */
    readonly label?: string;
    /** False for a day still to come: drawn dashed, and not a button. */
    readonly ready: boolean;
  }
</script>

<script lang="ts" generics="T extends BookTab">
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    /** What is on a page lying open: the first, or on a wide screen also the second. */
    sheet: Snippet<[number]>;
    tabs: readonly T[];
    tabsLabel: string;
    /** The open tab's key. */
    open: string;
    onopen: (key: string) => void;
    tab: Snippet<[T]>;
    /** Where the tabs stick out: along the right edge, or on top. */
    side: "right" | "top";
    wide: boolean;
  }

  let { label, sheet, tabs, tabsLabel, open, onopen, tab, side, wide }: Props = $props();
</script>

<!-- An open book with tabs at its edge (Today and Puzzles artboards): the sheets under the open one
     show at the bottom right, and the open tab runs into the page. -->
<section class="book {side}" class:wide aria-label={label}>
  {#if side === "top"}{@render edge()}{/if}
  <div class="cover">
    {#each wide ? [0, 1] : [0] as i (i)}
      <div class="page">{@render sheet(i)}</div>
    {/each}
  </div>
  {#if side === "right"}{@render edge()}{/if}
</section>

{#snippet edge()}
  <fieldset class="tabs" aria-label={tabsLabel}>
    {#each tabs as t (t.key)}
      {#if t.ready}
        <button type="button" class="tab" aria-pressed={t.key === open} aria-label={t.label} onclick={() => onopen(t.key)}>{@render tab(t)}</button>
      {:else}
        <span class="tab">{@render tab(t)}</span>
      {/if}
    {/each}
  </fieldset>
{/snippet}

<style>
  .book {
    display: flex;
    align-items: flex-start;
  }

  .top {
    flex-direction: column;
    align-items: stretch;
  }

  .cover {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    background: var(--sheet);
    border: 2px solid var(--ink);
    border-radius: 6px;
    box-shadow:
      3px 3px 0 var(--sheet),
      5px 5px 0 var(--ink);
  }

  .wide .cover {
    border-radius: 8px;
    box-shadow:
      4px 4px 0 var(--sheet),
      6px 6px 0 var(--ink),
      10px 10px 0 var(--sheet),
      12px 12px 0 var(--ink);
  }

  .top .cover {
    flex: none;
  }

  .page {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .page + .page {
    border-left: 2px solid var(--ink);
  }

  .tabs {
    min-width: 0;
    margin: 0;
    padding: 0 10px;
    border: 0;
    display: flex;
    align-items: flex-end;
    gap: 6px;
  }

  .right .tabs {
    flex: 0 0 46px;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 12px 0 0;
  }

  .right.wide .tabs {
    flex-basis: 104px;
    gap: 6px;
    padding-top: 22px;
  }

  .tab {
    position: relative;
    flex: 1 1 auto;
    height: 44px;
    padding: 0 8px;
    border: 2px solid var(--ink);
    border-bottom: 0;
    border-radius: 8px 8px 0 0;
    background: var(--tab);
    color: var(--ink);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    line-height: 1.3;
  }

  button.tab {
    cursor: pointer;
    touch-action: manipulation;
  }

  .tab[aria-pressed="true"] {
    z-index: 1;
    height: 48px;
    margin-bottom: -2px;
    background: var(--sheet);
  }

  .right .tab {
    flex: 0 0 auto;
    width: 48px;
    height: auto;
    min-height: 52px;
    margin: 0 0 0 -2px;
    padding: 5px 0;
    border: 2px solid var(--ink);
    border-radius: 0 8px 8px 0;
    gap: 3px;
  }

  .right.wide .tab {
    width: 106px;
    min-height: 62px;
    padding: 6px 0 6px 14px;
    align-items: flex-start;
  }

  .right .tab[aria-pressed="true"] {
    border-left: 0;
  }

  /* A day to come: no paper yet, only its outline. */
  .right span.tab {
    margin-left: 0;
    border: 2px dashed var(--pencil);
    border-left: 0;
    background: none;
    color: var(--ink-soft);
  }

  .right:not(.wide) span.tab {
    width: 46px;
  }

  .right.wide span.tab {
    width: 104px;
  }
</style>
