export type Encodable<Data> = Data | { toJSON(): Data };

export abstract class Builder<Data extends object> {
  readonly data: Partial<Data>;

  constructor(data: Partial<Data> = {}) {
    this.data = { ...data };
  }

  toJSON(): Data {
    return JSON.parse(JSON.stringify(this.data)) as Data;
  }

  protected set<Key extends keyof Data>(key: Key, value: Data[Key]): this {
    this.data[key] = value;
    return this;
  }
}

export function flatten<T>(items: readonly (T | readonly T[])[]): T[] {
  return items.flat() as T[];
}
