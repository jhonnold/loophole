import { sentSize } from "./photo.ts";

/** The photo in a file, or null when this browser can't open it. */
export async function openPhoto(file: Blob): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(file);
  } catch {
    return null;
  }
}

/**
 * The photo as it is sent, turned clockwise by `turns` quarters: a smaller JPEG drawn afresh, so
 * where and with what it was taken isn't in it.
 */
export async function photoJpeg(photo: ImageBitmap, turns: number): Promise<Blob | null> {
  const { width, height } = sentSize(photo.width, photo.height);
  const sideways = turns % 2 === 1;
  const canvas = document.createElement("canvas");
  canvas.width = sideways ? height : width;
  canvas.height = sideways ? width : height;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((turns * Math.PI) / 2);
  context.drawImage(photo, -width / 2, -height / 2, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}
