import { VeiledError } from '../util/VeiledError.js';
import { RecentIds } from './RecentIds.js';

export type ReplayAckResult = { success: boolean; error?: string };
export type SendReplayAck = (eventId: string) => Promise<ReplayAckResult>;

export class ReplayAcknowledger {
  readonly #send: SendReplayAck;
  readonly #acknowledged = new RecentIds();
  readonly #requests = new Map<string, Promise<void>>();

  constructor(send: SendReplayAck) {
    this.#send = send;
  }

  has(eventId: string): boolean {
    return this.#acknowledged.has(eventId);
  }

  acknowledge(eventId: string): Promise<void> {
    const existing = this.#requests.get(eventId);
    if (existing) return existing;
    const request = this.#request(eventId).finally(() => {
      if (this.#requests.get(eventId) === request) this.#requests.delete(eventId);
    });
    this.#requests.set(eventId, request);
    return request;
  }

  reset(): void {
    this.#requests.clear();
  }

  async #request(eventId: string): Promise<void> {
    let result: ReplayAckResult;
    try {
      result = await this.#send(eventId);
    } catch (cause) {
      throw new VeiledError('ReplayAckFailed', `The gateway did not answer the acknowledgement for ${eventId}.`, { cause });
    }
    if (!result?.success) {
      throw new VeiledError('ReplayAckFailed', result?.error ?? `The gateway rejected the acknowledgement for ${eventId}.`);
    }
    this.#acknowledged.add(eventId);
  }
}
