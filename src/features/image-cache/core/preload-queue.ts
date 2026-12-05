import { imageCache } from "./cache-manager";
import type { ImageIntent } from "./types";

/**
 * Downloads that are not driven by an <img> on screen.
 *
 * Three at a time: enough to make the next photo feel instant, few enough that
 * a fast scroll cannot starve the photo the user is actually looking at.
 * Visible images never go through this queue — they resolve directly.
 */
export const PRELOAD_CONCURRENCY = 3;

interface Task {
  key: string;
  run: (signal: AbortSignal) => Promise<void>;
}

export class PreloadQueue {
  private readonly queue: Task[] = [];
  private readonly active = new Map<string, AbortController>();
  private paused = false;

  constructor(private readonly concurrency: number = PRELOAD_CONCURRENCY) {}

  /** Adding the same URL twice is a no-op: it may already be in flight. */
  add(key: string, run: (signal: AbortSignal) => Promise<void>): void {
    if (this.active.has(key) || this.queue.some((task) => task.key === key)) return;
    this.queue.push({ key, run });
    this.pump();
  }

  /** Used when the network is metered or the browser asked to save data. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.pump();
  }

  cancelAll(): void {
    this.queue.length = 0;
    for (const controller of this.active.values()) controller.abort();
    this.active.clear();
  }

  get pending(): number {
    return this.queue.length + this.active.size;
  }

  private pump(): void {
    if (this.paused) return;

    while (this.active.size < this.concurrency) {
      const task = this.queue.shift();
      if (!task) return;

      const controller = new AbortController();
      this.active.set(task.key, controller);

      void task
        .run(controller.signal)
        .catch(() => undefined)
        .finally(() => {
          this.active.delete(task.key);
          this.pump();
        });
    }
  }
}

export const imagePreloader = new PreloadQueue();

function shouldPause(): boolean {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
    .connection;
  return Boolean(connection?.saveData);
}

/**
 * Warms the cache for a photo nobody is looking at yet. Resolution and release
 * are both required: the bytes stay in Cache Storage, the Blob URL does not.
 */
export function preloadImage(
  accountId: string | null,
  src: string | null | undefined,
  intent: ImageIntent = "browse",
): void {
  if (!accountId || !src) return;

  imagePreloader.setPaused(shouldPause());
  imagePreloader.add(src, async () => {
    const resolved = await imageCache.resolve({ accountId, src, intent });
    resolved.release();
  });
}
