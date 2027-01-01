import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Runs `run` with a temporary folder that stands in for the built web app. */
export async function withWebDir(run: (webDir: string) => Promise<void>): Promise<void> {
  const webDir = mkdtempSync(join(tmpdir(), "loophole-web-"));
  try {
    writeFileSync(join(webDir, "index.html"), "<html>home</html>");
    writeFileSync(join(webDir, "puzzles.html"), "<html>puzzles</html>");
    mkdirSync(join(webDir, "nested"));
    writeFileSync(join(webDir, "nested/page.html"), "<html>nested</html>");
    writeFileSync(join(webDir, "200.html"), "<html><head></head>app</html>");
    writeFileSync(join(webDir, "robots.txt"), "User-agent: *");
    mkdirSync(join(webDir, "_app/immutable"), { recursive: true });
    writeFileSync(join(webDir, "_app/immutable/start.B2xq.js"), "start()");
    await run(webDir);
  } finally {
    rmSync(webDir, { recursive: true });
  }
}
