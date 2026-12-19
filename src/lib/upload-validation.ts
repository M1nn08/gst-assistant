/**
 * Upload checks that do not trust the browser: the file type is decided by
 * the file's first bytes ("magic numbers"), not by its name or the MIME type
 * the browser sent.
 */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export type AllowedType = { mimeType: string; extension: "jpg" | "png" | "webp" | "pdf" };

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((b, i) => bytes[offset + i] === b);

export function sniffFileType(bytes: Uint8Array): AllowedType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { mimeType: "image/jpeg", extension: "jpg" };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mimeType: "image/png", extension: "png" };
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return { mimeType: "image/webp", extension: "webp" };
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { mimeType: "application/pdf", extension: "pdf" };
  return null;
}

export type UploadCheck = { ok: true; type: AllowedType } | { ok: false; status: 400 | 413 | 415; error: string };

export function checkUpload(bytes: Uint8Array): UploadCheck {
  if (bytes.byteLength === 0) return { ok: false, status: 400, error: "The file is empty" };
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return { ok: false, status: 413, error: "The file is larger than 10 MB" };
  const type = sniffFileType(bytes);
  if (!type) return { ok: false, status: 415, error: "Only JPEG, PNG, WebP images and PDF files are accepted" };
  return { ok: true, type };
}

/** A display-safe file name: no path parts, no control characters, at most 200 characters. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
  return cleaned || "invoice";
}
