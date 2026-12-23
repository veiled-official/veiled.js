import { VeiledError } from '../util/VeiledError.js';
import type { FileInput } from './messageBody.js';
import { toUpload } from './stageFiles.js';

const SIGNATURES: readonly [type: string, offset: number, bytes: string][] = [
  ['image/png', 0, '\x89PNG'],
  ['image/gif', 0, 'GIF8'],
  ['image/jpeg', 0, '\xff\xd8\xff'],
  ['image/webp', 8, 'WEBP'],
];

export async function toImageData(image: FileInput): Promise<string> {
  if (typeof image === 'string' && image.startsWith('data:')) return image;
  const bytes = Buffer.from(await (await toUpload(image)).blob.arrayBuffer());
  const type = SIGNATURES.find(([, offset, signature]) => bytes.toString('latin1', offset, offset + signature.length) === signature)?.[0];
  if (!type) throw new VeiledError('UnsupportedOption', 'An emoji image must be a PNG, GIF, JPEG or WebP file.');
  return `data:${type};base64,${bytes.toString('base64')}`;
}
