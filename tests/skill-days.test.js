'use strict';

/**
 * Skill work days (backend 1.15.0). Kevin, 12/14/2026: "let's build the skill work and give people a
 * choice between 1-2 days of skills and pick which day they want it to be on". Skill work is on the
 * list only on the days picked for it, with the skill they named, so the app can open its session.
 * A page opened before this knows none of it, and nothing it saves may wipe it.
 *   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));

/** The date of a challenge day: Day 1 is Monday, January 11, 2027. */
const D = (n) => new Date(Date.UTC(2027, 0, 10 + n)).toISOString().slice(0, 10);
/** 7 PM in Denver on that day. Day -30 is sign-up time. */
const at = (n) => D(n) + 'T19:00:00-07:00';

/** A new page's sign-up with skill work on Monday and Thursday. */
const SKILL = { goal: 'performance', track: { workout: true, skill: true }, skill: 'Double-unders', skillDays: [1, 4], coaches: [] };
/** A sign-up with finisher and mobility days picked and skill work from a page that has no skill days. */
const PICKED = {
  goal: 'muscle', track: { workout: true, finishers: true, skill: true, mobility: true }, skill: 'Pull-ups',
  finishersPerWeek: 2, finisherDays: [2, 4], mobility: 'Hips and quads', mobilityAreas: ['hips'], mobilityDays: [1, 4], coaches: [],
};

function world(day) {
  const gas = createGas();
  gas.setNow(at(day === undefined ? -30 : day));
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const r = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: { welcome_email: false } });
  assert.equal(r.ok, true, r.error);
  return { gas, post };
}

function register(post, setup, email) {
  return post({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Sam', last: 'Skill', email: email || 'sam@example.com', phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'M', setup });
}

function join(post, setup, email) {
  const r = register(post, setup, email);
  assert.equal(r.ok, true, r.error);
  const ok = (body) => {
    const out = post(Object.assign({ token: r.token }, body));
    assert.equal(out.ok, true, out.error);
    return out;
  };
  return {
    id: r.me.person.id,
    signedUp: r.me,
    me: () => ok({ action: 'me' }).me,
    save: (n, answers) => ok({ action: 'save', date: D(n), answers, patch: true }).entry,
    setup: (change, rest) => ok(Object.assign({ action: 'setup', setup: change }, rest || {})).me,
  };
}

/** What a page from before skill days sends for a Profile edit: the setup without them. */
function oldPage(me, change) {
  const s = Object.assign({}, me.person.setup, change || {});
  const track = Object.assign({}, me.person.setup.track, (change || {}).track || {});
  const out = { goal: s.goal, track, coaches: s.coaches };
  [['finishers', 'finishersPerWeek'], ['finishers', 'finisherDays'], ['skill', 'skill'], ['mobility', 'mobility'], ['mobility', 'mobilityAreas'], ['mobility', 'mobilityDays']].forEach(([habit, field]) => {
    if (track[habit]) out[field] = s[field];
  });
  return out;
}
/** The new page: the skill days too. */
const newPage = (me, change) => Object.assign(oldPage(me, change), { skillDays: Object.assign({}, me.person.setup, change || {}).skillDays });

const stored = (gas, id, column) => JSON.parse(gas.rows('App Data').find((r) => r.ID === id)[column || 'Setup']);
const item = (me, n, id) => me.checklists[D(n)] && me.checklists[D(n)].find((i) => i.id === id);
const daysWith = (me, id) => Object.keys(me.checklists).filter((date) => me.checklists[date].some((i) => i.id === id)).map((date) => Math.round((Date.parse(date) - Date.parse(D(1))) / 86400000) + 1);
const days = (me) => [me.person.setup.skillDays, me.person.setup.pickSkillDays];

/** App Data as an older backend left it. */
function storeSetup(gas, id, setup) {
  const sheet = gas.sheet('App Data');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = gas.rows('App Data').find((r) => r.ID === id)._row;
  sheet.getRange(row, head.indexOf('Setup') + 1).setValue(JSON.stringify(Object.assign({ id }, setup)));
}

test('skill work is on the list only on its days, with the skill they named; the list before Day 1 says which days', () => {
  const { gas, post } = world();
  assert.deepEqual(post({ action: 'config' }).config.skillChoices, [1, 2]);
  const sam = join(post, SKILL);
  const s = sam.signedUp.person.setup;
  assert.deepEqual([s.skill, s.skillDays, s.pickSkillDays, s.pickDays], ['Double-unders', [1, 4], false, false]);
  assert.deepEqual(sam.signedUp.preview.find((i) => i.id === 'skill'), { id: 'skill', label: 'Skill work', sub: 'Double-unders · Mon, Thu', icon: 'target', units: [['skill', 1, 0]] });
  assert.match(gas.rows('Participants')[0]['Daily Checklist'], /Skill: Double-unders \(Mon, Thu\)$/);
  gas.setNow(at(8)); // Monday of week 2: week 1 is still open
  const me = sam.me();
  assert.deepEqual(daysWith(me, 'skill'), [1, 4, 8]);
  assert.deepEqual([1, 4, 8].map((n) => item(me, n, 'skill').pick), [
    { w: 1, i: 1, of: 2, skill: 'Double-unders' }, { w: 1, i: 2, of: 2, skill: 'Double-unders' }, { w: 2, i: 1, of: 2, skill: 'Double-unders' },
  ]);
  assert.deepEqual([item(me, 1, 'skill').label, item(me, 1, 'skill').sub], ['Skill work', 'Double-unders']);
  // It counts only there: a No lowers a Monday, and a Tuesday has nothing to answer for it.
  const mon = sam.save(1, { video: 1, workout: 1, skill: 0 });
  assert.deepEqual([mon.m, mon.e, mon.s], [4, 3, 7.5]);
  const tue = sam.save(2, { video: 1, workout: 1 });
  assert.deepEqual([tue.m, tue.s, tue.u.map((u) => u[0]).filter((k) => k !== 'bonus')], [3, 10, ['video', 'workout']]);
});

test('skill days are checked when skill work is on: 1 or 2 of them, each a day of the week; kept each once, in week order', () => {
  const { post } = world();
  [[], [1, 2, 3], [0], [8], ['Mon'], [1.5], 'Tue', {}].forEach((bad, i) => {
    const r = register(post, Object.assign({}, SKILL, { skillDays: bad }), 'bad' + i + '@example.com');
    assert.deepEqual([r.ok, r.error], [false, 'Pick 1 or 2 days for your skill work.'], JSON.stringify(bad));
  });
  assert.deepEqual(join(post, Object.assign({}, SKILL, { skillDays: [5, 2, 5] })).signedUp.person.setup.skillDays, [2, 5]);
  const off = join(post, { goal: 'health', track: { workout: true }, skillDays: [1, 2, 3, 4], coaches: [] }, 'off@example.com');
  assert.deepEqual(days(off.signedUp), [[], false], 'with skill work off they aren’t read');
});

test('a sign-up from a page before skill days gets Tuesday and Friday as our guess, with a flag of its own; a save of something else leaves it a guess, Keep these makes it theirs', () => {
  const { gas, post } = world();
  const sam = join(post, PICKED);
  assert.deepEqual([...days(sam.signedUp), sam.signedUp.person.setup.pickDays], [[2, 5], true, false], 'the older page’s Pick your days card stays away: it could never send them');
  assert.deepEqual(stored(gas, sam.id).ourPick, { skillDays: true });
  assert.deepEqual(days(sam.setup(oldPage(sam.me(), { goal: 'fatloss' }))), [[2, 5], true]);
  const kept = sam.setup(newPage(sam.me()));
  assert.deepEqual(days(kept), [[2, 5], false]);
  assert.equal(stored(gas, sam.id).ourPick, undefined);
  assert.deepEqual([kept.person.setup.finisherDays, kept.person.setup.mobilityDays], [[2, 4], [1, 4]]);
});

test('someone signed up before skill days gets them as our guess, and their lists follow them', () => {
  const { gas, post } = world();
  const sam = join(post, SKILL);
  storeSetup(gas, sam.id, { goal: 'performance', track: { workout: true, skill: true }, skill: 'HSPU', coaches: [] });
  const me = sam.me();
  assert.deepEqual([...days(me), me.person.setup.pickDays], [[2, 5], true, false]);
  assert.equal(me.preview.find((i) => i.id === 'skill').sub, 'HSPU · Tue, Fri');
  gas.setNow(at(7));
  assert.deepEqual(daysWith(sam.me(), 'skill'), [2, 5]);
});

test('an older page never wipes skill days: a shirt size, the goal, other skill words; turned off and on there, they come back', () => {
  const { gas, post } = world();
  const sam = join(post, Object.assign({}, SKILL, { skillDays: [3] }));
  assert.deepEqual(days(sam.setup(oldPage(sam.me()), { shirt: 'tank', size: 'S' })), [[3], false]);
  assert.deepEqual(days(sam.setup(oldPage(sam.me(), { goal: 'fatloss' }))), [[3], false]);
  const words = sam.setup(oldPage(sam.me(), { skill: 'Pull-ups' }));
  assert.deepEqual([words.person.setup.skill, ...days(words)], ['Pull-ups', [3], false]);
  const off = sam.setup(oldPage(sam.me(), { track: { skill: false } }));
  assert.ok(!off.preview.some((i) => i.id === 'skill'));
  assert.deepEqual(stored(gas, sam.id).skillDays, [3], 'only put away');
  assert.deepEqual(days(sam.setup(oldPage(sam.me(), { track: { skill: true }, skill: 'Pull-ups' }))), [[3], false]);
  assert.deepEqual(days(sam.setup(newPage(sam.me(), { skillDays: [1, 6] }))), [[1, 6], false], 'and the new page changes them');
});

test('skill work done on another day stays, with no session; a No there is ignored, and taking the Yes back takes it off', () => {
  const { gas, post } = world();
  const sam = join(post, SKILL); // Mon, Thu
  gas.setNow(at(3)); // Wednesday
  const no = sam.save(3, { video: 1, workout: 1, skill: 0 });
  assert.deepEqual([no.a, no.m], [{ video: 1, workout: 1 }, 3]);
  const yes = sam.save(3, { skill: 1 });
  assert.deepEqual([yes.a.skill, yes.m, yes.s], [1, 4, 10]);
  assert.deepEqual(item(sam.me(), 3, 'skill'), { id: 'skill', label: 'Skill work', sub: '', icon: 'target', units: [['skill', 1, 0]] });
  assert.deepEqual(stored(gas, sam.id, 'History')[D(3)].x, ['skill']);
  const back = sam.save(3, { skill: null });
  assert.deepEqual([back.a, back.m], [{ video: 1, workout: 1 }, 3]);
  // Done today, then its days moved: it stays done.
  gas.setNow(at(4));
  sam.save(4, { video: 1, skill: 1 });
  const moved = sam.setup(newPage(sam.me(), { skillDays: [2, 5] }));
  assert.deepEqual([moved.history[D(4)].a.skill, item(moved, 4, 'skill').pick], [1, undefined]);
});

test('which session a skill day gets: its week, which of its days, how many a week, and the skill named that day', () => {
  const { gas, post } = world();
  const sam = join(post, SKILL); // Mon, Thu
  gas.setNow(at(3)); // Wednesday: other words and days from today
  const me = sam.setup(newPage(sam.me(), { skill: 'Pull-ups', skillDays: [1, 3] }));
  assert.deepEqual([item(me, 1, 'skill').pick, item(me, 3, 'skill').pick], [{ w: 1, i: 1, of: 2, skill: 'Double-unders' }, { w: 1, i: 2, of: 2, skill: 'Pull-ups' }], 'a blank day before it keeps what it had');
  gas.setNow(at(40));
  const end = sam.me();
  assert.deepEqual(daysWith(end, 'skill'), [36, 38]);
  assert.deepEqual(item(end, 38, 'skill').pick, { w: 6, i: 2, of: 2, skill: 'Pull-ups' });
  const once = sam.setup(newPage(end, { skillDays: [5] }));
  assert.deepEqual(item(once, 40, 'skill').pick, { w: 6, i: 1, of: 1, skill: 'Pull-ups' });
});

test('a blank day kept from before skill days had skill work every day, and keeps it', () => {
  const { gas, post } = world();
  const sam = join(post, SKILL); // Mon, Thu
  gas.setNow(at(3));
  storeSetup(gas, sam.id, Object.assign(stored(gas, sam.id), { was: [{ until: D(2), track: { workout: true, skill: true }, skill: 'Muscle-ups' }] }));
  const me = sam.me();
  assert.deepEqual([1, 2, 3].map((n) => (item(me, n, 'skill') || {}).sub), ['Muscle-ups', 'Muscle-ups', undefined]);
  assert.equal(item(me, 2, 'skill').pick, undefined);
});
