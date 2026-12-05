import { describe, expect, it } from "vitest";

import { buildCacheKey, parseImageUrl } from "./cache-keys";

const THUMB =
  "https://img.luckysuxin.top/img/albums/a1/moments/m1/thumbnails/asset-1.webp?exp=1&sig=x";
const ORIGINAL =
  "https://img.luckysuxin.top/img/albums/a1/moments/m1/originals/asset-2.jpeg?exp=1&sig=y";

describe("parseImageUrl", () => {
  it("parses a thumbnail URL into its identity", () => {
    expect(parseImageUrl(THUMB)).toEqual({
      albumId: "a1",
      momentId: "m1",
      assetId: "asset-1",
      variant: "thumbnail",
    });
  });

  it("parses an original URL into its identity", () => {
    expect(parseImageUrl(ORIGINAL)).toMatchObject({
      assetId: "asset-2",
      variant: "original",
    });
  });

  it("ignores the signature, so a re-signed URL parses identically", () => {
    const resigned = THUMB.replace("exp=1&sig=x", "exp=999999&sig=other");
    expect(parseImageUrl(resigned)).toEqual(parseImageUrl(THUMB));
  });

  it("rejects URLs that are not DayTale image objects", () => {
    expect(parseImageUrl("https://example.com/photo.webp")).toBeNull();
    expect(parseImageUrl("not a url")).toBeNull();
    expect(parseImageUrl("/img/albums/a1/moments/m1/other/asset.webp")).toBeNull();
    expect(parseImageUrl("/img/albums/a1/moments/m1/thumbnails/asset")).toBeNull();
  });
});

describe("buildCacheKey", () => {
  it("mirrors the object path and stays stable across re-signing", () => {
    const identity = parseImageUrl(THUMB);
    expect(identity).not.toBeNull();
    if (!identity) return;

    expect(buildCacheKey("user-1", identity)).toBe(
      "https://image-cache.local/user-1/a1/m1/thumbnail/asset-1",
    );
  });

  it("separates accounts", () => {
    const identity = parseImageUrl(THUMB);
    if (!identity) throw new Error("fixture must parse");

    expect(buildCacheKey("user-1", identity)).not.toBe(buildCacheKey("user-2", identity));
  });
});
