import { EventEmitter } from 'node:events';
import type { GatewayEvent } from '../gateway/EventDispatcher.js';
import type { GatewayConnection } from '../gateway/GatewayConnection.js';
import { discoveredGatewayUrl, normalizeGatewayUrl } from '../gateway/gatewayUrl.js';
import { assertShard, type Shard } from '../gateway/shard.js';
import { CacheManager } from '../managers/CacheManager.js';
import { loadRooms } from '../managers/loadRooms.js';
import { REST } from '../rest/REST.js';
import type { Lane } from '../structures/Lane.js';
import type { Room } from '../structures/Room.js';
import { GatewayIntentBits, IntentsBitField } from '../util/IntentsBitField.js';
import { readObject, readString } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { ClientApplication } from './ClientApplication.js';
import type { ClientOptions } from './ClientOptions.js';
import { ClientUser } from './ClientUser.js';
import { emitAndWait } from './emitAndWait.js';
import { Events, type ClientEvents } from './Events.js';
import { Session } from './Session.js';

type WhenReady<Ready extends boolean, T> = Ready extends true ? T : T | null;

export class Client<Ready extends boolean = boolean> extends EventEmitter<ClientEvents> {
  readonly intents: IntentsBitField;
  readonly shard: Shard;
  readonly rest: REST;
  readonly rooms = new CacheManager<Room>();
  readonly lanes = new CacheManager<Lane>();
  user = null as WhenReady<Ready, ClientUser>;
  application = null as WhenReady<Ready, ClientApplication>;
  readyAt = null as WhenReady<Ready, Date>;
  readonly #options: ClientOptions;
  #login: AbortController | null = null;
  #session: Session | null = null;

  constructor(options: ClientOptions) {
    super();
    this.intents = new IntentsBitField(options.intents);
    if (!new IntentsBitField(Object.values(GatewayIntentBits)).has(this.intents.bitfield)) {
      throw new TypeError('Gateway intents must contain only known Veiled intent bits.');
    }
    this.shard = [...(options.shard ?? [0, 1])] as unknown as Shard;
    assertShard(this.shard);
    if (options.gatewayUrl !== undefined) normalizeGatewayUrl(options.gatewayUrl);
    this.rest = new REST(options);
    this.#options = options;
  }

  get gateway(): GatewayConnection | null {
    return this.#session?.gateway ?? null;
  }

  isReady(): this is Client<true> {
    return this.readyAt !== null;
  }

  async login(token: string): Promise<void> {
    if (this.#login) throw new VeiledError('AlreadyLoggedIn', 'This client is already logged in. Call destroy() first.');
    this.rest.setToken(token);
    const login = new AbortController();
    this.#login = login;
    const { signal } = login;
    try {
      const identity = await this.rest.get('bots/@me', { signal });
      const url = await this.#gatewayUrl(signal);
      signal.throwIfAborted();
      this.user = new ClientUser(readObject(identity, 'user'));
      this.application = new ClientApplication(readObject(identity, 'application'));
      this.#session = this.#createSession(url, token, signal);
      await this.#session.start();
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      this.destroy();
      throw error;
    }
  }

  destroy(): void {
    this.#login?.abort(new VeiledError('LoginAborted', 'The client was destroyed before it was ready.'));
    this.#session?.close();
    this.#session = null;
    this.#login = null;
    this.rest.setToken(null);
    this.user = null as WhenReady<Ready, ClientUser>;
    this.application = null as WhenReady<Ready, ClientApplication>;
    this.readyAt = null as WhenReady<Ready, Date>;
    this.rooms.replace([]);
    this.lanes.replace([]);
  }

  async #gatewayUrl(signal: AbortSignal): Promise<string> {
    if (this.#options.gatewayUrl !== undefined) return normalizeGatewayUrl(this.#options.gatewayUrl);
    return discoveredGatewayUrl(readString(await this.rest.get('bots/gateway', { signal }), 'url'), this.rest.apiUrl);
  }

  #createSession(url: string, token: string, signal: AbortSignal): Session {
    const { autoAcknowledgeReplay, replayReceiptStore } = this.#options;
    const [shardId] = this.shard;
    const session: Session = new Session({
      url,
      token,
      intents: this.intents.bitfield,
      shard: this.shard,
      ackTimeoutMs: this.rest.requestTimeoutMs,
      ...(autoAcknowledgeReplay === undefined ? {} : { autoAcknowledgeReplay }),
      ...(replayReceiptStore ? { replayReceiptStore } : {}),
      load: async () => {
        const rooms = await loadRooms(this.rest, signal);
        if (this.#session === session) this.#cache(rooms);
      },
      dispatch: (event) => this.#dispatch(event),
      onReady: () => this.#onReady(),
      onResume: () => this.emit(Events.ShardResume, shardId),
      onDisconnect: (reason) => this.emit(Events.ShardDisconnect, reason, shardId),
      onEventError: (error, event) => this.#onEventError(error, event),
      onConnectionError: (error) => this.emit(Events.ShardError, toError(error), shardId),
    });
    return session;
  }

  #cache(rooms: Room[]): void {
    this.rooms.replace(rooms);
    this.lanes.replace(rooms.flatMap((room) => room.lanes.cache.toJSON()));
  }

  #onReady(): void {
    this.readyAt = new Date();
    this.emit(Events.ClientReady, this as unknown as Client<true>);
  }

  #dispatch(event: GatewayEvent): Promise<void> {
    return emitAndWait(this, Events.Raw, event);
  }

  #onEventError(error: unknown, event: GatewayEvent): void {
    if (error instanceof VeiledError && error.code === 'ReplayAckFailed') {
      this.emit(Events.ShardError, error, this.shard[0]);
      return;
    }
    this.emit(Events.Error, toError(error), event);
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}
