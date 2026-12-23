import { Events } from '../../client/Events.js';
import { readString } from '../../util/payload.js';
import type { EventHandler, EventHandlers } from './handler.js';

const onRoomAdd: EventHandler = async ({ loader }, payload) => {
  const room = await loader.addRoom(readString(payload, 'roomId'));
  return room ? [[Events.RoomCreate, room]] : [];
};

const onRoomUpdate: EventHandler = async ({ loader }, payload) => {
  const change = await loader.refreshRoom(readString(payload, 'roomId'));
  return change ? [[Events.RoomUpdate, ...change]] : [];
};

const onRoomRemove: EventHandler = async ({ loader }, payload) => {
  const room = await loader.removeRoom(readString(payload, 'roomId'));
  return room ? [[Events.RoomDelete, room]] : [];
};

export const roomHandlers: EventHandlers = {
  BOT_ROOM_ADD: onRoomAdd,
  BOT_ROOM_REMOVE: onRoomRemove,
  ROOM_UPDATE: onRoomUpdate,
  ROOM_DELETE: onRoomRemove,
};
