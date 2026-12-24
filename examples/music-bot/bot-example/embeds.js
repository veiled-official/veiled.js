const COLORS = { accent: 0x38bdf8, success: 0x22c55e, error: 0xef4444 };

const clip = (value, max) => {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
};

export const field = (name, value, inline = true) => ({
  name: clip(name, 256) || '-',
  value: clip(value, 1024) || '-',
  inline,
});

const build = (color, { title, description, fields, footer }) => ({
  color,
  ...(title && { title: clip(title, 256) }),
  ...(description && { description: clip(description, 4096) }),
  ...(fields?.length && { fields: fields.slice(0, 25) }),
  ...(footer && { footer: { text: clip(footer, 2048) } }),
});

export const info = (options) => build(COLORS.accent, options);

export const success = (options) => build(COLORS.success, options);

export const failure = (description, title = 'Error') => build(COLORS.error, { title, description });

export function toPlainText(embed) {
  const lines = [];
  if (embed.title) lines.push(`**${embed.title}**`);
  if (embed.description) lines.push(embed.description);
  for (const { name, value } of embed.fields ?? []) lines.push(`**${name}:** ${value}`);
  if (embed.footer?.text) lines.push(embed.footer.text);
  return lines.join('\n');
}
