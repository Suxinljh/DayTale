/**
 * D1 rejects a query that binds more than 100 parameters, and `inArray` costs
 * one parameter per id on top of the statement's other binds. Every id list that
 * reaches SQL must therefore be split before it is used.
 */
export const D1_MAX_BOUND_PARAMS = 100;

/** Ids per `inArray`, leaving headroom for the surrounding `eq` filters. */
export const IN_ARRAY_CHUNK = 90;

export function chunk<T>(items: T[], size: number = IN_ARRAY_CHUNK): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/**
 * Runs an id-scoped query once per chunk and concatenates the results, so the
 * caller keeps working with a single array regardless of how many ids it passed.
 */
export async function selectInChunks<T>(
  ids: string[],
  run: (chunkIds: string[]) => Promise<T[]>,
  size: number = IN_ARRAY_CHUNK,
): Promise<T[]> {
  const results: T[][] = [];
  for (const chunkIds of chunk(ids, size)) {
    results.push(await run(chunkIds));
  }
  return results.flat();
}
