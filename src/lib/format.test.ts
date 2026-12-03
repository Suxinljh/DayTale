import { describe, expect, it } from "vitest";

import { formatBytes, formatEventDate, pluralize } from "@/lib/format";

describe("formatEventDate", () => {
  it("does not shift the calendar day across timezones", () => {
    expect(formatEventDate("2025-10-18")).toBe("Oct 18, 2025");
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

describe("pluralize", () => {
  it("uses the singular form for one item", () => {
    expect(pluralize(1, "moment")).toBe("1 moment");
    expect(pluralize(3, "moment")).toBe("3 moments");
  });
});
