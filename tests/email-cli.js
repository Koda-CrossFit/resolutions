'use strict';

/**
 * dev/live.js's six-gym and daily-email commands (gyms, set-gym, email-preview, email-send,
 * email-triggers), its add-on commands (addons-load, addons, addons-resend, addons-test: 1.10.0),
 * welcome-resend (1.12.0), questions-resend (12/27/2026), a gym's spouse and late pay links (1.20.0)
 * and the dev server's /dev/run-daily and /dev/email-off, run for real against the
 * LOCAL dev server (never the live backend; every live.js run is preloaded with local-only-guard.js).
 *   node dev/server.js   (port 8790), then:   node tests/email-cli.js   (it resets that server)
 *   Another port: BASE=http://localhost:8796 node tests/email-cli.js
 */

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BASE = process.env.BASE || 'http://localhost:8790';
const KEY = 'test-admin-key-123';
const LIVE = path.join(__dirname, '..', 'dev', 'live.js');
const GUARD = path.join(__dirname, 'local-only-guard.js');
const PREVIEWS = path.join(__dirname, '..', 'dev', 'screenshots', 'email-previews');

const api = (body) => fetch(BASE + '/api', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ type: 'res27' }, body)) }).then((r) => r.json());
const get = (p) => fetch(BASE + p).then((r) => r.json());
const at = (iso) => get('/dev/time?set=' + encodeURIComponent(iso));
const rows = (tab) => get('/dev/rows?tab=' + encodeURIComponent(tab));

function cli(args) {
  const vars = Object.assign({}, process.env, { RES27_URL: BASE + '/api', RES27_ADMIN_KEY: KEY });
  try {
    return { code: 0, out: execFileSync(process.execPath, ['-r', GUARD, LIVE].concat(args), { env: vars, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
}

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail && !ok ? ' — ' + detail : ''));
}

const SETUP = { goal: 'health', track: { nutrition: false, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] };
const join = (email, gym, extra) => api(Object.assign({ action: 'register', gym, memberType: 'member', first: email.split('@')[0], last: 'Cli', email, phone: '303-555-0123', password: 'secret1', shirt: 'tee', size: 'L', setup: SETUP }, extra || {}));

(async () => {
  const made = new Set(fs.existsSync(PREVIEWS) ? fs.readdirSync(PREVIEWS) : []);
  await get('/dev/reset');
  await at('2027-01-03T10:00:00-07:00');
  check('dev world: no welcome emails', (await api({ action: 'adminSetup', key: KEY, settings: { welcome_email: false } })).ok);
  const ann = await join('ann@example.com', 'okc');
  await join('bea@example.com', 'okc');
  await join('ivy@example.com', 'ironview');
  check('three sign-ups at two gyms', ann.ok && ann.me.person.gym === 'okc', JSON.stringify(ann.error || ''));

  let r = cli(['gyms']);
  // (A card at every gym, Kevin 11/23/2026: "put a placeholder for the card link, we'll add one later".)
  check('gyms lists the six with their people, ways to pay (a card everywhere, no link yet) and the daily email’s state', r.code === 0 && /6 gyms/.test(r.out) && /OKC \(okc\) · Koda OKC · Oklahoma City, OK · 7016 Ozzy Ave/.test(r.out) && /2 people · daily email on 2, off 0/.test(r.out) &&
    /Downtown \(downtown\)[^\n]*NO ADDRESS/.test(r.out) && /pays by Venmo @kevin-schuetz-5, Zelle kodaironview@gmail\.com, card \(NO LINK YET: email card payers a secure link\)/.test(r.out) &&
    /\$99 remote · pays by card \(NO LINK YET: email card payers a secure link\) · members pay nothing in the app · coaches: none/.test(r.out) && !/NOTHING YET/.test(r.out) && !/spouses/.test(r.out) && /Daily email: off · provider mailapp/.test(r.out), r.out);
  // Card links (1.11.0): one checkout page for both prices, then a spouse's own, then only the full price.
  const EVENT = 'https://dev-ironview.sites.zenplanner.com/event.cfm?eventId=1111-2222';
  const ivPays = () => (/Iron View \(ironview\)[^\n]*\n[^\n]*pays by ([^\n]*?) · members/.exec(cli(['gyms']).out) || [])[1];
  cli(['gym-set', 'ironview', 'Card URL', EVENT]);
  const oneLink = ivPays();
  cli(['gym-set', 'ironview', 'Spouse Discount', '50%']);
  const spouseWaits = ivPays();
  r = cli(['gym-set', 'ironview', 'Spouse Card URL', EVENT]);
  const bothHere = ivPays();
  const changed = cli(['gym-set', 'ironview', 'Spouse Card URL', 'https://pay.example.com/iv']);
  const ownLink = ivPays();
  check('gym-set takes the two card links, and gyms says where each price is paid by card',
    r.code === 0 && r.out.includes('ironview · Spouse Card URL: (blank) → ' + EVENT + '\n') && changed.code === 0 && /Warning: Iron View’s Card URL still has the link that was here\./.test(changed.out) &&
    [[oneLink, ''], [spouseWaits, '; spouses: NO LINK, email them one'], [bothHere, '; spouses: same page'], [ownLink, '; spouses: pay.example.com']].every(([got, tail]) => String(got).endsWith('card (dev-ironview.sites.zenplanner.com' + tail + ')')),
    JSON.stringify({ oneLink, spouseWaits, bothHere, ownLink, out: r.out, changed: changed.out }));
  for (const column of ['Card URL', 'Spouse Card URL', 'Spouse Discount']) cli(['gym-set', 'ironview', column, '--clear']);
  // Head coaches and their assistants (1.16.0, Kevin 12/15/2026).
  r = cli(['gym-set', 'ironview', 'Assistant Coaches', 'Riley: Avery B, Blake C; Jamie: Casey D']);
  const teams = cli(['gyms']).out;
  const stranger = cli(['gym-set', 'ironview', 'Assistant Coaches', 'Kev: Avery B']);
  check('gym-set takes a gym’s assistant coaches, gyms lists them by head coach, and one who isn’t in Coaches is refused (exit 1)',
    r.code === 0 && r.out.includes('ironview · Assistant Coaches: (blank) → Riley: Avery B, Blake C\nJamie: Casey D\n') && /· coaches: Kevin, Riley \(Avery B, Blake C\), Jamie \(Casey D\), Maggie · questions to/.test(teams) &&
    stranger.code === 1 && /Not a head coach at Iron View \(Coaches: Kevin, Riley, Jamie, Maggie\): Kev\. Nothing was changed\./.test(stranger.out), r.out + teams + stranger.out);
  cli(['gym-set', 'ironview', 'Assistant Coaches', '--clear']);
  // Member price + spouse discount (1.9.0, Kevin 12/5/2026: "Zen Planner, like 2026"): one Gyms-tab cell at a time.
  // (1.10.0) Member Billing first: a Member Price needs a way to pay (a Pay Link or Member Billing).
  r = cli(['gym-set', 'ironview', 'Member Price', '99']);
  check('gym-set refuses a Member Price before the gym has a Pay Link or Member Billing (exit 1)', r.code === 1 && /Set the gym’s Pay Link \(or Member Billing\) first/.test(r.out), r.out);
  cli(['gym-set', 'ironview', 'member billing', 'Zen Planner']);
  r = cli(['gym-set', 'ironview', 'Member Price', '99']);
  check('gym-set sets one Gyms-tab cell and says what it was', r.code === 0 && /ironview · Member Price: \(blank\) → 99/.test(r.out), r.out);
  cli(['gym-set', 'ironview', 'Spouse Discount', '50%']);
  r = cli(['gyms']);
  check('…and gyms shows Iron View’s member price, where it’s charged and the spouse discount (the other gyms unchanged)',
    /Iron View \(ironview\)[^\n]*\n[^\n]*\$99 members \(charged in Zen Planner\) · spouses 50% off/.test(r.out) && (r.out.match(/members pay nothing in the app/g) || []).length === 5, r.out);
  r = cli(['gym-set', 'ironview', 'Gym', 'x']);
  check('gym-set refuses the Gym column (exit 1)', r.code === 1 && /no column \\"Gym\\" to set/.test(r.out) && /"code": "column"/.test(r.out), r.out);
  r = cli(['gym-set', 'ironview', 'Member Price', 'lots']);
  check('gym-set refuses a price that isn’t dollars (exit 1)', r.code === 1 && /needs a dollar amount/.test(r.out), r.out);
  r = cli(['gym-set', 'ironview', 'Member Price', '99', '--clear']);
  check('gym-set takes a value or --clear, not both (exit 1)', r.code === 1 && /not both/.test(r.out), r.out);
  for (const col of ['Member Price', 'Member Billing', 'Spouse Discount']) cli(['gym-set', 'ironview', col, '--clear']);
  r = cli(['gyms']);
  check('gym-set --clear blanks them again: every gym’s members pay nothing in the app', (r.out.match(/members pay nothing in the app/g) || []).length === 6 && !/spouses/.test(r.out), r.out);
  await get('/dev/cell?email=' + encodeURIComponent('bea@example.com') + '&col=Team&value=Thunder');
  r = cli(['set-gym', 'bea@example.com', 'Koda Tulsa']);
  const bea = (await rows('Participants')).find((p) => p.Email === 'bea@example.com');
  check('set-gym moves someone (a full name works)', r.code === 0 && /"gym": "tulsa"/.test(r.out) && bea.Gym === 'Tulsa', r.out);
  check('…and clears the old gym’s Team, saying so', /Cleared Team Thunder \(they were for the old gym\): set the new ones on Participants\./.test(r.out) && /"teamCleared": "Thunder"/.test(r.out) && bea.Team === '', r.out);
  r = cli(['set-gym', 'bea@example.com', 'Austin']);
  check('set-gym refuses a gym that isn’t one (exit 1)', r.code === 1 && /No gym is called \\"Austin\\"/.test(r.out), r.out);
  r = cli(['setting', 'email_provider', 'sendgrid']);
  check('setting email_provider only takes resend, brevo, mailapp or off', r.code === 1 && /email_provider is one of resend, brevo, mailapp, off/.test(r.out), r.out);
  r = cli(['setting', 'email_hour', '13']);
  check('setting email_hour only takes 0 to 11', r.code === 1 && /email_hour is a whole hour from 0 to 11/.test(r.out), r.out);
  r = cli(['setting', 'email_hour', '3']);
  check('setting email_hour needs nothing else now (the trigger runs every hour)', r.code === 0 && /first hourly run past 3:00 in its own time zone\. Nothing else needs changing\./.test(r.out) && !/email-triggers on/.test(r.out), r.out);
  r = cli(['setting', 'venmo', '@someone']);
  check('setting venmo says each gym’s Venmo is on the Gyms tab now', r.code === 0 && /no longer reads venmo from Settings/.test(r.out), r.out);

  // Day 3 at OKC: Ann logged nothing for Monday, so her preview has the Overdue box.
  await at('2027-01-13T01:00:00-06:00');
  r = cli(['email-preview', 'okc', 'ann@example.com']);
  const file = (/Saved the email as (.+\.html)/.exec(r.out) || [])[1];
  check('email-preview saves the page under dev/screenshots/email-previews and prints the text', r.code === 0 && !!file && fs.existsSync(file) && file.startsWith(PREVIEWS) &&
    /Subject: Day 3 · /.test(r.out) && /You haven’t logged Monday, January 11 \(Day 1\) yet/.test(r.out) && /"overdue": true/.test(r.out), r.out);
  check('…the saved page is the email', !!file && /<!doctype html>/.test(fs.readFileSync(file, 'utf8')) && /Koda OKC/.test(fs.readFileSync(file, 'utf8')));
  r = cli(['email-preview', 'okc', '--date=2027-01-05']);
  check('email-preview before Day 1 says there’s no email that day', r.code === 0 && /No daily email on 2027-01-05/.test(r.out), r.out);
  r = cli(['email-preview', 'okc', '--date=2027-13-01']);
  check('email-preview refuses a date that isn’t one', r.code === 1 && /--date needs a real day/.test(r.out), r.out);
  r = cli(['email-send', 'okc']);
  // (Every command it prints names the day, so it still means that day if it's run later: 11/24 review.)
  check('email-send without --yes is a dry run that lists who gets what, and what --yes would do', r.code === 0 && /1 would get "Day 3 · /.test(r.out) && /- ann@example.com {2}\(overdue\)/.test(r.out) &&
    /Nothing sent\. To send it to all 1: node dev\/live\.js email-send okc --date=2027-01-13 --yes/.test(r.out), r.out);
  check('…and nothing was sent', (await get('/dev/emails')).length === 0);
  r = cli(['email-send', 'okc', '--yes=abc']);
  check('email-send --yes takes no value', r.code === 1 && /--yes takes no value here/.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--force']);
  check('email-send --force only goes with --yes', r.code === 1 && /--force only goes with --yes/.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--yes']);
  let mail = await get('/dev/emails');
  check('email-send --yes sends it (the dev world’s provider is mailapp, so it lands in /dev/emails)', r.code === 0 && /Sent 1, failed 0/.test(r.out) && mail.length === 1 && mail[0].to === 'ann@example.com' && /You haven’t logged/.test(mail[0].htmlBody), r.out);
  r = cli(['email-send', 'okc', '--yes']);
  check('a second send of today’s is refused without --force', r.code === 1 && /already gone out/.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--yes', '--force']);
  check('…and goes with --force', r.code === 0 && /Sent 1/.test(r.out) && (await get('/dev/emails?clear=1')).length === 2, r.out);
  r = cli(['email-send', 'okc']);
  check('…after which the dry run says today’s went out, and --yes --force is the way to send it again', r.code === 0 && /Today’s has already gone out, and nobody is waiting for it to be sent again\. To send it to all 1 again anyway: node dev\/live\.js email-send okc --date=2027-01-13 --yes --force/.test(r.out), r.out);

  // Another day, by hand (11/23 review): a later day is refused (that morning's run sends it), an
  // earlier one needs --force, and --to sends any day's to one address without marking anything.
  r = cli(['email-send', 'okc', '--date=2027-01-14']);
  check('email-send a later day (dry run): says it hasn’t come yet, and offers --to, never a send to the gym', r.code === 0 && /2027-01-14 hasn’t come yet: that morning’s run sends it\. To try it on one address now: node dev\/live\.js email-send okc --date=2027-01-14 --to=<email> --yes/.test(r.out) && !/--date=2027-01-14 --yes/.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--date=2027-01-14', '--yes', '--force']);
  check('…and a real send of it is refused, even with --force (exit 1)', r.code === 1 && /That day hasn’t come yet/.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--date=2027-01-12', '--yes']);
  check('a real send of an earlier day needs --force (exit 1)', r.code === 1 && /an earlier day’s: everyone who got it then would get it again/.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--date=2027-01-14', '--to=kevin.test@example.com']);
  check('email-send --to (dry run): that one address, with the gym’s common email (not on the list)', r.code === 0 && /kevin\.test@example\.com would get the gym’s common email \(they aren’t on the list that day: nobody on Participants has that email\): "Day 4 · /.test(r.out) && /--to=kevin\.test@example\.com --yes/.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--date=2027-01-14', '--to=kevin.test@example.com', '--yes']);
  mail = await get('/dev/emails?clear=1');
  check('email-send --to --yes sends it to just that address, a later day included, and marks nothing', r.code === 0 && /Sent 1, failed 0 \(okc, 2027-01-14, only to kevin\.test@example\.com: the gym’s common email; nothing was marked\)/.test(r.out) && mail.length === 1 && mail[0].to === 'kevin.test@example.com' && /Day 4 · /.test(mail[0].subject), r.out);
  r = cli(['email-send', 'okc', '--to=ann@example.com']);
  check('email-send --to someone on the list: their own email', r.code === 0 && /ann@example\.com would get their own email \(with the Overdue box\): "Day 3 · /.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--to=nobody']);
  check('email-send --to needs an address', r.code === 1 && /--to needs the one address/.test(r.out), r.out);
  r = cli(['email-send', 'okc', '--to=ann@example.com', '--yes', '--force']);
  check('email-send --to doesn’t take --force', r.code === 1 && /--force doesn’t go with --to/.test(r.out), r.out);

  r = cli(['email-triggers', 'on']);
  check('email-triggers on: one hourly trigger for every gym’s zone, and says what’s still off', r.code === 0 && /runs every hour: each gym’s goes on the first run past 3:00 in its own time zone \(America\/Denver, America\/Chicago\)/.test(r.out) && /daily_email is FALSE/.test(r.out), r.out);
  r = cli(['email-triggers']);
  check('email-triggers lists it', r.code === 0 && /"on": true/.test(r.out) && (r.out.match(/"every": "hour"/g) || []).length === 1, r.out);
  r = cli(['email-triggers', 'maybe']);
  check('email-triggers takes on, off or nothing', r.code === 1 && /takes on, off, or nothing/.test(r.out), r.out);
  r = cli(['email-triggers', 'off']);
  check('email-triggers off removes them', r.code === 0 && /"on": false/.test(r.out), r.out);

  // The dev hooks the app and e2e use.
  await at('2027-01-14T03:10:00-06:00');
  const dailyRows = async () => (await rows('Log')).filter((l) => /^Daily email/.test(l.What)).length;
  const rowsBefore = await dailyRows(); // (the --to send above has one for 2027-01-14: it's a send by hand)
  const dry = await get('/dev/run-daily?gym=okc&dry=1');
  mail = await get('/dev/emails');
  check('/dev/run-daily?gym=okc&dry=1 puts OKC’s emails in /dev/emails, sending nothing', dry.ok && dry.dryRun && dry.gyms.length === 1 && dry.gyms[0].count === 1 && mail.length === 1 && mail[0].daily && mail[0].dryRun && /email-off\?u=/.test(mail[0].emailOff), JSON.stringify(dry));
  const all = await get('/dev/run-daily?dry=1');
  check('/dev/run-daily?dry=1 does every gym', all.ok && all.gyms.map((g) => g.gym).join() === 'ironview,okc,native,norman,downtown,tulsa' && all.emails.length === 3, JSON.stringify(all.gyms));
  check('…and marks nothing as sent (no Log row, OKC’s day still open)', (await dailyRows()) === rowsBefore && !/okc 2027-01-14/.test(cli(['gyms']).out));
  const link = await get('/dev/email-off?email=ann@example.com');
  check('/dev/email-off gives a person’s signed link', link.ok && /^R[A-Z2-9]{6}$/.test(link.u) && /^[0-9a-f]{24}$/.test(link.s) && link.path === '/?gym=okc#/email-off?u=' + link.u + '&s=' + link.s && link.url.endsWith(link.path.slice(1)), JSON.stringify(link));
  check('…the same link as in her email', mail[0].emailOff === link.url, mail[0].emailOff + ' vs ' + link.url);
  const off = await api({ action: 'emailOff', u: link.u, s: link.s });
  check('emailOff with it turns her daily email off', off.ok && off.first === 'ann' && (await rows('Participants')).find((p) => p.Email === 'ann@example.com')['Daily Email'] === 'Off', JSON.stringify(off));
  await api({ action: 'adminSetup', key: KEY, settings: { daily_email: true } });
  await get('/dev/emails?clear=1');
  const trig = await get('/dev/run-daily');
  mail = await get('/dev/emails');
  check('/dev/run-daily runs the trigger: Tulsa (Bea) goes, OKC has nobody left, Iron View waits for Denver', trig.ok && trig.gyms.find((g) => g.gym === 'tulsa').status === 'sent' && trig.gyms.find((g) => g.gym === 'okc').status === 'nobody' && trig.gyms.find((g) => g.gym === 'ironview').status === 'not due' && mail.length === 1 && mail[0].to === 'bea@example.com', JSON.stringify(trig));
  const real = await get('/dev/run-daily?gym=ironview');
  check('/dev/run-daily?gym=ironview sends Iron View’s now', real.ok && real.sent === 1 && (await get('/dev/emails')).some((m) => m.to === 'ivy@example.com'), JSON.stringify(real));
  r = cli(['gyms']);
  check('gyms shows the last day each gym’s went out', r.code === 0 && /Last sent: ironview 2027-01-14, okc 2027-01-13, native never, norman never, downtown never, tulsa 2027-01-14/.test(r.out), r.out);
  const venmo = await get('/dev/gym?gym=okc&col=Venmo&value=' + encodeURIComponent('@koda-okc'));
  const okcCfg = (await api({ action: 'config' })).config.gyms.find((g) => g.id === 'okc');
  check('/dev/gym sets a Gyms tab cell, and the app sees it at once', venmo.ok && okcCfg.venmo === '@koda-okc', JSON.stringify(okcCfg));
  check('/dev/gym refuses a gym or column that isn’t there', (await get('/dev/gym?gym=austin&col=Venmo&value=x')).ok === false && (await get('/dev/gym?gym=okc&col=Paypal&value=x')).ok === false);

  // ---- The 11/24 review: failed sends, as Kevin meets them, through the dev world's fake Resend
  // (the mock answers every request itself, here on this computer).
  await get('/dev/reset');
  await at('2027-01-03T10:00:00-07:00');
  await api({ action: 'adminSetup', key: KEY, settings: { welcome_email: false, daily_email: true } });
  for (const p of ['amy', 'ben', 'cat', 'dan']) await join(p + '@example.com', 'okc');
  await join('eve@example.com', 'tulsa');
  // Dan's address got in before the stricter check (as 1.7 let it).
  await get('/dev/cell?email=dan%40example.com&col=Email&value=' + encodeURIComponent('dan@gmail.com.'));
  check('/dev/resend?on=1: the dev world’s emails through the fake Resend', (await get('/dev/resend?on=1')).ok && (await get('/dev/resend?fail=ben%40example.com&how=refuse')).ok && (await get('/dev/resend?fail=eve%40example.com&how=lost')).ok);
  // Tuesday's only run is at 11:10 in Oklahoma: Ben is turned down, Eve's batch gets no answer.
  await at('2027-01-12T11:10:00-06:00');
  const tue = await fetch(BASE + '/dev/run-daily').then((x) => x.json());
  check('the alarm names the day in each command: OKC’s last run before noon says to send it by hand, Tulsa’s unconfirmed one to check Resend’s log first',
    tue.ok === false && /OKC: 1 of 3 not sent \(that was the last run before noon, so send it by hand: node dev\/live\.js email-send okc --date=2027-01-12 --yes sends it to them/.test(tue.error) &&
    /Tulsa: 1 of 1 got no answer from Resend, so they may have it, and nothing sends it to them again on its own \(check Resend’s log, then node dev\/live\.js email-send tulsa --date=2027-01-12 --yes sends it again/.test(tue.error) && /: eve@example\.com\./.test(tue.error), String(tue.error).slice(0, 600));
  const log = (await rows('Log')).filter((l) => /^Daily email · OKC · 2027-01-12/.test(l.What)).pop() || {};
  check('…and OKC’s Log row names Dan, whose address isn’t valid', /· 1 skipped, address not valid$/.test(log.What) && /skipped, address not valid \(fix Email on Participants and Accounts\): dan@gmail\.com\./.test(log.Detail), JSON.stringify(log));
  r = cli(['gyms']);
  check('gyms counts Dan as skipped (not "on"), lists his address to fix, and shows each gym’s list for its day with the command',
    r.code === 0 && /4 people · daily email on 3, off 0, 1 skipped \(address not valid\)/.test(r.out) && /the daily email skips them until Email is fixed on both Participants and Accounts:\n {2}! dan Cli <dan@gmail\.com\.> \(OKC\)/.test(r.out) &&
    /! okc 2027-01-12: 1 whose email failed, waiting to be sent again \(node dev\/live\.js email-send okc --date=2027-01-12 shows them\)/.test(r.out) &&
    /! tulsa 2027-01-12: 1 unconfirmed \(no answer from Resend: they may have it\), waiting to be sent again \(node dev\/live\.js email-send tulsa --date=2027-01-12 shows them\)/.test(r.out) && /"badEmail": 1/.test(r.out), r.out);
  // Wednesday's run goes fine, and Tuesday's lists stay (they used to be deleted by it).
  await get('/dev/resend?clear=1');
  await at('2027-01-13T03:10:00-06:00');
  const wed = await get('/dev/run-daily');
  check('Wednesday’s run sends Wednesday’s', wed.ok && wed.gyms.find((g) => g.gym === 'okc').sent === 3, JSON.stringify(wed).slice(0, 300));
  await at('2027-01-13T07:30:00-06:00');
  r = cli(['email-send', 'okc', '--date=2027-01-12']);
  check('the next morning, email-send okc --date=<Tuesday> shows Ben waiting and Dan skipped, and --yes would go to just Ben',
    r.code === 0 && /1 of them are waiting for it to be sent again \(their send that day failed\):\n {2}- ben@example\.com/.test(r.out) && /1 skipped, address not valid \(fix Email on Participants and Accounts\): dan@gmail\.com\./.test(r.out) &&
    /To send it to just the 1 waiting: node dev\/live\.js email-send okc --date=2027-01-12 --yes \(with --force it goes to all 3 again\)/.test(r.out), r.out);
  await get('/dev/emails?clear=1');
  r = cli(['email-send', 'okc', '--date=2027-01-12', '--yes']);
  mail = await get('/dev/emails');
  check('…and with --yes Tuesday’s goes to Ben only', r.code === 0 && /Sent 1, failed 0 \(okc, 2027-01-12, to the ones waiting\)\./.test(r.out) && mail.length === 1 && mail[0].to === 'ben@example.com' && /^Day 2 · /.test(mail[0].subject) && mail[0].via === 'resend', r.out + JSON.stringify(mail.map((m) => m.to)));
  r = cli(['email-send', 'tulsa', '--date=2027-01-12']);
  check('email-send tulsa --date=<Tuesday> lists Eve as unconfirmed: check Resend’s log first', r.code === 0 && /1 of them are unconfirmed: their send that day got no answer from Resend, so they may have it\. Check Resend’s log first/.test(r.out) && /- eve@example\.com/.test(r.out) && /To send it to just the 1 waiting: node dev\/live\.js email-send tulsa --date=2027-01-12 --yes/.test(r.out), r.out);
  r = cli(['email-send', 'tulsa', '--date=2027-01-12', '--yes']);
  mail = await get('/dev/emails?clear=1');
  check('…her resend is the same batch with the same Idempotency-Key, so Resend sends her nothing again (it took the first)', r.code === 0 && /Sent 1, failed 0 \(tulsa, 2027-01-12, to the ones waiting\)\./.test(r.out) && !mail.some((m) => m.to === 'eve@example.com'), r.out + JSON.stringify(mail.map((m) => m.to)));
  // By hand while a run is still to come (the trigger is on, before 11): the next run sends it; in
  // the afternoon none is left, so: send it by hand, with the day (it used to say "the next run").
  cli(['email-triggers', 'on']);
  await get('/dev/resend?fail=ben%40example.com&how=refuse');
  await at('2027-01-14T09:00:00-06:00');
  r = cli(['email-send', 'okc', '--yes']);
  check('a hand send before 11 that fails for one: the next run before noon sends it to them (or the command, with --date, now)', r.code === 0 && /Sent 2, failed 1 \(okc, 2027-01-14\)\. The 1 it failed for are kept: the next run before noon sends it to them \(or node dev\/live\.js email-send okc --date=2027-01-14 --yes now\)\./.test(r.out), r.out);
  await at('2027-01-14T13:00:00-06:00');
  r = cli(['email-send', 'okc', '--yes']);
  check('…the same in the afternoon: send it by hand, with --date', r.code === 0 && /Sent 0, failed 1 \(okc, 2027-01-14, to the ones waiting\)\. The 1 it failed for are kept: send it by hand: node dev\/live\.js email-send okc --date=2027-01-14 --yes/.test(r.out), r.out);
  for (const p of ['amy', 'cat']) await get('/dev/resend?fail=' + p + '%40example.com&how=down');
  await at('2027-01-15T13:00:00-06:00');
  r = cli(['email-send', 'okc', '--yes']);
  check('a hand send in the afternoon where nothing went out: the day is open again, and it says to send it by hand (not "the next run before noon")', r.code === 0 && /Sent 0, failed 3 \(okc, 2027-01-15\)\. None of it went out, so the day is open again: send it by hand: node dev\/live\.js email-send okc --date=2027-01-15 --yes/.test(r.out) && !/next run before noon/.test(r.out), r.out);
  cli(['email-triggers', 'off']);
  await get('/dev/resend?off=1');

  // Pay links, one-team gyms and add-ons (1.10.0, Kevin 12/8/2026). The add-ons file holds the
  // providers' addresses, so live.js never prints anything from it, and the backend only says where
  // requests go in words.
  await get('/dev/reset');
  await api({ action: 'adminSetup', key: KEY, settings: { welcome_email: false } });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'res27-addons-'));
  const PROVIDER = 'nutrition.coach@example.com';
  const addOnsFile = path.join(dir, 'addons.json');
  fs.writeFileSync(addOnsFile, JSON.stringify({ rows: [
    { gym: 'All', key: 'recovery-pass', addOn: 'Recovery pass', price: '$99' },
    { gym: 'downtown', key: 'nutrition', addOn: 'Nutrition coaching', price: '$125 for 6 weeks', notify: PROVIDER },
    { gym: 'downtown', key: 'massage', addOn: 'Massage', price: '$45', link: 'https://massage.example.com/book' },
    { gym: 'native', key: 'inbody', addOn: 'InBody scan', price: 'Included' },
  ] }, null, 2));
  const badFile = path.join(dir, 'bad.json');
  fs.writeFileSync(badFile, '{\n  "rows": [\n    { "gym": "okc", "notify": "' + PROVIDER + '" x }\n  ]\n}\n');
  r = cli(['addons-load', badFile]);
  check('addons-load: a file that isn’t JSON says which line, and nothing from the file (exit 1)', r.code === 1 && /bad\.json is not valid JSON \(line 3\)\. Nothing was sent\./.test(r.out) && !r.out.includes(PROVIDER), r.out);
  r = cli(['addons-load', addOnsFile, '--dry']);
  check('addons-load --dry: each gym’s list and what changes, where requests go in words; nothing is written',
    r.code === 0 && /Would load 4 row\(s\)/.test(r.out) && /downtown: 3 add-ons · added recovery-pass, nutrition, massage/.test(r.out) && /- Nutrition coaching · request, emailed to its Notify Email · everyone {2}\[nutrition\]/.test(r.out) &&
    /okc: 1 add-on · added recovery-pass/.test(r.out) && !r.out.includes(PROVIDER) && (await rows('Add-ons')).length === 0, r.out);
  r = cli(['addons-load', addOnsFile]);
  check('addons-load writes the tab', r.code === 0 && /Loaded 4 row\(s\)/.test(r.out) && (await rows('Add-ons')).length === 4 && !r.out.includes(PROVIDER), r.out);
  await join('dee@example.com', 'downtown', { addOns: ['nutrition', 'recovery-pass'] });
  r = cli(['addons']);
  check('addons: each gym’s add-ons, where requests go (in words) and how many so far',
    r.code === 0 && /Downtown \(downtown\): 3 add-ons\n {6}- Recovery pass · \$99 · request, emailed to Settings’ contact_email [^\n]* · everyone · 1 request {2}\[recovery-pass\]/.test(r.out) &&
    /- Nutrition coaching · \$125 for 6 weeks · request, emailed to its Notify Email · everyone · 1 request/.test(r.out) && /- Massage · \$45 · link \(opens its page; nothing is recorded\)/.test(r.out) &&
    /Iron View \(ironview\): 1 add-on\n {6}- Recovery pass · \$99 · request, emailed to the gym’s Contact Email/.test(r.out) && !r.out.includes(PROVIDER), r.out);
  check('…and an included one is only shown (1.11.0)', /Native \(native\): 2 add-ons\n[^\n]*Recovery pass[^\n]*\n {6}- InBody scan · Included · included \(only shown: no button, nothing to ask for\) · everyone {2}\[inbody\]/.test(r.out), r.out);
  // Nowhere to send one: no Notify Email, no Contact Email at OKC, and contact_email cleared.
  cli(['setting', 'contact_email', '--clear']);
  await join('eli@example.com', 'okc', { addOns: ['recovery-pass'] });
  r = cli(['addons-resend']);
  check('addons-resend lists the requests whose email didn’t go, with the code --yes needs',
    r.code === 0 && /1 add-on request\(s\) whose email didn’t go:\n {2}- eli Cli <eli@example\.com> · okc · Recovery pass · NOT SENT \(no address\) · to NOWHERE/.test(r.out) && /Nothing sent\. To send exactly these: node dev\/live\.js addons-resend --yes=[0-9a-f]{6}/.test(r.out), r.out);
  const resendCode = (/--yes=([0-9a-f]{6})/.exec(r.out) || [])[1];
  cli(['gym-set', 'okc', 'Contact Email', 'hello.okc@example.com']);
  r = cli(['addons-resend', '--yes=abcdef']);
  check('…a code that isn’t the list’s sends nothing (exit 1)', r.code === 1 && /The list changed since you looked/.test(r.out), r.out);
  await get('/dev/emails?clear=1');
  r = cli(['addons-resend', '--yes=' + resendCode]);
  mail = await get('/dev/emails?clear=1');
  check('…and --yes=<code> sends exactly that list, to where it goes now',
    r.code === 0 && /Sent 1, in 1 email group\(s\)\./.test(r.out) && mail.length === 1 && mail[0].to === 'hello.okc@example.com' && mail[0].subject === '[OKC] Add-on request: Recovery pass · eli Cli' && (await rows('Add-on Requests')).every((x) => x.Emailed === 'Sent'), r.out);
  r = cli(['addons-test', 'downtown', 'nutrition']);
  mail = await get('/dev/emails?clear=1');
  check('addons-test sends one sample marked TEST to where that add-on’s requests go, and says where in words',
    r.code === 0 && /Sent a sample request for Nutrition coaching \(downtown\), marked TEST, to its Notify Email\. Nothing was written to the tabs\./.test(r.out) && !r.out.includes(PROVIDER) && mail.length === 1 && mail[0].to === PROVIDER && /^\[TEST\] \[Downtown\] Add-on request: Nutrition coaching · Sample Person$/.test(mail[0].subject), r.out);
  // With the owner's address in Contact Email, the owner gets a copy (1.11.0, Kevin 12/9/2026).
  r = cli(['gym-set', 'downtown', 'Contact Email', 'owner@example']);
  check('gym-set Contact Email refuses an address no email can go to (exit 1)', r.code === 1 && /Contact Email needs one email address, like owner@example\.com\. Nothing was changed\./.test(r.out), r.out);
  cli(['gym-set', 'downtown', 'Contact Email', 'owner.downtown@example.com']);
  r = cli(['addons']);
  check('addons says the gym’s owner gets a copy', /- Nutrition coaching · \$125 for 6 weeks · request, emailed to its Notify Email, with a copy to the gym’s Contact Email · everyone · 1 request/.test(r.out) && !r.out.includes(PROVIDER), r.out);
  r = cli(['addons-test', 'downtown', 'nutrition']);
  mail = await get('/dev/emails?clear=1');
  check('…and addons-test sends the owner’s copy too', r.code === 0 && /marked TEST, to its Notify Email, with a copy to the gym’s Contact Email\. Nothing was written/.test(r.out) && mail.map((m) => m.to).join() === PROVIDER + ',owner.downtown@example.com' && /Just so you know: this also went to the person who runs it/.test(mail[1].htmlBody), r.out);
  r = cli(['addons-test', 'native', 'inbody']);
  check('…but not for an included one (exit 1)', r.code === 1 && /That one is included: nothing is emailed for it\./.test(r.out), r.out);
  r = cli(['addons-test', 'downtown', 'massage']);
  check('…but not for a link add-on (exit 1)', r.code === 1 && /That one is a link add-on/.test(r.out), r.out);
  // A Pay Link: copied out of Gmail it's a Google redirect, stored as the link inside it.
  r = cli(['gym-set', 'downtown', 'Pay Link', 'https://www.google.com/url?q=https%3A%2F%2Fdev-downtown.pushpress.com%2Flanding%2Fres27&sa=D']);
  check('gym-set Pay Link stores the link inside a Google redirect, and says so', r.code === 0 && /downtown · Pay Link: \(blank\) → https:\/\/dev-downtown\.pushpress\.com\/landing\/res27\n/.test(r.out) && /That was a Google redirect link/.test(r.out), r.out);
  r = cli(['gym-set', 'downtown', 'Pay Link', 'https://example.com/pay']);
  check('…and refuses a link that isn’t a PushPress one (exit 1)', r.code === 1 && /Pay Link needs the gym’s PushPress checkout link/.test(r.out), r.out);
  cli(['gym-set', 'downtown', 'Pay Note', 'PushPress adds sales tax.']);
  cli(['gym-set', 'downtown', 'One Team', 'yes']);
  r = cli(['gym-set', 'downtown', 'Member Price', '99']);
  check('…after which Member Price goes in', r.code === 0 && /downtown · Member Price: \(blank\) → 99/.test(r.out), r.out);
  await get('/dev/gym?gym=norman&col=' + encodeURIComponent('Pay Link') + '&value=' + encodeURIComponent('http://koda-norman.pushpress.com/x'));
  r = cli(['gyms']);
  check('gyms: a gym with a Pay Link pays by PushPress (its host and note), members in PushPress, one team, its add-ons; a Pay Link typed wrong is flagged',
    r.code === 0 && /Downtown \(downtown\)[^\n]*\n[^\n]*pays by PushPress \(dev-downtown\.pushpress\.com\) with the note "PushPress adds sales tax\." · \$99 members \(paid in PushPress\)[^\n]* · one team · 3 add-ons \(2 requested\)\n/.test(r.out) &&
    /Norman \(norman\)[^\n]*\n[^\n]*pays by card \(NO LINK YET[^\n]*\n {6}! Its Pay Link isn’t a clean https:\/\/ pushpress\.com link/.test(r.out), r.out);
  await join('rob@example.com', 'downtown', { memberType: 'remote', payment: 'pushpress', price: 99 });
  r = cli(['set-gym', 'rob@example.com', 'okc']);
  check('set-gym away from a PushPress gym before Paid is marked: not re-priced, and says why', r.code === 0 && /Not re-priced: they pay by PushPress at downtown and aren’t marked paid/.test(r.out) && /"pushPressHold": true/.test(r.out), r.out);
  r = cli(['gym-set', 'downtown', 'Pay Link', '--clear']);
  check('gym-set: clearing the Pay Link a Member Price relies on warns', r.code === 0 && /Warning: Downtown still has a Member Price, but now no Pay Link or Member Billing/.test(r.out), r.out);
  fs.rmSync(dir, { recursive: true, force: true });

  // Spouse and late pay links (1.20.0, Kevin 1/2/2027), at Norman: Central time.
  const PP = 'https://dev-norman.pushpress.com/landing/';
  const clock = (await get('/dev/time')).now;
  // What gyms prints for Norman after its two usual lines, and everything it prints for the rest.
  const norman = () => {
    const out = cli(['gyms']).out;
    const own = (/ {2}Norman \(norman\)[^\n]*\n[^\n]*\n((?: {6}[^\n]*\n)*)/.exec(out) || ['', '(no Norman)'])[1];
    return { own, rest: out.replace(/ {2}Norman \(norman\)[^\n]*\n(?: {6}[^\n]*\n)*/, '') };
  };
  cli(['gym-set', 'norman', 'Pay Link', PP + 'resolutions-2027']);
  const plain = norman();
  r = cli(['gym-set', 'norman', 'Spouse Pay Link', PP + 'spouse']);
  check('gym-set Spouse Pay Link at a gym with no Spouse Discount: stored, and the warning says it’s never used',
    r.code === 0 && r.out.includes('norman · Spouse Pay Link: (blank) → ' + PP + 'spouse\n') && /\nWarning: Spouse Pay Link is set, but Norman has no Spouse Discount, so nobody owes the spouse price and it’s never used\.\n/.test(r.out), r.out);
  const unused = norman().own;
  check('…gyms prints no extra line for a gym with only a Pay Link, and with the spouse link its full-price link and that same sentence',
    plain.own === '' && unused === '      PushPress: full price → ' + PP + 'resolutions-2027\n      ! Spouse Pay Link is set, but Norman has no Spouse Discount, so nobody owes the spouse price and it’s never used.\n', plain.own + unused);
  r = cli(['gym-set', 'norman', 'Spouse Discount', '50%']);
  const pair = norman();
  check('…with a Spouse Discount there’s no warning, and gyms prints the one pair of links; every other gym prints as it did',
    r.code === 0 && !/Warning/.test(r.out) && pair.own === '      PushPress: full price → ' + PP + 'resolutions-2027 · spouse price → ' + PP + 'spouse\n' && pair.rest === plain.rest, r.out + pair.own);
  for (const column of ['Spouse Pay Link', 'Late Pay Link', 'Late Spouse Pay Link']) {
    r = cli(['gym-set', 'norman', column, 'https://example.com/pay']);
    check('gym-set ' + column + ' refuses a link that isn’t a PushPress one (exit 1)', r.code === 1 && r.out.includes('"error": "' + column + ' needs the gym’s PushPress checkout link: https:// and a pushpress.com address') && /Nothing was changed\./.test(r.out) && /"code": "value"/.test(r.out), r.out);
  }
  r = cli(['gym-set', 'norman', 'Late Pay From', 'January-ish']);
  check('gym-set Late Pay From refuses what isn’t a date (exit 1)', r.code === 1 && /Late Pay From needs a date, like 2027-01-11\. Nothing was changed\./.test(r.out) && /"code": "value"/.test(r.out), r.out);
  check('…and none of those four changed anything', norman().own === pair.own, norman().own);
  r = cli(['gym-set', 'norman', 'Late Pay Link', 'https://www.google.com/url?q=' + encodeURIComponent(PP + 'late') + '&sa=D']);
  const half = norman().own;
  check('gym-set Late Pay Link stores the link inside a Google redirect; with no Late Pay From yet it warns, and gyms says so under the one pair',
    r.code === 0 && r.out.includes('norman · Late Pay Link: (blank) → ' + PP + 'late\n') && /That was a Google redirect link/.test(r.out) && /\nWarning: Late Pay Link is set, but Norman has no working Late Pay From, so it’s never used\.\n/.test(r.out) &&
    half === pair.own + '      ! Late Pay Link is set, but Norman has no working Late Pay From, so it’s never used.\n', r.out + half);
  r = cli(['gym-set', 'norman', 'Late Pay From', '1/11/2027']);
  check('gym-set Late Pay From takes 1/11/2027, stores 2027-01-11, and the warning is gone', r.code === 0 && /norman · Late Pay From: \(blank\) → 2027-01-11\n/.test(r.out) && !/Warning/.test(r.out), r.out);
  const before = 'PushPress before 2027-01-11 (the gym’s own date)';
  const from = 'PushPress from 2027-01-11 (the gym’s own date)';
  const early = 'full price → ' + PP + 'resolutions-2027 · spouse price → ' + PP + 'spouse\n';
  const late = 'full price → ' + PP + 'late · spouse price → NO LINK (Norman sends them one)\n';
  await at('2027-01-10T23:55:00-06:00');
  const eve = norman().own;
  check('gyms with a late setup, five minutes before the day at the gym: both pairs, the first in use, NO LINK for late spouses, and no issue',
    eve === '      ' + before + ', IN USE TODAY: ' + early + '      ' + from + ': ' + late, eve);
  await at('2027-01-11T00:05:00-06:00');
  const day = norman().own;
  const todays = (await api({ action: 'config' })).config.gyms.find((g) => g.id === 'norman');
  check('…and five minutes into it there (still January 10 in Colorado): the second pair is in use, and the app has those links',
    day === '      ' + before + ': ' + early + '      ' + from + ', IN USE TODAY: ' + late && todays.payLink === PP + 'late' && todays.paySpouseLink === '', day + JSON.stringify(todays));
  r = cli(['gym-set', 'norman', 'Late Spouse Pay Link', PP + 'late']);
  const same = norman().own;
  check('gym-set Late Spouse Pay Link with the full-price page’s link warns, and gyms shows the link with that issue',
    r.code === 0 && /\nWarning: Late Spouse Pay Link is the same link as Late Pay Link, so a spouse would be sent to the full-price page\.\n/.test(r.out) &&
    same.endsWith('spouse price → ' + PP + 'late\n      ! Late Spouse Pay Link is the same link as Late Pay Link, so a spouse would be sent to the full-price page.\n'), r.out + same);
  r = cli(['gym-set', 'norman', 'Late Spouse Pay Link', PP + 'spouse']);
  check('…and the spouse page’s own link in both spouse cells is fine', r.code === 0 && !/Warning/.test(r.out) && norman().own.endsWith('full price → ' + PP + 'late · spouse price → ' + PP + 'spouse\n'), r.out);
  await get('/dev/gym?gym=norman&col=' + encodeURIComponent('Pay Link') + '&value=' + encodeURIComponent('http://dev-norman.pushpress.com/x'));
  const broken = norman().own;
  check('gyms with a Pay Link typed wrong over them: its usual line first, then the issue, and no links',
    /^ {6}! Its Pay Link isn’t a clean https:\/\/ pushpress\.com link[^\n]*\n {6}! Norman has no working Pay Link, so people there don’t pay in PushPress and these aren’t used: Spouse Pay Link, Late Pay Link, Late Spouse Pay Link, Late Pay From\.\n$/.test(broken), broken);
  for (const column of ['Spouse Pay Link', 'Late Pay Link', 'Late Spouse Pay Link', 'Late Pay From', 'Spouse Discount', 'Pay Link']) r = cli(['gym-set', 'norman', column, '--clear']);
  check('gym-set --clear blanks them all: no extra lines left', r.code === 0 && norman().own === '', norman().own);
  await at(clock);

  // Welcome emails that didn't go (1.12.0): past the hourly limit, or failed.
  const cell = (email, col, value) => get('/dev/cell?email=' + encodeURIComponent(email) + '&col=' + encodeURIComponent(col) + '&value=' + encodeURIComponent(value));
  r = cli(['welcome-resend']);
  check('welcome-resend with welcome_email off says so (exit 1)', r.code === 1 && /welcome_email is FALSE in Settings/.test(r.out), r.out);
  await api({ action: 'adminSetup', key: KEY, settings: { welcome_email: true } });
  r = cli(['welcome-resend']);
  check('…and with it on, nothing is waiting: everyone so far signed up while it was off', r.code === 0 && /0 welcome email\(s\) that didn’t go:\n {2}\(none\)/.test(r.out) && /"note": "Nothing to send\."/.test(r.out), r.out);
  await cell('dee@example.com', 'Welcome Email', 'HELD (hourly limit)');
  await cell('rob@example.com', 'Welcome Email', 'NOT SENT (see Log)');
  await cell('eli@example.com', 'Welcome Email', 'HELD (hourly limit)');
  const junk = await cell('eli@example.com', 'Status', 'Removed');
  r = cli(['summary']);
  check('summary says whose welcome email didn’t go, and how many the hour has sent', r.code === 0 && /"welcomeUnsent": \[\s*"dee Cli <dee@example\.com> · Downtown: HELD \(hourly limit\)",\s*"rob Cli <rob@example\.com> · OKC: NOT SENT \(see Log\)"\s*\]/.test(r.out) && /"welcome": \{\s*"thisHour": 0,\s*"limit": 150\s*\}/.test(r.out), r.out.slice(0, 1500));
  await get('/dev/emails?clear=1');
  r = cli(['welcome-resend']);
  check('welcome-resend lists them, not the one marked Removed, with the code --yes needs',
    junk.ok && r.code === 0 && /2 welcome email\(s\) that didn’t go:\n {2}- dee Cli <dee@example\.com> · downtown · Member · signed up [A-Z][a-z]{2} \d+, \d+:\d\d [AP]M · HELD \(hourly limit\)\n {2}- rob Cli <rob@example\.com> · okc · Remote · signed up [^\n]* · NOT SENT \(see Log\)\n/.test(r.out) && /Nothing sent\. Any that look like junk\? Set their Status to Removed on Participants, then list again\. To send exactly these: node dev\/live\.js welcome-resend --yes=[0-9a-f]{6}/.test(r.out) && (await get('/dev/emails')).length === 0, r.out);
  const welcomeCode = (/--yes=([0-9a-f]{6})/.exec(r.out) || [])[1];
  r = cli(['welcome-resend', '--yes']);
  check('…--yes alone asks for the code (exit 1)', r.code === 1 && /--yes needs the code the list printed/.test(r.out), r.out);
  r = cli(['welcome-resend', '--yes=abcdef']);
  check('…a code that isn’t the list’s sends nothing (exit 1)', r.code === 1 && /The list changed since you looked/.test(r.out) && (await get('/dev/emails')).length === 0, r.out);
  r = cli(['welcome-resend', '--yes=' + welcomeCode]);
  mail = await get('/dev/emails?clear=1');
  const marks = (await rows('Participants')).filter((x) => /^(dee|rob|eli)@/.test(x.Email)).map((x) => x.Email.split('@')[0] + ': ' + x['Welcome Email']).sort().join(' | ');
  check('…and --yes=<code> sends exactly those two and marks them Sent',
    r.code === 0 && /Sent 2\./.test(r.out) && mail.map((m) => m.to).sort().join() === 'dee@example.com,rob@example.com' && mail.every((m) => /^You’re in: Koda Resolutions 2027/.test(m.subject)) && marks === 'dee: Sent | eli: HELD (hourly limit) | rob: Sent', r.out + marks + JSON.stringify(mail.map((m) => m.subject)));
  r = cli(['welcome-resend', '--yes=' + welcomeCode]);
  check('…once: the same code again sends nothing (exit 1)', r.code === 1 && /The list changed since you looked/.test(r.out) && (await get('/dev/emails')).length === 0, r.out);
  await cell('dee@example.com', 'Welcome Email', 'HELD (hourly limit)');
  await cell('dee@example.com', 'First Name', 'You won evil.com');
  await cell('rob@example.com', 'Welcome Email', 'Held back: junk');
  r = cli(['welcome-resend']);
  const oneListed = /1 welcome email\(s\) that didn’t go:\n {2}- You won evil\.com Cli </.test(r.out);
  r = cli(['welcome-resend', '--yes=' + (/--yes=([0-9a-f]{6})/.exec(r.out) || [])[1]]);
  check('…a name with a web link typed on the sheet gets no email, and a note of Kevin’s own in the cell keeps someone off the list',
    oneListed && r.code === 0 && /Sent 0, not sent 1 \(the Log tab says why\)\./.test(r.out) && (await get('/dev/emails')).length === 0 && (await rows('Log')).some((l) => l.Who === 'dee@example.com' && /^Welcome email · there’s a web link in their name\. Fix it, clear their Welcome Email cell, then run welcome-resend again$/.test(l.Detail)), r.out);
  await cell('dee@example.com', 'First Name', 'dee');
  await api({ action: 'adminSetup', key: KEY, settings: { welcome_email: false } });

  // Questions whose email didn't go (12/27/2026).
  r = cli(['questions-resend']);
  check('questions-resend with nothing waiting says so', r.code === 0 && /0 question\(s\) whose email didn’t go:\n {2}\(none\)/.test(r.out) && /"note": "Nothing to send\."/.test(r.out), r.out);
  const token = (await api({ action: 'login', email: 'dee@example.com', password: 'secret1' })).token;
  await get('/dev/mail-down');
  const asked = await api({ action: 'ask', token, question: 'Can I swap Tuesday and Thursday? I work late on Thursdays, every week.' });
  await get('/dev/mail-down?off=1');
  await get('/dev/emails?clear=1');
  r = cli(['summary']);
  check('summary says whose question didn’t go: who, gym, when and its first 60 characters', asked.ok && asked.sent === false && r.code === 0 && /"questionsUnsent": \[\s*"dee Cli <dee@example\.com> · Downtown · [A-Z][a-z]{2} \d+, \d+:\d\d [AP]M: Can I swap Tuesday and Thursday\? I work late on Thursdays, e"\s*\]/.test(r.out), JSON.stringify(asked) + r.out.slice(0, 1500));
  r = cli(['questions-resend']);
  check('questions-resend lists it with where it goes in words, and the code --yes needs; nothing is sent',
    r.code === 0 && /1 question\(s\) whose email didn’t go:\n {2}- dee Cli <dee@example\.com> · downtown · asked [^\n]*M · to (the gym’s Contact Email|Settings’ contact_email) · Can I swap Tuesday[^\n]*, e\n/.test(r.out) && /To send exactly these: node dev\/live\.js questions-resend --yes=[0-9a-f]{6}/.test(r.out) && (await get('/dev/emails')).length === 0, r.out);
  const askCode = (/--yes=([0-9a-f]{6})/.exec(r.out) || [])[1];
  r = cli(['questions-resend', '--yes']);
  check('…--yes alone asks for the code (exit 1)', r.code === 1 && /--yes needs the code the list printed/.test(r.out), r.out);
  r = cli(['questions-resend', '--yes=abcdef']);
  check('…a code that isn’t the list’s sends nothing (exit 1)', r.code === 1 && /The list changed since you looked/.test(r.out) && (await get('/dev/emails')).length === 0, r.out);
  r = cli(['questions-resend', 'ann@example.com']);
  check('…and it takes no arguments (exit 1)', r.code === 1 && /questions-resend takes 0 argument\(s\), not 1/.test(r.out), r.out);
  r = cli(['questions-resend', '--yes=' + askCode]);
  mail = await get('/dev/emails?clear=1');
  check('…and --yes=<code> sends exactly that one, to the gym with replies to the person, and marks it Sent',
    r.code === 0 && /Sent 1\./.test(r.out) && mail.length === 1 && mail[0].replyTo === 'dee@example.com' && /I work late on Thursdays, every week\./.test(mail[0].htmlBody) && (await rows('Questions')).map((q) => q.Emailed).join() === 'Sent', r.out + JSON.stringify(mail.map((m) => [m.to, m.replyTo])));
  r = cli(['questions-resend', '--yes=' + askCode]);
  check('…once: the same code again sends nothing (exit 1)', r.code === 1 && /The list changed since you looked/.test(r.out) && (await get('/dev/emails')).length === 0, r.out);

  // Sign-ups closing by themselves (12/27/2026).
  r = cli(['setting', 'registration_close', '1/17']);
  check('setting registration_close takes only a real day (exit 1)', r.code === 1 && /registration_close is a day like 2027-01-17/.test(r.out), r.out);
  cli(['setting', 'registration_close', '2027-01-17']);
  await at('2027-01-18T09:00:00-07:00');
  r = cli(['summary']);
  check('…and summary says the close date and that sign-ups are closed now', /"signUps": \{\s*"openNow": false,\s*"closeDate": "2027-01-17",\s*"problem": ""\s*\}/.test(r.out), r.out.slice(-1500));
  cli(['setting', 'registration_close', '--clear']);

  if (fs.existsSync(PREVIEWS)) for (const f of fs.readdirSync(PREVIEWS)) if (!made.has(f)) fs.unlinkSync(path.join(PREVIEWS, f));
  await get('/dev/time?clear=1');
  console.log('\n' + passed + ' passed, ' + failed + ' failed.');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => {
  console.error('FAILED', e);
  process.exitCode = 1;
});
