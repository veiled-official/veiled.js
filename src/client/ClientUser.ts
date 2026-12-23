import { User } from '../structures/User.js';
import { presenceBody, type ActivityOptions, type ClientPresence, type PresenceData, type PresenceStatus } from './presence.js';

export class ClientUser extends User {
  override readonly bot = true;

  setPresence(data: PresenceData): Promise<ClientPresence> {
    return this.client.rest.patch<ClientPresence>('bots/@me/presence', presenceBody(data));
  }

  setStatus(status: PresenceStatus): Promise<ClientPresence> {
    return this.setPresence({ status });
  }

  setActivity(activity?: string | ActivityOptions, options: Omit<ActivityOptions, 'name'> = {}): Promise<ClientPresence> {
    const next = typeof activity === 'string' ? { ...options, name: activity } : activity;
    return this.setPresence({ activities: next ? [next] : [] });
  }
}
