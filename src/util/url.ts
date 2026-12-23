export function normalizeBaseUrl(value: string, label: string): URL {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new TypeError(`${label} must be an HTTP(S) base URL without credentials, query, or fragment.`);
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/`;
  return url;
}
