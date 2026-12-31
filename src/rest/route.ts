export function resolveApiUrl(base: URL, path: string): URL {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(path) || path.startsWith('\\')) {
    throw new TypeError('Bot requests must use a relative API path.');
  }
  const relative = path.replace(/^\/+/, '');
  const hasExplicitVersion = relative.startsWith('api/v1/') || relative.startsWith('api/v10/');
  const url = new URL(hasExplicitVersion ? relative : `api/v1/${relative}`, base);
  const allowedPrefix =
    url.pathname.startsWith(`${base.pathname}api/v1/`) ||
    url.pathname.startsWith(`${base.pathname}api/v10/`);
  if (url.origin !== base.origin || !allowedPrefix) {
    throw new TypeError('Bot requests must stay under this API origin and /api/v1 or /api/v10.');
  }
  return url;
}

export function routeKey(method: string, url: URL): string {
  const segments = url.pathname.split('/').map((segment) => (/^(?:@me|v1|v10|[a-z-]{0,30})$/.test(segment) ? segment : ':id'));
  return `${method} ${segments.join('/')}`;
}
