import type { Client } from '../client/Client.js';
import { Webhook } from '../structures/Webhook.js';
import { readObject, readObjects, readString } from '../util/payload.js';
import { assertSupported } from '../util/assertSupported.js';

export type WebhookCreateOptions = { name: string; avatar?: string | null };

export async function fetchWebhook(client: Client, id: string): Promise<Webhook> {
  return new Webhook(client, readObject(await client.rest.get(`webhooks/${encodeURIComponent(id)}`), 'webhook'));
}

export async function fetchLaneWebhooks(client: Client, laneId: string): Promise<Webhook[]> {
  const data = await client.rest.get(`lanes/${encodeURIComponent(laneId)}/webhooks`);
  return readObjects(data, 'webhooks').map((webhook) => new Webhook(client, webhook));
}

export async function createLaneWebhook(client: Client, laneId: string, options: WebhookCreateOptions): Promise<Webhook> {
  assertSupported(options, ['name', 'avatar'], 'webhook');
  const body = { name: options.name, avatarUrl: options.avatar };
  const response = await client.rest.post(`lanes/${encodeURIComponent(laneId)}/webhooks`, body);
  return new Webhook(client, readObject(response, 'webhook'), readString(response, 'webhookUrl'));
}
