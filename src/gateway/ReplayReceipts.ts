import { RecentIds } from './RecentIds.js';

export type ReplayReceiptStore = {
  hasHandled(eventId: string): Promise<boolean>;
  markHandled(eventId: string): Promise<void>;
};

export class ReplayReceipts {
  readonly #store: ReplayReceiptStore | undefined;
  readonly #saved = new RecentIds();
  readonly #writes = new Map<string, Promise<void>>();

  constructor(store?: ReplayReceiptStore) {
    if (store && (typeof store.hasHandled !== 'function' || typeof store.markHandled !== 'function')) {
      throw new TypeError('replayReceiptStore must provide hasHandled() and markHandled() methods.');
    }
    this.#store = store;
  }

  get enabled(): boolean {
    return this.#store !== undefined;
  }

  async has(eventId: string): Promise<boolean> {
    if (!this.#store || !(await this.#store.hasHandled(eventId))) return false;
    this.#saved.add(eventId);
    return true;
  }

  async save(eventId: string): Promise<void> {
    if (!this.#store || this.#saved.has(eventId)) return;
    const write = this.#writes.get(eventId) ?? this.#write(this.#store, eventId);
    await write;
  }

  #write(store: ReplayReceiptStore, eventId: string): Promise<void> {
    const write = (async () => {
      await store.markHandled(eventId);
      this.#saved.add(eventId);
    })().finally(() => this.#writes.delete(eventId));
    this.#writes.set(eventId, write);
    return write;
  }
}
