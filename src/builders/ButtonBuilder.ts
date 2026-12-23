import { Builder } from './Builder.js';
import { ComponentType, type ButtonStyle, type ComponentData, type ComponentEmoji } from './components.js';
import { resolveEmoji } from './resolveEmoji.js';

type ButtonData = ComponentData & {
  style: ButtonStyle;
  label: string;
  custom_id: string;
  url: string;
  emoji: ComponentEmoji;
  disabled: boolean;
};

export class ButtonBuilder extends Builder<ButtonData> {
  constructor(data: Partial<ButtonData> = {}) {
    super({ ...data, type: ComponentType.Button });
  }

  setCustomId(customId: string): this {
    return this.set('custom_id', customId);
  }

  setLabel(label: string): this {
    return this.set('label', label);
  }

  setStyle(style: ButtonStyle): this {
    return this.set('style', style);
  }

  setURL(url: string): this {
    return this.set('url', url);
  }

  setEmoji(emoji: string | ComponentEmoji): this {
    return this.set('emoji', resolveEmoji(emoji));
  }

  setDisabled(disabled = true): this {
    return this.set('disabled', disabled);
  }
}
