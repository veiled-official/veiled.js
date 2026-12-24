import { field, info } from '../embeds.js';

const ANSWERS = [
  'It is certain.', 'Without a doubt.', 'Yes.', 'Most likely.', 'Signs point to yes.',
  'Ask again later.', 'Cannot predict now.', 'Do not count on it.', 'My sources say no.', 'Very doubtful.',
];

const pick = (items) => items[Math.floor(Math.random() * items.length)];

export const funCommands = [
  {
    name: 'roll',
    usage: 'roll [sides]',
    description: 'Roll a die (default 6 sides)',
    run: ({ args, reply }) => {
      const sides = Number.parseInt(args[0], 10) || 6;
      if (sides < 2 || sides > 1_000_000) throw new Error('Choose between 2 and 1000000 sides.');
      const result = Math.floor(Math.random() * sides) + 1;
      return reply(info({ title: 'Roll', description: `**${result}**`, fields: [field('Sides', String(sides))] }));
    },
  },
  {
    name: 'flip',
    description: 'Flip a coin',
    run: ({ reply }) => reply(info({ title: 'Coin flip', description: `**${pick(['Heads', 'Tails'])}**` })),
  },
  {
    name: 'choose',
    usage: 'choose <a> | <b> | ...',
    description: 'Pick one option at random',
    run: ({ args, reply }) => {
      const options = args.join(' ').split('|').map((option) => option.trim()).filter(Boolean);
      if (options.length < 2) throw new Error('Usage: !choose <a> | <b> | <c>');
      return reply(info({ title: 'Choice', description: `**${pick(options)}**`, fields: [field('Options', options.join('\n'), false)] }));
    },
  },
  {
    name: '8ball',
    usage: '8ball <question>',
    description: 'Ask the magic 8-ball',
    run: ({ args, reply }) => {
      if (!args.length) throw new Error('Usage: !8ball <question>');
      return reply(info({ title: 'Magic 8-ball', description: pick(ANSWERS), fields: [field('Question', args.join(' '), false)] }));
    },
  },
];
