import { field, info } from '../embeds.js';

const formatDuration = (totalSeconds) => {
  const seconds = Math.floor(totalSeconds);
  const parts = [
    [Math.floor(seconds / 86400), 'd'],
    [Math.floor((seconds % 86400) / 3600), 'h'],
    [Math.floor((seconds % 3600) / 60), 'm'],
    [seconds % 60, 's'],
  ];
  return parts.filter(([value], index) => value > 0 || index === parts.length - 1).map(([value, unit]) => `${value}${unit}`).join(' ');
};

export const generalCommands = [
  {
    name: 'ping',
    description: 'Show gateway and API latency',
    run: async ({ message, api, reply }) => {
      const inbound = Math.max(0, Date.now() - new Date(message.createdAt ?? Date.now()).getTime());
      const startedAt = Date.now();
      const sent = await reply(info({ title: 'Pong', fields: [field('Gateway', `${inbound} ms`), field('API', 'measuring')] }));
      const apiLatency = Date.now() - startedAt;
      if (sent?.id) {
        await api.editEmbed(sent.id, info({ title: 'Pong', fields: [field('Gateway', `${inbound} ms`), field('API', `${apiLatency} ms`)] }));
      }
    },
  },
  {
    name: 'uptime',
    description: 'Show how long the bot has been running',
    run: ({ reply }) => reply(info({ title: 'Uptime', description: formatDuration(process.uptime()) })),
  },
  {
    name: 'botinfo',
    description: 'Show details about this bot',
    run: async ({ api, reply }) => {
      const { user, application } = await api.profile();
      await reply(info({
        title: user?.displayName || user?.username || application?.name || 'Bot',
        description: application?.description || 'No description.',
        fields: [
          field('Username', `@${user?.username ?? 'unknown'}`),
          field('Application', application?.id ?? 'unknown'),
        ],
      }));
    },
  },
  {
    name: 'time',
    description: 'Show the current UTC time',
    run: ({ reply }) => {
      const now = new Date();
      return reply(info({
        title: 'Current time',
        fields: [field('UTC', now.toUTCString(), false), field('ISO', now.toISOString(), false), field('Unix', String(Math.floor(now.getTime() / 1000)))],
      }));
    },
  },
];
