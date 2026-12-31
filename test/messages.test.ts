import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AttachmentBuilder, Client, EmbedBuilder, Events, GatewayIntentBits, MessageFlags, PartialMessage, type ClientOptions, type Lane, type Message, type MessageCreateOptions } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const SEND = 'POST /lanes/lane-1/messages';
const HISTORY = '/lanes/lane-1/messages';

let server: FakeVeiled;
let client: Client;
let lane: Lane;

async function login(options: Partial<ClientOptions> = {}): Promise<void> {
  client?.destroy();
  client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages], apiUrl: server.url, ...options });
  await client.login(token);
  lane = client.lanes.cache.get('lane-1')!;
}

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply(SEND, { message: messageData('sent') });
  await login();
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const receive = (event: string, payload: unknown) => server.sockets.at(-1)!.emit(event, payload);
const lastRequest = () => server.requests.at(-1)!;

function capture(name: string): ReturnType<typeof vi.fn> {
  const listener = vi.fn();
  client.on(name as 'raw', listener);
  return listener;
}

async function receiveMessage(id: string, extra = {}): Promise<Message> {
  const created = new Promise<Message>((resolve) => client.once(Events.MessageCreate, resolve));
  receive('MESSAGE_CREATE', messageData(id, extra));
  return created;
}

describe('Messages', () => {
  it('answers !ping with a reply', async () => {
    client.on(Events.MessageCreate, async (message) => {
      if (message.content === '!ping') await message.reply('Pong');
    });
    receive('MESSAGE_CREATE', messageData('m1', { content: '!ping' }));
    await vi.waitFor(() => expect(lastRequest()).toMatchObject({ method: 'POST', path: HISTORY, body: { content: 'Pong', replyToId: 'm1' } }));
  });

  it('gives a message its author, lane, room and files', async () => {
    const message = await receiveMessage('m1', {
      attachments: [{ id: 'f1', filename: 'a.png', url: 'https://cdn.test/a.png', size: 3, mimeType: 'image/png', width: 1, height: 2, description: null }],
      embeds: [{ title: 'T', color: '#ff0000', imageUrl: 'https://cdn.test/i.png', authorName: 'A', fields: [], footerText: null }],
    });
    expect(message.author).toMatchObject({ id: 'user-2', username: 'mara', bot: false });
    expect([message.lane, message.room]).toEqual([lane, client.rooms.cache.first()]);
    expect(message.attachments.first()).toMatchObject({ name: 'a.png', contentType: 'image/png' });
    expect(message.embeds).toEqual([{ title: 'T', color: 0xff0000, image: { url: 'https://cdn.test/i.png' }, author: { name: 'A' } }]);
    expect(lane.messages.cache.get('m1')).toBe(message);
  });

  it('gives the content of a gateway message with mentions as a bot sends it', async () => {
    const message = await receiveMessage('m1', { content: 'hi <span class="mention mention-user" data-type="user" data-id="123" data-is-bot="false">@Mara</span> &amp;' });
    expect(message.content).toBe('hi <@123> &amp;');
  });

  it('keeps the thread of a message in a reply', async () => {
    const message = await receiveMessage('m1', { threadId: 'thread-1' });
    await message.reply({ content: 'x', allowedMentions: { parse: [], repliedUser: false } });
    expect(lastRequest().body).toEqual({ content: 'x', replyToId: 'm1', threadId: 'thread-1', allowed_mentions: { parse: [], replied_user: false } });
  });

  it('delivers a message without content when the content intent is missing', async () => {
    const { content, embeds, attachments, ...data } = messageData('m1');
    receive('MESSAGE_CREATE', data);
    await vi.waitFor(() => expect(lane.messages.cache.get('m1')).toMatchObject({ content: '', embeds: [] }));
  });

  it('gives the old and the new message on an update', async () => {
    const updated = capture(Events.MessageUpdate);
    const message = await receiveMessage('m1');
    receive('MESSAGE_UPDATE', messageData('m1', { content: 'new', isEdited: true }));
    receive('MESSAGE_UPDATE', messageData('m2', { content: 'unknown' }));
    await vi.waitFor(() => expect(updated).toHaveBeenCalledTimes(2));
    expect(updated.mock.calls[0]).toMatchObject([{ content: 'hello', editedAt: null }, { content: 'new' }]);
    expect(updated.mock.calls[0]![1]).toBe(message);
    expect(message.editedAt).toBeInstanceOf(Date);
    expect(updated.mock.calls[1]).toMatchObject([{ id: 'm2', partial: true }, { content: 'unknown', partial: false }]);
  });

  it('reports a delete once, although the gateway sends it twice', async () => {
    const deleted = capture(Events.MessageDelete);
    const message = await receiveMessage('m1');
    receive('MESSAGE_DELETE', { messageId: 'm1', laneId: 'lane-1' });
    receive('MESSAGE_DELETE', { messageId: 'm1', laneId: 'lane-1', gateway_event_id: 'd1' });
    receive('MESSAGE_UPDATE', messageData('m1'));
    receive('MESSAGE_DELETE', { messageId: 'm2', laneId: 'lane-1' });
    await vi.waitFor(() => expect(deleted).toHaveBeenCalledTimes(2));
    expect(deleted.mock.calls[0]![0]).toBe(message);
    expect(deleted.mock.calls[1]![0]).toBeInstanceOf(PartialMessage);
    expect(lane.messages.cache.size).toBe(0);
  });

  it('reports a bulk delete as one event', async () => {
    const deleted = capture(Events.MessageBulkDelete);
    await receiveMessage('m1');
    receive('MESSAGE_DELETE', { roomId: 'room-1', laneId: 'lane-1', messageIds: ['m1', 'm2'], bulk: true });
    await vi.waitFor(() => expect(deleted).toHaveBeenCalledOnce());
    const [messages, from] = deleted.mock.calls[0]!;
    expect([[...messages.keys()], from]).toEqual([['m1', 'm2'], lane]);
  });

  it('leaves direct messages to the raw event', async () => {
    const [created, raw] = [capture(Events.MessageCreate), capture(Events.Raw)];
    receive('MESSAGE_CREATE', messageData('m1', { isDM: true }));
    await vi.waitFor(() => expect(raw).toHaveBeenCalledOnce());
    expect(created).not.toHaveBeenCalled();
  });

  it.each([[{ id: 'm1' }], [null]])('reports the malformed event %o without stopping the bot', async (payload) => {
    const failed = capture(Events.ShardError);
    receive('MESSAGE_CREATE', payload);
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(failed.mock.calls[0]![0]).toMatchObject({ code: 'EventProcessingFailed' });
  });

  it('runs a failed listener again with the same messages on a manual retry', async () => {
    await login({ autoAcknowledgeReplay: false });
    const seen: unknown[] = [];
    client.on(Events.MessageDelete, (message) => {
      seen.push(message);
      if (seen.length === 1) throw new Error('database down');
    });
    const failed = capture(Events.Error);
    receive('MESSAGE_DELETE', { messageId: 'm1', laneId: 'lane-1', gateway_event_id: 'e1', gateway_event_replayed: true });
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    await client.gateway!.retryReplay('e1');
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(seen[0]);
  });

  it('reads a replayed message, which Veiled puts inside another object', async () => {
    const [created, updated] = [vi.fn(), vi.fn()];
    client.on(Events.MessageCreate, created);
    client.on(Events.MessageUpdate, updated);
    const replay = (id: string, extra = {}) => ({ roomId: 'room-1', laneId: 'lane-1', message: messageData('r1', extra), gateway_event_id: id, gateway_event_replayed: true });
    receive('MESSAGE_CREATE', replay('e8'));
    receive('MESSAGE_UPDATE', replay('e9', { content: 'new', isEdited: true }));
    await vi.waitFor(() => expect(updated).toHaveBeenCalledOnce());
    expect(created.mock.calls[0]![0]).toMatchObject({ id: 'r1', roomId: 'room-1' });
    expect(updated.mock.calls[0]).toMatchObject([{ content: 'hello' }, { content: 'new' }]);
    await vi.waitFor(() => expect(server.acknowledged).toEqual(['e8', 'e9']));
  });

  it('keeps at most 200 messages in a lane', async () => {
    for (let index = 0; index < 201; index += 1) lane.messages.add(messageData(`m${index}`));
    expect([lane.messages.cache.size, lane.messages.cache.firstKey()]).toEqual([200, 'm1']);
  });
});

describe('Message requests', () => {
  it('sends embeds and files', async () => {
    let upload = 0;
    server.routes.set('POST /uploads/staged', () => ({ status: 201, body: { id: `up-${(upload += 1)}` } }));
    const path = join(await mkdtemp(join(tmpdir(), 'veiled-')), 'note.txt');
    await writeFile(path, 'from disk');
    await lane.send({
      embeds: [new EmbedBuilder().setTitle('Hi').setColor('#00ff00')],
      files: [path, new AttachmentBuilder(Buffer.from('bytes'), { name: 'b.bin' }).setDescription('Alt'), { attachment: Readable.from([Buffer.from('stream')]), name: 's.txt' }],
    });
    const uploads = server.requests.filter((request) => request.path === '/uploads/staged').map(({ body }) => String(body));
    expect(uploads).toHaveLength(3);
    expect(uploads[0]).toMatch(/filename="note.txt"[\s\S]*from disk/);
    expect(uploads[1]).toMatch(/filename="b.bin"[\s\S]*bytes[\s\S]*name="description"[\s\S]*Alt/);
    expect(uploads[2]).toMatch(/filename="s.txt"[\s\S]*stream/);
    expect(lastRequest().body).toEqual({ embeds: [{ title: 'Hi', color: 0x00ff00 }], stagedUploadIds: ['up-1', 'up-2', 'up-3'] });
  });

  it('sends the media type of each file', async () => {
    server.routes.set('POST /uploads/staged', () => ({ status: 201, body: { id: 'up-1' } }));
    const bytes = Buffer.from('x');
    const files = [
      { attachment: bytes, name: 'A.PNG' },
      { attachment: new Blob([bytes], { type: 'audio/webm' }), name: 'voice.webm' },
      { attachment: bytes, name: 'data.unknown' },
    ];
    for (const file of files) await lane.send({ files: [file] });
    const types = server.requests.filter(({ path }) => path === '/uploads/staged').map(({ body }) => /content-type: (\S+)/i.exec(String(body))?.[1]);
    expect(types).toEqual(['image/png', 'audio/webm', 'application/octet-stream']);
  });

  it('returns the full sent message when the event without content arrives first', async () => {
    const { content: _content, embeds: _embeds, attachments: _attachments, ...redacted } = messageData('sent');
    const created = new Promise<Message>((resolve) => client.once(Events.MessageCreate, resolve));
    receive('MESSAGE_CREATE', redacted);
    const received = await created;
    const attachment = { id: 'a1', filename: 'a.png', url: '/a.png', size: 1, mimeType: 'image/png' };
    server.reply(SEND, { message: messageData('sent', { content: 'full', attachments: [attachment] }) });
    const sent = await lane.send('full');
    expect(sent).toBe(received);
    expect([sent.content, sent.attachments.first()?.url]).toEqual(['full', new URL('/a.png', client.rest.apiUrl).href]);
  });

  it('shows the files that Veiled could not attach', async () => {
    server.reply(SEND, { message: messageData('sent'), uploadFailures: ['a.png is too large'] });
    expect((await lane.send('x')).uploadFailures).toEqual(['a.png is too large']);
  });

  it.each([
    ['tts', { tts: true }, 'UnsupportedOption'],
    ['a private message', { content: 'x', flags: MessageFlags.Ephemeral }, 'UnsupportedOption'],
    ['a remote file', { files: ['https://example.test/a.png'] }, 'UnsupportedOption'],
    ['eleven files', { files: Array(11).fill(Buffer.from('x')) }, 'TooManyFiles'],
  ])('refuses %s before it sends a request', async (_name, options, code) => {
    const before = server.requests.length;
    await expect(lane.send(options as MessageCreateOptions)).rejects.toMatchObject({ code });
    expect(server.requests).toHaveLength(before);
  });

  it('edits, pins, deletes and reacts', async () => {
    const message = await receiveMessage('m1');
    server.reply('PATCH /messages/m1', { message: messageData('m1', { content: '' }) });
    for (const route of ['DELETE /messages/m1', 'POST /messages/m1/pin', 'DELETE /messages/m1/pin', 'POST /messages/m1/reactions']) server.reply(route, { success: true });
    const edited = await message.edit({ content: null, attachments: ['f1'] });
    expect([lastRequest().body, edited.content, message.content]).toEqual([{ content: '', attachmentIds: ['f1'] }, '', 'hello']);
    await message.react('👍');
    expect(lastRequest().body).toEqual({ emoji: '👍' });
    await message.pin();
    await message.unpin();
    await message.delete();
    expect(server.requests.slice(-3).map(({ method, path }) => `${method} ${path}`)).toEqual(['POST /messages/m1/pin', 'DELETE /messages/m1/pin', 'DELETE /messages/m1']);
  });

  it('fetches one message, a page and the pins', async () => {
    server.reply(`GET ${HISTORY}?limit=1&around=m1`, { messages: [messageData('m1')] });
    server.reply(`GET ${HISTORY}?limit=1&around=m9`, { messages: [messageData('m8')] });
    server.reply(`GET ${HISTORY}?limit=2&before=m5`, { messages: [messageData('m3'), messageData('m4')] });
    server.reply('GET /lanes/lane-1/pins', { messages: [messageData('m2', { isPinned: true })] });
    expect((await lane.messages.fetch('m1')).id).toBe('m1');
    await expect(lane.messages.fetch('m9')).rejects.toMatchObject({ code: 'MessageNotFound' });
    expect([...(await lane.messages.fetch({ limit: 2, before: 'm5' })).keys()]).toEqual(['m3', 'm4']);
    expect((await lane.messages.fetchPinned()).first()?.pinned).toBe(true);
  });

  it('bulk deletes by count and by message', async () => {
    server.reply(`GET ${HISTORY}?limit=2`, { messages: [messageData('m1'), messageData('m2')] });
    server.reply(`DELETE ${HISTORY}/bulk`, { deletedCount: 2 });
    expect(await lane.bulkDelete(2)).toBe(2);
    expect(lastRequest().body).toEqual({ messageIds: ['m1', 'm2'] });
    await lane.bulkDelete(['m3', { id: 'm4' }]);
    expect(lastRequest().body).toEqual({ messageIds: ['m3', 'm4'] });
  });
});

describe('Reactions', () => {
  const reaction = { roomId: 'room-1', laneId: 'lane-1', messageId: 'm1', userId: 'user-1', emoji: '<:wave:e1>' };

  it('counts reactions on a cached message', async () => {
    const [added, removed] = [capture(Events.MessageReactionAdd), capture(Events.MessageReactionRemove)];
    const message = await receiveMessage('m1', { reactions: [{ id: 'r1', userId: 'user-2', emoji: '<:wave:e1>' }] });
    receive('MESSAGE_REACTION_ADD', reaction);
    await vi.waitFor(() => expect(added).toHaveBeenCalledOnce());
    const [current, user] = added.mock.calls[0]!;
    expect(current).toBe(message.reactions.cache.get('e1'));
    expect([current.emoji.name, current.count, current.me, user.id]).toEqual(['wave', 2, true, 'user-1']);
    receive('MESSAGE_REACTION_REMOVE', reaction);
    receive('MESSAGE_REACTION_REMOVE', { ...reaction, userId: 'user-2' });
    await vi.waitFor(() => expect(removed).toHaveBeenCalledTimes(2));
    expect(message.reactions.cache.size).toBe(0);
  });

  it('gives a partial message that the bot can fetch', async () => {
    const added = capture(Events.MessageReactionAdd);
    receive('MESSAGE_REACTION_ADD', reaction);
    await vi.waitFor(() => expect(added).toHaveBeenCalledOnce());
    const [{ message, count }] = added.mock.calls[0]!;
    expect([message.partial, message.id, count]).toEqual([true, 'm1', null]);
    server.reply(`GET ${HISTORY}?limit=1&around=m1`, { messages: [messageData('m1')] });
    expect((await message.fetch()).content).toBe('hello');
  });

  it('fetches and removes reaction users', async () => {
    const message = await receiveMessage('m1', { reactions: [{ id: 'r1', userId: 'user-2', emoji: '👍' }] });
    const { users } = message.reactions.cache.get('👍')!;
    const path = `/messages/m1/reactions/${encodeURIComponent('👍')}`;
    server.reply(`GET ${path}?limit=5`, { reactions: [{ userId: 'user-2', emoji: '👍', User: { id: 'user-2', username: 'mara' } }], count: 1 });
    server.reply(`DELETE ${path}`, {});
    server.reply(`DELETE ${path}/users/user-2`, {});
    expect((await users.fetch({ limit: 5 })).get('user-2')?.username).toBe('mara');
    await users.remove();
    expect(lastRequest().path).toBe(path);
    await users.remove('user-2');
    expect(lastRequest().path).toBe(`${path}/users/user-2`);
  });
});
