import { describe, expect, it } from "vitest";

import { createAlbumSchema } from "@shared/schemas/album";
import { createMomentSchema } from "@shared/schemas/moment";
import {
  DESCRIPTION_MAX_UNITS,
  TITLE_MAX_UNITS,
  displayLength,
  truncateToDisplayLimit,
} from "@shared/schemas/text";

describe("displayLength", () => {
  it("counts a Chinese character as two units", () => {
    expect(displayLength("海边的一天")).toBe(10);
  });

  it("counts a Latin character as one unit", () => {
    expect(displayLength("A day by the sea")).toBe(16);
  });

  it("mixes the two scripts", () => {
    expect(displayLength("cookie 饼干")).toBe(11);
  });
});

describe("truncateToDisplayLimit", () => {
  it("keeps a title at the eight-Chinese-character budget", () => {
    expect(truncateToDisplayLimit("一二三四五六七八九十", TITLE_MAX_UNITS)).toBe(
      "一二三四五六七八",
    );
  });

  it("keeps a title at the sixteen-Latin-character budget", () => {
    expect(truncateToDisplayLimit("A day by the seashore", TITLE_MAX_UNITS)).toBe(
      "A day by the sea",
    );
  });

  it("never splits a surrogate pair", () => {
    expect(truncateToDisplayLimit("海边🌊的一天", 5)).toBe("海边");
  });
});

describe("title and description budgets", () => {
  it("accepts eight Chinese characters and rejects nine", () => {
    const base = { eventDate: "2025-10-18" };
    expect(createMomentSchema.safeParse({ ...base, title: "一二三四五六七八" }).success).toBe(
      true,
    );
    expect(createMomentSchema.safeParse({ ...base, title: "一二三四五六七八九" }).success).toBe(
      false,
    );
  });

  it("accepts sixteen Latin characters and rejects seventeen", () => {
    expect(createAlbumSchema.safeParse({ title: "a".repeat(16) }).success).toBe(true);
    expect(createAlbumSchema.safeParse({ title: "a".repeat(17) }).success).toBe(false);
  });

  it("applies the same budget to descriptions", () => {
    expect(
      createAlbumSchema.safeParse({
        title: "相册",
        description: "字".repeat(DESCRIPTION_MAX_UNITS / 2),
      }).success,
    ).toBe(true);
    expect(
      createAlbumSchema.safeParse({
        title: "相册",
        description: "字".repeat(DESCRIPTION_MAX_UNITS / 2 + 1),
      }).success,
    ).toBe(false);
  });
});
