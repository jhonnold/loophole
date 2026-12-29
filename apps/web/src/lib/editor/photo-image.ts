import { sentSize } from "./photo.ts";

/**
 * The photo in a file, already shrunk to the size it is sent at (a phone's own takes tens of
 * megabytes once decoded), or null when this browser can't open it.
 */
export async function openPhoto(file: Blob): Promise<HTMLCanvasElement | null> {
  let full: ImageBitmap;
  try {
    full = await createImageBitmap(file);
  } catch {
    return null;
  }
  const { width, height } = sentSize(full.width, full.height);
  const photo = document.createElement("canvas");
  photo.width = width;
  photo.height = height;
  const context = photo.getContext("2d");
  if (context === null) return null;
  // Paper under a picture with a transparent background, which a JPEG would show as black.
  context.fillStyle = "white";
  context.fillRect(0, 0, width, height);
  context.drawImage(full, 0, 0, width, height);
  full.close();
  return photo;
}

/**
 * The photo as it is sent, turned clockwise by `turns` quarters: a JPEG drawn afresh, so where and
 * with what it was taken isn't in it.
 */
export async function photoJpeg(photo: HTMLCanvasElement, turns: number): Promise<Blob | null> {
  const { width, height } = photo;
  const sideways = turns % 2 === 1;
  const canvas = document.createElement("canvas");
  canvas.width = sideways ? height : width;
  canvas.height = sideways ? width : height;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((turns * Math.PI) / 2);
  context.drawImage(photo, -width / 2, -height / 2);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}
