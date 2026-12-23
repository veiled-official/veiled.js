import type { Client } from '../client/Client.js';
import { scheduledEventBody, type ScheduledEventCreateOptions, type ScheduledEventEditOptions } from '../rest/scheduledEventBody.js';
import type { Member } from '../structures/Member.js';
import { readMemberData } from '../structures/memberData.js';
import type { Room } from '../structures/Room.js';
import { ScheduledEvent } from '../structures/ScheduledEvent.js';
import { User } from '../structures/User.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { isPayload, readObject, readObjects } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { toQuery } from '../util/url.js';
import { toUserData } from '../interactions/interactionPayload.js';
import { applyChange } from './applyChange.js';
import { CacheManager } from './CacheManager.js';

export type { ScheduledEventCreateOptions, ScheduledEventEditOptions };
export type FetchScheduledEventsOptions = { limit?: number; after?: string; before?: string; includeCancelled?: boolean };
export type FetchSubscribersOptions = { limit?: number; after?: string; before?: string; withMember?: boolean };
export type ScheduledEventSubscriber = { user: User; member: Member | null };

export class ScheduledEventManager extends CacheManager<ScheduledEvent> {
  declare readonly client: Client;
  readonly #room: Room;

  constructor(room: Room) {
    super();
    Object.defineProperty(this, 'client', { value: room.client });
    this.#room = room;
  }

  add(data: Parameters<ScheduledEvent['patch']>[0]): ScheduledEvent {
    const event = new ScheduledEvent(this.#room, data);
    const cached = this.cache.get(event.id);
    if (cached) {
      cached.patch(data);
      return cached;
    }
    this.cache.set(event.id, event);
    return event;
  }

  fetch(event: string): Promise<ScheduledEvent>;
  fetch(options?: FetchScheduledEventsOptions): Promise<Collection<string, ScheduledEvent>>;
  async fetch(target: string | FetchScheduledEventsOptions = {}): Promise<ScheduledEvent | Collection<string, ScheduledEvent>> {
    if (typeof target === 'string') return this.add(readObject(await this.client.rest.get(eventPath(target)), 'event'));
    assertSupported(target, ['limit', 'after', 'before', 'includeCancelled'], 'scheduled event fetch');
    const { limit, after, before, includeCancelled } = target;
    const query = toQuery({ limit, after, before, includeCancelled: includeCancelled === undefined ? undefined : String(includeCancelled) });
    const events = readObjects(await this.client.rest.get(`${this.#roomPath()}${query}`), 'events').map((data) => (data.status === 'CANCELLED' ? new ScheduledEvent(this.#room, data) : this.add(data)));
    return new Collection(events.map((event) => [event.id, event]));
  }

  async create(options: ScheduledEventCreateOptions): Promise<ScheduledEvent> {
    const response = await this.client.rest.post(this.#roomPath(), scheduledEventBody(options));
    const event = new ScheduledEvent(this.#room, readObject(response, 'event'));
    if (!this.client.intents.has(GatewayIntentBits.ScheduledEvents)) this.cache.set(event.id, event);
    return event;
  }

  async edit(event: IdResolvable, options: ScheduledEventEditOptions): Promise<ScheduledEvent> {
    const id = resolveId(event);
    const data = readObject(await this.client.rest.patch(eventPath(id), scheduledEventBody(options)), 'event');
    const cached = this.cache.get(id);
    return cached ? applyChange(this.client, GatewayIntentBits.ScheduledEvents, cached, data) : new ScheduledEvent(this.#room, data);
  }

  async delete(event: IdResolvable): Promise<void> {
    const id = resolveId(event);
    await this.client.rest.delete(eventPath(id));
    if (!this.client.intents.has(GatewayIntentBits.ScheduledEvents)) this.cache.delete(id);
  }

  async fetchSubscribers(event: IdResolvable, options: FetchSubscribersOptions = {}): Promise<Collection<string, ScheduledEventSubscriber>> {
    assertSupported(options, ['limit', 'after', 'before', 'withMember'], 'subscriber fetch');
    const { limit, after, before, withMember } = options;
    const query = toQuery({ limit, after, before, with_member: withMember === undefined ? undefined : String(withMember) });
    const data = await this.client.rest.get(`${eventPath(resolveId(event))}/users${query}`);
    return new Collection(readObjects(data, 'users').map((entry) => {
      const user = new User(this.client, toUserData(readObject(entry, 'user')));
      const member = isPayload(entry.member) ? this.#room.members.add(user, readMemberData(entry.member)) : null;
      return [user.id, { user, member }];
    }));
  }

  #roomPath(): string {
    return `rooms/${encodeURIComponent(this.#room.id)}/events`;
  }
}

function eventPath(id: string): string {
  return `events/${encodeURIComponent(id)}`;
}
