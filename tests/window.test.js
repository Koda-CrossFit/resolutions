'use strict';

/**
 * The weekly window (Kevin, 11/11/2026): a week stays open until midnight on the Monday after it,
 * Mountain time (or the phone's own midnight if that comes first); and a finished week keeps the
 * finisher days it really had when it's caught up on that Monday.   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));

function world(at) {
  const gas = createGas();
  gas.setNow(at);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  assert.equal(post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: { welcome_email: false } }).ok, true);
  return { gas, post };
}

function join(post, setup) {
  const r = post({
    action: 'register', gym: 'ironview', memberType: 'member', first: 'Win', last: 'Dow', email: 'win@example.com', phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'M',
    setup: Object.assign({ goal: 'health', track: { workout: true }, plan: 'recommended', sleepHours: 7, coaches: [] }, setup || {}),
  });
  assert.equal(r.ok, true, r.error);
  return r;
}

test('last week locks at midnight Mountain time, even for a phone that is still on Monday', () => {
  const { gas, post } = world('2027-01-18T20:00:00-07:00');
  const r = join(post);
  // Denver: Tuesday 00:30. A phone in Los Angeles still says Monday the 18th.
  gas.setNow('2027-01-19T00:30:00-07:00');
  const west = (date) => post({ action: 'save', token: r.token, date, answers: { video: 1 }, patch: true, today: '2027-01-18' });
  assert.equal(west('2027-01-17').code, 'locked_day', 'Sunday of week 1: pulled at Denver midnight');
  assert.equal(west('2027-01-18').ok, true, 'the phone’s own today (week 2) is fine');
  // Denver: Monday 23:00. A phone in New York already says Tuesday: its own midnight came first.
  gas.setNow('2027-01-18T23:00:00-07:00');
  const east = post({ action: 'save', token: r.token, date: '2027-01-17', answers: { video: 1 }, patch: true, today: '2027-01-19' });
  assert.equal(east.code, 'locked_day');
  // And a Denver phone at 23:00 Monday can still change last week.
  assert.equal(post({ action: 'save', token: r.token, date: '2027-01-17', answers: { video: 1 }, patch: true, today: '2027-01-18' }).ok, true);
});

test('catching up a finished week on Monday keeps the finisher days it had, even after a setup change', () => {
  const { gas, post } = world('2027-01-11T20:00:00-07:00');
  const r = join(post, { track: { workout: true, finishers: true }, finishersPerWeek: 2 }); // Mon and Wed, the usual two
  const save = (date, answers) => {
    const out = post({ action: 'save', token: r.token, date, answers, patch: true });
    assert.equal(out.ok, true, out.error);
    return out.entry;
  };
  save('2027-01-11', { video: 1, workout: 1, finisher: 1 });
  gas.setNow('2027-01-12T20:00:00-07:00');
  save('2027-01-12', { video: 1, workout: 1 });
  // Monday of week 2: three a week from now on (Mon, Wed, Fri), then catch up Wed–Sun of week 1.
  gas.setNow('2027-01-18T19:00:00-07:00');
  const up = post({ action: 'setup', token: r.token, setup: { goal: 'health', track: { workout: true, finishers: true }, plan: 'recommended', sleepHours: 7, finishersPerWeek: 3, coaches: [] } });
  assert.equal(up.ok, true, up.error);
  const hasFinisher = (units) => units.some((u) => u[0] === 'finisher');
  for (const [date, its, score] of [['2027-01-13', true, 7.5], ['2027-01-14', false, 10], ['2027-01-15', false, 10], ['2027-01-16', false, 10], ['2027-01-17', false, 10]]) {
    const e = save(date, { video: 1, workout: 1 });
    assert.deepEqual([hasFinisher(e.u), e.s, e.f], [its, score, 0], date + ' keeps week 1’s days (Mon, Wed)');
  }
  const me = post({ action: 'me', token: r.token }).me;
  assert.deepEqual(me.checklists['2027-01-18'].find((i) => i.id === 'finisher').pick, { w: 2, i: 1, of: 3 }, 'this week uses the new days');
  assert.equal(me.history['2027-01-11'].s, 10, 'and the days already logged stay as they were');
});
