import { loadConfig } from './config.js';
import { onInteraction, onMessage, onReaction, SLASH_COMMANDS } from './handlers.js';
import { createPlatform } from './platforms.js';

try {
  process.loadEnvFile(new URL('.env', import.meta.url));
} catch {}

const config = loadConfig();
const running = config.platforms.map(({ name, token }) => ({ token, ...createPlatform(name, config) }));

for (const platform of running) {
  const { client, library: { Events }, name } = platform;
  const guard = (handler) => (...args) => handler(...args, platform).catch((error) => console.error(`[${name}]`, error));
  client.once(Events.ClientReady, guard(async () => {
    console.log(`[${name}] ready as ${client.user.username}`);
    await platform.register(SLASH_COMMANDS);
  }));
  client.on(Events.MessageCreate, guard(onMessage));
  client.on(Events.InteractionCreate, guard(onInteraction));
  client.on(Events.MessageReactionAdd, (reaction, user) => guard(onReaction)(reaction, user));
  client.on(Events.Error, (error) => console.error(`[${name}]`, error));
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => running.forEach(({ client }) => client.destroy()));

await Promise.all(running.map(({ client, token }) => client.login(token)));
