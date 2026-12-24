import { failure, field, info } from '../bot-example/embeds.js';

const trackFields = (track, extra = []) => [
  field('Length', track.duration ?? 'unknown'),
  field('Requested by', track.requestedBy),
  ...extra,
];

export function createPlayback({ api }) {
  async function setStatus(track, embed) {
    if (track.statusMessageId) await api.editEmbed(track.statusMessageId, embed).catch(() => {});
  }

  function start(session, track) {
    session.queue.current = track;
    session.play(track.query, {
      onStart: () => setStatus(track, info({
        title: 'Now playing',
        description: `**${track.title}**`,
        fields: trackFields(track, [field('Channel', session.lane.name)]),
      })),
      onEnd: () => finish(session, track, info({ title: 'Finished', description: track.title })),
      onError: (error) => finish(session, track, failure(`Could not play ${track.title}: ${error.message}`)),
    });
  }

  async function finish(session, track, embed) {
    if (session.queue.current !== track) return;
    session.queue.current = null;
    await setStatus(track, embed);
    advance(session);
  }

  function advance(session) {
    const next = session.queue.next();
    if (next) start(session, next);
  }

  async function enqueue(session, track) {
    if (!session.queue.current) {
      start(session, track);
      return;
    }
    const position = session.queue.add(track);
    await setStatus(track, info({
      title: 'Queued',
      description: `**${track.title}**`,
      fields: trackFields(track, [field('Position', String(position))]),
    }));
  }

  async function skip(session) {
    const track = session.queue.current;
    if (!track) return null;
    session.stopPlayback();
    session.queue.current = null;
    await setStatus(track, info({ title: 'Skipped', description: track.title }));
    advance(session);
    return track;
  }

  async function stopAll(session) {
    const track = session.queue.current;
    const removed = session.queue.clear();
    session.queue.current = null;
    session.stopPlayback();
    if (track) await setStatus(track, info({ title: 'Stopped', description: track.title }));
    await Promise.all(removed.map((queued) => setStatus(queued, info({ title: 'Removed from queue', description: queued.title }))));
    return { stopped: track, removed: removed.length };
  }

  return { enqueue, skip, stopAll };
}
