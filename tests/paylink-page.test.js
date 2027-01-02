'use strict';

/**
 * Spouse and late pay links on the page (1.15.0). Kevin, 1/2/2027: Norman's owner made PushPress pages
 * for the spouse price and for late sign-ups. The page's
 * own price and link choice (priceFor and payLinkFor in assets/app.js) against the server's
 * (res27PriceFor_ and res27PayLinkFor_), with the gym as config sends it, before and after its late day.
 * The server picks early or late; the page only ever has today's two links.
 *   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const ROOT = path.join(__dirname, '..');
const DAYS = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'days-2027.json'), 'utf8'));
const FULL = 'https://dev-norman.pushpress.com/landing/resolutions-2027';
const SPOUSE = 'https://dev-norman.pushpress.com/landing/resolutions-2027-spouse';
const LATE = 'https://dev-norman.pushpress.com/landing/resolutions-2027-late';
const LATE_SPOUSE = 'https://dev-norman.pushpress.com/landing/resolutions-2027-late-spouse';
// Norman is on Central time: its January 11 starts while it's still January 10 in Mountain time.
const BEFORE = '2027-01-10T23:59:30-06:00';
const AFTER = '2027-01-11T00:00:15-06:00';

const SRC = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

/** A function of assets/app.js by name: from its first line to the "  }" that closes it, or its one line. */
function source(name) {
  const fn = new RegExp('\\n  (function ' + name + '\\([^\\n]*\\) \\{(?:[^\\n]*\\}\\n|\\n[\\s\\S]*?\\n  \\}\\n))').exec(SRC);
  assert.ok(fn, 'assets/app.js has ' + name);
  return fn[1];
}

const page = vm.runInNewContext('(function () {\n' + ['httpsOnly', 'priceFor', 'payLinkFor'].map(source).join('') +
  'return { httpsOnly: httpsOnly, priceFor: priceFor, payLinkFor: payLinkFor };\n})()');

/** Norman with these Gyms cells: the gym as config has it then, and the server's own price and link for a type and an amount. */
function norman(at, cells) {
  const gas = createGas();
  gas.setNow(at);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: { welcome_email: false, contact_email: 'hello@example.com' } });
  assert.equal(setup.ok, true, setup.error);
  Object.keys(cells).forEach((column) => {
    const r = post({ action: 'adminGymSet', key: ADMIN, gym: 'norman', column, value: cells[column] });
    assert.equal(r.ok, true, column + ': ' + r.error);
  });
  const ask = (fn) => gas.run((ctx) => fn(ctx, ctx.res27Gyms_().list.filter((g) => g.id === 'norman')[0]));
  return {
    gym: post({ action: 'config' }).config.gyms.find((g) => g.id === 'norman'),
    price: (type, spouse) => ask((ctx, g) => ctx.res27PriceFor_(g, type, spouse)),
    link: (type, due) => ask((ctx, g) => ctx.res27PayLinkFor_(g, type, due)),
  };
}

const PRICED = { 'Pay Link': FULL, 'Member Price': '99', 'Spouse Discount': '50' };
const WHOLE = Object.assign({}, PRICED, { 'Spouse Pay Link': SPOUSE, 'Late Pay Link': LATE, 'Late Pay From': '2027-01-11' });
const WORLDS = [
  // name, when, cells, the link for: $99, $49.50, a typed $75
  ['as Norman is set up, before its late day', BEFORE, WHOLE, FULL, SPOUSE, ''],
  ['as Norman is set up, from its late day: no late spouse page, so the gym sends the link', AFTER, WHOLE, LATE, '', ''],
  ['with a Late Spouse Pay Link, before', BEFORE, Object.assign({}, WHOLE, { 'Late Spouse Pay Link': LATE_SPOUSE }), FULL, SPOUSE, ''],
  ['with a Late Spouse Pay Link, after', AFTER, Object.assign({}, WHOLE, { 'Late Spouse Pay Link': LATE_SPOUSE }), LATE, LATE_SPOUSE, ''],
  ['a spouse discount and no spouse link', BEFORE, PRICED, FULL, '', ''],
  ['a spouse link and no late setup, on any day', AFTER, Object.assign({}, PRICED, { 'Spouse Pay Link': SPOUSE }), FULL, SPOUSE, ''],
  ['no spouse discount: the two prices are the same, and it’s the full link', BEFORE, { 'Pay Link': FULL, 'Member Price': '99', 'Spouse Pay Link': SPOUSE }, FULL, '', ''],
  ['no Pay Link: none of the others are used', AFTER, { 'Member Billing': 'Zen Planner', 'Member Price': '99', 'Spouse Discount': '50', 'Spouse Pay Link': SPOUSE, 'Late Pay Link': LATE, 'Late Pay From': '2027-01-11' }, '', '', ''],
];

test('the page and the server send each person to the same PushPress link: full price, spouse price, a typed price, nothing due; before and after a gym’s late day', () => {
  WORLDS.forEach(([name, at, cells, full, spouse, typed]) => {
    const w = norman(at, cells);
    // (The page checks the links again, and keeps these as they are.)
    assert.deepEqual([page.httpsOnly(w.gym.payLink), page.httpsOnly(w.gym.paySpouseLink)], [w.gym.payLink, w.gym.paySpouseLink], name);
    assert.equal(w.gym.payLink, full, name + ': config’s payLink is today’s full link');
    ['Member', 'Remote'].forEach((type) => {
      [[99, full], [49.5, spouse], [75, typed], [0, ''], ['', '']].forEach(([due, want]) => {
        const label = name + ': ' + type + ' owing ' + JSON.stringify(due);
        assert.equal(w.link(type, due), want, label + ' (server)');
        assert.equal(page.payLinkFor(w.gym, type, due), want, label + ' (page)');
        assert.equal(page.payLinkFor(w.gym, type.toLowerCase(), due), want, label + ' (page, in the sign-up)');
      });
      [false, true].forEach((isSpouse) => assert.equal(page.priceFor(w.gym, type, isSpouse), w.price(type, isSpouse), name + ': ' + type + ' price'));
    });
  });
});

test('different prices for members and remote people: each type’s own full price and spouse price get the links, and the other type’s don’t', () => {
  const w = norman(BEFORE, Object.assign({}, WHOLE, { 'Member Price': '79' }));
  const cases = [['Member', 79, FULL], ['Member', 39.5, SPOUSE], ['Member', 99, ''], ['Member', 49.5, ''], ['Remote', 99, FULL], ['Remote', 49.5, SPOUSE], ['Remote', 79, ''], ['Remote', 39.5, '']];
  cases.forEach(([type, due, want]) => {
    assert.equal(w.link(type, due), want, type + ' ' + due + ' (server)');
    assert.equal(page.payLinkFor(w.gym, type, due), want, type + ' ' + due + ' (page)');
  });
});

test('a config saved before 1.20.0 has no spouse link: the page says the gym will send one, never the full-price link', () => {
  const gym = Object.assign({}, norman(BEFORE, WHOLE).gym);
  delete gym.paySpouseLink;
  assert.equal(page.payLinkFor(gym, 'Member', 99), FULL);
  assert.equal(page.payLinkFor(gym, 'Member', 49.5), '');
});
