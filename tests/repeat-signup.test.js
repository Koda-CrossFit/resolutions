'use strict';

/**
 * A sign-up sent again (Kevin, 12/27/2026): a phone that lost its signal on the last step never heard
 * that it worked. The same email and password within 30 minutes gets the first answer again, with no
 * second row, no change on the sheet and no second email. Anything else is "already has an account",
 * and answers changed between the tries are said to be not saved.
 *   node --test tests/repeat-signup.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
const NOW = '2026-12-28T10:00:00-07:00';
const later = (minutes) => new Date(new Date(NOW).getTime() + minutes * 60000).toISOString();
const TAKEN = 'That email already has an account. Sign in instead.';

function world(options) {
  const gas = createGas(options);
  gas.setNow(NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: { notify_email: 'owner@example.com' } });
  assert.equal(setup.ok, true, setup.error);
  gas.context.MailApp.getRemainingDailyQuota = () => 1000;
  return { gas, post };
}
const BODY = {
  action: 'register', gym: 'okc', memberType: 'member', first: 'Rae', last: 'Peat', email: 'rae.peat@example.com', phone: '303-555-0123', password: 'secret1',
  shirt: 'tee', size: 'M', setup: { goal: 'health', track: { nutrition: true, workout: true }, plan: 'recommended' }, today: '2026-12-28',
};
/** Every tab as it is, and how many emails went out: what a repeat must leave alone. */
const everything = (gas) => JSON.stringify([['Participants', 'Accounts', 'App Data', 'Log', 'Add-on Requests'].map((t) => gas.rows(t)), gas.state.mail.length]);

test('the same sign-up sent again answers as the first did: signed in, nothing written, nobody emailed', () => {
  const { gas, post } = world();
  const first = post(BODY);
  assert.equal(first.ok, true, first.error);
  assert.equal(first.emailed, true);
  const before = everything(gas);
  // (Another shape of the same address, and right up to the 30th minute.)
  for (const [minutes, extra] of [[0, {}], [2, { email: ' Rae.Peat@Example.com ' }], [30, {}]]) {
    gas.setNow(later(minutes));
    const again = post(Object.assign({}, BODY, extra));
    assert.equal(again.ok, true, again.error);
    assert.deepEqual(Object.keys(again).sort(), Object.keys(first).sort(), 'the same shape');
    assert.deepEqual([again.emailed, again.addOnRequests, again.addOnsNotSaved], [first.emailed, first.addOnRequests, first.addOnsNotSaved]);
    assert.deepEqual(again.me.person, first.me.person);
    assert.equal(everything(gas), before, 'nothing changed at ' + minutes + ' minutes');
    assert.equal(post({ action: 'me', token: again.token }).me.person.email, 'rae.peat@example.com');
  }
  assert.equal(post({ action: 'me', token: first.token }).ok, true, 'the first answer’s sign-in still works');
});

test('a wrong password, or one past the 30 minutes, is told the email has an account, as before', () => {
  const { gas, post } = world();
  assert.equal(post(BODY).ok, true);
  const before = everything(gas);
  const wrong = post(Object.assign({}, BODY, { password: 'secret2' }));
  assert.deepEqual([wrong.ok, wrong.code, wrong.error], [false, 'exists', TAKEN]);
  assert.equal(post(BODY).ok, true, 'one wrong try doesn’t stop the right one');
  gas.setNow(later(31));
  const late = post(BODY);
  assert.deepEqual([late.ok, late.code, late.error], [false, 'exists', TAKEN]);
  assert.equal(everything(gas), before);
});

test('it can’t be used to guess a password: five wrong ones end it, and so does a locked or removed account', () => {
  const { gas, post } = world();
  assert.equal(post(BODY).ok, true);
  for (let i = 0; i < 5; i++) assert.equal(post(Object.assign({}, BODY, { password: 'guess-' + i })).code, 'exists');
  assert.equal(post(BODY).code, 'exists', 'even the right one, after five wrong ones');
  assert.equal(post({ action: 'login', email: BODY.email, password: BODY.password }).ok, true, 'signing in still works');

  const locked = world();
  assert.equal(locked.post(BODY).ok, true);
  for (let i = 0; i < 8; i++) locked.post({ action: 'login', email: BODY.email, password: 'wrong-' + i });
  assert.equal(locked.post({ action: 'login', email: BODY.email, password: BODY.password }).code, 'locked');
  assert.equal(locked.post(BODY).code, 'exists');

  const removed = world();
  assert.equal(removed.post(BODY).ok, true);
  const sheet = removed.gas.sheet('Participants');
  const head = sheet.getDataRange().getValues()[0];
  sheet.getRange(2, head.indexOf('Status') + 1).setValue('Removed');
  assert.equal(removed.post(BODY).code, 'exists');
});

test('a repeat says what happened to the add-ons asked for, from the sheet, and asks nobody twice', () => {
  const { gas, post } = world();
  const added = post({ action: 'adminAddOns', key: ADMIN, rows: [
    { gym: 'okc', key: 'recovery-pass', addOn: 'Recovery pass', price: '$99', summary: 'Sauna.', notify: 'sauna@example.com' },
    { gym: 'okc', key: 'coaching', addOn: 'Coaching', price: '$125', summary: 'Three sessions.', notify: 'coach@example.com' },
  ] });
  assert.equal(added.ok, true, added.error);
  const first = post(Object.assign({}, BODY, { addOns: ['recovery-pass'] }));
  assert.equal(first.ok, true, first.error);
  assert.deepEqual(first.addOnRequests.map((r) => [r.key, r.status]), [['recovery-pass', 'sent']]);
  const before = everything(gas);
  assert.deepEqual(post(Object.assign({}, BODY, { addOns: ['recovery-pass'] })).addOnRequests, first.addOnRequests);
  // One picked between the tries wasn't saved, and it says so.
  assert.deepEqual(post(Object.assign({}, BODY, { addOns: ['recovery-pass', 'coaching'] })).addOnsNotSaved, ['coaching']);
  // One unticked between the tries still stands (its request went out the first time), and it says so.
  assert.equal('answersDiffer' in post(Object.assign({}, BODY, { addOns: ['recovery-pass'] })), false, 'the same add-ons');
  for (const addOns of [[], ['coaching'], undefined]) {
    const r = post(Object.assign({}, BODY, { addOns }));
    assert.deepEqual([r.ok, r.answersDiffer, r.me.person.addOns.map((a) => a.key)], [true, true, ['recovery-pass']], JSON.stringify(addOns) + ' ' + r.error);
  }
  assert.equal(everything(gas), before);
});

test('someone else with the same email and password isn’t signed in as the first one', () => {
  const { gas, post } = world();
  assert.equal(post(BODY).ok, true);
  const before = everything(gas);
  for (const other of [{ first: 'Bob' }, { last: 'Other' }, { first: 'Bob', size: 'XL' }]) {
    const r = post(Object.assign({}, BODY, other));
    assert.deepEqual([r.ok, r.code, r.error, r.token], [false, 'exists', TAKEN, undefined], JSON.stringify(other));
  }
  assert.equal(everything(gas), before);
  assert.equal(post(Object.assign({}, BODY, { first: ' rae ', last: 'PEAT' })).ok, true, 'the same name typed another way');
});

test('answers changed between the tries aren’t saved, and the answer says so', () => {
  const { gas, post } = world();
  const HOME = { street: '12 Elm St', apt: '', city: 'Tulsa', state: 'OK', zip: '74104' };
  const REMOTE = Object.assign({}, BODY, { memberType: 'remote', payment: 'card', delivery: 'ship', shipTo: HOME });
  const first = post(REMOTE);
  assert.equal(first.ok, true, first.error);
  assert.equal('answersDiffer' in first, false);
  const before = everything(gas);
  assert.equal('answersDiffer' in post(REMOTE), false, 'the very same one');
  for (const change of [{ size: 'XL' }, { shirt: 'tank' }, { gym: 'native' }, { memberType: 'member', payment: '' }, { delivery: 'pickup' }, { shipTo: Object.assign({}, HOME, { street: '14 Elm St' }) },
    { phone: '303-555-0124' }, { setup: { goal: 'fatloss', track: { nutrition: true, workout: true }, plan: 'recommended' } }, { setup: { goal: 'health', track: { nutrition: true, workout: true }, plan: 'plant' } }]) {
    const r = post(Object.assign({}, REMOTE, change));
    assert.deepEqual([r.ok, r.answersDiffer], [true, true], JSON.stringify(change) + ' ' + r.error);
    assert.deepEqual(r.me.person, first.me.person);
  }
  assert.equal(everything(gas), before);
});

test('the very same sign-up isn’t called changed when a plain-text cell keeps the apostrophe put before + or -', () => {
  // (A phone from outside the US and words that start with a dash are written with a leading apostrophe.)
  const MODS = { goal: 'health', track: { nutrition: true, workout: true }, plan: 'modified', planOther: '- no dairy' };
  for (const options of [undefined, { textKeepsApostrophe: true }]) {
    const { gas, post } = world(options);
    const body = Object.assign({}, BODY, { phone: '+44 7911 123456', setup: MODS });
    const first = post(body);
    assert.equal(first.ok, true, first.error);
    const before = everything(gas);
    const again = post(body);
    assert.deepEqual([again.ok, 'answersDiffer' in again], [true, false], JSON.stringify(options) + ' ' + again.error);
    const changed = post(Object.assign({}, body, { setup: Object.assign({}, MODS, { planOther: '- no dairy, no eggs' }) }));
    assert.deepEqual([changed.ok, changed.answersDiffer], [true, true], JSON.stringify(options) + ' ' + changed.error);
    assert.equal(everything(gas), before);
  }
});

test('a sign-up that was cut off before its row was written is still finished by the next try', () => {
  const { gas, post } = world();
  assert.equal(post(BODY).ok, true);
  gas.sheet('Participants').deleteRow(2);
  gas.state.cache.clear();
  const again = post(BODY);
  assert.equal(again.ok, true, again.error);
  assert.equal(gas.rows('Participants').length, 1);
  assert.equal(gas.rows('Accounts').length, 1);
});
