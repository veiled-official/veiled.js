import type { Client } from '../client/Client.js';
import { ForumTag } from '../structures/ForumTag.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { isPayload, readObjects, readString, type Payload } from '../util/payload.js';
import { resolveId } from '../util/resolveId.js';
import { VeiledError } from '../util/VeiledError.js';
import { CacheManager } from './CacheManager.js';

export type ForumTagOptions = { name: string; emoji?: string; moderated?: boolean };

export class ForumTagManager extends CacheManager<ForumTag> {
  declare readonly client: Client;
  readonly laneId: string;

  constructor(client: Client, laneId: string) {
    super();
    Object.defineProperty(this, 'client', { value: client });
    this.laneId = laneId;
  }

  async fetch(): Promise<Collection<string, ForumTag>> {
    const data: unknown = await this.client.rest.get(this.#path);
    const tags = readObjects({ tags: data }, 'tags').map((item) => this.#store(item));
    const listed = new Set(tags.map(({ id }) => id));
    for (const id of this.cache.keys()) if (!listed.has(id)) this.cache.delete(id);
    return new Collection(tags.map((tag) => [tag.id, tag]));
  }

  async create(options: ForumTagOptions): Promise<ForumTag> {
    assertSupported(options, ['name', 'emoji', 'moderated'], 'forum tag');
    return this.#store(readTag(await this.client.rest.post(this.#path, options)));
  }

  async edit(tag: string | { id: string }, options: Partial<ForumTagOptions>): Promise<ForumTag> {
    assertSupported(options, ['name', 'emoji', 'moderated'], 'forum tag');
    return this.#store(readTag(await this.client.rest.patch(tagPath(tag), options)));
  }

  async delete(tag: string | { id: string }): Promise<void> {
    await this.client.rest.delete(tagPath(tag));
    this.cache.delete(resolveId(tag));
  }

  #store(data: Payload): ForumTag {
    const cached = this.cache.get(readString(data, 'id'));
    if (cached) {
      cached.patch(data);
      return cached;
    }
    const tag = new ForumTag(this.client, data);
    this.cache.set(tag.id, tag);
    return tag;
  }

  get #path(): string {
    return `lanes/${encodeURIComponent(this.laneId)}/tags`;
  }
}

function tagPath(tag: string | { id: string }): string {
  return `tags/${encodeURIComponent(resolveId(tag))}`;
}

function readTag(data: unknown): Payload {
  if (!isPayload(data)) throw new VeiledError('MalformedResponse', 'Veiled returned a malformed forum tag.');
  return data;
}
