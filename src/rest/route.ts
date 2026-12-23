export function resolveApiUrl(base: URL, path: string): URL {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(path) || path.startsWith('\\')) {
    throw new TypeError('Bot requests must use a relative API path.');
  }
  const relative = path.replace(/^\/+/, '');
  const url = new URL(relative.startsWith('api/v1/') ? relative : `api/v1/${relative}`, base);
  if (url.origin !== base.origin || !url.pathname.startsWith(`${base.pathname}api/v1/`)) {
    throw new TypeError('Bot requests must stay under this API origin and /api/v1.');
  }
  return url;
}

export function routeKey(method: string, url: URL): string {
  const segments = url.pathname.split('/').map((segment) => (/^(?:@me|v1|[a-z-]{0,30})$/.test(segment) ? segment : ':id'));
  return `${method} ${segments.join('/')}`;
}
