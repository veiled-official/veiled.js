export const PREFIX = '.';
export const BUTTON_ID = 'test:button';
export const SLASH_COMMANDS = [{ name: 'whisper', description: 'Replies with a private message that only you can see.' }];

export function parseCommand(content) {
  if (typeof content !== 'string' || !content.startsWith(PREFIX)) return null;
  return content.slice(PREFIX.length).trim().split(/\s+/)[0].toLowerCase() || null;
}

export function buttonRow({ ActionRowBuilder, ButtonBuilder, ButtonStyle }) {
  return new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(BUTTON_ID).setLabel('Click me').setStyle(ButtonStyle.Primary));
}

const messageCommands = {
  ping: (message, { name }) => message.reply({ content: `Pong! (${name})`, allowedMentions: { repliedUser: false } }),
  button: (message, { name, library }) => message.reply({ content: `Button test (${name})`, components: [buttonRow(library)] }),
  react: async (message, { name }) => {
    await message.react('👍');
    await message.reply(`React with ✅ on this message to test reaction events. (${name})`);
  },
};

export async function onMessage(message, platform) {
  if (message.author?.bot) return;
  const command = parseCommand(message.content);
  if (command && Object.hasOwn(messageCommands, command)) await messageCommands[command](message, platform);
}

export async function onInteraction(interaction, { name, library }) {
  const reply = (content) => interaction.reply({ content: `${content} (${name})`, flags: library.MessageFlags.Ephemeral });
  if (interaction.isChatInputCommand() && interaction.commandName === 'whisper') await reply('Only you can see this.');
  if (interaction.isButton() && interaction.customId === BUTTON_ID) await reply(`${interaction.user.username} clicked the button. Only you can see this.`);
}

export async function onReaction(reaction, user, { name, client }) {
  if (user.id === client.user.id || user.bot || reaction.emoji.name !== '✅') return;
  const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
  if (message.author?.id === client.user.id) await message.reply(`${user.username ?? 'Someone'} reacted with ✅. (${name})`);
}
