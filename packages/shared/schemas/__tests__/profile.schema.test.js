'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { profileUpdateSchema, imageAttachSchema } = require('../profile.schema');

test('profileUpdateSchema accepts a full valid body (dpKey optional)', () => {
  const ok = profileUpdateSchema.safeParse({
    name: 'Gurpreet', bio: 'Punjab driver', baseCity: 'Ludhiana',
    vehicleType: 'Innova', languagesSpoken: ['pa', 'hi'],
  });
  assert.strictEqual(ok.success, true);
});

test('profileUpdateSchema rejects unknown vehicleType, allows empty languages', () => {
  assert.strictEqual(profileUpdateSchema.safeParse({
    name: 'A', bio: 'x', baseCity: 'Ludhiana', vehicleType: 'Spaceship', languagesSpoken: ['pa'],
  }).success, false);
  assert.strictEqual(profileUpdateSchema.safeParse({
    name: 'Gurpreet', bio: 'x', baseCity: 'Ludhiana', vehicleType: 'Innova', languagesSpoken: [],
  }).success, true);
});

test('profileUpdateSchema: bio may be empty or left out', () => {
  const body = { name: 'Gurpreet', baseCity: 'Ludhiana', vehicleType: 'Innova' };
  assert.strictEqual(profileUpdateSchema.parse(body).bio, '');
  assert.strictEqual(profileUpdateSchema.safeParse({ ...body, bio: ' ' }).success, true);
});

test('imageAttachSchema requires a known purpose + key', () => {
  assert.strictEqual(imageAttachSchema.safeParse({ purpose: 'dp', key: 'dp/u/x.jpg' }).success, true);
  assert.strictEqual(imageAttachSchema.safeParse({ purpose: 'avatar', key: 'k' }).success, false);
  assert.strictEqual(imageAttachSchema.safeParse({ purpose: 'dp', key: '' }).success, false);
});
