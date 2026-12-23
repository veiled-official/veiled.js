import { Builder, flatten, type Encodable } from './Builder.js';
import type { ActionRowBuilder } from './ActionRowBuilder.js';
import { ComponentType, type ComponentData, type ComponentInput, type TextInputStyle } from './components.js';
import type { StringSelectMenuBuilder } from './selectMenus.js';

type TextInputData = ComponentData & {
  custom_id: string;
  style: TextInputStyle;
  label: string;
  placeholder: string;
  value: string;
  min_length: number;
  max_length: number;
  required: boolean;
};

export class TextInputBuilder extends Builder<TextInputData> {
  constructor(data: Partial<TextInputData> = {}) {
    super({ ...data, type: ComponentType.TextInput });
  }

  setCustomId(customId: string): this {
    return this.set('custom_id', customId);
  }

  setLabel(label: string): this {
    return this.set('label', label);
  }

  setStyle(style: TextInputStyle): this {
    return this.set('style', style);
  }

  setPlaceholder(placeholder: string): this {
    return this.set('placeholder', placeholder);
  }

  setValue(value: string): this {
    return this.set('value', value);
  }

  setMinLength(length: number): this {
    return this.set('min_length', length);
  }

  setMaxLength(length: number): this {
    return this.set('max_length', length);
  }

  setRequired(required = true): this {
    return this.set('required', required);
  }
}

type LabelData = ComponentData & { label: string; description: string; component: ComponentInput };

export class LabelBuilder extends Builder<LabelData> {
  constructor(data: Partial<LabelData> = {}) {
    super({ ...data, type: ComponentType.Label });
  }

  setLabel(label: string): this {
    return this.set('label', label);
  }

  setDescription(description: string): this {
    return this.set('description', description);
  }

  setTextInputComponent(component: TextInputBuilder): this {
    return this.set('component', component);
  }

  setStringSelectMenuComponent(component: StringSelectMenuBuilder): this {
    return this.set('component', component);
  }
}

export type ModalData = { custom_id: string; title: string; components: ComponentInput[] };

export type ModalInput = Encodable<ModalData>;

export class ModalBuilder extends Builder<ModalData> {
  constructor(data: Partial<ModalData> = {}) {
    super({ components: [], ...data });
  }

  setCustomId(customId: string): this {
    return this.set('custom_id', customId);
  }

  setTitle(title: string): this {
    return this.set('title', title);
  }

  addComponents(...rows: (ActionRowBuilder<TextInputBuilder> | LabelBuilder | (ActionRowBuilder<TextInputBuilder> | LabelBuilder)[])[]): this {
    return this.set('components', [...(this.data.components ?? []), ...flatten<ComponentInput>(rows)]);
  }

  addLabelComponents(...labels: (LabelBuilder | LabelBuilder[])[]): this {
    return this.addComponents(...labels);
  }
}
