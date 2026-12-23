import { CacheManager } from '../managers/CacheManager.js';
import { isPayload, optionalNumber, optionalString, readString, readTimestamp, type Payload } from '../util/payload.js';
import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';
import type { Lane } from './Lane.js';
import type { Role } from './Role.js';

export class Room {
  readonly id: string;
  readonly name: string;
  readonly icon: string | null;
  readonly banner: string | null;
  readonly ownerId: string;
  readonly memberCount: number | null;
  readonly installedPermissions: PermissionsBitField;
  readonly createdTimestamp: number;
  readonly lanes = new CacheManager<Lane>();
  readonly roles = new CacheManager<Role>();

  constructor(data: Payload) {
    this.id = readString(data, 'id');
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
