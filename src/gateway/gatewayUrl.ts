import { normalizeBaseUrl } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';

export function normalizeGatewayUrl(value: string): string {
  return normalizeBaseUrl(value.replace(/^ws(?=s?:)/i, 'http'), 'gatewayUrl').toString().replace(/\/$/, '');
}

export function discoveredGatewayUrl(value: string, apiUrl: URL): string {
  const url = normalizeGatewayUrl(value);
  if (apiUrl.protocol === 'https:' && !url.startsWith('https:')) {
    throw new VeiledError('GatewayUrlInsecure', 'The API returned a gateway address without TLS. Set the gatewayUrl option to connect.');
  }
  return url;
}
