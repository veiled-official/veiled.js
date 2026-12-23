import type { GatewayEvent } from '../gateway/EventDispatcher.js';
import type { Interaction } from '../interactions/createInteraction.js';
import type { Lane } from '../structures/Lane.js';
import type { Message, PartialMessage } from '../structures/Message.js';
import type { MessageReaction } from '../structures/MessageReaction.js';
import type { Role } from '../structures/Role.js';
import type { Room } from '../structures/Room.js';
import type { PartialUser } from '../structures/User.js';
import type { Collection } from '../util/Collection.js';
import type { Client } from './Client.js';

export const Events = Object.freeze({
  ClientDestroy: 'clientDestroy',
  ClientReady: 'clientReady',
  Error: 'error',
  InteractionCreate: 'interactionCreate',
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
  RoomCreate: 'roomCreate',
  RoomDelete: 'roomDelete',
  RoomUpdate: 'roomUpdate',
  ShardDisconnect: 'shardDisconnect',
  ShardError: 'shardError',
  ShardResume: 'shardResume',
});

export type ClientEvents = {
  clientDestroy: [];
  clientReady: [client: Client<true>];
  error: [error: Error, event: GatewayEvent];
  interactionCreate: [interaction: Interaction];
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
  roomCreate: [room: Room];
  roomDelete: [room: Room];
  roomUpdate: [previous: Room, current: Room];
  shardDisconnect: [reason: string, shardId: number];
  shardError: [error: Error, shardId: number];
  shardResume: [shardId: number];
};
