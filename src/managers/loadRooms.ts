import type { REST } from '../rest/REST.js';
import { VeiledApiError } from '../rest/VeiledApiError.js';
import { Lane } from '../structures/Lane.js';
import { Role } from '../structures/Role.js';
import { Room } from '../structures/Room.js';
import { readObjects, type Payload } from '../util/payload.js';

const CONCURRENT_ROOMS = 10;

export async function loadRooms(rest: REST, signal: AbortSignal): Promise<Room[]> {
  const pending = readObjects(await rest.get('bots/@me/rooms', { signal }), 'rooms').entries();
  const loaded: [index: number, room: Room][] = [];
  const worker = async () => {
    for (const [index, data] of pending) {
      const room = await loadRoom(rest, data, signal);
      if (room) loaded.push([index, room]);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENT_ROOMS }, worker));
  return loaded.sort(([left], [right]) => left - right).map(([, room]) => room);
}

async function loadRoom(rest: REST, data: Payload, signal: AbortSignal): Promise<Room | null> {
  const room = new Room(data);
  const path = `rooms/${encodeURIComponent(room.id)}`;
  try {
    const [lanes, roles] = await Promise.all([rest.get(`${path}/lanes`, { signal }), rest.get(`${path}/roles`, { signal })]);
    room.lanes.replace(readObjects(lanes, 'lanes').map((lane) => new Lane(room, lane)));
    room.roles.replace(readObjects(roles, 'roles').map((role) => new Role(room, role)));
    return room;
  } catch (error) {
    if (error instanceof VeiledApiError && (error.status === 403 || error.status === 404)) return null;
    throw error;
  }
}
