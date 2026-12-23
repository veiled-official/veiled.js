import type { EmbedData, EmbedField } from '../structures/embed.js';
import { resolveColor, type ColorResolvable } from '../util/color.js';

export class EmbedBuilder {
  readonly data: EmbedData;

  constructor(data: EmbedData = {}) {
    this.data = structuredClone(data);
  }

  static from(source: EmbedBuilder | EmbedData): EmbedBuilder {
    return new EmbedBuilder(source instanceof EmbedBuilder ? source.data : source);
  }

  setTitle(title: string | null): this {
    return this.#set('title', title);
  }

  setDescription(description: string | null): this {
    return this.#set('description', description);
  }

  setURL(url: string | null): this {
    return this.#set('url', url);
  }

  setColor(color: ColorResolvable | null): this {
    return this.#set('color', color === null ? null : resolveColor(color));
  }

  setTimestamp(timestamp: Date | number | null = Date.now()): this {
    return this.#set('timestamp', timestamp === null ? null : new Date(timestamp).toISOString());
  }

  setAuthor(author: { name: string; url?: string; iconURL?: string } | null): this {
    return this.#set('author', author && { name: author.name, ...(author.url ? { url: author.url } : {}), ...icon(author.iconURL) });
  }

  setFooter(footer: { text: string; iconURL?: string } | null): this {
    return this.#set('footer', footer && { text: footer.text, ...icon(footer.iconURL) });
  }

  setImage(url: string | null): this {
    return this.#set('image', url === null ? null : { url });
  }

  setThumbnail(url: string | null): this {
    return this.#set('thumbnail', url === null ? null : { url });
  }

  addFields(...fields: EmbedField[] | [EmbedField[]]): this {
    return this.#set('fields', [...(this.data.fields ?? []), ...(fields.flat() as EmbedField[])]);
  }

  setFields(...fields: EmbedField[] | [EmbedField[]]): this {
    return this.#set('fields', fields.flat() as EmbedField[]);
  }

  toJSON(): EmbedData {
    return structuredClone(this.data);
  }

  #set<Key extends keyof EmbedData>(key: Key, value: EmbedData[Key] | null): this {
    if (value === null || value === undefined) delete this.data[key];
    else this.data[key] = value;
    return this;
  }
}

function icon(url: string | undefined): { icon_url?: string } {
  return url ? { icon_url: url } : {};
}
