import { setTimeout as sleep } from 'node:timers/promises';
import type { GatewayEvent } from '../gateway/EventDispatcher.js';
import { GatewayConnection, type GatewayConnectionOptions } from '../gateway/GatewayConnection.js';
import { VeiledError } from '../util/VeiledError.js';
import { CacheSync } from './CacheSync.js';

export type SessionOptions = Pick<
  GatewayConnectionOptions,
  'url' | 'token' | 'intents' | 'shard' | 'autoAcknowledgeReplay' | 'replayReceiptStore' | 'ackTimeoutMs' | 'rejoinDelayMs'
> & {
  load: () => Promise<void>;
  dispatch: (event: GatewayEvent) => Promise<void>;
  onReady: () => void;
  onResume: () => void;
  onDisconnect: (reason: string) => void;
  onEventError: (error: unknown, event: GatewayEvent) => void;
  onConnectionError: (error: unknown) => void;
  reloadDelayMs?: number;
};

export class Session {
  readonly gateway: GatewayConnection;
  readonly #options: SessionOptions;
  readonly #sync: CacheSync;
  #ready = false;
  #reloading = false;
  #closed = false;

  constructor(options: SessionOptions) {
    this.#options = options;
    this.#sync = new CacheSync(async () => {
      this.#assertOpen();
      await options.load();
    });
    this.gateway = new GatewayConnection({
      ...options,
      onEvent: async (event) => {
        await this.#sync.wait();
        if (!this.#closed) await options.dispatch(event);
      },
      onReconnect: () => this.#onReconnect(),
    });
  }

  async start(): Promise<void> {
    await this.gateway.connect();
    await this.#sync.run();
    this.#assertOpen();
    this.#ready = true;
    this.#options.onReady();
    this.#sync.open();
  }

  close(): void {
    this.#closed = true;
    this.#sync.invalidate();
    this.gateway.disconnect();
  }

  #onReconnect(): void {
    this.#sync.invalidate();
    if (!this.#ready || this.#reloading) return;
    this.#reloading = true;
    void this.#reload();
  }

  async #reload(): Promise<void> {
    while (!this.#closed) {
      try {
        await this.#sync.run();
        break;
      } catch (error) {
        if (this.#closed) return;
        this.#options.onConnectionError(error);
        await sleep(this.#options.reloadDelayMs ?? 5_000, undefined, { ref: false });
      }
    }
    if (this.#closed) return;
    this.#reloading = false;
    this.#sync.open();
    this.#options.onResume();
  }

  #assertOpen(): void {
    if (this.#closed) throw new VeiledError('LoginAborted', 'The client was destroyed before it was ready.');
  }
}
