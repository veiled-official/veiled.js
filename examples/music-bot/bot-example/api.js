import { toPlainText } from './embeds.js';

const asList = (value, key) => (Array.isArray(value) ? value : value?.[key] ?? []);

export function createApi({ base, token }) {
  const headers = { Authorization: `Bot ${token}` };

  async function request(path, { method = 'GET', body } = {}) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
    return data;
  }

  const unwrapMessage = (response) => response?.message ?? response;
  const isPermissionError = (error) => /permission/i.test(error.message);

  async function sendEmbed(laneId, embed, replyToId) {
    const post = (body) => request(`/lanes/${laneId}/messages`, { method: 'POST', body: { ...body, replyToId } });
    try {
      return unwrapMessage(await post({ embeds: [embed] }));
    } catch (error) {
      if (!isPermissionError(error)) throw error;
      return unwrapMessage(await post({ content: toPlainText(embed) }));
    }
  }

  async function editEmbed(messageId, embed) {
    const patch = (body) => request(`/messages/${messageId}`, { method: 'PATCH', body });
    try {
      return await patch({ embeds: [embed] });
    } catch (error) {
      if (!isPermissionError(error)) throw error;
      return patch({ content: toPlainText(embed) });
    }
  }

  async function lane(laneId) {
    const response = await request(`/lanes/${laneId}`);
    return response?.lane ?? response;
  }

  return {
    request,
    sendEmbed,
    editEmbed,
    lane,
    gateway: () => request('/bots/gateway'),
    profile: () => request('/bots/@me'),
    rooms: async () => asList(await request('/bots/@me/rooms'), 'rooms'),
    roomLanes: async (roomId) => asList(await request(`/rooms/${roomId}/lanes`), 'lanes'),
    roomMembers: async (roomId) => asList(await request(`/rooms/${roomId}/members`), 'members'),
    messages: async (laneId, limit) => asList(await request(`/lanes/${laneId}/messages?limit=${limit}`), 'messages'),
    pins: async (laneId) => asList(await request(`/lanes/${laneId}/pins`), 'messages'),
    typing: (laneId) => request(`/lanes/${laneId}/typing`, { method: 'POST' }),
    react: (messageId, emoji) => request(`/messages/${messageId}/reactions`, { method: 'POST', body: { emoji } }),
    pin: (messageId) => request(`/messages/${messageId}/pin`, { method: 'POST' }),
    removeReaction: (messageId, emoji, userId) => request(`/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/users/${userId}`, { method: 'DELETE' }),
    unpin: (messageId) => request(`/messages/${messageId}/pin`, { method: 'DELETE' }),
  };
}
