import assert from 'node:assert/strict';
import test from 'node:test';
import { interpret, phrase, readQuantity } from '../web/speech.mjs';

const monday = new Date(2026, 10, 30, 10);
const note = (text, lang = 'en') => interpret(text, lang, monday);

test('the original Telugu-English shift asks for the missing employer', () => {
  const result = note('Nenu ee roju enimidi gantalu pani chesanu. Na coolie ₹700. Naaku ₹400 icharu.', 'te-IN');
  assert.deepEqual(result, {
    intent: 'work',
    fields: { date: '2026-11-30', hours: 8, wage: 700, received: 400 },
  });
});

test('the Ramesh example and its later payment produce two distinct drafts', () => {
  const shift = note('Nenu today Ramesh site lo eight hours work chesanu. Eight hundred wage, five hundred icharu.');
  assert.deepEqual(shift.fields, { employer: 'Ramesh', site: 'Ramesh site', date: '2026-11-30', hours: 8, wage: 800, received: 500 });
  const later = note('Ramesh paid me another two hundred rupees today.');
  assert.equal(later.intent, 'payment');
  assert.equal(later.fields.amount, 200);
  assert.equal(later.fields.employer, 'Ramesh');
});

test('a Telugu locative joined to a name still links work, later payments, and balance queries', () => {
  const shift = note('నేను ఈరోజు రవిదగ్గర ఎనిమిది గంటలు పనిచేశాను కూలీ ఏడు వందల రూపాయలు నాలుగు వందల రూపాయలు అందాయి', 'te');
  const pay = note('రవి నాకు మరో రెండు వందల రూపాయలు ఇచ్చారు', 'te');
  assert.equal(shift.fields.employer, 'రవి');
  assert.equal(pay.fields.employer, shift.fields.employer);
  assert.equal(note('రవిదగ్గర నాకు ఎంత బాకీ ఉంది?', 'te').fields.employer, shift.fields.employer);
  assert.equal(note('సురేష్‌ దగ్గర పని చేశాను'.replace('\u200c', ''), 'te').fields.employer, 'సురేష్');
  assert.equal(note('అనితగారివద్ద పని చేశాను', 'te').fields.employer, 'అనిత');
});

const languageExamples = [
  ['en', 'Ramesh', "Today I worked eight hours at Ramesh's site. My wage was seven hundred rupees and I received four hundred."],
  ['te', 'రమేష్', 'ఈరోజు రమేష్ దగ్గర ఎనిమిది గంటలు పని చేశాను. కూలీ ఏడు వందలు. నాలుగు వందలు ఇచ్చారు.'],
  ['hi', 'रमेश', 'आज रमेश के यहाँ आठ घंटे काम किया। मज़दूरी सात सौ रुपये थी, चार सौ मिले।'],
  ['ta', 'ரமேஷ்', 'இன்று ரமேஷிடம் எட்டு மணி நேரம் வேலை செய்தேன். கூலி எழுநூறு ரூபாய். நானூறு ரூபாய் கிடைத்தது.'],
  ['kn', 'ರಮೇಶ್', 'ಇಂದು ರಮೇಶ್ ಬಳಿ ಎಂಟು ಗಂಟೆ ಕೆಲಸ ಮಾಡಿದೆ. ಕೂಲಿ ಏಳುನೂರು ರೂಪಾಯಿ. ನಾಲ್ಕುನೂರು ಸಿಕ್ಕಿತು.'],
];
for (const [lang, employer, text] of languageExamples) {
  test(lang + ' shift separates hours, agreed wages, and money actually received', () => {
    const result = note(text, lang);
    assert.equal(result.intent, 'work');
    assert.equal(result.fields.employer, employer);
    assert.equal(result.fields.hours, 8);
    assert.equal(result.fields.wage, 700);
    assert.equal(result.fields.received, 400);
    assert.equal(result.fields.date, '2026-11-30');
  });
}

test('a payer named before a regional-language amount stays attached to that payment', () => {
  for (const [lang, employer, text] of [
    ['te', 'రమేష్', 'రమేష్ నాకు రెండు వందల రూపాయలు ఇచ్చారు.'],
    ['hi', 'रमेश', 'रमेश ने मुझे २०० रुपये दिए।'],
    ['ta', 'ரமேஷ்', 'ரமேஷ் இருநூறு ரூபாய் கொடுத்தார்.'],
    ['kn', 'ರಮೇಶ್', 'ರಮೇಶ್ ನನಗೆ ಇನ್ನೂರು ರೂಪಾಯಿ ಕೊಟ್ಟರು.'],
  ]) {
    const result = note(text, lang);
    assert.equal(result.intent, 'payment');
    assert.equal(result.fields.employer, employer);
    assert.equal(result.fields.amount, 200);
  }
});

test('places, due dates, overtime hours and extra pay retain separate meanings', () => {
  const { fields } = note('I worked for Ramesh at the canal site yesterday, eight hours, wage ₹700, received ₹400, two hours of overtime. Overtime pay ₹100 due tomorrow.');
  assert.deepEqual(fields, {
    employer: 'Ramesh', site: 'canal site', date: '2026-11-29', due: '2026-12-01',
    hours: 8, wage: 700, received: 400, overtimeHours: 2, overtimePay: 100,
  });
  const other = note('On 29 November 2026 I worked 8 hours for Ramesh. Wage ₹1,500, paid ₹1,000. Due on December 2.');
  assert.equal(other.fields.wage, 1500);
  assert.equal(other.fields.due, '2026-12-02');
  assert.equal(note('Worked on 31 February 2026, wage 300.').intent, 'unknown');
});

test('money can be zero, decimal, spelled out, or written with local digits', () => {
  const examples = [
    ['nothing', 0], ['one lakh twenty thousand five hundred', 120500], ['eight hundred', 800],
    ['aath sau', 800], ['enimidi vandalu', 800], ['నీళ్ళు', null], ['1,23,456.75', 123456.75],
    ['७०० रुपये', 700], ['౭౦౦', 700], ['௭௦௦', 700], ['೭೦೦', 700],
    ['eight and a half hours', 8.5], ['eight point five', 8.5],
    ['seven hundred rupees and fifty paise', 700.5], ['one or two', null], ['-500', null],
    ['a big number', null], ['12.345', null], ['', null],
  ];
  for (const [input, expected] of examples) assert.equal(readQuantity(input), expected, input);
});

test('ambiguous, missing, incompatible, and negative amounts do not become a definite wage or receipt', () => {
  const examples = [
    ['Worked for Sita, wage 500 or 800.', 'wage'],
    ['Worked for Sita, wage 500, wage 800.', 'wage'],
    ['Worked for Sita, received minus 300.', 'received'],
    ['Worked for Sita, received -300.', 'received'],
    ['Worked for Sita, wage ₹1,50.', 'wage'],
    ['Worked for Sita, I have not received 300.', 'received'],
    ['Worked for Sita.', 'received'],
  ];
  for (const [input, field] of examples) assert.equal(note(input).fields[field], undefined, input);
  assert.equal(note('I worked eight hours for Sita. No payment yet.').fields.received, 0);
  assert.equal(note('how is the weather').intent, 'unknown');
});

test('clear corrections revise the requested value, while unrelated yes-prefixed text cannot confirm', () => {
  const corrected = note('No, I received ₹600, not ₹500.');
  assert.deepEqual(corrected, { intent: 'command', command: 'correct', fields: { received: 600 } });
  for (const confirm of ['yes', 'అవును', 'हाँ', 'ஆமாம்', 'ಹೌದು']) {
    assert.equal(note(confirm).command, 'yes');
  }
  for (const text of ['yes but the amount is wrong', 'yesterday', 'yes maybe', 'I cannot confirm']) {
    assert.notEqual(note(text).command, 'yes');
  }
  assert.equal(note('Cancel.').command, 'cancel');
  assert.equal(note('అవును, నమోదు చేయి.').command, 'save');
});

test('queries retain employer and period, including previously unseen employer names', () => {
  for (const text of ['How much does Anita still owe me?', 'How much is pending from Anita?', "What is Anita's outstanding balance?"]) {
    const result = note(text);
    assert.equal(result.intent, 'query', text);
    assert.equal(result.fields.employer, 'Anita', text);
    assert.equal(result.query, 'balance');
  }
  const unknownEmployer = note('How much does Mrinal Sen owe me this month?');
  assert.equal(unknownEmployer.fields.employer, 'Mrinal Sen');
  assert.equal(unknownEmployer.period, 'month');
  assert.equal(note("Show Anita's work history.").fields.employer, 'Anita');
  assert.equal(note('How much did I earn with Anita this month?').fields.employer, 'Anita');
  for (const [text, employer] of [
    ['अनीता से मुझे कितना बकाया है?', 'अनीता'],
    ['అనిత దగ్గర నాకు ఎంత బాకీ ఉంది?', 'అనిత'],
    ['அனிதாவிடம் எவ்வளவு பாக்கி?', 'அனிதா'],
    ['ಅನಿತಾ ಅವರಿಂದ ಎಷ್ಟು ಕೂಲಿ ಬಾಕಿ?', 'ಅನಿತಾ'],
  ]) assert.equal(note(text).fields.employer, employer);
  assert.equal(note('How much is pending from my employer?').intent, 'unknown');
  assert.equal(note('How much did I earn last month?').intent, 'unknown');
  assert.equal(note('How much did I earn yesterday?').intent, 'unknown');
  assert.equal(note('How many days did I work last week?').period, 'lastWeek');
  assert.equal(note('How much did I earn this week?').query, 'earnings');
  assert.equal(note('How much have I received today?').query, 'received');
  assert.equal(note('Did I receive my full wages?').query, 'balance');
  assert.equal(note('Show work history for Sita').query, 'history');
});

test('spoken confirmations include the selected employer and every amount in all five languages', () => {
  const keys = 'askEmployer askHours askWage askReceived askAmount confirmWork confirmPayment saved cancelled unknown repeatAmount noMatch chooseShift balance earnings received days empty listen retry correct help history overpay consent welcome'.split(' ');
  const vars = { employer: 'Anita', date: '2026-11-29', hours: 8, total: '₹810', received: '₹510', amount: '₹200', balance: '₹300', days: 1, detail: 'Anita' };
  for (const [locale] of languageExamples) {
    const lang = locale + '-IN';
    for (const key of keys) assert.ok(phrase(lang, key, vars).length > 2, lang + '/' + key);
    const confirm = phrase(lang, 'confirmWork', vars);
    for (const word of ['Anita', '2026-11-29', '8', '₹810', '₹510', '₹300']) assert.ok(confirm.includes(word));
    const payment = phrase(lang, 'confirmPayment', vars);
    for (const word of ['Anita', '₹200', '₹300']) assert.ok(payment.includes(word));
    assert.ok(!confirm.includes('{'));
  }
});
