import { Events } from '../../client/Events.js';
import { optionalString, readString } from '../../util/payload.js';
import type { Emission, EventHandler, EventHandlers } from './handler.js';

export const onLaneChange: EventHandler = async ({ loader }, payload) => {
  const changes = await loader.refreshLanes(readString(payload, 'roomId'));
  if (!changes) return [];
  return [
    ...changes.created.map((lane): Emission => [Events.LaneCreate, lane]),
    ...changes.updated.map((change): Emission => [Events.LaneUpdate, ...change]),
    ...changes.deleted.map((lane): Emission => [Events.LaneDelete, lane]),
  ];
};

const onLaneUpdate: EventHandler = async (context, payload) => {
  const lane = context.client.lanes.cache.get(optionalString(payload, 'laneId') ?? optionalString(payload, 'id') ?? '');
  if (lane) {
    const children = lane.room.lanes.cache.filter((child) => child.parentId === lane.id);
    for (const changed of [lane, ...children.values()]) changed.permissionOverwrites.cache.clear();
  }
  return onLaneChange(context, payload);
};

export const laneHandlers: EventHandlers = {
  LANE_CREATE: onLaneChange,
  LANE_UPDATE: onLaneUpdate,
  LANE_DELETE: onLaneChange,
  LANE_REORDER: onLaneChange,
};
