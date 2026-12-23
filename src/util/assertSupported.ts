import { VeiledError } from './VeiledError.js';

export function assertSupported(options: object, supported: readonly string[], subject: string): void {
  const unsupported = Object.entries(options).find(([key, value]) => value !== undefined && !supported.includes(key));
  if (unsupported) throw new VeiledError('UnsupportedOption', `Veiled does not support the ${subject} option "${unsupported[0]}" here.`);
}
