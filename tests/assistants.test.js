'use strict';

/**
 * Head coaches and their assistants (backend 1.16.0). Kevin, 12/15/2026: "update the sign up to list the
 * head coach and the assistants underneath". Assistant Coaches on the Gyms tab goes to the app by head
 * coach; people still rank the head coaches.   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const COLUMN = 'Assistant Coaches';

function world() {
  const gas = createGas();
  gas.setNow('2026-12-15T10:00:00-07:00'); // before Day 1 (Jan 11, 2027)
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, settings: { welcome_email: false } });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post };
}
const gymSet = (post, value, column, gym) => post({ action: 'adminGymSet', key: ADMIN, gym: gym || 'ironview', column: column || COLUMN, value });
const pub = (post, gym) => post({ action: 'config' }).config.gyms.find((g) => g.id === (gym || 'ironview'));
const row = (gas, gym) => gas.rows('Gyms').find((r) => r.Gym === (gym || 'ironview'));
/** Types the cell by hand on the sheet (no checks), as Kevin would. */
function typed(gas, value) {
  const sheet = gas.sheet('Gyms');
  const values = sheet.getDataRange().getValues();
  sheet.getRange(values.findIndex((r) => r[0] === 'ironview') + 1, values[0].indexOf(COLUMN) + 1).setValue(value);
  gas.state.cache.clear();
}

test('no Assistant Coaches: none in the app, at any gym', () => {
  const { gas, post } = world();
  assert.equal(row(gas)[COLUMN], '');
  for (const g of post({ action: 'config' }).config.gyms) assert.deepEqual(g.assistants, {}, g.id);
});

test('gym-set takes one line a head coach, or Kevin’s list with a line a name, and stores them neatly in Coaches order', () => {
  const { gas, post } = world();
  const want = { Kevin: ['Avery B'], Riley: ['Blake C', 'Casey D'], Maggie: ['Drew E', 'Emery F'] };
  const cell = 'Kevin: Avery B\nRiley: Blake C, Casey D\nMaggie: Drew E, Emery F';
  for (const value of [
    cell,
    'Team Kevin\nAvery B\n\nTeam Maggie\nDrew E\nEmery F\n\nTeam Riley\nBlake C\nCasey D',
    'maggie = Drew E, Emery F; RILEY: Blake C, Casey D, Blake C,; team kevin: Avery B',
    'Kevin: Avery B, Riley: Blake C, Casey D, Maggie: Drew E, Emery F',
    cell.replace(/\n/g, '\r\n'), // a list saved on Windows
  ]) {
    const r = gymSet(post, value);
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(r.now.assistants, want, value);
    assert.equal(row(gas)[COLUMN], cell, value);
    assert.deepEqual(pub(post).assistants, want, value);
  }
  assert.deepEqual(pub(post).coaches, ['Kevin', 'Riley', 'Jamie', 'Maggie'], 'the head coaches people rank are the same');
  assert.deepEqual(pub(post, 'tulsa').assistants, {}, 'only that gym');
  assert.equal(gymSet(post, '').ok, true);
  assert.deepEqual([row(gas)[COLUMN], pub(post).assistants], ['', {}]);
});

test('gym-set turns down a head coach who isn’t in Coaches, names with no head coach, and a gym with no Coaches', () => {
  const { gas, post } = world();
  assert.equal(gymSet(post, 'Riley: Blake C').ok, true);
  for (const [value, who] of [['Kev: Avery B', 'Kev'], ['Riley: Blake C\nTeam Nobody\nAvery B', 'Team Nobody'], ['Avery B\nRiley: Blake C', 'Avery B']]) {
    const r = gymSet(post, value);
    assert.deepEqual([r.ok, r.code], [false, 'value'], value);
    assert.ok(r.error.includes('Not a head coach at Iron View (Coaches: Kevin, Riley, Jamie, Maggie): ' + who + '. Nothing was changed.'), r.error);
  }
  assert.equal(gymSet(post, 'Riley:').code, 'value', 'a head coach with nobody under them');
  assert.match(gymSet(post, 'Riley: Blake C', COLUMN, 'okc').error, /OKC has no head coaches yet: set Coaches first\. Nothing was changed\.$/);
  assert.equal(row(gas)[COLUMN], 'Riley: Blake C', 'left as it was');
});

test('typed by hand with a mistake: that team is left out, and the coaches people rank never change', () => {
  const { gas, post } = world();
  typed(gas, 'Kev: Avery B, Drew E\nRiley:  Blake C ,, Casey D\n\n: Emery F\nJamie');
  assert.deepEqual(pub(post).assistants, { Riley: ['Blake C', 'Casey D', 'Emery F'] });
  assert.deepEqual(pub(post).coaches, ['Kevin', 'Riley', 'Jamie', 'Maggie']);
  const r = post({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Pat', last: 'Picks', email: 'pat@example.com', phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { workout: true }, coaches: ['Blake C', 'Riley', 'Kevin'] } });
  assert.equal(r.ok, true, r.error);
  assert.equal(gas.rows('Participants')[0]['Coach Ranking'], '1. Riley  2. Kevin', 'an assistant can’t be ranked');
});

test('changing Coaches warns when a head coach with assistants is gone from it', () => {
  const { post } = world();
  gymSet(post, 'Riley: Blake C\nMaggie: Drew E');
  assert.match(gymSet(post, 'Kevin, Jamie, Maggie', 'Coaches').warning, /^Iron View’s Assistant Coaches still has Riley, who isn’t in Coaches now, so those assistants don’t show\. Change that cell too\.$/);
  assert.deepEqual(pub(post).assistants, { Maggie: ['Drew E'] });
  assert.equal(gymSet(post, 'Maggie, Riley', 'Coaches').warning, undefined);
});

test('setup puts the new column after Coaches on the live sheet and changes nothing else; before it, gym-set says what’s missing', () => {
  const { gas, post } = world();
  const sheet = gas.sheet('Gyms');
  const heads = () => sheet.getDataRange().getValues()[0].map(String);
  sheet.deleteColumn(heads().indexOf(COLUMN) + 1);
  gas.state.cache.clear();
  const old = heads();
  const before = gas.rows('Gyms');
  assert.deepEqual([old.indexOf(COLUMN), old[old.indexOf('Coaches') + 1]], [-1, 'Coach Emails']);
  assert.deepEqual([pub(post).coaches.length, pub(post).assistants], [4, {}]);
  assert.equal(gymSet(post, 'Riley: Blake C').code, 'not_ready');
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  const at = old.indexOf('Coaches') + 1;
  assert.deepEqual(heads(), old.slice(0, at).concat([COLUMN], old.slice(at)));
  assert.deepEqual(gas.rows('Gyms').map((r) => Object.assign({}, r, { [COLUMN]: undefined })), before.map((r) => Object.assign({}, r, { [COLUMN]: undefined })));
  assert.equal(gymSet(post, 'Riley: Blake C').ok, true);
  assert.deepEqual(pub(post).assistants, { Riley: ['Blake C'] });
});
