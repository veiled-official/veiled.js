import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';

const UNSUPPORTED = new Set(['spotify', 'deezer', 'apple', 'facebook', 'soundcloud', 'http']);

function unsupported(method, detail) {
  return new Error(`Erela compatibility does not support ${method}: ${detail}`);
}

function sourceOf(input) {
  try { return new URL(input).hostname.toLowerCase(); } catch { return null; }
}

function assertSupportedSource(query) {
  const host = sourceOf(query);
  if (!host) return;
  const provider = host.includes('spotify') ? 'spotify'
    : host.includes('deezer') ? 'deezer'
      : host.includes('apple') ? 'apple'
        : host.includes('facebook') ? 'facebook'
          : host.includes('soundcloud') ? 'soundcloud'
            : null;
  if (provider && UNSUPPORTED.has(provider)) {
    throw unsupported(`${provider} plugin resolution`, 'use a direct media URL or a YouTube search instead.');
  }
}

function toLoadResult(tracks, query) {
  if (!tracks.length) return { loadType: 'NO_MATCHES', tracks: [], playlist: null };
  let isPlaylist = false;
  try { isPlaylist = Boolean(new URL(query).searchParams.get('list')) && tracks.length > 1; } catch {}
  return {
    loadType: isPlaylist ? 'PLAYLIST_LOADED' : tracks.length > 1 ? 'SEARCH_RESULT' : 'TRACK_LOADED',
    tracks,
    playlist: isPlaylist ? { name: 'YouTube playlist' } : null,
  };
}

function spawnJson(args, { timeoutMs = 20_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('yt-dlp search timed out.'));
    }, timeoutMs);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 && !stdout.trim()) return reject(new Error(stderr.trim() || `yt-dlp exited ${code}.`));
      try { resolve(JSON.parse(stdout)); }
      catch { reject(new Error('yt-dlp returned invalid search results.')); }
    });
  });
}

export async function searchYtDlp(query, { limit = 5 } = {}) {
  assertSupportedSource(query);
  const isUrl = /^https?:\/\//i.test(query);
  const search = isUrl ? query : `ytsearch${limit}:${query}`;
  const result = await spawnJson(['--no-warnings', '--quiet', '--flat-playlist', '--playlist-end', String(isUrl ? 50 : limit), '--dump-single-json', '--no-simulate', search]);
  const entries = result.entries?.length ? result.entries : [result];
  return entries.filter((entry) => entry && (entry.url || entry.webpage_url || entry.id)).map((entry) => ({
    title: entry.title || entry.fulltitle || 'Untitled track',
    uri: entry.webpage_url || entry.original_url || (/^https?:\/\//i.test(entry.url || '') ? entry.url : null) || (entry.id ? `https://www.youtube.com/watch?v=${entry.id}` : null),
    identifier: entry.id ?? null,
    author: entry.uploader || entry.channel || 'Unknown artist',
    duration: Number.isFinite(entry.duration) ? Math.round(entry.duration * 1000) : null,
    thumbnail: entry.thumbnail || entry.thumbnails?.at(-1)?.url || null,
    isStream: !Number.isFinite(entry.duration),
    sourceName: entry.extractor_key || entry.extractor || 'yt-dlp',
  })).filter((track) => track.uri);
}

class CompatQueue {
  constructor(player) {
    this.player = player;
    this.current = null;
    this.previous = null;
    this.upcoming = [];
  }
  get size() { return this.upcoming.length; }
  get length() { return this.upcoming.length; }
  get isEmpty() { return !this.current && this.upcoming.length === 0; }
  [Symbol.iterator]() { return this.upcoming[Symbol.iterator](); }
  add(tracks) {
    const values = Array.isArray(tracks) ? tracks : [tracks];
    if (this.upcoming.length + values.length > this.player.maxQueueLength) throw new Error(`The queue is full (${this.player.maxQueueLength} tracks).`);
    this.upcoming.push(...values);
    return this;
  }
  remove(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.upcoming.length) throw new RangeError('Queue index is out of range.');
    return this.upcoming.splice(index, 1)[0];
  }
  clear() { const removed = this.upcoming; this.upcoming = []; return removed; }
  shuffle(random = Math.random) {
    for (let i = this.upcoming.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [this.upcoming[i], this.upcoming[j]] = [this.upcoming[j], this.upcoming[i]];
    }
    return this;
  }
  next() { return this.upcoming.shift() ?? null; }
}

for (let index = 0; index < 100; index += 1) {
  Object.defineProperty(CompatQueue.prototype, index, { get() { return this.upcoming[index]; }, configurable: true });
}

export class VeiledErelaPlayer extends EventEmitter {
  constructor(manager, options) {
    super();
    this.manager = manager;
    this.guild = options.guild;
    this.voiceChannel = options.voiceChannel;
    this.textChannel = options.textChannel;
    this.selfDeafen = options.selfDeafen ?? true;
    this.state = 'DISCONNECTED';
    this.queue = new CompatQueue(this);
    this.maxQueueLength = manager.maxQueueLength;
    this.paused = false;
    this.playing = false;
    this._position = 0;
    this.volume = 100;
    this.trackRepeat = false;
    this.queueRepeat = false;
    this.destroyed = false;
    this._settings = new Map();
    this._voiceSession = null;
    this._startedAt = null;
  }

  async connect() {
    if (this.destroyed) throw new Error('Player has been destroyed.');
    if (this.state === 'CONNECTED') return this;
    if (this._connectPromise) return this._connectPromise;
    this.state = 'CONNECTING';
    this._connectPromise = (async () => {
      try {
        const lane = await this.manager.resolveLane(this.guild, this.voiceChannel);
        if (!lane || !['VOICE', 'STAGE'].includes(lane.type)) throw new Error('Veiled voice compatibility requires a room voice or stage lane.');
        const session = this.manager.createSession({ lane });
        await session.join();
        this._voiceSession = session;
        session.onClose = () => {
          if (this.destroyed) return;
          this.state = 'DISCONNECTED';
          this.playing = false;
          this.paused = false;
          this.manager.emit('playerDisconnect', this, this.queue.current);
        };
        this.state = 'CONNECTED';
        this.emit('connection', this);
        return this;
      } catch (error) {
        this.state = 'DISCONNECTED';
        throw error;
      } finally {
        this._connectPromise = null;
      }
    })();
    return this._connectPromise;
  }

  async search(query, requester) {
    if (this.destroyed) throw new Error('Player has been destroyed.');
    assertSupportedSource(query);
    try {
      const tracks = await this.manager.searchTracks(query, { limit: this.manager.searchLimit });
      const normalized = tracks.map((track) => ({ ...track, query: track.query || track.uri, requester, track: null }));
      return toLoadResult(normalized, query);
    } catch (error) {
      this.manager.emit('trackError', this, null, error);
      return { loadType: 'LOAD_FAILED', tracks: [], playlist: null, exception: { message: error.message } };
    }
  }

  play(track = null) {
    if (this.destroyed) throw new Error('Player has been destroyed.');
    if (!this._voiceSession || this.state !== 'CONNECTED') throw new Error('Connect to a Veiled voice lane before playback.');
    const selected = track || this.queue.next();
    if (!selected) throw new Error('There is no track queued.');
    if (this.queue.current && this.queue.current !== selected) this.queue.previous = this.queue.current;
    this.queue.current = selected;
    this.paused = false;
    this.playing = true;
    this._position = 0;
    this._startedAt = Date.now();
    this._voiceSession.play(selected.uri || selected.query, {
      onStart: () => {
        this.emit('trackStart', this, selected);
        this.manager.emit('trackStart', this, selected);
      },
      onEnd: () => this._onTrackEnd(selected),
      onError: (error) => {
        this.emit('trackError', this, selected, error);
        this.manager.emit('trackError', this, selected, error);
        void this._onTrackEnd(selected, true);
      },
    });
    return Promise.resolve(this);
  }

  async _onTrackEnd(track, failed = false) {
    if (this.queue.current !== track) return;
    this._position = 0;
    this.playing = false;
    this.paused = false;
    if (!failed && this.trackRepeat) {
      this.play(track);
      return;
    }
    this.queue.previous = track;
    this.queue.current = null;
    this.emit('trackEnd', this, track, failed ? 'loadFailed' : 'finished');
    this.manager.emit('trackEnd', this, track, failed ? 'loadFailed' : 'finished');
    const next = this.queue.next();
    if (next) await this.play(next);
    else if (this.queueRepeat && this.queue.previous) {
      this.queue.add(this.queue.previous);
      await this.play();
    } else {
      this.emit('queueEnd', this, track);
      this.manager.emit('queueEnd', this, track);
    }
  }

  pause(paused = true) {
    if (!this._voiceSession?.source) throw new Error('Nothing is playing.');
    if (paused === this.paused) return this;
    const currentPosition = this.position;
    this.paused = paused;
    this.playing = !paused;
    if (paused) {
      this._position = currentPosition;
      this._startedAt = null;
      this._voiceSession.pausePlayback();
    } else {
      this._startedAt = Date.now();
      this._voiceSession.resumePlayback();
    }
    this.emit(paused ? 'trackPause' : 'trackResume', this, this.queue.current);
    return this;
  }

  setVolume(_volume) {
    throw unsupported('setVolume', 'the current SFU client emits pre-encoded Opus and has no live gain stage.');
  }
  seek(_position) {
    throw unsupported('seek', 'the current decoder cannot seek and restart at an exact source timestamp.');
  }
  setEQ(..._bands) {
    throw unsupported('setEQ', 'the current SFU client has no audio DSP/equalizer stage.');
  }
  set(key, value) { this._settings.set(key, value); return this; }
  get(key) { return this._settings.get(key); }
  get position() {
    if (!this.playing || !this._startedAt) return this._position;
    return this._position + Date.now() - this._startedAt;
  }
  setVoiceChannel(channelId) {
    if (channelId !== this.voiceChannel) throw unsupported('setVoiceChannel', 'moving a joined bot session requires leave and a new authorized voice join.');
    return this;
  }
  skip() {
    if (!this.queue.current) return null;
    const current = this.queue.current;
    this._voiceSession?.stopPlayback();
    this.queue.current = null;
    this.playing = false;
    this.paused = false;
    this.queue.previous = current;
    this.emit('trackEnd', this, current, 'replaced');
    const next = this.queue.next();
    if (next) void this.play(next);
    return current;
  }
  skipto(position) {
    if (!Number.isInteger(position) || position < 1 || position > this.queue.upcoming.length) throw new RangeError('Queue position is out of range.');
    for (let index = 1; index < position; index += 1) this.queue.remove(0);
    return this.skip();
  }
  setTrackRepeat(enabled) { this.trackRepeat = Boolean(enabled); return this; }
  destroy() {
    if (this.destroyed) return Promise.resolve();
    this.destroyed = true;
    this.state = 'DISCONNECTED';
    this.playing = false;
    this.paused = false;
    const leaveResult = this._voiceSession?.leave();
    this._voiceSession = null;
    this.manager.players.delete(this.guild);
    this.emit('destroy', this);
    this.manager.emit('playerDestroy', this);
    return Promise.resolve(leaveResult);
  }
}

export class VeiledErelaManager extends EventEmitter {
  constructor({ api, apiBase, gatewayUrl, token, botUserId, resolveLane, searchTracks = searchYtDlp, createSession, maxQueueLength = 50, searchLimit = 5, plugins = [], nodes = [] } = {}) {
    super();
    if (typeof resolveLane !== 'function') throw new TypeError('resolveLane(guildId, voiceChannelId) is required.');
    if (plugins.length) throw unsupported('Lavalink source plugins', 'Veiled uses yt-dlp and cannot load erela.js plugin protocols.');
    if (nodes.length) throw unsupported('Lavalink nodes', 'Veiled playback uses its own SFU; do not pass Lavalink node configuration.');
    this.api = api;
    this.apiBase = apiBase;
    this.gatewayUrl = gatewayUrl;
    this.token = token;
    this.botUserId = botUserId;
    this.resolveLane = resolveLane;
    this.searchTracks = searchTracks;
    this.createSession = createSession || (({ lane }) => new DeferredVoiceSession({ api: apiBase, gatewayUrl, token, botUserId, lane }));
    this.maxQueueLength = maxQueueLength;
    this.searchLimit = searchLimit;
    this.players = new Map();
  }
  create(options) {
    if (!options?.guild || !options?.voiceChannel) throw new TypeError('guild and voiceChannel are required.');
    if (this.players.has(options.guild)) throw new Error(`A player already exists for ${options.guild}.`);
    const player = new VeiledErelaPlayer(this, options);
    this.players.set(options.guild, player);
    return player;
  }
  get(guildId) { return this.players.get(guildId) || null; }
  async search(query, requester, { guild } = {}) {
    if (!guild) throw new TypeError('A guild ID is required to search tracks.');
    assertSupportedSource(query);
    try {
      const tracks = await this.searchTracks(query, { limit: this.searchLimit });
      const normalized = tracks.map((track) => ({ ...track, query: track.query || track.uri, requester, track: null }));
      return toLoadResult(normalized, query);
    } catch (error) {
      return { loadType: 'LOAD_FAILED', tracks: [], playlist: null, exception: { message: error.message } };
    }
  }
  usePlugin(plugin) {
    const name = plugin?.constructor?.name || 'unknown';
    throw unsupported(`${name} plugin`, 'Lavalink source plugins cannot run over the Veiled SFU adapter.');
  }
  init() { return this; }
  updateVoiceState() { throw unsupported('Discord voice-state packets', 'Veiled uses its own authenticated SFU signaling events.'); }
}

class DeferredVoiceSession {
  constructor(options) { this.options = options; this.session = null; this.loadPromise = null; }
  async join() {
    if (!this.loadPromise) {
      this.loadPromise = import('./VoiceSession.js').then(({ VoiceSession }) => {
        this.session = new VoiceSession(this.options);
        return this.session;
      });
    }
    await (await this.loadPromise).join();
  }
  get source() { return this.session?.source ?? null; }
  play(...args) { if (!this.session) throw new Error('Voice session is not connected.'); return this.session.play(...args); }
  pausePlayback(...args) { return this.session?.pausePlayback(...args); }
  resumePlayback(...args) { return this.session?.resumePlayback(...args); }
  stopPlayback(...args) { return this.session?.stopPlayback(...args); }
  leave(...args) { return this.session?.leave(...args); }
}

export function createErelaCompat(options) {
  return new VeiledErelaManager(options);
}
