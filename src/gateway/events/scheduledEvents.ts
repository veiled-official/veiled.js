import { Events } from '../../client/Events.js';
import { ScheduledEvent } from '../../structures/ScheduledEvent.js';
import { PartialUser } from '../../structures/User.js';
import { isPayload, readString } from '../../util/payload.js';
import type { EventHandler, EventHandlers } from './handler.js';

const onScheduledEventUpdate: EventHandler = async ({ client, loader }, payload) => {
  const { after, before } = payload;
  const roomId = readString(payload, 'roomId');
  const action = readString(payload, 'action');
  if (!isPayload(after)) return [];
  await loader.idle();
  const room = client.rooms.cache.get(roomId);
  if (!room) return [];
  const events = room.scheduledEvents;
  if (action === 'CREATED') return [[Events.RoomScheduledEventCreate, events.add(after)]];
  if (action === 'UPDATED') {
    const previous = events.cache.get(readString(after, 'id'))?.clone() ?? (isPayload(before) ? new ScheduledEvent(room, before) : null);
    return [[Events.RoomScheduledEventUpdate, previous, events.add(after)]];
  }
  if (action === 'CANCELLED') {
    const event = events.add(after);
    events.cache.delete(event.id);
    return [[Events.RoomScheduledEventDelete, event]];
  }
  if (action !== 'RSVP_ADDED' && action !== 'RSVP_REMOVED') return [];
  const name = action === 'RSVP_ADDED' ? Events.RoomScheduledEventUserAdd : Events.RoomScheduledEventUserRemove;
  return [[name, events.add(after), new PartialUser(client, { id: readString(payload, 'userId') })]];
};

export const scheduledEventHandlers: EventHandlers = {
  SCHEDULED_EVENT_UPDATE: onScheduledEventUpdate,
};
