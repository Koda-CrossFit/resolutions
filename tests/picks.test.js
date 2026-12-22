'use strict';

/**
 * Finisher days, mobility areas and days, and habits of their own (backend 1.14.0). Kevin, 12/10/2026:
 * "They should be able to pick how many days per week they'd like to do and what days they will get
 * put on. same with mobility work", and "let's make it so people can pick multiple of their own
 * additional habits". A page opened before this knows none of it, and nothing it saves may wipe it.
 *   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
const HIPS = 'Hips and quads';
const SHOULDERS = 'Shoulders and upper back';

/** The date of a challenge day: Day 1 is Monday, January 11, 2027, and Day 42 a Sunday. */
const D = (n) => new Date(Date.UTC(2027, 0, 10 + n)).toISOString().slice(0, 10);
/** 7 PM in Denver on that day. Day -30 is sign-up time (December 12, 2026). */
const at = (n) => D(n) + 'T19:00:00-07:00';

/** What a new page sends at sign-up: everything the older one does, and the new fields. */
const NEW = {
  goal: 'muscle', track: { workout: true, finishers: true, mobility: true, other: true },
  finishersPerWeek: 2, finisherDays: [2, 4], // Tue, Thu
  mobility: HIPS + ', ' + SHOULDERS, mobilityAreas: ['hips', 'shoulders'], mobilityDays: [1, 4], // Mon, Thu
  own: ['Read 10 pages', 'No alcohol'], other: ['Read 10 pages', 'No alcohol'], coaches: [],
};
/** What a page from before 1.14.0 sends at sign-up: the old fields only. */
const OLD = { goal: 'muscle', track: { workout: true, finishers: true, mobility: true, other: true }, finishersPerWeek: 2, mobility: 'Hips and ankles', other: ['Read 10 pages'], coaches: [] };

function world(day, settings) {
  const gas = createGas();
  gas.setNow(at(day === undefined ? -30 : day));
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const r = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false }, settings || {}) });
  assert.equal(r.ok, true, r.error);
  return { gas, post };
}

function register(post, setup, extra) {
  return post(Object.assign({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Pat', last: 'Picker', email: 'pat@example.com', phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'M', setup }, extra || {}));
}

/** Someone signed up, with their own calls. Each must work; send is the plain reply, for one that may not. */
function join(post, setup, extra) {
  const r = register(post, setup || NEW, extra);
  assert.equal(r.ok, true, r.error);
  const send = (body) => post(Object.assign({ token: r.token }, body));
  const ok = (body) => {
    const out = send(body);
    assert.equal(out.ok, true, out.error);
    return out;
  };
  return {
    id: r.me.person.id,
    signedUp: r.me,
    send,
    me: (today) => ok({ action: 'me', today }).me,
    /** A day's answers, as the app sends them: only what changed. Comes back as the day was kept. */
    save: (n, answers, today) => ok({ action: 'save', date: D(n), answers, patch: true, today }).entry,
    setup: (change, rest) => ok(Object.assign({ action: 'setup', setup: change }, rest || {})).me,
  };
}

/** What a page sends for a Profile edit, read off the me it has: the old fields, for the habits that are on. */
function fields(me, change) {
  const s = Object.assign({}, me.person.setup, change || {});
  const track = Object.assign({}, me.person.setup.track, (change || {}).track || {});
  const out = { goal: s.goal, track, coaches: s.coaches };
  [['nutrition', 'plan'], ['sleep', 'sleepHours'], ['protein', 'proteinG'], ['hydration', 'hydrationOz'], ['finishers', 'finishersPerWeek'], ['skill', 'skill'], ['mobility', 'mobility'], ['other', 'other']].forEach(([habit, field]) => {
    if (track[habit]) out[field] = s[field];
  });
  return out;
}

/** The page from before (app 1.8.0): it shows and sends only the first habit of their own. */
function oldPage(me, change) {
  const out = fields(me, change);
  if (out.other) out.other = out.other.slice(0, 1);
  return out;
}

/** The new page: the days, areas and all their own habits too (own: words in change). */
function newPage(me, change) {
  const s = Object.assign({}, me.person.setup, change || {});
  const out = fields(me, change);
  if (out.track.finishers) Object.assign(out, { finisherDays: s.finisherDays, finishersPerWeek: s.finisherDays.length });
  if (out.track.mobility) Object.assign(out, { mobilityAreas: s.mobilityAreas, mobilityDays: s.mobilityDays });
  if (out.track.skill && (s.skillDays || []).length) out.skillDays = s.skillDays; // (1.15.0)
  if (out.track.other) out.own = out.other = s.own.map((h) => h.text || h);
  return out;
}

/** A person's App Data, as stored. */
const stored = (gas, id, column) => JSON.parse(gas.rows('App Data').find((r) => r.ID === id)[column || 'Setup']);

/** App Data as the backend before 1.14.0 left it: no days, areas or numbers, whatever the sign-up had. */
function fromBefore(gas, id, setup, history) {
  const sheet = gas.sheet('App Data');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = gas.rows('App Data').find((r) => r.ID === id)._row;
  sheet.getRange(row, head.indexOf('Setup') + 1).setValue(JSON.stringify(Object.assign({ id }, setup)));
  sheet.getRange(row, head.indexOf('History') + 1).setValue(JSON.stringify(Object.assign({ _id: id }, history || {})));
}

/** The finisher, mobility and own-habit part of a reply's setup. */
function picks(me) {
  const s = me.person.setup;
  return { finisherDays: s.finisherDays, mobilityAreas: s.mobilityAreas, mobilityDays: s.mobilityDays, own: s.own.map((h) => h.n + ' ' + h.text), pickDays: s.pickDays };
}

/** What's on a day's list, without the video, the workout and the bonus. */
const list = (me, n) => me.checklists[D(n)].map((i) => i.id).filter((id) => ['video', 'workout', 'bonus'].indexOf(id) < 0);
const item = (me, n, id) => me.checklists[D(n)].find((i) => i.id === id);
/** The open days that have something on their list. */
const daysWith = (me, id) => Object.keys(me.checklists).filter((date) => me.checklists[date].some((i) => i.id === id)).map((date) => Math.round((Date.parse(date) - Date.parse(D(1))) / 86400000) + 1);
const checkin = (gas, n, id) => gas.rows('Check-ins').find((r) => r.Date === D(n) && (!id || r.ID === id));

/* --------------------------------------------------------------------- the contract ---- */

test('the app gets their picks, the list before Day 1 with the days on it, and each day’s list with only what’s on that day', () => {
  const { gas, post } = world();
  const config = post({ action: 'config' }).config;
  assert.deepEqual([config.finisherChoices, config.mobilityChoices], [[1, 2, 3], [2, 3]]);

  const pat = join(post);
  const s = pat.signedUp.person.setup;
  assert.deepEqual([s.finishersPerWeek, s.finisherDays, s.mobility, s.mobilityAreas, s.mobilityDays, s.pickDays], [2, [2, 4], HIPS + ', ' + SHOULDERS, ['hips', 'shoulders'], [1, 4], false]);
  assert.deepEqual([s.own, s.other], [[{ n: 1, text: 'Read 10 pages' }, { n: 2, text: 'No alcohol' }], ['Read 10 pages', 'No alcohol']]);
  ['id', 'was', 'ourPick', 'ownMax', 'ownPast', 'mobilityTyped'].forEach((k) => assert.equal(k in s, false, k + ' is only for the server'));

  // Before Day 1: both on the list, with their days.
  const before = (id) => pat.signedUp.preview.find((i) => i.id === id);
  assert.deepEqual(before('finisher'), { id: 'finisher', label: 'Finisher', sub: 'Tue, Thu', icon: 'bolt', units: [['finisher', 1, 0]] });
  assert.deepEqual(before('mobility'), { id: 'mobility', label: 'Mobility', sub: HIPS + '\u00a0+ ' + SHOULDERS + ' · Mon, Thu', icon: 'stretch', units: [['mobility', 1, 0]] });
  assert.deepEqual(before('other2'), { id: 'other2', label: 'No alcohol', sub: '', icon: 'star', units: [['other2', 1, 0, 'No alcohol']] });

  // Sunday of week 1: the whole week is open.
  gas.setNow(at(7));
  const me = pat.me();
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((n) => list(me, n).join(' ')), [
    'mobility other1 other2', 'finisher other1 other2', 'other1 other2', 'finisher mobility other1 other2', 'other1 other2', 'other1 other2', 'other1 other2',
  ]);
  const finisher = { id: 'finisher', label: 'Finisher', sub: '', icon: 'bolt', units: [['finisher', 1, 0]], pick: { w: 1, i: 2, of: 2 } };
  const mobility = { id: 'mobility', label: 'Mobility', sub: HIPS + '\u00a0+ ' + SHOULDERS, icon: 'stretch', units: [['mobility', 1, 0]], pick: { w: 1, i: 2, of: 2, areas: ['hips', 'shoulders'] } };
  const read = { id: 'other1', label: 'Read 10 pages', sub: '', icon: 'star', units: [['other1', 1, 0, 'Read 10 pages']] };
  assert.deepEqual([item(me, 4, 'finisher'), item(me, 4, 'mobility'), item(me, 4, 'other1')], [finisher, mobility, read]);
  // And the same once the day is saved. The words of their own habits are saved with it, nothing else in slot 4.
  const entry = pat.save(4, { finisher: 1, mobility: 0, other1: 1 });
  assert.deepEqual(entry.u.filter((u) => /^(finisher|mobility|other)/.test(u[0])), [['finisher', 1, 0], ['mobility', 1, 0], ['other1', 1, 0, 'Read 10 pages'], ['other2', 1, 0, 'No alcohol']]);
  assert.deepEqual(Object.keys(entry).sort(), ['a', 'b', 'd', 'e', 'f', 'm', 'n', 'p', 's', 't', 'u']);
  const after = pat.me();
  assert.deepEqual([item(after, 4, 'finisher'), item(after, 4, 'mobility'), item(after, 4, 'other1')], [finisher, mobility, read]);
  assert.deepEqual(after.history[D(4)], entry);
  assert.deepEqual([pat.signedUp.finishers, me.finishers], [[], []], 'the older page shows a card when this isn’t empty');
});

test('a list that can’t be right is refused with a plain sentence, at sign-up and on the Profile, and nothing is saved', () => {
  const { gas, post } = world();
  const pat = join(post);
  const was = gas.rows('App Data')[0].Setup;
  const finishers = 'Pick 1 to 3 days for your finishers.';
  const area = 'Pick what you want to loosen up.';
  const days = 'Pick 2 or 3 days for your mobility.';
  const refused = [
    [{ finisherDays: [] }, finishers], [{ finisherDays: [1, 2, 3, 4] }, finishers], [{ finisherDays: [0] }, finishers], [{ finisherDays: [3, 8] }, finishers],
    [{ finisherDays: [2.5] }, finishers], [{ finisherDays: ['Mon'] }, finishers], [{ finisherDays: 'Mon, Wed' }, finishers], [{ finisherDays: [null] }, finishers],
    [{ mobilityAreas: [] }, area], [{ mobilityAreas: ['knees'] }, area], [{ mobilityAreas: ['hips', 'constructor'] }, area], [{ mobilityAreas: 'hips' }, area],
    [{ mobilityAreas: ['hips', 'ankles', 'shoulders'] }, 'Pick 1 or 2 areas for your mobility.'],
    [{ mobilityDays: [1] }, days], [{ mobilityDays: [2, 2] }, days], [{ mobilityDays: [1, 2, 3, 4] }, days], [{ mobilityDays: [] }, days],
    [{ own: ['One', 'Two', 'Three', 'Four'] }, 'Pick up to 3 habits of your own.'], [{ own: [] }, 'Add the habit you want to track, or turn it off.'], [{ own: ['', '   '] }, 'Add the habit you want to track, or turn it off.'],
  ];
  for (const [change, sentence] of refused) {
    const setup = Object.assign({}, NEW, change);
    const signUp = register(post, setup, { email: 'new@example.com' });
    const edit = pat.send({ action: 'setup', setup });
    assert.deepEqual([signUp.ok, signUp.error, edit.ok, edit.error], [false, sentence, false, sentence], JSON.stringify(change));
  }
  // (An older page can't send four, but one from somewhere else isn't cut off without a word either.)
  assert.equal(register(post, Object.assign({}, OLD, { other: ['One', 'Two', 'Three', 'Four'] }), { email: 'new@example.com' }).error, 'Pick up to 3 habits of your own.');
  assert.deepEqual([gas.rows('Accounts').length, gas.rows('App Data').length, gas.rows('App Data')[0].Setup], [1, 1, was]);
  // Off, they aren't looked at.
  const off = pat.setup(Object.assign({}, NEW, { track: { workout: true }, finisherDays: [], mobilityAreas: ['knees'], mobilityDays: [1], own: ['One', 'Two', 'Three', 'Four'] }));
  assert.deepEqual([off.preview.map((i) => i.id), off.person.setup.own, off.person.setup.pickDays], [['video', 'workout'], [], false]);
});

test('days come back in week order and once each, areas in the order picked, and own habits without blanks and repeats', () => {
  const { post } = world();
  const pat = join(post, Object.assign({}, NEW, { finisherDays: ['5', 1, 5, 3], mobilityAreas: ['shoulders', 'ankles', 'shoulders'], mobilityDays: [7, 2, 2, 6], own: ['  Read   10 pages ', '', 'READ 10 PAGES', 'Walk', null, 'walk ', 'No alcohol'] }));
  assert.deepEqual(picks(pat.signedUp), { finisherDays: [1, 3, 5], mobilityAreas: ['shoulders', 'ankles'], mobilityDays: [2, 6, 7], own: ['1 Read 10 pages', '2 Walk', '3 No alcohol'], pickDays: false });
  assert.deepEqual([pat.signedUp.person.setup.finishersPerWeek, pat.signedUp.person.setup.mobility], [3, SHOULDERS + ', Ankles and calves']);
});

test('the Daily Checklist column and the Log say the days, the areas and each habit of their own', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [1, 3], mobilityAreas: ['hips'], mobilityDays: [2, 4] }));
  const cell = () => gas.rows('Participants')[0]['Daily Checklist'];
  assert.equal(cell(), 'Workout · Finishers Mon, Wed · Mobility: Hips and quads (Tue, Thu) · Other: Read 10 pages · Other: No alcohol');
  pat.setup(newPage(pat.me(), { finisherDays: [6], own: ['Walk'] }));
  assert.equal(cell(), 'Workout · Finishers Sat · Mobility: Hips and quads (Tue, Thu) · Other: Walk');
  assert.equal(gas.rows('Log').filter((l) => l.What === 'Changed setup').pop().Detail, cell());
});

test('two areas read "A + B" with their days in brackets on the sheet, in plain spaces; the app’s rows keep the "+" off the start of a line', () => {
  // (Review 12/11/2026: the cell read "Mobility: Hips and quads, Shoulders and upper back Tue, Thu, Sat".)
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { mobilityAreas: ['hips', 'shoulders'], mobilityDays: [2, 4, 6] }));
  const cell = gas.rows('Participants')[0]['Daily Checklist'];
  assert.equal(cell, 'Workout · Finishers Tue, Thu · Mobility: Hips and quads + Shoulders and upper back (Tue, Thu, Sat) · Other: Read 10 pages · Other: No alcohol');
  assert.equal(cell.indexOf('\u00a0'), -1, 'no no-break space on the sheet');
  // In the app, a no-break space before "+": before Day 1 with the days, on a day of theirs without them.
  assert.equal(pat.signedUp.preview.find((i) => i.id === 'mobility').sub, HIPS + '\u00a0+ ' + SHOULDERS + ' · Tue, Thu, Sat');
  gas.setNow(at(2));
  assert.equal(item(pat.me(), 2, 'mobility').sub, HIPS + '\u00a0+ ' + SHOULDERS);
  // The words a page from before 1.14.0 reads are as they were.
  assert.equal(pat.me().person.setup.mobility, HIPS + ', ' + SHOULDERS);
});

test('an emoji in a habit of their own is kept whole; half of one goes, whether the cut at 60 splits it or a request sends one', () => {
  // (Review 12/11/2026: a lone half is 6 characters in App Data's JSON, "\ud83d", and is no use to anyone.)
  const { gas, post } = world();
  const clean = (value, max) => gas.run((ctx) => ctx.res27CleanText_(value, max));
  assert.deepEqual([clean('Read 📚'), clean('😀😀', 4)], ['Read 📚', '😀😀'], 'pairs stay');
  assert.deepEqual([clean('a'.repeat(59) + '📚', 60), clean('😀😀', 3)], ['a'.repeat(59), '😀'], 'a cut through one drops its first half');
  assert.deepEqual([clean('Wa\ud83dlk'), clean('Walk\ud83d'), clean('\udc00Walk'), clean('Walk\udc00\ud83d')], ['Walk', 'Walk', 'Walk', 'Walk'], 'a half sent on purpose: either half, anywhere');
  // Through a sign-up: the habits as kept, the sheet, and no half left in App Data.
  const pat = join(post, Object.assign({}, NEW, { own: ['Read 📚', 'a'.repeat(59) + '📚', 'No\ud83d alcohol'] }));
  assert.deepEqual(stored(gas, pat.id).own.map((h) => h.text), ['Read 📚', 'a'.repeat(59), 'No alcohol']);
  assert.equal(/\\ud[89ab]/i.test(gas.rows('App Data')[0].Setup), false, gas.rows('App Data')[0].Setup);
  assert.match(gas.rows('Participants')[0]['Daily Checklist'], /· Other: Read 📚 · Other: a{59} · Other: No alcohol$/);
});

test('a half emoji that goes takes the space beside it at the end too: "Walk " and a half is "Walk"', () => {
  // (Re-review 12/11/2026: the half went and the space before it stayed, "Walk ".)
  const { gas, post } = world();
  const clean = (value, max) => gas.run((ctx) => ctx.res27CleanText_(value, max));
  assert.equal(clean('Walk \ud83d'), 'Walk');
  assert.deepEqual([clean('\udc00 Walk'), clean('a'.repeat(58) + ' 📚', 60)], ['Walk', 'a'.repeat(58)], 'a half sent at the start, or a cut through an emoji after a space');
  assert.deepEqual([clean('Walk 📚'), clean(' Walk  ')], ['Walk 📚', 'Walk'], 'nothing else changes');
  // Through a sign-up: kept as "Walk", and the sheet says so.
  const pat = join(post, Object.assign({}, NEW, { own: ['Walk \ud83d', 'a'.repeat(58) + ' 📚'] }));
  assert.deepEqual(stored(gas, pat.id).own.map((h) => h.text), ['Walk', 'a'.repeat(58)]);
  assert.match(gas.rows('Participants')[0]['Daily Checklist'], /· Other: Walk · Other: a{58}$/);
});

/* ----------------------------------------------------------- people from before this ---- */

test('someone who signed up before this gets the usual days for as many a week as they chose and the areas their words name, marked as our guess; only a save stores it', () => {
  for (const [perWeek, days, text] of [[1, [3], 'Wed'], [2, [1, 3], 'Mon, Wed'], [3, [1, 3, 5], 'Mon, Wed, Fri']]) {
    const { gas, post } = world();
    const pat = join(post, OLD);
    fromBefore(gas, pat.id, Object.assign({}, OLD, { finishersPerWeek: perWeek }));
    const was = gas.rows('App Data')[0];
    const me = pat.me();
    assert.deepEqual(picks(me), { finisherDays: days, mobilityAreas: ['hips', 'ankles'], mobilityDays: [2, 4], own: ['1 Read 10 pages'], pickDays: true }, perWeek + ' a week');
    assert.deepEqual([me.person.setup.finishersPerWeek, me.person.setup.mobility, me.person.setup.other], [perWeek, 'Hips and ankles', ['Read 10 pages']], 'what they typed is still theirs');
    assert.deepEqual([me.preview.find((i) => i.id === 'finisher').sub, me.preview.find((i) => i.id === 'mobility').sub], [text, 'Hips and quads\u00a0+ Ankles and calves · Tue, Thu']);
    assert.deepEqual(post({ action: 'login', email: 'pat@example.com', password: 'secret1' }).me.person.setup, me.person.setup);
    assert.deepEqual(gas.rows('App Data')[0], was, 'reading writes nothing');
    // "Keep these": the new page saves them as they are, and they're theirs now.
    const kept = pat.setup(newPage(me));
    assert.deepEqual(picks(kept), Object.assign(picks(me), { pickDays: false }));
    assert.equal(kept.person.setup.mobility, 'Hips and quads, Ankles and calves');
    assert.equal(gas.rows('Participants')[0]['Daily Checklist'], 'Workout · Finishers ' + text + ' · Mobility: Hips and quads + Ankles and calves (Tue, Thu) · Other: Read 10 pages');
    assert.equal(pat.me().person.setup.pickDays, false, 'and the app never asks again');
  }
});

test('a sign-up on a page from before this works the same; the app only asks about habits that are on', () => {
  const { gas, post } = world();
  const pat = join(post, OLD);
  assert.deepEqual(picks(pat.signedUp), { finisherDays: [1, 3], mobilityAreas: ['hips', 'ankles'], mobilityDays: [2, 4], own: ['1 Read 10 pages'], pickDays: true });
  // Mobility picked: the finisher days are still a guess. Finishers off: nothing left to ask.
  const some = newPage(pat.me());
  delete some.finisherDays;
  assert.deepEqual(picks(pat.setup(some)), { finisherDays: [1, 3], mobilityAreas: ['hips', 'ankles'], mobilityDays: [2, 4], own: ['1 Read 10 pages'], pickDays: true });
  assert.equal(pat.setup(newPage(pat.me(), { track: { finishers: false } })).person.setup.pickDays, false);
  // Nobody is asked who tracks neither, or has no setup on App Data at all.
  const none = join(post, { goal: 'health', track: { workout: true }, coaches: [] }, { email: 'none@example.com' });
  assert.deepEqual(picks(none.signedUp), { finisherDays: [], mobilityAreas: [], mobilityDays: [], own: [], pickDays: false });
  fromBefore(gas, none.id, {});
  assert.deepEqual(picks(none.me()), { finisherDays: [], mobilityAreas: [], mobilityDays: [], own: [], pickDays: false });
});

/** Mobility words typed before there were areas to pick, and the areas the server makes of them. */
const TYPED = [
  ['Hips', ['hips']], ['Ankles', ['ankles']], ['Shoulders', ['shoulders']], ['Upper back', ['shoulders']], ['Hamstrings', ['hamstrings']], ['Wrists', ['shoulders']], ['Overhead position', ['shoulders']], ['Squat depth', ['hips']],
  ['Hips and ankles', ['hips', 'ankles']], ['ankles, hips + shoulders', ['ankles', 'hips']], ['Front rack', ['shoulders']], ['T-spine', ['shoulders']], ['tight hammies & calves', ['hamstrings', 'ankles']], ['Hammy', ['hamstrings']], ['hammer curls', ['hips']], ['my hams', ['hamstrings']], ['Quads', ['hips']],
  ['everything', ['hips']], ['flat feet', ['hips']], ['Champion mindset', ['hips']], ['', ['hips']],
];
/** The ones of those that name no area (the server's hips is a guess). */
const NAMES_NONE = ['hammer curls', 'everything', 'flat feet', 'Champion mindset', ''];

test('the areas come from what people typed: each of the older page’s ideas, the two named first, and hips when it names none', () => {
  const { gas } = world();
  for (const [words, areas] of TYPED) assert.deepEqual(gas.call('res27AreasFrom_', words), areas, words);
});

test('the page reads the same areas in the same words as the server (areasFrom in assets/app.js, for a draft or a copy saved by an older page), and leaves it to them when the words name none', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = src.indexOf('  function areasFrom(words) {');
  const to = src.indexOf('\n  }\n', from);
  assert.ok(from > 0 && to > from, 'assets/app.js has areasFrom');
  const areasFrom = vm.runInNewContext('(function () { var AREAS_MAX = 2;\n' + src.slice(from, to + 4) + ' return areasFrom; })()');
  for (const [words, areas] of TYPED) assert.deepEqual(Array.from(areasFrom(words)), NAMES_NONE.includes(words) ? [] : areas, words);
});

/* ------------------------------------------------------------------- an older page ---- */

test('an older page never wipes days, areas or habits of their own: its shirt size, its habits page and its details page', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [2, 4, 6], mobilityAreas: ['ankles', 'hips'], mobilityDays: [1, 3, 5], own: ['Read 10 pages', 'No alcohol', 'Walk'] }));
  const mine = { finisherDays: [2, 4, 6], mobilityAreas: ['ankles', 'hips'], mobilityDays: [1, 3, 5], own: ['1 Read 10 pages', '2 No alcohol', '3 Walk'], pickDays: false };
  assert.deepEqual(picks(pat.signedUp), mine);
  const same = (me, why) => assert.deepEqual(picks(me), mine, why);
  const was = stored(gas, pat.id);

  // Every Profile edit there sends the whole setup, whatever was changed.
  const shirt = pat.setup(oldPage(pat.me()), { shirt: 'tank', size: 'S' });
  same(shirt, 'a shirt size');
  assert.deepEqual([shirt.person.shirt, shirt.person.size, shirt.person.setup.mobility], ['tank', 'S', 'Ankles and calves, Hips and quads']);
  assert.deepEqual(stored(gas, pat.id), was, 'the setup is stored exactly as it was');
  same(pat.setup(oldPage(pat.me(), { goal: 'fatloss' })), 'the goal');
  same(pat.setup(oldPage(pat.me(), { track: { sleep: true, recovery: true }, sleepHours: 8 })), 'the habits page: two more on');
  same(pat.setup(oldPage(pat.me(), { sleepHours: 7 })), 'the details page: another number of hours');
  // (Its boxes are typed in, so the same words can come back in another case or with a space.)
  same(pat.setup(oldPage(pat.me(), { mobility: 'ankles and calves, hips and quads ' })), 'the same mobility words');

  // Turned off and on again there: what they picked was only put away.
  const off = pat.setup(oldPage(pat.me(), { track: { finishers: false, mobility: false } }));
  assert.ok(!off.preview.some((i) => i.id === 'finisher' || i.id === 'mobility'));
  same(pat.setup(oldPage(pat.me(), { track: { finishers: true, mobility: true } })), 'finishers and mobility back on');
  // A request without the old fields either (nothing of ours sends that) changes nothing it doesn't say.
  same(pat.setup({ goal: 'muscle', track: { finishers: true, mobility: true, other: true }, mobility: off.person.setup.mobility, other: ['Read 10 pages'] }), 'no number a week');
});

test('what they change on an older page is changed: another number a week, other mobility words; the rest stays', () => {
  const { post } = world();
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [6, 7] }));
  const mobility = { mobilityAreas: ['hips', 'shoulders'], mobilityDays: [1, 4] };
  const own = ['1 Read 10 pages', '2 No alcohol'];
  assert.deepEqual(picks(pat.setup(oldPage(pat.me(), { finishersPerWeek: 3 }))), Object.assign({ finisherDays: [1, 3, 5], own, pickDays: true }, mobility), 'the usual days for that number, so the app asks');
  assert.deepEqual(picks(pat.setup(oldPage(pat.me(), { finishersPerWeek: 1 }))), Object.assign({ finisherDays: [3], own, pickDays: true }, mobility));
  // Picked again on the new page, then other mobility words on the older one: the days stay.
  pat.setup(newPage(pat.me(), { finisherDays: [6, 7] }));
  const words = pat.setup(oldPage(pat.me(), { mobility: 'Tight calves' }));
  assert.deepEqual(picks(words), { finisherDays: [6, 7], mobilityAreas: ['ankles'], mobilityDays: [1, 4], own, pickDays: true });
  assert.equal(words.person.setup.mobility, 'Tight calves', 'their words, until they pick areas');
  assert.equal(pat.setup(newPage(pat.me())).person.setup.mobility, 'Ankles and calves');
});

test('a page still open from before they picked sends what they had typed then: that isn’t a change, so their areas stay', () => {
  const { gas, post } = world();
  const pat = join(post, OLD);
  fromBefore(gas, pat.id, OLD);
  const stale = pat.me(); // the older page has this one from here on
  const mine = picks(pat.setup(newPage(stale, { finisherDays: [2, 5], mobilityAreas: ['shoulders'], mobilityDays: [1, 6], own: ['Read 10 pages', 'Walk'] })));
  assert.deepEqual(mine, { finisherDays: [2, 5], mobilityAreas: ['shoulders'], mobilityDays: [1, 6], own: ['1 Read 10 pages', '2 Walk'], pickDays: false });
  const shirt = pat.setup(oldPage(stale), { shirt: 'tank', size: 'S' });
  assert.deepEqual([picks(shirt), shirt.person.setup.mobility, shirt.person.size], [mine, SHOULDERS, 'S']);
  assert.deepEqual(picks(pat.setup(oldPage(stale), { shirt: 'tee', size: 'L' })), mine, 'every time');
  // Other words are a change.
  assert.deepEqual(picks(pat.setup(oldPage(stale, { mobility: 'Hamstrings' }))), Object.assign({}, mine, { mobilityAreas: ['hamstrings'], pickDays: true }));
});

test('an older page shows only the first habit of their own: the same one keeps them all, another takes its place, and Other off is none', () => {
  const { post } = world();
  const pat = join(post, Object.assign({}, NEW, { own: ['Read 10 pages', 'No alcohol', 'Walk'] }));
  const own = (change) => picks(pat.setup(oldPage(pat.me(), change))).own;
  assert.deepEqual(own({ other: ['  read 10 pages'] }), ['1 read 10 pages', '2 No alcohol', '3 Walk']);
  assert.deepEqual(own({ other: ['Stretch'] }), ['4 Stretch', '2 No alcohol', '3 Walk'], 'in the first one’s place, with a number of its own');
  assert.deepEqual(own({ other: ['Walk'] }), ['3 Walk', '2 No alcohol'], 'one they have already: once');
  assert.deepEqual(own({ track: { other: false } }), []);
  assert.deepEqual(own({ track: { other: true }, other: ['No alcohol'] }), ['2 No alcohol'], 'back on, with the number it had');
  // (More than one in other, which no page of ours sends once they've signed up: none is dropped.)
  assert.deepEqual(picks(pat.setup(Object.assign(oldPage(pat.me()), { other: ['No alcohol', 'Journal'] }))).own, ['2 No alcohol', '5 Journal']);
});

/* -------------------------------------------------------------- habits of their own ---- */

test('a habit of their own keeps its number: added to, moved, taken off, put back; other words are a new habit, and no number is used twice', () => {
  const { post } = world();
  const pat = join(post, Object.assign({}, NEW, { own: ['Read 10 pages'] }));
  const own = (words) => picks(pat.setup(newPage(pat.me(), { track: { other: true }, own: words }))).own;
  assert.deepEqual(own(['Read 10 pages', 'No alcohol']), ['1 Read 10 pages', '2 No alcohol']);
  assert.deepEqual(own(['No alcohol', 'Read 10 pages']), ['2 No alcohol', '1 Read 10 pages'], 'moved');
  assert.deepEqual(own(['No alcohol']), ['2 No alcohol']);
  assert.deepEqual(own(['Walk', 'No alcohol']), ['3 Walk', '2 No alcohol'], 'a new one doesn’t get the number of one that went');
  assert.deepEqual(own([' READ  10 pages', 'Walk']), ['1 READ 10 pages', '3 Walk'], 'put back, in any case and with any spaces');
  assert.deepEqual(own(['Read 20 pages', 'Walk']), ['4 Read 20 pages', '3 Walk'], 'reworded: a new habit');
  assert.deepEqual(own(['Read 10 pages', 'Read 20 pages', 'No alcohol']), ['1 Read 10 pages', '4 Read 20 pages', '2 No alcohol']);
  // All off, then on again with two it had and a new one.
  assert.deepEqual(picks(pat.setup(newPage(pat.me(), { track: { other: false } }))).own, []);
  assert.deepEqual(own(['Journal', 'Walk', 'Read 20 pages']), ['5 Journal', '3 Walk', '4 Read 20 pages']);
});

test('two habits from before this are 1 and 2, as their saved days have them; with Other off, the next one starts past the numbers on those days', () => {
  const { gas, post } = world();
  const pat = join(post, OLD);
  const day = (units, answers) => ({ a: answers, u: units, d: 1, n: 1, s: 5, b: 0, p: 5, e: 1, m: 2, f: 0, t: Date.parse(at(1)) });
  const units = [['video', 1, 0], ['other1', 1, 0], ['other2', 1, 0]];
  fromBefore(gas, pat.id, Object.assign({}, OLD, { other: ['Read 10 pages', 'Walk'] }), { [D(1)]: day(units, { other1: 1, other2: 0 }) });
  gas.setNow(at(2));
  assert.deepEqual(picks(pat.me()).own, ['1 Read 10 pages', '2 Walk']);
  // The first one reworded: the saved day still says what it was.
  const me = pat.setup(newPage(pat.me(), { own: ['Read 20 pages', 'Walk'] }));
  assert.deepEqual(picks(me).own, ['3 Read 20 pages', '2 Walk']);
  assert.deepEqual([item(me, 1, 'other1').label, item(me, 1, 'other2').label], ['Read 10 pages', 'Walk']);
  assert.deepEqual(me.history[D(1)].a, { other1: 1, other2: 0 });

  fromBefore(gas, pat.id, { goal: 'health', track: { workout: true }, coaches: [] }, { [D(1)]: day(units, { other1: 1 }) });
  assert.deepEqual(picks(pat.me()).own, []);
  pat.setup(newPage(pat.me(), { goal: 'muscle' })); // (something else changed first)
  const next = pat.setup(newPage(pat.me(), { track: { other: true }, own: ['Stretch'] }));
  assert.deepEqual([picks(next).own, item(next, 1, 'other1').label], [['3 Stretch'], 'Habit'], 'and nobody’s Yes turns into a Yes to Stretch');
});

test('today’s answers follow the habit, not its place; a reworded one has no answer yet', () => {
  const { gas, post } = world();
  const pat = join(post);
  gas.setNow(at(3)); // Wednesday: no finisher, no mobility
  pat.save(3, { video: 1, other1: 1, other2: 0 });
  const moved = pat.setup(newPage(pat.me(), { own: ['No alcohol', 'Stretch', 'Read 10 pages'] })).history[D(3)];
  assert.deepEqual([moved.a, moved.u.filter((u) => /^other/.test(u[0]))], [{ video: 1, other1: 1, other2: 0 }, [['other2', 1, 0, 'No alcohol'], ['other3', 1, 0, 'Stretch'], ['other1', 1, 0, 'Read 10 pages']]]);
  const reworded = pat.setup(newPage(pat.me(), { own: ['No alcohol', 'Read 20 pages'] })).history[D(3)];
  assert.deepEqual([reworded.a, reworded.u.filter((u) => /^other/.test(u[0]))], [{ video: 1, other2: 0 }, [['other2', 1, 0, 'No alcohol'], ['other4', 1, 0, 'Read 20 pages']]], 'the Yes was for 10 pages');
  // A phone that still shows the old one: its answer isn't kept, and the reply's entry says so.
  assert.deepEqual(pat.save(3, { other1: 1, other4: 1 }).a, { video: 1, other2: 0, other4: 1 });
});

test('a past day keeps the names its habits had, on the page and on the Check-ins tab, also when it’s changed later', () => {
  const { gas, post } = world();
  const pat = join(post);
  gas.setNow(at(1));
  pat.save(1, { video: 1, workout: 1, mobility: 1, other1: 1, other2: 0 });
  gas.setNow(at(2));
  const me = pat.setup(newPage(pat.me(), { own: ['Walk'] }));
  assert.deepEqual([item(me, 1, 'other1').label, item(me, 1, 'other2').units, list(me, 2)], ['Read 10 pages', [['other2', 1, 0, 'No alcohol']], ['finisher', 'other3']]);
  assert.match(checkin(gas, 1).Answers, /^Video ✓ · Daily workout ✓ · Mobility ✓ · Read 10 pages ✓ · No alcohol ✗/);
  pat.save(1, { other2: 1 });
  assert.match(checkin(gas, 1).Answers, /^Video ✓ · Daily workout ✓ · Mobility ✓ · Read 10 pages ✓ · No alcohol ✓/);
  // Put back, the day is the same.
  assert.equal(item(pat.setup(newPage(pat.me(), { own: ['no ALCOHOL'] })), 1, 'other2').label, 'No alcohol');
});

/* ---------------------------------------------------------- ordinary habits, on their days ---- */

test('a missed finisher or mobility lowers its own day and no other; there is no Sunday penalty', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { track: { workout: true, finishers: true, mobility: true } }));
  const s = {};
  for (let n = 1; n <= 7; n++) {
    gas.setNow(at(n));
    const e = pat.save(n, { video: 1, workout: 1 }); // the finisher and the mobility never answered
    s[n] = [e.s, e.m, e.d, e.n, e.f];
  }
  const full = [10, 3, 2, 2, 0];
  assert.deepEqual(s, { 1: [7.5, 4, 2, 3, 0], 2: [7.5, 4, 2, 3, 0], 3: full, 4: [6, 5, 2, 4, 0], 5: full, 6: full, 7: full });
  // Thursday's, answered: No counts like no answer, Yes brings it to 10. Sunday never moves.
  assert.equal(pat.save(4, { finisher: 0, mobility: 1 }).s, 8);
  assert.equal(pat.save(4, { finisher: 1 }).s, 10);
  const me = pat.me();
  assert.deepEqual([me.history[D(7)].s, me.totals], [10, { points: 65, days: 7 }]);
  assert.deepEqual([gas.rows('Participants')[0].Points, gas.rows('Participants')[0]['Days Logged'], checkin(gas, 4).Score, checkin(gas, 4).Done, checkin(gas, 4).Of], [65, 7, 10, 4, 4]);
  assert.match(checkin(gas, 4).Answers, /^Video ✓ · Daily workout ✓ · Finisher ✓ · Mobility ✓/);
  assert.match(checkin(gas, 3).Answers, /^Video ✓ · Daily workout ✓ · Bonus/, 'not on Wednesday’s row at all');
});

test('which workout it is: the week, which of the week’s days, and how many, by the days in force on that date', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [1, 3, 5], mobilityDays: [2, 7] }));
  gas.setNow(at(28)); // Sunday of week 4
  const me = pat.me();
  assert.deepEqual(daysWith(me, 'finisher').map((n) => [n, item(me, n, 'finisher').pick]), [[22, { w: 4, i: 1, of: 3 }], [24, { w: 4, i: 2, of: 3 }], [26, { w: 4, i: 3, of: 3 }]]);
  assert.deepEqual(daysWith(me, 'mobility').map((n) => [n, item(me, n, 'mobility').pick]), [[23, { w: 4, i: 1, of: 2, areas: ['hips', 'shoulders'] }], [28, { w: 4, i: 2, of: 2, areas: ['hips', 'shoulders'] }]]);
  // Moved on Wednesday of week 5: Monday's is still the first of three, Wednesday on is by the new days.
  gas.setNow(at(31));
  pat.setup(newPage(pat.me(), { finisherDays: [3, 6] }));
  gas.setNow(at(35));
  const five = pat.me();
  assert.deepEqual(daysWith(five, 'finisher').map((n) => [n, item(five, n, 'finisher').pick]), [[29, { w: 5, i: 1, of: 3 }], [31, { w: 5, i: 1, of: 2 }], [34, { w: 5, i: 2, of: 2 }]]);
  // The last week's last day.
  gas.setNow(at(42));
  assert.deepEqual(item(pat.me(), 42, 'mobility').pick, { w: 6, i: 2, of: 2, areas: ['hips', 'shoulders'] });
});

test('a beta that starts mid-week counts its workouts from its own first day', () => {
  const { gas, post } = world(-30, { beta_start: '2026-12-16', beta_days: 14 }); // a Wednesday
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [1, 3] }), { beta: true });
  gas.setNow('2026-12-22T19:00:00-07:00'); // the last day of its first week, a Tuesday
  const me = pat.me();
  assert.equal(me.program.start, '2026-12-16');
  const has = Object.keys(me.checklists).filter((d) => me.checklists[d].some((i) => i.id === 'finisher'));
  assert.deepEqual(has.map((d) => [d, me.checklists[d].find((i) => i.id === 'finisher').pick]), [['2026-12-16', { w: 1, i: 1, of: 2 }], ['2026-12-21', { w: 1, i: 2, of: 2 }]]);
});

/* -------------------------------------------------- a change counts from the day it's made ---- */

test('changed mid-week: a blank day before it gets the list it had then, whenever it’s filled in', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { track: { workout: true, sleep: true, finishers: true, mobility: true, other: true }, sleepHours: 7 }));
  gas.setNow(at(3)); // Wednesday, with nothing filled in yet
  const me = pat.setup(newPage(pat.me(), { finisherDays: [1, 3, 6], mobilityAreas: ['ankles'], mobilityDays: [2, 3], own: ['Walk'], sleepHours: 9, track: { skill: true, recovery: true }, skill: 'Pull-ups', skillDays: [3] }));
  assert.deepEqual([1, 2, 3].map((n) => list(me, n).join(' ')), ['sleep mobility other1 other2', 'sleep finisher other1 other2', 'sleep finisher skill mobility recovery other3']);
  assert.deepEqual([item(me, 1, 'sleep').label, item(me, 3, 'sleep').label], ['Slept 7+ hours', 'Slept 9+ hours']);
  assert.deepEqual([item(me, 1, 'mobility').sub, item(me, 1, 'mobility').pick], [HIPS + '\u00a0+ ' + SHOULDERS, { w: 1, i: 1, of: 2, areas: ['hips', 'shoulders'] }]);
  assert.deepEqual([item(me, 2, 'finisher').pick, item(me, 3, 'finisher').pick, item(me, 3, 'mobility').pick], [{ w: 1, i: 1, of: 2 }, { w: 1, i: 2, of: 3 }, { w: 1, i: 2, of: 2, areas: ['ankles'] }]);
  // Filled in on Friday: scored on the list it had (video, workout 2, sleep 2, finisher and two of their own: 8).
  gas.setNow(at(5));
  const tue = pat.save(2, { video: 1, workout: 1, sleep: 1, finisher: 1, other1: 1 });
  assert.deepEqual([tue.m, tue.e, tue.a.other1, tue.u.map((u) => u[0]).filter((k) => k !== 'bonus')], [8, 7, 1, ['video', 'workout', 'sleep', 'finisher', 'other1', 'other2']]);
  assert.match(checkin(gas, 2).Answers, /Slept 7\+ hours ✓ · Finisher ✓ · Read 10 pages ✓ · No alcohol –/);
});

test('changed twice in one day: yesterday is as it was before the first change; a change on another day is kept beside it', () => {
  const { gas, post } = world();
  const pat = join(post); // finishers Tue, Thu
  gas.setNow(at(3));
  pat.setup(newPage(pat.me(), { finisherDays: [1, 2, 3] }));
  let me = pat.setup(newPage(pat.me(), { finisherDays: [1, 3] }));
  assert.deepEqual(daysWith(me, 'finisher'), [2, 3]);
  assert.deepEqual(stored(gas, pat.id).was.map((w) => [w.until, w.finisherDays]), [[D(2), [2, 4]]]);
  gas.setNow(at(5));
  me = pat.setup(newPage(pat.me(), { finisherDays: [5] }));
  assert.deepEqual(stored(gas, pat.id).was.map((w) => [w.until, w.finisherDays]), [[D(2), [2, 4]], [D(4), [1, 3]]]);
  assert.deepEqual(daysWith(me, 'finisher'), [2, 3, 5], 'Tuesday by the first days, Wednesday by the second, Friday by the last');
  // Even changed back to what it was, the days in between stay.
  me = pat.setup(newPage(pat.me(), { finisherDays: [2, 4] }));
  assert.deepEqual(daysWith(me, 'finisher'), [2, 3]);
});

test('on the Monday after a week, last week’s blank days keep its lists; on Tuesday they’re locked and the old setups go', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [5, 7] }));
  gas.setNow(at(6)); // Saturday: Sunday moves to Saturday
  pat.setup(newPage(pat.me(), { finisherDays: [5, 6] }));
  gas.setNow(at(8));
  const me = pat.setup(newPage(pat.me(), { finisherDays: [1], own: ['Walk'] }));
  assert.deepEqual([daysWith(me, 'finisher'), daysWith(me, 'other1'), daysWith(me, 'other3')], [[5, 6, 8], [1, 2, 3, 4, 5, 6, 7], [8]]);
  assert.deepEqual([item(me, 6, 'finisher').pick, item(me, 8, 'finisher').pick], [{ w: 1, i: 2, of: 2 }, { w: 2, i: 1, of: 1 }]);
  const fri = pat.save(5, { video: 1, workout: 1, other1: 1, other2: 1 }); // its finisher missed: 5 of 6
  assert.deepEqual([fri.m, fri.s], [6, 8.3]);
  assert.equal(pat.save(7, { video: 1, workout: 1, other1: 1, other2: 1 }).s, 10, 'and nothing on Sunday for it');
  gas.setNow(at(9));
  assert.equal(pat.send({ action: 'save', date: D(6), answers: { finisher: 1 }, patch: true }).code, 'locked_day');
  assert.deepEqual(daysWith(pat.me(), 'finisher'), [8]);
  pat.setup(newPage(pat.me(), { goal: 'health' }));
  assert.equal(stored(gas, pat.id).was, undefined);
});

test('on the Monday after Day 42, the last week’s blank days keep their list; after that it’s locked and nothing is kept', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [6, 7], mobilityDays: [5, 7] }));
  gas.setNow(at(43));
  let me = pat.setup(newPage(pat.me(), { finisherDays: [1], mobilityDays: [1, 2], own: ['Walk'] }));
  assert.equal(me.program.phase, 'after');
  assert.deepEqual([daysWith(me, 'finisher'), daysWith(me, 'mobility'), daysWith(me, 'other1'), daysWith(me, 'other3')], [[41, 42], [40, 42], [36, 37, 38, 39, 40, 41, 42], []]);
  assert.deepEqual(item(me, 42, 'finisher').pick, { w: 6, i: 2, of: 2 });
  // Again that day: still the setup from before the first change.
  me = pat.setup(newPage(pat.me(), { track: { finishers: false } }));
  assert.deepEqual(daysWith(me, 'finisher'), [41, 42]);
  const sun = pat.save(42, { video: 1, workout: 1, finisher: 1, mobility: 1, other1: 1 }); // 6 of 7
  assert.deepEqual([sun.m, sun.s], [7, 8.6]);
  gas.setNow(at(44));
  assert.deepEqual([pat.send({ action: 'save', date: D(41), answers: { video: 1 }, patch: true }).code, pat.me().checklists], ['locked_day', {}]);
  pat.setup(newPage(pat.me(), { own: ['Stretch'] }));
  assert.equal(stored(gas, pat.id).was, undefined);
});

test('nothing is kept for a change before Day 1 or on it, or for one that changes no list', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { track: Object.assign({ nutrition: true }, NEW.track), plan: 'macros', macros: { protein: 150 } }));
  pat.setup(Object.assign(newPage(pat.me(), { finisherDays: [1, 3] })));
  assert.equal(stored(gas, pat.id).was, undefined);
  gas.setNow(at(1));
  const me = pat.setup(newPage(pat.me(), { finisherDays: [1, 5] }));
  assert.deepEqual([stored(gas, pat.id).was, daysWith(me, 'finisher')], [undefined, [1]], 'Day 1 is on the new days');
  gas.setNow(at(4));
  pat.setup(Object.assign(newPage(pat.me(), { goal: 'fatloss' }), { macros: { protein: 160 }, coaches: ['Riley'] }), { shirt: 'tee', size: 'L' });
  assert.equal(stored(gas, pat.id).was, undefined, 'the goal, the macros, the coaches and the shirt');
  // Each of these does change the list.
  for (const change of [{ plan: 'recommended' }, { track: { sleep: true }, sleepHours: 8 }, { sleepHours: 9 }, { track: { workout: false } }, { track: { skill: true }, skill: 'Rowing' }, { skill: 'Running' }, { mobilityAreas: ['ankles'] }, { mobilityDays: [6, 7] }, { own: ['Walk'] }]) {
    const { was } = stored(gas, pat.id);
    assert.equal(was, undefined);
    pat.setup(newPage(pat.me(), change));
    assert.deepEqual(stored(gas, pat.id).was.map((w) => w.until), [D(3)], JSON.stringify(change));
    const clean = stored(gas, pat.id);
    delete clean.was;
    fromBefore(gas, pat.id, clean);
  }
});

test('changed every day for six weeks, only the setups that can still make a list are kept, and App Data stays well inside a cell', () => {
  const { gas, post } = world();
  const all = {};
  ['nutrition', 'workout', 'sleep', 'protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other'].forEach((k) => {
    all[k] = true;
  });
  const long = (i) => i + ' ' + '"x"'.repeat(19); // 59 characters, 38 of them doubled in JSON
  const pat = join(post, Object.assign({}, NEW, { track: all, plan: 'recommended', sleepHours: 8, proteinG: 180, hydrationOz: 100, skill: 'Double-unders', finisherDays: [1, 3, 5], mobilityDays: [1, 3, 5], own: [long(1), long(2), long(3)] }));
  for (let n = 1; n <= 42; n++) {
    gas.setNow(at(n));
    const me = pat.setup(newPage(pat.me(), { sleepHours: 7 + (n % 3), own: [long(1), long(2), long(100 + n)] }));
    const answers = {};
    me.checklists[D(n)].forEach((i) => i.units.forEach((u) => {
      answers[u[0]] = 1;
    }));
    assert.equal(pat.save(n, answers).s, 10);
    const was = (stored(gas, pat.id).was || []).map((w) => w.until);
    const first = n - ((n - 1) % 7) - (n % 7 === 1 && n > 1 ? 7 : 0); // the first day still open
    assert.deepEqual(was, Array.from({ length: n - first }, (x, i) => D(first + i)), 'Day ' + n);
  }
  // A Google Sheets cell holds 50,000 characters, and a save that doesn't fit would fail.
  const row = gas.rows('App Data')[0];
  assert.ok(row.History.length < 45000 && row.Setup.length < 15000, row.History.length + ' and ' + row.Setup.length);
});

/* ----------------------------------------------------------------- a Yes always stays ---- */

test('a finisher or mobility done today stays when they move their days or turn it off; a No doesn’t', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { track: { workout: true, finishers: true, mobility: true } }));
  gas.setNow(at(4)); // Thursday: both
  pat.save(4, { video: 1, workout: 1, finisher: 1, mobility: 0 });
  let me = pat.setup(newPage(pat.me(), { finisherDays: [3, 5], mobilityDays: [1, 2] }));
  // Just the Yes, with no workout: it isn't one of their days.
  assert.deepEqual([item(me, 4, 'finisher'), item(me, 4, 'mobility')], [{ id: 'finisher', label: 'Finisher', sub: '', icon: 'bolt', units: [['finisher', 1, 0]] }, undefined]);
  assert.deepEqual([me.history[D(4)].a, me.history[D(4)].s, me.history[D(4)].m], [{ video: 1, workout: 1, finisher: 1 }, 10, 4]);
  me = pat.setup(newPage(pat.me(), { track: { finishers: false, mobility: false, sleep: true }, sleepHours: 8 }));
  assert.deepEqual([me.history[D(4)].a.finisher, list(me, 4)], [1, ['sleep', 'finisher']]);
  // Another save keeps it, on the sheet too; on one of their days again it has its workout again.
  assert.equal(pat.save(4, { sleep: 1 }).a.finisher, 1);
  assert.match(checkin(gas, 4).Answers, /^Video ✓ · Daily workout ✓ · Slept 8\+ hours ✓ · Finisher ✓ · Bonus –$/);
  me = pat.setup(newPage(pat.me(), { track: { finishers: true, mobility: true }, finisherDays: [4] }));
  assert.deepEqual([item(me, 4, 'finisher').pick, me.history[D(4)].a.finisher], [{ w: 1, i: 1, of: 1 }, 1]);
});

test('a Yes from a page that shows a finisher every day goes on that day’s list and counts; a No for something not on it is ignored', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { track: { workout: true, finishers: true, mobility: true } })); // finishers Tue, Thu; mobility Mon, Thu
  gas.setNow(at(3)); // Wednesday: neither
  const no = pat.save(3, { video: 1, workout: 1, finisher: 0, mobility: 0 });
  assert.deepEqual([no.a, no.m, no.s], [{ video: 1, workout: 1 }, 3, 10]);
  const yes = pat.save(3, { finisher: 1, mobility: true });
  assert.deepEqual([yes.a, yes.u.map((u) => u[0]), yes.m, yes.s], [{ video: 1, workout: 1, finisher: 1, mobility: 1 }, ['video', 'workout', 'finisher', 'mobility', 'bonus'], 5, 10], 'in their usual places on the list');
  assert.deepEqual([stored(gas, pat.id, 'History')[D(3)].x, 'x' in yes, 'x' in pat.me().history[D(3)]], [['finisher', 'mobility'], false, false], 'why they’re there is only for the server');
  assert.deepEqual(['finisher', 'mobility'].map((id) => item(pat.me(), 3, id)), [
    { id: 'finisher', label: 'Finisher', sub: '', icon: 'bolt', units: [['finisher', 1, 0]] }, { id: 'mobility', label: 'Mobility', sub: '', icon: 'stretch', units: [['mobility', 1, 0]] },
  ]);
  // Taken back (No, or nothing): off the list again, since a No only counts on one of its days.
  const back = pat.save(3, { finisher: 0, mobility: null });
  assert.deepEqual([back.a, back.u.map((u) => u[0]), back.s], [{ video: 1, workout: 1 }, ['video', 'workout', 'bonus'], 10]);
  // A day filled in late is the same, and so is one saved by a page that sends every answer at once.
  assert.equal(pat.save(1, { finisher: 1 }).a.finisher, 1);
  assert.deepEqual(pat.send({ action: 'save', date: D(1), answers: { video: 1, finisher: 'yes', mobility: 'no' } }).entry.a, { video: 1, finisher: 1, mobility: 0 }, 'mobility is on Monday’s list, so its No counts');
  // On one of its days a No stays, and lowers the day.
  const tue = pat.save(2, { video: 1, workout: 1, finisher: 0 });
  assert.deepEqual([tue.a.finisher, tue.s], [0, 7.5]);
});

test('a Yes on a day before today stays through every later change', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { track: { workout: true, finishers: true } }));
  gas.setNow(at(3));
  pat.save(3, { video: 1, workout: 1, finisher: 1 }); // not one of their days
  gas.setNow(at(5));
  const was = pat.me().history[D(3)];
  pat.setup(newPage(pat.me(), { finisherDays: [5] }));
  assert.deepEqual(pat.setup(newPage(pat.me(), { track: { finishers: false } })).history[D(3)], was);
  assert.equal(pat.save(3, { workout: 0 }).a.finisher, 1);
  assert.match(checkin(gas, 3).Answers, /Finisher ✓/);
});

/* ---------------------------------------------------------- days saved before this ---- */

test('a day saved before this (a weekly finisher goal) keeps its list, its score and the old Sunday rule; new lists never do', () => {
  const { gas, post } = world();
  const pat = join(post, { goal: 'muscle', track: { workout: true, finishers: true }, finishersPerWeek: 3, coaches: [] });
  const units = [['video', 1, 0], ['workout', 2, 0], ['finisher', 1, 1, 3]]; // kind 1, a goal of 3 a week
  const day = (n, answers, rest) => Object.assign({ a: answers, u: units, d: 2, n: 2, s: 10, b: 0, p: 10, e: 3, m: 3, f: 0, t: Date.parse(at(n)) }, rest || {});
  const days = {
    [D(1)]: day(1, { video: 1, workout: 1, finisher: 1 }, { e: 4, m: 4 }), [D(2)]: day(2, { video: 1, workout: 1, finisher: 0 }),
    [D(7)]: day(7, { video: 1, workout: 1 }, { s: 6, p: 6, e: 3, m: 5, f: 2 }), // one of three done: two short
    [D(8)]: day(8, { video: 1 }, { d: 1, s: 3.3, p: 3.3, e: 1 }),
  };
  fromBefore(gas, pat.id, { goal: 'muscle', track: { workout: true, finishers: true }, finishersPerWeek: 3, coaches: [] }, days);
  gas.setNow(at(8));
  let me = pat.me();
  assert.deepEqual([me.history, me.totals], [days, { points: 29.3, days: 4 }], 'read as they are');
  assert.deepEqual(item(me, 2, 'finisher'), { id: 'finisher', label: 'Finisher workout', sub: 'Goal: 3 a week · counts on the days you do one', icon: 'bolt', units: [['finisher', 1, 1, 3]] });
  // Today's, changed and saved again, is still the old kind; a finisher that isn't done isn't on it.
  let e = pat.save(8, { workout: 1, finisher: 0 });
  assert.deepEqual([e.u.find((u) => u[0] === 'finisher'), e.m, e.s], [['finisher', 1, 1, 3], 3, 10]);
  // Tuesday's finisher done after all: last Sunday is one short now instead of two, on the sheet too.
  e = pat.save(2, { finisher: 1 });
  assert.deepEqual([e.s, e.m, e.f], [10, 4, 0]);
  me = pat.me();
  assert.deepEqual([me.history[D(7)].f, me.history[D(7)].s, me.history[D(7)].t, checkin(gas, 7).Score], [1, 7.5, days[D(7)].t, 7.5]);
  // Wednesday, blank until now, gets a new list: its finisher (Mon, Wed, Fri) missed is its own.
  e = pat.save(3, { video: 1, workout: 1 });
  assert.deepEqual([e.u.find((u) => u[0] === 'finisher'), e.s, pat.me().history[D(7)].s], [['finisher', 1, 0], 7.5, 7.5]);
  assert.equal(pat.save(3, { finisher: 1 }).s, 10);
  assert.equal(pat.me().history[D(7)].s, 10, 'done, it’s the week’s third');
  // A setup change only touches today, which is on a new list from then on.
  me = pat.setup(newPage(pat.me(), { finisherDays: [2] }));
  assert.deepEqual([me.history[D(8)].u, me.history[D(1)], me.history[D(7)].f], [[['video', 1, 0], ['workout', 2, 0]], days[D(1)], 0]);
  // Week 2 from here has no old Sunday: nothing is short.
  gas.setNow(at(14));
  e = pat.save(14, { video: 1, workout: 1 });
  assert.deepEqual([e.f, e.s], [0, 10]);
});

/* -------------------------------------------------- totals, the sheet and the standings ---- */

test('points, the Check-ins tab and the team standings count them like any habit', () => {
  const { gas, post } = world();
  const track = { workout: true, finishers: true };
  const team = ['Ann', 'Bea', 'Cal'].map((first) => join(post, Object.assign({}, NEW, { track }), { first, email: first.toLowerCase() + '@example.com' }));
  const sheet = gas.sheet('Participants');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  for (let i = 0; i < 3; i++) sheet.getRange(2 + i, head.indexOf('Team') + 1).setValue('Iron');
  gas.setNow(at(2)); // Tuesday: a finisher day
  assert.equal(team[0].save(2, { video: 1, workout: 1, finisher: 1 }).p, 10);
  assert.equal(team[1].save(2, { video: 1, workout: 1, finisher: 0 }).p, 7.5);
  assert.equal(team[2].save(1, { video: 1, workout: 1 }).p, 10); // a Monday: none on the list
  gas.state.cache.clear();
  const iron = post({ action: 'leaderboard', token: team[0].send({ action: 'login', email: 'ann@example.com', password: 'secret1' }).token }).board.teams[0];
  assert.deepEqual([iron.name, iron.people, iron.overall, iron.week], ['Iron', 3, 9.2, 9.2]);
  assert.deepEqual(gas.rows('Participants').map((r) => [r.Points, r['Days Logged']]), [[10, 1], [7.5, 1], [10, 1]]);
  assert.deepEqual(gas.rows('Check-ins').map((r) => [r.Name, r.Day, r.Done, r.Of, r.Score]), [['Ann Picker', 2, 3, 3, 10], ['Bea Picker', 2, 2, 3, 7.5], ['Cal Picker', 1, 2, 2, 10]]);
  assert.equal(post({ action: 'adminSummary', key: ADMIN }).total, 3);
});

/* -------------------------------------------------------------------- the walkthrough ---- */

test('the walkthrough’s sample week: finishers, skill work and mobility done on each of their days, whatever they picked; Day 3 is a 10', () => {
  const { post } = world(-30, { tour_email: 'film@example.com' });
  const all = {};
  ['nutrition', 'workout', 'sleep', 'protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other'].forEach((k) => {
    all[k] = true;
  });
  const full = Object.assign({}, NEW, { track: all, plan: 'recommended', sleepHours: 7, proteinG: 150, hydrationOz: 80, skill: 'Double-unders', own: ['Read 10 pages', 'No alcohol', 'Walk'] });
  const usual = { nutrition: true, workout: true, sleep: true, hydration: true, finishers: true, mobility: true };
  const setups = [
    [full, [2, 4], [1, 4], [2, 5]],
    [Object.assign({}, full, { finisherDays: [1, 2, 3], mobilityDays: [3, 5, 6], mobilityAreas: ['ankles'], skillDays: [3] }), [1, 2, 3], [3, 5, 6], [3]],
    [Object.assign({}, full, { track: usual, finisherDays: [7], mobilityDays: [6, 7] }), [], [6], []],
    [Object.assign({}, full, { finisherDays: undefined, mobilityAreas: undefined, mobilityDays: undefined, own: undefined, mobility: 'Wrists', finishersPerWeek: 3 }), [1, 3, 5], [2, 4], [2, 5]], // (an older page's sign-up)
  ];
  setups.forEach(([setup, finishers, mobility, skill], i) => {
    const pat = join(post, setup, { email: 'film+tour' + i + '@example.com' });
    const go = (day) => {
      const r = pat.send({ action: 'tourDay', day });
      assert.equal(r.ok, true, r.error);
      return r.me;
    };
    for (let day = 1; day <= 7; day++) {
      const me = go(day);
      const filled = [1, 2, 3, 4, 5, 6].slice(0, day - 1).filter((n) => day !== 6 || n !== 5); // (Day 6 finds Day 5 to fill in)
      const why = 'setup ' + i + ', Day ' + day;
      assert.deepEqual(Object.keys(me.history).sort(), filled.map(D), why);
      filled.forEach((n) => {
        const e = me.history[D(n)];
        assert.ok(n === 3 ? e.s === 10 : e.s >= 7 && e.s <= 10, why + ': Day ' + n + ' scored ' + e.s);
        assert.deepEqual([e.f, e.u.some((u) => Number(u[2]) === 1), e.a.finisher, e.a.mobility, e.a.skill], [0, false, finishers.indexOf(n) < 0 ? undefined : 1, mobility.indexOf(n) < 0 ? undefined : 1, skill.indexOf(n) < 0 ? undefined : 1], why + ': Day ' + n);
      });
      assert.equal(me.totals.days, filled.length);
      assert.ok(me.checklists[D(day)].every((x) => !/^(finisher|skill|mobility)$/.test(x.id) || x.pick), why + ': today’s has its workout');
    }
    const week = go(7).history;
    assert.ok(Object.keys(week).filter((d) => week[d].s < 10).length >= 3, 'a real week: some days missed something');
  });
});

test('the walkthrough with days moved on camera: the days before keep theirs, and starting over uses the new ones all week', () => {
  const { post } = world(-30, { tour_email: 'film@example.com' });
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [1, 3] }), { email: 'film+tour@example.com' });
  const go = (day) => pat.send({ action: 'tourDay', day }).me;
  const done = (me) => Object.keys(me.history).filter((d) => me.history[d].a.finisher === 1);
  go(4);
  const edit = pat.setup(newPage(pat.me(), { finisherDays: [4, 5] }));
  assert.deepEqual([edit.program.dayNumber, done(edit), item(edit, 4, 'finisher').pick], [4, [D(1), D(3)], { w: 1, i: 1, of: 2 }]);
  assert.deepEqual(done(go(7)), [D(1), D(3), D(4), D(5)]);
  go(1);
  assert.deepEqual(done(go(7)), [D(4), D(5)]);
});

/* ---------------------------------------------------------------- two requests at once ---- */

/**
 * The next request that takes the lock finds other(), sent at the same time, already done: it has read
 * the person by then, so this is the order that could lose something. (Each run has a cache of its own.)
 */
function atOnce(gas, other) {
  const c = gas.context;
  const real = c.LockService;
  c.LockService = {
    getScriptLock: () => {
      const lock = real.getScriptLock();
      return Object.assign({}, lock, {
        waitLock(ms) {
          c.LockService = real;
          const cache = c.RES27_REQ_;
          c.RES27_REQ_ = {};
          other();
          c.RES27_REQ_ = cache;
          lock.waitLock(ms);
        },
      });
    },
  };
}

test('two phones each add a habit at once: the numbers are never shared, so a Yes stays with the habit it was for', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { track: { workout: true, other: true }, own: ['Read 10 pages'] }));
  gas.setNow(at(1));
  const both = pat.me(); // what both phones have
  let done = 0;
  atOnce(gas, () => {
    pat.setup(newPage(both, { own: ['Read 10 pages', 'Walk'] }));
    pat.save(1, { other1: 1, other2: 1 }); // and says Yes to it
    done += 1;
  });
  const me = pat.setup(newPage(both, { own: ['Read 10 pages', 'Stretch'] }));
  assert.equal(done, 1);
  assert.deepEqual([picks(me).own, me.history[D(1)].a], [['1 Read 10 pages', '3 Stretch'], { other1: 1 }], 'the last list saved is the one they have, and Stretch has no answer');
  assert.deepEqual(picks(pat.setup(newPage(pat.me(), { own: ['Walk'] }))).own, ['2 Walk']);
});

test('an older page saves a shirt size while the days are being picked on another phone: both are kept', () => {
  const { gas, post } = world();
  const pat = join(post, OLD);
  const both = pat.me();
  const mine = { finisherDays: [6, 7], mobilityAreas: ['shoulders', 'hamstrings'], mobilityDays: [2, 5, 7], own: ['1 Read 10 pages', '2 Walk'], pickDays: false };
  atOnce(gas, () => assert.deepEqual(picks(pat.setup(newPage(both, { finisherDays: [6, 7], mobilityAreas: ['shoulders', 'hamstrings'], mobilityDays: [2, 5, 7], own: ['Read 10 pages', 'Walk'] }))), mine));
  const me = pat.setup(oldPage(both), { shirt: 'tank', size: 'S' });
  assert.deepEqual([picks(me), me.person.size], [mine, 'S']);
  // The other way round: the pick lands last, and the shirt stays.
  atOnce(gas, () => pat.setup(oldPage(both), { shirt: 'tee', size: 'XL' }));
  const last = pat.setup(newPage(both, { finisherDays: [1] }));
  assert.deepEqual([last.person.setup.finisherDays, last.person.size], [[1], 'XL']);
});

test('a day is saved while the setup changes on another phone, either way round: the answers and the new list are both kept', () => {
  const { gas, post } = world();
  const pat = join(post); // finishers Tue, Thu
  gas.setNow(at(2));
  const both = pat.me();
  atOnce(gas, () => pat.setup(newPage(both, { finisherDays: [5], own: ['No alcohol', 'Walk'] })));
  const e = pat.save(2, { video: 1, finisher: 1, other1: 1, other2: 1 });
  assert.deepEqual([e.a, e.u.map((u) => u[0]).filter((k) => k !== 'bonus')], [{ video: 1, finisher: 1, other2: 1 }, ['video', 'workout', 'finisher', 'other2', 'other3']], 'the finisher was done; Read 10 pages isn’t on the list any more');
  assert.deepEqual([item(pat.me(), 2, 'finisher').pick, daysWith(pat.me(), 'mobility')], [undefined, [1]]);

  gas.setNow(at(4)); // Thursday: mobility
  const then = pat.me();
  atOnce(gas, () => pat.save(4, { video: 1, mobility: 1, other2: 1 }));
  const me = pat.setup(newPage(then, { mobilityDays: [1, 2] }));
  assert.deepEqual([me.history[D(4)].a, item(me, 4, 'mobility').pick], [{ video: 1, mobility: 1, other2: 1 }, undefined]);
  assert.deepEqual([me.totals, gas.rows('Participants')[0].Points], [{ points: 10, days: 2 }, 10], 'half of each day’s list');
});

test('two changes on the same day at once keep one setup for yesterday: the one from before both', () => {
  const { gas, post } = world();
  const pat = join(post);
  gas.setNow(at(3));
  const both = pat.me();
  atOnce(gas, () => pat.setup(newPage(both, { finisherDays: [1, 2, 3] })));
  const me = pat.setup(newPage(both, { finisherDays: [3] }));
  assert.deepEqual(stored(gas, pat.id).was.map((w) => [w.until, w.finisherDays]), [[D(2), [2, 4]]]);
  assert.deepEqual(daysWith(me, 'finisher'), [2, 3]);
});

/* ---------------------------------------------------------------------- odd dates ---- */

test('phones on either side of midnight: a change counts from the day it is on the phone it’s made on, and today’s list is always the new one', () => {
  const { gas, post } = world();
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [1, 2, 3] }));
  gas.setNow(D(2) + 'T23:30:00-07:00'); // Tuesday in Denver, Wednesday on a phone further east
  pat.setup(newPage(pat.me(D(3)), { finisherDays: [2] }), { today: D(3) });
  assert.deepEqual(daysWith(pat.me(D(3)), 'finisher'), [1, 2]);
  const denver = pat.me(D(2));
  assert.deepEqual([item(denver, 1, 'finisher').pick, item(denver, 2, 'finisher').pick], [{ w: 1, i: 1, of: 3 }, { w: 1, i: 1, of: 1 }], 'in Denver today is Tuesday');
  // A phone that's still on Monday when Denver's Tuesday has locked last week: nothing to keep.
  gas.setNow(D(9) + 'T00:30:00-07:00');
  const west = pat.setup(newPage(pat.me(D(8)), { finisherDays: [1] }), { today: D(8) });
  assert.deepEqual([west.program.dayNumber, daysWith(west, 'finisher'), stored(gas, pat.id).was], [8, [8], undefined]);
});

test('a Test account that leaves Test takes no list from its practice days along', () => {
  const { gas, post } = world(-30, { preview_today: D(4) });
  const pat = join(post);
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'pat@example.com', participantType: 'Test' }).ok, true);
  assert.equal(pat.me().program.dayNumber, 4);
  pat.setup(newPage(pat.me(), { finisherDays: [6] })); // "on Day 4": the days before keep Tue, Thu
  assert.deepEqual([stored(gas, pat.id).was.length, daysWith(pat.me(), 'finisher')], [1, [2]]);
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'pat@example.com', participantType: 'Member' }).ok, true);
  assert.deepEqual([stored(gas, pat.id).was, stored(gas, pat.id).finisherDays, pat.me().program.phase], [undefined, [6], 'before']);
  // So on the real Day 6 its blank days are on the days it picked.
  gas.setNow(at(6));
  assert.deepEqual(daysWith(pat.me(), 'finisher'), [6]);
});

test('a setup kept on a practice date that hasn’t come yet makes no list on the real date', () => {
  const { gas, post } = world(-30, { preview_today: D(4) });
  const pat = join(post);
  post({ action: 'adminSetType', key: ADMIN, email: 'pat@example.com', participantType: 'Test' });
  pat.setup(newPage(pat.me(), { finisherDays: [1, 3] })); // "on Day 4", which hasn't come
  assert.equal(post({ action: 'adminSetup', key: ADMIN, settings: { preview_today: '' } }).ok, true);
  gas.setNow(at(2));
  assert.deepEqual([stored(gas, pat.id).was.map((w) => w.until), daysWith(pat.me(), 'finisher')], [[D(3)], [1]]);
  assert.equal(pat.save(1, { video: 1, workout: 1, mobility: 1, other1: 1, other2: 1 }).s, 8.6, 'Monday’s finisher is on its list (6 of 7)');
});

test('a walkthrough that moved its days on camera, then made a Member, keeps no setup from its sample week: its blank days in the real week 1 get today’s list', () => {
  // (Review 12/11/2026: trimmed by its sample date, the setup kept on the sample Day 4 lasted into the real week 1.)
  const { gas, post } = world(-30, { tour_email: 'film@example.com' });
  const pat = join(post, Object.assign({}, NEW, { finisherDays: [1, 3] }), { email: 'film+tour@example.com' });
  assert.equal(pat.send({ action: 'tourDay', day: 4 }).ok, true);
  pat.setup(newPage(pat.me(), { finisherDays: [5] })); // on the sample Day 4: Days 1 to 3 keep Mon, Wed
  assert.deepEqual(stored(gas, pat.id).was.map((w) => [w.until, w.finisherDays]), [[D(3), [1, 3]]]);
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'film+tour@example.com', participantType: 'Member' }).ok, true);
  assert.deepEqual(['was' in stored(gas, pat.id), stored(gas, pat.id).finisherDays], [false, [5]]);
  // Friday of the real week 1: Days 1 to 4 are blank and still open, and each has the list it has now.
  gas.setNow(at(5));
  const me = pat.me();
  assert.deepEqual([me.program.tour, me.program.dayNumber, me.program.editFrom, Object.keys(me.history)], [undefined, 5, D(1), []]);
  assert.deepEqual(daysWith(me, 'finisher'), [5]);
});

test('a very long list in a request is answered at once: habits, areas and days aren’t each compared with every one before them', () => {
  // (Review, 12/11/2026: 6,000 habits took over 10 seconds, and 100,000 of the same habit or of two days
  // held the lock every save waits for: anyone can send that, at sign-up too.)
  const { gas, post } = world();
  const pat = join(post);
  const many = Array.from({ length: 6000 }, (_, i) => 'Habit ' + i);
  const same = Array.from({ length: 100000 }, () => 'Read 10 pages');
  const areas = Array.from({ length: 150000 }, (_, i) => 'area' + i);
  const days = Array.from({ length: 100000 }, (_, i) => (i < 50000 ? 4 : 2));
  const quick = (send) => {
    const start = Date.now();
    const out = send();
    return [out.ok, out.error, Date.now() - start < 3000];
  };
  const tooMany = [false, 'Pick up to 3 habits of your own.', true];
  assert.deepEqual(quick(() => register(post, Object.assign({}, NEW, { own: many, other: many }), { email: 'new@example.com' })), tooMany);
  assert.deepEqual(quick(() => pat.send({ action: 'setup', setup: Object.assign({}, NEW, { own: many }) })), tooMany);
  assert.deepEqual(quick(() => pat.send({ action: 'setup', setup: fields(pat.me(), { other: many }) })), tooMany, 'the old field');
  assert.deepEqual(quick(() => pat.send({ action: 'setup', setup: Object.assign({}, NEW, { mobilityAreas: areas }) })), [false, 'Pick what you want to loosen up.', true]);
  // The same habit again and again is one habit, kept under its number.
  assert.deepEqual(quick(() => pat.send({ action: 'setup', setup: Object.assign({}, NEW, { own: same }) })), [true, undefined, true]);
  assert.deepEqual(pat.me().person.setup.own, [{ n: 1, text: 'Read 10 pages' }]);
  // Two days again and again are those two days, in week order.
  assert.deepEqual(quick(() => pat.send({ action: 'setup', setup: Object.assign({}, NEW, { finisherDays: days, mobilityDays: days.map((d) => d - 1) }) })), [true, undefined, true]);
  assert.deepEqual([stored(gas, pat.id).finisherDays, stored(gas, pat.id).mobilityDays], [[2, 4], [1, 3]]);
});
