import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, ScheduledEventEntityType, type Room } from '../src/index.js';
import { FakeVeiled } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const EVENTS = '/rooms/room-1/events';
const start = '2027-01-01T10:00:00.000Z';
const event = (extra = {}) => ({
  id: 'ev1', roomId: 'room-1', laneId: 'lane-1', creatorId: 'user-1', name: 'Show', description: null, locationType: 'EXTERNAL', externalLocation: 'Hall',
  scheduledStartAt: start, scheduledEndAt: null, timezone: 'UTC', status: 'SCHEDULED', seriesId: null, rsvpCount: 0, ...extra,
});

let server: FakeVeiled;
let client: Client;
let room: Room;

const lastRequest = () => server.requests.at(-1)!;
const receive = (action: string, extra = {}) => server.sockets.at(-1)!.emit('SCHEDULED_EVENT_UPDATE', { roomId: 'room-1', eventId: 'ev1', action, before: null, after: event(), ...extra });

beforeEach(async () => {
  server = await new FakeVeiled().start();
  client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.ScheduledEvents], apiUrl: server.url });
  await client.login(token);
  room = client.rooms.cache.get('room-1')!;
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

describe('Scheduled events', () => {
  it('fetches, creates, edits and deletes', async () => {
    server.reply(`GET ${EVENTS}?limit=5&includeCancelled=true`, { events: [event()] });
    server.reply('GET /events/ev1', { event: event() });
    server.reply(`POST ${EVENTS}`, { event: event() });
    server.reply('PATCH /events/ev1', { event: event({ name: 'New' }) });
    server.reply('DELETE /events/ev1', { success: true });
    expect((await room.scheduledEvents.fetch({ limit: 5, includeCancelled: true })).get('ev1')?.name).toBe('Show');
    expect((await room.scheduledEvents.fetch('ev1')).entityMetadata).toEqual({ location: 'Hall' });
    const created = await room.scheduledEvents.create({ name: 'Show', scheduledStartTime: new Date(start), entityType: ScheduledEventEntityType.External, lane: 'lane-1', entityMetadata: { location: 'Hall' } });
    expect(lastRequest().body).toEqual({ name: 'Show', locationType: 'EXTERNAL', externalLocation: 'Hall', laneId: 'lane-1', scheduledStartAt: start });
    expect((await created.setName('New')).name).toBe('New');
    expect(lastRequest().body).toEqual({ name: 'New' });
    await created.delete();
    expect(lastRequest()).toMatchObject({ method: 'DELETE', path: '/events/ev1' });
    await expect(created.edit({ image: 'x' } as never)).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('clears the location when an event moves to a voice lane, and does not cache cancelled events', async () => {
    server.reply('PATCH /events/ev1', { event: event({ locationType: 'VOICE' }) });
    await room.scheduledEvents.edit('ev1', { entityType: ScheduledEventEntityType.Voice, lane: 'lane-1' });
    expect(lastRequest().body).toEqual({ locationType: 'VOICE', laneId: 'lane-1', externalLocation: null });
    server.reply(`GET ${EVENTS}?includeCancelled=true`, { events: [event({ id: 'gone', status: 'CANCELLED' })] });
    expect((await room.scheduledEvents.fetch({ includeCancelled: true })).size).toBe(1);
    expect(room.scheduledEvents.cache.has('gone')).toBe(false);
  });

  it('fetches subscribers with their members', async () => {
    server.reply(`GET ${EVENTS}?limit=50`, { events: [event()] });
    server.reply('GET /events/ev1/users?with_member=true', { users: [{ user: { id: 'user-2', username: 'mara', global_name: 'Mara', avatar: null }, member: { nick: 'M', roles: [], joined_at: start } }] });
    const found = (await room.scheduledEvents.fetch({ limit: 50 })).get('ev1')!;
    const subscriber = (await found.fetchSubscribers({ withMember: true })).get('user-2');
    expect([subscriber?.user.displayName, subscriber?.member?.nickname]).toEqual(['Mara', 'M']);
  });

  it('turns gateway updates into events', async () => {
    const seen: unknown[] = [];
    client.on(Events.RoomScheduledEventCreate, ({ name }) => seen.push(['create', name]));
    client.on(Events.RoomScheduledEventUpdate, (previous, current) => seen.push(['update', previous?.name, current.name]));
    client.on(Events.RoomScheduledEventDelete, ({ id }) => seen.push(['delete', id]));
    client.on(Events.RoomScheduledEventUserAdd, (_event, user) => seen.push(['add', user.id]));
    client.on(Events.RoomScheduledEventUserRemove, (_event, user) => seen.push(['remove', user.id]));
    const after = event({ name: 'New' });
    const steps: [string, object][] = [['CREATED', {}], ['UPDATED', { after }], ['RSVP_ADDED', { after, userId: 'user-2' }], ['RSVP_REMOVED', { after, userId: 'user-2' }], ['CANCELLED', { after }]];
    receive('UPDATED', { after: undefined });
    for (const [index, [action, extra]] of steps.entries()) {
      receive(action, extra);
      await vi.waitFor(() => expect(seen).toHaveLength(index + 1));
    }
    expect(seen).toEqual([['create', 'Show'], ['update', 'Show', 'New'], ['add', 'user-2'], ['remove', 'user-2'], ['delete', 'ev1']]);
    expect(room.scheduledEvents.cache.size).toBe(0);
  });
});
