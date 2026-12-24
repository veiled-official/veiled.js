import assert from 'node:assert/strict';
import test from 'node:test';
import * as discord from 'discord.js';
import * as veiled from '@veiled-org/js';
import { loadConfig } from './config.js';
import { BUTTON_ID, onInteraction, onMessage, onReaction, parseCommand } from './handlers.js';
import { createPlatform } from './platforms.js';

const libraries = { discord, veiled };

test('reads the command name', () => {
  assert.equal(parseCommand('.PING a b'), 'ping');
  assert.equal(parseCommand('ping'), null);
  assert.equal(parseCommand('.'), null);
  assert.equal(parseCommand(undefined), null);
});

test('reads the wanted platforms and reports missing tokens', () => {
  assert.deepEqual(loadConfig({ ONLY_PLATFORM: 'veiled', VEILED_BOT_TOKEN: 'a' }).platforms, [{ name: 'veiled', token: 'a' }]);
  assert.throws(() => loadConfig({ VEILED_BOT_TOKEN: 'a' }), /DISCORD_TOKEN/);
});

for (const [name, library] of Object.entries(libraries)) {
  const platform = { name, library, client: { user: { id: 'bot' } } };

  test(`${name}: creates its client`, async () => {
    const { client } = createPlatform(name, { apiUrl: 'http://localhost:3000', gatewayUrl: 'http://localhost:3001' });
    assert.ok(client);
    await client.destroy();
  });

  test(`${name}: sends the button and answers the click in private`, async () => {
    const sent = [];
    await onMessage({ content: '.button', author: { bot: false }, reply: async (body) => sent.push(body) }, platform);
    const button = sent[0].components[0].toJSON().components[0];
    assert.equal(button.custom_id, BUTTON_ID);
    await onInteraction({ customId: button.custom_id, user: { username: 'ada' }, isChatInputCommand: () => false, isButton: () => true, reply: async (body) => sent.push(body) }, platform);
    assert.equal(Number(sent[1].flags), 64);
  });

  test(`${name}: answers a reaction from a user, not from itself`, async () => {
    const sent = [];
    const message = { author: { id: 'bot' }, reply: async (body) => sent.push(body) };
    const reaction = { emoji: { name: '✅' }, message: { partial: true, fetch: async () => message } };
    await onReaction(reaction, { id: 'bot' }, platform);
    await onReaction(reaction, { id: 'ada', username: 'ada' }, platform);
    assert.deepEqual(sent, [`ada reacted with ✅. (${name})`]);
  });
}
