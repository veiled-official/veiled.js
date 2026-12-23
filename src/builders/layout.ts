import { resolveColor, type ColorResolvable } from '../util/color.js';
import type { ActionRowBuilder } from './ActionRowBuilder.js';
import { Builder, flatten, type Encodable } from './Builder.js';
import type { ButtonBuilder } from './ButtonBuilder.js';
import { ComponentType, type ComponentData, type ComponentInput, type SeparatorSpacingSize } from './components.js';

type TextDisplayData = ComponentData & { content: string };
type ThumbnailData = ComponentData & { media: { url: string }; description: string; spoiler: boolean };
type SectionData = ComponentData & { components: ComponentInput[]; accessory: ComponentInput };
type MediaGalleryItem = { media: { url: string }; description?: string; spoiler?: boolean };
type MediaGalleryData = ComponentData & { items: Encodable<MediaGalleryItem>[] };
type FileData = ComponentData & { file: { url: string }; spoiler: boolean };
type SeparatorData = ComponentData & { divider: boolean; spacing: SeparatorSpacingSize };
type ContainerData = ComponentData & { components: ComponentInput[]; accent_color: number; spoiler: boolean };

export class TextDisplayBuilder extends Builder<TextDisplayData> {
  constructor(data: Partial<TextDisplayData> = {}) {
    super({ ...data, type: ComponentType.TextDisplay });
  }

  setContent(content: string): this {
    return this.set('content', content);
  }
}

export class ThumbnailBuilder extends Builder<ThumbnailData> {
  constructor(data: Partial<ThumbnailData> = {}) {
    super({ ...data, type: ComponentType.Thumbnail });
  }

  setURL(url: string): this {
    return this.set('media', { url });
  }

  setDescription(description: string): this {
    return this.set('description', description);
  }

  setSpoiler(spoiler = true): this {
    return this.set('spoiler', spoiler);
  }
}

export class SectionBuilder extends Builder<SectionData> {
  constructor(data: Partial<SectionData> = {}) {
    super({ components: [], ...data, type: ComponentType.Section });
  }

  addTextDisplayComponents(...texts: (TextDisplayBuilder | TextDisplayBuilder[])[]): this {
    return this.set('components', [...(this.data.components ?? []), ...flatten(texts)]);
  }

  setButtonAccessory(button: ButtonBuilder): this {
    return this.set('accessory', button);
  }

  setThumbnailAccessory(thumbnail: ThumbnailBuilder): this {
    return this.set('accessory', thumbnail);
  }
}

export class MediaGalleryItemBuilder extends Builder<MediaGalleryItem> {
  setURL(url: string): this {
    return this.set('media', { url });
  }

  setDescription(description: string): this {
    return this.set('description', description);
  }

  setSpoiler(spoiler = true): this {
    return this.set('spoiler', spoiler);
  }
}

export class MediaGalleryBuilder extends Builder<MediaGalleryData> {
  constructor(data: Partial<MediaGalleryData> = {}) {
    super({ items: [], ...data, type: ComponentType.MediaGallery });
  }

  addItems(...items: (Encodable<MediaGalleryItem> | Encodable<MediaGalleryItem>[])[]): this {
    return this.set('items', [...(this.data.items ?? []), ...flatten(items)]);
  }
}

export class FileBuilder extends Builder<FileData> {
  constructor(data: Partial<FileData> = {}) {
    super({ ...data, type: ComponentType.File });
  }

  setURL(url: string): this {
    return this.set('file', { url });
  }

  setSpoiler(spoiler = true): this {
    return this.set('spoiler', spoiler);
  }
}

export class SeparatorBuilder extends Builder<SeparatorData> {
  constructor(data: Partial<SeparatorData> = {}) {
    super({ ...data, type: ComponentType.Separator });
  }

  setDivider(divider = true): this {
    return this.set('divider', divider);
  }

  setSpacing(spacing: SeparatorSpacingSize): this {
    return this.set('spacing', spacing);
  }
}

export class ContainerBuilder extends Builder<ContainerData> {
  constructor(data: Partial<ContainerData> = {}) {
    super({ components: [], ...data, type: ComponentType.Container });
  }

  setAccentColor(color: ColorResolvable): this {
    return this.set('accent_color', resolveColor(color));
  }

  setSpoiler(spoiler = true): this {
    return this.set('spoiler', spoiler);
  }

  addActionRowComponents(...rows: (ActionRowBuilder | ActionRowBuilder[])[]): this {
    return this.#add(rows);
  }

  addTextDisplayComponents(...texts: (TextDisplayBuilder | TextDisplayBuilder[])[]): this {
    return this.#add(texts);
  }

  addSectionComponents(...sections: (SectionBuilder | SectionBuilder[])[]): this {
    return this.#add(sections);
  }

  addMediaGalleryComponents(...galleries: (MediaGalleryBuilder | MediaGalleryBuilder[])[]): this {
    return this.#add(galleries);
  }

  addFileComponents(...files: (FileBuilder | FileBuilder[])[]): this {
    return this.#add(files);
  }

  addSeparatorComponents(...separators: (SeparatorBuilder | SeparatorBuilder[])[]): this {
    return this.#add(separators);
  }

  #add(components: (ComponentInput | ComponentInput[])[]): this {
    return this.set('components', [...(this.data.components ?? []), ...flatten(components)]);
  }
}
