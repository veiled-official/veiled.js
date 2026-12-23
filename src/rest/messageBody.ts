import type { AttachmentBuilder, AttachmentSource } from '../builders/AttachmentBuilder.js';
import type { EmbedBuilder } from '../builders/EmbedBuilder.js';
import type { EmbedData } from '../structures/embed.js';
import type { Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import type { REST } from './REST.js';
import { stageFiles } from './stageFiles.js';

export type FileInput = AttachmentSource | AttachmentBuilder | { attachment: AttachmentSource; name?: string; description?: string };

export type AllowedMentions = {
  parse?: ('users' | 'roles' | 'everyone')[];
  users?: string[];
  roles?: string[];
  repliedUser?: boolean;
};

export type MessageCreateOptions = {
  content?: string;
  embeds?: (EmbedBuilder | EmbedData)[];
  files?: FileInput[];
  allowedMentions?: AllowedMentions;
  replyToId?: string;
  threadId?: string;
};

export type MessageEditOptions = {
  content?: string | null;
  embeds?: (EmbedBuilder | EmbedData)[];
  files?: FileInput[];
  attachments?: (string | { id: string })[];
};

const CREATE_OPTIONS = ['content', 'embeds', 'files', 'allowedMentions', 'replyToId', 'threadId'];
const EDIT_OPTIONS = ['content', 'embeds', 'files', 'attachments'];
const MENTION_OPTIONS = ['parse', 'users', 'roles', 'repliedUser'];

export async function resolveCreateBody(rest: REST, options: string | MessageCreateOptions): Promise<Payload> {
  if (typeof options === 'string') return { content: options };
  assertSupported(options, CREATE_OPTIONS);
  const { files, allowedMentions, ...body } = options;
  return {
    ...body,
    ...(allowedMentions ? { allowed_mentions: resolveMentions(allowedMentions) } : {}),
    ...(await stageFiles(rest, files)),
  };
}

export async function resolveEditBody(rest: REST, options: string | MessageEditOptions): Promise<Payload> {
  if (typeof options === 'string') return { content: options };
  assertSupported(options, EDIT_OPTIONS);
  const { files, attachments, content, ...body } = options;
  return {
    ...body,
    ...(content === undefined ? {} : { content: content ?? '' }),
    ...(attachments ? { attachmentIds: attachments.map((kept) => (typeof kept === 'string' ? kept : kept.id)) } : {}),
    ...(await stageFiles(rest, files)),
  };
}

function resolveMentions(options: AllowedMentions): Payload {
  assertSupported(options, MENTION_OPTIONS);
  const { repliedUser, ...mentions } = options;
  return { ...mentions, ...(repliedUser === undefined ? {} : { replied_user: repliedUser }) };
}

function assertSupported(options: object, supported: string[]): void {
  const unsupported = Object.entries(options).find(([key, value]) => value !== undefined && !supported.includes(key));
  if (unsupported) throw new VeiledError('UnsupportedOption', `Veiled does not support the message option "${unsupported[0]}" here.`);
}
