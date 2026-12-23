import type { OverwriteType, PermissionOverwriteOptions } from '../rest/overwriteBody.js';
import { readString, type Payload } from '../util/payload.js';
import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';
import type { Lane } from './Lane.js';
import { Structure } from './Structure.js';

export class PermissionOverwrite extends Structure {
  declare readonly lane: Lane;
  type!: OverwriteType;
  allow!: PermissionsBitField;
  deny!: PermissionsBitField;

  constructor(lane: Lane, data: Payload) {
    super(lane.client, { id: readString(data, 'targetId') });
    Object.defineProperty(this, 'lane', { value: lane });
    this.patch(data);
  }

  patch(data: Payload): void {
    this.type = readString(data, 'targetType') as OverwriteType;
    this.allow = new PermissionsBitField(readString(data, 'allow') as PermissionResolvable);
    this.deny = new PermissionsBitField(readString(data, 'deny') as PermissionResolvable);
  }

  edit(options: PermissionOverwriteOptions): Promise<PermissionOverwrite> {
    return this.lane.permissionOverwrites.edit(this.id, options, { type: this.type });
  }

  delete(): Promise<void> {
    return this.lane.permissionOverwrites.delete(this.id, { type: this.type });
  }
}
