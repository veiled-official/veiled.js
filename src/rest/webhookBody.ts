import { resolveBits } from '../util/BitField.js';
import { MessageFlags } from '../util/MessageFlags.js';
import { assertSupported } from '../util/assertSupported.js';
import type { Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import type { MessageCreateOptions } from './messageBody.js';
import { toUpload } from './stageFiles.js';

export type WebhookMessageOptions = Pick<MessageCreateOptions, 'content' | 'embeds' | 'components' | 'files' | 'flags'> & {
  username?: string;
  avatarURL?: string;
};

const OPTIONS = ['content', 'embeds', 'components', 'files', 'flags', 'username', 'avatarURL'];

export function webhookPayload(options: string | WebhookMessageOptions): Payload {
  if (typeof options === 'string') return { content: options };
  assertSupported(options, OPTIONS, 'webhook message');
  const { files: _files, flags, avatarURL, ...body } = options;
  if ((resolveBits(MessageFlags, flags ?? 0) & ~BigInt(MessageFlags.IsComponentsV2)) !== 0n) {
    throw new VeiledError('UnsupportedOption', 'Veiled does not support these message flags on a webhook message.');
  }
  return { ...body, ...(avatarURL === undefined ? {} : { avatar_url: avatarURL }) };
}

export async function webhookRequest(options: string | WebhookMessageOptions): Promise<RequestInit> {
  const payload = webhookPayload(options);
  const files = typeof options === 'string' ? [] : options.files ?? [];
  if (files.length === 0) return { method: 'POST', body: JSON.stringify(payload) };
  const uploads = await Promise.all(files.map(toUpload));
  const attachments = uploads.map(({ name, description }, id) => ({ id, filename: name, ...(description === null ? {} : { description }) }));
  const form = new FormData();
  form.append('payload_json', JSON.stringify({ ...payload, attachments }));
  uploads.forEach(({ blob, name }, index) => form.append(`files[${index}]`, blob, name));
  return { method: 'POST', body: form };
}
