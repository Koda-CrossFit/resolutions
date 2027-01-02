'use strict';

/**
 * The limit on junk sign-ups (backend 1.12.0, app 1.7.1, Kevin 12/10/2026): no web links, email
 * addresses or phone numbers in a name (it goes in an email to whatever address was typed), and at
 * most RES27_WELCOME_PER_HOUR welcome emails an hour. Past that a sign-up still goes through, its
 * welcome email is held, Kevin hears about it, and node dev/live.js welcome-resend sends the ones
 * held.   node --test "tests/*.test.js"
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
const SETUP = { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] };
const NOW = '2026-12-10T14:35:00-07:00';
const HOUR_KEY = 'res27:we:2026-12-10-14';
const HELD = 'HELD (hourly limit)';
const CONTACT = 'hello@example.com';
const DOWNTOWN_PAY = 'https://koda-downtown.pushpress.com/landing/plans/res27';

/** A new world with the welcome email on, going out through (fake) Gmail. */
function world(settings) {
  const gas = createGas();
  gas.setNow(NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ contact_email: CONTACT }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  gas.context.MailApp.getRemainingDailyQuota = () => 1000;
  return { gas, post };
}

function signUp(post, first, extra) {
  return post(Object.assign({
    action: 'register', gym: 'okc', memberType: 'member', first, last: 'Tester', email: first.toLowerCase().replace(/[^a-z0-9]+/g, '') + '@example.com', phone: '303-555-0123', password: 'secret1',
    shirt: 'tee', size: 'M', setup: SETUP,
  }, extra || {}));
}

function joined(post, first, extra) {
  const r = signUp(post, first, extra);
  assert.equal(r.ok, true, r.error);
  return r;
}

const row = (gas, email) => gas.rows('Participants').find((r) => r.Email === email);
const logs = (gas, what) => gas.rows('Log').filter((l) => l.What === what);
const mailTo = (gas, email) => gas.state.mail.filter((m) => m.to === email);
const gymSet = (post, gym, column, value) => {
  const r = post({ action: 'adminGymSet', key: ADMIN, gym, column, value });
  assert.equal(r.ok, true, r.error);
};

/** One cell of someone's Participants row, as typed by Kevin. (The cache, and the counts in it, stay.) */
function setCell(gas, email, header, value) {
  const sheet = gas.sheet('Participants');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.getRange(row(gas, email)._row, head.indexOf(header) + 1).setValue(value);
}

/** As if `n` sign-ups had already wanted a welcome email this hour. */
const used = (gas, n, key) => gas.context.CacheService.getScriptCache().put(key || HOUR_KEY, String(n), 3700);
const count = (gas, key) => Number(gas.context.CacheService.getScriptCache().get(key || HOUR_KEY)) || 0;

/* ------------------------------------------------------------------ names ---- */

const ZWSP = '\u200b';
// 800-555-1234 with some or all of its digits from other alphabets.
const DIGITS = ['٨٠٠-٥٥٥-١٢٣٤', '۸۰۰-۵۵۵-۱۲۳۴', '८००-५५५-१२३४', '8०0-9०0-०1०0', '８００-555-1234'];
// [typed, kept]
const GOOD = [
  ['Casey', 'Casey'], ['  Casey   Jo ', 'Casey Jo'], ["O'Brien", "O'Brien"], ['O’Brien', 'O’Brien'], ['Mary-Jane', 'Mary-Jane'], ['J.R.', 'J.R.'], ['T.J', 'T.J'], ['J. R. Smith', 'J. R. Smith'],
  ['St. John', 'St. John'], ['St.John', 'St. John'], ['st.john', 'st. john'], ['Ste.Marie', 'Ste. Marie'], ['Mary St.John Smith', 'Mary St. John Smith'], ["St.John's", "St. John's"], ['St.Pierre-Jacques', 'St. Pierre-Jacques'],
  ['J.R.Smith', 'J.R. Smith'], ['J.R.R.Tolkien', 'J.R.R. Tolkien'], ['J.Smith.', 'J. Smith.'], ['J.R.Smith.', 'J.R. Smith.'], ['St.John. ', 'St. John.'], ['Smith, M.Ed.', 'Smith, M. Ed.'], ["Dr.O'Neil", "Dr. O'Neil"], ['A.J.Smith, Jr.', 'A.J. Smith, Jr.'], ['Smith, Jr.', 'Smith, Jr.'], ['Smith Jr.', 'Smith Jr.'], ['Smith III', 'Smith III'], ['Ph.D.', 'Ph.D.'],
  ['José', 'José'], ['Zoë', 'Zoë'], ['Nguyễn Văn An', 'Nguyễn Văn An'], ['Łukasz', 'Łukasz'], ['李小龙', '李小龙'], ['マリア・ガルシア', 'マリア・ガルシア'], ['Мария', 'Мария'], ['М.Иванова', 'М. Иванова'], ['علی\u200cرضا', 'علی\u200cرضا'], ['Gal·la', 'Gal·la'],
  ['Kevin & Liz', 'Kevin & Liz'], ['Sam (Samantha)', 'Sam (Samantha)'], ['Sam "J.R." Smith', 'Sam "J.R." Smith'], ['Sam/Samantha', 'Sam/Samantha'], ['Casey 💪', 'Casey 💪'], ['Casey.💪', 'Casey.💪'], ['Agent 007', 'Agent 007'], ['Sam 1990', 'Sam 1990'], ['Com', 'Com'], ['Http', 'Http'],
  ['=HYPERLINK("x")', '=HYPERLINK("x")'],
  // (Review, 12/10/2026) Only a whole word right up against the period gets a space: not a hyphen, a closing quote or an 's.
  ['J.-Paul', 'J.-Paul'], ['St.-Pierre', 'St.-Pierre'], ['Ste.-Marie', 'Ste.-Marie'], ['Smith, P.A.-C', 'Smith, P.A.-C'], ['Samuel “T.J”', 'Samuel “T.J”'], ['Samuel ‘T.J’', 'Samuel ‘T.J’'], ["Samuel 'T.J'", "Samuel 'T.J'"], ['Samuel "T.J"', 'Samuel "T.J"'], ["T.J's", "T.J's"],
  ["J.D'Angelo", "J. D'Angelo"], ['J.O’Brien', 'J. O’Brien'], ['Mary ‘St.John’', 'Mary ‘St. John’'], ["Mary 'St.John'", "Mary 'St. John'"], ['Smith-St.John', 'Smith-St. John'], ['O’Brien-St.John', 'O’Brien-St. John'], ['St.John–Smith', 'St. John–Smith'], ['Mike & J.Smith', 'Mike & J. Smith'], ['Ma.Theresa', 'Ma. Theresa'], ['Sta.Maria', 'Sta. Maria'],
  ['Ax:son', 'Ax:son'], ['Sam: Samantha', 'Sam: Samantha'],
  // Text that reads like a link but can't be tapped: the space (or what JavaScript counts as one) stays.
  ['evil. com', 'evil. com'], ['evil.\ufeffcom', 'evil. com'], ['evil.\u2009com', 'evil. com'], ['x.com', 'x. com'],
];
const BAD = [
  'http://evil.com', 'https://evil', 'HTTPS://EVIL', 'ftp://x', 'evil.com', 'EVIL.COM', 'Visit evil.com now', 'www.evil.com', 'WWW.evil', 'bit.ly/abc', 't.me/koda', 'x.com/koda', 'st.evil.com', 'J.evil.com', 'x.evil.com.', 'x.co.uk', 'evil.co.uk', 'koda-prizes.com', 'evil .com', 'evil.com.', '(evil.com)', '"evil.com"', 'evil.com,', 'evil.com?x=1',
  'evil.info', 'evil.xn--p1ai', 'evil.рф', 'пример.рф', 'evil。com', 'evil．com', 'evil｡com', 'evil․com', 'evil﹒com', 'evil…com', 'ｅｖｉｌ．ｃｏｍ', '𝐞𝐯𝐢𝐥.𝐜𝐨𝐦', 'ⓔⓥⓘⓛ.ⓒⓞⓜ', 'http：//evil', 'http:／／evil', 'ｗｗｗ．evil',
  'evil.' + ZWSP + 'com', 'evil' + ZWSP + '.com', 'evil.c' + ZWSP + 'om', 'evil.\u00adcom', 'evil.\u2060com', 'evil.\u200ecom', 'evil.\u202ecom', 'evil.\ufe0fcom', 'evil.\u0301com', 'evil.\u3164com', 'evil.\u0085com', 'evil.\ufff9com', 'evil.\udb40\udc01com', 'w' + ZWSP + 'ww.evil', 'http:' + ZWSP + '//evil',
  'win@evil.com', '@koda_prizes', 'a＠b', 'Mary.Jane', 'Wm.Smith',
  'tel:55555', 'tel:1-800-GET-RICH', 'sms:55555', 'callto:evil', 'mailto:evil', 'http:evil', 'TEL：55555', 'javascript:alert(1)',
  'evil.\u{e0100}com', 'evil.\u{1bca0}com', 'evil.\u{1d173}com', 'evil.\u180fcom', 'http:\u{e0020}//evil', 'http:\u180f//evil',
  'Call 8005551234', 'Call 800-555-1234', '(800) 555 1234', '555-1234', '5 5 5 1 2 3 4', '+44 20 7946 0958', '５５５１２３４', '1.2.3.4', 'go 10.0.0.1',
];

test('names: real ones go through as typed (a glued initial or title gets its space); web links, email addresses and phone numbers are refused, whatever they’re disguised as', () => {
  const { gas } = world();
  const { res27CleanName_: clean, res27NameHasLink_: hasLink } = gas.context;
  GOOD.forEach(([typed, kept]) => {
    assert.equal(clean(typed, 40), kept, typed);
    assert.equal(hasLink(clean(typed, 40)), false, 'taken: ' + typed);
  });
  BAD.concat(DIGITS).forEach((typed) => assert.equal(hasLink(clean(typed, 40)), true, 'refused: ' + JSON.stringify(typed)));
  // Nothing typed at all, or something that isn't text.
  ['', '   ', null, undefined].forEach((v) => assert.equal(clean(v, 40), ''));
  assert.equal(clean(42, 40), '42');
  assert.equal(hasLink(clean({ a: 1 }, 40)), false);
  // What's checked is what's kept: cut to the box's length first, so a link past the cut is gone and one it makes is caught.
  assert.equal(clean('x'.repeat(40) + ' evil.com', 40), 'x'.repeat(40));
  assert.equal(hasLink(clean('y'.repeat(32) + 'evil.commerce', 40)), true, 'the cut leaves evil.com');
  assert.equal(clean('St.' + 'Johnathan'.repeat(6), 40).length, 40, 'the space it adds never makes it longer than the box');
});

test('names: a link is still seen with any character that shows as nothing inside it', () => {
  const { gas } = world();
  const { res27CleanName_: clean, res27NameHasLink_: hasLink } = gas.context;
  let n = 0;
  for (let c = 0x80; c < 0x110000; c++) {
    if (c >= 0xd800 && c <= 0xdfff) continue;
    const ch = String.fromCodePoint(c);
    if (!/\p{Default_Ignorable_Code_Point}/u.test(ch)) continue;
    n += 1;
    // (U+FEFF counts as a space in JavaScript, so it's kept as one: no link.)
    if (c === 0xfeff) continue;
    ['evil.' + ch + 'com', 'evil' + ch + '.com', 'evil.c' + ch + 'om', 'http:' + ch + '//evil', 't' + ch + 'el:55'].forEach((typed) => assert.equal(hasLink(clean(typed, 40)), true, JSON.stringify(typed) + ' U+' + c.toString(16)));
  }
  assert.ok(n > 4000, n);
});

test('names: the digits counted for a phone number are every alphabet’s (as Unicode has them, full-width ones aside)', () => {
  const { gas } = world();
  const listed = gas.context.RES27_ANY_DIGIT;
  for (let c = 0; c < 0x10000; c++) {
    const ch = String.fromCharCode(c);
    if (ch.normalize('NFKC') !== ch) continue;
    assert.equal((ch.match(listed) || []).length, /\p{Nd}/u.test(ch) ? 1 : 0, 'U+' + c.toString(16));
  }
});

test('names: no text that gets through holds anything a mail app or a phone turns into a link (60,000 made-up ones)', () => {
  const { gas } = world();
  const { res27CleanName_: clean, res27NameHasLink_: hasLink } = gas.context;
  const bits = ['evil', 'koda', 'com', 'co', 'ly', 'me', 'io', 'рф', 'xn--p1ai', 'st', 'St', 'Dr', 'J', 'x', 'Smith', 'John', 'www', 'http', 'https', ':', '/', '//', '://', '.', '.', '.', '。', '．', '․', '｡', '@', '＠', '-', "'", '’', ',', '(', ')', '"', '“', '”', ' ', ' ', '\u00a0', '\u2009', ZWSP, '\u00ad', '\u2060', '\u200d', '\u202e', '\ufeff', '\u0301', '5', '55', '1234', '５', 'é', '李', '💪', '\t', '\n', '?', '#', '='];
  // A small fixed random sequence, so a failure can be run again.
  let seed = 20261210;
  const next = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  // What link finders look for, written apart from the rule: a scheme, www., word.tld, word@word, a run of digits.
  const finders = [/[a-z]:\/\//i, /www\./i, /[^\s.,()"“”]\.(?:com|co|ly|me|io|рф|xn--p1ai|evil|koda|smith|john|www|http|https|st|dr)/i, /\S@\S/, /(?:\d[\s().+-]*){7}/];
  let taken = 0;
  for (let i = 0; i < 60000; i++) {
    let typed = '';
    for (let k = 2 + next(9); k > 0; k--) typed += bits[next(bits.length)];
    const kept = clean(typed, 40);
    if (hasLink(kept)) continue;
    taken += 1;
    [kept, kept.normalize('NFKC'), kept.replace(/[\u200b\u00ad\u2060\u200d\u202e\ufeff]/g, ''), kept.replace(/[。．․｡]/g, '.')].forEach((shown) => {
      finders.forEach((f) => assert.ok(!f.test(shown), JSON.stringify({ typed, kept, shown, f: String(f) })));
    });
    assert.equal(clean(kept, 40), kept, 'cleaning it again changes nothing: ' + JSON.stringify(typed));
  }
  assert.ok(taken > 10000 && taken < 50000, 'some get through and some don’t: ' + taken);
});

test('names: the app stops the same ones on the page where they’re typed as the server would', () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = src.indexOf('  var GLUED_INITIAL = ');
  const to = src.indexOf('  /**\n   * An address typed to find an account', from);
  assert.ok(from > 0 && to > from, 'assets/app.js has the name check in one piece');
  const app = vm.runInNewContext('(function () {' + src.slice(from, to) + ' return { cleanName: cleanName, nameHasLink: nameHasLink, nameError: nameError, rule: NAME_RULE }; })()');
  const { gas } = world();
  const { res27CleanName_: clean, res27NameHasLink_: hasLink } = gas.context;
  const all = GOOD.map((g) => g[0]).concat(BAD, DIGITS, ['x'.repeat(40) + ' evil.com', 'y'.repeat(32) + 'evil.commerce', 'St.' + 'Johnathan'.repeat(6), '', '  ', 'a\u0000b', 'a\tb\nc']);
  [40, 60].forEach((max) => all.forEach((typed) => {
    assert.equal(app.cleanName(typed, max), clean(typed, max), JSON.stringify(typed));
    assert.equal(app.nameHasLink(app.cleanName(typed, max)), hasLink(clean(typed, max)), JSON.stringify(typed));
  }));
  assert.equal(app.nameError('', 40, 'Enter your first name.'), 'Enter your first name.');
  assert.equal(app.nameError('St.John', 40, 'x'), '');
  assert.equal(app.nameError('evil.com', 40, 'x'), app.rule);
  // Neither one uses what an older phone's browser can't read (the whole page would be blank).
  const server = fs.readFileSync(path.join(ROOT, 'apps-script', 'Resolutions27.js'), 'utf8');
  [src, server].forEach((code) => assert.ok(!/\\p\{|\(\?<[=!]/.test(code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')), 'no \\p{…} and no lookbehind'));
});

test('a sign-up with a link in the first or last name is refused before anything is written or sent, and says which name and what to do', () => {
  const { gas, post } = world();
  const bad = signUp(post, 'Win', { first: 'Claim your prize: evil.com' });
  assert.deepEqual([bad.ok, bad.code], [false, 'name']);
  assert.equal(bad.error, 'Please check your first name: use just the name, with no web link or phone number. If it has a period, put a space after it, like “St. John”.');
  const last = signUp(post, 'Win', { last: 'http://evil' });
  assert.deepEqual([last.ok, last.code], [false, 'name']);
  assert.match(last.error, /^Please check your last name: use just the name/);
  assert.deepEqual([gas.rows('Participants').length, gas.rows('Accounts').length, gas.state.mail.length, count(gas)], [0, 0, 0, 0]);
  // The same person with just their name.
  const ok = joined(post, 'Win', { first: 'Win', last: 'St.John' });
  assert.deepEqual([ok.me.person.first, ok.me.person.last, row(gas, 'win@example.com')['Last Name']], ['Win', 'St. John', 'St. John']);
  // Blank names are still asked for first, as before.
  assert.match(signUp(post, 'Ann', { first: ' ' }).error, /Please enter your first and last name/);
});

test('the spouse or family member’s name too, where it’s used: it goes in the welcome email next to the discount', () => {
  const { gas, post } = world();
  gymSet(post, 'ironview', 'Member Billing', 'Zen Planner');
  gymSet(post, 'ironview', 'Member Price', 99);
  gymSet(post, 'ironview', 'Spouse Discount', '50%');
  const base = { gym: 'ironview', price: 49.5, spouse: true };
  const bad = signUp(post, 'Liz', Object.assign({ spouseName: 'cheap pills at evil.com' }, base));
  // Code 'spouse' takes pages from before this back to the price step, as a blank name does.
  assert.deepEqual([bad.ok, bad.code], [false, 'spouse']);
  assert.match(bad.error, /^Please check the name of your spouse or family member: use just the name, with no web link or phone number\./);
  assert.equal(gas.state.mail.length, 0);
  joined(post, 'Liz', Object.assign({ spouseName: 'Kevin St.John' }, base));
  assert.equal(row(gas, 'liz@example.com').Spouse, 'Kevin St. John');
  assert.match(gas.state.mail[0].htmlBody, /Spouse or family discount with Kevin St\. John\./);
  // Not looked at where there's no discount to take (a name left over from another gym's price step).
  joined(post, 'Abe', { gym: 'okc', spouse: true, spouseName: 'evil.com' });
  assert.equal(row(gas, 'abe@example.com').Spouse, '');
});

/* ------------------------------------------------------------------ the hourly limit ---- */

test('welcome emails stop at the hour’s limit: the sign-up still goes through, the cell says HELD, the app hears emailed: false, and the next hour starts over', () => {
  const { gas, post } = world();
  assert.equal(gas.run((ctx) => ctx.RES27_WELCOME_PER_HOUR), 150);
  joined(post, 'Ann');
  assert.equal(count(gas), 1);
  used(gas, 149);
  const last = joined(post, 'Bea');
  assert.deepEqual([last.emailed, row(gas, 'bea@example.com')['Welcome Email'], mailTo(gas, 'bea@example.com').length], [true, 'Sent', 1], 'the 150th goes');
  const over = joined(post, 'Cal');
  assert.deepEqual([over.emailed, row(gas, 'cal@example.com')['Welcome Email'], mailTo(gas, 'cal@example.com').length], [false, HELD, 0], 'the 151st is held');
  assert.equal(over.me.person.first, 'Cal');
  assert.equal(post({ action: 'me', token: over.token }).ok, true, 'signed up and signed in all the same');
  joined(post, 'Dan');
  assert.equal(logs(gas, 'Welcome emails held').length, 1, 'one Log row that hour');
  assert.match(logs(gas, 'Welcome emails held')[0].Detail, /^More than 150 sign-ups this hour: .*registration_open.*welcome-resend/);
  assert.equal(logs(gas, 'Signed up').length, 4);
  gas.setNow('2026-12-10T15:00:05-07:00');
  const fresh = joined(post, 'Eve');
  assert.deepEqual([fresh.emailed, count(gas, 'res27:we:2026-12-10-15')], [true, 1]);
  assert.equal(row(gas, 'cal@example.com')['Welcome Email'], HELD, 'the held ones wait until somebody sends them');
});

test('Kevin gets one email when they start being held, at most one every 6 hours', () => {
  const { gas, post } = world();
  used(gas, 150);
  joined(post, 'Ann');
  joined(post, 'Bea');
  const alerts = () => mailTo(gas, CONTACT);
  assert.equal(alerts().length, 1);
  const a = alerts()[0];
  assert.equal(a.subject, 'Resolutions: welcome emails are on hold');
  assert.match(a.htmlBody, /More than 150 people have signed up since 2 PM, .*only their welcome email is waiting\. The count starts over at 3 PM\./);
  assert.match(a.htmlBody, /Just announced it\?<\/b> That’s good news, then\. After 3 PM, ask Claude to send the welcome emails that are on hold\./);
  assert.match(a.htmlBody, /set registration_open to FALSE: that stops new sign-ups\. Then ask Claude to clean up before anything is sent\./);
  assert.ok(a.htmlBody.includes('href="' + gas.book().getUrl().replace(/&/g, '&amp;') + '"'), 'a button to the sheet');
  assert.match(a.body, /Just announced it\? That’s good news[\s\S]*The sheet: http/);
  assert.ok(!/ann@|bea@|Tester/.test(a.htmlBody + a.body), 'nobody’s details in it');
  // The next hour fills up too: on the Log again, but no second email yet.
  gas.setNow('2026-12-10T15:20:00-07:00');
  used(gas, 150, 'res27:we:2026-12-10-15');
  joined(post, 'Cal');
  assert.deepEqual([logs(gas, 'Welcome emails held').length, alerts().length], [2, 1]);
  // Still going 6 hours later: told again.
  gas.setNow('2026-12-10T20:40:00-07:00');
  used(gas, 150, 'res27:we:2026-12-10-20');
  joined(post, 'Dan');
  assert.deepEqual([logs(gas, 'Welcome emails held').length, alerts().length], [3, 2]);
});

test('once the ones on hold are sent, Kevin hears about the next hold: later that hour, or a later hour', () => {
  const { gas, post } = world();
  const alerts = () => mailTo(gas, CONTACT).length;
  used(gas, 150);
  joined(post, 'Ann');
  assert.equal(alerts(), 1);
  assert.equal(send(post, list(post).people.map((p) => p.id)).sent, 1);
  gas.setNow('2026-12-10T14:45:00-07:00');
  joined(post, 'Bea'); // the same hour: held again, after everyone was sent theirs
  joined(post, 'Cal');
  assert.deepEqual([alerts(), logs(gas, 'Welcome emails held').length], [2, 1]);
  gas.setNow('2026-12-10T15:05:00-07:00');
  assert.equal(send(post, list(post).people.map((p) => p.id)).sent, 2);
  gas.setNow('2026-12-10T15:20:00-07:00');
  used(gas, 150, 'res27:we:2026-12-10-15');
  joined(post, 'Dan');
  assert.deepEqual([alerts(), logs(gas, 'Welcome emails held').length], [3, 2]);
  // Someone held while a run is sending isn't on its list, so that's news too.
  const real = gas.context.MailApp.sendEmail;
  gas.context.MailApp.sendEmail = (m) => {
    gas.context.MailApp.sendEmail = real;
    joined(post, 'Eli');
    return real(m);
  };
  assert.equal(send(post, list(post).people.map((p) => p.id)).sent, 1);
  assert.deepEqual([alerts(), row(gas, 'dan@example.com')['Welcome Email'], row(gas, 'eli@example.com')['Welcome Email']], [4, 'Sent', HELD]);
});

test('an alert that can’t go out is tried again 10 minutes later at the soonest; it may use sends the welcome emails leave alone; a blank contact_email just means no alert', () => {
  const { gas, post } = world();
  let left = 9;
  gas.context.MailApp.getRemainingDailyQuota = () => left;
  used(gas, 150);
  assert.equal(joined(post, 'Ann').emailed, false);
  joined(post, 'Bea');
  assert.equal(logs(gas, 'Email not sent').filter((l) => l.Who === CONTACT).length, 1, 'not tried for every sign-up');
  gas.setNow('2026-12-10T14:46:00-07:00');
  left = 24; // welcome emails stop here, so the last of the day's sends are there for this
  joined(post, 'Cal');
  assert.equal(mailTo(gas, CONTACT).length, 1);

  const none = world({ contact_email: '' });
  used(none.gas, 150);
  assert.equal(joined(none.post, 'Ann').emailed, false);
  assert.equal(none.gas.state.mail.length, 0);
  assert.equal(logs(none.gas, 'Welcome emails held').length, 1);
});

test('the hour the alert names is the one that was counted, even when the clock turns while it’s being written', () => {
  const { gas, post } = world();
  gas.setNow('2026-12-10T14:59:59-07:00');
  used(gas, 150);
  const log = gas.context.res27Log_;
  gas.context.res27Log_ = (who, what, detail) => {
    if (what === 'Welcome emails held') gas.setNow('2026-12-10T15:00:01-07:00');
    return log(who, what, detail);
  };
  joined(post, 'Ann');
  assert.match(mailTo(gas, CONTACT)[0].body, /signed up since 2 PM, .* The count starts over at 3 PM\./);
});

test('through Resend, as it runs live: held past the limit, and the ones held go out through it too; with Resend down, the alert still goes by Gmail', () => {
  const { gas, post } = world();
  gas.state.properties.set('RES27_EMAIL_API_KEY', 'made-up-key');
  assert.equal(post({ action: 'adminSetup', key: ADMIN, settings: { email_provider: 'resend', email_from: 'Koda Resolutions <r@example.com>' } }).ok, true);
  used(gas, 149);
  assert.deepEqual([joined(post, 'Ann').emailed, joined(post, 'Bea').emailed], [true, false]);
  const through = () => gas.state.delivered.map((d) => [].concat(d.to).join());
  assert.deepEqual([through(), gas.state.mail.length], [['ann@example.com', CONTACT], 0]);
  assert.equal(send(post, list(post).people.map((p) => p.id)).sent, 1);
  assert.deepEqual(through(), ['ann@example.com', CONTACT, 'bea@example.com']);

  // Resend turns everything down, and the welcome emails have used what Gmail had for them today.
  gas.state.fetchResponder = () => ({ code: 403, body: { message: 'account paused' } });
  gas.context.MailApp.getRemainingDailyQuota = () => 24;
  gas.setNow('2026-12-10T22:10:00-07:00');
  used(gas, 149, 'res27:we:2026-12-10-22');
  assert.deepEqual([joined(post, 'Cal').emailed, joined(post, 'Dan').emailed], [false, false]);
  assert.deepEqual([row(gas, 'cal@example.com')['Welcome Email'], row(gas, 'dan@example.com')['Welcome Email']], ['NOT SENT (see Log)', HELD]);
  assert.deepEqual(gas.state.mail.map((m) => [m.to, m.subject]), [[CONTACT, 'Resolutions: welcome emails are on hold']]);
});

test('the count can never cost anyone their sign-up: if it can’t be kept, the welcome email goes; if the Log or the alert fails, the sign-up still goes through', () => {
  const { gas, post } = world();
  const real = gas.context.CacheService;
  const cache = real.getScriptCache();
  gas.context.CacheService = { getScriptCache: () => Object.assign({}, cache, { get: (k) => { if (/^res27:we:/.test(k)) throw new Error('Service unavailable: Cache'); return cache.get(k); } }) };
  assert.equal(joined(post, 'Ann').emailed, true);
  gas.context.CacheService = real;
  used(gas, 150);
  const log = gas.context.res27Log_;
  gas.context.res27Log_ = (who, what, detail) => { if (what === 'Welcome emails held') throw new Error('Log is busy'); return log(who, what, detail); };
  gas.context.res27EmailFrame_ = () => { throw new Error('no frame'); };
  const r = joined(post, 'Bea');
  assert.deepEqual([r.emailed, row(gas, 'bea@example.com')['Welcome Email']], [false, HELD]);
});

test('what counts: only sign-ups with an email coming; past the limit notify_email is skipped too; with both off nothing is counted', () => {
  const on = world({ notify_email: 'boss@example.com' });
  joined(on.post, 'Ann');
  assert.deepEqual([count(on.gas), mailTo(on.gas, 'boss@example.com').length], [1, 1], 'one sign-up is one, though two emails go');
  used(on.gas, 150);
  joined(on.post, 'Bea');
  assert.deepEqual([mailTo(on.gas, 'boss@example.com').length, row(on.gas, 'bea@example.com')['Welcome Email']], [1, HELD]);

  // Welcome emails off: the notices stop at the limit too, and nothing says welcome emails are waiting.
  const notifyOnly = world({ welcome_email: false, notify_email: 'boss@example.com' });
  used(notifyOnly.gas, 150);
  joined(notifyOnly.post, 'Cal');
  assert.deepEqual([notifyOnly.gas.state.mail.length, logs(notifyOnly.gas, 'Welcome emails held').length, row(notifyOnly.gas, 'cal@example.com')['Welcome Email']], [0, 0, 'Off']);

  const off = world({ welcome_email: false });
  joined(off.post, 'Dan');
  assert.deepEqual([count(off.gas), off.gas.state.mail.length, row(off.gas, 'dan@example.com')['Welcome Email']], [0, 0, 'Off']);
  // A refused sign-up uses none either.
  assert.equal(signUp(on.post, 'Ann', { password: 'another1' }).code, 'exists');
  assert.equal(count(on.gas), 151);
});

/* ------------------------------------------------------------------ welcome-resend ---- */

const list = (post) => post({ action: 'adminWelcomeResend', key: ADMIN, dryRun: true });
const send = (post, ids) => post({ action: 'adminWelcomeResend', key: ADMIN, ids });

test('welcome-resend: the list is the real people whose welcome email didn’t go; sending takes exactly that list, marks each one, and isn’t held by the limit', () => {
  const { gas, post } = world();
  joined(post, 'Ann');
  used(gas, 150);
  joined(post, 'Bea');
  joined(post, 'Cal', { gym: 'tulsa' });
  joined(post, 'Dee');
  joined(post, 'Eli');
  joined(post, 'Fay');
  joined(post, 'Gus');
  setCell(gas, 'cal@example.com', 'Welcome Email', 'NOT SENT (see Log)');
  setCell(gas, 'dee@example.com', 'Status', 'Removed'); // junk, taken off the list
  setCell(gas, 'eli@example.com', 'Type', 'Test');
  setCell(gas, 'fay@example.com', 'Welcome Email', 'skip'); // Kevin's call
  setCell(gas, 'gus@example.com', 'Welcome Email', ''); // cut off, or still on its way
  assert.deepEqual(list(post).people.map((p) => p.name), ['Bea Tester', 'Cal Tester'], 'a blank cell from the last 2 minutes is still being sent');
  gas.setNow('2026-12-10T14:38:00-07:00');
  const before = list(post);
  assert.equal(before.ok, true, before.error);
  assert.deepEqual(before.people, [
    { id: row(gas, 'bea@example.com').ID, name: 'Bea Tester', email: 'bea@example.com', gym: 'okc', type: 'Member', signedUp: 'Dec 10, 2:35 PM', welcome: HELD },
    { id: row(gas, 'cal@example.com').ID, name: 'Cal Tester', email: 'cal@example.com', gym: 'tulsa', type: 'Member', signedUp: 'Dec 10, 2:35 PM', welcome: 'NOT SENT (see Log)' },
    { id: row(gas, 'gus@example.com').ID, name: 'Gus Tester', email: 'gus@example.com', gym: 'okc', type: 'Member', signedUp: 'Dec 10, 2:35 PM', welcome: 'blank (cut off: it may have gone)' },
  ]);
  const sum = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(sum.welcomeUnsent, ['Bea Tester <bea@example.com> · OKC: ' + HELD, 'Cal Tester <cal@example.com> · Tulsa: NOT SENT (see Log)', 'Gus Tester <gus@example.com> · OKC: blank (cut off: it may have gone)']);
  assert.deepEqual(sum.email.welcome, { thisHour: 156, limit: 150 });

  const ids = before.people.map((p) => p.id);
  const sentBefore = gas.state.mail.length;
  for (const wrong of [undefined, [], ids.slice(1), ids.concat('RXXXXXX'), [ids[0], ids[0], ids[1]], 'all']) {
    const r = send(post, wrong);
    assert.deepEqual([r.ok, r.code], [false, 'changed'], JSON.stringify(wrong));
  }
  assert.equal(gas.state.mail.length, sentBefore, 'nothing sent');
  assert.equal(post({ action: 'adminWelcomeResend', key: 'nope-nope', dryRun: true }).code, 'forbidden');

  const r = send(post, ids.slice().reverse());
  assert.deepEqual([r.ok, r.sent, r.notSent, r.left], [true, 3, 0, 0], r.error);
  ['bea', 'cal', 'gus'].forEach((who) => {
    assert.equal(mailTo(gas, who + '@example.com').length, 1, who);
    assert.equal(row(gas, who + '@example.com')['Welcome Email'], 'Sent', who);
  });
  assert.equal(row(gas, 'fay@example.com')['Welcome Email'], 'skip');
  assert.equal(mailTo(gas, 'dee@example.com').length + mailTo(gas, 'eli@example.com').length + mailTo(gas, 'fay@example.com').length, 0);
  assert.equal(count(gas), 156, 'Kevin’s own sends aren’t counted');
  assert.equal(logs(gas, 'Welcome emails resent')[0].Detail, '3 sent');
  assert.deepEqual(list(post).people, []);
  assert.deepEqual(send(post, []), { ok: true, sent: 0, notSent: 0, left: 0, skipped: 0 });
  assert.equal(logs(gas, 'Welcome emails resent').length, 1, 'an empty run isn’t logged');
});

test('the email it sends is the one they’d have had, from their row as it is now: same words, gym, payment details and add-ons', () => {
  const { gas, post } = world();
  gymSet(post, 'ironview', 'Member Billing', 'Zen Planner');
  gymSet(post, 'ironview', 'Member Price', 99);
  gymSet(post, 'ironview', 'Spouse Discount', '50%');
  gymSet(post, 'downtown', 'Member Billing', 'PushPress');
  gymSet(post, 'downtown', 'Pay Link', DOWNTOWN_PAY);
  gymSet(post, 'downtown', 'Member Price', 99);
  assert.equal(post({ action: 'adminAddOns', key: ADMIN, rows: [{ gym: 'All', key: 'recovery-pass', addOn: 'Recovery pass', price: '$99' }, { gym: 'All', key: 'sauna', addOn: 'Sauna', price: '$20' }] }).ok, true);
  const people = [
    ['Ann', { gym: 'okc' }],
    ['Bea', { gym: 'ironview', price: 99 }],
    ['Cal', { gym: 'ironview', price: 49.5, spouse: true, spouseName: 'Kev St.John' }],
    ['Dee', { gym: 'ironview', memberType: 'remote', payment: 'venmo', price: 99 }],
    ['Eli', { gym: 'ironview', memberType: 'remote', payment: 'zelle', price: 49.5, spouse: true, spouseName: 'Lee Tester' }],
    ['Fay', { gym: 'tulsa', memberType: 'remote', payment: 'card', price: 99 }],
    ['Gus', { gym: 'downtown', payment: 'pushpress', price: 99 }],
    ['Hal', { gym: 'downtown', memberType: 'remote', payment: 'pushpress', price: 99, addOns: ['recovery-pass', 'sauna'] }],
  ];
  // Each one signs up in two worlds' worth of time: once with the email going out, once held then sent.
  const direct = {};
  people.forEach(([first, extra]) => {
    joined(post, first, extra);
    direct[first] = mailTo(gas, first.toLowerCase() + '@example.com')[0];
    assert.ok(direct[first], first);
  });
  const again = world();
  gymSet(again.post, 'ironview', 'Member Billing', 'Zen Planner');
  gymSet(again.post, 'ironview', 'Member Price', 99);
  gymSet(again.post, 'ironview', 'Spouse Discount', '50%');
  gymSet(again.post, 'downtown', 'Member Billing', 'PushPress');
  gymSet(again.post, 'downtown', 'Pay Link', DOWNTOWN_PAY);
  gymSet(again.post, 'downtown', 'Member Price', 99);
  again.post({ action: 'adminAddOns', key: ADMIN, rows: [{ gym: 'All', key: 'recovery-pass', addOn: 'Recovery pass', price: '$99' }, { gym: 'All', key: 'sauna', addOn: 'Sauna', price: '$20' }] });
  used(again.gas, 150);
  people.forEach(([first, extra]) => assert.equal(joined(again.post, first, extra).emailed, false));
  const held = list(again.post).people;
  assert.equal(held.length, people.length);
  assert.equal(send(again.post, held.map((p) => p.id)).sent, people.length);
  people.forEach(([first]) => {
    const late = mailTo(again.gas, first.toLowerCase() + '@example.com');
    assert.equal(late.length, 1, first);
    ['subject', 'htmlBody', 'body', 'name', 'replyTo'].forEach((k) => assert.equal(late[0][k], direct[first][k], first + ' ' + k));
  });
  assert.match(direct.Hal.htmlBody, /Recovery pass — \$99<br>Sauna — \$20/);
  assert.match(direct.Cal.htmlBody, /Kev St\. John/);
});

test('a welcome held before a gym’s late date and sent after it carries the late link (1.20.0)', () => {
  const { gas, post } = world();
  const late = 'https://koda-downtown.pushpress.com/landing/plans/res27-late';
  gymSet(post, 'downtown', 'Pay Link', DOWNTOWN_PAY);
  gymSet(post, 'downtown', 'Member Price', 99);
  gymSet(post, 'downtown', 'Late Pay Link', late);
  gymSet(post, 'downtown', 'Late Pay From', '2027-01-11');
  const person = { gym: 'downtown', payment: 'pushpress', price: 99 };
  assert.equal(joined(post, 'Ann', person).emailed, true);
  used(gas, 150);
  assert.equal(joined(post, 'Bea', person).emailed, false);
  const before = mailTo(gas, 'ann@example.com')[0].htmlBody;
  assert.ok(before.includes('href="' + DOWNTOWN_PAY + '"') && /This button works through Sunday, January 10\./.test(before));
  gas.setNow('2027-01-11T08:00:00-06:00');
  assert.equal(send(post, list(post).people.map((p) => p.id)).sent, 1);
  const after = mailTo(gas, 'bea@example.com')[0].htmlBody;
  assert.ok(after.includes('href="' + late + '"') && !after.includes('href="' + DOWNTOWN_PAY + '"'));
  assert.ok(!after.includes('This button works through'));
});

test('nobody is asked to pay for something that’s paid, settled or changed since: the payment box is left out', () => {
  const { gas, post } = world();
  gymSet(post, 'ironview', 'Member Billing', 'Zen Planner');
  gymSet(post, 'ironview', 'Member Price', 99);
  gymSet(post, 'downtown', 'Member Billing', 'PushPress');
  gymSet(post, 'downtown', 'Pay Link', DOWNTOWN_PAY);
  gymSet(post, 'downtown', 'Member Price', 99);
  used(gas, 150);
  const iv = { gym: 'ironview', price: 99 };
  const remote = { gym: 'ironview', memberType: 'remote', payment: 'venmo', price: 99 };
  joined(post, 'Ann', iv);
  joined(post, 'Bea', remote);
  joined(post, 'Cal', remote);
  joined(post, 'Dee', { gym: 'downtown', payment: 'pushpress', price: 99 });
  joined(post, 'Eli', remote);
  joined(post, 'Fay', iv);
  joined(post, 'Gus', { gym: 'downtown', payment: 'pushpress', price: 99 });
  joined(post, 'Hal', remote);
  setCell(gas, 'ann@example.com', 'Paid', true);
  setCell(gas, 'bea@example.com', 'Paid', 'comp');
  setCell(gas, 'cal@example.com', 'Payment', 'cash');
  setCell(gas, 'dee@example.com', 'Paid', 'TRUE');
  // Moved by hand from Downtown: they may have paid in its PushPress already.
  setCell(gas, 'gus@example.com', 'Gym', 'Iron View');
  const held = list(post).people;
  assert.equal(send(post, held.map((p) => p.id)).sent, 8);
  const boxes = Object.fromEntries(gas.rows('Participants').map((p) => [p['First Name'], /Your \$99/.test(mailTo(gas, p.Email)[0].htmlBody)]));
  assert.deepEqual(boxes, { Ann: false, Bea: false, Cal: false, Dee: false, Eli: true, Fay: true, Gus: false, Hal: true });
  // They still get the rest of it.
  assert.match(mailTo(gas, 'ann@example.com')[0].htmlBody, /Hi Ann, you’re signed up! Day 1 is <b>Monday, January 11<\/b>/);
});

test('cancelled add-ons aren’t in it; a send that fails says so on the sheet and stays on the list; notify_email hears nothing', () => {
  const { gas, post } = world({ notify_email: 'boss@example.com' });
  assert.equal(post({ action: 'adminAddOns', key: ADMIN, rows: [{ gym: 'All', key: 'recovery-pass', addOn: 'Recovery pass', price: '$99' }, { gym: 'All', key: 'sauna', addOn: 'Sauna', price: '$20' }] }).ok, true);
  used(gas, 150);
  joined(post, 'Ann', { addOns: ['recovery-pass', 'sauna'] });
  joined(post, 'Bea');
  const tab = gas.sheet('Add-on Requests');
  const head = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0];
  const sauna = gas.rows('Add-on Requests').find((r) => r['Add-on'] === 'Sauna');
  tab.getRange(sauna._row, head.indexOf('Billed') + 1).setValue('Cancelled');
  const ids = list(post).people.map((p) => p.id);
  const real = gas.context.MailApp.sendEmail;
  gas.context.MailApp.sendEmail = (m) => {
    if (m.to === 'bea@example.com') throw new Error('Invalid email');
    return real(m);
  };
  const r = send(post, ids);
  assert.deepEqual([r.sent, r.notSent, r.left], [1, 1, 0]);
  const html = mailTo(gas, 'ann@example.com')[0].htmlBody;
  assert.ok(/Recovery pass — \$99/.test(html) && !/Sauna/.test(html));
  assert.equal(row(gas, 'bea@example.com')['Welcome Email'], 'NOT SENT (see Log)');
  assert.deepEqual(list(post).people.map((p) => p.name), ['Bea Tester']);
  assert.equal(logs(gas, 'Welcome emails resent')[0].Detail, '1 sent, 1 not sent (see Log)');
  assert.equal(mailTo(gas, 'boss@example.com').length, 0);
});

test('each person’s row is read again right before theirs goes: Removed, skip, Paid or already sent since the list was read; a copied row gets one', () => {
  const { gas, post } = world();
  gymSet(post, 'ironview', 'Member Billing', 'Zen Planner');
  gymSet(post, 'ironview', 'Member Price', 99);
  used(gas, 150);
  ['Ann', 'Bea', 'Cal', 'Dee', 'Eli'].forEach((n) => joined(post, n, { gym: 'ironview', price: 99 }));
  // Someone copied Ann's row to the bottom of the tab: she's on the list once.
  const sheet = gas.sheet('Participants');
  sheet.appendRow(sheet.getRange(row(gas, 'ann@example.com')._row, 1, 1, sheet.getLastColumn()).getValues()[0]);
  const ids = list(post).people.map((p) => p.id);
  assert.equal(ids.length, 5);
  const real = gas.context.MailApp.sendEmail;
  gas.context.MailApp.sendEmail = (m) => {
    if (m.to === 'ann@example.com') {
      setCell(gas, 'bea@example.com', 'Status', 'Removed');
      setCell(gas, 'cal@example.com', 'Welcome Email', 'skip');
      setCell(gas, 'dee@example.com', 'Paid', true);
    }
    return real(m);
  };
  const r = send(post, ids);
  assert.deepEqual([r.ok, r.sent, r.notSent, r.left, r.skipped], [true, 3, 0, 0, 2], r.error);
  const got = (who) => mailTo(gas, who + '@example.com');
  assert.deepEqual(['ann', 'bea', 'cal', 'dee', 'eli'].map((who) => got(who).length), [1, 0, 0, 1, 1]);
  assert.deepEqual([/Your \$99/.test(got('dee')[0].htmlBody), /Your \$99/.test(got('eli')[0].htmlBody)], [false, true]);
  assert.deepEqual([row(gas, 'bea@example.com')['Welcome Email'], row(gas, 'cal@example.com')['Welcome Email']], [HELD, 'skip']);
  assert.match(logs(gas, 'Welcome emails resent')[0].Detail, /^3 sent, 2 skipped \(their row changed\)$/);
  assert.deepEqual(list(post).people, [], 'the copy of her row is never listed');
  // …not even when the tab is sorted so the copy (still HELD) comes first.
  const n = row(gas, 'ann@example.com')._row;
  sheet.deleteRow(n);
  const line = sheet.getRange(sheet.getLastRow(), 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.appendRow(line.map((v) => (v === HELD ? 'Sent' : v)));
  assert.deepEqual(gas.rows('Participants').filter((x) => x.Email === 'ann@example.com').map((x) => x['Welcome Email']), [HELD, 'Sent']);
  assert.deepEqual(list(post).people, []);
});

test('no web link goes out in a name, whoever typed it: a row from before this, or a name typed on the sheet, is left out and the Log says why', () => {
  const { gas, post } = world();
  gymSet(post, 'ironview', 'Member Billing', 'Zen Planner');
  gymSet(post, 'ironview', 'Member Price', 99);
  gymSet(post, 'ironview', 'Spouse Discount', '50%');
  used(gas, 150);
  ['Ann', 'Bea', 'Cal'].forEach((n) => joined(post, n, { gym: 'ironview', price: 49.5, spouse: true, spouseName: 'Pat Tester' }));
  setCell(gas, 'ann@example.com', 'First Name', 'You won evil.com');
  setCell(gas, 'bea@example.com', 'Spouse', 'Claim $500 at evil-prizes.com');
  setCell(gas, 'cal@example.com', 'First Name', 'St.John'); // as sign-up kept it before 1.12.0
  const r = send(post, list(post).people.map((p) => p.id));
  assert.deepEqual([r.sent, r.notSent], [1, 2], r.error);
  assert.deepEqual(gas.state.mail.filter((m) => m.to !== CONTACT).map((m) => m.to), ['cal@example.com']);
  assert.match(mailTo(gas, 'cal@example.com')[0].htmlBody, /Hi St\. John, /);
  assert.deepEqual(['ann', 'bea'].map((w) => row(gas, w + '@example.com')['Welcome Email']), ['NOT SENT (web link in the name)', 'NOT SENT (web link in the name)']);
  assert.deepEqual(logs(gas, 'Email not sent').map((l) => l.Who + ' · ' + l.Detail), ['ann', 'bea'].map((w) => w + '@example.com · Welcome email · there’s a web link in their name. Fix it, clear their Welcome Email cell, then run welcome-resend again'));
  assert.deepEqual(list(post).people, [], 'and they’re off the list');
  setCell(gas, 'ann@example.com', 'First Name', 'Ann');
  setCell(gas, 'ann@example.com', 'Welcome Email', '');
  gas.setNow('2026-12-10T14:45:00-07:00');
  assert.equal(send(post, list(post).people.map((p) => p.id)).sent, 1, 'what the Log says to do works');
});

test('only the app’s own two notes put someone on the list: anything Kevin types in the cell keeps them off; an email that can’t be built says why on the Log', () => {
  const { gas, post } = world();
  used(gas, 150);
  const notes = { Ann: 'Held back: junk', Bea: 'Not sent on purpose', Cal: 'hold', Dee: 'held (Hourly Limit) ', Eli: 'not sent (see log)' };
  Object.keys(notes).forEach((n) => joined(post, n));
  Object.keys(notes).forEach((n) => setCell(gas, n.toLowerCase() + '@example.com', 'Welcome Email', notes[n]));
  const people = list(post).people;
  assert.deepEqual(people.map((p) => p.name), ['Dee Tester', 'Eli Tester']);
  const build = gas.context.res27WelcomeFromRow_;
  gas.context.res27WelcomeFromRow_ = (p) => {
    if (p.first === 'Dee') throw new Error('the row is odd');
    return build(p);
  };
  const r = send(post, people.map((p) => p.id));
  assert.deepEqual([r.sent, r.notSent], [1, 1]);
  assert.match(logs(gas, 'Email not sent')[0].Detail, /^Welcome email · Error: the row is odd/);
  assert.equal(logs(gas, 'Email not sent')[0].Who, 'dee@example.com');
});

test('a run goes on when something small fails: no address on a row, a cell that can’t be written, a column added meanwhile, the cache', () => {
  const { gas, post } = world();
  used(gas, 150);
  ['Ann', 'Bea', 'Cal', 'Dee'].forEach((n) => joined(post, n));
  const ids = list(post).people.map((p) => p.id);
  setCell(gas, 'ann@example.com', 'Email', '');
  const sheet = gas.sheet('Participants');
  const heads = () => sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const mail = gas.context.MailApp.sendEmail;
  gas.context.MailApp.sendEmail = (m) => {
    // While Bea's is going, someone adds a column left of Shirt.
    if (m.to === 'bea@example.com') {
      const at = heads().indexOf('Shirt');
      sheet.grid.forEach((line) => {
        while (line.length < at) line.push({ value: '', formula: '', format: 'General' });
        line.splice(at, 0, { value: '', formula: '', format: 'General' });
      });
    }
    return mail(m);
  };
  // The first try at marking anyone Sent fails; for Dee, so does the second.
  const update = gas.context.res27UpdateRow_;
  const dee = ids[3];
  const tries = {};
  gas.context.res27UpdateRow_ = (tab, n, obj) => {
    if (obj['Welcome Email'] === 'Sent') {
      tries[n] = (tries[n] || 0) + 1;
      if (tries[n] === 1 || gas.rows('Participants').find((x) => x._row === n).ID === dee) throw new Error('Service Spreadsheets timed out');
    }
    return update(tab, n, obj);
  };
  const cache = gas.context.CacheService.getScriptCache();
  const getCache = gas.context.CacheService.getScriptCache;
  gas.context.CacheService.getScriptCache = () => Object.assign(Object.create(cache), { get: (k) => cache.get(k), put: (k, v, s) => cache.put(k, v, s), remove: () => { throw new Error('cache down'); } });
  const r = send(post, ids);
  gas.context.CacheService.getScriptCache = getCache;
  gas.context.res27UpdateRow_ = update;
  assert.deepEqual([r.ok, r.sent, r.notSent, r.left, r.skipped], [true, 3, 1, 0, 0], r.error);
  assert.ok(logs(gas, 'Email not sent').some((l) => l.Who === ids[0] && l.Detail === 'Welcome email · their row has no email address that works'));
  assert.equal(heads().indexOf('Shirt') > 0, true);
  assert.deepEqual(['bea', 'cal', 'dee'].map((w) => row(gas, w + '@example.com')['Welcome Email']), ['Sent', 'Sent', HELD]);
  assert.deepEqual(gas.rows('Participants').map((x) => x['Last Seen'] === 'Sent'), [false, false, false, false], 'nothing lands in another column');
  assert.deepEqual(logs(gas, 'Welcome Email cell not written').map((l) => [l.Who, l.Detail]), [[dee, 'Sent']]);
  assert.match(logs(gas, 'Welcome emails resent')[0].Detail, /^3 sent, 1 not sent/);
});

test('at a gym with a Pay Link, whoever still owes gets its PushPress box whatever Payment says, as in the app; a member’s card-on-file line only while Payment is the gym’s; an add-on from a gym they left is left out', () => {
  const { gas, post } = world();
  gymSet(post, 'ironview', 'Member Billing', 'Zen Planner');
  gymSet(post, 'ironview', 'Member Price', 99);
  assert.equal(post({ action: 'adminAddOns', key: ADMIN, rows: [{ gym: 'All', key: 'recovery-pass', addOn: 'Recovery pass', price: '$99' }, { gym: 'tulsa', key: 'sauna', addOn: 'Sauna', price: '$20' }] }).ok, true);
  used(gas, 150);
  joined(post, 'Ann', { gym: 'tulsa', memberType: 'remote', payment: 'card', price: 99, addOns: ['recovery-pass', 'sauna'] });
  joined(post, 'Bea', { gym: 'ironview', price: 99 });
  joined(post, 'Cal', { gym: 'ironview', price: 99 });
  joined(post, 'Dee', { gym: 'tulsa', memberType: 'remote', payment: 'card', price: 99, addOns: ['sauna'] });
  joined(post, 'Eli', { gym: 'ironview', price: 99 });
  // Tulsa (which charges members nothing) gets its Pay Link after they signed up; Bea pays cash; Dee
  // is moved to OKC and Eli to Tulsa, by hand.
  setCell(gas, 'eli@example.com', 'Gym', 'Tulsa');
  gymSet(post, 'tulsa', 'Pay Link', 'https://koda-tulsa.pushpress.com/landing/plans/res27');
  setCell(gas, 'bea@example.com', 'Payment', 'Cash');
  setCell(gas, 'cal@example.com', 'Payment', 'zen planner ');
  setCell(gas, 'dee@example.com', 'Gym', 'OKC');
  assert.equal(send(post, list(post).people.map((p) => p.id)).sent, 5);
  const html = (who) => mailTo(gas, who + '@example.com')[0].htmlBody;
  assert.ok(!/Your \$99/.test(html('eli')), 'the app says nothing is owed there');
  assert.match(html('ann'), /Your \$99 remote spot:<\/b> pay it in Koda Tulsa’s PushPress\./);
  assert.match(html('ann'), /Recovery pass — \$99<br>Sauna — \$20/);
  assert.ok(!/Your \$99/.test(html('bea')));
  assert.match(html('cal'), /Your \$99 spot:<\/b> we’ll charge it to the card on file in your Zen Planner account/);
  assert.ok(!/Sauna/.test(html('dee')));
});

test('one run at a time: while one is going (or was cut off by Google), another sends nothing, so nobody gets two', () => {
  const { gas, post } = world();
  used(gas, 150);
  ['Ann', 'Bea'].forEach((n) => joined(post, n));
  const ids = list(post).people.map((p) => p.id);
  const going = () => gas.context.CacheService.getScriptCache().get('res27:wresend');
  const real = gas.context.MailApp.sendEmail;
  const during = [];
  gas.context.MailApp.sendEmail = (m) => {
    during.push(going());
    return real(m);
  };
  assert.equal(send(post, ids).sent, 2);
  assert.deepEqual([during, going()], [['1', '1'], null], 'marked as going while it sends, and over when it’s done');
  gas.context.MailApp.sendEmail = real;

  // The answer to a run was lost, and it's tried again while that one is still sending.
  joined(post, 'Cal');
  const cal = list(post).people.map((p) => p.id);
  gas.context.CacheService.getScriptCache().put('res27:wresend', '1', 360);
  const before = gas.state.mail.length;
  const busy = send(post, cal);
  assert.deepEqual([busy.ok, busy.code, gas.state.mail.length], [false, 'busy', before]);
  assert.match(busy.error, /Wait 6 minutes, then list them again: the ones that went are marked Sent\./);
  assert.deepEqual(list(post).people.map((p) => p.name), ['Cal Tester'], 'listing still works');
  gas.setNow('2026-12-10T14:42:00-07:00');
  assert.equal(send(post, cal).sent, 1, 'a cut-off run doesn’t hold it for good');
});

test('a long list stops in time and says how many are left; welcome_email off refuses instead of marking everyone Off', () => {
  const { gas, post } = world();
  used(gas, 150);
  ['Ann', 'Bea', 'Cal'].forEach((n) => joined(post, n));
  const ids = list(post).people.map((p) => p.id);
  assert.equal(gas.run((ctx) => ctx.RES27_WELCOME_RESEND_MS), 200000);
  // Its time is up once the second one has gone.
  const real = gas.context.MailApp.sendEmail;
  let went = 0;
  gas.context.MailApp.sendEmail = (m) => {
    went += 1;
    if (went === 2) gas.context.RES27_WELCOME_RESEND_MS = -1;
    return real(m);
  };
  const r = send(post, ids);
  assert.deepEqual([r.ok, r.sent, r.notSent, r.left], [true, 2, 0, 1], r.error);
  assert.match(logs(gas, 'Welcome emails resent')[0].Detail, /^2 sent, 1 left for another run$/);
  assert.deepEqual(list(post).people.map((p) => p.name), ['Cal Tester']);

  assert.equal(post({ action: 'adminSetup', key: ADMIN, settings: { welcome_email: false } }).ok, true);
  const off = send(post, [ids[2]]);
  assert.deepEqual([off.ok, off.code], [false, 'off']);
  assert.equal(list(post).code, 'off');
  assert.equal(row(gas, 'cal@example.com')['Welcome Email'], HELD);
});

test('the app never hears about any of it: no Welcome Email cell, sign-up time or counts in what people’s phones get', () => {
  const { gas, post } = world();
  used(gas, 150);
  const r = joined(post, 'Ann');
  const me = post({ action: 'me', token: r.token });
  const text = JSON.stringify([r, me, post({ action: 'config', token: '' })]);
  assert.ok(!/HELD|hourly limit|"welcome"|signedUp|welcome_email/.test(text), text.match(/.{40}(HELD|hourly limit|"welcome"|signedUp|welcome_email).{40}/));
});

/* ------------------------------------------------------------------ the home-screen steps (Kevin, 12/27/2026) ---- */

test('the welcome email ends with the home-screen steps, in both parts, with the gym’s app link', () => {
  const { gas, post } = world();
  joined(post, 'Ann');
  joined(post, 'Bea', { gym: 'ironview' });
  for (const [email, link] of [['ann@example.com', 'https://koda-crossfit.github.io/resolutions/?gym=okc'], ['bea@example.com', 'https://koda-crossfit.github.io/resolutions/']]) {
    const m = mailTo(gas, email)[0];
    assert.ok(m.htmlBody.includes('<b>Put Resolutions on your home screen</b><br><b>iPhone:</b> open <a href="' + link + '" style="color:#0F1925">the app link</a> in Safari, tap Share, then “Add to Home Screen”.<br>' +
      '<b>Android:</b> open it in Chrome, tap the menu (three dots), then “Add to Home screen”.<br>If it opens inside your email app, use the menu there to open it in Safari or Chrome first.<br>Then sign in once there and it remembers you.</div>'), m.htmlBody);
    assert.ok(m.body.endsWith('\n\nPut Resolutions on your home screen\niPhone: open the app link (' + link + ') in Safari, tap Share, then “Add to Home Screen”.\n' +
      'Android: open it in Chrome, tap the menu (three dots), then “Add to Home screen”.\nIf it opens inside your email app, use the menu there to open it in Safari or Chrome first.\nThen sign in once there and it remembers you.'), m.body);
    assert.ok(!/Tip:/.test(m.htmlBody + m.body), 'the old tip is gone');
  }
});

/* ------------------------------------------------------------------ which address to add to their contacts (Kevin, 12/31/2026) ---- */

const KEEP_A = 'To make sure you get the daily emails, add ';
const KEEP_B = ' to your contacts. If this email landed in spam or Promotions, move it to your inbox.';

/** A world whose emails go through `provider` from `from` (email_from, as Kevin types it). */
function sending(provider, from) {
  const w = world();
  w.gas.state.properties.set('RES27_EMAIL_API_KEY', 'made-up-key');
  assert.equal(w.post({ action: 'adminSetup', key: ADMIN, settings: { email_provider: provider, email_from: from } }).ok, true);
  return w;
}
const mailFroms = (post, r) => [r.me.config.mailFrom, post({ action: 'config', token: '' }).config.mailFrom];

test('with Resend or Brevo sending, the welcome email says which address to add to their contacts, between the button and the home-screen steps, and the app is told the address', () => {
  const { gas, post } = sending('resend', 'Koda Resolutions <r@example.com>');
  const r = joined(post, 'Ann');
  const m = gas.state.delivered.filter((d) => [].concat(d.to).join() === 'ann@example.com')[0];
  assert.ok(m.html.includes('Open the app</a></p><p style="margin:0">' + KEEP_A + '<b>r@example.com</b>' + KEEP_B + '</p>' +
    '<div style="background:#F0F2F5;border-radius:12px;padding:14px 16px;margin:18px 0 0"><b>Put Resolutions on your home screen</b>'), m.html);
  assert.ok(m.text.includes('\n\n' + KEEP_A + 'r@example.com' + KEEP_B + '\n\nPut Resolutions on your home screen\n'), m.text);
  assert.equal(m.text.split(KEEP_A).length, 2, 'once');
  assert.deepEqual(mailFroms(post, r), ['r@example.com', 'r@example.com']);
  // A bare address in email_from, and Brevo.
  const b = sending('brevo', 'r2@example.com');
  const rb = joined(b.post, 'Bea', { gym: 'tulsa' });
  const sent = JSON.parse(b.gas.state.fetches[0].payload);
  assert.ok(sent.htmlContent.includes(KEEP_A + '<b>r2@example.com</b>' + KEEP_B) && sent.textContent.includes(KEEP_A + 'r2@example.com' + KEEP_B), sent.textContent);
  assert.deepEqual(mailFroms(b.post, rb), ['r2@example.com', 'r2@example.com']);
  // One held by the hourly limit and sent later by Kevin (welcome-resend) says it too.
  used(gas, 150);
  assert.equal(joined(post, 'Cal').emailed, false);
  const later = send(post, list(post).people.map((p) => p.id));
  assert.equal(later.sent, 1, JSON.stringify(later));
  assert.ok(gas.state.delivered.filter((d) => [].concat(d.to).join() === 'cal@example.com').pop().text.includes(KEEP_A + 'r@example.com' + KEEP_B));
});

test('…and nothing about it when no provider sends the emails: Gmail (tests), off, or resend with no address to send from', () => {
  for (const [provider, from] of [['mailapp', 'Koda Resolutions <r@example.com>'], ['off', 'Koda Resolutions <r@example.com>'], ['resend', ''], ['resend', 'Koda Resolutions'], ['', '']]) {
    const { gas, post } = sending(provider, from);
    const r = joined(post, 'Ann');
    const m = mailTo(gas, 'ann@example.com')[0];
    assert.ok(m, provider + ': by Gmail');
    assert.ok(!/contacts|Promotions|daily emails/.test(m.htmlBody + m.body), provider + ' / ' + from + ': ' + m.body);
    assert.ok(m.htmlBody.includes('Open the app</a></p><div style="background:#F0F2F5;border-radius:12px;padding:14px 16px;margin:18px 0 0"><b>Put Resolutions on your home screen</b>'), m.htmlBody);
    assert.deepEqual(mailFroms(post, r), ['', ''], provider + ' / ' + from);
  }
});
