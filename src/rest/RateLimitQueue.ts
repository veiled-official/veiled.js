import { setTimeout as sleep } from 'node:timers/promises';
import { VeiledApiError } from './VeiledApiError.js';

const MAX_RETRIES = 5;
const MAX_WAIT_MS = 60_000;

type Bucket = { blockedUntil: number; pending: number; tail: Promise<unknown> };

export type QueuedRequest<T> = {
  key: string;
  serial: boolean;
  signal: AbortSignal | undefined;
  send: () => Promise<T>;
};

export class RateLimitQueue {
  readonly #buckets = new Map<string, Bucket>();

  async run<T>(request: QueuedRequest<T>): Promise<T> {
    const bucket = this.#bucket(request.key);
    bucket.pending += 1;
    const previous = request.serial ? bucket.tail : Promise.resolve();
    const task = previous.then(() => sendWithRetry(bucket, request));
    if (request.serial) bucket.tail = task.catch(() => undefined);
    try {
      return await task;
    } finally {
      bucket.pending -= 1;
      if (bucket.pending === 0 && bucket.blockedUntil <= Date.now()) this.#buckets.delete(request.key);
    }
  }

  #bucket(key: string): Bucket {
    const existing = this.#buckets.get(key);
    if (existing) return existing;
    const bucket: Bucket = { blockedUntil: 0, pending: 0, tail: Promise.resolve() };
    this.#buckets.set(key, bucket);
    return bucket;
  }
}

async function sendWithRetry<T>(bucket: Bucket, { send, signal }: QueuedRequest<T>): Promise<T> {
  for (let retries = 0; ; retries += 1) {
    while (bucket.blockedUntil > Date.now()) {
      await sleep(bucket.blockedUntil - Date.now(), undefined, signal ? { signal } : {});
    }
    try {
      return await send();
    } catch (error) {
      const waitMs = retryDelay(error);
      if (waitMs === null || retries >= MAX_RETRIES) throw error;
      bucket.blockedUntil = Math.max(bucket.blockedUntil, Date.now() + waitMs);
    }
  }
}

function retryDelay(error: unknown): number | null {
  if (!(error instanceof VeiledApiError) || error.status !== 429) return null;
  const { retryAfterMs } = error;
  return retryAfterMs !== undefined && retryAfterMs <= MAX_WAIT_MS ? retryAfterMs : null;
}
