import type { EventEmitter } from 'node:events';
import type { ClientEvents } from './Events.js';

export async function emitAndWait<Name extends keyof ClientEvents>(
  emitter: EventEmitter<ClientEvents>,
  name: Name,
  ...args: ClientEvents[Name]
): Promise<void> {
  const listeners = emitter.rawListeners(name) as ((...args: ClientEvents[Name]) => unknown)[];
  const results = await Promise.allSettled(listeners.map(async (listener) => listener.apply(emitter, args)));
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
}
