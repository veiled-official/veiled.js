import { Client, EmbedBuilder, Events, GatewayIntentBits, SlashCommandBuilder } from '@veiled-org/js';

const client = new Client({
  intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages, GatewayIntentBits.MessageContent, GatewayIntentBits.Interactions],
});

const ping = new SlashCommandBuilder().setName('ping').setDescription('Replies with Pong');
const profile = new SlashCommandBuilder()
  .setName('profile')
  .setDescription('Shows a member')
  .addUserOption((option) => option.setName('who').setDescription('The member. Leave empty for yourself'));

client.once(Events.ClientReady, async (ready) => {
  await ready.application.commands.set([ping, profile]);
  console.log(`Logged in as ${ready.user.username} in ${ready.rooms.cache.size} rooms`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === 'ping') await interaction.reply('Pong');
  if (interaction.commandName === 'profile') await showProfile(interaction);
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.author.bot && message.content === '!ping') await message.reply('Pong');
});

client.on(Events.ShardError, (error) => console.warn(error.message));
client.on(Events.Error, (error, { event }) => console.error(event, error));
process.once('SIGINT', () => client.destroy());

await client.login(process.env.VEILED_BOT_TOKEN ?? '');

async function showProfile(interaction) {
  const user = interaction.options.getUser('who') ?? interaction.user;
  const member = interaction.options.getUser('who') ? interaction.options.getMember('who') : interaction.member;
  const embed = new EmbedBuilder()
    .setTitle(member?.displayName ?? user.displayName ?? user.username)
    .setColor('#5865f2')
    .addFields(
      { name: 'Username', value: user.username, inline: true },
      { name: 'Joined', value: member?.joinedAt?.toDateString() ?? 'Not a member', inline: true },
    );
  await interaction.reply({ embeds: [embed], ephemeral: true });
}
