import { field, info } from '../embeds.js';

const displayName = (member) => member.User?.displayName || member.User?.username || member.username || 'Member';

const countBy = (items, key) => items.reduce((counts, item) => {
  const value = item[key] || 'unknown';
  counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}, {});

export const roomCommands = [
  {
    name: 'rooms',
    description: 'List rooms where this bot is installed',
    run: async ({ api, reply }) => {
      const rooms = await api.rooms();
      await reply(info({
        title: `Installed rooms (${rooms.length})`,
        description: rooms.map((room, index) => `${index + 1}. **${room.name}**`).join('\n') || 'None.',
      }));
    },
  },
  {
    name: 'laneinfo',
    description: 'Show details about this channel',
    run: async ({ message, api, reply }) => {
      const lane = await api.lane(message.laneId);
      await reply(info({
        title: `#${lane.name}`,
        fields: [field('Type', lane.type || 'text'), field('Lane ID', lane.id), field('Room ID', lane.roomId || 'unknown', false)],
      }));
    },
  },
  {
    name: 'lanes',
    description: 'List the channels in this room',
    run: async ({ roomId, api, reply }) => {
      const lanes = await api.roomLanes(await roomId());
      await reply(info({
        title: `Channels (${lanes.length})`,
        description: lanes.map((lane) => `\`${lane.type || 'text'}\`  ${lane.name}`).join('\n') || 'None.',
      }));
    },
  },
  {
    name: 'members',
    description: 'List members of this room',
    run: async ({ roomId, api, reply }) => {
      const members = await api.roomMembers(await roomId());
      const shown = members.slice(0, 20);
      await reply(info({
        title: `Members (${shown.length} of ${members.length})`,
        description: shown.map((member) => `${displayName(member)}${member.User?.isBot ? '  (bot)' : ''}`).join('\n') || 'None.',
      }));
    },
  },
  {
    name: 'roomstats',
    description: 'Show member and channel counts for this room',
    run: async ({ roomId, api, reply }) => {
      const id = await roomId();
      const [members, lanes] = await Promise.all([api.roomMembers(id), api.roomLanes(id)]);
      const laneCounts = Object.entries(countBy(lanes, 'type')).map(([type, count]) => `${type.toLowerCase()}: ${count}`).join('\n');
      await reply(info({
        title: 'Room statistics',
        fields: [
          field('Members', String(members.length)),
          field('Bots', String(members.filter((member) => member.User?.isBot).length)),
          field('Channels', laneCounts || 'None', false),
        ],
      }));
    },
  },
];
