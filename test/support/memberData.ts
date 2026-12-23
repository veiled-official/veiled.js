export const at = '2026-01-02T03:04:05.000Z';

export function memberEntry(userId: string, roleIds: string[] = [], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `row-${userId}`,
    userId,
    nickname: null,
    joinedAt: at,
    User: { id: userId, username: userId, displayName: null, avatar: null, isBot: false },
    roles: roleIds.map((roleId) => ({ roleId })),
    ...extra,
  };
}

export function roleData(id: string, position: number, permissions = '0', extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, roomId: 'room-1', name: id, color: 0, position, permissions, isEveryone: false, isManaged: false, isMentionable: false, hoist: false, icon: null, createdAt: at, ...extra };
}
