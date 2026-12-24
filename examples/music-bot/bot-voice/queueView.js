import { field, info } from '../bot-example/embeds.js';

export const QUEUE_PAGE_SIZE = 3;

export const pageCount = (total) => Math.max(1, Math.ceil(total / QUEUE_PAGE_SIZE));

const describe = (track) => `**${track.title}**${track.duration ? `  (${track.duration})` : ''}`;

export function buildQueueEmbed(queue, requestedPage) {
  const pages = pageCount(queue.upcoming.length);
  const page = Math.min(Math.max(requestedPage, 0), pages - 1);
  const start = page * QUEUE_PAGE_SIZE;
  const rows = queue.upcoming.slice(start, start + QUEUE_PAGE_SIZE)
    .map((track, offset) => `${start + offset + 1}. ${describe(track)}\nRequested by ${track.requestedBy}`);

  const fields = [];
  if (queue.current) fields.push(field('Now playing', describe(queue.current), false));
  fields.push(field('Up next', rows.join('\n\n') || 'Nothing queued.', false));

  return {
    embed: info({ title: 'Queue', fields, footer: `Page ${page + 1} of ${pages}  |  ${queue.upcoming.length} queued` }),
    page,
    pages,
  };
}
