import { isPayload, readString, type Payload } from '../util/payload.js';

const DM_PRIVATE_PREFIX = 'dm-private-';

export function sourceMessageId(message: unknown): string {
  const id = readString(message, 'id');
  return id.startsWith(DM_PRIVATE_PREFIX) ? id.slice(DM_PRIVATE_PREFIX.length) : id;
}

export function toUserData({ global_name, bot, ...user }: Payload): Payload {
  return { ...user, displayName: global_name, isBot: bot };
}

export function interactionPath(payload: Payload): string {
  if (payload.callback_route === 'dm_component') return 'dms/interactions/';
  const isComponentRoute = payload.type === 3 ? payload.callback_route !== 'command' : payload.callback_route === 'component';
  return `interactions/${isComponentRoute ? '' : 'commands/'}`;
}

export function isEphemeralSource(message: unknown): message is Payload {
  if (!isPayload(message)) return false;
  return (typeof message.flags === 'number' && (message.flags & 64) !== 0) || String(message.id).startsWith(DM_PRIVATE_PREFIX);
}
