import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EphemeralMessage,
  Events,
  GatewayIntentBits,
  MessageFlags,
  ModalBuilder,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Interaction,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
} from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const COMMAND = '/interactions/commands/i1';
const COMPONENT = '/interactions/i1';
const user = { id: 'user-2', username: 'mara', global_name: 'Mara', avatar: null };

let server: FakeVeiled;
let client: Client;

beforeEach(async () => {
  server = await new FakeVeiled().start();
  client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages, GatewayIntentBits.Interactions], apiUrl: server.url });
  await client.login(token);
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

const lastRequest = () => server.requests.at(-1)!;
const bodies = (path: string) => server.requests.filter((request) => request.path === path).map(({ body }) => body);

function payload(type: number, data: object, extra: object = {}): object {
  return {
    id: 'i1', interaction_id: 'i1', application_id: 'app-1', type, version: 1, issued_at: '2026-01-02T03:04:05.000Z', token: 'secret-token',
    channel_id: 'lane-1', guild_id: 'room-1', user, member: { user, nick: 'M', roles: ['role-1'], joined_at: '2026-01-01T00:00:00.000Z' }, data, ...extra,
  };
}

async function receive<T extends Interaction = Interaction>(data: object): Promise<T> {
  const received = new Promise<Interaction>((resolve) => client.once(Events.InteractionCreate, resolve));
  server.sockets.at(-1)!.emit('INTERACTION_CREATE', data);
  return (await received) as T;
}

const receiveCommand = (options: object[] = [], resolved: object = {}) =>
  receive<ChatInputCommandInteraction>(payload(2, { id: 'c1', name: 'ping', type: 1, options, resolved }));

const receiveComponent = (data: object = {}, extra: object = {}) =>
  receive<MessageComponentInteraction>(payload(3, { component_type: 2, custom_id: 'b1', values: [], ...data }, { message: { id: 'm1', channel_id: 'lane-1' }, ...extra }));

const privateSource = { callback_route: 'command', message: { id: 'parent', content: 'secret', embeds: [], components: [], attachments: [], flags: 64 } };

describe('Application commands', () => {
  it('registers, lists and deletes commands', async () => {
    const stored = { commands: [{ id: 'c1', scope: 'global', roomId: null, commandType: 1, name: 'ping', description: 'Pong', default_member_permissions: '32' }] };
    server.reply('PUT /bots/@me/commands', stored);
    server.reply('GET /bots/@me/commands?roomId=room-1', { commands: [] });
    server.reply('DELETE /bots/@me/commands/c1', {});
    const commands = await client.application!.commands.set([new SlashCommandBuilder().setName('ping').setDescription('Pong')]);
    expect(lastRequest().body).toEqual([{ type: 1, name: 'ping', description: 'Pong' }]);
    expect(commands.get('c1')?.defaultMemberPermissions?.toArray()).toEqual(['ManageRoom']);
    expect((await client.application!.commands.fetch({ roomId: 'room-1' })).size).toBe(0);
    await commands.get('c1')!.delete();
    expect(lastRequest()).toMatchObject({ method: 'DELETE', path: '/bots/@me/commands/c1' });
  });

  it('gives the user, member, lane and room, and hides the token', async () => {
    const interaction = await receiveCommand();
    expect([interaction.isChatInputCommand(), interaction.isRepliable(), interaction.isButton(), interaction.isAutocomplete()]).toEqual([true, true, false, false]);
    expect(interaction).toMatchObject({ commandName: 'ping', user: { displayName: 'Mara' }, member: { displayName: 'M', roleIds: ['role-1'] } });
    expect([interaction.lane?.name, interaction.room?.name]).toEqual(['general', 'First']);
    expect(JSON.stringify(interaction)).not.toContain('secret-token');
  });

  it('reads each option type', async () => {
    const options = [
      { name: 'text', type: 3, value: 'x' }, { name: 'count', type: 4, value: 0 }, { name: 'ratio', type: 10, value: 1.5 }, { name: 'flag', type: 5, value: false },
      { name: 'who', type: 6, value: 'user-3' }, { name: 'role', type: 8, value: 'role-1' }, { name: 'lane', type: 7, value: 'lane-1' },
      { name: 'any', type: 9, value: 'role-1' }, { name: 'file', type: 11, value: 'f1' }, { name: 'thread', type: 7, value: 'thread-1' },
    ];
    const { options: read } = await receiveCommand([{ name: 'group', type: 2, options: [{ name: 'sub', type: 1, options }] }], {
      users: { 'user-3': { ...user, id: 'user-3' } }, members: { 'user-3': { nick: null, roles: [], joined_at: null } }, roles: { 'role-1': { id: 'role-1' } },
      channels: { 'lane-1': { id: 'lane-1', type: 0 }, 'thread-1': { id: 'thread-1', type: 11 } },
      attachments: { f1: { id: 'f1', filename: 'a.txt', size: 2, content_type: 'text/plain', url: `/api/v1${COMMAND}/attachments/f1` } },
    });
    expect([read.getSubcommandGroup(), read.getSubcommand()]).toEqual(['group', 'sub']);
    expect([read.getString('text'), read.getInteger('count', true), read.getNumber('ratio'), read.getBoolean('flag')]).toEqual(['x', 0, 1.5, false]);
    expect([read.getUser('who')?.id, read.getMember('who')?.displayName, read.getRole('role')?.name, read.getLane('lane')?.name]).toEqual(['user-3', 'Mara', '@everyone', 'general']);
    expect(read.getMentionable('any')).toBe(client.rooms.cache.first()!.roles.cache.first());
    expect(read.getString('missing')).toBeNull();
    expect(() => read.getString('missing', true)).toThrow(expect.objectContaining({ code: 'OptionNotFound' }));
    expect(() => read.getString('count')).toThrow(expect.objectContaining({ code: 'OptionTypeMismatch' }));
    expect(() => read.getLane('thread')).toThrow(expect.objectContaining({ code: 'OptionUnresolved' }));
    server.reply(`GET ${COMMAND}/attachments/f1`, 'hi');
    expect(read.getAttachment('file')?.contentType).toBe('text/plain');
    await read.getAttachment('file')!.download();
    expect(lastRequest().path).toBe(`${COMMAND}/attachments/f1`);
  });

  it('loads a role that the cache does not have', async () => {
    const [role] = (server.routes.get('GET /rooms/room-1/roles')!().body as { roles: object[] }).roles;
    server.reply('GET /rooms/room-1/roles', { roles: [role, { ...role, id: 'role-2', name: 'New' }] });
    const { options } = await receiveCommand([{ name: 'role', type: 8, value: 'role-2' }], { roles: { 'role-2': { id: 'role-2' } } });
    expect(options.getRole('role')?.name).toBe('New');
  });

  it('gives the targets of context menus', async () => {
    const onUser = await receive(payload(2, { id: 'c2', name: 'Info', type: 2, target_id: 'user-3', resolved: { users: { 'user-3': { ...user, id: 'user-3' } }, members: {} } }));
    if (!onUser.isUserContextMenuCommand()) throw new Error('wrong type');
    expect([onUser.targetUser.id, onUser.targetMember, onUser.isContextMenuCommand()]).toEqual(['user-3', null, true]);
    const target = { id: 'm5', channel_id: 'lane-1', author: user, timestamp: '2026-01-02T03:04:05.000Z', content: 'spam' };
    const onMessage = await receive(payload(2, { id: 'c3', name: 'Report', type: 3, target_id: 'm5', resolved: { messages: { m5: target } } }));
    if (!onMessage.isMessageContextMenuCommand()) throw new Error('wrong type');
    expect(onMessage.targetMessage).toMatchObject({ id: 'm5', content: 'spam', author: { displayName: 'Mara' }, lane: { id: 'lane-1' } });
  });

  it('answers autocomplete once', async () => {
    const interaction = await receive(payload(4, { id: 'c1', name: 'find', type: 1, options: [{ name: 'q', type: 3, value: 'ab', focused: true }] }));
    if (!interaction.isAutocomplete()) throw new Error('wrong type');
    expect([interaction.options.getFocused(), interaction.options.getFocused(true).name, interaction.isRepliable()]).toEqual(['ab', 'q', false]);
    server.reply(`POST ${COMMAND}/callback`, { acknowledged: true });
    await interaction.respond([{ name: 'Abc', value: 'abc' }]);
    expect(lastRequest().body).toEqual({ type: 'autocomplete', choices: [{ name: 'Abc', value: 'abc' }] });
    await expect(interaction.respond([])).rejects.toMatchObject({ code: 'InteractionAlreadyReplied' });
  });

  it.each([{}, null, payload(9, {})])('reports the malformed interaction %#', async (malformed) => {
    const [created, failed] = [vi.fn(), vi.fn()];
    client.on(Events.InteractionCreate, created).on(Events.ShardError, failed);
    server.sockets.at(-1)!.emit('INTERACTION_CREATE', malformed);
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(failed.mock.calls[0]![0]).toMatchObject({ code: 'EventProcessingFailed' });
    expect(created).not.toHaveBeenCalled();
  });

  it('leaves direct message interactions to the raw event', async () => {
    const [created, raw] = [vi.fn(), vi.fn()];
    client.on(Events.InteractionCreate, created).on(Events.Raw, raw);
    const { guild_id, ...direct } = payload(3, { component_type: 2, custom_id: 'x' }, { callback_route: 'dm_component' }) as Record<string, unknown>;
    server.sockets.at(-1)!.emit('INTERACTION_CREATE', direct);
    await vi.waitFor(() => expect(raw).toHaveBeenCalledOnce());
    expect(created).not.toHaveBeenCalled();
  });
});

describe('Command replies', () => {
  it('sends a public reply, then edits, follows up and deletes', async () => {
    const interaction = await receiveCommand();
    server.reply(`POST ${COMMAND}/callback`, { acknowledged: true, public: true, message: messageData('r1') });
    server.reply(`POST ${COMMAND}/followups`, { interactionId: 'f1', acknowledged: true, ephemeral: true });
    server.reply('PATCH /messages/r1', { message: messageData('r1', { content: 'new' }) });
    server.reply('DELETE /messages/r1', {});
    server.reply('PATCH /interactions/commands/f1/response', {});
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('b1').setLabel('Go').setStyle(ButtonStyle.Primary));
    const reply = await interaction.reply({ content: 'Pong', components: [row] });
    expect([reply.id, reply.ephemeral, interaction.replied]).toEqual(['r1', false, true]);
    expect(lastRequest().body).toEqual({ type: 'reply', content: 'Pong', components: [{ type: 1, components: [{ type: 2, custom_id: 'b1', label: 'Go', style: 1 }] }], ephemeral: false });
    await expect(interaction.reply('again')).rejects.toMatchObject({ code: 'InteractionAlreadyReplied' });
    await interaction.editReply('new');
    expect(lastRequest()).toMatchObject({ method: 'PATCH', path: '/messages/r1', body: { content: 'new' } });
    const followUp = await interaction.followUp({ content: 'psst', flags: MessageFlags.Ephemeral });
    expect(lastRequest().body).toEqual({ type: 'reply', content: 'psst', ephemeral: true });
    await followUp.edit('more');
    expect(lastRequest()).toMatchObject({ method: 'PATCH', path: '/interactions/commands/f1/response', body: { content: 'more' } });
    await interaction.deleteReply();
    expect(lastRequest()).toMatchObject({ method: 'DELETE', path: '/messages/r1' });
  });

  it('completes a private deferred reply', async () => {
    const interaction = await receiveCommand();
    server.reply(`POST ${COMMAND}/callback`, { acknowledged: true, ephemeral: true, uploadFailures: ['a.png'] });
    server.reply(`GET ${COMMAND}/response`, { interactionId: 'i1', content: 'done', embeds: [{ title: 'T', color: '#ff0000' }], components: [], attachments: [] });
    await expect(interaction.editReply('early')).rejects.toMatchObject({ code: 'InteractionNotReplied' });
    await interaction.deferReply({ ephemeral: true });
    expect([interaction.deferred, interaction.replied, interaction.ephemeral]).toEqual([true, false, true]);
    expect((await interaction.editReply('done')).uploadFailures).toEqual(['a.png']);
    expect(bodies(`${COMMAND}/callback`)).toEqual([{ type: 'defer', ephemeral: true }, { type: 'reply', content: 'done', ephemeral: true }]);
    const reply = await interaction.fetchReply();
    expect(reply).toBeInstanceOf(EphemeralMessage);
    expect(reply).toMatchObject({ id: 'i1', content: 'done', embeds: [{ color: 0xff0000 }] });
  });

  it('can answer again after a refused reply, but not while a reply is on its way', async () => {
    const interaction = await receiveCommand();
    server.reply(`POST ${COMMAND}/callback`, { error: 'Bad' }, { status: 400 });
    await expect(interaction.reply('x')).rejects.toMatchObject({ status: 400 });
    server.reply(`POST ${COMMAND}/callback`, { message: messageData('r1') });
    const results = await Promise.allSettled([interaction.reply('a'), interaction.reply('b')]);
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('does not let one slow reply hold back another', async () => {
    const first = await receiveCommand();
    const slow = Promise.withResolvers<void>();
    server.reply(`POST ${COMMAND}/callback`, { message: messageData('r1') }, { wait: slow.promise });
    server.reply('POST /interactions/commands/i2/callback', { message: messageData('r2') });
    const waiting = first.reply('slow');
    const second = await receive<ChatInputCommandInteraction>({ ...payload(2, { id: 'c1', name: 'ping', type: 1 }), id: 'i2' });
    expect((await second.reply('fast')).id).toBe('r2');
    slow.resolve();
    await waiting;
  });

  it('refuses options that Veiled does not support', async () => {
    const interaction = await receiveCommand();
    await expect(interaction.reply({ content: 'x', allowedMentions: {} } as never)).rejects.toMatchObject({ code: 'UnsupportedOption' });
    await expect(interaction.reply({ content: 'x', flags: 4096 })).rejects.toMatchObject({ code: 'UnsupportedOption' });
    const layout = MessageFlags.IsComponentsV2;
    await expect(interaction.reply({ content: 'x', flags: layout })).rejects.toMatchObject({ code: 'UnsupportedOption' });
    await expect(interaction.lane!.send({ embeds: [{ title: 'x' }], flags: layout })).rejects.toMatchObject({ code: 'UnsupportedOption' });
    server.reply(`POST ${COMMAND}/callback`, { message: messageData('r1') });
    await interaction.reply({ components: [{ type: 10, content: 'x' }], flags: layout });
    expect(lastRequest().body).toEqual({ type: 'reply', components: [{ type: 10, content: 'x' }], ephemeral: false });
  });
});

describe('Component replies', () => {
  it('updates the public source message', async () => {
    const interaction = await receiveComponent();
    server.reply(`POST ${COMPONENT}/callback`, { acknowledged: true, updated: true });
    server.reply('PATCH /messages/m1', { message: messageData('m1') });
    expect(interaction).toMatchObject({ customId: 'b1', message: { id: 'm1', partial: true } });
    await interaction.update({ content: 'x', components: [] });
    expect(lastRequest().body).toEqual({ type: 'update', content: 'x', components: [] });
    await interaction.editReply('y');
    expect(lastRequest()).toMatchObject({ method: 'PATCH', path: '/messages/m1' });
  });

  it('updates a private source reply on the command route', async () => {
    const interaction = await receiveComponent({}, privateSource);
    server.reply(`POST ${COMMAND}/callback`, { acknowledged: true });
    server.reply('PATCH /interactions/commands/parent/response', {});
    expect(interaction.message).toMatchObject({ ephemeral: true, content: 'secret' });
    await interaction.deferUpdate();
    await interaction.editReply('first');
    expect(bodies(`${COMMAND}/callback`)).toEqual([{ type: 'defer', ephemeral: false }, { type: 'update', content: 'first' }]);
    await interaction.editReply('second');
    expect(lastRequest().path).toBe('/interactions/commands/parent/response');
  });

  it('follows up after deferUpdate and still edits the source', async () => {
    const interaction = await receiveComponent();
    server.reply(`POST ${COMPONENT}/callback`, { acknowledged: true, messageId: 'r1' });
    server.reply(`POST ${COMPONENT}/followups`, { interactionId: 'f1', messageId: 'private-f1' });
    server.reply('PATCH /messages/m1', { message: messageData('m1') });
    server.reply('DELETE /interactions/f1/response', {});
    await interaction.deferUpdate();
    expect((await interaction.followUp('public')).id).toBe('r1');
    expect(lastRequest().body).toEqual({ type: 'reply', content: 'public', ephemeral: false });
    await interaction.editReply('source');
    expect(lastRequest().path).toBe('/messages/m1');
    const followUp = await interaction.followUp({ content: 'private', ephemeral: true });
    expect(lastRequest().body).toEqual({ content: 'private', ephemeral: true });
    await followUp.delete();
    expect(lastRequest().path).toBe('/interactions/f1/response');
  });

  it('gives selected values and entities', async () => {
    const role = await receiveComponent({ component_type: 6, values: ['role-1'] });
    if (!role.isRoleSelectMenu()) throw new Error('wrong type');
    expect([role.values, role.roles.first()?.name, role.isAnySelectMenu()]).toEqual([['role-1'], '@everyone', true]);
    const who = await receiveComponent({ component_type: 5, values: ['user-3'], resolved: { users: { 'user-3': { ...user, id: 'user-3' } } } }, privateSource);
    if (!who.isUserSelectMenu()) throw new Error('wrong type');
    expect(who.users.first()?.username).toBe('mara');
  });
});

describe('Modals', () => {
  const answers = { custom_id: 'form', components: [{ type: 1, components: [{ type: 4, custom_id: 'name', value: 'Mara' }] }, { type: 18, component: { type: 3, custom_id: 'pick', values: ['a'] } }] };

  it('shows a modal and waits for the answer of that interaction', async () => {
    const interaction = await receiveCommand();
    server.reply(`POST ${COMMAND}/callback`, { acknowledged: true });
    server.reply('POST /interactions/commands/i3/callback', { message: messageData('r1') });
    await interaction.showModal(new ModalBuilder().setCustomId('form').setTitle('Form'));
    expect(lastRequest().body).toEqual({ type: 'modal', modal: { components: [], custom_id: 'form', title: 'Form' } });
    const submitted = interaction.awaitModalSubmit({ time: 5_000 });
    await receive({ ...payload(5, answers, { parent_interaction_id: 'other' }), id: 'i2' });
    await receive({ ...payload(5, answers, { parent_interaction_id: 'i1' }), id: 'i3' });
    const modal = await submitted;
    expect([modal.id, modal.fields.getTextInputValue('name'), modal.fields.getStringSelectValues('pick'), modal.isFromMessage()]).toEqual(['i3', 'Mara', ['a'], false]);
    expect(() => modal.fields.getTextInputValue('pick')).toThrow(expect.objectContaining({ code: 'OptionTypeMismatch' }));
    await expect(modal.deferUpdate()).rejects.toMatchObject({ code: 'UnsupportedOption' });
    await modal.reply('Thanks');
    expect(lastRequest().path).toBe('/interactions/commands/i3/callback');
  });

  it('updates the message that opened the modal', async () => {
    const modal = await receive<ModalSubmitInteraction>(payload(5, answers, { callback_route: 'component', message: { id: 'm1' } }));
    server.reply(`POST ${COMPONENT}/callback`, { acknowledged: true });
    expect((await modal.update('x')).id).toBe('m1');
  });

  it('rejects when nobody answers', async () => {
    const interaction = await receiveCommand();
    await expect(interaction.awaitModalSubmit({ time: 10 })).rejects.toMatchObject({ code: 'CollectorEnded' });
  });
});
