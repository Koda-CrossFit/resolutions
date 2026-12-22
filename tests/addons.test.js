'use strict';

/**
 * Add-ons (backend 1.10.0, Kevin 12/8/2026: "Email + list on sheet"): each gym's optional extras on
 * the Add-ons tab, loaded from content/private/addons-2027.json by node dev/live.js addons-load. A
 * request add-on is asked for at sign-up or in the app, goes on the Add-on Requests tab and is
 * emailed to whoever runs it (its Notify Email, with a copy to the gym's owner; else the owner); a
 * link add-on just opens its page; an included one is only shown (both 1.11.0, Kevin 12/9/2026).
 * Notify addresses never leave the server.   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const ROOT = path.join(__dirname, '..');
const DAYS = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'days-2027.json'), 'utf8'));
const SETUP = { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] };
const NOW = '2026-12-08T10:00:00-07:00'; // before Day 1 (Jan 11, 2027)

// The people who run add-ons: these addresses must never be in a reply.
const NUTRITION = 'nutrition.coach@example.com';
const FRONT = 'frontdesk.downtown@example.com';
const DT_CONTACT = 'hello.downtown@example.com';
const SECRET = /nutrition\.coach@|frontdesk\.downtown@/;

const RECOVERY = 'Recovery pass (sauna + cold plunge), all 6 weeks';
const ROWS = [
  { gym: 'All', key: 'recovery-pass', addOn: RECOVERY, price: '$99', summary: 'Unlimited sauna and cold plunge for the six weeks.', details: ['- Book at the front desk', '• Towels included'] },
  { gym: 'downtown', key: 'nutrition-coaching', addOn: '1-on-1 nutrition coaching', price: '$125 for 6 weeks', button: 'Request coaching', summary: 'Three sessions with a coach.', notify: NUTRITION },
  { gym: 'Downtown', addOn: 'Extra open-gym sessions', price: 'Free', who: 'Members', notify: [FRONT] },
  { gym: 'Koda Downtown', key: 'massage', addOn: 'Massage, 30 minutes', price: '$45 per session', link: 'https://massage.example.com/book', button: 'Book a massage' },
  { gym: 'downtown', key: 'body-scan', addOn: 'InBody scan', price: '$25' },
  { gym: 'norman', key: 'recovery-pass', addOn: RECOVERY, show: false },
];

function world(settings, options) {
  const gas = createGas(options);
  gas.setNow(NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false, contact_email: 'hello@example.com' }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post };
}

function load(post, rows, extra) {
  return post(Object.assign({ action: 'adminAddOns', key: ADMIN, rows: rows || ROWS }, extra || {}));
}

/** The world most tests use: the add-ons loaded, Downtown with a contact email of its own. */
function loaded(settings, options) {
  const w = world(settings, options);
  const r = load(w.post);
  assert.equal(r.ok, true, r.error);
  assert.equal(w.post({ action: 'adminGymSet', key: ADMIN, gym: 'downtown', column: 'Contact Email', value: DT_CONTACT }).ok, true);
  return w;
}

function signUp(post, first, extra) {
  return post(Object.assign({
    action: 'register', gym: 'downtown', memberType: 'member', first, last: 'Adder', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1',
    shirt: 'tee', size: 'M', setup: SETUP,
  }, extra || {}));
}

function joined(post, first, extra) {
  const r = signUp(post, first, extra);
  assert.equal(r.ok, true, r.error);
  return r;
}

function row(gas, email) {
  return gas.rows('Participants').find((r) => r.Email === email);
}

function requests(gas) {
  return gas.rows('Add-on Requests').filter((r) => r.Key);
}

function setCell(gas, tab, match, header, value) {
  const sheet = gas.sheet(tab);
  const values = sheet.getDataRange().getValues();
  const head = values[0];
  const at = values.findIndex((r, i) => i > 0 && match(Object.fromEntries(head.map((h, j) => [h, r[j]]))));
  assert.ok(at > 0, 'no ' + tab + ' row');
  sheet.getRange(at + 1, head.indexOf(header) + 1).setValue(value);
  gas.state.cache.clear();
}

/** A row typed on the Add-ons tab by hand. */
function typeRow(gas, cells) {
  const sheet = gas.sheet('Add-ons');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.appendRow(head.map((h) => (cells[h] === undefined ? '' : cells[h])));
  gas.state.cache.clear();
}

const providerMail = (gas) => gas.state.mail.filter((m) => /Add-on request/.test(m.subject));

/* ------------------------------------------------------------------ loading the tab ---- */

test('adminAddOns: every row is checked first, all or nothing; errors name the row and field, never what’s in it; a dry run says what changes; the tab gets clean values', () => {
  const { gas, post } = world();
  const bad = load(post, [
    { gym: 'austin', addOn: 'Sauna' },
    { gym: 'okc', addOn: 'Sauna', link: 'http://sauna.example.com' },
    { gym: 'okc', addOn: 'Sauna', notify: 'sauna-desk' },
    { gym: 'okc', addOn: 'Sauna', who: 'VIPs only' },
    { gym: 'okc', addOn: 'Sauna', show: 'maybe' },
    { gym: 'okc', price: '$10' },
    { gym: 'okc', addOn: 'Sauna', sumary: 'typo' },
    { gym: 'okc', addOn: 'Sauna', key: 'Sauna Pass' },
    { gym: 'okc', addOn: 'Sauna', link: 'https://sauna.example.com', notify: 'desk@example.com' },
    { gym: 'okc', addOn: 'Sauna', summary: 'x'.repeat(161) },
    'not a row',
  ]);
  assert.deepEqual([bad.ok, bad.code], [false, 'rows']);
  assert.deepEqual(bad.errors.map((e) => /^row (\d+):/.exec(e)[1]), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
  assert.match(bad.errors[0], /^row 1: gym isn’t a gym id or name \(or All\)$/);
  assert.match(bad.errors[1], /^row 2: link isn’t a clean https:\/\/ link$/);
  assert.match(bad.errors[2], /^row 3: notify needs one to 5 valid email addresses$/);
  assert.match(bad.errors[3], /^row 4: who needs to be Everyone or Members$/);
  assert.match(bad.errors[4], /^row 5: show needs to be true or false$/);
  assert.match(bad.errors[5], /^row 6: addOn \(the name people see\) is missing$/);
  assert.match(bad.errors[6], /^row 7: has a field the tab doesn’t take \(sumary\)/);
  assert.match(bad.errors[7], /^row 8: key needs lower-case letters, digits and single dashes/);
  assert.match(bad.errors[8], /^row 9: notify is only for request add-ons/);
  assert.match(bad.errors[9], /^row 10: summary is longer than 160 characters$/);
  assert.match(bad.error, /^Nothing was written: 11 problems\. row 1: /);
  const text = JSON.stringify(bad);
  for (const value of ['austin', 'sauna.example.com', 'sauna-desk', 'VIPs', 'maybe', 'desk@example.com', 'Sauna Pass']) assert.ok(!text.includes(value), 'no values in errors: ' + value);
  assert.equal(requests(gas).length + gas.rows('Add-ons').length, 0, 'nothing written');
  // The same key twice in a gym's list (two All rows) can't both show.
  const dup = load(post, [{ gym: 'All', addOn: 'Sauna' }, { gym: 'okc', addOn: 'Sauna' }, { gym: 'All', addOn: 'Sauna!' }]);
  assert.deepEqual(dup.errors, ['row 3: key is the same as row 1’s for the same gym (give one a different key)']);

  const dry = load(post, ROWS, { dryRun: true });
  assert.deepEqual([dry.ok, dry.dryRun, dry.rows], [true, true, 6]);
  assert.equal(gas.rows('Add-ons').length, 0, 'a dry run writes nothing');
  assert.deepEqual(dry.byGym.downtown.added, ['recovery-pass', 'nutrition-coaching', 'extra-open-gym-sessions', 'massage', 'body-scan']);
  assert.deepEqual(dry.byGym.downtown.list.map((a) => [a.key, a.kind, a.who, a.notify]), [
    ['recovery-pass', 'request', 'Everyone', 'settings contact'],
    ['nutrition-coaching', 'request', 'Everyone', 'set'],
    ['extra-open-gym-sessions', 'request', 'Members', 'set'],
    ['massage', 'link', 'Everyone', ''],
    ['body-scan', 'request', 'Everyone', 'settings contact'],
  ]);
  assert.deepEqual([dry.byGym.norman.count, dry.byGym.norman.hidden, dry.byGym.okc.count], [0, ['recovery-pass'], 1]);

  const done = load(post);
  assert.deepEqual([done.ok, done.rows, done.dryRun], [true, 6, undefined]);
  const tab = gas.rows('Add-ons');
  assert.deepEqual(tab.map((r) => [r.Gym, r.Key, r.Who, r.Show]), [
    ['All', 'recovery-pass', '', ''], ['downtown', 'nutrition-coaching', '', ''], ['downtown', 'extra-open-gym-sessions', 'Members', ''],
    ['downtown', 'massage', '', ''], ['downtown', 'body-scan', '', ''], ['norman', 'recovery-pass', '', 'FALSE'],
  ]);
  assert.deepEqual([tab[0].Details, tab[1]['Notify Email'], tab[2]['Notify Email']], ['- Book at the front desk\n• Towels included', NUTRITION, FRONT]);
  assert.match(gas.rows('Log').find((l) => l.What === 'Add-ons loaded').Detail, /^6 rows · Iron View 1, OKC 1, Native 1, Norman 0, Downtown 5, Tulsa 1$/);

  // Loading again: a changed price, a removed add-on.
  const next = ROWS.filter((r) => r.key !== 'massage').map((r) => (r.key === 'nutrition-coaching' ? Object.assign({}, r, { price: '$150 for 6 weeks' }) : r));
  const again = load(post, next, { dryRun: true });
  assert.deepEqual([again.byGym.downtown.added, again.byGym.downtown.removed, again.byGym.downtown.changed], [[], ['massage'], ['nutrition-coaching']]);
  for (const r of [dry, done, again]) assert.ok(!SECRET.test(JSON.stringify(r)), 'no notify addresses in replies');
});

test('adminAddOns measures all of a field: an emoji at the 160th character doesn’t let a longer summary through; 160 characters with an emoji in them are kept as they are', () => {
  // (Re-review 12/11/2026: cleaned to 161 first, the emoji there went as half of one, and the rest went quietly.)
  const { gas, post } = world();
  const long = 'a'.repeat(160) + '📚 and the rest of the words';
  const bad = load(post, [{ gym: 'okc', addOn: 'Sauna' }, { gym: 'tulsa', addOn: 'Sauna', summary: long }]);
  assert.deepEqual([bad.ok, bad.code, bad.errors], [false, 'rows', ['row 2: summary is longer than 160 characters']]);
  assert.equal(gas.rows('Add-ons').length, 0, 'nothing written');
  const inside = 'a'.repeat(79) + '📚' + 'b'.repeat(79), atEnd = 'c'.repeat(158) + '📚';
  assert.deepEqual([inside.length, atEnd.length], [160, 160]);
  const good = load(post, [{ gym: 'okc', addOn: 'Sauna', summary: inside }, { gym: 'tulsa', addOn: 'Sauna', summary: atEnd }]);
  assert.equal(good.ok, true, good.error);
  assert.deepEqual(gas.rows('Add-ons').map((r) => r.Summary), [inside, atEnd]);
});

test('each gym’s list: All rows in sheet order, a gym’s own row in its place (Show FALSE hides it there), links kept as links; a row typed wrong is hidden or skipped and reported, never turned into a request', () => {
  const { gas, post } = loaded({}, { textKeepsApostrophe: true });
  const cfg = post({ action: 'config' }).config;
  const byGym = Object.fromEntries(cfg.gyms.map((g) => [g.id, g.addOns]));
  assert.deepEqual(byGym.downtown.map((a) => a.key), ['recovery-pass', 'nutrition-coaching', 'extra-open-gym-sessions', 'massage', 'body-scan']);
  assert.deepEqual([byGym.okc.map((a) => a.key), byGym.norman, byGym.tulsa.length], [['recovery-pass'], [], 1]);
  for (const a of byGym.downtown) assert.deepEqual(Object.keys(a), ['key', 'name', 'price', 'who', 'link', 'button', 'summary', 'details', 'kind']);
  assert.deepEqual(byGym.downtown[0], { key: 'recovery-pass', name: RECOVERY, price: '$99', who: 'Everyone', link: '', button: 'Request it', summary: 'Unlimited sauna and cold plunge for the six weeks.', details: ['Book at the front desk', 'Towels included'], kind: 'request' });
  assert.deepEqual(byGym.downtown[3], { key: 'massage', name: 'Massage, 30 minutes', price: '$45 per session', who: 'Everyone', link: 'https://massage.example.com/book', button: 'Book a massage', summary: '', details: [], kind: 'link' });
  assert.equal(byGym.downtown[1].button, 'Request coaching');

  // Typed on the tab by hand.
  typeRow(gas, { Gym: 'okc', 'Add-on': 'Bad link', Link: 'http://bad.example.com' });
  typeRow(gas, { Gym: 'okc', 'Add-on': 'Odd who', Who: 'VIPs' });
  typeRow(gas, { Gym: 'Austin', 'Add-on': 'Nowhere' });
  typeRow(gas, { Gym: 'okc', 'Add-on': 'Bad notify', 'Notify Email': 'nope' });
  typeRow(gas, { Gym: 'okc', 'Add-on': 'Plus one', Price: "'+$10", Show: 'TRUE' }); // a plain-text cell keeps the apostrophe
  typeRow(gas, { Gym: 'okc', Key: 'recovery-pass', 'Add-on': 'Second recovery' });
  typeRow(gas, { Gym: 'okc', Key: 'recovery-pass', 'Add-on': 'Third recovery' });
  const okc = post({ action: 'config' }).config.gyms.find((g) => g.id === 'okc').addOns;
  assert.deepEqual(okc.map((a) => [a.key, a.name, a.kind, a.price]), [
    ['recovery-pass', 'Second recovery', 'request', ''], ['bad-notify', 'Bad notify', 'request', ''], ['plus-one', 'Plus one', 'request', '+$10'],
  ]);
  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(s.addOnProblems, [
    'Add-ons row 8: Link isn’t a clean https:// link, so it’s hidden',
    'Add-ons row 9: Who isn’t Everyone or Members, so it’s hidden',
    'Add-ons row 10: Gym isn’t a gym (use a gym’s id or name, or All), so it’s skipped',
    'Add-ons row 11: Notify Email isn’t one or more valid addresses, so its requests go to the gym’s contact',
    'Add-ons row 14: the same Key as row 13 for the same gym, so it’s skipped',
  ]);
  assert.ok(!/nope|VIPs|Austin|bad\.example/.test(JSON.stringify(s.addOnProblems)));
  const list = post({ action: 'adminAddOnList', key: ADMIN });
  const okcList = list.gyms.find((g) => g.id === 'okc');
  assert.deepEqual(okcList.addOns.map((a) => [a.key, a.notify]), [['recovery-pass', 'settings contact'], ['bad-notify', 'invalid'], ['plus-one', 'settings contact']]);
  assert.deepEqual(okcList.hidden.map((h) => [h.key, h.why]), [['bad-link', 'Link isn’t a clean https:// link'], ['odd-who', 'Who isn’t Everyone or Members']]);
  assert.deepEqual(list.gyms.find((g) => g.id === 'norman').hidden, [{ key: 'recovery-pass', name: RECOVERY, why: 'Show is off' }]);
  assert.deepEqual(list.problems, s.addOnProblems);
});

/* ------------------------------------------------------------------ signing up with add-ons ---- */

test('sign-up with add-ons: the request rows and the Add-ons cell, then one email per address (requests to the same one together): each Notify Email, then the gym’s Contact Email with its own and a copy of the rest; a gym with none: Settings’; the welcome email lists them', () => {
  const { gas, post } = loaded({ welcome_email: true });
  const r = joined(post, 'Mia', { addOns: ['recovery-pass', 'nutrition-coaching', 'massage', 'extra-open-gym-sessions', 'body-scan', 'recovery-pass'] });
  assert.deepEqual(r.addOnRequests, [
    { key: 'recovery-pass', name: RECOVERY, price: '$99', status: 'sent' },
    { key: 'nutrition-coaching', name: '1-on-1 nutrition coaching', price: '$125 for 6 weeks', status: 'sent' },
    { key: 'extra-open-gym-sessions', name: 'Extra open-gym sessions', price: 'Free', status: 'sent' },
    { key: 'body-scan', name: 'InBody scan', price: '$25', status: 'sent' },
  ], 'the link add-on is dropped, the repeat ignored');
  assert.deepEqual(r.addOnsNotSaved, []);
  const id = r.me.person.id;
  const rows = requests(gas);
  assert.deepEqual(rows.map((x) => [x.Key, x.ID, x.Name, x.Email, x.Gym, x.Type, x.Price, x.Emailed]), [
    [id + '|downtown|recovery-pass', id, 'Mia Adder', 'mia@example.com', 'Downtown', 'Member', '$99', 'Sent'],
    [id + '|downtown|nutrition-coaching', id, 'Mia Adder', 'mia@example.com', 'Downtown', 'Member', '$125 for 6 weeks', 'Sent'],
    [id + '|downtown|extra-open-gym-sessions', id, 'Mia Adder', 'mia@example.com', 'Downtown', 'Member', 'Free', 'Sent'],
    [id + '|downtown|body-scan', id, 'Mia Adder', 'mia@example.com', 'Downtown', 'Member', '$25', 'Sent'],
  ]);
  assert.deepEqual(rows.map((x) => x['Sent To']), [DT_CONTACT, NUTRITION + ', copy to ' + DT_CONTACT, FRONT + ', copy to ' + DT_CONTACT, DT_CONTACT]);
  assert.equal(row(gas, 'mia@example.com')['Add-ons'], RECOVERY + ' ($99); 1-on-1 nutrition coaching ($125 for 6 weeks); Extra open-gym sessions (Free); InBody scan ($25)');
  assert.deepEqual(r.me.person.addOns.map((a) => [a.key, a.gym, a.at]).sort(), [['body-scan', 'downtown', '2026-12-08'], ['extra-open-gym-sessions', 'downtown', '2026-12-08'], ['nutrition-coaching', 'downtown', '2026-12-08'], ['recovery-pass', 'downtown', '2026-12-08']]);

  // Three emails (the gym's last, its own two and copies of the others together), all before the welcome email.
  const sent = providerMail(gas);
  assert.deepEqual(sent.map((m) => [m.to, m.subject]), [
    [NUTRITION, '[Downtown] Add-on request: 1-on-1 nutrition coaching · Mia Adder'],
    [FRONT, '[Downtown] Add-on request: Extra open-gym sessions · Mia Adder'],
    [DT_CONTACT, '[Downtown] Add-on requests (4) · Mia Adder'],
  ]);
  assert.ok(gas.state.mail.findIndex((m) => m.to === 'mia@example.com') > gas.state.mail.indexOf(sent[2]), 'the welcome email goes last');
  for (const m of sent) {
    assert.equal(m.replyTo, 'mia@example.com');
    assert.equal(m.name, 'Koda Downtown Resolutions');
    assert.match(m.htmlBody, /Mia Adder \(mia@example\.com\) at Koda Downtown \(Member\) asked for:/);
    assert.match(m.body, /Reply to this email to reach them\. Please confirm with Mia before billing or booking\./);
  }
  assert.match(sent[2].body, /- Recovery pass \(sauna \+ cold plunge\), all 6 weeks — \$99\n- InBody scan — \$25\n- 1-on-1 nutrition coaching — \$125 for 6 weeks\n- Extra open-gym sessions — Free\n/);
  for (const part of [sent[2].body, sent[2].htmlBody]) assert.match(part, /1-on-1 nutrition coaching and Extra open-gym sessions also went to the people who run them, so those are just so you know\./);
  for (const m of sent.slice(0, 2)) assert.doesNotMatch(m.body + m.htmlBody, /just so you know|also went/i, 'whoever runs one reads only about theirs');
  for (const m of sent) assert.doesNotMatch(m.body, /Notify Email|Contact Email|came to you/, 'no sheet talk in an email to a gym');
  const welcome = gas.state.mail.find((m) => m.to === 'mia@example.com').htmlBody;
  assert.match(welcome, /<b>Add-ons you asked for:<\/b><br>Recovery pass \(sauna \+ cold plunge\), all 6 weeks — \$99<br>1-on-1 nutrition coaching — \$125 for 6 weeks/);
  assert.match(welcome, /You’ll hear back by email about the details\. To cancel, email hello\.downtown@example\.com\./);
  assert.match(gas.rows('Log').find((l) => l.What === 'Signed up').Detail, / · Downtown · add-ons: Recovery pass .*, InBody scan$/);

  // With no Contact Email at the gym: Settings' contact_email, and the email says why.
  assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym: 'okc', column: 'Contact Email', value: '' }).ok, true);
  joined(post, 'Ola', { gym: 'okc', addOns: ['recovery-pass'] });
  assert.deepEqual(requests(gas).filter((x) => x.Email === 'ola@example.com').map((x) => x['Sent To']), ['hello@example.com (fallback)']);
  assert.match(providerMail(gas).find((m) => m.to === 'hello@example.com').body, /Please confirm with Ola before billing or booking\.\nKoda OKC has no working Contact Email on the Gyms tab, so this came to you\. It’s also listed on the Add-on Requests tab\./);
});

test('a Contact Email typed wrong on the sheet: the app and the gyms list show the address the mail does go to', () => {
  const { gas, post } = world();
  const contact = () => post({ action: 'config' }).config.gyms.find((g) => g.id === 'okc').contactEmail;
  const typed = (value) => setCell(gas, 'Gyms', (r) => r.Gym === 'okc', 'Contact Email', value);
  for (const value of ['owner@example', 'owner@example.com, front@example.com', 'The Owner <owner@example.com>']) {
    typed(value);
    assert.equal(contact(), 'hello@example.com', value);
  }
  typed(' Owner@Example.com ');
  assert.equal(contact(), 'owner@example.com');
});

/* ------------------------------------------------------------------ the gym owner's copy (1.11.0) ---- */

test('the gym’s owner gets a copy of a request somebody else runs: one of its own, saying so; none when the owner runs it, the gym has no Contact Email, or the person is a Test account', () => {
  const { gas, post } = loaded();
  const r = joined(post, 'Mia', { addOns: ['nutrition-coaching'] });
  assert.deepEqual(r.addOnRequests.map((a) => a.status), ['sent']);
  const [theirs, copy, more] = providerMail(gas);
  assert.equal(more, undefined);
  assert.deepEqual([theirs.to, copy.to, copy.subject, copy.replyTo, copy.name], [NUTRITION, DT_CONTACT, '[Downtown] Add-on request: 1-on-1 nutrition coaching · Mia Adder', 'mia@example.com', 'Koda Downtown Resolutions']);
  for (const part of [copy.body, copy.htmlBody]) {
    assert.match(part, /Mia Adder \(mia@example\.com\) at Koda Downtown \(Member\) asked for:/);
    assert.match(part, /Just so you know: this also went to the person who runs it, and they’ll reach out to Mia\. Replying to this email reaches Mia too\./);
    assert.doesNotMatch(part, /Please confirm|nutrition\.coach@/, 'nothing for them to do, and no address of whoever runs it');
  }
  // Two of them, run by two people: one copy of both.
  const pat = joined(post, 'Pat', { addOns: ['nutrition-coaching', 'extra-open-gym-sessions'] });
  const both = providerMail(gas).filter((m) => m.replyTo === 'pat@example.com');
  assert.deepEqual(both.map((m) => m.to), [NUTRITION, FRONT, DT_CONTACT]);
  assert.match(both[2].body, /Just so you know: these also went to the people who run them, and they’ll reach out to Pat\./);
  assert.equal(pat.addOnRequests.length, 2);
  // From the app later on, the same.
  const open = post({ action: 'requestAddOn', token: r.token, addOn: 'extra-open-gym-sessions' });
  assert.equal(open.status, 'sent');
  assert.deepEqual(providerMail(gas).slice(-2).map((m) => m.to), [FRONT, DT_CONTACT]);
  assert.equal(requests(gas).find((x) => x.Email === 'mia@example.com' && /open-gym/.test(x.Key))['Sent To'], FRONT + ', copy to ' + DT_CONTACT);

  // The owner runs it: one email, the usual one.
  assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym: 'downtown', column: 'Contact Email', value: 'Nutrition.Coach@Example.com' }).ok, true);
  joined(post, 'Own', { addOns: ['nutrition-coaching'] });
  const own = providerMail(gas).filter((m) => m.replyTo === 'own@example.com');
  assert.deepEqual(own.map((m) => m.to), [NUTRITION]);
  assert.match(own[0].body, /Reply to this email to reach them\. Please confirm with Own before billing or booking\./);
  assert.equal(requests(gas).find((x) => x.Email === 'own@example.com')['Sent To'], NUTRITION);
  // No Contact Email at the gym: no copy (Settings' contact isn't that gym's owner).
  assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym: 'downtown', column: 'Contact Email', value: '' }).ok, true);
  joined(post, 'Non', { addOns: ['nutrition-coaching'] });
  assert.deepEqual(providerMail(gas).filter((m) => m.replyTo === 'non@example.com').map((m) => m.to), [NUTRITION]);
  // A Test account's request emails nobody, the owner included.
  assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym: 'downtown', column: 'Contact Email', value: DT_CONTACT }).ok, true);
  assert.equal(post({ action: 'adminSetup', key: ADMIN, settings: { beta_start: '2026-12-07', beta_days: 7 } }).ok, true);
  const before = providerMail(gas).length;
  const tess = joined(post, 'Tess', { beta: true, addOns: ['nutrition-coaching'] });
  assert.deepEqual([tess.me.person.type, tess.addOnRequests[0].status, providerMail(gas).length], ['Test', 'test', before]);
});

test('a copy never gets in the way: the owner hears once whoever runs it has been sent it (a later resend included), and a copy that fails, or one past the hour’s emails, leaves the request Sent', () => {
  const { gas, post } = loaded();
  const statusOf = (email) => requests(gas).filter((x) => x.Email === email).map((x) => [x.Emailed, x['Sent To']]);
  // Whoever runs it couldn't be reached: the owner isn't told they were.
  gas.state.beforeMail = (mail) => {
    if (mail.to === NUTRITION) throw new Error('down');
  };
  assert.deepEqual(joined(post, 'Mia', { addOns: ['nutrition-coaching'] }).addOnRequests.map((a) => a.status), ['not_sent']);
  assert.deepEqual(providerMail(gas).map((m) => m.to), []);
  assert.deepEqual(statusOf('mia@example.com'), [['NOT SENT (see Log)', NUTRITION]]);
  gas.state.beforeMail = null;
  const dry = post({ action: 'adminAddOnResend', key: ADMIN, dryRun: true });
  assert.deepEqual(dry.requests.map((x) => x.to), ['set, copy to gym contact']);
  const sent = post({ action: 'adminAddOnResend', key: ADMIN, keys: dry.requests.map((x) => x.key) });
  assert.deepEqual([sent.ok, sent.sent, sent.notSent], [true, 1, 0]);
  assert.deepEqual(providerMail(gas).map((m) => m.to), [NUTRITION, DT_CONTACT]);
  assert.deepEqual(statusOf('mia@example.com'), [['Sent', NUTRITION + ', copy to ' + DT_CONTACT]]);

  // The copy fails: the request went out all the same, and Sent To only says what did.
  gas.state.beforeMail = (mail) => {
    if (mail.to === DT_CONTACT) throw new Error('down');
  };
  assert.deepEqual(joined(post, 'Bo', { addOns: ['nutrition-coaching'] }).addOnRequests.map((a) => a.status), ['sent']);
  assert.deepEqual(statusOf('bo@example.com'), [['Sent', NUTRITION]]);
  // (One of the owner's own in the same email does wait for it.)
  assert.deepEqual(joined(post, 'Cy', { addOns: ['nutrition-coaching', 'body-scan'] }).addOnRequests.map((a) => a.status), ['sent', 'not_sent']);
  gas.state.beforeMail = null;
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).addOnUnsent, ['Cy Adder <cy@example.com> · Downtown · InBody scan: NOT SENT (see Log)']);

  // One add-on email left in the hour: it goes to whoever runs it; the owner's own waits, its copy doesn't.
  gas.run((ctx) => {
    while (ctx.res27Count_('res27:aomail:' + ctx.res27HourKey_()) < 29) ctx.res27Bump_('res27:aomail:' + ctx.res27HourKey_(), 3700);
  });
  assert.deepEqual(joined(post, 'Di', { addOns: ['body-scan', 'nutrition-coaching'] }).addOnRequests.map((a) => a.status), ['held', 'sent']);
  const di = providerMail(gas).filter((m) => m.replyTo === 'di@example.com');
  assert.deepEqual(di.map((m) => m.to), [NUTRITION, DT_CONTACT]);
  assert.doesNotMatch(di[1].body, /InBody/, 'only the copy: the held one goes when it’s resent');
  assert.match(di[1].body, /Just so you know: this also went to the person who runs it/);
  assert.deepEqual(statusOf('di@example.com'), [['HELD (hourly limit)', DT_CONTACT], ['Sent', NUTRITION + ', copy to ' + DT_CONTACT]]);
});

/* ------------------------------------------------------------------ included add-ons (1.11.0) ---- */

test('an add-on priced “Included” (InBody scans at Native and Norman) is only shown: no button, no request, no email; the loader turns down a button or a Notify Email on one', () => {
  const { gas, post } = world({ welcome_email: true });
  const SCAN = { gym: 'native', addOn: 'InBody scan', price: 'Included', summary: 'An InBody body-composition scan at Koda Native is included in your challenge.' };
  const bad = load(post, [Object.assign({ button: 'Request it' }, SCAN), Object.assign({ notify: FRONT }, SCAN, { gym: 'norman' })]);
  assert.deepEqual([bad.ok, bad.errors], [false, [
    'row 1: button isn’t for an included add-on (there’s nothing to ask for, so it has none)',
    'row 2: notify is only for request add-ons (this one is included, so there’s nothing to ask for)',
  ]]);
  const rows = [
    { gym: 'All', key: 'coaching', addOn: 'Nutrition coaching', price: '$125', notify: NUTRITION }, SCAN,
    { gym: 'norman', addOn: 'InBody scan', price: 'included with your spot' },
    { gym: 'tulsa', addOn: 'DEXA scan', price: 'Included for new members', link: 'https://dexa.example.com/book' },
    { gym: 'okc', addOn: 'Towels', price: 'Not included' },
  ];
  const dry = load(post, rows, { dryRun: true });
  assert.deepEqual(dry.byGym.native.list.map((a) => [a.key, a.kind, a.notify]), [['coaching', 'request', 'set'], ['inbody-scan', 'included', '']]);
  assert.equal(load(post, rows).ok, true);
  const gym = (id) => post({ action: 'config' }).config.gyms.find((g) => g.id === id).addOns.filter((a) => a.key !== 'coaching').map((a) => [a.kind, a.button, a.link, a.price]);
  assert.deepEqual(gym('native'), [['included', '', '', 'Included']]);
  assert.deepEqual(gym('norman'), [['included', '', '', 'included with your spot']]);
  assert.deepEqual(gym('tulsa'), [['link', 'Learn more', 'https://dexa.example.com/book', 'Included for new members']], 'one with a Link still opens its page');
  assert.deepEqual(gym('okc'), [['request', 'Request it', '', 'Not included']]);

  // A page from before can still ask for it: nothing is written or sent, and the sign-up isn't refused.
  const nia = joined(post, 'Nia', { gym: 'native', addOns: ['inbody-scan', 'coaching'] });
  assert.deepEqual(nia.addOnRequests.map((a) => a.key), ['coaching']);
  assert.deepEqual(requests(gas).map((x) => x['Add-on']), ['Nutrition coaching']);
  const ask = post({ action: 'requestAddOn', token: nia.token, addOn: 'inbody-scan' });
  assert.deepEqual([ask.ok, ask.code], [false, 'addons']);
  assert.ok(!gas.state.mail.some((m) => /InBody/.test(m.subject + m.body + m.htmlBody)), 'nobody is emailed about it');
  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual([s.addOnRequests, s.addOnUnsent, s.addOnProblems], [['Native · Nutrition coaching: Nia Adder'], [], []]);
  const listed = post({ action: 'adminAddOnList', key: ADMIN }).gyms.find((g) => g.id === 'native').addOns;
  assert.deepEqual(listed.map((a) => [a.key, a.kind, a.notify, a.requests]), [['coaching', 'request', 'set', 1], ['inbody-scan', 'included', '', 0]]);
  const t = post({ action: 'adminAddOnTest', key: ADMIN, gym: 'native', addOn: 'inbody-scan' });
  assert.deepEqual([t.ok, t.code, t.error], [false, 'addons', 'That one is included: nothing is emailed for it.']);
});

test('sign-up add-ons the page shouldn’t have offered (unknown, hidden, members-only for a remote spot, too many) refuse the sign-up with code addons; nothing is written', () => {
  const { gas, post } = loaded();
  const changed = 'The add-ons at Downtown just changed. Take another look, then tap Create my account again.';
  for (const extra of [{ addOns: ['nope'] }, { addOns: 'recovery-pass' }, { addOns: [5] }, { addOns: ['x'.repeat(61)] },
    { memberType: 'remote', payment: 'card', addOns: ['extra-open-gym-sessions'] }]) {
    const r = signUp(post, 'Ned', extra);
    assert.deepEqual([r.code, r.error], ['addons', changed], JSON.stringify(extra));
  }
  const hidden = signUp(post, 'Ned', { gym: 'norman', addOns: ['recovery-pass'] });
  assert.deepEqual([hidden.code, hidden.error], ['addons', 'The add-ons at Norman just changed. Take another look, then tap Create my account again.']);
  assert.equal(row(gas, 'ned@example.com'), undefined);
  assert.equal(requests(gas).length, 0);
  // More than ten at once.
  const many = Array.from({ length: 11 }, (_, i) => ({ gym: 'okc', key: 'extra-' + i, addOn: 'Extra ' + i }));
  assert.equal(load(post, many).ok, true);
  assert.equal(signUp(post, 'Ned', { gym: 'okc', addOns: many.map((m) => m.key) }).code, 'addons');
  assert.equal(joined(post, 'Ned', { gym: 'okc', addOns: many.slice(0, 10).map((m) => m.key) }).addOnRequests.length, 10);
});

test('an add-on email that fails doesn’t stop the sign-up (NOT SENT, and the next ask from the app tries it again); past the hour’s add-on emails they wait (HELD), and addons-resend sends them', () => {
  const { gas, post } = loaded();
  gas.state.beforeMail = (mail) => {
    if (mail.to === NUTRITION) throw new Error('Service invoked too many times');
  };
  const mia = joined(post, 'Mia', { addOns: ['nutrition-coaching', 'recovery-pass'] });
  assert.deepEqual(mia.addOnRequests.map((a) => a.status), ['not_sent', 'sent']);
  assert.deepEqual(requests(gas).map((x) => x.Emailed), ['NOT SENT (see Log)', 'Sent']);
  assert.ok(gas.rows('Log').some((l) => l.What === 'Email not sent'), 'the reason is on the Log tab');
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).addOnUnsent, ['Mia Adder <mia@example.com> · Downtown · 1-on-1 nutrition coaching: NOT SENT (see Log)']);
  gas.state.beforeMail = null;
  const retry = post({ action: 'requestAddOn', token: mia.token, addOn: 'nutrition-coaching' });
  assert.deepEqual([retry.ok, retry.status, retry.already], [true, 'sent', undefined]);
  assert.equal(requests(gas).length, 2, 'no new row');
  assert.equal(requests(gas)[0].Emailed, 'Sent');
  const again = post({ action: 'requestAddOn', token: mia.token, addOn: 'nutrition-coaching' });
  assert.deepEqual([again.status, again.already], ['sent', true]);
  assert.equal(providerMail(gas).filter((m) => m.to === NUTRITION).length, 1, 'asking again sends nothing');

  // The hour's add-on emails are used up (30 for the whole app): saved, HELD.
  gas.run((ctx) => {
    for (let i = 0; i < 30; i++) ctx.res27Bump_('res27:aomail:' + ctx.res27HourKey_(), 3700);
  });
  const before = providerMail(gas).length;
  const bo = joined(post, 'Bo', { addOns: ['body-scan'] });
  assert.deepEqual(bo.addOnRequests.map((a) => a.status), ['held']);
  const zedUser = joined(post, 'Zed');
  const zed = post({ action: 'requestAddOn', token: zedUser.token, addOn: 'nutrition-coaching' });
  assert.equal(zed.status, 'held');
  assert.equal(providerMail(gas).length, before);
  assert.deepEqual(requests(gas).slice(2).map((x) => [x.Email, x.Emailed]), [['bo@example.com', 'HELD (hourly limit)'], ['zed@example.com', 'HELD (hourly limit)']]);
  assert.equal(gas.rows('Log').filter((l) => l.What === 'Add-on emails held').length, 1, 'logged once an hour');
  const zedAgain = post({ action: 'requestAddOn', token: zedUser.token, addOn: 'nutrition-coaching' });
  assert.deepEqual([zedAgain.status, zedAgain.already], ['held', undefined], 'still held: tried again, no new row');
  assert.equal(requests(gas).length, 4);

  // addons-resend: the list (where to, as a word), then send exactly that list.
  const dry = post({ action: 'adminAddOnResend', key: ADMIN, dryRun: true });
  assert.deepEqual(dry.requests.map((x) => [x.name, x.email, x.gym, x.addOn, x.emailed, x.to]), [
    ['Bo Adder', 'bo@example.com', 'downtown', 'InBody scan', 'HELD (hourly limit)', 'gym contact'],
    ['Zed Adder', 'zed@example.com', 'downtown', '1-on-1 nutrition coaching', 'HELD (hourly limit)', 'set, copy to gym contact'],
  ]);
  assert.equal(post({ action: 'adminAddOnResend', key: ADMIN, keys: [dry.requests[0].key] }).code, 'changed');
  const sent = post({ action: 'adminAddOnResend', key: ADMIN, keys: dry.requests.map((x) => x.key) });
  assert.deepEqual([sent.ok, sent.sent, sent.notSent, sent.people], [true, 2, 0, 2]);
  assert.deepEqual(requests(gas).map((x) => x.Emailed), ['Sent', 'Sent', 'Sent', 'Sent']);
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).addOnUnsent, []);
  for (const r of [dry, sent]) assert.ok(!SECRET.test(JSON.stringify(r)));
});

test('an Add-ons cell that can’t be written (Participants sorted by hand, a passing Sheets error) doesn’t undo the requests saved before it: they’re emailed, the welcome email and the reply list them, and the Log says so', () => {
  const { gas, post } = loaded({ welcome_email: true });
  const real = gas.context.res27WriteMirror_;
  gas.context.res27WriteMirror_ = () => {
    throw new Error('The row moved: busy');
  };
  let mia;
  try {
    mia = joined(post, 'Mia', { addOns: ['recovery-pass'] });
    assert.deepEqual(mia.addOnRequests.map((a) => [a.key, a.status]), [['recovery-pass', 'sent']]);
    assert.deepEqual(mia.addOnsNotSaved, []);
    assert.deepEqual(requests(gas).map((x) => [x.Email, x.Emailed]), [['mia@example.com', 'Sent']]);
    assert.deepEqual(providerMail(gas).map((m) => m.subject), ['[Downtown] Add-on request: ' + RECOVERY + ' · Mia Adder']);
    assert.match(gas.state.mail.find((m) => m.to === 'mia@example.com').htmlBody, /<b>Add-ons you asked for:<\/b><br>Recovery pass/);
    assert.equal(row(gas, 'mia@example.com')['Add-ons'], '', 'only the cell is behind');
    assert.deepEqual(gas.rows('Log').filter((l) => l.What === 'Add-ons cell not written').map((l) => [l.Who, l.Detail]), [['mia@example.com', 'The row moved: busy']]);
    assert.ok(!gas.rows('Log').some((l) => l.What === 'Add-ons not saved'));
    // The same from the app: saved and emailed, not an error.
    const ask = post({ action: 'requestAddOn', token: mia.token, addOn: 'body-scan' });
    assert.deepEqual([ask.ok, ask.status, ask.already, ask.addOns.length], [true, 'sent', undefined, 2]);
    assert.equal(providerMail(gas).length, 2);
  } finally {
    gas.context.res27WriteMirror_ = real;
  }
  // The cell catches up the next time their requests change.
  assert.equal(post({ action: 'requestAddOn', token: mia.token, addOn: 'nutrition-coaching' }).status, 'sent');
  assert.equal(row(gas, 'mia@example.com')['Add-ons'], RECOVERY + ' ($99); InBody scan ($25); 1-on-1 nutrition coaching ($125 for 6 weeks)');
});

/* ------------------------------------------------------------------ asking from the app ---- */

test('requestAddOn: checked against their gym and type now; a second ask is already: true; a cancelled one can be asked for again; limits per hour and per day; Removed people refused', () => {
  const { gas, post } = loaded();
  const mia = joined(post, 'Mia');
  const r = post({ action: 'requestAddOn', token: mia.token, addOn: 'Recovery-Pass ' });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual([r.status, r.already, r.test], ['sent', undefined, undefined]);
  assert.deepEqual(r.request, { key: 'recovery-pass', gym: 'downtown', name: RECOVERY, price: '$99', at: '2026-12-08' });
  assert.deepEqual(r.addOns, [r.request]);
  assert.equal(row(gas, 'mia@example.com')['Add-ons'], RECOVERY + ' ($99)');
  assert.equal(providerMail(gas).length, 1);
  assert.match(gas.rows('Log').find((l) => l.What === 'Asked for an add-on').Detail, /^Downtown · Recovery pass .* \(\$99\)$/);
  const twice = post({ action: 'requestAddOn', token: mia.token, addOn: 'recovery-pass' });
  assert.deepEqual([twice.ok, twice.status, twice.already, providerMail(gas).length, requests(gas).length], [true, 'sent', true, 1, 1]);
  assert.deepEqual(post({ action: 'me', token: mia.token }).me.person.addOns, [r.request]);

  const gone = 'That add-on isn’t offered any more.';
  for (const key of ['massage', 'nope', '', 'x'.repeat(61)]) assert.deepEqual([post({ action: 'requestAddOn', token: mia.token, addOn: key }).code], ['addons'], key);
  assert.equal(post({ action: 'requestAddOn', token: mia.token, addOn: 'massage' }).error, gone);
  const rex = joined(post, 'Rex', { memberType: 'remote', payment: 'card' });
  assert.equal(post({ action: 'requestAddOn', token: rex.token, addOn: 'extra-open-gym-sessions' }).code, 'addons', 'members only');

  // Billed "Cancelled" (by Kevin or the gym): it can be asked for again.
  setCell(gas, 'Add-on Requests', (x) => x.Email === 'mia@example.com', 'Billed', 'cancelled');
  assert.equal(row(gas, 'mia@example.com')['Add-ons'], RECOVERY + ' ($99)', 'the cell catches up at the next change');
  assert.deepEqual(post({ action: 'me', token: mia.token }).me.person.addOns, []);
  const anew = post({ action: 'requestAddOn', token: mia.token, addOn: 'recovery-pass' });
  assert.deepEqual([anew.status, anew.already, requests(gas).length], ['sent', undefined, 2]);
  assert.equal(row(gas, 'mia@example.com')['Add-ons'], RECOVERY + ' ($99)');

  // Five an hour per person...
  gas.run((ctx) => {
    for (let i = 0; i < 5; i++) ctx.res27Bump_('res27:ao:' + rex.me.person.id + ':' + ctx.res27HourKey_(), 3700);
  });
  const slow = post({ action: 'requestAddOn', token: rex.token, addOn: 'body-scan' });
  assert.deepEqual([slow.code, slow.error], ['slow', 'That’s a lot of requests at once. Please try again later, or email ' + DT_CONTACT + '.']);
  // ...and twenty rows a day (counted on the tab).
  const pam = joined(post, 'Pam');
  const sheet = gas.sheet('Add-on Requests');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  for (let i = 0; i < 20; i++) {
    const cells = { When: new Date('2026-12-08T09:00:00-07:00'), Key: pam.me.person.id + '|downtown|old-' + i, ID: pam.me.person.id, Email: 'pam@example.com', 'Add-on': 'Old ' + i, Type: 'Member', Billed: i ? '' : 'Cancelled' };
    sheet.appendRow(head.map((h) => (cells[h] === undefined ? '' : cells[h])));
  }
  assert.equal(post({ action: 'requestAddOn', token: pam.token, addOn: 'body-scan' }).code, 'slow');
  gas.setNow('2026-12-09T09:30:00-07:00');
  assert.equal(post({ action: 'requestAddOn', token: pam.token, addOn: 'body-scan' }).status, 'sent', 'a day later');

  setCell(gas, 'Participants', (x) => x.Email === 'rex@example.com', 'Status', 'Removed');
  assert.equal(post({ action: 'requestAddOn', token: rex.token, addOn: 'body-scan' }).code, 'inactive');
});

test('requestAddOn’s reply carries at, the server’s own clock after its row is written: a copy read before it is older, one read after it newer (sixth review 12/11/2026)', () => {
  const { gas, post } = loaded();
  const ada = joined(post, 'Ada');
  // The backend's own clock (Date.now, never the test date) one millisecond on at each read, so which read gave at shows.
  let now = Date.now();
  gas.context.__stepRead__ = () => (now += 1);
  vm.runInContext('var __realNow__ = Date.now; Date.now = function () { return __stepRead__(); };', gas.context);
  const realAdd = gas.context.res27AddRequests_;
  let wrote = 0;
  gas.context.res27AddRequests_ = function () { const out = realAdd.apply(this, arguments); wrote = now; return out; };
  try {
    const before = post({ action: 'me', token: ada.token });
    const asked = post({ action: 'requestAddOn', token: ada.token, addOn: 'recovery-pass' });
    assert.equal(asked.ok, true, asked.error);
    assert.deepEqual(asked.addOns.map((a) => a.key), ['recovery-pass']);
    assert.ok(wrote > 0, 'its row was written');
    assert.ok(asked.at > wrote, 'the clock read after its row was written: ' + (asked.at - wrote));
    assert.deepEqual(before.me.person.addOns, []);
    assert.ok(before.me.at < asked.at, 'the copy read before it is older');
    const after = post({ action: 'me', token: ada.token });
    assert.deepEqual(after.me.person.addOns, asked.addOns);
    assert.ok(after.me.at > asked.at, 'one read after it is newer');
  } finally {
    gas.context.res27AddRequests_ = realAdd;
    vm.runInContext('Date.now = __realNow__;', gas.context);
  }
});

test('requestAddOn’s at is taken after its row is written, just before its list is read again (seventh review 12/11/2026)', () => {
  const { gas, post } = loaded();
  const ada = joined(post, 'Ada');
  let now = Date.now();
  gas.context.__stepRead__ = () => (now += 1);
  vm.runInContext('var __realNow__ = Date.now; Date.now = function () { return __stepRead__(); };', gas.context);
  const realAdd = gas.context.res27AddRequests_;
  const realMine = gas.context.res27MyAddOns_;
  let wrote = 0;
  const lists = []; // the clock as each list of their add-ons was read
  gas.context.res27AddRequests_ = function () { const out = realAdd.apply(this, arguments); wrote = now; return out; };
  gas.context.res27MyAddOns_ = function () { lists.push(now); return realMine.apply(this, arguments); };
  try {
    const asked = post({ action: 'requestAddOn', token: ada.token, addOn: 'recovery-pass' });
    assert.equal(asked.ok, true, asked.error);
    assert.deepEqual(asked.addOns.map((a) => a.key), ['recovery-pass']);
    assert.ok(wrote > 0, 'its row was written');
    const again = lists.filter((t) => t >= wrote);
    assert.equal(again.length, 1, 'the list read again after the write: ' + JSON.stringify([wrote, lists]));
    assert.ok(asked.at > wrote, 'after the write: ' + (asked.at - wrote));
    assert.equal(asked.at, again[0], 'just before the list was read again (not once it was read)');
  } finally {
    gas.context.res27AddRequests_ = realAdd;
    gas.context.res27MyAddOns_ = realMine;
    vm.runInContext('Date.now = __realNow__;', gas.context);
  }
});

test('a Test account’s requests are saved (Type Test) but never emailed, and say so; leaving Test deletes them; purge-tests deletes a test account’s requests, only rows whose Key and Email agree', () => {
  const { gas, post } = loaded({ welcome_email: true, beta_start: '2026-12-07', beta_days: 7 });
  const tess = joined(post, 'Tess', { beta: true, addOns: ['recovery-pass'] });
  assert.deepEqual(tess.addOnRequests.map((a) => a.status), ['test']);
  const r = post({ action: 'requestAddOn', token: tess.token, addOn: 'body-scan' });
  assert.deepEqual([r.ok, r.status, r.test, r.already], [true, 'test', true, undefined]);
  assert.deepEqual(post({ action: 'requestAddOn', token: tess.token, addOn: 'body-scan' }).already, true);
  assert.deepEqual(requests(gas).map((x) => [x.Type, x.Emailed, x['Sent To']]), [['Test', 'Test: not sent', ''], ['Test', 'Test: not sent', '']]);
  assert.equal(providerMail(gas).length, 0, 'nobody was emailed');
  assert.match(gas.state.mail.find((m) => m.to === 'tess@example.com').htmlBody, /This is a test account, so nobody was emailed\./);
  assert.equal(row(gas, 'tess@example.com')['Add-ons'], '', 'Test rows aren’t in the cell');
  assert.equal(post({ action: 'me', token: tess.token }).me.person.addOns.length, 2, 'but the tester sees them');
  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual([s.addOnRequests, s.addOnUnsent, s.gyms.find((g) => g.id === 'downtown').requests], [[], [], 0]);

  // end-beta keep: set-type off Test deletes their practice requests.
  const kept = post({ action: 'adminSetType', key: ADMIN, email: 'tess@example.com', participantType: 'Member', clearPractice: true });
  assert.equal(kept.cleared.addOns, 2);
  assert.equal(requests(gas).length, 0);
  assert.deepEqual(post({ action: 'me', token: tess.token }).me.person.addOns, []);

  // purge-tests: Uma's two go; a row with her ID but someone else's email (fixed by hand) stays.
  const uma = joined(post, 'Uma', { beta: true, addOns: ['recovery-pass', 'body-scan'] });
  const mia = joined(post, 'Mia', { addOns: ['recovery-pass'] });
  const sheet = gas.sheet('Add-on Requests');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const odd = { When: new Date(), Key: uma.me.person.id + '|downtown|extra', ID: uma.me.person.id, Email: 'uma.other@example.com', 'Add-on': 'Extra', Type: 'Test' };
  sheet.appendRow(head.map((h) => (odd[h] === undefined ? '' : odd[h])));
  const dry = post({ action: 'adminPurgeTests', key: ADMIN, dryRun: true });
  assert.deepEqual(dry.leftAlone, ['Add-on Requests row 5 (ID ' + uma.me.person.id + ', uma.other@example.com) kept: its email isn’t uma@example.com']);
  const purged = post({ action: 'adminPurgeTests', key: ADMIN });
  assert.equal(purged.ok, true, purged.error);
  assert.equal(purged.removed.addonrequests, 2);
  assert.deepEqual(requests(gas).map((x) => x.Email), ['mia@example.com', 'uma.other@example.com']);
  assert.equal(mia.addOnRequests[0].status, 'sent');
});

test('someone moved to Test after their request’s email failed: off the summary’s lists and counts, and addons-resend leaves them out (a Test account never emails the people who run add-ons); back off Test, it counts again', () => {
  const { gas, post } = loaded();
  gas.state.beforeMail = (mail) => {
    if (mail.to === NUTRITION) throw new Error('Service invoked too many times');
  };
  joined(post, 'Tess', { addOns: ['nutrition-coaching'] });
  gas.state.beforeMail = null;
  const unsent = ['Tess Adder <tess@example.com> · Downtown · 1-on-1 nutrition coaching: NOT SENT (see Log)'];
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).addOnUnsent, unsent);
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'tess@example.com', participantType: 'Test' }).ok, true);
  assert.deepEqual(requests(gas).map((x) => [x.Type, x.Emailed]), [['Member', 'NOT SENT (see Log)']], 'the row keeps the Type it was made with');

  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual([s.addOnRequests, s.addOnUnsent, s.gyms.find((g) => g.id === 'downtown').requests], [[], [], 0]);
  const listed = post({ action: 'adminAddOnList', key: ADMIN }).gyms.find((g) => g.id === 'downtown').addOns.find((a) => a.key === 'nutrition-coaching');
  assert.equal(listed.requests, 0);
  const dry = post({ action: 'adminAddOnResend', key: ADMIN, dryRun: true });
  assert.deepEqual([dry.ok, dry.requests], [true, []]);
  const sent = post({ action: 'adminAddOnResend', key: ADMIN, keys: [] });
  assert.deepEqual([sent.ok, sent.sent, sent.notSent, sent.people], [true, 0, 0, 0]);
  assert.equal(providerMail(gas).length, 0, 'nobody was emailed');

  // Back to Member: the request is theirs again, and still waits to go.
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'tess@example.com', participantType: 'Member', clearPractice: true }).ok, true);
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).addOnUnsent, unsent);
});

/* ------------------------------------------------------------------ the summary, admin, privacy ---- */

test('the summary lists requests by gym and add-on (not Test, cancelled or Removed) and counts them per gym; adminAddOnList says where requests go as a word; addons-test sends one sample marked TEST', () => {
  const { gas, post } = loaded();
  joined(post, 'Mia', { addOns: ['recovery-pass', 'nutrition-coaching'] });
  joined(post, 'Rex', { memberType: 'remote', payment: 'card', addOns: ['recovery-pass'] });
  joined(post, 'Ola', { gym: 'okc', addOns: ['recovery-pass'] });
  joined(post, 'Cal', { addOns: ['body-scan'] });
  setCell(gas, 'Add-on Requests', (x) => x.Email === 'cal@example.com', 'Billed', 'Cancelled');
  joined(post, 'Rae', { addOns: ['body-scan'] });
  setCell(gas, 'Participants', (x) => x.Email === 'rae@example.com', 'Status', 'Removed');
  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(s.addOnRequests, [
    'OKC · ' + RECOVERY + ': Ola Adder',
    'Downtown · ' + RECOVERY + ': Mia Adder, Rex Adder',
    'Downtown · 1-on-1 nutrition coaching: Mia Adder',
  ]);
  assert.deepEqual(s.gyms.map((g) => [g.id, g.addOns, g.requests]), [['ironview', 1, 0], ['okc', 1, 1], ['native', 1, 0], ['norman', 0, 0], ['downtown', 5, 3], ['tulsa', 1, 0]]);
  assert.deepEqual(s.addOnUnsent, []);

  const list = post({ action: 'adminAddOnList', key: ADMIN });
  assert.deepEqual(list.gyms.find((g) => g.id === 'downtown').addOns.map((a) => [a.key, a.kind, a.notify, a.requests]), [
    ['recovery-pass', 'request', 'gym contact', 2], ['nutrition-coaching', 'request', 'set, copy to gym contact', 1], ['extra-open-gym-sessions', 'request', 'set, copy to gym contact', 0], ['massage', 'link', '', 0], ['body-scan', 'request', 'gym contact', 0],
  ]);
  assert.deepEqual(list.gyms.find((g) => g.id === 'okc').addOns.map((a) => a.notify), ['settings contact']);

  const before = requests(gas).length;
  const t = post({ action: 'adminAddOnTest', key: ADMIN, gym: 'Downtown', addOn: 'nutrition-coaching' });
  assert.deepEqual(t, { ok: true, gym: 'downtown', addOn: 'nutrition-coaching', name: '1-on-1 nutrition coaching', to: 'set, copy to gym contact', sent: 2, failed: 0 });
  const [sample, copy] = gas.state.mail.slice(-2);
  assert.deepEqual([sample.to, sample.subject], [NUTRITION, '[TEST] [Downtown] Add-on request: 1-on-1 nutrition coaching · Sample Person']);
  // The gym's copy is a sample of what its owner gets (1.11.0).
  assert.deepEqual([copy.to, copy.subject], [DT_CONTACT, sample.subject]);
  assert.match(copy.body, /^This is a test.*\n\n[\s\S]*Just so you know: this also went to the person who runs it, and they’ll reach out to the person who asked\.$/);
  assert.doesNotMatch(copy.body, /Please confirm|Sample too|on file/);
  // Its readers run the add-on: plain words, and no promise that a reply reaches a made-up person (1.10.1).
  assert.match(sample.body, /^This is a test, so you can see what a request looks like\. Nobody asked for anything, and there’s nothing to do\./);
  for (const part of [sample.body, sample.htmlBody]) {
    assert.match(part, /On a real one, your reply goes straight to the person who asked\. Please confirm with them before billing or booking\./);
    assert.doesNotMatch(part, /live\.js|Reply to this email to reach them|confirm with Sample/);
  }
  assert.equal(requests(gas).length, before, 'nothing written');
  assert.equal(post({ action: 'adminAddOnTest', key: ADMIN, gym: 'norman', addOn: 'recovery-pass' }).to, 'settings contact', 'a hidden one can be tried too');
  assert.equal(post({ action: 'adminAddOnTest', key: ADMIN, gym: 'downtown', addOn: 'massage' }).code, 'addons', 'a link add-on emails nobody');
  assert.equal(post({ action: 'adminAddOnTest', key: ADMIN, gym: 'downtown', addOn: 'nope' }).code, 'addons');
});

test('privacy: no reply ever carries a Notify Email address (config, me, sign-up, requestAddOn, the admin actions and the summary)', () => {
  const { gas, post } = loaded({ beta_start: '2026-12-07', beta_days: 7 });
  const replies = [];
  const keep = (r) => {
    replies.push(r);
    return r;
  };
  const mia = keep(joined(post, 'Mia', { addOns: ['nutrition-coaching'] }));
  keep(post({ action: 'config' }));
  keep(post({ action: 'me', token: mia.token }));
  keep(post({ action: 'login', email: 'mia@example.com', password: 'secret1' }));
  keep(post({ action: 'requestAddOn', token: mia.token, addOn: 'extra-open-gym-sessions' }));
  keep(post({ action: 'requestAddOn', token: mia.token, addOn: 'extra-open-gym-sessions' }));
  const tess = keep(joined(post, 'Tess', { beta: true, addOns: ['nutrition-coaching'] }));
  keep(post({ action: 'requestAddOn', token: tess.token, addOn: 'extra-open-gym-sessions' }));
  keep(load(post, ROWS, { dryRun: true }));
  keep(load(post, ROWS));
  keep(load(post, [{ gym: 'downtown', addOn: 'x', notify: NUTRITION + ', ' + FRONT + ', not-valid' }]));
  keep(post({ action: 'adminAddOnList', key: ADMIN }));
  keep(post({ action: 'adminSummary', key: ADMIN }));
  keep(post({ action: 'adminGymSet', key: ADMIN, gym: 'downtown', column: 'Notes', value: 'Kevin’s note' }));
  keep(post({ action: 'adminAddOnTest', key: ADMIN, gym: 'downtown', addOn: 'nutrition-coaching' }));
  gas.state.beforeMail = () => {
    throw new Error('down');
  };
  keep(joined(post, 'Bo', { addOns: ['nutrition-coaching'] }));
  gas.state.beforeMail = null;
  const dry = keep(post({ action: 'adminAddOnResend', key: ADMIN, dryRun: true }));
  keep(post({ action: 'adminAddOnResend', key: ADMIN, keys: dry.requests.map((x) => x.key) }));
  for (const r of replies) {
    assert.ok(r.ok !== undefined, JSON.stringify(r).slice(0, 200));
    assert.ok(!SECRET.test(JSON.stringify(r)), 'a notify address in: ' + JSON.stringify(r).slice(0, 300));
  }
  assert.ok(requests(gas).some((x) => x['Sent To'] === NUTRITION + ', copy to ' + DT_CONTACT), 'it is on the sheet, where it belongs');
});
