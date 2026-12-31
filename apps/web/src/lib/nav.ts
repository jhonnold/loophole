/** An item in the site header's main navigation. */
export interface NavItem {
  readonly href: string;
  readonly label: string;
  /** Other paths in the item's section, each with everything under it. */
  readonly also: readonly string[];
}

/**
 * The header's main navigation. Daily puzzles, play, the leaderboards and the in-progress list sit
 * under Today; the puzzle library is Puzzles, and the techniques are Learn.
 */
export const NAV: readonly NavItem[] = [
  { href: "/", label: "Today", also: ["/daily", "/play", "/leaderboard", "/in-progress"] },
  { href: "/puzzles", label: "Puzzles", also: [] },
  { href: "/techniques", label: "Learn", also: [] },
  { href: "/create", label: "Create", also: [] },
];

function under(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * The item's `aria-current` on `pathname`: "page" on the item's own page, "true" elsewhere in its
 * section, and nothing outside it. The header underlines both.
 */
export function navCurrent(item: NavItem, pathname: string): "page" | "true" | undefined {
  if (pathname === item.href) return "page";
  // "/" would contain every path, so the home page's section is only what it lists.
  const section = item.href === "/" ? item.also : [item.href, ...item.also];
  return section.some((path) => under(pathname, path)) ? "true" : undefined;
}
