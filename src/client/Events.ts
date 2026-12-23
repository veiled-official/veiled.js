import type { GatewayEvent } from '../gateway/EventDispatcher.js';
import type { Interaction } from '../interactions/createInteraction.js';
import type { Ban } from '../structures/Ban.js';
import type { Emoji } from '../structures/Emoji.js';
import type { ScheduledEvent } from '../structures/ScheduledEvent.js';
import type { Invite } from '../structures/Invite.js';
import type { Lane } from '../structures/Lane.js';
import type { Member } from '../structures/Member.js';
import type { Message, PartialMessage } from '../structures/Message.js';
import type { PartialMember } from '../structures/PartialMember.js';
import type { MessageReaction } from '../structures/MessageReaction.js';
import type { Role } from '../structures/Role.js';
import type { Room } from '../structures/Room.js';
import type { Thread } from '../structures/Thread.js';
import type { ThreadMember } from '../structures/ThreadMember.js';
import type { PartialUser } from '../structures/User.js';
import type { Collection } from '../util/Collection.js';
import type { Client } from './Client.js';

export const Events = Object.freeze({
  ClientDestroy: 'clientDestroy',
  ClientReady: 'clientReady',
  EmojiCreate: 'emojiCreate',
  EmojiDelete: 'emojiDelete',
  EmojiUpdate: 'emojiUpdate',
  Error: 'error',
  InteractionCreate: 'interactionCreate',
  InviteCreate: 'inviteCreate',
  InviteDelete: 'inviteDelete',
  InviteUpdate: 'inviteUpdate',
  LaneCreate: 'laneCreate',
  LaneDelete: 'laneDelete',
  LaneUpdate: 'laneUpdate',
  MessageBulkDelete: 'messageDeleteBulk',
  MessageCreate: 'messageCreate',
  MessageDelete: 'messageDelete',
  MessageReactionAdd: 'messageReactionAdd',
  MessageReactionRemove: 'messageReactionRemove',
  MessageUpdate: 'messageUpdate',
  Raw: 'raw',
  RoleCreate: 'roleCreate',
  RoleDelete: 'roleDelete',
  RoleUpdate: 'roleUpdate',
  RoomBanAdd: 'roomBanAdd',
  RoomBanRemove: 'roomBanRemove',
  RoomCreate: 'roomCreate',
  RoomDelete: 'roomDelete',
  RoomMemberAdd: 'roomMemberAdd',
  RoomMemberRemove: 'roomMemberRemove',
  RoomMemberUpdate: 'roomMemberUpdate',
  RoomScheduledEventCreate: 'roomScheduledEventCreate',
  RoomScheduledEventDelete: 'roomScheduledEventDelete',
  RoomScheduledEventUpdate: 'roomScheduledEventUpdate',
  RoomScheduledEventUserAdd: 'roomScheduledEventUserAdd',
  RoomScheduledEventUserRemove: 'roomScheduledEventUserRemove',
  RoomUpdate: 'roomUpdate',
  ShardDisconnect: 'shardDisconnect',
  ShardError: 'shardError',
  ShardResume: 'shardResume',
  ThreadCreate: 'threadCreate',
  ThreadDelete: 'threadDelete',
  ThreadMemberAdd: 'threadMemberAdd',
  ThreadMemberRemove: 'threadMemberRemove',
  ThreadUpdate: 'threadUpdate',
  WebhooksUpdate: 'webhooksUpdate',
});

export type ClientEvents = {
  clientDestroy: [];
  clientReady: [client: Client<true>];
  emojiCreate: [emoji: Emoji];
  emojiDelete: [emoji: Emoji];
  emojiUpdate: [previous: Emoji, current: Emoji];
  error: [error: Error, event: GatewayEvent];
  interactionCreate: [interaction: Interaction];
  inviteCreate: [invite: Invite];
  inviteDelete: [invite: Invite];
  inviteUpdate: [previous: Invite | null, current: Invite];
  laneCreate: [lane: Lane];
  laneDelete: [lane: Lane];
  laneUpdate: [previous: Lane, current: Lane];
  messageCreate: [message: Message];
  messageDelete: [message: Message | PartialMessage];
  messageDeleteBulk: [messages: Collection<string, Message | PartialMessage>, lane: Lane | null];
  messageReactionAdd: [reaction: MessageReaction, user: PartialUser];
  messageReactionRemove: [reaction: MessageReaction, user: PartialUser];
  messageUpdate: [previous: Message | PartialMessage, current: Message];
  raw: [event: GatewayEvent];
  roleCreate: [role: Role];
  roleDelete: [role: Role];
  roleUpdate: [previous: Role, current: Role];
  roomBanAdd: [ban: Ban];
  roomBanRemove: [ban: Ban];
  roomCreate: [room: Room];
  roomDelete: [room: Room];
  roomMemberAdd: [member: Member];
  roomMemberRemove: [member: Member | PartialMember];
  roomMemberUpdate: [previous: Member | PartialMember, current: Member];
  roomScheduledEventCreate: [event: ScheduledEvent];
  roomScheduledEventDelete: [event: ScheduledEvent];
  roomScheduledEventUpdate: [previous: ScheduledEvent | null, current: ScheduledEvent];
  roomScheduledEventUserAdd: [event: ScheduledEvent, user: PartialUser];
  roomScheduledEventUserRemove: [event: ScheduledEvent, user: PartialUser];
  roomUpdate: [previous: Room, current: Room];
  shardDisconnect: [reason: string, shardId: number];
  shardError: [error: Error, shardId: number];
  shardResume: [shardId: number];
  threadCreate: [thread: Thread];
  threadDelete: [thread: Thread];
  threadMemberAdd: [member: ThreadMember, thread: Thread];
  threadMemberRemove: [member: ThreadMember, thread: Thread];
  threadUpdate: [previous: Thread | null, current: Thread];
  webhooksUpdate: [lane: Lane];
};
