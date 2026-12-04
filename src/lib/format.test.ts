import { describe, expect, it } from "vitest";

import { countLabel, formatBytes, formatEventDate } from "@/lib/format";

describe("formatEventDate", () => {
  it("does not shift the calendar day across timezones", () => {
    expect(formatEventDate("2025-10-18")).toBe("2025年10月18日");
  });
});

describe("formatBytes", () => {
  it("formats megabytes", () => {
    expect(formatBytes(8_421_932)).toBe("8.0 MB");
  });

  it("handles empty values", () => {
    expect(formatBytes(0)).toBe("0 MB");
  });
});

describe("countLabel", () => {
  it("keeps the same measure word regardless of count", () => {
    expect(countLabel(1, "个瞬间")).toBe("1 个瞬间");
    expect(countLabel(3, "个瞬间")).toBe("3 个瞬间");
  });
});
