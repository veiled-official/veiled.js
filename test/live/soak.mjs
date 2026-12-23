import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client, Events, GatewayIntentBits, VeiledApiError, VeiledError } from '@veiled-org/js';

const { VEILED_BOT_TOKEN = '', VEILED_TEST_LANE = '', VEILED_API_URL, SOAK_HOURS = '24', SOAK_INTERVAL_SECONDS = '300', SOAK_TIMEOUT_SECONDS = '120' } = process.env;
const timeoutMs = Number(SOAK_TIMEOUT_SECONDS) * 1000;
const endsAt = performance.now() + Number(SOAK_HOURS) * 3_600_000;
const stopped = new AbortController();
const totals = { probes: 0, failedProbes: 0, interruptedProbes: 0, duplicates: 0, disconnects: 0, resumes: 0, errors: 0, shardErrors: 0 };
const seen = new Map();
const waiting = new Map();

const client = new Client({
  intents: [GatewayIntentBits.Rooms, GatewayIntentBits.Messages],
  ...(VEILED_API_URL ? { apiUrl: VEILED_API_URL } : {}),
});

client.on(Events.MessageCreate, ({ id }) => arrive(`create:${id}`));
client.on(Events.MessageUpdate, (_previous, { id }) => arrive(`update:${id}`));
client.on(Events.MessageDelete, ({ id }) => arrive(`delete:${id}`));
client.on(Events.ShardDisconnect, (reason) => count('disconnects', { reason }));
client.on(Events.ShardResume, () => count('resumes'));
client.on(Events.ShardError, (error) => {
  const failedEvent = error instanceof VeiledError && error.code === 'EventProcessingFailed';
  count(failedEvent ? 'errors' : 'shardErrors', { message: error.message, cause: error.cause instanceof Error ? error.cause.message : undefined });
});
client.on(Events.Error, (error, { event }) => count('errors', { event, message: error.message }));
process.once('SIGINT', () => stopped.abort());
process.once('SIGTERM', () => stopped.abort());

await client.login(VEILED_BOT_TOKEN);
const lane = await client.lanes.fetch(VEILED_TEST_LANE);
log('start', { hours: Number(SOAK_HOURS), rooms: client.rooms.cache.size });

while (performance.now() < endsAt && !stopped.signal.aborted) {
  await probe();
  await sleep(Math.min(Number(SOAK_INTERVAL_SECONDS) * 1000, Math.max(0, endsAt - performance.now())), undefined, { signal: stopped.signal }).catch(() => undefined);
}

const complete = performance.now() >= endsAt;
const connected = client.gateway?.connected ?? false;
client.destroy();
const passed = complete && connected && totals.interruptedProbes < Math.max(1, totals.probes * 0.05) && totals.failedProbes + totals.duplicates + totals.errors === 0;
log('end', { passed, complete, connected, ...totals });
process.exitCode = passed ? 0 : 1;

async function probe() {
  totals.probes += 1;
  const startedAt = performance.now();
  const { disconnects } = totals;
  try {
    const message = await lane.send({ content: `Connection test ${totals.probes}`, allowedMentions: { parse: [] } });
    await arrival(`create:${message.id}`);
    await message.edit(`Connection test ${totals.probes}, edited`);
    await arrival(`update:${message.id}`);
    await message.delete();
    await arrival(`delete:${message.id}`);
    const { rss, heapUsed } = process.memoryUsage();
    log('probe', { number: totals.probes, ms: Math.round(performance.now() - startedAt), rssMb: toMb(rss), heapMb: toMb(heapUsed) });
  } catch (error) {
    const interrupted = totals.disconnects > disconnects || !client.gateway?.connected || (error instanceof VeiledApiError && (error.status === 0 || error.status >= 500));
    count(interrupted ? 'interruptedProbes' : 'failedProbes', { number: totals.probes, message: error instanceof Error ? error.message : String(error) });
  }
}

function arrive(key) {
  const times = (seen.get(key) ?? 0) + 1;
  seen.set(key, times);
  if (times > 1 && !key.startsWith('update:')) count('duplicates', { key });
  waiting.get(key)?.();
}

async function arrival(key) {
  stopped.signal.throwIfAborted();
  if (seen.has(key)) return;
  const { promise, resolve, reject } = Promise.withResolvers();
  const timer = setTimeout(() => reject(new Error(`No ${key.split(':')[0]} event arrived.`)), timeoutMs);
  const stop = () => reject(new Error('The test was stopped.'));
  stopped.signal.addEventListener('abort', stop);
  waiting.set(key, resolve);
  try {
    await promise;
  } finally {
    clearTimeout(timer);
    stopped.signal.removeEventListener('abort', stop);
    waiting.delete(key);
  }
}

function count(name, details = {}) {
  totals[name] += 1;
  log(name, details);
}

function log(type, details) {
  console.log(JSON.stringify({ at: new Date().toISOString(), type, ...details }));
}

function toMb(bytes) {
  return Math.round(bytes / 1_048_576);
}
