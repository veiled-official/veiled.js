import { Collection } from './Collection.js';

export class LimitedCollection<K, V> extends Collection<K, V> {
  readonly limit: number;

  constructor(limit: number) {
    super();
    this.limit = limit;
  }

  override set(key: K, value: V): this {
    super.set(key, value);
    if (this.size > this.limit) this.delete(this.firstKey() as K);
    return this;
  }
}
