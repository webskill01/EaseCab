'use strict';

/**
 * Push notification bounds + copy (Step 15). `notificationCities` (a City-UUID
 * opt-in list on the user) is the targeting key; PUSH_SOURCE discriminates which
 * per-source toggle a new-ride event honours (notifyBotRides / notifyPostedRides).
 *
 * Copy is Hinglish (widest reach for our driver base); per-user locale push is
 * deferred. Driver-to-driver app: copy never says "customer" or "khali". Each new ride picks one
 * variant at random so alerts don't read the same every time. Titles are emoji + route
 * only ("Patiala → Delhi"); {from}/{to}/{route} are
 * filled from the ride's cities, and NO_ROUTE is used when the pickup name is missing.
 * The client routes on `data.type` + `data.rideId`.
 */
const PUSH = Object.freeze({
  NOTIFICATION_CITIES_MAX: 25, // cap a user's opt-in city list
  TOKENS_PER_MULTICAST: 500, // FCM sendEachForMulticast hard cap — chunk above this
  DEVICE_TOKEN_MAX: 4096, // FCM tokens are ~150+ chars; bound generously
  TYPE: 'new_ride', // data.type for client deep-link routing
  CLICK_PATH: '/feed', // where a notification tap opens the app
  NOTIFICATION: Object.freeze({
    bot: Object.freeze([
      { title: '🚕 {route}', body: 'Nayi duty — pehle call karne wale driver ko milti hai, abhi dekho' },
      { title: '🔥 {route}', body: 'Abhi abhi aayi hai. Jaldi call karo, duty haath se na jaaye' },
      { title: '📍 {route}', body: 'Driver bhai ko gaadi chahiye, tap karke dekho' },
      { title: '⚡ {route}', body: 'Late mat karo, fresh duties minto mein book ho jaati hain' },
      { title: '💰 {route}', body: 'Nayi duty available hai — abhi kholo aur seedha baat karo' },
      { title: '🛣️ {route}', body: 'Bilkul fresh hai. Sabse pehle tum call karo' },
      { title: '🚖 {route}', body: 'Detail dekho, driver se turant baat karo' },
    ].map(Object.freeze)),
    posted: Object.freeze([
      { title: '✅ {route}', body: 'Verified driver ne abhi post ki — tap karke dekho' },
      { title: '🛡️ {route}', body: 'Verified driver ki duty, seedha baat karo' },
      { title: '🏅 {route}', body: 'Verified duty — pehle aao, pehle pao' },
      { title: '⭐ {route}', body: 'Verified driver ki fresh post — abhi dekho' },
    ].map(Object.freeze)),
  }),
  NO_ROUTE: Object.freeze({
    bot: Object.freeze({ title: '🚕 Nayi duty available!', body: 'Abhi dekho aur driver se turant baat karo' }),
    posted: Object.freeze({ title: '✅ Verified duty mili!', body: 'Verified driver ne abhi post ki — tap karke dekho' }),
  }),
});

/** Which feed a push originates from — drives both the toggle and the copy. */
const PUSH_SOURCE = Object.freeze({ BOT: 'bot', POSTED: 'posted' });

/**
 * Renewal reminder push (Phase 21.3). One push per paid period, sent in IST daytime only,
 * at the first sweep inside LEAD_HOURS of expiry — so every expiry gets ~1 day's notice
 * without a 3am alert. A renewal stacks expiresAt forward, which drops the user out of
 * the window AND changes the dedupe key, so renewed users are skipped automatically.
 */
const RENEWAL_REMINDER = Object.freeze({
  SWEEP_INTERVAL_MS: 15 * 60 * 1000,
  LEAD_HOURS: 36,
  SEND_HOUR_START_IST: 9, // inclusive
  SEND_HOUR_END_IST: 21, // exclusive
  DEDUPE_TTL_SEC: 3 * 24 * 60 * 60, // outlives LEAD_HOURS
  DEDUPE_KEY_PREFIX: 'easecab:push:renewal:',
  TYPE: 'renewal',
  SOURCE: 'renewal', // the service worker collapses by `ride-${source}`
  CLICK_PATH: '/membership',
  ACTION: 'Renew',
  TITLE: '⏰ Membership khatam hone wali hai',
  BODY: 'Aapki membership {date} ko khatam ho rahi hai. Renew karo aur rides contact karte raho.',
});

/** Border tax: an unlock found the driver's payment after the QR timed out → filing is PAID. */
const BORDER_TAX_PAID_PUSH = Object.freeze({
  TYPE: 'border_tax_paid',
  SOURCE: 'border_tax',
  CLICK_PATH: '/seva/border-tax',
  ACTION: 'Receipt',
  TITLE: '✅ Border tax ki payment mil gayi',
  BODY: '{vehicle} ka {state} border tax bhar gaya hai. Receipt download kar lo.',
});

/** Pending-payment lock on the govt portal cleared → the driver can file this vehicle again. */
const BORDER_TAX_FREE_PUSH = Object.freeze({
  TYPE: 'border_tax_free',
  SOURCE: 'border_tax',
  CLICK_PATH: '/seva/border-tax',
  ACTION: 'File now',
  TITLE: '🔓 Gaadi ab free hai',
  BODY: '{vehicle} ab {state} border tax ke liye free hai. Dobara file kar sakte ho.',
});

/** A down govt site is back → drivers it stopped (refused at Pay, or failed on it) can file. */
const BORDER_TAX_UP_PUSH = Object.freeze({
  TYPE: 'border_tax_up',
  SOURCE: 'border_tax',
  CLICK_PATH: '/seva/border-tax',
  ACTION: 'File now',
  TITLE: '✅ Sarkari site wapas chalu',
  BODY: '{site} ab chal rahi hai. Border tax ab file kar sakte ho.',
  PORTAL: 'Checkpost portal',
  STATE: '{state} ki payment site',
});

/** Filing needs the driver (QR ready / amount to OK / captcha) but the app isn't on it — back out or left the app. */
const BORDER_TAX_ACTION_PUSH = Object.freeze({
  TYPE: 'border_tax_action',
  SOURCE: 'border_tax',
  CLICK_PATH: '/seva/border-tax',
  ACTION: 'Open',
  TITLE: '⏳ Border tax: aapka wait ho raha hai',
  QR: '{vehicle} ka {state} border tax QR taiyaar hai. Jaldi pay karo, QR kuch minute mein band ho jayega.',
  FARE: '{vehicle} ka {state} border tax ₹{amount} aa gaya hai. App kholke OK karo, 2 minute mein band ho jayega.',
  CAPTCHA: '{vehicle} ke liye code daalna hai. App kholke code bharo.',
});

/**
 * "About 1 hour left" push for a ₹49 day pass (Phase 39). Rides the renewal sweep (15 min), so it
 * lands 45-60 min before the end. One per pass end time (a stacked pass gets its own).
 */
const DAY_PASS_REMINDER = Object.freeze({
  LEAD_MS: 60 * 60 * 1000,
  SEND_HOUR_START_IST: 7, // inclusive; a pass ending at night ends quietly
  SEND_HOUR_END_IST: 23, // exclusive
  DEDUPE_TTL_SEC: 2 * 24 * 60 * 60,
  DEDUPE_KEY_PREFIX: 'easecab:push:daypass:',
  TYPE: 'day_pass',
  SOURCE: 'day_pass',
  CLICK_PATH: '/membership',
  ACTION: 'Monthly lo',
  TITLE: '⏱ 24 hours pass: 1 ghanta baaki',
  BODY: 'Aapka pass {time} baje khatam hoga. ₹149/month lo aur poora mahina drivers ko call karo.',
});

module.exports = { PUSH, PUSH_SOURCE, RENEWAL_REMINDER, DAY_PASS_REMINDER, BORDER_TAX_ACTION_PUSH, BORDER_TAX_PAID_PUSH, BORDER_TAX_FREE_PUSH, BORDER_TAX_UP_PUSH };
