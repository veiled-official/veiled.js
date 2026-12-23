import assert from 'node:assert/strict';
import { Client, Collection, EmbedBuilder, Events, GatewayIntentBits, PermissionsBitField, SlashCommandBuilder } from '@veiled-org/js';

const client = new Client({ intents: [GatewayIntentBits.Rooms] });
assert.equal(client.isReady(), false);
assert.equal(Events.ClientReady, 'clientReady');
assert.equal(new Collection([['a', 1]]).first(), 1);
assert.deepEqual(new EmbedBuilder().setTitle('Hi').toJSON(), { title: 'Hi' });
assert.equal(new SlashCommandBuilder().setName('ping').toJSON().name, 'ping');
assert.ok(new PermissionsBitField('8').has('ManageRoom'));
await assert.rejects(client.login('bad'), { code: 'TokenInvalid' });
console.log('ES module import works');
