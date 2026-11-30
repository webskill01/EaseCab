'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { parseList, parseDetails, isNoChallan } = require('../echallanParse');
const fx = (n) => require(`./fixtures/echallan/${n}.json`);

test('list: columns found by header text, amount → rupees, date → ISO', () => {
  const out = parseList({
    headers: ['Sr. No.', 'Challan No', 'Challan Date', 'State', 'Amount', 'Status', 'Action'],
    rows: [['1', 'PB123', '28-11-2026 10:15:00', 'Punjab', 'Rs. 1,500', 'Pending', 'VIEW']],
  });
  assert.deepStrictEqual(out, [{ challanNo: 'PB123', issuedOn: '2026-11-28', state: 'Punjab', amount: 1500, status: 'Pending' }]);
});

test('list: layout change throws (never guesses)', () => {
  assert.throws(() => parseList({ headers: ['A', 'B'], rows: [['1', '2']] }), /layout/);
});

test('details: offences joined, whitespace squeezed, sized', () => {
  const d = parseDetails({ location: ' Bhota, Hamirpur ', offences: [{ section: '183(1)(i)', text: 'Over  speed' }, { section: '194B', text: 'No belt' }] });
  assert.deepStrictEqual(d, { offence: 'Over speed; No belt', section: '183(1)(i), 194B', location: 'Bhota, Hamirpur' });
  assert.deepStrictEqual(parseDetails(null), { offence: null, section: null, location: null });
});

test('no-challan popup text', () => {
  assert.strictEqual(isNoChallan(fx('none').swal), true); // real popup, captured 2026-11-30
  assert.strictEqual(isNoChallan('Entered registration date does not match with the RC date of registration.'), false);
  assert.strictEqual(isNoChallan('Invalid captcha!'), false);
});

test('real fixtures parse, no name in output', () => {
  const rows = parseList(fx('list'));
  assert.ok(rows.length > 0 && rows.every((r) => r.challanNo && r.status));
  assert.deepStrictEqual(rows[0], { challanNo: 'HP0000000000000000001', issuedOn: '2024-04-28', state: 'HP', amount: 1500, status: 'Pending' });
  const d = parseDetails(fx('details'));
  assert.strictEqual(d.section, '183(1)(i)');
  assert.strictEqual(d.location, 'Bhota, Hamirpur');
  assert.doesNotMatch(JSON.stringify({ rows, d }), /owner/i);
});
