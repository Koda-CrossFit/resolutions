'use strict';

/**
 * Remote people's shirts. Kevin, 12/27/2026: "ask remote people their address at sign up and give them an
 * option between pick up at the gym or shipping. As long as it's a US address we won't charge them extra",
 * and for an address outside the US, "tell them to contact us for options". It's kept in the Participants
 * Shirt Delivery and Shipping Address columns, right after Size.   node --test "tests/*.test.js"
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
const SETUP = { goal: 'health', track: { workout: true }, coaches: [] };
const HOME = { street: '123 Main St.', apt: 'Apt 4', city: 'Louisville', state: 'CO', zip: '80027' };
const HOME_LINE = '123 Main St, Apt 4, Louisville, CO 80027';

function world(settings) {
  const gas = createGas();
  gas.setNow('2026-12-28T10:00:00-07:00');
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  gas.context.MailApp.getRemainingDailyQuota = () => 1000;
  return { gas, post };
}

/** A remote sign-up at Iron View. With no delivery in extra, it's a page from before this (it sends neither). */
function signUp(post, first, extra) {
  return post(Object.assign({
    action: 'register', gym: 'ironview', memberType: 'remote', payment: 'venmo', first, last: 'Shipper', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1',
    shirt: 'tee', size: 'M', setup: SETUP,
  }, extra || {}));
}
function joined(post, first, extra) {
  const r = signUp(post, first, extra);
  assert.equal(r.ok, true, r.error);
  return r;
}
const MEMBER = { memberType: 'member', payment: '' };
const heads = (gas) => { const s = gas.sheet('Participants'); return s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(String); };
const row = (gas, first) => gas.rows('Participants').find((r) => r['First Name'] === first);
const cells = (gas, first) => [row(gas, first)['Shirt Delivery'], row(gas, first)['Shipping Address']];
const shown = (me) => [me.person.delivery, me.person.shipTo];
const summary = (post) => post({ action: 'adminSummary', key: ADMIN });
const setType = (post, first, type) => assert.equal(post({ action: 'adminSetType', key: ADMIN, email: first.toLowerCase() + '@example.com', participantType: type }).ok, true);
const save = (post, who, body) => post(Object.assign({ action: 'setup', token: who.token }, body));
const setCell = (gas, first, header, value) => { gas.sheet('Participants').getRange(row(gas, first)._row, heads(gas).indexOf(header) + 1).setValue(value); gas.state.cache.clear(); };

test('sign-up keeps each of the three choices: pick up, ship with the address on one line, or outside the US with none', () => {
  const { gas, post } = world();
  const pia = joined(post, 'Pia', { delivery: 'pickup', shipTo: HOME });
  const sam = joined(post, 'Sam', { delivery: 'ship', shipTo: HOME });
  const una = joined(post, 'Una', { delivery: 'abroad' });
  assert.deepEqual([cells(gas, 'Pia'), cells(gas, 'Sam'), cells(gas, 'Una')], [['Pick up', ''], ['Ship', HOME_LINE], ['Outside US', '']]);
  assert.deepEqual([shown(pia.me), shown(sam.me), shown(una.me)], [['pickup', ''], ['ship', HOME_LINE], ['abroad', '']]);
  joined(post, 'Tess', { gym: 'tulsa', payment: 'card', delivery: 'ship', shipTo: { street: '9 Elm Ave', city: 'Tulsa', state: 'ok', zip: '741041234' } });
  assert.deepEqual(cells(gas, 'Tess'), ['Ship', '9 Elm Ave, Tulsa, OK 74104-1234'], 'no apt, any gym');
});

test('a choice that isn’t one, or an address with something missing or wrong, is turned down in plain words and nothing is written', () => {
  const { gas, post } = world();
  const before = JSON.stringify(['Participants', 'Accounts', 'App Data', 'Log'].map((t) => gas.rows(t)));
  for (const delivery of ['', 'fedex', null, 'constructor', true]) {
    const r = signUp(post, 'Nope', { delivery });
    assert.deepEqual([r.ok, r.code, r.error], [false, 'delivery', 'Choose how you want your shirt.'], String(delivery));
  }
  const bad = [
    [{ street: '' }, 'Enter your street address.'],
    [{ street: '123' }, 'Check your street address: just letters, numbers and # / -.'],
    [{ street: 'Visit http://evil.example' }, 'Check your street address: just letters, numbers and # / -.'],
    [{ street: 'Call 800-555-0123 now' }, 'Check your street address: just letters, numbers and # / -.'],
    [{ apt: 'me@example.com' }, 'Check your apt or unit: just letters, numbers and # / -.'],
    [{ city: '' }, 'Enter your city.'],
    [{ city: undefined }, 'Enter your city.'],
    [{ city: '80027' }, 'Check your city.'],
    [{ state: '' }, 'Choose your state.'],
    [{ state: 'ON' }, 'Choose your state.'],
    [{ zip: '' }, 'Enter your ZIP code: 5 digits, or ZIP+4.'],
    [{ zip: '8002' }, 'Enter your ZIP code: 5 digits, or ZIP+4.'],
    [{ zip: '80027-12' }, 'Enter your ZIP code: 5 digits, or ZIP+4.'],
    [{ zip: 'K1A 0B1' }, 'Enter your ZIP code: 5 digits, or ZIP+4.'],
  ];
  for (const [part, error] of bad) {
    const r = signUp(post, 'Nope', { delivery: 'ship', shipTo: Object.assign({}, HOME, part) });
    assert.deepEqual([r.ok, r.code, r.error], [false, 'address', error], JSON.stringify(part));
  }
  for (const shipTo of [undefined, null, 'here', []]) assert.equal(signUp(post, 'Nope', { delivery: 'ship', shipTo }).error, 'Enter your street address.');
  assert.equal(JSON.stringify(['Participants', 'Accounts', 'App Data', 'Log'].map((t) => gas.rows(t))), before);
});

test('the page before this (1.13.0) sends neither: it still signs people up, with both cells blank, and the app asks them until they answer', () => {
  const { gas, post } = world();
  const old = joined(post, 'Olive');
  assert.deepEqual([cells(gas, 'Olive'), shown(old.me)], [['', ''], ['', '']]);
  // That page's own saves go on working, and don't answer it for them.
  assert.equal(save(post, old, { shirt: 'tee', size: 'L' }).ok, true);
  assert.equal(save(post, old, { setup: SETUP }).me.person.delivery, '');
  // Today's card and the Profile.
  const pick = save(post, old, { delivery: 'pickup' });
  assert.deepEqual([pick.ok, shown(pick.me), cells(gas, 'Olive')], [true, ['pickup', ''], ['Pick up', '']]);
  assert.deepEqual([save(post, old, { delivery: 'ship' }).code, save(post, old, { delivery: 'ship', shipTo: Object.assign({}, HOME, { zip: '123' }) }).code, save(post, old, { delivery: '' }).code], ['address', 'address', 'delivery']);
  assert.deepEqual(cells(gas, 'Olive'), ['Pick up', ''], 'nothing changed');
  const ship = save(post, old, { delivery: 'ship', shipTo: HOME });
  assert.deepEqual([shown(ship.me), cells(gas, 'Olive')], [['ship', HOME_LINE], ['Ship', HOME_LINE]]);
  assert.equal(save(post, old, { delivery: 'ship', shipTo: Object.assign({}, HOME, { apt: '' }) }).ok, true);
  // Away from Ship, the address goes.
  const away = save(post, old, { delivery: 'abroad' });
  assert.deepEqual([shown(away.me), cells(gas, 'Olive')], [['abroad', ''], ['Outside US', '']]);
  assert.deepEqual([row(gas, 'Olive').Shirt, row(gas, 'Olive').Size], ['T-Shirt', 'L'], 'the shirt itself isn’t touched');
  assert.deepEqual(gas.rows('Log').filter((l) => l.What === 'Changed shirt delivery').map((l) => l.Detail),
    ['Not chosen → Pick up', 'Pick up → Ship', 'Ship, new address', 'Ship → Outside US']);
});

test('once shirts are ordered it’s locked with the sizes; saving it unchanged, or anything else, still goes through', () => {
  const { gas, post } = world();
  const sam = joined(post, 'Sam', { delivery: 'ship', shipTo: HOME });
  const old = joined(post, 'Olive');
  assert.equal(post({ action: 'adminSetup', key: ADMIN, settings: { shirt_changes_until: '2026-12-28' } }).ok, true);
  assert.equal(save(post, sam, { delivery: 'pickup' }).ok, true, 'the last day still counts');
  assert.equal(save(post, sam, { delivery: 'ship', shipTo: HOME }).ok, true);
  gas.setNow('2026-12-29T10:00:00-07:00');
  const locked = save(post, sam, { delivery: 'pickup' });
  assert.deepEqual([locked.code, locked.error], ['locked_shirt', 'Shirts are already ordered, so how you get yours is locked. Email kodaironview@gmail.com if you need a change.']);
  assert.equal(save(post, sam, { delivery: 'ship', shipTo: Object.assign({}, HOME, { street: '9 Elm Ave' }) }).code, 'locked_shirt', 'the address too');
  assert.equal(save(post, old, { delivery: 'pickup' }).code, 'locked_shirt');
  assert.deepEqual([cells(gas, 'Sam'), cells(gas, 'Olive')], [['Ship', HOME_LINE], ['', '']]);
  assert.equal(save(post, sam, { delivery: 'ship', shipTo: HOME }).ok, true, 'the same answer');
  assert.equal(save(post, sam, { setup: Object.assign({}, SETUP, { goal: 'muscle' }) }).ok, true);
  joined(post, 'Late', { delivery: 'ship', shipTo: HOME });
  assert.deepEqual(cells(gas, 'Late'), ['Ship', HOME_LINE], 'a new sign-up still says');
});

test('members aren’t asked: nothing is kept for one, and a remote person who becomes one keeps the cells, unused and unshown, until they’re remote again', () => {
  const { gas, post } = world({ welcome_email: true });
  const mia = joined(post, 'Mia', Object.assign({ delivery: 'ship', shipTo: HOME }, MEMBER));
  assert.deepEqual([cells(gas, 'Mia'), shown(mia.me)], [['', ''], [null, '']]);
  const no = save(post, mia, { delivery: 'pickup' });
  assert.deepEqual([no.code, no.error], ['not_remote', 'Your shirt will be at your gym, so there’s nothing to choose here.']);
  // A member set to Remote gets the card.
  setType(post, 'Mia', 'Remote');
  assert.deepEqual(shown(post({ action: 'me', token: mia.token }).me), ['', '']);
  assert.deepEqual(summary(post).remoteShirtUnanswered, ['Mia Shipper']);
  // A remote person set to Member: not shown, not counted.
  const sam = joined(post, 'Sam', { delivery: 'ship', shipTo: HOME });
  setType(post, 'Sam', 'Member');
  assert.deepEqual([shown(post({ action: 'me', token: sam.token }).me), cells(gas, 'Sam')], [[null, ''], ['Ship', HOME_LINE]]);
  assert.ok(!JSON.stringify(post({ action: 'login', email: 'sam@example.com', password: 'secret1' })).includes('123 Main'));
  assert.deepEqual(summary(post).remoteShirts, {});
  setType(post, 'Sam', 'Remote');
  assert.deepEqual(shown(post({ action: 'me', token: sam.token }).me), ['ship', HOME_LINE]);
});

test('typed on the sheet: any capitals count; Ship with no address, or anything else, is not an answer yet', () => {
  const { gas, post } = world();
  const old = joined(post, 'Olive');
  const says = (how, address) => { setCell(gas, 'Olive', 'Shirt Delivery', how); setCell(gas, 'Olive', 'Shipping Address', address); return shown(post({ action: 'me', token: old.token }).me); };
  assert.deepEqual([says('pick up', ''), says(' SHIP ', HOME_LINE), says('Ship', ''), says('Outside us', ''), says('ask her', ''), says('', HOME_LINE)],
    [['pickup', ''], ['ship', HOME_LINE], ['', ''], ['abroad', ''], ['', ''], ['', '']]);
});

test('the welcome email says it in one line, to remote people only; the late one (welcome-resend) says the same', () => {
  const { gas, post } = world({ welcome_email: true });
  const mail = (first) => gas.state.mail.filter((m) => m.to === first.toLowerCase() + '@example.com')[0];
  joined(post, 'Pia', { delivery: 'pickup', gym: 'okc', payment: 'card' });
  joined(post, 'Sam', { delivery: 'ship', shipTo: Object.assign({}, HOME, { street: "12 O'Dell & 3rd" }) });
  joined(post, 'Una', { delivery: 'abroad' });
  joined(post, 'Olive');
  joined(post, 'Mia', MEMBER);
  const lines = { Pia: 'Your shirt: pick up at Koda OKC.', Sam: "Your shirt ships to: 12 O'Dell & 3rd, Apt 4, Louisville, CO 80027.", Una: 'Your shirt: you’re outside the US, so email ' + post({ action: 'config' }).config.contactEmail + ' and we’ll go over your options.' };
  Object.keys(lines).forEach((who) => {
    assert.ok(mail(who).body.includes(lines[who]), mail(who).body);
    assert.ok(mail(who).htmlBody.replace(/&#39;/g, "'").replace(/&amp;/g, '&').includes(lines[who]), who);
  });
  for (const who of ['Olive', 'Mia']) assert.ok(!/Your shirt/.test(mail(who).htmlBody + mail(who).body), who);
  // Sent later, from the row.
  gas.state.mail.length = 0;
  setCell(gas, 'Sam', 'Welcome Email', 'NOT SENT (see Log)');
  const ids = post({ action: 'adminWelcomeResend', key: ADMIN, dryRun: true }).people.map((p) => p.id);
  assert.equal(post({ action: 'adminWelcomeResend', key: ADMIN, ids }).sent, 1);
  assert.ok(mail('Sam').body.includes(lines.Sam));
});

test('the summary names who hasn’t answered and counts each gym’s answers; an address is only on the sheet, in their own app and in their own email', () => {
  const { gas, post } = world({ welcome_email: true, notify_email: 'desk@example.com' });
  assert.equal(post({ action: 'adminAddOns', key: ADMIN, rows: [{ gym: 'All', key: 'recovery-pass', addOn: 'Recovery pass', price: '$99' }] }).ok, true);
  const sam = joined(post, 'Sam', { delivery: 'ship', shipTo: HOME, addOns: ['recovery-pass'] });
  joined(post, 'Pia', { delivery: 'pickup' });
  joined(post, 'Una', { gym: 'okc', payment: 'card', delivery: 'abroad' });
  joined(post, 'Olive');
  joined(post, 'Tom', { delivery: 'pickup' });
  joined(post, 'Rae');
  setType(post, 'Tom', 'Test');
  setCell(gas, 'Rae', 'Status', 'Removed');
  joined(post, 'Mia', MEMBER);
  assert.equal(save(post, sam, { delivery: 'ship', shipTo: Object.assign({}, HOME, { apt: 'Apt 5' }) }).ok, true);
  assert.equal(post({ action: 'ask', token: sam.token, question: 'When does my shirt ship?' }).ok, true);
  const s = summary(post);
  assert.deepEqual(s.remoteShirtUnanswered, ['Olive Shipper']);
  assert.deepEqual(s.remoteShirts, { 'Iron View': { 'Pick up': 1, 'Ship': 1, 'Outside US': 0 }, 'OKC': { 'Pick up': 0, 'Ship': 0, 'Outside US': 1 } });
  const elsewhere = JSON.stringify([s, gas.rows('Log'), gas.rows('Accounts'), gas.rows('App Data'), gas.rows('Questions'), gas.rows('Add-on Requests'), gas.state.mail.filter((m) => m.to !== 'sam@example.com')]);
  assert.ok(gas.state.mail.some((m) => m.to === 'desk@example.com'), 'there was an email to look through');
  assert.ok(!/123 Main|80027/.test(elsewhere.replace(/740 S Pierce[^"]*/g, '')), 'the address showed up somewhere else');
});

test('setup adds the two columns right after Size on the live sheet and changes nothing else; until then a sign-up goes through and a change says to wait', () => {
  const { gas, post } = world();
  const sheet = gas.sheet('Participants');
  for (const h of ['Shipping Address', 'Shirt Delivery']) sheet.deleteColumn(heads(gas).indexOf(h) + 1);
  gas.state.cache.clear();
  const old = heads(gas);
  assert.equal(old[old.indexOf('Size') + 1], 'Goal');
  const amy = joined(post, 'Amy', { delivery: 'pickup' });
  assert.equal(amy.me.person.delivery, '', 'nowhere to keep it yet: the app will ask');
  const note = () => gas.rows('Settings').find((s) => s.Setting === 'shirt_changes_until')['What it does'];
  assert.match(note(), /shirt style, size or delivery/);
  assert.equal(save(post, amy, { delivery: 'pickup' }).code, 'not_ready');
  joined(post, 'Bo', MEMBER);
  setCell(gas, 'Bo', 'Notes', 'Kevin’s own note');
  const before = gas.rows('Participants');
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  const at = old.indexOf('Size') + 1, now = old.slice(0, at).concat(['Shirt Delivery', 'Shipping Address'], old.slice(at));
  assert.deepEqual(heads(gas), now);
  assert.deepEqual(gas.rows('Participants'), before.map((r) => Object.assign({}, r, { 'Shirt Delivery': '', 'Shipping Address': '' })));
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  assert.deepEqual(heads(gas), now, 'a second setup adds nothing');
  assert.equal(save(post, amy, { delivery: 'pickup' }).ok, true);
  assert.deepEqual([cells(gas, 'Amy'), row(gas, 'Amy').Goal, row(gas, 'Bo').Notes], [['Pick up', ''], before[0].Goal, 'Kevin’s own note']);
});

test('a setup cut off between the two new columns is finished by the next one: every cell stays under its header, Paid stays column J', () => {
  const { gas, post } = world();
  const sheet = gas.sheet('Participants');
  for (const h of ['Shipping Address', 'Shirt Delivery']) sheet.deleteColumn(heads(gas).indexOf(h) + 1);
  gas.state.cache.clear();
  for (const [name, paid] of [['Amy', 'yes'], ['Bo', true], ['Cy', ''], ['Di', 'comp']]) {
    joined(post, name);
    setCell(gas, name, 'Paid', paid);
  }
  // A blank spacer, then a column of Kevin's own.
  const own = heads(gas).length + 2;
  sheet.getRange(1, own).setValue('My list');
  sheet.getRange(3, own).setValue('call Bo');
  assert.equal(heads(gas).indexOf('Paid') + 1, 10);
  const before = gas.rows('Participants'), old = heads(gas), at = old.indexOf('Size') + 1;
  // What's there when it stops after the first insert, before the header is even written, and after it.
  for (const header of ['', 'Shirt Delivery']) {
    sheet.insertColumnsAfter(at, 1);
    if (header) sheet.getRange(1, at + 1).setValue(header);
    gas.state.cache.clear();
    assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
    const now = heads(gas);
    assert.deepEqual(now.slice(at, at + 2), ['Shirt Delivery', 'Shipping Address']);
    assert.deepEqual([now.indexOf('Paid') + 1, now.filter((h) => h).length], [10, new Set(now.filter((h) => h)).size]);
    assert.deepEqual(gas.rows('Participants').map(({ '': spacer, ...r }) => r), before.map(({ '': spacer, ...r }) => Object.assign({}, r, { 'Shirt Delivery': '', 'Shipping Address': '' })), header || 'no header yet');
    for (const h of ['Shipping Address', 'Shirt Delivery']) sheet.deleteColumn(heads(gas).indexOf(h) + 1);
    if (!header) sheet.deleteColumn(at + 1); // (the empty one that was left)
    gas.state.cache.clear();
    assert.deepEqual(heads(gas), old);
  }
});

test('a walkthrough of a remote sign-up (Kevin filming) shows it as a real one would', () => {
  const { gas, post } = world({ tour_email: 'film@example.com', welcome_email: true });
  const film = joined(post, 'Film', { email: 'film+tour@example.com', delivery: 'pickup' });
  assert.deepEqual([row(gas, 'Film').Type, film.me.person.type, shown(film.me)], ['Test', 'Remote', ['pickup', '']]);
  assert.deepEqual(shown(save(post, film, { delivery: 'ship', shipTo: HOME }).me), ['ship', HOME_LINE]);
  assert.ok(gas.state.mail.some((m) => m.to === 'film+tour@example.com' && /Your shirt: pick up at Koda Iron View\./.test(m.body)));
  assert.deepEqual([summary(post).remoteShirtUnanswered, summary(post).remoteShirts], [[], {}]);
});

test('the page checks an address exactly as the server does (cleanShipping in assets/app.js), and takes a saved one apart into its boxes', () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
  const hidden = /\n( {2}var HIDDEN_CHARS = .*)\n/.exec(src)[1];
  const from = src.indexOf('  var STATES = ['), to = src.indexOf('  /** What\'s missing from how a remote person', from);
  assert.ok(from > 0 && to > from, 'assets/app.js has cleanShipping');
  const page = vm.runInNewContext('(function () {' + hidden + '\n' + src.slice(from, to) + ' return { clean: cleanShipping, boxes: shipBoxes, states: STATES }; })()');
  const server = world().gas.context;
  const plain = (x) => JSON.parse(JSON.stringify(x));
  const both = (d) => { const a = plain(page.clean(d)); assert.deepEqual(a, plain(server.res27CleanShipping_(d)), JSON.stringify(d)); return a; };
  assert.deepEqual(plain(page.states), plain(server.RES27_STATES));
  assert.equal(new Set(page.states).size, 51);
  const kept = [
    [{ street: 'P.O. Box 12', city: 'St. Louis', state: 'MO', zip: '63101' }, 'PO Box 12, St Louis, MO 63101'],
    [{ street: '  45½  N.W. 5th St., ', apt: '#4B', city: 'Oklahoma City,', state: 'OK', zip: '73105-1234' }, '45 1/2 NW 5th St, #4B, Oklahoma City, OK 73105-1234'],
    [{ street: 'N112W16530 Mequon Rd', city: 'Germantown', state: 'wi', zip: ' 53022 ' }, 'N112W16530 Mequon Rd, Germantown, WI 53022'],
    [{ street: 'One Penn Plaza', city: 'Cañon City', state: 'CO', zip: '81212 1234' }, 'One Penn Plaza, Cañon City, CO 81212-1234'],
    [{ street: '７４ Elm’s Ct\u200b', city: 'Winston–Salem', state: 'NC', zip: '27101' }, "74 Elm's Ct, Winston-Salem, NC 27101"],
    [{ street: '5 evil.com Rd', city: 'Ada', state: 'OK', zip: '74820' }, '5 evil com Rd, Ada, OK 74820'], // (no web link left in it)
  ];
  for (const [d, line] of kept) {
    assert.deepEqual(both(d), { line, errors: {} });
    assert.deepEqual(both(page.boxes(line)), { line, errors: {} }, 'its boxes give the same line again');
  }
  assert.deepEqual(plain(page.boxes(HOME_LINE)), { street: '123 Main St', apt: 'Apt 4', city: 'Louisville', state: 'CO', zip: '80027' });
  assert.deepEqual(plain(page.boxes('her mom’s house')), { street: 'her mom’s house', apt: '', city: '', state: '', zip: '' }, 'one typed on the sheet some other way');
  for (const d of [{}, { street: 5, apt: null, city: true, state: 'PR', zip: 80027 }, { street: 'a'.repeat(300), city: 'b'.repeat(60), state: 'CO', zip: '800277' }, { street: '1 Main <b>', apt: 'x'.repeat(41), city: '1234567', state: 'XX', zip: '００' }]) assert.equal(both(d).line, '');
  // Made up from the characters that matter, with a fixed seed.
  let seed = 20261227;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const bits = ['1', '2', 'a', 'N.', 'W.', 'St.', 'Main', ' ', ',', ';', '#', '/', '-', '–', '½', '’', '\u200b', '\u00a0', 'é', '@', ':', '.', '\n', '８'];
  const word = () => { let s = ''; for (let n = 1 + rand(7); n > 0; n--) s += bits[rand(bits.length)]; return s; };
  let good = 0;
  for (let i = 0; i < 20000; i++) {
    const { line } = both({ street: word(), apt: rand(2) ? word() : '', city: word(), state: 'CO', zip: '80027' });
    if (!line) continue;
    good += 1;
    assert.ok(!/[.@:;]/.test(line), line);
    assert.equal(both(page.boxes(line)).line, line);
  }
  assert.ok(good > 500, 'enough of them were addresses: ' + good);
});
