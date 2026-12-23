import type { Client } from '../client/Client.js';
import type { BanOptions } from '../managers/BanManager.js';
import type { MemberEditOptions, MemberManager } from '../managers/MemberManager.js';
import { MemberRoleManager } from '../managers/MemberRoleManager.js';
import type { MessageCreateOptions } from '../rest/messageBody.js';
import { PermissionFlagsBits, PermissionsBitField } from '../util/PermissionsBitField.js';
import { VeiledError } from '../util/VeiledError.js';
import type { MemberData } from './memberData.js';
import type { Message } from './Message.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';
import type { User } from './User.js';

export class Member extends Structure {
  readonly partial = false;
  readonly roomId: string;
  user: User;
  nickname: string | null = null;
  avatar: string | null = null;
  roleIds: string[] = [];
  joinedTimestamp: number | null = null;
  communicationDisabledUntilTimestamp: number | null = null;

  constructor(client: Client, roomId: string, user: User, data: MemberData) {
    super(client, { id: user.id });
    this.user = user;
    this.roomId = roomId;
    this.patch(data);
  }

  patch(data: MemberData & { user?: User }): void {
    Object.assign(this, data);
  }

  get room(): Room | null {
    return this.client.rooms.cache.get(this.roomId) ?? null;
  }

  get displayName(): string {
    return this.nickname ?? this.user.displayName ?? this.user.username;
  }

  get joinedAt(): Date | null {
    return this.joinedTimestamp === null ? null : new Date(this.joinedTimestamp);
  }

  get communicationDisabledUntil(): Date | null {
    return this.communicationDisabledUntilTimestamp === null ? null : new Date(this.communicationDisabledUntilTimestamp);
  }

  get roles(): MemberRoleManager {
    return new MemberRoleManager(this);
  }

  get permissions(): PermissionsBitField {
    if (this.id === this.requireRoom().ownerId) return new PermissionsBitField(Object.values(PermissionFlagsBits));
    return new PermissionsBitField(this.roles.cache.map((role) => role.permissions.bitfield));
  }

  get manageable(): boolean {
    const room = this.requireRoom();
    if (this.id === room.ownerId || this.id === this.client.user?.id) return false;
    const { me } = room.members;
    if (!me) throw new VeiledError('MemberNotCached', 'Call room.members.fetchMe() first.');
    return me.id === room.ownerId || (me.roles.highest?.position ?? 0) > (this.roles.highest?.position ?? 0);
  }

  get kickable(): boolean {
    return this.manageable && this.requireRoom().members.me!.permissions.has('KickMembers');
  }

  get bannable(): boolean {
    return this.manageable && this.requireRoom().members.me!.permissions.has('BanMembers');
  }

  fetch(): Promise<Member> {
    return this.manager.fetch(this.id);
  }

  edit(options: MemberEditOptions): Promise<Member> {
    return this.manager.edit(this.id, options);
  }

  setNickname(nick: string | null, reason?: string): Promise<Member> {
    return this.manager.edit(this.id, reason === undefined ? { nick } : { nick, reason });
  }

  timeout(duration: number | null, reason?: string): Promise<Member> {
    return this.manager.timeout(this.id, duration, reason);
  }

  async kick(reason?: string): Promise<this> {
    await this.manager.kick(this.id, reason);
    return this;
  }

  async ban(options?: BanOptions): Promise<this> {
    await this.manager.ban(this.id, options);
    return this;
  }

  send(options: string | MessageCreateOptions): Promise<Message> {
    return this.user.send(options);
  }

  override toString(): string {
    return `<@${this.id}>`;
  }

  private get manager(): MemberManager {
    return this.requireRoom().members;
  }

  private requireRoom(): Room {
    const { room } = this;
    if (!room) throw new VeiledError('RoomNotCached', `The room ${this.roomId} is not cached.`);
    return room;
  }
}
