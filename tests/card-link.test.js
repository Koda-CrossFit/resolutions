'use strict';

/**
 * Card checkout for remote people, spouses included (backend 1.11.0). Kevin, 12/9/2026: "can you add
 * this zen planner link to non members as their credit card payment?" Iron View's checkout is a Zen
 * Planner event with both prices on its page ($99, and $49.50 for a spouse), so the same link goes in
 * Card URL and the new Spouse Card URL, and people are told which price to choose. Every link here is
 * made up.   node --test "tests/*.test.js"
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
const NOW = '2026-12-09T17:00:00-07:00'; // before Day 1 (Jan 11, 2027)
// The shape of the real one: a page with a query and both prices on it.
const EVENT = 'https://dev-ironview.sites.zenplanner.com/event.cfm?eventId=11111111-2222-3333-4444-555555555555';
const OTHER = 'https://pay.example.com/iv-spouse';

function world(settings) {
  const gas = createGas();
  gas.setNow(NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: true }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post };
}

const gymSet = (post, gym, column, value) => post({ action: 'adminGymSet', key: ADMIN, gym, column, value });

/** Iron View as it is live: members $99 in Zen Planner, spouses 50% off. */
function ironView(post, cells) {
  for (const [column, value] of [['Member Billing', 'Zen Planner'], ['Member Price', '99'], ['Spouse Discount', '50%']].concat(cells || [])) {
    const r = gymSet(post, 'ironview', column, value);
    assert.equal(r.ok, true, column + ': ' + r.error);
  }
}

function signUp(post, first, extra) {
  const r = post(Object.assign({
    action: 'register', gym: 'ironview', memberType: 'remote', payment: 'card', first, last: 'Card', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1',
    shirt: 'tee', size: 'M', setup: SETUP, price: 99,
  }, extra || {}));
  assert.equal(r.ok, true, first + ': ' + r.error);
  return r;
}
const SPOUSE = { price: 49.5, spouse: true, spouseName: 'Whole Price' };

const mailTo = (gas, email) => gas.state.mail.filter((m) => m.to === email).pop().htmlBody;
const publicGym = (post, id) => post({ action: 'config' }).config.gyms.find((g) => g.id === id);
const gymRow = (gas, id) => gas.rows('Gyms').find((r) => r.Gym === id);

function headers(gas, tab) {
  const sheet = gas.sheet(tab);
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
}

/** The payment box of a welcome email: its words, and where its button goes. */
function payBox(html) {
  const box = /<div style="background:#F0F2F5[^"]*">([\s\S]*?)<\/div>/.exec(html)[1];
  return { text: box.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), href: (/<a href="([^"]+)"/.exec(box) || [])[1] || '' };
}

test('one checkout page with both prices (Iron View’s Zen Planner event): $99 and $49.50 card payers both get its button, and each is told which price to choose', () => {
  const { gas, post } = world();
  ironView(post, [['Card URL', EVENT], ['Spouse Card URL', EVENT]]);
  const g = publicGym(post, 'ironview');
  assert.deepEqual([g.cardUrl, g.cardSpouseUrl], [EVENT, EVENT]);
  signUp(post, 'Full');
  signUp(post, 'Half', SPOUSE);
  assert.deepEqual(payBox(mailTo(gas, 'full@example.com')), { text: 'Your $99 remote spot: pay by card (choose the $99 price at checkout). Pay $99 by card Already paid? You’re all set: we’ll mark it in the app.', href: EVENT });
  assert.deepEqual(payBox(mailTo(gas, 'half@example.com')), { text: 'Your $49.50 remote spot: pay by card (choose the $49.50 price at checkout). Pay $49.50 by card Already paid? You’re all set: we’ll mark it in the app. Spouse or family discount with Whole Price.', href: EVENT });
  assert.ok(!/secure link/.test(mailTo(gas, 'full@example.com') + mailTo(gas, 'half@example.com')), 'nobody is told to wait for a link');
  assert.deepEqual(gas.rows('Participants').map((r) => [r.Type, r.Payment, r.Price, r.Paid]), [['Remote', 'Credit Card', 99, ''], ['Remote', 'Credit Card', 49.5, '']]);
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).remoteUnpaid, ['Full Card ($99 Credit Card)', 'Half Card ($49.50 Credit Card, spouse discount: Whole Price)']);
  // Venmo and Zelle are still offered next to it, and never mention the checkout.
  signUp(post, 'Vern', { payment: 'venmo' });
  signUp(post, 'Zoe', { payment: 'zelle' });
  assert.ok(!(mailTo(gas, 'vern@example.com') + mailTo(gas, 'zoe@example.com')).includes('zenplanner'), 'card payers only');
  // Members aren't sent there: theirs goes on the card on file, as before.
  signUp(post, 'Mem', { memberType: 'member', payment: '' });
  const member = mailTo(gas, 'mem@example.com');
  assert.match(member, /we’ll charge it to the card on file in your Zen Planner account/);
  assert.ok(!member.includes('sites.zenplanner.com'), 'no checkout link for members');
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).membersToCharge, ['Mem Card · Iron View · $99 in Zen Planner']);
});

test('the gym’s Pay Note goes under the card button in the email, and only there (no card link, Venmo and members don’t get it)', () => {
  const { gas, post } = world();
  const NOTE = 'On that page, scroll down to Sign Up Now and enter your own name and email.';
  ironView(post, [['Pay Note', NOTE]]);
  assert.equal(publicGym(post, 'ironview').payNote, NOTE, 'the whole note fits its 100 characters');
  signUp(post, 'Early');
  ironView(post, [['Card URL', EVENT], ['Spouse Card URL', EVENT]]);
  signUp(post, 'Full');
  signUp(post, 'Vern', { payment: 'venmo' });
  signUp(post, 'Mem', { memberType: 'member', payment: '' });
  assert.equal(payBox(mailTo(gas, 'full@example.com')).text, 'Your $99 remote spot: pay by card (choose the $99 price at checkout). Pay $99 by card ' + NOTE + ' Already paid? You’re all set: we’ll mark it in the app.');
  for (const who of ['early', 'vern', 'mem']) assert.ok(!mailTo(gas, who + '@example.com').includes('Sign Up Now'), who + ' isn’t told about a page they don’t use');
  assert.match(mailTo(gas, 'early@example.com'), /pay by card\. We’ll email you a secure link within a day\. Already paid\? You’re all set: we’ll mark it in the app\./);
});

/* Kevin, 12/27/2026: the sign-up shows Venmo and Zelle before there's an account, so some have paid by the time they're asked. */
test('"Already paid?" in the welcome email for a remote spot, however they pay, at a gym that takes Venmo, Zelle or a card link; not at one that takes none, nor for members', () => {
  const PAID = 'Already paid? You’re all set: we’ll mark it in the app.', WAIT = 'We’ll mark you paid in the app.';
  const { gas, post } = world();
  const said = (who) => { const m = mailTo(gas, who + '@example.com'); return [m.includes(PAID), m.includes(WAIT)]; };
  signUp(post, 'Vern', { payment: 'venmo' });
  signUp(post, 'Zoe', { payment: 'zelle' });
  signUp(post, 'Cardy');
  signUp(post, 'Mem', { memberType: 'member', payment: '' });
  signUp(post, 'Tully', { gym: 'tulsa' });
  assert.deepEqual(['vern', 'zoe', 'cardy', 'mem', 'tully'].map(said), [[true, false], [true, false], [true, false], [false, false], [false, true]]);
});

test('a link of their own for spouses: each goes to theirs, with nothing to choose', () => {
  const { gas, post } = world();
  ironView(post, [['Card URL', EVENT], ['Spouse Card URL', OTHER]]);
  signUp(post, 'Full');
  signUp(post, 'Half', SPOUSE);
  assert.deepEqual(payBox(mailTo(gas, 'full@example.com')), { text: 'Your $99 remote spot: pay by card. Pay $99 by card Already paid? You’re all set: we’ll mark it in the app.', href: EVENT });
  assert.deepEqual(payBox(mailTo(gas, 'half@example.com')), { text: 'Your $49.50 remote spot: pay by card. Pay $49.50 by card Already paid? You’re all set: we’ll mark it in the app. Spouse or family discount with Whole Price.', href: OTHER });
});

test('only one of the two links set: the other person waits for a secure link by email, never sent to the wrong price', () => {
  for (const [column, withLink, without] of [['Card URL', 'full@example.com', 'half@example.com'], ['Spouse Card URL', 'half@example.com', 'full@example.com']]) {
    const { gas, post } = world();
    ironView(post, [[column, EVENT]]);
    signUp(post, 'Full');
    signUp(post, 'Half', SPOUSE);
    assert.equal(payBox(mailTo(gas, withLink)).href, EVENT, column);
    assert.ok(!/choose the/.test(mailTo(gas, withLink)), 'one price there: nothing to choose');
    const other = payBox(mailTo(gas, without));
    assert.equal(other.href, '', column);
    assert.match(other.text, /pay by card\. We’ll email you a secure link within a day\./);
  }
});

test('res27CardUrlFor_ / res27CardPick_: the gym’s two prices only; a price Kevin typed, or no link, is a secure link by email', () => {
  const { gas } = world();
  const gym = { cardUrl: 'a', cardSpouseUrl: 'a', remotePrice: 99, spouseDiscount: 50 };
  const url = (g, price) => gas.context.res27CardUrlFor_(g, price);
  const pick = (g, price) => gas.context.res27CardPick_(g, price);
  assert.deepEqual([url(gym, 99), url(gym, 49.5), url(gym, ''), url(gym, 75), url(gym, '$49.50')], ['a', 'a', 'a', '', 'a']);
  assert.deepEqual([pick(gym, 99), pick(gym, 49.5), pick(gym, ''), pick(gym, 75)], [' (choose the $99 price at checkout)', ' (choose the $49.50 price at checkout)', ' (choose the $99 price at checkout)', '']);
  const two = Object.assign({}, gym, { cardSpouseUrl: 'b' });
  assert.deepEqual([url(two, 99), url(two, 49.5), pick(two, 99), pick(two, 49.5)], ['a', 'b', '', '']);
  // A gym with no spouse discount has one price, so its Spouse Card URL is never used.
  const none = Object.assign({}, two, { spouseDiscount: 0 });
  assert.deepEqual([url(none, 99), url(none, 49.5)], ['a', '']);
  const blank = { cardUrl: '', cardSpouseUrl: '', remotePrice: 99, spouseDiscount: 50 };
  assert.deepEqual([url(blank, 99), url(blank, 49.5), pick(blank, 99), pick(blank, 49.5)], ['', '', '', '']);
});

test('gym-set: Spouse Card URL goes in clean or not at all, and changing one card link while the other still has the old one warns', () => {
  const { gas, post } = world();
  for (const bad of ['http://pay.example.com/iv', 'javascript:alert(1)', "https://pay.example.com/kevin's", 'https://pay.example.com@evil.example/']) {
    const r = gymSet(post, 'ironview', 'Spouse Card URL', bad);
    assert.equal(r.code, 'value', bad);
    assert.match(r.error, /^Spouse Card URL needs a secure checkout link starting https:\/\/\. Nothing was changed\.$/);
  }
  assert.equal(gymRow(gas, 'ironview')['Spouse Card URL'], '');
  const wrapped = gymSet(post, 'ironview', 'Spouse Card URL', 'https://www.google.com/url?q=' + encodeURIComponent(EVENT) + '&sa=D');
  assert.deepEqual([wrapped.ok, wrapped.unwrapped, wrapped.value, wrapped.now.cardSpouseUrl, wrapped.warning], [true, true, EVENT, EVENT, undefined]);
  assert.equal(gymSet(post, 'ironview', 'Card URL', EVENT).warning, undefined, 'the same link in both');
  assert.equal(gymSet(post, 'ironview', 'Card URL', EVENT).warning, undefined, 'typed again');
  // A new page in one of them, or one of them cleared.
  assert.match(gymSet(post, 'ironview', 'Card URL', OTHER).warning, /^Iron View’s Spouse Card URL still has the link that was here\. If that one changed too, set it as well\.$/);
  assert.equal(gymSet(post, 'ironview', 'Spouse Card URL', OTHER).warning, undefined, 'both on the new one');
  assert.match(gymSet(post, 'ironview', 'Spouse Card URL', '').warning, /^Iron View’s Card URL still has the link that was here\./);
  assert.equal(gymSet(post, 'ironview', 'Card URL', '').warning, undefined, 'both cleared');
  // Typed on the sheet as http: not used (and never sent to the page).
  const sheet = gas.sheet('Gyms');
  sheet.getRange(gymRow(gas, 'ironview')._row, headers(gas, 'Gyms').indexOf('Spouse Card URL') + 1).setValue('http://pay.example.com/iv');
  gas.state.cache.clear();
  assert.equal(publicGym(post, 'ironview').cardSpouseUrl, '');
});

test('a gym with a Pay Link keeps both card links off the page: PushPress is the only way to pay there', () => {
  const { post } = world();
  for (const [column, value] of [['Card URL', EVENT], ['Spouse Card URL', EVENT], ['Pay Link', 'https://dev-norman.pushpress.com/landing/res27']]) {
    assert.equal(gymSet(post, 'norman', column, value).ok, true, column);
  }
  const g = publicGym(post, 'norman');
  assert.deepEqual([g.cardUrl, g.cardSpouseUrl, g.payLink], ['', '', 'https://dev-norman.pushpress.com/landing/res27']);
});

test('the live sheet’s step: a Gyms tab from 1.10 works as before until setup puts Spouse Card URL in after Card URL, every other cell as it was', () => {
  const { gas, post } = world();
  ironView(post, [['Card URL', EVENT], ['Notes', 'Kevin’s note']]);
  for (const [gym, column, value] of [['downtown', 'Pay Link', 'https://dev-downtown.pushpress.com/landing/res27'], ['downtown', 'Pay Note', 'PushPress adds sales tax.'], ['downtown', 'Member Price', '99'], ['okc', 'One Team', 'TRUE']]) {
    assert.equal(gymSet(post, gym, column, value).ok, true, column);
  }
  const sheet = gas.sheet('Gyms');
  sheet.deleteColumn(headers(gas, 'Gyms').indexOf('Spouse Card URL') + 1);
  gas.state.cache.clear();
  const old = headers(gas, 'Gyms');
  assert.deepEqual([old.indexOf('Spouse Card URL'), old[old.indexOf('Card URL') + 1]], [-1, 'Pay Link']);
  const before = gas.rows('Gyms');

  // The new backend before setup: $99 by the link, the spouse by email; gym-set says what's missing.
  assert.deepEqual([publicGym(post, 'ironview').cardUrl, publicGym(post, 'ironview').cardSpouseUrl], [EVENT, '']);
  signUp(post, 'Half', SPOUSE);
  assert.match(payBox(mailTo(gas, 'half@example.com')).text, /We’ll email you a secure link within a day/);
  assert.equal(gymSet(post, 'ironview', 'Spouse Card URL', EVENT).code, 'not_ready');

  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  const now = headers(gas, 'Gyms');
  assert.deepEqual(now, old.slice(0, old.indexOf('Card URL') + 1).concat(['Spouse Card URL'], old.slice(old.indexOf('Card URL') + 1)));
  assert.deepEqual(gas.rows('Gyms').map((r) => Object.assign({}, r, { 'Spouse Card URL': undefined })), before.map((r) => Object.assign({}, r, { 'Spouse Card URL': undefined })));
  assert.equal(gymSet(post, 'ironview', 'Spouse Card URL', EVENT).ok, true);
  assert.equal(publicGym(post, 'ironview').cardSpouseUrl, EVENT);
  assert.equal(publicGym(post, 'downtown').payLink, 'https://dev-downtown.pushpress.com/landing/res27');
});
