import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { VeiledVoiceConnection } from './VeiledVoiceConnection.js';

function createFakeSession() {
  const session = new EventEmitter();
  session.join = vi.fn(async () => {});
  session.play = vi.fn();
  session.pausePlayback = vi.fn();
  session.resumePlayback = vi.fn();
  session.stopPlayback = vi.fn();
  session.leave = vi.fn(async () => session.onClose?.());
  return session;
}

describe('VeiledVoiceConnection lifecycle', () => {
  it('joins, plays, pauses, resumes, and leaves through one lifecycle API', async () => {
    const session = createFakeSession();
    const connection = new VeiledVoiceConnection({}, { createSession: () => session });
    const states = [];
    connection.on('stateChange', (state) => states.push(state));

    await connection.join();
    connection.play('https://audio.example/track');
    connection.pause();
    connection.resume();
    await connection.leave();

    expect(session.join).toHaveBeenCalledOnce();
    expect(session.play).toHaveBeenCalledWith('https://audio.example/track', undefined);
    expect(session.pausePlayback).toHaveBeenCalledOnce();
    expect(session.resumePlayback).toHaveBeenCalledOnce();
    expect(session.leave).toHaveBeenCalledOnce();
    expect(connection.state).toBe('closed');
    expect(states).toEqual(['connecting', 'connected', 'leaving', 'closed']);
  });

  it('deduplicates concurrent join calls', async () => {
    const session = createFakeSession();
    let finishJoin;
    session.join.mockImplementationOnce(() => new Promise((resolve) => { finishJoin = resolve; }));
    const createSession = vi.fn(() => session);
    const connection = new VeiledVoiceConnection({}, { createSession });

    const first = connection.join();
    const second = connection.join();
    await Promise.resolve();
    finishJoin();
    await expect(Promise.all([first, second])).resolves.toEqual([connection, connection]);
    expect(createSession).toHaveBeenCalledOnce();
    expect(session.join).toHaveBeenCalledOnce();
  });

  it('exposes the receive stream API from its active SFU session', async () => {
    const receiver = { subscribe: vi.fn() };
    const session = Object.assign(createFakeSession(), { receiver });
    const connection = new VeiledVoiceConnection({}, { createSession: () => session });

    expect(connection.receiver).toBeNull();
    await connection.join();
    expect(connection.receiver).toBe(receiver);
  });

  it('fails closed and cleans up after gateway loss without attempting an unsafe reconnect', async () => {
    const session = createFakeSession();
    const connection = new VeiledVoiceConnection({}, { createSession: () => session });
    const disconnect = vi.fn();
    connection.on('disconnect', disconnect);

    await connection.join();
    session.onGatewayDisconnect('transport close');
    await Promise.resolve();

    expect(connection.state).toBe('failed');
    expect(disconnect).toHaveBeenCalledWith('transport close');
    expect(session.stopPlayback).toHaveBeenCalledOnce();
    expect(session.leave).toHaveBeenCalledOnce();
    expect(() => connection.play('track')).toThrow(/not connected/i);
    await expect(connection.join()).rejects.toThrow(/create a new voice connection/i);
  });

  it('cleans up a session when initial joining fails', async () => {
    const session = createFakeSession();
    session.join.mockRejectedValueOnce(new Error('permission denied'));
    const connection = new VeiledVoiceConnection({}, { createSession: () => session });

    await expect(connection.join()).rejects.toThrow('permission denied');
    expect(session.leave).toHaveBeenCalledOnce();
    expect(connection.state).toBe('failed');
  });

  it('preserves the original error if creating the native session fails', async () => {
    const connection = new VeiledVoiceConnection({}, {
      createSession: vi.fn(async () => { throw new Error('native transport unavailable'); }),
    });

    await expect(connection.join()).rejects.toThrow('native transport unavailable');
    expect(connection.state).toBe('failed');
  });
});
