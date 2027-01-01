<!-- What search engines and link previews read about a prerendered page. The parts that are the same
     everywhere are in app.html; the API writes the head of the other pages (pages.ts). -->
<script lang="ts">
  import { page } from "$app/state";
  import { SITE_ORIGIN } from "../site.ts";

  interface Props {
    /** Without the site's name. */
    title: string;
    description: string;
    /** Facts for search engines (structured-data.ts). */
    data?: object;
  }

  let { title, description, data }: Props = $props();

  const full = $derived(`${title} · Loophole`);
  // Without the query: with any, it is still the same page to a search engine.
  const url = $derived(SITE_ORIGIN + page.url.pathname);
</script>

<svelte:head>
  <title>{full}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={url} />
  <meta property="og:title" content={full} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={url} />
  {#if data}
    <!-- Data, not code: the content security policy lets it be. A "<" could end the element early. -->
    {@const json = JSON.stringify(data).replaceAll("<", "\\u003c")}
    {@html `<script type="application/ld+json">${json}</${"script"}>`}
  {/if}
</svelte:head>
