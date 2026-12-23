import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, type Lane } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

let server: FakeVeiled;
let client: Client;
let lane: Lane;

beforeEach(async () => {
  server = await new FakeVeiled().start();
  client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages], apiUrl: server.url });
  await client.login(token);
  lane = client.lanes.cache.get('lane-1')!;
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const receive = (event: string, payload: unknown) => server.sockets.at(-1)!.emit(event, payload);
const say = (id: string, extra = {}) => receive('MESSAGE_CREATE', messageData(id, extra));

describe('Collectors', () => {
  it('collects matching messages of one lane up to the maximum', async () => {
    const collector = lane.createMessageCollector({ filter: async (message) => message.content === 'yes', max: 2 });
    const [collected, ended] = [vi.fn(), vi.fn()];
    collector.on('collect', collected).on('end', ended);
    say('m0', { content: 'no' });
    say('m1', { content: 'yes', laneId: 'lane-9' });
    for (const id of ['m2', 'm3', 'm4']) say(id, { content: 'yes' });
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(lane.messages.cache.has('m4')).toBe(true));
    expect([[...collector.collected.keys()], collector.endReason, collected.mock.calls.length]).toEqual([['m2', 'm3'], 'limit', 2]);
    expect([client.listenerCount(Events.MessageCreate), client.listenerCount(Events.ClientDestroy), client.getMaxListeners()]).toEqual([0, 0, 10]);
  });

  it('resolves awaitMessages at the time limit, or rejects for a named reason', async () => {
    expect((await lane.awaitMessages({ time: 10 })).size).toBe(0);
    await expect(lane.awaitMessages({ time: 10, errors: ['time'] })).rejects.toMatchObject({ code: 'CollectorEnded' });
  });

  it('restarts the idle timer for each item', async () => {
    const collector = lane.createMessageCollector({ idle: 200 });
    const started = Date.now();
    const ended = new Promise((resolve) => collector.on('end', (_items, reason) => resolve(reason)));
    setTimeout(() => say('m1'), 100);
    expect(await ended).toBe('idle');
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
  });

  it('collects reactions with their users', async () => {
    const message = lane.messages.add(messageData('m1'));
    const waiting = message.awaitReactions({ filter: (_reaction, user) => user.id === 'user-3', max: 1 });
    for (const userId of ['user-2', 'user-3']) receive('MESSAGE_REACTION_ADD', { laneId: 'lane-1', messageId: 'm1', userId, emoji: '👍' });
    expect((await waiting).get('👍')?.count).toBe(2);
  });

  it('collects the button presses of one message', async () => {
    const message = lane.messages.add(messageData('m1'));
    const user = { id: 'user-2', username: 'mara' };
    const press = (id: string, messageId: string) =>
      receive('INTERACTION_CREATE', {
        id, application_id: 'app-1', type: 3, issued_at: '2026-01-02T03:04:05.000Z', channel_id: 'lane-1', guild_id: 'room-1', user, member: { user, roles: [] },
        data: { component_type: 2, custom_id: 'b1' }, message: { id: messageId },
      });
    const waiting = message.awaitMessageComponent({ time: 5_000 });
    press('i1', 'm2');
    press('i2', 'm1');
    const interaction = await waiting;
    expect([interaction.id, interaction.message]).toEqual(['i2', message]);
  });

  it('sends a failed collect listener to the error event', async () => {
    const failed = vi.fn();
    client.on(Events.Error, failed);
    lane.createMessageCollector().on('collect', async () => {
      throw new Error('broken');
    });
    say('m1');
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(failed.mock.calls[0]![0]).toMatchObject({ message: 'broken' });
  });

  it('ends when the client is destroyed', async () => {
    const waiting = lane.awaitMessageComponent();
    client.destroy();
    await expect(waiting).rejects.toMatchObject({ code: 'CollectorEnded' });
  });
});
