'use strict';

/**
 * The third shirt style and its sizes (backend 1.17.0). Kevin, 12/15/2026: "add a 3rd apparel option for
 * 'Cropped Muscle Tank' that people can choose instead of t-shirt and ladies tank as the only 2 options.
 * Tulsa and Native are just offering a T-Shirt". Sizes are the ones each blank he picked is made in.
 *   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
const SETUP = { goal: 'health', track: { workout: true }, coaches: [] };
const SIZES = {
  tee: ['S', 'M', 'L', 'XL', '2XL'], // Comfort Colors 1717: no XS. (2XL is the top size at every gym: Kevin 12/27/2026.)
  tank: ['XS', 'S', 'M', 'L', 'XL', '2XL'], // Next Level 1533
  crop: ['S', 'M', 'L', 'XL', '2XL'], // American Apparel 307GD
  teeOnly: ['XS', 'S', 'M', 'L', 'XL', '2XL'], // a T-Shirts-only gym's own shirt
};

/** Tulsa and Native do T-Shirts only, as on the live sheet. */
function world(settings) {
  const gas = createGas();
  gas.setNow('2026-12-15T10:00:00-07:00');
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  for (const gym of ['tulsa', 'native']) assert.equal(post({ action: 'adminGymSet', key: ADMIN, gym, column: 'T-Shirt Only', value: 'TRUE' }).ok, true);
  return { gas, post };
}

function signUp(post, first, gym, shirt, size) {
  return post({ action: 'register', gym, memberType: 'member', first, last: 'Style', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1', shirt, size, setup: SETUP });
}

function joined(post, first, gym, shirt, size) {
  const r = signUp(post, first, gym, shirt, size);
  assert.equal(r.ok, true, r.error);
  return r;
}

const row = (gas, email) => gas.rows('Participants').find((r) => r.Email === email);
const worn = (gas, email) => [row(gas, email).Gym, row(gas, email).Shirt, row(gas, email).Size];
const summary = (post) => post({ action: 'adminSummary', key: ADMIN });

test('the Cropped Muscle Tank signs up and changes like the others: its name on the sheet, in the app, the summary, the Log and the new sign-up alert', () => {
  const { gas, post } = world({ welcome_email: true, notify_email: 'desk@example.com' });
  const cara = joined(post, 'Cara', 'ironview', 'crop', 'M');
  assert.deepEqual(worn(gas, 'cara@example.com'), ['Iron View', 'Cropped Muscle Tank', 'M']);
  assert.deepEqual([cara.me.person.shirt, cara.me.person.size], ['crop', 'M']);
  assert.match(JSON.stringify(gas.state.mail.filter((m) => m.to === 'desk@example.com')), /Cropped Muscle Tank M/);
  assert.equal(summary(post).shirts['Cropped Muscle Tank M'], 1);
  // To the T-Shirt, and back to a bigger one.
  assert.equal(post({ action: 'setup', token: cara.token, shirt: 'tee', size: 'L' }).me.person.shirt, 'tee');
  assert.deepEqual(worn(gas, 'cara@example.com'), ['Iron View', 'T-Shirt', 'L']);
  assert.equal(post({ action: 'setup', token: cara.token, shirt: 'crop', size: '2XL' }).me.person.shirt, 'crop');
  assert.deepEqual(gas.rows('Log').filter((l) => l.What === 'Changed shirt').map((l) => l.Detail), ['Cropped Muscle Tank M → T-Shirt L', 'T-Shirt L → Cropped Muscle Tank 2XL']);
  assert.equal(signUp(post, 'Nope', 'okc', 'hoodie', 'M').error, 'Choose a T-Shirt, a Ladies Tank or a Cropped Muscle Tank.');
});

test('each style only in the sizes its blank is made in, and a T-Shirts-only gym in its own: at sign-up and on the Profile', () => {
  const { gas, post } = world();
  assert.deepEqual(post({ action: 'config' }).config.sizes, SIZES);
  const all = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', ''];
  const taken = (gym, shirt) => all.filter((size, i) => {
    const r = signUp(post, gym + shirt + i, gym, shirt, size);
    if (!r.ok) assert.equal(r.code, 'size', r.error);
    return r.ok;
  });
  for (const gym of ['ironview', 'okc', 'downtown', 'norman']) {
    for (const shirt of ['tee', 'tank', 'crop']) assert.deepEqual(taken(gym, shirt), SIZES[shirt], gym + ' ' + shirt);
  }
  for (const gym of ['tulsa', 'native']) assert.deepEqual(taken(gym, 'tee'), SIZES.teeOnly, gym);
  assert.equal(signUp(post, 'Xena', 'ironview', 'tee', 'XS').error, 'Choose your T-Shirt size: S, M, L, XL, 2XL.');
  const cara = joined(post, 'Cara', 'ironview', 'tank', 'XS');
  const change = (shirt, size) => post({ action: 'setup', token: cara.token, shirt, size });
  assert.deepEqual([change('crop', 'XS').code, change('crop', '3XL').code, change('tee', 'XS').code, change('tank', '').code], ['size', 'size', 'size', 'size']);
  assert.deepEqual(worn(gas, 'cara@example.com'), ['Iron View', 'Ladies Tank', 'XS'], 'nothing changed');
  assert.equal(change('tee', '3XL').code, 'size');
  assert.equal(change('tee', '2XL').ok, true);
});

test('a size from the gym before that the new gym’s shirt isn’t made in never blocks another change; the summary lists it until it’s changed', () => {
  const { gas, post } = world();
  const tia = joined(post, 'Tia', 'tulsa', 'tee', 'XS');
  assert.equal(post({ action: 'setup', token: tia.token, gym: 'ironview' }).ok, true);
  assert.deepEqual(worn(gas, 'tia@example.com'), ['Iron View', 'T-Shirt', 'XS']);
  assert.deepEqual(summary(post).shirtCheck, ['Tia Style <tia@example.com> · Iron View: T-Shirt XS']);
  // Her goal, from today's page and from one that sends the shirt along with everything.
  assert.equal(post({ action: 'setup', token: tia.token, setup: Object.assign({}, SETUP, { goal: 'fatloss' }) }).ok, true);
  assert.equal(post({ action: 'setup', token: tia.token, setup: Object.assign({}, SETUP, { goal: 'muscle' }), shirt: 'tee', size: 'XS' }).ok, true);
  assert.equal(post({ action: 'setup', token: tia.token, shirt: 'tee', size: 'S' }).ok, true);
  assert.deepEqual([worn(gas, 'tia@example.com'), summary(post).shirtCheck], [['Iron View', 'T-Shirt', 'S'], []]);
});

test('a row in a size that isn’t offered any more (a 4XL from before 12/27/2026) breaks nothing: the app shows it, anything else can change, and the summary lists it until it’s changed', () => {
  const { gas, post } = world();
  const ben = joined(post, 'Ben', 'ironview', 'tee', 'XL');
  const tom = joined(post, 'Tom', 'tulsa', 'tee', 'XL');
  const sheet = gas.sheet('Participants');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const big = (email, size) => sheet.getRange(row(gas, email)._row, head.indexOf('Size') + 1).setValue(size);
  big('ben@example.com', '4XL');
  big('tom@example.com', '3XL');
  for (const [who, size, email] of [[ben, '4XL', 'ben@example.com'], [tom, '3XL', 'tom@example.com']]) {
    assert.deepEqual([post({ action: 'me', token: who.token }).me.person.size, post({ action: 'login', email, password: 'secret1' }).me.person.size], [size, size]);
    assert.equal(post({ action: 'setup', token: who.token, setup: Object.assign({}, SETUP, { goal: 'muscle' }) }).ok, true);
    assert.equal(post({ action: 'setup', token: who.token, setup: SETUP, shirt: 'tee', size }).ok, true, 'a page that sends the shirt along with everything');
  }
  assert.deepEqual(summary(post).shirtCheck, ['Ben Style <ben@example.com> · Iron View: T-Shirt 4XL', 'Tom Style <tom@example.com> · Tulsa: T-Shirt 3XL']);
  assert.deepEqual([summary(post).shirts['T-Shirt 4XL'], summary(post).shirts['Tulsa T-Shirt 3XL']], [1, 1]);
  assert.equal(post({ action: 'setup', token: ben.token, gym: 'okc' }).ok, true, 'a gym change goes through too');
  assert.equal(post({ action: 'setup', token: ben.token, shirt: 'tee', size: '2XL' }).ok, true);
  assert.deepEqual(summary(post).shirtCheck, ['Tom Style <tom@example.com> · Tulsa: T-Shirt 3XL']);
});

test('where a gym does T-Shirts only, the Cropped Muscle Tank is turned down like the Ladies Tank: sign-up, Profile, a move there and set-gym', () => {
  const { gas, post } = world();
  const turned = signUp(post, 'Nia', 'native', 'crop', 'S');
  assert.deepEqual([turned.code, turned.error, !!row(gas, 'nia@example.com')], ['shirt', 'Koda Native is doing T-Shirts only. Please go back and choose a T-Shirt size.', false]);
  const nia = joined(post, 'Nia', 'native', 'tee', 'S');
  assert.equal(post({ action: 'setup', token: nia.token, shirt: 'crop', size: 'S' }).code, 'shirt');
  assert.equal(post({ action: 'setup', token: nia.token, shirt: 'tee', size: '4XL' }).code, 'size', 'not one of their shirt’s sizes');
  const cara = joined(post, 'Cara', 'okc', 'crop', 'S');
  const stuck = post({ action: 'setup', token: cara.token, gym: 'native' });
  assert.deepEqual([stuck.code, stuck.error], ['shirt', 'Koda Native is doing T-Shirts only. Choose a T-Shirt size first, then change your gym.']);
  assert.equal(post({ action: 'setup', token: cara.token, gym: 'native', shirt: 'tee', size: 'XS' }).ok, true);
  assert.deepEqual(worn(gas, 'cara@example.com'), ['Native', 'T-Shirt', 'XS']);
  joined(post, 'Dee', 'downtown', 'crop', 'L');
  assert.equal(post({ action: 'adminSetGym', key: ADMIN, email: 'dee@example.com', gym: 'tulsa' }).tankAtTeeOnly, true);
  assert.deepEqual(summary(post).shirtCheck, ['Dee Style <dee@example.com> · Tulsa: Cropped Muscle Tank L']);
});

test('the summary counts a T-Shirts-only gym’s own shirt apart from the T-Shirt the others order', () => {
  const { post } = world();
  joined(post, 'Ida', 'ironview', 'tee', 'M');
  joined(post, 'Oli', 'okc', 'tee', 'M');
  joined(post, 'Tam', 'tulsa', 'tee', 'M');
  joined(post, 'Nat', 'native', 'tee', 'XS');
  joined(post, 'Dot', 'downtown', 'crop', 'M');
  const s = summary(post);
  assert.deepEqual([s.shirts, s.shirtCheck], [{ 'T-Shirt M': 2, 'Tulsa T-Shirt M': 1, 'Native T-Shirt XS': 1, 'Cropped Muscle Tank M': 1 }, []]);
});
