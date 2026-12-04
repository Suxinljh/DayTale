import { describe, expect, it } from "vitest";

import { chunk, IN_ARRAY_CHUNK, selectInChunks } from "@worker/lib/db-chunks";

describe("chunk", () => {
  it("returns no chunks for an empty list", () => {
    expect(chunk([])).toEqual([]);
  });

  it("splits ids so no query exceeds the D1 bind ceiling", () => {
    const ids = Array.from({ length: 205 }, (_, index) => `id-${index}`);
    const chunks = chunk(ids);

    expect(chunks).toHaveLength(3);
    expect(chunks.every((part) => part.length <= IN_ARRAY_CHUNK)).toBe(true);
    expect(chunks.flat()).toEqual(ids);
  });
});

describe("selectInChunks", () => {
  it("concatenates results across chunks", async () => {
    const ids = Array.from({ length: 100 }, (_, index) => `${index}`);

    const rows = await selectInChunks(ids, async (chunkIds) =>
      chunkIds.map((id) => ({ id })),
    );

    expect(rows).toHaveLength(100);
    expect(rows[99]!.id).toBe("99");
  });

  it("never passes more than 90 ids to one query", async () => {
    const ids = Array.from({ length: 200 }, (_, index) => `${index}`);
    const sizes: number[] = [];

    await selectInChunks(ids, async (chunkIds) => {
      sizes.push(chunkIds.length);
      return [];
    });

    expect(Math.max(...sizes)).toBeLessThanOrEqual(IN_ARRAY_CHUNK);
  });
});
