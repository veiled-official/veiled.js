import { stageFiles } from '../rest/stageFiles.js';
import type { FileInput } from '../rest/messageBody.js';
import type { Lane } from '../structures/Lane.js';
import { Thread } from '../structures/Thread.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { readObject, readObjects, readString, type Payload } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { toQuery } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';
import { applyChange } from './applyChange.js';
import { CacheManager } from './CacheManager.js';

const PAGE = 100;

export type ThreadCreateOptions = {
  name: string;
  startMessage?: IdResolvable;
  message?: string | { content?: string; files?: FileInput[] };
  appliedTags?: (IdResolvable)[];
  autoArchiveDuration?: number;
  private?: boolean;
};

export type ThreadEditOptions = { name?: string; archived?: boolean; locked?: boolean; autoArchiveDuration?: number };

export type FetchArchivedThreadsOptions = { limit?: number; before?: string };

export class ThreadManager extends CacheManager<Thread> {
  declare readonly lane: Lane;
  readonly #announced = new Set<string>();

  constructor(lane: Lane) {
    super();
    Object.defineProperty(this, 'lane', { value: lane });
  }

  add(data: Payload): Thread {
    const id = readString(data, 'id');
    const cached = this.cache.get(id);
    if (cached) {
      cached.patch(data);
      return cached;
    }
    const thread = new Thread(this.lane, data);
    this.cache.set(id, thread);
    return thread;
  }

  announce(id: string): boolean {
    if (this.#announced.has(id)) return false;
    this.#announced.add(id);
    return true;
  }

  forget(id: string): void {
    this.cache.delete(id);
    this.#announced.delete(id);
  }

  async create(options: ThreadCreateOptions): Promise<Thread> {
    assertSupported(options, ['name', 'startMessage', 'message', 'appliedTags', 'autoArchiveDuration', 'private'], 'thread create');
    const { name, startMessage, message, appliedTags, autoArchiveDuration, private: isPrivate } = options;
    if ((startMessage === undefined) === (message === undefined)) {
      throw new VeiledError('UnsupportedOption', 'A Veiled thread needs either "startMessage" or, in a forum lane, "message".');
    }
    const response = await this.lane.client.rest.post(`${this.#lanePath}/threads`, {
      name,
      ...(startMessage === undefined ? {} : { starterMessageId: resolveId(startMessage) }),
      ...(message === undefined ? {} : { message: await this.#resolvePost(message) }),
      ...(appliedTags ? { tagIds: appliedTags.map(resolveId) } : {}),
      ...(autoArchiveDuration === undefined ? {} : { autoArchiveDuration: autoArchiveDuration * 60 }),
      ...(isPrivate === undefined ? {} : { isPrivate }),
    });
    return this.add(readObject(response, 'thread'));
  }

  fetch(thread: string): Promise<Thread>;
  fetch(): Promise<{ threads: Collection<string, Thread> }>;
  fetch(thread?: string): Promise<Thread | { threads: Collection<string, Thread> }> {
    return thread === undefined ? this.fetchActive() : this.#fetchOne(thread);
  }

  async fetchActive(): Promise<{ threads: Collection<string, Thread> }> {
    const threads = new Collection<string, Thread>();
    let cursor: string | undefined;
    do {
      const page = await this.#fetchPage({ archived: 'false', limit: PAGE, cursor });
      for (const thread of page) threads.set(thread.id, thread);
      cursor = page.length === PAGE ? page.at(-1)!.id : undefined;
    } while (cursor !== undefined);
    return { threads };
  }

  async fetchArchived(options: FetchArchivedThreadsOptions = {}): Promise<{ threads: Collection<string, Thread>; hasMore: boolean }> {
    assertSupported(options, ['limit', 'before'], 'archived thread fetch');
    const limit = options.limit ?? 50;
    const page = await this.#fetchPage({ archived: 'true', limit, cursor: options.before });
    return { threads: new Collection(page.map((thread) => [thread.id, thread])), hasMore: page.length === limit };
  }

  async edit(thread: Thread, options: ThreadEditOptions): Promise<Thread> {
    assertSupported(options, ['name', 'archived', 'locked', 'autoArchiveDuration'], 'thread edit');
    const { name, archived, locked, autoArchiveDuration } = options;
    let updated = thread;
    if (archived === false) updated = await this.#post(updated, 'unarchive');
    if (name !== undefined || autoArchiveDuration !== undefined) {
      const response = await this.lane.client.rest.patch(threadPath(thread.id), {
        ...(name === undefined ? {} : { name }),
        ...(autoArchiveDuration === undefined ? {} : { autoArchiveDuration: autoArchiveDuration * 60 }),
      });
      updated = this.#apply(updated, readObject(response, 'thread'));
    }
    if (locked !== undefined) updated = await this.#post(updated, locked ? 'lock' : 'unlock');
    if (archived === true) updated = await this.#post(updated, 'archive');
    return updated;
  }

  async setPinned(thread: Thread, pinned: boolean): Promise<Thread> {
    const current = readObject(await this.lane.client.rest.get(threadPath(thread.id)), 'thread');
    if (current.isPinned === pinned) return this.add(current);
    return this.#post(thread, 'pin');
  }

  publish(thread: Thread): Promise<Thread> {
    return this.#post(thread, 'publish');
  }

  async delete(thread: IdResolvable): Promise<void> {
    const id = resolveId(thread);
    await this.lane.client.rest.delete(threadPath(id));
    if (!this.lane.client.intents.has(GatewayIntentBits.Threads)) this.forget(id);
  }

  async #post(thread: Thread, action: string): Promise<Thread> {
    const response = await this.lane.client.rest.post(`${threadPath(thread.id)}/${action}`);
    return this.#apply(thread, readObject(response, 'thread'));
  }

  #apply(thread: Thread, data: Payload): Thread {
    const cached = this.cache.get(thread.id);
    if (cached) return applyChange(this.lane.client, GatewayIntentBits.Threads, cached, data);
    const updated = thread.clone();
    updated.patch(data);
    return updated;
  }

  async #fetchOne(id: string): Promise<Thread> {
    return this.add(readObject(await this.lane.client.rest.get(threadPath(id)), 'thread'));
  }

  async #fetchPage(query: { archived: string; limit: number; cursor: string | undefined }): Promise<Thread[]> {
    const data = await this.lane.client.rest.get(`${this.#lanePath}/threads${toQuery(query)}`);
    return readObjects(data, 'threads').map((thread) => this.add(thread));
  }

  async #resolvePost(message: NonNullable<ThreadCreateOptions['message']>): Promise<Payload> {
    if (typeof message === 'string') return { content: message };
    assertSupported(message, ['content', 'files'], 'forum post message');
    const { content, files } = message;
    return { ...(content === undefined ? {} : { content }), ...(await stageFiles(this.lane.client.rest, files)) };
  }

  get #lanePath(): string {
    return `lanes/${encodeURIComponent(this.lane.id)}`;
  }
}

function threadPath(id: string): string {
  return `threads/${encodeURIComponent(id)}`;
}
