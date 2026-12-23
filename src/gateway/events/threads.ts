import { Events } from '../../client/Events.js';
import type { Lane } from '../../structures/Lane.js';
import { Thread } from '../../structures/Thread.js';
import { readString, type Payload } from '../../util/payload.js';
import type { Emission, EventHandler, EventHandlers, HandlerContext } from './handler.js';

async function withLane(context: HandlerContext, payload: Payload, handle: (lane: Lane, data: Payload & { id: string }) => Emission[]): Promise<Emission[]> {
  const laneId = readString(payload, 'laneId');
  const id = readString(payload, 'threadId');
  if (!context.client.lanes.cache.has(laneId)) await context.loader.idle();
  const lane = context.client.lanes.cache.get(laneId);
  return lane ? handle(lane, { ...payload, id }) : [];
}

const onThreadCreate: EventHandler = (context, payload) =>
  withLane(context, payload, (lane, data) => {
    const thread = lane.threads.add(data);
    return lane.threads.announce(thread.id) ? [[Events.ThreadCreate, thread]] : [];
  });

const onThreadUpdate: EventHandler = (context, payload) =>
  withLane(context, payload, (lane, data) => {
    const previous = lane.threads.cache.get(data.id)?.clone() ?? null;
    return [[Events.ThreadUpdate, previous, lane.threads.add(data)]];
  });

const onThreadDelete: EventHandler = (context, payload) =>
  withLane(context, payload, (lane, data) => {
    const thread = lane.threads.cache.get(data.id) ?? new Thread(lane, data);
    lane.threads.forget(data.id);
    return [[Events.ThreadDelete, thread]];
  });

function onThreadMember(joined: boolean): EventHandler {
  return (context, payload) =>
    withLane(context, payload, (lane, data) => {
      if (isDelayedCopy(payload)) return [];
      const thread = lane.threads.add(data);
      const member = thread.members.announce(readString(payload, 'userId'), joined);
      if (!member) return [];
      return [[joined ? Events.ThreadMemberAdd : Events.ThreadMemberRemove, member, thread]];
    });
}

function isDelayedCopy({ isPrivate, gateway_event_id: eventId, gateway_event_replayed: replayed }: Payload): boolean {
  return isPrivate === false && typeof eventId === 'string' && replayed !== true;
}

export const threadHandlers: EventHandlers = {
  THREAD_CREATE: onThreadCreate,
  THREAD_UPDATE: onThreadUpdate,
  THREAD_DELETE: onThreadDelete,
  THREAD_MEMBER_ADD: onThreadMember(true),
  THREAD_MEMBER_REMOVE: onThreadMember(false),
};
