import { isPayload, nullableString, readString, readTimestamp, type Payload } from '../util/payload.js';

export type MemberData = {
  nickname?: string | null;
  avatar?: string | null;
  roleIds?: string[];
  joinedTimestamp?: number | null;
  communicationDisabledUntilTimestamp?: number | null;
};

export function readMemberData(data: Payload): MemberData {
  const member: MemberData = {};
  if ('nick' in data) member.nickname = nullableString(data, 'nick');
  if ('nickname' in data) member.nickname = nullableString(data, 'nickname');
  if (Array.isArray(data.roles)) member.roleIds = data.roles.map((role) => (isPayload(role) ? readString(role, 'roleId') : String(role)));
  if (typeof data.joined_at === 'string') member.joinedTimestamp = readTimestamp(data, 'joined_at');
  if (typeof data.joinedAt === 'string') member.joinedTimestamp = readTimestamp(data, 'joinedAt');
  if ('timeoutUntil' in data) member.communicationDisabledUntilTimestamp = data.timeoutUntil === null ? null : readTimestamp(data, 'timeoutUntil');
  return member;
}
