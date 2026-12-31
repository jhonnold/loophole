<script lang="ts">
  import { goto } from "$app/navigation";
  import { auth } from "$lib/auth/index.ts";
  import SiteHeader from "$lib/components/SiteHeader.svelte";

  let username = $state("");
  let password = $state("");
  let error = $state("");
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = "";
    const result = await auth.logIn(username, password);
    busy = false;
    if (result.ok) await goto("/");
    else error = result.message;
  }
</script>

<svelte:head>
  <title>Log in · Loophole</title>
</svelte:head>

<SiteHeader />

<main class="auth">
  <h1>Log in</h1>
  <form onsubmit={submit}>
    <label>
      Username
      <input type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="64" bind:value={username} />
    </label>
    <label>
      Password
      <input type="password" autocomplete="current-password" required maxlength="128" bind:value={password} />
    </label>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <button class="primary" type="submit" disabled={busy}>Log in</button>
  </form>
  <p>Forgot your password? <a href="/contact">Ask an admin for a reset link</a>.</p>
  <p>New here? <a href="/signup">Sign up</a></p>
  <!-- A guest has no account page, so the theme and play settings are reached from here. -->
  <p>You can change the theme and how play works in <a href="/settings">Settings</a>, also without an account.</p>
</main>
