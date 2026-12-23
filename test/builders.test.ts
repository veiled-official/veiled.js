import { describe, expect, it } from 'vitest';
import { EmbedBuilder } from '../src/index.js';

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
