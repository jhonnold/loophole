<script lang="ts">
  import { auth } from "../auth/index.ts";
</script>

{#if $auth.status === "user"}
  <!-- A round person icon (HomeV2 artboards), named for screen readers. -->
  <a class="account icon" href="/account">
    <span class="visually-hidden">Account</span>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  </a>
{:else}
  <!-- Until the session answers, the guest pill keeps its place, hidden, so the header doesn't reflow. -->
  <a class="account" class:pending={$auth.status === "loading"} href="/login">Log in</a>
{/if}

<style>
  .account {
    height: 40px;
    padding: 0 14px;
    display: inline-flex;
    align-items: center;
    border: 2px solid var(--ink);
    border-radius: 999px;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
  }

  .icon {
    width: 40px;
    padding: 0;
    justify-content: center;
    background: var(--sheet);
  }

  .pending {
    visibility: hidden;
  }
</style>
