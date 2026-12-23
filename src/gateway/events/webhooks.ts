import { Events } from '../../client/Events.js';
import { readString } from '../../util/payload.js';
import type { EventHandler, EventHandlers } from './handler.js';

const onWebhooksUpdate: EventHandler = async ({ client, loader }, payload) => {
  await loader.idle();
  const lane = client.lanes.cache.get(readString(payload, 'laneId'));
  return lane ? [[Events.WebhooksUpdate, lane]] : [];
};

export const webhookHandlers: EventHandlers = {
  WEBHOOK_CREATE: onWebhooksUpdate,
  WEBHOOK_UPDATE: onWebhooksUpdate,
  WEBHOOK_DELETE: onWebhooksUpdate,
};
