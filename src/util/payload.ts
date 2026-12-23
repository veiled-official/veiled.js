import { VeiledError } from './VeiledError.js';

export type Payload = Record<string, unknown>;

export function isPayload(value: unknown): value is Payload {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readObject(source: unknown, key: string): Payload {
  const value = isPayload(source) ? source[key] : undefined;
  if (!isPayload(value)) throw malformed(key);
  return value;
}

export function readObjects(source: unknown, key: string): Payload[] {
  const value = isPayload(source) ? source[key] : undefined;
  if (!Array.isArray(value) || !value.every(isPayload)) throw malformed(key);
  return value;
}

export function readString(source: unknown, key: string): string {
  const value = isPayload(source) ? source[key] : undefined;
  if (typeof value !== 'string') throw malformed(key);
  return value;
}

export function optionalString(source: Payload, key: string): string | null {
  const value = source[key];
  return typeof value === 'string' ? value : null;
}

export function nullableString(source: Payload, key: string): string | null {
  return source[key] === null || source[key] === undefined ? null : readString(source, key);
}

export function optionalNumber(source: Payload, key: string): number | null {
  const value = source[key];
  return typeof value === 'number' ? value : null;
}

export function readTimestamp(source: Payload, key: string): number {
  const timestamp = Date.parse(readString(source, key));
  if (Number.isNaN(timestamp)) throw malformed(key);
  return timestamp;
}

function malformed(key: string): VeiledError {
  return new VeiledError('MalformedResponse', `Veiled returned a response with a missing or malformed "${key}" field.`);
}
