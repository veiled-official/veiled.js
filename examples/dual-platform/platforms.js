import * as discord from 'discord.js';
import * as veiled from '@veiled-org/js';

function discordPlatform({ guildId }) {
  const { GatewayIntentBits, Partials } = discord;
  const client = new discord.Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildMessageReactions, GatewayIntentBits.MessageContent],
    partials: [Partials.Message, Partials.Reaction, Partials.User],
  });
  const register = async (commands) => {
    if (guildId) await client.application.commands.set(commands, guildId);
    else console.warn('[discord] DISCORD_GUILD_ID is not set. Slash commands were not registered.');
  };
  return { library: discord, client, register };
}

function veiledPlatform({ apiUrl, gatewayUrl }) {
  const { GatewayIntentBits } = veiled;
  const client = new veiled.Client({
    intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages, GatewayIntentBits.Reactions, GatewayIntentBits.MessageContent, GatewayIntentBits.Interactions],
    ...(apiUrl ? { apiUrl } : {}),
    ...(gatewayUrl ? { gatewayUrl } : {}),
  });
  client.on(veiled.Events.ShardError, (error) => console.warn('[veiled]', error.message));
  const register = async (commands) => {
    for (const roomId of client.rooms.cache.keys()) await client.application.commands.set(commands, roomId);
  };
  return { library: veiled, client, register };
}

const factories = { discord: discordPlatform, veiled: veiledPlatform };

export function createPlatform(name, config) {
  return { name, ...factories[name](config) };
}
