import type { Room } from '../structures/Room.js';
import { isPayload, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';

export type AutoModRuleData = Payload & {
  id: string;
  guild_id: string;
  name: string;
  event_type: number;
  trigger_type: number;
  enabled: boolean;
};

export class AutoModManager {
  readonly #room: Room;

  constructor(room: Room) {
    this.#room = room;
  }

  async fetch(): Promise<AutoModRuleData[]> {
    const data = await this.#room.client.rest.get(`api/v10/guilds/${encodeURIComponent(this.#room.id)}/auto-moderation/rules`);
    if (!Array.isArray(data) || !data.every(isPayload)) {
      throw new VeiledError('MalformedResponse', 'Veiled did not return an AutoMod rule list.');
    }
    return data as AutoModRuleData[];
  }

  async fetchOne(ruleId: string): Promise<AutoModRuleData> {
    const data = await this.#room.client.rest.get(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/auto-moderation/rules/${encodeURIComponent(ruleId)}`,
    );
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return an AutoMod rule.');
    return data as AutoModRuleData;
  }

  async create(rule: Payload): Promise<AutoModRuleData> {
    const data = await this.#room.client.rest.post(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/auto-moderation/rules`,
      rule,
    );
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return the created AutoMod rule.');
    return data as AutoModRuleData;
  }

  async edit(ruleId: string, patch: Payload): Promise<AutoModRuleData> {
    const data = await this.#room.client.rest.patch(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/auto-moderation/rules/${encodeURIComponent(ruleId)}`,
      patch,
    );
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return the updated AutoMod rule.');
    return data as AutoModRuleData;
  }

  async delete(ruleId: string): Promise<void> {
    await this.#room.client.rest.delete(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/auto-moderation/rules/${encodeURIComponent(ruleId)}`,
    );
  }
}
