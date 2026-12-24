import type { Client } from '../client/Client.js';
import { holderOf } from '../managers/holderOf.js';
import { MessageManager } from '../managers/MessageManager.js';
import type { BinaryResponse } from '../rest/response.js';
import { Attachment } from '../structures/Attachment.js';
import type { Lane } from '../structures/Lane.js';
import { Member } from '../structures/Member.js';
import { readMemberData } from '../structures/memberData.js';
import { Message } from '../structures/Message.js';
import type { Role } from '../structures/Role.js';
import { User } from '../structures/User.js';
import { Collection } from '../util/Collection.js';
import { isPayload, readObject, type Payload } from '../util/payload.js';
import { toUserData } from './interactionPayload.js';

export class CommandAttachment extends Attachment {
  download(): Promise<BinaryResponse> {
    const { pathname, search } = new URL(this.url);
    return this.client.rest.getBytes(`${pathname}${search}`);
  }
}

export class ResolvedData {
  readonly users: Collection<string, User>;
  readonly members: Collection<string, Member>;
  readonly roles: Collection<string, Role>;
  readonly lanes: Collection<string, Lane>;
  readonly attachments: Collection<string, CommandAttachment>;
  readonly messages: Collection<string, Message>;

  constructor(client: Client, roomId: string | null, data: Payload) {
    const resolved = isPayload(data.resolved) ? data.resolved : {};
    const values = Array.isArray(data.values) ? data.values.map(String) : [];
    const room = roomId === null ? undefined : client.rooms.cache.get(roomId);
    this.users = mapEntries(resolved.users, (user) => new User(client, toUserData(user)));
    this.members = new Collection();
    for (const [id, member] of entries(resolved.members)) {
      const user = this.users.get(id);
      if (!user || roomId === null) continue;
      const data = readMemberData(member);
      this.members.set(id, room?.members.add(user, data) ?? new Member(client, roomId, user, data));
    }
    this.roles = pick(room?.roles.cache, [...entries(resolved.roles).map(([id]) => id), ...values]);
    this.lanes = pick(room?.lanes.cache, [...entries(resolved.channels).map(([id]) => id), ...values]);
    this.attachments = mapEntries(resolved.attachments, (file) => new CommandAttachment(client, { ...file, mimeType: file.content_type }));
    this.messages = mapEntries(resolved.messages, (message) => readTargetMessage(client, roomId, message));
  }
}

function readTargetMessage(client: Client, roomId: string | null, message: Payload): Message {
  const laneId = String(message.channel_id);
  const messages = client.lanes.cache.get(laneId)?.messages ?? new MessageManager(client, laneId, roomId);
  const cached = holderOf(messages, String(message.id)).cache.get(String(message.id));
  if (cached) return cached;
  const author = toUserData(readObject(message, 'author'));
  return new Message(messages, { ...message, author, createdAt: message.timestamp });
}

function entries(source: unknown): [string, Payload][] {
  return isPayload(source) ? Object.entries(source).filter((entry): entry is [string, Payload] => isPayload(entry[1])) : [];
}

function mapEntries<T>(source: unknown, create: (data: Payload) => T): Collection<string, T> {
  return new Collection(entries(source).map(([id, data]) => [id, create(data)]));
}

function pick<T>(cache: Collection<string, T> | undefined, ids: string[]): Collection<string, T> {
  return cache?.filter((_item, id) => ids.includes(id)) ?? new Collection();
}
