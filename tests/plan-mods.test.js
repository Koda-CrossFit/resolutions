'use strict';

/**
 * The Recommended Plan with a person's own changes. Kevin, 12/27/2026: 'add an option for "specific
 * modifications to resolutions recommended plan" with a short answer box'. Its id is modified; the words
 * are kept where Other's are (planOther, the Plan Details column).   node --test "tests/*.test.js"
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
const LABEL = 'Recommended Plan with specific modifications';
const MINE = 'Greek yogurt and one coffee creamer a day';

function world(now) {
  const gas = createGas();
  gas.setNow(now || '2026-12-28T10:00:00-07:00');
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: { welcome_email: false } });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post };
}
const plan = (id, planOther) => ({ goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: id, planOther, sleepHours: 7, coaches: [] });
const join = (post, first, setup) => post({
  action: 'register', gym: 'okc', memberType: 'member', first, last: 'Modder', email: first.toLowerCase() + '@example.com', phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'M', setup,
});
const joined = (post, first, setup) => { const r = join(post, first, setup); assert.equal(r.ok, true, r.error); return r; };
const row = (gas, first) => gas.rows('Participants').find((r) => r['First Name'] === first);
const cells = (gas, first) => [row(gas, first)['Nutrition Plan'], row(gas, first)['Plan Details']];
const nutrition = (me) => me.checklists['2027-01-12'].find((i) => i.id === 'nutrition');

test('signing up with it keeps the words in Plan Details, on one line, and sends them back to the person', () => {
  const { gas, post } = world();
  const r = joined(post, 'Mo', plan('modified', '  Greek yogurt\nand one  coffee creamer a day '));
  assert.deepEqual(cells(gas, 'Mo'), [LABEL, MINE]);
  assert.equal(r.me.person.setup.plan, 'modified');
  assert.equal(r.me.person.setup.planOther, MINE);
  const sum = post({ action: 'adminSummary', key: ADMIN });
  assert.equal(sum.plans[LABEL], 1);
});

test('the words are needed: 3 to 300 characters, never cut short without saying so', () => {
  const { gas, post } = world();
  for (const words of [undefined, '', '   ', 'ab']) {
    const r = join(post, 'Mo', plan('modified', words));
    assert.equal(r.ok, false);
    assert.match(r.error, /Tell us your modifications/);
  }
  const long = join(post, 'Mo', plan('modified', 'x'.repeat(301)));
  assert.equal(long.ok, false);
  assert.match(long.error, /300 characters or fewer/);
  assert.equal(row(gas, 'Mo'), undefined);
  joined(post, 'Max', plan('modified', 'x'.repeat(300)));
  assert.equal(cells(gas, 'Max')[1].length, 300);
  joined(post, 'Min', plan('modified', 'egg'));
  // Words that look like a formula stay words.
  joined(post, 'Eve', plan('modified', '=1+1 egg'));
  assert.match(String(cells(gas, 'Eve')[1]), /^'?=1\+1 egg$/);
});

test('it scores and lists exactly as the Recommended plan does, with their own words under the habit', () => {
  const { post } = world('2027-01-12T19:00:00-07:00');
  const mo = joined(post, 'Mo', plan('modified', MINE)), rec = joined(post, 'Rec', plan('recommended'));
  const units = (me) => me.checklists['2027-01-12'].map((i) => [i.id, i.label, i.kind, i.units]);
  assert.deepEqual(units(mo.me), units(rec.me));
  assert.equal(nutrition(mo.me).units.length, 4);
  assert.equal(nutrition(mo.me).sub, 'Recommended Plan. Your modifications: ' + MINE);
  assert.equal(nutrition(rec.me).sub, 'Resolutions Recommended Plan');
  const answers = { video: 1, workout: 1, sleep: 0 };
  nutrition(mo.me).units.slice(0, 3).forEach((u) => { answers[u[0]] = 1; });
  const save = (who) => { const r = post({ action: 'save', token: who.token, date: '2027-01-12', answers }); assert.equal(r.ok, true, r.error); return r.entry; };
  assert.deepEqual(save(mo), save(rec));
});

test('the Profile: to it, its text edited, away from it and off nutrition', () => {
  const { gas, post } = world();
  const mo = joined(post, 'Mo', plan('recommended'));
  const save = (s) => post({ action: 'setup', token: mo.token, setup: s });
  assert.deepEqual(cells(gas, 'Mo'), ['Resolutions Recommended Plan', '']);
  assert.equal(save(plan('modified')).ok, false);
  assert.equal(save(plan('modified', MINE)).ok, true);
  assert.deepEqual(cells(gas, 'Mo'), [LABEL, MINE]);
  assert.equal(save(plan('modified', 'No dairy')).me.person.setup.planOther, 'No dairy');
  assert.equal(save(plan('modified', '')).ok, false);
  assert.deepEqual(cells(gas, 'Mo'), [LABEL, 'No dairy']);
  assert.equal(save(plan('macros')).me.person.setup.planOther, '');
  assert.equal(cells(gas, 'Mo')[0], 'Macros');
  assert.equal(save(plan('other', 'Keto')).ok, true);
  // Other's words are never taken for modifications.
  assert.equal(save(plan('modified')).ok, false);
  assert.deepEqual(cells(gas, 'Mo'), ['Other: Keto', 'Keto']);
});

test('a page from before it (it sends the plan back with no words) can still save something else', () => {
  const { gas, post } = world();
  const mo = joined(post, 'Mo', plan('modified', MINE));
  const s = plan('modified');
  delete s.planOther;
  s.sleepHours = 8;
  const r = post({ action: 'setup', token: mo.token, setup: s });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.me.person.setup.sleepHours, 8);
  assert.deepEqual(cells(gas, 'Mo'), [LABEL, MINE]);
});

test('a blank day keeps the words it had when they change them later', () => {
  const { gas, post } = world('2027-01-12T19:00:00-07:00');
  const mo = joined(post, 'Mo', plan('modified', MINE));
  gas.setNow('2027-01-13T19:00:00-07:00');
  const r = post({ action: 'setup', token: mo.token, setup: plan('modified', 'No dairy') });
  assert.equal(r.ok, true, r.error);
  const stored = JSON.parse(gas.rows('App Data').find((x) => String(x.Setup || '').indexOf(MINE) >= 0).Setup);
  assert.equal(stored.was[0].planOther, MINE);
  assert.equal(stored.planOther, 'No dairy');
});

test('the page and the server have the same plans, names and lengths', () => {
  const { gas } = world();
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets', 'content.js'), 'utf8'), box);
  const plans = Object.values(box.window)[0].plans;
  assert.equal(plans.map((p) => p.id).slice(0, 3).join(), 'recommended,modified,macros');
  assert.equal(JSON.stringify(plans.map((p) => [p.id, p.label]).sort()), JSON.stringify(Object.entries(gas.context.RES27_PLANS).sort()));
  const app = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8');
  assert.ok(app.includes('MODS_MIN = ' + gas.context.RES27_MODS_MIN + ', MODS_MAX = ' + gas.context.RES27_MODS_MAX + ';'));
});
