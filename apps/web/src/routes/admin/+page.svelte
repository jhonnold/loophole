<script lang="ts">
  import {
    type AdminHealth,
    accounts,
    elapsedText,
    failureText,
    health,
    queueText,
    type ResetLink,
    type Signup,
    stockText,
  } from "$lib/admin/index.ts";
  import { auth } from "$lib/auth/index.ts";
  import { copyText } from "$lib/clipboard.ts";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import { sizeName } from "$lib/daily/days.ts";
  import { type ReportedPuzzle, reports } from "$lib/puzzles/index.ts";

  let waiting: Signup[] | null = $state(null);
  let waitingError = $state("");
  let resetName = $state("");
  let resetError = $state("");
  let link: ResetLink | null = $state(null);
  let making = $state(false);
  let copied = $state(false);
  let items: ReportedPuzzle[] | null = $state(null);
  let error = $state("");
  let report: AdminHealth | null = $state(null);
  let healthError = $state("");
  let checkedAt = $state(Date.now());

  async function loadWaiting() {
    waitingError = "";
    waiting = await accounts.waiting();
    checkedAt = Date.now();
    if (waiting === null) waitingError = "Couldn't load the sign-ups.";
  }

  async function answer(action: "approve" | "decline", id: string) {
    waitingError = "";
    const result = await accounts[action](id);
    if (result.ok) waiting = (waiting ?? []).filter((s) => s.id !== id);
    else {
      waitingError = result.message;
      // It may be gone: declined by another admin, or expired.
      waiting = (await accounts.waiting()) ?? waiting;
    }
  }

  async function makeLink(event: SubmitEvent) {
    event.preventDefault();
    making = true;
    resetError = "";
    link = null;
    copied = false;
    const result = await accounts.resetLink(resetName);
    making = false;
    if (result.ok) link = result.link;
    else resetError = result.message;
  }

  async function loadHealth() {
    healthError = "";
    report = await health.read();
    checkedAt = Date.now();
    if (report === null) healthError = "Couldn't load the health report.";
  }

  async function load() {
    items = await reports.list();
    if (items === null) error = "Couldn't load the reports.";
  }

  async function act(action: "unpublish" | "dismiss", puzzleId: string) {
    error = "";
    const result = await reports[action](puzzleId);
    if (result.ok) items = (items ?? []).filter((r) => r.puzzleId !== puzzleId);
    else error = result.message;
  }

  $effect(() => {
    if ($auth.status === "user" && $auth.user.isAdmin && items === null) {
      loadWaiting();
      load();
      loadHealth();
    }
  });
</script>

<svelte:head>
  <title>Admin · Loophole</title>
</svelte:head>

<SiteHeader />

<!-- The admins' page: players waiting for approval (FR-19), password reset links (FR-20), system
     health (PRD §5) and reported puzzles that are still published (FR-28). States are written in
     words, never shown by colour alone (NFR-5). -->
<main class="auth">
  <h1>Admin</h1>
  {#if $auth.status === "loading"}
    <p role="status">Loading…</p>
  {:else if $auth.status === "guest" || !$auth.user.isAdmin}
    <p>Admins only.</p>
  {:else}
    <section aria-labelledby="waiting-heading">
      <h2 id="waiting-heading">Waiting for approval</h2>
      {#if waiting === null}
        <p role="status">{waitingError || "Loading…"}</p>
      {:else}
        {#if waitingError}<p class="error" role="alert">{waitingError}</p>{/if}
        {#if waiting.length === 0}
          <p>No one is waiting.</p>
        {/if}
        <ul class="cards">
          {#each waiting as s (s.id)}
            <li>
              <p><b>{s.username}</b> · asked {elapsedText(s.createdAt, checkedAt)} ago</p>
              <div class="actions">
                <button type="button" class="primary" aria-label="Approve {s.username}" onclick={() => answer("approve", s.id)}>Approve</button>
                <button type="button" class="danger" aria-label="Decline {s.username}" onclick={() => answer("decline", s.id)}>Decline</button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section aria-labelledby="reset-heading">
      <h2 id="reset-heading">Reset a password</h2>
      <p>This makes a link that sets a new password once. Make sure that the player really asked for it. Then send the link yourself.</p>
      <form onsubmit={makeLink}>
        <label>
          Username
          <input type="text" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="64" bind:value={resetName} />
        </label>
        {#if resetError}<p class="error" role="alert">{resetError}</p>{/if}
        <button class="secondary" type="submit" disabled={making}>Make a link</button>
      </form>
      {#if link !== null}
        {@const url = link.url}
        <div class="done" role="status">
          <p>
            For <b>{link.username}</b>, until {new Date(link.expiresAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.
            You can't see this link again. Earlier links no longer work.
          </p>
          <input readonly value={url} aria-label="Reset link" onfocus={(e) => e.currentTarget.select()} />
          <button type="button" class="secondary" onclick={async () => (copied = await copyText(url))}>{copied ? "Copied" : "Copy link"}</button>
        </div>
      {/if}
    </section>

    <section aria-labelledby="health-heading">
      <h2 id="health-heading">System health</h2>
      {#if report === null}
        <p role="status">{healthError || "Loading…"}</p>
      {:else}
        <dl class="health">
          <dt>Database</dt>
          <dd>{report.database.ok ? "OK" : `Down: ${report.database.error}`}</dd>
          <dt>Blob storage</dt>
          <dd>{report.blobs.ok ? "OK" : `Down: ${report.blobs.error}`}</dd>
          <dt>Job queue</dt>
          <dd>{queueText(report.jobs, checkedAt)}</dd>
          <dt>Daily puzzles</dt>
          <dd>
            <ul>
              {#each report.dailies as d (d.size)}
                <li>{sizeName(d.size)} {d.size}×{d.size}: {stockText(d.days)}</li>
              {/each}
            </ul>
          </dd>
          <dt>Versions</dt>
          <dd>
            app {report.versions.app}, generator {report.versions.generator}, {report.versions.runtime};
            up {elapsedText(report.startedAt, checkedAt)}
          </dd>
        </dl>
        <h3>Recent failed jobs</h3>
        {#if report.failures.length === 0}
          <p>None.</p>
        {:else}
          <ul class="failures">
            {#each report.failures as f (f.id)}
              <li>
                {failureText(f, checkedAt)}
                {#if f.error}<br /><span class="error-text">{f.error}</span>{/if}
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
      <button type="button" class="secondary" onclick={loadHealth}>Check again</button>
    </section>

    <section aria-labelledby="reports-heading">
      <h2 id="reports-heading">Reported puzzles</h2>
      {#if items === null}
        <p role="status">{error || "Loading…"}</p>
      {:else}
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        {#if items.length === 0}
          <p>No open reports.</p>
        {/if}
        <ul class="cards">
          {#each items as item (item.puzzleId)}
            <li>
              <p>
                <a href="/play/{item.puzzleId}">{item.width}×{item.height} {item.origin}</a>
                · reported by <b>{item.count}</b>
                {item.count === 1 ? "player" : "players"}
              </p>
              <ul class="reasons">
                {#each item.reports as r, i (i)}
                  <li>{r.reason}</li>
                {/each}
              </ul>
              <div class="actions">
                <button type="button" class="danger" onclick={() => act("unpublish", item.puzzleId)}>Unpublish</button>
                <button type="button" class="secondary" onclick={() => act("dismiss", item.puzzleId)}>Dismiss</button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</main>

<style>
  .cards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .cards > li {
    padding: 12px 14px;
    border: 2px solid var(--ink);
    border-radius: 6px;
    background: var(--sheet);
  }

  .done {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .done p {
    margin: 0;
  }

  .reasons {
    margin: 0 0 12px;
    padding-left: 20px;
    color: var(--ink);
  }

  .actions {
    display: flex;
    gap: 10px;
  }

  .health {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 14px;
    margin: 0 0 12px;
  }

  .health dt {
    font-weight: 700;
  }

  .health dd {
    margin: 0;
  }

  .health ul,
  .failures {
    margin: 0;
    padding-left: 18px;
  }

  .failures {
    margin-bottom: 12px;
  }

  .error-text {
    color: var(--ink-soft);
    overflow-wrap: anywhere;
  }

  section {
    margin-bottom: 24px;
  }
</style>
