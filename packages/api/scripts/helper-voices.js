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
      seva: 'ये सेवा है। Border tax, petrol pump check, चालान और गाड़ी के papers, सब एक जगह।',
      tabs: 'Live Rides में WhatsApp groups से आने वाली ताज़ा rides हैं। Driver Duties में drivers की ख़ुद post की हुई duties।',
      pass: 'आपका चौबीस घंटे का pass चालू है। यहाँ दिखता है कितना time बाक़ी है।',
      bannerJoin: 'Rides देखना और post करना free है। Call और WhatsApp करने के लिए membership लो, या सिर्फ़ आज के लिए चौबीस घंटे का pass।',
      bannerExpired: 'आपकी membership ख़त्म हो गई है। यहाँ दबाके renew करो, या चौबीस घंटे का pass लो।',
      bannerEnding: 'आपकी membership जल्दी ख़त्म होने वाली है। अभी renew करो, बचे हुए दिन जुड़ जाएँगे।',
      bannerPass: 'Pass चालू है। पूरे महीने की membership लो, ज़्यादा सस्ती पड़ेगी।',
      card: 'हर ride पे pickup, drop, time, गाड़ी और ride की details लिखी होती हैं।',
      forwarded: 'ये उस WhatsApp group का नाम है जहाँ ये duty post हुई थी। Call करते वक़्त बता दीजिए कि duty इसी group में देखी, इससे सामने वाले को तुरंत समझ आ जाता है।',
      contact: 'Ride पसंद आए तो यहाँ दबाओ। सीधा WhatsApp या call करके बात करो।',
      post: 'अपनी duty post करनी है? ये plus button दबाओ। Post करना बिल्कुल free है।',
      disha: 'कभी भी मदद चाहिए या कुछ समझना हो, तो यहाँ दबाइए, मैं फिर से समझा दूँगी।',
    },
    duties: {
      poster: 'ये duty एक driver ने ख़ुद post की है। Photo, नाम, शहर और कितने साल का experience यहीं दिखता है।',
      profile: 'Driver के बारे में और जानना हो तो Profile देखो दबाओ।',
      contact: 'पसंद आए तो सीधा call या WhatsApp करो।',
    },
    contact: {
      warning: 'एक ज़रूरी बात। किसी को भी advance payment मत देना, चाहे कोई कुछ भी बोले। EaseCab सिर्फ़ duty की जानकारी देता है, पैसे के लेन-देन में शामिल नहीं होता।',
      buttons: 'अब यहाँ से सीधा call या WhatsApp करके बात करो।',
    },
    filter: {
      search: 'शहर का नाम लिखके ढूँढो।',
      all: 'यहाँ दबाके filter हटाओ, और सब शहरों की rides वापस देखो।',
      quick: 'My Location दबाओ तो आपका शहर अपने आप चुन लिया जाएगा। पिछले चुने हुए शहर भी यहीं मिलते हैं।',
      list: 'एक से ज़्यादा शहर चुन सकते हो। Feed में सिर्फ़ चुने हुए शहरों की rides दिखेंगी, और alerts भी सिर्फ़ उन्हीं शहरों के लिए बजेंगे।',
    },
    paygate: {
      join: 'Number देखने के लिए membership चाहिए। महीने की membership लो, या सिर्फ़ आज के लिए चौबीस घंटे का pass।',
      renew: 'आपकी membership ख़त्म हो गई है। Renew करो, या चौबीस घंटे का pass लो।',
    },
    poster: {
      top: 'ये उस driver की profile है। नाम, शहर, गाड़ी और experience यहाँ दिखता है।',
      about: 'Driver ने अपने बारे में जो लिखा है, वो यहाँ है।',
      report: 'कुछ ग़लत लगे, जैसे fake profile या spam, तो ये button दबाके report करो। हमारी team check करेगी।',
    },
    groups: {
      intro: 'यहाँ हर शहर का अपना group है, बिल्कुल WhatsApp जैसा। Group खोलो और उसकी live rides देखो।',
      all: 'All Mix Duty में सारे शहरों की rides एक साथ आती हैं।',
      duties: 'Driver Duties में drivers की ख़ुद post की हुई duties हैं।',
      chips: 'सब, Unread और Driver Duty से rides छाँटो।',
      add: 'अपने काम का group चाहिए? Group जोड़ो दबाओ, अपने मतलब का शहर चुनो, और group बनाओ।',
      edit: 'Edit दबाके group pin करो, उसके alerts on या off करो, या group हटाओ।',
      back: 'पुराने तरीक़े से rides देखनी हैं? ये Group Mode button off कर दो, rides पहले जैसी list में आ जाएँगी।',
    },
    thread: {
      message: 'Ride पे दबाके रखो। Call, text copy, WhatsApp पे भेजना और report, सब यहीं।',
      older: 'पिछले चौबीस घंटे की पुरानी rides देखनी हैं तो यहाँ दबाओ।',
    },
    seva: {
      intro: 'सेवा में गाड़ी और काम के सारे ज़रूरी काम एक जगह हैं।',
      bordertax: 'दूसरे state का tax अपने आप आसानी से भरो। सभी members के लिए खुला है, सिर्फ़ paid members के लिए कोई commission नहीं, बिल्कुल free।',
      wa: 'हमारे WhatsApp group से जुड़ो और वहाँ भी rides पाओ।',
      refer: 'दोस्त को refer करो और free महीना कमाओ।',
      fuel: 'पास के CNG और petrol pump ढूँढो, और देखो कहाँ gas मिल रही है।',
      papers: 'गाड़ी के सारे papers की expiry date एक जगह देखो।',
      challan: 'गाड़ी के pending चालान check करो।',
    },
    bordertax: {
      intro: 'यहाँ border tax ख़ुद online भरो और रसीद पाओ। सरकारी site के मुक़ाबले बहुत आसान।',
      vehicle: 'गाड़ी number और seats डालो।',
      state: 'किस state में जा रहे हो और कौनसे border से, वो चुनो।',
      history: 'पुरानी भरी गई सारी filings और रसीद History में मिलेंगी।',
    },
    bordertaxform: {
      last: 'इस गाड़ी का पिछला tax इस state में कब तक था, वो यहाँ दिखता है।',
      period: 'दिन का tax चाहिए या महीने का, यहाँ चुनो।',
      dates: 'किस दिन से और कितने दिन का tax चाहिए, वो डालो।',
      declare: 'Details सही हैं, ये tick करके पक्का करो।',
      fee: 'लगभग कितना tax बनेगा, वो यहाँ पहले ही दिख जाता है।',
      pay: 'सरकारी portal पे request जाने के बाद एक QR दिखाया जाएगा। किसी भी UPI app से scan करके pay करो, रसीद यहीं मिल जाएगी।',
    },
    btdistance: {
      distance: 'हरियाणा में कितने kilometre चलोगे, वो यहाँ डालो। Tax इसी दूरी से बनता है।',
    },
    fuel: {
      mode: 'पास के pump, किसी शहर के pump, या रास्ते के pump, यहाँ से चुनो।',
      type: 'कौनसा fuel चाहिए, वो चुनो।',
      locate: 'ये feature phone की location on होने पे ही चलता है। यहाँ दबाओ और location allow करो, तभी पास के pump दिखेंगे।',
      list: 'Pump पे दबाओ। रास्ता देखो, और बताओ CNG मिली या नहीं, ताकि बाक़ी drivers की मदद हो।',
      add: 'कोई pump list में नहीं है? यहाँ दबाके map पे जोड़ो।',
    },
    papers: {
      card: 'हर गाड़ी पे दिखता है कौनसा paper ख़त्म है और कितने दिन बाक़ी हैं।',
      others: 'चालान में डाली गाड़ियाँ यहाँ दिखती हैं। Tap करके जोड़ो।',
      add: 'नई गाड़ी जोड़नी है? यहाँ दबाओ।',
      empty: 'अभी कोई गाड़ी नहीं जुड़ी। गाड़ी add करो दबाओ, number और chassis के आख़िरी पाँच अंक डालो, फिर सारे papers की dates यहीं दिखेंगी।',
    },
    paper: {
      refresh: 'Dates ग़लत या पुरानी लगें तो Refresh दबाओ और नई dates देखो।',
      card: 'गोल घेरे में दिखता है paper ख़त्म होने में कितने दिन बाक़ी हैं।',
      attention: 'जो papers ख़त्म हो गए या होने वाले हैं, वो सबसे ऊपर, ध्यान दो में हैं।',
      bell: 'घंटी दबाओ और चुनो कितने दिन पहले याद दिलाया जाए।',
    },
    challans: {
      total: 'सारी गाड़ियों के pending चालान का total यहाँ दिखता है।',
      card: 'गाड़ी पे दबाओ और उसके सारे चालान देखो।',
      add: 'नई गाड़ी का चालान check करना है? यहाँ जोड़ो।',
      empty: 'अभी कोई गाड़ी नहीं जुड़ी। गाड़ी add करो दबाओ और number डालो, pending चालान यहीं दिख जाएँगे।',
    },
    challan: {
      recheck: 'नए चालान देखने के लिए, दोबारा check करो दबाओ।',
      item: 'हर चालान पे रक़म, ग़लती और date लिखी होती है। Photo हो तो वो भी दिखाई जाती है।',
      paid: 'भरे हुए या बंद चालान नीचे अलग दिखते हैं।',
      none: 'इस गाड़ी पे कोई pending चालान नहीं है। बढ़िया!',
    },
    post: {
      tabs: 'Form भरो, या WhatsApp का message सीधा paste करो।',
      gate: 'Post करने से पहले profile पूरी करो, Steps देखो दबाओ।',
      route: 'Pickup और drop शहर चुनो। उल्टा करना हो तो बीच वाला button दबाओ।',
      details: 'गाड़ी, date और time, किराया डालो, और note में ride की कोई और extra ज़रूरी details डालो।',
      contact: 'आपका number अपने आप भर जाता है।',
      submit: 'Post दबाओ। Ride तुरंत सबको दिखेगी, बिल्कुल free।',
    },
    mine: {
      tabs: 'Posted में आपकी डाली rides, Contacted में जिन rides पे आपने बात की।',
      actions: 'Duty लग गई तो Mark done दबाओ। दोबारा डालनी है तो Repost, और ग़लत हो तो Delete।',
      contacted: 'जिन rides पे बात की, उन्हें यहाँ से दोबारा call या WhatsApp करो।',
      empty: 'अभी यहाँ कुछ नहीं। Ride post करो या किसी ride पे contact करो, वो यहाँ दिखेगी।',
    },
    alerts: {
      master: 'Ride alerts on करो। किस शहर के alerts आएँगे, ये feed के city filter से तय होता है।',
      geo: 'ये on करो तो जिस शहर में हो, वहाँ की rides के alert अपने आप आएँगे।',
      bubble: 'ये on करो तो दूसरे apps के ऊपर गोल EaseCab button दिखेगा। एक tap में app खुल जाएगी।',
      sound: 'Alert की आवाज़ बंद है। यहाँ दबाके चालू करो, वरना ride miss हो सकती है।',
      battery: 'Battery Unrestricted करो, ताकि phone alerts बंद न करे।',
    },
    membership: {
      status: 'आपकी membership कब तक चलेगी, वो यहाँ दिखता है।',
      plans: 'अपना plan चुनो। लंबा plan लो तो ज़्यादा बचत। कोई auto-renew नहीं, दिन ऊपर जुड़ते हैं।',
      pass: 'सिर्फ़ आज के लिए चाहिए? चौबीस घंटे का pass लो।',
      pay: 'यहाँ दबाके pay करो। Membership तुरंत चालू हो जाती है।',
      history: 'सारी की गई payments की details Payment history में मिलेंगी।',
    },
    refer: {
      ring: 'दोस्त refer करो। दो दोस्त membership लें, आपको एक महीना free मिलेगा।',
      link: 'पहले अपना link WhatsApp पे भेजो। दोस्त उसी link से app install करे, तभी वो आपसे जुड़ेगा।',
      paid: 'दोस्त जब कोई भी membership plan लेगा, तभी वो count होगा। सिर्फ़ app install करने से count नहीं होता।',
      share: 'WhatsApp पे invite link भेजो, या link copy करके कहीं भी भेजो।',
      list: 'हर दोस्त की line दिखाती है: अभी जुड़े हैं, pay किया है, free महीने में count हुए।',
      history: 'Free महीना अपने आप आपकी membership में जुड़ जाता है। कब मिला, वो यहाँ दिखेगा।',
    },
    profile: {
      banner: 'Profile पूरी करो, ताकि drivers आपकी posts पे भरोसा करें।',
      stats: 'Experience, city या गाड़ी बदलनी हो तो उस पे tap करो।',
      about: 'अपने बारे में छोटा सा bio लिखो।',
      menu: 'Membership, alerts, भाषा, refer और बाक़ी settings सब यहाँ हैं।',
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
