'use strict';

/**
 * Gym links that survive Facebook (12/27/2026): each gym's own page (okc/index.html) and readGymLink in
 * assets/app.js, which finds the gym in a link however it comes back.   node --test tests/gym-links.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
const GYMS = (() => { const window = {}; vm.runInNewContext(read('assets', 'content.js'), { window }); return Array.from(window.RES27_CONTENT.gyms, (g) => g.id); })();

const page = (() => {
  const src = read('assets', 'app.js');
  const cut = (a, b) => { const from = src.indexOf(a), to = src.indexOf(b, from); assert.ok(from > 0 && to > from, a); return src.slice(from, to); };
  const window = {};
  vm.runInNewContext(read('assets', 'content.js'), { window });
  return vm.runInNewContext('(function () {' + cut('  function lettersOf(', '  /**\n   * Reads a gym out of a link') + cut('  function readGymLink(', '  // The address is tidied once') +
    ' return function (search, hash) { var r = readGymLink(search, hash, gymIdOf); return [r.id, r.search, r.hash]; }; })()', { C: window.RES27_CONTENT });
})();
const link = (search, hash) => Array.from(page(search, hash || ''));

test('a gym is found in a link however it comes back, and the rest of the link is kept', () => {
  const cases = [
    // [search, hash, gym, tidied search, tidied hash]
    ['?gym=okc', '', 'okc', '?gym=okc', ''],
    ['?beta=1&gym=okc', '#/join/gym', 'okc', '?beta=1&gym=okc', '#/join/gym'],
    ['?gym=okc&fbclid=IwAR0-a_b', '#/today', 'okc', '?gym=okc&fbclid=IwAR0-a_b', '#/today'],
    ['?gym=OKC', '', 'okc', '?gym=okc', ''],
    ['?GYM=Tulsa&utm_source=ig&utm_medium=social', '', 'tulsa', '?gym=tulsa&utm_source=ig&utm_medium=social', ''],
    ['?gym=norman/', '', 'norman', '?gym=norman', ''],
    ['?fbclid=x&gym=Koda+OKC', '', 'okc', '?gym=okc&fbclid=x', ''],
    ['?gym%3Dnative', '', 'native', '?gym=native', ''],
    ['?gym%3Dnative%26x%3D1&fbclid=y', '', 'native', '?gym=native&fbclid=y', ''],
    ['?igshid=1&amp;gym=downtown', '', 'downtown', '?gym=downtown&igshid=1', ''],
    ['?gym=okc?fbclid=abc', '', 'okc', '?gym=okc&fbclid=abc', ''],
    ['?gym=okc&gym=tulsa', '', 'okc', '?gym=okc&gym=tulsa', ''],
    ['', '#gym=okc', 'okc', '?gym=okc', ''],
    ['?fbclid=abc', '#?gym=OKC', 'okc', '?gym=okc&fbclid=abc', ''],
    ['', '#/?gym=ironview', 'ironview', '?gym=ironview', '#/'],
    ['', '#/join/gym?gym=tulsa&x=1', 'tulsa', '?gym=tulsa', '#/join/gym?x=1'],
    // A gym in the search wins, and the page after the # is left alone.
    ['?gym=okc', '#/email-off?u=R1&s=ab', 'okc', '?gym=okc', '#/email-off?u=R1&s=ab'],
  ];
  cases.forEach(([search, hash, gym, toSearch, toHash]) => {
    assert.deepEqual(link(search, hash), [gym, toSearch, toHash], search + hash);
    assert.deepEqual(link(toSearch, toHash), [gym, toSearch, toHash], 'tidied once is enough: ' + search + hash);
  });
});

test('no gym, or one that isn’t ours, leaves the link exactly as it was', () => {
  [['', ''], ['?beta=1', '#/'], ['?gym=austin', '#/'], ['?gym=', ''], ['?mygym=okc', ''], ['?u=a?b&x=%E0%A4%A', '#/day/2027-01-12'], ['', '#/gym'], ['', '#/email-off?u=R1&s=ab']].forEach(([search, hash]) => {
    assert.deepEqual(link(search, hash), ['', search, hash], search + hash);
  });
});

test('every gym has its own page, with index.html’s title, description and picture, its own og:url, and a forward that keeps the rest of the link', () => {
  const index = read('index.html');
  const meta = (html) => (html.match(/<title>.*<\/title>|<meta (?:name|property)="(?:description|robots|theme-color|og:[a-z:]+|twitter:[a-z]+)"[^>]*>/g) || []).filter((t) => !/og:url/.test(t));
  assert.ok(meta(index).length >= 11);
  assert.ok(!/property="og:url"/.test(index), 'index.html has no og:url: ?gym= links would all count as the plain one');
  GYMS.forEach((id) => {
    const html = read(id, 'index.html');
    assert.deepEqual(meta(html), meta(index), id + '/index.html has the same tags');
    assert.ok(html.includes('<meta property="og:url" content="https://koda-crossfit.github.io/resolutions/' + id + '/">'), id);
    assert.ok(html.includes('content="0; url=../?gym=' + id + '"') && html.includes('href="../?gym=' + id + '"'), id + ' without JavaScript');
    const code = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
    const goes = (search, hash) => { let to = ''; vm.runInNewContext(code, { location: { search, hash, replace: (u) => { to = u; } } }); return to; };
    assert.equal(goes('', ''), '../?gym=' + id);
    assert.equal(goes('?fbclid=abc', ''), '../?gym=' + id + '&fbclid=abc');
    assert.equal(goes('?beta=1&GYM=other&utm_source=ig', '#/signin'), '../?gym=' + id + '&beta=1&utm_source=ig#/signin');
  });
});
