'use strict';

/**
 * The page before 1.19.0 against today's backend. The backend goes out first and people keep app 1.13.0
 * open for hours, so what that page sends has to go on working. The sign-up below is what its
 * submitRegistration and setupFromDraft build (git show a76451e:assets/app.js), field for field: no
 * delivery and no shipTo. If a test here fails, a page that's still open somewhere is broken.
 *   node --test tests/old-page.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
const TODAY = '2026-12-28';
/** The columns 1.19.0 added to Participants. */
const NEW_COLUMNS = ['Shirt Delivery', 'Shipping Address'];

function world() {
  const gas = createGas();
  gas.setNow(TODAY + 'T10:00:00-07:00');
  const post = (body) => gas.post(Object.assign({ type: 'res27', today: TODAY }, body)); // (its api() adds these two)
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS });
  assert.equal(setup.ok, true, setup.error);
  gas.context.MailApp.getRemainingDailyQuota = () => 1000;
  // Iron View as it is live: members and remote people both pay $99.
  for (const [column, value] of [['Member Billing', 'Zen Planner'], ['Member Price', '99']]) {
    const r = post({ action: 'adminGymSet', key: ADMIN, gym: 'ironview', column, value });
    assert.equal(r.ok, true, column + ': ' + r.error);
  }
  return { gas, post };
}

/** setupFromDraft with every habit on: each field that page can send. */
const FULL_SETUP = () => ({
  goal: 'muscle',
  track: { nutrition: true, workout: true, sleep: true, protein: true, hydration: true, finishers: true, skill: true, mobility: true, recovery: true, other: true },
  plan: 'recommended', sleepHours: 7.5, proteinG: 150, hydrationOz: 90,
  finishersPerWeek: 2, finisherDays: [1, 3], skill: 'Double-unders', skillDays: [2, 5],
  mobility: 'Hips and quads', mobilityAreas: ['hips'], mobilityDays: [2, 4],
  own: ['Read ten pages'], other: ['Read ten pages'],
  coaches: ['Riley', 'Maggie'],
});

/** submitRegistration's request. */
const signUp = (post, memberType, email, extra) => post(Object.assign({
  action: 'register', token: '', gym: 'ironview', memberType, payment: memberType === 'remote' ? 'venmo' : '', first: 'Olive', last: 'Before',
  price: 99, spouse: false, spouseName: '',
  phone: '(303) 555-0123', email, password: 'secret1', shirt: 'tee', size: 'L', setup: FULL_SETUP(), beta: false,
  addOns: [],
}, extra || {}));
const row = (gas, email) => gas.rows('Participants').find((r) => r.Email === email);

for (const [memberType, type, payment] of [['member', 'Member', 'Zen Planner'], ['remote', 'Remote', 'Venmo']]) {
  test('a ' + memberType + ' signing up on the 1.13.0 page goes through as before, with the new columns blank', () => {
    const { gas, post } = world();
    const email = memberType + '@example.com';
    const r = signUp(post, memberType, email);
    assert.equal(r.ok, true, r.error);
    const kept = row(gas, email);
    assert.deepEqual(NEW_COLUMNS.map((h) => kept[h]), ['', '']);
    assert.deepEqual([kept.Type, kept.Gym, kept.Payment, kept.Price, kept.Phone, kept.Shirt, kept.Size, kept['Nutrition Plan'], kept['Plan Details'], kept['Welcome Email']],
      [type, 'Iron View', payment, 99, '(303) 555-0123', 'T-Shirt', 'L', 'Resolutions Recommended Plan', '', 'Sent']);
    // What that page reads out of the answer.
    assert.ok(r.token && r.emailed === true && r.me.person.type === type && r.me.person.price === 99);
    assert.deepEqual([r.addOnRequests, r.addOnsNotSaved], [[], []]);
    const mail = gas.state.mail.filter((m) => m.to === email);
    assert.equal(mail.length, 1);
    assert.ok(!/Your shirt/.test(mail[0].htmlBody + mail[0].body), 'nothing is said about a choice nobody made');

    // Its next steps: signing in again, and the Profile's saves (the habits, then the shirt by itself).
    const again = post({ action: 'login', email, password: 'secret1' });
    assert.equal(again.ok, true, again.error);
    const habits = post({ action: 'setup', token: again.token, setup: Object.assign(FULL_SETUP(), { goal: 'health' }) });
    assert.equal(habits.ok, true, habits.error);
    const shirt = post({ action: 'setup', token: again.token, shirt: 'tank', size: 'S' });
    assert.equal(shirt.ok, true, shirt.error);
    const after = row(gas, email);
    assert.deepEqual([after.Goal, after.Shirt, after.Size].concat(NEW_COLUMNS.map((h) => after[h])), ['General Health', 'Ladies Tank', 'S', '', '']);
  });
}

test('a size the 1.13.0 page still lists (3XL, 4XL) is turned down with the code that page knows, and nothing is saved', () => {
  const { gas, post } = world();
  for (const size of ['3XL', '4XL']) {
    const r = signUp(post, 'member', 'big@example.com', { size });
    assert.deepEqual([r.ok, r.code, r.error], [false, 'size', 'Choose your T-Shirt size: S, M, L, XL, 2XL.']);
  }
  assert.deepEqual([gas.rows('Participants').length, gas.rows('Accounts').length], [0, 0]);
});
