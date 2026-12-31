import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Runs `run` with a temporary folder that stands in for the built web app. */
export async function withWebDir(run: (webDir: string) => Promise<void>): Promise<void> {
  const webDir = mkdtempSync(join(tmpdir(), "loophole-web-"));
  try {
    writeFileSync(join(webDir, "index.html"), "<html>app</html>");
    writeFileSync(join(webDir, "robots.txt"), "User-agent: *");
    await run(webDir);
  } finally {
    rmSync(webDir, { recursive: true });
  }
}
