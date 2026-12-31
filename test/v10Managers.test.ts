import { describe, expect, it, vi } from 'vitest';
import { Client } from '../src/client/Client.js';
import { GatewayIntentBits } from '../src/util/IntentsBitField.js';
import { Room } from '../src/structures/Room.js';

function createRoomWithFetch(responder: (url: string, init?: RequestInit) => unknown) {
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];
  const customFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    const result = responder(url, init);
    if (result === null) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  const client = new Client({
    intents: [GatewayIntentBits.Rooms],
    apiUrl: 'https://api.veiled.lol',
    fetch: customFetch,
  });
  client.rest.setToken('1588247694303858690.secret_token_for_unit_tests');
  const room = new Room(client, {
    id: 'guild-1',
    name: 'Test Room',
    icon: null,
    banner: null,
    ownerId: 'owner-1',
    permissions: '8',
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  return { room, calls };
}

describe('v10 Room managers (Soundboard, AutoMod, AuditLogs, StageInstances, Prune, Polls)', () => {
  it('routes Soundboard, AutoMod, AuditLogs, StageInstances, Prune, and Polls to /api/v10', async () => {
    const { room, calls } = createRoomWithFetch((url, init) => {
      if (url.endsWith('/soundboard-sounds') && init?.method === 'GET') {
        return { items: [{ sound_id: 's-1', name: 'Ping', volume: 0.5, emoji_id: null, emoji_name: null, available: true }] };
      }
      if (url.endsWith('/send-soundboard-sound')) return null;
      if (url.endsWith('/auto-moderation/rules')) {
        return [{ id: 'rule-1', guild_id: 'guild-1', name: 'No Spam', event_type: 1, trigger_type: 1, enabled: true }];
      }
      if (url.includes('/audit-logs')) return { audit_log_entries: [] };
      if (url.endsWith('/stage-instances/stage-1')) {
        return { id: 'si-1', guild_id: 'guild-1', channel_id: 'stage-1', topic: 'AMA', privacy_level: 2 };
      }
      if (url.includes('/prune')) return { pruned: 3 };
      if (url.includes('/polls/msg-1/answers/1')) return { users: [{ id: 'u-1' }] };
      if (url.endsWith('/polls/msg-1/expire')) return { id: 'msg-1', poll: { results: { is_finalized: true } } };
      return {};
    });

    const sounds = await room.soundboard.fetch();
    expect(sounds[0]?.sound_id).toBe('s-1');
    await room.soundboard.send('voice-1', 's-1');

    const rules = await room.autoMod.fetch();
    expect(rules[0]?.name).toBe('No Spam');

    const audit = await room.auditLogs.fetch({ limit: 10 });
    expect(audit).toEqual({ audit_log_entries: [] });

    const stage = await room.stageInstances.fetch('stage-1');
    expect(stage.topic).toBe('AMA');

    expect(await room.pruneCount(7)).toBe(3);
    expect(await room.prune({ days: 7 })).toBe(3);

    const voters = await room.fetchPollAnswerVoters('chan-1', 'msg-1', 1);
    expect(voters).toEqual([{ id: 'u-1' }]);
    const expired = await room.expirePoll('chan-1', 'msg-1');
    expect(expired.id).toBe('msg-1');

    expect(calls.every((c) => c.url.includes('/api/v10/'))).toBe(true);
  });
});
