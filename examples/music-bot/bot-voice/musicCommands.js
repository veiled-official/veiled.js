import { failure, info, success } from '../bot-example/embeds.js';
import { fetchTrackInfo } from './audioSource.js';
import { createPlayback } from './playback.js';
import { createQueuePaginator } from './queuePaginator.js';
import { resolveTrackInput } from './resolveTrack.js';
import { VeiledVoiceConnection } from './VeiledVoiceConnection.js';

export const MUSIC_COMMAND_LIST = [
  { name: 'join', description: 'Join the voice channel you are in' },
  { name: 'play', usage: 'play <url or search>', description: 'Play or queue a YouTube or Spotify track, or a search' },
  { name: 'queue', description: 'Show the queue. Use the arrow reactions to change pages' },
  { name: 'skip', description: 'Skip the current track' },
  { name: 'stop', description: 'Stop playback and clear the queue' },
  { name: 'leave', description: 'Leave the voice channel' },
];

export function createMusicCommands({ api, apiBase, token, gatewayUrl, createVoiceConnection }) {
  const sessions = new Map();
  const playback = createPlayback({ api });
  let gatewayAvailable = true;
  let cleanupPromise = Promise.resolve();
  let cleanupInProgress = false;

  async function assertGatewayAvailable() {
    await cleanupPromise;
    if (!gatewayAvailable) throw new Error('The bot gateway is disconnected; voice commands are paused until it reconnects.');
  }

  let botUserId;
  const getBotUserId = async () => {
    botUserId ??= (await api.profile())?.user?.id;
    return botUserId;
  };

  const paginator = createQueuePaginator({
    api,
    getQueue: (roomId) => sessions.get(roomId)?.queue,
    getBotUserId,
  });

  const reply = (message, embed) => api.sendEmbed(message.laneId, embed, message.id);

  async function roomIdOf(message) {
    const lane = await api.lane(message.laneId);
    if (!lane?.roomId) throw new Error('Could not determine the room.');
    return lane.roomId;
  }

  async function findAuthorVoiceLane(message, roomId) {
    const authorId = message.author?.id ?? message.userId ?? message.authorId;
    const lanes = (await api.roomLanes(roomId)).filter((lane) => lane.type === 'VOICE' || lane.type === 'STAGE');
    for (const lane of lanes) {
      const states = await api.request(`/lanes/${lane.id}/voice-states`).catch(() => null);
      if (states?.users?.some((user) => user.userId === authorId)) return { ...lane, roomId };
    }
    return null;
  }

  async function ensureSession(message) {
    await assertGatewayAvailable();
    const roomId = await roomIdOf(message);
    const existing = sessions.get(roomId);
    if (existing) {
      if (existing.state === 'connecting') throw new Error('A voice connection is already being established. Try the command again in a moment.');
      if (existing.state !== 'connected') throw new Error('The previous voice session is not connected. Run !leave to finish cleanup before joining again.');
      return existing;
    }

    const lane = await findAuthorVoiceLane(message, roomId);
    if (!lane) throw new Error('Join a voice channel first, then run the command again.');

    const createConnection = createVoiceConnection || ((options) => new VeiledVoiceConnection(options));
    const session = createConnection({ api: apiBase, gatewayUrl, token, botUserId: await getBotUserId(), lane });
    sessions.set(roomId, session);
    session.on('stateChange', (state) => {
      if (state === 'closed' && sessions.get(roomId) === session) sessions.delete(roomId);
    });
    try {
      await session.join();
    } catch (error) {
      if (sessions.get(roomId) === session) sessions.delete(roomId);
      throw new Error(`Could not join ${lane.name}: ${error.message}`, { cause: error });
    }
    return session;
  }

  async function existingSession(message) {
    await assertGatewayAvailable();
    const session = sessions.get(await roomIdOf(message));
    if (session && session.state !== 'connected') throw new Error('The voice session is not connected. Run !leave to finish cleanup before joining again.');
    return session;
  }

  const handlers = {
    async join(message) {
      const session = await ensureSession(message);
      await reply(message, success({ title: 'Joined', description: session.lane.name }));
    },

    async play(message, args) {
      const input = args.join(' ').trim();
      if (!input) throw new Error('Usage: !play <url or search terms>');
      const session = await ensureSession(message);

      const loading = await reply(message, info({ title: 'Loading', description: input }));
      try {
        const resolved = await resolveTrackInput(input);
        const details = await fetchTrackInfo(resolved.query).catch(() => null);
        await playback.enqueue(session, {
          query: resolved.query,
          title: resolved.label ?? details?.title ?? input,
          duration: details?.duration ?? null,
          requestedBy: message.author?.displayName || message.author?.username || 'Unknown',
          statusMessageId: loading?.id,
        });
      } catch (error) {
        if (loading?.id) await api.editEmbed(loading.id, failure(error.message));
        else throw error;
      }
    },

    async queue(message) {
      const roomId = await roomIdOf(message);
      const session = sessions.get(roomId);
      if (!session || session.queue.isEmpty) throw new Error('The queue is empty.');
      await paginator.open(message, roomId, session.queue);
    },

    async skip(message) {
      const session = await existingSession(message);
      const skipped = session ? await playback.skip(session) : null;
      if (!skipped) throw new Error('Nothing is playing.');
      await reply(message, info({ description: `Skipped **${skipped.title}**.` }));
    },

    async stop(message) {
      const session = await existingSession(message);
      if (!session || session.queue.isEmpty) throw new Error('Nothing is playing.');
      const { removed } = await playback.stopAll(session);
      await reply(message, info({ description: removed ? `Playback stopped. Cleared ${removed} queued.` : 'Playback stopped.' }));
    },

    async leave(message) {
      const roomId = await roomIdOf(message);
      const session = sessions.get(roomId);
      if (!session) throw new Error('I am not in a voice channel.');
      sessions.delete(roomId);
      await playback.stopAll(session);
      await session.leave();
      await reply(message, info({ description: 'Left the voice channel.' }));
    },
  };

  return {
    run: (name, args, message) => handlers[name](message, args),
    onReaction: (event) => paginator.onReaction(event),
    destroy: async () => {
      gatewayAvailable = false;
      if (cleanupInProgress) return cleanupPromise;
      const active = [...sessions.values()];
      sessions.clear();
      cleanupInProgress = true;
      cleanupPromise = Promise.all(active.map((session) => session.leave().catch(() => {})))
        .finally(() => { cleanupInProgress = false; });
      await cleanupPromise;
    },
    gatewayConnected: async () => {
      await cleanupPromise;
      gatewayAvailable = true;
    },
  };
}
