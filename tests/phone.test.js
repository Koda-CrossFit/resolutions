'use strict';

/**
 * The phone number on the sign-up (backend 1.18.0, app 1.13.0). Kevin, 12/22/2026: "I'd like to have
 * phone number in the registration for anyone signing up going forward". Everyone signing up gives one;
 * it goes in the Participants Phone column, next to Email, and nowhere else. The people signed up
 * before it have a blank cell.   node --test "tests/*.test.js"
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
const SETUP = { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: ['Riley'] };
const RULE = 'Please check your phone number: 10 digits, starting with the area code. Outside the US, start with + and the country code.';
const OLD_PAGE = 'We ask for a phone number now. Reload this page, then tap Create my account again (your answers are saved).';

function world(settings, at) {
  const gas = createGas();
  gas.setNow(at || '2026-12-28T10:00:00-07:00');
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post };
}

/** A sign-up at Iron View. Pass phone: undefined for a page from before it (it sends no phone at all). */
function signUp(post, first, extra) {
  const body = Object.assign({
    action: 'register', gym: 'ironview', memberType: 'member', first, last: 'Ringer', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1',
    shirt: 'tee', size: 'M', setup: SETUP,
  }, extra || {});
  if (body.phone === undefined) delete body.phone;
  return post(body);
}

function joined(post, first, extra) {
  const r = signUp(post, first, extra);
  assert.equal(r.ok, true, r.error);
  return r;
}

const heads = (gas) => { const s = gas.sheet('Participants'); return s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(String); };
const row = (gas, first) => gas.rows('Participants').find((r) => r['First Name'] === first);
const gymSet = (post, column, value) => assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym: 'ironview', column, value }).ok, true);

// What people type, and how it's kept.
const GOOD = [
  ['3035550123', '(303) 555-0123'],
  ['303-555-0123', '(303) 555-0123'],
  ['(303) 555-0123', '(303) 555-0123'],
  ['(303)555-0123', '(303) 555-0123'],
  ['303.555.0123', '(303) 555-0123'],
  ['303 555 0123', '(303) 555-0123'],
  ['303/555-0123', '(303) 555-0123'],
  ['  303-555-0123  ', '(303) 555-0123'],
  ['1-303-555-0123', '(303) 555-0123'],
  ['13035550123', '(303) 555-0123'],
  ['+13035550123', '(303) 555-0123'], // as Chrome and iPhones fill it in
  ['+1 (303) 555-0123', '(303) 555-0123'],
  ['+1.405.555.0199', '(405) 555-0199'],
  ['\u202a(303)\u00a0555-0123\u202c', '(303) 555-0123'], // from an iPhone's Contacts: hidden marks and a no-break space
  ['303\u2011555\u20110123', '(303) 555-0123'], // no-break hyphens
  ['303\u2013555\u20130123', '(303) 555-0123'], // the long dashes a phone swaps in
  ['３０３－５５５－０１２３', '(303) 555-0123'], // full-width
  [3035550123, '(303) 555-0123'],
  ['+44 7911 123456', '+447911123456'],
  ['+44 (0)7911 123456', '+4407911123456'],
  ['+52 55 1234 5678', '+525512345678'],
  ['+45 32 12 34 56', '+4532123456'], // (10 digits too, and Denmark's)
  ['+303-555-0123', '(303) 555-0123'], // a stray +, no 1: from around our gyms, so ours
  ['+720 555 0123', '(720) 555-0123'],
  ['+405.555.0199', '(405) 555-0199'],
  ['+9185550199', '(918) 555-0199'],
];

// Not a phone number we can use.
const BAD = ['', '   ', 'none', 'n/a', '555-0123', '303-555-012', '303-555-01234', '0', '000-000-0000', '123-456-7890', '103-555-0123', '303-155-0123', '303-055-0123', '2-303-555-0123',
  '303-555-0123 x12', '303-555-0123 ext 4', 'call 303-555-0123', 'pat@example.com', 'https://example.com', '=1+1', '303-555-0123 or 405-555-0199', '+', '+1', '+1 555 0123', '+1 103 555 0123',
  '++13035550123', '303+5550123', '0044 7911 123456', '+44 123', '+4479111234567890', '3035550123'.repeat(20), null, true, {}, [], '\u202a\u202c', '٣٠٣٥٥٥٠١٢٣'];

test('sign-up keeps a phone number one way, however it was typed; nothing else is taken, and nothing is written', () => {
  const { gas, post } = world();
  GOOD.forEach(([typed, kept], i) => {
    const first = 'Good' + String.fromCharCode(97 + i);
    joined(post, first, { phone: typed });
    assert.equal(row(gas, first).Phone, kept, JSON.stringify(typed));
  });
  const before = JSON.stringify(['Participants', 'Accounts', 'App Data', 'Log'].map((t) => gas.rows(t)));
  for (const phone of BAD) {
    const r = signUp(post, 'Bad', { phone });
    assert.deepEqual([r.ok, r.code, r.error], [false, 'phone', RULE], JSON.stringify(phone));
  }
  assert.equal(JSON.stringify(['Participants', 'Accounts', 'App Data', 'Log'].map((t) => gas.rows(t))), before);
});

test('the page cleans a phone number exactly as the server does (cleanPhone in assets/app.js), typed or made up', () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = src.indexOf('  var HIDDEN_CHARS = ');
  const to = src.indexOf('  /**\n   * An address typed to find an account', from);
  assert.ok(from > 0 && to > from && src.slice(from, to).includes('function cleanPhone('), 'assets/app.js has cleanPhone next to the name check');
  const page = vm.runInNewContext('(function () {' + src.slice(from, to) + ' return cleanPhone; })()');
  const server = world().gas.context.res27CleanPhone_;
  for (const [typed, kept] of GOOD) assert.deepEqual([page(typed), server(typed)], [kept, kept], JSON.stringify(typed));
  for (const typed of BAD.concat([undefined])) assert.deepEqual([page(typed), server(typed)], ['', ''], JSON.stringify(typed));
  // Made up from the characters that matter, mostly digits, with a fixed seed.
  let seed = 20261222;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const bits = ['+', '1', '(', ')', '-', '.', ' ', '/', '\u202a', '\u202c', '\u200b', '\u00a0', '\u2011', '\u2013', '\u2212', '３', '٣', 'x', '@', '0'];
  let kept = 0;
  for (let i = 0; i < 60000; i++) {
    let s = rand(3) ? '' : '+';
    for (let n = 7 + rand(10); n > 0; n--) s += rand(9) ? String(rand(10)) : bits[rand(bits.length)];
    const a = page(s);
    if (a !== server(s)) assert.fail('page and server differ on ' + JSON.stringify(s));
    if (!a) continue;
    kept += 1;
    assert.match(a, /^(?:\([2-9]\d{2}\) [2-9]\d{2}-\d{4}|\+[2-9]\d{7,14})$/, JSON.stringify(s));
    if (page(a) !== a) assert.fail('cleaning it again changes ' + a);
  }
  assert.ok(kept > 5000, 'enough of them were phone numbers: ' + kept);
});

test('the number is in the Phone column, right after Email, and nowhere else: not in the app, the emails, the Log or the summary', () => {
  const { gas, post } = world({ welcome_email: true, notify_email: 'desk@example.com' });
  gas.context.MailApp.getRemainingDailyQuota = () => 1000;
  const head = heads(gas);
  assert.deepEqual(head.slice(head.indexOf('Email'), head.indexOf('Email') + 3), ['Email', 'Phone', 'Type']);
  const r = joined(post, 'Robin', { phone: '+1 303.555.0123' });
  assert.equal(row(gas, 'Robin').Phone, '(303) 555-0123');
  assert.equal(gas.state.mail.length, 2, 'the welcome email and the new sign-up alert');
  const seen = JSON.stringify([r, post({ action: 'me', token: r.token }), post({ action: 'login', email: 'robin@example.com', password: 'secret1' }), post({ action: 'adminSummary', key: ADMIN }), gas.state.mail, gas.rows('Log'), gas.rows('Accounts'), gas.rows('App Data')]);
  assert.ok(!/555.{0,3}0123/.test(seen), 'the number showed up somewhere else');
});

test('two people can share one number, as couples do', () => {
  const { gas, post } = world();
  joined(post, 'Ana');
  joined(post, 'Ben');
  assert.deepEqual([row(gas, 'Ana').Phone, row(gas, 'Ben').Phone], ['(303) 555-0123', '(303) 555-0123']);
});

test('setup puts Phone after Email on the live sheet and changes nothing else: everyone from before keeps their row, with a blank phone', () => {
  const { gas, post } = world({}, '2026-12-22T13:00:00-07:00');
  for (const [column, value] of [['Member Billing', 'Zen Planner'], ['Member Price', '99'], ['Spouse Discount', '50%']]) gymSet(post, column, value);
  const sheet = gas.sheet('Participants');
  sheet.deleteColumn(heads(gas).indexOf('Phone') + 1); // the sheet as it is before this
  gas.state.cache.clear();
  const old = heads(gas);
  assert.deepEqual([old.indexOf('Phone'), old[old.indexOf('Email') + 1]], [-1, 'Type']);
  // Signed up before it, two of them on the page that has no phone box: paid, comped and still owed.
  const amy = joined(post, 'Amy', { phone: undefined, price: 99 });
  joined(post, 'Bo', { phone: undefined, price: 49.5, spouse: true, spouseName: 'Amy Ringer' });
  joined(post, 'Cy', { price: 99 }); // (backend first, then setup: no column to put a number in yet)
  const set = (first, header, value) => sheet.getRange(row(gas, first)._row, heads(gas).indexOf(header) + 1).setValue(value);
  set('Amy', 'Paid', 'TRUE');
  set('Bo', 'Paid', 'comp');
  set('Amy', 'Notes', 'Kevin’s own note');
  const before = gas.rows('Participants');
  const summary = () => { const s = post({ action: 'adminSummary', key: ADMIN }); return JSON.stringify([s.total, s.members, s.membersToCharge, s.priceCheck, s.remoteUnpaid, s.shirts]); };
  const counted = summary();
  gas.state.validationsCleared.length = 0;

  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  const at = old.indexOf('Email') + 1;
  assert.deepEqual(heads(gas), old.slice(0, at).concat(['Phone'], old.slice(at)));
  assert.deepEqual(gas.rows('Participants'), before.map((r) => Object.assign({}, r, { Phone: '' })));
  assert.equal(summary(), counted, 'the same people owe the same money');
  assert.deepEqual(gas.state.validationsCleared.map((v) => v.tab), ['Participants'], 'no dropdown taken from Email');
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  assert.deepEqual(heads(gas), old.slice(0, at).concat(['Phone'], old.slice(at)), 'a second setup adds nothing');

  // From here on: a new sign-up's number is there, and someone from before saves in the right columns.
  joined(post, 'Dee', { price: 99, phone: '405-555-0199' });
  assert.deepEqual(['Email', 'Phone', 'Type', 'Gym', 'Payment', 'Paid', 'Price'].map((h) => row(gas, 'Dee')[h]), ['dee@example.com', '(405) 555-0199', 'Member', 'Iron View', 'Zen Planner', '', 99]);
  assert.equal(post({ action: 'setup', token: amy.token, shirt: 'tee', size: 'XL' }).ok, true);
  const now = row(gas, 'Amy');
  assert.deepEqual([now.Phone, now.Paid, now.Shirt, now.Size, now.Notes], ['', row(gas, 'Amy').Paid, 'T-Shirt', 'XL', 'Kevin’s own note']);
  assert.equal(String(now.Paid).toUpperCase(), 'TRUE');
});

test('a page opened before the update has no phone box: it still signs people up that day, and is asked to reload from the next (Mountain time)', () => {
  const { gas, post } = world({}, '2026-12-22T23:59:00-07:00');
  joined(post, 'Late', { phone: undefined });
  assert.equal(row(gas, 'Late').Phone, '');
  // Today's page always sends one, so a blank from it is refused even that day.
  assert.deepEqual([signUp(post, 'Blank', { phone: '' }).code, signUp(post, 'Blank', { phone: '' }).error], ['phone', RULE]);
  gas.setNow('2026-12-23T00:00:30-07:00');
  const r = signUp(post, 'Next', { phone: undefined });
  assert.deepEqual([r.ok, r.code, r.error], [false, 'old_page', OLD_PAGE]);
  assert.equal(row(gas, 'Next'), undefined, 'nothing written');
  joined(post, 'Next');
  assert.equal(row(gas, 'Next').Phone, '(303) 555-0123');
});

test('one from outside the US starts with +, which Sheets would read as a formula: it stays text, digits and all', () => {
  const { gas, post } = world();
  joined(post, 'Olu', { phone: '+44 7911 123456' });
  assert.equal(row(gas, 'Olu').Phone, '+447911123456');
  const cell = gas.sheet('Participants').getRange(row(gas, 'Olu')._row, heads(gas).indexOf('Phone') + 1);
  assert.equal(cell.getFormula(), '');
});

test('a walkthrough account (Kevin filming) and a beta sign-up give a number like anyone else', () => {
  const { gas, post } = world({ tour_email: 'film@example.com' });
  const film = { email: 'film+tour@example.com' };
  assert.equal(signUp(post, 'Film', Object.assign({ phone: '' }, film)).code, 'phone');
  joined(post, 'Film', film);
  assert.deepEqual([row(gas, 'Film').Type, row(gas, 'Film').Phone], ['Test', '(303) 555-0123']);
});
