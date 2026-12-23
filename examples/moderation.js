import { ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, Events, GatewayIntentBits, SlashCommandBuilder } from '@veiled-org/js';

const client = new Client({
  intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Roles, GatewayIntentBits.Members, GatewayIntentBits.Moderation, GatewayIntentBits.Interactions],
});

const REFUSED = 'You and I must both have a higher role than that member.';

const timeout = new SlashCommandBuilder()
  .setName('timeout')
  .setDescription('Stops a member from talking')
  .setDefaultMemberPermissions('ModerateMembers')
  .addUserOption((option) => option.setName('who').setDescription('The member').setRequired())
  .addIntegerOption((option) => option.setName('minutes').setDescription('How long').setMinValue(1).setMaxValue(1440).setRequired())
  .addStringOption((option) => option.setName('why').setDescription('The reason').setMaxLength(512));

const ban = new SlashCommandBuilder()
  .setName('ban')
  .setDescription('Bans a member after you confirm')
  .setDefaultMemberPermissions('BanMembers')
  .addUserOption((option) => option.setName('who').setDescription('The member').setRequired())
  .addStringOption((option) => option.setName('why').setDescription('The reason').setMaxLength(512));

client.once(Events.ClientReady, async (ready) => {
  await ready.application.commands.set([timeout, ban]);
  console.log(`Logged in as ${ready.user.username}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  try {
    await moderate(interaction);
  } catch (error) {
    console.error(error);
    const answer = { content: 'That did not work. Check my permissions and try again.', components: [] };
    await (interaction.replied ? interaction.editReply(answer) : interaction.reply({ ...answer, ephemeral: true }));
  }
});

client.on(Events.ShardError, (error) => console.warn(error.message));
client.on(Events.Error, (error, { event }) => console.error(event, error));
process.once('SIGINT', () => client.destroy());

await client.login(process.env.VEILED_BOT_TOKEN ?? '');

async function moderate(interaction) {
  const target = interaction.options.getMember('who');
  if (!target || !(await canModerate(interaction.member, target))) {
    await interaction.reply({ content: REFUSED, ephemeral: true });
    return;
  }
  if (interaction.commandName === 'timeout') await timeoutMember(interaction, target);
  if (interaction.commandName === 'ban') await confirmBan(interaction, target);
}

async function canModerate(member, target) {
  await member.room.members.fetchMe();
  return target.manageable && outranks(member, target, member.room.ownerId);
}

function outranks(member, target, ownerId) {
  return member.id === ownerId || (member.roles.highest?.position ?? 0) > (target.roles.highest?.position ?? 0);
}

async function timeoutMember(interaction, target) {
  const minutes = interaction.options.getInteger('minutes', true);
  await target.timeout(minutes * 60_000, interaction.options.getString('why') ?? undefined);
  await interaction.reply({ content: `${target.displayName} cannot talk for ${minutes} minutes.`, ephemeral: true });
}

async function confirmBan(interaction, target) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ban').setLabel('Ban').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary),
  );
  const reply = await interaction.reply({ content: `Ban ${target.displayName}?`, components: [row], ephemeral: true });
  const button = await reply.awaitMessageComponent({ time: 30_000 }).catch(() => null);
  await button?.deferUpdate();
  if (button?.customId !== 'ban') {
    await interaction.editReply({ content: 'Nobody was banned.', components: [] });
    return;
  }
  const [member, current] = await Promise.all([interaction.member.fetch(), target.fetch()]);
  if (!(await canModerate(member, current))) {
    await interaction.editReply({ content: REFUSED, components: [] });
    return;
  }
  const reason = interaction.options.getString('why');
  await current.ban(reason === null ? {} : { reason });
  await interaction.editReply({ content: `${target.displayName} is banned.`, components: [] });
}
