import type { Schemas } from "@loophole/api-client";
import type { Page, Route } from "@playwright/test";
import { USER } from "./daily-mocks.ts";

// A stand-in for the API that reads puzzles from photos (PRD FR-34).

/** The Editor artboard's puzzle, whole: exactly one answer. */
export const PHOTO_CLUES = "..2..1.3.222...1.1..3.....2.110..0.....3...0.3.0.";
/** Its 3 in row 6, column 5, without which there are two answers. */
const PHOTO_GAP = 39;

export interface PhotoMockOptions {
  /** Who is logged in; default a confirmed player. */
  readonly user?: Schemas["User"] | null;
  /** Whether the site reads photos; default yes. */
  readonly on?: boolean;
  /** Answers the question whether a photo may be sent; default yes. */
  readonly ask?: (route: Route) => Promise<void>;
  /** Answers a read. By default the board above with the 3 unreadable. */
  readonly answer?: (route: Route) => Promise<void>;
}

/** Answers the session, the settings and the photo route. Returns the photos sent. */
export async function mockPhotoApi(page: Page, options: PhotoMockOptions = {}) {
  const sent: { url: URL; type: string | undefined; jpeg: Buffer | null }[] = [];
  const user = options.user === undefined ? USER : options.user;
  await page.route("**/api/session", (route) => route.fulfill({ json: { user } }));
  await page.route("**/api/auth/config", (route) =>
    route.fulfill({
      json: {
        turnstileSiteKey: "1x00000000000000000000AA",
        oidc: null,
        photoImport: (options.on ?? true) ? { maxCells: 400 } : null,
      },
    }),
  );
  await page.route("**/api/puzzle-photos*", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      return options.ask?.(route) ?? route.fulfill({ status: 204 });
    }
    sent.push({
      url: new URL(request.url()),
      type: request.headers()["content-type"],
      jpeg: request.postDataBuffer(),
    });
    if (options.answer !== undefined) return options.answer(route);
    const clues = `${PHOTO_CLUES.slice(0, PHOTO_GAP)}.${PHOTO_CLUES.slice(PHOTO_GAP + 1)}`;
    await route.fulfill({ json: { clues, unreadable: [PHOTO_GAP] } });
  });
  return sent;
}

/** Chooses a photo: a plain picture made on the spot. */
export async function choosePhoto(
  page: Page,
  { width = 300, height = 200, colour = "grey" }: PictureOptions = {},
) {
  const url = await page.evaluate(
    ({ width, height, colour }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (context !== null && colour !== null) {
        context.fillStyle = colour;
        context.fillRect(0, 0, width, height);
      }
      return canvas.toDataURL("image/png");
    },
    { width, height, colour },
  );
  const buffer = Buffer.from(url.split(",")[1], "base64");
  await page
    .getByLabel("Photo of a puzzle")
    .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer });
}

interface PictureOptions {
  readonly width?: number;
  readonly height?: number;
  /** Null for a transparent background. */
  readonly colour?: string | null;
}
