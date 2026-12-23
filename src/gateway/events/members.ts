import { Events } from '../../client/Events.js';
import { VeiledApiError } from '../../rest/VeiledApiError.js';
import { Ban } from '../../structures/Ban.js';
import type { Member } from '../../structures/Member.js';
import { readMemberData, type MemberData } from '../../structures/memberData.js';
import { PartialMember } from '../../structures/PartialMember.js';
import type { Room } from '../../structures/Room.js';
import { PartialUser, User } from '../../structures/User.js';
import { isPayload, nullableString, readObject, readString, readTimestamp, type Payload } from '../../util/payload.js';
import { VeiledError } from '../../util/VeiledError.js';
import type { Emission, EventHandler, EventHandlers, HandlerContext } from './handler.js';

const announced = new WeakMap<Member, number | null>();

type Target = { room: Room; userId: string };

async function findTarget({ client, loader }: HandlerContext, payload: Payload): Promise<Target | null> {
  const roomId = readString(payload, 'roomId');
  const userId = readString(payload, 'userId');
  if (!client.rooms.cache.has(roomId)) await loader.idle();
  const room = client.rooms.cache.get(roomId);
  return room ? { room, userId } : null;
}

function fetchIfVisible({ room, userId }: Target): Promise<Member | null> {
  return room.members.fetch(userId).catch((error: unknown) => {
    if (error instanceof VeiledError && error.code === 'MemberNotFound') return null;
    if (error instanceof VeiledApiError && [400, 403, 404].includes(error.status)) return null;
    throw error;
  });
}

const onMemberJoin: EventHandler = async (context, payload) => {
  const target = await findTarget(context, payload);
  if (!target || target.userId === context.client.user?.id) return [];
  const data = isPayload(payload.member) && isPayload(payload.member.User) ? payload.member : null;
  const member = data
    ? target.room.members.add(new User(context.client, readObject(data, 'User')), readMemberData(data))
    : await fetchIfVisible(target);
  if (!member || (announced.has(member) && announced.get(member) === member.joinedTimestamp)) return [];
  announced.set(member, member.joinedTimestamp);
  return [[Events.RoomMemberAdd, member]];
};

const onMemberLeave: EventHandler = async (context, payload) => {
  const target = await findTarget(context, payload);
  if (!target || target.userId === context.client.user?.id) return [];
  return [[Events.RoomMemberRemove, take(target) ?? new PartialMember(target.room, target.userId)]];
};

function take({ room, userId }: Target): Member | null {
  const member = room.members.cache.get(userId);
  room.members.cache.delete(userId);
  return member ?? null;
}

function onChange(change: (member: Member, payload: Payload) => MemberData, always = false): EventHandler {
  return async (context, payload) => {
    const target = await findTarget(context, payload);
    if (!target) return [];
    const cached = target.room.members.cache.get(target.userId);
    const member = cached ?? (await fetchIfVisible(target));
    if (!member) return [];
    const previous = cached?.clone() ?? new PartialMember(target.room, target.userId);
    member.patch(change(member, payload));
    if (!always && cached && JSON.stringify(previous) === JSON.stringify(member)) return [];
    return [[Events.RoomMemberUpdate, previous, member]];
  };
}

const onBan: EventHandler = async (context, payload) => {
  const target = await findTarget(context, payload);
  if (!target || target.userId === context.client.user?.id) return [];
  const member = take(target);
  const user = member?.user ?? new PartialUser(context.client, { id: target.userId });
  const ban = target.room.bans.cache.get(target.userId) ?? new Ban(target.room, user);
  target.room.bans.cache.set(ban.id, ban);
  const removed: Emission[] = member ? [[Events.RoomMemberRemove, member]] : [];
  return [[Events.RoomBanAdd, ban], ...removed];
};

const onUnban: EventHandler = async (context, payload) => {
  const target = await findTarget(context, payload);
  if (!target) return [];
  const { room, userId } = target;
  const ban = room.bans.cache.get(userId) ?? new Ban(room, new PartialUser(context.client, { id: userId }));
  room.bans.cache.delete(userId);
  return [[Events.RoomBanRemove, ban]];
};

const onNickname = onChange((_member, payload) => ({ nickname: nullableString(payload, 'nickname') }));

const onProfile = onChange((_member, payload) => {
  const profile = readObject(payload, 'profile');
  return { nickname: nullableString(profile, 'nickname'), avatar: nullableString(profile, 'avatar') };
}, true);

const onRoleAdd = onChange((member, payload) => ({ roleIds: [...new Set([...member.roleIds, readString(payload, 'roleId')])] }));

const onRoleRemove = onChange((member, payload) => {
  const roleId = readString(payload, 'roleId');
  return { roleIds: member.roleIds.filter((id) => id !== roleId) };
});

const onTimeout = onChange((_member, payload) => ({
  communicationDisabledUntilTimestamp: payload.timeoutUntil === null ? null : readTimestamp(payload, 'timeoutUntil'),
}));

export const memberHandlers: EventHandlers = {
  MEMBER_JOIN: onMemberJoin,
  MEMBER_LEAVE: onMemberLeave,
  MEMBER_UPDATE: onNickname,
  MEMBER_PROFILE_UPDATE: onProfile,
  MEMBER_ROLE_ADD: onRoleAdd,
  MEMBER_ROLE_REMOVE: onRoleRemove,
  MEMBER_BAN: onBan,
  MEMBER_UNBAN: onUnban,
  MEMBER_TIMEOUT: onTimeout,
};
