<script lang="ts">
  import type { HTMLAnchorAttributes } from "svelte/elements";

  interface Props extends HTMLAnchorAttributes {
    href: string;
    /** Towards the next page; the arrow then follows the words. */
    forward: boolean;
    words: string;
  }

  let { href, forward, words, ...rest }: Props = $props();
</script>

<!-- A link at the foot of a book's page that turns it. -->
<a {href} {...rest}>
  {#if forward}{words}{/if}
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={forward ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} /></svg>
  {#if !forward}{words}{/if}
</a>

<style>
  a {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 15px;
    font-weight: 700;
  }
</style>
