import type { GatewayEvent } from '../gateway/EventDispatcher.js';
import type { Emission, EventHandlers } from '../gateway/events/handler.js';
import { interactionHandlers } from '../gateway/events/interactions.js';
import { laneHandlers } from '../gateway/events/lanes.js';
import { messageHandlers } from '../gateway/events/messages.js';
import { reactionHandlers } from '../gateway/events/reactions.js';
import { roleHandlers } from '../gateway/events/roles.js';
import { roomHandlers } from '../gateway/events/rooms.js';
import { RecentIds } from '../gateway/RecentIds.js';
import type { RoomLoader } from '../managers/RoomLoader.js';
import { isPayload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import type { Client } from './Client.js';
import { emitAndWait } from './emitAndWait.js';
import { Events } from './Events.js';

const handlers: EventHandlers = { ...interactionHandlers, ...laneHandlers, ...messageHandlers, ...reactionHandlers, ...roleHandlers, ...roomHandlers };

export type EventRouterOptions = { client: Client; loader: RoomLoader; signal: AbortSignal; retriesReplay: boolean };

export class EventRouter {
  readonly #options: EventRouterOptions;
  readonly #deletedMessages = new RecentIds();
  readonly #failed = new Map<string, Emission[]>();

  constructor(options: EventRouterOptions) {
    this.#options = options;
  }

  async dispatch(event: GatewayEvent): Promise<void> {
    const results = await Promise.allSettled([emitAndWait(this.#options.client, Events.Raw, event), this.#dispatchTyped(event)]);
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }

  async #dispatchTyped({ event, payload }: GatewayEvent): Promise<void> {
    if (!Object.hasOwn(handlers, event)) return;
    if (!isPayload(payload)) throw processingFailed(event);
    if (payload.isDM === true) return;
    const { client, loader, signal, retriesReplay } = this.#options;
    const eventId = typeof payload.gateway_event_id === 'string' ? payload.gateway_event_id : null;
    const context = { client, loader, deletedMessages: this.#deletedMessages };
    let emissions = eventId === null ? undefined : this.#failed.get(eventId);
    try {
      emissions ??= await handlers[event]!(context, payload);
    } catch (error) {
      if (signal.aborted) return;
      throw processingFailed(event, error);
    }
    if (signal.aborted) return;
    if (eventId !== null) this.#failed.delete(eventId);
    try {
      await emitAll(client, emissions);
    } catch (error) {
      if (retriesReplay && eventId !== null && payload.gateway_event_replayed === true) this.#failed.set(eventId, emissions);
      throw error;
    }
  }
}

function processingFailed(event: string, cause?: unknown): VeiledError {
  return new VeiledError('EventProcessingFailed', `The client could not process the ${event} event.`, { cause });
}

async function emitAll(client: Client, emissions: Emission[]): Promise<void> {
  const results = await Promise.allSettled(emissions.map(([name, ...args]) => emitAndWait(client, name, ...args)));
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
}
