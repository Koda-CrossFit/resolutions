'use strict';

/**
 * The six weeks of finishers and mobility, as the app gets them (assets/programs.js, built from
 * content/programs-2027.js). Kevin, 12/13/2026: "put the retests in week 6 and still have them try to beat
 * their scores. I'd also like to have the mobility work change movements every week. It can alternate between
 * an A week and B week but at least have 2 different weeks of mobility work".
 * These check the rules from the outside, not by copying how the functions work out a pick.
 *   node --test "tests/*.test.js"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const P = (() => { const window = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets', 'programs.js'), 'utf8'), { window }); return window.RES27_PROGRAMS; })();
const TRACKS = Object.keys(P.tracks);
// A drill's demo videos as YouTube ids: two MV keys can point at one video (MV.splitSquat = V.splitSquat), and a drill may have none.
const ytIds = (d) => (d.videos || []).map((v) => (P.MV[v] || [])[1] || v);
/** linesFor's answer as an array of this context (the file runs in its own, so deepEqual would see another Array). */
const linesFor = (...a) => Array.from(P.linesFor(...a));
const WEEKS = [1, 2, 3, 4, 5, 6];
const SAME = 'Same workout as week 1. Find what you wrote down and beat it. Missed week 1? Go by feel today.';
const TESTER = 'Do your tester first. This finisher can wait a day or two and still count.';
/** Every finisher a person gets: [days a week, which one that week (0-based)]. */
const PICKS = [[1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [3, 2]];

test('assets/programs.js is built from the current content/programs-2027.js', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'dev', 'build-programs.js'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('week 6 repeats week 1 for every goal and days a week: same workout, "Same workout as week 1…" on top, no "Write down"', () => {
  for (const t of TRACKS) for (const [per, nth] of PICKS) {
    const w1 = P.finisherFor(t, 1, nth, per), w6 = P.finisherFor(t, 6, nth, per), at = t + ' ' + per + '/wk #' + (nth + 1);
    assert.ok(w1 && w6, at);
    assert.equal(w6.name, w1.name, at);
    assert.equal(w6.slot, w1.slot, at);
    assert.equal(w6.repeat, true, at);
    assert.equal(w1.repeat, false, at);
    assert.match(w1.how, / Write down .* to beat in week 6\.$/, at);
    assert.equal(w6.how, w1.how.split(' Write down')[0], at);
    assert.doesNotMatch(w6.how, /Write down|week \d/i, at);
    assert.deepEqual(linesFor('finisher', 'top', { day: 36, week: 6, track: t, slot: w6.slot, place: 'gym' }), [SAME], at);
  }
});

test('weeks 1 to 5 are five different workouts (week 5 is not week 1 again), with no repeat line', () => {
  for (const t of TRACKS) for (const [per, nth] of PICKS) {
    const names = [1, 2, 3, 4, 5].map((w) => P.finisherFor(t, w, nth, per));
    const at = t + ' ' + per + '/wk #' + (nth + 1);
    assert.ok(names.every(Boolean), at);
    assert.equal(new Set(names.map((f) => f.name)).size, 5, at + ': ' + names.map((f) => f.name).join(', '));
    assert.ok(names.every((f) => !f.repeat), at);
    for (const w of [1, 2, 3, 4, 5]) assert.deepEqual(linesFor('finisher', 'top', { day: (w - 1) * 7 + 3, week: w, track: t, slot: names[w - 1].slot, place: 'gym' }), [], at + ' week ' + w);
  }
});

test('one a week: 3 of the first workout and 3 of the second, and week 6 is the week 1 one they did', () => {
  for (const t of TRACKS) {
    const got = WEEKS.map((w) => P.finisherFor(t, w, 0, 1));
    assert.deepEqual(got.map((f) => f.slot), ['A', 'B', 'A', 'B', 'B', 'A'], t);
    assert.equal(got[5].name, got[0].name, t);
    assert.equal(new Set(got.map((f) => f.name)).size, 5, t);
  }
});

test('Day 1 and Day 41 say to do the tester first (Day 41 as well as the week 6 line)', () => {
  assert.deepEqual(linesFor('finisher', 'top', { day: 1, week: 1, track: 'strength', slot: 'A', place: 'gym' }), [TESTER]);
  assert.deepEqual(linesFor('finisher', 'top', { day: 41, week: 6, track: 'lean', slot: 'B', place: 'home' }), [TESTER, SAME]);
});

test('mobility: weeks 1, 3 and 5 come from each area\'s A list, weeks 2, 4 and 6 from its B list, and every session gets used', () => {
  for (const a of Object.keys(P.mobility)) {
    const m = P.mobility[a];
    assert.ok(m.A.length >= 2 && m.B.length >= 2, a);
    for (const per of [2, 3]) {
      const used = new Set();
      for (const w of WEEKS) for (let nth = 0; nth < per; nth++) {
        const s = P.mobilityFor(a, w, nth, per);
        assert.ok(s, a + ' week ' + w);
        assert.ok((w % 2 ? m.A : m.B).includes(s), a + ' ' + per + '/wk week ' + w + ': ' + s.name);
        used.add(s);
      }
      assert.equal(used.size, m.A.length + m.B.length, a + ' ' + per + '/wk uses every session');
    }
    // Two a week from a list of 3 never gives the same session twice in one week.
    if (m.A.length === 3) for (const w of WEEKS) assert.notEqual(P.mobilityFor(a, w, 0, 2).name, P.mobilityFor(a, w, 1, 2).name, a + ' week ' + w);
  }
});

test('mobility: an area\'s A and B weeks share no move and no video, and every video is in the list', () => {
  for (const a of Object.keys(P.mobility)) {
    const drills = (L) => P.mobility[a][L].flatMap((s) => s.drills);
    const names = (L) => new Set(drills(L).map((d) => d.name));
    const vids = (L) => new Set(drills(L).flatMap(ytIds));
    for (const n of names('A')) assert.ok(!names('B').has(n), a + ': ' + n + ' in both');
    for (const v of vids('A')) assert.ok(!vids('B').has(v), a + ': video ' + v + ' in both');
    for (const d of drills('A').concat(drills('B'))) {
      assert.ok(d.name && d.dose && d.how, a + ': ' + d.name);
      for (const v of d.videos || []) assert.ok(P.MV[v] && /^[\w-]{11}$/.test(P.MV[v][1]), a + ': ' + d.name + ' video ' + v);
    }
  }
  for (const t of Object.keys(P.finishers)) for (const w of Object.keys(P.finishers[t])) {
    const wk = P.finishers[t][w];
    for (const f of t === 'core' ? [wk] : Object.values(wk)) for (const v of f.videos || []) assert.ok(P.V[v], t + ' week ' + w + ' ' + f.name + ' video ' + v);
  }
});

// Kevin, 12/13/2026: "make each day of mobility follow this framework: soft tissue work to mobilize the tissue first,
// then stretches to get into a new position, then using the new position under load".
test('mobility: every session is soft tissue first, then 1 or 2 stretches, then one load move last', () => {
  for (const a of Object.keys(P.mobility)) for (const L of ['A', 'B']) P.mobility[a][L].forEach((s, i) => {
    const parts = s.drills.map((d) => d.part), at = a + ' ' + L + (i + 1) + ' ' + s.name + ': ' + parts.join(' ');
    assert.ok(parts.length === 3 || parts.length === 4, at);
    assert.equal(parts[0], 'soft', at);
    assert.equal(parts[parts.length - 1], 'load', at);
    assert.ok(parts.slice(1, -1).every((p) => p === 'stretch'), at);
  });
});

// Kevin, 12/13/2026: "remove all of these types of comments: Skip this one if your shoulder has ever popped out of
// place or you’ve had shoulder surgery". The pain line at the top is for everyone.
test('mobility: no drill tells anyone to skip it (no caution lines), and the pain line is still there', () => {
  for (const a of Object.keys(P.mobility)) for (const L of ['A', 'B']) for (const s of P.mobility[a][L]) for (const d of s.drills) {
    assert.equal(d.caution, undefined, a + ' ' + d.name);
    for (const t of [d.name, d.dose, d.how, d.home || '']) assert.doesNotMatch(t, /\bskip\b/i, a + ' ' + d.name);
  }
  assert.match(P.painLine, /hurts, pinches or tingles/);
});

test('mobility: two areas on the same day never share a move or a video', () => {
  const areas = Object.keys(P.mobility);
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) for (const per of [2, 3]) for (const w of WEEKS) for (let nth = 0; nth < per; nth++) {
    const x = P.mobilityFor(areas[i], w, nth, per), y = P.mobilityFor(areas[j], w, nth, per), at = areas[i] + ' + ' + areas[j] + ' week ' + w + ' day ' + (nth + 1) + ' of ' + per;
    const names = new Set(x.drills.map((d) => d.name));
    for (const d of y.drills) assert.ok(!names.has(d.name), at + ': ' + d.name);
    const vids = (s) => s.drills.flatMap(ytIds);
    for (const v of vids(y)) assert.ok(!vids(x).includes(v), at + ': video ' + v);
  }
});

// Stricter than the same-day test above: it holds for any pair of sessions, so a list can be reordered or grow without
// two areas ever meeting on one move.
test('mobility: no move or video is in two areas’ A lists, or two areas’ B lists', () => {
  for (const L of ['A', 'B']) {
    const seen = {};
    for (const [k, a] of Object.entries(P.mobility)) for (const s of a[L]) for (const d of s.drills) for (const x of [d.name].concat(ytIds(d))) {
      assert.ok(!seen[x] || seen[x] === k, L + ' weeks: ' + x + ' is in ' + seen[x] + ' and ' + k);
      seen[x] = k;
    }
  }
});
