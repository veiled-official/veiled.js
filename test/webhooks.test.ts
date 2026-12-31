import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, Events, GatewayIntentBits, MessageFlags, WebhookClient, type Lane } from '../src/index.js';
import { FakeVeiled, messageData } from './support/FakeVeiled.js';
import { token } from './support/token.js';

const webhook = { id: 'hook-1', laneId: 'lane-1', roomId: 'room-1', name: 'CI', avatarUrl: null, creatorId: 'user-1', createdAt: '2026-01-02T03:04:05.000Z' };

let server: FakeVeiled;
let client: Client;
let lane: Lane;

const lastRequest = () => server.requests.at(-1)!;

beforeEach(async () => {
  server = await new FakeVeiled().start();
  server.reply('POST /lanes/lane-1/webhooks', { webhook, webhookUrl: '/api/v1/webhooks/hook-1/secretvalue' });
  client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Webhooks], apiUrl: server.url });
  await client.login(token);
  lane = client.lanes.cache.get('lane-1')!;
});

afterEach(async () => {
  client.destroy();
  await server.stop();
});

describe('Webhooks', () => {
  it('creates a webhook and hides its token', async () => {
    const created = await lane.createWebhook({ name: 'CI' });
    expect(lastRequest().body).toEqual({ name: 'CI' });
    expect([created.token, created.url, created.lane]).toEqual(['secretvalue', `${server.url}/api/v1/webhooks/hook-1/secretvalue`, lane]);
    expect(JSON.stringify(created) + inspect(created, { showHidden: true, depth: 2 })).not.toContain('secretvalue');
  });

  it('lists, fetches, edits, renews and deletes webhooks', async () => {
    server.reply('GET /lanes/lane-1/webhooks', { webhooks: [webhook] });
    server.reply('GET /webhooks/hook-1', { webhook });
    server.reply('PATCH /webhooks/hook-1', { webhook: { ...webhook, roomId: undefined, name: 'New' } });
    server.reply('POST /webhooks/hook-1/token', { webhook, webhookUrl: '/api/v1/webhooks/hook-1/other' });
    server.reply('DELETE /webhooks/hook-1', {});
    expect((await lane.fetchWebhooks()).get('hook-1')?.name).toBe('CI');
    const found = await client.fetchWebhook('hook-1');
    expect(found.token).toBeNull();
    expect((await found.edit({ name: 'New', lane })).name).toBe('New');
    expect([lastRequest().body, found.roomId]).toEqual([{ name: 'New', laneId: 'lane-1' }, 'room-1']);
    expect((await found.resetToken()).token).toBe('other');
    await found.delete();
    expect(lastRequest()).toMatchObject({ method: 'DELETE', path: '/webhooks/hook-1' });
  });

  it('sends with the bot token, as JSON or multipart', async () => {
    server.reply('GET /webhooks/hook-1', { webhook });
    server.reply('POST /bots/webhooks/hook-1/messages', { message: messageData('w1', { webhookId: 'hook-1' }) });
    const found = await client.fetchWebhook('hook-1');
    const sent = await found.send({ content: 'x', username: 'Build', avatarURL: 'https://cdn.test/a.png', flags: MessageFlags.IsComponentsV2 });
    expect(sent.webhookId).toBe('hook-1');
    expect(lastRequest().body).toEqual({ content: 'x', username: 'Build', avatar_url: 'https://cdn.test/a.png' });
    await found.send({ files: [{ attachment: Buffer.from('abc'), name: 'a.txt', description: 'A' }] });
    expect(lastRequest().body).toContain('{"attachments":[{"id":0,"filename":"a.txt","description":"A"}]}');
    expect(lastRequest().body).toContain('name="files[0]"; filename="a.txt"');
    await expect(found.send({ content: 'x', flags: MessageFlags.Ephemeral })).rejects.toMatchObject({ code: 'UnsupportedOption' });
  });

  it('sends, edits and deletes without a bot token', async () => {
    server.reply('POST /webhooks/hook-1/secretvalue?wait=true', { message: messageData('w1') });
    server.reply('PATCH /webhooks/hook-1/secretvalue/messages/w1', { message: messageData('w1', { content: 'y <span data-type="everyone">@everyone</span>' }) });
    server.reply('DELETE /webhooks/hook-1/secretvalue/messages/w1', {});
    const hook = new WebhookClient({ url: `${server.url}/api/v1/webhooks/hook-1/secretvalue` });
    expect((await hook.send('x')).id).toBe('w1');
    expect(lastRequest().authorization).toBeUndefined();
    expect((await hook.editMessage('w1', 'y')).content).toBe('y @everyone');
    await hook.deleteMessage('w1');
    expect(lastRequest().method).toBe('DELETE');
    expect(inspect(hook) + JSON.stringify(hook)).not.toContain('secretvalue');
    expect(() => new WebhookClient({ id: 'a/b', token: 'secretvalue' })).toThrow(expect.objectContaining({ code: 'TokenInvalid' }));
  });

  it.each(['WEBHOOK_CREATE', 'WEBHOOK_UPDATE', 'WEBHOOK_DELETE'])('turns %s into webhooksUpdate', async (event) => {
    const updated = vi.fn();
    client.on(Events.WebhooksUpdate, updated);
    server.sockets.at(-1)!.emit(event, { roomId: 'room-1', laneId: 'lane-1', webhookId: 'hook-1' });
    await vi.waitFor(() => expect(updated).toHaveBeenCalledWith(lane));
  });
});
