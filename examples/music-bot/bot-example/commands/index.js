import { funCommands } from './fun.js';
import { generalCommands } from './general.js';
import { createHelpCommand } from './help.js';
import { messageCommands } from './messages.js';
import { musicCommands } from './music.js';
import { roomCommands } from './room.js';

const withGroup = (group, commands) => commands.map((command) => ({ ...command, group }));

export function buildCommands({ prefix, music }) {
  const { commands: musicList, onReaction, destroy, gatewayConnected } = musicCommands(music);
  const commands = [
    ...withGroup('General', generalCommands),
    ...withGroup('Room', roomCommands),
    ...withGroup('Messages', messageCommands),
    ...withGroup('Fun', funCommands),
    ...musicList,
  ];
  commands.unshift(createHelpCommand(() => commands, prefix));
  return { commands, onReaction, destroy, gatewayConnected };
}
