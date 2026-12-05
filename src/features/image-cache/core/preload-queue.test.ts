import { describe, expect, it, vi } from "vitest";

import { PreloadQueue } from "./preload-queue";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("PreloadQueue", () => {
  it("never runs more than its concurrency limit", async () => {
    const queue = new PreloadQueue(2);
    const gates = [deferred(), deferred(), deferred()];
    const started: number[] = [];

    gates.forEach((gate, index) => {
      queue.add(`key-${index}`, async () => {
        started.push(index);
        await gate.promise;
      });
    });

    expect(started).toEqual([0, 1]);
    expect(queue.pending).toBe(3);

    gates[0].resolve();
    await new Promise((done) => setTimeout(done, 0));

    expect(started).toEqual([0, 1, 2]);
  });

  it("ignores a duplicate key while it is queued", () => {
    const queue = new PreloadQueue(1);
    const gate = deferred();
    const run = vi.fn(async () => {
      await gate.promise;
    });

    queue.add("same", run);
    queue.add("same", run);

    expect(run).toHaveBeenCalledTimes(1);
    gate.resolve();
  });

  it("aborts everything on cancelAll", async () => {
    const queue = new PreloadQueue(1);
    const signals: AbortSignal[] = [];

    queue.add("a", async (signal) => {
      signals.push(signal);
      await new Promise(() => undefined);
    });
    queue.add("b", async () => undefined);

    expect(queue.pending).toBe(2);
    queue.cancelAll();
    expect(signals[0].aborted).toBe(true);
    expect(queue.pending).toBe(0);
  });

  it("holds the queue while paused", async () => {
    const queue = new PreloadQueue(2);
    const run = vi.fn(async () => undefined);

    queue.setPaused(true);
    queue.add("a", run);
    expect(run).not.toHaveBeenCalled();

    queue.setPaused(false);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
