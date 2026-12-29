<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import { auth } from "../auth/index.ts";
  import type { Draft } from "../editor/draft.ts";
  import { photos } from "../editor/index.ts";
  import { openPhoto, photoJpeg } from "../editor/photo-image.ts";

  interface Props {
    /** The grid's size, from the editor's size fields. */
    width: number;
    height: number;
    /** The most cells a grid in a photo may have. */
    maxCells: number;
    /** A board was read from the photo `jpeg`. */
    onread: (draft: Draft, unreadable: readonly number[], jpeg: Blob) => void;
  }

  let { width, height, maxCells, onread }: Props = $props();

  const CANT_OPEN = "This browser can't open that file. Try a JPEG or PNG photo.";
  const tooLarge = $derived(width * height > maxCells);

  let photo: HTMLCanvasElement | null = null;
  let turns = 0;
  /** The picture as it will be sent, with its address for the preview. */
  let sent = $state.raw<{ jpeg: Blob; url: string } | null>(null);
  let reading = $state.raw<AbortController | null>(null);
  let message: string | null = $state(null);
  let picker: HTMLInputElement | undefined = $state();
  let heading: HTMLHeadingElement | undefined = $state();
  let chooseButton: HTMLButtonElement | undefined = $state();
  let readButton: HTMLButtonElement | undefined = $state();
  let cancelButton: HTMLButtonElement | undefined = $state();
  /** Counts the pictures opened and drawn. Only the latest is shown, whichever is ready first. */
  let latest = 0;

  function show(jpeg: Blob | null) {
    if (sent !== null) URL.revokeObjectURL(sent.url);
    sent = jpeg === null ? null : { jpeg, url: URL.createObjectURL(jpeg) };
  }

  /** Makes a change that takes `button` off the page, and hands its focus on to `next`. */
  async function replace(
    button: HTMLElement | undefined,
    change: () => void,
    next: () => HTMLElement | undefined,
  ) {
    const focused = button !== undefined && document.activeElement === button;
    change();
    if (!focused) return;
    await tick();
    next()?.focus();
  }

  async function draw(opened: HTMLCanvasElement) {
    const job = ++latest;
    const jpeg = await photoJpeg(opened, turns);
    if (job !== latest) return;
    if (jpeg === null) message = CANT_OPEN;
    await replace(chooseButton, () => show(jpeg), () => heading);
  }

  async function choose() {
    const file = picker?.files?.[0];
    if (picker === undefined || file === undefined) return;
    // Cleared so that choosing the same file again counts as a change.
    picker.value = "";
    message = null;
    const job = ++latest;
    const opened = await openPhoto(file);
    if (job !== latest) return;
    if (opened === null) {
      message = CANT_OPEN;
      return;
    }
    photo = opened;
    turns = 0;
    await draw(opened);
  }

  async function turn() {
    if (photo === null) return;
    turns = (turns + 1) % 4;
    message = null;
    await draw(photo);
  }

  async function read() {
    if (sent === null) return;
    const { jpeg } = sent;
    const controller = new AbortController();
    message = null;
    const answer = photos.read(jpeg, width, height, controller.signal);
    await replace(readButton, () => (reading = controller), () => cancelButton);
    const result = await answer;
    await replace(cancelButton, () => (reading = null), () => readButton);
    if (result === null) return;
    if (result.ok) onread(result.draft, result.unreadable, jpeg);
    else message = result.message;
  }

  onDestroy(() => {
    latest++;
    reading?.abort();
    show(null);
  });
</script>

<section class="card" aria-labelledby="photo-h">
  <h2 id="photo-h" bind:this={heading} tabindex="-1">From a photo</h2>
  {#if $auth.status !== "user"}
    <span class="note">Have a puzzle on paper? Its numbers can be read from a photo.</span>
    <a class="button" href="/login">Log in to use a photo</a>
  {:else if !$auth.user.emailVerified}
    <span class="note">Have a puzzle on paper? Its numbers can be read from a photo.</span>
    <a class="button" href="/account">Confirm your email to use a photo</a>
  {:else}
    <input
      bind:this={picker}
      class="visually-hidden"
      type="file"
      accept="image/*"
      aria-label="Photo of a puzzle"
      tabindex="-1"
      onchange={choose}
    />
    {#if sent === null}
      <span class="note">Set the grid size, then choose a sharp photo taken from straight above.</span>
      <button bind:this={chooseButton} type="button" class="button" onclick={() => picker?.click()}>Choose a photo</button>
    {:else}
      <img src={sent.url} alt="The puzzle to read" class:dimmed={reading !== null} />
      {#if reading}
        <p class="note" role="status">Reading the numbers. This can take half a minute.</p>
        <button bind:this={cancelButton} type="button" class="button" onclick={() => reading?.abort()}>Cancel</button>
      {:else}
        <div class="row">
          <button type="button" class="button" onclick={turn}>Turn</button>
          <button type="button" class="button" onclick={() => picker?.click()}>Change</button>
        </div>
        <button bind:this={readButton} type="button" class="button primary" disabled={tooLarge} onclick={read}>
          Read as {width}×{height}
        </button>
        <span class="note">The numbers must be upright, and the size must match the photo.</span>
      {/if}
    {/if}
    {#if tooLarge}
      <p class="note">Photos are read up to {maxCells} cells, such as 20×20. Choose a smaller size.</p>
    {/if}
    <span class="note">Your photo is sent to an AI service to be read. We don't keep it.</span>
  {/if}
  {#if message}<p class="error" role="alert">{message}</p>{/if}
</section>

<style>
  .card {
    background: var(--sheet);
    border: 2px solid var(--ink);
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
  }

  .note {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--ink-soft);
  }

  img {
    display: block;
    width: 100%;
    max-height: 320px;
    object-fit: contain;
    border: 2px solid var(--hairline);
    border-radius: 6px;
  }

  .dimmed {
    opacity: 0.5;
  }

  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .button {
    min-height: 48px;
    padding: 6px 16px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: transparent;
    color: var(--ink);
    font-size: 15px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    cursor: pointer;
  }

  .primary {
    background: var(--ink);
    color: var(--on-ink);
  }

  .primary:disabled {
    background: var(--hairline);
    border-color: var(--hairline);
    color: var(--ink-soft);
    cursor: default;
  }

  .error {
    margin: 0;
    padding: 10px 12px;
    border: 2px solid var(--shu);
    border-radius: 6px;
    font-size: 14px;
    line-height: 1.45;
  }
</style>
