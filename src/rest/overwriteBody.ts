import { Role } from '../structures/Role.js';
import { resolveBits } from '../util/BitField.js';
import { PermissionFlagsBits, type PermissionName, type PermissionResolvable } from '../util/PermissionsBitField.js';
import type { Collection } from '../util/Collection.js';
import { resolveId } from '../util/resolveId.js';
import { VeiledError } from '../util/VeiledError.js';

export type PermissionOverwriteOptions = Partial<Record<PermissionName, boolean | null>>;
export type OverwriteType = 'role' | 'member';
export type OverwriteTarget = string | { id: string };
export type OverwriteData = { id: OverwriteTarget; type?: OverwriteType; allow?: PermissionResolvable; deny?: PermissionResolvable };

const SERVER_NAMES: Partial<Record<PermissionName, string>> = {
  ViewLanes: 'VIEW_CHANNEL',
  ManageLanes: 'MANAGE_CHANNELS',
  ManageRoom: 'MANAGE_GUILD',
  CreateInvite: 'CREATE_INSTANT_INVITE',
  ViewInsights: 'VIEW_GUILD_INSIGHTS',
  ManageRoomExpressions: 'MANAGE_GUILD_EXPRESSIONS',
  CreateRoomExpressions: 'CREATE_GUILD_EXPRESSIONS',
};

const UNNAMED: PermissionName[] = ['UseExternalApps', 'ViewCreatorMonetizationAnalytics'];

export function toChanges(options: PermissionOverwriteOptions): Record<string, boolean | null> {
  return Object.fromEntries(entriesOf(options).map(([name, value]) => [serverName(name), value]));
}

export function toBits(options: PermissionOverwriteOptions): { allow: string; deny: string } {
  const bits = (wanted: boolean) => resolveBits(PermissionFlagsBits, entriesOf(options).filter(([, value]) => value === wanted).map(([name]) => name));
  return { allow: String(bits(true)), deny: String(bits(false)) };
}

export function targetType(roles: Collection<string, Role>, target: OverwriteTarget, type?: OverwriteType): OverwriteType {
  if (type) return type;
  if (typeof target !== 'string') return target instanceof Role ? 'role' : 'member';
  return roles.has(target) ? 'role' : 'member';
}

export function resolveOverwrites(roles: Collection<string, Role>, overwrites: readonly OverwriteData[]) {
  return overwrites.map(({ id, type, allow = 0n, deny = 0n }) => ({
    targetId: resolveId(id),
    type: targetType(roles, id, type),
    allow: String(resolveBits(PermissionFlagsBits, allow)),
    deny: String(resolveBits(PermissionFlagsBits, deny)),
  }));
}

function entriesOf(options: PermissionOverwriteOptions): [PermissionName, boolean | null][] {
  const entries = Object.entries(options).filter(([, value]) => value !== undefined) as [PermissionName, boolean | null][];
  const unknown = entries.find(([name]) => !Object.hasOwn(PermissionFlagsBits, name));
  if (unknown) throw new VeiledError('InvalidBitField', `Invalid permission name: ${unknown[0]}.`);
  return entries;
}

function serverName(name: PermissionName): string {
  if (UNNAMED.includes(name)) throw new VeiledError('UnsupportedOption', `Veiled cannot edit the overwrite permission ${name}. Use create() instead.`);
  return SERVER_NAMES[name] ?? name.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toUpperCase();
}
