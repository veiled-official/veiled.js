import type { Room } from '../structures/Room.js';
import { isPayload, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';

export type StageInstanceData = Payload & {
  id: string;
  guild_id: string;
  channel_id: string;
  topic: string;
  privacy_level: number;
};

export class StageInstanceManager {
  readonly #room: Room;

  constructor(room: Room) {
    this.#room = room;
  }

  async fetch(laneId: string): Promise<StageInstanceData> {
    const data = await this.#room.client.rest.get(`api/v10/stage-instances/${encodeURIComponent(laneId)}`);
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return a stage instance.');
    return data as StageInstanceData;
  }

  async create(options: { channelId: string; topic: string; privacyLevel?: number }): Promise<StageInstanceData> {
    const data = await this.#room.client.rest.post('api/v10/stage-instances', {
      channel_id: options.channelId,
      topic: options.topic,
      ...(options.privacyLevel === undefined ? {} : { privacy_level: options.privacyLevel }),
    });
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return the created stage instance.');
    return data as StageInstanceData;
  }

  async edit(laneId: string, options: { topic?: string; privacyLevel?: number }): Promise<StageInstanceData> {
    const data = await this.#room.client.rest.patch(`api/v10/stage-instances/${encodeURIComponent(laneId)}`, {
      ...(options.topic === undefined ? {} : { topic: options.topic }),
      ...(options.privacyLevel === undefined ? {} : { privacy_level: options.privacyLevel }),
    });
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return the updated stage instance.');
    return data as StageInstanceData;
  }

  async delete(laneId: string): Promise<void> {
    await this.#room.client.rest.delete(`api/v10/stage-instances/${encodeURIComponent(laneId)}`);
  }
}
