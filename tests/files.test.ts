import { describe, expect, it } from "vitest";
import { formatBytes, sniffFileType } from "@/lib/files";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe("sniffFileType", () => {
  it("recognises supported formats from their first bytes", () => {
    expect(sniffFileType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffFileType(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffFileType(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "))).toBe("image/webp");
    expect(sniffFileType(bytes("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffFileType(bytes([0, 0, 0, 0x18], "ftypheic"))).toBe("image/heic");
    expect(sniffFileType(bytes([0, 0, 0, 0x18], "ftypmif1"))).toBe("image/heif");
  });

  it("rejects anything else, whatever its name says", () => {
    expect(sniffFileType(bytes("<html><script>"))).toBeNull(); // e.g. evil.jpg
    expect(sniffFileType(bytes("GIF89a"))).toBeNull();
    expect(sniffFileType(bytes([0, 0, 0, 0x18], "ftypmp42"))).toBeNull(); // a video
    expect(sniffFileType(bytes("PK\u0003\u0004"))).toBeNull(); // zip/docx
    expect(sniffFileType(new Uint8Array())).toBeNull();
  });
});

describe("formatBytes", () => {
  it("formats sizes for people", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(formatBytes(20 * 1024 * 1024)).toBe("20 MB");
  });
});
