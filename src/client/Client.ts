import { EventEmitter } from 'node:events';
import type { GatewayEvent } from '../gateway/EventDispatcher.js';
import type { GatewayConnection } from '../gateway/GatewayConnection.js';
import { discoveredGatewayUrl, normalizeGatewayUrl } from '../gateway/gatewayUrl.js';
import { assertShard, type Shard } from '../gateway/shard.js';
import { CacheManager } from '../managers/CacheManager.js';
import { fetchWebhook } from '../managers/fetchWebhook.js';
import type { Webhook } from '../structures/Webhook.js';
import { DmManager } from '../managers/DmManager.js';
import { UserManager } from '../managers/UserManager.js';
import { ClientLaneManager } from '../managers/ClientLaneManager.js';
import { RoomLoader } from '../managers/RoomLoader.js';
import { REST } from '../rest/REST.js';
import { Invite } from '../structures/Invite.js';
import type { Room } from '../structures/Room.js';
import { GatewayIntentBits, IntentsBitField } from '../util/IntentsBitField.js';
import { readObject, readString } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { ClientApplication } from './ClientApplication.js';
import type { ClientOptions } from './ClientOptions.js';
import { ClientUser } from './ClientUser.js';
import { EventRouter } from './EventRouter.js';
import { Events, type ClientEvents } from './Events.js';
import { Session } from './Session.js';

type WhenReady<Ready extends boolean, T> = Ready extends true ? T : T | null;

export class Client<Ready extends boolean = boolean> extends EventEmitter<ClientEvents> {
  readonly intents: IntentsBitField;
  readonly shard: Shard;
  readonly rest: REST;
  readonly rooms = new CacheManager<Room>();
  readonly lanes = new ClientLaneManager(this);
  readonly dms = new DmManager(this);
  readonly users = new UserManager(this);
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
      this.user = new ClientUser(this, readObject(identity, 'user'));
      this.application = new ClientApplication(this, readObject(identity, 'application'));
      this.#session = this.#createSession(url, token, signal);
      await this.#session.start();
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      this.destroy();
      throw error;
    }
  }

  async fetchInvite(invite: string): Promise<Invite> {
    const code = invite.slice(invite.lastIndexOf('/') + 1);
    const data = readObject(await this.rest.get(`invites/${encodeURIComponent(code)}`), 'invite');
    return new Invite(this, { ...data, code });
  }

  fetchWebhook(id: string): Promise<Webhook> {
    return fetchWebhook(this, id);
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
    this.rooms.cache.clear();
    this.lanes.cache.clear();
    this.dms.cache.clear();
    this.emit(Events.ClientDestroy);
  }

  async #gatewayUrl(signal: AbortSignal): Promise<string> {
    if (this.#options.gatewayUrl !== undefined) return normalizeGatewayUrl(this.#options.gatewayUrl);
    return discoveredGatewayUrl(readString(await this.rest.get('bots/gateway', { signal }), 'url'), this.rest.apiUrl);
  }

  #createSession(url: string, token: string, signal: AbortSignal): Session {
    const { autoAcknowledgeReplay, replayReceiptStore } = this.#options;
    const [shardId] = this.shard;
    const loader = new RoomLoader(this, signal);
    const router = new EventRouter({ client: this, loader, signal, retriesReplay: autoAcknowledgeReplay === false });
    return new Session({
      url,
      token,
      intents: this.intents.bitfield,
      shard: this.shard,
      ackTimeoutMs: this.rest.requestTimeoutMs,
      ...(autoAcknowledgeReplay === undefined ? {} : { autoAcknowledgeReplay }),
      ...(replayReceiptStore ? { replayReceiptStore } : {}),
      load: () => loader.loadAll(),
      dispatch: (event) => router.dispatch(event),
      onReady: () => this.#onReady(),
      onResume: () => this.emit(Events.ShardResume, shardId),
      onDisconnect: (reason) => this.emit(Events.ShardDisconnect, reason, shardId),
      onEventError: (error, event) => this.#onEventError(error, event),
      onConnectionError: (error) => this.emit(Events.ShardError, toError(error), shardId),
    });
  }

  #onReady(): void {
    this.readyAt = new Date();
    this.emit(Events.ClientReady, this as unknown as Client<true>);
  }

  #onEventError(error: unknown, event: GatewayEvent): void {
    if (error instanceof VeiledError && ['EventProcessingFailed', 'ReplayAckFailed'].includes(error.code)) {
      this.emit(Events.ShardError, error, this.shard[0]);
      return;
    }
    this.emit(Events.Error, toError(error), event);
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}
