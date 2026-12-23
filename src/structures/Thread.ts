import { ThreadMemberManager } from '../managers/ThreadMemberManager.js';
import { ThreadMessageManager } from '../managers/ThreadMessageManager.js';
import type { ThreadEditOptions } from '../managers/ThreadManager.js';
import { optionalNumber, optionalString, readTimestamp, type Payload } from '../util/payload.js';
import type { Lane } from './Lane.js';
import type { Message } from './Message.js';
import type { Room } from './Room.js';
import { TextSurface } from './TextSurface.js';

export class Thread extends TextSurface {
  readonly parent: Lane;
  readonly messages: ThreadMessageManager;
  readonly members: ThreadMemberManager;
  name = '';
  ownerId: string | null = null;
  starterMessageId: string | null = null;
  private = false;
  archived = false;
  locked = false;
  pinned = false;
  autoArchiveDuration: number | null = null;
  messageCount: number | null = null;
  memberCount: number | null = null;
  createdTimestamp: number | null = null;

  constructor(parent: Lane, data: Payload) {
    super(parent.client, data);
    this.parent = parent;
    this.messages = new ThreadMessageManager(parent.client, parent.id, parent.room.id, this.id);
    this.members = new ThreadMemberManager(this);
    this.patch(data);
  }

  patch(data: Payload): void {
    this.name = optionalString(data, 'name') ?? this.name;
    this.ownerId = optionalString(data, 'ownerId') ?? this.ownerId;
    this.starterMessageId = optionalString(data, 'starterMessageId') ?? this.starterMessageId;
    if (typeof data.isPrivate === 'boolean') this.private = data.isPrivate;
    if (typeof data.isArchived === 'boolean') this.archived = data.isArchived;
    if (typeof data.isLocked === 'boolean') this.locked = data.isLocked;
    if (typeof data.isPinned === 'boolean') this.pinned = data.isPinned;
    const seconds = optionalNumber(data, 'autoArchiveDuration');
    if (seconds !== null) this.autoArchiveDuration = seconds / 60;
    this.messageCount = optionalNumber(data, 'messageCount') ?? this.messageCount;
    this.memberCount = optionalNumber(data, 'memberCount') ?? this.memberCount;
    if (typeof data.createdAt === 'string') this.createdTimestamp = readTimestamp(data, 'createdAt');
  }

  get parentId(): string {
    return this.parent.id;
  }

  get room(): Room {
    return this.parent.room;
  }

  get createdAt(): Date | null {
    return this.createdTimestamp === null ? null : new Date(this.createdTimestamp);
  }

  fetch(): Promise<Thread> {
    return this.parent.threads.fetch(this.id);
  }

  async fetchStarterMessage(): Promise<Message> {
    const id = this.starterMessageId ?? (await this.fetch()).starterMessageId;
    return this.parent.messages.fetch(String(id));
  }

  edit(options: ThreadEditOptions): Promise<Thread> {
    return this.parent.threads.edit(this, options);
  }

  setName(name: string): Promise<Thread> {
    return this.edit({ name });
  }

  setArchived(archived = true): Promise<Thread> {
    return this.edit({ archived });
  }

  setLocked(locked = true): Promise<Thread> {
    return this.edit({ locked });
  }

  setAutoArchiveDuration(autoArchiveDuration: number): Promise<Thread> {
    return this.edit({ autoArchiveDuration });
  }

  pin(): Promise<Thread> {
    return this.parent.threads.setPinned(this, true);
  }

  unpin(): Promise<Thread> {
    return this.parent.threads.setPinned(this, false);
  }

  publish(): Promise<Thread> {
    return this.parent.threads.publish(this);
  }

  async delete(): Promise<this> {
    await this.parent.threads.delete(this);
    return this;
  }

  async join(): Promise<this> {
    await this.members.add('@me');
    return this;
  }

  async leave(): Promise<this> {
    await this.members.remove('@me');
    return this;
  }
}
