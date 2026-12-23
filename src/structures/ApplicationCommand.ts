import type { ApplicationCommandType, CommandOptionData } from '../builders/commandOptions.js';
import type { Client } from '../client/Client.js';
import { optionalNumber, optionalString, readString, type Payload } from '../util/payload.js';
import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';
import { Structure } from './Structure.js';

export class ApplicationCommand extends Structure {
  readonly roomId: string | null;
  readonly type: ApplicationCommandType;
  readonly name: string;
  readonly description: string;
  readonly options: CommandOptionData[];
  readonly defaultMemberPermissions: PermissionsBitField | null;
  readonly nsfw: boolean;

  constructor(client: Client, data: Payload) {
    super(client, data);
    const permissions = optionalString(data, 'default_member_permissions');
    this.roomId = optionalString(data, 'roomId');
    this.type = (optionalNumber(data, 'commandType') ?? 1) as ApplicationCommandType;
    this.name = readString(data, 'name');
    this.description = optionalString(data, 'description') ?? '';
    this.options = Array.isArray(data.options) ? (data.options as CommandOptionData[]) : [];
    this.defaultMemberPermissions = permissions === null ? null : new PermissionsBitField(permissions as PermissionResolvable);
    this.nsfw = data.nsfw === true;
  }

  async delete(): Promise<void> {
    await this.client.rest.delete(`bots/@me/commands/${encodeURIComponent(this.id)}`);
  }
}
