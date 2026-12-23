import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { Server, type Socket } from 'socket.io';

export type Reply = { status?: number; body: unknown; headers?: Record<string, string>; wait?: Promise<void> };

const createdAt = '2026-01-02T03:04:05.000Z';

export function messageData(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    laneId: 'lane-1',
    lane: { roomId: 'room-1' },
    userId: 'user-2',
    author: { id: 'user-2', username: 'mara', displayName: null, avatar: null, isBot: false },
    content: 'hello',
    createdAt,
    updatedAt: createdAt,
    isEdited: false,
    isPinned: false,
    replyToId: null,
    threadId: null,
    webhookId: null,
    embeds: [],
    attachments: [],
    reactions: [],
    ...extra,
  };
}

export class FakeVeiled {
  readonly requests: { method: string; path: string; authorization: string | undefined; at: number; body: unknown }[] = [];
  readonly routes = new Map<string, () => Reply>();
  readonly sockets: Socket[] = [];
  readonly acknowledged: string[] = [];
  readonly #http: HttpServer;
  readonly io: Server;
  url = '';

  constructor() {
    this.#http = createServer(async (request, response) => {
      const path = (request.url ?? '').replace('/api/v1', '');
      const { method = 'GET' } = request;
      const seen = { method, path, authorization: request.headers.authorization, at: Date.now(), body: undefined as unknown };
      this.requests.push(seen);
      seen.body = await readBody(request);
      const reply = this.routes.get(`${method} ${path}`)?.() ?? { status: 404, body: { error: 'Not found' } };
      await reply.wait;
      response.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers });
      response.end(JSON.stringify(reply.body));
    });
    this.io = new Server(this.#http);
    this.io.on('connection', (socket) => {
      this.sockets.push(socket);
      socket.on('gateway:ack', ({ eventId }, callback) => {
        this.acknowledged.push(eventId);
        callback({ success: true });
      });
    });
    this.#seed();
  }

  async start(): Promise<this> {
    await new Promise<void>((resolve) => this.#http.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.#http.address() as AddressInfo).port}`;
    return this;
  }

  async stop(): Promise<void> {
    this.#http.closeAllConnections();
    await this.io.close();
  }

  reply(route: string, body: unknown, extra: Omit<Reply, 'body'> = {}): void {
    this.routes.set(route, () => ({ body, ...extra }));
  }

  #seed(): void {
    this.reply('GET /bots/@me', {
      user: { id: 'user-1', username: 'testbot', displayName: 'Test Bot', avatar: null, isBot: true },
      application: { id: 'app-1', name: 'Test App', description: null },
    });
    this.routes.set('GET /bots/gateway', () => ({ body: { url: this.url.replace('http', 'ws'), transport: 'socket.io' } }));
    this.reply('GET /bots/@me/rooms', {
      rooms: [
        { id: 'room-1', name: 'First', icon: null, banner: null, ownerId: 'owner-1', createdAt, _count: { RoomMember: 3 }, permissions: '3072' },
      ],
    });
    this.reply('GET /rooms/room-1/lanes', {
      success: true,
      lanes: [
        { id: 'category-1', roomId: 'room-1', name: 'Talk', type: 'CATEGORY', position: 0, parentId: null, isNSFW: false, slowmode: 0, createdAt, other_Lane: [] },
        { id: 'lane-1', roomId: 'room-1', name: 'general', type: 'TEXT', topic: 'Hello', position: 1, parentId: 'category-1', isNSFW: false, slowmode: 5, createdAt },
      ],
    });
    this.reply('GET /rooms/room-1/roles', {
      success: true,
      roles: [{ id: 'role-1', roomId: 'room-1', name: '@everyone', color: 0, position: 0, permissions: '1024', isEveryone: true, isManaged: false, isMentionable: true, hoist: false, icon: null, createdAt }],
    });
  }
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const raw = await text(request);
  return request.headers['content-type'] === 'application/json' && raw ? JSON.parse(raw) : raw;
}
