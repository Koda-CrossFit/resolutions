'use strict';

/**
 * Per-gym pay links and one-team gyms (backend 1.10.0). Kevin, 12/8/2026: "each gym's PushPress link
 * is how people there pay the $99", and "Downtown, OKC, Norman, Native are one team each". A gym's
 * Pay Link (Gyms tab) makes PushPress the only way to pay there, members and remote alike; One Team
 * puts everyone at the gym on "Team <short name>" unless their Team is typed.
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
const SETUP = { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] };
const NOW = '2026-12-08T10:00:00-07:00'; // before Day 1 (Jan 11, 2027)
const PAY = 'https://koda-downtown.pushpress.com/landing/plans/res27';
const NORMAN_PAY = 'https://koda-norman.pushpress.com/landing/events/res27';
const NOTE = 'PushPress adds 8.25% sales tax ($107.17 total).';

function world(settings, at) {
  const gas = createGas();
  gas.setNow(at || NOW);
  const post = (body) => gas.post(Object.assign({ type: 'res27' }, body));
  const setup = post({ action: 'adminSetup', key: ADMIN, days: DAYS, settings: Object.assign({ welcome_email: false, contact_email: 'hello@example.com' }, settings || {}) });
  assert.equal(setup.ok, true, setup.error);
  return { gas, post };
}

function gymSet(post, gym, column, value) {
  return post({ action: 'adminGymSet', key: ADMIN, gym, column, value });
}

/** Downtown as Kevin will set it up: its PushPress link and note first, then the $99 for members. */
function downtownPricing(post) {
  for (const [column, value] of [['Pay Link', PAY], ['Pay Note', NOTE], ['Member Price', '99']]) {
    const r = gymSet(post, 'downtown', column, value);
    assert.equal(r.ok, true, r.error);
  }
}

/** A sign-up as today's page sends it at Downtown (PushPress, the $99 it showed). */
function signUp(post, first, extra) {
  return post(Object.assign({
    action: 'register', gym: 'downtown', memberType: 'member', payment: 'pushpress', price: 99, first, last: 'Payer', email: first.toLowerCase() + '@example.com',
    phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'M', setup: SETUP,
  }, extra || {}));
}

function joined(post, first, extra) {
  const r = signUp(post, first, extra);
  assert.equal(r.ok, true, r.error);
  return r;
}

function row(gas, email) {
  return gas.rows('Participants').find((r) => r.Email === email);
}

function gymRow(gas, id) {
  return gas.rows('Gyms').find((r) => r.Gym === id);
}

function headers(gas, tab) {
  const sheet = gas.sheet(tab);
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
}

/** A cell typed by hand: on Participants by email, or on Gyms by gym id. */
function setCell(gas, tab, key, header, value) {
  const sheet = gas.sheet(tab);
  const values = sheet.getDataRange().getValues();
  const head = values[0];
  const at = values.findIndex((r) => r[head.indexOf(tab === 'Gyms' ? 'Gym' : 'Email')] === key);
  assert.ok(at > 0, 'no ' + tab + ' row for ' + key);
  sheet.getRange(at + 1, head.indexOf(header) + 1).setValue(value);
  gas.state.cache.clear();
}

const money = (r) => [r.Gym, r.Payment, r.Price, r.Paid];

/** A link as Gmail or a Google Doc hands it on: inside a Google redirect. */
const wrap = (url) => 'https://www.google.com/url?q=' + encodeURIComponent(url) + '&sa=D&source=editors&ust=1';

/* ------------------------------------------------------------------ links and the Gyms tab ---- */

test('links: one cleaner for Card URL, Pay Link and add-on links (https only, Google redirects unwrapped, nothing before the host); a Pay Link must be a pushpress.com address', () => {
  const { gas } = world();
  const clean = gas.run((ctx) => [
    'https://pay.example.com/iv',
    ' https://pay.example.com/iv?a=1#x ',
    'http://pay.example.com/iv',
    'javascript:alert(1)',
    'https://pay.example.com@evil.example.com/',
    'https://pay example.com/',
    'https://localhost/x',
    'https://www.google.com/url?q=https%3A%2F%2Fpay.example.com%2Fiv%3Fa%3D1&sa=D&ust=1',
    'https://www.google.com/url?sa=D&url=https://pay.example.com/x',
    'https://www.google.com/url?q=http%3A%2F%2Fpay.example.com',
    "'https://pay.example.com/iv",
    '',
    // An old Google search result: a blank q= before its url= (review, 12/8/2026).
    'https://www.google.com/url?sa=t&rct=j&q=&esrc=s&source=web&cd=1&url=https%3A%2F%2Fpay.example.com%2Fx&usg=AOv',
    // A search's q= that isn't a link, then the link.
    'https://www.google.com/url?q=koda+downtown&url=https%3A%2F%2Fpay.example.com%2Fx',
    // Wrapped twice (out of Gmail into a Doc, then out again) and three times: the link inside;
    // four times is refused, never stored still wrapped.
    wrap(wrap('https://pay.example.com/iv')),
    wrap(wrap(wrap('https://pay.example.com/iv'))),
    wrap(wrap(wrap(wrap('https://pay.example.com/iv')))),
    // An apostrophe (typed, or %27 in a wrapped link): the page drops those, so the server does too.
    "https://koda-downtown.pushpress.com/landing/plans/kevin's-plan",
    'https://www.google.com/url?q=https%3A%2F%2Fkoda-downtown.pushpress.com%2Flanding%2Fplans%2Fkevin%27s-plan&sa=D',
    'https://koda-downtown.pushpress.com/landing/plans/kevin%27s-plan',
  ].map(ctx.res27CleanLink_));
  assert.deepEqual(clean, ['https://pay.example.com/iv', 'https://pay.example.com/iv?a=1#x', '', '', '', '', '', 'https://pay.example.com/iv?a=1', 'https://pay.example.com/x', '', '', '',
    'https://pay.example.com/x', 'https://pay.example.com/x', 'https://pay.example.com/iv', 'https://pay.example.com/iv', '', '', '',
    'https://koda-downtown.pushpress.com/landing/plans/kevin%27s-plan']);
  const pay = gas.run((ctx) => [PAY, 'https://pay.example.com/iv', 'https://pushpress.com.evil.example/x', 'https://evilpushpress.com/x', 'https://KODA.PushPress.com:443/landing'].map(ctx.res27PayLink_));
  assert.deepEqual(pay, [PAY, '', '', '', 'https://KODA.PushPress.com:443/landing']);
});

test('the server and the page agree on links: whatever res27CleanLink_ keeps, the page’s own check (httpsOnly in assets/app.js) keeps as it is, and what the page drops the server drops', () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8');
  const fn = /function httpsOnly\(v\) \{[^\n]*\}/.exec(src);
  assert.ok(fn, 'assets/app.js has httpsOnly on one line');
  const httpsOnly = vm.runInNewContext('(' + fn[0] + ')');
  const links = [
    PAY, NORMAN_PAY, 'https://pay.example.com/iv?a=1#x', 'HTTPS://pay.example.com/x',
    "https://koda-downtown.pushpress.com/landing/plans/kevin's-plan",
    'https://koda-downtown.pushpress.com/landing/plans/kevin%27s-plan',
    'https://pay.example.com/a"b', 'https://pay.example.com/<b>', 'https://pay.example.com/a b', 'https://pay.example.com/a\\b',
    'http://pay.example.com/x', 'javascript:alert(1)', 'https://pay.example.com@evil.example.com/', ' https://pay.example.com/iv ',
  ];
  const wrapped = [
    'https://www.google.com/url?q=https%3A%2F%2Fkoda-downtown.pushpress.com%2Flanding%2Fplans%2Fkevin%27s-plan&sa=D',
    'https://www.google.com/url?q=https%3A%2F%2Fpay.example.com%2Fa%22b&sa=D',
    'https://www.google.com/url?sa=t&q=&url=https%3A%2F%2Fpay.example.com%2Fx',
    wrap(wrap(PAY)), wrap(wrap(wrap(wrap(PAY)))),
  ];
  const { gas } = world();
  const server = gas.run((ctx) => links.concat(wrapped).map(ctx.res27CleanLink_));
  links.concat(wrapped).forEach((link, i) => {
    assert.equal(httpsOnly(server[i]), server[i], 'the page keeps what the server keeps: ' + link);
    if (i < links.length && !httpsOnly(link)) assert.equal(server[i], '', 'the server drops what the page drops: ' + link);
  });
  assert.deepEqual(server.map(Boolean), [true, true, true, true, false, true, false, false, false, false, false, false, false, true, false, false, true, true, false]);
});

test('a gym with a Pay Link: config gives payLink and payNote and no Venmo, Zelle or card there; a Pay Link typed wrong is ignored (the gym pays as before) and the summary says invalid', () => {
  const { gas, post } = world();
  assert.equal(gymSet(post, 'downtown', 'Venmo', '@koda-downtown').ok, true);
  assert.equal(gymSet(post, 'downtown', 'Card URL', 'https://pay.example.com/dt').ok, true);
  downtownPricing(post);
  const dt = post({ action: 'config' }).config.gyms.find((g) => g.id === 'downtown');
  assert.deepEqual([dt.payLink, dt.payNote, dt.venmo, dt.zelle, dt.cardUrl, dt.memberPrice, dt.oneTeam, dt.addOns], [PAY, NOTE, '', '', '', 99, false, []]);
  assert.deepEqual(post({ action: 'adminSummary', key: ADMIN }).gyms.map((g) => [g.id, g.payLink]),
    [['ironview', ''], ['okc', ''], ['native', ''], ['norman', ''], ['downtown', 'set'], ['tulsa', '']]);

  // Typed on the tab by hand: an http link, one that isn't PushPress's, one with an apostrophe.
  for (const typed of ['http://koda-downtown.pushpress.com/landing', 'https://pay.example.com/dt', "https://koda-downtown.pushpress.com/landing/kevin's-plan"]) {
    setCell(gas, 'Gyms', 'downtown', 'Pay Link', typed);
    const after = post({ action: 'config' }).config.gyms.find((g) => g.id === 'downtown');
    assert.deepEqual([after.payLink, after.venmo, after.cardUrl], ['', '@koda-downtown', 'https://pay.example.com/dt'], 'the gym pays as before: ' + typed);
    assert.equal(post({ action: 'adminSummary', key: ADMIN }).gyms.find((g) => g.id === 'downtown').payLink, 'invalid');
  }
  // The page drops a link with an apostrophe too, so a sign-up there goes through the old way
  // instead of being sent back to reload, again and again (review, 12/8/2026).
  const venmo = signUp(post, 'Quinn', { memberType: 'remote', payment: 'venmo' });
  assert.equal(venmo.ok, true, venmo.error);
  assert.deepEqual(money(row(gas, 'quinn@example.com')), ['Downtown', 'Venmo', 99, '']);
  // A Card URL typed as http (or wrapped by Google) on the tab: no button, or the link inside.
  setCell(gas, 'Gyms', 'okc', 'Card URL', 'http://pay.example.com/okc');
  assert.equal(post({ action: 'config' }).config.gyms.find((g) => g.id === 'okc').cardUrl, '');
  setCell(gas, 'Gyms', 'okc', 'Card URL', 'https://www.google.com/url?q=https%3A%2F%2Fpay.example.com%2Fokc&sa=D');
  assert.equal(post({ action: 'config' }).config.gyms.find((g) => g.id === 'okc').cardUrl, 'https://pay.example.com/okc');
});

test('gym-set: Pay Link and Card URL go in clean or are refused (a Google redirect is unwrapped), One Team is TRUE or FALSE, Pay Note up to 100; Member Price needs a Pay Link or Member Billing first', () => {
  const { gas, post } = world();
  assert.equal(gymSet(post, 'downtown', 'Pay Link', 'http://koda-downtown.pushpress.com/x').code, 'value');
  const notPushPress = gymSet(post, 'downtown', 'Pay Link', 'https://pay.example.com/dt');
  assert.equal(notPushPress.code, 'value');
  assert.match(notPushPress.error, /PushPress checkout link/);
  assert.equal(gymSet(post, 'downtown', 'Card URL', 'javascript:alert(1)').code, 'value');
  assert.equal(gymRow(gas, 'downtown')['Pay Link'], '', 'nothing written');
  const wrapped = gymSet(post, 'downtown', 'Pay Link', 'https://www.google.com/url?q=' + encodeURIComponent(PAY) + '&sa=D&source=docs');
  assert.deepEqual([wrapped.ok, wrapped.unwrapped, wrapped.value, wrapped.now.payLink], [true, true, PAY, PAY]);
  assert.equal(gymRow(gas, 'downtown')['Pay Link'], PAY, 'stored clean');
  assert.equal(gymSet(post, 'downtown', 'Pay Link', PAY).unwrapped, undefined);
  const card = gymSet(post, 'okc', 'Card URL', 'https://www.google.com/url?q=https%3A%2F%2Fpay.example.com%2Fokc&sa=D');
  assert.deepEqual([card.ok, card.unwrapped, gymRow(gas, 'okc')['Card URL']], [true, true, 'https://pay.example.com/okc']);
  // Wrapped twice, or an old search result's url= after a blank q=: stored clean as well. An
  // apostrophe, typed or as %27 in a wrapped link, is refused (the page would drop that link).
  const twice = gymSet(post, 'downtown', 'Pay Link', wrap(wrap(PAY)));
  assert.deepEqual([twice.ok, twice.unwrapped, twice.value, gymRow(gas, 'downtown')['Pay Link']], [true, true, PAY, PAY]);
  const search = gymSet(post, 'okc', 'Card URL', 'https://www.google.com/url?sa=t&rct=j&q=&esrc=s&url=https%3A%2F%2Fpay.example.com%2Fokc2&usg=AOv');
  assert.deepEqual([search.ok, search.unwrapped, gymRow(gas, 'okc')['Card URL']], [true, true, 'https://pay.example.com/okc2']);
  assert.equal(gymSet(post, 'okc', 'Card URL', wrap(wrap(wrap(wrap('https://pay.example.com/okc3'))))).code, 'value', 'four wraps deep');
  for (const quoted of ["https://koda-downtown.pushpress.com/landing/plans/kevin's-plan", 'https://www.google.com/url?q=https%3A%2F%2Fkoda-downtown.pushpress.com%2Flanding%2Fplans%2Fkevin%27s-plan&sa=D']) {
    assert.equal(gymSet(post, 'downtown', 'Pay Link', quoted).code, 'value', quoted);
  }
  assert.deepEqual([gymRow(gas, 'downtown')['Pay Link'], gymRow(gas, 'okc')['Card URL']], [PAY, 'https://pay.example.com/okc2'], 'nothing changed');

  // Member Price: never at a gym with no way to pay it (members would be told it's charged somewhere).
  const refused = gymSet(post, 'norman', 'Member Price', '99');
  assert.equal(refused.code, 'value');
  assert.match(refused.error, /^Set the gym’s Pay Link \(or Member Billing\) first/);
  assert.equal(gymRow(gas, 'norman')['Member Price'], '');
  assert.equal(gymSet(post, 'downtown', 'Member Price', '99').ok, true, 'Downtown has its Pay Link');
  assert.equal(gymSet(post, 'norman', 'Member Billing', 'Zen Planner').ok, true);
  assert.equal(gymSet(post, 'norman', 'Member Price', '99').ok, true, 'or Member Billing');
  assert.equal(gymSet(post, 'norman', 'Member Price', '').ok, true, 'clearing it is always fine');
  // Clearing the one a Member Price relies on: done, with a warning.
  const cleared = gymSet(post, 'downtown', 'Pay Link', '');
  assert.equal(cleared.ok, true, cleared.error);
  assert.match(cleared.warning, /^Downtown still has a Member Price, but now no Pay Link or Member Billing/);
  assert.equal(gymSet(post, 'norman', 'Member Billing', '').warning, undefined, 'Norman has no Member Price now');

  // One Team: TRUE, FALSE, yes, no or blank.
  assert.equal(gymSet(post, 'okc', 'One Team', 'maybe').code, 'value');
  assert.deepEqual(['yes', 'FALSE', 'true', 'No', ''].map((v) => {
    assert.equal(gymSet(post, 'okc', 'One Team', v).ok, true);
    return [gymRow(gas, 'okc')['One Team'], post({ action: 'config' }).config.gyms[1].oneTeam];
  }), [['TRUE', true], ['FALSE', false], ['TRUE', true], ['FALSE', false], ['', false]]);
  // Pay Note: shown under every PushPress button, so one short line.
  assert.equal(gymSet(post, 'downtown', 'Pay Note', 'x'.repeat(101)).code, 'value');
  assert.equal(gymSet(post, 'downtown', 'Pay Note', NOTE).now.payNote, NOTE);
  const log = gas.rows('Log').filter((l) => l.What === 'Gyms tab').map((l) => l.Detail);
  assert.ok(log.includes('Downtown · Pay Link: (blank) → ' + PAY), JSON.stringify(log));
});

/* ------------------------------------------------------------------ signing up and paying ---- */

test('signing up at a gym with a Pay Link: members and remote people pay by PushPress (Payment PushPress, its price, Paid blank); another way, or an old page, reloads', () => {
  const { gas, post } = world({ welcome_email: true, notify_email: 'notify@example.com' });
  downtownPricing(post);
  // A page from before the Pay Link (or with another way picked) is sent back to reload...
  for (const extra of [{ payment: undefined }, { memberType: 'remote', payment: 'venmo' }, { memberType: 'remote', payment: 'card' }]) {
    const r = signUp(post, 'Old', extra);
    assert.equal(r.code, 'reload', JSON.stringify(extra));
    assert.equal(r.error, 'Sign-up changed since this page loaded. Reload the page, then sign up again (your answers are saved).');
  }
  // ...and so is PushPress where there's no Pay Link (OKC), while a real way to pay there still works.
  assert.equal(signUp(post, 'Old', { gym: 'okc', memberType: 'remote' }).code, 'reload');
  assert.equal(signUp(post, 'Old', { gym: 'okc', memberType: 'remote', payment: 'zelle' }).error, 'Choose how you’d like to pay.', 'OKC has no Zelle');
  assert.equal(row(gas, 'old@example.com'), undefined);

  const m = joined(post, 'Mia');
  assert.deepEqual([...money(row(gas, 'mia@example.com')), row(gas, 'mia@example.com').Type], ['Downtown', 'PushPress', 99, '', 'Member']);
  assert.deepEqual([m.me.person.payment, m.me.person.paid, m.me.person.price, m.me.payUrl], ['PushPress', false, 99, '']);
  const rex = joined(post, 'Rex', { memberType: 'remote' });
  assert.deepEqual([...money(row(gas, 'rex@example.com')), row(gas, 'rex@example.com').Type], ['Downtown', 'PushPress', 99, '', 'Remote']);
  assert.deepEqual([rex.me.person.paid, rex.me.payUrl], [false, ''], 'no Venmo link at a PushPress gym');
  const log = gas.rows('Log').filter((l) => l.What === 'Signed up').map((l) => l.Detail);
  assert.match(log[0], /^Member · \$99 by PushPress · /);
  assert.match(log[1], /^Remote · \$99 by PushPress · /);

  // The welcome email: the PushPress button (a Pay Note takes the amount off it), the note, no promises.
  const mail = gas.state.mail.find((x) => x.to === 'mia@example.com');
  assert.match(mail.htmlBody, /Your \$99 spot:<\/b> pay it in Koda Downtown’s PushPress\./);
  assert.ok(mail.htmlBody.includes('href="' + PAY + '"'));
  assert.match(mail.htmlBody, />Pay in PushPress<\/a>/);
  assert.ok(mail.htmlBody.includes(NOTE), 'the Pay Note under the button');
  assert.match(mail.htmlBody, /Already paid\? You’re all set\./);
  assert.ok(!/mark you paid|card on file/.test(mail.htmlBody));
  assert.match(gas.state.mail.find((x) => x.to === 'rex@example.com').htmlBody, /Your \$99 remote spot:<\/b> pay it in Koda Downtown’s PushPress\./);
  const notify = gas.state.mail.find((x) => x.to === 'notify@example.com' && /Mia Payer/.test(x.subject));
  assert.match(notify.htmlBody, /\$99 by PushPress/);

  // Without a Pay Note the button says the amount; a spouse's $49.50 isn't the plan's price, so
  // the gym sends its own link.
  for (const [column, value] of [['Pay Link', NORMAN_PAY], ['Member Price', '99'], ['Spouse Discount', '50%']]) assert.equal(gymSet(post, 'norman', column, value).ok, true);
  joined(post, 'Nia', { gym: 'norman' });
  const nia = gas.state.mail.find((x) => x.to === 'nia@example.com').htmlBody;
  assert.ok(nia.includes('href="' + NORMAN_PAY + '"'));
  assert.match(nia, />Pay \$99 in PushPress<\/a>/);
  joined(post, 'Sue', { gym: 'norman', price: 49.5, spouse: true, spouseName: 'Sam Payer' });
  const sue = gas.state.mail.find((x) => x.to === 'sue@example.com').htmlBody;
  assert.match(sue, /Your \$49\.50 spot:<\/b> Norman will send you a PushPress link for \$49\.50\./);
  assert.ok(!sue.includes(NORMAN_PAY));
  assert.deepEqual(money(row(gas, 'sue@example.com')), ['Norman', 'PushPress', 49.5, '']);
});

test('moves: what they owe follows a gym with a Pay Link, but someone who may have paid in PushPress already isn’t re-priced on a move away: a note, and priceCheck lists them until Paid is marked', () => {
  const { gas, post } = world();
  downtownPricing(post);
  for (const [column, value] of [['Member Billing', 'Zen Planner'], ['Member Price', '99']]) assert.equal(gymSet(post, 'ironview', column, value).ok, true);
  // An OKC remote paying by card moves to Downtown: PushPress there.
  const ola = joined(post, 'Ola', { gym: 'okc', memberType: 'remote', payment: 'card' });
  assert.deepEqual(money(row(gas, 'ola@example.com')), ['OKC', 'Credit Card', 99, '']);
  assert.equal(post({ action: 'setup', token: ola.token, gym: 'downtown' }).ok, true);
  assert.deepEqual(money(row(gas, 'ola@example.com')), ['Downtown', 'PushPress', 99, '']);
  // An OKC member (owes nothing there) moves to Downtown: $99 by PushPress, never Member Billing.
  const oscar = joined(post, 'Oscar', { gym: 'okc', payment: undefined, price: 0 });
  assert.deepEqual(money(row(gas, 'oscar@example.com')), ['OKC', '', '', 'n/a']);
  const set = post({ action: 'adminSetGym', key: ADMIN, email: 'oscar@example.com', gym: 'downtown' });
  assert.deepEqual([set.ok, set.owesNow, set.pushPressHold], [true, '$99 (PushPress)', undefined]);
  assert.deepEqual(money(row(gas, 'oscar@example.com')), ['Downtown', 'PushPress', 99, '']);

  // A Downtown member not marked paid moves to Iron View: left as it is, with a note for Kevin.
  const dot = joined(post, 'Dot');
  assert.equal(post({ action: 'setup', token: dot.token, gym: 'ironview' }).ok, true);
  const d = row(gas, 'dot@example.com');
  assert.deepEqual(money(d), ['Iron View', 'PushPress', 99, '']);
  assert.equal(d.Notes, 'Moved from Downtown (paid by PushPress?): check before charging');
  assert.match(gas.rows('Log').filter((l) => l.What === 'Changed gym' && l.Who === 'dot@example.com')[0].Detail,
    /^Downtown → Iron View · not re-priced: they pay by PushPress and aren’t marked paid \(check before charging\)$/);
  // Kevin's set-gym the same way (a remote to OKC), and a move between two PushPress gyms too.
  const rex = joined(post, 'Rex', { memberType: 'remote' });
  const held = post({ action: 'adminSetGym', key: ADMIN, email: 'rex@example.com', gym: 'okc' });
  assert.deepEqual([held.ok, held.pushPressHold, held.owesNow], [true, true, undefined]);
  assert.deepEqual(money(row(gas, 'rex@example.com')), ['OKC', 'PushPress', 99, '']);
  assert.equal(post({ action: 'me', token: rex.token }).me.person.payment, 'PushPress', 'the app shows the "Already paid in PushPress?" note');
  for (const [column, value] of [['Pay Link', NORMAN_PAY], ['Member Price', '99']]) assert.equal(gymSet(post, 'norman', column, value).ok, true);
  joined(post, 'Ned');
  assert.equal(post({ action: 'adminSetGym', key: ADMIN, email: 'ned@example.com', gym: 'norman' }).pushPressHold, true);
  assert.equal(row(gas, 'ned@example.com').Notes, 'Moved from Downtown (paid by PushPress?): check before charging');

  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(s.priceCheck.filter((l) => /Dot|Rex|Ned/.test(l)), [
    'Dot Payer <dot@example.com> · Iron View Member: the row says $99 (PushPress); Iron View gives $99 (Zen Planner) · Moved from Downtown (paid by PushPress?): check before charging',
    'Rex Payer <rex@example.com> · OKC Remote: the row says $99 (PushPress); OKC gives $99 · Moved from Downtown (paid by PushPress?): check before charging',
    'Ned Payer <ned@example.com> · Norman Member: the row says $99 (PushPress); Norman gives $99 (PushPress) · Moved from Downtown (paid by PushPress?): check before charging',
  ]);
  assert.ok(!s.membersToCharge.some((l) => /Dot/.test(l)), 'never charged in Zen Planner while they may have paid in PushPress');
  assert.ok(!s.remoteUnpaid.some((l) => /Rex/.test(l)));
  // Paid at Downtown after all: Kevin marks it, and they're off every list.
  setCell(gas, 'Participants', 'dot@example.com', 'Paid', 'TRUE');
  assert.ok(!post({ action: 'adminSummary', key: ADMIN }).priceCheck.some((l) => /Dot/.test(l)));
});

test('a later move after a held one is held too, and the note still names only the gym whose PushPress they may have paid (a gym without a Pay Link isn’t added); leaving a second PushPress gym adds that one', () => {
  const { gas, post } = world();
  downtownPricing(post);
  for (const [column, value] of [['Member Billing', 'Zen Planner'], ['Member Price', '99']]) assert.equal(gymSet(post, 'ironview', column, value).ok, true);
  for (const [column, value] of [['Pay Link', NORMAN_PAY], ['Member Price', '99']]) assert.equal(gymSet(post, 'norman', column, value).ok, true);
  const fromDowntown = 'Moved from Downtown (paid by PushPress?): check before charging';
  // A member: Downtown → OKC (the gym picker) → Iron View (Kevin's set-gym), where members are
  // charged in Zen Planner: still not re-priced, one note.
  const dot = joined(post, 'Dot');
  assert.equal(post({ action: 'setup', token: dot.token, gym: 'okc' }).ok, true);
  const second = post({ action: 'adminSetGym', key: ADMIN, email: 'dot@example.com', gym: 'ironview' });
  assert.deepEqual([second.ok, second.pushPressHold, second.owesNow], [true, true, undefined]);
  assert.deepEqual([...money(row(gas, 'dot@example.com')), row(gas, 'dot@example.com').Notes], ['Iron View', 'PushPress', 99, '', fromDowntown]);
  // A remote spot: Downtown → Iron View (set-gym) → OKC (the gym picker).
  const rex = joined(post, 'Rex', { memberType: 'remote' });
  assert.equal(post({ action: 'adminSetGym', key: ADMIN, email: 'rex@example.com', gym: 'ironview' }).pushPressHold, true);
  assert.equal(post({ action: 'setup', token: rex.token, gym: 'okc' }).ok, true);
  assert.deepEqual([...money(row(gas, 'rex@example.com')), row(gas, 'rex@example.com').Notes], ['OKC', 'PushPress', 99, '', fromDowntown]);
  // Downtown → Norman → OKC: both gyms take PushPress, so both are named.
  joined(post, 'Ned');
  for (const gym of ['norman', 'okc']) assert.equal(post({ action: 'adminSetGym', key: ADMIN, email: 'ned@example.com', gym }).pushPressHold, true);
  assert.equal(row(gas, 'ned@example.com').Notes, fromDowntown + ' · Moved from Norman (paid by PushPress?): check before charging');

  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(s.priceCheck.filter((l) => /Dot|Rex|Ned/.test(l)), [
    'Dot Payer <dot@example.com> · Iron View Member: the row says $99 (PushPress); Iron View gives $99 (Zen Planner) · ' + fromDowntown,
    'Rex Payer <rex@example.com> · OKC Remote: the row says $99 (PushPress); OKC gives $99 · ' + fromDowntown,
    'Ned Payer <ned@example.com> · OKC Member: the row says $99 (PushPress); OKC gives nothing · ' + fromDowntown + ' · Moved from Norman (paid by PushPress?): check before charging',
  ]);
  assert.ok(!s.membersToCharge.some((l) => /Dot/.test(l)) && !s.remoteUnpaid.some((l) => /Rex/.test(l)), 'never charged while they may have paid in PushPress');
  // Back to Downtown from OKC: nothing about OKC either.
  assert.equal(post({ action: 'setup', token: rex.token, gym: 'downtown' }).ok, true);
  assert.equal(row(gas, 'rex@example.com').Notes, fromDowntown);
});

test('the summary: everyone at a gym with a Pay Link who owes is on payLinkUnpaid (members and remote, any Payment), never membersToCharge or remoteUnpaid', () => {
  const { gas, post } = world({ beta_start: '2026-12-07', beta_days: 7 });
  downtownPricing(post);
  for (const [column, value] of [['Member Billing', 'Zen Planner'], ['Member Price', '99']]) assert.equal(gymSet(post, 'ironview', column, value).ok, true);
  joined(post, 'Mia');
  joined(post, 'Rex', { memberType: 'remote' });
  joined(post, 'Pam');
  setCell(gas, 'Participants', 'pam@example.com', 'Payment', 'Zen Planner'); // from before the Pay Link
  joined(post, 'Pia');
  setCell(gas, 'Participants', 'pia@example.com', 'Paid', 'TRUE');
  joined(post, 'Rae');
  setCell(gas, 'Participants', 'rae@example.com', 'Status', 'Removed');
  joined(post, 'Tess', { beta: true, price: 0 });
  joined(post, 'Ivan', { gym: 'ironview', payment: undefined });
  joined(post, 'Opal', { gym: 'okc', memberType: 'remote', payment: 'card' });
  joined(post, 'Pat');
  setCell(gas, 'Participants', 'pat@example.com', 'Price', 50);
  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual(s.payLinkUnpaid, [
    'Mia Payer <mia@example.com> · Downtown · $99 · PushPress',
    'Rex Payer <rex@example.com> · Downtown · $99 · PushPress',
    'Pam Payer <pam@example.com> · Downtown · $99 · Zen Planner (not PushPress: check this row)',
    'Pat Payer <pat@example.com> · Downtown · $50 · PushPress',
  ]);
  assert.deepEqual(s.membersToCharge, ['Ivan Payer · Iron View · $99 in Zen Planner']);
  assert.deepEqual(s.remoteUnpaid, ['Opal Payer ($99 Credit Card)']);
  assert.deepEqual(s.priceCheck, [
    'Pam Payer <pam@example.com> · Downtown Member: the row says $99 (Zen Planner); Downtown gives $99 (PushPress)',
    'Pat Payer <pat@example.com> · Downtown Member: the row says $50 (PushPress); Downtown gives $99 (PushPress)',
  ]);
});

/* ------------------------------------------------------------------ one-team gyms ---- */

test('one-team gyms: everyone at OKC with no Team typed is on Team OKC (side panel, standings, Check-ins and Questions); a typed Team still wins; the Team cell is never written', () => {
  const { gas, post } = world({}, '2027-01-12T19:00:00-06:00'); // Day 2
  assert.equal(gymSet(post, 'okc', 'One Team', 'TRUE').ok, true);
  const okc = { gym: 'okc', payment: undefined, price: undefined };
  const ann = joined(post, 'Ann', okc);
  const bea = joined(post, 'Bea', okc);
  const ivy = joined(post, 'Ivy', { gym: 'ironview', payment: undefined, price: undefined });
  setCell(gas, 'Participants', 'bea@example.com', 'Team', 'Thunder');
  assert.equal(post({ action: 'me', token: ann.token }).me.person.team, 'OKC');
  assert.equal(post({ action: 'me', token: bea.token }).me.person.team, 'Thunder', 'a typed Team wins');
  assert.equal(post({ action: 'me', token: ivy.token }).me.person.team, '', 'Iron View isn’t one team');
  assert.equal(row(gas, 'ann@example.com').Team, '', 'never written on the sheet');

  const saved = post({ action: 'save', token: ann.token, date: '2027-01-12', answers: { video: 1 } });
  assert.equal(saved.ok, true, saved.error);
  assert.equal(gas.rows('Check-ins').find((r) => r.Name === 'Ann Payer').Team, 'OKC');
  assert.equal(post({ action: 'ask', token: ann.token, question: 'Can I scale the burpees?' }).ok, true);
  assert.equal(gas.rows('Questions')[0].Team, 'OKC');
  gas.state.cache.clear();
  const board = post({ action: 'leaderboard', token: ann.token });
  assert.equal(board.myTeam, 'okc:okc');
  assert.deepEqual(board.board.teams.map((t) => [t.key, t.name, t.people]).sort(), [['okc:okc', 'OKC', 1], ['okc:thunder', 'Thunder', 1]]);

  // Kevin moves Ann to Norman: nothing typed, so no team to report cleared.
  const moved = post({ action: 'adminSetGym', key: ADMIN, email: 'ann@example.com', gym: 'norman' });
  assert.deepEqual([moved.ok, moved.teamCleared], [true, '']);
  assert.equal(post({ action: 'me', token: ann.token }).me.person.team, '');
});

/* ------------------------------------------------------------------ a sheet from before 1.10 ---- */

test('the 1.10 backend on a sheet from before it (no Add-ons tabs, no new columns) still serves config, sign-up, sign-in, me, the summary, set-type and purge; add-on actions wait for setup, which puts it all in', () => {
  const { gas, post } = world();
  const book = gas.book();
  book.deleteSheet(gas.sheet('Add-ons'));
  book.deleteSheet(gas.sheet('Add-on Requests'));
  for (const h of ['One Team', 'Spouse Card URL', 'Pay Link', 'Pay Note']) gas.sheet('Gyms').deleteColumn(headers(gas, 'Gyms').indexOf(h) + 1);
  gas.sheet('Participants').deleteColumn(headers(gas, 'Participants').indexOf('Add-ons') + 1);
  gas.state.cache.clear();

  const cfg = post({ action: 'config' });
  assert.equal(cfg.ok, true, cfg.error);
  assert.deepEqual(cfg.config.gyms.map((g) => [g.payLink, g.payNote, g.oneTeam, g.addOns.length]), Array(6).fill(['', '', false, 0]));
  const r = joined(post, 'Old', { gym: 'okc', memberType: 'remote', payment: 'card' });
  assert.deepEqual([r.addOnRequests, r.addOnsNotSaved, r.me.person.addOns], [[], [], []]);
  assert.deepEqual(money(row(gas, 'old@example.com')), ['OKC', 'Credit Card', 99, '']);
  assert.equal(signUp(post, 'Pick', { gym: 'okc', memberType: 'remote', payment: 'card', addOns: ['recovery-pass'] }).code, 'addons', 'no add-ons to pick yet');
  const login = post({ action: 'login', email: 'old@example.com', password: 'secret1' });
  assert.equal(login.ok, true, login.error);
  assert.deepEqual(post({ action: 'me', token: login.token }).me.person.addOns, []);
  const s = post({ action: 'adminSummary', key: ADMIN });
  assert.deepEqual([s.ok, s.addOnRequests, s.addOnUnsent, s.addOnProblems, s.payLinkUnpaid], [true, [], [], [], []]);
  assert.deepEqual([s.gyms[1].payLink, s.gyms[1].oneTeam, s.gyms[1].addOns, s.gyms[1].requests], ['', false, 0, 0]);
  for (const action of ['adminAddOns', 'adminAddOnList', 'adminAddOnResend', 'adminAddOnTest']) {
    assert.equal(post({ action, key: ADMIN, rows: [], gym: 'okc', addOn: 'x' }).code, 'not_ready', action);
  }
  assert.equal(post({ action: 'requestAddOn', token: login.token, addOn: 'recovery-pass' }).code, 'not_ready');
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'old@example.com', participantType: 'Test' }).ok, true);
  const back = post({ action: 'adminSetType', key: ADMIN, email: 'old@example.com', participantType: 'Remote', clearPractice: true });
  assert.deepEqual([back.ok, back.cleared.addOns], [true, 0]);
  assert.equal(post({ action: 'adminSetType', key: ADMIN, email: 'old@example.com', participantType: 'Test' }).ok, true);
  const purged = post({ action: 'adminPurgeTests', key: ADMIN });
  assert.deepEqual([purged.ok, purged.removed.participants, purged.removed.addonrequests], [true, 1, 0]);

  // Setup puts the tabs and columns back, next to their neighbors.
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  const g = headers(gas, 'Gyms');
  assert.deepEqual([g[g.indexOf('Coach Emails') + 1]].concat(g.slice(g.indexOf('Card URL') + 1, g.indexOf('Card URL') + 4)), ['One Team', 'Spouse Card URL', 'Pay Link', 'Pay Note']);
  const p = headers(gas, 'Participants');
  assert.equal(p[p.indexOf('Spouse') + 1], 'Add-ons');
  assert.deepEqual(headers(gas, 'Add-ons'), ['Gym', 'Key', 'Add-on', 'Price', 'Who', 'Link', 'Button', 'Summary', 'Details', 'Notify Email', 'Show', 'Notes']);
  assert.deepEqual(headers(gas, 'Add-on Requests'), ['When', 'Key', 'ID', 'Name', 'Email', 'Gym', 'Type', 'Add-on', 'Price', 'Sent To', 'Emailed', 'Billed', 'Notes']);
});

/* ------------------------------------------------------------------ spouse and late links (1.20.0) ---- */
/* Kevin, 1/2/2027: Norman's owner made PushPress pages for the spouse price and for late sign-ups. */

const SPOUSE = 'https://koda-norman.pushpress.com/landing/events/res27-spouse';
const LATE = 'https://koda-norman.pushpress.com/landing/events/res27-late';
const LATE_SPOUSE = 'https://koda-norman.pushpress.com/landing/events/res27-late-spouse';
const NEW_COLUMNS = ['Spouse Pay Link', 'Late Pay Link', 'Late Spouse Pay Link', 'Late Pay From'];
const BEFORE_LATE = '2027-01-10T23:59:30-06:00';
// Norman's January 11, and still January 10 in Mountain time.
const LATE_NOW = '2027-01-11T00:00:15-06:00';

/** Norman with its $99 PushPress page and the 50% spouse discount, then `cells`. */
function normanPricing(post, cells) {
  const all = Object.assign({ 'Pay Link': NORMAN_PAY, 'Member Price': '99', 'Spouse Discount': '50%' }, cells || {});
  for (const column of Object.keys(all)) {
    const r = gymSet(post, 'norman', column, all[column]);
    assert.equal(r.ok, true, r.error);
  }
}
const normanNow = (post) => post({ action: 'config' }).config.gyms.find((g) => g.id === 'norman');
const linksNow = (post) => [normanNow(post).payLink, normanNow(post).paySpouseLink];
const payLinks = (post, id) => post({ action: 'adminSummary', key: ADMIN }).gyms.find((g) => g.id === (id || 'norman')).payLinks;

/** The welcome email of a new full-price member, or of a spouse. */
function welcomeOf(gas, post, first, spouse) {
  joined(post, first, Object.assign({ gym: 'norman' }, spouse ? { price: 49.5, spouse: true, spouseName: 'Sam Payer' } : {}));
  return gas.state.mail.find((x) => x.to === first.toLowerCase() + '@example.com').htmlBody;
}
const pushPressLinks = (html) => (html.match(/href="https:\/\/[^"]*pushpress\.com[^"]*"/g) || []).map((h) => h.slice(6, -1));

test('setup on a sheet without the spouse and late columns puts the four right after Pay Note, in order, and changes nothing else; before it the backend works and gym-set waits for setup', () => {
  const { gas, post } = world();
  normanPricing(post, { 'Pay Note': NOTE });
  assert.equal(gymSet(post, 'norman', 'Notes', 'Kevin’s own note').ok, true);
  for (const h of NEW_COLUMNS) gas.sheet('Gyms').deleteColumn(headers(gas, 'Gyms').indexOf(h) + 1);
  gas.state.cache.clear();
  const grid = () => gas.sheet('Gyms').getDataRange().getValues();
  const before = grid();
  assert.deepEqual(linksNow(post), [NORMAN_PAY, '']);
  assert.equal(payLinks(post), null);
  for (const [column, value] of [['Spouse Pay Link', SPOUSE], ['Late Pay Link', LATE], ['Late Spouse Pay Link', LATE_SPOUSE], ['Late Pay From', '2027-01-11']]) {
    const r = gymSet(post, 'norman', column, value);
    assert.equal(r.code, 'not_ready', column);
    assert.match(r.error, new RegExp('has no ' + column + ' column yet'));
  }
  assert.equal(post({ action: 'adminSetup', key: ADMIN }).ok, true);
  const after = grid();
  const at = after[0].indexOf('Pay Note') + 1;
  assert.deepEqual(after[0].slice(at, at + 5), NEW_COLUMNS.concat('Remote Price'));
  assert.deepEqual(after.slice(1).map((r) => r.slice(at, at + 4).join('')), Array(6).fill(''));
  assert.deepEqual(after.map((r) => r.slice(0, at).concat(r.slice(at + 4))), before);
  assert.equal(gymSet(post, 'norman', 'Spouse Pay Link', SPOUSE).ok, true);
});

test('gym-set: the three new links are checked like Pay Link, each under its own name; Late Pay From is stored yyyy-mm-dd; a blank clears', () => {
  const { gas, post } = world();
  normanPricing(post);
  const refusal = ' needs the gym’s PushPress checkout link: https:// and a pushpress.com address, like https://yourgym.pushpress.com/landing/... Nothing was changed.';
  assert.equal(gymSet(post, 'norman', 'Pay Link', 'https://pay.example.com/x').error, 'Pay Link' + refusal);
  for (const column of NEW_COLUMNS.slice(0, 3)) {
    for (const bad of ['https://pay.example.com/x', 'http://koda-norman.pushpress.com/x', 'soon']) {
      const r = gymSet(post, 'norman', column, bad);
      assert.deepEqual([r.code, r.error], ['value', column + refusal]);
    }
    assert.equal(gymRow(gas, 'norman')[column], '');
    const wrapped = gymSet(post, 'norman', column, wrap(SPOUSE));
    assert.deepEqual([wrapped.ok, wrapped.unwrapped, wrapped.value, gymRow(gas, 'norman')[column]], [true, true, SPOUSE, SPOUSE]);
    const cleared = gymSet(post, 'norman', column, '');
    assert.deepEqual([cleared.ok, cleared.was, gymRow(gas, 'norman')[column]], [true, SPOUSE, '']);
  }
  for (const bad of ['1/11', 'soon', '2027-02-30']) {
    const r = gymSet(post, 'norman', 'Late Pay From', bad);
    assert.deepEqual([r.code, r.error], ['value', 'Late Pay From needs a date, like 2027-01-11. Nothing was changed.'], bad);
  }
  const set = gymSet(post, 'norman', 'Late Pay From', '1/11/2027');
  assert.deepEqual([set.ok, set.value, gymRow(gas, 'norman')['Late Pay From']], [true, '2027-01-11', '2027-01-11']);
  const cleared = gymSet(post, 'norman', 'Late Pay From', '');
  assert.deepEqual([cleared.ok, cleared.was, cleared.warning, gymRow(gas, 'norman')['Late Pay From']], [true, '2027-01-11', undefined, '']);
});

test('a spouse gets the spouse link in the app and the welcome email, and everyone else the first one; a hand-typed price gets neither', () => {
  const { gas, post } = world({ welcome_email: true });
  normanPricing(post, { 'Spouse Pay Link': SPOUSE });
  assert.deepEqual(linksNow(post), [NORMAN_PAY, SPOUSE]);
  const sue = welcomeOf(gas, post, 'Sue', true);
  assert.match(sue, /Your \$49\.50 spot:<\/b> pay it in Koda Norman’s PushPress\./);
  assert.match(sue, />Pay \$49\.50 in PushPress<\/a>/);
  assert.deepEqual(pushPressLinks(sue), [SPOUSE]);
  const nia = welcomeOf(gas, post, 'Nia');
  assert.match(nia, />Pay \$99 in PushPress<\/a>/);
  assert.deepEqual(pushPressLinks(nia), [NORMAN_PAY]);
  const rem = joined(post, 'Rem', { gym: 'norman', memberType: 'remote', price: 49.5, spouse: true, spouseName: 'Sam Payer' });
  assert.equal(rem.ok, true);
  const remote = gas.state.mail.find((x) => x.to === 'rem@example.com').htmlBody;
  assert.match(remote, /Your \$49\.50 remote spot:/);
  assert.deepEqual(pushPressLinks(remote), [SPOUSE]);
  assert.ok(![sue, nia, remote].some((h) => h.includes('This button works through')), 'no late setup, no line');
  assert.equal(gymSet(post, 'norman', 'Pay Note', NOTE).ok, true);
  const ann = welcomeOf(gas, post, 'Ann', true);
  assert.match(ann, />Pay in PushPress<\/a><br><span/);
  assert.deepEqual([pushPressLinks(ann), ann.includes(NOTE)], [[SPOUSE], true]);
  // By the amount: 75 is no page's price, 49.50 is the spouse page's, 99 the first one's.
  const pick = gas.run((ctx) => ['Member', 'Remote', 'Test'].map((type) => [75, 49.5, 99, 0, ''].map((price) => ctx.res27PayLinkFor_(ctx.res27Gym_('norman'), type, price))));
  assert.deepEqual(JSON.parse(JSON.stringify(pick)), [['', SPOUSE, NORMAN_PAY, '', ''], ['', SPOUSE, NORMAN_PAY, '', ''], ['', '', '', '', '']]);
});

test('the late links take over at the gym’s own midnight, in the app and the emails (still January 10 in Mountain time), whatever preview_today says', () => {
  const { gas, post } = world({ welcome_email: true }, BEFORE_LATE);
  normanPricing(post, { 'Spouse Pay Link': SPOUSE, 'Late Pay Link': LATE, 'Late Pay From': '2027-01-11' });
  assert.deepEqual(linksNow(post), [NORMAN_PAY, SPOUSE]);
  assert.equal(payLinks(post).late, false);
  assert.deepEqual(pushPressLinks(welcomeOf(gas, post, 'Ann')), [NORMAN_PAY]);
  assert.equal(post({ action: 'adminSetup', key: ADMIN, settings: { preview_today: '2027-01-20' } }).ok, true);
  assert.deepEqual(linksNow(post), [NORMAN_PAY, SPOUSE], 'preview_today after the date');

  // 45 seconds on, with the Gyms tab still cached.
  gas.setNow(LATE_NOW);
  assert.equal(gas.run((ctx) => ctx.res27TodayKey_()), '2027-01-10');
  assert.deepEqual(linksNow(post), [LATE, '']);
  assert.equal(payLinks(post).late, true);
  assert.equal(post({ action: 'adminSetup', key: ADMIN, settings: { preview_today: '2027-01-05' } }).ok, true);
  assert.deepEqual(linksNow(post), [LATE, ''], 'preview_today before the date');
  const bea = welcomeOf(gas, post, 'Bea');
  assert.match(bea, />Pay \$99 in PushPress<\/a>/);
  assert.deepEqual(pushPressLinks(bea), [LATE]);
  assert.ok(!bea.includes('This button works through'));
  assert.deepEqual([normanNow(post).venmo, normanNow(post).cardUrl], ['', ''], 'still only PushPress');
});

test('in the late period a spouse never gets the early spouse link: the gym sends them one, unless there’s a Late Spouse Pay Link', () => {
  const { gas, post } = world({ welcome_email: true }, LATE_NOW);
  normanPricing(post, { 'Spouse Pay Link': SPOUSE, 'Late Pay Link': LATE, 'Late Pay From': '2027-01-11' });
  const sue = welcomeOf(gas, post, 'Sue', true);
  assert.match(sue, /Your \$49\.50 spot:<\/b> Norman will send you a PushPress link for \$49\.50\./);
  assert.deepEqual(pushPressLinks(sue), []);
  assert.equal(gymSet(post, 'norman', 'Late Spouse Pay Link', LATE_SPOUSE).warning, undefined);
  assert.deepEqual(linksNow(post), [LATE, LATE_SPOUSE]);
  const ann = welcomeOf(gas, post, 'Ann', true);
  assert.match(ann, />Pay \$49\.50 in PushPress<\/a>/);
  assert.deepEqual(pushPressLinks(ann), [LATE_SPOUSE]);
});

test('a late setup that isn’t complete changes nothing and is named in the summary; a real date in Late Pay From is its day', () => {
  const { gas, post } = world({}, '2027-01-12T10:00:00-06:00');
  normanPricing(post, { 'Spouse Pay Link': SPOUSE });
  const type = (column, value) => setCell(gas, 'Gyms', 'norman', column, value);
  const noLate = 'Late Pay From is set, but Norman has no working Late Pay Link, so nothing changes that day.';
  const noFrom = 'Late Pay Link is set, but Norman has no working Late Pay From, so it’s never used.';
  const notDate = 'Late Pay From isn’t a date, so the late links never start: write it like 2027-01-11.';
  const lateSpouse = 'Late Spouse Pay Link is never used until Norman has both a Late Pay Link and a Late Pay From.';
  const check = (issues, why) => {
    assert.deepEqual(linksNow(post), [NORMAN_PAY, SPOUSE], why);
    const p = payLinks(post);
    assert.deepEqual([p.late, p.issues], [false, issues], why);
  };
  check([], 'only a Spouse Pay Link');
  type('Late Pay From', '2027-01-11');
  check([noLate], 'a date and no link');
  type('Late Pay Link', 'https://pay.example.com/late');
  check(['Late Pay Link isn’t a clean PushPress link, so it isn’t used.', noLate], 'a link that isn’t PushPress’s');
  type('Late Pay From', '');
  type('Late Pay Link', LATE);
  check([noFrom], 'a link and no date');
  type('Late Pay From', '1/11');
  check([notDate, noFrom], 'a date that can’t be read');
  assert.equal(payLinks(post).lateFrom, '');
  type('Late Spouse Pay Link', LATE_SPOUSE);
  check([notDate, noFrom, lateSpouse], 'and a late spouse link');
  type('Late Pay From', '');
  type('Late Pay Link', '');
  check([lateSpouse], 'only a late spouse link');

  type('Late Spouse Pay Link', '');
  type('Late Pay Link', LATE);
  type('Late Pay From', new Date('2027-01-11T00:00:00-07:00'));
  assert.deepEqual(linksNow(post), [LATE, '']);
  assert.deepEqual(payLinks(post), { full: NORMAN_PAY, spouse: SPOUSE, lateFull: LATE, lateSpouse: '', lateFrom: '2027-01-11', late: true, issues: [] }, 'Norman’s own setup has nothing wrong');
  assert.equal(gymSet(post, 'norman', 'Late Pay From', '2027-01-15').was, '2027-01-11');
});

test('pay links that don’t work together are named: no Spouse Discount, a spouse link that is a full-price link, no Pay Link', () => {
  const { gas, post } = world();
  const type = (column, value) => setCell(gas, 'Gyms', 'norman', column, value);
  normanPricing(post, { 'Spouse Pay Link': SPOUSE, 'Late Pay Link': LATE, 'Late Pay From': '2027-01-11', 'Late Spouse Pay Link': SPOUSE });
  assert.deepEqual(payLinks(post).issues, [], 'one spouse page in both spouse cells is fine');
  type('Late Pay Link', NORMAN_PAY);
  assert.deepEqual(payLinks(post).issues, [], 'and so is one full-price page in both');
  type('Spouse Pay Link', NORMAN_PAY);
  assert.deepEqual(payLinks(post).issues, ['Spouse Pay Link is the same link as Pay Link and Late Pay Link, so a spouse would be sent to the full-price page.']);
  type('Spouse Pay Link', SPOUSE);
  type('Late Pay Link', LATE);
  type('Late Spouse Pay Link', LATE);
  assert.deepEqual(payLinks(post).issues, ['Late Spouse Pay Link is the same link as Late Pay Link, so a spouse would be sent to the full-price page.']);

  type('Late Spouse Pay Link', LATE_SPOUSE);
  type('Spouse Discount', '');
  assert.deepEqual(linksNow(post), [NORMAN_PAY, '']);
  assert.equal(gas.run((ctx) => ctx.res27PayLinkFor_(ctx.res27Gym_('norman'), 'Member', 99)), NORMAN_PAY);
  assert.deepEqual(payLinks(post).issues, NEW_COLUMNS.filter((h) => /Spouse/.test(h)).map((h) => h + ' is set, but Norman has no Spouse Discount, so nobody owes the spouse price and it’s never used.'));

  // OKC has no Pay Link: the new ones don't make it a PushPress gym.
  for (const [column, value] of [['Spouse Discount', '50%'], ['Spouse Pay Link', SPOUSE], ['Late Pay Link', LATE]]) assert.equal(gymSet(post, 'okc', column, value).ok, true);
  const last = gymSet(post, 'okc', 'Late Pay From', '2026-12-01');
  const notUsed = 'OKC has no working Pay Link, so people there don’t pay in PushPress and these aren’t used: Spouse Pay Link, Late Pay Link, Late Pay From.';
  assert.deepEqual([last.ok, last.warning, last.now.payLink, last.now.paySpouseLink], [true, notUsed, '', '']);
  assert.deepEqual(payLinks(post, 'okc'), { full: '', spouse: SPOUSE, lateFull: LATE, lateSpouse: '', lateFrom: '2026-12-01', late: false, issues: [notUsed] });
  assert.equal(signUp(post, 'Opal', { gym: 'okc', memberType: 'remote', payment: 'card' }).ok, true, 'a card, as before');
  assert.equal(payLinks(post, 'downtown'), null);
});

test('gym-set’s warning names what doesn’t work together, after any warning it already gave', () => {
  const { post } = world();
  normanPricing(post);
  assert.equal(gymSet(post, 'norman', 'Spouse Pay Link', SPOUSE).warning, undefined);
  assert.match(gymSet(post, 'norman', 'Late Pay Link', LATE).warning, /^Late Pay Link is set, but Norman has no working Late Pay From/);
  assert.equal(gymSet(post, 'norman', 'Late Pay From', '2027-01-11').warning, undefined);
  assert.match(gymSet(post, 'norman', 'Spouse Discount', '').warning, /^Spouse Pay Link is set, but Norman has no Spouse Discount/);
  assert.equal(gymSet(post, 'norman', 'Spouse Discount', '50%').warning, undefined);
  assert.equal(gymSet(post, 'norman', 'Pay Link', '').warning,
    'Norman still has a Member Price, but now no Pay Link or Member Billing, so members there are told it’s charged to their gym account. Set one of them again, or clear Member Price too. ' +
    'Norman has no working Pay Link, so people there don’t pay in PushPress and these aren’t used: Spouse Pay Link, Late Pay Link, Late Pay From.');
  assert.equal(gymSet(post, 'norman', 'Notes', 'x').warning, undefined, 'only for the cells it’s about');
});

test('the welcome email says how long its button works when the late date changes that person’s link, and only then', () => {
  const { gas, post } = world({ welcome_email: true }, '2027-01-05T10:00:00-06:00');
  // After that day the button is on their Profile; with no late link for what they owe, the gym sends one.
  const lineFor = (after) => '<br><span style="font-size:13px;color:#5F6B7A">This button works through Sunday, January 10. After that, ' + after + '</span>';
  const line = lineFor('pay from your Profile in the app.');
  const noLateLink = lineFor('Norman will send you a PushPress link.');
  normanPricing(post, { 'Spouse Pay Link': SPOUSE, 'Late Pay Link': LATE });
  assert.ok(!welcomeOf(gas, post, 'Ada').includes('This button works through'), 'no date yet');
  assert.equal(gymSet(post, 'norman', 'Late Pay From', '2027-01-11').ok, true);
  assert.ok(welcomeOf(gas, post, 'Ann').includes('>Pay $99 in PushPress</a>' + line + '<br>Already paid?'));
  assert.ok(welcomeOf(gas, post, 'Sue', true).includes('>Pay $49.50 in PushPress</a>' + noLateLink + '<br>Already paid?'), 'a spouse with no late link');
  assert.equal(gymSet(post, 'norman', 'Pay Note', NOTE).ok, true);
  const noted = welcomeOf(gas, post, 'Bea');
  assert.ok(noted.includes('>Pay in PushPress</a>' + line + '<br><span') && noted.indexOf(line) < noted.indexOf('PushPress adds'), 'above the Pay Note');
  // A late spouse page of its own: a spouse pays from the Profile too.
  assert.equal(gymSet(post, 'norman', 'Late Spouse Pay Link', LATE_SPOUSE).warning, undefined);
  assert.ok(welcomeOf(gas, post, 'Gia', true).includes('>Pay in PushPress</a>' + line + '<br><span'), 'a spouse with a late link');
  // One spouse page for both periods: nothing changes for a spouse, so no line.
  assert.equal(gymSet(post, 'norman', 'Late Spouse Pay Link', SPOUSE).warning, undefined);
  const same = welcomeOf(gas, post, 'Cat', true);
  assert.deepEqual([pushPressLinks(same), same.includes('This button works through')], [[SPOUSE], false]);
  // No link for what they owe, so no button: no line.
  for (const column of ['Spouse Pay Link', 'Late Spouse Pay Link']) assert.equal(gymSet(post, 'norman', column, '').ok, true);
  assert.ok(!welcomeOf(gas, post, 'Dot', true).includes('This button works through'));
  for (const [at, first] of [['2027-01-11T09:00:00-06:00', 'Eve'], ['2027-01-14T09:00:00-06:00', 'Fay']]) {
    gas.setNow(at);
    const html = welcomeOf(gas, post, first);
    assert.deepEqual([pushPressLinks(html), html.includes('This button works through')], [[LATE], false], at);
  }
});

test('no "works through" line in the welcome email while the late setup has a date but no working Late Pay Link', () => {
  const { gas, post } = world({ welcome_email: true }, '2027-01-05T10:00:00-06:00');
  normanPricing(post, { 'Spouse Pay Link': SPOUSE });
  setCell(gas, 'Gyms', 'norman', 'Late Pay From', '2027-01-11');
  const ann = welcomeOf(gas, post, 'Ann');
  assert.deepEqual([pushPressLinks(ann), ann.includes('This button works through')], [[NORMAN_PAY], false], 'a date and no link');
  setCell(gas, 'Gyms', 'norman', 'Late Pay Link', 'https://pay.example.com/late');
  const bob = welcomeOf(gas, post, 'Bob');
  assert.deepEqual([pushPressLinks(bob), bob.includes('This button works through')], [[NORMAN_PAY], false], 'a link that isn’t PushPress’s');
  const sue = welcomeOf(gas, post, 'Sue', true);
  assert.deepEqual([pushPressLinks(sue), sue.includes('This button works through')], [[SPOUSE], false], 'nor for a spouse');
});

test('a spouse link typed on the sheet that isn’t a clean PushPress link is named, and isn’t used', () => {
  const { gas, post } = world();
  normanPricing(post, { 'Spouse Pay Link': SPOUSE, 'Late Pay Link': LATE, 'Late Pay From': '2027-01-11', 'Late Spouse Pay Link': LATE_SPOUSE });
  assert.deepEqual(payLinks(post).issues, []);
  for (const [column, key, good] of [['Spouse Pay Link', 'spouse', SPOUSE], ['Late Spouse Pay Link', 'lateSpouse', LATE_SPOUSE]]) {
    setCell(gas, 'Gyms', 'norman', column, 'https://pay.example.com/x');
    const p = payLinks(post);
    assert.deepEqual([p.issues, p[key]], [[column + ' isn’t a clean PushPress link, so it isn’t used.'], ''], column);
    setCell(gas, 'Gyms', 'norman', column, good);
  }
  assert.deepEqual(payLinks(post).issues, []);
});

test('a Late Pay From in the wrong year is named, and one long before the challenge never puts the late links on', () => {
  const { gas, post } = world({ welcome_email: true }, '2027-01-02T09:00:00-06:00');
  normanPricing(post, { 'Spouse Pay Link': SPOUSE, 'Late Pay Link': LATE });
  const longBefore = 'Late Pay From says 2026-01-11, long before the challenge starts, so the late links never start: check the year.';
  const noFrom = 'Late Pay Link is set, but Norman has no working Late Pay From, so it’s never used.';
  const early = gymSet(post, 'norman', 'Late Pay From', '1/11/2026');
  assert.deepEqual([early.ok, early.value, early.warning], [true, '2026-01-11', longBefore + ' ' + noFrom]);
  assert.deepEqual(linksNow(post), [NORMAN_PAY, SPOUSE], 'the first links stay');
  let p = payLinks(post);
  assert.deepEqual([p.late, p.lateFrom, p.issues], [false, '', [longBefore, noFrom]]);
  const ann = welcomeOf(gas, post, 'Ann');
  assert.deepEqual([pushPressLinks(ann), ann.includes('This button works through')], [[NORMAN_PAY], false]);
  // 60 days before Day 1 is still taken as meant (a gym may open its late page early); 61 isn't.
  assert.equal(gymSet(post, 'norman', 'Late Pay From', '2026-11-11').warning, longBefore.replace('2026-01-11', '2026-11-11') + ' ' + noFrom);
  assert.equal(gymSet(post, 'norman', 'Late Pay From', '2026-11-12').warning, undefined);
  assert.deepEqual(linksNow(post), [LATE, ''], 'a day already here: the late links are on');

  const after = 'Late Pay From says 2028-01-11, after the challenge ends, so the late links never start in time: check the date.';
  const late = gymSet(post, 'norman', 'Late Pay From', '2028-01-11');
  assert.deepEqual([late.ok, late.warning], [true, after]);
  assert.equal(gymSet(post, 'norman', 'Late Pay From', '11/1/2027').warning, after.replace('2028-01-11', '2027-11-01'), 'the day and month the wrong way round');
  gas.setNow('2027-01-12T09:00:00-06:00');
  assert.deepEqual(linksNow(post), [NORMAN_PAY, SPOUSE]);
  p = payLinks(post);
  assert.deepEqual([p.late, p.lateFrom, p.issues], [false, '2027-11-01', [after.replace('2028-01-11', '2027-11-01')]]);
  assert.equal(gymSet(post, 'norman', 'Late Pay From', '2027-02-21').warning, undefined, 'the last day of the challenge is in it');
  assert.equal(gymSet(post, 'norman', 'Late Pay From', '2027-01-11').warning, undefined);
  assert.deepEqual(linksNow(post), [LATE, '']);
});
