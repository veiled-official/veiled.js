import { buildQueueEmbed } from './queueView.js';

const ARROW_LEFT = '\u2B05\uFE0F';
const ARROW_RIGHT = '\u27A1\uFE0F';
const MAX_VIEWS = 50;

export const QUEUE_PAGINATION_TTL_MS = 10 * 60 * 1000;

const strip = (emoji) => emoji.replace(/\uFE0F/g, '');
const direction = (emoji) => {
  if (strip(emoji) === strip(ARROW_LEFT)) return -1;
  if (strip(emoji) === strip(ARROW_RIGHT)) return 1;
  return 0;
};

export function createQueuePaginator({ api, getQueue, getBotUserId, ttlMs = QUEUE_PAGINATION_TTL_MS }) {
  const views = new Map();
  let warnedAboutPermission = false;

  async function expire(messageId) {
    const view = views.get(messageId);
    if (!view) return;
    clearTimeout(view.timer);
    views.delete(messageId);
    const botUserId = await getBotUserId();
    await Promise.all([ARROW_LEFT, ARROW_RIGHT].map((emoji) => api.removeReaction(messageId, emoji, botUserId).catch(() => {})));
  }

  async function open(message, roomId, queue) {
    const { embed, page, pages } = buildQueueEmbed(queue, 0);
    const sent = await api.sendEmbed(message.laneId, embed, message.id);
    if (pages < 2 || !sent?.id) return;

    const timer = setTimeout(() => void expire(sent.id), ttlMs);
    timer.unref?.();
    views.set(sent.id, { roomId, page, timer });
    if (views.size > MAX_VIEWS) void expire(views.keys().next().value);
    await api.react(sent.id, ARROW_LEFT);
    await api.react(sent.id, ARROW_RIGHT);
  }

  async function removeReaction(messageId, emoji, userId) {
    try {
      await api.removeReaction(messageId, emoji, userId);
    } catch (error) {
      if (warnedAboutPermission) return;
      warnedAboutPermission = true;
      console.warn(`Could not remove a reaction: ${error.message}. Give the bot the Manage Messages permission.`);
    }
  }

  async function onReaction({ messageId, userId, emoji }) {
    const view = views.get(messageId);
    const step = emoji ? direction(emoji) : 0;
    if (!view || !step || userId === await getBotUserId()) return;

    const queue = getQueue(view.roomId);
    const { embed, page } = buildQueueEmbed(queue ?? { current: null, upcoming: [] }, view.page + step);
    view.page = page;
    await Promise.all([removeReaction(messageId, emoji, userId), api.editEmbed(messageId, embed)]);
  }

  return { open, onReaction };
}
