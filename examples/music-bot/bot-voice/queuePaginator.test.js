import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueuePaginator, QUEUE_PAGINATION_TTL_MS } from './queuePaginator.js';
import { TrackQueue } from './trackQueue.js';

const LEFT = '⬅️';
const RIGHT = '➡️';

function setup(ttlMs) {
  const queue = new TrackQueue();
  for (let index = 1; index <= 7; index += 1) queue.add({ title: `Song ${index}`, duration: '3:00', requestedBy: 'Admin' });
  const api = {
    sendEmbed: vi.fn(async () => ({ id: 'queue-message' })),
    editEmbed: vi.fn(async () => {}),
    react: vi.fn(async () => {}),
    removeReaction: vi.fn(async () => {}),
  };
  const paginator = createQueuePaginator({ api, getQueue: () => queue, getBotUserId: async () => 'bot', ttlMs });
  return { api, paginator, queue };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('queue paginator', () => {
  it('waits ten minutes by default', () => {
    expect(QUEUE_PAGINATION_TTL_MS).toBe(10 * 60 * 1000);
  });

  it('adds both arrows, and turns the page while removing the user reaction', async () => {
    const { api, paginator, queue } = setup();
    await paginator.open({ laneId: 'lane' }, 'room', queue);
    expect(api.react.mock.calls.map((call) => call[1])).toEqual([LEFT, RIGHT]);

    await paginator.onReaction({ messageId: 'queue-message', userId: 'user-1', emoji: RIGHT });
    expect(api.removeReaction).toHaveBeenCalledWith('queue-message', RIGHT, 'user-1');
    expect(api.editEmbed.mock.calls[0][1].footer.text).toMatch(/^Page 2 of 3/);
  });

  it('removes the bot arrows after the time is up and then ignores reactions', async () => {
    const { api, paginator, queue } = setup(1000);
    await paginator.open({ laneId: 'lane' }, 'room', queue);

    await vi.advanceTimersByTimeAsync(999);
    expect(api.removeReaction).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.removeReaction.mock.calls).toEqual([['queue-message', LEFT, 'bot'], ['queue-message', RIGHT, 'bot']]);

    api.editEmbed.mockClear();
    await paginator.onReaction({ messageId: 'queue-message', userId: 'user-1', emoji: RIGHT });
    expect(api.editEmbed).not.toHaveBeenCalled();
  });

  it('adds no arrows when everything fits on one page', async () => {
    const { api, paginator } = setup();
    const short = new TrackQueue();
    short.add({ title: 'Only', duration: '1:00', requestedBy: 'Admin' });
    await paginator.open({ laneId: 'lane' }, 'room', short);
    expect(api.react).not.toHaveBeenCalled();
  });
});
