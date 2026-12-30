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
  // so 𝗯𝗼𝗹𝗱 unicode names match too. Checked 2026-12-30 against
  // all 3,230 live names: no taxi group hit. New/later links get avoided; a group joined later with
  // such a name starts switched off (groupStore); groups already on stay. Left out on purpose:
  // job (driver job groups), school, diamond.
  SPAM_NAME_RE: new RegExp([
    'invest', 'trading', '\\btrade\\b', 'bitcoin', 'crypto', 'forex', 'binary', 'stock\\s*market',
    'nifty', 'assignment', 'academic', 'marketing', 'development', 'tatkal', '\\bsmm\\b',
    'kennel', 'share\\s*market', 'a{1,2}yurved', 'आयुर्वेद', '\\bevents?\\b', '\\bevent\'?s\\b',
    'इवेंट', 'krishna\\s*consciousness', 'bhagavad', 'bhagwad', '\\biskcon\\b', 'astrolog',
    'horoscope', 'ज्योतिष', 'राशिभविष्य', 'राशिफल', 'real\\s*estate', '\\bpropert(y|ies)\\b',
    'प्रॉपर्टी', '\\bgirls?\\b', 'social\\s*media', 'followers', '\\bboosters?\\b', 'advertis',
    'jaherat', 'જાહેરાત', 'जाहिरात', '\\bdecor\\b', 'engineering', 'पशु\\s*आहार', 'horse\\W*riding',
    'buyers?\\s*(and|&)?\\s*sellers?', 'shopping', 'business\\s*(group|grup|online)', 'entrepreneur',
    'international\\s*business', 'grow\\s*your\\s*business', 'growth\\s*partner', 'digital\\s*(india|world)',
    'financial', 'manpower', 'wedding\\s*collection', 'sell\\s*anything', 'લે-?\\s*વેચ', 'auto\\s*deals?\\b',
    'ऑटो\\s*डील', '\\bnews\\b', 'न्यूज', '\\botp\\b', 'lottery', 'लॉटरी', 'double\\s*money', 'netflix',
    '\\bcollege\\b', 'कॉलेज', 'universit', '\\bstudents?\\b', 'classmates?', '\\bb\\.?des\\b',
  ].join('|'), 'i'),
  PAGE_SIZE: 50,
  MAX_PAGE_SIZE: 200,
});

/**
 * Auto-join (2026-12-17): each number switched on joins NEW links, northern names first, then biggest, ~2 an
 * hour over 14 daytime hours, with its own count and cooldown. ~100 joins in one sitting earned a 2-3 day WhatsApp cooldown by hand.
 */
const WA_INVITE_JOIN = Object.freeze({
  TICK_MS: 60 * 1000,
  START_HOUR_IST: 8,
  END_HOUR_IST: 22,
  GAP_MIN_MS: 22 * 60 * 1000,
  GAP_MAX_MS: 38 * 60 * 1000,
  DAILY_MAX: 28,
  // Each joining day is followed by 1-3 random full days off. Joining 28 every day got two numbers
  // rate-limited (429) on 2026-12-22, after ~90 and ~115 tries in 4-5 days.
  REST_DAYS_MIN: 1,
  REST_DAYS_MAX: 3,
  START_JITTER_MS: 3 * 60 * 60 * 1000, // first join of a day: 08:00-11:00, so numbers don't start together
  // Backup joining (and asking for links) is built but on hold: the user says when (2026-12-18).
  BACKUPS_ON: false,
  MAX_GROUPS: 700, // a number stops joining here, so the groups stay split between the spares
  // A number that is switched off asks WhatsApp for links of groups it is in (a read, mostly refused to non-admins).
  ASK_GAP_MIN_MS: 25 * 60 * 1000,
  ASK_GAP_MAX_MS: 40 * 60 * 1000,
  LOCKED_RETRY_MS: 3 * 24 * 60 * 60 * 1000, // backup group closed to link joins for now (436)
  COOLDOWN_MS: 3 * 24 * 60 * 60 * 1000,
  MAX_FAILS: 3, // refusals in a row that count as a cooldown
  RATE_LIMIT_CODE: 429,
  ALREADY_IN_CODE: 409,
  ALREADY_ASKED_CODE: 304, // "already-exists" (seen live 2026-12-18): taken as our join request still waiting
});
/** Per-session hash: on ('1'/'0', admin writes) + nextAt, nextDayAt, nextAskAt, day, count, fails, pausedUntil (bot writes). @param {string} slot */
const botInviteJoinKey = (slot) => redisKey('bot', 'invite_join', slot);

/** Backup joins, one hash: group jid / invite code / ask:<slot>:<jid> -> 0 (never again) or epoch ms to retry at. */
const botInviteTriedKey = () => redisKey('bot', 'invite_tried');

// Places in a group's name. North = where our rides are (Punjab, Haryana, Delhi NCR, hills).
// Rajasthan and UP are in neither list on purpose: near enough to join after the north.
const NORTH_RE = /punjab|panjab|\b(?:pb|hr)\s?\d{2}\b|\bpb\b|haryana|(?<!\d\s?)\bhr\b|delhi|\bncr\b|chandigarh|\bchd\b|mohali|panchkula|zirr?a?kpur|zirkapur|kangra|dharamsh?ala|sirsa|tri\s?city|ludhiana|amritsar|jalandhar|patiala|bathinda|pathankot|ambala|karnal|kurukshetra|panipat|gurgaon|gurugram|noida|faridabad|ghaziabad|himachal|shimla|manali|\bhp\b|jammu|kashmir|srinagar|katra\b|uttarakhand|dehradun|haridwar|rishikesh|hisar|rohtak|sonipat|north(?!\s*-?\s*east)|पंजाब|दिल्ली|हरियाणा|चंडीगढ़|हिमाचल|ਪੰਜਾਬ|ਚੰਡੀਗੜ੍ਹ/i;
const OUTSIDE_RE = /mumbai|\bpune\b|pimpri|mahara(?:sh|s)h?tra|chinchwad|\bpcmc\b|bombay|nashik|nagpur|thane\b|\bgoa\b|gujr?a?rat|ahmedabad|\bsurat\b|\bvapi\b|vadodara|baroda|rajkot|bangalore|bengaluru|karnataka|mysore|mysuru|chennai|tamil|\btn\b|coimbatore|madurai|kerala|kochi|cochin|hyderabad|telangana|andhra|vizag|vijayawada|tirupati|kolkata|bengal|siliguri|bihar|patna|muzaffarpur|siwan\b|andaman|jharkhand|ranchi|odisha|orissa|bhubaneswar|assam|guwahati|north\s*-?\s*east|indore|bhopal|ujjain|madhya|\bm\.?p\b|raipur|\bcg\b|chh?attisgarh|\bsouth\b|shirdi|पुणे|नाशिक|ट्रॅव्हल|पिंपरी|मुंबई|महाराष्ट्र|गुजरात|बिहार|दरभंगा|पटना|रायपुर|इंदौर|भोपाल/i;

/** Auto-join order by the group's name: 0 = northern, 1 = all-India / unclear, 2 = clearly elsewhere (kept, not joined). @param {?string} name */
function inviteRegion(name) {
  const s = String(name || '').normalize('NFKC').replace(/_/g, ' ');
  if (NORTH_RE.test(s)) return 0;
  return OUTSIDE_RE.test(s) ? 2 : 1;
}

/**
 * Groups our other numbers are in that no spare is in. One spare per group is enough, which
 * keeps the groups divided between the spares.
 * @param {Map<string, Set<string>>} members - slot -> group jids
 * @param {string[]} spares - slots that do the backup joining
 * @returns {Map<string, number>} jid -> how many of our numbers are in it
 */
function backupNeeds(members, spares) {
  const needs = new Map();
  for (const jid of [...members.values()].flatMap((jids) => [...jids])) needs.set(jid, (needs.get(jid) || 0) + 1);
  for (const slot of spares) for (const jid of members.get(slot)) needs.delete(jid);
  return needs;
}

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

module.exports = { WA_INVITE_STATUS, WA_INVITES, WA_INVITE_JOIN, botInviteJoinKey, botInviteTriedKey, inviteRegion, backupNeeds, extractInviteCodes, isSpamGroupName };
