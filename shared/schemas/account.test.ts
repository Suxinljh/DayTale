import { describe, expect, it } from "vitest";

import { requestAccountDeletionSchema } from "./account";

describe("requestAccountDeletionSchema", () => {
  it("accepts the exact confirmation phrase with a password", () => {
    expect(
      requestAccountDeletionSchema.parse({
        confirmation: "注销账号",
        password: "secret12",
      }),
    ).toEqual({ confirmation: "注销账号", password: "secret12" });
  });

  it("rejects a mistyped phrase, so a stray tap cannot delete an account", () => {
    for (const confirmation of ["注销", "注销帐号", "注销账号 ", "DELETE"]) {
      expect(
        requestAccountDeletionSchema.safeParse({ confirmation, password: "secret12" })
          .success,
      ).toBe(false);
    }
  });

  it("requires a non-empty password (the only accepted proof of identity)", () => {
    expect(
      requestAccountDeletionSchema.safeParse({ confirmation: "注销账号", password: "" })
        .success,
    ).toBe(false);
    expect(
      requestAccountDeletionSchema.safeParse({ confirmation: "注销账号" }).success,
    ).toBe(false);
  });

  it("caps the password length like every other password field", () => {
    expect(
      requestAccountDeletionSchema.safeParse({
        confirmation: "注销账号",
        password: "a".repeat(129),
      }).success,
    ).toBe(false);
  });
});
