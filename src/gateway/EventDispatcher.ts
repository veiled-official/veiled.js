import { isPayload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { RecentIds } from './RecentIds.js';
import { ReplayAcknowledger, type SendReplayAck } from './ReplayAcknowledger.js';
import { ReplayReceipts, type ReplayReceiptStore } from './ReplayReceipts.js';

export type GatewayEvent = { event: string; payload: unknown };

export type EventDispatcherOptions = {
  handle: (event: GatewayEvent) => Promise<void>;
  onError: (error: unknown, event: GatewayEvent) => void;
  sendAck: SendReplayAck;
  autoAcknowledgeReplay?: boolean;
  replayReceiptStore?: ReplayReceiptStore;
};

export class EventDispatcher {
  readonly #options: EventDispatcherOptions;
  readonly #receipts: ReplayReceipts;
  readonly #acknowledger: ReplayAcknowledger;
  readonly #handled = new RecentIds();
  readonly #inFlight = new Map<string, Promise<boolean>>();
  readonly #pendingReplays = new Map<string, GatewayEvent>();

  constructor(options: EventDispatcherOptions) {
    this.#options = options;
    this.#receipts = new ReplayReceipts(options.replayReceiptStore);
    this.#acknowledger = new ReplayAcknowledger(options.sendAck);
  }

  async receive(event: GatewayEvent): Promise<void> {
    try {
      await this.#process(event);
    } catch (error) {
      this.#options.onError(error, event);
    }
  }

  async retryReplay(eventId: string): Promise<void> {
    const replay = this.#pendingReplays.get(eventId);
    if (!replay) throw new VeiledError('ReplayNotFound', `No replayed event is waiting for a retry: ${eventId}.`);
    await this.#process(replay);
  }

  async acknowledgeReplay(eventId: string): Promise<void> {
    if (this.#pendingReplays.has(eventId)) await this.#receipts.save(eventId);
    await this.#acknowledger.acknowledge(eventId);
    this.#pendingReplays.delete(eventId);
  }

  resetAcknowledgements(): void {
    this.#acknowledger.reset();
  }

  async #process(event: GatewayEvent): Promise<void> {
    const payload = isPayload(event.payload) ? event.payload : {};
    const eventId = payload.gateway_event_id;
    if (typeof eventId !== 'string' || !eventId) return this.#options.handle(event);
    if (this.#acknowledger.has(eventId)) return;
    const replayed = payload.gateway_event_replayed === true;
    if (replayed) this.#pendingReplays.set(eventId, event);
    if (!(await this.#handleOnce(eventId, event))) return;
    const shouldAcknowledge = replayed && this.#options.autoAcknowledgeReplay !== false;
    if (shouldAcknowledge && this.#pendingReplays.has(eventId)) await this.acknowledgeReplay(eventId);
  }

  async #handleOnce(eventId: string, event: GatewayEvent): Promise<boolean> {
    const duplicate = this.#inFlight.get(eventId);
    if (duplicate) return duplicate;
    const run = this.#handle(eventId, event);
    this.#inFlight.set(eventId, run.then(() => true, () => false));
    try {
      await run;
      return true;
    } finally {
      this.#inFlight.delete(eventId);
    }
  }

  async #handle(eventId: string, event: GatewayEvent): Promise<void> {
    if (!this.#handled.has(eventId)) {
      const alreadyHandled = this.#receipts.enabled && (await this.#receipts.has(eventId));
      if (!alreadyHandled) await this.#options.handle(event);
      this.#handled.add(eventId);
    }
    await this.#receipts.save(eventId);
  }
}
