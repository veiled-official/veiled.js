import { Events } from '../../client/Events.js';
import { VeiledApiError } from '../../rest/VeiledApiError.js';
import { readString } from '../../util/payload.js';
import type { Emission, EventHandler, EventHandlers } from './handler.js';

const onExpressionsUpdate: EventHandler = async ({ client, loader }, payload) => {
  const roomId = readString(payload, 'roomId');
  if (readString(payload, 'kind') !== 'emoji') return [];
  await loader.idle();
  const changes = await client.rooms.cache.get(roomId)?.emojis.refresh().catch(ignoreNoAccess);
  if (!changes) return [];
  return [
    ...changes.created.map((emoji): Emission => [Events.EmojiCreate, emoji]),
    ...changes.updated.map(([previous, current]): Emission => [Events.EmojiUpdate, previous, current]),
    ...changes.deleted.map((emoji): Emission => [Events.EmojiDelete, emoji]),
  ];
};

function ignoreNoAccess(error: unknown): null {
  if (error instanceof VeiledApiError && (error.status === 403 || error.status === 404)) return null;
  throw error;
}

export const emojiHandlers: EventHandlers = {
  ROOM_EXPRESSIONS_UPDATE: onExpressionsUpdate,
};
