import { describe, expect, it } from "vitest";

import {
  DEFAULT_TRASH_RETENTION_DAYS,
  trashExpiresAt,
  trashRootParamsSchema,
  trashRootTypeSchema,
} from "@shared/schemas/trash";

describe("trashRootTypeSchema", () => {
  it("accepts the three deletion root kinds", () => {
    for (const type of ["album", "moment", "asset"]) {
      expect(trashRootTypeSchema.parse(type)).toBe(type);
    }
  });

  it("rejects anything else", () => {
    expect(trashRootTypeSchema.safeParse("photo").success).toBe(false);
    expect(trashRootTypeSchema.safeParse("").success).toBe(false);
    expect(trashRootTypeSchema.safeParse(undefined).success).toBe(false);
  });
});

describe("trashRootParamsSchema", () => {
  it("accepts a type and an id", () => {
    const parsed = trashRootParamsSchema.parse({ type: "moment", id: "abc-123" });
    expect(parsed).toEqual({ type: "moment", id: "abc-123" });
  });

  it("rejects an empty or oversized id", () => {
    expect(trashRootParamsSchema.safeParse({ type: "album", id: "" }).success).toBe(
      false,
    );
    expect(
      trashRootParamsSchema.safeParse({ type: "album", id: "x".repeat(65) }).success,
    ).toBe(false);
  });

  it("rejects an unknown type", () => {
    expect(trashRootParamsSchema.safeParse({ type: "user", id: "abc" }).success).toBe(
      false,
    );
  });
});

describe("trashExpiresAt", () => {
  it("adds the retention window in milliseconds", () => {
    const deletedAt = 1_700_000_000_000;
    expect(trashExpiresAt(deletedAt, 7)).toBe(deletedAt + 7 * 24 * 60 * 60 * 1000);
  });

  it("uses a 7-day default", () => {
    expect(DEFAULT_TRASH_RETENTION_DAYS).toBe(7);
  });

  it("scales with a custom retention", () => {
    const deletedAt = 0;
    expect(trashExpiresAt(deletedAt, 1)).toBe(24 * 60 * 60 * 1000);
    expect(trashExpiresAt(deletedAt, 30)).toBe(30 * 24 * 60 * 60 * 1000);
  });
});
