import { isPayload, optionalString, type Payload } from '../util/payload.js';

export type EmbedField = { name: string; value: string; inline?: boolean };

export type EmbedData = {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  timestamp?: string;
  author?: { name: string; url?: string; icon_url?: string };
  footer?: { text: string; icon_url?: string };
  image?: { url: string; alt?: string };
  thumbnail?: { url: string };
  fields?: EmbedField[];
};

export function readEmbed(data: Payload): EmbedData {
  const text = (key: string) => optionalString(data, key) || undefined;
  const color = /^#[\da-f]{6}$/i.test(text('color') ?? '') ? Number.parseInt(text('color')!.slice(1), 16) : undefined;
  const fields = Array.isArray(data.fields) ? data.fields.filter(isPayload).map(readField) : [];
  return compact<EmbedData>({
    title: text('title'),
    description: text('description'),
    url: text('url'),
    color,
    timestamp: text('timestamp'),
    author: nested('name', text('authorName'), { url: text('authorUrl'), icon_url: text('authorIconUrl') }),
    footer: nested('text', text('footerText'), { icon_url: text('footerIconUrl') }),
    image: nested('url', text('imageUrl'), { alt: text('imageAlt') }),
    thumbnail: nested('url', text('thumbnailUrl'), {}),
    fields: fields.length > 0 ? fields : undefined,
  });
}

function readField(field: Payload): EmbedField {
  return { name: optionalString(field, 'name') ?? '', value: optionalString(field, 'value') ?? '', inline: field.inline === true };
}

function nested(key: string, value: string | undefined, rest: Payload): unknown {
  return value === undefined ? undefined : compact({ [key]: value, ...rest });
}

function compact<T>(data: Payload): T {
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as T;
}
