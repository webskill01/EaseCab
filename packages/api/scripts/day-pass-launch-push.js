'use strict';

/**
 * One-off launch push (Phase 35.11): tells every non-member device about the ₹49 24 hours pass.
 * Members and live pass holders are skipped. Dry run by default (counts only).
 *
 * Usage (from packages/api, on the VPS):
 *   node --env-file=.env scripts/day-pass-launch-push.js          # count only
 *   node --env-file=.env scripts/day-pass-launch-push.js --send   # send
 */
const { PrismaClient } = require('@prisma/client');
const { hasAppAccess } = require('@easecab/shared');
const { createPushSender } = require('../src/lib/fcm');

const PUSH = Object.freeze({
  type: 'day_pass_launch',
  source: 'day_pass_launch',
  title: '🚖 Naya: ₹49 mein 24 hours pass',
  body: '24 ghante saari rides contact karo, border tax filing bhi free.',
  url: '/membership',
  action: 'Get pass',
});

async function main() {
  const send = process.argv.includes('--send');
  const now = new Date();
  const prisma = new PrismaClient();
  try {
    // Access is checked in JS with the app's own rule (a SQL NOT over a null day_pass_until drops every row).
    const all = await prisma.pushSubscription.findMany({
      where: { user: { isDeleted: false } },
      select: { userId: true, deviceToken: true, user: { select: { subscription: { select: { status: true, expiresAt: true, dayPassUntil: true } } } } },
    });
    const rows = all.filter((r) => !hasAppAccess(r.user.subscription, now));
    const users = new Set(rows.map((r) => r.userId)).size;
    console.log(`non-member devices: ${rows.length} (${users} users)`);
    if (!send) return console.log('dry run — add --send to send');

    const sender = createPushSender({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY,
    });
    const { successCount, staleTokens } = await sender.sendToTokens({ tokens: rows.map((r) => r.deviceToken), data: PUSH });
    // ponytail: dead tokens are only counted; the next ride push prunes them
    console.log(`sent: ${successCount}, dead tokens: ${staleTokens.length}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
