# veiled.js

A bot library for Veiled that works like discord.js. It uses Veiled names: `Room`, `Lane` and `Member`.

This is an early alpha. It supports rooms, lanes, roles, messages, reactions, files and embeds. Interactions, members, threads and direct messages are not available yet.

Requires Node.js 22.12 or newer.

```js
import { Client, Events, GatewayIntentBits } from 'veiledjs';

const client = new Client({
  intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages, GatewayIntentBits.MessageContent],
});

client.once(Events.ClientReady, (ready) => {
  console.log(`Logged in as ${ready.user.username} in ${ready.rooms.cache.size} rooms`);
});

client.on(Events.MessageCreate, async (message) => {
  if (message.content === '!ping') await message.reply('Pong');
});

client.on(Events.ShardError, (error) => console.warn(error.message));
client.on(Events.Error, (error, { event }) => console.error(event, error));

await client.login(process.env.VEILED_BOT_TOKEN);
```

Without the `MessageContent` intent, `content`, `embeds` and `attachments` are empty in gateway messages.

## Messages

```js
import { AttachmentBuilder, EmbedBuilder } from 'veiledjs';

const lane = client.lanes.cache.get(laneId);

await lane.send({
  content: 'Report',
  embeds: [new EmbedBuilder().setTitle('Today').setColor('#5865f2').setImage('attachment://chart.png')],
  files: [new AttachmentBuilder('./chart.png').setDescription('Chart')],
  allowedMentions: { parse: [] },
});

const recent = await lane.messages.fetch({ limit: 50 });
const message = await lane.messages.fetch(messageId);

await message.edit('New text');
await message.react('👍');
await message.pin();
await message.delete();
await lane.bulkDelete(10);
```

- A reply mentions the author. To prevent that, set `allowedMentions: { repliedUser: false }`.
- A file can be a path, a `Buffer`, a `Blob` or a stream. The library does not download remote files.
- `message.uploadFailures` lists the files that Veiled could not attach.
- Each upload must finish within `requestTimeoutMs` (15 seconds by default).
- `lane.messages.fetch()` always asks the API. `lane.messages.cache` holds the last 200 messages of the lane.
- `edit()` returns a new `Message`. The cached message changes when the gateway sends the update.

## Events

| Event | When it fires |
| --- | --- |
| `clientReady` | The bot is connected and its cache is loaded |
| `messageCreate`, `messageDelete` | A message was sent or deleted |
| `messageUpdate` | A message changed. Your listener receives the old and the new message |
| `messageDeleteBulk` | Several messages were deleted together |
| `messageReactionAdd`, `messageReactionRemove` | A reaction changed. Your listener receives the reaction and the user |
| `roomCreate`, `roomUpdate`, `roomDelete` | The bot joined a room, the room changed, or the bot left it |
| `laneCreate`, `laneUpdate`, `laneDelete` | A lane changed |
| `roleCreate`, `roleUpdate`, `roleDelete` | A role changed |
| `raw` | The gateway sent an event of any type |
| `error` | One of your event listeners failed. Without an `error` listener, the process stops |
| `shardError` | The connection, a cache reload, a replay acknowledgement or the processing of an event failed |
| `shardDisconnect` | The gateway connection closed |
| `shardResume` | The gateway connection returned and the cache is loaded again |

The client loads the cache at login and after each reconnect. Room, lane and role events update the cache. They do not fire for changes that the client finds during a reload.

A message that is not in the cache arrives as a `PartialMessage`, with `partial` set to `true`. It has IDs only. Call `message.fetch()` to load it, unless it was deleted. A reaction event has a `PartialUser`, which also has `fetch()`.

`client.destroy()` stops new events. It does not cancel requests that your bot already sent, and it does not stop a listener that is running. If that listener fails later, the client still emits `error`.

## Replay

After a reconnect, the gateway sends some missed events again. The client acknowledges each one after your listeners finish. If a listener fails, the client still acknowledges the event, then emits `error`. Your listeners do not receive that event again.

The `error` listener also receives the event that failed. A bot can save it and process it later:

```js
client.on(Events.Error, (error, { event, payload }) => {
  console.error(event, payload.gateway_event_id, error);
});
```

To retry failed events, set `autoAcknowledgeReplay: false`. Then call `client.gateway.acknowledgeReplay(eventId)` for each replayed event, or `client.gateway.retryReplay(eventId)` to run your listeners again. The event ID is `payload.gateway_event_id`, and a replayed event has `payload.gateway_event_replayed` set to `true`. The gateway sends the next missed event only after you acknowledge the current one.

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run smoke
```

`npm run smoke` needs a build.
