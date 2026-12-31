import { redirect } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

/** The leaderboards moved to Standings, which reads the same query (WT34). */
export const load: PageLoad = ({ url }) => redirect(307, `/standings${url.search}`);
