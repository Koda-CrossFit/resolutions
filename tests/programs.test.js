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

/* ------------------------------------------------------------- skill work (1.15.0) ---- */

// Kevin, 12/14/2026: "let's build the skill work and give people a choice between 1-2 days of skills and pick which
// day they want it to be on". Three sessions a skill, one for each two weeks; a second day in a week repeats it.
const SRC = require(path.join(ROOT, 'content', 'programs-2027.js')); // (with each drill's seconds, which the build leaves out)
const SKILLS = Object.keys(P.skills);
const STEPS = ['prep', 'build', 'practice'];
const sv = (d) => (d.videos || []).map((v) => (P.SV[v] || [])[1]);

test('skill work: every skill has 3 sessions of prep, build, practice, about 10 minutes each by the clock of its drills', () => {
  assert.ok(SKILLS.includes('other'), 'a general plan for a skill we have no plan for');
  for (const k of SKILLS) {
    const s = P.skills[k];
    assert.ok(s.label && s.test && typeof s.needs === 'string', k);
    assert.equal(s.sessions.length, 3, k);
    assert.equal(new Set(s.sessions.map((x) => x.name)).size, 3, k);
    s.sessions.forEach((x, i) => {
      const at = k + ' ' + (i + 1) + ' ' + x.name;
      assert.deepEqual(Array.from(x.drills, (d) => d.part), STEPS, at); // (an array of this context, as linesFor's above)
      assert.ok(x.min >= 8 && x.min <= 12, at);
      // The drills' own time, and 20 seconds to change between them, is within a minute of what it says.
      const drills = SRC.skills[k].sessions[i].drills;
      const sec = drills.reduce((t, d) => t + d.sec, 0) + 20 * (drills.length - 1);
      assert.ok(Math.abs(sec / 60 - x.min) <= 1, at + ': says ' + x.min + ' min, its drills take ' + Math.round(sec / 6) / 10);
      for (const d of x.drills) {
        assert.ok(d.name && d.dose && d.how, at + ': ' + d.name);
        assert.equal(d.sec, undefined, 'the build leaves out the seconds');
        assert.ok(k === 'other' || d.videos.length, at + ': ' + d.name + ' has a video');
        for (const id of sv(d)) assert.match(String(id), /^[\w-]{11}$/, at + ': ' + d.name);
      }
    });
  }
  const used = new Set(SKILLS.flatMap((k) => P.skills[k].sessions.flatMap((x) => x.drills.flatMap((d) => d.videos))));
  for (const v of Object.keys(P.SV)) assert.ok(used.has(v), 'video ' + v + ' is used');
});

// The same rule as mobility's (Kevin, 12/13/2026): no "Skip this one if" lines; the pain line at the top is for everyone.
test('skill work: no drill tells anyone to skip it, no straight quotes, and the week, repeat and pain lines are there', () => {
  for (const k of SKILLS) for (const x of P.skills[k].sessions) for (const d of x.drills) {
    assert.equal(d.caution, undefined, k + ' ' + d.name);
    for (const t of [d.name, d.dose, d.how, d.home || '', d.easier || '', d.harder || '']) {
      assert.doesNotMatch(t, /\bskip\b/i, k + ' ' + d.name);
      assert.doesNotMatch(t, /['"]/, k + ' ' + d.name + ': ' + t);
    }
  }
  for (const k of SKILLS) for (const t of [P.skills[k].label, P.skills[k].test, P.skills[k].needs].concat(P.skills[k].sessions.map((s) => s.name))) assert.doesNotMatch(t, /['"]/, k);
  assert.equal(P.skillWeeks.length, 3);
  assert.match(P.skillWeeks[2], /Day 41/);
  assert.match(P.skillAgain, /^Done this session before\?/);
  assert.match(P.skillPain, /hurts, pinches or tingles/);
});

test('skill work: weeks 1-2, 3-4 and 5-6 each have their own session; a second day that week, or the second week, does it again', () => {
  for (const k of SKILLS) for (const per of [1, 2]) for (const w of WEEKS) for (let nth = 0; nth < per; nth++) {
    const s = P.skillFor(k, w, nth, per), at = k + ' ' + per + '/wk week ' + w + ' #' + (nth + 1);
    const block = Math.floor((w - 1) / 2);
    assert.equal(s.name, P.skills[k].sessions[block].name, at);
    assert.deepEqual([s.key, s.block, s.again], [k, block, !(w % 2 === 1 && nth === 0)], at);
  }
  assert.equal(P.skillFor('no such skill', 1, 0, 1).key, 'other');
});

test('skill work: what people type finds its plan; every idea chip on the sign-up has a plan of its own', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets', 'content.js'), 'utf8'), { window });
  for (const idea of window.RES27_CONTENT.skillIdeas) assert.notEqual(P.skillOf(idea), 'other', idea);
  const TYPED = {
    'Pull-ups': 'pullup', 'Muscle-ups': 'mu', 'Toes-to-bar': 't2b', 'Handstand push-ups': 'hspu', 'Push ups': 'pushup', 'Compromised Running': 'run',
    'HSPU': 'hspu', 'Snatch technique': 'snatch', 'Double-unders': 'du', 'Handstand walk': 'hswalk', 'Rope climbs': 'rope',
    'double unders': 'du', 'DUs': 'du', 'dubs': 'du', 'jump rope': 'du', 'strict pull ups': 'pullup', 'chest to bar': 'pullup', 'C2B pull-ups': 'pullup',
    'chin-ups': 'pullup', 'T2B': 't2b', 'toes 2 bar': 't2b', 'knees to elbows': 't2b', 'bar muscle up': 'mu', 'BMU': 'mu', 'Bar muscle-ups': 'mu',
    'strict HSPU': 'hspu', 'handstand pushups': 'hspu', 'handstands': 'hswalk', 'HS walk': 'hswalk',
    'squat snatch': 'snatch', 'pushups': 'pushup', 'HYROX': 'run', 'Hyrox running': 'run',
    // Hyphens, plurals, run together (review 12/14/2026).
    'jump-rope': 'du', 'jump-rope double unders': 'du', 'jumping rope': 'du', 'skip rope': 'du', 'speed rope': 'du', 'rope skipping': 'du', 'dbl unders': 'du',
    'HS push-ups': 'hspu', 'Strict HS push-ups': 'hspu', 'Hand-stand push-ups': 'hspu', 'Handstand-push-ups': 'hspu', 'handstandpushups': 'hspu',
    'H.S.P.U.': 'hspu', 'HSPUs': 'hspu', 'Pike push-ups': 'hspu', 'T2Bs': 't2b', 'TTBs': 't2b', 'K2Es': 't2b', 'KTEs': 't2b', 'hanging knee raises': 't2b',
    'C2Bs': 'pullup', 'butterfly pull-ups': 'pullup', 'kipping pull ups': 'pullup', 'HSWs': 'hswalk', 'Hand-stand walk': 'hswalk',
    // A different skill than the plan's: the general plan, with their own words (review 12/14/2026).
    'ring muscle-ups': 'other', 'Muscle-ups (rings)': 'other', 'RMU': 'other', 'legless rope climbs': 'other', 'battle ropes': 'other',
    'DB snatch': 'other', 'Kettlebell snatch': 'other', 'KB snatches': 'other', 'wall walks': 'other', 'Wall-walks': 'other', 'overhead squat': 'other', 'OHS': 'other',
    '2k row': 'other', 'rowing 2k': 'other', '1k ski': 'other', '10k bike': 'other', 'HYROX sled push': 'other', 'HYROX wall balls': 'other',
    'rowing technique for HYROX': 'other', 'running': 'other', '5k': 'other', 'I want to run a 5k': 'other', 'mile time': 'other',
    // The one named first wins; nothing we have a plan for gets the general one.
    'Pull-ups and toes-to-bar': 'pullup', 'toes to bar and pull ups': 't2b', 'pistols': 'other', 'L-sit': 'other', 'clean and jerk': 'other', 'emu': 'other', '': 'other',
  };
  for (const [words, key] of Object.entries(TYPED)) assert.equal(P.skillOf(words), key, words);
});
