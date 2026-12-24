import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { OggOpusDemuxer } from './oggOpus.js';

const FRAME_MS = 20;
const START_BUFFER_FRAMES = 10;
const MAX_QUEUE_FRAMES = 250;
const RESUME_QUEUE_FRAMES = 100;

export function toYtDlpTarget(input) {
  return /^https?:\/\//i.test(input) ? input : `ytsearch1:${input}`;
}

export function fetchTrackInfo(input) {
  return new Promise((resolve, reject) => {
    const child = spawn('yt-dlp', [
      '--no-playlist', '--quiet', '--no-warnings', '--skip-download',
      '--print', '%(title)s', '--print', '%(duration_string)s',
      toYtDlpTarget(input),
    ], { stdio: ['ignore', 'pipe', 'ignore'] });
    let output = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('yt-dlp timed out.')); }, 20_000);
    child.stdout.on('data', (data) => { output += data; });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', () => {
      clearTimeout(timer);
      const [title, duration] = output.trim().split('\n');
      const shown = /^\d+$/.test(duration ?? '') ? `0:${duration.padStart(2, '0')}` : duration;
      if (title) resolve({ title, duration: shown && shown !== 'NA' ? shown : null });
      else reject(new Error('No track information found.'));
    });
  });
}

export class AudioSource extends EventEmitter {
  constructor(input) {
    super();
    this.input = input;
    this.queue = [];
    this.decodeFinished = false;
    this.stopped = false;
    this.started = false;
    this.paused = false;
    this.manuallyPaused = false;
    this.pausedAt = null;
    this.timer = null;
    this.frameIndex = 0;
    this.clockStart = 0;
    this.stderr = '';
  }

  start() {
    const ytdlp = spawn('yt-dlp', [
      '--no-playlist', '--quiet', '--no-warnings',
      '-f', 'bestaudio/best',
      '-o', '-',
      toYtDlpTarget(this.input),
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    const ffmpeg = spawn('ffmpeg', [
      '-hide_banner', '-loglevel', 'error',
      '-i', 'pipe:0',
      '-vn', '-map_metadata', '-1',
      '-c:a', 'libopus', '-b:a', '96k', '-ar', '48000', '-ac', '2',
      '-frame_duration', String(FRAME_MS), '-application', 'audio',
      '-f', 'ogg', 'pipe:1',
    ], { stdio: ['pipe', 'pipe', 'pipe'] });

    this.processes = [ytdlp, ffmpeg];
    ytdlp.stdout.pipe(ffmpeg.stdin);
    ffmpeg.stdin.on('error', () => {});
    ytdlp.stdout.on('error', () => {});
    ytdlp.stderr.on('data', (data) => { this.stderr += data; });
    ffmpeg.stderr.on('data', (data) => { this.stderr += data; });

    const demuxer = new OggOpusDemuxer((packet) => this.enqueue(packet));
    ffmpeg.stdout.on('data', (chunk) => {
      demuxer.push(chunk);
      if (this.queue.length >= MAX_QUEUE_FRAMES && !this.paused) {
        this.paused = true;
        ffmpeg.stdout.pause();
      }
    });
    ffmpeg.stdout.on('end', () => {
      this.decodeFinished = true;
      if (!this.started) this.failOrEnd();
    });
    ffmpeg.on('error', (error) => this.emit('error', new Error(`ffmpeg failed to start: ${error.message}`)));
    ytdlp.on('error', (error) => this.emit('error', new Error(`yt-dlp failed to start: ${error.message}`)));
  }

  enqueue(packet) {
    this.queue.push(packet);
    if (!this.started && !this.stopped && this.queue.length >= START_BUFFER_FRAMES) this.beginPlayback();
  }

  failOrEnd() {
    if (this.stopped) return;
    if (this.queue.length > 0) return this.beginPlayback();
    this.emit('error', new Error(this.stderr.trim().split('\n').pop() || 'No audio could be decoded.'));
  }

  beginPlayback() {
    this.started = true;
    this.emit('start');
    this.clockStart = Date.now();
    this.frameIndex = 0;
    this.tick();
  }

  tick() {
    if (this.stopped || this.manuallyPaused) return;
    const packet = this.queue.shift();
    if (packet) {
      this.emit('packet', packet);
      this.frameIndex += 1;
    } else if (this.decodeFinished) {
      this.stopped = true;
      this.emit('end');
      return;
    } else {
      this.clockStart = Date.now() - this.frameIndex * FRAME_MS;
    }

    if (this.paused && this.queue.length <= RESUME_QUEUE_FRAMES) {
      this.paused = false;
      this.processes?.[1]?.stdout.resume();
    }

    const nextAt = this.clockStart + (this.frameIndex + 1) * FRAME_MS;
    this.timer = setTimeout(() => this.tick(), Math.max(0, nextAt - Date.now()));
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.queue = [];
    for (const child of this.processes ?? []) child.kill('SIGKILL');
  }

  pause() {
    if (this.stopped || this.manuallyPaused) return;
    this.manuallyPaused = true;
    this.pausedAt = Date.now();
    clearTimeout(this.timer);
  }

  resume() {
    if (this.stopped || !this.manuallyPaused) return;
    this.manuallyPaused = false;
    this.pausedAt = null;
    this.clockStart = Date.now() - this.frameIndex * FRAME_MS;
    this.tick();
  }
}
