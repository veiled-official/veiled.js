import type { LaneType } from '../structures/Lane.js';
import { toLaneTypeIds } from '../util/laneTypeIds.js';
import { Builder, flatten } from './Builder.js';

export const ApplicationCommandType = Object.freeze({ ChatInput: 1, User: 2, Message: 3 });
export type ApplicationCommandType = (typeof ApplicationCommandType)[keyof typeof ApplicationCommandType];

export const ApplicationCommandOptionType = Object.freeze({
  Subcommand: 1,
  SubcommandGroup: 2,
  String: 3,
  Integer: 4,
  Boolean: 5,
  User: 6,
  Lane: 7,
  Role: 8,
  Mentionable: 9,
  Number: 10,
  Attachment: 11,
});
export type ApplicationCommandOptionType = (typeof ApplicationCommandOptionType)[keyof typeof ApplicationCommandOptionType];

export type CommandChoice<Value extends string | number = string | number> = { name: string; value: Value };

export type CommandOptionData = {
  type: ApplicationCommandOptionType;
  name: string;
  description: string;
  required?: boolean;
  choices?: CommandChoice[];
  autocomplete?: boolean;
  min_value?: number;
  max_value?: number;
  min_length?: number;
  max_length?: number;
  channel_types?: number[];
  options?: CommandOptionData[];
};

export class CommandOptionBuilder extends Builder<CommandOptionData> {
  constructor(type: ApplicationCommandOptionType) {
    super({ type });
  }

  setName(name: string): this {
    return this.set('name', name);
  }

  setDescription(description: string): this {
    return this.set('description', description);
  }

  setRequired(required = true): this {
    return this.set('required', required);
  }
}

abstract class ChoiceOptionBuilder<Value extends string | number> extends CommandOptionBuilder {
  addChoices(...choices: (CommandChoice<Value> | CommandChoice<Value>[])[]): this {
    return this.set('choices', [...(this.data.choices ?? []), ...flatten<CommandChoice>(choices)]);
  }

  setChoices(...choices: (CommandChoice<Value> | CommandChoice<Value>[])[]): this {
    return this.set('choices', flatten<CommandChoice>(choices));
  }

  setAutocomplete(autocomplete = true): this {
    return this.set('autocomplete', autocomplete);
  }
}

export class StringOptionBuilder extends ChoiceOptionBuilder<string> {
  constructor() {
    super(ApplicationCommandOptionType.String);
  }

  setMinLength(length: number): this {
    return this.set('min_length', length);
  }

  setMaxLength(length: number): this {
    return this.set('max_length', length);
  }
}

export class NumberOptionBuilder extends ChoiceOptionBuilder<number> {
  setMinValue(value: number): this {
    return this.set('min_value', value);
  }

  setMaxValue(value: number): this {
    return this.set('max_value', value);
  }
}

export class LaneOptionBuilder extends CommandOptionBuilder {
  constructor() {
    super(ApplicationCommandOptionType.Lane);
  }

  addLaneTypes(...types: (LaneType | LaneType[])[]): this {
    return this.set('channel_types', [...(this.data.channel_types ?? []), ...toLaneTypeIds(flatten(types))]);
  }
}
