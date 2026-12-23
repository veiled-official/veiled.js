import type { Collection } from '../util/Collection.js';
import type { ColorResolvable } from '../util/color.js';
import { optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';
import type { Member } from './Member.js';
import type { RoleEditOptions } from './roleBody.js';
import type { Room } from './Room.js';
import { Structure } from './Structure.js';

export class Role extends Structure {
  readonly room: Room;
  name!: string;
  color!: number;
  position!: number;
  permissions!: PermissionsBitField;
  everyone!: boolean;
  managed!: boolean;
  mentionable!: boolean;
  hoist!: boolean;
  icon!: string | null;
  createdTimestamp!: number;

  constructor(room: Room, data: Payload) {
    super(room.client, data);
    this.room = room;
    this.patch(data);
  }

  patch(data: Payload): void {
    this.name = readString(data, 'name');
    this.color = optionalNumber(data, 'color') ?? 0;
    this.position = optionalNumber(data, 'position') ?? 0;
    this.permissions = new PermissionsBitField(readString(data, 'permissions') as PermissionResolvable);
    this.everyone = data.isEveryone === true;
    this.managed = data.isManaged === true;
    this.mentionable = data.isMentionable === true;
    this.hoist = data.hoist === true;
    this.icon = optionalString(data, 'icon');
    this.createdTimestamp = readTimestamp(data, 'createdAt');
  }

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }

  get members(): Collection<string, Member> {
    return this.room.members.cache.filter((member) => this.everyone || member.roleIds.includes(this.id));
  }

  edit(options: RoleEditOptions): Promise<Role> {
    return this.room.roles.edit(this, options);
  }

  setName(name: string): Promise<Role> {
    return this.edit({ name });
  }

  setColor(color: ColorResolvable): Promise<Role> {
    return this.edit({ color });
  }

  setPermissions(permissions: PermissionResolvable): Promise<Role> {
    return this.edit({ permissions });
  }

  setHoist(hoist = true): Promise<Role> {
    return this.edit({ hoist });
  }

  setMentionable(mentionable = true): Promise<Role> {
    return this.edit({ mentionable });
  }

  setPosition(position: number): Promise<Role> {
    return this.edit({ position });
  }

  async delete(): Promise<this> {
    await this.room.roles.delete(this);
    return this;
  }

  override toString(): string {
    return this.everyone ? '@everyone' : `<@&${this.id}>`;
  }
}
