<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { type PhotoReview, reviewText } from "../editor/photo.ts";

  interface Props {
    review: PhotoReview;
    onconfirm: () => void;
    ondiscard: () => void;
  }

  let { review, onconfirm, ondiscard }: Props = $props();

  // The photo stays the same for the whole review; only the cells to check change.
  const photoUrl = URL.createObjectURL(untrack(() => review.photo));
  onDestroy(() => URL.revokeObjectURL(photoUrl));

  let heading: HTMLHeadingElement | undefined = $state();
  let large: HTMLDialogElement | undefined = $state();

  // The board just changed far from the button that was pressed: bring the player to it.
  $effect(() => {
    heading?.focus();
  });
</script>

<section class="card" aria-labelledby="review-h">
  <h2 id="review-h" bind:this={heading} tabindex="-1">Check it against your photo</h2>
  <button type="button" class="photo" aria-label="Enlarge the photo" onclick={() => large?.showModal()}>
    <img src={photoUrl} alt="Your puzzle" />
  </button>
  <p role="status">{reviewText(review)}</p>
  <div class="actions">
    <button type="button" class="button primary" onclick={onconfirm}>It matches my photo</button>
    <button type="button" class="button" onclick={ondiscard}>Discard</button>
  </div>
</section>

<dialog bind:this={large} aria-label="Your photo, enlarged">
  <button type="button" class="button close" onclick={() => large?.close()}>Close</button>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, and keyboards need focus for that -->
  <section class="scroll" aria-label="Photo" tabindex="0">
    <img src={photoUrl} alt="Your puzzle, enlarged" />
  </section>
</dialog>

<style>
  .card {
    background: var(--sheet);
    border: 2px solid var(--ai);
    border-radius: 6px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 18px;
    outline: none;
    scroll-margin-top: 80px;
  }

  p {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--ink-soft);
  }

  .photo {
    padding: 0;
    border: 2px solid var(--hairline);
    border-radius: 6px;
    background: transparent;
    overflow: hidden;
    cursor: zoom-in;
  }

  .photo img {
    display: block;
    width: 100%;
    max-height: 46vh;
    object-fit: contain;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .button {
    flex: 1 1 auto;
    height: 48px;
    padding: 0 16px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: transparent;
    color: var(--ink);
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
  }

  .primary {
    background: var(--ink);
    color: var(--on-ink);
  }

  dialog {
    max-width: 96vw;
    max-height: 96dvh;
    padding: 12px;
    border: 2px solid var(--ink);
    border-radius: 6px;
    background: var(--sheet);
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 0.6);
  }

  .close {
    flex: none;
    align-self: flex-end;
  }

  .scroll {
    overflow: auto;
    min-height: 0;
  }

  .scroll img {
    display: block;
    max-width: none;
  }
</style>
