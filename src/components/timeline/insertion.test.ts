import { describe, expect, it } from "vitest";

import { insertionGeometry } from "./insertion";

describe("insertionGeometry", () => {
  const base = {
    cardOffsetLeft: 500,
    cardWidth: 240,
    scrollLeft: 380,
    scrollerHeight: 348,
    cardHeight: 300,
    gap: 12,
  };

  it("centres the box on the boundary right after the focused card", () => {
    const geo = insertionGeometry(base);
    // Boundary sits at the card's painted-right layout edge plus half a gutter.
    const boundary = 500 - 380 + 240 + 6;
    expect(geo.boxLeft + geo.boxWidth / 2).toBe(boundary);
  });

  it("keeps the box at the shared card height, vertically centred", () => {
    const geo = insertionGeometry(base);
    expect(geo.boxHeight).toBe(300);
    expect(geo.boxTop).toBe(24);
  });

  it("opens exactly enough room for the box plus one gutter", () => {
    const geo = insertionGeometry(base);
    expect(geo.shift * 2 - geo.boxWidth).toBe(base.gap);
  });

  it("derives the box width from the card height", () => {
    const geo = insertionGeometry({ ...base, cardHeight: 190 });
    expect(geo.boxWidth).toBe(Math.round(190 * 0.72));
    expect(geo.boxHeight).toBe(190);
  });
});
