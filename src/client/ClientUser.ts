import { User } from '../structures/User.js';

export class ClientUser extends User {
  override readonly bot = true;
}
