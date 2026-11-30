// This small grammar is the key-free path. Unrecognized or conflicting slots stay
// empty so the conversation can ask for one value and read the draft back.
const letter = '[\\p{L}\\p{M}]';
const leftEdge = '(?<![\\p{L}\\p{M}\\d])';
const rightEdge = '(?![\\p{L}\\p{M}\\d])';
const word = (alternatives) => leftEdge + '(?:' + alternatives + ')' + rightEdge;
const includes = (text, alternatives) => new RegExp(word(alternatives), 'iu').test(text);
const digitStarts = [0x966, 0xc66, 0xbe6, 0xce6];

function normalText(input) {
  return String(input ?? '').normalize('NFC')
    .replace(/[०-९౦-౯௦-௯೦-೯]/gu, (ch) => {
      const code = ch.codePointAt(0);
      return String(code - digitStarts.find((start) => code >= start && code < start + 10));
    })
    .replace(/[’‘]/gu, "'")
    .replace(/\u2212/gu, '-')
    .replace(/\u00a0/gu, ' ')
    .replace(/[\u200c\u200d]/gu, '')
    // Telugu ASR often writes locatives together with the employer name.
    // Separate the case marker before using that name to reconcile payments.
    .replace(/([\u0c00-\u0c7f]+?)(?:గారి)?(దగ్గర|దెగ్గర|వద్ద|కోసం)(?![\p{L}\p{M}])/gu, '$1 $2')
    .replace(/(?<![\d,])\d{1,3}(?:(?:,\d{2})*,\d{3}|(?:,\d{3})+)(?!\d|,\d)/gu, (n) => n.replaceAll(',', ''))
    .trim();
}

const numberWords = [
  [0, 'zero nought sunna sunnā shunya shoonya poojyam sonne సున్నా సున్న शून्य जीरो ज़ीरो பூஜ்யம் சுழியம் ಸೊನ್ನೆ ಶೂನ್ಯ'],
  [1, 'one okati oka ondu ondru oru ek ఒకటి ఒక एक ஒன்று ஒரு ಒಂದು ಒಬ್ಬ'],
  [2, 'two rendu eradu irandu do రెండు दो ரெண்டு இரண்டு ಎರಡು'],
  [3, 'three moodu mudu mūḍu moondru mooru teen మూడు तीन மூன்று ಮೂರು'],
  [4, 'four nalugu naalugu naalku naangu char chaar నాలుగు चार நான்கு ನಾಲு ನಾಲ್ಕು'],
  [5, 'five aidu ayidu aindhu anju paanch panch ఐదు అయిదు पांच पाँच ஐந்து அஞ்சு ಐದು'],
  [6, 'six aaru chhe che ఆరు छह छः छे ஆறு ಆರು'],
  [7, 'seven edu yedu elu ezhu saat ఏడు सात ஏழு ಏಳು'],
  [8, 'eight enimidi yenimidi ettu entu aath ath ఎనిమిది आठ எட்டு ಎಂಟು'],
  [9, 'nine tommidi ombattu onbadhu nau తొమ్మిది नौ ஒன்பது ಒಂಬತ್ತು'],
  [10, 'ten padi patthu hattu das పది दस பத்து ಹತ್ತು'],
  [11, 'eleven padakondu gyarah పదకొండు ग्यारह பதினொன்று ಹನ್ನೊಂದು'],
  [12, 'twelve pannendu hanneraDu barah పన్నెండు बारह பன்னிரண்டு ಹನ್ನೆರಡು'],
  [13, 'thirteen padamoodu terah పదమూడు तेरह பதிமூன்று ಹದಿಮೂರು'],
  [14, 'fourteen padnalugu chaudah పద్నాలుగు चौदह பதினான்கு ಹದಿನಾಲ್ಕು'],
  [15, 'fifteen padihenu pandrah పదిహేను पंद्रह पन्द्रह பதினைந்து ಹದಿನೈದು'],
  [16, 'sixteen padaharu solah పదహారు सोलह பதினாறு ಹದಿನಾರು'],
  [17, 'seventeen padihedu satrah పదిహేడు सत्रह பதினேழு ಹದಿನೇಳು'],
  [18, 'eighteen paddenimidi atharah పద్దెనిమిది अठारह பதினெட்டு ಹದಿನೆಂಟು'],
  [19, 'nineteen pantommidi unnis పంతొమ్మిది उन्नीस பத்தொன்பது ಹತ್ತೊಂಬತ್ತು'],
  [20, 'twenty iravai bees ఇరవై बीस இருபது ಇಪ್ಪತ್ತು'],
  [25, 'pachis pachchees पच्चीस'],
  [30, 'thirty muppai tees ముప్పై तीस முப்பது ಮೂವತ್ತು'],
  [40, 'forty nalabhai chaalis నలభై चालीस நாற்பது ನಲವತ್ತು'],
  [50, 'fifty yabhai yaabhai pachaas pachas యాభై पचास ஐம்பது ಐವತ್ತು'],
  [60, 'sixty aravai అరవై साठ அறுபது ಅರವತ್ತು'],
  [70, 'seventy debbai sattar డెబ్బై सत्तर எழுபது ಎಪ್ಪತ್ತು'],
  [75, 'pachhattar पचहत्तर'],
  [80, 'eighty enabhai assi ఎనభై अस्सी எண்பது ಎಂಬತ್ತು'],
  [90, 'ninety tombhai nabbe తొంభై नब्बे தொண்ணூறு ತೊಂಬತ್ತು'],
  [200, 'ఇరువందలు రెండువందలు రెండువందల రెండొందలు రెండొందల இருநூறு இருநூற்று ಇನ್ನೂರು ಎರಡುನೂರು'],
  [300, 'మూడువందలు మూడువందల మూడొందలు మూడొందల முந்நூறு முன்னூறு ಮುನ್ನೂರು ಮೂರುನೂರು'],
  [400, 'నాలుగువందలు నాలుగువందల నాలుగొందలు నాలుగొందల நானூறு நானூற்று ನಾನೂರು ನಾಲ್ಕುನೂರು'],
  [500, 'ఐదువందలు ఐదువందల ఐదొందలు ఐదొందల అయిదువందలు ஐந்நூறு ஐநூறு ஐந்நூற்று ಐನೂರು ಐದುನೂರು'],
  [600, 'ఆరువందలు ఆరువందల ఆరొందలు ఆరొందల அறுநூறு ಆರುನೂರು'],
  [700, 'ఏడువందలు ఏడువందల ఏడొందలు ఏడొందల எழுநூறு எழுநூற்று ಏಳುನೂರು'],
  [800, 'ఎనిమిదివందలు ఎనిమిదివందల ఎనిమిదొందలు ఎనిమిదొందల எண்ணூறு எட்டுநூறு ಎಂಟುನೂರು'],
  [900, 'తొమ్మిదివందలు తొమ్మిదివందల తొమ్మిదొందలు తొమ్మిదొందల தொள்ளாயிரம் ಒಂಬೈನೂರು ಒಂಬತ್ತುನೂರು'],
];
const scaleWords = [
  [100, 'hundred hundreds vanda vandha vandalu vandhalu nooru nuru nootru sau sow వంద వందలు వందల వందలూ सौ நூறு நூற்று ನೂರು ನೂರ ನೂರೂ'],
  [1000, 'thousand thousands veyyi veyi vela saavira aayiram hazaar hajar hazaara వెయ్యి వేలు వేల हज़ार हजार ஆயிரம் ஆயிரத்து ಸಾವಿರ'],
  [100000, 'lakh lakhs lac laksha లక్ష లక్షలు लाख லட்சம் ಲಕ್ಷ'],
  [10000000, 'crore crores koti karod కోటి కోట్లు करोड़ कोटि கோடி ಕೋಟಿ'],
];

function dictionary(groups) {
  const result = new Map();
  for (const [value, words] of groups) {
    for (const spelling of words.split(/\s+/u)) result.set(spelling.normalize('NFC').toLowerCase(), value);
  }
  return result;
}

const units = dictionary(numberWords);
const scales = dictionary(scaleWords);
const half = new Set(['half', 'aadha', 'aadhi', 'sagam', 'आधा', 'आधी', 'సగం', 'அரை', 'ಅರ್ಧ']);
const points = new Set(['point', 'decimal', 'దశాంశం', 'दशमलव', 'புள்ளி', 'ಪಾಯಿಂಟ್']);
const directNumber = /^\d+(?:\.\d+)?$/u;

function atom(token) {
  if (directNumber.test(token)) {
    const value = Number(token);
    return Number.isFinite(value) && value <= Number.MAX_SAFE_INTEGER ? value : undefined;
  }
  return units.get(token);
}

function parseInteger(tokens) {
  let total = 0;
  let group = 0;
  let last = null;
  let lastScale = Infinity;
  let hundreds = false;
  let pendingAnd = false;
  for (const [index, token] of tokens.entries()) {
    if (token === 'and') {
      if (index === 0 || index === tokens.length - 1 || pendingAnd || total + group < 100) return null;
      pendingAnd = true;
      continue;
    }
    const scale = scales.get(token);
    if (scale) {
      if (pendingAnd || (scale === 100 && hundreds) || (scale >= 1000 && scale >= lastScale)) return null;
      if (scale === 100) {
        if (group >= 100 || (index > 0 && group === 0 && last !== 'scale')) return null;
        group = (group || 1) * scale;
        hundreds = true;
      } else {
        total += (group || 1) * scale;
        group = 0;
        lastScale = scale;
        hundreds = false;
      }
      last = 'scale';
      continue;
    }
    const value = token === 'a' && scales.has(tokens[index + 1]) ? 1 : atom(token);
    if (value === undefined || !Number.isInteger(value)) return null;
    if (typeof last === 'number') {
      const afterTens = last >= 20 && last < 100 && last % 10 === 0 && value > 0 && value < 10;
      const afterHundreds = last >= 100 && last % 100 === 0 && value > 0 && value < 100;
      if (!afterTens && !afterHundreds) return null;
    }
    group += value;
    if (value >= 100) hundreds = true;
    last = value;
    pendingAnd = false;
  }
  return tokens.length && Number.isSafeInteger(total + group) ? total + group : null;
}

function parseNumber(tokens) {
  if (tokens.length === 1 && (directNumber.test(tokens[0]) || units.has(tokens[0]))) return atom(tokens[0]) ?? null;
  if (tokens.at(-1) && half.has(tokens.at(-1))) {
    let stem = tokens.slice(0, -1);
    if (stem.at(-1) === 'a') stem = stem.slice(0, -1);
    if (!stem.length) return 0.5;
    if (stem.at(-1) !== 'and') return null;
    const whole = parseInteger(stem.slice(0, -1));
    return whole === null ? null : whole + 0.5;
  }
  const decimal = tokens.findIndex((token) => points.has(token));
  if (decimal >= 0) {
    const whole = parseInteger(tokens.slice(0, decimal));
    const digits = tokens.slice(decimal + 1).map(atom);
    if (whole === null || !digits.length || digits.length > 2 || digits.some((d) => !Number.isInteger(d) || d < 0 || d > 9)) return null;
    return Number(String(whole) + '.' + digits.join(''));
  }
  return parseInteger(tokens);
}

function numericWord(wordText) {
  return directNumber.test(wordText) || units.has(wordText) || scales.has(wordText) ||
    points.has(wordText) || half.has(wordText) || wordText === 'and' || wordText === 'a';
}

// Keep punctuation between quantities. A comma separating a wage from a
// payment matters even when those quantities are both spelled out.
function normalizeNumbers(source) {
  const tokens = [...source.matchAll(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu)];
  let output = '';
  let position = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const words = [];
    let best = null;
    let lastToken = i;
    for (let j = i; j < Math.min(tokens.length, i + 18); j++) {
      const other = tokens[j];
      const currentWord = other[0].toLowerCase();
      const between = j > i ? source.slice(tokens[j - 1].index + tokens[j - 1][0].length, other.index) : '';
      if (!numericWord(currentWord) || !/^[\s-]*$/u.test(between)) break;
      // Hyphens connect written numbers, but separate fields in ISO dates.
      if (between.includes('-') && directNumber.test(currentWord)) break;
      words.push(currentWord);
      const result = parseNumber(words);
      if (result !== null) {
        best = result;
        lastToken = j;
      }
    }
    if (best === null) continue;
    output += source.slice(position, token.index) + best;
    position = tokens[lastToken].index + tokens[lastToken][0].length;
    i = lastToken;
  }
  return output + source.slice(position);
}

const currency = 'rupees?|rupay|rupaye|rs\\.?|inr|rupaiyalu|rupayalu|roopayalu|rooba|roopayi|ರೂಪಾಯಿಗಳು|ರೂಪಾಯಿಗಳನ್ನು|ರೂಪಾಯಿ|रुपये|रुपए|रुपया|రూపాయలు|రూపాయల|రూపాయిలు|రూపాయి|రూ|ரூபாய்|ரூபாய்கள்|ரூ';
const hours = 'hours?|hrs?|ghante|ghanta|gante|gantegalu|gantalu|gantala|mani neram|mani|గంటలు|గంటల|గంట|घंटों|घण्टे|घंटे|घंटा|மணி நேரம்|மணிநேரம்|மணிநேர|மணி|ಗಂಟೆಗಳು|ಗಂಟೆಗಳ|ಗಂಟೆಗಳಷ್ಟು|ಗಂಟೆ';
const paise = 'paise|paisa|पैसे|పైసలు|பைசா|ಪೈಸೆ';

function quantitiesText(raw) {
  const numbers = normalizeNumbers(normalText(raw));
  return numbers.replace(new RegExp(word(currency), 'giu'), ' ₹ ')
    .replace(new RegExp('(\\d+)\\s*₹\\s*(?:and\\s+)?(\\d{1,2})\\s*' + word(paise), 'giu'),
      (_, rupees, pennies) => '₹' + rupees + '.' + pennies.padStart(2, '0'))
    .replace(/\s+/gu, ' ').trim();
}

/** One explicit value for a prompted slot. Multiple values or extra prose require clarification. */
export function readQuantity(text) {
  const normalized = quantitiesText(text).replace(/[.,!।?。]+$/u, '').trim();
  if (/^(?:nothing|none|nil|emi ledu|ఏమీ లేదు|कुछ नहीं|ஒன்றுமில்லை|ಏನೂ ಇಲ್ಲ)$/iu.test(normalized)) return 0;
  const match = normalized.match(new RegExp('^(?:₹\\s*)?(\\d+(?:\\.\\d{1,2})?)\\s*(?:₹|' + word(hours) + ')?(?:\\s*\\/-)?$', 'iu'));
  if (!match) return null;
  const amount = Number(match[1]);
  return Number.isSafeInteger(Math.round(amount * 100)) ? amount : null;
}

const todayWords = 'today|ee roju|eeroju|ivala|ivvala|aaj|indru|indu|ee dina|ఈరోజు|ఈ రోజు|ఇవాళ|आज|இன்று|இன்னைக்கு|ಇಂದು|ಇವತ್ತು';
const yesterdayWords = 'yesterday|ninna|netru|बीते कल|నిన్న|நேற்று|நேத்திக்கு|ನಿನ್ನೆ';
const tomorrowWords = 'tomorrow|repu|naalai|naale|రేపు|நாளை|ನಾಳೆ';
const dueLabels = 'due|pay by|payment by|balance by|owed by|deadline|gaduvu|గడువు|देय|भुगतान की तारीख|கடைசி தேதி|ಗಡುವು';
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthLabels = months.map((m) => m + '|' + m.slice(0, 3)).join('|');

function calendarDate(year, month, day) {
  if (year < 1900 || year > 2199) return null;
  const d = new Date(year, month - 1, day, 12);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return [String(year), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

function offsetDate(now, offset) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
  return calendarDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function readDates(text, now) {
  const found = { date: new Set(), due: new Set() };
  let invalid = false;
  const mask = (pattern, parse) => {
    text = text.replace(pattern, (...args) => {
      const offset = args.at(-2);
      const preceding = text.slice(0, offset).trimEnd();
      const due = new RegExp(word(dueLabels) + '(?:\\s+(?:date|is|on|by|तक))?\\s*[:=]?$', 'iu').test(preceding);
      const result = parse(args);
      if (result) found[due ? 'due' : 'date'].add(result);
      else invalid = true;
      // Keep punctuation boundaries for adjacent names and amounts.
      return ' '.repeat(args[0].length);
    });
  };
  mask(/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/gu, ([, y, m, d]) => calendarDate(+y, +m, +d));
  mask(/(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?!\d)/gu, ([, d, m, y]) => calendarDate(+y, +m, +d));
  const numberSuffix = '(?:st|nd|rd|th)?';
  const monthNum = (label) => months.findIndex((m) => m.startsWith(label.toLowerCase())) + 1;
  mask(new RegExp(leftEdge + '(\\d{1,2})' + numberSuffix + '\\s+(' + monthLabels + ')(?:,?\\s+(\\d{4}))?' + rightEdge, 'giu'),
    ([, d, m, y]) => calendarDate(y ? +y : now.getFullYear(), monthNum(m), +d));
  mask(new RegExp(leftEdge + '(' + monthLabels + ')\\s+(\\d{1,2})' + numberSuffix + '(?:,?\\s+(\\d{4}))?' + rightEdge, 'giu'),
    ([, m, d, y]) => calendarDate(y ? +y : now.getFullYear(), monthNum(m), +d));
  for (const [words, offset] of [[todayWords, 0], [yesterdayWords, -1], [tomorrowWords, 1]]) {
    mask(new RegExp(word(words), 'giu'), () => offsetDate(now, offset));
  }
  const fields = {};
  for (const [key, values] of Object.entries(found)) {
    if (values.size === 1) fields[key] = [...values][0];
    if (values.size > 1) invalid = true;
  }
  return { withoutDates: text, fields, invalid };
}

const workWords = 'worked|working|shift|record work|log work|did work|pani|chesanu|chesa|kaam|velai|kelasa|పని|చేశాను|చేసాను|పనిచేశాను|పనిచేసాను|काम|पाली|வேலை|பணி|ஷிப்ட்|ಕೆಲಸ|ಪಾಳಿ';
const wageWords = 'wages?|salary|daily rate|day rate|earned|earnings|agreed(?: pay)?|promised|coolie|kooli|kuli|mazdoori|majduri|sambalam|vetana|కూలీ|కూలి|వేతనం|జీతం|మజూరీ|मज़दूरी|मजदूरी|दिहाड़ी|मजूरी|मजदुरी|वेतन|தினக்கூலி|கூலி|சம்பளம்|ಕೂಲಿ|ಸಂಬಳ|ವೇತನ';
const paymentWords = 'received|got|paid|gave|given|payment received|collected|icharu|iccharu|ichchaaru|ichcharu|ichaaru|vachindi|andindi|mila|mile|mili|diya|diye|kidaithathu|kuduthanga|kottaru|sikkitu|ఇచ్చారు|ఇచ్చాడు|ఇచ్చింది|వచ్చాయి|అందింది|అందాయి|అందుకున్నాను|मिले|मिला|मिली|दिए|दिये|दिया|मिल गए|भुगतान किया|கிடைத்தது|பெற்றேன்|பெற்றது|கொடுத்தார்|கிடைச்சது|கொடுத்தார்கள்|ಸಿಕ್ಕಿತು|ಸಿಕ್ಕಿದೆ|ಸಿಕ್ಕಿದ್ದು|ಸಿಕ್ಕವು|ಕೊಟ್ಟರು|ಕೊಟ್ಟಿದ್ದಾರೆ|ಪಡೆದೆ';
const owingWords = 'balance|pending|outstanding|unpaid|owe|owed|owes|due|yet to pay|still to pay|baaki|baki|bakaya|ravali|బాకీ|బాకి|బకాయి|రావాలి|बाकी|बकाया|देना है|நிலுவை|பாக்கி|மீதி|ಬಾಕಿ|ಬರಬೇಕಿದೆ';
const overtime = 'overtime|over time|extra|ot|adhika|ఓవర్ టైమ్|ఓవర్టైమ్|ఓవర్ టైం|ఓవర్టైం|అదనంగా|अतिरिक्त|ओवरटाइम|ஓவர்டைம்|கூடுதல்|ಓವರ್ ಟೈಮ್|ಓವರ್ಟೈಮ್|ಹೆಚ್ಚುವರಿ';
const overtimePayWords = '(?:' + overtime + ')\\s*(?:pay|wages?|amount|money|coolie|కూలీ|భత్యం|पैसे|भुगतान|கூலி|ಕೂಲಿ|ಭತ್ಯೆ)';
const bridges = 'is|was|were|are|be|to|me|my|another|additional|an|extra|only|just|a total of|of|at|as|equals|about|hai|tha|hai ki|राशि|मुझे|के|का|की|है|था|నాకు|మొత్తం|ஆக|எனக்கு|ನನಗೆ|ಒಟ್ಟು';

function prefixLabel(before, labels) {
  return new RegExp(word(labels) + '(?:\\s+(?:' + bridges + ')){0,4}\\s*[:=]?\\s*(?:₹\\s*)?$', 'iu').test(before);
}

function suffixLabel(after, labels) {
  return new RegExp('^\\s*(?:₹\\s*)?(?:(?:was|were|is|as|as my|for|of|in|my|को|मुझे|నాకు|எனக்கு|ನನಗೆ)\\s+){0,3}' + word(labels), 'iu').test(after);
}

const noPayment = 'not paid yet|(?:haven.t|have not|didn.t|did not) (?:been paid|receive (?:any(?:thing| money)?|a payment))|nothing (?:paid|received|yet)|no (?:payment|money)(?: yet)?|unpaid so far|received nothing|emi ivvaledu|inka ivvaledu|ఇంకా ఇవ్వలేదు|ఏమీ ఇవ్వలేదు|कुछ नहीं मिला|कोई भुगतान नहीं|पैसे नहीं मिले|எதுவும் கிடைக்கவில்லை|இன்னும் தரவில்லை|ಇನ್ನೂ ಕೊಟ್ಟಿಲ್ಲ|ಏನೂ ಸಿಕ್ಕಿಲ್ಲ';
const alternatives = 'or|ya|or maybe|లేదా|या|அல்லது|ಅಥವಾ';

function amountFields(text, isWork) {
  const claims = new Map();
  const undecided = [];
  function claim(key, value) {
    if (!claims.has(key)) claims.set(key, new Set());
    claims.get(key).add(value);
  }
  for (const quantity of text.matchAll(/(?<![\p{L}\p{N}.])(-?\d+(?:\.\d+)?)(?![\p{L}\p{N}])/gu)) {
    const before = text.slice(0, quantity.index);
    const after = text.slice(quantity.index + quantity[0].length);
    if (prefixLabel(before, 'negative|minus|not|' + alternatives) || suffixLabel(after, alternatives)) continue;
    if (/,\d/u.test(after.slice(0, 2)) || /\d,$/u.test(before) || /\b(?:not|never|haven't|didn't)\s+(?:been\s+)?(?:paid|received|receive|get)\s*(?:₹\s*)?$/iu.test(before)) continue;
    const value = Number(quantity[0]);
    if (value < 0 || !Number.isSafeInteger(Math.round(value * 100)) || /\.(?:\d{3,})$/u.test(quantity[0])) continue;
    const hourBefore = prefixLabel(before, hours);
    const hourAfter = suffixLabel(after, hours);
    if (hourBefore || hourAfter || suffixLabel(after, '(?:' + overtime + ')\\s+(?:' + hours + ')')) {
      const overtimeHour = prefixLabel(before, '(?:' + overtime + ')(?:\\s+(?:' + hours + '))?') ||
        suffixLabel(after, '(?:(?:' + hours + ')\\s+(?:of\\s+)?)?(?:' + overtime + ')');
      claim(overtimeHour ? 'overtimeHours' : 'hours', value);
      continue;
    }
    const money = /₹\s*$/u.test(before) || /^\s*₹/u.test(after);
    if (prefixLabel(before, overtimePayWords) || suffixLabel(after, overtimePayWords) ||
        (money && (prefixLabel(before, overtime) || suffixLabel(after, overtime)))) {
      claim('overtimePay', value);
      continue;
    }
    const labels = [];
    if (prefixLabel(before, wageWords) || suffixLabel(after, wageWords)) labels.push('wage');
    if (prefixLabel(before, paymentWords) || suffixLabel(after, paymentWords)) labels.push('received');
    if (!labels.length && isWork && money && prefixLabel(before, 'for')) labels.push('wage');
    if (labels.length === 1) claim(labels[0], value);
    else if (labels.length) undecided.push({ labels, value });
  }
  for (const { labels, value } of undecided) {
    const open = labels.filter((label) => !claims.has(label));
    if (open.length === 1) claim(open[0], value);
  }
  if (includes(text, noPayment)) claim('received', 0);
  const fields = {};
  for (const [key, values] of claims) {
    // Two distinct amounts for the same field trigger a follow-up.
    if (values.size === 1) fields[key] = [...values][0];
  }
  return fields;
}

const nameWord = letter + "+(?:[-']" + letter + '+)*';
const nameCandidate = '(' + nameWord + '(?:\\s+' + nameWord + '){0,3})';
const shortName = '(' + nameWord + '(?:\\s+' + nameWord + '){0,2}?)';
const accountTerms = 'balance|wages|payments|pending|outstanding|records|earnings|work history|payment history|ledger|work records';
const possessive = new RegExp(nameCandidate + "(?:'s)?\\s+(?:construction\\s+)?(?:site|farm|shop|house|సైట్|సైట్లో|పొలం|साइट|खेत|சைட்|தளம்|ಸೈಟ್)" + rightEdge, 'iu');
const whoBefore = [
  '\\s+(?:still|currently)\\s+owes?',
  "(?:'s)?\\s+(?:paid(?:\\s+me)?|gave(?:\\s+me)?|owe(?:s)?(?:\\s+me)?)",
  '\\s+(?:daggara|deggara|vadda|kosam|డబ్బు ఇచ్చారు|దగ్గర|వద్ద|గారి వద్ద|గారి దగ్గర|కోసం)',
  '\\s+(?:के यहाँ|के यहां|के लिए|की साइट|ने (?:मुझे|आज|कल|पैसे|₹|\\d))',
  '\\s+(?:சைட்டில்|இடம்|கொடுத்தார்|கொடுத்தார்கள்)',
  '\\s+(?:ಬಳಿ|ಜೊತೆ|ಅವರ ಬಳಿ|ಸೈಟಿನಲ್ಲಿ|ಅವರಲ್ಲಿ|ಕೊಟ್ಟರು)',
];
const stopName = new Set(('i we my me the a an at in for on from by with as and but of is has have did does how much many today yesterday tomorrow last this week month paid gave received got worked work working wages wage shift another job site construction farm day hours money earned owes after only employer contractor show what who whose please tell about currently still should record '
  + 'nenu today na naku naaku oka lo pani chesanu aaj mujhe maine ee roju pay to he they '
  + 'నేను ఈరోజు నేడు పని నాకు నా ఈ రోజు आज कल मैंने मुझे मेरे मेरा ने के का की काम रुपये पैसे '
  + 'இன்று நேற்று நான் என் எனக்கு வேலை இன்று இன்று ಇಂದು ನಾನು ನಿನ್ನೆ ನನಗೆ ಕೆಲಸ').toLowerCase().split(/\s+/u));
const entirelyGeneric = new Set(['contractor', 'my contractor', 'client', 'boss', 'owner', 'employer', 'someone', 'them', 'him', 'her', 'you', 'what', 'still', 'yet', 'should', 'balance', 'report', 'records', 'history', 'payment', 'किसने', 'ठेकेदार', 'मालिक', 'యజమాని', 'కాంట్రాక్టర్', 'முதலாளி', 'ಮಾಲೀಕ']);

function cleanName(candidate, side) {
  const tokens = candidate.trim().replace(/\s+(?:గారి|గారు|जी|ಅವರ|ಅವರು)$/u, '').replace(/'s$/iu, '').split(/\s+/u);
  const selected = [];
  for (const token of side === 'before' ? tokens.slice().reverse() : tokens) {
    if (stopName.has(token.toLowerCase())) break;
    selected.push(token);
  }
  const name = (side === 'before' ? selected.reverse() : selected).join(' ').trim().replace(/'s$/iu, '');
  return name && name.length <= 80 && !entirelyGeneric.has(name.toLowerCase()) ? name : null;
}

function cleanPlace(candidate) {
  const words = candidate.trim().replace(/^(?:the|a|an)\s+/iu, '').split(/\s+/u);
  const place = [];
  for (const token of words) {
    const low = token.toLowerCase();
    if (stopName.has(low) && !['site', 'construction', 'farm'].includes(low)) break;
    place.push(token);
  }
  return place.join(' ').trim();
}

function readNames(text) {
  const fields = {};
  const payerQuestion = text.match(new RegExp(word('does|did|will|has|is') + '\\s+' + shortName +
    '\\s+(?:(?:still|currently|yet to|due to|already)\\s+)?(?:owe|pay|paid|owing)' + rightEdge, 'iu'));
  if (payerQuestion) fields.employer = cleanName(payerQuestion[1], 'after');
  const siteOwner = text.match(possessive);
  if (siteOwner) {
    const name = cleanName(siteOwner[1], 'before');
    if (name) {
      fields.employer = name;
      const ownerIndex = siteOwner[0].toLowerCase().lastIndexOf(name.toLowerCase());
      fields.site = siteOwner[0].slice(ownerIndex).trim();
    }
  }
  if (!fields.employer) {
    for (const landmark of whoBefore) {
      const match = text.match(new RegExp(nameCandidate + landmark + rightEdge, 'iu'));
      if (match) fields.employer = cleanName(match[1], 'before');
      if (fields.employer) break;
    }
  }
  if (!fields.employer && includes(text, paymentWords) && !includes(text, workWords)) {
    // A payer before the amount is common in Telugu, Hindi, Tamil and Kannada.
    const payer = text.match(new RegExp('^\\s*' + shortName +
      '\\s+(?:(?:నాకు|naaku|naku|ने मुझे|ने|ne mujhe|ne|எனக்கு|ನನಗೆ)\\s+)?(?:(?:మరో|ఇంకో|aur|और|மேலும்|ಇನ್ನೂ)\\s+)?(?=(?:₹\\s*)?\\d)', 'iu'));
    if (payer) fields.employer = cleanName(payer[1], 'before');
  }
  if (!fields.employer) {
    const owner = text.match(new RegExp(shortName + "'s\\s+" + word(accountTerms), 'iu'));
    if (owner) fields.employer = cleanName(owner[1], 'before');
  }
  if (!fields.employer) {
    // Spoken Tamil commonly attaches the locative suffix directly to a name.
    const tamil = text.match(/([\u0b80-\u0bff]+?)(விடம்|யிடம்|ிடம்|ுக்காக)(?![\p{L}\p{M}])/u);
    if (tamil) {
      const root = tamil[1];
      fields.employer = /[கசடதபறழளரனணமயலவஙஞநஜஷஸஹ]$/u.test(root) ? root + '்' : root;
    }
  }
  const captures = 'employer(?: is| named)?|contractor(?: is| named)?|paid by|payment from|from|for(?: contractor| employer)?';
  for (const match of text.matchAll(new RegExp(word(captures) + '\\s+' + nameCandidate, 'giu'))) {
    const explicitName = cleanName(match[1], 'after');
    if (explicitName) {
      fields.employer = explicitName;
      break;
    }
  }
  // Explicit workplace takes precedence over an employer's named site.
  const location = text.match(new RegExp(word('location(?: is)?|workplace(?: is)?|site at|worked at|working at|at') + '\\s+' + nameCandidate, 'iu'));
  if (location) {
    const place = cleanPlace(location[1]);
    if (place) fields.site = place;
  }
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => Boolean(value)));
}

const commands = {
  yes: 'yes|yes please|yes that is correct|confirm|confirmed|okay|ok|sure|avunu|sare|haan|han|sari|aam|howdu|అవును|సరే|हाँ|हां|ठीक है|ஆமாம்|ஆம்|சரி|ಹೌದು|ಸರಿ',
  save: 'save|save it|save this|save this record|yes save(?: (?:it|this))?|save cheyi|sev cheyyi|సేవ్|(?:అవును )?(?:సేవ్|నమోదు) (?:చేయి|చెయ్యి|చేయండి)|భద్రపరచు|सेव|सेव करो|सहेजें|हाँ (?:सहेजें|दर्ज करो)|சேமி|சேமிக்கவும்|உறுதி செய்|ಉಳಿಸಿ|ಉಳಿಸು',
  no: 'no|nope|no thanks|not yet|ledu|kaadu|nahi|illa|ಇಲ್ಲ|లేదు|కాదు|नहीं|नही|இல்லை',
  cancel: 'cancel|cancel it|discard|stop|start over|vaddu|raddu|రద్దు|వద్దు|रद्द|रद्द करो|रहने दो|வேண்டாம்|ரத்து|ரத்து செய்|ರದ್ದು|ಬೇಡ',
  repeat: 'repeat|repeat that|say that again|say it again|read it back|malli cheppu|మళ్ళీ చెప్పు|మళ్లీ చెప్పు|दोहराओ|फिर से कहो|மீண்டும் சொல்லு|திரும்ப சொல்லு|ಮತ್ತೆ ಹೇಳಿ|ಮತ್ತೆ ಹೇಳು',
  correct: 'change|edit|correct|correct it|change it|fix it|make a correction|మార్చు|సవరించు|बदलो|सुधारो|மாற்று|திருத்து|ಬದಲಿಸಿ|ತಿದ್ದು',
};
const correction = 'change|actually|correction|correct (?:the|my)|instead|i meant|sorry|edit|maarchu|మార్చు|సరి చేయి|गलती|बदलो|सुधार|மாற்று|திருத்து|உண்மையில்|ಬದಲಿಸಿ|ತಿದ್ದು|ನಿಜವಾಗಿ';
const daysWords = 'days?|working days|shifts?|rojulu|din|naal|dina|రోజులు|పనిదినాలు|दिन|दिवस|நாட்கள்|நாள்|ದಿನ|ದಿನಗಳು';
const historyWords = 'history|transactions|records|entries|report|summary|list (?:my )?shifts|charitra|చరిత్ర|వివరాలు|నమోదులు|इतिहास|रिकॉर्ड|हिसाब|வரலாறு|பதிவுகள்|அறிக்கை|ಇತಿಹಾಸ|ದಾಖಲೆಗಳು|ವರದಿ';
const questionWords = 'how much|how many|what|when|which|did i|do i|does|show|tell me|give me|list|download|share|read out|check|entha|enta|enni|kitna|kitne|evvalavu|eshtu|ఎంత|ఎన్ని|చూపించు|చెప్పు|कितना|कितनी|कितने|क्या|दिखाओ|बताओ|எவ்வளவு|எத்தனை|என்ன|சொல்|காட்டு|ಎಷ್ಟು|ಏನು|ತೋರಿಸು|ಹೇಳಿ';
const earningsWords = wageWords + '|earn|make|made|kamaya|sampadinchanu|సంపాదించాను|సంపాదించా|సంపాదన|कमाया|कमाए|कमाई|சம்பாதித்தேன்|வருமானம்|ಗಳಿಸಿದೆ|ಗಳಿಸಿದ್ದೇನೆ|ಗಳಿಕೆ';
const receivedQuery = paymentWords + '|receive|payments?|paid in full|full wages?|andindi|అందాయి|అందినది|मिल चुका|भुगतान|கிடைத்த|பெற்றது|ಪಾವತಿ';

function querySpec(text, raw) {
  const shortStatus = !/\d/u.test(text) && text.split(/\s+/u).length <= 5 &&
    includes(text, 'balance|pending|outstanding|earnings|work history|payment history|working days|బకాయి|बाकी|बकाया|பாக்கி|ಬಾಕಿ');
  if (!includes(text, questionWords) && !shortStatus && !/[?？]\s*$/u.test(raw)) return null;
  let query;
  if (includes(text, historyWords)) query = 'history';
  else if (includes(text, owingWords + '|fully paid|paid in full|full wage|full wages')) query = 'balance';
  else if (includes(text, daysWords) && !includes(text, 'per day|daily wage')) query = 'days';
  else if (includes(text, receivedQuery)) query = 'received';
  else if (includes(text, earningsWords)) query = 'earnings';
  else return null;

  let period = 'all';
  if (includes(text, 'last month|past month|last year|this year|next week|last \\d+ days|గత నెల|पिछले महीने|கடந்த மாதம்|ಕಳೆದ ತಿಂಗಳು|' + yesterdayWords + '|' + tomorrowWords)) return { unsupported: true };
  if (includes(text, 'last week|previous week|poyina vaaram|gatha varam|గత వారం|పోయిన వారం|पिछले हफ्ते|पिछले सप्ताह|पिछला हफ्ता|கடந்த வாரம்|போன வாரம்|ಕಳೆದ ವಾರ')) period = 'lastWeek';
  else if (includes(text, 'this week|current week|ee varam|ee vaaram|ఈ వారం|इस हफ्ते|इस सप्ताह|இந்த வாரம்|ಈ ವಾರ')) period = 'week';
  else if (includes(text, 'this month|the month|monthly|ee nela|ఈ నెల|ఈనెల|इस महीने|इस माह|இந்த மாதம்|ಈ ತಿಂಗಳು|ಈ ತಿಂಗಳ')) period = 'month';
  else if (includes(text, todayWords)) period = 'today';
  return { query, period };
}

function unresolvedQueryTarget(text) {
  // If an utterance names a specific counterparty but extraction failed,
  // an all-employer answer would be misleading.
  if (/\b(?:does|did|is|has)\s+.{1,45}?\s+(?:(?:still|yet to|due to)\s+)?(?:owe|owing|paid me|pay(?: me)?)\b/iu.test(text)) return true;
  if (new RegExp(word('from|by|for|with') + '\\s+(?!(?:this|last|previous|the month|the week|today|all|me|my work|my shifts)\\b)' + letter, 'iu').test(text)) return true;
  return new RegExp(nameWord + "'s\\s+" + word(accountTerms), 'iu').test(text);
}

/** A best-effort structured draft. A caller must confirm it before any write. */
export function interpret(text, lang = 'en', now = new Date()) {
  // All lexicons remain active regardless of the spoken response language.
  const raw = normalText(text);
  const normalized = quantitiesText(raw);
  const bare = normalized.toLowerCase().replace(/[,.!?।。]+/gu, ' ').replace(/\s+/gu, ' ').trim();
  for (const [command, alternatives] of Object.entries(commands)) {
    if (new RegExp('^(?:' + alternatives + ')$', 'iu').test(bare)) return { intent: 'command', command, fields: {} };
  }
  const { withoutDates, fields: dates, invalid } = readDates(normalized, now);
  if (invalid) return { intent: 'unknown', fields: {} };
  const names = readNames(withoutDates);
  const query = querySpec(normalized, raw);
  if (query) {
    if (!names.employer) {
      const withName = withoutDates.match(new RegExp(word('with|under') + '\\s+' + nameCandidate, 'iu'));
      if (withName) names.employer = cleanName(withName[1], 'after');
    }
    if (!names.employer) {
      const marker = 'से|के पास|का|की|se|ke paas|ka|ki|ಅವರಿಂದ|ಅವರ|இடமிருந்து|வசம்|వద్ద';
      const qualified = withoutDates.match(new RegExp(nameCandidate + '\\s+' + word(marker), 'iu'));
      if (qualified) {
        const employer = cleanName(qualified[1], 'before');
        if (!employer) return { intent: 'unknown', fields: {} };
        names.employer = employer;
      }
    }
    if (query.unsupported || (dates.date && dates.date !== offsetDate(now, 0)) ||
        (!names.employer && unresolvedQueryTarget(normalized))) return { intent: 'unknown', fields: {} };
    if (dates.date && query.period === 'all') query.period = 'today';
    return { intent: 'query', ...query, fields: names };
  }
  const work = includes(normalized, workWords);
  const amounts = amountFields(withoutDates, work);
  const fields = { ...names, ...dates, ...amounts };
  if (includes(normalized, correction) || /^(?:no|kaadu|కాదు|नहीं|இல்லை|ಇಲ್ಲ)[,\s]+/iu.test(raw)) {
    return { intent: 'command', command: 'correct', fields };
  }
  if (work || includes(normalized, wageWords) || 'hours' in fields || 'overtimeHours' in fields || 'overtimePay' in fields) {
    return { intent: 'work', fields };
  }
  if (includes(normalized, paymentWords + '|received a payment|record a payment|log a payment|payment from|payment of')) {
    if ('received' in fields) fields.amount = fields.received;
    else if (prefixLabel(normalized.split(/\d/u)[0], 'payment(?: from ' + nameWord + ')?')) {
      const quantity = normalized.match(/\d+(?:\.\d+)?/gu);
      if (quantity?.length === 1 && !includes(normalized, alternatives)) {
        const value = readQuantity(quantity[0]);
        if (value !== null && !/-\s*\d/u.test(normalized)) fields.amount = value;
      }
    }
    return { intent: 'payment', fields };
  }
  return { intent: 'unknown', fields };
}

const responses = {
  en: {
    askEmployer: 'Who did you work for?',
    askHours: 'How many hours did you work, apart from overtime?',
    askWage: 'What wage did you agree for this shift, before any extra overtime pay?',
    askReceived: 'How many rupees did you receive for this shift? Say zero if you have received nothing yet.',
    askAmount: 'How many rupees did they pay you this time?',
    confirmWork: 'On {date} you worked {hours} hours for {employer}. You earned {total} including any overtime pay, received {received}, and have {balance} outstanding. Shall I save this?',
    confirmPayment: '{employer} paid you {amount}. The remaining balance for this shift will be {balance}. Shall I record the payment?',
    saved: 'Saved in your ledger.',
    cancelled: 'Cancelled. Your ledger has not changed.',
    unknown: 'Tell me about a shift, a payment, or ask how much you are still owed.',
    repeatAmount: 'I missed the amount. Please say just the number of rupees again.',
    noMatch: 'I could not find a matching shift with a balance due. Which employer is this payment from?',
    chooseShift: 'More than one shift has an open balance. Which shift is this payment for? {detail}',
    balance: 'You are still owed {total}. {detail}',
    earnings: 'Your total earnings are {total}. {detail}',
    received: 'You received {total}. {detail}',
    days: 'You worked on {days} days. {detail}',
    empty: 'There are no matching records in your ledger.',
    listen: 'I am listening.',
    retry: 'I did not catch that clearly. Please say it once more.',
    correct: 'Tell me what to change. For example, say “I received five hundred rupees.”',
    help: 'Say who you worked for, how many hours, your wage, and how much you received. You can also record a later payment or ask for your balance.',
    history: 'Here are your matching work records. {detail}',
    overpay: 'That payment is larger than the outstanding balance. Check the amount and the shift.',
    consent: 'May I save your confirmed entries in your personal wage ledger?',
    welcome: 'Welcome to ShramVaani. Tap the microphone to record your work or ask about your wages.',
  },
  te: {
    askEmployer: 'మీరు ఎవరి దగ్గర పని చేశారు?',
    askHours: 'అదనపు పని గంటలు కాకుండా ఎన్ని గంటలు పని చేశారు?',
    askWage: 'అదనపు పని కూలీ కాకుండా, ఈ పనికి ఎంత కూలీ ఒప్పుకున్నారు?',
    askReceived: 'ఈ పనికి ఇప్పటివరకు ఎన్ని రూపాయలు అందాయి? ఏమీ అందకపోతే సున్నా అని చెప్పండి.',
    askAmount: 'ఈసారి మీకు ఎన్ని రూపాయలు ఇచ్చారు?',
    confirmWork: '{date} నాడు మీరు {employer} దగ్గర {hours} గంటలు పని చేశారు. అదనపు కూలీతో కలిపి మీ కూలీ {total}. మీకు {received} అందాయి. ఇంకా రావాల్సింది {balance}. నమోదు చేయాలా?',
    confirmPayment: '{employer} మీకు {amount} ఇచ్చారు. ఈ పనికి ఇంకా {balance} రావాలి. ఈ చెల్లింపును నమోదు చేయాలా?',
    saved: 'మీ ఖాతాలో నమోదు చేశాను.',
    cancelled: 'రద్దు చేశాను. మీ ఖాతాలో మార్పు లేదు.',
    unknown: 'మీ పని గురించి లేదా మీకు వచ్చిన చెల్లింపు గురించి చెప్పండి. ఎంత బాకీ ఉందో కూడా అడగవచ్చు.',
    repeatAmount: 'మొత్తం స్పష్టంగా వినిపించలేదు. ఎన్ని రూపాయలో మళ్లీ చెప్పండి.',
    noMatch: 'బాకీ ఉన్న పని ఏదో గుర్తించలేకపోయాను. ఎవరు చెల్లించారు?',
    chooseShift: 'ఒకటి కంటే ఎక్కువ పనులకు బాకీ ఉంది. ఏ రోజు చేసిన పనికి ఈ చెల్లింపు? {detail}',
    balance: 'మీకు ఇంకా రావాల్సింది {total}. {detail}',
    earnings: 'మీ మొత్తం సంపాదన {total}. {detail}',
    received: 'మీకు అందిన మొత్తం {total}. {detail}',
    days: 'మీరు {days} రోజులు పని చేశారు. {detail}',
    empty: 'మీ ఖాతాలో సరిపోలే నమోదులు లేవు.',
    listen: 'చెప్పండి, వింటున్నాను.',
    retry: 'స్పష్టంగా వినిపించలేదు. మళ్లీ చెప్పండి.',
    correct: 'ఏది మార్చాలో చెప్పండి. ఉదాహరణకు, నాకు ఐదు వందల రూపాయలు ఇచ్చారు అని చెప్పండి.',
    help: 'ఎవరి దగ్గర పని చేశారు, ఎన్ని గంటలు, ఎంత కూలీ, ఎంత అందిందో చెప్పండి. తర్వాత అందిన చెల్లింపును నమోదు చేయవచ్చు. బాకీ ఎంత ఉందో అడగవచ్చు.',
    history: 'మీరు అడిగిన పని వివరాలు ఇవి. {detail}',
    overpay: 'ఈ చెల్లింపు బాకీ కంటే ఎక్కువగా ఉంది. మొత్తాన్ని, పని చేసిన రోజును సరిచూసుకోండి.',
    consent: 'మీరు సరిచూసి ఒప్పుకున్న వివరాలను మీ సొంత కూలీ ఖాతాలో నమోదు చేయాలా?',
    welcome: 'శ్రమవాణికి స్వాగతం. మైక్ నొక్కి మీ పని గురించి చెప్పండి లేదా కూలీ గురించి అడగండి.',
  },
  hi: {
    askEmployer: 'आपने किसके लिए काम किया?',
    askHours: 'ओवरटाइम के अलावा आपने कितने घंटे काम किया?',
    askWage: 'ओवरटाइम के पैसे अलग रखकर, इस काम की कितनी मज़दूरी तय हुई थी?',
    askReceived: 'इस काम के लिए अभी तक कितने रुपये मिले? कुछ नहीं मिला तो शून्य कहें।',
    askAmount: 'इस बार आपको कितने रुपये मिले?',
    confirmWork: '{date} को आपने {employer} के लिए {hours} घंटे काम किया। ओवरटाइम मिलाकर मज़दूरी {total} हुई। आपको {received} मिले और {balance} बाकी हैं। क्या इसे दर्ज करूँ?',
    confirmPayment: '{employer} ने आपको {amount} दिए। इस काम के {balance} बाकी रहेंगे। क्या यह भुगतान दर्ज करूँ?',
    saved: 'आपके खाते में दर्ज हो गया।',
    cancelled: 'रद्द कर दिया। आपके खाते में कोई बदलाव नहीं हुआ।',
    unknown: 'अपने काम या भुगतान के बारे में बताइए। आप यह भी पूछ सकते हैं कि कितने पैसे बाकी हैं।',
    repeatAmount: 'राशि साफ़ सुनाई नहीं दी। सिर्फ़ रुपये की रकम फिर से कहिए।',
    noMatch: 'ऐसा कोई काम नहीं मिला जिसके पैसे बाकी हों। यह भुगतान किसने किया?',
    chooseShift: 'एक से अधिक काम के पैसे बाकी हैं। यह भुगतान किस दिन के काम के लिए है? {detail}',
    balance: 'आपके {total} अभी बाकी हैं। {detail}',
    earnings: 'आपकी कुल कमाई {total} है। {detail}',
    received: 'आपको कुल {total} मिले। {detail}',
    days: 'आपने {days} दिन काम किया। {detail}',
    empty: 'आपके खाते में इससे मिलता हुआ कोई रिकॉर्ड नहीं है।',
    listen: 'जी, बताइए।',
    retry: 'साफ़ सुनाई नहीं दिया। कृपया फिर से कहिए।',
    correct: 'बताइए क्या बदलना है। जैसे, मुझे पाँच सौ रुपये मिले।',
    help: 'बताइए आपने किसके लिए काम किया, कितने घंटे, कितनी मज़दूरी तय थी और कितने रुपये मिले। आप बाद का भुगतान भी दर्ज कर सकते हैं या बची हुई रकम पूछ सकते हैं।',
    history: 'ये रहे आपके काम के रिकॉर्ड। {detail}',
    overpay: 'यह भुगतान बाकी रकम से ज़्यादा है। राशि और काम की तारीख जाँचिए।',
    consent: 'क्या आपकी पुष्टि के बाद ये जानकारी आपके अपने मज़दूरी खाते में दर्ज करूँ?',
    welcome: 'श्रमवाणी में आपका स्वागत है। माइक दबाकर अपना काम बताइए या अपनी मज़दूरी के बारे में पूछिए।',
  },
  ta: {
    askEmployer: 'நீங்கள் யாரிடம் வேலை செய்தீர்கள்?',
    askHours: 'கூடுதல் நேரம் தவிர எத்தனை மணி நேரம் வேலை செய்தீர்கள்?',
    askWage: 'கூடுதல் நேரக் கூலி தவிர இந்த வேலைக்கு எவ்வளவு கூலி பேசியிருந்தீர்கள்?',
    askReceived: 'இந்த வேலைக்கு இதுவரை எத்தனை ரூபாய் கிடைத்தது? எதுவும் கிடைக்கவில்லை என்றால் பூஜ்யம் என்று சொல்லுங்கள்.',
    askAmount: 'இந்த முறை எத்தனை ரூபாய் கிடைத்தது?',
    confirmWork: '{date} அன்று {employer} அவர்களிடம் {hours} மணி நேரம் வேலை செய்தீர்கள். கூடுதல் நேரக் கூலியுடன் மொத்தக் கூலி {total}. பெற்றது {received}. பாக்கி {balance}. பதிவு செய்யலாமா?',
    confirmPayment: '{employer} உங்களுக்கு {amount} கொடுத்தார். இந்த வேலைக்கு மீதம் {balance}. இதைப் பதிவு செய்யலாமா?',
    saved: 'உங்கள் கணக்கில் பதிவு செய்துவிட்டேன்.',
    cancelled: 'ரத்து செய்துவிட்டேன். உங்கள் கணக்கில் மாற்றம் இல்லை.',
    unknown: 'உங்கள் வேலை அல்லது கிடைத்த பணம் பற்றிச் சொல்லுங்கள். எவ்வளவு பாக்கி என்றும் கேட்கலாம்.',
    repeatAmount: 'தொகை தெளிவாகக் கேட்கவில்லை. எத்தனை ரூபாய் என்று மீண்டும் சொல்லுங்கள்.',
    noMatch: 'பாக்கி உள்ள வேலை எதுவென்று கண்டுபிடிக்க முடியவில்லை. யார் பணம் கொடுத்தார்?',
    chooseShift: 'ஒன்றுக்கு மேற்பட்ட வேலைகளில் பாக்கி உள்ளது. எந்த நாள் வேலைக்கு இந்தப் பணம்? {detail}',
    balance: 'உங்களுக்கு இன்னும் வர வேண்டியது {total}. {detail}',
    earnings: 'உங்கள் மொத்த வருமானம் {total}. {detail}',
    received: 'உங்களுக்குக் கிடைத்த மொத்தத் தொகை {total}. {detail}',
    days: 'நீங்கள் {days} நாட்கள் வேலை செய்தீர்கள். {detail}',
    empty: 'இதற்குப் பொருந்தும் பதிவு உங்கள் கணக்கில் இல்லை.',
    listen: 'சொல்லுங்கள், கேட்கிறேன்.',
    retry: 'தெளிவாகக் கேட்கவில்லை. மீண்டும் சொல்லுங்கள்.',
    correct: 'எதை மாற்ற வேண்டும் என்று சொல்லுங்கள். உதாரணமாக, எனக்கு ஐந்நூறு ரூபாய் கிடைத்தது என்று சொல்லுங்கள்.',
    help: 'யாரிடம் வேலை செய்தீர்கள், எத்தனை மணி நேரம், பேசிய கூலி, கிடைத்த பணம் ஆகியவற்றைச் சொல்லுங்கள். பிறகு கிடைத்த பணத்தையும் பதிவு செய்யலாம் அல்லது பாக்கி கேட்கலாம்.',
    history: 'நீங்கள் கேட்ட வேலைப் பதிவுகள் இவை. {detail}',
    overpay: 'இந்தத் தொகை பாக்கியை விட அதிகம். தொகையையும் வேலை செய்த தேதியையும் சரிபாருங்கள்.',
    consent: 'நீங்கள் சரி என்று சொன்ன விவரங்களை உங்கள் சொந்தக் கூலிக் கணக்கில் பதிவு செய்யலாமா?',
    welcome: 'ஷ்ரம்வாணிக்கு வரவேற்கிறோம். மைக்கைத் தட்டி வேலை பற்றிச் சொல்லுங்கள் அல்லது உங்கள் கூலி பற்றிக் கேளுங்கள்.',
  },
  kn: {
    askEmployer: 'ನೀವು ಯಾರ ಬಳಿ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ?',
    askHours: 'ಹೆಚ್ಚುವರಿ ಸಮಯವನ್ನು ಬಿಟ್ಟು ಎಷ್ಟು ಗಂಟೆ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ?',
    askWage: 'ಹೆಚ್ಚುವರಿ ಸಮಯದ ಕೂಲಿ ಬಿಟ್ಟು, ಈ ಕೆಲಸಕ್ಕೆ ಎಷ್ಟು ಕೂಲಿ ನಿಗದಿಯಾಗಿತ್ತು?',
    askReceived: 'ಈ ಕೆಲಸಕ್ಕೆ ಇದುವರೆಗೆ ಎಷ್ಟು ರೂಪಾಯಿ ಸಿಕ್ಕಿದೆ? ಏನೂ ಸಿಕ್ಕಿಲ್ಲದಿದ್ದರೆ ಸೊನ್ನೆ ಎಂದು ಹೇಳಿ.',
    askAmount: 'ಈ ಬಾರಿ ನಿಮಗೆ ಎಷ್ಟು ರೂಪಾಯಿ ಸಿಕ್ಕಿತು?',
    confirmWork: '{date} ರಂದು ನೀವು {employer} ಅವರ ಬಳಿ {hours} ಗಂಟೆ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ. ಹೆಚ್ಚುವರಿ ಕೂಲಿ ಸೇರಿ ಒಟ್ಟು {total}. ನಿಮಗೆ ಸಿಕ್ಕಿದ್ದು {received}. ಬಾಕಿ {balance}. ದಾಖಲಿಸಲೇ?',
    confirmPayment: '{employer} ನಿಮಗೆ {amount} ಕೊಟ್ಟಿದ್ದಾರೆ. ಈ ಕೆಲಸದ ಬಾಕಿ {balance} ಆಗುತ್ತದೆ. ಈ ಪಾವತಿಯನ್ನು ದಾಖಲಿಸಲೇ?',
    saved: 'ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ದಾಖಲಿಸಲಾಗಿದೆ.',
    cancelled: 'ರದ್ದು ಮಾಡಲಾಗಿದೆ. ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ಬದಲಾವಣೆ ಇಲ್ಲ.',
    unknown: 'ನಿಮ್ಮ ಕೆಲಸ ಅಥವಾ ಸಿಕ್ಕ ಹಣದ ಬಗ್ಗೆ ಹೇಳಿ. ಎಷ್ಟು ಬಾಕಿ ಇದೆ ಎಂದೂ ಕೇಳಬಹುದು.',
    repeatAmount: 'ಮೊತ್ತ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ಎಷ್ಟು ರೂಪಾಯಿ ಎಂದು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.',
    noMatch: 'ಬಾಕಿ ಇರುವ ಕೆಲಸ ಯಾವುದೆಂದು ತಿಳಿಯಲಿಲ್ಲ. ಈ ಹಣವನ್ನು ಯಾರು ಕೊಟ್ಟರು?',
    chooseShift: 'ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಕೆಲಸಗಳಿಗೆ ಬಾಕಿ ಇದೆ. ಇದು ಯಾವ ದಿನದ ಕೆಲಸಕ್ಕೆ ಬಂದ ಹಣ? {detail}',
    balance: 'ನಿಮಗೆ ಇನ್ನೂ ಬರಬೇಕಿರುವುದು {total}. {detail}',
    earnings: 'ನಿಮ್ಮ ಒಟ್ಟು ಗಳಿಕೆ {total}. {detail}',
    received: 'ನಿಮಗೆ ಒಟ್ಟು {total} ಸಿಕ್ಕಿದೆ. {detail}',
    days: 'ನೀವು {days} ದಿನ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ. {detail}',
    empty: 'ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ಹೊಂದಿಕೆಯಾಗುವ ದಾಖಲೆ ಇಲ್ಲ.',
    listen: 'ಹೇಳಿ, ಕೇಳುತ್ತಿದ್ದೇನೆ.',
    retry: 'ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.',
    correct: 'ಏನು ಬದಲಿಸಬೇಕು ಎಂದು ಹೇಳಿ. ಉದಾಹರಣೆಗೆ, ನನಗೆ ಐನೂರು ರೂಪಾಯಿ ಸಿಕ್ಕಿತು ಎಂದು ಹೇಳಿ.',
    help: 'ಯಾರ ಬಳಿ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ, ಎಷ್ಟು ಗಂಟೆ, ಎಷ್ಟು ಕೂಲಿ ನಿಗದಿಯಾಗಿತ್ತು ಮತ್ತು ಎಷ್ಟು ಸಿಕ್ಕಿತು ಎಂದು ಹೇಳಿ. ನಂತರ ಬಂದ ಹಣವನ್ನೂ ದಾಖಲಿಸಬಹುದು ಅಥವಾ ಬಾಕಿ ಎಷ್ಟು ಎಂದು ಕೇಳಬಹುದು.',
    history: 'ನೀವು ಕೇಳಿದ ಕೆಲಸದ ದಾಖಲೆಗಳು ಇಲ್ಲಿವೆ. {detail}',
    overpay: 'ಈ ಪಾವತಿ ಬಾಕಿಗಿಂತ ಹೆಚ್ಚಾಗಿದೆ. ಮೊತ್ತ ಮತ್ತು ಕೆಲಸದ ದಿನಾಂಕವನ್ನು ಪರಿಶೀಲಿಸಿ.',
    consent: 'ನೀವು ಒಪ್ಪಿದ ವಿವರಗಳನ್ನು ನಿಮ್ಮ ಸ್ವಂತ ಕೂಲಿ ಖಾತೆಯಲ್ಲಿ ದಾಖಲಿಸಲೇ?',
    welcome: 'ಶ್ರಮವಾಣಿಗೆ ಸ್ವಾಗತ. ಮೈಕ್ ಒತ್ತಿ ನಿಮ್ಮ ಕೆಲಸದ ಬಗ್ಗೆ ಹೇಳಿ ಅಥವಾ ನಿಮ್ಮ ಕೂಲಿ ಬಗ್ಗೆ ಕೇಳಿ.',
  },
};

/** Plain text for the UI and speech synthesizer. Amounts are already formatted by the ledger. */
export function phrase(lang, key, vars = {}) {
  const locale = String(lang || 'en').split(/[-_]/u)[0].toLowerCase();
  const catalog = Object.hasOwn(responses, locale) ? responses[locale] : responses.en;
  if (!Object.hasOwn(catalog, key)) return '';
  const values = {
    ...vars,
    total: vars.total ?? vars.earned ?? vars.wage ?? vars.balance ?? vars.received ?? '',
    detail: vars.detail ?? '',
  };
  return catalog[key].replace(/\{(\w+)\}/gu, (_, name) => String(values[name] ?? '')).replace(/\s+/gu, ' ').trim();
}
