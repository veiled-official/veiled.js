import { io } from 'socket.io-client';
import { createApi } from './bot-example/api.js';
import { buildCommands } from './bot-example/commands/index.js';
import { createRouter } from './bot-example/router.js';

try {
  process.loadEnvFile(new URL('.env', import.meta.url));
} catch {}

const PREFIX = '!';
const token = process.env.VEILED_BOT_TOKEN;
const apiBase = process.env.VEILED_API_URL || 'https://veiled.lol/api/v1';

if (!token) {
  console.error('VEILED_BOT_TOKEN is not set. Add it to .env or the environment.');
  process.exit(1);
}

const api = createApi({ base: apiBase, token });
const { url: gatewayUrl } = await api.gateway();

const { commands, onReaction, destroy, gatewayConnected } = buildCommands({ prefix: PREFIX, music: { api, apiBase, token, gatewayUrl } });
const handleMessage = createRouter({ api, commands, prefix: PREFIX });

const gateway = io(gatewayUrl, { auth: { token: `Bot ${token}` }, transports: ['websocket'] });
gateway.on('connect', () => {
  console.log(`Bot connected with ${commands.length} commands`);
  void gatewayConnected();
});
gateway.on('connect_error', (error) => console.error('Gateway connection failed:', error.message));
gateway.on('disconnect', () => { void destroy(); });
gateway.on('MESSAGE_CREATE', handleMessage);
gateway.on('MESSAGE_REACTION_ADD', (event) => onReaction(event).catch((error) => console.error('Reaction handler failed:', error.message)));
