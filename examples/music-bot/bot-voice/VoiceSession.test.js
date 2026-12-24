import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceSession } from './VoiceSession.js';

class FakeEvent {
  constructor() { this.listeners = new Set(); }
  subscribe(listener) {
    this.listeners.add(listener);
    return { unSubscribe: () => this.listeners.delete(listener) };
  }
  execute(value) { for (const listener of this.listeners) listener(value); }
}

class FakeRemoteTrack {
  constructor(kind = 'audio') {
    this.kind = kind;
    this.onReceiveRtp = new FakeEvent();
  }
  receive(payload) { this.onReceiveRtp.execute({ payload: Buffer.from(payload) }); }
}

class FakePeerConnection {
  constructor() {
    this.iceGatheringState = 'complete';
    this.iceConnectionState = 'connected';
    this.signalingState = 'stable';
    this.iceGatheringStateChange = new FakeEvent();
    this.iceConnectionStateChange = new FakeEvent();
    this.transceivers = [];
    this.remoteTracks = [];
    this.ontrack = null;
  }
  addTransceiver(kind, options) {
    const transceiver = {
      kind,
      direction: options.direction,
      mid: '0',
      sender: { track: null, registerTrack: (track) => { transceiver.sender.track = track; } },
      receiver: { track: new FakeRemoteTrack(kind) },
    };
    this.transceivers.push(transceiver);
    return transceiver;
  }
  async createOffer() { return { type: 'offer', sdp: 'join-offer' }; }
  async setLocalDescription(description) {
    this.localDescription = { ...description };
    this.signalingState = description.type === 'offer' ? 'have-local-offer' : 'stable';
  }
  async setRemoteDescription(description) {
    this.remoteDescription = { ...description };
    if (description.type === 'answer') { this.signalingState = 'stable'; return; }
    this.signalingState = 'have-remote-offer';
    const track = new FakeRemoteTrack('audio');
    const transceiver = { mid: '1', receiver: { track } };
    this.transceivers.push(transceiver);
    this.remoteTracks.push(track);
    this.ontrack?.({ track, transceiver, receiver: transceiver.receiver, streams: [] });
  }
  async createAnswer() { return { type: 'answer', sdp: 'consume-answer' }; }
  getTransceivers() { return this.transceivers; }
  async close() { this.signalingState = 'closed'; }
}

class FakeSocket {
  constructor() {
    this.id = 'voice-socket-session';
    this.handlers = new Map();
    this.emitted = [];
    this.consumeTargets = [];
    this.counter = 0;
  }
  on(event, handler) {
    const handlers = this.handlers.get(event) ?? new Set();
    handlers.add(handler);
    this.handlers.set(event, handlers);
    if (event === 'connect') queueMicrotask(handler);
    return this;
  }
  off(event, handler) { this.handlers.get(event)?.delete(handler); return this; }
  emit(event, payload, callback) {
    this.emitted.push({ event, payload });
    if (event === 'voice:join-sfu') callback({ answerSdp: 'join-answer', sessionId: 'db-voice-session', existingProducers: [{ producerId: 'producer-existing', userId: 'speaker-1', trackId: 'audio-1', kind: 'audio', source: 'audio', mid: '0' }] });
    else if (event === 'voice:produce') callback({ success: true, producer: { producerId: 'producer-bot' } });
    else if (event === 'voice:consume') {
      const targetUserId = payload.targetUserId;
      this.consumeTargets.push(targetUserId);
      this.counter += 1;
      callback({
        offerSdp: `consume-offer-${this.counter}`,
        negotiationId: `negotiation-${this.counter}`,
        revision: this.counter,
        tracks: [{
          consumerMid: '1',
          producer: { producerId: `producer-${targetUserId}`, userId: targetUserId, trackId: `track-${targetUserId}`, kind: 'audio', source: 'audio', mid: '0' },
        }],
      });
    } else if (event === 'voice:consume-answer') callback({ success: true });
  }
  trigger(event, payload) { for (const handler of this.handlers.get(event) ?? []) handler(payload); }
  disconnect() { this.disconnected = true; }
}

function createSession() {
  const socket = new FakeSocket();
  const pc = new FakePeerConnection();
  const restCalls = [];
  const session = new VoiceSession({
    api: 'https://api.example.test/api/v1',
    gatewayUrl: 'https://ws.example.test',
    token: 'test-token',
    botUserId: 'bot-user',
    lane: { id: 'voice-lane', roomId: 'test-room', type: 'ROOM' },
    dependencies: {
      io: () => socket,
      createPeerConnection: () => pc,
      createMediaStreamTrack: () => ({ id: 'local-audio-track', writeRtp: () => undefined }),
      fetchIceServers: async () => [],
      fetch: async (url) => {
        restCalls.push(String(url));
        return { ok: true, json: async () => ({ success: true }) };
      },
    },
  });
  return { session, socket, pc, restCalls };
}

test('joins with existing producers, consumes the offer, answers it, and exposes Opus receive streams by speaker', async () => {
  const { session, socket, pc } = createSession();
  const received = session.receiver.subscribe('speaker-1');
  const chunk = new Promise((resolve, reject) => {
    received.once('data', resolve);
    received.once('error', reject);
  });

  await session.join();

  assert.deepEqual(socket.consumeTargets, ['speaker-1']);
  assert.ok(socket.emitted.some(({ event }) => event === 'voice:consume-answer'));
  assert.equal(pc.remoteDescription.sdp, 'consume-offer-1');
  pc.remoteTracks[0].receive(Buffer.from('opus-frame'));
  assert.deepEqual(await chunk, Buffer.from('opus-frame'));
  const ended = new Promise((resolve) => received.once('end', resolve));
  await session.leave();
  await ended;
  assert.equal(received.readableEnded || received.destroyed, true);
});

test('subscribes to new remote producers and ends the speaker stream when the producer closes', async () => {
  const { session, socket, pc } = createSession();
  await session.join();
  const received = session.receiver.subscribe('speaker-2');
  const chunk = new Promise((resolve, reject) => {
    received.once('data', resolve);
    received.once('error', reject);
  });
  socket.trigger('voice:new-producer', { producerId: 'producer-speaker-2', userId: 'speaker-2', trackId: 'audio-2', kind: 'audio', source: 'audio', mid: '0' });
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(socket.consumeTargets, ['speaker-1', 'speaker-2']);
  pc.remoteTracks.at(-1).receive(Buffer.from('remote-opus'));
  assert.deepEqual(await chunk, Buffer.from('remote-opus'));
  socket.trigger('voice:producer-closed', { producerId: 'producer-speaker-2', userId: 'speaker-2', kind: 'audio', source: 'audio' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(received.readableEnded, true);
  await session.leave();
});

test('rejects a consume response that attributes tracks to another user without applying its SDP', async () => {
  const { session, socket, pc } = createSession();
  await session.join();
  const previousRemoteDescription = pc.remoteDescription?.sdp;
  const originalEmit = socket.emit.bind(socket);
  socket.emit = (event, payload, callback) => {
    if (event === 'voice:consume') {
      callback({
        offerSdp: 'untrusted-offer', negotiationId: 'n-1', revision: 1,
        tracks: [{ consumerMid: '1', producer: { producerId: 'producer-other', userId: 'wrong-user', kind: 'audio', source: 'audio' } }],
      });
      return;
    }
    return originalEmit(event, payload, callback);
  };

  await assert.rejects(session.consumeTrack('speaker-2'), /unverified remote producer/);
  assert.equal(pc.remoteDescription?.sdp, previousRemoteDescription);
  await session.leave();
});
