import type { FetchSubscribersOptions, ScheduledEventEditOptions, ScheduledEventSubscriber } from '../managers/ScheduledEventManager.js';
import type { Collection } from '../util/Collection.js';
import { optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import type { Lane } from './Lane.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';

export const ScheduledEventEntityType = Object.freeze({ Stage: 'STAGE', Voice: 'VOICE', External: 'EXTERNAL' });

export type ScheduledEventEntityType = (typeof ScheduledEventEntityType)[keyof typeof ScheduledEventEntityType];

export class ScheduledEvent extends Structure {
  readonly room: Room;
  laneId!: string;
  creatorId!: string;
  name!: string;
  description!: string | null;
  entityType!: ScheduledEventEntityType;
  entityMetadata!: { location: string | null };
  scheduledStartTimestamp!: number;
  scheduledEndTimestamp!: number | null;
  timezone!: string;
  status!: string;
  userCount!: number | null;
  seriesId!: string | null;

  constructor(room: Room, data: Payload) {
    super(room.client, data);
    this.room = room;
    this.patch(data);
  }

  patch(data: Payload): void {
    this.laneId = readString(data, 'laneId');
    this.creatorId = readString(data, 'creatorId');
    this.name = readString(data, 'name');
    this.description = optionalString(data, 'description');
    this.entityType = readString(data, 'locationType') as ScheduledEventEntityType;
    this.entityMetadata = { location: optionalString(data, 'externalLocation') };
    this.scheduledStartTimestamp = readTimestamp(data, 'scheduledStartAt');
    this.scheduledEndTimestamp = typeof data.scheduledEndAt === 'string' ? readTimestamp(data, 'scheduledEndAt') : null;
    this.timezone = readString(data, 'timezone');
    this.status = readString(data, 'status');
    this.userCount = optionalNumber(data, 'rsvpCount') ?? this.userCount ?? null;
    this.seriesId = optionalString(data, 'seriesId');
  }

  get lane(): Lane | null {
    return this.client.lanes.cache.get(this.laneId) ?? null;
  }

  get scheduledStartAt(): Date {
    return new Date(this.scheduledStartTimestamp);
  }

  get scheduledEndAt(): Date | null {
    return this.scheduledEndTimestamp === null ? null : new Date(this.scheduledEndTimestamp);
  }

  edit(options: ScheduledEventEditOptions): Promise<ScheduledEvent> {
    return this.room.scheduledEvents.edit(this, options);
  }

  setName(name: string): Promise<ScheduledEvent> {
    return this.edit({ name });
  }

  fetchSubscribers(options?: FetchSubscribersOptions): Promise<Collection<string, ScheduledEventSubscriber>> {
    return this.room.scheduledEvents.fetchSubscribers(this, options);
  }

  async delete(): Promise<this> {
    await this.room.scheduledEvents.delete(this);
    return this;
  }

  override toString(): string {
    return this.name;
  }
}
