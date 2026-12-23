import type { EventEmitter } from 'node:events';

export async function emitAndWait<Events extends Record<keyof Events, unknown[]>, Name extends keyof Events & string>(
  emitter: EventEmitter<Events>,
  name: Name,
  ...args: Events[Name]
): Promise<void> {
  const listeners = (emitter as EventEmitter).rawListeners(name) as ((...args: Events[Name]) => unknown)[];
  const results = await Promise.allSettled(listeners.map(async (listener) => listener.apply(emitter, args)));
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
}
