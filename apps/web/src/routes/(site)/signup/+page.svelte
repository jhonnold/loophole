<script lang="ts">
  import { auth } from "$lib/auth/index.ts";
  import NewPasswordFields, { MISMATCH } from "$lib/components/NewPasswordFields.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";

  let username = $state("");
  let password = $state("");
  let confirm = $state("");
  let topic = $state("");
  let error = $state("");
  let busy = $state(false);
  let waiting = $state("");

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (password !== confirm) {
      error = MISMATCH;
      return;
    }
    busy = true;
    error = "";
    const result = await auth.signUp({ username, password, topic });
    busy = false;
    if (result.ok) waiting = username.trim();
    else error = result.message;
  }
</script>

<svelte:head>
  <title>Sign up · Loophole</title>
</svelte:head>

<SiteHeader />

<main class="auth">
  <h1>Sign up</h1>
  {#if waiting}
    <p class="done" role="status">
      Thanks, <b>{waiting}</b>. An admin must approve your account by hand. This can take a few days. Loophole
      doesn't send you a message. To see if your account is ready, come back and
      <a href="/login">log in</a>.
    </p>
    <p>
      Until then, you can <a href="/">play without an account</a>. Your progress stays in this browser.
      You can add it to your account later.
    </p>
  {:else}
    <p>
      You can play every puzzle without an account. An admin approves each new account by hand.
    </p>
    <form onsubmit={submit}>
      <label>
        Username
        <input type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="20" pattern="\s*[A-Za-z0-9_.\-]*[A-Za-z0-9][A-Za-z0-9_.\-]*\s*" title="Use only A–Z, 0–9, _ . or -, with at least one letter or digit." bind:value={username} />
        <span class="hint">3 to 20 characters: A–Z, 0–9, _ . or -. Everyone sees your username on leaderboards, and you can't change it.</span>
      </label>
      <NewPasswordFields label="Password" bind:password bind:confirm />
      <!-- A trap for bots, which fill in every field: people can't see, reach or hear it. The name is
           one that browsers don't fill in by themselves, since a filled one is dropped silently. -->
      <div class="visually-hidden" aria-hidden="true">
        <label>Topic <input type="text" name="topic" tabindex="-1" autocomplete="off" bind:value={topic} /></label>
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <button class="primary" type="submit" disabled={busy}>Ask for an account</button>
    </form>
    <p>Already have an account? <a href="/login">Log in</a></p>
  {/if}
</main>
