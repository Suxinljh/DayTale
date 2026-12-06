import { describe, expect, it } from "vitest";

import { buildAssetObjectKeys, imageMimeTypeForKey } from "./object-keys";

const base = { albumId: "a1", momentId: "m1", assetId: "s1" };

describe("buildAssetObjectKeys", () => {
  it("defaults the thumbnail to WebP for existing callers", () => {
    const keys = buildAssetObjectKeys({ ...base, mimeType: "image/heic" });

    expect(keys.originalKey).toBe("albums/a1/moments/m1/originals/s1.heic");
    expect(keys.thumbnailKey).toBe("albums/a1/moments/m1/thumbnails/s1.webp");
  });

  it("lets the iOS client store a JPEG thumbnail", () => {
    const keys = buildAssetObjectKeys({
      ...base,
      mimeType: "image/jpeg",
      thumbnailMimeType: "image/jpeg",
    });

    expect(keys.originalKey.endsWith("/originals/s1.jpg")).toBe(true);
    expect(keys.thumbnailKey.endsWith("/thumbnails/s1.jpg")).toBe(true);
  });
});

describe("imageMimeTypeForKey", () => {
  it("maps generated key extensions back to image types", () => {
    expect(imageMimeTypeForKey("albums/a/moments/m/thumbnails/s.webp")).toBe(
      "image/webp",
    );
    expect(imageMimeTypeForKey("albums/a/moments/m/thumbnails/s.jpg")).toBe("image/jpeg");
  });

  it("returns null for unknown extensions", () => {
    expect(imageMimeTypeForKey("albums/a/moments/m/originals/s.bin")).toBeNull();
  });
});
