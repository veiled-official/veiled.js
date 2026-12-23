import type { ForumTagOptions } from '../managers/ForumTagManager.js';
import type { LaneType } from '../structures/Lane.js';
import { assertSupported } from '../util/assertSupported.js';
import type { Payload } from '../util/payload.js';
import { resolveId } from '../util/resolveId.js';
import type { Collection } from '../util/Collection.js';
import type { Role } from '../structures/Role.js';
import { resolveOverwrites, type OverwriteData } from './overwriteBody.js';

type SharedLaneOptions = {
  name?: string;
  type?: LaneType;
  topic?: string | null;
  nsfw?: boolean;
  rateLimitPerUser?: number;
  position?: number;
  parent?: string | { id: string } | null;
  bitrate?: number;
  userLimit?: number;
  permissionOverwrites?: readonly OverwriteData[];
  reason?: string;
};

export type LaneCreateOptions = Omit<SharedLaneOptions, 'name' | 'topic' | 'parent'> & {
  name: string;
  topic?: string;
  parent?: string | { id: string };
  url?: string;
  availableTags?: ForumTagOptions[];
};

export type LaneEditOptions = SharedLaneOptions & { url?: string | null };

const SHARED = ['name', 'type', 'topic', 'nsfw', 'rateLimitPerUser', 'position', 'parent', 'bitrate', 'userLimit', 'permissionOverwrites', 'reason'];

export function createLaneBody(roles: Collection<string, Role>, options: LaneCreateOptions): Payload {
  assertSupported(options, [...SHARED, 'url', 'availableTags'], 'lane create');
  const { type = 'TEXT', permissionOverwrites, availableTags, ...rest } = options;
  return {
    ...sharedBody(rest),
    type,
    ...(permissionOverwrites
      ? { permissionOverwrites: resolveOverwrites(roles, permissionOverwrites).map(({ type: target, ...overwrite }) => ({ ...overwrite, targetType: target })) }
      : {}),
    ...(availableTags
      ? { availableTags: availableTags.map(({ emoji, ...tag }) => ({ ...tag, ...(emoji === undefined ? {} : { emojiName: emoji }) })) }
      : {}),
  };
}

export function editLaneBody(roles: Collection<string, Role>, options: LaneEditOptions): Payload {
  assertSupported(options, [...SHARED, 'url'], 'lane edit');
  const { position, permissionOverwrites, ...rest } = options;
  return { ...sharedBody(rest), ...(permissionOverwrites ? { permissionOverwrites: resolveOverwrites(roles, permissionOverwrites) } : {}) };
}

function sharedBody(options: Omit<LaneEditOptions, 'permissionOverwrites'>): Payload {
  const { nsfw, rateLimitPerUser, parent, bitrate, ...body } = options;
  return {
    ...body,
    ...(nsfw === undefined ? {} : { isNSFW: nsfw }),
    ...(rateLimitPerUser === undefined ? {} : { slowmode: rateLimitPerUser }),
    ...(parent === undefined ? {} : { parentId: parent && resolveId(parent) }),
    ...(bitrate === undefined ? {} : { bitrateKbps: bitrate / 1000 }),
  };
}
