import type { Client } from '../client/Client.js';
import { CacheManager } from '../managers/CacheManager.js';
import { isPayload, optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';
import type { Lane } from './Lane.js';
import type { Role } from './Role.js';
import { Structure } from './Structure.js';

export class Room extends Structure {
  name!: string;
  icon!: string | null;
  banner!: string | null;
  ownerId!: string;
  memberCount!: number | null;
  installedPermissions!: PermissionsBitField;
  createdTimestamp!: number;
  readonly lanes = new CacheManager<Lane>();
  readonly roles = new CacheManager<Role>();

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

  get createdAt(): Date {
    return new Date(this.createdTimestamp);
  }
}
