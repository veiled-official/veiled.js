import { awaitFirst, Collector } from '../collectors/Collector.js';
import { componentSource, type ComponentArgs, type ComponentCollectorOptions } from '../collectors/sources.js';
import type { Client } from '../client/Client.js';
import type { MessageComponentInteraction } from '../interactions/MessageComponentInteraction.js';
import { DmMessageManager } from '../managers/DmMessageManager.js';
import { TextSurface } from './TextSurface.js';
import type { PartialUser, User } from './User.js';

export class DmLane extends TextSurface {
  readonly messages: DmMessageManager;
  recipient: User | PartialUser | null = null;

  constructor(client: Client, id: string) {
    super(client, { id });
    this.messages = new DmMessageManager(client, id);
  }

  createMessageComponentCollector({ componentType, ...options }: ComponentCollectorOptions = {}): Collector<ComponentArgs> {
    return new Collector(this.client, componentSource({ laneId: this.id }, componentType), options);
  }

  awaitMessageComponent(options: Omit<ComponentCollectorOptions, 'max'> = {}): Promise<MessageComponentInteraction> {
    return awaitFirst(this.createMessageComponentCollector({ ...options, max: 1 }));
  }

  async delete(): Promise<this> {
    await this.client.rest.delete(`dms/${encodeURIComponent(this.id)}`);
    this.client.dms.cache.delete(this.id);
    return this;
  }
}
