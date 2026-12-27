'use strict';

/**
 * "Did you mean name@gmail.com?" under the sign-up's email box (Kevin, 12/27/2026): emailFix in
 * assets/app.js, which catches slips in the common domains and leaves every real one alone.
 *   node --test tests/email-fix.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const from = src.indexOf('  function emailFix(');
const to = src.indexOf('  var store = {', from);
assert.ok(from > 0 && to > from, 'assets/app.js has emailFix just above store');
const emailFix = vm.runInNewContext('(function () {' + src.slice(from, to) + ' return emailFix; })()');

const COMMON = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'aol.com', 'comcast.net', 'msn.com', 'live.com', 'me.com', 'att.net', 'sbcglobal.net', 'cox.net'];
const SLIPS = {
  'gmail.com': ['gmail.con', 'gmail.co', 'gmail.cm', 'gmail.om', 'gmail.cmo', 'gmail.comm', 'gmail.vom', 'gmial.com', 'gmai.com', 'gmal.com', 'gmil.com', 'gamil.com', 'gmali.com', 'gnail.com', 'gmsil.com', 'gmaill.com', 'gmaiil.com', 'ggmail.com', 'gmial.con', 'GMAIL.CON'],
  'yahoo.com': ['yaho.com', 'yahoo.con', 'yahoo.co', 'yahooo.com', 'yhaoo.com', 'yhoo.com', 'yajoo.com'],
  'hotmail.com': ['hotmial.com', 'hotmail.con', 'hotmail.co', 'hotmai.com', 'hotmal.com', 'homtail.com', 'hotmaill.com'],
  'outlook.com': ['outlok.com', 'outlook.con', 'outlook.co', 'outllok.com', 'oulook.com', 'outloook.com'],
  'icloud.com': ['icloud.con', 'icould.com', 'iclod.com', 'icloud.co', 'iclould.com'],
  'comcast.net': ['comcast.nte', 'comcst.net', 'comcat.net', 'concast.net'],
  'sbcglobal.net': ['sbcglobal.ner', 'sbcgloabl.net', 'sbcglobl.net'],
  'aol.com': ['aol.con', 'aol.co'],
  'msn.com': ['msn.con'],
  'live.com': ['live.con'],
  'me.com': ['me.con'],
  'att.net': ['att.ney'],
  'cox.net': ['cox.nett'],
};
const FINE = COMMON.concat([
  'ymail.com', 'mail.com', 'email.com', 'gmx.com', 'gmx.net', 'proton.me', 'protonmail.com', 'yahoo.co.uk', 'hotmail.co.uk', 'live.co.uk', 'yahoo.ca', 'yahoo.fr', 'hotmail.fr', 'hotmail.it', 'outlook.fr', 'outlook.de', 'yahoo.com.mx', 'yahoo.com.au', 'googlemail.com', 'rocketmail.com', 'fastmail.com', 'zoho.com', 'mac.com', 'verizon.net', 'charter.net', 'centurylink.net', 'q.com', 'hey.com', 'duck.com', 'pm.me',
  'ou.edu', 'colorado.edu', 'okstate.edu', 'utexas.edu', 'aol.edu', 'state.co.us', 'mail.mil',
  // Companies a letter or two from a common one.
  'example.com', 'koda.test', 'cox.com', 'att.com', 'comcast.com', 'grail.com', 'cloud.com', 'box.net', 'fox.com', 'aon.com', 'msu.com', 'olive.com', 'lime.com', 'we.com', 'he.com', 'live.co', 'me.co', 'gemail.com', 'gmall.com', 'look.com', 'mygmail.com', 'gmail.example.com',
]);

test('slips in the common domains are offered the right one, with the name kept as typed', () => {
  assert.deepEqual(Object.keys(SLIPS).sort(), COMMON.slice().sort());
  Object.keys(SLIPS).forEach((right) => SLIPS[right].forEach((typed) => assert.equal(emailFix(' Casey.Lane+koda@' + typed + ' '), 'Casey.Lane+koda@' + right, typed)));
});

test('right ones, real ones that look close, schools and companies get no suggestion', () => {
  FINE.forEach((domain) => assert.equal(emailFix('casey@' + domain), '', domain));
});

test('half-typed or broken text gets none either, and a suggestion never needs another', () => {
  ['', null, undefined, 'casey', 'casey@', '@gmail.con', 'casey@gmail', 'casey@.con', 'a b@gmail.con', 'casey@@gmail.con', 'casey@constructor.con', 'casey@gmail.con@x'].forEach((v) => assert.equal(emailFix(v), '', String(v)));
  Object.values(SLIPS).flat().forEach((typed) => assert.equal(emailFix(emailFix('x@' + typed)), '', typed));
});
