export class CacheSync {
  readonly #load: () => Promise<void>;
  #gate = Promise.withResolvers<void>();
  #open = false;
  #stale = false;

  constructor(load: () => Promise<void>) {
    this.#load = load;
  }

  wait(): Promise<void> {
    return this.#gate.promise;
  }

  invalidate(): void {
    this.#stale = true;
    if (!this.#open) return;
    this.#open = false;
    this.#gate = Promise.withResolvers<void>();
  }

  async run(): Promise<void> {
    do {
      this.#stale = false;
      await this.#load();
    } while (this.#stale);
  }

  open(): void {
    this.#open = true;
    this.#gate.resolve();
  }
}
