import { isPayload, type Payload } from '../util/payload.js';

export function toUserData({ global_name, bot, ...user }: Payload): Payload {
  return { ...user, displayName: global_name, isBot: bot };
}

export function interactionPath(payload: Payload): string {
  const isComponentRoute = payload.type === 3 ? payload.callback_route !== 'command' : payload.callback_route === 'component';
  return `interactions/${isComponentRoute ? '' : 'commands/'}`;
}

export function isEphemeralSource(message: unknown): message is Payload {
  return isPayload(message) && typeof message.flags === 'number' && (message.flags & 64) !== 0;
}
