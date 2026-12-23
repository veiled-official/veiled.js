import { PermissionsBitField, type PermissionResolvable } from '../util/PermissionsBitField.js';
import { Builder } from './Builder.js';
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  CommandOptionBuilder,
  LaneOptionBuilder,
  NumberOptionBuilder,
  StringOptionBuilder,
  type CommandOptionData,
} from './commandOptions.js';

export type CommandData = {
  type?: ApplicationCommandType;
  name: string;
  description?: string;
  options?: CommandOptionData[];
  default_member_permissions?: string | null;
  nsfw?: boolean;
  name_localizations?: Record<string, string>;
  description_localizations?: Record<string, string>;
};

type OptionInput<Option> = Option | ((option: Option) => Option);
type OptionOwner = { name: string; description?: string; options?: CommandOptionData[] };

abstract class OptionListBuilder<Data extends OptionOwner> extends Builder<Data> {
  setName(name: string): this {
    return this.set('name', name);
  }

  setDescription(description: string): this {
    return this.set('description', description);
  }

  addStringOption(input: OptionInput<StringOptionBuilder>): this {
    return this.addOption(input, new StringOptionBuilder());
  }

  addIntegerOption(input: OptionInput<NumberOptionBuilder>): this {
    return this.addOption(input, new NumberOptionBuilder(ApplicationCommandOptionType.Integer));
  }

  addNumberOption(input: OptionInput<NumberOptionBuilder>): this {
    return this.addOption(input, new NumberOptionBuilder(ApplicationCommandOptionType.Number));
  }

  addBooleanOption(input: OptionInput<CommandOptionBuilder>): this {
    return this.addOption(input, new CommandOptionBuilder(ApplicationCommandOptionType.Boolean));
  }

  addUserOption(input: OptionInput<CommandOptionBuilder>): this {
    return this.addOption(input, new CommandOptionBuilder(ApplicationCommandOptionType.User));
  }

  addRoleOption(input: OptionInput<CommandOptionBuilder>): this {
    return this.addOption(input, new CommandOptionBuilder(ApplicationCommandOptionType.Role));
  }

  addMentionableOption(input: OptionInput<CommandOptionBuilder>): this {
    return this.addOption(input, new CommandOptionBuilder(ApplicationCommandOptionType.Mentionable));
  }

  addLaneOption(input: OptionInput<LaneOptionBuilder>): this {
    return this.addOption(input, new LaneOptionBuilder());
  }

  addAttachmentOption(input: OptionInput<CommandOptionBuilder>): this {
    return this.addOption(input, new CommandOptionBuilder(ApplicationCommandOptionType.Attachment));
  }

  protected addOption<Option extends { toJSON(): CommandOptionData }>(input: OptionInput<Option>, option: Option): this {
    const built = typeof input === 'function' ? input(option) : input;
    return this.set('options', [...(this.data.options ?? []), built.toJSON()]);
  }
}

export class SlashCommandSubcommandBuilder extends OptionListBuilder<CommandOptionData> {
  constructor() {
    super({ type: ApplicationCommandOptionType.Subcommand });
  }
}

export class SlashCommandSubcommandGroupBuilder extends Builder<CommandOptionData> {
  constructor() {
    super({ type: ApplicationCommandOptionType.SubcommandGroup });
  }

  setName(name: string): this {
    return this.set('name', name);
  }

  setDescription(description: string): this {
    return this.set('description', description);
  }

  addSubcommand(input: OptionInput<SlashCommandSubcommandBuilder>): this {
    const built = typeof input === 'function' ? input(new SlashCommandSubcommandBuilder()) : input;
    return this.set('options', [...(this.data.options ?? []), built.toJSON()]);
  }
}

export class SlashCommandBuilder extends OptionListBuilder<CommandData> {
  constructor() {
    super({ type: ApplicationCommandType.ChatInput });
  }

  addSubcommand(input: OptionInput<SlashCommandSubcommandBuilder>): this {
    return this.addOption(input, new SlashCommandSubcommandBuilder());
  }

  addSubcommandGroup(input: OptionInput<SlashCommandSubcommandGroupBuilder>): this {
    return this.addOption(input, new SlashCommandSubcommandGroupBuilder());
  }

  setDefaultMemberPermissions(permissions: PermissionResolvable | null): this {
    return this.set('default_member_permissions', serializePermissions(permissions));
  }

  setNSFW(nsfw = true): this {
    return this.set('nsfw', nsfw);
  }

  setNameLocalizations(names: Record<string, string>): this {
    return this.set('name_localizations', names);
  }

  setDescriptionLocalizations(descriptions: Record<string, string>): this {
    return this.set('description_localizations', descriptions);
  }
}

export class ContextMenuCommandBuilder extends Builder<CommandData> {
  setName(name: string): this {
    return this.set('name', name);
  }

  setType(type: typeof ApplicationCommandType.User | typeof ApplicationCommandType.Message): this {
    return this.set('type', type);
  }

  setDefaultMemberPermissions(permissions: PermissionResolvable | null): this {
    return this.set('default_member_permissions', serializePermissions(permissions));
  }

  setNameLocalizations(names: Record<string, string>): this {
    return this.set('name_localizations', names);
  }
}

function serializePermissions(permissions: PermissionResolvable | null): string | null {
  return permissions === null ? null : new PermissionsBitField(permissions).bitfield.toString();
}
