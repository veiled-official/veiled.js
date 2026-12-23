import type { LaneType } from '../structures/Lane.js';
import { toLaneTypeIds } from '../util/laneTypeIds.js';
import { Builder, flatten, type Encodable } from './Builder.js';
import { ComponentType, type ComponentData, type ComponentEmoji } from './components.js';
import { resolveEmoji } from './resolveEmoji.js';

export type SelectMenuOptionData = { label: string; value: string; description?: string; emoji?: ComponentEmoji; default?: boolean };

type SelectMenuData = ComponentData & {
  custom_id: string;
  placeholder: string;
  min_values: number;
  max_values: number;
  disabled: boolean;
  required: boolean;
  options: Encodable<SelectMenuOptionData>[];
  channel_types: number[];
};

export class StringSelectMenuOptionBuilder extends Builder<SelectMenuOptionData> {
  setLabel(label: string): this {
    return this.set('label', label);
  }

  setValue(value: string): this {
    return this.set('value', value);
  }

  setDescription(description: string): this {
    return this.set('description', description);
  }

  setEmoji(emoji: string | ComponentEmoji): this {
    return this.set('emoji', resolveEmoji(emoji));
  }

  setDefault(isDefault = true): this {
    return this.set('default', isDefault);
  }
}

abstract class SelectMenuBuilder extends Builder<SelectMenuData> {
  constructor(type: number, data: Partial<SelectMenuData> = {}) {
    super({ ...data, type });
  }

  setCustomId(customId: string): this {
    return this.set('custom_id', customId);
  }

  setPlaceholder(placeholder: string): this {
    return this.set('placeholder', placeholder);
  }

  setMinValues(count: number): this {
    return this.set('min_values', count);
  }

  setMaxValues(count: number): this {
    return this.set('max_values', count);
  }

  setDisabled(disabled = true): this {
    return this.set('disabled', disabled);
  }
}

export class StringSelectMenuBuilder extends SelectMenuBuilder {
  constructor(data: Partial<SelectMenuData> = {}) {
    super(ComponentType.StringSelect, { options: [], ...data });
  }

  addOptions(...options: (Encodable<SelectMenuOptionData> | Encodable<SelectMenuOptionData>[])[]): this {
    return this.set('options', [...(this.data.options ?? []), ...flatten(options)]);
  }

  setOptions(...options: (Encodable<SelectMenuOptionData> | Encodable<SelectMenuOptionData>[])[]): this {
    return this.set('options', flatten(options));
  }

  setRequired(required = true): this {
    return this.set('required', required);
  }
}

export class UserSelectMenuBuilder extends SelectMenuBuilder {
  constructor(data: Partial<SelectMenuData> = {}) {
    super(ComponentType.UserSelect, data);
  }
}

export class RoleSelectMenuBuilder extends SelectMenuBuilder {
  constructor(data: Partial<SelectMenuData> = {}) {
    super(ComponentType.RoleSelect, data);
  }
}

export class MentionableSelectMenuBuilder extends SelectMenuBuilder {
  constructor(data: Partial<SelectMenuData> = {}) {
    super(ComponentType.MentionableSelect, data);
  }
}

export class LaneSelectMenuBuilder extends SelectMenuBuilder {
  constructor(data: Partial<SelectMenuData> = {}) {
    super(ComponentType.LaneSelect, data);
  }

  setLaneTypes(...types: (LaneType | LaneType[])[]): this {
    return this.set('channel_types', toLaneTypeIds(flatten(types)));
  }
}
