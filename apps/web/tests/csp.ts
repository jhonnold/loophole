import type { Page } from "@playwright/test";

/**
 * What the content security policy blocks on `page` from now on, as "directive: source". Call it
 * before the page loads; the list fills up as things are blocked.
 */
export async function cspViolations(page: Page): Promise<string[]> {
  const blocked: string[] = [];
  await page.exposeFunction("reportCspViolation", (what: string) => blocked.push(what));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      const { reportCspViolation } = window as unknown as {
        reportCspViolation(what: string): void;
      };
      reportCspViolation(`${e.effectiveDirective}: ${e.blockedURI}`);
    });
  });
  return blocked;
}
