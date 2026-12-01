/**
 * The middle square of a photo, turned the way the camera held it, as a small JPEG: a member's
 * own photo (components/MyPhoto.tsx) and the photo in invitations (components/MemoryActions.tsx).
 * Runs in the browser.
 */
export async function squareJpeg(image: Blob, side: number): Promise<Blob> {
  const bitmap = await createImageBitmap(image, { imageOrientation: "from-image" });
  try {
    const crop = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(side, crop);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), "image/jpeg", 0.85));
  } finally {
    bitmap.close();
  }
}
