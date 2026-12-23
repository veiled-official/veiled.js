import { optionalString, readString, type Payload } from '../util/payload.js';

export class ClientUser {
  readonly id: string;
  readonly username: string;
  readonly displayName: string | null;
  readonly avatar: string | null;
  readonly bot = true;

  constructor(data: Payload) {
    this.id = readString(data, 'id');
    this.username = readString(data, 'username');
    this.displayName = optionalString(data, 'displayName');
    this.avatar = optionalString(data, 'avatar');
  }
}
