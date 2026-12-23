import type { Client } from '../../client/Client.js';
import type { ClientEvents } from '../../client/Events.js';
import type { RoomLoader } from '../../managers/RoomLoader.js';
import type { Payload } from '../../util/payload.js';
import type { RecentIds } from '../RecentIds.js';

export type Emission = { [Name in keyof ClientEvents]: [name: Name, ...args: ClientEvents[Name]] }[keyof ClientEvents];

export type HandlerContext = { client: Client; loader: RoomLoader; deletedMessages: RecentIds };

export type EventHandler = (context: HandlerContext, payload: Payload) => Emission[] | Promise<Emission[]>;

export type EventHandlers = Record<string, EventHandler>;
