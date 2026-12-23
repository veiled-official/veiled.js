import { Invite } from '../structures/Invite.js';
import type { Room } from '../structures/Room.js';
import { assertSupported } from '../util/assertSupported.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { readObject, readObjects, readString, type Payload } from '../util/payload.js';
import { resolveId } from '../util/resolveId.js';
import { toQuery } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';
import { applyChange } from './applyChange.js';
import { CacheManager } from './CacheManager.js';

export type InviteEditOptions = { maxAge?: number; maxUses?: number; temporary?: boolean; roleIds?: string[] };
export type InviteCreateOptions = InviteEditOptions & { lane?: string | { id: string } };
export type InviteFetchOptions = { lane?: string | { id: string } };

const EDIT_OPTIONS = ['maxAge', 'maxUses', 'temporary', 'roleIds'];

export class InviteManager extends CacheManager<Invite> {
  declare readonly room: Room;

  constructor(room: Room) {
    super();
    Object.defineProperty(this, 'room', { value: room });
  }

  add(data: Payload): Invite {
    const cached = this.cache.get(readString(data, 'code'));
    if (cached) {
      cached.patch(data);
      return cached;
    }
    const invite = new Invite(this.room.client, { ...data, roomId: this.room.id });
    this.cache.set(invite.code, invite);
    return invite;
  }

  async create(options: InviteCreateOptions = {}): Promise<Invite> {
    assertSupported(options, [...EDIT_OPTIONS, 'lane'], 'invite create');
    const { lane, ...body } = options;
    const laneId = lane && resolveId(lane);
    const response = await this.room.client.rest.post(this.#path, { ...body, ...(laneId === undefined ? {} : { laneId }) });
    return this.add(readObject(response, 'invite'));
  }

  fetch(code: string): Promise<Invite>;
  fetch(options?: InviteFetchOptions): Promise<Collection<string, Invite>>;
  async fetch(target: string | InviteFetchOptions = {}): Promise<Invite | Collection<string, Invite>> {
    const options = typeof target === 'string' ? {} : target;
    assertSupported(options, ['lane'], 'invite fetch');
    const laneId = options.lane && resolveId(options.lane);
    const data = readObjects(await this.room.client.rest.get(`${this.#path}${toQuery({ laneId })}`), 'invites');
    const invites = new Collection(data.map((item) => this.add(item)).map((invite) => [invite.code, invite]));
    if (typeof target !== 'string') return invites;
    const invite = invites.get(target);
    if (!invite) throw new VeiledError('InviteNotFound', `This room has no invite ${target}.`);
    return invite;
  }

  async edit(invite: string | Invite, options: InviteEditOptions): Promise<Invite> {
    assertSupported(options, EDIT_OPTIONS, 'invite edit');
    const code = typeof invite === 'string' ? invite : invite.code;
    const data = readObject(await this.room.client.rest.patch(invitePath(code), options), 'invite');
    const cached = this.cache.get(code);
    return cached ? applyChange(this.room.client, GatewayIntentBits.Invites, cached, data) : new Invite(this.room.client, { ...data, roomId: this.room.id });
  }

  async delete(invite: string | { code: string }): Promise<void> {
    const code = typeof invite === 'string' ? invite : invite.code;
    await this.room.client.rest.delete(invitePath(code));
    if (!this.#live) this.cache.delete(code);
  }

  get #live(): boolean {
    return this.room.client.intents.has(GatewayIntentBits.Invites);
  }

  get #path(): string {
    return `rooms/${encodeURIComponent(this.room.id)}/invites`;
  }
}

function invitePath(code: string): string {
  return `invites/${encodeURIComponent(code)}`;
}
