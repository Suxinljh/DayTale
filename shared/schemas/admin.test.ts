import { describe, expect, it } from "vitest";

import {
  auditQuerySchema,
  banUserSchema,
  enqueueOrphansSchema,
  reconcileSchema,
  resetPasswordSchema,
} from "./admin";

describe("banUserSchema", () => {
  it("allows a permanent ban with no reason", () => {
    expect(banUserSchema.parse({})).toEqual({});
  });

  it("accepts a reason and a day count", () => {
    expect(banUserSchema.parse({ reason: "滥用上传", expiresInDays: 7 })).toEqual({
      reason: "滥用上传",
      expiresInDays: 7,
    });
  });

  it("rejects a non-positive day count", () => {
    expect(banUserSchema.safeParse({ expiresInDays: 0 }).success).toBe(false);
    expect(banUserSchema.safeParse({ expiresInDays: -1 }).success).toBe(false);
  });

  it("rejects an over-long reason", () => {
    expect(banUserSchema.safeParse({ reason: "x".repeat(201) }).success).toBe(false);
  });
});

describe("resetPasswordSchema", () => {
  it("enforces the 8-character floor from the auth config", () => {
    expect(resetPasswordSchema.safeParse({ newPassword: "short" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ newPassword: "longenough" }).success).toBe(
      true,
    );
  });
});

describe("orphan enqueue / reconcile schemas", () => {
  it("requires at least one key and caps the batch", () => {
    expect(enqueueOrphansSchema.safeParse({ keys: [] }).success).toBe(false);
    expect(
      enqueueOrphansSchema.safeParse({
        keys: Array.from({ length: 101 }, (_, i) => `k${i}`),
      }).success,
    ).toBe(false);
    expect(enqueueOrphansSchema.safeParse({ keys: ["albums/a.jpg"] }).success).toBe(true);
  });

  it("caps the R2 scan page size", () => {
    expect(reconcileSchema.safeParse({ limit: 501 }).success).toBe(false);
    expect(reconcileSchema.parse({})).toEqual({});
  });
});

describe("auditQuerySchema", () => {
  it("only accepts known target types", () => {
    expect(auditQuerySchema.safeParse({ targetType: "user" }).success).toBe(true);
    expect(auditQuerySchema.safeParse({ targetType: "session" }).success).toBe(false);
  });
});
