'use strict';

/**
 * Member price and spouse discount (1.9.0, 12/5/2026). Kevin: "Zen Planner, like 2026" for how
 * members pay the $99, and "spouses get 50% off ($49.50)". A gym's Member Price, Member Billing and
 * Spouse Discount (Gyms tab, or node dev/live.js gym-set) make its member sign-up show the price and
 * say it goes on the card on file there; the sign-up writes Payment / Price / Spouse and leaves
 * Paid blank until Kevin charges it.   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const ROOT = path.join(__dirname, '..');
const DAYS = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'days-2027.json'), 'utf8'));
const SETUP = { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] };
const NOW = '2026-12-05T10:00:00-07:00'; // before Day 1 (Jan 11, 2027)

function world(settings) {
  const gas = createGas();
  gas.setNow(NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post };
}

/**
 * Iron View as Kevin set it up on 12/5/2026: $99 members in Zen Planner, spouses 50% off. Member
 * Billing goes in first since 1.10.0: gym-set refuses a Member Price at a gym with no way to pay it.
 */
function ironViewPricing(post) {
  for (const [column, value] of [['Member Billing', 'Zen Planner'], ['Member Price', '99'], ['Spouse Discount', '50%']]) {
    const r = post({ action: 'adminGymSet', key: ADMIN, gym: 'ironview', column, value });
    assert.equal(r.ok, true, r.error);
  }
}

function signUp(post, first, extra) {
  return post(Object.assign({
    action: 'register', gym: 'ironview', memberType: 'member', first, last: 'Price', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1',
    shirt: 'tee', size: 'M', setup: SETUP,
  }, extra || {}));
}

function row(gas, email) {
  return gas.rows('Participants').find((r) => r.Email === email);
}

function headers(gas, tab) {
  const sheet = gas.sheet(tab);
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
}

/* ------------------------------------------------------------------ the sheet and gym-set ---- */

test('setup: Price and Spouse sit right after Paid, the gym columns right after Remote Price, also on a sheet from before', () => {
  const { gas, post } = world();
  const p = headers(gas, 'Participants');
  assert.deepEqual(p.slice(p.indexOf('Payment'), p.indexOf('Payment') + 4), ['Payment', 'Paid', 'Price', 'Spouse']);
  const g = headers(gas, 'Gyms');
  assert.deepEqual(g.slice(g.indexOf('Remote Price'), g.indexOf('Remote Price') + 5), ['Remote Price', 'Member Price', 'Member Billing', 'Spouse Discount', 'Notes']);
  // A sheet from 1.8.1 (no new columns): setup puts them back in the same places, rows kept.
  assert.equal(signUp(post, 'Olda', { price: 0 }).ok, true);
  for (const h of ['Spouse', 'Price']) gas.sheet('Participants').deleteColumn(headers(gas, 'Participants').indexOf(h) + 1);
  for (const h of ['Spouse Discount', 'Member Billing', 'Member Price']) gas.sheet('Gyms').deleteColumn(headers(gas, 'Gyms').indexOf(h) + 1);
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  const p2 = headers(gas, 'Participants');
  assert.deepEqual(p2.slice(p2.indexOf('Paid'), p2.indexOf('Paid') + 3), ['Paid', 'Price', 'Spouse']);
  const g2 = headers(gas, 'Gyms');
  assert.deepEqual(g2.slice(g2.indexOf('Remote Price') + 1, g2.indexOf('Remote Price') + 4), ['Member Price', 'Member Billing', 'Spouse Discount']);
  assert.equal(row(gas, 'olda@example.com')['First Name'], 'Olda');
  assert.equal(gas.rows('Gyms').length, 6);
});

test('a new setup charges no gym’s members: blank Member Price, no spouse option, the member sign-up as before', () => {
  const { gas, post } = world();
  const cfg = post({ action: 'config' }).config;
  for (const g of cfg.gyms) assert.deepEqual([g.memberPrice, g.memberBilling, g.spouseDiscount], [0, '', 0], g.id);
  const r = signUp(post, 'Ann'); // a page from before 1.9.0 sends no price: fine where members pay nothing
  assert.equal(r.ok, true, r.error);
  const a = row(gas, 'ann@example.com');
  assert.deepEqual([a.Payment, a.Paid, a.Price, a.Spouse], ['', 'n/a', '', '']);
  assert.equal(r.me.person.paid, null);
  assert.equal(r.me.person.price, 0);
});

test('gym-set: Iron View’s $99 in Zen Planner and 50% for spouses, checked and logged; the app sees them at once', () => {
  const { gas, post } = world();
  ironViewPricing(post);
  const iv = post({ action: 'config' }).config.gyms[0];
  assert.deepEqual([iv.memberPrice, iv.memberBilling, iv.spouseDiscount], [99, 'Zen Planner', 50]);
  const gymRow = gas.rows('Gyms').find((r) => r.Gym === 'ironview');
  assert.deepEqual([Number(gymRow['Member Price']), gymRow['Member Billing'], gymRow['Spouse Discount']], [99, 'Zen Planner', '50%']);
  assert.equal(post({ action: 'config' }).config.gyms[1].memberPrice, 0, 'never another gym’s');
  const log = gas.rows('Log').filter((l) => l.What === 'Gyms tab').map((l) => l.Detail);
  assert.deepEqual(log, ['Iron View · Member Billing: (blank) → Zen Planner', 'Iron View · Member Price: (blank) → 99', 'Iron View · Spouse Discount: (blank) → 50%']);

  const bad = (gym, column, value) => post({ action: 'adminGymSet', key: ADMIN, gym, column, value });
  assert.equal(bad('ironview', 'Price', '99').code, 'column');
  assert.equal(bad('ironview', 'Gym', 'okc').code, 'column', 'the row’s own id can’t change');
  assert.equal(bad('ironview', 'Member Price', 'ninety-nine').code, 'value');
  assert.equal(bad('ironview', 'Spouse Discount', '100%').code, 'value');
  assert.equal(bad('ironview', 'Time Zone', 'America/Austin').code, 'value');
  assert.equal(bad('austin', 'Member Price', '99').code, 'gym');
  assert.equal(post({ action: 'adminGymSet', key: 'wrong-key-123456', gym: 'ironview', column: 'Member Price', value: '1' }).code, 'forbidden');
  assert.equal(post({ action: 'config' }).config.gyms[0].memberPrice, 99, 'nothing changed by the refusals');

  // Case doesn't matter, a blank clears, and coach emails never come back in the answer or the Log.
  const cleared = bad('IRONVIEW', 'member billing', '');
  assert.deepEqual([cleared.ok, cleared.column, cleared.was, cleared.value], [true, 'Member Billing', 'Zen Planner', '']);
  const secret = bad('ironview', 'Coach Emails', 'Riley: riley.coach@example.com');
  assert.equal(secret.ok, true);
  assert.ok(!/riley\.coach/.test(JSON.stringify(secret)) && !/riley\.coach/.test(JSON.stringify(gas.rows('Log'))));
});

test('percent and money: 50%, 50 and 0.5 are all half off; $49.50 shows its cents', () => {
  const { gas } = world();
  const ctx = gas.context;
  assert.deepEqual(['50%', '50', 0.5, '0.5', '', null, '100', '0', 'x'].map((v) => ctx.res27Percent_(v)), [50, 50, 50, 50, 0, 0, 0, 0, 0]);
  assert.deepEqual([99, 49.5, 49.499, 0].map((v) => ctx.res27Money_(v)), ['$99', '$49.50', '$49.50', '$0']);
});

/* ------------------------------------------------------------------ sign-ups ---- */

test('an Iron View member: $99 on the card on file in Zen Planner, Paid left for Kevin; the page must have shown the price', () => {
  const { gas, post } = world({ welcome_email: true });
  ironViewPricing(post);
  // A page from before 1.9.0 never showed a member the price: reload first.
  const old = signUp(post, 'Olivia');
  assert.equal(old.code, 'reload');
  assert.equal(row(gas, 'olivia@example.com'), undefined);
  // A page that showed another price (it changed since): choose again.
  const stale = signUp(post, 'Olivia', { price: 89 });
  assert.equal(stale.code, 'price');
  assert.match(stale.error, /it’s \$99/);

  const r = signUp(post, 'Mia', { price: 99 });
  assert.equal(r.ok, true, r.error);
  const m = row(gas, 'mia@example.com');
  assert.deepEqual([m.Type, m.Payment, m.Paid, m.Price, m.Spouse], ['Member', 'Zen Planner', '', 99, '']);
  assert.deepEqual([r.me.person.price, r.me.person.paid, r.me.person.spouse, r.me.payUrl], [99, false, '', '']);
  const mail = gas.state.mail.find((x) => x.to === 'mia@example.com');
  assert.match(mail.htmlBody, /Your \$99 spot:<\/b> we’ll charge it to the card on file in your Zen Planner account/);
  assert.match(gas.rows('Log').find((l) => l.What === 'Signed up' && l.Who === 'mia@example.com').Detail, /^Member · \$99 \(Zen Planner\) · /);

  // Kevin charges it and marks Paid: the app says so.
  const sheet = gas.sheet('Participants');
  const head = headers(gas, 'Participants');
  sheet.getRange(m._row, head.indexOf('Paid') + 1).setValue('TRUE');
  gas.state.cache.clear();
  assert.equal(post({ action: 'me', token: r.token }).me.person.paid, true);
});

test('the spouse discount: $49.50 with the spouse’s name, member or remote; refused without a name or where there is none', () => {
  const { gas, post } = world({ welcome_email: true });
  ironViewPricing(post);
  assert.equal(signUp(post, 'Noname', { price: 49.5, spouse: true, spouseName: '  ' }).code, 'spouse');
  assert.equal(signUp(post, 'Wrong', { price: 99, spouse: true, spouseName: 'Sam Price' }).code, 'price', 'the page showed $99 but asked for the discount');
  // OKC has no spouse discount: a remote spot there (something to discount) that asks for one chooses again...
  const okcRemote = signUp(post, 'Okie', { gym: 'okc', memberType: 'remote', payment: 'card', price: 49.5, spouse: true, spouseName: 'Sam Price' });
  assert.deepEqual([okcRemote.code, /Koda OKC doesn’t have a spouse or family discount\. Go back and choose the regular price\./.test(okcRemote.error)], ['price', true], 'OKC has no spouse discount');
  // ...but a member there owes nothing, so a spouse choice left in the page from another gym or a
  // remote draft is ignored (review, 12/5/2026: refusing it left the sign-up stuck).
  const okcMember = signUp(post, 'Okie', { gym: 'okc', price: 0, spouse: true, spouseName: 'Sam Price' });
  assert.equal(okcMember.ok, true, okcMember.error);
  const ok = row(gas, 'okie@example.com');
  assert.deepEqual([ok.Payment, ok.Paid, ok.Price, ok.Spouse], ['', 'n/a', '', '']);

  const liz = signUp(post, 'Liz', { price: 49.5, spouse: true, spouseName: 'Kev Price' });
  assert.equal(liz.ok, true, liz.error);
  const l = row(gas, 'liz@example.com');
  assert.deepEqual([l.Payment, l.Paid, l.Price, l.Spouse], ['Zen Planner', '', 49.5, 'Kev Price']);
  assert.deepEqual([liz.me.person.price, liz.me.person.spouse], [49.5, 'Kev Price']);
  assert.match(gas.state.mail.find((x) => x.to === 'liz@example.com').htmlBody, /Your \$49\.50 spot:.*Spouse or family discount with Kev Price\./);

  // A remote couple: the Venmo link and the welcome email ask for $49.50.
  const rem = signUp(post, 'Remy', { memberType: 'remote', payment: 'venmo', price: 49.5, spouse: true, spouseName: 'Rae Price' });
  assert.equal(rem.ok, true, rem.error);
  const rr = row(gas, 'remy@example.com');
  assert.deepEqual([rr.Type, rr.Payment, rr.Paid, rr.Price, rr.Spouse], ['Remote', 'Venmo', '', 49.5, 'Rae Price']);
  assert.match(rem.me.payUrl, /&amount=49\.50&/);
  const mail = gas.state.mail.find((x) => x.to === 'remy@example.com').htmlBody;
  assert.match(mail, /Your \$49\.50 remote spot:/);
  assert.match(mail, /amount=49\.50/);
  // A remote spot without the discount, from a page before 1.9.0 (no price sent): the gym's $99, as before.
  const plain = signUp(post, 'Pat', { memberType: 'remote', payment: 'zelle' });
  assert.equal(plain.ok, true, plain.error);
  assert.deepEqual([row(gas, 'pat@example.com').Price, plain.me.person.price], [99, 99]);

  const sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.membersToCharge, ['Liz Price · Iron View · $49.50 in Zen Planner (spouse discount: Kev Price)']);
  assert.deepEqual(sum.remoteUnpaid, ['Remy Price ($49.50 Venmo, spouse discount: Rae Price)', 'Pat Price ($99 Zelle)']);
});

test('a spouse name is cleaned like any other cell: no formulas, 60 characters at most', () => {
  const { gas, post } = world();
  ironViewPricing(post);
  // (Without a web link in it: since 1.12.0 those are refused, see welcome.test.js.)
  const r = signUp(post, 'Eve', { price: 49.5, spouse: true, spouseName: '=HYPERLINK("x")' + 'y'.repeat(80) });
  assert.equal(r.ok, true, r.error);
  const eve = row(gas, 'eve@example.com');
  const col = headers(gas, 'Participants').indexOf('Spouse') + 1;
  assert.equal(gas.sheet('Participants').getRange(eve._row, col).getFormula(), '', 'stored as text, not a formula');
  assert.ok(String(eve.Spouse).replace(/^'/, '').length <= 60);
});

/* ------------------------------------------------------------------ gym moves ---- */

test('a move before Kevin charges it: what they owe follows the new gym, both ways, and the Log says so; once marked Paid nothing changes', () => {
  const { gas, post } = world();
  ironViewPricing(post);
  const r = signUp(post, 'Max', { price: 49.5, spouse: true, spouseName: 'Mo Price' });
  assert.equal(r.ok, true, r.error);
  const toOkc = post({ action: 'setup', token: r.token, gym: 'okc' });
  assert.equal(toOkc.ok, true, toOkc.error);
  let m = row(gas, 'max@example.com');
  assert.deepEqual([m.Gym, m.Payment, m.Paid, m.Price, m.Spouse], ['OKC', '', 'n/a', '', 'Mo Price'], 'OKC takes nothing from members; the spouse’s name stays on the row');
  assert.deepEqual([toOkc.me.person.paid, toOkc.me.person.payState, toOkc.me.person.spouseApplied], [null, 'none', false]);
  const back = post({ action: 'setup', token: r.token, gym: 'ironview' });
  assert.equal(back.ok, true, back.error);
  m = row(gas, 'max@example.com');
  assert.deepEqual([m.Gym, m.Payment, m.Paid, m.Price, m.Spouse], ['Iron View', 'Zen Planner', '', 49.5, 'Mo Price'], 'back at Iron View the spouse discount applies again (review, 12/5/2026)');
  assert.deepEqual([back.me.person.paid, back.me.person.payState, back.me.person.spouseApplied], [false, 'owed', true]);
  const moves = gas.rows('Log').filter((l) => l.What === 'Changed gym').map((l) => l.Detail);
  assert.deepEqual(moves, ['Iron View → OKC · now owes nothing', 'OKC → Iron View · now owes $49.50 (Zen Planner)']);

  // Kevin's own move (set-gym) says what they owe now; a member with nothing owed and nothing changed says nothing.
  const kev = post({ action: 'adminSetGym', key: ADMIN, email: 'max@example.com', gym: 'okc' });
  assert.deepEqual([kev.ok, kev.owesNow], [true, 'nothing']);
  const again = post({ action: 'adminSetGym', key: ADMIN, email: 'max@example.com', gym: 'tulsa' });
  assert.deepEqual([again.ok, again.owesNow], [true, undefined]);

  // Charged and marked (or comped): the row stays as Kevin left it.
  const paid = signUp(post, 'Paige', { price: 99 });
  const head = headers(gas, 'Participants');
  gas.sheet('Participants').getRange(row(gas, 'paige@example.com')._row, head.indexOf('Paid') + 1).setValue('comp');
  gas.state.cache.clear();
  assert.equal(post({ action: 'setup', token: paid.token, gym: 'okc' }).ok, true);
  const p = row(gas, 'paige@example.com');
  assert.deepEqual([p.Gym, p.Payment, p.Paid, p.Price], ['OKC', 'Zen Planner', 'comp', 99]);
  const pm = post({ action: 'me', token: paid.token }).me.person;
  assert.deepEqual([pm.paid, pm.payState], [true, 'settled'], 'the app shows a comped row as all set, not "Not charged yet"');
});

/* ------------------------------------------------------------------ review fixes (12/5/2026) ---- */

test('Paid is read one way everywhere: blank, FALSE or no is still owed, TRUE is paid, comp or a date is settled, n/a with no Price is nothing owed', () => {
  const { gas, post } = world();
  const ctx = gas.context;
  const cases = [['', 99], [null, 99], [false, 99], ['FALSE', 99], ['no', 99], ['0', 99], [true, 99], ['TRUE', 99], ['yes', 99], ['paid', 99],
    ['comp', 99], [new Date('2026-12-10T12:00:00Z'), 99], ['12/10 charged', 99], ['n/a', 99], ['n/a', ''], ['N/A', 0]];
  assert.deepEqual(cases.map(([v, p]) => ctx.res27PaidState_(v, p)),
    ['owed', 'owed', 'owed', 'owed', 'owed', 'owed', 'paid', 'paid', 'paid', 'paid', 'settled', 'settled', 'settled', 'settled', 'none', 'none']);

  ironViewPricing(post);
  const head = headers(gas, 'Participants');
  const mark = (email, value) => {
    gas.sheet('Participants').getRange(row(gas, email)._row, head.indexOf('Paid') + 1).setValue(value);
    gas.state.cache.clear();
  };
  const t = {};
  for (const n of ['Ann', 'Bo', 'Cy', 'Di', 'Ed']) {
    t[n] = signUp(post, n, { price: 99 });
    assert.equal(t[n].ok, true, t[n].error);
  }
  mark('bo@example.com', false); // an unticked checkbox
  mark('cy@example.com', 'comp');
  mark('di@example.com', new Date('2026-12-10T12:00:00Z'));
  mark('ed@example.com', true);
  assert.equal(signUp(post, 'Ray', { memberType: 'remote', payment: 'zelle', price: 99 }).ok, true);
  mark('ray@example.com', 'comp');
  const sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.membersToCharge, ['Ann Price · Iron View · $99 in Zen Planner', 'Bo Price · Iron View · $99 in Zen Planner'], 'FALSE is still owed; comp, a date and TRUE are not');
  assert.deepEqual(sum.remoteUnpaid, [], 'a comped remote spot isn’t unpaid');
  assert.deepEqual(sum.priceCheck, []);
  const me = (n) => post({ action: 'me', token: t[n].token }).me.person;
  assert.deepEqual(['Ann', 'Bo', 'Cy', 'Di', 'Ed'].map((n) => [me(n).paid, me(n).payState]),
    [[false, 'owed'], [false, 'owed'], [true, 'settled'], [true, 'settled'], [true, 'paid']]);
  // A move re-prices only what's still owed: Bo (FALSE) owes nothing at OKC; Cy (comp) stays as Kevin left it.
  assert.equal(post({ action: 'setup', token: t.Bo.token, gym: 'okc' }).ok, true);
  assert.equal(post({ action: 'setup', token: t.Cy.token, gym: 'okc' }).ok, true);
  const bo = row(gas, 'bo@example.com');
  const cy = row(gas, 'cy@example.com');
  assert.deepEqual([bo.Payment, bo.Paid, bo.Price], ['', 'n/a', '']);
  assert.deepEqual([cy.Payment, cy.Paid, cy.Price], ['Zen Planner', 'comp', 99]);
  // n/a next to a Price is Kevin's mark (settled), not the app's own "nothing owed": a move leaves it.
  mark('ann@example.com', 'n/a');
  assert.equal(post({ action: 'setup', token: t.Ann.token, gym: 'okc' }).ok, true);
  assert.equal(post({ action: 'setup', token: t.Ann.token, gym: 'ironview' }).ok, true);
  const ann = row(gas, 'ann@example.com');
  assert.deepEqual([ann.Gym, ann.Paid, ann.Price], ['Iron View', 'n/a', 99]);
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).membersToCharge, [], 'nobody left to charge');
});

test('set-type: what they owe follows the new type at their gym (an OKC remote who becomes a member owes nothing), unless Paid is marked', () => {
  const { gas, post } = world();
  ironViewPricing(post);
  const okc = signUp(post, 'Oscar', { gym: 'okc', memberType: 'remote', payment: 'card', price: 99 });
  assert.equal(okc.ok, true, okc.error);
  let r = post({ action: 'adminSetType', key: ADMIN, email: 'oscar@example.com', participantType: 'Member' });
  assert.deepEqual([r.ok, r.owesNow], [true, 'nothing']);
  let o = row(gas, 'oscar@example.com');
  assert.deepEqual([o.Type, o.Payment, o.Paid, o.Price], ['Member', '', 'n/a', '']);
  assert.equal(post({ action: 'me', token: okc.token }).me.person.paid, null, 'no Payment card');
  // Back to remote: $99 again, with no way to pay picked yet (the app says we'll email them how).
  r = post({ action: 'adminSetType', key: ADMIN, email: 'oscar@example.com', participantType: 'Remote' });
  assert.deepEqual([r.ok, r.owesNow], [true, '$99']);
  o = row(gas, 'oscar@example.com');
  assert.deepEqual([o.Type, o.Payment, o.Paid, o.Price], ['Remote', '', '', 99]);
  // An Iron View remote spouse who becomes a member: $49.50 in Zen Planner.
  assert.equal(signUp(post, 'Ivy', { memberType: 'remote', payment: 'venmo', price: 49.5, spouse: true, spouseName: 'Ike Price' }).ok, true);
  r = post({ action: 'adminSetType', key: ADMIN, email: 'ivy@example.com', participantType: 'Member' });
  assert.deepEqual([r.ok, r.owesNow], [true, '$49.50 (Zen Planner)']);
  const i = row(gas, 'ivy@example.com');
  assert.deepEqual([i.Type, i.Payment, i.Paid, i.Price, i.Spouse], ['Member', 'Zen Planner', '', 49.5, 'Ike Price']);
  assert.deepEqual(gas.rows('Log').filter((l) => l.What === 'Changed type').map((l) => l.Detail),
    ['Remote → Member · now owes nothing', 'Member → Remote · now owes $99', 'Remote → Member · now owes $49.50 (Zen Planner)']);
  const sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.membersToCharge, ['Ivy Price · Iron View · $49.50 in Zen Planner (spouse discount: Ike Price)']);
  assert.deepEqual(sum.remoteUnpaid, ['Oscar Price ($99, no way to pay picked yet)']);
  assert.deepEqual(sum.priceCheck, []);
  // Marked TRUE before the change: the row's money cells stay as Kevin left them.
  const head = headers(gas, 'Participants');
  gas.sheet('Participants').getRange(row(gas, 'ivy@example.com')._row, head.indexOf('Paid') + 1).setValue(true);
  gas.state.cache.clear();
  r = post({ action: 'adminSetType', key: ADMIN, email: 'ivy@example.com', participantType: 'Remote' });
  assert.deepEqual([r.ok, r.owesNow], [true, undefined]);
  const i2 = row(gas, 'ivy@example.com');
  assert.deepEqual([i2.Type, i2.Payment, String(i2.Paid).toUpperCase(), i2.Price], ['Remote', 'Zen Planner', 'TRUE', 49.5]);
});

test('priceCheck: a Gym typed by hand, or a member from before the price, is listed until set-gym, TRUE or comp settles it', () => {
  const { gas, post } = world();
  // Before Iron View's price: a member owing nothing (Paid n/a), like the 4 live sign-ups on 12/5/2026.
  const early = signUp(post, 'Early', { price: 0 });
  assert.equal(early.ok, true, early.error);
  assert.equal(signUp(post, 'Comp', { price: 0 }).ok, true);
  ironViewPricing(post);
  const hank = signUp(post, 'Hank', { price: 99 });
  assert.equal(hank.ok, true, hank.error);
  assert.equal(signUp(post, 'Okra', { gym: 'okc', price: 0 }).ok, true);
  const head = headers(gas, 'Participants');
  const cell = (email, col, value) => {
    gas.sheet('Participants').getRange(row(gas, email)._row, head.indexOf(col) + 1).setValue(value);
    gas.state.cache.clear();
  };
  cell('hank@example.com', 'Gym', 'OKC'); // typed over on the sheet
  cell('okra@example.com', 'Gym', 'Iron View');
  let sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.priceCheck, [
    'Early Price <early@example.com> · Iron View Member: the row says nothing owed; Iron View gives $99 (Zen Planner)',
    'Comp Price <comp@example.com> · Iron View Member: the row says nothing owed; Iron View gives $99 (Zen Planner)',
    'Hank Price <hank@example.com> · OKC Member: the row says $99 (Zen Planner); OKC gives nothing',
    'Okra Price <okra@example.com> · Iron View Member: the row says nothing owed; Iron View gives $99 (Zen Planner)',
  ]);
  assert.deepEqual(sum.membersToCharge, [], 'nobody is charged off a row that doesn’t match its gym');
  // Hank's app shows no charge for the $99 left on his row at OKC, which takes nothing from members.
  assert.deepEqual(((p) => [p.paid, p.payState, p.price])(post({ action: 'me', token: hank.token }).me.person), [null, 'owed', 99]);
  // set-gym at their own gym puts the row on its terms; comp (or TRUE) settles it.
  let r = post({ action: 'adminSetGym', key: ADMIN, email: 'hank@example.com', gym: 'okc' });
  assert.deepEqual([r.ok, r.owesNow], [true, 'nothing']);
  r = post({ action: 'adminSetGym', key: ADMIN, email: 'early@example.com', gym: 'ironview' });
  assert.deepEqual([r.ok, r.owesNow], [true, '$99 (Zen Planner)']);
  cell('comp@example.com', 'Paid', 'comp');
  sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.priceCheck, ['Okra Price <okra@example.com> · Iron View Member: the row says nothing owed; Iron View gives $99 (Zen Planner)']);
  assert.deepEqual(sum.membersToCharge, ['Early Price · Iron View · $99 in Zen Planner']);
  assert.deepEqual(gas.rows('Log').filter((l) => l.What === 'Re-priced').map((l) => l.Detail), ['OKC (by Kevin) · now owes nothing', 'Iron View (by Kevin) · now owes $99 (Zen Planner)']);
  const h = row(gas, 'hank@example.com');
  assert.deepEqual([h.Gym, h.Payment, h.Paid, h.Price], ['OKC', '', 'n/a', '']);
});

test('a remote spouse paying by card isn’t sent to the gym’s full-price checkout: with no Spouse Card URL (1.11.0, card-link.test.js), the secure link comes by email', () => {
  const { gas, post } = world({ welcome_email: true });
  ironViewPricing(post);
  assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym: 'ironview', column: 'Card URL', value: 'https://pay.example.com/iv' }).ok, true);
  assert.equal(signUp(post, 'Full', { memberType: 'remote', payment: 'card', price: 99 }).ok, true);
  assert.equal(signUp(post, 'Half', { memberType: 'remote', payment: 'card', price: 49.5, spouse: true, spouseName: 'Whole Price' }).ok, true);
  const full = gas.state.mail.find((x) => x.to === 'full@example.com').htmlBody;
  const half = gas.state.mail.find((x) => x.to === 'half@example.com').htmlBody;
  assert.match(full, /pay\.example\.com\/iv/);
  assert.match(full, /Pay \$99 by card/);
  assert.doesNotMatch(half, /pay\.example\.com/);
  assert.match(half, /Your \$49\.50 remote spot:<\/b> pay by card\. We’ll email you a secure link within a day/);
  assert.deepEqual([gas.context.res27CardUrlFor_({ cardUrl: 'u', remotePrice: 99 }, 99), gas.context.res27CardUrlFor_({ cardUrl: 'u', remotePrice: 99 }, 49.5), gas.context.res27CardUrlFor_({ cardUrl: '', remotePrice: 99 }, 99)], ['u', '', '']);
});

test('2nd review: set-gym on their own gym keeps the coach ranking; a Remote row with n/a still owes; a Price typed onto an OKC member shows no charge', () => {
  const { gas, post } = world();
  const head = () => headers(gas, 'Participants');
  const cell = (email, col, value) => {
    gas.sheet('Participants').getRange(row(gas, email)._row, head().indexOf(col) + 1).setValue(value);
    gas.state.cache.clear();
  };
  // A: an Iron View member from before the price ranked Maggie, Riley, Jamie; Jamie then leaves the list.
  assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym: 'ironview', column: 'Coaches', value: 'Kevin, Riley, Jamie, Maggie' }).ok, true);
  const mo = signUp(post, 'Mo', { price: 0, setup: Object.assign({}, SETUP, { coaches: ['Maggie', 'Riley', 'Jamie'] }) });
  assert.equal(mo.ok, true, mo.error);
  cell('mo@example.com', 'Team', 'Thunder');
  cell('mo@example.com', 'Coach', 'Riley');
  assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym: 'ironview', column: 'Coaches', value: 'Kevin, Riley, Maggie' }).ok, true);
  ironViewPricing(post);
  const r = post({ action: 'adminSetGym', key: ADMIN, email: 'mo@example.com', gym: 'ironview' });
  assert.deepEqual([r.ok, r.owesNow, r.coachRankingCleared, r.teamCleared, r.coachCleared], [true, '$99 (Zen Planner)', false, '', '']);
  const m = row(gas, 'mo@example.com');
  assert.deepEqual([m['Coach Ranking'], m.Team, m.Coach, m.Price, m.Paid], ['1. Maggie  2. Riley  3. Jamie', 'Thunder', 'Riley', 99, '']);
  assert.deepEqual(post({ action: 'me', token: mo.token }).me.person.setup.coaches, ['Maggie', 'Riley', 'Jamie']);
  assert.deepEqual(gas.rows('Log').filter((l) => l.What === 'Re-priced' || l.What === 'Changed gym').map((l) => l.What + ': ' + l.Detail),
    ['Re-priced: Iron View (by Kevin) · now owes $99 (Zen Planner)']);
  // B: Remote typed over an OKC member's row (Paid n/a, no Price): still owes OKC's $99.
  const ro = signUp(post, 'Remo', { gym: 'okc', price: 0 });
  assert.equal(ro.ok, true, ro.error);
  cell('remo@example.com', 'Type', 'Remote');
  assert.deepEqual(((p) => [p.paid, p.payState])(post({ action: 'me', token: ro.token }).me.person), [false, 'none']);
  let sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.remoteUnpaid, ['Remo Price ($99, no way to pay picked yet)']);
  // G: Member typed over an OKC remote's row (Price 99, Credit Card): no charge shows, nobody to charge.
  const mona = signUp(post, 'Mona', { gym: 'okc', memberType: 'remote', payment: 'card', price: 99 });
  assert.equal(mona.ok, true, mona.error);
  cell('mona@example.com', 'Type', 'Member');
  assert.deepEqual(((p) => [p.paid, p.payState, p.price])(post({ action: 'me', token: mona.token }).me.person), [null, 'owed', 99]);
  sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.membersToCharge, ['Mo Price · Iron View · $99 in Zen Planner'], 'Mo, not Mona');
  assert.deepEqual(sum.priceCheck.map((x) => x.split(' <')[0]), ['Remo Price', 'Mona Price']);
  // A move in the app puts each on the new gym's terms: Remo owes Tulsa's $99, Mona nothing.
  assert.equal(post({ action: 'setup', token: ro.token, gym: 'tulsa' }).ok, true);
  assert.equal(post({ action: 'setup', token: mona.token, gym: 'tulsa' }).ok, true);
  const re = row(gas, 'remo@example.com');
  const mn = row(gas, 'mona@example.com');
  assert.deepEqual([re.Price, re.Paid, mn.Price, mn.Paid, mn.Payment], [99, '', '', 'n/a', '']);
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).priceCheck, []);
});

test('chargeList: everyone to charge with their email and sign-up date; the same name twice, and a discount whose partner isn’t there at the full price', () => {
  const { gas, post } = world();
  ironViewPricing(post);
  const go = (first, extra) => {
    const r = signUp(post, first, Object.assign({ price: 99 }, extra || {}));
    assert.equal(r.ok, true, r.error);
  };
  const half = (spouseName, extra) => Object.assign({ price: 49.5, spouse: true, spouseName }, extra || {});
  go('Kev');
  go('Liz', half('kev  PRICE'));
  gas.setNow('2026-12-20T23:30:00-07:00');
  go('Lou', half('Kev')); // a first name alone, same last name
  go('Una', half('Nobody Here'));
  go('Vic', half('Una Price')); // she took the discount too
  go('Wes', half('Wes Price')); // himself
  go('Zoë', { email: 'zoe1@example.com' });
  go('Zoe', { email: 'zoe2@example.com' });
  go('Ola', { gym: 'okc', price: 0 });
  go('Pam', half('Ola Price')); // at another gym
  go('Rem', { memberType: 'remote', payment: 'zelle' });
  go('Sue', half('Rem Price')); // a remote partner at the full price is one
  go('Tia', { email: 'tia1@example.com' });
  go('Tia', { email: 'tia2@example.com' });
  go('Gia', { email: 'gia1@example.com' });
  go('Gia', { email: 'gia2@example.com' });
  const set = (email, header, value) => gas.sheet('Participants').getRange(row(gas, email)._row, headers(gas, 'Participants').indexOf(header) + 1).setValue(value);
  set('tia2@example.com', 'Status', 'Removed');
  set('gia2@example.com', 'Type', 'Test');
  set('kev@example.com', 'Paid', true); // paid already: still a partner, not on the list
  gas.state.cache.clear();
  const sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.chargeList[0], { name: 'Liz Price', email: 'liz@example.com', gym: 'Iron View', price: 49.5, billing: 'Zen Planner', spouse: 'kev PRICE', signedUp: '2026-12-05', sameName: false, discountNoPartner: false });
  assert.equal(sum.chargeList.find((x) => x.email === 'una@example.com').signedUp, '2026-12-20', 'Mountain time');
  assert.deepEqual(sum.chargeList.map((x) => x.name), sum.membersToCharge.map((l) => l.split(' · ')[0]), 'the same people, in the same order');
  assert.deepEqual(sum.chargeList.filter((x) => x.sameName).map((x) => x.email), ['zoe1@example.com', 'zoe2@example.com']);
  assert.deepEqual(sum.chargeList.filter((x) => x.discountNoPartner).map((x) => x.name), ['Una Price', 'Vic Price', 'Wes Price', 'Pam Price']);
});
