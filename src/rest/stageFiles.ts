import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { blob } from 'node:stream/consumers';
import { AttachmentBuilder, type AttachmentSource } from '../builders/AttachmentBuilder.js';
import { readString } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';
import { withMediaType } from './mediaType.js';
import type { FileInput } from './messageBody.js';
import type { REST } from './REST.js';

const MAX_FILES = 10;

export async function stageFiles(rest: REST, files: FileInput[] = []): Promise<{ stagedUploadIds?: string[] }> {
  if (files.length === 0) return {};
  if (files.length > MAX_FILES) throw new VeiledError('TooManyFiles', `A message can have at most ${MAX_FILES} files.`);
  const forms = await Promise.all(files.map(toForm));
  return { stagedUploadIds: await Promise.all(forms.map((form) => stage(rest, form))) };
}

async function stage(rest: REST, body: FormData): Promise<string> {
  return readString(await rest.request('uploads/staged', { method: 'POST', body }), 'id');
}

function toBuilder(file: FileInput): AttachmentBuilder {
  if (file instanceof AttachmentBuilder) return file;
  if (typeof file === 'object' && 'attachment' in file) return new AttachmentBuilder(file.attachment, file);
  return new AttachmentBuilder(file);
}

export async function toUpload(file: FileInput): Promise<{ blob: Blob; name: string; description: string | null }> {
  const { attachment, name, description } = toBuilder(file);
  const fileName = name ?? defaultName(attachment);
  return { blob: withMediaType(await toBlob(attachment), fileName), name: fileName, description };
}

async function toForm(file: FileInput): Promise<FormData> {
  const { blob: content, name, description } = await toUpload(file);
  const form = new FormData();
  form.append('file', content, name);
  if (description !== null) form.append('description', description);
  return form;
}

async function toBlob(source: AttachmentSource): Promise<Blob> {
  if (source instanceof Blob) return source;
  if (source instanceof Uint8Array) return new Blob([new Uint8Array(source)]);
  if (typeof source !== 'string') return (await blob(source)) as Blob;
  if (/^https?:\/\//i.test(source)) {
    throw new VeiledError('UnsupportedOption', 'veiled.js does not download remote files. Download the file, then attach its bytes.');
  }
  return new Blob([await readFile(source)]);
}

function defaultName(source: AttachmentSource): string {
  if (typeof source === 'string') return basename(source);
  return source instanceof File && source.name ? source.name : 'file.bin';
}
