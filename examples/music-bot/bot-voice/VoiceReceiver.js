import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

const STREAM_HIGH_WATER_MARK = 64 * 1024;
const SPEAKING_IDLE_MS = 1_000;

export class VoiceReceiver extends EventEmitter {
  constructor() {
    super();
    this.speaking = new EventEmitter();
    this.subscribers = new Map();
    this.tracks = new Map();
    this.userTracks = new Map();
    this.speakingTimers = new Map();
    this.speakingUsers = new Set();
    this.closed = false;
  }

  subscribe(userId) {
    if (this.closed) throw new Error('Voice receiver is closed.');
    if (typeof userId !== 'string' || !userId) throw new TypeError('A user ID is required to subscribe to voice.');
    const stream = new PassThrough({ highWaterMark: STREAM_HIGH_WATER_MARK });
    stream.userId = userId;
    const listeners = this.subscribers.get(userId) ?? new Set();
    const subscriber = { stream, blocked: false };
    listeners.add(subscriber);
    this.subscribers.set(userId, listeners);
    stream.once('close', () => this.removeSubscriber(userId, subscriber));
    stream.once('error', () => this.removeSubscriber(userId, subscriber));
    return stream;
  }

  attach({ mid, producer, track }) {
    if (this.closed) return false;
    if (typeof mid !== 'string' || !mid || !producer || typeof producer.userId !== 'string' || !producer.userId || !track?.onReceiveRtp?.subscribe) {
      throw new TypeError('A consumed WebRTC track is missing its MID, producer identity, or RTP event.');
    }
    if (this.tracks.has(mid)) this.detach(mid);
    const userId = producer.userId;
    const binding = { mid, userId, producerId: producer.producerId, track, subscription: null };
    binding.subscription = track.onReceiveRtp.subscribe((packet) => this.onPacket(binding, packet));
    this.tracks.set(mid, binding);
    const mids = this.userTracks.get(userId) ?? new Set();
    mids.add(mid);
    this.userTracks.set(userId, mids);
    this.emit('track', { mid, userId, producer, track });
    return true;
  }

  onPacket(binding, packet) {
    if (this.closed || !Buffer.isBuffer(packet?.payload)) return;
    const subscribers = this.subscribers.get(binding.userId);
    if (subscribers) {
      for (const subscriber of subscribers) {
        if (subscriber.blocked || subscriber.stream.destroyed || subscriber.stream.writableEnded) continue;
        if (!subscriber.stream.write(packet.payload)) {
          subscriber.blocked = true;
          subscriber.stream.once('drain', () => { subscriber.blocked = false; });
        }
      }
    }

    if (!this.speakingUsers.has(binding.userId)) {
      this.speakingUsers.add(binding.userId);
      this.speaking.emit('start', binding.userId);
      this.emit('speakingStart', binding.userId);
    }
    const oldTimer = this.speakingTimers.get(binding.userId);
    if (oldTimer) clearTimeout(oldTimer);
    const timer = setTimeout(() => {
      this.speakingTimers.delete(binding.userId);
      if (!this.speakingUsers.delete(binding.userId)) return;
      this.speaking.emit('end', binding.userId);
      this.emit('speakingEnd', binding.userId);
    }, SPEAKING_IDLE_MS);
    timer.unref?.();
    this.speakingTimers.set(binding.userId, timer);
  }

  detach(mid) {
    const binding = this.tracks.get(mid);
    if (!binding) return false;
    binding.subscription?.unSubscribe?.();
    this.tracks.delete(mid);
    const mids = this.userTracks.get(binding.userId);
    mids?.delete(mid);
    if (mids?.size === 0) {
      this.userTracks.delete(binding.userId);
      this.endUser(binding.userId);
    }
    this.emit('trackEnd', { mid, userId: binding.userId, producerId: binding.producerId });
    return true;
  }

  detachProducer(producerId) {
    if (typeof producerId !== 'string' || !producerId) return false;
    let detached = false;
    for (const [mid, binding] of [...this.tracks]) {
      if (binding.producerId === producerId) detached = this.detach(mid) || detached;
    }
    return detached;
  }

  endUser(userId) {
    const timer = this.speakingTimers.get(userId);
    if (timer) clearTimeout(timer);
    this.speakingTimers.delete(userId);
    if (this.speakingUsers.delete(userId)) {
      this.speaking.emit('end', userId);
      this.emit('speakingEnd', userId);
    }
    for (const subscriber of this.subscribers.get(userId) ?? []) subscriber.stream.end();
    this.subscribers.delete(userId);
  }

  removeSubscriber(userId, subscriber) {
    const listeners = this.subscribers.get(userId);
    listeners?.delete(subscriber);
    if (listeners?.size === 0) this.subscribers.delete(userId);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const mid of [...this.tracks.keys()]) this.detach(mid);
    for (const userId of [...this.subscribers.keys()]) this.endUser(userId);
    for (const timer of this.speakingTimers.values()) clearTimeout(timer);
    this.speakingTimers.clear();
    this.speakingUsers.clear();
    this.removeAllListeners();
    this.speaking.removeAllListeners();
  }
}
