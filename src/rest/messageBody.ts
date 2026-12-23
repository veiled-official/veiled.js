import type { AttachmentBuilder, AttachmentSource } from '../builders/AttachmentBuilder.js';
import type { EmbedBuilder } from '../builders/EmbedBuilder.js';
import type { ComponentInput } from '../builders/components.js';
import type { EmbedData } from '../structures/embed.js';
import { resolveBits } from '../util/BitField.js';
import { MessageFlags, type MessageFlagsResolvable } from '../util/MessageFlags.js';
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
  components?: ComponentInput[];
  flags?: MessageFlagsResolvable;
  files?: FileInput[];
  allowedMentions?: AllowedMentions;
  replyToId?: string;
  threadId?: string;
};

export type MessageEditOptions = {
  content?: string | null;
  embeds?: (EmbedBuilder | EmbedData)[];
  components?: ComponentInput[];
  flags?: MessageFlagsResolvable;
  files?: FileInput[];
  attachments?: (string | { id: string })[];
};

export type InteractionReplyOptions = Pick<MessageCreateOptions, 'content' | 'embeds' | 'components' | 'flags' | 'files'> & { ephemeral?: boolean };

const CREATE_OPTIONS = ['content', 'embeds', 'components', 'flags', 'files', 'allowedMentions', 'replyToId', 'threadId'];
const REPLY_OPTIONS = ['content', 'embeds', 'components', 'flags', 'files', 'ephemeral'];
const EDIT_OPTIONS = ['content', 'embeds', 'components', 'flags', 'files', 'attachments'];
const MENTION_OPTIONS = ['parse', 'users', 'roles', 'repliedUser'];

export async function resolveCreateBody(rest: REST, options: string | MessageCreateOptions): Promise<Payload> {
  if (typeof options === 'string') return { content: options };
  assertSupported(options, CREATE_OPTIONS);
  const { files, allowedMentions, flags, ...body } = options;
  assertLayoutOnly(options, readFlags(flags, MessageFlags.IsComponentsV2));
  return {
    ...body,
    ...(allowedMentions ? { allowed_mentions: resolveMentions(allowedMentions) } : {}),
    ...(await stageFiles(rest, files)),
  };
}

export async function resolveReplyBody(rest: REST, options: string | InteractionReplyOptions): Promise<Payload & { ephemeral: boolean }> {
  if (typeof options === 'string') return { content: options, ephemeral: false };
  assertSupported(options, REPLY_OPTIONS);
  const { files, flags, ephemeral, ...body } = options;
  assertLayoutOnly(options, resolveBits(MessageFlags, flags ?? 0));
  return { ...body, ephemeral: isEphemeral({ flags, ephemeral }), ...(await stageFiles(rest, files)) };
}

export function isEphemeral({ flags, ephemeral }: { flags?: MessageFlagsResolvable | undefined; ephemeral?: boolean | undefined }): boolean {
  const bits = readFlags(flags, MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
  return ephemeral ?? (bits & BigInt(MessageFlags.Ephemeral)) !== 0n;
}

export async function resolveEditBody(rest: REST, options: string | MessageEditOptions): Promise<Payload> {
  if (typeof options === 'string') return { content: options };
  assertSupported(options, EDIT_OPTIONS);
  const { files, attachments, content, flags, ...body } = options;
  assertLayoutOnly(options, readFlags(flags, MessageFlags.IsComponentsV2));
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

function readFlags(flags: MessageFlagsResolvable | undefined, supported: number): bigint {
  const bits = resolveBits(MessageFlags, flags ?? 0);
  if ((bits & ~BigInt(supported)) !== 0n) throw new VeiledError('UnsupportedOption', 'Veiled does not support one of these message flags here.');
  return bits;
}

function assertLayoutOnly({ content, embeds }: MessageEditOptions, flags: bigint): void {
  if ((flags & BigInt(MessageFlags.IsComponentsV2)) === 0n || (!content && !embeds?.length)) return;
  throw new VeiledError('UnsupportedOption', 'A message with the IsComponentsV2 flag cannot have content or embeds.');
}

function assertSupported(options: object, supported: string[]): void {
  const unsupported = Object.entries(options).find(([key, value]) => value !== undefined && !supported.includes(key));
  if (unsupported) throw new VeiledError('UnsupportedOption', `Veiled does not support the message option "${unsupported[0]}" here.`);
}
