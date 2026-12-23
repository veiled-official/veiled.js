import { Builder, flatten } from './Builder.js';
import { ComponentType, type ComponentData, type ComponentInput } from './components.js';

type ActionRowData = ComponentData & { components: ComponentInput[] };

export class ActionRowBuilder<Component extends ComponentInput = ComponentInput> extends Builder<ActionRowData> {
  constructor(data: { components?: Component[] } = {}) {
    super({ components: [], ...data, type: ComponentType.ActionRow });
  }

  addComponents(...components: (Component | Component[])[]): this {
    return this.set('components', [...(this.data.components ?? []), ...flatten(components)]);
  }

  setComponents(...components: (Component | Component[])[]): this {
    return this.set('components', flatten(components));
  }
}
