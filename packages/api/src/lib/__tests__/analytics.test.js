'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createAnalytics } = require('../analytics');

const tick = () => new Promise((r) => setImmediate(r));

test('no key → no-op, never calls fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: true }));
  createAnalytics({}).capture('u1', 'payment_completed', { amount_inr: 149 });
  await tick();
  assert.strictEqual(fetch.mock.callCount(), 0);
});

test('posts the event to the EU capture endpoint with the user id as distinct_id', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: true }));
  createAnalytics({ key: 'phc_test' }).capture('u1', 'payment_completed', { amount_inr: 149 });
  await tick();
  assert.strictEqual(fetch.mock.callCount(), 1);
  const [url, init] = fetch.mock.calls[0].arguments;
  assert.strictEqual(url, 'https://eu.i.posthog.com/i/v0/e/');
  assert.deepStrictEqual(JSON.parse(init.body), {
    api_key: 'phc_test', event: 'payment_completed', distinct_id: 'u1', properties: { amount_inr: 149, source: 'api' },
  });
});

test('a network failure is logged, never thrown', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('ECONNRESET'); });
  const warns = [];
  assert.doesNotThrow(() => createAnalytics({ key: 'phc_test', logger: { warn: (o) => warns.push(o) } }).capture('u1', 'x'));
  await tick();
  assert.strictEqual(warns.length, 1);
});
