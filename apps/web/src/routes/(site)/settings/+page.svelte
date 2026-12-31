<script lang="ts">
  import { auth } from "$lib/auth/index.ts";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import ThemeSwitch from "$lib/components/ThemeSwitch.svelte";
  import { browserStorage } from "$lib/game/progress.ts";
  import { type PlaySettings, readSettings, saveSettings } from "$lib/settings.ts";

  // Play settings (Settings artboard, FR-33), kept in this browser and saved on each change.
  let settings: PlaySettings = $state.raw(readSettings(browserStorage()));

  function set(change: Partial<PlaySettings>) {
    settings = { ...settings, ...change };
    saveSettings(browserStorage(), settings);
  }

  const SWITCHES = [
    {
      key: "crossClues",
      title: "Cross finished clues",
      detail: "When a number has all its lines, Loophole crosses its other sides for you.",
    },
    {
      key: "crossDots",
      title: "Cross full dots",
      detail: "When two lines meet at a dot, Loophole crosses the other edges of the dot for you.",
    },
  ] as const;

  const MISTAKES = [
    { value: "live", label: "As I go" },
    { value: "ask", label: "When I ask" },
  ] as const;
</script>

<svelte:head>
  <title>Settings · Loophole</title>
</svelte:head>

<SiteHeader />

<main class="page">
  {#if $auth.status === "user"}
    <a class="back" href="/account">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      Account
    </a>
  {:else}
    <a class="back" href="/">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      Today
    </a>
  {/if}
  <h1>Settings</h1>

  <section class="card" aria-labelledby="theme-h">
    <h2 id="theme-h">Theme</h2>
    <ThemeSwitch />
  </section>

  <section class="card" aria-labelledby="play-h">
    <h2 id="play-h">While you play</h2>
    {#each SWITCHES as s (s.key)}
      <div class="row">
        <span class="text">
          <b id="{s.key}-t">{s.title}</b>
          <span id="{s.key}-d" class="soft">{s.detail}</span>
        </span>
        <button
          type="button"
          class="toggle"
          role="switch"
          aria-checked={settings[s.key]}
          aria-labelledby="{s.key}-t"
          aria-describedby="{s.key}-d"
          onclick={() => set({ [s.key]: !settings[s.key] })}
        ><span class="knob"></span></button>
      </div>
    {/each}
    <fieldset class="mistakes" aria-describedby="mistakes-d">
      <legend>Show mistakes</legend>
      <div class="segments">
        {#each MISTAKES as m (m.value)}
          <button type="button" aria-pressed={settings.mistakes === m.value} onclick={() => set({ mistakes: m.value })}>{m.label}</button>
        {/each}
      </div>
      <span id="mistakes-d" class="soft">"When I ask" adds a Check button to the puzzle tools.</span>
    </fieldset>
    <p class="soft note">These settings also apply to ranked dailies. They only mark what the clues already force.</p>
  </section>
</main>

<style>
  .page {
    max-width: 960px;
    margin: 0 auto;
    padding: 16px 16px calc(28px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .back {
    align-self: flex-start;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  h1 {
    margin: -8px 0 0;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 30px;
    line-height: 1.15;
  }

  .card {
    max-width: 560px;
    background: var(--sheet);
    border: 2px solid var(--ink);
    border-radius: 8px;
    padding: 4px 16px 14px;
    display: flex;
    flex-direction: column;
  }

  h2 {
    margin: 12px 0 8px;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 19px;
  }

  .soft {
    font-size: 13px;
    line-height: 1.45;
    color: var(--ink-soft);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 0;
    border-top: 2px solid var(--hairline);
  }

  .text {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .text b {
    font-size: 15px;
  }

  /* An on/off switch: ai when on, the knob at the right. 52×32, inside a 44px-tall row. */
  .toggle {
    position: relative;
    flex: 0 0 auto;
    width: 52px;
    height: 32px;
    padding: 0;
    border: 2px solid var(--ink);
    border-radius: 999px;
    background: var(--sheet);
    cursor: pointer;
    touch-action: manipulation;
  }

  .knob {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--ink);
    transition: left 120ms ease;
  }

  .toggle[aria-checked="true"] {
    background: var(--ai);
  }

  .toggle[aria-checked="true"] .knob {
    left: 23px;
    background: var(--sheet);
    box-shadow: inset 0 0 0 2px var(--ink);
  }

  @media (prefers-reduced-motion: reduce) {
    .knob {
      transition: none;
    }
  }

  .mistakes {
    margin: 0;
    min-width: 0;
    padding: 12px 0 0;
    border: 0;
    border-top: 2px solid var(--hairline);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  legend {
    float: left;
    padding: 0;
    font-size: 15px;
    font-weight: 700;
  }

  .segments {
    clear: both;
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

  .note {
    margin: 12px 0 0;
  }
</style>
