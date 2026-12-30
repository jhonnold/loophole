<script lang="ts" module>
  // Hints this page has already panned to. A board remounts on resume, and must not pan back to a hint
  // the player has since moved away from, so this lives outside the component.
  const panned = new WeakSet<object>();
</script>

<script lang="ts">
  import { type BoardAnalysis, CellShade, EdgeState, NONE, type Puzzle } from "@loophole/core";
  import { untrack } from "svelte";
  import { type CellChange, type EdgeChange, nextShade, nextState } from "../game/board.ts";
  import { cellPoint, edgeSegment, type Layout, type Point, type Segment } from "../game/geometry.ts";
  import { PointerGesture, ShadeGesture } from "../game/gesture.ts";
  import { type HintMarks, hintRect } from "../game/hint.ts";
  import {
    boardCommand,
    cellBeside,
    edgeBeside,
    edgeLabel,
    moveCell,
    moveCursor,
    shadeLabel,
  } from "../game/keyboard.ts";
  import { BoardPointers } from "../game/pointers.ts";
  import {
    miniJump,
    miniLayout,
    revealRect,
    type Size,
    SVG_MAX_SIZE,
    type View,
    wheelView,
    ZOOM_BAR,
    ZOOM_STEP,
    type ZoomLimits,
    zoomAround,
  } from "../game/viewport.ts";
  import BoardCanvas from "./BoardCanvas.svelte";
  import BoardSvg from "./BoardSvg.svelte";
  import MiniMap from "./MiniMap.svelte";
  import ZoomControls from "./ZoomControls.svelte";

  interface Props {
    puzzle: Puzzle;
    edges: Uint8Array;
    /** The player's cell shades (`CellShade`), one per cell. */
    shades: Uint8Array;
    /** Shade mode: taps, drags and board keys shade cells instead of marking edges. */
    shading: boolean;
    analysis: BoardAnalysis;
    /** The whole board at the current cell size. */
    layout: Layout;
    /** Where the viewport sits on the board; always at (0, 0) for a board that does not zoom. */
    view: View;
    /** The visible box: the board's own size, or the stage for a zoomable board. */
    port: Size;
    /** Zoom range, or null when the board fits and does not zoom. */
    zoom: ZoomLimits | null;
    /** The zoom controls go in a strip under the board. */
    controls: boolean;
    /** No drawing: paused or solved. Zoom and pan still work. */
    locked: boolean;
    /** The hint on show, drawn over the board; null for none. */
    hint: HintMarks | null;
    /** Applies edits; `merge` joins them to the previous undo step (drag strokes). */
    onedit: (changes: EdgeChange[], merge: boolean) => void;
    /** Shades cells; `merge` joins them to the previous undo step (drag strokes). */
    onshade: (changes: CellChange[], merge: boolean) => void;
    /** Moves or zooms the view of a zoomable board. */
    onview: (view: View) => void;
  }

  let {
    puzzle,
    edges,
    shades,
    shading,
    analysis,
    layout,
    view,
    port,
    zoom,
    controls,
    locked,
    hint,
    onedit,
    onshade,
    onview,
  }: Props = $props();

  const grid = $derived(puzzle.grid);
  const S = $derived(layout.cell);
  const canvas = $derived(grid.width > SVG_MAX_SIZE || grid.height > SVG_MAX_SIZE);

  // Keyboard cursor (NFR-5): shown while the board has focus and the keyboard was used last. It is
  // an edge (`cursor`), or in shade mode a cell (`cellCursor`).
  let surface: HTMLDivElement | undefined = $state();
  let cursor = $state(0);
  let cellCursor = $state(0);
  let focused = $state(false);
  let keyboardMode = $state(false);
  const showCursor = $derived(focused && keyboardMode && !locked);
  const cursorLabel = $derived(
    shading
      ? shadeLabel(grid, cellCursor, puzzle.clues[cellCursor], shades[cellCursor] as CellShade)
      : edgeLabel(grid, cursor, edges[cursor] as EdgeState),
  );
  /** The cursor's ends in board pixels: the edge's two dots, or the cell's opposite corners. */
  const cursorSpan: Segment = $derived.by(() => {
    if (!shading) return edgeSegment(grid, layout, cursor);
    const p = cellPoint(grid, layout, cellCursor);
    return { x1: p.x - S / 2, y1: p.y - S / 2, x2: p.x + S / 2, y2: p.y + S / 2 };
  });
  const cursorBox = $derived.by(() => {
    const s = cursorSpan;
    if (shading) {
      // Inside the cell's lines, but never too small to see on a board zoomed far out.
      const side = Math.max(20, S - 4);
      const inset = (S - side) / 2;
      return { x: s.x1 + inset - view.x, y: s.y1 + inset - view.y, width: side, height: side, radius: 4 };
    }
    const thick = Math.max(20, Math.round(S * 0.48));
    const horizontal = s.y1 === s.y2;
    const len = S + 12;
    const x = horizontal ? s.x1 - 6 : s.x1 - thick / 2;
    const y = horizontal ? s.y1 - thick / 2 : s.y1 - 6;
    return {
      x: x - view.x,
      y: y - view.y,
      width: horizontal ? len : thick,
      height: horizontal ? thick : len,
      radius: thick / 2,
    };
  });

  const pointers = new BoardPointers();
  let gesture: PointerGesture | ShadeGesture | null = null;

  function local(e: { clientX: number; clientY: number }): Point {
    const r = (surface as HTMLDivElement).getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onpointerdown(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const p = local(e);
    const started = pointers.down(e.pointerId, p, view, zoom !== null && e.pointerType !== "mouse");
    if (started === null) return;
    surface?.setPointerCapture(e.pointerId);
    if (started === "zoom") {
      // A second finger: this is a pinch, not a stroke. Marks a stroke already made stay.
      gesture?.cancel();
      gesture = null;
      return;
    }
    keyboardMode = false;
    if (locked) return;
    gesture = shading ? new ShadeGesture(grid, layout) : new PointerGesture(grid, layout);
    gesture.down(p.x + view.x, p.y + view.y);
  }

  function onpointermove(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    if (zoom !== null) {
      const next = pointers.move(e.pointerId, p, grid, port, zoom);
      if (next !== null) {
        onview(next);
        return;
      }
    }
    if (gesture === null || !pointers.drawing) return;
    if (gesture instanceof ShadeGesture) {
      const step = gesture.move(p.x + view.x, p.y + view.y, shades);
      if (step !== null) onshade(step.changes, step.merge);
      return;
    }
    const step = gesture.move(p.x + view.x, p.y + view.y, edges);
    if (step !== null) onedit(step.changes, step.merge);
  }

  function onpointerup(e: PointerEvent) {
    if (!pointers.up(e.pointerId) || gesture === null) return;
    const tapped = gesture.up();
    const shaded = gesture instanceof ShadeGesture;
    gesture = null;
    if (shaded) {
      if (tapped !== NONE && !locked) {
        cellCursor = tapped;
        onshade([[tapped, nextShade(shades[tapped] as CellShade)]], false);
      }
      return;
    }
    if (tapped !== NONE && !locked) {
      cursor = tapped;
      onedit([[tapped, nextState(edges[tapped] as EdgeState)]], false);
    }
  }

  function onpointercancel(e: PointerEvent) {
    if (!pointers.up(e.pointerId)) return;
    gesture?.cancel();
    gesture = null;
  }

  // Wheel and trackpad: Ctrl/⌘ + wheel (and trackpad pinch, which the browser reports the same
  // way) zooms around the pointer; plain wheel and two-finger scroll pan. Svelte adds wheel
  // listeners as passive, so this one is added by hand to be able to stop page zoom and scroll. It
  // covers the whole board, overview map and zoom controls included, and stays put while the view moves
  // (a new `zoom` object comes with every view).
  let boardEl: HTMLDivElement | undefined = $state();
  const zoomable = $derived(zoom !== null);
  $effect(() => {
    const el = boardEl;
    if (el === undefined || !zoomable) return;
    const onwheel = (e: WheelEvent) => {
      // Never let the page scroll or zoom under the board, even while a stroke is held.
      e.preventDefault();
      if (gesture !== null || zoom === null) return;
      onview(wheelView(grid, view, e, local(e), port, zoom));
    };
    el.addEventListener("wheel", onwheel, { passive: false });
    return () => el.removeEventListener("wheel", onwheel);
  });

  function zoomBy(factor: number, at: Point) {
    if (zoom !== null) onview(zoomAround(grid, view, view.cell * factor, at, port, zoom));
  }

  function centre(): Point {
    return { x: port.width / 2, y: port.height / 2 };
  }

  /** Pans so the cursor, with half a cell around it, is on screen and clear of the overview map. */
  function reveal() {
    if (zoom === null) return;
    const s = cursorSpan;
    const rect = {
      x: s.x1 - S / 2,
      y: s.y1 - S / 2,
      width: s.x2 - s.x1 + S,
      height: s.y2 - s.y1 + S,
    };
    onview(revealRect(grid, view, rect, port, zoom));
  }

  // Turning shade mode on or off hands the cursor over between the edges and the cells, so a
  // keyboard player keeps their place. Before the DOM updates, so no stale label is read out. It
  // also ends a press or drag still held, which would go on in the old mode.
  $effect.pre(() => {
    const on = shading;
    untrack(() => {
      gesture?.cancel();
      gesture = null;
      if (on) cellCursor = cellBeside(grid, cursor, cellCursor);
      else cursor = edgeBeside(grid, cellCursor, cursor);
      if (showCursor) reveal();
    });
  });

  // A new hint on a zoomed board pans its marks into view; the view is read without tracking it,
  // so this runs once per hint, not on every pan.
  $effect(() => {
    const marks = hint;
    if (marks === null || panned.has(marks)) return;
    untrack(() => {
      const rect = hintRect(grid, layout, marks);
      if (zoom === null || rect === null) return;
      panned.add(marks);
      onview(revealRect(grid, view, rect, port, zoom));
    });
  });

  /** Moves keyboard focus to the board; the parent calls this after the board remounts. */
  export function focus(): void {
    surface?.focus();
  }

  function onkeydown(e: KeyboardEvent) {
    if (locked || e.ctrlKey || e.metaKey || e.altKey) return;
    // Keys wait until a stroke ends, so a keyboard edit never joins the stroke's undo step.
    if (gesture !== null) return;
    if (zoom !== null && (e.key === "+" || e.key === "=" || e.key === "-")) {
      e.preventDefault();
      const s = cursorSpan;
      const at = { x: (s.x1 + s.x2) / 2 - view.x, y: (s.y1 + s.y2) / 2 - view.y };
      zoomBy(e.key === "-" ? 1 / ZOOM_STEP : ZOOM_STEP, at);
      return;
    }
    const cmd = boardCommand(e.key);
    // Edges can't be marked in shade mode, so X does nothing there.
    if (cmd === null || (shading && cmd.type === "cross")) return;
    e.preventDefault();
    keyboardMode = true;
    if (cmd.type === "move") {
      if (shading) cellCursor = moveCell(grid, cellCursor, cmd.direction);
      else cursor = moveCursor(grid, cursor, cmd.direction);
      reveal();
    } else if (shading) {
      const shade = cmd.type === "cycle" ? nextShade(shades[cellCursor] as CellShade) : CellShade.None;
      onshade([[cellCursor, shade]], false);
    } else if (cmd.type === "cycle") onedit([[cursor, nextState(edges[cursor] as EdgeState)]], false);
    else if (cmd.type === "cross") onedit([[cursor, EdgeState.Cross]], false);
    else if (cmd.type === "erase") onedit([[cursor, EdgeState.Unknown]], false);
  }
</script>

<div
  bind:this={boardEl}
  class="board"
  style:width="{port.width}px"
  style:height="{port.height + (controls ? ZOOM_BAR : 0)}px"
>
  <!-- The board is one focusable widget: pointer input is hit-tested by geometry and keyboard input
       moves an edge or cell cursor, so neither needs DOM elements of its own. The data attributes
       give tests the board's geometry, which a canvas cannot show. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    bind:this={surface}
    class="surface"
    style:height="{port.height}px"
    role="application"
    aria-label="Puzzle board, {grid.width} by {grid.height}. {shading
      ? 'Arrow keys move the cell cursor; Space cycles inside, outside, not shaded.'
      : 'Arrow keys move the edge cursor; Space cycles line, cross, empty.'}"
    aria-describedby="board-cursor"
    tabindex={locked ? -1 : 0}
    data-cell={layout.cell}
    data-margin={layout.margin}
    data-x={view.x}
    data-y={view.y}
    {onpointerdown}
    {onpointermove}
    {onpointerup}
    {onpointercancel}
    {onkeydown}
    onfocus={() => {
      focused = true;
      // Tab and other keyboard focus show the cursor at once, in view; a click does not.
      keyboardMode = surface?.matches(":focus-visible") ?? false;
      if (keyboardMode) reveal();
    }}
    onblur={() => (focused = false)}
  >
    {#if canvas}
      <BoardCanvas {puzzle} {edges} {shades} {analysis} {layout} {view} {port} {hint} />
    {:else}
      <BoardSvg {puzzle} {edges} {shades} {analysis} {layout} {view} {port} {hint} />
    {/if}
    {#if showCursor}
      <svg class="overlay" width={port.width} height={port.height} aria-hidden="true">
        <rect
          class="cursor"
          x={cursorBox.x}
          y={cursorBox.y}
          width={cursorBox.width}
          height={cursorBox.height}
          rx={cursorBox.radius}
        />
      </svg>
    {/if}
  </div>
  <!-- Under the board, clear of the frame and its shadow, so it never hides clues or marks. -->
  {#if showCursor}
    <div class="tip" aria-hidden="true">{cursorLabel}</div>
  {/if}
  {#if zoom !== null}
    {@const limits = zoom}
    <!-- Zoomed all the way out the map would show nothing new, and hide the board's corner. -->
    {#if view.cell > limits.min}
      <MiniMap
        {grid}
        {edges}
        {view}
        {port}
        onjump={(x, y) => onview(miniJump(grid, view, x, y, miniLayout(grid), port, limits))}
      />
    {/if}
    {#if controls}
      <ZoomControls {view} {limits} onzoom={(factor) => zoomBy(factor, centre())} />
    {/if}
  {/if}
  <p id="board-cursor" class="visually-hidden" aria-live="polite">{showCursor ? cursorLabel : ""}</p>
</div>

<style>
  .board {
    position: relative;
  }

  .surface {
    position: relative;
    width: 100%;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    cursor: pointer;
    outline: none;
  }

  .overlay {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
  }

  .cursor {
    fill: none;
    stroke: var(--ai);
    stroke-width: 3;
  }

  .tip {
    position: absolute;
    left: 50%;
    top: calc(100% + 14px);
    transform: translateX(-50%);
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--ai);
    color: var(--on-ink);
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }
</style>
