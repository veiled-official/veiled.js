import { Events } from '../../client/Events.js';
import { readString } from '../../util/payload.js';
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

export const laneHandlers: EventHandlers = {
  LANE_CREATE: onLaneChange,
  LANE_UPDATE: onLaneChange,
  LANE_DELETE: onLaneChange,
  LANE_REORDER: onLaneChange,
};
