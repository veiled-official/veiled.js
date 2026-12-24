import { describe, expect, it, vi } from 'vitest';
import { fetchVeiledIceServers, normalizeIceServers } from './iceServers.js';

describe('Veiled voice ICE configuration', () => {
  it('fetches lane-scoped STUN and TURN credentials with the bot token', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      iceServers: [
        { urls: ['stun:stun.veiled.test:3478'] },
        { urls: ['turn:turn.veiled.test:3478?transport=udp'], username: 'expiry:bot-user', credential: 'temporary-password', credentialType: 'password' },
      ],
      ttl: 3600,
    }), { status: 200, headers: { 'content-type': 'application/json' } }));

    await expect(fetchVeiledIceServers({
      api: 'https://api.veiled.test/api/v1/', token: 'token-value', laneId: 'lane/one', fetcher,
    })).resolves.toEqual([
      { urls: ['stun:stun.veiled.test:3478'] },
      { urls: ['turn:turn.veiled.test:3478?transport=udp'], username: 'expiry:bot-user', credential: 'temporary-password' },
    ]);
    expect(fetcher).toHaveBeenCalledWith(
      'https://api.veiled.test/api/v1/voice/ice-servers?laneId=lane%2Fone',
      { method: 'GET', headers: { Authorization: 'Bot token-value' } },
    );
  });

  it('normalizes string URLs and rejects empty or malformed server lists', () => {
    expect(normalizeIceServers({ iceServers: [{ urls: 'stuns:stun.veiled.test:5349' }] })).toEqual([
      { urls: ['stuns:stun.veiled.test:5349'] },
    ]);
    expect(() => normalizeIceServers({ iceServers: [] })).toThrow(/no ICE servers/i);
    expect(() => normalizeIceServers({ iceServers: [{ urls: [] }] })).toThrow(/invalid ICE URLs/i);
    expect(() => normalizeIceServers({ iceServers: [{ urls: ['file:///etc/passwd'] }] })).toThrow(/invalid ICE URLs/i);
  });

  it('rejects incomplete TURN credentials and API failures instead of attempting a broken join', async () => {
    expect(() => normalizeIceServers({ iceServers: [{ urls: 'turn:turn.veiled.test:3478', username: 'expiry:bot-user' }] })).toThrow(/incomplete ICE credentials/i);
    expect(() => normalizeIceServers({ iceServers: [{ urls: 'turns:turn.veiled.test:5349' }] })).toThrow(/without credentials/i);

    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: 'The bot lacks CONNECT permission.' }), {
      status: 403, headers: { 'content-type': 'application/json' },
    }));
    await expect(fetchVeiledIceServers({ api: 'https://api.veiled.test/api/v1', token: 'token-value', laneId: 'lane-1', fetcher }))
      .rejects.toThrow(/lacks CONNECT permission/);
  });
});
