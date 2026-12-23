import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { io } = vi.hoisted(() => ({ io: vi.fn() }));
vi.mock('socket.io-client', () => ({ io }));

import { GatewayConnection, type GatewayConnectionOptions } from '../src/gateway/GatewayConnection.js';
import type { ReplayReceiptStore } from '../src/index.js';
import { FakeSocket } from './support/FakeSocket.js';
import { token } from './support/token.js';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const replayed = (id: string) => ({ gateway_event_id: id, gateway_event_replayed: true });
const live = (id: string) => ({ gateway_event_id: id, gateway_event_replayed: false });

let socket: FakeSocket;
beforeEach(() => {
  socket = new FakeSocket();
  io.mockReset().mockImplementation(() => socket);
});
afterEach(() => void vi.useRealTimers());

function createGateway(options: Partial<GatewayConnectionOptions> = {}) {
  const handler = vi.fn(async (): Promise<void> => undefined);
  const errors = vi.fn();
  const gateway = new GatewayConnection({
    url: 'https://ws.example.test', token, intents: 4, shard: [1, 2],
    onEvent: handler, onEventError: errors, onConnectionError: vi.fn(), onDisconnect: vi.fn(), onReconnect: vi.fn(),
    ...options,
  });
  return { gateway, handler, errors };
}

async function connected(options: Partial<GatewayConnectionOptions> = {}) {
  const setup = createGateway(options);
  await setup.gateway.connect();
  return setup;
}

function memoryStore() {
  const receipts = new Set<string>();
  const store: ReplayReceiptStore = {
    hasHandled: async (id) => receipts.has(id),
    markHandled: vi.fn(async (id: string) => void receipts.add(id)),
  };
  return { receipts, store };
}

describe('GatewayConnection', () => {
  it('connects with the token, intents and shard', async () => {
    await connected();
    expect(io).toHaveBeenCalledWith('https://ws.example.test', expect.objectContaining({ auth: { token: `Bot ${token}`, intents: 4, shard: [1, 2] } }));
  });

  it('reports a refused first connection', async () => {
    socket.connect = () => {
      socket.emit('connect_error', new Error('Invalid bot token'));
      return socket;
    };
    const { gateway } = createGateway();
    await expect(gateway.connect()).rejects.toMatchObject({ code: 'GatewayConnectFailed', message: expect.stringContaining('Invalid bot token') });
    expect(gateway.connected).toBe(false);
  });

  it('stops a connection attempt on a timeout or a disconnect', async () => {
    socket.connect = () => socket;
    await expect(createGateway({ connectTimeoutMs: 5 }).gateway.connect()).rejects.toThrow(/Timed out/);
    const { gateway } = createGateway();
    const attempt = gateway.connect();
    gateway.disconnect();
    await expect(attempt).rejects.toMatchObject({ code: 'LoginAborted' });
  });

  it('joins again with a longer delay each time when Socket.IO stops', async () => {
    vi.useFakeTimers();
    const { gateway } = await connected({ rejoinDelayMs: 100 });
    const connect = vi.spyOn(socket, 'connect').mockImplementation(() => socket);
    socket.active = false;
    socket.emit('disconnect', 'io server disconnect');
    await vi.advanceTimersByTimeAsync(100);
    expect(connect).toHaveBeenCalledTimes(1);
    socket.emit('connect_error', new Error('shard is already connected'));
    await vi.advanceTimersByTimeAsync(199);
    expect(connect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connect).toHaveBeenCalledTimes(2);
    socket.emit('connect_error', new Error('shard is already connected'));
    gateway.disconnect();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(connect).toHaveBeenCalledTimes(2);
  });
});

describe('gateway replay', () => {
  it('does not handle a live event again when it is replayed', async () => {
    const { handler } = await connected();
    socket.receive('MESSAGE_CREATE', live('a'));
    socket.receive('MESSAGE_CREATE', live('a'));
    await settle();
    expect(socket.acknowledged).toEqual([]);
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(handler).toHaveBeenCalledOnce();
    expect(socket.acknowledged).toEqual(['a']);
  });

  it('acknowledges once, after the handler finishes, for duplicates in flight', async () => {
    const work = Promise.withResolvers<void>();
    const { handler } = await connected();
    handler.mockReturnValueOnce(work.promise);
    socket.receive('MESSAGE_CREATE', live('a'));
    socket.receive('MESSAGE_CREATE', replayed('a'));
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(socket.acknowledged).toEqual([]);
    work.resolve();
    await settle();
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(handler).toHaveBeenCalledOnce();
    expect(socket.acknowledged).toEqual(['a']);
  });

  it('acknowledges a failed replay, then reports the failure, so later replays continue', async () => {
    const order: string[] = [];
    const { handler } = await connected({ onEventError: (error) => void order.push((error as Error).message) });
    handler.mockRejectedValueOnce(new Error('listener failed'));
    socket.answerAck = async (id) => {
      await settle();
      order.push(`ack ${id}`);
      return { success: true };
    };
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await vi.waitFor(() => expect(order).toEqual(['ack a', 'listener failed']));
    socket.receive('MESSAGE_CREATE', replayed('a'));
    socket.receive('MESSAGE_CREATE', replayed('b'));
    await vi.waitFor(() => expect(order).toEqual(['ack a', 'listener failed', 'ack b']));
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('reports both failures when a listener and its acknowledgement fail', async () => {
    const { handler, errors } = await connected();
    handler.mockRejectedValueOnce(new Error('listener failed'));
    socket.answerAck = async () => ({ success: false, error: 'cursor write failed' });
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(errors.mock.calls.map(([error]) => error.message)).toEqual(['cursor write failed', 'listener failed']);
  });

  it('does not run a failed live event again when it is replayed', async () => {
    const { handler, errors } = await connected();
    handler.mockRejectedValueOnce(new Error('listener failed'));
    socket.receive('MESSAGE_CREATE', live('a'));
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(handler).toHaveBeenCalledOnce();
    expect(errors).toHaveBeenCalledOnce();
    expect(socket.acknowledged).toEqual(['a']);
  });

  it('lets a manual bot retry a failed replay before it acknowledges', async () => {
    const { gateway, handler, errors } = await connected({ autoAcknowledgeReplay: false });
    handler.mockRejectedValueOnce(new Error('first')).mockRejectedValueOnce(new Error('second'));
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(errors).toHaveBeenCalledOnce();
    await expect(gateway.retryReplay('a')).rejects.toThrow('second');
    expect(socket.acknowledged).toEqual([]);
    await gateway.retryReplay('a');
    await gateway.acknowledgeReplay('a');
    expect(socket.acknowledged).toEqual(['a']);
    await expect(gateway.retryReplay('a')).rejects.toMatchObject({ code: 'ReplayNotFound' });
  });

  it.each([
    ['rejects', async () => ({ success: false, error: 'cursor write failed' })],
    ['loses', async () => { throw new Error('ack timeout'); }],
  ])('repeats only the acknowledgement when the server %s it', async (_name, answer) => {
    const { handler, errors } = await connected();
    socket.answerAck = answer;
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(errors.mock.calls[0]![0]).toMatchObject({ code: 'ReplayAckFailed' });
    socket.answerAck = async () => ({ success: true });
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(handler).toHaveBeenCalledOnce();
    expect(socket.acknowledged).toEqual(['a', 'a']);
  });

  it('sends an acknowledgement again after a disconnect', async () => {
    const { gateway } = await connected();
    const answers = [Promise.withResolvers<{ success: boolean }>(), Promise.withResolvers<{ success: boolean }>()];
    let index = 0;
    socket.answerAck = () => answers[index++]!.promise;
    const first = gateway.acknowledgeReplay('a');
    await settle();
    socket.emit('disconnect', 'transport close');
    const second = gateway.acknowledgeReplay('a');
    await settle();
    expect(socket.acknowledged).toEqual(['a', 'a']);
    for (const answer of answers) answer.resolve({ success: true });
    await Promise.all([first, second]);
  });

  it('supports manual acknowledgement, also from inside the handler', async () => {
    const { gateway } = await connected({ autoAcknowledgeReplay: false });
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(socket.acknowledged).toEqual([]);
    await gateway.acknowledgeReplay('a');
    expect(socket.acknowledged).toEqual(['a']);
    gateway.disconnect();

    socket = new FakeSocket();
    const automatic: GatewayConnection = (await connected({ onEvent: () => automatic.acknowledgeReplay('b') })).gateway;
    socket.receive('MESSAGE_CREATE', replayed('b'));
    await settle();
    expect(socket.acknowledged).toEqual(['b']);
  });

  it('delivers a replay gap notice like any other event', async () => {
    const { handler } = await connected();
    socket.receive('BOT_GATEWAY_REPLAY_GAP', { reason: 'RETENTION_EXPIRED' });
    expect(handler).toHaveBeenCalledWith({ event: 'BOT_GATEWAY_REPLAY_GAP', payload: { reason: 'RETENTION_EXPIRED' } });
  });
});

describe('replay receipts', () => {
  it('skips the handler after a restart when an acknowledgement was lost', async () => {
    const { receipts, store } = memoryStore();
    const first = await connected({ replayReceiptStore: store });
    socket.answerAck = async () => { throw new Error('ack lost'); };
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(receipts.has('a')).toBe(true);
    first.gateway.disconnect();

    socket = new FakeSocket();
    const second = await connected({ replayReceiptStore: store });
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(second.handler).not.toHaveBeenCalled();
    expect(socket.acknowledged).toEqual(['a']);
  });

  it('handles an event once when a duplicate arrives during the store lookup', async () => {
    const lookup = Promise.withResolvers<boolean>();
    const { store } = memoryStore();
    store.hasHandled = () => lookup.promise;
    const { handler } = await connected({ replayReceiptStore: store });
    socket.receive('MESSAGE_CREATE', live('a'));
    socket.receive('MESSAGE_CREATE', replayed('a'));
    lookup.resolve(false);
    await settle();
    expect(handler).toHaveBeenCalledOnce();
    expect(store.markHandled).toHaveBeenCalledOnce();
    expect(socket.acknowledged).toEqual(['a']);
  });

  it('does not acknowledge until the receipt is saved', async () => {
    const { store } = memoryStore();
    vi.mocked(store.markHandled).mockRejectedValueOnce(new Error('store unavailable'));
    const { handler, errors } = await connected({ replayReceiptStore: store });
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(errors).toHaveBeenCalledOnce();
    expect(socket.acknowledged).toEqual([]);
    socket.receive('MESSAGE_CREATE', replayed('a'));
    await settle();
    expect(handler).toHaveBeenCalledOnce();
    expect(socket.acknowledged).toEqual(['a']);
  });
});
