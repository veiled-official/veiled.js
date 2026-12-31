import type { Room } from '../structures/Room.js';
import { isPayload, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';

export type FetchAuditLogsOptions = {
  userId?: string;
  actionType?: number;
  before?: string;
  limit?: number;
};

export class AuditLogManager {
  readonly #room: Room;

  constructor(room: Room) {
    this.#room = room;
  }

  async fetch(options: FetchAuditLogsOptions = {}): Promise<Payload> {
    const params = new URLSearchParams();
    if (options.userId) params.set('user_id', options.userId);
    if (options.actionType !== undefined) params.set('action_type', String(options.actionType));
    if (options.before) params.set('before', options.before);
    if (options.limit !== undefined) params.set('limit', String(options.limit));
    const query = params.size ? `?${params.toString()}` : '';
    const data = await this.#room.client.rest.get(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/audit-logs${query}`,
    );
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return an audit log payload.');
    return data;
  }
}
