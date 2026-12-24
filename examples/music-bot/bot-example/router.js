import { failure } from './embeds.js';

export function createRouter({ api, commands, prefix }) {
  const byName = new Map(commands.map((command) => [command.name, command]));

  return async function handleMessage(message) {
    if (message.author?.isBot || !message.content?.startsWith(prefix)) return;

    const [name, ...args] = message.content.trim().slice(prefix.length).split(/\s+/);
    const command = byName.get(name.toLowerCase());
    if (!command) return;

    const context = {
      message,
      args,
      api,
      reply: (embed) => api.sendEmbed(message.laneId, embed, message.id),
      roomId: async () => {
        const lane = await api.lane(message.laneId);
        if (!lane?.roomId) throw new Error('Could not determine the room.');
        return lane.roomId;
      },
    };

    try {
      await command.run(context);
    } catch (error) {
      console.error(`Command ${name} failed:`, error.message);
      await context.reply(failure(error.message)).catch(() => {});
    }
  };
}
