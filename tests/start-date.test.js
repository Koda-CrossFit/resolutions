'use strict';

/**
 * Day 1 moved to Mon Jan 11, 2027 (Kevin, 12/8/2026). The app works every date out from start_date and
 * the Day number; the Days tab's Date column is only there for people reading the sheet, so setup
 * rewrites it from start_date each time it runs (`live.js setting start_date …` runs setup).
 *   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createGas } = require('../dev/gas-mock.js');

const ADMIN = 'test-admin-key-123';
const DAYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'));
const NOW = '2026-12-08T10:00:00-07:00';

function world(settings) {
  const gas = createGas();
  gas.setNow(NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post, setup };
}

/** Kevin typing a value into the Settings tab. */
function setSetting(gas, key, value) {
  const sheet = gas.sheet('Settings');
  const row = sheet.getDataRange().getValues().findIndex((r) => r[0] === key) + 1;
  assert.ok(row > 0, 'no setting ' + key);
  sheet.getRange(row, 2).setValue(value);
  gas.state.cache.clear();
}

const isDate = (v) => Object.prototype.toString.call(v) === '[object Date]';

/** Day number → the Date cell as an ISO time (the backend runs in its own realm, so no instanceof). */
function dayDates(gas) {
  const values = gas.sheet('Days').getDataRange().getValues();
  const head = values[0].map((h) => String(h).trim());
  const day = head.indexOf('Day');
  const date = head.indexOf('Date');
  const out = {};
  values.slice(1).forEach((r) => {
    out[r[day]] = isDate(r[date]) ? r[date].toISOString() : r[date];
  });
  return out;
}

test('a new sheet dates the Days tab from Jan 11: Day 1 Mon Jan 11, MLK Day is Day 8, Day 42 Sun Feb 21', () => {
  const { gas, post, setup } = world();
  const dates = dayDates(gas);
  assert.equal(dates[1], '2027-01-11T12:00:00.000Z');
  assert.equal(dates[8], '2027-01-18T12:00:00.000Z');
  assert.equal(dates[35], '2027-02-14T12:00:00.000Z');
  assert.equal(dates[42], '2027-02-21T12:00:00.000Z');
  assert.equal(setup.daysDated, 0, 'setup re-dates before it seeds, so a new sheet reports 0');
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).daysDated, 0, 'setup right after seeding finds nothing to re-date (seeding and the refresh write the same dates)');
  const cfg = post({ action: 'config' }).config;
  assert.equal(cfg.startDate, '2027-01-11');
  assert.equal(cfg.endDate, '2027-02-21');
});

test('a changed start_date re-dates every Day row on the next setup; a second run changes nothing; other rows stay', () => {
  const { gas, post } = world({ start_date: '2027-01-18' });
  assert.equal(dayDates(gas)[1], '2027-01-18T12:00:00.000Z', 'seeded from the start_date given');
  // Someone's note row at the bottom of the Days tab, with no Day number.
  const days = gas.sheet('Days');
  const head = days.getDataRange().getValues()[0].map((h) => String(h).trim());
  const note = head.map(() => '');
  note[head.indexOf('Date')] = 'TBD';
  note[head.indexOf('Title')] = 'Spare video idea';
  days.appendRow(note);

  setSetting(gas, 'start_date', '2027-01-11');
  const out = post({ action: 'adminSetup', key: ADMIN });
  assert.equal(out.ok, true, out.error);
  assert.equal(out.daysDated, DAYS.length, 'every Day row moved back a week');
  const dates = dayDates(gas);
  assert.equal(dates[1], '2027-01-11T12:00:00.000Z');
  assert.equal(dates[42], '2027-02-21T12:00:00.000Z');
  const rows = days.getDataRange().getValues();
  assert.equal(rows[rows.length - 1][head.indexOf('Date')], 'TBD', 'a row without a Day number is left alone');
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).daysDated, 0);

  // The same move through `live.js setting start_date …` (settings passed to setup) re-dates in one run.
  const moved = post({ action: 'adminSetup', key: ADMIN, settings: { start_date: '2027-01-18' } });
  assert.equal(moved.daysDated, DAYS.length);
  assert.equal(dayDates(gas)[1], '2027-01-18T12:00:00.000Z');
  assert.equal(post({ action: 'config' }).config.startDate, '2027-01-18');
});
