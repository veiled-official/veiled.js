import { VeiledError } from './VeiledError.js';

export function toAuthorization(token: string): string {
  const normalized = String(token ?? '').trim().replace(/^Bot\s+/i, '');
  if (!/^[A-Za-z0-9_-]{8,64}\.[A-Za-z0-9_-]{24,256}$/.test(normalized)) {
    throw new VeiledError('TokenInvalid', 'The bot token must be an application ID and secret separated by one dot.');
  }
  return `Bot ${normalized}`;
}
