/** Browser-side checks for the character-select screenshot. */

export const SCREENSHOT_ACCEPT = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

export const SCREENSHOT_REQUIRED =
  "Upload your character selection screenshot first. Your request can't be sent without it.";

export function screenshotProblem(f: File): string | null {
  if (!SCREENSHOT_ACCEPT.includes(f.type)) {
    return "Unsupported format. Use PNG, JPG or WEBP.";
  }
  if (f.size <= 0) return "The selected file is empty.";
  if (f.size > MAX_BYTES) {
    return `File too large (${(f.size / 1024 / 1024).toFixed(1)} MB). Max 10 MB.`;
  }
  return null;
}

/** Vercel rejects request bodies over ~4.5 MB, so big files go out as JPEG. */
const DIRECT_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2560;

export async function shrinkScreenshot(file: File): Promise<File> {
  if (file.size <= DIRECT_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!blob) throw new Error("Couldn't read that image. Try another one.");
  return new File([blob], "screenshot.jpg", { type: "image/jpeg" });
}
