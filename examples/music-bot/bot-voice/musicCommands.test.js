import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { createMusicCommands } from './musicCommands.js';

function connectionFor(lane) {
  const connection = new EventEmitter();
  connection.lane = lane;
  connection.state = 'idle';
  connection.queue = { isEmpty: true };
  connection.join = vi.fn(async () => { connection.state = 'connected'; });
  connection.leave = vi.fn(async () => {
    connection.state = 'closed';
    connection.emit('stateChange', 'closed');
  });
  connection.stopPlayback = vi.fn();
  return connection;
}

describe('bot voice command lifecycle', () => {
  it('closes active voice sessions on gateway loss and waits for cleanup before accepting joins again', async () => {
    const lane = { id: 'lane-1', roomId: 'room-1', type: 'VOICE', name: 'Voice' };
    const connections = [];
    const createVoiceConnection = vi.fn((options) => {
      const connection = connectionFor(options.lane);
      connections.push(connection);
      return connection;
    });
    const api = {
      profile: vi.fn(async () => ({ user: { id: 'bot-1' } })),
      lane: vi.fn(async () => ({ roomId: 'room-1' })),
      roomLanes: vi.fn(async () => [lane]),
      request: vi.fn(async () => ({ users: [{ userId: 'author-1' }] })),
      sendEmbed: vi.fn(async () => ({ id: 'reply-1' })),
    };
    const music = createMusicCommands({ api, apiBase: 'https://api.example.test', token: 'token', gatewayUrl: 'wss://gateway.example.test', createVoiceConnection });
    const message = { laneId: 'text-lane-1', id: 'message-1', author: { id: 'author-1' } };

    await music.run('join', [], message);
    expect(connections[0].state).toBe('connected');

    await music.destroy();
    expect(connections[0].leave).toHaveBeenCalledOnce();
    await expect(music.run('join', [], message)).rejects.toThrow(/gateway is disconnected/i);

    await music.gatewayConnected();
    await music.run('join', [], message);
    expect(createVoiceConnection).toHaveBeenCalledTimes(2);
    expect(connections[1].state).toBe('connected');
    await music.destroy();
  });

  it('shares one in-flight cleanup across repeated gateway disconnects', async () => {
    const lane = { id: 'lane-1', roomId: 'room-1', type: 'VOICE', name: 'Voice' };
    let finishLeave;
    const connection = connectionFor(lane);
    connection.leave.mockImplementationOnce(() => new Promise((resolve) => { finishLeave = resolve; }));
    const api = {
      profile: vi.fn(async () => ({ user: { id: 'bot-1' } })),
      lane: vi.fn(async () => ({ roomId: 'room-1' })),
      roomLanes: vi.fn(async () => [lane]),
      request: vi.fn(async () => ({ users: [{ userId: 'author-1' }] })),
      sendEmbed: vi.fn(async () => ({ id: 'reply-1' })),
    };
    const music = createMusicCommands({
      api, apiBase: 'https://api.example.test', token: 'token', gatewayUrl: 'wss://gateway.example.test',
      createVoiceConnection: vi.fn(() => connection),
    });
    const message = { laneId: 'text-lane-1', id: 'message-1', author: { id: 'author-1' } };

    await music.run('join', [], message);
    const firstDisconnect = music.destroy();
    const secondDisconnect = music.destroy();
    await Promise.resolve();
    expect(connection.leave).toHaveBeenCalledOnce();

    let reenabled = false;
    const reconnect = music.gatewayConnected().then(() => { reenabled = true; });
    await Promise.resolve();
    expect(reenabled).toBe(false);
    finishLeave();
    await Promise.all([firstDisconnect, secondDisconnect, reconnect]);
    expect(reenabled).toBe(true);
  });
});
