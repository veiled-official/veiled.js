import { toAuthorization } from '../util/token.js';
import { normalizeBaseUrl } from '../util/url.js';
import { VeiledError } from '../util/VeiledError.js';
import { RateLimitQueue } from './RateLimitQueue.js';
import { parseBody, readBinary, toApiError, type BinaryResponse } from './response.js';
import { resolveApiUrl, routeKey } from './route.js';
import { VeiledApiError } from './VeiledApiError.js';

export type RESTOptions = {
  apiUrl?: string;
  requestTimeoutMs?: number;
  fetch?: typeof fetch;
};

export class REST {
  readonly apiUrl: URL;
  readonly requestTimeoutMs: number;
  readonly #fetch: typeof fetch;
  readonly #queue = new RateLimitQueue();
  readonly #anonymous: boolean;
  #authorization: string | null = null;

  constructor(options: RESTOptions = {}, { anonymous = false }: { anonymous?: boolean } = {}) {
    this.#anonymous = anonymous;
    this.apiUrl = normalizeBaseUrl(options.apiUrl ?? 'https://api.veiled.lol', 'apiUrl');
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15_000;
    if (!Number.isInteger(this.requestTimeoutMs) || this.requestTimeoutMs < 1 || this.requestTimeoutMs > 120_000) {
      throw new TypeError('requestTimeoutMs must be between 1 and 120000.');
    }
    this.#fetch = options.fetch ?? fetch;
  }

  setToken(token: string | null): this {
    this.#authorization = token === null ? null : toAuthorization(token);
    return this;
  }

  request<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
    return this.#send(path, init, async (response) => parseBody(await response.text()) as T);
  }

  getBytes(path: string, init: RequestInit = {}): Promise<BinaryResponse> {
    return this.#send(path, { ...init, method: 'GET' }, readBinary);
  }

  get<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
    return this.request(path, { ...init, method: 'GET' });
  }

  post<T = unknown>(path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
    return this.request(path, withJson('POST', body, init));
  }

  put<T = unknown>(path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
    return this.request(path, withJson('PUT', body, init));
  }

  patch<T = unknown>(path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
    return this.request(path, withJson('PATCH', body, init));
  }

  delete<T = unknown>(path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
    return this.request(path, withJson('DELETE', body, init));
  }

  async #send<T>(path: string, init: RequestInit, read: (response: Response) => Promise<T>): Promise<T> {
    const url = resolveApiUrl(this.apiUrl, path);
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = this.#headers(init);
    return this.#queue.run({
      key: routeKey(method, url),
      serial: method !== 'GET' && !url.pathname.includes('/interactions/'),
      signal: init.signal ?? undefined,
      send: () => this.#attempt(url, { ...init, method, headers }, read),
    });
  }

  async #attempt<T>(url: URL, init: RequestInit, read: (response: Response) => Promise<T>): Promise<T> {
    const timeout = AbortSignal.timeout(this.requestTimeoutMs);
    const send = this.#fetch;
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    try {
      const response = await send(url, { ...init, signal });
      if (!response.ok) throw await toApiError(response);
      return await read(response);
    } catch (error) {
      if (error instanceof VeiledApiError) throw error;
      const message = error instanceof Error ? error.message : 'The Veiled API request failed.';
      throw new VeiledApiError(message, { status: 0 }, { cause: error });
    }
  }

  #headers(init: RequestInit): Headers {
    if (!this.#authorization && !this.#anonymous) throw new VeiledError('NotLoggedIn', 'Set a bot token before you send a request.');
    const headers = new Headers(init.headers);
    if (this.#authorization) headers.set('Authorization', this.#authorization);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return headers;
  }
}

function withJson(method: string, body: unknown, init: RequestInit): RequestInit {
  return { ...init, method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}
