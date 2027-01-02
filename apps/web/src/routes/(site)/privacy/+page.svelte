<script lang="ts">
  import PageHead from "$lib/components/PageHead.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
</script>

<!-- Every line here describes what the server and the browser really store (PRD NFR-6): change it
     together with them. -->
<PageHead
  title="Privacy"
  description="What Loophole stores about you and for how long. No ads, no trackers, no analytics and no email address."
/>

<SiteHeader />

<main class="auth">
  <h1>Privacy</h1>
  <p>You can play without an account. Loophole has no ads, no trackers and no analytics.</p>

  <h2>Without an account</h2>
  <p>
    Your progress, settings and drafts stay in this browser. When you ask for a hint, the browser can
    send your board to the server. The server doesn't keep it. When you ask for a new puzzle, it joins
    the library without a name.
  </p>

  <h2>With an account</h2>
  <p>The server stores:</p>
  <ul>
    <li>Your username and the day you signed up. Everyone sees your username on leaderboards and on puzzles you publish.</li>
    <li>Your password as a hash, so nobody can read it.</li>
    <li>Your boards, your times and your ranked results.</li>
    <li>A random number for each browser you play in. It tells the server which device saved a board.</li>
    <li>The puzzles you send to be published and the reports you send.</li>
  </ul>
  <p>Loophole doesn't ask for your email address. One cookie keeps you logged in for up to 30 days.</p>

  <h2>Your IP address</h2>
  <p>
    To stop abuse, the server counts the requests from each IP address. It also remembers the IP
    addresses that each account logged in from. It keeps both in memory only, for up to 30 days.
  </p>
  <p>
    When you ask for a new puzzle without an account, the server stores your IP address until the
    puzzle is made. The web server in front of Loophole also writes IP addresses in its logs.
  </p>

  <h2>Photos</h2>
  <p>
    When you use a photo in the editor, Loophole sends it to
    <a href="https://openrouter.ai/privacy">OpenRouter</a>. OpenRouter sends it to a company that runs
    an AI model. Loophole uses only companies that say they don't keep photos or train on them.
    Loophole doesn't keep the photo either.
  </p>
  <p>
    A photo can say where it was taken and with which camera. The editor removes this before the photo
    leaves your device.
  </p>

  <h2>Deleting your account</h2>
  <p>
    You can delete your account on your <a href="/account">account page</a>. The server then removes
    everything it stores for your account at once. Puzzles you published stay in the library without
    your name. Backups keep a copy until newer backups replace them.
  </p>

  <h2>Questions</h2>
  <p>Go to <a href="/contact">Contact</a>.</p>
</main>

<style>
  ul {
    margin: 0 0 14px;
    padding-left: 20px;
    color: var(--ink-soft);
  }

  li {
    margin: 4px 0;
  }
</style>
