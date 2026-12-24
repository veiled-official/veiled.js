import { info } from '../embeds.js';

const THUMBS_UP = '\u{1F44D}';
const THUMBS_DOWN = '\u{1F44E}';

const requireReply = (message, action) => {
  if (!message.replyToId) throw new Error(`Reply to the message you want to ${action}.`);
  return message.replyToId;
};

export const messageCommands = [
  {
    name: 'react',
    usage: 'react [emoji]',
    description: 'React to your message, or to the message you reply to',
    run: ({ message, args, api }) => api.react(message.replyToId || message.id, args[0] || THUMBS_UP),
  },
  {
    name: 'poll',
    usage: 'poll <question>',
    description: 'Start a two-option poll',
    run: async ({ args, api, reply }) => {
      const question = args.join(' ');
      if (!question) throw new Error('Usage: !poll <question>');
      const poll = await reply(info({ title: 'Poll', description: question }));
      await api.react(poll.id, THUMBS_UP);
      await api.react(poll.id, THUMBS_DOWN);
    },
  },
  {
    name: 'pin',
    description: 'Pin the message you reply to',
    run: async ({ message, api, reply }) => {
      await api.pin(requireReply(message, 'pin'));
      await reply(info({ description: 'Message pinned.' }));
    },
  },
  {
    name: 'unpin',
    description: 'Unpin the message you reply to',
    run: async ({ message, api, reply }) => {
      await api.unpin(requireReply(message, 'unpin'));
      await reply(info({ description: 'Message unpinned.' }));
    },
  },
  {
    name: 'pins',
    description: 'List pinned messages in this channel',
    run: async ({ message, api, reply }) => {
      const pins = await api.pins(message.laneId);
      await reply(info({
        title: `Pinned messages (${pins.length})`,
        description: pins.map((pin, index) => `${index + 1}. ${pin.content?.slice(0, 60) || 'Attachment'}`).join('\n') || 'No pinned messages.',
      }));
    },
  },
  {
    name: 'recent',
    description: 'Show the latest messages in this channel',
    run: async ({ message, api, reply }) => {
      const messages = await api.messages(message.laneId, 5);
      await reply(info({
        title: 'Recent messages',
        description: messages.slice(0, 5)
          .map((entry) => `**${entry.author?.displayName || entry.author?.username || 'User'}**  ${entry.content?.slice(0, 60) || ''}`)
          .join('\n') || 'No messages.',
      }));
    },
  },
  {
    name: 'echo',
    usage: 'echo <text>',
    description: 'Repeat your text',
    run: ({ args, reply }) => {
      if (!args.length) throw new Error('Usage: !echo <text>');
      return reply(info({ description: args.join(' ') }));
    },
  },
];
