import { VeiledApiError } from '../rest/VeiledApiError.js';
import type { Member } from '../structures/Member.js';
import type { Role } from '../structures/Role.js';
import { Collection } from '../util/Collection.js';
import { GatewayIntentBits } from '../util/IntentsBitField.js';
import { resolveId, type IdResolvable } from '../util/resolveId.js';
import { applyChange } from './applyChange.js';

export type RoleInput = IdResolvable | readonly IdResolvable[] | Collection<string, IdResolvable>;

export class MemberRoleManager {
  readonly #member: Member;

  constructor(member: Member) {
    this.#member = member;
  }

  get cache(): Collection<string, Role> {
    const { room, roleIds } = this.#member;
    return room?.roles.cache.filter((role) => role.everyone || roleIds.includes(role.id)) ?? new Collection();
  }

  get highest(): Role | null {
    return [...this.cache.values()].sort((left, right) => right.position - left.position)[0] ?? null;
  }

  async add(roles: RoleInput, reason?: string): Promise<Member> {
    const ids = toIds(roles);
    for (const id of ids) await this.#member.client.rest.put(this.#path(id), { reason }).catch(ignoreAssigned);
    return this.#apply([...new Set([...this.#member.roleIds, ...ids])]);
  }

  async remove(roles: RoleInput, reason?: string): Promise<Member> {
    const ids = toIds(roles);
    const body = reason === undefined ? undefined : { reason };
    for (const id of ids) await this.#member.client.rest.delete(this.#path(id), body);
    return this.#apply(this.#member.roleIds.filter((id) => !ids.includes(id)));
  }

  async set(roles: RoleInput, reason?: string): Promise<Member> {
    const everyone = this.#member.room?.roles.everyone?.id;
    const roleIds = toIds(roles).filter((id) => id !== everyone);
    await this.#member.client.rest.put(this.#path(), { roleIds, reason });
    return this.#apply([...this.#member.roleIds.filter((id) => id === everyone), ...roleIds]);
  }

  #apply(roleIds: string[]): Member {
    return applyChange(this.#member.client, GatewayIntentBits.Members, this.#member, { roleIds });
  }

  #path(roleId?: string): string {
    const { roomId, id } = this.#member;
    const path = `rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(id)}/roles`;
    return roleId === undefined ? path : `${path}/${encodeURIComponent(roleId)}`;
  }
}

function toIds(roles: RoleInput): string[] {
  if (typeof roles === 'string' || 'id' in roles) return [resolveId(roles)];
  return [...roles.values()].map(resolveId);
}

function ignoreAssigned(error: unknown): void {
  if (!(error instanceof VeiledApiError && error.message.includes('Role already assigned'))) throw error;
}
