import { describe, expect, it } from "vitest";

import { updateSettingsSchema } from "./settings";

describe("updateSettingsSchema", () => {
  it("accepts either layout on its own", () => {
    expect(updateSettingsSchema.parse({ photoLayout: "timeline" })).toEqual({
      photoLayout: "timeline",
    });
    expect(updateSettingsSchema.parse({ photoLayout: "grid" })).toEqual({
      photoLayout: "grid",
    });
  });

  it("keeps the featured album nullable so it can be un-pinned", () => {
    expect(updateSettingsSchema.parse({ featuredAlbumId: null })).toEqual({
      featuredAlbumId: null,
    });
  });

  it("still refuses an empty patch", () => {
    expect(updateSettingsSchema.safeParse({}).success).toBe(false);
  });

  it("rejects a layout outside the two the gallery renders", () => {
    expect(updateSettingsSchema.safeParse({ photoLayout: "list" }).success).toBe(false);
  });
});
