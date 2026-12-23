export class Collection<K, V> extends Map<K, V> {
  find(predicate: (value: V, key: K, collection: this) => unknown): V | undefined {
    for (const [key, value] of this) if (predicate(value, key, this)) return value;
    return undefined;
  }

  filter(predicate: (value: V, key: K, collection: this) => unknown): Collection<K, V> {
    const result = new Collection<K, V>();
    for (const [key, value] of this) if (predicate(value, key, this)) result.set(key, value);
    return result;
  }

  map<T>(mapper: (value: V, key: K, collection: this) => T): T[] {
    return Array.from(this, ([key, value]) => mapper(value, key, this));
  }

  reduce(callback: (previous: V, current: V, key: K, collection: this) => V): V;
  reduce<T>(callback: (previous: T, current: V, key: K, collection: this) => T, initialValue: T): T;
  reduce<T>(callback: (previous: T, current: V, key: K, collection: this) => T, ...initial: [T?]): T {
    const entries = this.entries();
    let result = initial[0] as T;
    if (initial.length === 0) {
      const first = entries.next();
      if (first.done) throw new TypeError('Reduce of empty Collection with no initial value.');
      result = first.value[1] as unknown as T;
    }
    for (const [key, value] of entries) result = callback(result, value, key, this);
    return result;
  }

  some(predicate: (value: V, key: K, collection: this) => unknown): boolean {
    for (const [key, value] of this) if (predicate(value, key, this)) return true;
    return false;
  }

  every(predicate: (value: V, key: K, collection: this) => unknown): boolean {
    return !this.some((value, key) => !predicate(value, key, this));
  }

  each(callback: (value: V, key: K, collection: this) => void): this {
    for (const [key, value] of this) callback(value, key, this);
    return this;
  }

  first(): V | undefined;
  first(count: number): V[];
  first(count?: number): V | V[] | undefined {
    if (count === undefined) return this.values().next().value;
    assertCount(count);
    return this.toJSON().slice(0, count);
  }

  last(): V | undefined;
  last(count: number): V[];
  last(count?: number): V | V[] | undefined {
    if (count === undefined) return this.at(-1);
    assertCount(count);
    return count === 0 ? [] : this.toJSON().slice(-count);
  }

  firstKey(): K | undefined {
    return this.keys().next().value;
  }

  lastKey(): K | undefined {
    return this.keyAt(-1);
  }

  at(index: number): V | undefined {
    return this.toJSON().at(index);
  }

  keyAt(index: number): K | undefined {
    return [...this.keys()].at(index);
  }

  clone(): Collection<K, V> {
    return new Collection(this);
  }

  toJSON(): V[] {
    return [...this.values()];
  }
}

function assertCount(count: number): void {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be a non-negative integer.');
}
