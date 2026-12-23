import { EventEmitter } from 'node:events';
import type { Client } from '../client/Client.js';
import { emitAndWait } from '../client/emitAndWait.js';
import { Events, type ClientEvents } from '../client/Events.js';
import { Collection } from '../util/Collection.js';
import { VeiledError } from '../util/VeiledError.js';

export type CollectorOptions<Args extends unknown[]> = {
  filter?: (...args: [...Args, collected: Collection<string, Args[0]>]) => boolean | Promise<boolean>;
  time?: number;
  idle?: number;
  max?: number;
};

export type AwaitOptions<Args extends unknown[]> = CollectorOptions<Args> & { errors?: string[] };

export type CollectorSource<Args extends unknown[]> = {
  event: keyof ClientEvents;
  accepts: (...args: Args) => boolean;
  key: (item: Args[0]) => string;
};

export type CollectorEvents<Args extends unknown[]> = {
  collect: Args;
  end: [collected: Collection<string, Args[0]>, reason: string];
};

export class Collector<Args extends unknown[]> extends EventEmitter<CollectorEvents<Args>> {
  readonly collected = new Collection<string, Args[0]>();
  readonly #client: Client;
  readonly #source: CollectorSource<Args>;
  readonly #options: CollectorOptions<Args>;
  readonly #listener = (...args: unknown[]) => this.#receive(args as Args);
  readonly #onDestroy = () => this.stop('clientDestroy');
  readonly #timer: NodeJS.Timeout | undefined;
  readonly #idleTimer: NodeJS.Timeout | undefined;
  #count = 0;
  #endReason: string | null = null;

  constructor(client: Client, source: CollectorSource<Args>, options: CollectorOptions<Args> = {}) {
    super();
    this.#client = client;
    this.#source = source;
    this.#options = options;
    changeMaxListeners(client, 1);
    client.on(source.event, this.#listener);
    client.on(Events.ClientDestroy, this.#onDestroy);
    this.#timer = startTimer(options.time, () => this.stop('time'));
    this.#idleTimer = startTimer(options.idle, () => this.stop('idle'));
  }

  get ended(): boolean {
    return this.#endReason !== null;
  }

  get endReason(): string | null {
    return this.#endReason;
  }

  stop(reason = 'user'): void {
    if (this.ended) return;
    this.#endReason = reason;
    clearTimeout(this.#timer);
    clearTimeout(this.#idleTimer);
    this.#client.off(this.#source.event, this.#listener);
    this.#client.off(Events.ClientDestroy, this.#onDestroy);
    changeMaxListeners(this.#client, -1);
    (this as EventEmitter).emit('end', this.collected, reason);
  }

  async #receive(args: Args): Promise<void> {
    if (!this.#source.accepts(...args)) return;
    const { filter, max } = this.#options;
    if (filter && !(await filter(...args, this.collected))) return;
    if (this.ended) return;
    this.collected.set(this.#source.key(args[0]), args[0]);
    this.#count += 1;
    this.#idleTimer?.refresh();
    const delivered = emitAndWait<CollectorEvents<Args>, 'collect'>(this, 'collect', ...args);
    try {
      if (max !== undefined && this.#count >= max) this.stop('limit');
    } finally {
      await delivered;
    }
  }
}

export function awaitCollected<Args extends unknown[]>(collector: Collector<Args>, errors: string[] = []): Promise<Collection<string, Args[0]>> {
  return new Promise((resolve, reject) => {
    (collector as EventEmitter).once('end', (collected: Collection<string, Args[0]>, reason: string) => {
      if (errors.includes(reason)) reject(collectorEnded(reason, collected));
      else resolve(collected);
    });
  });
}

export function awaitFirst<Args extends unknown[]>(collector: Collector<Args>): Promise<Args[0]> {
  return new Promise((resolve, reject) => {
    (collector as EventEmitter).once('end', (collected: Collection<string, Args[0]>, reason: string) => {
      if (collected.size > 0) resolve(collected.first());
      else reject(collectorEnded(reason, collected));
    });
  });
}

function collectorEnded(reason: string, collected: Collection<string, unknown>): VeiledError {
  return new VeiledError('CollectorEnded', `The collector ended before it received enough items. Reason: ${reason}.`, { cause: collected });
}

function startTimer(delay: number | undefined, end: () => void): NodeJS.Timeout | undefined {
  return delay === undefined ? undefined : setTimeout(end, delay).unref();
}

function changeMaxListeners(client: Client, change: number): void {
  const limit = client.getMaxListeners();
  if (limit !== 0) client.setMaxListeners(limit + change);
}
