# veiled.js

A bot library for Veiled that works like discord.js. It uses Veiled names: `Room`, `Lane` and `Member`.

This is an early alpha. It supports rooms, lanes, roles, messages, reactions, files, embeds, commands, interactions and collectors. Member management, threads and direct messages are not available yet.

Requires Node.js 22.12 or newer.

```js
import { Client, Events, GatewayIntentBits, SlashCommandBuilder } from 'veiledjs';

const client = new Client({
  intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages, GatewayIntentBits.MessageContent, GatewayIntentBits.Interactions],
});

const ping = new SlashCommandBuilder().setName('ping').setDescription('Replies with Pong');

client.once(Events.ClientReady, async (ready) => {
  await ready.application.commands.set([ping]);
  console.log(`Logged in as ${ready.user.username} in ${ready.rooms.cache.size} rooms`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === 'ping') await interaction.reply('Pong');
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

## Commands

`client.application.commands.set(commands, roomId)` replaces all commands of the bot in one room. Without `roomId`, it replaces the global commands. Veiled has no route that adds one command, so there is no `create()`. Use `fetch({ roomId })` to list commands and `delete(id)` to delete one.

```js
const warn = new SlashCommandBuilder()
  .setName('warn')
  .setDescription('Warn a member')
  .setDefaultMemberPermissions('KickMembers')
  .addUserOption((option) => option.setName('who').setDescription('Member').setRequired())
  .addStringOption((option) => option.setName('why').setDescription('Reason').setAutocomplete());
```

Read the values with `interaction.options.getUser('who', true)`, `getString('why')` and the other `get` methods. Use `ContextMenuCommandBuilder` for user and message commands.

## Interactions

```js
const row = new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('confirm').setLabel('Confirm').setStyle(ButtonStyle.Danger),
);
const reply = await interaction.reply({ content: 'Are you sure?', components: [row], ephemeral: true });
const button = await reply.awaitMessageComponent({ time: 30_000 });
await button.update({ content: 'Done', components: [] });
```

- Commands, components and modals have `reply`, `deferReply`, `editReply`, `fetchReply`, `deleteReply` and `followUp`. Components, and modals that a component opened, also have `update` and `deferUpdate`.
- Commands and components have `showModal` and `awaitModalSubmit`. Autocomplete has `respond`.
- Answer a command, or call `deferReply()`, within 3 minutes. Veiled waits only about 2.75 seconds for autocomplete.
- `reply()`, `editReply()` and `followUp()` return an `InteractionReply`, not a `Message`. Call its `fetch()` to load the content.
- For a private reply, set `ephemeral: true` or `flags: MessageFlags.Ephemeral`.
- After `deferUpdate()` on a public message, the first `followUp()` must be public. Veiled refuses a private one.
- After you update a private command reply, Veiled refuses `followUp()` on that interaction.
- Call `download()` on an attachment option before `deferReply()`. Veiled refuses the download after it.
- A select menu always has `values`. On a public message, Veiled does not send the selected users, so `interaction.users` is empty.
- Veiled refuses its own custom emoji in buttons and select menus. Unicode emoji work.
- Interactions in direct messages arrive only in the `raw` event.

`ContainerBuilder`, `SectionBuilder`, `TextDisplayBuilder` and the other layout builders go in `components` too. You cannot combine them with `content` or `embeds`.

## Collectors

```js
const answers = await lane.awaitMessages({ filter: (message) => message.author.id === userId, max: 1, time: 30_000 });

const collector = message.createReactionCollector({ time: 60_000 });
collector.on('collect', (reaction, user) => console.log(reaction.emoji.name, user.id));
collector.on('end', (collected, reason) => console.log(collected.size, reason));
```

- Lanes, messages and interaction replies have `createMessageComponentCollector` and `awaitMessageComponent`. Lanes also have `createMessageCollector` and `awaitMessages`. Messages also have `createReactionCollector` and `awaitReactions`.
- The options are `filter`, `time`, `idle` and `max`.
- `awaitMessageComponent` and `awaitModalSubmit` reject with `CollectorEnded` when nothing arrives. `awaitMessages` and `awaitReactions` resolve with what they have, unless `errors` contains the end reason.
- A failed `collect` listener goes to the client `error` event. Handle errors inside an `end` listener yourself.
- A lane collector also receives messages from threads in that lane. A collector does not stop when its message is deleted.

## Events

| Event | When it fires |
| --- | --- |
| `clientReady` | The bot is connected and its cache is loaded |
| `clientDestroy` | You called `client.destroy()`, or the login failed |
| `interactionCreate` | A member used a command, a component, a modal or autocomplete |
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
