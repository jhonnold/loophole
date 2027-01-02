import { building } from "$app/environment";
import { page } from "$app/state";

/** The address's query; empty while a page is prerendered, when SvelteKit refuses to read it. */
export function searchParams(): URLSearchParams {
  return building ? new URLSearchParams() : page.url.searchParams;
}
