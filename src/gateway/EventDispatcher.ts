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

type Outcome = { settled: boolean; failure?: { error: unknown } };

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
    const { settled, failure } = await this.#handleOnce(eventId, event);
    if (!settled) return;
    const completion = this.#complete(eventId, replayed);
    if (!failure) return completion;
    await completion.catch((error: unknown) => this.#options.onError(error, event));
    throw failure.error;
  }

  async #handleOnce(eventId: string, event: GatewayEvent): Promise<Outcome> {
    const duplicate = this.#inFlight.get(eventId);
    if (duplicate) return { settled: await duplicate };
    const run = this.#handle(eventId, event);
    this.#inFlight.set(eventId, run.then(() => true, () => false));
    try {
      return await run;
    } finally {
      this.#inFlight.delete(eventId);
    }
  }

  async #handle(eventId: string, event: GatewayEvent): Promise<Outcome> {
    if (this.#handled.has(eventId)) return { settled: true };
    const alreadyHandled = this.#receipts.enabled && (await this.#receipts.has(eventId));
    const outcome = alreadyHandled ? { settled: true } : await this.#runHandler(event);
    this.#handled.add(eventId);
    return outcome;
  }

  async #runHandler(event: GatewayEvent): Promise<Outcome> {
    try {
      await this.#options.handle(event);
      return { settled: true };
    } catch (error) {
      if (!this.#acknowledgesAutomatically) throw error;
      return { settled: true, failure: { error } };
    }
  }

  async #complete(eventId: string, replayed: boolean): Promise<void> {
    await this.#receipts.save(eventId);
    if (replayed && this.#acknowledgesAutomatically && this.#pendingReplays.has(eventId)) await this.acknowledgeReplay(eventId);
  }

  get #acknowledgesAutomatically(): boolean {
    return this.#options.autoAcknowledgeReplay !== false;
  }
}
