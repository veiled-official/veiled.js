export const MAX_QUEUE_LENGTH = 50;

export class TrackQueue {
  constructor() {
    this.current = null;
    this.upcoming = [];
  }

  get isEmpty() {
    return !this.current && this.upcoming.length === 0;
  }

  add(track) {
    if (this.upcoming.length >= MAX_QUEUE_LENGTH) throw new Error(`The queue is full (${MAX_QUEUE_LENGTH} tracks).`);
    this.upcoming.push(track);
    return this.upcoming.length;
  }

  next() {
    return this.upcoming.shift() ?? null;
  }

  clear() {
    const removed = this.upcoming;
    this.upcoming = [];
    return removed;
  }
}
