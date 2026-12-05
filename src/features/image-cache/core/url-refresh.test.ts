import { describe, expect, it } from "vitest";

import { isExpiringSoon } from "./url-refresh";

const NOW = 1_800_000_000;

function urlWithExpiry(exp: number): string {
  return `https://img.luckysuxin.top/img/albums/a1/moments/m1/thumbnails/a.webp?exp=${exp}&sig=s`;
}

describe("isExpiringSoon", () => {
  it("treats a URL inside the safety margin as expired", () => {
    expect(isExpiringSoon(urlWithExpiry(NOW + 10), NOW)).toBe(true);
  });

  it("keeps a URL with plenty of time left", () => {
    expect(isExpiringSoon(urlWithExpiry(NOW + 240), NOW)).toBe(false);
  });

  it("treats an already expired URL as expired", () => {
    expect(isExpiringSoon(urlWithExpiry(NOW - 1), NOW)).toBe(true);
  });

  it("treats an unsigned URL as needing a refresh", () => {
    expect(isExpiringSoon("https://example.com/photo.webp", NOW)).toBe(true);
  });
});
