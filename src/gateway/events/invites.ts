import { Events } from '../../client/Events.js';
import { Invite } from '../../structures/Invite.js';
import type { Room } from '../../structures/Room.js';
import { readString, type Payload } from '../../util/payload.js';
import type { Emission, EventHandler, EventHandlers, HandlerContext } from './handler.js';

async function withRoom(context: HandlerContext, payload: Payload, handle: (room: Room, code: string) => Emission[]): Promise<Emission[]> {
  const roomId = readString(payload, 'roomId');
  const code = readString(payload, 'code');
  if (!context.client.rooms.cache.has(roomId)) await context.loader.idle();
  const room = context.client.rooms.cache.get(roomId);
  return room ? handle(room, code) : [];
}

const onInviteCreate: EventHandler = (context, payload) =>
  withRoom(context, payload, (room) => [[Events.InviteCreate, room.invites.add(payload)]]);

const onInviteUpdate: EventHandler = (context, payload) =>
  withRoom(context, payload, (room, code) => {
    const previous = room.invites.cache.get(code)?.clone() ?? null;
    return [[Events.InviteUpdate, previous, room.invites.add(payload)]];
  });

const onInviteDelete: EventHandler = (context, payload) =>
  withRoom(context, payload, (room, code) => {
    const invite = room.invites.cache.get(code) ?? new Invite(context.client, payload);
    room.invites.cache.delete(code);
    return [[Events.InviteDelete, invite]];
  });

export const inviteHandlers: EventHandlers = {
  INVITE_CREATE: onInviteCreate,
  INVITE_UPDATE: onInviteUpdate,
  INVITE_DELETE: onInviteDelete,
};
