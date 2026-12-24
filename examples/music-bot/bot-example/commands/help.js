import { field, info } from '../embeds.js';

export function createHelpCommand(getCommands, prefix) {
  return {
    name: 'help',
    description: 'List every command',
    group: 'General',
    run: ({ reply }) => {
      const groups = new Map();
      for (const command of getCommands()) {
        const lines = groups.get(command.group) ?? [];
        lines.push(`\`${prefix}${command.usage ?? command.name}\`  ${command.description}`);
        groups.set(command.group, lines);
      }
      return reply(info({
        title: 'Commands',
        fields: [...groups].map(([group, lines]) => field(group, lines.join('\n'), false)),
      }));
    },
  };
}
