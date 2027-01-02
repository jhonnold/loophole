<script lang="ts">
  import PageHead from "$lib/components/PageHead.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
  import { DISCORD_URL, ISSUES_URL, SECURITY_REPORT_URL } from "$lib/contact.ts";
</script>

<PageHead
  title="Contact"
  description="Report a problem with Loophole, get help with a lost password, or send an idea."
/>

<SiteHeader />

<main class="auth">
  <h1>Contact</h1>

  <h2>Something is broken</h2>
  <p>
    Open an <a href={ISSUES_URL}>issue on GitHub</a>. You need a GitHub account, and everyone can read
    what you write. You can send ideas there too.
  </p>

  <h2>Lost passwords and private questions</h2>
  <p>
    Join the <a href={DISCORD_URL}>Loophole server on Discord</a>. Then send a direct message to an
    admin.
  </p>
  <p>
    If you lost your password, include your username. The admin sends you a link to set a new password,
    also in a direct message. The link works once and expires after 24 hours.
  </p>
  <p><b>Never send your password to anyone.</b> An admin will never ask for it.</p>

  <h2>Security problems</h2>
  <p>
    Please don't post a security problem in public. Send a direct message to an admin on Discord, or
    <a href={SECURITY_REPORT_URL}>report it privately on GitHub</a>.
  </p>
</main>
