import { redirect } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

/** The puzzles in progress are a tag on Puzzles (WT34). */
export const load: PageLoad = () => redirect(307, "/puzzles?status=in-progress");
