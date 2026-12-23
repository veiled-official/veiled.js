import { EventEmitter } from 'node:events';

export type Ack = { success: boolean; error?: string };

export class FakeSocket extends EventEmitter {
  connected = false;
  active = true;
  readonly acknowledged: string[] = [];
  answerAck: (eventId: string) => Promise<Ack> = async () => ({ success: true });
  #any: ((event: string, payload: unknown) => void) | null = null;

  onAny(listener: (event: string, payload: unknown) => void): this {
    this.#any = listener;
    return this;
  }

  offAny(): this {
    this.#any = null;
    return this;
  }

  override off(event?: string | symbol, listener?: (...args: any[]) => void): this {
    return event && listener ? super.off(event, listener) : this.removeAllListeners();
  }

  connect(): this {
    this.connected = true;
    this.emit('connect');
    return this;
  }

  disconnect(): this {
    this.connected = false;
    return this;
  }

  timeout(): this {
    return this;
  }

  emitWithAck(_event: string, { eventId }: { eventId: string }): Promise<Ack> {
    this.acknowledged.push(eventId);
    return this.answerAck(eventId);
  }

  receive(event: string, payload: unknown): void {
    this.#any?.(event, payload);
  }
}
