import type { Client } from '../client/Client.js';

export function applyChange<Data, T extends { patch(data: Data): void; clone(): T }>(client: Client, intent: number, target: T, data: Data): T {
  const result = client.intents.has(intent) ? target.clone() : target;
  result.patch(data);
  return result;
}
