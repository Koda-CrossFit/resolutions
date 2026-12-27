'use strict';

/**
 * Sign-ups close by themselves (Kevin, 12/27/2026): Settings registration_close is the last day people
 * can sign up, through midnight Mountain time. After it, everything is as with registration_open
 * FALSE. Blank (as setup adds it) never closes them.   node --test tests/signup-close.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
const LAST_MINUTE = '2027-01-17T23:59:30-07:00';
const MIDNIGHT = '2027-01-18T00:00:00-07:00';
const GYMS = ['ironview', 'okc', 'native', 'downtown', 'norman', 'tulsa'];

function world() {
  const gas = createGas();
  gas.setNow('2027-01-10T10:00:00-07:00');
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  assert.equal(post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: { welcome_email: false } }).ok, true);
  return { gas, post };
}
const signUp = (post, first, extra) => post(Object.assign({
  action: 'register', gym: 'okc', memberType: 'member', first, last: 'Closer', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'M',
  setup: { goal: 'health', track: { workout: true }, plan: 'recommended' },
}, extra || {}));

/** Kevin typing a value into the Settings tab. */
function setSetting(gas, key, value) {
  const sheet = gas.sheet('Settings');
  const row = sheet.getDataRange().getValues().findIndex((r) => r[0] === key) + 1;
  assert.ok(row > 0, 'no setting ' + key);
  sheet.getRange(row, 2).setValue(value);
  gas.state.cache.clear();
}
const isOpen = (post) => post({ action: 'config' }).config.registrationOpen;
const signUps = (post) => post({ action: 'adminSummary', key: ADMIN }).signUps;

test('setup adds registration_close blank, with its description, and blank never closes sign-ups', () => {
  const { gas, post } = world();
  const sheet = gas.sheet('Settings');
  const at = () => sheet.getDataRange().getValues().findIndex((r) => r[0] === 'registration_close');
  sheet.deleteRow(at() + 1); // a sheet from before it
  gas.state.cache.clear();
  assert.equal(isOpen(post), true, 'before setup');
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  const row = sheet.getDataRange().getValues()[at()];
  assert.equal(row[1], '');
  assert.match(row[2], /last day people can sign up, typed like 2027-01-17/);
  gas.setNow('2027-02-20T10:00:00-07:00');
  gas.state.cache.clear();
  assert.equal(isOpen(post), true);
  assert.deepEqual(signUps(post), { openNow: true, closeDate: '', problem: '' });
  assert.equal(signUp(post, 'Late').ok, true);
});

test('open through the end of the day in Mountain time, then closed at every gym, as with registration_open FALSE', () => {
  const { gas, post } = world();
  const typed = [['2027-01-17'], ['1/17/2027'], [new Date('2027-01-17T00:00:00-07:00')]];
  for (const [value] of typed) {
    setSetting(gas, 'registration_close', value);
    // (No cache cleared: the day turns by itself.)
    gas.setNow(LAST_MINUTE);
    assert.equal(isOpen(post), true, String(value));
    assert.deepEqual(signUps(post), { openNow: true, closeDate: '2027-01-17', problem: '' });
    gas.setNow(MIDNIGHT);
    assert.equal(isOpen(post), false, String(value));
    assert.deepEqual(signUps(post), { openNow: false, closeDate: '2027-01-17', problem: '' });
  }
  gas.setNow(LAST_MINUTE);
  assert.equal(signUp(post, 'Ann').ok, true);
  gas.setNow(MIDNIGHT);
  gas.sheet('Gyms').getRange(gas.rows('Gyms').find((g) => g.Gym === 'okc')._row, gas.sheet('Gyms').getDataRange().getValues()[0].indexOf('Contact Email') + 1).setValue('owner.okc@example.com');
  gas.state.cache.clear();
  const shut = GYMS.map((gym) => signUp(post, 'Bea', { gym }));
  shut.forEach((r, i) => assert.deepEqual([r.ok, r.code], [false, 'closed'], GYMS[i]));
  assert.equal(shut[1].error, 'Sign-ups are closed right now. Questions? Email owner.okc@example.com.');
  assert.equal(signUp(post, 'Bea', { gym: undefined }).code, 'closed', 'a page from before the gyms');
  // The very same answer as the switch gives.
  setSetting(gas, 'registration_close', '');
  setSetting(gas, 'registration_open', false);
  assert.deepEqual(signUp(post, 'Bea'), shut[1]);
  assert.deepEqual([isOpen(post), signUps(post)], [false, { openNow: false, closeDate: '', problem: '' }]);
  // FALSE wins before the date, and a later date opens them again.
  gas.setNow('2027-01-12T10:00:00-07:00');
  setSetting(gas, 'registration_close', '2027-01-17');
  assert.equal(isOpen(post), false);
  setSetting(gas, 'registration_open', true);
  gas.setNow(MIDNIGHT);
  setSetting(gas, 'registration_close', '2027-01-20');
  assert.equal(signUp(post, 'Bea').ok, true);
});

test('people already signed up aren’t affected, and a sign-up whose answer got lost at midnight still gets it', () => {
  const { gas, post } = world();
  setSetting(gas, 'registration_close', '2027-01-17');
  gas.setNow(LAST_MINUTE);
  const ann = signUp(post, 'Ann');
  assert.equal(ann.ok, true, ann.error);
  gas.setNow(MIDNIGHT);
  const again = signUp(post, 'Ann');
  assert.equal(again.ok, true, again.error);
  assert.equal(gas.rows('Participants').length, 1);
  assert.equal(signUp(post, 'Ann', { password: 'another1' }).code, 'closed', 'only with their password');
  gas.setNow('2027-01-18T09:00:00-07:00');
  assert.equal(signUp(post, 'Ann').code, 'closed', 'and only for 30 minutes');
  const login = post({ action: 'login', email: 'ann@example.com', password: 'secret1' });
  assert.equal(login.ok, true, login.error);
  assert.equal(post({ action: 'me', token: ann.token }).ok, true);
  assert.equal(post({ action: 'save', token: ann.token, date: '2027-01-18', answers: { video: 1 }, patch: true }).ok, true);
});

test('something typed there that isn’t a date closes nothing, and the summary says so', () => {
  const { gas, post } = world();
  setSetting(gas, 'registration_close', 'Sunday Jan 17');
  gas.setNow('2027-01-20T10:00:00-07:00');
  assert.equal(isOpen(post), true);
  const s = signUps(post);
  assert.deepEqual([s.openNow, s.closeDate], [true, '']);
  assert.match(s.problem, /isn’t a date like 2027-01-17/);
});

test('a date with last year’s year ("1/17" typed in December) closes nothing, and the summary says so', () => {
  const { gas, post } = world();
  gas.setNow('2026-12-28T10:00:00-07:00');
  for (const typed of ['2026-01-17', new Date('2026-01-17T00:00:00-07:00')]) {
    setSetting(gas, 'registration_close', typed);
    assert.equal(isOpen(post), true, String(typed));
    const s = signUps(post);
    assert.deepEqual([s.openNow, s.closeDate], [true, '']);
    assert.match(s.problem, /says 2026-01-17, long before the challenge starts.*Type it with the year, like 2027-01-17/);
  }
  assert.equal(signUp(post, 'Ann').ok, true);
  // Closing early on purpose still works: yesterday's date closes them today.
  setSetting(gas, 'registration_close', '2026-12-27');
  assert.deepEqual([isOpen(post), signUps(post)], [false, { openNow: false, closeDate: '2026-12-27', problem: '' }]);
});
