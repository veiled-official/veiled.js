import { io, type Socket } from 'socket.io-client';
import { toAuthorization } from '../util/token.js';
import { VeiledError } from '../util/VeiledError.js';
import { EventDispatcher, type GatewayEvent } from './EventDispatcher.js';
import type { ReplayAckResult } from './ReplayAcknowledger.js';
import type { ReplayReceiptStore } from './ReplayReceipts.js';
import type { Shard } from './shard.js';

export type GatewayConnectionOptions = {
  url: string;
  token: string;
  intents: number;
  shard: Shard;
  onEvent: (event: GatewayEvent) => Promise<void>;
  onEventError: (error: unknown, event: GatewayEvent) => void;
  onConnectionError: (error: Error) => void;
  onDisconnect: (reason: string) => void;
  onReconnect: () => void;
  autoAcknowledgeReplay?: boolean;
  replayReceiptStore?: ReplayReceiptStore;
  ackTimeoutMs?: number;
  connectTimeoutMs?: number;
  rejoinDelayMs?: number;
};

const MAX_REJOIN_DELAY_MS = 60_000;

export class GatewayConnection {
  readonly #options: GatewayConnectionOptions;
  readonly #dispatcher: EventDispatcher;
  #socket: Socket | null = null;
  #abortConnect: ((error: Error) => void) | null = null;
  #rejoinTimer: NodeJS.Timeout | undefined;
  #rejoinAttempts = 0;

  constructor(options: GatewayConnectionOptions) {
    this.#options = options;
    this.#dispatcher = new EventDispatcher({
      handle: options.onEvent,
      onError: options.onEventError,
      sendAck: (eventId) => this.#sendAck(eventId),
      ...(options.autoAcknowledgeReplay === undefined ? {} : { autoAcknowledgeReplay: options.autoAcknowledgeReplay }),
      ...(options.replayReceiptStore ? { replayReceiptStore: options.replayReceiptStore } : {}),
    });
  }

  get connected(): boolean {
    return this.#socket?.connected ?? false;
  }

  async connect(): Promise<void> {
    if (this.#socket) throw new VeiledError('AlreadyLoggedIn', 'The gateway connection is already open.');
    const { url, token, intents, shard } = this.#options;
    const socket = io(url, {
      auth: { token: toAuthorization(token), intents, shard },
      transports: ['websocket', 'polling'],
      autoConnect: false,
      forceNew: true,
    });
    this.#socket = socket;
    socket.onAny((event: string, payload: unknown) => void this.#dispatcher.receive({ event, payload }));
    try {
      await this.#firstConnect(socket);
    } catch (error) {
      if (this.#socket === socket) this.disconnect();
      throw error;
    }
    this.#watch(socket);
  }

  disconnect(): void {
    const socket = this.#socket;
    this.#socket = null;
    clearTimeout(this.#rejoinTimer);
    this.#rejoinAttempts = 0;
    this.#dispatcher.resetAcknowledgements();
    this.#abortConnect?.(new VeiledError('LoginAborted', 'The client was destroyed before the gateway connected.'));
    socket?.off();
    socket?.offAny();
    socket?.disconnect();
  }

  retryReplay(eventId: string): Promise<void> {
    return this.#dispatcher.retryReplay(eventId);
  }

  acknowledgeReplay(eventId: string): Promise<void> {
    return this.#dispatcher.acknowledgeReplay(eventId);
  }

  async #firstConnect(socket: Socket): Promise<void> {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    const onError = (cause: Error) => reject(new VeiledError('GatewayConnectFailed', `The gateway refused the connection: ${cause.message}`, { cause }));
    const timer = setTimeout(
      () => reject(new VeiledError('GatewayConnectFailed', 'Timed out connecting to the Veiled gateway.')),
      this.#options.connectTimeoutMs ?? 30_000,
    );
    this.#abortConnect = reject;
    socket.once('connect', resolve);
    socket.once('connect_error', onError);
    socket.connect();
    try {
      await promise;
    } finally {
      clearTimeout(timer);
      this.#abortConnect = null;
      socket.off('connect', resolve);
      socket.off('connect_error', onError);
    }
  }

  #watch(socket: Socket): void {
    socket.on('connect', () => {
      this.#rejoinAttempts = 0;
      this.#options.onReconnect();
    });
    socket.on('disconnect', (reason) => {
      this.#dispatcher.resetAcknowledgements();
      this.#rejoinIfInactive(socket);
      this.#options.onDisconnect(reason);
    });
    socket.on('connect_error', (error) => {
      this.#rejoinIfInactive(socket);
      this.#options.onConnectionError(error);
    });
  }

  #rejoinIfInactive(socket: Socket): void {
    if (socket.active) return;
    const delay = Math.min((this.#options.rejoinDelayMs ?? 5_000) * 2 ** this.#rejoinAttempts, MAX_REJOIN_DELAY_MS);
    this.#rejoinAttempts += 1;
    clearTimeout(this.#rejoinTimer);
    this.#rejoinTimer = setTimeout(() => socket.connect(), delay);
  }

  async #sendAck(eventId: string): Promise<ReplayAckResult> {
    const socket = this.#socket;
    if (!socket?.connected) throw new VeiledError('GatewayDisconnected', 'The gateway is not connected.');
    return socket.timeout(this.#options.ackTimeoutMs ?? 15_000).emitWithAck('gateway:ack', { eventId });
  }
}
