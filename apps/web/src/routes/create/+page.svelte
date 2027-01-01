<script lang="ts">
  import EditorScreen from "$lib/components/EditorScreen.svelte";
  import PageHead from "$lib/components/PageHead.svelte";
  import SiteHeader from "$lib/components/SiteHeader.svelte";
</script>

<PageHead
  title="Make your own Slitherlink puzzle"
  description="A free Slitherlink editor that checks as you place numbers whether your puzzle has exactly one solution."
/>

<SiteHeader wide />
<EditorScreen />
