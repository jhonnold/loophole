<script module lang="ts">
  /** For a form whose two passwords differ; it is then not sent. */
  export const MISMATCH = "The two passwords don't match.";
</script>

<script lang="ts">
  interface Props {
    label: string;
    password: string;
    /** The same password again. */
    confirm: string;
  }

  let { label, password = $bindable(), confirm = $bindable() }: Props = $props();
</script>

<!-- Choosing a password, typed twice, inside an account form (styled by .auth in app.css). -->
<label>
  {label}
  <input type="password" autocomplete="new-password" required minlength="8" maxlength="128" bind:value={password} />
  <span class="hint">At least 8 characters.</span>
</label>
<label>
  Type it again
  <input type="password" autocomplete="new-password" required minlength="8" maxlength="128" bind:value={confirm} />
</label>
