import { describe, expect, it } from "vitest";

import { isHeicLike, isSupportedImage, jpegFilename, toPiexifDict } from "./photo-conversion";

function fakeFile(name: string, type = ""): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type });
}

describe("isHeicLike", () => {
  it("recognises the HEIC MIME types", () => {
    expect(isHeicLike(fakeFile("IMG_0001", "image/heic"))).toBe(true);
    expect(isHeicLike(fakeFile("IMG_0001", "image/heif"))).toBe(true);
    expect(isHeicLike(fakeFile("IMG_0001", "image/heic-sequence"))).toBe(true);
  });

  it("falls back to the extension when Windows reports no MIME type", () => {
    expect(isHeicLike(fakeFile("IMG_0001.HEIC"))).toBe(true);
    expect(isHeicLike(fakeFile("IMG_0001.heif"))).toBe(true);
  });

  it("leaves other images alone", () => {
    expect(isHeicLike(fakeFile("photo.jpg", "image/jpeg"))).toBe(false);
    expect(isHeicLike(fakeFile("photo.png", "image/png"))).toBe(false);
  });
});

describe("isSupportedImage", () => {
  it("accepts HEIC even without a MIME type", () => {
    expect(isSupportedImage(fakeFile("IMG_0001.heic"))).toBe(true);
  });

  it("rejects anything that is not an image", () => {
    expect(isSupportedImage(fakeFile("notes.pdf", "application/pdf"))).toBe(false);
    expect(isSupportedImage(fakeFile("clip.mov", "video/quicktime"))).toBe(false);
  });
});

describe("jpegFilename", () => {
  it("swaps the HEIC extension for .jpg, keeping the stem", () => {
    expect(jpegFilename("IMG_0001.HEIC")).toBe("IMG_0001.jpg");
    expect(jpegFilename("IMG_0001.heif")).toBe("IMG_0001.jpg");
  });

  it("does not double an existing jpg extension", () => {
    expect(jpegFilename("photo.jpg")).toBe("photo.jpg");
    expect(jpegFilename("photo")).toBe("photo.jpg");
  });
});

describe("toPiexifDict", () => {
  it("keeps the EXIF, TIFF and GPS tags ImageIO also keeps", () => {
    const dict = toPiexifDict({
      ifd0: { 271: "Apple", 272: "iPhone 17 Pro" },
      exif: { 36867: "2026:12:05 14:30:00", 37386: 7.7 },
      gps: { 1: "N", 2: [31, 1, 1200] },
    });

    expect(dict["0th"][271]).toBe("Apple");
    expect(dict["0th"][272]).toBe("iPhone 17 Pro");
    expect(dict.Exif[36867]).toBe("2026:12:05 14:30:00");
    expect(dict.Exif[37386]).toEqual([[7_700_000, 1_000_000]]);
    expect(dict.GPS[2]).toEqual([
      [31_000_000, 1_000_000],
      [1_000_000, 1_000_000],
      [1_200_000_000, 1_000_000],
    ]);
  });

  it("forces Orientation to 1 because the pixels were rotated upright", () => {
    const dict = toPiexifDict({ ifd0: { 274: 6 } });
    expect(dict["0th"][274]).toBe(1);
  });

  it("drops MakerNotes and the pointers piexif rebuilds itself", () => {
    const dict = toPiexifDict({
      ifd0: { 271: "Apple", 34665: 1234, 34853: 5678 },
      exif: { 37500: "opaque maker blob", 40965: 42 },
    });

    expect(dict["0th"][34665]).toBeUndefined();
    expect(dict["0th"][34853]).toBeUndefined();
    expect(dict.Exif[37500]).toBeUndefined();
    expect(dict.Exif[40965]).toBeUndefined();
  });

  it("drops tags piexif cannot type, and binary values", () => {
    const dict = toPiexifDict({
      ifd0: { 271: "Apple", 99999: "not a real tag" },
      exif: { 37510: new Uint8Array([1, 2, 3]) },
    });

    expect(dict["0th"][271]).toBe("Apple");
    expect(dict["0th"][99999]).toBeUndefined();
    expect(dict.Exif[37510]).toBeUndefined();
  });

  it("keeps EXIF 2.31 tags piexif's table predates", () => {
    const dict = toPiexifDict({
      exif: { 36867: "2026:12:05 14:30:00", 36881: "+08:00" },
    });

    expect(dict.Exif[36881]).toBe("+08:00");
  });

  it("survives a file with no metadata at all", () => {
    const dict = toPiexifDict({});
    expect(dict["0th"]).toEqual({ 274: 1 });
    expect(dict.Exif).toEqual({});
    expect(dict.GPS).toEqual({});
    expect(dict.thumbnail).toBeNull();
  });
});
