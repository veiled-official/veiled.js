import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:timers/promises', () => ({
  setTimeout: (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); }),
}));

import { REST, VeiledApiError, type RESTOptions } from '../src/index.js';
import { routeKey } from '../src/rest/route.js';
import { token } from './support/token.js';

type Fetch = NonNullable<RESTOptions['fetch']>;

function createRest(fetcher: Fetch, options: RESTOptions = {}) {
  return new REST({ apiUrl: 'https://api.example.test', fetch: fetcher, ...options }).setToken(token);
}

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init);
const limited = (seconds: string) => json({ error: 'Slow down', code: 'RATE_LIMITED' }, { status: 429, headers: { 'retry-after': seconds } });

afterEach(() => void vi.useRealTimers());

describe('REST requests', () => {
  it('sends authenticated requests under the Veiled API prefix', async () => {
    const fetcher = vi.fn<Fetch>(async () => json({ id: 'message-1' }));
    await expect(createRest(fetcher).post('lanes/lane%2F1/messages', { content: 'hello' })).resolves.toEqual({ id: 'message-1' });
    const [url, init] = fetcher.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(String(url)).toBe('https://api.example.test/api/v1/lanes/lane%2F1/messages');
    expect([init?.method, init?.body]).toEqual(['POST', '{"content":"hello"}']);
    expect([headers.get('authorization'), headers.get('content-type')]).toEqual([`Bot ${token}`, 'application/json']);
  });

  it('normalizes a Bot-prefixed token and rejects a malformed token', async () => {
    const fetcher = vi.fn<Fetch>(async () => json({}));
    await createRest(fetcher).setToken(`Bot ${token}`).get('bots/@me');
    expect(new Headers(fetcher.mock.calls[0]![1]?.headers).get('authorization')).toBe(`Bot ${token}`);
    expect(() => new REST().setToken('not-a-token')).toThrow(/bot token/i);
    await expect(new REST({ fetch: fetcher }).get('bots/@me')).rejects.toMatchObject({ code: 'NotLoggedIn' });
  });

  it('downloads binary attachments and reports API errors', async () => {
    const image = new Uint8Array([137, 80, 78, 71]);
    const headers = { 'content-type': 'image/png', 'content-disposition': "attachment; filename*=UTF-8''build%20image.png" };
    await expect(createRest(async () => new Response(image, { headers })).getBytes('attachments/1'))
      .resolves.toEqual({ bytes: image, contentType: 'image/png', filename: 'build image.png' });
    await expect(createRest(async () => json({ error: 'Attachment expired', code: 'NOT_FOUND' }, { status: 404 })).getBytes('attachments/1'))
      .rejects.toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Attachment expired' });
  });

  it('refuses absolute or out-of-prefix URLs to protect the token', async () => {
    const fetcher = vi.fn<Fetch>(async () => json({}));
    const rest = createRest(fetcher);
    await expect(rest.get('https://attacker.example/collect')).rejects.toThrow(/relative API path/i);
    await expect(rest.get('//attacker.example/collect')).rejects.toThrow(/relative API path/i);
    await expect(rest.get('../../private')).rejects.toThrow(/stay under/i);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not repeat a POST that timed out', async () => {
    const fetcher = vi.fn<Fetch>((_url, init) => new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    }));
    await expect(createRest(fetcher, { requestTimeoutMs: 20 }).post('lanes/1/messages', {})).rejects.toMatchObject({ status: 0 });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('does not repeat a server error', async () => {
    const fetcher = vi.fn<Fetch>(async () => json({ error: 'Down' }, { status: 503, headers: { 'retry-after': '1' } }));
    await expect(createRest(fetcher).get('bots/@me')).rejects.toBeInstanceOf(VeiledApiError);
    expect(fetcher).toHaveBeenCalledOnce();
  });
});

describe('REST rate limits', () => {
  it('waits for Retry-After, then sends the request again', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<Fetch>().mockResolvedValueOnce(limited('2.5')).mockResolvedValueOnce(json({ id: '1' }));
    const result = createRest(fetcher).post('lanes/1/messages', {});
    await vi.advanceTimersByTimeAsync(2_499);
    expect(fetcher).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual({ id: '1' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps message order across lanes while one message waits', async () => {
    vi.useFakeTimers();
    const sent: unknown[] = [];
    let first = true;
    const rest = createRest(async (_url, init) => {
      if (first) {
        first = false;
        return limited('1');
      }
      sent.push(init?.body);
      return json({});
    });
    const all = Promise.all([rest.post('lanes/lane1/messages', 1), rest.post('lanes/lane2/messages', 2), rest.post('lanes/lane1/messages', 3)]);
    await vi.advanceTimersByTimeAsync(999);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await all;
    expect(sent).toEqual(['1', '2', '3']);
  });

  it('does not hold requests to other routes', async () => {
    vi.useFakeTimers();
    const rest = createRest(async (url) => (String(url).endsWith('/typing') ? limited('10') : json('sent')));
    const typing = rest.post('lanes/1/typing');
    typing.catch(() => undefined);
    await expect(rest.post('lanes/1/messages', {})).resolves.toBe('sent');
  });

  it('reports a long wait at once and gives up after five retries', async () => {
    vi.useFakeTimers();
    const slow = vi.fn<Fetch>(async () => limited('3600'));
    await expect(createRest(slow).post('lanes/1/threads', {})).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterMs: 3_600_000 });
    expect(slow).toHaveBeenCalledOnce();

    const stuck = vi.fn<Fetch>(async () => limited('1'));
    const result = expect(createRest(stuck).post('lanes/1/messages', {})).rejects.toMatchObject({ status: 429 });
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
    expect(stuck).toHaveBeenCalledTimes(6);
  });

  it('continues the queue after a failed request', async () => {
    const fetcher = vi.fn<Fetch>().mockResolvedValueOnce(json({ error: 'No' }, { status: 403 })).mockResolvedValueOnce(json('ok'));
    const rest = createRest(fetcher);
    const [failed, sent] = await Promise.allSettled([rest.post('lanes/1/messages', {}), rest.post('lanes/1/messages', {})]);
    expect([failed.status, sent.status]).toEqual(['rejected', 'fulfilled']);
  });

  it('groups routes without their IDs', () => {
    const key = (path: string) => routeKey('POST', new URL(path, 'https://api.example.test/api/v1/'));
    expect(key('lanes/clx0a1b2c3d4e5f6/messages')).toBe(key('lanes/clx9z8y7x6w5v4u3/messages'));
    expect(key('bots/@me/rooms')).toBe('POST /api/v1/bots/@me/rooms');
  });
});
