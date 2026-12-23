# veiled.js

A bot library for Veiled that works like discord.js. It uses Veiled names: `Room`, `Lane` and `Member`.

This is an early alpha. A client can log in, load its rooms, lanes and roles, and receive raw gateway events. Messages, interactions and builders are not available yet.

Requires Node.js 22.12 or newer.

```js
import { Client, Events, GatewayIntentBits } from 'veiledjs';

const client = new Client({ intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages] });

client.once(Events.ClientReady, (ready) => {
  console.log(`Logged in as ${ready.user.username} in ${ready.rooms.cache.size} rooms`);
});

client.on(Events.Raw, ({ event }) => console.log(event));
client.on(Events.ShardError, (error) => console.warn(error.message));
client.on(Events.Error, console.error);

await client.login(process.env.VEILED_BOT_TOKEN);
```

## Events

| Event | When it fires |
| --- | --- |
| `clientReady` | The bot is connected and its cache is loaded |
| `raw` | The gateway sent an event |
| `error` | One of your event listeners failed. Without an `error` listener, the process stops |
| `shardError` | The connection, a cache reload or a replay acknowledgement failed. The client tries again |
| `shardDisconnect` | The gateway connection closed |
| `shardResume` | The gateway connection returned and the cache is loaded again |

The client loads the cache at login and after each reconnect. Gateway events do not change the cache yet.

## Replay

After a reconnect, the gateway sends some missed events again. The client acknowledges each one after your listeners finish. If a listener fails, the client does not acknowledge the event, and the gateway sends no further missed events until you call `client.gateway.retryReplay(eventId)` or the client reconnects.

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run smoke
```

`npm run smoke` needs a build.
