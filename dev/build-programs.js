'use strict';

/**
 * Writes assets/programs.js (the six weeks of finishers and mobility the app shows) from
 * content/programs-2027.js, leaving out what only the checks and Kevin need (clock, sec, from, ask).
 * Change a workout there, then run this, then bump programs.js's ?v= in assets/app.js.
 *   node dev/build-programs.js [--check]   (--check: exit 1 if assets/programs.js is out of date)
 */

const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', 'assets', 'programs.js');
const DROP = ['clock', 'sec', 'from', 'ask'];

function build() {
  const P = require('../content/programs-2027.js');
  const json = (o) => JSON.stringify(o, (k, v) => (DROP.indexOf(k) >= 0 ? undefined : v));
  const data = ['V', 'MV', 'finishers', 'tracks', 'mobility', 'focus', 'painLine', 'lines'].map((k) => '  var ' + k + ' = ' + json(P[k] === undefined ? [] : P[k]) + ';').join('\n');
  // (A Windows checkout can have CRLF: the functions' text is made LF, like the rest, review 12/11/2026.)
  const fns = ['finisherFor', 'mobilityFor', 'linesFor'].filter((k) => P[k]).map((k) => '  ' + P[k].toString().replace(/\r\n?/g, '\n').split('\n').join('\n  ')).join('\n');
  return '/* Made by dev/build-programs.js from content/programs-2027.js. Change that file, not this one. */\n' +
    'window.RES27_PROGRAMS = (function () {\n' + data + '\n' + fns + '\n' +
    '  return { V: V, MV: MV, finishers: finishers, tracks: tracks, mobility: mobility, focus: focus, painLine: painLine, lines: lines, finisherFor: finisherFor, mobilityFor: mobilityFor, linesFor: linesFor };\n' +
    '})();\n';
}

if (require.main === module) {
  const text = build();
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8').replace(/\r\n?/g, '\n') === text;
    console.log(same ? 'assets/programs.js is up to date' : 'assets/programs.js is out of date: run node dev/build-programs.js');
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(OUT, text);
  console.log('assets/programs.js: ' + text.length + ' characters');
}
module.exports = { build, OUT };
