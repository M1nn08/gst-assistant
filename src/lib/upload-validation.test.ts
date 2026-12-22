import { describe, expect, it } from "vitest";
import { checkUpload, cleanFileName, MAX_UPLOAD_BYTES, sniffFileType } from "@/lib/upload-validation";

const bytes = (...b: number[]) => new Uint8Array(b);
const ascii = (s: string) => new TextEncoder().encode(s);

describe("upload validation", () => {
  it("detects file types from content, not names", () => {
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0))?.mimeType).toBe("image/jpeg");
    expect(sniffFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mimeType).toBe("image/png");
    expect(sniffFileType(ascii("RIFF\0\0\0\0WEBPVP8 "))?.mimeType).toBe("image/webp");
    expect(sniffFileType(ascii("%PDF-1.7"))?.mimeType).toBe("application/pdf");
    expect(sniffFileType(ascii("<html><script>"))).toBeNull();
    expect(sniffFileType(ascii("%PDF"))).toBeNull(); // too short to be a PDF header
  });

  it("rejects empty, oversized and unknown files with the right status", () => {
    expect(checkUpload(new Uint8Array())).toMatchObject({ ok: false, status: 400 });
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(ascii("%PDF-1.4"));
    expect(checkUpload(big)).toMatchObject({ ok: false, status: 413 });
    expect(checkUpload(ascii("GIF89a....."))).toMatchObject({ ok: false, status: 415 });
    expect(checkUpload(ascii("%PDF-1.4 hello"))).toMatchObject({ ok: true });
  });

  it("cleans file names", () => {
    expect(cleanFileName("../../etc/passwd")).toBe("passwd");
    expect(cleanFileName("C:\\Users\\me\\bill.pdf")).toBe("bill.pdf");
    expect(cleanFileName("bad\u0000name\n.pdf")).toBe("badname.pdf");
    expect(cleanFileName("")).toBe("invoice");
  });
});
