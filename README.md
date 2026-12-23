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
client.on(Events.Error, (error, { event }) => console.error(event, error));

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
