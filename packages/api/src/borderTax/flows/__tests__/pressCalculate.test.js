'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { pressCalculate } = require('../checkpostv4');

/** Page whose Calculate answers on the given press (0 = never). */
function fakePage(answersOn) {
  let presses = 0;
  const press = async () => { presses += 1; };
  return {
    presses: () => presses,
    locator: () => ({ first: () => ({ click: press, dispatchEvent: press }) }),
    waitForFunction: async () => { if (!answersOn || presses < answersOn) throw new Error('Timeout'); },
  };
}
const run = async (answersOn) => { const p = fakePage(answersOn); await pressCalculate(p, {}); return p.presses(); };

test('Calculate is pressed once when the portal answers, once more when it hangs, never a third time', async () => {
  assert.strictEqual(await run(1), 1);
  assert.strictEqual(await run(2), 2);
  assert.strictEqual(await run(0), 2); // still nothing: taxStep's readTaxPaise fails the filing as before
});
