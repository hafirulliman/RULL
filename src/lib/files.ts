/**
 * File checks for receipts and documents.
 *
 * The file's real type is decided from its first bytes ("magic numbers"), not
 * from its name or the type the browser reports, so a renamed file can't slip
 * through. The bucket enforces the same list and size on the server.
 */

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_FILES_PER_DOCUMENT = 20;

export type AllowedMime = "image/jpeg" | "image/png" | "image/webp" | "image/heic" | "image/heif" | "application/pdf";

export const extensionFor: Record<AllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
};

/** `accept` for file inputs (the browser filter is a convenience, not a check). */
export const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf";

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** Detect a supported type from the first 32 bytes, or null. */
export function sniffFileType(b: Uint8Array): AllowedMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (b.length >= 5 && ascii(b, 0, 5) === "%PDF-") return "application/pdf";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp") {
    const brand = ascii(b, 8, 12);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return "image/heic";
    if (["mif1", "msf1"].includes(brand)) return "image/heif";
  }
  return null;
}

export type FileCheck = { ok: true; mime: AllowedMime } | { ok: false; error: string };

export async function checkFile(file: File): Promise<FileCheck> {
  if (file.size === 0) return { ok: false, error: `${file.name} is empty.` };
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: `${file.name} is larger than 20 MB.` };
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const mime = sniffFileType(head);
  if (!mime) return { ok: false, error: `${file.name} isn't a supported photo or PDF (JPEG, PNG, WebP, HEIC or PDF).` };
  return { ok: true, mime };
}

export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function isImage(mime: string | null | undefined): boolean {
  return !!mime && mime.startsWith("image/");
}

/**
 * Small JPEG preview for lists (the original is uploaded untouched).
 * Returns null when the browser can't decode the image (e.g. HEIC outside Safari).
 */
export async function makePreview(file: Blob, maxSide = 640): Promise<{ blob: Blob; width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = bitmap;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.8));
    return blob ? { blob, width, height } : null;
  } catch {
    return null;
  }
}
