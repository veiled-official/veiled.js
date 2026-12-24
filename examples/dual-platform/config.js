export function loadConfig(env = process.env) {
  const only = env.ONLY_PLATFORM?.trim();
  if (only && only !== 'discord' && only !== 'veiled') throw new Error('ONLY_PLATFORM must be "discord" or "veiled".');
  const tokens = { discord: env.DISCORD_TOKEN?.trim(), veiled: env.VEILED_BOT_TOKEN?.trim() };
  const names = { discord: 'DISCORD_TOKEN', veiled: 'VEILED_BOT_TOKEN' };
  const wanted = only ? [only] : ['discord', 'veiled'];
  const missing = wanted.filter((platform) => !tokens[platform]).map((platform) => names[platform]);
  if (missing.length) throw new Error(`Set ${missing.join(' and ')} in .env.`);
  return {
    platforms: wanted.map((name) => ({ name, token: tokens[name] })),
    guildId: env.DISCORD_GUILD_ID?.trim(),
    apiUrl: env.VEILED_API_URL?.trim(),
    gatewayUrl: env.VEILED_GATEWAY_URL?.trim(),
  };
}
