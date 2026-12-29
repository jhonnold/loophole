import { createApiClient } from "@loophole/api-client";
import { createPhotos } from "./photo.ts";
import { createSubmissions } from "./submit.ts";

const client = createApiClient();

/** The app's submissions client. */
export const submissions = createSubmissions(client);

/** Reads puzzles from photos. */
export const photos = createPhotos(client);
