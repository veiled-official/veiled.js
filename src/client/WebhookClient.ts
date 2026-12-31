import { REST, type RESTOptions } from '../rest/REST.js';
import { webhookPayload, webhookRequest, type WebhookMessageOptions } from '../rest/webhookBody.js';
import { restoreMentions } from '../util/mentionMarkup.js';
import { readObject, readString, type Payload } from '../util/payload.js';
import { VeiledError } from '../util/VeiledError.js';

export type WebhookClientData = { url: string } | { id: string; token: string };
export type WebhookClientMessage = { id: string; laneId: string; content: string };

const SEGMENT = /^[A-Za-z0-9_-]+$/;

export class WebhookClient {
  readonly id: string;
  readonly #path: string;
  readonly #rest: REST;

  constructor(data: WebhookClientData, options: RESTOptions = {}) {
    const { id, token, apiUrl } = 'url' in data ? parseUrl(data.url) : { ...data, apiUrl: options.apiUrl };
    if (!SEGMENT.test(id) || !SEGMENT.test(token)) throw invalid();
    this.id = id;
    this.#path = `webhooks/${id}/${token}`;
    this.#rest = new REST({ ...options, ...(apiUrl === undefined ? {} : { apiUrl }) }, { anonymous: true });
  }

  async send(options: string | WebhookMessageOptions): Promise<WebhookClientMessage> {
    return readMessage(await this.#rest.request(`${this.#path}?wait=true`, await webhookRequest(options)));
  }

  async editMessage(messageId: string, options: string | WebhookMessageOptions): Promise<WebhookClientMessage> {
    if (typeof options !== 'string' && options.files?.length) {
      throw new VeiledError('UnsupportedOption', 'Veiled cannot change the files of a webhook message.');
    }
    return readMessage(await this.#rest.patch(this.#messagePath(messageId), webhookPayload(options)));
  }

  async deleteMessage(messageId: string): Promise<void> {
    await this.#rest.delete(this.#messagePath(messageId));
  }

  #messagePath(messageId: string): string {
    return `${this.#path}/messages/${encodeURIComponent(messageId)}`;
  }
}

function readMessage(response: unknown): WebhookClientMessage {
  const message: Payload = readObject(response, 'message');
  const content = typeof message.content === 'string' ? restoreMentions(message.content) : '';
  return { id: readString(message, 'id'), laneId: readString(message, 'laneId'), content };
}

function parseUrl(value: string): { id: string; token: string; apiUrl: string } {
  const match = /^(https?:\/\/.+?)\/api\/v1\/webhooks\/([^/?#]+)\/([^/?#]+)\/?$/.exec(value);
  if (!match) throw invalid();
  const [, apiUrl = '', id = '', token = ''] = match;
  return { apiUrl, id, token };
}

function invalid(): VeiledError {
  return new VeiledError('TokenInvalid', 'The webhook URL, ID or token is not valid.');
}
