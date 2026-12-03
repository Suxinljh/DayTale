import { describe, expect, it } from "vitest";

import { createMomentSchema, eventDateSchema } from "@shared/schemas/moment";

describe("eventDateSchema", () => {
  it("accepts a valid calendar date", () => {
    expect(eventDateSchema.parse("2025-10-18")).toBe("2025-10-18");
  });

  it("rejects an impossible date", () => {
    expect(eventDateSchema.safeParse("2025-02-30").success).toBe(false);
  });

  it("rejects a non ISO format", () => {
    expect(eventDateSchema.safeParse("18/10/2025").success).toBe(false);
  });
});

describe("createMomentSchema", () => {
  it("trims the title and keeps the date untouched", () => {
    const parsed = createMomentSchema.parse({
      title: "  A day by the sea  ",
      eventDate: "2025-10-18",
    });

    expect(parsed.title).toBe("A day by the sea");
    expect(parsed.eventDate).toBe("2025-10-18");
  });

  it("requires a title", () => {
    expect(
      createMomentSchema.safeParse({ title: "   ", eventDate: "2025-10-18" }).success,
    ).toBe(false);
  });
});
