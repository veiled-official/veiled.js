import { Events } from '../../client/Events.js';
import { readString } from '../../util/payload.js';
import type { Emission, EventHandler, EventHandlers } from './handler.js';

export const onRoleChange: EventHandler = async ({ loader }, payload) => {
  const changes = await loader.refreshRoles(readString(payload, 'roomId'));
  if (!changes) return [];
  return [
    ...changes.created.map((role): Emission => [Events.RoleCreate, role]),
    ...changes.updated.map((change): Emission => [Events.RoleUpdate, ...change]),
    ...changes.deleted.map((role): Emission => [Events.RoleDelete, role]),
  ];
};

export const roleHandlers: EventHandlers = {
  ROLE_CREATE: onRoleChange,
  ROLE_UPDATE: onRoleChange,
  ROLE_DELETE: onRoleChange,
  ROLE_POSITIONS_UPDATE: onRoleChange,
};
