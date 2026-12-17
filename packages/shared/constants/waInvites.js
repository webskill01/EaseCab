'use strict';

const { redisKey } = require('./redis');

/**
 * WhatsApp group-link catcher (Phase 29). easecab-bot pulls chat.whatsapp.com invite
 * links out of every group message on every session; one row per invite code, however
 * many times or places it is spammed. The admin Group Links page joins or avoids them.
 */
const WA_INVITE_STATUS = Object.freeze({
  NEW: 'new',
  REQUESTED: 'requested', // admin tapped Join (request sent); the bot flips it to joined once in
  LATER: 'later', // admin parked it to keep New fresh
  JOINED: 'joined', // a bot session is in the group (set by the bot)
  AVOIDED: 'avoided', // admin said no; never shown as new again
  INVALID: 'invalid', // WhatsApp says the link is revoked / gone
});

const WA_INVITES = Object.freeze({
  // Invite codes are 20-24 base62 chars; anything else after chat.whatsapp.com
  // (instagram links pasted next to it, channel links) never matches.
  CODE_RE: /chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{20,24})(?![0-9A-Za-z])/g,
  URL_PREFIX: 'https://chat.whatsapp.com/',
  // Same code seen again within this window (other session, same spam burst) → no DB write.
  RESEEN_WINDOW_MS: 60 * 60 * 1000,
  SEEN_CACHE_MAX: 5000,
  // Group-preview lookups (name, size, group id) go one at a time, this far apart, per bot.
  RESOLVE_GAP_MS: 20 * 1000,
  RESOLVE_QUEUE_MAX: 200,
  // Dead-link sweep: re-preview open links (new / requested / later) not looked at for a day.
  RECHECK_AFTER_MS: 24 * 60 * 60 * 1000,
  RECHECK_EVERY_MS: 30 * 60 * 1000,
  RECHECK_BATCH: 10,
  // Group names the bot avoids by itself (trading / investment / promo spam). Matched on NFKC
  // so 𝗯𝗼𝗹𝗱 unicode names match too. Checked 2026-12-04: hits no joined/requested/later group.
  SPAM_NAME_RE: /invest|trading|\btrade\b|bitcoin|crypto|forex|binary|stock\s*market|nifty|assignment|academic|marketing|development|tatkal|\bsmm\b|kennel/i,
  PAGE_SIZE: 50,
  MAX_PAGE_SIZE: 200,
});

/**
 * Auto-join (2026-12-17): each number switched on joins NEW links, biggest group first, ~2 an
 * hour over 14 daytime hours, with its own count and cooldown. ~100 joins in one sitting earned a 2-3 day WhatsApp cooldown by hand.
 */
const WA_INVITE_JOIN = Object.freeze({
  TICK_MS: 60 * 1000,
  START_HOUR_IST: 8,
  END_HOUR_IST: 22,
  GAP_MIN_MS: 22 * 60 * 1000,
  GAP_MAX_MS: 38 * 60 * 1000,
  DAILY_MAX: 28,
  COOLDOWN_MS: 3 * 24 * 60 * 60 * 1000,
  MAX_FAILS: 3, // refusals in a row that count as a cooldown
  RATE_LIMIT_CODE: 429,
  ALREADY_IN_CODE: 409,
});
/** Per-session hash: on ('1'/'0', admin writes) + nextAt, day, count, fails, pausedUntil (bot writes). @param {string} slot */
const botInviteJoinKey = (slot) => redisKey('bot', 'invite_join', slot);

/** Every distinct invite code in a message, in order. @param {string} text @returns {string[]} */
function extractInviteCodes(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(WA_INVITES.CODE_RE)) out.add(m[1]);
  return [...out];
}

/** Trading / investment / promo group name → the bot avoids it. @param {?string} name */
function isSpamGroupName(name) {
  return Boolean(name) && WA_INVITES.SPAM_NAME_RE.test(name.normalize('NFKC'));
}

module.exports = { WA_INVITE_STATUS, WA_INVITES, WA_INVITE_JOIN, botInviteJoinKey, extractInviteCodes, isSpamGroupName };
