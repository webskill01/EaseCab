'use strict';

/**
 * Generates Disha's tour clips (Phase 40.3) with Sarvam Bulbul v3, voice Ishita, into
 * apps/web/public/helper/hinglish/<screen>-<id>.mp3 — one Hinglish voice for every UI
 * language. Spoken text is kept here, not in the locale files: Hindi words in Devanagari
 * (Roman Hinglish mispronounces), English words in Latin. Keep in step with helper.json.
 *
 * Run from packages/api:  node --env-file=.env scripts/helper-voices.js [id ...] [--force]
 * Existing files are skipped unless --force (each call costs Sarvam credits).
 */
const fs = require('node:fs');
const path = require('node:path');

const API = 'https://api.sarvam.ai/text-to-speech';
const OUT = path.join(__dirname, '../../../apps/web/public/helper');
const VOICE = Object.freeze({ speaker: 'ishita', model: 'bulbul:v3', pace: 1, speech_sample_rate: 24000, output_audio_codec: 'mp3' });

// English words stay in Latin script: Bulbul reads them as English ("card", not "kaard").
const LINES = Object.freeze({
  hinglish: {
    lang: 'hi-IN',
    feed: {
      hello: 'नमस्ते! मैं दिशा हूँ, EaseCab से। चलिए एक मिनट में app समझ लेते हैं।',
      filter: 'यहाँ अपना शहर चुनो। फिर सिर्फ़ उसी शहर की rides दिखेंगी।',
      alerts: 'घंटी दबाओ और alerts on करो। नई ride आते ही phone बजेगा।',
      groups: 'यह Group Mode है। इसमें rides, बिल्कुल WhatsApp groups की तरह, अलग-अलग शहर के groups में दिखती हैं।',
      seva: 'ये सेवा है। Border tax, petrol pump check, challan और गाड़ी के papers, सब एक जगह।',
      tabs: 'Live Rides में WhatsApp groups से आने वाली ताज़ा rides हैं। Driver Duties में drivers की ख़ुद post की हुई duties।',
      card: 'हर ride पे pickup, drop, time, गाड़ी और ride की details लिखी होती हैं।',
      forwarded: 'ये उस WhatsApp group का नाम है जहाँ ये duty post हुई थी। Call करते वक़्त बता दीजिए कि duty इसी group में देखी, इससे सामने वाले को तुरंत समझ आ जाता है।',
      contact: 'Ride पसंद आए तो यहाँ दबाओ। सीधा WhatsApp या call करके बात करो।',
      post: 'अपनी duty post करनी है? ये plus button दबाओ। Post करना बिल्कुल free है।',
      disha: 'कभी भी मदद चाहिए या कुछ समझना हो, तो यहाँ दबाइए, मैं फिर से समझा दूँगी।',
    },
  },
});

async function speak(text, lang) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'api-subscription-key': process.env.SARVAM_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ ...VOICE, text, target_language_code: lang }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Sarvam ${res.status}: ${JSON.stringify(body.error || body)}`);
  return Buffer.from(body.audios.join(''), 'base64');
}

async function main() {
  if (!process.env.SARVAM_API_KEY) throw new Error('SARVAM_API_KEY missing (run with --env-file=.env)');
  const force = process.argv.includes('--force');
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  let chars = 0;
  for (const [voice, { lang, ...screens }] of Object.entries(LINES)) {
    fs.mkdirSync(path.join(OUT, voice), { recursive: true });
    for (const [screen, lines] of Object.entries(screens)) {
      for (const [id, text] of Object.entries(lines)) {
        const file = path.join(OUT, voice, `${screen}-${id}.mp3`);
        if ((only.length && !only.includes(id)) || (!force && fs.existsSync(file))) continue;
        fs.writeFileSync(file, await speak(text, lang));
        chars += text.length;
        console.log('wrote', path.relative(OUT, file));
      }
    }
  }
  console.log(`done, ${chars} chars billed`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
