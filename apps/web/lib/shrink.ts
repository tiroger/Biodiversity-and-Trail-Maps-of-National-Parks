const SIDE = 512;
/** A copy just large enough for the model. Drawing it anew leaves the place and everything else the phone noted behind. */
export async function shrink(file: Blob): Promise<string | null> {
  try {
    const photo = await createImageBitmap(file);
    const scale = Math.min(1, SIDE / Math.min(photo.width, photo.height));
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(photo.width * scale), height: Math.round(photo.height * scale) });
    canvas.getContext("2d")!.drawImage(photo, 0, 0, canvas.width, canvas.height);
    photo.close();
    return canvas.toDataURL("image/jpeg", 0.85).split(",")[1]!;
  } catch {
    return null;
  }
}
