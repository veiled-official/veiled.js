import type { Client } from '../client/Client.js';
import { Member } from '../structures/Member.js';
import { readMemberData, type MemberData } from '../structures/memberData.js';
import type { Room } from '../structures/Room.js';
import { User } from '../structures/User.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { optionalString, readObject, readObjects, readTimestamp, type Payload } from '../util/payload.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { toQuery } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';
import { applyChange } from './applyChange.js';
import type { BanOptions } from './BanManager.js';
import { CacheManager } from './CacheManager.js';

const PAGE_SIZE = 500;

export type FetchMembersOptions = { limit?: number; query?: string };
export type MemberEditOptions = {
  nick?: string | null;
  roles?: readonly IdResolvable[] | Collection<string, IdResolvable>;
  communicationDisabledUntil?: Date | number | null;
  reason?: string;
};

export class MemberManager extends CacheManager<Member> {
  declare readonly client: Client;
  readonly #room: Room;

  constructor(room: Room) {
    super();
    Object.defineProperty(this, 'client', { value: room.client });
    this.#room = room;
  }

  get me(): Member | null {
    return this.cache.get(this.client.user?.id ?? '') ?? null;
  }

  add(user: User, data: MemberData): Member {
    const cached = this.cache.get(user.id);
    if (cached) {
      cached.patch({ ...data, user });
      return cached;
    }
    const member = new Member(this.client, this.#room.id, user, data);
    this.cache.set(member.id, member);
    return member;
  }

  fetch(member: string): Promise<Member>;
  fetch(options?: FetchMembersOptions): Promise<Collection<string, Member>>;
  async fetch(target: string | FetchMembersOptions = {}): Promise<Member | Collection<string, Member>> {
    if (typeof target !== 'string') {
      assertSupported(target, ['limit', 'query'], 'member fetch');
      return this.#fetchMany(target);
    }
    const member = (await this.#fetchMany({ query: target })).get(target);
    if (!member) throw new VeiledError('MemberNotFound', `Veiled did not return the member ${target}.`);
    return member;
  }

  fetchMe(): Promise<Member> {
    const id = this.client.user?.id;
    if (id === undefined) throw new VeiledError('NotLoggedIn', 'The client is not logged in.');
    return this.fetch(id);
  }

  async edit(member: IdResolvable, options: MemberEditOptions): Promise<Member> {
    assertSupported(options, ['nick', 'roles', 'communicationDisabledUntil', 'reason'], 'member edit');
    const { nick, roles, communicationDisabledUntil: until, reason } = options;
    if (nick === undefined && roles === undefined && until !== undefined) return this.timeout(member, toDuration(until), reason);
    let target = await this.#resolve(resolveId(member));
    if (nick !== undefined || roles !== undefined) {
      const everyone = this.#room.roles.everyone?.id;
      const roleIds = roles && [...roles.values()].map(resolveId).filter((id) => id !== everyone);
      const nickname = nick === '' ? null : nick;
      await this.client.rest.patch(`${this.#path(target.id)}/nickname`, { nickname, roleIds, reason });
      const data: MemberData = {};
      if (nickname !== undefined) data.nickname = nickname;
      if (roleIds) data.roleIds = [...target.roleIds.filter((id) => id === everyone), ...roleIds];
      target = applyChange(this.client, GatewayIntentBits.Members, target, data);
    }
    if (until === undefined) return target;
    return this.#disable(target, toDuration(until), until === null ? undefined : reason);
  }

  async timeout(member: IdResolvable, duration: number | null, reason?: string): Promise<Member> {
    if (duration === null && reason !== undefined) throw new VeiledError('UnsupportedOption', 'Veiled takes no reason when it removes a timeout.');
    return this.#disable(await this.#resolve(resolveId(member)), duration, reason);
  }

  async kick(member: IdResolvable, reason?: string): Promise<void> {
    const id = resolveId(member);
    await this.client.rest.delete(this.#path(id), reason === undefined ? undefined : { reason });
    if (!this.client.intents.has(GatewayIntentBits.Members)) this.cache.delete(id);
  }

  ban(user: IdResolvable, options?: BanOptions): Promise<void> {
    return this.#room.bans.create(user, options).then(() => undefined);
  }

  unban(user: IdResolvable): Promise<void> {
    return this.#room.bans.remove(user);
  }

  async #disable(target: Member, duration: number | null, reason: string | undefined): Promise<Member> {
    const room = `rooms/${encodeURIComponent(this.#room.id)}/timeouts`;
    let until: number | null = null;
    if (duration === null) {
      await this.client.rest.delete(`${room}/${encodeURIComponent(target.id)}`);
    } else {
      const response = await this.client.rest.post(room, { userId: target.id, duration: duration / 1000, reason });
      until = readTimestamp(readObject(response, 'member'), 'timeoutUntil');
    }
    return applyChange(this.client, GatewayIntentBits.Moderation, target, { communicationDisabledUntilTimestamp: until });
  }

  async #resolve(id: string): Promise<Member> {
    return this.cache.get(id) ?? this.fetch(id);
  }

  async #fetchMany({ limit, query }: FetchMembersOptions): Promise<Collection<string, Member>> {
    const max = limit || Number.POSITIVE_INFINITY;
    const found = new Collection<string, Member>();
    const path = `rooms/${encodeURIComponent(this.#room.id)}/members`;
    let cursor: string | undefined;
    do {
      const page = await this.client.rest.get<Payload>(`${path}${toQuery({ limit: Math.min(PAGE_SIZE, max - found.size), cursor, search: query })}`);
      for (const entry of readObjects(page, 'members')) {
        const member = this.add(new User(this.client, readObject(entry, 'User')), readMemberData(entry));
        found.set(member.id, member);
      }
      cursor = optionalString(page, 'nextCursor') ?? undefined;
    } while (cursor && found.size < max);
    return found;
  }

  #path(id: string): string {
    return `rooms/${encodeURIComponent(this.#room.id)}/members/${encodeURIComponent(id)}`;
  }
}

function toDuration(until: Date | number | null): number | null {
  return until === null ? null : new Date(until).getTime() - Date.now();
}
