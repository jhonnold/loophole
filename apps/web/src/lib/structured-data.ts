import { SITE_ORIGIN } from "./site.ts";

// Facts about the site for search engines, in schema.org's words (PageHead writes them as JSON-LD).

/** The site and the game, for Home. */
export function aboutSite(description: string) {
  const url = `${SITE_ORIGIN}/`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", name: "Loophole", url },
      {
        "@type": "WebApplication",
        name: "Loophole",
        url,
        description,
        applicationCategory: "GameApplication",
        operatingSystem: "Any",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
      },
    ],
  };
}

/** A page's place under Home. */
export function breadcrumb(name: string, path: string) {
  const at = (position: number, item: string, to: string) => ({
    "@type": "ListItem",
    position,
    name: item,
    item: SITE_ORIGIN + to,
  });
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [at(1, "Loophole", "/"), at(2, name, path)],
  };
}
