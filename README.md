<h1>
  <img src="https://raw.githubusercontent.com/veiled-official/veiled.js/main/guide/public/icon.png" alt="" width="36" align="top">
  veiled.js
</h1>

[![npm version](https://img.shields.io/npm/v/@veiled-org/js?color=6366f1)](https://www.npmjs.com/package/@veiled-org/js)
[![CI](https://github.com/veiled-official/veiled.js/actions/workflows/ci.yml/badge.svg)](https://github.com/veiled-official/veiled.js/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/@veiled-org/js?color=6366f1)](https://github.com/veiled-official/veiled.js/blob/main/LICENSE)

A Node.js library for Veiled bots. It works like discord.js and uses Veiled names: `Room`, `Lane` and `Member`.

[Guide](https://veiled-official.github.io/veiled.js/) · [API reference](https://veiled-official.github.io/veiled.js/api-reference/index.html) · [Coming from discord.js](https://veiled-official.github.io/veiled.js/migrating-from-discord-js/) · [Examples](https://github.com/veiled-official/veiled.js/tree/main/examples) · [Developer portal](https://dev.veiled.lol/) · [Veiled docs](https://docs.veiled.lol/)

## Features

- Slash commands, context menus, autocomplete and modals
- Buttons, select menus, embeds and display components
- Messages, files, reactions, threads, direct messages and collectors
- Rooms, lanes, roles, members, bans, invites, webhooks and scheduled events
- Automatic reconnects and rate limit handling
- TypeScript types and one runtime dependency

The library does not support voice.

## Installation

veiled.js needs Node.js 22.12 or newer.

```sh
npm install @veiled-org/js
```

## Publishing

The `Publish npm package` workflow publishes `@veiled-org/js` when a GitHub
release is published with a tag matching the package version. Configure npm's
trusted publisher for this repository and workflow so GitHub OIDC can publish
without a long-lived token. The workflow also accepts an `NPM_TOKEN` Actions
secret as a fallback. The separate GitHub Packages workflow publishes
`@veiled-official/js` to GitHub Packages.
Increase the package version and use a new matching tag for each npm release.

## Example

This bot registers a `/ping` command and answers it:

```js
import { Client, Events, GatewayIntentBits, SlashCommandBuilder } from '@veiled-org/js';

const client = new Client({
  intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Interactions],
});

const ping = new SlashCommandBuilder().setName('ping').setDescription('Replies with Pong');

client.once(Events.ClientReady, async (ready) => {
  await ready.application.commands.set([ping]);
  console.log(`Logged in as ${ready.user.username}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === 'ping') await interaction.reply('Pong!');
});

client.on(Events.ShardError, (error) => console.warn(error.message));
client.on(Events.Error, (error, { event }) => console.error(event, error));

await client.login(process.env.VEILED_BOT_TOKEN);
```

Put your token in a `.env` file as `VEILED_BOT_TOKEN=<YOUR_BOT_TOKEN>`. Then start the bot:

```sh
node --env-file=.env index.js
```

[Creating a bot](https://veiled-official.github.io/veiled.js/setup/creating-a-bot/) shows how to get the token from the [developer portal](https://dev.veiled.lol/).

## Example bots

| Example | What it shows |
| --- | --- |
| [commands.js](https://github.com/veiled-official/veiled.js/blob/main/examples/commands.js) | Slash commands, an embed and a message command |
| [moderation.js](https://github.com/veiled-official/veiled.js/blob/main/examples/moderation.js) | `/timeout` and `/ban` with role checks and a confirm button |
| [tickets.js](https://github.com/veiled-official/veiled.js/blob/main/examples/tickets.js) | A button, a form and private threads |
| [dual-platform](https://github.com/veiled-official/veiled.js/tree/main/examples/dual-platform) | One bot that runs on Discord and Veiled |
| [music-bot](https://github.com/veiled-official/veiled.js/tree/main/examples/music-bot) | Voice and a music queue, with the API directly |

## Help

- Read the [FAQ](https://veiled-official.github.io/veiled.js/popular-topics/faq/) and the [common errors](https://veiled-official.github.io/veiled.js/popular-topics/errors/).
- Report a problem in the [issues](https://github.com/veiled-official/veiled.js/issues). Remove your token first.
- To change the library or the guide, read [CONTRIBUTING.md](https://github.com/veiled-official/veiled.js/blob/main/CONTRIBUTING.md).

## License

[MIT](https://github.com/veiled-official/veiled.js/blob/main/LICENSE)
