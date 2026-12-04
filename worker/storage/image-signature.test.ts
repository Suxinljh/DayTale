import { describe, expect, it } from "vitest";

import { matchesDeclaredImageType } from "@worker/storage/image-signature";

const bytes = (...values: number[]) => new Uint8Array(values);

/** Builds a 16-byte ISO-BMFF prefix: size, `ftyp`, major brand, minor version. */
function isoBmff(brand: string): Uint8Array {
  const prefix = new Uint8Array(16);
  prefix.set(new TextEncoder().encode("ftyp"), 4);
  prefix.set(new TextEncoder().encode(brand), 8);
  return prefix;
}

describe("matchesDeclaredImageType", () => {
  it("accepts a JPEG signature", () => {
    expect(matchesDeclaredImageType(bytes(0xff, 0xd8, 0xff, 0xe0), "image/jpeg")).toBe(
      true,
    );
  });

  it("rejects PNG bytes declared as JPEG", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    expect(matchesDeclaredImageType(png, "image/jpeg")).toBe(false);
    expect(matchesDeclaredImageType(png, "image/png")).toBe(true);
  });

  it("requires both RIFF and WEBP for a WebP container", () => {
    const webp = new Uint8Array(16);
    webp.set(new TextEncoder().encode("RIFF"), 0);
    webp.set(new TextEncoder().encode("WEBP"), 8);
    expect(matchesDeclaredImageType(webp, "image/webp")).toBe(true);

    const riffOnly = new Uint8Array(16);
    riffOnly.set(new TextEncoder().encode("RIFF"), 0);
    riffOnly.set(new TextEncoder().encode("WAVE"), 8);
    expect(matchesDeclaredImageType(riffOnly, "image/webp")).toBe(false);
  });

  it("accepts HEIF brands only for the HEIF family", () => {
    const heic = isoBmff("heic");
    expect(matchesDeclaredImageType(heic, "image/heic")).toBe(true);
    expect(matchesDeclaredImageType(heic, "image/avif")).toBe(false);

    const avif = isoBmff("avif");
    expect(matchesDeclaredImageType(avif, "image/avif")).toBe(true);
  });

  it("rejects HTML masquerading as an image", () => {
    const html = new TextEncoder().encode("<!doctype html>");
    expect(matchesDeclaredImageType(html, "image/png")).toBe(false);
    expect(matchesDeclaredImageType(html, "image/webp")).toBe(false);
  });

  it("rejects unknown MIME types", () => {
    expect(matchesDeclaredImageType(bytes(0xff, 0xd8, 0xff), "image/gif")).toBe(false);
  });
});
