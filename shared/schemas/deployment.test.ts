import { describe, expect, it } from "vitest";

import { deploymentCommitsSchema } from "./deployment";

const commit = {
  sha: "f".repeat(40),
  shortSha: "fffffff",
  subject: "feat: add console changelog",
  type: "feat",
  author: "Suxin",
  committedAt: "2026-12-05T11:20:00+08:00",
};

describe("deploymentCommitsSchema", () => {
  it("accepts the stored commit shape", () => {
    expect(deploymentCommitsSchema.parse([commit])).toEqual([commit]);
  });

  it("accepts an empty release", () => {
    expect(deploymentCommitsSchema.parse([])).toEqual([]);
  });

  it("rejects a commit without a sha", () => {
    const { sha: _sha, ...broken } = commit;
    expect(deploymentCommitsSchema.safeParse([broken]).success).toBe(false);
  });

  it("rejects a stored object that is not an array", () => {
    expect(deploymentCommitsSchema.safeParse({ commit }).success).toBe(false);
  });
});
