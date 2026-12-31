<script lang="ts">
  interface Props {
    /** The side in CSS pixels. */
    size: number;
    /** Red counts for the streak or was solved in the library; grey is a daily solved too late. */
    late?: boolean;
    /** Degrees; the streak's seals each lean their own way. */
    lean?: number;
  }

  let { size, late = false, lean = -8 }: Props = $props();
</script>

<!-- The 完 seal, small, for the books. The words beside it say the same, so it is decoration. -->
<span
  class="seal"
  class:late
  aria-hidden="true"
  style:width="{size}px"
  style:height="{size}px"
  style:border-width="{size > 40 ? 4 : 2}px"
  style:border-radius="{Math.round(size * 0.18)}px"
  style:font-size="{Math.round(size * 0.52)}px"
  style:transform="rotate({lean}deg)">完</span>

<style>
  .seal {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: solid var(--shu);
    background: color-mix(in srgb, var(--sheet) 88%, transparent);
    color: var(--shu);
    font-family: var(--font-display);
    font-weight: 900;
    line-height: 1;
  }

  .late {
    border-color: var(--ink-soft);
    color: var(--ink-soft);
  }
</style>
