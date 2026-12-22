'use strict';

/**
 * The walkthrough account (backend 1.13.0). Kevin, 12/11/2026: "I'd like to show a video tour of
 * signing up and a sample first week." A sign-up with Settings' tour_email plus +tour looks like a
 * real one in the app, can show any day of the first week, and counts for nothing.
 *   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
const NOW = '2026-12-11T10:00:00-07:00'; // before Day 1 (Jan 11, 2027)
const FILM = 'film@example.com';
const TOUR = 'film+tour@example.com';
const SETUP = {
  goal: 'muscle', track: { nutrition: true, workout: true, sleep: true, hydration: true, finishers: true, mobility: true, other: true }, plan: 'recommended',
  sleepHours: 7, hydrationOz: 80, finishersPerWeek: 2, mobility: 'Hips', other: ['Read 10 pages'], coaches: ['Riley', 'Kevin'],
};

function world(settings, at) {
  const gas = createGas();
  gas.setNow(at || NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false, contact_email: 'hello@example.com', tour_email: FILM }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  // Iron View as it is: $99 for members, on their Zen Planner account, spouses half.
  for (const [column, value] of [['Member Billing', 'Zen Planner'], ['Member Price', '99'], ['Spouse Discount', '50%'], ['Coach Emails', 'Riley: riley.coach@example.com']]) gymSet(post, 'ironview', column, value);
  return { gas, post };
}

function gymSet(post, gym, column, value) {
  const r = post({ action: 'adminGymSet', key: ADMIN, gym, column, value });
  assert.equal(r.ok, true, r.error);
}

function signUp(post, email, extra) {
  return post(Object.assign({ action: 'register', gym: 'ironview', memberType: 'member', price: 99, first: 'Film', last: 'Star', email: email || TOUR, phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'M', setup: SETUP }, extra || {}));
}

function joined(post, email, extra) {
  const r = signUp(post, email, extra);
  assert.equal(r.ok, true, r.error);
  return r;
}

function goTo(post, token, day, extra) {
  const r = post(Object.assign({ action: 'tourDay', token, day }, extra || {}));
  assert.equal(r.ok, true, r.error);
  return r.me;
}

const row = (gas, email) => gas.rows('Participants').find((r) => r.Email === email);
const summary = (post) => post({ action: 'adminSummary', key: ADMIN });
const isMeal = (k) => k.indexOf('nutrition:') === 0;
/** Everyday habits on a day's list with no Yes or No (the same count the app's Overdue uses). */
const unanswered = (entry) => entry.u.filter((u) => u[2] === 0 && !isMeal(u[0]) && entry.a[u[0]] === undefined).map((u) => u[0]);

/* ------------------------------------------------------------------- signing up ---- */

test('a sign-up with tour_email plus +tour is a Test row that the app shows as the real sign-up it stands for', () => {
  const { gas, post } = world({ welcome_email: true, notify_email: 'notify@example.com', preview_today: '2027-01-17' });
  const r = joined(post);
  const p = r.me.person;
  assert.deepEqual([p.type, p.price, p.payment, p.paid, p.team, p.coach], ['Member', 99, 'Zen Planner', false, '', ''], 'what a real member sees before Day 1');
  assert.deepEqual([r.me.program.tour, r.me.program.phase, r.me.program.today, r.me.program.preview, r.me.program.beta], [0, 'before', '2026-12-11', false, false], 'the real date, not preview_today');
  const on = row(gas, TOUR);
  assert.deepEqual([on.Type, on.Gym, on.Payment, on.Price, on.Paid, on.Spouse], ['Test', 'Iron View', '', '', 'n/a', '']);
  assert.match(on.Notes, /^Walkthrough account \(chose Koda Member\)/);
  // The welcome email is the one a real person gets, and nobody is told about a new sign-up.
  assert.deepEqual(gas.state.mail.map((m) => [m.to, m.subject]), [[TOUR, 'You’re in: Koda Resolutions 2027']]);
  assert.match(gas.state.mail[0].htmlBody, /Your \$99 spot/);
  assert.doesNotMatch(gas.state.mail[0].htmlBody + gas.state.mail[0].body, /test account|beta|practice/i);
  // In no count, charge list or shirt total.
  const s = summary(post);
  assert.deepEqual([s.total, s.testAccounts, s.membersToCharge, s.remoteUnpaid, s.unsentWelcomes || [], s.shirtCheck], [0, 1, [], [], [], []]);
  assert.equal(JSON.stringify(s.shirts || {}).indexOf('M'), -1, JSON.stringify(s.shirts));
});

test('which addresses: name+tour, +tour2 and +tour-b at the same domain, any case, and a second address after a comma; nothing else', () => {
  const { gas, post } = world({ tour_email: 'Film@Example.com, gym@example.com' });
  const typeOf = (email) => {
    joined(post, email);
    return row(gas, email.toLowerCase()).Type;
  };
  for (const yes of ['film+tour@example.com', 'FILM+Tour2@example.com', 'film+tour-b@example.com', 'gym+tour@example.com']) assert.equal(typeOf(yes), 'Test', yes);
  for (const no of ['film@example.com', 'film+gym@example.com', 'notfilm+tour@example.com', 'film+tour@example.org', 'film.tour@example.com', 'other+tour@example.com']) assert.equal(typeOf(no), 'Member', no);
  // Blank: off. The ordinary sign-up it then is.
  const off = world({ tour_email: '' });
  const r = joined(off.post);
  assert.deepEqual([row(off.gas, TOUR).Type, row(off.gas, TOUR).Price, r.me.program.tour], ['Member', 99, undefined]);
  assert.equal(off.post({ action: 'tourDay', token: r.token, day: 2 }).code, 'forbidden', 'and it can’t change the day');
});

test('a remote sign-up, a spouse discount and a gym paid in PushPress look as they do for real people, and cost nothing', () => {
  const { gas, post } = world();
  gymSet(post, 'downtown', 'Pay Link', 'https://koda-downtown.pushpress.com/landing/plans/res27');
  gymSet(post, 'downtown', 'Member Price', '99');
  gymSet(post, 'downtown', 'One Team', 'TRUE');
  const remote = joined(post, 'film+tour1@example.com', { memberType: 'remote', payment: 'venmo' });
  assert.deepEqual([remote.me.person.type, remote.me.person.payment, remote.me.person.price, remote.me.person.paid, /venmo\.com/.test(remote.me.payUrl)], ['Remote', 'Venmo', 99, false, true]);
  const spouse = joined(post, 'film+tour2@example.com', { price: 49.5, spouse: true, spouseName: 'Sam Star' });
  assert.deepEqual([spouse.me.person.price, spouse.me.person.spouse, spouse.me.person.payment], [49.5, 'Sam Star', 'Zen Planner']);
  const dt = joined(post, 'film+tour3@example.com', { gym: 'downtown', payment: 'pushpress', setup: Object.assign({}, SETUP, { coaches: [] }) });
  assert.deepEqual([dt.me.person.type, dt.me.person.payment, dt.me.person.price, dt.me.person.paid, dt.me.person.team], ['Member', 'PushPress', 99, false, 'Downtown']);
  for (const n of [1, 2, 3]) {
    const r = row(gas, 'film+tour' + n + '@example.com');
    assert.deepEqual([r.Type, r.Price, r.Paid, r.Payment, r.Spouse], ['Test', '', 'n/a', '', ''], 'nothing owed on the sheet');
  }
  const s = summary(post);
  assert.deepEqual([s.membersToCharge, s.remoteUnpaid, s.payLinkUnpaid, s.priceCheck], [[], [], [], []]);
  // In the sample week it's paid.
  assert.equal(goTo(post, remote.token, 1).person.paid, true);
  assert.equal(goTo(post, dt.token, 1).person.paid, true);
});

/* ---------------------------------------------------------------- the sample week ---- */

test('Day 3: the app is on Jan 13 with Days 1 and 2 filled in, paid, on a team and with a coach; Day 3 is empty and can be filled in', () => {
  const { gas, post } = world();
  const { token } = joined(post);
  const me = goTo(post, token, 3);
  const p = me.program;
  assert.deepEqual([p.tour, p.today, p.phase, p.dayNumber, p.editFrom, p.editTo, p.preview], [3, '2027-01-13', 'during', 3, '2027-01-11', '2027-01-13', false]);
  assert.deepEqual([me.person.type, me.person.paid, me.person.team, me.person.coach, me.person.askToCoach], ['Member', true, 'Summit', 'Riley', true]);
  assert.deepEqual(Object.keys(me.history).sort(), ['2027-01-11', '2027-01-12']);
  Object.keys(me.history).forEach((d) => assert.deepEqual(unanswered(me.history[d]), [], d + ' has no habit left blank'));
  assert.equal(me.history['2027-01-11'].a.sleep, 0, 'Day 1 missed sleep');
  assert.ok(me.history['2027-01-11'].s < 10 && me.history['2027-01-11'].s >= 7);
  assert.equal(me.days.filter((d) => d.released).length, 3);
  const r = row(gas, TOUR);
  assert.deepEqual([Number(r['Days Logged']), Number(r.Points)], [2, me.totals.points]);
  // Checking off Day 3 works and Day 4 isn't there yet; the sheet's Check-ins tab stays real.
  const saved = post({ action: 'save', token, date: '2027-01-13', answers: { video: 1 }, patch: true });
  assert.equal(saved.ok, true, saved.error);
  assert.equal(post({ action: 'save', token, date: '2027-01-14', answers: { video: 1 }, patch: true }).code, 'locked_day');
  assert.equal(gas.rows('Check-ins').length, 0);
  assert.deepEqual(post({ action: 'me', token }).me.history['2027-01-13'].a, { video: 1 }, 'and it’s still Day 3 the next time the app opens');
});

test('every day from 1 to 7: the days before are scored like saved days, Day 3 is a perfect 10, Day 6 has Day 5 to fill in, Day 7 has it filled in', () => {
  const { post } = world();
  const { token } = joined(post);
  for (let day = 1; day <= 7; day++) {
    const me = goTo(post, token, day);
    const dates = Object.keys(me.history).sort();
    assert.equal(me.program.dayNumber, day);
    assert.deepEqual(dates, ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16'].slice(0, day - 1).filter((d) => day !== 6 || d !== '2027-01-15'), 'Day ' + day);
    const points = Math.round(dates.reduce((sum, d) => sum + me.history[d].p, 0) * 10) / 10;
    assert.equal(me.totals.points, points);
    dates.forEach((d) => {
      assert.deepEqual(unanswered(me.history[d]), [], 'Day ' + day + ': ' + d);
      assert.ok(me.history[d].s >= 7 && me.history[d].s <= 10, d + ' scored ' + me.history[d].s);
    });
    if (day > 3) assert.equal(me.history['2027-01-13'].s, 10);
  }
  // Finishers and mobility are done on each of their days (the usual ones here: Mon, Wed and Tue, Thu).
  const sunday = goTo(post, token, 7);
  assert.deepEqual(Object.keys(sunday.history).filter((d) => sunday.history[d].a.finisher === 1), ['2027-01-11', '2027-01-13']);
  assert.deepEqual(Object.keys(sunday.history).filter((d) => sunday.history[d].a.mobility === 1), ['2027-01-12', '2027-01-14']);
  // The days that missed something aren't all the same score.
  assert.ok(new Set(Object.keys(sunday.history).map((d) => sunday.history[d].s)).size >= 3);
});

test('what was checked off on camera stays: a finished day exactly as it was, a half-done one with the rest filled in; going back starts over', () => {
  const { post } = world();
  const { token } = joined(post);
  const me = goTo(post, token, 1);
  const list = me.checklists['2027-01-11'];
  const units = [];
  list.forEach((item) => item.units.forEach((u) => units.push(u)));
  // Day 1, finished: a No on sleep and workout, two of four meals, Yes on the rest.
  const mine = {};
  units.forEach((u) => {
    if (isMeal(u[0])) {
      if (u[0] === 'nutrition:m1' || u[0] === 'nutrition:m2') mine[u[0]] = 1;
    } else mine[u[0]] = u[0] === 'sleep' || u[0] === 'workout' ? 0 : 1;
  });
  const day1 = post({ action: 'save', token, date: '2027-01-11', answers: mine, patch: true });
  assert.equal(day1.ok, true, day1.error);
  const second = goTo(post, token, 2);
  assert.deepEqual(second.history['2027-01-11'], day1.entry, 'Day 1 exactly as it was left');
  // Day 2, half done: one Yes, one No and a meal. The rest comes from the sample.
  assert.equal(post({ action: 'save', token, date: '2027-01-12', answers: { video: 0, workout: 1, 'nutrition:m1': 1 }, patch: true }).ok, true);
  const third = goTo(post, token, 3).history['2027-01-12'];
  assert.deepEqual([third.a.video, third.a.workout, third.a['nutrition:m1'], third.a['nutrition:m2']], [0, 1, 1, undefined], 'his answers, meals included, are kept');
  assert.deepEqual(unanswered(third), [], 'and nothing is left to make it overdue');
  // Back to Day 2: Day 1 stays, Day 2 is empty again. Day 1 starts the week over.
  const back = goTo(post, token, 2);
  assert.deepEqual([Object.keys(back.history), back.history['2027-01-11']], [['2027-01-11'], day1.entry]);
  const fresh = goTo(post, token, 1);
  assert.deepEqual([fresh.history, fresh.totals], [{}, { points: 0, days: 0 }]);
  assert.equal(goTo(post, token, 2).history['2027-01-11'].a.sleep, 0, 'the sample Day 1 again');
});

test('Day 6 always finds Day 5 blank, however he gets there, so the Overdue card has a day to fill in', () => {
  const { post } = world();
  const { token } = joined(post);
  const day5 = '2027-01-15';
  const blank = (why) => assert.equal(goTo(post, token, 6).history[day5], undefined, why);
  const save = (answers) => assert.equal(post({ action: 'save', token, date: day5, answers, patch: true }).ok, true);
  goTo(post, token, 5);
  save({ video: 1 });
  blank('started on camera');
  goTo(post, token, 7);
  blank('back from Day 7, which fills it in');
  save({ video: 1, workout: 1, sleep: 1, hydration: 1, mobility: 1, other1: 1 });
  blank('filled in from the card, then Day 6 again');
  assert.deepEqual(unanswered(goTo(post, token, 7).history[day5]), [], 'by Day 7 it’s caught up');
});

test('before Day 1 again: an empty week and the real date; once the challenge is on, the day before Day 1', () => {
  const { gas, post } = world();
  const { token } = joined(post);
  goTo(post, token, 4);
  const before = goTo(post, token, 0);
  assert.deepEqual([before.program.tour, before.program.phase, before.program.today, before.history, before.person.paid, before.person.team], [0, 'before', '2026-12-11', {}, false, '']);
  assert.ok(before.preview && before.preview.length, 'with the checklist to come');
  gas.setNow('2027-01-20T09:00:00-07:00');
  const late = post({ action: 'me', token }).me;
  assert.deepEqual([late.program.phase, late.program.today], ['before', '2027-01-10']);
  assert.deepEqual([goTo(post, token, 2).program.today, goTo(post, token, 2).program.phase], ['2027-01-12', 'during'], 'and the sample week still works');
});

test('only a walkthrough account has tourDay, and only for 0 to 7; another setup edit keeps it on its day', () => {
  const { post } = world();
  const real = joined(post, 'real@example.com');
  assert.deepEqual([post({ action: 'tourDay', token: real.token, day: 3 }).code, real.me.program.tour], ['forbidden', undefined]);
  assert.equal(post({ action: 'tourDay', day: 3 }).code, 'auth', 'signed in only');
  const { token } = joined(post);
  for (const bad of [-1, 8, 2.5, 'x', null, undefined]) {
    const r = post({ action: 'tourDay', token, day: bad });
    assert.deepEqual([r.ok, r.code], bad === null ? [true, undefined] : [false, 'day'], String(bad)); // (null reads as 0, before Day 1)
  }
  goTo(post, token, 4);
  const edit = post({ action: 'setup', token, setup: Object.assign({}, SETUP, { goal: 'fatloss', track: { nutrition: true, workout: true } }) });
  assert.equal(edit.ok, true, edit.error);
  assert.deepEqual([edit.me.program.tour, edit.me.program.dayNumber, edit.me.person.setup.goal], [4, 4, 'fatloss']);
  // A request can't make its own account a walkthrough.
  const sneaky = post({ action: 'setup', token: real.token, setup: Object.assign({}, SETUP, { tour: { as: 'Member', day: 5 } }) });
  assert.deepEqual([sneaky.ok, sneaky.me.program.tour, sneaky.me.person.type], [true, undefined, 'Member']);
});

test('whatever they picked, the sample week works: only a workout, everything on, 3 finishers a week, and at every gym', () => {
  const { post } = world();
  const everything = Object.assign({}, SETUP, { track: { nutrition: true, workout: true, sleep: true, protein: true, hydration: true, finishers: true, skill: true, mobility: true, recovery: true, other: true }, proteinG: 150, skill: 'Double-unders', finishersPerWeek: 3, other: ['Read', 'Walk', 'No phone in bed'] });
  const setups = [{ goal: 'health', track: { workout: true }, coaches: [] }, { goal: 'health', track: {}, coaches: [] }, everything];
  let n = 0;
  for (const gym of ['ironview', 'okc', 'native', 'norman', 'downtown', 'tulsa']) {
    for (const setup of setups) {
      n += 1;
      const { token } = joined(post, 'film+tour-' + n + '@example.com', { gym, price: gym === 'ironview' ? 99 : 0, setup: gym === 'ironview' ? setup : Object.assign({}, setup, { coaches: [] }) });
      const me = goTo(post, token, 7);
      assert.equal(Object.keys(me.history).length, 6, gym);
      Object.keys(me.history).forEach((d) => assert.deepEqual(unanswered(me.history[d]), []));
      if (setup === everything) assert.equal(Object.keys(me.history).filter((d) => me.history[d].a.finisher === 1).length, 3);
    }
  }
  assert.equal(summary(post).total, 0);
});

/* --------------------------------------------------------------- what it can't touch ---- */

test('the leaderboard: sample standings on the sample days (six gyms, their team marked), the real ones before Day 1, and nobody else ever sees it', () => {
  const { gas, post } = world();
  const { token } = joined(post);
  const start = post({ action: 'leaderboard', token });
  assert.deepEqual([start.ok, start.board.sample, start.board.week, start.board.gyms.map((g) => g.people)], [true, undefined, 0, [0, 0, 0, 0, 0, 0]]);
  for (const day of [1, 4, 7]) {
    goTo(post, token, day);
    const r = post({ action: 'leaderboard', token });
    const b = r.board;
    assert.deepEqual([b.sample, b.week, b.weeks, b.weekFrom, b.weekTo, b.minPeople, b.teams.length, b.gyms.length], [true, 1, 6, '2027-01-11', '2027-01-17', 3, 4, 6]);
    assert.deepEqual([r.myTeam, r.myGym], ['ironview:summit', 'ironview']);
    assert.ok(b.teams.some((t) => t.key === r.myTeam && t.name === 'Summit'));
    b.teams.concat(b.gyms).forEach((x) => assert.ok(x.overall > 0 && x.overall <= day * 10 && x.people >= 3, JSON.stringify(x)));
    assert.deepEqual(b.gyms.map((g) => g.overall), b.gyms.map((g) => g.overall).sort((x, y) => y - x));
    assert.ok(b.gyms.findIndex((g) => g.id === 'ironview') > 0, 'Iron View isn’t first on the gym it’s filmed at');
  }
  // A one-team gym: one team, named after it.
  gymSet(post, 'okc', 'One Team', 'TRUE');
  const okc = joined(post, 'film+tour-okc@example.com', { gym: 'okc', price: 0, setup: Object.assign({}, SETUP, { coaches: [] }) });
  goTo(post, okc.token, 2);
  const one = post({ action: 'leaderboard', token: okc.token });
  assert.deepEqual([one.board.teams.map((t) => t.key), one.myTeam], [['okc:okc'], 'okc:okc']);
  // A real person's board, and a Test account's, have nobody from it.
  gas.setNow('2027-01-13T12:00:00-07:00');
  const real = joined(post, 'real@example.com');
  assert.equal(post({ action: 'leaderboard', token: real.token }).board.gyms.reduce((sum, g) => sum + g.people, 0), 1);
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'real@example.com', participantType: 'Test' }).ok, true);
  assert.equal(post({ action: 'leaderboard', token: real.token }).board.gyms.reduce((sum, g) => sum + g.people, 0), 1);
});

test('its questions come back to its own address, its add-on requests email nobody, and it gets no daily email', () => {
  const { gas, post } = world({ daily_email: true, email_provider: 'mailapp' });
  const load = post({ action: 'adminAddOns', key: ADMIN, rows: [{ gym: 'ironview', key: 'sauna', addOn: 'Sauna pass', price: '$20', notify: 'sauna.desk@example.com' }] });
  assert.equal(load.ok, true, load.error);
  const r = joined(post, TOUR, { addOns: ['sauna'] });
  assert.deepEqual([r.addOnRequests.map((a) => a.status), r.me.person.addOns.map((a) => a.key)], [['sent'], ['sauna']], 'the app says what a real one would');
  goTo(post, r.token, 2);
  const asked = post({ action: 'ask', token: r.token, question: 'Can I swap a finisher for a run?' });
  assert.deepEqual([asked.ok, asked.to, asked.coach], [true, 'coach', 'Riley']);
  const mail = gas.state.mail;
  assert.deepEqual(mail.map((m) => m.to), [TOUR]);
  assert.match(mail[0].subject, /^\[Walkthrough\] Resolutions question from Film Star/);
  assert.match(mail[0].htmlBody, /only went to you\. In the challenge it goes to Coach Riley/);
  assert.doesNotMatch(JSON.stringify(mail), /riley\.coach@|sauna\.desk@/);
  // The 3 AM email on a sample-week date, with a real person at the same gym.
  joined(post, 'real@example.com');
  const list = post({ action: 'adminEmailSend', key: ADMIN, gym: 'ironview', date: '2027-01-13', dryRun: true });
  assert.deepEqual(list.recipients.map((x) => x.email), ['real@example.com']);
});

test('a beta doesn’t pull it in; purge-tests names it, and it goes with the other Test accounts', () => {
  const { gas, post } = world({ beta_start: '2026-12-10', beta_days: 7, beta_everyone: true });
  const r = joined(post);
  assert.deepEqual([r.me.program.beta, r.me.program.start, r.me.program.tour, r.me.config.beta && r.me.config.beta.start], [false, '2027-01-11', 0, '2026-12-10']);
  assert.equal(goTo(post, r.token, 2).program.today, '2027-01-12');
  const list = post({ action: 'adminPurgeTests', key: ADMIN, dryRun: true });
  assert.deepEqual(list.people.map((p) => [p.email, p.how]), [[TOUR, 'walkthrough account']]);
  assert.equal(post({ action: 'adminPurgeTests', key: ADMIN, email: TOUR }).ok, true);
  assert.equal(gas.rows('Participants').length + gas.rows('Accounts').length + gas.rows('App Data').length, 0);
});

test('a day with no 2027 video plays the 2026 one it reuses, marked as a stand-in; everyone else sees no video yet', () => {
  const { gas, post } = world({}, '2027-01-12T09:00:00-07:00');
  // Day 1 has only its 2026 stand-in; Day 2 has its own 2027 video too.
  const sheet = gas.sheet('Days');
  const head = sheet.getDataRange().getValues()[0];
  sheet.getRange(2, head.indexOf('2026 Video (not shown)') + 1).setValue('https://youtu.be/aaaaaaaaaaa');
  sheet.getRange(3, head.indexOf('2026 Video (not shown)') + 1).setValue('https://youtu.be/bbbbbbbbbbb');
  sheet.getRange(3, head.indexOf('Video URL') + 1).setValue('https://youtu.be/ccccccccccc');
  gas.state.cache.clear();
  const real = joined(post, 'real@example.com');
  const { token } = joined(post);
  const videos = (me) => me.days.filter((d) => d.released).map((d) => d.videos.map((v) => v.youtube + (v.standIn ? ' (2026)' : '')));
  assert.deepEqual(videos(goTo(post, token, 2)), [['aaaaaaaaaaa (2026)'], ['ccccccccccc']]);
  assert.deepEqual(videos(real.me), [[], ['ccccccccccc']]);
});
