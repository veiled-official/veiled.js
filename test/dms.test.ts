import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, Events, GatewayIntentBits, MessageFlags, ModalBuilder, type Interaction, type Message, type MessageComponentInteraction } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const DM = '/dms/dm-1/messages';
const INTERACTION = '/dms/interactions/i1';
const mara = { id: 'user-2', username: 'mara', displayName: 'Mara', avatar: null, isBot: false };

let server: FakeVeiled;
let client: Client;

const dmData = (id: string, extra = {}) => messageData(id, { lane: undefined, laneId: undefined, channelId: 'dm-1', ...extra });
const lastRequest = () => server.requests.at(-1)!;
const receive = (event: string, payload: unknown) => server.sockets.at(-1)!.emit(event, payload);
const next = <T>(name: string) => new Promise<T>((resolve) => client.once(name as 'raw', (value) => resolve(value as T)));

async function receiveDm(id: string): Promise<Message> {
  const created = next<Message>(Events.MessageCreate);
  receive('DM_MESSAGE_CREATE', { channelId: 'dm-1', message: dmData(id) });
  return created;
}

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply('POST /dms', { channel: { id: 'dm-1' } });
  server.reply(`POST ${DM}`, { message: dmData('sent') });
  server.reply('GET /users/user-2', mara);
  client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.DmMessages, GatewayIntentBits.DmReactions, GatewayIntentBits.Interactions], apiUrl: server.url });
  await client.login(token);
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

describe('Direct messages', () => {
  it('fetches a user, opens one DM and sends to it', async () => {
    const user = await client.users.fetch('user-2');
    const sent = await user.send('hi');
    expect(server.requests.find((request) => request.path === '/dms')?.body).toEqual({ recipientIds: ['user-2'] });
    expect(lastRequest()).toMatchObject({ method: 'POST', path: DM, body: { content: 'hi' } });
    expect([sent.lane, sent.room, sent.dm?.recipient]).toEqual([null, null, user]);
    expect(await user.createDM()).toBe(sent.dm);
  });

  it('delivers a DM once and lets the bot reply, edit, react, pin and delete', async () => {
    const created = vi.fn();
    client.on(Events.MessageCreate, created);
    const message = await receiveDm('m1');
    receive('MESSAGE_CREATE', { ...dmData('m1'), isDM: true });
    expect(message.dm?.recipient).toMatchObject({ id: 'user-2' });

    await message.reply('yo');
    expect(lastRequest()).toMatchObject({ path: DM, body: { content: 'yo', replyToId: 'm1' } });

    const { author, ...edited } = dmData('m1', { content: 'new', authorId: 'user-1' });
    server.reply('PATCH /dms/messages/m1', { success: true, message: edited });
    expect((await message.edit('new')).author.id).toBe('user-1');

    await message.react('👍').catch(() => {});
    expect(lastRequest()).toMatchObject({ method: 'POST', path: '/dms/messages/m1/reactions', body: { emoji: '👍' } });
    await message.pin().catch(() => {});
    expect(lastRequest()).toMatchObject({ method: 'POST', path: '/dms/messages/m1/pin' });
    await message.unpin().catch(() => {});
    expect(lastRequest()).toMatchObject({ method: 'DELETE', path: '/dms/messages/m1/pin' });
    await message.delete().catch(() => {});
    expect(lastRequest()).toMatchObject({ method: 'DELETE', path: '/dms/messages/m1' });
    expect(created).toHaveBeenCalledTimes(1);
  });

  it('reads history and pins, and closes the DM', async () => {
    const lane = await client.dms.create('user-2');
    server.reply(`GET ${DM}?limit=2`, { messages: [dmData('a'), dmData('b')] });
    server.reply('GET /dms/dm-1/pins', { messages: [dmData('p')] });
    server.reply('DELETE /dms/dm-1', { success: true });
    expect((await lane.messages.fetch({ limit: 2 })).size).toBe(2);
    expect((await lane.messages.fetchPinned()).has('p')).toBe(true);
    await lane.delete();
    expect(client.dms.cache.size).toBe(0);
  });

  it('rejects what direct messages do not support', async () => {
    const lane = await client.dms.create('user-2');
    const unsupported = { code: 'UnsupportedOption' };
    await expect(lane.send({ content: 'x', allowedMentions: { parse: [] } })).rejects.toMatchObject(unsupported);
    await expect(lane.send({ content: 'x', threadId: 't' })).rejects.toMatchObject(unsupported);
    await expect(lane.messages.fetch({ authorId: 'user-2' })).rejects.toMatchObject(unsupported);
    await expect(lane.bulkDelete(2)).rejects.toMatchObject(unsupported);
  });

  it('emits reactions and reads their users', async () => {
    const message = await receiveDm('m1');
    const added = next<{ emoji: { name: string }; message: Message; users: { fetch(): Promise<Map<string, unknown>>; remove(id?: string): Promise<void> } }>(Events.MessageReactionAdd);
    receive('DM_MESSAGE_REACTION_ADD', { channelId: 'dm-1', messageId: 'm1', userId: 'user-2', emoji: '👍' });
    const reaction = await added;
    expect(reaction.message).toBe(message);
    server.reply('GET /dms/messages/m1/reactions', { reactions: [{ emoji: '👍', User: mara }, { emoji: '🎉', User: { ...mara, id: 'user-3' } }] });
    expect([...(await reaction.users.fetch()).keys()]).toEqual(['user-2']);
    await expect(reaction.users.remove('user-2')).rejects.toMatchObject({ code: 'UnsupportedOption' });
    server.reply('DELETE /dms/messages/m1/reactions/%F0%9F%91%8D', {});
    await reaction.users.remove();
    const removed = next(Events.MessageReactionRemove);
    receive('DM_MESSAGE_REACTION_REMOVE', { channelId: 'dm-1', messageId: 'm1', userId: 'user-2', emoji: '👍' });
    await removed;
  });

  it('handles DM updates and deletes if the server sends them', async () => {
    await receiveDm('m1');
    server.reply(`GET ${DM}?limit=1&around=m1`, { messages: [dmData('m1', { content: 'changed' })] });
    const updated = vi.fn();
    client.on(Events.MessageUpdate, updated);
    receive('MESSAGE_UPDATE', { channelId: 'dm-1', messageId: 'm1', isDM: true });
    await vi.waitFor(() => expect(updated).toHaveBeenCalledOnce());
    expect(updated.mock.calls[0]!.map((message: Message) => message.content)).toEqual(['hello', 'changed']);
    const deleted = next<Message>(Events.MessageDelete);
    receive('MESSAGE_DELETE', { messageId: 'm1', laneId: 'dm-1', isDM: true });
    expect((await deleted).id).toBe('m1');
  });
});

describe('Direct message interactions', () => {
  const component = (extra: object = {}, data: object = {}) => ({
    id: 'i1', interaction_id: 'i1', application_id: 'app-1', type: 3, version: 1, issued_at: '2026-01-02T03:04:05.000Z', token: 'secret-token',
    channel_id: 'dm-1', callback_route: 'dm_component', user: { id: 'user-2', username: 'mara', global_name: 'Mara', avatar: null, bot: false },
    message: { id: 'm1' }, data: { component_type: 2, custom_id: 'b1', values: [], ...data }, ...extra,
  });

  async function receiveComponent(extra?: object, data?: object): Promise<MessageComponentInteraction> {
    const created = next<Interaction>(Events.InteractionCreate);
    receive('INTERACTION_CREATE', component(extra, data));
    return (await created) as MessageComponentInteraction;
  }

  it('gives an interaction without room or member and replies on the DM routes', async () => {
    const interaction = await receiveComponent();
    expect([interaction.member, interaction.roomId, interaction.room, interaction.inRoom()]).toEqual([null, null, null, false]);
    expect(interaction.dm?.recipient).toMatchObject({ id: 'user-2' });
    server.reply(`POST ${INTERACTION}/callback`, { acknowledged: true, messageId: 'r1' });
    server.reply(`POST ${INTERACTION}/followups`, { interactionId: 'dm-private-f1', acknowledged: true });
    const button = new ButtonBuilder().setCustomId('a').setLabel('A').setStyle(ButtonStyle.Primary);
    await interaction.reply({ content: 'Pong', components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)] });
    expect(lastRequest()).toMatchObject({ path: `${INTERACTION}/callback`, body: { type: 'reply', content: 'Pong', ephemeral: false } });
    await expect(interaction.followUp('public')).rejects.toMatchObject({ code: 'UnsupportedOption' });
    await interaction.followUp({ content: 'psst', flags: MessageFlags.Ephemeral });
    expect(lastRequest()).toMatchObject({ path: `${INTERACTION}/followups`, body: { content: 'psst', ephemeral: true } });
  });

  it('updates a private source message and refuses modals', async () => {
    const interaction = await receiveComponent({ message: { id: 'dm-private-i0', content: 'secret', flags: 0 } });
    expect(interaction.message.id).toBe('i0');
    await expect(interaction.showModal(new ModalBuilder().setCustomId('m').setTitle('M'))).rejects.toMatchObject({ code: 'UnsupportedOption' });
    server.reply(`POST ${INTERACTION}/callback`, { acknowledged: true });
    await interaction.update('done');
    expect(lastRequest().body).toEqual({ type: 'update', content: 'done' });
  });

  it('resolves the selected users of a DM user select', async () => {
    const interaction = await receiveComponent({}, { component_type: 5, values: ['user-2', 'user-1'] });
    if (!interaction.isUserSelectMenu()) throw new Error('wrong type');
    expect([...interaction.users.keys()].sort()).toEqual(['user-1', 'user-2']);
  });
});
