import { assertSupported } from '../util/assertSupported.js';
import { resolveColor, type ColorResolvable } from '../util/color.js';
import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';

export type RoleCreateOptions = {
  name?: string;
  color?: ColorResolvable;
  permissions?: PermissionResolvable;
  hoist?: boolean;
  mentionable?: boolean;
  icon?: string | null;
  unicodeEmoji?: string | null;
};
export type RoleEditOptions = RoleCreateOptions & { position?: number };

export function roleBody(options: RoleEditOptions): Record<string, unknown> {
  assertSupported(options, ['name', 'color', 'permissions', 'hoist', 'mentionable', 'icon', 'unicodeEmoji', 'position'], 'role');
  const { color, permissions, mentionable, ...rest } = options;
  return {
    ...rest,
    ...(color === undefined ? {} : { color: resolveColor(color) }),
    ...(permissions === undefined ? {} : { permissions: new PermissionsBitField(permissions).bitfield.toString() }),
    ...(mentionable === undefined ? {} : { isMentionable: mentionable }),
  };
}
