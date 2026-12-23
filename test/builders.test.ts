import { describe, expect, it } from 'vitest';
import {
  ActionRowBuilder,
  ApplicationCommandType,
  ContainerBuilder,
  ContextMenuCommandBuilder,
  EmbedBuilder,
  LabelBuilder,
  LaneSelectMenuBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ModalBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  ThumbnailBuilder,
} from '../src/index.js';

describe('EmbedBuilder', () => {
  it('builds the embed that the API accepts', () => {
    const embed = new EmbedBuilder()
      .setTitle('T').setDescription('D').setURL('https://a.test').setColor([255, 0, 16]).setTimestamp(0)
      .setAuthor({ name: 'A', iconURL: 'https://a.test/i.png' }).setFooter({ text: 'F' })
      .setImage('attachment://a.png').setThumbnail('https://a.test/t.png')
      .addFields({ name: 'a', value: '1' }).addFields([{ name: 'b', value: '2', inline: true }]);
    expect(JSON.parse(JSON.stringify(embed))).toEqual({
      title: 'T', description: 'D', url: 'https://a.test', color: 0xff0010, timestamp: '1970-01-01T00:00:00.000Z',
      author: { name: 'A', icon_url: 'https://a.test/i.png' }, footer: { text: 'F' },
      image: { url: 'attachment://a.png' }, thumbnail: { url: 'https://a.test/t.png' },
      fields: [{ name: 'a', value: '1' }, { name: 'b', value: '2', inline: true }],
    });
  });

  it('copies its source, and removes a value that is set to null', () => {
    const source = { title: 'T', fields: [{ name: 'a', value: '1' }] };
    const embed = EmbedBuilder.from(source).setTitle(null).setFields();
    expect([embed.toJSON(), source.title]).toEqual([{ fields: [] }, 'T']);
  });

  it.each([[-1], [0x1000000], ['#12345'], ['red'], [[256, 0, 0]]])('refuses the color %s', (color) => {
    expect(() => new EmbedBuilder().setColor(color as number)).toThrow(expect.objectContaining({ code: 'InvalidColor' }));
  });
});

describe('Command builders', () => {
  it('builds options, subcommands and permissions', () => {
    const command = new SlashCommandBuilder()
      .setName('mod')
      .setDescription('Moderate')
      .setDefaultMemberPermissions('KickMembers')
      .addSubcommandGroup((group) =>
        group.setName('user').setDescription('Users').addSubcommand((sub) =>
          sub
            .setName('warn')
            .setDescription('Warn')
            .addUserOption((option) => option.setName('who').setDescription('Who').setRequired())
            .addStringOption((option) => option.setName('why').setDescription('Why').addChoices({ name: 'Spam', value: 'spam' }).setMaxLength(9))
            .addLaneOption((option) => option.setName('where').setDescription('Where').addLaneTypes('TEXT', 'FORUM')),
        ),
      );
    expect(command.toJSON()).toEqual({
      type: 1, name: 'mod', description: 'Moderate', default_member_permissions: '2',
      options: [{ type: 2, name: 'user', description: 'Users', options: [{ type: 1, name: 'warn', description: 'Warn', options: [
        { type: 6, name: 'who', description: 'Who', required: true },
        { type: 3, name: 'why', description: 'Why', choices: [{ name: 'Spam', value: 'spam' }], max_length: 9 },
        { type: 7, name: 'where', description: 'Where', channel_types: [0, 15] },
      ] }] }],
    });
    expect(new ContextMenuCommandBuilder().setName('Info').setType(ApplicationCommandType.User).toJSON()).toEqual({ name: 'Info', type: 2 });
    expect(() => new LaneSelectMenuBuilder().setLaneTypes('LINK')).toThrow(expect.objectContaining({ code: 'UnsupportedOption' }));
  });
});

describe('Component builders', () => {
  it('builds a container with nested parts', () => {
    const container = new ContainerBuilder()
      .setAccentColor('#ff0000')
      .addSectionComponents(new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent('Hi')).setThumbnailAccessory(new ThumbnailBuilder().setURL('https://a.test/i.png')))
      .addSeparatorComponents(new SeparatorBuilder().setSpacing(2))
      .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://a.png')))
      .addActionRowComponents(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('s').addOptions({ label: 'A', value: 'a' }, new StringSelectMenuOptionBuilder().setLabel('B').setValue('b').setEmoji('👍'))));
    expect(container.toJSON()).toEqual({
      type: 17, accent_color: 0xff0000,
      components: [
        { type: 9, components: [{ type: 10, content: 'Hi' }], accessory: { type: 11, media: { url: 'https://a.test/i.png' } } },
        { type: 14, spacing: 2 },
        { type: 12, items: [{ media: { url: 'attachment://a.png' } }] },
        { type: 1, components: [{ type: 3, custom_id: 's', options: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b', emoji: { name: '👍' } }] }] },
      ],
    });
  });

  it('builds a modal with a row and a label', () => {
    const name = new TextInputBuilder().setCustomId('name').setLabel('Name').setStyle(TextInputStyle.Short);
    const pick = new StringSelectMenuBuilder().setCustomId('pick').addOptions({ label: 'A', value: 'a' });
    const modal = new ModalBuilder().setCustomId('m').setTitle('T').addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(name)).addLabelComponents(new LabelBuilder().setLabel('Pick').setStringSelectMenuComponent(pick));
    expect(modal.toJSON()).toEqual({
      custom_id: 'm', title: 'T',
      components: [{ type: 1, components: [{ type: 4, custom_id: 'name', label: 'Name', style: 1 }] }, { type: 18, label: 'Pick', component: { type: 3, custom_id: 'pick', options: [{ label: 'A', value: 'a' }] } }],
    });
  });
});
