import type { Room } from '../structures/Room.js';
import { isPayload, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';

export type VoiceRegionData = {
  id: string;
  name: string;
  optimal: boolean;
  deprecated: boolean;
  custom: boolean;
};

export type VoiceStateData = Payload & {
  guild_id?: string;
  channel_id: string | null;
  user_id: string;
  session_id: string;
  deaf: boolean;
  mute: boolean;
  self_deaf: boolean;
  self_mute: boolean;
  suppress: boolean;
};

export class VoiceManager {
  readonly #room: Room;

  constructor(room: Room) {
    this.#room = room;
  }

  async fetchRegions(): Promise<VoiceRegionData[]> {
    const data = await this.#room.client.rest.get(`api/v10/guilds/${encodeURIComponent(this.#room.id)}/regions`);
    if (!Array.isArray(data) || !data.every(isPayload)) {
      throw new VeiledError('MalformedResponse', 'Veiled did not return a voice region list.');
    }
    return data as unknown as VoiceRegionData[];
  }

  async fetchState(userId: string): Promise<VoiceStateData> {
    const data = await this.#room.client.rest.get(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/voice-states/${encodeURIComponent(userId)}`,
    );
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return a voice state.');
    return data as VoiceStateData;
  }

  async updateOwnState(options: { channelId: string; suppress?: boolean; requestToSpeakTimestamp?: string | null }): Promise<void> {
    await this.#room.client.rest.patch(`api/v10/guilds/${encodeURIComponent(this.#room.id)}/voice-states/@me`, {
      channel_id: options.channelId,
      ...(options.suppress === undefined ? {} : { suppress: options.suppress }),
      ...(options.requestToSpeakTimestamp === undefined
        ? {}
        : { request_to_speak_timestamp: options.requestToSpeakTimestamp }),
    });
  }

  async updateMemberState(userId: string, options: { channelId: string; suppress?: boolean }): Promise<void> {
    await this.#room.client.rest.patch(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/voice-states/${encodeURIComponent(userId)}`,
      {
        channel_id: options.channelId,
        ...(options.suppress === undefined ? {} : { suppress: options.suppress }),
      },
    );
  }
}
