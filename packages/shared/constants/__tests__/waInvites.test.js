'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { extractInviteCodes, isSpamGroupName } = require('../waInvites');

test('extractInviteCodes: dedups codes, ignores non-group links and empty input', () => {
  const a = 'Fa8xYz1234567890ABCDEf';
  const text = `join https://chat.whatsapp.com/${a} again chat.whatsapp.com/invite/${a}
    insta https://instagram.com/x chat.whatsapp.com/channel/0029VaXyz short chat.whatsapp.com/abc`;
  assert.deepEqual(extractInviteCodes(text), [a]);
  assert.deepEqual(extractInviteCodes(undefined), []);
});

test('backupNeeds: groups no spare is in, with how many numbers hold them', () => {
  const { backupNeeds } = require('../waInvites');
  const members = new Map([
    ['main', new Set(['one', 'two', 'safe'])], ['main2', new Set(['two'])],
    ['s1', new Set(['safe', 'lone', 'both'])], ['s2', new Set(['both'])],
  ]);
  assert.deepStrictEqual([...backupNeeds(members, ['s1', 's2'])], [['one', 1], ['two', 2]]);
});

test('inviteRegion: northern names first, unclear next, clearly elsewhere last', () => {
  const { inviteRegion } = require('../waInvites');
  for (const n of ['PB Taxi Rides', 'DELHI_NCR_CABS', '𝗣𝘂𝗻𝗷𝗮𝗯 taxi', 'HR55 drivers', 'Mumbai to Delhi', 'South Delhi cabs', 'North India taxi', 'Sameer travels zirkapur', 'Kangra brother']) assert.equal(inviteRegion(n), 0, n);
  for (const n of ['All India Taxi', 'Taxi 24 HR service', 'Jaipur cabs', 'Bains travel', 'Madan Mohan Tours', '', null]) assert.equal(inviteRegion(n), 1, String(n));
  for (const n of ['VAPI SARTHI TAXI GROUP', 'Gujrat taxi cab', 'Gujarat cabs', 'M.P.Travels', 'टूर्स पुणे', 'North East taxi', 'South India cabs', 'Maharastra duty']) assert.equal(inviteRegion(n), 2, n);
});

test('isSpamGroupName avoids non-taxi groups, keeps taxi ones', () => {
  for (const n of ["ALL INDIA EVENT'S", 'Global Krishna Consciousness And Bhagavad Gita Community', 'ONLINE SHARE MARKET', 'Shifa ayurvedic dava khana', '🎯दैनंदिन राशिभविष्य🎯', 'Ahmedabad Free advertisement group',
    "Women's online shopping", 'Nandi auto deal ujjain 2', 'Pune Prime News ~ 25', 'Strong OTP Hub', 'PAYTM DOUBLE MONEY Return', '🇬🇧 UK Students', 'GP1/B.Des/B.sc sem2', '🛒 ગુજરાતી ઓનલાઈન લે-વેચ ગ્રુપ']) {
    assert.equal(isSpamGroupName(n), true, n);
  }
  for (const n of ['Punjab Taxi Group', 'Royal wheels', 'Mahadev motor', 'Dharmashala group', 'Driver Job Group Delhi /Chandigarh', 'Chennai B2B', null]) {
    assert.equal(isSpamGroupName(n), false, String(n));
  }
});
