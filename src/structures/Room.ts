import type { Client } from '../client/Client.js';
import { BanManager } from '../managers/BanManager.js';
import { EmojiManager } from '../managers/EmojiManager.js';
import { ScheduledEventManager } from '../managers/ScheduledEventManager.js';
import { StickerManager } from '../managers/StickerManager.js';
import { InviteManager } from '../managers/InviteManager.js';
import { LaneManager } from '../managers/LaneManager.js';
import { MemberManager } from '../managers/MemberManager.js';
import { RoleManager } from '../managers/RoleManager.js';
import { isPayload, optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';
import { Structure } from './Structure.js';

export class Room extends Structure {
  name!: string;
  icon!: string | null;
  banner!: string | null;
  ownerId!: string;
  memberCount!: number | null;
  installedPermissions!: PermissionsBitField;
  createdTimestamp!: number;
  readonly lanes = new LaneManager(this);
  readonly invites = new InviteManager(this);
  readonly roles = new RoleManager(this);
  readonly members = new MemberManager(this);
  readonly bans = new BanManager(this);
  readonly emojis = new EmojiManager(this);
  readonly stickers = new StickerManager(this);
  readonly scheduledEvents = new ScheduledEventManager(this);

  constructor(client: Client, data: Payload) {
    super(client, data);
    this.patch(data);
  }

  patch(data: Payload): void {
    this.name = readString(data, 'name');
    this.icon = optionalString(data, 'icon');
    this.banner = optionalString(data, 'banner');
    this.ownerId = readString(data, 'ownerId');
    this.memberCount = isPayload(data._count) ? optionalNumber(data._count, 'RoomMember') : null;
    this.installedPermissions = new PermissionsBitField(readString(data, 'permissions') as PermissionResolvable);
    this.createdTimestamp = readTimestamp(data, 'createdAt');
  }

  async leave(): Promise<this> {
    await this.client.rest.delete(`bots/@me/rooms/${encodeURIComponent(this.id)}`);
    return this;
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }
}
