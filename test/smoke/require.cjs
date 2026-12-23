const assert = require('node:assert/strict');
const { Client, GatewayIntentBits } = require('@veiled-org/js');

assert.equal(new Client({ intents: [GatewayIntentBits.Messages] }).intents.bitfield, 4);
console.log('CommonJS require works');
