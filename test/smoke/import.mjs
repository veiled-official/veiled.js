import assert from 'node:assert/strict';
import { Client, Collection, Events, GatewayIntentBits, PermissionsBitField } from 'veiledjs';

const client = new Client({ intents: [GatewayIntentBits.Rooms] });
assert.equal(client.isReady(), false);
assert.equal(Events.ClientReady, 'clientReady');
assert.equal(new Collection([['a', 1]]).first(), 1);
assert.ok(new PermissionsBitField('8').has('ManageRoom'));
await assert.rejects(client.login('bad'), { code: 'TokenInvalid' });
console.log('ES module import works');
