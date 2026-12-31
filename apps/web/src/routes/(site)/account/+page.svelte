<script lang="ts">
  import { goto } from "$app/navigation";
  import { auth } from "$lib/auth/index.ts";
  import GuestImport from "$lib/components/GuestImport.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import { submissions } from "$lib/editor/index.ts";
  import { type Submission, verdictText } from "$lib/editor/submit.ts";
  import { forgetAccount, forgetSyncedProgress } from "$lib/sync/index.ts";

  let password = $state("");
  let error = $state("");
  let logOutError = $state("");
  let busy = $state(false);
  let mine: Submission[] | null = $state(null);
  let mineFailed = $state(false);
  // The player's submitted puzzles and their verdicts (PRD FR-27).
  $effect(() => {
    if ($auth.status === "user" && mine === null) {
      submissions.list().then((list) => {
        if (list === null) mineFailed = true;
        else mine = list;
      });
    }
  });

  async function logOut(userId: string) {
    logOutError = "";
    const result = await auth.logOut();
    if (result.ok) {
      forgetSyncedProgress(userId);
      await goto("/");
    } else logOutError = result.message;
  }

  async function deleteAccount(event: SubmitEvent, userId: string) {
    event.preventDefault();
    busy = true;
    error = "";
    const result = await auth.deleteAccount(password);
    busy = false;
    if (result.ok) {
      forgetAccount(userId);
      await goto("/");
    } else error = result.message;
  }
</script>

<svelte:head>
  <title>Account · Loophole</title>
</svelte:head>

<SiteHeader />

<main class="auth">
  <h1>Account</h1>
  {#if $auth.status === "loading"}
    <p role="status">Loading…</p>
  {:else if $auth.status === "guest"}
    <p>You're not logged in. <a href="/login">Log in</a> or <a href="/signup">sign up</a>.</p>
  {:else}
    {@const user = $auth.user}
    <p>Logged in as <b>{user.username}</b>. Leaderboards and puzzles you publish show this name.</p>
    <GuestImport />
    <p><button class="primary" type="button" onclick={() => logOut(user.id)}>Log out</button></p>
    {#if logOutError}<p class="error" role="alert">{logOutError}</p>{/if}
    <p><a href="/settings">Settings: theme, crosses and mistakes</a></p>
    <!-- A full page load: the public address refuses /admin, and says so better than a page whose requests all fail. -->
    {#if user.isAdmin}<p><a href="/admin" data-sveltekit-reload>Admin: new players, reset links, system health and reports</a></p>{/if}

    <section class="part" aria-labelledby="mine-h">
      <h2 id="mine-h">Your puzzles</h2>
      {#if mineFailed}
        <p role="alert">Couldn't load your puzzles.</p>
      {:else if mine === null}
        <p role="status">Loading…</p>
      {:else if mine.length === 0}
        <p>None yet. <a href="/create">Make one</a>.</p>
      {:else}
        <ul class="mine">
          {#each mine as s (s.id)}
            <li>
              <b>{s.width}×{s.height}</b> ·
              {#if s.verdict === null}
                Checking…
              {:else}
                {verdictText(s.verdict).title}
                {#if s.puzzleId !== null}· <a href="/play/{s.puzzleId}">Play</a>{/if}
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="part" aria-labelledby="delete-h">
      <h2 id="delete-h">Delete account</h2>
      <p>
        This deletes your username, your password and everything saved for your account. It also deletes
        your times on the leaderboards and the copy of your progress in this browser. You can't undo it.
      </p>
      <p>
        Puzzles you published stay in the library without your name. Progress you saved in this browser
        without an account also stays.
      </p>
      <form onsubmit={(e) => deleteAccount(e, user.id)}>
        <label>
          Password
          <input type="password" autocomplete="current-password" required maxlength="128" bind:value={password} />
        </label>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <button class="danger" type="submit" disabled={busy}>Delete my account</button>
      </form>
    </section>
  {/if}
</main>

<style>
  /* Account artboard: each part is a column 10px apart, 26px below what comes before it. */
  .part {
    margin-top: 26px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .part > * {
    margin: 0;
  }

  .part p,
  .mine {
    font-size: 15px;
    line-height: 1.5;
  }

  .part form {
    gap: 10px;
  }

  .mine {
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    color: var(--ink-soft);
  }

  .mine b {
    color: var(--ink);
  }
</style>
