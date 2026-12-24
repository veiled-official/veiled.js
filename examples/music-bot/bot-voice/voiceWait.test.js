import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { waitForObservableState, waitForSocketConnect } from './voiceWait.js';

test('socket connect wait resolves and removes both listeners', async () => {
  const socket = new EventEmitter();
  const wait = waitForSocketConnect(socket, 100);
  socket.emit('connect');
  await wait;
  assert.equal(socket.listenerCount('connect'), 0);
  assert.equal(socket.listenerCount('connect_error'), 0);
});

test('socket connect error and timeout reject and remove listeners', async () => {
  const failed = new EventEmitter();
  const failure = waitForSocketConnect(failed, 100);
  failed.emit('connect_error', new Error('gateway refused connection'));
  await assert.rejects(failure, /gateway refused connection/);
  assert.equal(failed.listenerCount('connect'), 0);
  assert.equal(failed.listenerCount('connect_error'), 0);

  const timedOut = new EventEmitter();
  await assert.rejects(waitForSocketConnect(timedOut, 5), /Could not connect/);
  assert.equal(timedOut.listenerCount('connect'), 0);
  assert.equal(timedOut.listenerCount('connect_error'), 0);
});

test('observable state wait resolves, rejects failed states, times out, and unsubscribes', async () => {
  const createObservable = () => {
    let listener;
    const subscription = { unsubscribe: () => { listener = undefined; subscription.unsubscribed = true; }, unsubscribed: false };
    const observable = { subscribe: (next) => { listener = next; return subscription; } };
    return { observable, subscription, emit: (state) => listener?.(state) };
  };
  const options = {
    isReady: (state) => state === 'ready',
    isFailure: (state) => state === 'failed',
    timeoutMs: 20,
    timeoutMessage: 'state timeout',
    failureMessage: (state) => `state ${state}`,
  };

  const ready = createObservable();
  const readyWait = waitForObservableState(ready.observable, options);
  ready.emit('ready');
  await readyWait;
  assert.equal(ready.subscription.unsubscribed, true);

  const failed = createObservable();
  const failedWait = waitForObservableState(failed.observable, options);
  failed.emit('failed');
  await assert.rejects(failedWait, /state failed/);
  assert.equal(failed.subscription.unsubscribed, true);

  const timedOut = createObservable();
  await assert.rejects(waitForObservableState(timedOut.observable, { ...options, timeoutMs: 5 }), /state timeout/);
  assert.equal(timedOut.subscription.unsubscribed, true);
});

test('observable that emits synchronously is unsubscribed without leaving a timeout alive', async () => {
  let unsubscribed = false;
  const observable = {
    subscribe(next) {
      next('ready');
      return { unsubscribe: () => { unsubscribed = true; } };
    },
  };
  await waitForObservableState(observable, {
    isReady: (state) => state === 'ready', isFailure: () => false,
    timeoutMs: 5000, timeoutMessage: 'timeout', failureMessage: () => 'failed',
  });
  assert.equal(unsubscribed, true);
});
