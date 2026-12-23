import type { Thread } from '../structures/Thread.js';
import { ThreadMember } from '../structures/ThreadMember.js';
import { Collection } from '../util/Collection.js';
import { readObjects } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { CacheManager } from './CacheManager.js';

export class ThreadMemberManager extends CacheManager<ThreadMember> {
  declare readonly thread: Thread;
  readonly #announced = new Map<string, boolean>();

  constructor(thread: Thread) {
    super();
    Object.defineProperty(this, 'thread', { value: thread });
  }

  async add(user: string | { id: string }): Promise<string> {
    const userId = this.#resolve(user);
    await this.thread.client.rest.post(this.#path, { userId });
    return userId;
  }

  async remove(user: string | { id: string }): Promise<string> {
    const userId = this.#resolve(user);
    await this.thread.client.rest.delete(`${this.#path}/${encodeURIComponent(userId)}`);
    this.cache.delete(userId);
    return userId;
  }

  fetch(user: string): Promise<ThreadMember>;
  fetch(): Promise<Collection<string, ThreadMember>>;
  async fetch(user?: string): Promise<ThreadMember | Collection<string, ThreadMember>> {
    const data = readObjects(await this.thread.client.rest.get(this.#path), 'members');
    const members = new Collection(data.map((item) => new ThreadMember(this.thread.client, this.thread.id, item)).map((member) => [member.id, member]));
    this.cache.clear();
    for (const [id, member] of members) this.cache.set(id, member);
    if (user === undefined) return members;
    const member = members.get(this.#resolve(user));
    if (!member) throw new VeiledError('ThreadMemberNotFound', `Veiled did not return the thread member ${user}.`);
    return member;
  }

  announce(userId: string, joined: boolean): ThreadMember | null {
    if (this.#announced.get(userId) === joined) return null;
    this.#announced.set(userId, joined);
    const member = this.cache.get(userId) ?? new ThreadMember(this.thread.client, this.thread.id, { id: userId });
    if (joined) this.cache.set(userId, member);
    else this.cache.delete(userId);
    return member;
  }

  get #path(): string {
    return `threads/${encodeURIComponent(this.thread.id)}/members`;
  }

  #resolve(user: string | { id: string }): string {
    if (typeof user !== 'string') return user.id;
    return user === '@me' ? this.thread.client.user!.id : user;
  }
}
