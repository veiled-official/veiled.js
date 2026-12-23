import type { ReplayReceiptStore } from '../gateway/ReplayReceipts.js';
import type { Shard } from '../gateway/shard.js';
import type { RESTOptions } from '../rest/REST.js';
import type { IntentsResolvable } from '../util/IntentsBitField.js';

export type ClientOptions = RESTOptions & {
  intents: IntentsResolvable;
  shard?: Shard;
  gatewayUrl?: string;
  autoAcknowledgeReplay?: boolean;
  replayReceiptStore?: ReplayReceiptStore;
};
