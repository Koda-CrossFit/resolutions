'use strict';

/**
 * A gym that does T-Shirts only (backend 1.13.0). Kevin, 12/11/2026: "koda tulsa would not like to
 * offer a tank top option- just a shirt". T-Shirt Only on the Gyms tab takes the Ladies Tank away at
 * that gym's sign-up and on its people's Profiles.   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
const SETUP = { goal: 'health', track: { workout: true }, coaches: [] };
const NOW = '2026-12-11T10:00:00-07:00'; // before Day 1 (Jan 11, 2027)

function world(settings, teeOnly) {
  const gas = createGas();
  gas.setNow(NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  if (teeOnly !== false) gymSet(post, 'TRUE');
  return { gas, post };
}

function gymSet(post, value, gym) {
  const r = post({ action: 'adminGymSet', key: ADMIN, gym: gym || 'tulsa', column: 'T-Shirt Only', value });
  return r;
}

function signUp(post, first, gym, shirt, size) {
  return post({ action: 'register', gym, memberType: 'member', first, last: 'Shirt', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1', shirt, size, setup: SETUP });
}

function joined(post, first, gym, shirt, size) {
  const r = signUp(post, first, gym, shirt, size);
  assert.equal(r.ok, true, r.error);
  return r;
}

const row = (gas, email) => gas.rows('Participants').find((r) => r.Email === email);
const worn = (gas, email) => [row(gas, email).Shirt, row(gas, email).Size];
const summary = (post) => post({ action: 'adminSummary', key: ADMIN });

test('T-Shirt Only: TRUE, FALSE, yes, no or blank on the gym’s row; the app and the summary say which gyms', () => {
  const { gas, post } = world({}, false);
  const tulsa = () => post({ action: 'config' }).config.gyms.find((g) => g.id === 'tulsa').teeOnly;
  assert.equal(tulsa(), false, 'off until it’s set');
  assert.equal(gymSet(post, 'maybe').code, 'value');
  assert.deepEqual(['yes', 'no', 'true', 'FALSE', '', 'TRUE'].map((v) => {
    assert.equal(gymSet(post, v).ok, true, v);
    return [gas.rows('Gyms').find((r) => r.Gym === 'tulsa')['T-Shirt Only'], tulsa()];
  }), [['TRUE', true], ['FALSE', false], ['TRUE', true], ['FALSE', false], ['', false], ['TRUE', true]]);
  assert.deepEqual(post({ action: 'config' }).config.gyms.filter((g) => g.teeOnly).map((g) => g.id), ['tulsa'], 'only that gym');
  assert.deepEqual(summary(post).gyms.filter((g) => g.teeOnly).map((g) => g.id), ['tulsa']);
});

test('signing up there: a tank is turned down (code shirt) and nothing is saved; a T-Shirt goes through; other gyms still have the tank', () => {
  const { gas, post } = world();
  const tank = signUp(post, 'Tia', 'tulsa', 'tank', 'S');
  assert.deepEqual([tank.ok, tank.code], [false, 'shirt']);
  assert.equal(tank.error, 'Koda Tulsa is doing T-Shirts only. Please go back and choose a T-Shirt size.');
  assert.equal(gas.rows('Participants').length, 0, 'no row');
  assert.equal(gas.rows('Accounts').length, 0, 'no account');
  joined(post, 'Tia', 'tulsa', 'tee', 'S');
  assert.deepEqual(worn(gas, 'tia@example.com'), ['T-Shirt', 'S']);
  joined(post, 'Ivy', 'ironview', 'tank', 'S');
  assert.deepEqual(worn(gas, 'ivy@example.com'), ['Ladies Tank', 'S']);
});

test('the Profile there: no change to a tank, a new T-Shirt size is fine, and someone who had a tank from before can still change anything else', () => {
  const { gas, post } = world({}, false);
  const tia = joined(post, 'Tia', 'tulsa', 'tank', 'M');
  const tom = joined(post, 'Tom', 'tulsa', 'tee', 'L');
  gymSet(post, 'TRUE');
  const toTank = post({ action: 'setup', token: tom.token, shirt: 'tank', size: 'M' });
  assert.deepEqual([toTank.ok, toTank.code, toTank.error], [false, 'shirt', 'Koda Tulsa is doing T-Shirts only. Choose a T-Shirt size.']);
  assert.equal(post({ action: 'setup', token: tom.token, shirt: 'tee', size: 'XL' }).ok, true);
  assert.deepEqual(worn(gas, 'tom@example.com'), ['T-Shirt', 'XL']);
  // Tia's tank is from before: another edit doesn't trip on it, a bigger tank does, a T-Shirt is fine.
  const habits = post({ action: 'setup', token: tia.token, setup: Object.assign({}, SETUP, { goal: 'muscle' }) });
  assert.equal(habits.ok, true, habits.error);
  assert.deepEqual(worn(gas, 'tia@example.com'), ['Ladies Tank', 'M']);
  assert.equal(post({ action: 'setup', token: tia.token, shirt: 'tank', size: 'L' }).code, 'shirt');
  assert.deepEqual(summary(post).shirtCheck, ['Tia Shirt <tia@example.com> · Tulsa: Ladies Tank M']);
  assert.equal(post({ action: 'setup', token: tia.token, shirt: 'tee', size: 'M' }).ok, true);
  assert.deepEqual(worn(gas, 'tia@example.com'), ['T-Shirt', 'M']);
  assert.deepEqual(summary(post).shirtCheck, []);
});

test('moving there with a tank: refused until a T-Shirt size comes with it; with one, both change together; a T-Shirt moves as it is', () => {
  const { gas, post } = world();
  const ivy = joined(post, 'Ivy', 'okc', 'tank', 'S');
  const ian = joined(post, 'Ian', 'okc', 'tee', 'L');
  const stuck = post({ action: 'setup', token: ivy.token, gym: 'tulsa' });
  assert.deepEqual([stuck.ok, stuck.code, stuck.error], [false, 'shirt', 'Koda Tulsa is doing T-Shirts only. Choose a T-Shirt size first, then change your gym.']);
  assert.equal(row(gas, 'ivy@example.com').Gym, 'OKC', 'still there');
  const moved = post({ action: 'setup', token: ivy.token, gym: 'tulsa', shirt: 'tee', size: 'M' });
  assert.equal(moved.ok, true, moved.error);
  assert.deepEqual([row(gas, 'ivy@example.com').Gym, ...worn(gas, 'ivy@example.com')], ['Tulsa', 'T-Shirt', 'M']);
  assert.equal(post({ action: 'setup', token: ian.token, gym: 'tulsa' }).ok, true);
  assert.deepEqual([row(gas, 'ian@example.com').Gym, ...worn(gas, 'ian@example.com')], ['Tulsa', 'T-Shirt', 'L']);
});

test('once shirts are ordered, a move there keeps the tank (it’s been made); Kevin’s set-gym always goes through and says about the tank', () => {
  const { gas, post } = world({ shirt_changes_until: '2026-12-10' });
  const ivy = joined(post, 'Ivy', 'okc', 'tank', 'S');
  const moved = post({ action: 'setup', token: ivy.token, gym: 'tulsa' });
  assert.equal(moved.ok, true, moved.error);
  assert.deepEqual([row(gas, 'ivy@example.com').Gym, ...worn(gas, 'ivy@example.com')], ['Tulsa', 'Ladies Tank', 'S']);
  assert.equal(post({ action: 'setup', token: ivy.token, shirt: 'tee', size: 'S' }).code, 'locked_shirt', 'sizes are locked as before');

  joined(post, 'Nat', 'native', 'tank', 'L');
  joined(post, 'Ned', 'native', 'tee', 'L');
  const tank = post({ action: 'adminSetGym', key: ADMIN, email: 'nat@example.com', gym: 'tulsa' });
  assert.deepEqual([tank.ok, tank.gym, tank.tankAtTeeOnly], [true, 'tulsa', true]);
  assert.deepEqual(worn(gas, 'nat@example.com'), ['Ladies Tank', 'L'], 'Kevin asks them for a size');
  assert.equal(post({ action: 'adminSetGym', key: ADMIN, email: 'ned@example.com', gym: 'tulsa' }).tankAtTeeOnly, undefined);
  assert.equal(post({ action: 'adminSetGym', key: ADMIN, email: 'nat@example.com', gym: 'native' }).tankAtTeeOnly, undefined, 'and away again');
  // Someone Removed, or a Test account, isn't a shirt to sort out.
  post({ action: 'adminSetGym', key: ADMIN, email: 'nat@example.com', gym: 'tulsa' });
  assert.equal(summary(post).shirtCheck.length, 2);
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'nat@example.com', participantType: 'Test' }).ok, true);
  assert.deepEqual(summary(post).shirtCheck, ['Ivy Shirt <ivy@example.com> · Tulsa: Ladies Tank S']);
});
