'use strict';

const { TREASURY, treasuryUp } = require('./flows/treasury');
const { checkpostUp } = require('./flows/bundleCache');
const { BORDER_TAX } = require('@easecab/shared');

// readings in a row before a change is believed: DOWN slower (3 × 3 min) so a flaky site doesn't alert twice
const CONFIRM = Object.freeze({ down: 3, up: 2 });
const CHECKPOST = BORDER_TAX.PORTAL_KEY; // pseudo-state: the checkpostv4 portal every state files through

/**
 * Watches each state's treasury/bank host (TREASURY[*].ping) plus the checkpost portal itself, and alerts once
 * when one goes down and once when it comes back. The last alerted state lives in Redis (load/save), so worker
 * restarts (every deploy) don't repeat a DOWN alert — that spammed Telegram on 2026-11-14.
 * @param {{ alert: (m: string) => void, load: () => Promise<Record<string, boolean>>, save: (st: string, up: boolean) => Promise<unknown>,
 *   check?: (host: string) => Promise<boolean>, portal?: () => Promise<boolean> }} deps
 * @returns {() => Promise<void>} one check round
 */
function createTreasuryWatch({ alert, load, save, onUp = async () => {}, check = treasuryUp, portal = checkpostUp }) {
  const watched = [
    ...Object.entries(TREASURY).filter(([, cfg]) => cfg.ping).map(([st, cfg]) => ({
      st, read: () => check(cfg.ping),
      up: `${st} payment site ${cfg.ping} is back UP — ${st} filings open again, drivers who tried are pushed. Re-run any failed lock clears.`,
      down: `${st} payment site ${cfg.ping} is DOWN — new ${st} filings are refused with a "site down" note until it's back.`,
    })),
    { st: CHECKPOST, read: portal,
      up: 'Checkpost portal (checkpostv4 + Vahan payment page eTransPgi) is back UP — border tax filings work again, drivers who tried are pushed.',
      down: 'Checkpost portal is DOWN (checkpostv4 not loading, or Vahan payment page eTransPgi answers 5xx) — new filings in every state are refused with a "site down" note.' },
  ];
  let state = null; // key → { up: boolean, streak: number }; unknown = assumed up
  return async function tick() {
    state ??= Object.fromEntries(Object.entries(await load()).map(([st, up]) => [st, { up, streak: 0 }]));
    const readings = await Promise.all(watched.map((w) => w.read()));
    for (const [i, w] of watched.entries()) {
      const s = (state[w.st] ??= { up: true, streak: 0 });
      const up = readings[i];
      if (up === s.up) {
        s.streak = 0;
        if (up) await onUp(w.st); // a drop too short to be marked DOWN still left drivers waiting (PB01G2453, HP 16 Dec)
        continue;
      }
      s.streak += 1;
      if (s.streak < CONFIRM[up ? 'up' : 'down']) continue;
      Object.assign(s, { up, streak: 0 });
      await save(w.st, up);
      alert(up ? w.up : w.down);
      if (up) await onUp(w.st);
    }
  };
}

module.exports = { createTreasuryWatch };
