import { Events } from '../../client/Events.js';
import { ComponentType } from '../../builders/components.js';
import { createInteraction } from '../../interactions/createInteraction.js';
import { isPayload, readObject, readString, type Payload } from '../../util/payload.js';
import type { Emission, EventHandler, EventHandlers } from './handler.js';
import { onLaneChange } from './lanes.js';
import { onRoleChange } from './roles.js';

const THREAD_TYPES = [10, 11, 12];

const onInteraction: EventHandler = async (context, payload) => {
  const { client, loader } = context;
  if (payload.callback_route === 'dm_component') return [[Events.InteractionCreate, createInteraction(client, payload)]];
  const roomId = readString(payload, 'guild_id');
  if (!client.lanes.cache.has(readString(payload, 'channel_id'))) await loader.idle();
  const refreshed = await refreshSelected(context, roomId, readObject(payload, 'data'));
  return [...refreshed, [Events.InteractionCreate, createInteraction(client, payload)]];
};

async function refreshSelected(context: Parameters<EventHandler>[0], roomId: string, data: Payload): Promise<Emission[]> {
  const room = context.client.rooms.cache.get(roomId);
  if (!room) return [];
  const roles = selectedIds(data, 'roles', ComponentType.RoleSelect);
  const lanes = selectedIds(data, 'channels', ComponentType.LaneSelect);
  const refreshes = [
    ...(roles.some((id) => !room.roles.cache.has(id)) ? [onRoleChange(context, { roomId })] : []),
    ...(lanes.some((id) => !room.lanes.cache.has(id)) ? [onLaneChange(context, { roomId })] : []),
  ];
  const results = await Promise.allSettled(refreshes);
  return results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
}

function selectedIds(data: Payload, key: 'roles' | 'channels', componentType: number): string[] {
  const resolved = isPayload(data.resolved) && isPayload(data.resolved[key]) ? Object.entries(data.resolved[key]) : [];
  const ids = resolved.filter(([, item]) => !(isPayload(item) && THREAD_TYPES.includes(item.type as number))).map(([id]) => id);
  return data.component_type === componentType && Array.isArray(data.values) ? [...ids, ...data.values.map(String)] : ids;
}

export const interactionHandlers: EventHandlers = { INTERACTION_CREATE: onInteraction };
