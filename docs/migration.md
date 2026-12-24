---
title: Migrate from discord.js
---

# Migrate from discord.js

veiled.js works like discord.js, but it is not a drop-in replacement. Rename guild and channel code, check your intents, and test each command on Veiled.

This guide compares veiled.js with discord.js v14.

## Steps

1. Create a bot in Veiled and copy its token.
2. Replace the package: `npm uninstall discord.js`, then `npm install @veiled-org/js`.
3. Change the imports from `discord.js` to `@veiled-org/js`.
4. Rename the classes, properties and events. Use the tables below.
5. Replace the intents.
6. Replace the stored Discord IDs. Veiled IDs are different.
7. Register your commands again with `client.application.commands.set()`.
8. Start the bot in a test room and try each command.

## Names

| discord.js | veiled.js |
| --- | --- |
| `Guild`, `client.guilds`, `message.guild` | `Room`, `client.rooms`, `message.room` |
| `guildId` | `roomId` |
| `GuildChannel`, `client.channels`, `message.channel` | `Lane`, `client.lanes`, `message.lane` |
| `channelId` | `laneId` |
| `ChannelType.GuildText` | `LaneType.Text` |
| `GuildMember` | `Member` |
| `ThreadChannel` | `Thread` |
| `DMChannel` | `DmLane` |
| `GuildScheduledEvent`, `guild.scheduledEvents` | `ScheduledEvent`, `room.scheduledEvents` |
| `guild.members.me` | `room.members.me`, after `room.members.fetchMe()` |
| `guild.roles.everyone` | `room.roles.everyone` |
| `channel.rateLimitPerUser` | `lane.slowmode`. The option and `setRateLimitPerUser()` keep their names |
| `role.hexColor` | Not available. `role.color` is a number |
| `user.displayAvatarURL()` | `user.avatar` |
| `user.tag` | `user.username` |
| `message.inGuild()` | `message.room !== null` |
| `interaction.inGuild()` | `interaction.inRoom()` |
| `interaction.channel`, `interaction.guild` | `interaction.lane`, `interaction.room` |
| `options.getChannel()`, `addChannelOption()` | `options.getLane()`, `addLaneOption()` |
| `ChannelSelectMenuBuilder` | `LaneSelectMenuBuilder` |
| `DiscordAPIError` | `VeiledApiError` |

In a thread, `message.lane` is the parent lane and `message.thread` is the thread. In a direct message, `message.lane` is `null` and `message.dm` is the conversation.

These names do not change: `Client`, `Collection`, `Message`, `Role`, `User`, `Webhook`, `WebhookClient`, `EmbedBuilder`, `SlashCommandBuilder`, `ButtonBuilder`, `ModalBuilder`, `ActionRowBuilder`, `AttachmentBuilder`, `message.reply()`, `member.kick()` and `lane.send()`.

## Events

| discord.js | veiled.js |
| --- | --- |
| `guildCreate`, `guildUpdate`, `guildDelete` | `roomCreate`, `roomUpdate`, `roomDelete` |
| `channelCreate`, `channelUpdate`, `channelDelete` | `laneCreate`, `laneUpdate`, `laneDelete` |
| `guildMemberAdd`, `guildMemberUpdate`, `guildMemberRemove` | `roomMemberAdd`, `roomMemberUpdate`, `roomMemberRemove` |
| `guildBanAdd`, `guildBanRemove` | `roomBanAdd`, `roomBanRemove` |
| `guildScheduledEventCreate` and its family | `roomScheduledEventCreate` and its family |
| `threadMembersUpdate` | `threadMemberAdd`, `threadMemberRemove` |

Message, reaction, role, thread, emoji and invite events keep their names. `clientReady`, `interactionCreate`, `shardError` and `shardDisconnect` do too. `shardReconnecting` does not exist. `typingStart`, `presenceUpdate` and `voiceStateUpdate` arrive only through the `raw` event, with their Veiled names.

An error in an event listener goes to the `error` event of the client. Without an `error` listener, the process stops.

## Intents

| discord.js | veiled.js |
| --- | --- |
| `Guilds` | `Rooms`, `Roles` and `Threads` |
| `GuildMembers` | `Members` |
| `GuildModeration` | `Moderation` |
| `GuildMessages` | `Messages` |
| `GuildMessageReactions` | `Reactions` |
| `GuildInvites` | `Invites` |
| `GuildWebhooks` | `Webhooks` |
| `GuildScheduledEvents` | `ScheduledEvents` |
| `GuildPresences` | `Presence` |
| `GuildVoiceStates` | `VoiceStates` |
| `GuildMessagePolls` | `Polls` |
| `MessageContent` | `MessageContent` |
| `DirectMessages` | `DmMessages` |
| `DirectMessageReactions` | `DmReactions` |
| No intent needed | `Interactions`. Commands and buttons do not arrive without it |

Do not copy numeric intent values. The bits are different.

## Permissions

The permission bits have the same values as in Discord. These names change:

| discord.js | veiled.js |
| --- | --- |
| `ManageGuild` | `ManageRoom` |
| `ManageChannels` | `ManageLanes` |
| `ViewChannel` | `ViewLanes` |
| `CreateInstantInvite` | `CreateInvite` |
| `ViewGuildInsights` | `ViewInsights` |
| `ManageGuildExpressions`, `CreateGuildExpressions` | `ManageRoomExpressions`, `CreateRoomExpressions` |

`member.permissions` contains the room permissions only. `lane.permissionsFor()` does not exist.

## Commands and interactions

Before:

```js
const rest = new REST().setToken(token);
await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
```

After:

```js
await client.application.commands.set(commands, roomId);
```

- `set()` replaces all commands of that scope. There is no `create()` or `edit()` for one command.
- `reply()` returns an `InteractionReply`. Call its `fetch()` to load the message. `withResponse` and `fetchReply` do not exist as options.
- `ephemeral: true` and `flags: MessageFlags.Ephemeral` both work.
- You have 3 minutes to answer a command, not 3 seconds. Autocomplete must answer within about 2.75 seconds.

The README lists the other interaction limits.

## Behavior that is different

- **IDs:** Veiled IDs are strings without a timestamp. Do not use `BigInt(id)`, `SnowflakeUtil` or a comparison of two IDs to find the older one. Use `createdTimestamp`.
- **Members:** the client loads no members at login. Use `room.members.fetch(id)`.
- **Updates:** `edit()` and the `set` methods return an updated copy. The cached object changes when the event arrives. Without the intent for that event, the method changes the cached object itself.
- **Rate limits:** Veiled counts 5 messages per 5 seconds for the whole bot, not for each channel. The client waits and sends again after a 429 answer.
- **Colors:** use a number, `'#rrggbb'` or `[red, green, blue]`. Names such as `'Red'` do not work.
- **Replies:** a reply mentions the author, as in discord.js. Set `allowedMentions: { repliedUser: false }` to prevent that.
- **Threads:** `startThread()` needs a message. A new thread without a message works only in a forum lane, with the `message` option. `thread.delete()` also deletes the first message.
- **Unsupported options:** the client throws a `VeiledError` with the code `UnsupportedOption`. It does not ignore the option.
- **Modules:** the package is an ES module. `require('@veiled-org/js')` works on Node.js 22.12 or newer.

## Not available

| Feature | What to do |
| --- | --- |
| Voice playback, `@discordjs/voice` | Veiled uses a different voice system. Remove this code. The [music bot example](../examples/music-bot/README.md) shows a voice client |
| `ShardingManager`, `shards: 'auto'` | Start one process for each shard with `shard: [id, count]` |
| Audit log, auto-moderation rules, `guild.edit()` | Veiled has no bot route for these |
| Edits and deletions of direct messages from users | Veiled does not send these events to bots |
| Modals in direct messages | Ask with a message and `dm.awaitMessages()` |
| Webhook messages in a thread, sending polls or stickers | Not supported |
