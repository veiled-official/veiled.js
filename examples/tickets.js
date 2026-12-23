import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  Events,
  GatewayIntentBits,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from '@veiled-org/js';

const client = new Client({
  intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages, GatewayIntentBits.Threads, GatewayIntentBits.Interactions],
});

const panel = new SlashCommandBuilder()
  .setName('tickets')
  .setDescription('Posts the ticket button in this lane')
  .setDefaultMemberPermissions('ManageRoom');

const openRow = new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('ticket:open').setLabel('Open a ticket').setStyle(ButtonStyle.Primary),
);
const form = new ModalBuilder()
  .setCustomId('ticket:form')
  .setTitle('Open a ticket')
  .addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('problem').setLabel('What is the problem?').setStyle(TextInputStyle.Paragraph).setMaxLength(1000),
    ),
  );

client.once(Events.ClientReady, async (ready) => {
  await ready.application.commands.set([panel]);
  console.log(`Logged in as ${ready.user.username}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand()) await interaction.reply({ content: 'Do you need help?', components: [openRow] });
  if (interaction.isButton() && interaction.customId === 'ticket:open') await interaction.showModal(form);
  if (interaction.isModalSubmit() && interaction.customId === 'ticket:form') await answerFailure(interaction, openTicket);
  if (interaction.isButton() && interaction.customId.startsWith('ticket:close:')) await answerFailure(interaction, closeTicket);
});

client.on(Events.ShardError, (error) => console.warn(error.message));
client.on(Events.Error, (error, { event }) => console.error(event, error));
process.once('SIGINT', () => client.destroy());

await client.login(process.env.VEILED_BOT_TOKEN ?? '');

async function answerFailure(interaction, run) {
  try {
    await run(interaction);
  } catch (error) {
    console.error(error);
    const content = 'That did not work. Ask a moderator for help.';
    await (interaction.deferred ? interaction.editReply(content) : interaction.reply({ content, ephemeral: true }));
  }
}

async function openTicket(interaction) {
  const { lane, user, fields } = interaction;
  if (!lane) return;
  await interaction.deferReply({ ephemeral: true });
  const starter = await lane.send({ content: `Ticket from ${user.username}`, allowedMentions: { parse: [] } });
  const thread = await lane.threads.create({ name: `Ticket ${user.username}`, startMessage: starter, private: true });
  await thread.members.add(user);
  const closeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ticket:close:${thread.id}`).setLabel('Close').setStyle(ButtonStyle.Secondary),
  );
  await thread.send({ content: fields.getTextInputValue('problem'), components: [closeRow], allowedMentions: { parse: [] } });
  await interaction.editReply(`Your ticket is open: ${thread.name}`);
}

async function closeTicket(interaction) {
  if (!interaction.lane) return;
  const thread = await interaction.lane.threads.fetch(interaction.customId.slice('ticket:close:'.length));
  await thread.setArchived();
  await interaction.deferUpdate();
}
