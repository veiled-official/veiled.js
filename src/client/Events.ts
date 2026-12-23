import type { GatewayEvent } from '../gateway/EventDispatcher.js';
import type { Client } from './Client.js';

export const Events = Object.freeze({
  ClientReady: 'clientReady',
  Error: 'error',
  Raw: 'raw',
  ShardDisconnect: 'shardDisconnect',
  ShardError: 'shardError',
  ShardResume: 'shardResume',
});

export type ClientEvents = {
  clientReady: [client: Client<true>];
  error: [error: Error, event: GatewayEvent];
  raw: [event: GatewayEvent];
  shardDisconnect: [reason: string, shardId: number];
  shardError: [error: Error, shardId: number];
  shardResume: [shardId: number];
};
