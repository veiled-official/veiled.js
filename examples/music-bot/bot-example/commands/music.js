import { MUSIC_COMMAND_LIST, createMusicCommands } from '../../bot-voice/musicCommands.js';

export function musicCommands(deps) {
  const music = createMusicCommands(deps);
  const commands = MUSIC_COMMAND_LIST.map((command) => ({
    ...command,
    group: 'Music',
    run: ({ message, args }) => music.run(command.name, args, message),
  }));
  return { commands, onReaction: music.onReaction, destroy: music.destroy, gatewayConnected: music.gatewayConnected };
}
