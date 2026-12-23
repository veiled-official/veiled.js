import { MessageManager } from '../../managers/MessageManager.js';
import { isPayload, optionalString, readString, type Payload } from '../../util/payload.js';
import type { HandlerContext } from './handler.js';

export async function findMessages({ client, loader }: HandlerContext, payload: Payload): Promise<MessageManager> {
  const laneId = readString(payload, 'laneId');
  if (!client.lanes.cache.has(laneId)) await loader.idle();
  const lane = client.lanes.cache.get(laneId);
  return lane?.messages ?? new MessageManager(client, laneId, readRoomId(payload));
}

function readRoomId(payload: Payload): string | null {
  return optionalString(payload, 'roomId') ?? (isPayload(payload.lane) ? optionalString(payload.lane, 'roomId') : null);
}
