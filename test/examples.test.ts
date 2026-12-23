import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Client, ClientOptions } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { at, memberEntry, roleData } from './support/memberData.js';
import { token } from './support/token.js';

const COMMAND = '/interactions/commands/i1';
const ROOM = '/rooms/room-1';
const mara = { id: 'user-2', username: 'mara' };
const kim = { id: 'user-3', username: 'kim' };

let server: FakeVeiled;
let client: Client | undefined;

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply('PUT /bots/@me/commands', { commands: [] });
  server.reply(`POST ${COMMAND}/callback`, { message: { id: 'reply-1' } });
  server.reply(`GET ${ROOM}/roles`, {
    roles: [
      roleData('role-1', 0, '1024', { name: '@everyone', isEveryone: true }),
      roleData('helper', 1),
      roleData('mod', 2),
      roleData('bot', 3, '1099511627782'),
    ],
  });
  server.reply(`GET ${ROOM}/members?limit=500&search=user-1`, { members: [memberEntry('user-1', ['bot'])], nextCursor: null });
  vi.stubEnv('VEILED_BOT_TOKEN', token);
  vi.spyOn(console, 'log').mockReturnValue(undefined);
  vi.doMock('@veiled-org/js', async (importOriginal) => {
    const library = await importOriginal<typeof import('../src/index.js')>();
    return {
      ...library,
      Client: class extends library.Client {
        constructor(options: ClientOptions) {
          super({ ...options, apiUrl: server.url });
          client = this;
        }
      },
    };
  });
});

afterEach(async () => {
  client?.destroy();
  process.removeAllListeners('SIGINT');
  vi.doUnmock('@veiled-org/js');
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await server.stop();
});

const run = (name: string) => import(`../examples/${name}.js`);
const sent = (route: string) => server.requests.filter(({ method, path }) => `${method} ${path}` === route).map(({ body }) => body);
const until = (route: string, count = 1) => vi.waitFor(() => {
  expect(sent(route)).toHaveLength(count);
  return sent(route).at(-1);
});

function interact(type: number, data: object, extra: object = {}): void {
  server.sockets.at(-1)!.emit('INTERACTION_CREATE', {
    id: 'i1', interaction_id: 'i1', application_id: 'app-1', type, issued_at: at, channel_id: 'lane-1', guild_id: 'room-1',
    user: mara, member: { nick: null, roles: ['mod'], joined_at: at }, data, ...extra,
  });
}

function command(name: string, options: object[] = [], roles: string[] = ['helper']): void {
  interact(2, { id: 'c1', name, type: 1, options, resolved: { users: { 'user-3': kim }, members: { 'user-3': { nick: null, roles, joined_at: at } } } });
}

const who = { name: 'who', type: 6, value: 'user-3' };

it('commands.js registers its commands and answers them', async () => {
  server.reply('POST /lanes/lane-1/messages', { message: messageData('m2') });
  await run('commands');
  expect(await until('PUT /bots/@me/commands')).toMatchObject([{ name: 'ping' }, { name: 'profile' }]);
  server.sockets.at(-1)!.emit('MESSAGE_CREATE', messageData('m1', { content: '!ping' }));
  expect(await until('POST /lanes/lane-1/messages')).toMatchObject({ content: 'Pong', replyToId: 'm1' });
  command('ping');
  expect(JSON.stringify(await until(`POST ${COMMAND}/callback`))).toContain('Pong');
  command('profile', [who]);
  expect(JSON.stringify(await until(`POST ${COMMAND}/callback`, 2))).toContain('kim');
});

it('moderation.js times out a lower member and refuses an equal one', async () => {
  server.reply(`POST ${ROOM}/timeouts`, { member: { timeoutUntil: at } });
  await run('moderation');
  command('timeout', [who, { name: 'minutes', type: 4, value: 5 }]);
  expect(await until(`POST ${ROOM}/timeouts`)).toEqual({ userId: 'user-3', duration: 300 });
  await until(`POST ${COMMAND}/callback`);
  command('timeout', [who, { name: 'minutes', type: 4, value: 5 }], ['mod']);
  expect(JSON.stringify(await until(`POST ${COMMAND}/callback`, 2))).toContain('higher role');
  expect(sent(`POST ${ROOM}/timeouts`)).toHaveLength(1);
});

it('moderation.js tells the user when Veiled refuses the timeout', async () => {
  vi.spyOn(console, 'error').mockReturnValue(undefined);
  server.reply(`POST ${ROOM}/timeouts`, { error: 'Missing permission' }, { status: 403 });
  await run('moderation');
  command('timeout', [who, { name: 'minutes', type: 4, value: 5 }]);
  expect(await until(`POST ${COMMAND}/callback`)).toMatchObject({ content: expect.stringContaining('did not work'), ephemeral: true });
});

it.each([['helper', 1], ['mod', 0]])('moderation.js checks the roles again after the confirmation: %s', async (role, bans) => {
  server.reply(`PUT ${ROOM}/bans/user-3`, { ban: { userId: 'user-3', reason: 'spam' } });
  server.reply(`GET ${ROOM}/members?limit=500&search=user-2`, { members: [memberEntry('user-2', ['mod'])], nextCursor: null });
  server.reply(`GET ${ROOM}/members?limit=500&search=user-3`, { members: [memberEntry('user-3', [role])], nextCursor: null });
  server.reply('POST /interactions/commands/i2/callback', { success: true });
  server.reply(`PATCH ${COMMAND}/response`, { message: { id: 'reply-1' } });
  await run('moderation');
  command('ban', [who, { name: 'why', type: 3, value: 'spam' }]);
  expect(JSON.stringify(await until(`POST ${COMMAND}/callback`))).toContain('Ban kim?');
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(sent(`PUT ${ROOM}/bans/user-3`)).toEqual([]);
  interact(3, { component_type: 2, custom_id: 'ban', values: [] }, { id: 'i2', interaction_id: 'i2', callback_route: 'command', message: { id: 'i1', flags: 64 } });
  expect(await until(`PATCH ${COMMAND}/response`)).toMatchObject({ content: bans ? 'user-3 is banned.' : expect.stringContaining('higher role') });
  expect(sent(`PUT ${ROOM}/bans/user-3`)).toHaveLength(bans);
});

it('tickets.js opens a private thread from the form and closes it', async () => {
  const thread = { id: 't1', laneId: 'lane-1', name: 'Ticket mara', ownerId: 'user-1', starterMessageId: 'm1', isPrivate: true, isArchived: false, isLocked: false, createdAt: at };
  server.reply('POST /interactions/i1/callback', { message: { id: 'reply-1' } });
  server.reply('PATCH /interactions/i1/response', { message: { id: 'reply-1' } });
  server.reply('POST /lanes/lane-1/messages', { message: messageData('m1') });
  server.reply('POST /lanes/lane-1/threads', { thread });
  server.reply('POST /threads/t1/members', { member: {} });
  server.reply('GET /threads/t1', { thread });
  server.reply('POST /threads/t1/archive', { thread: { ...thread, isArchived: true } });
  await run('tickets');
  interact(3, { component_type: 2, custom_id: 'ticket:open', values: [] }, { message: { id: 'panel', channel_id: 'lane-1' } });
  expect(JSON.stringify(await until('POST /interactions/i1/callback'))).toContain('ticket:form');
  interact(5, { custom_id: 'ticket:form', components: [{ type: 1, components: [{ type: 4, custom_id: 'problem', value: 'It broke' }] }] }, { message: { id: 'panel', channel_id: 'lane-1' } });
  expect(await until('POST /lanes/lane-1/messages', 2)).toMatchObject({ content: 'It broke', threadId: 't1' });
  expect(sent('POST /lanes/lane-1/threads')).toEqual([{ name: 'Ticket mara', starterMessageId: 'm1', isPrivate: true }]);
  expect(sent('POST /threads/t1/members')).toEqual([{ userId: 'user-2' }]);
  interact(3, { component_type: 2, custom_id: 'ticket:close:t1', values: [] }, { message: { id: 'm9', channel_id: 'lane-1' } });
  await until('POST /threads/t1/archive');
});
