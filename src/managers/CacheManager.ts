import { Collection } from '../util/Collection.js';

export class CacheManager<T> {
  readonly cache: Collection<string, T>;

  constructor(cache = new Collection<string, T>()) {
    this.cache = cache;
  }
}
