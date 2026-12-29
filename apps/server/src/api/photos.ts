import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { PhotoImportManager } from "../managers/photo-import-manager.ts";
import type { SessionManager } from "../managers/session-manager.ts";
import { problem, problemResponse } from "./problem.ts";
import { currentUser } from "./session-cookie.ts";

export const PHOTO_PATH = "/api/puzzle-photos";

/** Largest photo the API reads. The web app shrinks photos well below this before sending them. */
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

export interface PhotoImport {
  readonly manager: PhotoImportManager;
  /** The most cells of a grid the reader is trusted with. */
  readonly maxCells: number;
}

export interface PhotoRouteDeps {
  readonly sessions: SessionManager;
  /** Undefined when no reader is set up. */
  readonly photoImport?: PhotoImport;
}

const Side = z.coerce.number().int().min(1).max(100);

const PhotoPuzzleSchema = z
  .object({
    clues: z
      .string()
      .openapi({ description: "One character per cell, row-major: 0-3 or '.' (docs/FORMAT.md)." }),
    unreadable: z.array(z.int().min(0)).openapi({
      description: "Cells (row-major indexes) that couldn't be read for sure; '.' in `clues`.",
    }),
  })
  .openapi("PhotoPuzzle", { description: "A board read from a photo, for the player to check." });

const readRoute = createRoute({
  method: "post",
  path: PHOTO_PATH,
  summary: "Read a puzzle's clues from a photo",
  description:
    "An AI model reads the grid, which takes some seconds, and nothing is stored: the player checks the clues and submits them as usual (PRD FR-34). The photo goes to an outside AI service and isn't kept. Needs a confirmed email. `AuthConfig.photoImport` says whether it is available and up to which size.",
  security: [{ session: [] }],
  request: {
    query: z.object({
      width: Side.openapi({ description: "How many cells wide the grid is." }),
      height: Side.openapi({ description: "How many cells high the grid is." }),
    }),
    body: {
      required: true,
      content: { "image/jpeg": { schema: z.string().openapi({ format: "binary" }) } },
    },
  },
  responses: {
    200: {
      description: "The board in the photo.",
      content: { "application/json": { schema: PhotoPuzzleSchema } },
    },
    400: problemResponse("Invalid size, or one larger than photos are read at."),
    401: problemResponse("Not logged in."),
    403: problemResponse("Email not confirmed, or sent from another site (CSRF protection)."),
    413: problemResponse("Photo larger than 3 MB."),
    415: problemResponse("The body is not a JPEG."),
    422: problemResponse(
      "The photo shows no Slitherlink grid, a turned one, or one of another size.",
    ),
    429: problemResponse(
      "Too many photos, or another one still being read; `Retry-After` says when to try again.",
    ),
    502: problemResponse("The photo could not be read; another try may work."),
    503: problemResponse("Reading photos is not set up, busy or out of credit."),
  },
});

/** Making a puzzle from a photo (PRD FR-34). */
export function registerPhotoRoutes(app: OpenAPIHono, deps: PhotoRouteDeps): void {
  const { sessions, photoImport } = deps;

  app.openapi(readRoute, async (c) => {
    const user = await currentUser(c, sessions);
    if (user === null) return problem(c, 401, "Not logged in");
    if (user.emailVerifiedAt === null) {
      return problem(c, 403, "Email not confirmed", {
        detail: "Confirm your email address before reading puzzles from photos.",
      });
    }
    if (photoImport === undefined) {
      return problem(c, 503, "Photo reading unavailable", {
        detail: "This site doesn't read puzzles from photos.",
      });
    }
    const { width, height } = c.req.valid("query");
    if (width * height > photoImport.maxCells) {
      return problem(c, 400, "Grid too large", {
        detail: `Photos are read up to ${photoImport.maxCells} cells, such as 20×20.`,
      });
    }
    const jpeg = new Uint8Array(await c.req.arrayBuffer());
    if (!isJpeg(c.req.header("Content-Type"), jpeg)) {
      return problem(c, 415, "Not a JPEG", { detail: "Send the photo as a JPEG image." });
    }
    // Aborted when the player cancels or leaves, which stops the paid call too.
    const puzzle = await photoImport.manager.read(user.id, jpeg, width, height, c.req.raw.signal);
    return c.json({ clues: puzzle.clues, unreadable: [...puzzle.unreadable] }, 200);
  });
}

function isJpeg(contentType: string | undefined, bytes: Uint8Array): boolean {
  return (
    contentType?.split(";")[0].trim().toLowerCase() === "image/jpeg" &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}
