<!-- The pages people read. The boards, the editor and the admin page are outside this group: a footer
     would only be in the way there. -->
<script lang="ts">
  import SiteFooter from "$lib/components/SiteFooter.svelte";

  let { children } = $props();
</script>

{@render children()}

<SiteFooter />
