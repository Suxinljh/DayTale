import { describe, expect, it } from "vitest";

import { apkFileName } from "./apk-name";

describe("apkFileName", () => {
  it("names the package the way a person would save it", () => {
    expect(apkFileName("2.0.20")).toBe("DayTale-Android-release-2.0.20.apk");
  });

  it("keeps the name safe for a filesystem and a header", () => {
    expect(apkFileName('2.0.21 beta"x')).toBe(
      "DayTale-Android-release-2.0.21-beta-x.apk",
    );
    expect(apkFileName("2/0")).toBe("DayTale-Android-release-2-0.apk");
  });
});
