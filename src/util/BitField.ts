import { VeiledError } from './VeiledError.js';

export type BitFieldResolvable<Name extends string, Bits extends number | bigint> =
  | Bits
  | Name
  | `${bigint}`
  | BitField<Name, Bits>
  | readonly BitFieldResolvable<Name, Bits>[];

export abstract class BitField<Name extends string, Bits extends number | bigint> {
  protected abstract readonly flags: Readonly<Record<Name, Bits>>;
  #bits: bigint;

  constructor(bits: bigint) {
    this.#bits = bits;
  }

  abstract get bitfield(): Bits;

  protected get bits(): bigint {
    return this.#bits;
  }

  any(value: BitFieldResolvable<Name, Bits>): boolean {
    return (this.#bits & resolveBits(this.flags, value)) !== 0n;
  }

  has(value: BitFieldResolvable<Name, Bits>): boolean {
    const requested = resolveBits(this.flags, value);
    return (this.#bits & requested) === requested;
  }

  equals(value: BitFieldResolvable<Name, Bits>): boolean {
    return this.#bits === resolveBits(this.flags, value);
  }

  missing(value: BitFieldResolvable<Name, Bits>): Name[] {
    const absent = resolveBits(this.flags, value) & ~this.#bits;
    return this.#names().filter((name) => (absent & BigInt(this.flags[name])) !== 0n);
  }

  add(...values: BitFieldResolvable<Name, Bits>[]): this {
    this.#bits |= resolveBits(this.flags, values);
    return this;
  }

  remove(...values: BitFieldResolvable<Name, Bits>[]): this {
    this.#bits &= ~resolveBits(this.flags, values);
    return this;
  }

  toArray(): Name[] {
    return this.#names().filter((name) => (this.#bits & BigInt(this.flags[name])) !== 0n);
  }

  serialize(): Record<Name, boolean> {
    const present = new Set(this.toArray());
    return Object.fromEntries(this.#names().map((name) => [name, present.has(name)])) as Record<Name, boolean>;
  }

  toJSON(): number | string {
    const { bitfield } = this;
    return typeof bitfield === 'bigint' ? bitfield.toString() : bitfield;
  }

  #names(): Name[] {
    return Object.keys(this.flags) as Name[];
  }
}

export function resolveBits<Name extends string, Bits extends number | bigint>(
  flags: Readonly<Record<Name, Bits>>,
  value: BitFieldResolvable<Name, Bits>,
): bigint {
  if (value instanceof BitField) return BigInt(value.bitfield);
  if (Array.isArray(value)) {
    return (value as readonly BitFieldResolvable<Name, Bits>[]).reduce((bits, entry) => bits | resolveBits(flags, entry), 0n);
  }
  if (typeof value === 'bigint' && value >= 0n) return value;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === 'string') {
    if (Object.hasOwn(flags, value)) return BigInt(flags[value as Name]);
    if (/^\d+$/.test(value)) return BigInt(value);
  }
  throw new VeiledError('InvalidBitField', `Invalid bit field value: ${String(value)}.`);
}
