import type { Client } from '../client/Client.js';
import { AuditLogManager } from '../managers/AuditLogManager.js';
import { AutoModManager } from '../managers/AutoModManager.js';
import { BanManager } from '../managers/BanManager.js';
import { EmojiManager } from '../managers/EmojiManager.js';
import { ScheduledEventManager } from '../managers/ScheduledEventManager.js';
import { SoundboardManager } from '../managers/SoundboardManager.js';
import { StageInstanceManager } from '../managers/StageInstanceManager.js';
import { StickerManager } from '../managers/StickerManager.js';
import { VoiceManager } from '../managers/VoiceManager.js';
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
  readonly soundboard = new SoundboardManager(this);
  readonly autoMod = new AutoModManager(this);
  readonly auditLogs = new AuditLogManager(this);
  readonly stageInstances = new StageInstanceManager(this);
  readonly voice = new VoiceManager(this);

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

  async pruneCount(days = 7, includeRoles?: string[]): Promise<number> {
    const params = new URLSearchParams({ days: String(days) });
    if (includeRoles?.length) params.set('include_roles', includeRoles.join(','));
    const data = await this.client.rest.get(`api/v10/guilds/${encodeURIComponent(this.id)}/prune?${params.toString()}`);
    return isPayload(data) && typeof data.pruned === 'number' ? data.pruned : 0;
  }

  async prune(options: { days?: number; computePruneCount?: boolean; includeRoles?: string[] } = {}): Promise<number | null> {
    const data = await this.client.rest.post(`api/v10/guilds/${encodeURIComponent(this.id)}/prune`, {
      ...(options.days === undefined ? {} : { days: options.days }),
      ...(options.computePruneCount === undefined ? {} : { compute_prune_count: options.computePruneCount }),
      ...(options.includeRoles === undefined ? {} : { include_roles: options.includeRoles }),
    });
    return isPayload(data) && typeof data.pruned === 'number' ? data.pruned : null;
  }

  async fetchPollAnswerVoters(laneId: string, messageId: string, answerId: number): Promise<Payload[]> {
    const data = await this.client.rest.get(
      `api/v10/channels/${encodeURIComponent(laneId)}/polls/${encodeURIComponent(messageId)}/answers/${answerId}`,
    );
    return isPayload(data) && Array.isArray(data.users) ? (data.users as Payload[]) : [];
  }

  async expirePoll(laneId: string, messageId: string): Promise<Payload> {
    const data = await this.client.rest.post(
      `api/v10/channels/${encodeURIComponent(laneId)}/polls/${encodeURIComponent(messageId)}/expire`,
    );
    return isPayload(data) ? data : {};
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }
}
