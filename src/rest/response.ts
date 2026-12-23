import { isPayload } from '../util/payload.js';
import { VeiledApiError } from './VeiledApiError.js';

export type BinaryResponse = { bytes: Uint8Array; contentType: string; filename?: string };

export function parseBody(raw: string): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export async function toApiError(response: Response): Promise<VeiledApiError> {
  const details = parseBody(await response.text());
  const body = isPayload(details) ? details : {};
  const retryAfterMs = readRetryAfter(response.headers);
  return new VeiledApiError(
    typeof body.error === 'string' ? body.error : `Veiled API request failed (HTTP ${response.status}).`,
    {
      status: response.status,
      ...(typeof body.code === 'string' ? { code: body.code } : {}),
      ...(retryAfterMs === null ? {} : { retryAfterMs }),
      details,
    },
  );
}

export async function readBinary(response: Response): Promise<BinaryResponse> {
  const filename = readFilename(response.headers.get('content-disposition') ?? '');
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') ?? 'application/octet-stream',
    ...(filename ? { filename } : {}),
  };
}

function readRetryAfter(headers: Headers): number | null {
  const seconds = Number(headers.get('retry-after') ?? Number.NaN);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

function readFilename(disposition: string): string | undefined {
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  if (!encoded) return plain;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return plain;
  }
}
