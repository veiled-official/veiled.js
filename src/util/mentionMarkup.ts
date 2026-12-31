const MENTION_SPAN = /<span\b([^>]*\bdata-type="(user|role|everyone|here|time)"[^>]*)>([\s\S]*?)<\/span>/g;
const ENTITY = /&(amp|lt|gt|quot|#0?39);/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#039': "'" };

export function restoreMentions(content: string): string {
  return content.replace(MENTION_SPAN, (span, attributes: string, type: string, text: string) => {
    if (type === 'everyone' || type === 'here') return `@${type}`;
    if (type === 'time') return text.replace(ENTITY, (entity, name: string) => ENTITIES[name] ?? entity);
    const id = /\bdata-id="([^"]+)"/.exec(attributes)?.[1];
    if (id === undefined) return span;
    return type === 'role' ? `<@&${id}>` : `<@${id}>`;
  });
}
