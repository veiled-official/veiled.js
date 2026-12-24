import test from 'node:test';
import assert from 'node:assert/strict';
import { VeiledErelaManager } from './erelaCompat.js';
import { AudioSource } from './audioSource.js';

class FakeSession {
  constructor({ lane }) { this.lane = lane; this.source = null; this.calls = []; }
  async join() { this.joined = true; }
  play(query, callbacks) {
    this.calls.push({ query, callbacks });
    this.source = { pause: () => { this.source.paused = true; }, resume: () => { this.source.paused = false; }, stop: () => { this.source.stopped = true; } };
  }
  pausePlayback() { this.source.pause(); }
  resumePlayback() { this.source.resume(); }
  stopPlayback() { this.source?.stop(); this.source = null; }
  async leave() { this.left = true; }
}

const track = (id) => ({ title: `track-${id}`, uri: `https://youtube.com/watch?v=${id}`, duration: 60_000, author: 'artist', thumbnail: null });

function createManager(overrides = {}) {
  const sessions = [];
  const manager = new VeiledErelaManager({
    resolveLane: async (guild, voiceChannel) => ({ id: voiceChannel, roomId: guild, type: 'VOICE', name: 'music' }),
    searchTracks: async () => [track('first'), track('second')],
    createSession: (options) => { const session = new FakeSession(options); sessions.push(session); return session; },
    ...overrides,
  });
  return { manager, sessions };
}

test('emulates the sample command search result shapes and no-match result', async () => {
  const { manager } = createManager();
  const player = manager.create({ guild: 'room-1', voiceChannel: 'lane-1' });
  const result = await player.search('song name', { id: 'user-1' });
  assert.equal(result.loadType, 'SEARCH_RESULT');
  assert.equal(result.tracks[0].requester.id, 'user-1');
  assert.equal(result.tracks[0].query, result.tracks[0].uri);

  const empty = createManager({ searchTracks: async () => [] }).manager;
  assert.equal((await empty.search('unknown', null, { guild: 'room-1' })).loadType, 'NO_MATCHES');

  const playlist = await manager.search('https://www.youtube.com/watch?v=first&list=playlist', null, { guild: 'room-1' });
  assert.equal(playlist.loadType, 'PLAYLIST_LOADED');
  assert.equal(playlist.playlist.name, 'YouTube playlist');
});

test('connects through the injected Veiled room voice session and deduplicates concurrent connects', async () => {
  let joins = 0;
  const { manager } = createManager({ createSession: ({ lane }) => ({
    lane,
    async join() { joins += 1; await new Promise((resolve) => setTimeout(resolve, 5)); },
  }) });
  const player = manager.create({ guild: 'room-1', voiceChannel: 'lane-1' });
  await Promise.all([player.connect(), player.connect()]);
  assert.equal(joins, 1);
  assert.equal(player.state, 'CONNECTED');
});

test('plays queued tracks, preserves requester metadata, pauses/resumes, advances and emits erela-style events', async () => {
  const { manager, sessions } = createManager();
  const player = manager.create({ guild: 'room-1', voiceChannel: 'lane-1' });
  await player.connect();
  const results = await player.search('song', { id: 'requester' });
  player.queue.add(results.tracks);
  assert.equal(player.queue.size, 2);
  assert.equal(player.queue[0].title, 'track-first');
  const events = [];
  player.on('trackStart', (_, item) => events.push(`start:${item.title}`));
  player.on('trackEnd', (_, item, reason) => events.push(`end:${item.title}:${reason}`));
  await player.play();
  assert.equal(player.queue.current.title, 'track-first');
  assert.equal(player.queue.size, 1);
  sessions[0].calls[0].callbacks.onStart();
  player.pause(true);
  assert.equal(player.paused, true);
  assert.equal(sessions[0].source.paused, true);
  player.pause(false);
  assert.equal(player.paused, false);
  assert.equal(sessions[0].source.paused, false);
  sessions[0].calls[0].callbacks.onEnd();
  assert.equal(player.queue.current.title, 'track-second');
  assert.deepEqual(events, ['start:track-first', 'end:track-first:finished']);
});

test('implements queue mutation, skip, skipto, repeat, clear and destruction', async () => {
  const { manager } = createManager();
  const player = manager.create({ guild: 'room-1', voiceChannel: 'lane-1' });
  await player.connect();
  player.queue.add([track('a'), track('b'), track('c')]);
  assert.equal(player.queue.remove(1).title, 'track-b');
  player.queue.add(track('d'));
  player.queue.shuffle(() => 0);
  assert.equal(player.queue.size, 3);
  await player.play();
  const skipped = player.skipto(2);
  assert.equal(skipped.title, 'track-c');
  assert.equal(player.queue.current.title, 'track-a');
  player.setTrackRepeat(true);
  assert.equal(player.trackRepeat, true);
  player.queue.clear();
  assert.equal(player.queue.size, 0);
  await player.destroy();
  assert.equal(manager.players.has('room-1'), false);
});

test('explicitly rejects Lavalink-only DSP, seeking, volume, plugins and Discord voice packets', async () => {
  const { manager } = createManager();
  const player = manager.create({ guild: 'room-1', voiceChannel: 'lane-1' });
  assert.throws(() => player.setVolume(100), /no live gain stage/);
  assert.throws(() => player.seek(1000), /cannot seek/);
  assert.throws(() => player.setEQ({ band: 0, gain: 1 }), /no audio DSP/);
  assert.throws(() => manager.usePlugin({ constructor: { name: 'SpotifyPlugin' } }), /cannot run over the Veiled SFU/);
  assert.throws(() => manager.updateVoiceState({}), /own authenticated SFU signaling/);
  assert.throws(() => new VeiledErelaManager({ resolveLane: async () => null, plugins: [{ constructor: { name: 'SpotifyPlugin' } }] }), /cannot load erela.js plugin protocols/);
  assert.throws(() => new VeiledErelaManager({ resolveLane: async () => null, nodes: [{ identifier: 'discord-lavalink' }] }), /do not pass Lavalink node configuration/);
  await assert.rejects(player.search('https://open.spotify.com/track/abc'), /plugin resolution/);
});

test('failed volume and seek requests do not alter an active track or report fake state', async () => {
  const { manager, sessions } = createManager();
  const player = manager.create({ guild: 'room-1', voiceChannel: 'lane-1' });
  await player.connect();
  player.queue.add(track('current'));
  await player.play();

  const activeTrack = player.queue.current;
  const startedAt = player._startedAt;
  assert.equal(player.playing, true);
  assert.equal(player.volume, 100);
  assert.equal(sessions[0].calls.length, 1);

  assert.throws(() => player.setVolume(45), /no live gain stage/);
  assert.throws(() => player.seek(15_000), /cannot seek/);

  assert.equal(player.playing, true);
  assert.equal(player.paused, false);
  assert.equal(player.queue.current, activeTrack);
  assert.equal(player.volume, 100);
  assert.equal(player._startedAt, startedAt);
  assert.equal(sessions[0].calls.length, 1);
});

test('returns Lavalink-style LOAD_FAILED without hiding search provider errors', async () => {
  const { manager } = createManager({ searchTracks: async () => { throw new Error('provider offline'); } });
  const result = await manager.search('query', null, { guild: 'room-1' });
  assert.equal(result.loadType, 'LOAD_FAILED');
  assert.equal(result.exception.message, 'provider offline');
});

test('AudioSource pause/resume freezes the packet clock and resumes from its frame position', () => {
  const source = new AudioSource('unused');
  source.frameIndex = 30;
  source.clockStart = Date.now() - 600;
  source.tick = () => {};
  source.pause();
  assert.equal(source.manuallyPaused, true);
  source.resume();
  assert.equal(source.manuallyPaused, false);
  assert.ok(Math.abs((Date.now() - source.clockStart) - 600) < 50);
  source.stop();
});
