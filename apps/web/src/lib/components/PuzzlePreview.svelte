<script lang="ts">
  import { preview } from "../game/preview.ts";

  interface Props {
    width: number;
    height: number;
    /** Wire strings (`docs/FORMAT.md`); null leaves the clues or the lines out. */
    clues: string | null;
    edges: string | null;
    solved: boolean;
  }

  let { width, height, clues, edges, solved }: Props = $props();

  const p = $derived(preview(width, height, clues, edges, solved));
</script>

<!-- A puzzle drawn small, centred in the box it is put in. The link around it says what it is. -->
<svg viewBox={p.viewBox} aria-hidden="true">
  <path class="wash" d={p.wash} />
  <path class="stroke" d={p.dots} stroke-width={p.dotWidth} />
  <path class="stroke" d={p.lines} stroke-width={p.lineWidth} />
  {#if p.digits}
    <text x={p.digits.x} y={p.digits.y}>{p.digits.text}</text>
  {/if}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .wash {
    fill: var(--solved-wash);
  }

  .stroke {
    fill: none;
    stroke: var(--ink);
    stroke-linecap: round;
  }

  text {
    fill: var(--ink);
    font-size: 0.58px;
    font-weight: 500;
    text-anchor: middle;
  }
</style>
