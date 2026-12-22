'use strict';

/**
 * The beta test (Settings beta_start / beta_days): a practice run that Test accounts go through on
 * the real dates, sign-ups through the beta link (?beta=1), the 2026 stand-in videos, the edit
 * window around a missed day, and clearing one test account.   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
// The public plan file has no 2026 references (they live in the private plan); the stand-ins need them.
const REFS = ['fakeVid0001', 'fakeVid0002', 'fakeVid0003', 'fakeVid0004', 'fakeVid0005', 'fakeVid0006', 'fakeVid0007'];
const PLAN = DAYS.map((d, i) => Object.assign({}, d, { ref: REFS[i] ? REFS[i] + " 'Day " + (i + 1) + "- 2026' - re-record at about 3 minutes" : '' }));
const BETA = { beta_start: '2026-11-09', beta_days: 7 };
const TUESDAY = '2026-11-10T09:00:00-07:00';

function world(at, settings) {
  const gas = createGas();
  gas.setNow(at || TUESDAY);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: PLAN, settings });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post };
}

const SETUP = {
  goal: 'fatloss',
  track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: true, skill: false, mobility: false, recovery: false, other: false },
  plan: 'recommended',
  sleepHours: 7,
  finishersPerWeek: 2,
  coaches: [],
};

function signUp(post, extra) {
  return post(Object.assign({
    action: 'register', gym: 'ironview', memberType: 'member', first: 'Kevin', last: 'Beta', email: 'beta@example.com', phone: '303-555-0123', password: 'secret1',
    shirt: 'tee', size: 'L', setup: SETUP, beta: true,
  }, extra || {}));
}

function setSetting(gas, key, value) {
  const sheet = gas.sheet('Settings');
  const row = sheet.getDataRange().getValues().findIndex((r) => r[0] === key) + 1;
  assert.ok(row > 0, 'no setting ' + key);
  sheet.getRange(row, 2).setValue(value);
  gas.state.cache.clear();
}

test('beta link sign-ups go through Nov 9 – 15 on the real dates; everyone else keeps Jan 11', () => {
  const { gas, post } = world(TUESDAY, BETA);
  const cfg = post({ action: 'config' }).config;
  assert.deepEqual(cfg.beta, { start: '2026-11-09', end: '2026-11-15', days: 7, everyone: false });
  assert.equal(cfg.startDate, '2027-01-11', 'the real challenge dates stay put');

  const r = signUp(post);
  assert.equal(r.ok, true, r.error);
  const p = r.me.program;
  assert.equal(r.me.person.type, 'Test');
  assert.deepEqual([p.start, p.end, p.length, p.today, p.dayNumber, p.phase, p.beta], ['2026-11-09', '2026-11-15', 7, '2026-11-10', 2, 'during', true]);
  assert.deepEqual([p.editFrom, p.editTo], ['2026-11-09', '2026-11-10'], 'yesterday (Day 1) can still be filled in');
  assert.deepEqual(Object.keys(r.me.checklists).sort(), ['2026-11-09', '2026-11-10']);
  assert.equal(r.me.days.length, 7);
  assert.equal(r.me.days[0].title, DAYS[0].title, 'Day 1 has the plan’s Day 1');
  assert.equal(r.me.days[0].weekday, 'Mon');
  assert.equal(r.me.days[2].released, false, 'Wednesday unlocks Wednesday');

  const row = gas.rows('Participants')[0];
  assert.equal(row['Type'], 'Test');
  assert.equal(row['Payment'], '');
  assert.equal(row['Paid'], 'n/a');
  assert.match(row['Notes'], /Beta test sign-up \(chose Koda Member\)/);

  const member = signUp(post, { email: 'member@example.com', beta: false });
  assert.equal(member.me.person.type, 'Member');
  assert.deepEqual([member.me.program.start, member.me.program.phase, member.me.program.beta], ['2027-01-11', 'before', false]);

  const summary = post({ action: 'adminSummary', key: ADMIN });
  assert.equal(summary.total, 1, 'beta testers stay out of the counts');
  assert.equal(summary.testAccounts, 1);
});

test('the beta welcome email has the beta dates and link; a remote beta sign-up never pays', () => {
  const { gas, post } = world(TUESDAY, BETA);
  const r = signUp(post, { memberType: 'remote', payment: 'venmo', email: 'remote.beta@example.com' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.emailed, true);
  const mail = gas.state.mail[gas.state.mail.length - 1];
  assert.equal(mail.to, 'remote.beta@example.com');
  assert.match(mail.subject, /You’re in the beta/);
  for (const bit of ['Monday, November 9', 'Sunday, November 15', 'resolutions/?beta=1', 'Overdue', 'until midnight on Monday', 'Monday, January 11', 'sign up again']) {
    assert.ok(mail.htmlBody.includes(bit), 'email mentions ' + bit);
  }
  assert.ok(!/venmo\.com|\$99/.test(mail.htmlBody), 'no payment in a beta email');
  assert.equal(r.me.person.type, 'Test');
  assert.equal(r.me.person.paid, null);
  assert.equal(r.me.payUrl, '');
  const row = gas.rows('Participants')[0];
  assert.equal(row['Payment'], '');
  assert.match(row['Notes'], /chose Remote · Venmo/);
  assert.equal(row['Welcome Email'], 'Sent');
  // A card at a gym with no checkout link yet (Kevin, 11/23/2026: "put a placeholder for the card
  // link, we'll add one later"): still nothing to pay in a beta, so no secure link is promised.
  const card = signUp(post, { memberType: 'remote', payment: 'card', gym: 'tulsa', email: 'card.beta@example.com' });
  assert.equal(card.ok, true, card.error);
  const cardMail = gas.state.mail[gas.state.mail.length - 1];
  assert.equal(cardMail.to, 'card.beta@example.com');
  assert.match(cardMail.subject, /You’re in the beta/);
  assert.ok(!/secure link|by card|\$99/.test(cardMail.htmlBody), 'no payment in a beta email');
  const cardRow = gas.rows('Participants').find((p) => p.Email === 'card.beta@example.com');
  assert.deepEqual([cardRow.Type, cardRow.Gym, cardRow.Payment, cardRow.Paid], ['Test', 'Tulsa', '', 'n/a']);
  assert.match(cardRow.Notes, /chose Remote · Credit Card/);
});

test('without a beta test, a beta sign-up is stopped (never quietly made real); a normal one goes through', () => {
  const { gas, post } = world(TUESDAY);
  assert.equal(post({ action: 'config' }).config.beta, null);
  const stopped = signUp(post, { memberType: 'remote', payment: 'venmo' });
  assert.equal(stopped.code, 'beta_over');
  assert.match(stopped.error, /beta test is over/);
  assert.equal(gas.rows('Participants').length, 0, 'nothing written');
  assert.equal(gas.state.mail.length, 0, 'no email');
  const r = signUp(post, { beta: false });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.me.person.type, 'Member');
  assert.deepEqual([r.me.program.start, r.me.program.beta], ['2027-01-11', false]);
  assert.match(gas.state.mail[gas.state.mail.length - 1].subject, /^You’re in: /);
  assert.equal(gas.rows('Participants')[0]['Notes'], '');
});

test('a missed beta day can be filled in all week and on the Monday after, then it locks (Kevin, 11/11)', () => {
  const { gas, post } = world(TUESDAY, BETA);
  const r = signUp(post);
  const monday = post({ action: 'save', token: r.token, date: '2026-11-09', answers: { video: 1, workout: 1 }, patch: true });
  assert.equal(monday.ok, true, monday.error);
  assert.equal(monday.entry.d, 2);
  let rows = gas.rows('Check-ins');
  assert.deepEqual([rows.length, rows[0]['Date'], Number(rows[0]['Day'])], [1, '2026-11-09', 1]);
  assert.equal(post({ action: 'save', token: r.token, date: '2026-11-11', answers: { video: 1 } }).code, 'locked_day', 'not before it happens');

  gas.setNow('2026-11-14T21:00:00-07:00'); // Saturday
  let me = post({ action: 'me', token: r.token }).me;
  assert.deepEqual([me.program.dayNumber, me.program.editFrom, me.program.editTo], [6, '2026-11-09', '2026-11-14'], 'the whole week so far is open');
  assert.equal(post({ action: 'save', token: r.token, date: '2026-11-09', answers: { sleep: 1 }, patch: true }).ok, true);

  gas.setNow('2026-11-16T23:59:00-07:00'); // the Monday after, just before midnight
  me = post({ action: 'me', token: r.token }).me;
  assert.deepEqual([me.program.phase, me.program.editFrom, me.program.editTo], ['after', '2026-11-09', '2026-11-15']);
  assert.equal(post({ action: 'save', token: r.token, date: '2026-11-10', answers: { video: 1 }, patch: true }).ok, true, 'still open on Monday night');

  gas.setNow('2026-11-17T00:01:00-07:00'); // Tuesday: the scores were pulled at midnight
  me = post({ action: 'me', token: r.token }).me;
  assert.deepEqual(Object.keys(me.checklists), [], 'nothing open any more');
  const locked = post({ action: 'save', token: r.token, date: '2026-11-15', answers: { video: 1 } });
  assert.equal(locked.code, 'locked_day');
  assert.match(locked.error, /until midnight on the Monday after it/);
  rows = gas.rows('Check-ins');
  assert.deepEqual(rows.map((x) => x['Date']).sort(), ['2026-11-09', '2026-11-10']);
});

test('beta days play the 2026 stand-in video; members never see it, and a pasted link wins', () => {
  const { gas, post } = world(TUESDAY, BETA);
  const r = signUp(post);
  assert.deepEqual(r.me.days[0].videos, [{ label: '', url: 'https://www.youtube.com/watch?v=fakeVid0001', youtube: 'fakeVid0001', standIn: true }]);
  assert.equal(r.me.days[1].videos[0].youtube, 'fakeVid0002');
  assert.equal(r.me.days[2].videos, undefined, 'nothing about a day before it unlocks');

  signUp(post, { email: 'member@example.com', beta: false });
  gas.setNow('2027-01-12T09:00:00-07:00');
  const member = post({ action: 'login', email: 'member@example.com', password: 'secret1' }).me;
  assert.equal(member.program.dayNumber, 2);
  assert.deepEqual(member.days[0].videos, [], 'the real challenge never plays a stand-in');

  gas.setNow(TUESDAY);
  const sheet = gas.sheet('Days');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.getRange(2, head.indexOf('Video URL') + 1).setValue('https://youtu.be/AbCdEfGhIjK');
  gas.state.cache.clear();
  const again = post({ action: 'me', token: r.token }).me;
  assert.deepEqual(again.days[0].videos, [{ label: '', url: 'https://youtu.be/AbCdEfGhIjK', youtube: 'AbCdEfGhIjK' }]);
});

test('the beta ends on its last day; turning it off puts Test accounts back on the real dates', () => {
  const { gas, post } = world(TUESDAY, BETA);
  const r = signUp(post);
  post({ action: 'save', token: r.token, date: '2026-11-10', answers: { video: 1 }, patch: true });
  gas.setNow('2026-11-15T18:00:00-07:00');
  let me = post({ action: 'me', token: r.token }).me;
  assert.deepEqual([me.program.dayNumber, me.program.phase, me.program.week], [7, 'during', 1]);
  gas.setNow('2026-11-16T18:00:00-07:00');
  me = post({ action: 'me', token: r.token }).me;
  assert.deepEqual([me.program.phase, me.program.editFrom, me.program.editTo], ['after', '2026-11-09', '2026-11-15'], 'the last week stays open on the Monday after it');
  assert.equal(me.totals.days, 1);
  // Over: the beta link stops making Test accounts even though beta_start is still set. A beta page
  // left open and sent now is stopped; the same person signing up normally is a real member.
  gas.state.cache.clear();
  assert.equal(post({ action: 'config' }).config.beta, null);
  assert.equal(signUp(post, { email: 'late@example.com' }).code, 'beta_over');
  const late = signUp(post, { email: 'late@example.com', beta: false });
  assert.deepEqual([late.me.person.type, late.me.program.start], ['Member', '2027-01-11']);

  const off = post({ action: 'adminSetup', key: ADMIN, settings: { beta_start: '' } });
  assert.equal(off.ok, true, off.error);
  me = post({ action: 'me', token: r.token }).me;
  assert.deepEqual([me.program.start, me.program.phase, me.program.beta], ['2027-01-11', 'before', false]);
  assert.deepEqual(me.history, {}, 'beta check-ins are outside the real challenge');
  assert.equal(me.totals.points, 0);
});

test('preview_today is ignored while a beta is set (beta testers stay on the real date), and works again after', () => {
  const { gas, post } = world(TUESDAY, BETA);
  const kevin = signUp(post);
  const tess = signUp(post, { email: 'tess@example.com', first: 'Tess' });
  setSetting(gas, 'preview_today', '2026-11-13');
  for (const t of [kevin.token, tess.token]) {
    const me = post({ action: 'me', token: t }).me;
    assert.deepEqual([me.program.today, me.program.dayNumber, me.program.preview, me.program.beta], ['2026-11-10', 2, false, true]);
  }
  assert.equal(post({ action: 'save', token: tess.token, date: '2026-11-13', answers: { video: 1 } }).code, 'locked_day', 'no saving a day that hasn’t happened');
  assert.equal(post({ action: 'save', token: tess.token, date: '2026-11-09', answers: { video: 1 }, patch: true }).ok, true, 'yesterday is still open');
  // Beta over: the preview works for Test accounts on the real challenge again.
  setSetting(gas, 'beta_start', '');
  setSetting(gas, 'preview_today', '2027-01-14');
  const me = post({ action: 'me', token: kevin.token }).me;
  assert.deepEqual([me.program.start, me.program.today, me.program.dayNumber, me.program.preview, me.program.beta], ['2027-01-11', '2027-01-14', 4, true, false]);
});

test('clearing test accounts never deletes rows whose ID cell got separated from the rest of the row', () => {
  const { gas, post } = world(TUESDAY, BETA);
  const tester = signUp(post, { email: 'tester@example.com' });
  const member = signUp(post, { email: 'member@example.com', beta: false });
  assert.equal(member.ok, true, member.error);
  // App Data sorted on its ID column only: each ID cell now sits next to the other person's data.
  const app = gas.sheet('App Data');
  const ids = app.getRange(2, 1, 2, 1).getValues();
  app.getRange(2, 1, 2, 1).setValues([ids[1], ids[0]]);
  const counts = () => ['Participants', 'Accounts', 'App Data', 'Check-ins'].map((t) => gas.rows(t).length);
  const before = counts();
  // 1.7.0: every row is checked first, so nothing at all is deleted, and the dry run says why.
  const dry = post({ action: 'adminPurgeTests', key: ADMIN, email: 'tester@example.com', dryRun: true });
  assert.equal(dry.problems.length, 1);
  assert.match(dry.problems[0], /^App Data row \d+ \(ID \w+\) doesn’t match the rest of its row$/);
  const out = post({ action: 'adminPurgeTests', key: ADMIN, email: 'tester@example.com' });
  assert.equal(out.code, 'mismatch');
  assert.match(out.error, /^Nothing was deleted: some rows don’t line up/);
  assert.deepEqual(counts(), before, 'nothing deleted anywhere');
  const left = gas.rows('App Data').map((r) => JSON.parse(r.History)._id).sort();
  assert.deepEqual(left, [member.me.person.id, tester.me.person.id].sort(), 'both App Data rows kept, so nobody lost data');
  // Undo the sort, run it again: the tester goes, the member stays.
  app.getRange(2, 1, 2, 1).setValues(ids);
  const again = post({ action: 'adminPurgeTests', key: ADMIN, email: 'tester@example.com' });
  assert.equal(again.ok, true, again.error);
  assert.deepEqual(again.removed, { participants: 1, accounts: 1, appdata: 1, checkins: 0, questions: 0, addonrequests: 0 });
  assert.deepEqual(gas.rows('Participants').map((r) => r.Email), ['member@example.com']);
});

test('purging one test account by email leaves everyone else', () => {
  const { gas, post } = world(TUESDAY, BETA);
  const a = signUp(post, { email: 'a@example.com' });
  signUp(post, { email: 'b@example.com' });
  signUp(post, { email: 'm@example.com', beta: false });
  post({ action: 'save', token: a.token, date: '2026-11-10', answers: { video: 1 }, patch: true });
  const out = post({ action: 'adminPurgeTests', key: ADMIN, email: 'A@Example.com ' });
  assert.equal(out.ok, true, out.error);
  assert.deepEqual(out.removed, { participants: 1, accounts: 1, appdata: 1, checkins: 1, questions: 0, addonrequests: 0 });
  assert.deepEqual(gas.rows('Participants').map((p) => p.Email).sort(), ['b@example.com', 'm@example.com']);
  assert.equal(post({ action: 'adminPurgeTests', key: ADMIN, email: 'm@example.com' }).error, 'No Test participant with that email.', 'never a member');
  assert.equal(post({ action: 'adminPurgeTests', key: ADMIN, email: 'not-an-email' }).ok, false);
  assert.equal(gas.rows('Participants').length, 2);
});

test('beta_everyone: while the beta is open every sign-up joins it, link or not; after it, sign-ups are real again (Kevin, 11/11)', () => {
  const { gas, post } = world(TUESDAY, Object.assign({ beta_everyone: true }, BETA));
  assert.deepEqual(post({ action: 'config' }).config.beta, { start: '2026-11-09', end: '2026-11-15', days: 7, everyone: true });

  // The plain link (or a page loaded before the switch): no beta flag at all.
  const plain = signUp(post, { email: 'plain@example.com', beta: false });
  assert.equal(plain.ok, true, plain.error);
  const p = plain.me.program;
  assert.equal(plain.me.person.type, 'Test');
  assert.deepEqual([p.start, p.length, p.dayNumber, p.beta], ['2026-11-09', 7, 2, true], 'Day 2 of the beta, with the daily checklist');
  assert.deepEqual(Object.keys(plain.me.checklists).sort(), ['2026-11-09', '2026-11-10']);
  assert.match(gas.rows('Participants')[0]['Notes'], /Beta test sign-up \(chose Koda Member\)/);
  assert.match(gas.state.mail[gas.state.mail.length - 1].subject, /You’re in the beta/);

  // A remote sign-up from the plain link never owes anything during the beta.
  const remote = signUp(post, { email: 'remote.plain@example.com', memberType: 'remote', payment: 'venmo', beta: false });
  assert.equal(remote.me.person.type, 'Test');
  assert.equal(remote.me.payUrl, '');
  const rrow = gas.rows('Participants').find((r) => r.Email === 'remote.plain@example.com');
  assert.deepEqual([rrow['Payment'], rrow['Paid']], ['', 'n/a']);
  assert.equal(post({ action: 'adminSummary', key: ADMIN }).total, 0, 'nobody counted as a real sign-up');

  // Monday after the beta: the setting can stay on, and sign-ups are real again.
  gas.setNow('2026-11-16T09:00:00-07:00');
  assert.equal(post({ action: 'config' }).config.beta, null);
  const after = signUp(post, { email: 'after@example.com', beta: false });
  assert.equal(after.me.person.type, 'Member');
  assert.deepEqual([after.me.program.start, after.me.program.beta], ['2027-01-11', false]);
  assert.equal(signUp(post, { email: 'late.beta@example.com' }).code, 'beta_over', 'an old beta page is still stopped');
});

test('beta_everyone off (the default): only the beta link joins the beta', () => {
  const { post } = world(TUESDAY, BETA);
  assert.equal(post({ action: 'config' }).config.beta.everyone, false);
  assert.equal(signUp(post, { email: 'plain@example.com', beta: false }).me.person.type, 'Member');
  assert.equal(signUp(post, { email: 'link@example.com' }).me.person.type, 'Test');
});

test('changing someone’s type is written to the Log tab (who was moved onto the beta)', () => {
  const { gas, post } = world(TUESDAY, BETA);
  signUp(post, { email: 'moved@example.com', beta: false });
  const out = post({ action: 'adminSetType', key: ADMIN, email: 'Moved@Example.com', participantType: 'Test' });
  assert.equal(out.ok, true, out.error);
  assert.deepEqual([out.was, out.type], ['Member', 'Test']);
  const me = post({ action: 'login', email: 'moved@example.com', password: 'secret1' });
  assert.equal(me.ok, true, me.error);
  assert.deepEqual([me.me.person.type, me.me.program.beta, me.me.program.dayNumber], ['Test', true, 2], 'on the beta right away');
  const changes = () => gas.rows('Log').filter((r) => r.What === 'Changed type');
  assert.equal(changes().length, 1);
  assert.equal(changes()[0].Who, 'moved@example.com');
  assert.equal(changes()[0].Detail, 'Member → Test');
  post({ action: 'adminSetType', key: ADMIN, email: 'moved@example.com', participantType: 'Test' });
  assert.equal(changes().length, 1, 'no change, no new line');
});
