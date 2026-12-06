'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { grab } = require('../echallan');

test('grab uses the canvas, falls back to a screenshot on a tainted canvas', async () => {
  const ok = { evaluate: async () => 'Y2FudmFz', screenshot: async () => { throw new Error('not used'); } };
  assert.strictEqual(await grab(ok), 'Y2FudmFz');
  const tainted = {
    evaluate: async () => { throw new Error("SecurityError: Failed to execute 'toDataURL': Tainted canvases may not be exported."); },
    screenshot: async (o) => { assert.deepStrictEqual(o, { type: 'jpeg', quality: 75 }); return Buffer.from('shot'); },
  };
  assert.strictEqual(await grab(tainted), Buffer.from('shot').toString('base64'));
  await assert.rejects(grab({ evaluate: async () => { throw new Error('detached'); } }), /detached/);
});
