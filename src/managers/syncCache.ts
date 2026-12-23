import type { Collection } from '../util/Collection.js';
import { readString, type Payload } from '../util/payload.js';

type Synced<T> = { readonly id: string; patch(data: Payload): void; clone(): T };

export type Changes<T> = { created: T[]; updated: [previous: T, current: T][]; deleted: T[] };

export function syncCache<T extends Synced<T>>(cache: Collection<string, T>, items: Payload[], create: (data: Payload) => T): Changes<T> {
  const changes: Changes<T> = { created: [], updated: [], deleted: [] };
  const received = new Set<string>();
  for (const data of items) {
    const id = readString(data, 'id');
    received.add(id);
    const current = cache.get(id);
    if (!current) {
      const created = create(data);
      cache.set(id, created);
      changes.created.push(created);
      continue;
    }
    const previous = current.clone();
    current.patch(data);
    if (JSON.stringify(previous) !== JSON.stringify(current)) changes.updated.push([previous, current]);
  }
  for (const [id, item] of cache) {
    if (received.has(id)) continue;
    cache.delete(id);
    changes.deleted.push(item);
  }
  return changes;
}
