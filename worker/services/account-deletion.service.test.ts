import { describe, expect, it } from "vitest";

import { deletionRetryDelayMs } from "./account-deletion.service";

/**
 * A failed tick must not hammer D1/R2, but it must also converge: the delay
 * grows to 15 minutes and stays there instead of backing off forever.
 */
describe("deletionRetryDelayMs", () => {
  const minute = 60 * 1000;

  it("starts at one minute and grows 1 → 5 → 15", () => {
    expect(deletionRetryDelayMs(1)).toBe(1 * minute);
    expect(deletionRetryDelayMs(2)).toBe(5 * minute);
    expect(deletionRetryDelayMs(3)).toBe(15 * minute);
  });

  it("keeps retrying every 15 minutes after repeated failures", () => {
    expect(deletionRetryDelayMs(4)).toBe(15 * minute);
    expect(deletionRetryDelayMs(50)).toBe(15 * minute);
  });
});
