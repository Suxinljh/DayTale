import type { Database } from "@db/client";

/** D1 caps the statements per `batch()` call; stay well below it. */
const BATCH_CHUNK_SIZE = 50;

/**
 * Runs Drizzle statements through D1 `batch()`, which is the closest thing to a
 * transaction available on D1. Chunked so large albums still delete safely.
 */
export async function runBatch(db: Database, statements: unknown[]): Promise<void> {
  for (let index = 0; index < statements.length; index += BATCH_CHUNK_SIZE) {
    const chunk = statements.slice(index, index + BATCH_CHUNK_SIZE);
    // The tuple type is a Drizzle implementation detail; statements come from
    // the same schema-less builder so the cast is safe.
    await db.batch(chunk as never);
  }
}
