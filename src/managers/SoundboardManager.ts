import type { Room } from '../structures/Room.js';
import { isPayload, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';

export type SoundboardSoundData = {
  sound_id: string;
  guild_id?: string;
  name: string;
  volume: number;
  emoji_id: string | null;
  emoji_name: string | null;
  available: boolean;
  user?: Payload;
};

export type CreateSoundboardSoundOptions = {
  name: string;
  sound: string;
  volume?: number | null;
  emojiId?: string | null;
  emojiName?: string | null;
};

export type EditSoundboardSoundOptions = {
  name?: string;
  volume?: number | null;
  emojiId?: string | null;
  emojiName?: string | null;
};

export class SoundboardManager {
  readonly #room: Room;

  constructor(room: Room) {
    this.#room = room;
  }

  async fetch(): Promise<SoundboardSoundData[]> {
    const data = await this.#room.client.rest.get(`api/v10/guilds/${encodeURIComponent(this.#room.id)}/soundboard-sounds`);
    if (!isPayload(data) || !Array.isArray(data.items)) {
      throw new VeiledError('MalformedResponse', 'Veiled did not return a soundboard sound list.');
    }
    return data.items as SoundboardSoundData[];
  }

  async fetchOne(soundId: string): Promise<SoundboardSoundData> {
    const data = await this.#room.client.rest.get(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/soundboard-sounds/${encodeURIComponent(soundId)}`,
    );
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return a soundboard sound.');
    return data as unknown as SoundboardSoundData;
  }

  async create(options: CreateSoundboardSoundOptions): Promise<SoundboardSoundData> {
    const data = await this.#room.client.rest.post(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/soundboard-sounds`,
      {
        name: options.name,
        sound: options.sound,
        ...(options.volume === undefined ? {} : { volume: options.volume }),
        ...(options.emojiId === undefined ? {} : { emoji_id: options.emojiId }),
        ...(options.emojiName === undefined ? {} : { emoji_name: options.emojiName }),
      },
    );
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return the created soundboard sound.');
    return data as unknown as SoundboardSoundData;
  }

  async edit(soundId: string, options: EditSoundboardSoundOptions): Promise<SoundboardSoundData> {
    const data = await this.#room.client.rest.patch(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/soundboard-sounds/${encodeURIComponent(soundId)}`,
      {
        ...(options.name === undefined ? {} : { name: options.name }),
        ...(options.volume === undefined ? {} : { volume: options.volume }),
        ...(options.emojiId === undefined ? {} : { emoji_id: options.emojiId }),
        ...(options.emojiName === undefined ? {} : { emoji_name: options.emojiName }),
      },
    );
    if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled did not return the updated soundboard sound.');
    return data as unknown as SoundboardSoundData;
  }

  async delete(soundId: string): Promise<void> {
    await this.#room.client.rest.delete(
      `api/v10/guilds/${encodeURIComponent(this.#room.id)}/soundboard-sounds/${encodeURIComponent(soundId)}`,
    );
  }

  async send(laneId: string, soundId: string, sourceGuildId?: string): Promise<void> {
    await this.#room.client.rest.post(`api/v10/channels/${encodeURIComponent(laneId)}/send-soundboard-sound`, {
      sound_id: soundId,
      ...(sourceGuildId ? { source_guild_id: sourceGuildId } : {}),
    });
  }
}
