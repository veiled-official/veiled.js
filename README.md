# veiled.js

A bot library for Veiled that works like discord.js. It uses Veiled names: `Room`, `Lane` and `Member`.

It supports rooms, lanes, roles, members, moderation, threads, invites, webhooks, scheduled events, direct messages, reactions, files, embeds, commands, interactions and collectors.

Requires Node.js 22.12 or newer.

```sh
npm install @veiled-org/js
```

Do you have a discord.js bot? Read the [migration guide](https://github.com/veiled-official/veiled.js/blob/main/docs/migration.md).

```js
import { Client, Events, GatewayIntentBits, SlashCommandBuilder } from '@veiled-org/js';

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

## Examples

| File | What it shows |
| --- | --- |
| [commands.js](https://github.com/veiled-official/veiled.js/blob/main/examples/commands.js) | Slash commands, an embed and a message command |
| [moderation.js](https://github.com/veiled-official/veiled.js/blob/main/examples/moderation.js) | `/timeout` and `/ban` with role checks and a confirm button |
| [tickets.js](https://github.com/veiled-official/veiled.js/blob/main/examples/tickets.js) | A button, a form and private threads |
| [dual-platform](https://github.com/veiled-official/veiled.js/tree/main/examples/dual-platform) | One bot that runs on Discord and Veiled |
| [music-bot](https://github.com/veiled-official/veiled.js/tree/main/examples/music-bot) | Voice and a music queue, with the API directly |

The two folders have their own README. To run one of the single files in this repository, put `VEILED_BOT_TOKEN=<YOUR_BOT_TOKEN>` in a `.env` file. Then run:

```sh
npm ci
npm run build
node --env-file=.env examples/commands.js
```

Each example replaces the global commands of its bot. Use a test bot.

## Messages

```js
import { AttachmentBuilder, EmbedBuilder } from '@veiled-org/js';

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
- `lane.messages.fetch()` also returns messages from threads in that lane. `lane.bulkDelete(10)` reads the last 10 messages and skips the thread messages, so it can delete fewer than 10.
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
- In a direct message, `interaction.inRoom()` is `false` and `interaction.dm` is the conversation. `showModal()` throws there, and each `followUp()` must be private.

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
- A lane collector does not receive messages from a cached thread. Use the collector of the `Thread` for them. A collector does not stop when its message is deleted.

## Members, roles and moderation

```js
const member = await room.members.fetch(userId);
await member.setNickname('Mara');
await member.roles.add(roleId);
await member.timeout(10 * 60_000, 'Spam');
await member.kick('Spam');
await room.bans.create(userId, { reason: 'Spam', deleteMessageSeconds: 86_400 });

const role = await room.roles.create({ name: 'Helper', permissions: ['KickMembers'] });
await role.delete();
```

- The client loads no members at login. Members arrive with messages, interactions, events and `room.members.fetch()`.
- `kickable`, `bannable` and `manageable` compare the member with the bot. Call `room.members.fetchMe()` first.
- Veiled counts `deleteMessageSeconds` in whole days, so use a multiple of 86,400. It takes no reason when it removes a timeout.
- `client.user.setStatus('idle')` and `client.user.setActivity('chess')` change the presence of the bot.

## Lanes, threads and invites

```js
const news = await room.lanes.create({ name: 'news', topic: 'Updates' });
await news.setPosition(0);
await news.permissionOverwrites.edit(roleId, { SendMessages: false });

const thread = await message.startThread({ name: 'Help' });
await thread.send('Hello');
await thread.setArchived();

const invite = await news.createInvite({ maxAge: 3600, maxUses: 5 });
```

- `thread.delete()` also deletes the first message and all replies. This is a rule of the Veiled server.
- Thread history starts with the oldest message. Page through it with `after`.
- `setPosition()` sends the order of all lanes, so the bot must see each lane of the room.
- A forum lane has its tags in `lane.tags`. A new forum post needs a `message`.

## Webhooks, emojis and scheduled events

```js
const webhook = await news.createWebhook({ name: 'Builds' });
await webhook.send({ content: 'Build passed', username: 'CI' });

const outside = new WebhookClient({ url: process.env.VEILED_WEBHOOK_URL });
await outside.send('Build passed');

await room.emojis.create({ attachment: './wave.png', name: 'wave' });

await room.scheduledEvents.create({
  name: 'Game night',
  scheduledStartTime: new Date(Date.now() + 86_400_000),
  entityType: ScheduledEventEntityType.External,
  entityMetadata: { location: 'Town hall' },
  lane: news,
});
```

- `webhook.token` and `webhook.url` exist only after `createWebhook()` or `resetToken()`. The library hides them when you log the webhook.
- The emoji events fire only after you call `room.emojis.fetch()` once. Veiled does not say which emoji changed, so the client compares two lists.
- Every scheduled event needs a `lane`.

## Direct messages

```js
await member.send('Hello');
const dm = await client.dms.create(userId);
const answers = await dm.awaitMessages({ max: 1, time: 60_000 });
```

Direct messages need the `DmMessages` intent. Veiled does not tell bots when a direct message is edited or deleted.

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
| `roomMemberAdd`, `roomMemberRemove`, `roomMemberUpdate` | A member joined, left or changed |
| `roomBanAdd`, `roomBanRemove` | A ban was added or removed |
| `threadCreate`, `threadUpdate`, `threadDelete` | A thread changed. The old thread is `null` when it was not in the cache |
| `threadMemberAdd`, `threadMemberRemove` | A member joined or left a thread |
| `inviteCreate`, `inviteUpdate`, `inviteDelete` | An invite changed |
| `webhooksUpdate` | A webhook of a lane changed. Your listener receives the lane |
| `emojiCreate`, `emojiUpdate`, `emojiDelete` | An emoji changed |
| `roomScheduledEventCreate`, `roomScheduledEventUpdate`, `roomScheduledEventDelete` | A scheduled event changed |
| `roomScheduledEventUserAdd`, `roomScheduledEventUserRemove` | A user answered a scheduled event, or withdrew the answer |
| `raw` | The gateway sent an event of any type |
| `error` | One of your event listeners failed. Without an `error` listener, the process stops |
| `shardError` | The connection, a cache reload, a replay acknowledgement or the processing of an event failed |
| `shardDisconnect` | The gateway connection closed |
| `shardResume` | The gateway connection returned and the cache is loaded again |

The client loads the cache at login and after each reconnect. Room, lane and role events update the cache. They do not fire for changes that the client finds during a reload. The client also forgets its cached members after a reconnect, except the bot.

Methods such as `lane.setName()` and `member.roles.add()` return an updated copy. The cached object changes when the event arrives. Without the intent for that event, the method changes the cached object itself. The same is true for `room.roles.fetch()`, `room.lanes.fetch()` and later calls of `room.emojis.fetch()`.

A message that is not in the cache arrives as a `PartialMessage`, with `partial` set to `true`. It has IDs only. Call `message.fetch()` to load it, unless it was deleted. A reaction event has a `PartialUser`, which also has `fetch()`.

`client.destroy()` stops new events. It does not cancel requests that your bot already sent, and it does not stop a listener that is running. If that listener fails later, the client still emits `error`.

## Replay

After a reconnect, the gateway sends some missed events again. New messages are not among them: Veiled does not send a message again when the bot was offline. Use `lane.messages.fetch()` to find those. The client acknowledges each one after your listeners finish. If a listener fails, the client still acknowledges the event, then emits `error`. Your listeners do not receive that event again.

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

`npm run docs` writes the API reference to `docs/api`. Open `docs/api/index.html` to read it.

`npm run soak` is the 24-hour connection test. It needs a build, a bot token and a test lane. Every 5 minutes it sends, edits and deletes one message, and it checks that each event arrives once.

```sh
VEILED_TEST_LANE=<LANE_ID> node --env-file=.env test/live/soak.mjs
```

The bot needs permission to view the lane and send messages. The last line of the output has `"passed":true` when the test passed. A probe that a connection drop interrupts counts as `interruptedProbes`. The test fails when more than 5% of the probes are interrupted.
