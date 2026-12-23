import { Collection } from '../util/Collection.js';

export class CacheManager<T extends { readonly id: string }> {
  readonly cache = new Collection<string, T>();

  replace(items: Iterable<T>): void {
    this.cache.clear();
    for (const item of items) this.cache.set(item.id, item);
  }
}
