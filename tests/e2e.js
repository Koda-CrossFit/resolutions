'use strict';

/**
 * Browser walkthrough against the local dev server (node dev/server.js must be running on 8790,
 * or set E2E_BASE, e.g. E2E_BASE=http://localhost:8795 for PORT=8795 node dev/server.js).
 *   node tests/e2e.js [outDir]
 * Uses Playwright from Desktop\Claude\sugarwod-skill. Resets the dev world, so don't run it
 * while someone else is using the dev server.
 */

const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium } = require('C:/Users/kevsc/Desktop/Claude/sugarwod-skill/node_modules/playwright');

const BASE = process.env.E2E_BASE || 'http://localhost:8790';
const OUT = process.argv[2] || path.join(__dirname, '..', 'dev', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : ''));
}
const get = (p) => fetch(BASE + p).then((r) => r.json());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The six gyms (11/23/2026) as the app has them (assets/content.js), for the color checks.
const CONTENT = (() => { const window = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'content.js'), 'utf8'), { window }); return JSON.parse(JSON.stringify(window.RES27_CONTENT)); })();
const GYM_IDS = CONTENT.gyms.map((g) => g.id);
/** The sign-up's first step: pick a gym (and Continue). */
const pickGym = async (p, id) => { await p.waitForSelector('.gym-tile'); await p.click(`[data-act="pick-gym"][data-id="${id}"]`); };
const gymStep = async (p, id) => { await pickGym(p, id); await p.click('[data-act="next"]'); };
/** The habits page as shown: each habit's Yes (Y) / No (N) / unanswered (-), its Recommended badge, the Other habit typed and the lead line. */
const habitsOn = (p) => p.evaluate(() => {
  const h = {};
  document.querySelectorAll('.track[data-track]').forEach((row) => {
    h[row.dataset.track] = { v: row.querySelector('.yn-btn.yes.is-on') ? 'Y' : row.querySelector('.yn-btn.no.is-on') ? 'N' : '-', rec: !!row.querySelector('.t-title .badge') };
  });
  const other = document.querySelector('[data-field="other.0"]');
  return { h, other: other ? other.value : null, lead: (document.querySelector('.flow-body .lead') || {}).textContent || '' };
});
/** The habits marked as needing an answer, and whether the first of them is on screen. */
const markedOn = (p) => p.evaluate(() => {
  const els = Array.from(document.querySelectorAll('.track.is-missing'));
  const r = els[0] ? els[0].getBoundingClientRect() : null;
  return { missing: els.map((e) => e.dataset.track), inView: !!r && r.top >= 0 && r.bottom <= window.innerHeight, scrollY: Math.round(window.scrollY) };
});
const yesOf = (s) => Object.keys(s.h).filter((k) => s.h[k].v === 'Y').join(',');
const recOf = (s) => Object.keys(s.h).filter((k) => s.h[k].rec).join(',');
/** WCAG contrast of two #rrggbb colors. */
function contrast(a, b) {
  const lum = (c) => {
    const v = String(c).replace('#', '');
    const ch = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const hexes = (s) => String(s).match(/#[0-9a-fA-F]{6}\b/g) || [];
const norm = (s) => String(s).replace(/\s+/g, '').toLowerCase();
/** A computed rgb(…) color as #rrggbb. */
const hexOf = (rgb) => '#' + String(rgb).match(/\d+/g).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');

// The walkthrough never leaves this computer (review, 11/23/2026): the browser can't look up any
// host but this one, and every request for somewhere else (Google Fonts, YouTube thumbnails) is
// answered here. Google Fonts gets the local copy of Bebas Neue when this computer has one, so the
// headline and app-name widths the layout checks measure are the real ones; Inter isn't on this
// computer, so body text uses the app's fallback font (Segoe UI), which runs a little narrower.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const DISPLAY_FONT = process.env.E2E_DISPLAY_FONT || 'C:/Users/kevsc/Desktop/Claude/iron-games-big-check/fonts/bebasneue-v16-JTUSjIg69CK48gW7PXooxW4.ttf';
const FONT_CSS = fs.existsSync(DISPLAY_FONT)
  ? "@font-face{font-family:'Bebas Neue';font-style:normal;font-weight:400;font-display:block;src:url(data:font/ttf;base64," + fs.readFileSync(DISPLAY_FONT).toString('base64') + ") format('truetype');}"
  : '';
const stayLocal = (route) => {
  const host = new URL(route.request().url()).hostname;
  if (LOCAL_HOST.test(host)) return route.continue();
  if (host === 'fonts.googleapis.com') return route.fulfill({ status: 200, contentType: 'text/css', body: FONT_CSS });
  return route.fulfill({ status: 204, body: '' });
};

(async () => {
  await get('/dev/reset?demo=1&at=' + encodeURIComponent('2027-01-20T19:30:00-07:00'));
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'] });
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (opts) => { const c = await newContext(opts); await c.route('**/*', stayLocal); return c; };
  const errors = [];

  // ---------------------------------------------------------------- sign-up as a remote participant
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g|ytimg/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await page.waitForSelector('[data-type="remote"]');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, '01-landing.png'), fullPage: true });
  const sizes = await page.evaluate(() => {
    const px = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize);
    return { date: px('.l-date'), signin: px('.l-signin-line'), callout: px('.l-callout'), callsub: px('.l-callsub') };
  });
  check('landing: big dates, big sign-in line, callouts bigger than the line under them', sizes.date >= 30 && sizes.signin >= 22 && sizes.callout > sizes.callsub * 2, JSON.stringify(sizes));
  const landing = await page.textContent('.landing');
  check('landing copy: Community step and the Support and guidance perk',
    /Community/.test(landing) && /Use the Koda community for motivation and accountability/.test(landing) && /Support and guidance/.test(landing) && /Get matched up with a coach for support and guidance throughout the challenge/.test(landing));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - screen.width);
  check('landing fits a phone with no sideways scroll', overflow <= 0, 'overflow ' + overflow + 'px');
  // Six gyms (11/23/2026), Kevin: "The current website should be Iron View's colors". The plain link is
  // Iron View's page, navy and silver as before; not knowing the visitor's gym, it claims none for them.
  const ivLanding = await page.evaluate(() => {
    const cs = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
    return {
      gym: document.documentElement.dataset.gym,
      hero: cs('.l-hero', 'backgroundImage'),
      tile: cs('.choice .c-icon', 'backgroundColor'),
      bg: getComputedStyle(document.body).backgroundColor,
      badge: cs('.badge-brand', 'backgroundColor'),
      metal: cs('.l-title .silver', 'backgroundImage'),
      logo: document.querySelector('.l-logo span').textContent,
      title: document.querySelector('.l-title').textContent,
      member: document.querySelector('[data-type="member"] .c-sub').textContent,
      foot: document.querySelector('.l-foot').textContent,
      themeColor: document.querySelector('meta[name="theme-color"]').content,
      docTitle: document.title,
    };
  });
  check('Iron View look unchanged: the plain link is navy and silver as before (hero, tiles, page, badge, title, browser bar)',
    ivLanding.gym === 'ironview' && /rgb\(42, 71, 105\) 0%, rgb\(21, 40, 63\) 45%, rgb\(10, 21, 34\) 100%/.test(ivLanding.hero) && ivLanding.tile === 'rgb(12, 26, 43)' && ivLanding.bg === 'rgb(242, 244, 247)' &&
    ivLanding.badge === 'rgb(12, 26, 43)' && /rgb\(255, 255, 255\) 0%, rgb\(196, 204, 213\) 60%, rgb\(154, 165, 177\) 100%/.test(ivLanding.metal) && ivLanding.themeColor === '#0c1a2b' && ivLanding.docTitle === 'Koda Resolutions 2027', JSON.stringify(ivLanding));
  check('the plain link keeps Iron View’s words, and asks members for no gym in particular',
    ivLanding.logo === 'Koda CrossFit Iron View' && ivLanding.title === 'KodaResolutions 2027' && ivLanding.member === 'I train at a Koda gym' && /Koda CrossFit Iron View · 740 S Pierce Ave #5, Louisville, CO/.test(ivLanding.foot), JSON.stringify(ivLanding));
  await page.click('[data-type="remote"]');
  await page.waitForSelector('.gym-tile');
  const plainGym = await page.$$eval('.gym-tile', (els) => els.map((e) => [e.dataset.id, e.getAttribute('aria-checked'), e.textContent]));
  check('sign-up starts with Your gym: six tiles in order, none picked on the plain link', plainGym.length === 6 && plainGym.every((t) => t[1] === 'false') && /Koda Iron View.*Louisville, CO/.test(plainGym[0][2]) && plainGym.map((t) => t[0]).join(',') === GYM_IDS.join(','), JSON.stringify(plainGym));
  await page.click('[data-act="next"]');
  await wait(250);
  check('Continue on Your gym waits for a pick', /#\/join\/gym/.test(page.url()) && /Pick your gym/.test(await page.textContent('.flow-body')));
  await gymStep(page, 'ironview');
  await page.click('[data-method="venmo"]');
  const ivMethods = await page.$$eval('[data-act="pay"]', (els) => els.map((e) => e.dataset.method + ':' + e.querySelector('.o-sub').textContent).join('|'));
  // Kevin, 11/23/2026: "put a placeholder for the card link, we'll add one later": a card at every gym.
  check('Iron View offers its Venmo and Zelle, then a card (no checkout link yet: “We’ll email you a secure link”)', ivMethods === 'venmo:@kevin-schuetz-5|zelle:kodaironview@gmail.com|card:We’ll email you a secure link', ivMethods);
  const venmo = await page.getAttribute('.pay-detail a', 'href');
  check('Venmo button is prefilled with amount and note', /txn=pay/.test(venmo) && /amount=99/.test(venmo) && /note=Koda/.test(venmo), venmo);
  await page.screenshot({ path: path.join(OUT, '02-payment.png') });
  await page.click('[data-act="next"]');
  await page.waitForSelector('[data-field="first"]');
  check('the About page says we keep you signed in on this device', /We’ll keep you signed in on this device\./.test(await page.textContent('.flow-body')));
  await page.fill('[data-field="first"]', 'Taylor');
  await page.fill('[data-field="last"]', 'Brooks');
  await page.fill('[data-field="email"]', 'taylor.e2e@example.com');
  await page.fill('[data-field="password"]', 'koda2027');
  await page.click('[data-shirt="tank"]');
  await page.click('[data-size="M"]');
  await page.click('[data-act="next"]');
  await page.click('[data-goal="fatloss"]');
  await page.click('[data-act="next"]');
  // Habits: every one needs a Yes or No; the three every goal recommends start on Yes, and Fat Loss
  // adds protein and Other "8,000+ steps" (12/7/2026).
  await page.waitForSelector('[data-act="track"]');
  const trackText = await page.textContent('.flow-body');
  check('habits page wording: Koda Workout first, Skill work, Mobility line',
    /Koda Workout, Run, Bike/.test(trackText) && /Skill work/.test(trackText) && !/CF skill/i.test(trackText) && /Focused improvement in one area/.test(trackText) && /Daily protein minimum/.test(trackText) && /Cold plunge, sauna/.test(trackText), '');
  const fatLoss = await habitsOn(page);
  check('Fat Loss starts on its recommended habits: nutrition, workout, sleep, protein and Other "8,000+ steps", each marked Recommended',
    yesOf(fatLoss) === 'nutrition,workout,sleep,protein,other' && recOf(fatLoss) === 'nutrition,workout,sleep,protein,other' && fatLoss.other === '8,000+ steps' && /The ones we recommend for Fat Loss start on Yes\. You can change any of them\./.test(fatLoss.lead), JSON.stringify(fatLoss));
  await page.click('[data-act="next"]');
  await wait(300);
  const missing = await page.$$eval('.track.is-missing', (els) => els.map((e) => e.dataset.track));
  check('Continue is blocked until every habit has a Yes or No', missing.join(',') === 'hydration,finishers,skill,mobility,recovery' && /track/.test(page.url()), missing.join(','));
  for (const id of ['hydration', 'finishers', 'mobility']) await page.click(`[data-act="track"][data-id="${id}"][data-val="1"]`);
  for (const id of ['protein', 'skill', 'recovery']) await page.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await page.click('[data-act="track"][data-id="other"][data-val="1"]');
  await page.waitForSelector('[data-field="other.0"]');
  await page.fill('[data-field="other.0"]', '');
  await page.click('[data-act="next"]');
  await wait(300);
  check('Other needs its habit typed in', /track/.test(page.url()) && (await page.$('[data-field="other.0"].is-invalid')) !== null);
  await page.fill('[data-field="other.0"]', 'Read 10 pages');
  await page.screenshot({ path: path.join(OUT, '02b-habits.png'), fullPage: true });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.click('[data-act="next"]');
  await wait(200);
  const scrollY = await page.evaluate(() => window.scrollY);
  check('a new sign-up step opens at the top', scrollY === 0, 'scrollY=' + scrollY);
  const plans = await page.$$eval('[data-act="plan"]', (els) => els.map((e) => e.dataset.plan));
  check('Macros is the second nutrition plan', plans[0] === 'recommended' && plans[1] === 'macros', plans.join(','));
  const fins = await page.$$eval('[data-act="fin"]', (els) => els.map((e) => e.dataset.val));
  check('finisher choices are 1, 2 or 3 a week', fins.join(',') === '1,2,3', fins.join(','));
  check('no Other card on the details page (it moved to the habits page)', !/Your other habits/.test(await page.textContent('.flow-body')));
  await page.click('[data-plan="recommended"]');
  await page.click('[data-act="fin"][data-val="3"]');
  await page.fill('[data-field="bodyweight"]', '170');
  await page.fill('[data-field="mobility"]', 'Hips');
  await page.screenshot({ path: path.join(OUT, '02c-details.png'), fullPage: true });
  await page.click('[data-act="next"]');
  await page.click('[data-act="coach"][data-name="Maggie"]');
  await page.click('[data-act="next"]');
  // Edit from Review comes straight back.
  await page.click('[data-act="jump"][data-step="goal"]');
  await page.waitForURL((u) => String(u).indexOf('#/join/goal') >= 0);
  await wait(200);
  const label = await page.textContent('[data-act="next"]');
  check('editing from Review offers "Back to review"', /Back to review/.test(label), label);
  await page.click('[data-goal="health"]');
  await page.click('[data-act="next"]');
  check('one tap returns to Review', /#\/join\/review/.test(page.url()), page.url());
  await page.waitForSelector('.review-sec');
  const review = await page.textContent('.flow-body');
  check('Review: no consent checkbox, the Other habit is listed', (await page.$('input[type="checkbox"]')) === null && !/I understand this is a fitness/.test(review) && /Read 10 pages/.test(review) && /Finishers 3\/week/.test(review));
  await page.screenshot({ path: path.join(OUT, '02d-review.png'), fullPage: true });
  await page.click('[data-act="next"]');
  await page.waitForSelector('#sheet', { timeout: 15000 });
  const sheetText = await page.textContent('#sheet');
  check('welcome sheet says the email was sent', /We sent a welcome email/.test(sheetText));
  check('welcome sheet has a Venmo pay button', await page.$('#sheet a[href*="txn=pay"]') !== null);
  await page.screenshot({ path: path.join(OUT, '03-welcome.png') });
  await page.click('[data-act="close-sheet"]');
  await wait(300);
  await page.screenshot({ path: path.join(OUT, '04-today-new.png'), fullPage: true });
  const ci = await page.$$eval('#checklistCard .ci', (els) => els.length);
  check('new member has a checklist on Day 10', ci >= 6, ci + ' items');
  check('a member’s Today has no beta practice note', (await page.$('.beta-note')) === null);
  check('Today shows a score out of 10', /out of 10/.test(await page.textContent('#dayHero')));

  // ---------------------------------------------------------------- patch saves and the on-screen day
  await page.click('[data-act="answer"][data-key="workout"][data-val="1"]');
  // Kevin, 11/12: each meal is a big checkbox (no "All on plan").
  const mealsBefore = await page.evaluate(() => ({ boxes: Array.from(document.querySelectorAll('#checklistCard .meal-box')).map((b) => [b.getAttribute('role'), b.getAttribute('aria-checked'), b.textContent.trim(), Math.round(b.getBoundingClientRect().height)]), allOnPlan: !!document.querySelector('[data-act="meals-all"]') }));
  check('meals: four big checkboxes, unchecked, and no "All on plan"', mealsBefore.boxes.length === 4 && mealsBefore.boxes.every((b) => b[0] === 'checkbox' && b[1] === 'false' && b[3] >= 48) && !mealsBefore.allOnPlan && /Breakfast/.test(mealsBefore.boxes[0][2]), JSON.stringify(mealsBefore));
  for (let i = 0; i < 4; i++) {
    await page.click('#checklistCard .meal-box:not(.is-on)');
    await wait(80);
  }
  check('meals: each tap checks its box', (await page.$$eval('#checklistCard .meal-box[aria-checked="true"]', (els) => els.length)) === 4);
  await page.screenshot({ path: path.join(OUT, '04b-meal-checkboxes.png') });
  await wait(1500);
  let rows = await get('/dev/rows?tab=Check-ins');
  let mine = rows.filter((r) => r.Name === 'Taylor Brooks');
  check('taps saved to the sheet', mine.length === 1 && /Meals 4\/4/.test(mine[0].Answers) && /Daily workout ✓/.test(mine[0].Answers), mine[0] && mine[0].Answers);
  // Review 11/12: the four boxes are one labelled group, and unticking leaves no answer (not a 0),
  // so tick + untick puts a meal back exactly as it was.
  const mealGroup = await page.getAttribute('#checklistCard .ci-meals', 'aria-label');
  check('meals: the checkboxes are a labelled group', await page.getAttribute('#checklistCard .ci-meals', 'role') === 'group' && /meals on plan/.test(mealGroup || ''), mealGroup);
  const firstMeal = await page.getAttribute('#checklistCard .meal-box', 'data-key');
  await page.click('#checklistCard .meal-box[data-key="' + firstMeal + '"]');
  await wait(1500);
  const unticked = await page.evaluate((k) => { const c = JSON.parse(localStorage.getItem('res27.me')); const a = (c.me.history[c.me.program.today] || {}).a || {}; return { has: Object.prototype.hasOwnProperty.call(a, k), v: a[k], label: document.querySelector('#checklistCard .save-state') && document.querySelector('#checklistCard .save-state').textContent }; }, firstMeal);
  rows = await get('/dev/rows?tab=Check-ins');
  mine = rows.filter((r) => r.Name === 'Taylor Brooks');
  check('meals: unticking saves no answer for that meal (not a 0), and the sheet counts 3/4', !unticked.has && /Meals 3\/4/.test(mine[0].Answers) && /Saved/.test(unticked.label || ''), JSON.stringify(unticked) + ' ' + (mine[0] && mine[0].Answers));
  await page.click('#checklistCard .meal-box[data-key="' + firstMeal + '"]');
  await wait(1500);
  // Review 11/12: a tap landing while an earlier save is still on its way must read "Saving…", never
  // a red "Not saved" (its save is only scheduled, not failed).
  await get('/dev/slow?ms=1200');
  const states = [];
  const sampler = setInterval(() => { page.textContent('#checklistCard .save-state').then((t) => states.push(t), () => {}); }, 100);
  const mealKeys = await page.$$eval('#checklistCard .meal-box', (els) => els.map((e) => e.dataset.key));
  await page.click('#checklistCard .meal-box[data-key="' + mealKeys[1] + '"]');
  await wait(1500);
  await page.click('#checklistCard .meal-box[data-key="' + mealKeys[2] + '"]');
  await wait(3600);
  clearInterval(sampler);
  await get('/dev/slow?ms=0');
  check('saving: quick taps during a slow save never show "Not saved", and end on "Saved"', states.length > 20 && !states.some((s) => /Not saved/.test(s || '')) && /Saved/.test(states[states.length - 1] || ''), JSON.stringify(Array.from(new Set(states))));
  for (const k of [mealKeys[1], mealKeys[2]]) { await page.click('#checklistCard .meal-box[data-key="' + k + '"]'); await wait(100); }
  await wait(1500);
  // Final review 11/12: flipping one box back to what's already being saved leaves nothing to send;
  // the label must still settle on "Saved" (it used to stay on "Saving…").
  await get('/dev/slow?ms=1200');
  await page.click('#checklistCard .meal-box[data-key="' + mealKeys[3] + '"]'); // untick: its save goes out
  await wait(900);
  await page.click('#checklistCard .meal-box[data-key="' + mealKeys[3] + '"]'); // tick…
  await wait(120);
  await page.click('#checklistCard .meal-box[data-key="' + mealKeys[3] + '"]'); // …and untick again, as being saved
  await wait(3500);
  const settled = await page.textContent('#checklistCard .save-state');
  await get('/dev/slow?ms=0');
  check('saving: flipping a box back to the value being saved still ends on "Saved"', /Saved/.test(settled || ''), settled);
  await page.click('#checklistCard .meal-box[data-key="' + mealKeys[3] + '"]');
  await wait(1500);
  await page.click('[data-act="answer"][data-key="sleep"][data-val="1"]');
  await page.goto(BASE + '/#/day/2027-01-19');
  await wait(1500);
  const shown = await page.getAttribute('#checklistCard', 'data-date');
  check('a save finishing elsewhere does not repaint another day', shown === '2027-01-19', shown);
  rows = await get('/dev/rows?tab=Check-ins');
  mine = rows.filter((r) => r.Name === 'Taylor Brooks');
  check('the tap made just before leaving still saved', mine.length === 1 && /Slept .*✓/.test(mine[0].Answers), mine[0] && mine[0].Answers);

  // ---------------------------------------------------------------- gaps callout, stale day
  await page.goto(BASE + '/#/today');
  await wait(800);
  const gap = await page.$('#overdueCard a.od-row[href^="#/day/"]');
  check('Today lists the earlier days that are still open and not filled in (Overdue)', !!gap && /Overdue/i.test(await page.textContent('#overdueCard')));
  await page.evaluate(() => {
    const c = JSON.parse(localStorage.getItem('res27.me'));
    c.loadedDay = '2027-01-01';
    localStorage.setItem('res27.me', JSON.stringify(c));
  });
  let slow = true;
  await page.route('**/api', async (route) => { if (slow) await wait(2500); try { await route.continue(); } catch (e) {} });
  await page.reload();
  await page.waitForSelector('#checklistCard');
  const lockedText = await page.textContent('#checklistCard');
  check('stale data locks the checklist until today arrives', /Updating to today/.test(lockedText));
  slow = false;
  await wait(3500);
  const after = await page.textContent('#checklistCard');
  check('fresh data unlocks it', !/Updating to today/.test(after));
  await ctx.close();

  // ---------------------------------------------------------------- finishers on the last day of a week
  // Sunday Jan 24 (Day 14), goal 2 a week, one finisher logged Friday: the app and the sheet must agree.
  await get('/dev/time?set=' + encodeURIComponent('2027-01-24T19:00:00-07:00'));
  const api = (body) => fetch(BASE + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ type: 'res27' }, body)) }).then((r) => r.json());
  const fin = await api({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Fin', last: 'Isher', email: 'fin@koda.test', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'performance', track: { workout: true, finishers: true }, finishersPerWeek: 2, coaches: [] } });
  check('finisher tester signs up', fin.ok, fin.error);
  const friday = await api({ action: 'save', token: fin.token, date: '2027-01-22', answers: { video: 1, workout: 1, finisher: 1 } });
  check('Friday finisher saved', friday.ok, friday.error);
  const c4 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p4 = await c4.newPage();
  p4.on('pageerror', (e) => errors.push(e.message));
  await p4.goto(BASE + '/dev/as?email=fin%40koda.test&password=koda2027&to=' + encodeURIComponent('#/today'));
  await p4.waitForSelector('#checklistCard .ci');
  await wait(600);
  let finText = await p4.textContent('#checklistCard');
  check('Sunday says the missed finisher counts against today', /Finishers this week: 1 of 2\. The one you missed counts against today’s score/.test(finText), finText.slice(0, 200));
  await p4.click('[data-act="answer"][data-key="video"][data-val="1"]');
  await p4.click('[data-act="answer"][data-key="workout"][data-val="1"]');
  await wait(1800);
  let ring = (await p4.textContent('#dayHero .ring .pct')).trim();
  let sunday = (await get('/dev/rows?tab=Check-ins')).filter((r) => r.Name === 'Fin Isher' && r.Date === '2027-01-24');
  // video 1 + workout 2 done, plus 1 missed finisher on the list: 3 of 4 = 7.5
  check('app and sheet agree on Sunday with a missed finisher (7.5)', ring === '7.5' && sunday.length === 1 && Number(sunday[0].Score) === 7.5, ring + ' vs ' + (sunday[0] && sunday[0].Score));
  await p4.screenshot({ path: path.join(OUT, '05-sunday-missed-finisher.png'), fullPage: true });
  await p4.click('[data-act="answer"][data-key="finisher"][data-val="1"]');
  await wait(1800);
  ring = (await p4.textContent('#dayHero .ring .pct')).trim();
  finText = await p4.textContent('#checklistCard');
  sunday = (await get('/dev/rows?tab=Check-ins')).filter((r) => r.Name === 'Fin Isher' && r.Date === '2027-01-24');
  check('hitting the weekly goal makes Sunday a 10, in the app and the sheet', ring === '10' && !/Finishers this week/.test(finText) && /Perfect day/.test(finText) && Number(sunday[0].Score) === 10, ring + ' / ' + (sunday[0] && sunday[0].Score));
  await c4.close();
  await get('/dev/time?set=' + encodeURIComponent('2027-01-20T19:30:00-07:00'));

  // ---------------------------------------------------------------- review fixes (11/10)
  const c5 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p5 = await c5.newPage();
  p5.on('pageerror', (e) => errors.push(e.message));
  // Profile > Daily checklist: turning protein on and tapping Save brings the missing goal into view.
  await p5.goto(BASE + '/dev/as?email=taylor.e2e%40example.com&password=koda2027&to=' + encodeURIComponent('#/edit/track'));
  await p5.waitForSelector('[data-act="track"][data-id="protein"][data-val="1"]');
  await p5.click('[data-act="track"][data-id="protein"][data-val="1"]');
  await p5.click('[data-act="save-edit"]');
  await wait(900);
  const inView = await p5.evaluate(() => {
    const el = document.querySelector('[data-field="proteinG"].is-invalid');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight;
  });
  check('Profile Save scrolls to the missing protein goal', inView);
  // A sign-up left half-done in the first version: its optional habits need an answer again.
  await p5.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p5.waitForSelector('[data-type="member"]');
  await p5.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify({
    memberType: 'member', first: 'Old', last: 'Draft', email: 'old@example.com', shirt: 'tee', size: 'M', goal: 'health',
    track: { nutrition: true, workout: true, sleep: true, finishers: true, hydration: false, skill: false, mobility: false, other: false },
    sleepHours: 6, finishersPerWeek: 5, other: ['a', 'b'], coaches: [], agree: true,
  })));
  await p5.goto(BASE + '/?restored=1#/join/track'); // a full load, so the app starts from the saved draft
  // It has no gym (it's from before the six gyms): Your gym first, then straight back to where it was.
  await p5.waitForSelector('.gym-tile');
  check('a sign-up saved before the gym step asks for the gym first', /#\/join\/gym$/.test(p5.url()) && !(await p5.$('.gym-tile[aria-checked="true"]')), p5.url());
  await gymStep(p5, 'ironview');
  await p5.waitForSelector('[data-act="track"]');
  check('…and then goes back to the step it was on', /#\/join\/track$/.test(p5.url()), p5.url());
  await p5.click('[data-act="next"]');
  await wait(400);
  const oldMissing = await p5.$$eval('.track.is-missing', (els) => els.map((e) => e.dataset.track));
  const needText = await p5.$$eval('.track.is-missing .t-need', (els) => els.length);
  // (Its goal is General Health, which starts Other on Yes since 12/7/2026, and protein and hydration
  // since 12/9: Other comes back on, with the habit they typed back then.)
  const oldOther = await habitsOn(p5);
  check('an old saved sign-up asks again about the optional habits, with "Choose Yes or No" on each (its goal’s Other on, with their own habit)',
    oldMissing.join(',') === 'skill,mobility,recovery' && needText === 3 && yesOf(oldOther) === 'nutrition,workout,sleep,protein,hydration,finishers,other' && oldOther.other === 'a', oldMissing.join(',') + ' / ' + needText + ' / ' + JSON.stringify(oldOther.h.other) + ' ' + oldOther.other);
  await c5.close();
  // A very narrow phone (or zoomed text): the dates wrap instead of losing the year.
  const c6 = await browser.newContext({ viewport: { width: 300, height: 700 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p6 = await c6.newPage();
  await p6.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p6.waitForSelector('.l-date');
  await p6.evaluate(() => document.fonts.ready);
  const narrow = await p6.evaluate(() => {
    const d = document.querySelector('.l-date').getBoundingClientRect();
    return { right: Math.round(d.right), width: window.innerWidth, overflow: document.documentElement.scrollWidth - screen.width, text: document.querySelector('.l-date').textContent };
  });
  check('at 300px the date line wraps and keeps the year', narrow.right <= narrow.width && narrow.overflow <= 0 && /2027/.test(narrow.text), JSON.stringify(narrow));
  await p6.screenshot({ path: path.join(OUT, '01b-landing-300px.png') });
  await c6.close();

  // ---------------------------------------------------------------- the beta test (11/10): started yesterday, 7 days
  // Real clock (the phone and the server must agree on today), Mountain time like the server.
  const dkey = (d) => d.toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
  const todayKey = dkey(new Date());
  const shift = (key, n) => { const [y, m, d] = key.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n, 12)); return t.toISOString().slice(0, 10); };
  const yesterday = shift(todayKey, -1);
  const longDay = (key) => new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  await get('/dev/time?clear=1');
  const ADMINKEY = 'test-admin-key-123';
  const PLAN = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'))
    .map((d, i) => Object.assign({}, d, { ref: ['fakeVid0001', 'fakeVid0002', 'fakeVid0003', 'fakeVid0004', 'fakeVid0005', 'fakeVid0006', 'fakeVid0007'][i] || '' }));
  check('dev world: Days with their 2026 references', (await api({ action: 'adminSeedDays', key: ADMINKEY, days: PLAN, overwrite: true })).ok);
  check('dev world: a beta test that started yesterday', (await api({ action: 'adminSetup', key: ADMINKEY, settings: { beta_start: yesterday, beta_days: 7 } })).ok);
  const c7 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  const b7 = await c7.newPage();
  b7.on('pageerror', (e) => errors.push(e.message));
  b7.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g|ytimg|youtube/.test(m.text())) errors.push(m.text()); });
  await b7.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?beta=1#/'));
  await b7.waitForSelector('.l-beta');
  await b7.evaluate(() => document.fonts.ready);
  const bland = await b7.evaluate(() => ({ tag: !!document.querySelector('.l-beta-tag'), date: document.querySelector('.l-date').textContent, weeks: document.querySelector('.l-weeks').textContent, note: document.querySelector('.l-beta').textContent, overflow: document.documentElement.scrollWidth - screen.width }));
  const shortDay = (key) => new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  check('beta link: the landing page shows the beta dates, 1 week, and says it is practice',
    bland.tag && bland.date.indexOf(shortDay(yesterday)) >= 0 && bland.date.indexOf(shortDay(shift(yesterday, 6))) >= 0 && /1 week/i.test(bland.weeks) && /practice/.test(bland.note) && /deleted when the beta ends/.test(bland.note) && bland.overflow <= 0, JSON.stringify(bland));
  await b7.screenshot({ path: path.join(OUT, 'beta-00-landing.png'), fullPage: true });
  await b7.click('[data-type="remote"]');
  await gymStep(b7, 'ironview');
  await b7.click('[data-method="venmo"]');
  const payText = await b7.textContent('.flow-body');
  check('beta: the payment step says not to send money and has no Venmo button', /Beta test: don’t send any money/.test(payText) && (await b7.$('.pay-detail a')) === null);
  await b7.click('[data-act="back"]'); // to Your gym
  await b7.waitForSelector('.gym-tile');
  await b7.click('[data-act="back"]'); // to the landing
  await b7.waitForSelector('[data-type="member"]');
  await b7.click('[data-type="member"]');
  await b7.waitForSelector('.gym-tile');
  check('a gym picked earlier on this phone is picked already when a sign-up starts again', (await b7.getAttribute('[data-act="pick-gym"][data-id="ironview"]', 'aria-checked')) === 'true');
  await b7.click('[data-act="next"]');
  await b7.waitForSelector('[data-field="first"]');
  await b7.fill('[data-field="first"]', 'Kevin');
  await b7.fill('[data-field="last"]', 'Beta');
  await b7.fill('[data-field="email"]', 'beta.e2e@example.com');
  await b7.fill('[data-field="password"]', 'koda2027');
  await b7.click('[data-shirt="tee"]');
  await b7.click('[data-size="L"]');
  await b7.click('[data-act="next"]');
  await b7.click('[data-goal="performance"]');
  await b7.click('[data-act="next"]');
  await b7.waitForSelector('[data-act="track"]');
  for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await b7.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await b7.click('[data-act="next"]');
  await b7.waitForSelector('[data-plan="recommended"]');
  await b7.click('[data-plan="recommended"]');
  await b7.click('[data-act="next"]');
  await b7.waitForSelector('[data-act="coach-none"], [data-act="coach"]');
  await b7.click('[data-act="next"]');
  await b7.waitForSelector('.review-sec');
  await b7.click('[data-act="next"]');
  await b7.waitForSelector('#sheet', { timeout: 15000 });
  const bsheet = await b7.textContent('#sheet');
  check('beta: the welcome sheet says it is the beta, today is Day 2, and beta accounts are deleted', /This is the beta test/.test(bsheet) && /today is Day 2/.test(bsheet) && /beta accounts are deleted when the beta ends/.test(bsheet), bsheet.slice(0, 260));
  await b7.click('[data-act="close-sheet"]');
  await b7.waitForSelector('#overdueCard');
  const bt = await b7.evaluate(() => ({
    pill: document.querySelector('.day-pill').textContent,
    card: document.querySelector('#overdueCard').textContent,
    href: (document.querySelector('#overdueCard a.od-row') || {}).getAttribute ? document.querySelector('#overdueCard a.od-row').getAttribute('href') : '',
    strip: Array.from(document.querySelectorAll('#weekStrip .wk-d')).map((e) => e.className.replace('wk-d ', '')),
    badge: (() => { const b = document.querySelector('.tab [data-od-badge]'); return b && !b.hidden ? b.textContent : ''; })(),
    poster: (document.querySelector('#videoMount .poster') || { getAttribute: () => '' }).getAttribute('style') || '',
    standIn: /Beta: 2026 stand-in video/.test(document.querySelector('#videoMeta').textContent),
    overflow: document.documentElement.scrollWidth - screen.width,
  }));
  check('beta Today: Day 2 of 7, the beta pill', /Beta · Day 2 of 7/.test(bt.pill), bt.pill);
  // Kevin, 11/11: beta accounts are deleted after the beta, so Today says so every day (above Overdue).
  const bnote = await b7.evaluate(() => {
    const n = document.querySelector('.beta-note'), od = document.querySelector('#overdueCard');
    return n ? { text: n.textContent, beforeOverdue: !!(od && (n.compareDocumentPosition(od) & Node.DOCUMENT_POSITION_FOLLOWING)), cls: n.className } : null;
  });
  check('beta Today: a grey practice-only note on top says beta accounts are deleted, sign up again for Jan 11',
    !!bnote && /practice only/.test(bnote.text) && /deleted when the beta ends/.test(bnote.text) && /sign up again/.test(bnote.text) && /January 11/.test(bnote.text) && bnote.beforeOverdue && /callout-info/.test(bnote.cls), JSON.stringify(bnote));
  // The week stays open until midnight on the first day after it (Kevin, 11/11): here that's yesterday's weekday, next week.
  check('beta Today: yesterday (Day 1) is Overdue, not filled in, open until ' + longDay(yesterday) + ' at midnight',
    /Yesterday · Day 1/.test(bt.card) && /Not filled in yet/.test(bt.card) && bt.card.indexOf('You can fill it in until ' + longDay(yesterday) + ' at midnight') >= 0 && bt.href === '#/day/' + yesterday, bt.card);
  check('beta Today: the week strip marks Day 1 overdue and today, the rest coming up', bt.strip[0] === 'is-overdue' && /is-today/.test(bt.strip[1]) && /is-sel/.test(bt.strip[1]) && bt.strip.slice(2).every((c) => c === 'is-upcoming'), bt.strip.join(' | '));
  check('beta Today: the Today tab shows 1 overdue', bt.badge === '1', bt.badge);
  check('beta Today: Day 2 plays its 2026 stand-in video, marked as one', /fakeVid0002/.test(bt.poster) && bt.standIn, bt.poster);
  check('beta Today: fits the phone', bt.overflow <= 0, 'overflow ' + bt.overflow);
  await b7.screenshot({ path: path.join(OUT, 'beta-01-today-overdue.png'), fullPage: true });
  // Today's own page (the Videos tab and the calendar link there) is the same Today screen, card included.
  await b7.goto(BASE + '/#/videos');
  await b7.waitForSelector('.vrow');
  await b7.goto(BASE + '/#/day/' + todayKey);
  await b7.waitForSelector('#dayHero');
  await wait(300);
  check('beta: today’s page opened from Videos still shows the Overdue card and no back link', !!(await b7.$('#overdueCard')) && !(await b7.$('a.btn-ghost[href="#/today"]')));
  await b7.goto(BASE + '/#/today');
  await b7.waitForSelector('#overdueCard');
  check('beta: …and back on Today it is still there', !!(await b7.$('#overdueCard')));
  // Leaderboard (was Progress): no teams yet, then two beta teams.
  const tabs = await b7.$$eval('.tabbar .tab', (els) => els.map((e) => e.textContent.trim()));
  check('the second tab is now Leaderboard', tabs[1] === 'Leaderboard', tabs.join(','));
  await b7.goto(BASE + '/#/progress');
  await b7.waitForSelector('.lb-you');
  await b7.waitForSelector('.lb-empty, .lb-row');
  const lb0 = await b7.evaluate(() => ({ title: document.querySelector('.page-title').textContent, you: document.querySelector('.lb-you').textContent, board: document.querySelector('.lb-board').textContent }));
  check('old #/progress links open the Leaderboard; no teams yet says so', lb0.title === 'Leaderboard' && /Beta/.test(lb0.you) && /day streak/.test(lb0.you) && /Teams aren’t set yet/.test(lb0.board), JSON.stringify(lb0).slice(0, 300));
  // Two teams of 3 and a team of 1 (no score: it would be that person's own).
  const tester = async (first, team) => {
    const r = await api({ action: 'register', gym: 'ironview', memberType: 'member', first, last: 'Mate', email: first.toLowerCase() + '.beta@example.com', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] }, beta: true });
    await get('/dev/cell?email=' + encodeURIComponent(first.toLowerCase() + '.beta@example.com') + '&col=Team&value=' + encodeURIComponent(team));
    return r;
  };
  await get('/dev/cell?email=' + encodeURIComponent('beta.e2e@example.com') + '&col=Team&value=Iron');
  const annB = await tester('Ann', 'Iron');
  await tester('Bo', 'team iron');
  const tessB = await tester('Tess', 'Steel');
  await tester('Cy', 'Steel');
  await tester('Dot', 'Steel');
  await tester('Eve', 'Bronze');
  await api({ action: 'save', token: annB.token, date: yesterday, answers: { video: 1, workout: 1, sleep: 1 }, patch: true });
  await api({ action: 'save', token: tessB.token, date: todayKey, answers: { video: 1 }, patch: true });
  await b7.reload();
  await b7.waitForSelector('.lb-row');
  const lb1 = await b7.evaluate(() => ({
    rows: Array.from(document.querySelectorAll('.lb-row')).map((r) => ({ text: r.textContent, mine: r.classList.contains('is-mine'), rank: r.querySelector('.lb-rank').textContent })),
    you: document.querySelector('.lb-you').textContent,
    stats: document.querySelectorAll('.lb-stats > div').length,
    overflow: document.documentElement.scrollWidth - screen.width,
  }));
  const allText = JSON.stringify(lb1);
  check('Leaderboard: Iron (with "team iron") 1st, Steel 2nd, yours marked, your place and 4 numbers',
    lb1.rows.length === 3 && /Team Iron/.test(lb1.rows[0].text) && lb1.rows[0].rank === '1' && lb1.rows[0].mine && /3 people/.test(lb1.rows[0].text) && /Team Steel/.test(lb1.rows[1].text) && lb1.rows[1].rank === '2' &&
    /1st of 2 teams/.test(lb1.you) && lb1.stats === 4 && lb1.overflow <= 0, allText.slice(0, 500));
  check('Leaderboard: a team of 1 is listed without a score or a rank', /Team Bronze/.test(lb1.rows[2].text) && /Score shows once the team has 3 people/.test(lb1.rows[2].text) && lb1.rows[2].rank === '', lb1.rows[2] && lb1.rows[2].text);
  check('Leaderboard: no one else’s name is shown', !/Ann|Tess|Mate|Eve/.test(allText));
  await b7.click('[data-act="board-view"][data-view="week"]');
  await b7.waitForSelector('.lb-range');
  check('Leaderboard: the This week view shows the week’s dates', /Week 1/.test(await b7.textContent('.lb-range')));
  await b7.screenshot({ path: path.join(OUT, 'beta-02-leaderboard.png'), fullPage: true });
  await b7.goto(BASE + '/#/today');
  await b7.waitForSelector('#overdueCard a.od-row');
  await b7.click('#overdueCard a.od-row');
  await b7.waitForSelector('#dayNote .od-note');
  check('beta: tapping it opens Day 1 with an Overdue note', b7.url().endsWith('#/day/' + yesterday) && /Overdue\./.test(await b7.textContent('#dayNote')) && /Day 1/.test(await b7.textContent('#dayHero')));
  check('beta: a past day’s own page has no practice note (Today has it)', (await b7.$('.beta-note')) === null);
  await b7.screenshot({ path: path.join(OUT, 'beta-03-day1-overdue.png'), fullPage: true });
  const keys = await b7.$$eval('#checklistCard [data-act="answer"][data-val="1"]', (els) => els.map((e) => e.dataset.key));
  for (let i = 0; i < 4; i++) {
    await b7.click('#checklistCard .meal-box:not(.is-on)');
    await wait(60);
  }
  await wait(150);
  check('beta: halfway through, the note counts the habits still open', /still need/.test(await b7.textContent('#dayNote')), await b7.textContent('#dayNote'));
  for (const k of keys) {
    await b7.click(`#checklistCard [data-act="answer"][data-key="${k}"][data-val="1"]`);
    await wait(60);
  }
  const caught = await b7.evaluate(() => ({
    toast: (document.querySelector('#toastWrap') || {}).textContent || '',
    note: document.querySelector('#dayNote').textContent,
    chip: document.querySelector('#weekStrip .wk-d').className,
    badge: (() => { const b = document.querySelector('.tab [data-od-badge]'); return b && !b.hidden ? b.textContent : ''; })(),
  }));
  check('beta: answering the last habit says Yesterday is caught up, clears the note, strip and badge', /Yesterday is all caught up/.test(caught.toast) && caught.note === '' && /is-done/.test(caught.chip) && caught.badge === '', JSON.stringify(caught));
  await wait(1800);
  const bRows = (await get('/dev/rows?tab=Check-ins')).filter((r) => r.Name === 'Kevin Beta');
  const bPeople = (await get('/dev/rows?tab=Participants')).filter((r) => r.Email === 'beta.e2e@example.com');
  check('beta: Day 1 saved to the sheet on its real date, as a Test account', bRows.length === 1 && bRows[0].Date === yesterday && Number(bRows[0].Day) === 1 && bPeople.length === 1 && bPeople[0].Type === 'Test' && /Beta test sign-up/.test(bPeople[0].Notes), JSON.stringify(bRows[0] || {}));
  await b7.screenshot({ path: path.join(OUT, 'beta-04-day1-caught-up.png'), fullPage: true });
  await b7.goto(BASE + '/#/today');
  await b7.waitForSelector('#weekStrip');
  check('beta: back on Today the Overdue card is gone', (await b7.$('#overdueCard')) === null);
  await b7.screenshot({ path: path.join(OUT, 'beta-05-today-after.png'), fullPage: true });
  // Dark mode and desktop, once each.
  const c8 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver', colorScheme: 'dark' });
  await api({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Dark', last: 'Mode', email: 'dark.beta@example.com', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] }, beta: true });
  const p8 = await c8.newPage();
  p8.on('pageerror', (e) => errors.push(e.message));
  await p8.goto(BASE + '/dev/as?email=dark.beta%40example.com&password=koda2027&to=' + encodeURIComponent('#/today'));
  await p8.waitForSelector('#overdueCard');
  await wait(400);
  await p8.screenshot({ path: path.join(OUT, 'beta-06-today-dark.png'), fullPage: true });
  await c8.close();
  const c9 = await browser.newContext({ viewport: { width: 1366, height: 900 }, timezoneId: 'America/Denver' });
  const p9 = await c9.newPage();
  p9.on('pageerror', (e) => errors.push(e.message));
  await p9.goto(BASE + '/dev/as?email=dark.beta%40example.com&password=koda2027&to=' + encodeURIComponent('#/today'));
  await p9.waitForSelector('#overdueCard');
  await wait(400);
  check('beta desktop: the sidebar Today item shows the overdue count', (await p9.textContent('.nav-item.is-on [data-od-badge]')).trim() === '1');
  await p9.screenshot({ path: path.join(OUT, 'beta-07-desktop.png'), fullPage: true });
  const side = await p9.$$eval('.sidebar .nav-item', (els) => els.map((e) => e.textContent.trim()));
  await p9.click('.sidebar a.nav-item[href="#/faqs"]');
  await p9.waitForSelector('.ask-card');
  const faqDesk = await p9.evaluate(() => ({ on: (document.querySelector('.sidebar .nav-item.is-on') || {}).textContent, back: getComputedStyle(document.querySelector('.phone-only')).display }));
  check('desktop sidebar: FAQs is its own item (before Profile), highlighted on its page, no "‹ Profile" link', side.join(',') === 'Today1,Leaderboard,Nutrition,Koda Cookbook,Videos,FAQs,Profile' && /FAQs/.test(faqDesk.on) && faqDesk.back === 'none', side.join(',') + ' ' + JSON.stringify(faqDesk));
  await p9.screenshot({ path: path.join(OUT, 'faqs-desktop.png'), fullPage: true });
  await c9.close();
  // A phone without the beta link (e.g. a home-screen app opened first) can still join the beta.
  const c10 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  const p10 = await c10.newPage();
  p10.on('pageerror', (e) => errors.push(e.message));
  await p10.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p10.waitForSelector('[data-act="join-beta"]');
  check('real landing during a beta: no beta tag, the real dates, and a "Join the beta" link', !(await p10.$('.l-beta-tag')) && /Jan 11/.test(await p10.textContent('.l-date')));
  await p10.click('[data-act="join-beta"]');
  await p10.waitForSelector('.l-beta-tag');
  check('tapping "Join the beta" switches the landing page to the beta', (await p10.textContent('.l-date')).indexOf(shortDay(yesterday)) >= 0 && !(await p10.$('[data-act="join-beta"]')));
  await c10.close();
  // beta_everyone (Kevin, 11/11): testers came in on the plain link and landed on January. With it on,
  // the plain link shows the beta, and signing up there puts them on it, daily checklist and all.
  check('dev world: beta_everyone on', (await api({ action: 'adminSetup', key: ADMINKEY, settings: { beta_everyone: true } })).ok);
  const c10e = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  const p10e = await c10e.newPage();
  p10e.on('pageerror', (e) => errors.push(e.message));
  await p10e.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p10e.waitForSelector('.l-beta');
  check('beta_everyone: the plain link shows the beta (tag, its dates, practice note), no "Join the beta" link',
    !!(await p10e.$('.l-beta-tag')) && (await p10e.textContent('.l-date')).indexOf(shortDay(yesterday)) >= 0 && /practice/.test(await p10e.textContent('.l-beta')) && !(await p10e.$('[data-act="join-beta"]')));
  await p10e.click('[data-type="member"]');
  await gymStep(p10e, 'ironview');
  await p10e.waitForSelector('[data-field="first"]');
  await p10e.fill('[data-field="first"]', 'Plain');
  await p10e.fill('[data-field="last"]', 'Link');
  await p10e.fill('[data-field="email"]', 'plain.link@example.com');
  await p10e.fill('[data-field="password"]', 'koda2027');
  await p10e.click('[data-shirt="tee"]');
  await p10e.click('[data-size="L"]');
  await p10e.click('[data-act="next"]');
  await p10e.click('[data-goal="health"]');
  await p10e.click('[data-act="next"]');
  await p10e.waitForSelector('[data-act="track"]');
  for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p10e.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await p10e.click('[data-act="next"]');
  await p10e.waitForSelector('[data-plan="recommended"]');
  await p10e.click('[data-plan="recommended"]');
  await p10e.click('[data-act="next"]');
  await p10e.waitForSelector('[data-act="coach-none"], [data-act="coach"]');
  await p10e.click('[data-act="next"]');
  await p10e.waitForSelector('.review-sec');
  await p10e.click('[data-act="next"]');
  await p10e.waitForSelector('#sheet', { timeout: 15000 });
  check('beta_everyone: the welcome sheet says it is the beta', /This is the beta test/.test(await p10e.textContent('#sheet')));
  await p10e.click('[data-act="close-sheet"]');
  await p10e.waitForSelector('#overdueCard');
  const plainPerson = (await get('/dev/rows?tab=Participants')).find((r) => r.Email === 'plain.link@example.com') || {};
  check('beta_everyone: a plain-link sign-up gets the beta Today (Day 2 of 7, yesterday Overdue) as a Test account',
    /Beta · Day 2 of 7/.test(await p10e.textContent('.day-pill')) && (await p10e.$$('#checklistCard .ci')).length >= 4 && plainPerson.Type === 'Test' && /Beta test sign-up/.test(plainPerson.Notes || ''), JSON.stringify({ type: plainPerson.Type, notes: plainPerson.Notes }));
  await p10e.screenshot({ path: path.join(OUT, 'beta-08-plain-link-today.png'), fullPage: true });
  await c10e.close();
  // A phone whose midnight comes before Mountain time's (11/11): on the beta's last day the server
  // still has it open (and makes the sign-up a beta one), so the page must show the beta too, not
  // the real $99 one. A fresh answer from the server is trusted over the phone's date.
  check('dev world: a beta whose last day is today, everyone joins', (await api({ action: 'adminSetup', key: ADMINKEY, settings: { beta_start: shift(todayKey, -6), beta_everyone: true } })).ok);
  const kiriToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Kiritimati' });
  const c10k = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Pacific/Kiritimati' });
  const p10k = await c10k.newPage();
  p10k.on('pageerror', (e) => errors.push(e.message));
  await p10k.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  const kiriBeta = await p10k.waitForSelector('.l-beta', { timeout: 8000 }).then(() => true, () => false);
  if (kiriToday > todayKey) {
    check('a phone already on tomorrow’s date still sees the beta on its last day (the server’s date counts)', kiriBeta && !!(await p10k.$('.l-beta-tag')), 'phone ' + kiriToday + ', Mountain ' + todayKey);
    await p10k.click('[data-type="remote"]');
    await gymStep(p10k, 'ironview');
    await p10k.click('[data-method="venmo"]');
    check('…and its payment step says not to send money (no Venmo button)', /Beta test: don’t send any money/.test(await p10k.textContent('.flow-body')) && (await p10k.$('.pay-detail a')) === null);
  } else {
    console.log('SKIP the time-zone check: Kiritimati and Mountain time are on the same date right now (' + todayKey + ')');
  }
  await c10k.close();
  // The server can't be reached on a first visit: the payment step shows no price, handle or pay
  // link (a beta may be on), Continue waits, and "Try again" brings the real answer (here, the beta).
  const c10f = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  const p10f = await c10f.newPage();
  p10f.on('pageerror', (e) => errors.push(e.message));
  const blockConfig = (route) => (/"action":"config"/.test(route.request().postData() || '') ? route.abort() : route.continue());
  await p10f.route('**/api', blockConfig);
  await p10f.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p10f.waitForSelector('[data-type="remote"]');
  await wait(400);
  await p10f.click('[data-type="remote"]');
  // (Your gym needs nothing from the server: its six tiles are in the app.)
  await gymStep(p10f, 'ironview');
  await p10f.waitForSelector('[data-act="config-retry"]');
  const offline = await p10f.evaluate(() => ({ html: document.querySelector('.flow-body').innerHTML, next: document.querySelector('[data-act="next"]').disabled }));
  check('server unreachable: the payment step offers "Try again", no $99, no pay link, Continue waits',
    !/\$99|venmo\.com|kevin-schuetz/.test(offline.html) && offline.next, JSON.stringify(offline).slice(0, 300));
  await p10f.unroute('**/api', blockConfig);
  await p10f.click('[data-act="config-retry"]');
  await p10f.waitForSelector('.beta-pay');
  check('…"Try again" gets the answer: this week that is the beta, nothing to pay', /Beta test: don’t send any money/.test(await p10f.textContent('.flow-body')) && !(await p10f.$('[data-act="next"][disabled]')));
  await c10f.close();
  // A page left open past the beta's end (review, 11/11): the landing stops showing the beta by
  // Mountain time's date, and a sign-up that was shown it ("don't send any money") is bounced back
  // to the real steps by the server, never quietly made a real $99 one.
  const tomorrow8 = shift(todayKey, 1) + 'T08:00:00-07:00';
  // (1) The beta landing is still on screen after Mountain midnight and someone taps a choice: that
  // sign-up counts as shown the beta, so the server bounces it instead of making a real one quietly.
  const c10t = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  const p10t = await c10t.newPage();
  p10t.on('pageerror', (e) => errors.push(e.message));
  await p10t.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p10t.waitForSelector('.l-beta');
  await p10t.clock.setFixedTime(new Date(tomorrow8));
  await p10t.click('[data-type="member"]');
  await p10t.waitForSelector('.gym-tile'); // (the choice is saved with the draft as it's tapped)
  const staleDraft = await p10t.evaluate(() => JSON.parse(localStorage.getItem('res27.draft') || '{}'));
  check('a stale beta screen tapped after Mountain midnight still counts as shown the beta (the server will bounce it)', staleDraft.sawBeta === true, JSON.stringify({ sawBeta: staleDraft.sawBeta }));
  await c10t.close();
  // (2) The same screen, looked at again (no tap, no navigation): it's painted again without the beta.
  const c10v = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  const p10v = await c10v.newPage();
  p10v.on('pageerror', (e) => errors.push(e.message));
  await p10v.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p10v.waitForSelector('.l-beta');
  await p10v.clock.setFixedTime(new Date(tomorrow8));
  await p10v.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await wait(300);
  check('a landing page left open past Mountain midnight drops the ended beta when it’s looked at again', !(await p10v.$('.l-beta-tag')) && /Jan 11/.test(await p10v.textContent('.l-date')), await p10v.textContent('.l-date'));
  await c10v.close();
  const c10b = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  const p10b = await c10b.newPage();
  p10b.on('pageerror', (e) => errors.push(e.message));
  await p10b.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p10b.waitForSelector('.l-beta');
  await p10b.click('[data-type="remote"]');
  await gymStep(p10b, 'ironview');
  await p10b.click('[data-method="venmo"]');
  check('late sign-up: during the beta its payment step says not to send money', /Beta test: don’t send any money/.test(await p10b.textContent('.flow-body')));
  await p10b.click('[data-act="next"]');
  await p10b.waitForSelector('[data-field="first"]');
  await p10b.fill('[data-field="first"]', 'Late');
  await p10b.fill('[data-field="last"]', 'Night');
  await p10b.fill('[data-field="email"]', 'late.night@example.com');
  await p10b.fill('[data-field="password"]', 'koda2027');
  await p10b.click('[data-shirt="tee"]');
  await p10b.click('[data-size="L"]');
  await p10b.click('[data-act="next"]');
  await p10b.click('[data-goal="health"]');
  await p10b.click('[data-act="next"]');
  await p10b.waitForSelector('[data-act="track"]');
  for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p10b.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await p10b.click('[data-act="next"]');
  await p10b.waitForSelector('[data-plan="recommended"]');
  await p10b.click('[data-plan="recommended"]');
  await p10b.click('[data-act="next"]');
  await p10b.waitForSelector('[data-act="coach-none"], [data-act="coach"]');
  await p10b.click('[data-act="next"]');
  await p10b.waitForSelector('.review-sec');
  // Mountain midnight passes before "Create my account".
  await get('/dev/time?set=' + encodeURIComponent(tomorrow8));
  await p10b.clock.setFixedTime(new Date(tomorrow8));
  await p10b.click('[data-act="next"]');
  await p10b.waitForSelector('.form-error', { timeout: 15000 });
  await wait(300);
  const lateRows = (await get('/dev/rows?tab=Participants')).filter((r) => r.Email === 'late.night@example.com');
  const lateHtml = await p10b.innerHTML('.flow-body');
  check('…sent after Mountain midnight it comes back to the real payment step (no account made), not a real $99 sign-up',
    /beta test is over/i.test(await p10b.textContent('.form-error')) && /#\/join\/payment$/.test(p10b.url()) && lateRows.length === 0 && !/Beta test: don’t send any money/.test(lateHtml) && /venmo\.com/.test(lateHtml),
    JSON.stringify({ url: p10b.url(), rows: lateRows.length, error: await p10b.textContent('.form-error') }));
  await c10b.close();
  await get('/dev/time?clear=1');
  await api({ action: 'adminSetup', key: ADMINKEY, settings: { beta_start: yesterday, beta_everyone: false } });
  await c7.close();
  await api({ action: 'adminSetup', key: ADMINKEY, settings: { beta_start: '' } });
  // Beta over and turned off: a beta tester's account now looks like a January sign-up, so it says it isn't one.
  const c11 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  const p11 = await c11.newPage();
  p11.on('pageerror', (e) => errors.push(e.message));
  await p11.goto(BASE + '/dev/as?email=dark.beta%40example.com&password=koda2027&to=' + encodeURIComponent('#/today'));
  await p11.waitForSelector('.hero');
  await wait(300);
  check('after the beta is turned off, a beta tester sees "This is a test account … sign up again"', /This is a test account/.test(await p11.textContent('#main')) && /sign up again/.test(await p11.textContent('#main')));
  await c11.close();
  await get('/dev/time?set=' + encodeURIComponent('2027-01-20T19:30:00-07:00'));

  // ---------------------------------------------------------------- 11/10 later: FAQs page, Macros first, the Koda Cookbook
  const c12 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p12 = await c12.newPage();
  p12.on('pageerror', (e) => errors.push(e.message));
  await p12.goto(BASE + '/dev/as?email=demo%40koda.test&password=koda2027&to=' + encodeURIComponent('#/profile'));
  await p12.waitForSelector('.list-row[href="#/faqs"]');
  check('Profile: the questions moved off (no FAQ list), with a link to FAQs', (await p12.$$('details')).length === 0);
  await p12.click('.list-row[href="#/faqs"]');
  await p12.waitForSelector('.faq-item');
  const faqCount = await p12.$$eval('.faq-item', (els) => els.length);
  await p12.click('.faq-item summary');
  const faqOpen = await p12.evaluate(() => document.querySelector('.faq-item').open && /\S/.test(document.querySelector('.faq-item p').textContent));
  check('FAQs page: every question, tap one to open its answer', faqCount >= 6 && faqOpen && (await p12.textContent('.page-title')) === 'FAQs' && /Profile/.test(await p12.textContent('.tabbar .tab.is-on')), 'questions ' + faqCount);
  const missed = await p12.evaluate(() => Array.from(document.querySelectorAll('.faq-item')).map((d) => d.textContent).find((t) => /missed a day/.test(t)) || '');
  check('FAQ: a missed day can be filled in until Monday at midnight, tallied Tuesday morning', /until Monday at midnight/.test(missed) && /Tuesday morning/.test(missed), missed.slice(0, 200));
  const tabsPhone = await p12.$$eval('.tabbar .tab', (els) => els.map((e) => e.textContent.trim()));
  check('phone tab bar keeps five (FAQs lives under Profile there)', tabsPhone.length === 5 && tabsPhone.indexOf('FAQs') < 0, tabsPhone.join(','));
  // Ask a question: no coach yet → the gym; with a coach in coach_emails → that coach, Reply-To the member.
  await get('/dev/emails?clear=1');
  await p12.fill('[data-ask]', 'Is oat milk okay in coffee?');
  await p12.click('[data-act="ask-send"]');
  await p12.waitForSelector('.ask-sent');
  let mails = await get('/dev/emails');
  let askMail = mails.filter((m) => /Resolutions question from Jordan Rivera/.test(m.subject)).pop();
  check('Ask a question (no coach yet): emailed to the gym, Reply-To the member, box cleared', askMail && askMail.to === 'kodaironview@gmail.com' && askMail.replyTo === 'demo@koda.test' && /oat milk/.test(askMail.htmlBody) && (await p12.inputValue('[data-ask]')) === '', JSON.stringify(askMail && { to: askMail.to, replyTo: askMail.replyTo }));
  // Coach emails are on each gym's row of the Gyms tab since 11/23/2026 (Iron View's started as a
  // copy of the coach_emails setting, which the app no longer reads).
  await get('/dev/gym?gym=ironview&col=' + encodeURIComponent('Coach Emails') + '&value=' + encodeURIComponent('Riley: riley.coach@example.com'));
  await get('/dev/cell?email=demo%40koda.test&col=Coach&value=Riley');
  await p12.goto(BASE + '/dev/as?email=demo%40koda.test&password=koda2027&to=' + encodeURIComponent('#/faqs'));
  await p12.waitForSelector('[data-ask]');
  const askIntro = await p12.textContent('.ask-card');
  await p12.fill('[data-ask]', 'How many finishers should I do?');
  await p12.click('[data-act="ask-send"]');
  await p12.waitForSelector('.ask-sent');
  mails = await get('/dev/emails');
  askMail = mails.filter((m) => /finishers/.test(m.htmlBody || '')).pop();
  check('Ask a question (coach Riley): goes to Riley’s email, the page says so', /your coach, Riley/.test(askIntro) && askMail && askMail.to === 'riley.coach@example.com' && askMail.replyTo === 'demo@koda.test' && /Sent to Riley/.test(await p12.textContent('.ask-sent')), JSON.stringify(askMail && askMail.to));
  const qRows = await get('/dev/rows?tab=Questions');
  check('every question is kept on the Questions tab', qRows.length === 2 && qRows[1]['Coach'] === 'Riley' && qRows[1]['Emailed'] === 'Sent', JSON.stringify(qRows.map((r) => r['Sent To'])));
  await p12.screenshot({ path: path.join(OUT, 'faqs-ask.png'), fullPage: true });
  await get('/dev/cell?email=demo%40koda.test&col=Coach&value=');
  await p12.goto(BASE + '/#/nutrition/other');
  await p12.waitForSelector('.plan-hero');
  const otherFirst = (await p12.textContent('.plan-hero')).trim();
  check('Nutrition › Other plans: Macros is first, above Whole30', /^Macros/.test(otherFirst), otherFirst.slice(0, 40));
  const ntabs = await p12.$$eval('.tab-chip', (els) => els.map((e) => [e.textContent.trim(), e.getAttribute('href')]));
  check('Nutrition: a Koda Cookbook chip that opens its own page', ntabs.some((t) => t[0] === 'Koda Cookbook' && t[1] === '#/cookbook'), JSON.stringify(ntabs));
  // Old links to the cookbook's Nutrition tab land on its own page (11/12).
  await p12.goto(BASE + '/#/nutrition/cookbook');
  await p12.waitForSelector('.cb-sec', { timeout: 15000 });
  const cbPage = await p12.evaluate(() => ({ hash: location.hash, tab: (document.querySelector('.tabbar .tab.is-on') || {}).textContent, back: (document.querySelector('a.phone-only[href="#/nutrition"]') || {}).textContent }));
  check('Cookbook: its own page (#/cookbook); on phones the Nutrition tab stays lit, with a ‹ Nutrition link', cbPage.hash === '#/cookbook' && /Nutrition/.test(cbPage.tab || '') && /Nutrition/.test(cbPage.back || ''), JSON.stringify(cbPage));
  const cb = await p12.evaluate(() => ({
    sections: Array.from(document.querySelectorAll('.cb-sec .cb-sec-name b')).map((b) => b.textContent),
    recipes: document.querySelectorAll('.cb-recipe').length,
    meta: document.querySelector('.cb-meta').textContent,
    overflow: document.documentElement.scrollWidth - screen.width,
  }));
  check('Cookbook: the PDF’s six sections with the same titles, 65 recipes', cb.sections.join('|') === 'BREAKFAST|LUNCH|DINNER|SOUPS & CHILI|SNACKS|SIDES' && cb.recipes === 65 && /65 recipes/.test(cb.meta) && cb.overflow <= 0, JSON.stringify(cb));
  await p12.click('#cb-breakfast > summary');
  await p12.click('#cb-breakfast .cb-recipe > summary');
  const r1 = await p12.evaluate(() => {
    const r = document.querySelector('#cb-breakfast .cb-recipe');
    return { open: r.open, title: r.querySelector('.cb-rt b').textContent, heads: Array.from(r.querySelectorAll('.cb-block h4')).map((h) => h.textContent), items: r.querySelectorAll('.cb-ul li').length, steps: r.querySelectorAll('.cb-ol li').length };
  });
  check('Cookbook: Breakfast opens to its recipes; a recipe opens to ingredients and directions', r1.open && r1.title === 'Banana Pancakes' && r1.heads.indexOf('INGREDIENTS') >= 0 && r1.heads.indexOf('DIRECTIONS') >= 0 && r1.items >= 3 && r1.steps >= 3, JSON.stringify(r1));
  // Kevin, 11/12: a picture of each dish (thumbnail on the list, photo + licence credit in the recipe).
  await p12.waitForFunction(() => { const i = document.querySelector('#cb-breakfast .cb-recipe[open] .cb-photo img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 }).catch(() => {});
  const ph = await p12.evaluate(() => {
    const r = document.querySelector('#cb-breakfast .cb-recipe');
    const img = r.querySelector('.cb-photo img');
    const cap = r.querySelector('.cb-photo figcaption');
    return { thumbs: document.querySelectorAll('#cb-breakfast .cb-thumb').length, recipes: document.querySelectorAll('#cb-breakfast .cb-recipe').length, hero: img ? [img.naturalWidth, img.getAttribute('alt')] : null, credit: cap ? cap.textContent : '', links: cap ? Array.from(cap.querySelectorAll('a')).map((a) => a.getAttribute('href')) : [], overflow: document.documentElement.scrollWidth - screen.width };
  });
  // A recipe no photo matched shows its number instead (a wrong or off-plan photo would be worse).
  const cbData = await (await fetch(BASE + '/content/cookbook.json')).json();
  const bfPhotos = cbData.sections.find((s) => s.id === 'breakfast').recipes.filter((r) => r.photo).length;
  ph.expectedThumbs = bfPhotos;
  check('Cookbook photos: every Breakfast recipe with a photo has its thumbnail; the open recipe shows its photo with a licence credit', bfPhotos >= ph.recipes - 3 && ph.thumbs === bfPhotos && ph.hero && ph.hero[0] >= 900 && /^Example photo/.test(ph.credit) && /CC|public domain/.test(ph.credit) && ph.links.some((h) => /creativecommons\.org/.test(h)) && ph.overflow <= 0, JSON.stringify(ph));
  await p12.screenshot({ path: path.join(OUT, 'cookbook-01-recipe.png'), fullPage: true });
  await p12.fill('[data-cbsearch]', 'salmon');
  await wait(200);
  const found = await p12.evaluate(() => ({ focused: document.activeElement && document.activeElement.hasAttribute('data-cbsearch'), shown: document.querySelectorAll('.cb-recipe').length, open: Array.from(document.querySelectorAll('.cb-sec')).every((d) => d.open) }));
  check('Cookbook search: "salmon" narrows the list, opens the sections, keeps the keyboard up', found.shown > 0 && found.shown < 65 && found.open && found.focused, JSON.stringify(found));
  await p12.screenshot({ path: path.join(OUT, 'cookbook-02-search.png'), fullPage: true });
  await c12.close();

  // ---------------------------------------------------------------- six gyms (11/23/2026)
  // Kevin: "at least have a different color scheme and do some overall leaderboards between gyms along
  // with leaderboards within the gyms", plus a daily email people can stop. The clock is on Day 10.
  const gymCell = (gym, col, value) => get('/dev/gym?gym=' + gym + '&col=' + encodeURIComponent(col) + '&value=' + encodeURIComponent(value));
  await gymCell('okc', 'Venmo', '@koda-okc-test');
  await gymCell('okc', 'Zelle', 'okc.pay@example.com');
  await gymCell('okc', 'Coaches', 'Avery, Blake, Casey');
  const GYM_SETUP = { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] };
  const signUp = async (gym, first, email, team, setup) => {
    const r = await api({ action: 'register', gym, memberType: 'member', first, last: 'Gymtest', email, password: 'koda2027', shirt: 'tee', size: 'M', setup: setup || GYM_SETUP });
    if (r.ok && team) await get('/dev/cell?email=' + encodeURIComponent(email) + '&col=Team&value=' + encodeURIComponent(team));
    return r;
  };
  const row = async (email) => (await get('/dev/rows?tab=Participants')).find((r) => r.Email === email) || {};
  const phone = (scheme) => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme || 'light' });
  const watch = (p) => {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g|ytimg|youtube/.test(m.text())) errors.push(m.text()); });
    return p;
  };

  // (1) Each gym's colors: app.css and content.js (C.gyms) agree, light and dark, and text on a brand
  // color reads at 4.5:1 or better (the spec), checked on the page's own computed colors.
  for (const scheme of ['light', 'dark']) {
    const ct = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme });
    const pt = watch(await ct.newPage());
    const mismatch = [], low = [], edges = [];
    for (const g of CONTENT.gyms) {
      await pt.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=' + g.id + '#/'));
      await pt.waitForSelector('.l-hero');
      const iv = g.id === 'ironview';
      const want = Object.assign({}, iv ? {} : CONTENT.gymNeutrals.light, g.light, scheme === 'dark' ? Object.assign({}, iv ? {} : CONTENT.gymNeutrals.dark, g.dark) : {});
      const keys = Object.keys(want).concat(['--surface', '--surface-2', '--surface-3', '--text', '--muted', '--subtle']);
      const got = await pt.evaluate((ks) => { const cs = getComputedStyle(document.documentElement); const o = { gym: document.documentElement.dataset.gym }; ks.forEach((k) => { o[k] = cs.getPropertyValue(k).trim(); }); return o; }, keys);
      if (got.gym !== g.id) mismatch.push(g.id + ' data-gym=' + got.gym);
      Object.keys(want).forEach((k) => { if (norm(got[k]) !== norm(want[k])) mismatch.push(g.id + ' ' + k + ': css ' + got[k] + ' / content.js ' + want[k]); });
      const pair = (what, fg, bg, min) => { const r = contrast(fg, bg); if (!(r >= min)) low.push(g.id + ' ' + what + ' ' + fg + ' on ' + bg + ' = ' + r.toFixed(2)); };
      pair('on-brand on brand', got['--on-brand'], got['--brand'], 4.5);
      pair('on-brand on brand-hover', got['--on-brand'], got['--brand-hover'], 4.5);
      pair('on-yes on yes', got['--on-yes'], got['--yes'], 4.5);
      ['--surface', '--surface-2', '--surface-3'].forEach((s) => { pair('links (brand-2) on ' + s, got['--brand-2'], got[s], 4.5); pair('muted on ' + s, got['--muted'], got[s], 4.5); pair('picked outline (line) on ' + s, got['--line'], got[s], 3); });
      pair('subtle on surface', got['--subtle'], got['--surface'], 4.5);
      hexes(got['--silver-sheen']).forEach((c) => pair('on-sheen on sheen', got['--on-sheen'], c, 4.5));
      hexes(got['--chip']).forEach((c) => pair('on-chip on the week chip', got['--on-chip'], c, 4.5));
      ['--hero-a', '--hero-b', '--hero-c', '--lhero-a', '--lhero-b', '--lhero-c'].forEach((h) => { pair('white on ' + h, '#ffffff', got[h], 4.5); pair('hero-dim on ' + h, got['--hero-dim'], got[h], 4.5); });
      pair('white on navy-900 tiles', '#ffffff', got['--navy-900'], 4.5);
      pair('white initials on avatar', '#ffffff', got['--avatar-bg'], 4.5);
      // Review, 11/23/2026: a chosen Yes and a picked size chip have to show against the card (3:1), by
      // their fill or their edge (Native's pale pink, Tulsa's teal and Downtown's green didn't alone).
      const picks = await pt.evaluate(() => {
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = '<button class="chip is-on">M</button><span class="yn"><button class="yn-btn yes is-on">Yes</button></span>';
        document.body.appendChild(card);
        const out = ['.chip.is-on', '.yn-btn.yes.is-on'].map((s) => { const cs = getComputedStyle(card.querySelector(s)); return [s, cs.backgroundColor, cs.borderTopColor]; });
        out.push(getComputedStyle(card).backgroundColor);
        card.remove();
        return out;
      });
      const surface = hexOf(picks.pop());
      picks.forEach((x) => { const best = Math.max(contrast(hexOf(x[1]), surface), contrast(hexOf(x[2]), surface)); if (!(best >= 3)) edges.push(g.id + ' ' + x[0] + ' fill ' + x[1] + ' edge ' + x[2] + ' = ' + best.toFixed(2)); });
    }
    check('gym colors (' + scheme + '): app.css matches content.js for all six gyms', mismatch.length === 0, mismatch.slice(0, 6).join(' | '));
    check('gym colors (' + scheme + '): text on every brand color reads at 4.5:1 or better (3:1 for outlines)', low.length === 0, low.slice(0, 6).join(' | '));
    check('gym colors (' + scheme + '): a chosen Yes and a picked chip show against the card (fill or edge at 3:1 or better)', edges.length === 0, edges.slice(0, 6).join(' | '));
    await ct.close();
  }

  // (1b) A ?gym= that isn't a gym is ignored; a gym from an earlier link is remembered on the plain link.
  const c12b = await phone();
  const p12b = watch(await c12b.newPage());
  await p12b.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=nowhere#/'));
  await p12b.waitForSelector('.l-hero');
  const unknownGym = await p12b.evaluate(() => ({ gym: document.documentElement.dataset.gym, kept: localStorage.getItem('res27.gym'), logo: document.querySelector('.l-logo span').textContent }));
  check('?gym= with an unknown gym is ignored (Iron View, nothing remembered)', unknownGym.gym === 'ironview' && unknownGym.kept === null && unknownGym.logo === 'Koda CrossFit Iron View', JSON.stringify(unknownGym));
  await p12b.goto(BASE + '/?gym=Tulsa#/');
  await p12b.waitForSelector('.l-hero');
  await p12b.goto(BASE + '/#/');
  await p12b.waitForSelector('.l-hero');
  const remembered = await p12b.evaluate(() => ({ gym: document.documentElement.dataset.gym, logo: document.querySelector('.l-logo span').textContent }));
  check('a gym from an earlier link (any case, ?gym=Tulsa) is remembered, so the plain link opens in its colors', remembered.gym === 'tulsa' && remembered.logo === 'Koda CrossFit Tulsa', JSON.stringify(remembered));
  await c12b.close();

  // (2) Sign up at OKC through its link: OKC's colors, the gym step picked already, OKC's ways to pay.
  const c13 = await phone();
  const p13 = watch(await c13.newPage());
  await p13.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await p13.waitForSelector('[data-type="remote"]');
  await p13.evaluate(() => document.fonts.ready);
  const okcLanding = await p13.evaluate(() => ({
    gym: document.documentElement.dataset.gym, brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(),
    badge: getComputedStyle(document.querySelector('.badge-brand')).backgroundColor, logo: document.querySelector('.l-logo span').textContent,
    title: document.querySelector('.l-title').textContent, member: document.querySelector('[data-type="member"] .c-sub').textContent,
    foot: document.querySelector('.l-foot').textContent, docTitle: document.title, theme: document.querySelector('meta[name="theme-color"]').content,
    remembered: localStorage.getItem('res27.gym'), overflow: document.documentElement.scrollWidth - screen.width,
  }));
  check('?gym=okc: OKC’s landing (black and purple, "Koda OKC" in the hero, its address), and the phone remembers OKC',
    okcLanding.gym === 'okc' && okcLanding.brand === '#7c28e6' && okcLanding.badge === 'rgb(124, 40, 230)' && okcLanding.logo === 'Koda CrossFit OKC' && okcLanding.title === 'Koda OKCResolutions 2027' &&
    okcLanding.member === 'I train at Koda CrossFit OKC' && /Koda CrossFit OKC · 7016 Ozzy Ave, Oklahoma City, OK/.test(okcLanding.foot) && okcLanding.docTitle === 'Koda OKC · Resolutions 2027' &&
    okcLanding.theme === '#0e0b14' && okcLanding.remembered === '"okc"' && okcLanding.overflow <= 0, JSON.stringify(okcLanding));
  await p13.screenshot({ path: path.join(OUT, 'gym-okc-landing.png'), fullPage: true });
  await p13.click('[data-type="remote"]');
  await p13.waitForSelector('.gym-tile');
  const okcPicked = await p13.$$eval('.gym-tile[aria-checked="true"]', (els) => els.map((e) => e.dataset.id).join(','));
  check('?gym=okc: the sign-up opens on Your gym with OKC picked already', okcPicked === 'okc' && /#\/join\/gym/.test(p13.url()), okcPicked);
  await p13.screenshot({ path: path.join(OUT, 'gym-step-okc.png'), fullPage: true });
  // Switch gym on the gym step: Tulsa (no Venmo, Zelle, Card URL or coaches on the dev Gyms tab), then OKC again.
  await pickGym(p13, 'tulsa');
  const toTulsa = await p13.evaluate(() => ({
    gym: document.documentElement.dataset.gym, brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(),
    next: getComputedStyle(document.querySelector('[data-act="next"]')).backgroundColor, link: location.search,
    picked: Array.from(document.querySelectorAll('.gym-tile[aria-checked="true"]')).map((e) => e.dataset.id).join(','), steps: document.querySelector('.flow-count').textContent,
  }));
  check('picking Tulsa switches the page to Tulsa’s teal at once, the link follows (?gym=tulsa), and its sign-up skips coaches (none listed)',
    toTulsa.gym === 'tulsa' && toTulsa.brand === '#02afad' && toTulsa.next === 'rgb(2, 175, 173)' && toTulsa.link === '?gym=tulsa' && toTulsa.picked === 'tulsa' && toTulsa.steps === '1 of 7', JSON.stringify(toTulsa));
  await p13.screenshot({ path: path.join(OUT, 'gym-step-tulsa.png'), fullPage: true });
  // Tulsa has no Venmo, Zelle or Card URL: only the card, its link to come by email (a pick is still needed).
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('[data-act="pay"]');
  const tulsaOptions = await p13.$$eval('[data-act="pay"]', (els) => els.map((e) => e.dataset.method + ':' + e.querySelector('.o-sub').textContent).join('|'));
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('.flow-body .error');
  const tulsaUnpicked = await p13.textContent('.flow-body');
  await p13.click('[data-method="card"]');
  await p13.waitForSelector('.card-later');
  const tulsaPay = await p13.evaluate(() => ({
    detail: document.querySelector('.pay-detail').textContent, buttons: document.querySelectorAll('.pay-detail a, .pay-detail button').length,
    body: document.querySelector('.flow-body').textContent, old: !!document.querySelector('.pay-later'), next: !document.querySelector('[data-act="next"]').disabled,
  }));
  check('a gym with no payment details yet (Tulsa): a card anyway, “We’ll email you a secure link”; Continue needs it picked, and picked it says a secure link to pay $99 is coming by email (no button)',
    tulsaOptions === 'card:We’ll email you a secure link' && /Choose how you’d like to pay\./.test(tulsaUnpicked) &&
    tulsaPay.detail === 'We’ll email you a secure link to pay $99 by card. You can finish signing up now; your spot is confirmed once your payment comes in.' && tulsaPay.buttons === 0 &&
    !/email you how to pay|once we see your payment/.test(tulsaPay.body) && !tulsaPay.old && tulsaPay.next, JSON.stringify({ tulsaOptions, tulsaUnpicked: tulsaUnpicked.slice(0, 200), tulsaPay }).slice(0, 600));
  await p13.screenshot({ path: path.join(OUT, 'gym-tulsa-payment.png'), fullPage: true });
  await p13.click('[data-act="back"]');
  await pickGym(p13, 'okc');
  check('…and picking OKC again brings its colors and link back', (await p13.evaluate(() => document.documentElement.dataset.gym + ' ' + location.search)) === 'okc ?gym=okc');
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('[data-act="pay"]');
  const okcPay = await p13.$$eval('[data-act="pay"]', (els) => els.map((e) => e.dataset.method + ':' + e.querySelector('.o-sub').textContent).join('|'));
  await p13.click('[data-method="venmo"]');
  const okcVenmo = await p13.getAttribute('.pay-detail a', 'href');
  check('OKC’s payment step: its own Venmo and Zelle (nothing of Iron View’s), then a card with no checkout link yet, the Venmo button prefilled',
    okcPay === 'venmo:@koda-okc-test|zelle:okc.pay@example.com|card:We’ll email you a secure link' && /recipients=koda-okc-test/.test(okcVenmo) && /amount=99/.test(okcVenmo) && !/kevin-schuetz/.test(await p13.innerHTML('.flow-body')), okcPay + ' ' + okcVenmo);
  await p13.screenshot({ path: path.join(OUT, 'gym-okc-payment.png'), fullPage: true });
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('[data-field="first"]');
  await p13.fill('[data-field="first"]', 'Olive');
  await p13.fill('[data-field="last"]', 'Kay');
  await p13.fill('[data-field="email"]', 'olive.okc@example.com');
  await p13.fill('[data-field="password"]', 'koda2027');
  await p13.click('[data-shirt="tank"]');
  await p13.click('[data-size="S"]');
  await p13.click('[data-act="next"]');
  await p13.click('[data-goal="health"]');
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('[data-act="track"]');
  for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p13.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('[data-plan="recommended"]');
  await p13.click('[data-plan="recommended"]');
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('[data-act="coach"]');
  const okcCoaches = await p13.$$eval('[data-act="coach"]', (els) => els.map((e) => e.dataset.name).join(','));
  check('the coach step lists OKC’s coaches, not Iron View’s', okcCoaches === 'Avery,Blake,Casey', okcCoaches);
  await p13.click('[data-act="coach"][data-name="Blake"]');
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('.review-sec');
  const okcReview = await p13.evaluate(() => ({ text: document.querySelector('.review-sec').textContent, edit: !!document.querySelector('[data-act="jump"][data-step="gym"]') }));
  check('Review shows the gym (editable like the rest), OKC’s price and way to pay, and the OKC coach',
    /GymKoda OKCOklahoma City, OK/.test(okcReview.text) && /\$99 by Venmo/.test(okcReview.text) && /1\. Blake/.test(okcReview.text) && okcReview.edit, JSON.stringify(okcReview).slice(0, 400));
  await p13.screenshot({ path: path.join(OUT, 'gym-okc-review.png'), fullPage: true });
  await p13.click('[data-act="next"]');
  await p13.waitForSelector('#sheet', { timeout: 15000 });
  const okcSheet = await p13.textContent('#sheet');
  check('the welcome sheet asks for the $99 on OKC’s Venmo, with OKC’s pay button', /send your \$99 on Venmo to @koda-okc-test/.test(okcSheet) && !!(await p13.$('#sheet a[href*="recipients=koda-okc-test"]')), okcSheet.slice(0, 300));
  await p13.click('[data-act="close-sheet"]');
  await p13.waitForSelector('#checklistCard');
  const olive = await row('olive.okc@example.com');
  check('the sheet: Gym = OKC (its short name), Venmo, Daily Email On, OKC coach ranking', olive.Gym === 'OKC' && olive.Payment === 'Venmo' && olive['Daily Email'] === 'On' && olive['Coach Ranking'] === '1. Blake', JSON.stringify({ gym: olive.Gym, pay: olive.Payment, daily: olive['Daily Email'], coach: olive['Coach Ranking'] }));
  const okcToday = await p13.evaluate(() => ({ gym: document.documentElement.dataset.gym, pill: (document.querySelector('.topbar .gym-pill') || {}).textContent, hero: getComputedStyle(document.querySelector('.hero')).backgroundImage }));
  check('signed in at OKC: OKC’s colors and an "OKC" pill next to RESOLUTIONS', okcToday.gym === 'okc' && okcToday.pill === 'OKC' && /rgb\(47, 26, 82\)/.test(okcToday.hero), JSON.stringify(okcToday));

  // (3) Leaderboards: My gym (OKC's teams only) and All gyms. Team Iron at OKC is not Team Iron at Iron View.
  await get('/dev/cell?email=olive.okc%40example.com&col=Team&value=Iron');
  const okcPeople = [];
  for (const n of ['Ada', 'Ben', 'Cal']) okcPeople.push(await signUp('okc', n, n.toLowerCase() + '.okc@example.com', 'Iron'));
  for (const email of ['demo@koda.test', 'taylor.e2e@example.com', 'fin@koda.test']) await get('/dev/cell?email=' + encodeURIComponent(email) + '&col=Team&value=Iron');
  const tulsaPeople = [await signUp('tulsa', 'Tia', 'tia.tulsa@example.com', ''), await signUp('tulsa', 'Tom', 'tom.tulsa@example.com', '')];
  for (const [i, r] of okcPeople.concat(tulsaPeople).entries()) {
    await api({ action: 'save', token: r.token, date: '2027-01-18', answers: { video: 1, workout: 1, sleep: i % 2, 'nutrition:m1': 1, 'nutrition:m2': 1, 'nutrition:m3': 1 }, patch: true });
    await api({ action: 'save', token: r.token, date: '2027-01-19', answers: { video: 1, workout: i % 3 ? 1 : 0, sleep: 1 }, patch: true });
  }
  await p13.goto(BASE + '/#/leaderboard');
  await p13.waitForSelector('.lb-board .lb-team');
  const myGymBoard = await p13.evaluate(() => ({
    rows: Array.from(document.querySelectorAll('.lb-board .lb-row')).map((r) => r.textContent), mine: !!document.querySelector('.lb-row.is-mine'),
    you: document.querySelector('.lb-you').textContent, scope: Array.from(document.querySelectorAll('[data-act="board-scope"]')).map((b) => b.textContent + ':' + b.getAttribute('aria-pressed')).join(','),
  }));
  check('Leaderboard › My gym: only OKC’s teams (its Team Iron of 4, not Iron View’s of 3), yours marked, your gym on the You card',
    myGymBoard.scope === 'My gym:true,All gyms:false' && myGymBoard.rows.length === 1 && /Team Iron/.test(myGymBoard.rows[0]) && /4 people · your team/.test(myGymBoard.rows[0]) && myGymBoard.mine && /Koda OKC · \d(st|nd|rd|th) of \d gyms?/.test(myGymBoard.you), JSON.stringify(myGymBoard).slice(0, 500));
  await p13.screenshot({ path: path.join(OUT, 'gym-okc-leaderboard-mygym.png'), fullPage: true });
  await p13.click('[data-act="board-scope"][data-scope="all"]');
  await p13.waitForSelector('.lb-gyms');
  const allGyms = await p13.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.lb-gyms .lb-row'));
    const by = (id) => { const r = document.querySelector('[data-gym-row="' + id + '"]'); return r ? { text: r.textContent, mine: r.classList.contains('is-mine'), rank: r.querySelector('.lb-rank').textContent, dot: !!r.querySelector('.gym-dot') } : null; };
    return { n: rows.length, order: rows.map((r) => r.dataset.gymRow).join(','), okc: by('okc'), ironview: by('ironview'), tulsa: by('tulsa'), native: by('native'), board: document.querySelector('.lb-gyms').textContent, overflow: document.documentElement.scrollWidth - screen.width };
  });
  check('Leaderboard › All gyms: all six with their color dots, ranked by points per person; OKC is yours; under 3 people shows no score',
    allGyms.n === 6 && allGyms.okc && allGyms.okc.mine && /your gym/.test(allGyms.okc.text) && /pts per person/.test(allGyms.okc.text) && allGyms.okc.rank !== '' && allGyms.okc.dot &&
    allGyms.ironview && /3 people/.test(allGyms.ironview.text) && allGyms.ironview.rank !== '' && allGyms.tulsa && /2 people/.test(allGyms.tulsa.text) && /Fewer than 3 people/.test(allGyms.tulsa.text) && allGyms.tulsa.rank === '' &&
    allGyms.native && /0 people/.test(allGyms.native.text) && /Fewer than 3 people/.test(allGyms.native.text) && allGyms.overflow <= 0, JSON.stringify(allGyms).slice(0, 700));
  check('Leaderboard › All gyms: no one’s name or own score', !/Olive|Ada|Ben|Cal|Tia|Tom|Jordan|Taylor|Fin /.test(allGyms.board));
  await p13.screenshot({ path: path.join(OUT, 'gym-okc-leaderboard-allgyms.png'), fullPage: true });
  await p13.click('[data-act="board-view"][data-view="week"]');
  await p13.waitForSelector('.lb-gyms .lb-range');
  check('Leaderboard › All gyms › This week: the week’s dates', /Week 2/.test(await p13.textContent('.lb-gyms .lb-range')));

  // (4) Profile: the gym is set once the challenge has started ("Ask Kevin"); the daily email switch.
  await p13.goto(BASE + '/#/profile');
  await p13.waitForSelector('#gymRow');
  const lockedGym = await p13.evaluate(() => ({ tag: document.querySelector('#gymRow').tagName, text: document.querySelector('#gymRow').textContent, link: !!document.querySelector('a[href="#/edit/gym"]'), sw: document.querySelector('[data-act="daily-email"]').getAttribute('aria-checked') }));
  check('Profile after Day 1: Gym shown read-only, "Ask Kevin to change it"; Daily email On', lockedGym.tag === 'DIV' && /Koda OKC/.test(lockedGym.text) && /Ask Kevin to change it/.test(lockedGym.text) && !lockedGym.link && lockedGym.sw === 'true', JSON.stringify(lockedGym));
  await p13.click('[data-act="daily-email"]');
  // (While it saves the switch is aria-disabled, not disabled, so it keeps keyboard focus: review, 11/23/2026.)
  await p13.waitForFunction(() => document.querySelector('[data-act="daily-email"]').getAttribute('aria-checked') === 'false' && document.querySelector('[data-act="daily-email"]').getAttribute('aria-disabled') !== 'true');
  await wait(300);
  const offRow = await row('olive.okc@example.com');
  check('Profile › Daily email: switching it off saves Off on the sheet', offRow['Daily Email'] === 'Off' && /Off/.test(await p13.textContent('[data-act="daily-email"]')), offRow['Daily Email']);
  await p13.screenshot({ path: path.join(OUT, 'gym-okc-profile.png'), fullPage: true });
  await p13.click('[data-act="daily-email"]');
  await p13.waitForFunction(() => document.querySelector('[data-act="daily-email"]').getAttribute('aria-checked') === 'true' && document.querySelector('[data-act="daily-email"]').getAttribute('aria-disabled') !== 'true');
  await wait(300);
  check('…and back on', (await row('olive.okc@example.com'))['Daily Email'] === 'On');
  // Before Day 1 the gym can change from the Profile (it switches colors as it's picked).
  await get('/dev/time?set=' + encodeURIComponent('2026-12-20T10:00:00-07:00'));
  const mover = await signUp('okc', 'Mo', 'mo.okc@example.com', '', Object.assign({}, GYM_SETUP, { coaches: ['Avery'] }));
  check('a sign-up at OKC before Day 1 ranks an OKC coach', mover.ok && (await row('mo.okc@example.com'))['Coach Ranking'] === '1. Avery', mover.error);
  await p13.goto(BASE + '/dev/as?email=mo.okc%40example.com&password=koda2027&to=' + encodeURIComponent('#/profile'));
  await p13.waitForSelector('a#gymRow[href="#/edit/gym"]');
  check('Profile before Day 1: the Gym row opens the gym picker', /you can change it until Day 1/.test(await p13.textContent('#gymRow')));
  await p13.click('#gymRow');
  await p13.waitForSelector('.gym-tile[aria-checked="true"]');
  await pickGym(p13, 'tulsa');
  const preview = await p13.evaluate(() => document.documentElement.dataset.gym);
  await p13.click('[data-act="cancel-edit"]');
  await p13.waitForSelector('#gymRow');
  check('the gym picker previews the colors, and Cancel goes back to the person’s gym', preview === 'tulsa' && (await p13.evaluate(() => document.documentElement.dataset.gym)) === 'okc', preview);
  await p13.click('#gymRow');
  await pickGym(p13, 'norman');
  await p13.click('[data-act="save-edit"]');
  await p13.waitForFunction(() => location.hash === '#/profile' && document.documentElement.dataset.gym === 'norman');
  const moved = await p13.evaluate(() => ({ toast: (document.querySelector('#toastWrap') || {}).textContent || '', row: document.querySelector('#gymRow').textContent, coachRow: /Coach preference/.test(document.querySelector('#main').textContent), pill: document.querySelector('.topbar .gym-pill').textContent }));
  const moRow = await row('mo.okc@example.com');
  check('saving Norman: its colors and pill, the sheet says Norman, and the OKC coach pick is cleared (Norman lists none)',
    /Your gym is Koda Norman/.test(moved.toast) && /cleared/.test(moved.toast) && /Koda Norman/.test(moved.row) && !moved.coachRow && moved.pill === 'Norman' && moRow.Gym === 'Norman' && moRow['Coach Ranking'] === '', JSON.stringify(moved) + ' ' + JSON.stringify({ gym: moRow.Gym, coach: moRow['Coach Ranking'] }));
  await get('/dev/time?set=' + encodeURIComponent('2027-01-20T19:30:00-07:00'));
  await c13.close();

  // (5) "Stop these daily emails": the page from the email's link, signed out, in the gym's colors.
  const off = await get('/dev/email-off?email=' + encodeURIComponent('ada.okc@example.com'));
  const c14 = await phone();
  const p14 = watch(await c14.newPage());
  await p14.goto(BASE + '/dev/blank?to=' + encodeURIComponent(off.path.slice(1)));
  await p14.waitForSelector('[data-act="email-off"]');
  const offPage = await p14.evaluate(() => ({ gym: document.documentElement.dataset.gym, text: document.querySelector('#emailOff').textContent }));
  check('the email-off link opens "Stop the daily emails?" with a button, signed out, in OKC’s colors', off.ok && offPage.gym === 'okc' && /Stop the daily emails\?/.test(offPage.text) && (await row('ada.okc@example.com'))['Daily Email'] === 'On', JSON.stringify(offPage));
  await p14.screenshot({ path: path.join(OUT, 'gym-email-off.png') });
  await p14.click('[data-act="email-off"]');
  await p14.waitForFunction(() => /Done\./.test(document.querySelector('#emailOff').textContent));
  check('…the button turns them off: "Done. You can turn them back on in your Profile."', /Done\.\s*You can turn them back on in your Profile\./.test(await p14.textContent('#emailOff')) && (await row('ada.okc@example.com'))['Daily Email'] === 'Off');
  await p14.screenshot({ path: path.join(OUT, 'gym-email-off-done.png') });
  const off2 = await get('/dev/email-off?email=' + encodeURIComponent('ben.okc@example.com'));
  const badSig = off2.path.slice(1).replace(/s=([0-9a-f])/, (m, c) => 's=' + (c === '0' ? '1' : '0'));
  await p14.goto(BASE + '/dev/blank?to=' + encodeURIComponent(badSig));
  await p14.waitForSelector('[data-act="email-off"]');
  await p14.click('[data-act="email-off"]');
  await p14.waitForSelector('#emailOff .form-error');
  check('a link that doesn’t check out says so in plain words (and changes nothing)', /That link didn’t work\. You can turn the daily emails off in your Profile instead\./.test(await p14.textContent('#emailOff .form-error')) && (await row('ben.okc@example.com'))['Daily Email'] === 'On');
  await c14.close();

  // (6) Iron View look unchanged, signed in: its navy hero, an "Iron View" pill, today's values.
  const c15 = await phone();
  const p15 = watch(await c15.newPage());
  await p15.goto(BASE + '/dev/as?email=demo%40koda.test&password=koda2027&to=' + encodeURIComponent('#/today'));
  await p15.waitForSelector('#checklistCard');
  const ivToday = await p15.evaluate(() => ({ gym: document.documentElement.dataset.gym, pill: document.querySelector('.topbar .gym-pill').textContent, hero: getComputedStyle(document.querySelector('.hero')).backgroundImage, yes: getComputedStyle(document.documentElement).getPropertyValue('--yes').trim(), bg: getComputedStyle(document.body).backgroundColor, theme: document.querySelector('meta[name="theme-color"]').content, title: document.title }));
  check('Iron View look unchanged, signed in: navy hero and checks, the page’s silver-grey, an "Iron View" pill',
    ivToday.gym === 'ironview' && ivToday.pill === 'Iron View' && /rgb\(36, 64, 95\) 0%, rgb\(19, 37, 57\) 46%, rgb\(11, 23, 38\) 100%/.test(ivToday.hero) && ivToday.yes === '#0c1a2b' && ivToday.bg === 'rgb(242, 244, 247)' && ivToday.theme === '#0c1a2b' && ivToday.title === 'Koda Resolutions 2027', JSON.stringify(ivToday));
  await p15.goto(BASE + '/#/faqs');
  await p15.waitForSelector('.faq-item');
  const tzFaq = await p15.evaluate(() => Array.from(document.querySelectorAll('.faq-item')).map((d) => d.textContent).find((t) => /missed a day/.test(t)) || '');
  await c15.close();
  const c15b = await phone();
  const p15b = watch(await c15b.newPage());
  await p15b.goto(BASE + '/dev/as?email=ada.okc%40example.com&password=koda2027&to=' + encodeURIComponent('#/faqs'));
  await p15b.waitForSelector('.faq-item');
  const okcFaq = await p15b.evaluate(() => Array.from(document.querySelectorAll('.faq-item')).map((d) => d.textContent).find((t) => /missed a day/.test(t)) || '');
  check('FAQ: the week locks at midnight in the gym’s time zone (Mountain at Iron View, Central at OKC)', /until Monday at midnight \(Mountain time\)/.test(tzFaq) && /until Monday at midnight \(Central time\)/.test(okcFaq), okcFaq.slice(0, 160));
  await c15b.close();

  // (7) Screenshots for comparing the gyms: Today for each (phone, light); OKC, Tulsa and Iron View also
  // in dark and on a desktop, with their All gyms standings.
  const shotOf = { ironview: 'demo@koda.test', okc: 'olive.okc@example.com', tulsa: 'tia.tulsa@example.com' };
  for (const g of ['native', 'norman', 'downtown']) {
    const r = await signUp(g, 'Shot', 'shot.' + g + '@example.com', '');
    await api({ action: 'save', token: r.token, date: '2027-01-18', answers: { video: 1, workout: 1, sleep: 1, 'nutrition:m1': 1, 'nutrition:m2': 1, 'nutrition:m3': 1, 'nutrition:snack': 1 }, patch: true });
    await api({ action: 'save', token: r.token, date: '2027-01-19', answers: { video: 1, workout: 1 }, patch: true });
    shotOf[g] = 'shot.' + g + '@example.com';
  }
  const asUrl = (email, hash) => BASE + '/dev/as?email=' + encodeURIComponent(email) + '&password=koda2027&to=' + encodeURIComponent(hash);
  const c16 = await phone();
  const p16 = watch(await c16.newPage());
  const pills = [];
  for (const g of GYM_IDS) {
    await p16.goto(asUrl(shotOf[g], '#/today'));
    await p16.waitForSelector('#checklistCard');
    await wait(700);
    const seen = await p16.evaluate(() => ({ gym: document.documentElement.dataset.gym, pill: document.querySelector('.topbar .gym-pill').textContent, cut: (() => { const n = document.querySelector('.topbar .brand .name'); return n.scrollWidth > n.clientWidth + 1; })(), overflow: document.documentElement.scrollWidth - screen.width }));
    pills.push(g + ':' + seen.gym + ':' + seen.pill + (seen.cut ? ':CUT' : '') + (seen.overflow > 0 ? ':OVERFLOW' : ''));
    await p16.screenshot({ path: path.join(OUT, `gym-${g}-today.png`), fullPage: true });
  }
  check('every gym’s Today is in its colors with its pill, and RESOLUTIONS fits beside it on a 390px phone', pills.join(',') === GYM_IDS.map((g) => g + ':' + g + ':' + CONTENT.gyms.find((x) => x.id === g).short).join(','), pills.join(','));
  await c16.close();
  for (const scheme of ['light', 'dark']) {
    const cd = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme });
    const pd = watch(await cd.newPage());
    const cp = scheme === 'dark' ? await phone('dark') : null;
    const pp = cp ? watch(await cp.newPage()) : null;
    for (const g of ['ironview', 'okc', 'tulsa']) {
      await pd.goto(asUrl(shotOf[g], '#/today'));
      await pd.waitForSelector('#checklistCard');
      await wait(700);
      await pd.screenshot({ path: path.join(OUT, `gym-${g}-desktop-${scheme}-today.png`), fullPage: true });
      await pd.goto(BASE + '/#/leaderboard');
      await pd.waitForSelector('.lb-you');
      await pd.click('[data-act="board-scope"][data-scope="all"]');
      await pd.waitForSelector('.lb-gyms .lb-row[data-gym-row]');
      await pd.screenshot({ path: path.join(OUT, `gym-${g}-desktop-${scheme}-allgyms.png`), fullPage: true });
      if (pp) {
        await pp.goto(asUrl(shotOf[g], '#/today'));
        await pp.waitForSelector('#checklistCard');
        await wait(700);
        await pp.screenshot({ path: path.join(OUT, `gym-${g}-phone-dark-today.png`), fullPage: true });
        await pp.goto(BASE + '/#/leaderboard');
        await pp.waitForSelector('.lb-you');
        await pp.click('[data-act="board-scope"][data-scope="all"]');
        await pp.waitForSelector('.lb-gyms .lb-row[data-gym-row]');
        await pp.screenshot({ path: path.join(OUT, `gym-${g}-phone-dark-allgyms.png`), fullPage: true });
      }
    }
    const sideBrand = await pd.evaluate(() => { const b = document.querySelector('.sidebar .brand').getBoundingClientRect(), s = document.querySelector('.sidebar').getBoundingClientRect(), p = document.querySelector('.sidebar .gym-pill').getBoundingClientRect(); return { inside: b.right <= s.right && p.right <= s.right, pill: document.querySelector('.sidebar .gym-pill').textContent }; });
    check('desktop (' + scheme + '): the sidebar shows the gym pill under RESOLUTIONS 2027, inside the sidebar', sideBrand.inside && sideBrand.pill === 'Tulsa', JSON.stringify(sideBrand));
    await cd.close();
    if (cp) await cp.close();
  }

  // ---------------------------------------------------------------- review fixes (11/23/2026)
  // (8a) Sign-up addresses follow the server's stricter rule (one typo like "x@gmail.com." could make
  // a gym's whole morning email fail), and a workout-only checklist at a gym with no coaches goes from
  // Habits to Review (it used to send people back to Your gym, round and round).
  const c17 = await phone();
  const p17 = watch(await c17.newPage());
  await p17.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=native#/'));
  await p17.waitForSelector('[data-type="member"]');
  await p17.click('[data-type="member"]');
  await gymStep(p17, 'native');
  await p17.waitForSelector('[data-field="first"]');
  await p17.fill('[data-field="first"]', 'Nia');
  await p17.fill('[data-field="last"]', 'Native');
  await p17.fill('[data-field="password"]', 'koda2027');
  await p17.click('[data-shirt="tee"]');
  await p17.click('[data-size="M"]');
  const refused = [];
  for (const bad of ['nia@gmail.com.', 'nia@gmail.com,', 'ni..a@gmail.com', 'nia@gmail.com>', 'nïa@gmail.com', 'nia@gmail.c0m', '.nia@gmail.com']) {
    await p17.fill('[data-field="email"]', bad);
    await p17.click('[data-act="next"]');
    await wait(150);
    // (Taken: the page moved on to the goal step, so back to About for the next one.)
    if (!/#\/join\/about$/.test(p17.url())) { await p17.click('[data-act="back"]'); await p17.waitForSelector('[data-field="email"]'); continue; }
    if (/Enter a valid email\./.test(await p17.textContent('.flow-body'))) refused.push(bad);
  }
  check('sign-up refuses the addresses the server would (a dot at the end or start, a comma, two dots, >, an accent, .c0m)', refused.length === 7, refused.join(' '));
  await p17.fill('[data-field="email"]', 'Nia.Native@Example.com');
  await p17.click('[data-act="next"]');
  await p17.waitForSelector('[data-goal="health"]');
  await p17.click('[data-goal="health"]');
  await p17.click('[data-act="next"]');
  await p17.waitForSelector('[data-act="track"]');
  for (const id of ['nutrition', 'sleep', 'protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p17.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await p17.click('[data-act="next"]');
  await p17.waitForSelector('.review-sec');
  const niaReview = await p17.evaluate(() => ({ hash: location.hash, h1: document.querySelector('.flow-body h1').textContent, count: document.querySelector('.flow-count').textContent }));
  check('a workout-only checklist at a gym with no coaches goes from Habits straight to Review (not back to Your gym)', niaReview.hash === '#/join/review' && niaReview.h1 === 'Look good?' && niaReview.count === '5 of 5', JSON.stringify(niaReview));
  await p17.screenshot({ path: path.join(OUT, 'fix-native-review.png'), fullPage: true });
  await p17.click('[data-act="next"]');
  await p17.waitForSelector('#sheet', { timeout: 15000 });
  await p17.click('[data-act="close-sheet"]');
  const nia = await row('nia.native@example.com');
  check('…and "Create my account" makes it: a Native member', nia.Gym === 'Native' && nia.Type === 'Member', JSON.stringify({ gym: nia.Gym, type: nia.Type }));
  // Sign-in still takes an older-style address (the server finds accounts with the looser rule).
  await p17.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/signin'));
  await p17.waitForSelector('form[data-form="signin"]');
  await p17.fill('input[name="email"]', 'old.typo@gmail.com.');
  await p17.fill('input[name="password"]', 'koda2027');
  await p17.click('form[data-form="signin"] button[type="submit"]');
  await p17.waitForSelector('.form-error');
  const signinErr = await p17.textContent('.form-error');
  check('sign-in still sends an older-style address on to the server (it answers "couldn’t find an account", not the app’s "Enter your email")', /couldn’t find an account/.test(signinErr), signinErr);
  // (8a1) A member's link where nobody is signed in (11/24 review): the 3 AM email's "Log yesterday's
  // points" opens in the mail app's browser, signed out. Sign in comes first, then that day (it showed
  // the landing page, then Today). Signing out still goes to the landing page, and from there to Today.
  const cdl = await phone();
  const pdl = watch(await cdl.newPage());
  await pdl.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/day/2027-01-19'));
  await pdl.waitForSelector('form[data-form="signin"]');
  const dlBefore = await pdl.evaluate(() => ({ hash: location.hash, landing: !!document.querySelector('[data-type="member"]') }));
  await pdl.fill('input[name="email"]', 'nia.native@example.com');
  await pdl.fill('input[name="password"]', 'koda2027');
  await pdl.click('form[data-form="signin"] button[type="submit"]');
  await pdl.waitForSelector('#checklistCard', { timeout: 15000 });
  const dlAfter = await pdl.evaluate(() => ({ hash: location.hash, date: document.querySelector('#checklistCard').getAttribute('data-date') }));
  check('an email’s day link opened signed out shows Sign in (not the landing page), then that day', dlBefore.hash === '#/day/2027-01-19' && !dlBefore.landing && dlAfter.hash === '#/day/2027-01-19' && dlAfter.date === '2027-01-19', JSON.stringify({ dlBefore, dlAfter }));
  await pdl.evaluate(() => { location.hash = '#/profile'; });
  await pdl.waitForSelector('button[data-act="signout"]');
  await pdl.click('button[data-act="signout"]');
  await pdl.waitForSelector('[data-type="member"]');
  const dlOut = await pdl.evaluate(() => location.hash);
  await pdl.evaluate(() => { location.hash = '#/signin'; });
  await pdl.waitForSelector('form[data-form="signin"]');
  await pdl.fill('input[name="email"]', 'nia.native@example.com');
  await pdl.fill('input[name="password"]', 'koda2027');
  await pdl.click('form[data-form="signin"] button[type="submit"]');
  await pdl.waitForSelector('#checklistCard', { timeout: 15000 });
  const dlAgain = await pdl.evaluate(() => location.hash);
  check('…signing out from there goes to the landing page, and signing in again goes to Today', (dlOut === '#/' || dlOut === '') && dlAgain === '#/today', JSON.stringify({ dlOut, dlAgain }));
  await cdl.close();
  // …and the app's settings arriving while someone types there don't wipe the form (11/24 review:
  // the late config answer repainted it empty; on the live backend it takes a second or two).
  const cdl2 = await phone();
  const pdl2 = watch(await cdl2.newPage());
  await pdl2.route('**/api', async (rt) => {
    let action = '';
    try { action = JSON.parse(rt.request().postData() || '{}').action; } catch (e) { /* not JSON */ }
    if (action === 'config') await wait(1500);
    try { await rt.continue(); } catch (e) { /* page closed */ }
  });
  await pdl2.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/day/2027-01-19'));
  await pdl2.waitForSelector('form[data-form="signin"]');
  await pdl2.fill('input[name="email"]', 'nia.native@example.com');
  await pdl2.fill('input[name="password"]', 'koda2027');
  await wait(2500); // the config answer lands meanwhile
  const kept = await pdl2.evaluate(() => ({ email: document.querySelector('input[name="email"]').value, pw: document.querySelector('input[name="password"]').value.length }));
  await pdl2.click('form[data-form="signin"] button[type="submit"]');
  await pdl2.waitForSelector('#checklistCard', { timeout: 15000 });
  check('…and what was typed there stays when the app’s settings arrive late (they used to repaint it empty)', kept.email === 'nia.native@example.com' && kept.pw === 8 && pdl2.url().endsWith('#/day/2027-01-19'), JSON.stringify(Object.assign({ url: pdl2.url() }, kept)));
  await cdl2.close();
  // (8a2) An older-style address that is signed up (11/24 review): the About step says only "Sign in
  // instead", even when the answer that it's taken comes after Continue or Enter (the server takes
  // 0.7 s here), and the page stops asking (it asked again and again while the cursor stayed there).
  await signUp('ironview', 'Olga', 'old.typo@gmail.com', '');
  for (const tab of ['Participants', 'Accounts']) await get('/dev/cell?tab=' + tab + '&email=' + encodeURIComponent('old.typo@gmail.com') + '&col=Email&value=' + encodeURIComponent('old.typo@gmail.com.'));
  await get('/dev/slow?ms=700');
  const oldSeen = [];
  for (const how of ['tap', 'enter']) {
    const cx = await phone();
    const px = watch(await cx.newPage());
    const asks = [];
    px.on('request', (req) => { if (req.url().endsWith('/api') && req.method() === 'POST') { try { asks.push(JSON.parse(req.postData()).action); } catch (e) { /* not JSON */ } } });
    await px.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
    await px.waitForSelector('[data-type="member"]', { timeout: 20000 });
    await px.click('[data-type="member"]');
    await gymStep(px, 'ironview');
    await px.waitForSelector('[data-field="first"]', { timeout: 20000 });
    await px.fill('[data-field="first"]', 'Olga');
    await px.fill('[data-field="last"]', 'Typo');
    await px.fill('[data-field="password"]', 'koda2027');
    await px.click('[data-shirt="tee"]');
    await px.click('[data-size="M"]');
    await px.fill('[data-field="email"]', 'old.typo@gmail.com.');
    asks.length = 0;
    if (how === 'tap') await px.tap('[data-act="next"]');
    else await px.press('[data-field="email"]', 'Enter');
    await wait(5000);
    const seen = await px.evaluate(() => {
      const el = document.querySelector('[data-field="email"]');
      return { hash: location.hash, errors: Array.from(el.closest('label').querySelectorAll('.error')).map((e) => e.textContent.trim()).filter(Boolean), invalid: el.classList.contains('is-invalid') };
    });
    oldSeen.push({ how, seen, asks: asks.filter((a) => a === 'emailStatus').length });
    if (how === 'tap') await px.screenshot({ path: path.join(OUT, 'fix-old-address-signed-up.png') });
    await cx.close();
  }
  await get('/dev/slow?ms=0');
  check('an older-style address that is already signed up: only “This email is already signed up. Sign in instead” (no “Enter a valid email.” too), tapped or Enter, and the page stops asking (3 at most)',
    oldSeen.every((x) => x.seen.hash === '#/join/about' && x.seen.errors.length === 1 && x.seen.errors[0] === 'This email is already signed up. Sign in instead' && x.seen.invalid && x.asks >= 1 && x.asks <= 3), JSON.stringify(oldSeen));

  // (8b) A sign-up saved on a phone before the gym step: the link's gym is picked already, and one
  // saved on Review comes back to Review after choosing how to pay (it walked every step again).
  const oldDraft = { memberType: 'member', first: 'Old', last: 'Draft', email: 'old.draft@example.com', shirt: 'tee', size: 'M', goal: 'health', track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, plan: 'recommended', coaches: [] };
  await p17.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p17.waitForSelector('[data-type="member"]');
  await p17.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), oldDraft);
  await p17.goto(BASE + '/?gym=okc&restored=2#/join/track');
  await p17.waitForSelector('.gym-tile');
  await wait(200);
  const oldPicked = await p17.evaluate(() => ({ hash: location.hash, picked: Array.from(document.querySelectorAll('.gym-tile[aria-checked="true"]')).map((e) => e.dataset.id).join(','), gym: document.documentElement.dataset.gym }));
  if (!oldPicked.picked) await pickGym(p17, 'okc'); // (not picked: the check below fails, and the walk goes on)
  await p17.click('[data-act="next"]');
  await p17.waitForSelector('[data-act="track"]');
  check('an old saved sign-up opened from ?gym=okc asks for the gym with OKC picked already, then goes back to its step', oldPicked.hash === '#/join/gym' && oldPicked.picked === 'okc' && oldPicked.gym === 'okc' && /#\/join\/track$/.test(p17.url()), JSON.stringify(oldPicked) + ' ' + p17.url());
  // A card is offered at every gym now (Kevin, 11/23/2026: "put a placeholder for the card link,
  // we'll add one later"), so one saved with a card goes from Your gym straight back to Review.
  await p17.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p17.waitForSelector('[data-type="member"]');
  await p17.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, oldDraft, { memberType: 'remote', payment: 'card', email: 'old.card@example.com' }));
  await p17.goto(BASE + '/?restored=3#/join/review');
  await p17.waitForSelector('.gym-tile');
  await gymStep(p17, 'ironview');
  await p17.waitForSelector('.review-sec');
  const cardBack = await p17.evaluate(() => ({ hash: location.hash, text: document.querySelector('.review-sec').textContent }));
  check('an old saved remote sign-up with a card: Your gym, then straight back to Review, which says “$99 by credit card · we’ll email you a secure link” (no checkout link yet)',
    cardBack.hash === '#/join/review' && /Joining asRemote participant\$99 by credit card · we’ll email you a secure linkEdit/.test(cardBack.text), JSON.stringify(cardBack).slice(0, 300));
  // One saved with Venmo, at a gym without it (Tulsa): how to pay first (just the card there), then Review.
  await p17.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p17.waitForSelector('[data-type="member"]');
  await p17.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, oldDraft, { memberType: 'remote', payment: 'venmo', email: 'old.remote@example.com' }));
  await p17.goto(BASE + '/?restored=4#/join/review');
  await p17.waitForSelector('.gym-tile');
  await gymStep(p17, 'tulsa');
  await p17.waitForSelector('[data-act="pay"]');
  const detour = await p17.evaluate(() => ({ hash: location.hash, next: document.querySelector('[data-act="next"]').textContent, methods: Array.from(document.querySelectorAll('[data-act="pay"]')).map((e) => e.dataset.method).join(',') }));
  await p17.click('[data-method="card"]');
  await p17.click('[data-act="next"]');
  await p17.waitForSelector('.review-sec, [data-field="first"]');
  check('an old saved remote sign-up with Venmo, at a gym without it (Tulsa): Your gym, then how to pay (just the card), then straight back to Review', detour.hash === '#/join/payment' && detour.methods === 'card' && /Back to review/.test(detour.next) && /#\/join\/review$/.test(p17.url()), JSON.stringify(detour) + ' ' + p17.url());
  // …and "Create my account" (the password typed again): the welcome sheet and email say the card's
  // secure link comes by email, with no card button.
  await p17.waitForSelector('[data-field="password"]');
  await p17.fill('[data-field="password"]', 'koda2027');
  await p17.click('[data-act="next"]');
  await p17.waitForSelector('#sheet', { timeout: 15000 });
  const cardSheet = await p17.evaluate(() => ({ text: document.querySelector('#sheet').textContent, buttons: document.querySelectorAll('#sheet .callout a, #sheet .callout button').length }));
  await wait(600); // (the sheet slides up)
  await p17.screenshot({ path: path.join(OUT, 'fix-card-later-welcome.png') });
  const oldRemote = await row('old.remote@example.com');
  check('…signed up at Tulsa with a card: the welcome sheet says “send your $99 by card — we’ll email you a secure link”, with no card button; Payment = Credit Card',
    /One more step: send your \$99 by card — we’ll email you a secure link\./.test(cardSheet.text) && cardSheet.buttons === 0 && oldRemote.Payment === 'Credit Card' && oldRemote.Gym === 'Tulsa',
    JSON.stringify(cardSheet).slice(0, 300) + ' ' + JSON.stringify({ pay: oldRemote.Payment, gym: oldRemote.Gym }));
  const cardWelcome = (await get('/dev/emails')).filter((m) => m.to === 'old.remote@example.com').pop() || {};
  check('…and the welcome email: “pay by card. We’ll email you a secure link within a day”, no card button',
    /Your \$99 remote spot:<\/b> pay by card\. We’ll email you a secure link within a day\. We’ll mark you paid in the app\./.test(cardWelcome.htmlBody || '') && !/by card<\/a>/.test(cardWelcome.htmlBody || ''), String(cardWelcome.htmlBody || 'no welcome email').slice(0, 300));
  await c17.close();

  // (8c) Before Day 1: the Profile's gym picker, a gym change, and the Daily email switch.
  await get('/dev/time?set=' + encodeURIComponent('2026-12-20T10:00:00-07:00'));
  const remy = await api({ action: 'register', gym: 'ironview', memberType: 'remote', payment: 'venmo', first: 'Remy', last: 'Remote', email: 'remy.remote@example.com', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  const c18 = await phone();
  const p18 = watch(await c18.newPage());
  await p18.goto(asUrl('remy.remote@example.com', '#/edit/gym'));
  await p18.waitForSelector('.gym-tile');
  const remyNote = await p18.textContent('.flow-body');
  await p18.screenshot({ path: path.join(OUT, 'fix-gym-picker-paid-note.png'), fullPage: true });
  await p18.goto(asUrl('mo.okc@example.com', '#/edit/gym'));
  await p18.waitForSelector('.gym-tile');
  const moNote = await p18.textContent('.flow-body');
  check('Profile › Gym for a remote participant not marked paid yet: "Already paid? You’re all set" (a member isn’t told)', remy.ok && /Already paid\? You’re all set: we’ll move your payment over\./.test(remyNote) && !/Already paid/.test(moNote), remy.error || remyNote.slice(0, 160));
  // A gym change clears the team and coach Kevin gave for the old gym, and nothing on the page keeps them.
  await signUp('tulsa', 'Tess', 'tess.tulsa@example.com', 'Thunder');
  await get('/dev/cell?email=' + encodeURIComponent('tess.tulsa@example.com') + '&col=Coach&value=Sam');
  await p18.goto(asUrl('tess.tulsa@example.com', '#/leaderboard'));
  await p18.waitForSelector('.lb-board .lb-row, .lb-board .lb-empty'); // (Tulsa's standings are loaded on this page)
  const tessBefore = await p18.textContent('.lb-you');
  await p18.click('.tabbar a[href="#/profile"]');
  await p18.waitForSelector('#gymRow');
  const tessBadges = await p18.textContent('#main .card-pad');
  await p18.click('#gymRow');
  await pickGym(p18, 'okc');
  await p18.click('[data-act="save-edit"]');
  await p18.waitForFunction(() => location.hash === '#/profile' && document.documentElement.dataset.gym === 'okc');
  const tessMoved = await p18.evaluate(() => ({ toast: (document.querySelector('#toastWrap') || {}).textContent || '', card: document.querySelector('#main .card-pad').textContent }));
  await p18.screenshot({ path: path.join(OUT, 'fix-gym-change-cleared.png'), fullPage: true });
  await p18.click('.tabbar a[href="#/leaderboard"]');
  await p18.waitForSelector('.lb-you-gym');
  await wait(300);
  const tessAfter = await p18.textContent('.lb-you');
  const tess = await row('tess.tulsa@example.com');
  check('a gym change before Day 1 clears the old gym’s team and coach: the toast says so, the Profile and Leaderboard show none (the old board isn’t kept), the sheet is blank',
    /Team Thunder/.test(tessBefore) && /Koda Tulsa/.test(tessBefore) && /Team Thunder/.test(tessBadges) && /Coach Sam/.test(tessBadges) &&
    /Your team and coach were Tulsa’s, so they’re cleared: you’ll get OKC’s before Day 1\./.test(tessMoved.toast) && !/Thunder|Sam/.test(tessMoved.card) &&
    /Koda OKC/.test(tessAfter) && !/Thunder|Tulsa/.test(tessAfter) && tess.Gym === 'OKC' && tess.Team === '' && tess.Coach === '',
    JSON.stringify({ before: tessBefore, moved: tessMoved, after: tessAfter, row: { gym: tess.Gym, team: tess.Team, coach: tess.Coach } }));
  // Only a team, or only a coach (11/24 review): "a team at OKC", "a coach at Iron View" (it said "a OKC team").
  const moveToast = async (email, gym) => {
    await p18.goto(asUrl(email, '#/edit/gym'));
    await p18.waitForSelector('.gym-tile');
    await pickGym(p18, gym);
    await p18.click('[data-act="save-edit"]');
    await p18.waitForFunction((g) => location.hash === '#/profile' && document.documentElement.dataset.gym === g, gym);
    return p18.evaluate(() => (document.querySelector('#toastWrap') || {}).textContent || '');
  };
  await signUp('tulsa', 'Tad', 'tad.tulsa@example.com', 'Thunder');
  await signUp('tulsa', 'Cody', 'cody.tulsa@example.com', '');
  await get('/dev/cell?email=' + encodeURIComponent('cody.tulsa@example.com') + '&col=Coach&value=Sam');
  const teamOnly = await moveToast('tad.tulsa@example.com', 'okc');
  const coachOnly = await moveToast('cody.tulsa@example.com', 'ironview');
  check('a gym change that clears only the team, or only the coach, says “a team at OKC” and “a coach at Iron View”',
    /Your team was Tulsa’s, so it’s cleared: you’ll get a team at OKC before Day 1\./.test(teamOnly) && /Your coach was Tulsa’s, so that’s cleared: you’ll get a coach at Iron View before Day 1\./.test(coachOnly) &&
    !/\ba OKC|\ba Iron View/.test(teamOnly + coachOnly), JSON.stringify([teamOnly, coachOnly]));
  // The Daily email switch keeps keyboard focus while it saves; turned back on before Day 1 it says when they start.
  await p18.click('.tabbar a[href="#/profile"]');
  await p18.waitForSelector('[data-act="daily-email"]');
  await p18.focus('[data-act="daily-email"]');
  await p18.keyboard.press('Space');
  const busyFocus = await p18.evaluate(() => (document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act : '') || '');
  await p18.waitForFunction(() => { const s = document.querySelector('[data-act="daily-email"]'); return s && s.getAttribute('aria-checked') === 'false' && s.getAttribute('aria-disabled') !== 'true' && !s.disabled; });
  const savedFocus = await p18.evaluate(() => (document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act : '') || '');
  await p18.focus('[data-act="daily-email"]'); // (so a switch that lost focus still turns back on, and the check below says so)
  await p18.keyboard.press('Space');
  await p18.waitForFunction(() => { const s = document.querySelector('[data-act="daily-email"]'); return s && s.getAttribute('aria-checked') === 'true' && s.getAttribute('aria-disabled') !== 'true' && !s.disabled; });
  const onAgain = await p18.evaluate(() => ({ toast: (document.querySelector('#toastWrap') || {}).textContent || '', focus: (document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act : '') || '' }));
  check('Profile › Daily email by keyboard: focus stays on the switch while it saves and after', busyFocus === 'daily-email' && savedFocus === 'daily-email' && onAgain.focus === 'daily-email', JSON.stringify([busyFocus, savedFocus, onAgain.focus]));
  check('…and turned back on before Day 1 it says they start on Day 1 (not "tomorrow morning")', /Daily emails on\. They start on Day 1, Monday, January 11\./.test(onAgain.toast) && (await row('tess.tulsa@example.com'))['Daily Email'] === 'On', onAgain.toast);

  // (8c2) A card at every gym (Kevin, 11/23/2026: "put a placeholder for the card link, we'll add one
  // later"), still before Day 1. Payment pending on Today and the Profile: at Tulsa (no Card URL) they
  // watch their email for the secure link, with no card button; at Native, once it has a Card URL,
  // the "Pay $99 by card" button (the payment step says it comes with the account, 1.11.0; the
  // welcome email has it).
  const payView = async (email) => {
    await p18.goto(asUrl(email, '#/today'));
    await p18.waitForSelector('.callout-warn');
    const today = await p18.evaluate(() => {
      const c = document.querySelector('.callout-warn');
      return { text: c.textContent, links: Array.from(c.querySelectorAll('a, button')).map((a) => (a.getAttribute('href') || '') + ' ' + a.textContent.trim()) };
    });
    await p18.click('.tabbar a[href="#/profile"]');
    await p18.waitForSelector('#gymRow');
    const profile = await p18.evaluate(() => {
      const s = Array.from(document.querySelectorAll('#main section.card')).find((x) => (x.querySelector('h3') || {}).textContent === 'Payment');
      return s ? { text: s.querySelector('.card-body p').textContent, links: Array.from(s.querySelectorAll('a, button')).map((a) => (a.getAttribute('href') || '') + ' ' + a.textContent.trim()) } : null;
    });
    return { today, profile };
  };
  const tara = await api({ action: 'register', gym: 'tulsa', memberType: 'remote', payment: 'card', first: 'Tara', last: 'Card', email: 'tara.tulsa@example.com', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  const taraPay = await payView('tara.tulsa@example.com');
  await p18.screenshot({ path: path.join(OUT, 'fix-card-later-profile.png'), fullPage: true });
  check('a card at a gym with no checkout link yet (Tulsa): Today and the Profile say “Send $99 by card — watch your email for a secure link”, with no card button',
    tara.ok && /Payment pending\. Send \$99 by card — watch your email for a secure link\. We’ll mark it here when it comes in\./.test(taraPay.today.text) && taraPay.today.links.length === 0 &&
    !!taraPay.profile && taraPay.profile.text === 'Send $99 by card — watch your email for a secure link. We’ll mark it here when it comes in.' && taraPay.profile.links.length === 0,
    JSON.stringify({ err: tara.error, taraPay }).slice(0, 500));
  // A Payment the app can't show (here the "Email them how to pay" of the first six-gym build) still says we'll email them how.
  await get('/dev/cell?email=' + encodeURIComponent('tara.tulsa@example.com') + '&col=Payment&value=' + encodeURIComponent('Email them how to pay'));
  const laterPay = await payView('tara.tulsa@example.com');
  check('…and a row whose Payment is “Email them how to pay” still says “We’ll email you how to pay the $99”, with no button',
    /Payment pending\. We’ll email you how to pay the \$99\. We’ll mark it here when it comes in\./.test(laterPay.today.text) && laterPay.today.links.length === 0 && !!laterPay.profile && /^We’ll email you how to pay the \$99\./.test(laterPay.profile.text) && laterPay.profile.links.length === 0,
    JSON.stringify(laterPay).slice(0, 400));
  await gymCell('native', 'Card URL', 'https://pay.example.com/native');
  await p18.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=native#/'));
  await p18.waitForSelector('[data-type="remote"]');
  await p18.click('[data-type="remote"]');
  await gymStep(p18, 'native');
  await p18.waitForSelector('[data-method="card"]');
  const nativeSub = await p18.textContent('[data-method="card"] .o-sub');
  await p18.click('[data-method="card"]');
  const nativeDetail = await p18.evaluate(() => ({ text: document.querySelector('.pay-detail').textContent, links: document.querySelectorAll('.pay-detail a').length, outside: document.querySelectorAll('.flow-body a[target="_blank"]').length, later: !!document.querySelector('.card-later') }));
  const nate = await api({ action: 'register', gym: 'native', memberType: 'remote', payment: 'card', first: 'Nate', last: 'Card', email: 'nate.native@example.com', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  const nateMail = (await get('/dev/emails')).filter((m) => m.to === 'nate.native@example.com').pop() || {};
  const natePay = await payView('nate.native@example.com');
  await gymCell('native', 'Card URL', '');
  const nateButton = 'https://pay.example.com/native Pay $99 by card';
  check('with a Card URL (Native) the card is that checkout: “Secure online checkout”, the button once the account is made (no link out of the sign-up), then “Pay $99 by card” in the welcome email, on Today and the Profile',
    nativeSub === 'Secure online checkout' && nativeDetail.text === 'Pay $99 by cardYou’ll get the button to our secure checkout as soon as you create your account.' && nativeDetail.links === 0 && nativeDetail.outside === 0 && !nativeDetail.later &&
    nate.ok && /pay by card\.<br><a href="https:\/\/pay\.example\.com\/native"[^>]*>Pay \$99 by card<\/a><br>Already paid\? You’re all set: we’ll mark it in the app\./.test(nateMail.htmlBody || '') && !/secure link/.test(nateMail.htmlBody || '') &&
    /Payment pending\. Pay \$99 by card\. Already paid\? You’re all set: we’ll mark it here once we see it\./.test(natePay.today.text) && natePay.today.links.join('|') === nateButton &&
    !!natePay.profile && natePay.profile.text === 'Pay $99 by card. Already paid? You’re all set: we’ll mark it here once we see it.' && natePay.profile.links.join('|') === nateButton,
    JSON.stringify({ nativeSub, nativeDetail, err: nate.error, natePay }).slice(0, 600));

  // (8d) Day 1 by each gym's own clock: 11:30 PM in Denver on Jan 10 is 12:30 AM on Day 1 in Oklahoma.
  await get('/dev/time?set=' + encodeURIComponent('2027-01-10T23:30:00-07:00'));
  await p18.goto(asUrl('olive.okc@example.com', '#/profile'));
  await p18.waitForSelector('#gymRow');
  const okcLock = await p18.evaluate(() => ({ tag: document.querySelector('#gymRow').tagName, text: document.querySelector('#gymRow').textContent }));
  await p18.goto(asUrl('demo@koda.test', '#/profile'));
  await p18.waitForSelector('#gymRow');
  const ivLock = await p18.evaluate(() => ({ tag: document.querySelector('#gymRow').tagName, text: document.querySelector('#gymRow').textContent }));
  check('the gym is set from Day 1 on the gym’s own date: at 11:30 PM Mountain on Jan 10, OKC’s Profile says ask Kevin, Iron View’s can still change', okcLock.tag === 'DIV' && /Ask Kevin to change it/.test(okcLock.text) && ivLock.tag === 'A' && /you can change it until Day 1/.test(ivLock.text), JSON.stringify([okcLock, ivLock]));
  // …but not into OKC, whose Day 1 has started (11/24 review: they couldn't have moved back).
  await p18.click('#gymRow');
  await pickGym(p18, 'okc');
  await p18.click('[data-act="save-edit"]');
  await p18.waitForSelector('.form-error');
  const intoOkc = await p18.textContent('.form-error');
  check('…though moving Iron View’s into OKC then is refused: “Day 1 has already started at Koda OKC”', /^Day 1 has already started at Koda OKC, so you can’t move there now\. Ask Kevin\.$/.test(intoOkc) && (await row('demo@koda.test')).Gym === 'Iron View', intoOkc);
  // (8d2) The phone's own date counts too (11/24 review): at 10:30 PM in Denver a New York phone is on
  // Jan 11, Day 1 (the server takes its date, and it can log Day 1), so its gym is set; a Mountain
  // phone at that moment can still change it.
  await get('/dev/time?set=' + encodeURIComponent('2027-01-10T22:30:00-07:00'));
  const ivan = await signUp('ironview', 'Ivan', 'ivan.east@example.com', '');
  const cny = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/New_York' });
  const pny = watch(await cny.newPage());
  await pny.clock.setFixedTime(new Date('2027-01-10T22:30:00-07:00'));
  await pny.goto(asUrl('ivan.east@example.com', '#/profile'));
  await pny.waitForSelector('#gymRow');
  const nyRow = await pny.evaluate(() => ({ tag: document.querySelector('#gymRow').tagName, text: document.querySelector('#gymRow').textContent }));
  await pny.screenshot({ path: path.join(OUT, 'fix-new-york-phone-day1-gym.png'), fullPage: true });
  await cny.close();
  await p18.goto(asUrl('ivan.east@example.com', '#/profile'));
  await p18.waitForSelector('#gymRow');
  const mtRow = await p18.evaluate(() => document.querySelector('#gymRow').tagName);
  const nyMove = await api({ action: 'setup', token: ivan.token, gym: 'okc', today: '2027-01-11' });
  check('a New York phone at 10:30 PM Mountain on Jan 10 is on Day 1: its Profile has the gym set (“Ask Kevin”) and the server refuses its move; a Mountain phone can still change it',
    ivan.ok && nyRow.tag === 'DIV' && /Ask Kevin to change it/.test(nyRow.text) && nyMove.code === 'locked_gym' && mtRow === 'A' && (await row('ivan.east@example.com')).Gym === 'Iron View', JSON.stringify({ nyRow, mtRow, nyMove: nyMove.code || nyMove.ok }));
  await get('/dev/time?set=' + encodeURIComponent('2027-01-20T19:30:00-07:00'));

  // (8e) "Stop the daily emails" tells a screen reader it worked (focus on "Done." and a toast), and
  // someone else's link on a phone signed in as another person doesn't offer that person's Profile.
  const off3 = await get('/dev/email-off?email=' + encodeURIComponent('cal.okc@example.com'));
  await p18.goto(BASE + '/dev/blank?to=' + encodeURIComponent(off3.path.slice(1)));
  await p18.waitForSelector('[data-act="email-off"]');
  await p18.focus('[data-act="email-off"]');
  await p18.keyboard.press('Enter');
  await p18.waitForFunction(() => /Done\./.test(document.querySelector('#emailOff').textContent));
  const offA11y = await p18.evaluate(() => { const w = document.querySelector('#toastWrap'); const a = document.activeElement; return { focus: a ? a.tagName + ':' + a.textContent : '', toast: w ? w.textContent : '', live: w ? w.getAttribute('aria-live') : '' }; });
  check('email-off by keyboard: focus lands on "Done." and the polite toast says the daily emails are off', offA11y.focus === 'H1:Done.' && /Done\. The daily emails are off\./.test(offA11y.toast) && offA11y.live === 'polite' && (await row('cal.okc@example.com'))['Daily Email'] === 'Off', JSON.stringify(offA11y));
  const off4 = await get('/dev/email-off?email=' + encodeURIComponent('ben.okc@example.com'));
  await p18.goto(asUrl('demo@koda.test', off4.path.slice(1)));
  await p18.waitForSelector('[data-act="email-off"]');
  await p18.waitForFunction(() => !!localStorage.getItem('res27.me'));
  await p18.click('[data-act="email-off"]');
  await p18.waitForFunction(() => /Done\./.test(document.querySelector('#emailOff').textContent));
  const otherDone = await p18.evaluate(() => ({ text: document.querySelector('#emailOff').textContent, profile: !!document.querySelector('#emailOff a[href="#/profile"]') }));
  await p18.screenshot({ path: path.join(OUT, 'fix-email-off-someone-else.png') });
  check('someone else’s link, signed in as another person: "Done. Those daily emails are off." and no "Open my Profile"',
    /Done\.\s*Those daily emails are off\./.test(otherDone.text) && !otherDone.profile && (await row('ben.okc@example.com'))['Daily Email'] === 'Off' && (await row('demo@koda.test'))['Daily Email'] !== 'Off', JSON.stringify(otherDone));
  await c18.close();

  // (8f) Phones: a chosen No keeps its ✕ at every width, Norman's chosen Yes is its near-black (its
  // crimson looked like the red No), and the Today ring takes each gym's own color.
  const c19 = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p19 = watch(await c19.newPage());
  await p19.goto(asUrl('shot.norman@example.com', '#/today'));
  await p19.waitForSelector('#checklistCard');
  await p19.click('#checklistCard [data-act="answer"][data-key="video"][data-val="1"]');
  await p19.click('#checklistCard [data-act="answer"][data-key="workout"][data-val="0"]');
  await wait(400);
  const ynLook = await p19.evaluate(() => {
    const yes = document.querySelector('#checklistCard .yn-btn.yes.is-on'), no = document.querySelector('#checklistCard .yn-btn.no.is-on');
    const x = getComputedStyle(no, '::before'), stop = document.querySelector('#ringGrad stop[offset="1"]');
    return { yes: getComputedStyle(yes).backgroundColor, no: getComputedStyle(no).backgroundColor, x: x.display + ' ' + x.width, ring: stop ? getComputedStyle(stop).stopColor : '', overflow: Math.max(document.documentElement.scrollWidth, innerWidth) - 360 };
  });
  await p19.screenshot({ path: path.join(OUT, 'fix-norman-360-today.png'), fullPage: true });
  await p19.goto(asUrl('demo@koda.test', '#/today'));
  await p19.waitForSelector('#dayHero');
  const ivRing = await p19.evaluate(() => getComputedStyle(document.querySelector('#ringGrad stop[offset="1"]')).stopColor);
  check('Norman at 360px: a chosen Yes is near-black, a chosen No red with its ✕; the ring is Norman’s pink-red (Iron View’s stays silver)',
    ynLook.yes === 'rgb(18, 12, 12)' && ynLook.no === 'rgb(180, 35, 24)' && !/^none/.test(ynLook.x) && ynLook.ring === 'rgb(240, 163, 161)' && ivRing === 'rgb(185, 194, 204)' && ynLook.overflow <= 0, JSON.stringify(ynLook) + ' iv ' + ivRing);
  await c19.close();

  // (8g) The narrowest phones (320-360px): RESOLUTIONS stays whole next to every gym's pill, the sign-in,
  // reset and email-off cards fit, and "Koda Downtown" breaks between its words in the gym list.
  const tight = [];
  const offDt = await get('/dev/email-off?email=' + encodeURIComponent('shot.downtown@example.com'));
  for (const w of [320, 345, 360]) {
    const cn = await browser.newContext({ viewport: { width: w, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const pn = watch(await cn.newPage());
    for (const g of GYM_IDS) {
      await pn.goto(asUrl(shotOf[g], '#/today'));
      await pn.waitForSelector('#checklistCard');
      await pn.evaluate(() => document.fonts.ready);
      const t = await pn.evaluate((W) => { const n = document.querySelector('.topbar .brand .name'); return { cut: n.scrollWidth > n.clientWidth + 1, over: Math.max(document.documentElement.scrollWidth, innerWidth) - W }; }, w);
      if (t.cut || t.over > 0) tight.push(w + ' ' + g + ' top bar' + (t.cut ? ' cut' : '') + (t.over > 0 ? ' +' + t.over + 'px' : ''));
      if (w === 320 && (g === 'downtown' || g === 'ironview')) await pn.screenshot({ path: path.join(OUT, `fix-320-${g}-today.png`) });
    }
    if (w === 320) {
      for (const g of ['downtown', 'ironview', 'norman']) {
        for (const to of ['?gym=' + g + '#/signin', '?gym=' + g + '#/forgot', g === 'downtown' ? offDt.path.slice(1) : '']) {
          if (!to) continue;
          await pn.goto(BASE + '/dev/blank?to=' + encodeURIComponent(to));
          await pn.waitForSelector('.auth-card');
          await pn.evaluate(() => document.fonts.ready);
          const a = await pn.evaluate((W) => ({ over: Math.max(document.documentElement.scrollWidth, innerWidth) - W, right: Math.round(document.querySelector('.auth-card').getBoundingClientRect().right) }), w);
          if (a.over > 0 || a.right > w - 16) tight.push(w + ' ' + to + ' card +' + a.over + 'px');
          if (g === 'downtown' && /signin/.test(to)) await pn.screenshot({ path: path.join(OUT, 'fix-320-downtown-signin.png') });
        }
      }
      await pn.goto(asUrl(shotOf.downtown, '#/leaderboard'));
      await pn.waitForSelector('[data-act="board-scope"][data-scope="all"]');
      await pn.click('[data-act="board-scope"][data-scope="all"]');
      await pn.waitForSelector('.lb-gyms .lb-row[data-gym-row]');
      await pn.evaluate(() => document.fonts.ready);
      const split = await pn.evaluate(() => Array.from(document.querySelectorAll('.lb-gym-name')).map((b) => {
        const tn = Array.from(b.childNodes).filter((n) => n.nodeType === 3).pop();
        let i = 0;
        const broken = tn.textContent.split(' ').filter((word) => { const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + word.length); i += word.length + 1; return new Set(Array.from(r.getClientRects()).filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1; });
        return broken.length ? tn.textContent + ' (' + broken.join(',') + ')' : '';
      }).filter(Boolean));
      if (split.length) tight.push('320 gym list breaks inside ' + split.join(', '));
      await pn.screenshot({ path: path.join(OUT, 'fix-320-allgyms.png'), fullPage: true });
    }
    await cn.close();
  }
  check('the narrowest phones (320, 345, 360px): RESOLUTIONS whole by every gym’s pill, the sign-in, reset and email-off cards inside the screen, gym names whole', tight.length === 0, tight.slice(0, 6).join(' | '));

  // (8h) A gym whose numbers are withheld because 1 or 2 people are on a team that's too small says
  // so truthfully (everyone there is on a team: "Shows once everyone's on a team" wasn't true).
  for (const n of ['Rae', 'Rex', 'Roy']) await signUp('norman', n, n.toLowerCase() + '.norman@example.com', 'Red');
  for (const email of ['mo.okc@example.com', 'shot.norman@example.com']) await get('/dev/cell?email=' + encodeURIComponent(email) + '&col=Team&value=Blue');
  const c20 = await phone();
  const p20 = watch(await c20.newPage());
  await p20.goto(asUrl('demo@koda.test', '#/leaderboard'));
  await p20.waitForSelector('[data-act="board-scope"][data-scope="all"]');
  await p20.click('[data-act="board-scope"][data-scope="all"]');
  await p20.waitForSelector('[data-gym-row="norman"]');
  const normanRow = await p20.evaluate(() => { const r = document.querySelector('[data-gym-row="norman"]'); return { text: r.textContent, rank: r.querySelector('.lb-rank').textContent }; });
  check('a gym held back because two people are on a team of 2 says "Shows once everyone’s on a team of 3 or more" (no rank)', /5 people/.test(normanRow.text) && /Shows once everyone’s on a team of 3 or more/.test(normanRow.text) && normanRow.rank === '', JSON.stringify(normanRow));
  await c20.close();

  // (8i) Link previews and the install sheet name no gym (all six gyms share the link's picture).
  const indexHtml = await (await fetch(BASE + '/')).text();
  const ogUrl = (/property="og:image" content="([^"]+)"/.exec(indexHtml) || [])[1] || '';
  const ogPng = Buffer.from(await (await fetch(BASE + '/assets/og.png')).arrayBuffer());
  const ogHash = require('node:crypto').createHash('sha256').update(ogPng).digest('hex').slice(0, 16);
  const manifest = await (await fetch(BASE + '/manifest.webmanifest')).json();
  check('link previews and the install sheet name no gym: og.png?v=6 (the 1200x630 picture dated Jan 11 – Feb 21), a generic manifest in neutral colors',
    /og\.png\?v=6$/.test(ogUrl) && ogPng.readUInt32BE(16) === 1200 && ogPng.readUInt32BE(20) === 630 && ogHash !== '897ae6940725ba2e' && ogHash !== '1ff4a56a0e6a951e' &&
    !/Iron View/i.test(JSON.stringify(manifest)) && /Koda CrossFit/.test(manifest.description) && manifest.theme_color !== '#0c1a2b' && manifest.background_color !== '#0c1a2b',
    JSON.stringify({ ogUrl, ogHash, manifest: { description: manifest.description, theme: manifest.theme_color, bg: manifest.background_color } }));

  // ---------------------------------------------------------------- member price + spouse discount (12/5/2026)
  // Kevin: "Zen Planner, like 2026" for how members pay the $99, and spouses get 50% off ($49.50).
  await get('/dev/time?set=' + encodeURIComponent('2026-12-06T10:00:00-07:00'));
  const ivPricing = [['Member Price', '99'], ['Member Billing', 'Zen Planner'], ['Spouse Discount', '50%']];
  for (const [col, value] of ivPricing) await get('/dev/gym?gym=ironview&col=' + encodeURIComponent(col) + '&value=' + encodeURIComponent(value));
  const cmp = await phone();
  const pmp = watch(await cmp.newPage());
  await pmp.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
  await pmp.waitForSelector('[data-type="member"] .badge');
  const mpBadge = await pmp.evaluate(() => ({ member: document.querySelector('[data-type="member"] .c-title').textContent, remote: document.querySelector('[data-type="remote"] .c-title').textContent }));
  await pmp.click('[data-type="member"]');
  await gymStep(pmp, 'ironview');
  await pmp.waitForSelector('[data-act="spouse"]');
  const mp1 = await pmp.evaluate(() => ({ hash: location.hash, h1: document.querySelector('.flow-body h1').textContent, body: document.querySelector('.flow-body').textContent, on: (document.querySelector('[data-act="spouse"].is-on') || { getAttribute: () => null }).getAttribute('data-on'), count: document.querySelector('.flow-count').textContent }));
  check('Iron View member: $99 on the landing tile, then a price step: $99 for 6 weeks, regular price picked, "We’ll charge $99 to the card on file in your Zen Planner account"',
    /Current Koda Member\s*\$99/.test(mpBadge.member) && /\$99/.test(mpBadge.remote) && mp1.hash === '#/join/payment' && mp1.h1 === 'Current Koda Member' && /\$99 for all 6 weeks/.test(mp1.body) &&
    mp1.on === '0' && /Is your spouse or family doing it too\?/.test(mp1.body) && /Regular price · \$99Just me, or the first in my family to sign up/.test(mp1.body) && /Spouse or family discount · \$49\.5050% off: my spouse or a family member is signing up at \$99/.test(mp1.body) && /Nothing to pay here/.test(mp1.body) &&
    /We’ll charge \$99 to the card on file in your Zen Planner account\./.test(mp1.body) && /^2 of \d+$/.test(mp1.count), JSON.stringify({ mpBadge, mp1 }));
  await pmp.screenshot({ path: path.join(OUT, 'member-price-step.png'), fullPage: true });
  await pmp.click('[data-act="spouse"][data-on="1"]');
  await pmp.waitForSelector('[data-field="spouseName"]');
  const spouseFocus = await pmp.evaluate(() => document.activeElement && document.activeElement.dataset && document.activeElement.dataset.field);
  const spouseBox = await pmp.evaluate(() => { const f = document.querySelector('[data-field="spouseName"]').closest('.field'); return f.querySelector('.label').textContent + '|' + (f.querySelector('.hint') || {}).textContent; });
  check('the name box says whose name, and that everyone else in the family gets the discount', spouseBox === 'Their name|Name the person paying $99. Everyone else in your family gets 50% off.', spouseBox);
  await pmp.click('[data-act="next"]');
  await wait(150);
  const mpErr = await pmp.textContent('.flow-body');
  check('spouse discount: the name box opens with focus, Continue without a name asks for it, and the charge says $49.50',
    spouseFocus === 'spouseName' && /Enter their name, or choose the regular price\./.test(mpErr) && /We’ll charge \$49\.50 to the card on file in your Zen Planner account\./.test(mpErr) && /#\/join\/payment$/.test(pmp.url()), JSON.stringify({ spouseFocus, url: pmp.url() }));
  await pmp.fill('[data-field="spouseName"]', 'Sam Spouse');
  await pmp.screenshot({ path: path.join(OUT, 'member-price-spouse.png'), fullPage: true });
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('[data-field="first"]');
  await pmp.fill('[data-field="first"]', 'Sally');
  await pmp.fill('[data-field="last"]', 'Spouse');
  await pmp.fill('[data-field="email"]', 'sally.spouse@example.com');
  await pmp.fill('[data-field="password"]', 'koda2027');
  await pmp.click('[data-shirt="tank"]');
  await pmp.click('[data-size="S"]');
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('[data-goal="health"]');
  await pmp.click('[data-goal="health"]');
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('[data-act="track"]');
  for (const id of ['nutrition', 'sleep', 'protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await pmp.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('[data-act="next"][data-step="coaches"]');
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('.review-sec');
  const mpReview = await pmp.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /^Joining as/.test(t)) || '');
  check('Review: Current Koda member · $49.50 charged to the card on file in Zen Planner, the spouse discount and the spouse’s name, with Edit',
    /Current Koda member\$49\.50 · charged to the card on file in your Zen Planner account/.test(mpReview) && /Spouse or family discount \(50% off\) · with Sam Spouse/.test(mpReview) && /Edit$/.test(mpReview), mpReview);
  // (2nd review) Edit Gym, tap OKC (no discount) and Iron View again, Continue: still the discount.
  await pmp.click('[data-act="jump"][data-step="gym"]');
  await pickGym(pmp, 'okc');
  await pmp.click('[data-act="pick-gym"][data-id="ironview"]');
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('.review-sec');
  const mpBack = await pmp.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /^Joining as/.test(t)) || '');
  check('Review → Edit gym → OKC → Iron View → Continue keeps the spouse discount ($49.50, Sam Spouse)',
    /Current Koda member\$49\.50 · charged/.test(mpBack) && /with Sam Spouse/.test(mpBack), mpBack);
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('#sheet', { timeout: 15000 });
  const mpSheet = await pmp.textContent('#sheet');
  await pmp.click('[data-act="close-sheet"]');
  const sally = await row('sally.spouse@example.com');
  check('…signed up: the welcome says it goes on the card on file, and the row is Zen Planner · Paid blank · $49.50 · Sam Spouse',
    /Your \$49\.50 goes on the card on file in your Zen Planner account\. Nothing to pay here\./.test(mpSheet) && sally.Type === 'Member' && sally.Payment === 'Zen Planner' && sally.Paid === '' && Number(sally.Price) === 49.5 && sally.Spouse === 'Sam Spouse',
    JSON.stringify({ sheet: mpSheet.slice(0, 200), row: [sally.Type, sally.Payment, sally.Paid, sally.Price, sally.Spouse] }));
  await pmp.goto(asUrl('sally.spouse@example.com', '#/profile'));
  await pmp.waitForSelector('#gymRow');
  const mpProfile = await pmp.evaluate(() => { const s = Array.from(document.querySelectorAll('#main section.card')).find((x) => (x.querySelector('h3') || {}).textContent === 'Payment'); return s ? s.textContent : ''; });
  await pmp.goto(asUrl('sally.spouse@example.com', '#/edit/gym'));
  await pmp.waitForSelector('.gym-tile');
  await pmp.click('[data-act="pick-gym"][data-id="okc"]');
  await pmp.waitForSelector('.gym-price-note');
  const mpMove = await pmp.textContent('.gym-price-note');
  check('Profile: a Payment card ("Not charged yet", the card on file, the spouse), and picking OKC says nothing would be charged there (not saved)',
    /PaymentNot charged yet/.test(mpProfile) && /Your \$49\.50 goes on the card on file in your Zen Planner account\. Nothing to pay here\. Spouse or family discount \(with Sam Spouse\)\./.test(mpProfile) &&
    /Koda OKC doesn’t charge members through this app/.test(mpMove) && (await row('sally.spouse@example.com')).Gym === 'Iron View', JSON.stringify({ mpProfile, mpMove }));
  // Comped (review, 12/5/2026): Paid "comp" is all set, not "Not charged yet", and a move wouldn't
  // change what they owe, so the gym picker shows no price note.
  await get('/dev/cell?email=' + encodeURIComponent('sally.spouse@example.com') + '&col=Paid&value=comp');
  await pmp.goto(asUrl('sally.spouse@example.com', '#/profile'));
  await pmp.waitForSelector('#gymRow');
  const mpComp = await pmp.evaluate(() => { const s = Array.from(document.querySelectorAll('#main section.card')).find((x) => (x.querySelector('h3') || {}).textContent === 'Payment'); return s ? s.textContent : ''; });
  await pmp.goto(asUrl('sally.spouse@example.com', '#/edit/gym'));
  await pmp.waitForSelector('.gym-tile');
  await pmp.click('[data-act="pick-gym"][data-id="okc"]');
  await wait(250);
  const compNote = !!(await pmp.$('.gym-price-note'));
  check('a comped member’s Payment card says "All set" and nothing to pay (no spouse line), and picking OKC shows no price note',
    /PaymentAll setYour spot is all set: nothing to pay\.$/.test(mpComp.trim()) && !compNote, JSON.stringify({ mpComp, compNote }));
  await get('/dev/cell?email=' + encodeURIComponent('sally.spouse@example.com') + '&col=Paid&value=');
  // (2nd review) A comped remote's Today before Day 1: all set, nothing to pay (nothing was received);
  // TRUE still says "Payment received".
  const remyComp = await api({ action: 'register', gym: 'ironview', memberType: 'remote', payment: 'venmo', price: 99, first: 'Remy', last: 'Comp', email: 'remy.comp@example.com', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { workout: true }, coaches: [] } });
  check('a remote at Iron View signs up (for the comped Today check)', remyComp.ok, remyComp.error);
  const todayPay = async () => { await pmp.goto(asUrl('remy.comp@example.com', '#/today')); await pmp.waitForSelector('.hero'); return (await pmp.$eval('.hero ~ .callout', (n) => n.textContent).catch(() => '')).trim(); };
  await get('/dev/cell?email=' + encodeURIComponent('remy.comp@example.com') + '&col=Paid&value=comp');
  const todayComp = await todayPay();
  await get('/dev/cell?email=' + encodeURIComponent('remy.comp@example.com') + '&col=Paid&value=TRUE');
  const todayPaid = await todayPay();
  check('Today before Day 1: a comped remote is "You’re all set. Nothing to pay", a TRUE one "Payment received"',
    todayComp === 'You’re all set. Nothing to pay for your remote spot.' && todayPaid === 'Payment received. You’re all set.', JSON.stringify({ todayComp, todayPaid }));
  // A remote couple: the Venmo amount is the spouse's.
  await pmp.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
  await pmp.waitForSelector('[data-type="remote"]');
  await pmp.click('[data-type="remote"]');
  await gymStep(pmp, 'ironview');
  await pmp.waitForSelector('[data-act="spouse"]');
  await pmp.click('[data-act="spouse"][data-on="1"]');
  await pmp.fill('[data-field="spouseName"]', 'Rae Remote');
  await pmp.click('[data-act="pay"][data-method="venmo"]');
  await pmp.waitForSelector('.pay-detail a[href*="venmo.com"]');
  const mpVenmo = await pmp.evaluate(() => ({ kicker: document.querySelector('.pay-detail .kicker').textContent, href: document.querySelector('.pay-detail a[href*="venmo.com"]').getAttribute('href'), lead: document.querySelector('.flow-body .lead').textContent }));
  check('remote spouse: the lead still says $99, the Venmo detail and button ask for $49.50',
    /\$99 for all 6 weeks/.test(mpVenmo.lead) && mpVenmo.kicker === 'Send $49.50 on Venmo to' && /&amount=49\.50&/.test(mpVenmo.href), JSON.stringify(mpVenmo));
  await pmp.screenshot({ path: path.join(OUT, 'member-price-remote-spouse.png'), fullPage: true });
  // (1.11.0, Kevin 12/9/2026: "add this zen planner link to non members as their credit card payment")
  // Iron View's checkout page has both prices, so the same link is in Card URL and Spouse Card URL. A
  // remote spouse goes all the way through with a card: no link out of the sign-up, then the button
  // with the $49.50 price to choose on the welcome sheet, in the email, on Today and the Profile.
  const ZP = 'https://dev-ironview.sites.zenplanner.com/event.cfm?eventId=11111111-2222-3333-4444-555555555555';
  await pmp.click('[data-act="pay"][data-method="card"]');
  await pmp.waitForSelector('.card-later');
  const noSpouseLink = await pmp.textContent('.pay-detail');
  await gymCell('ironview', 'Card URL', ZP);
  await gymCell('ironview', 'Spouse Card URL', ZP);
  const ZPNOTE = 'On that page, scroll down to Sign Up Now and enter your own name and email.';
  await gymCell('ironview', 'Pay Note', ZPNOTE);
  await pmp.reload();
  await pmp.waitForSelector('.card-checkout');
  const zpStep = await pmp.evaluate(() => ({ text: document.querySelector('.pay-detail').textContent, sub: document.querySelector('[data-method="card"] .o-sub').textContent, outside: document.querySelectorAll('.flow-body a[target="_blank"]').length }));
  await pmp.screenshot({ path: path.join(OUT, 'card-link-step.png'), fullPage: true });
  check('a remote spouse picking the card: a secure link by email until Iron View has its links, then “Secure online checkout” and the button once the account is made',
    /^We’ll email you a secure link to pay \$49\.50 by card\./.test(noSpouseLink) && zpStep.sub === 'Secure online checkout' && zpStep.outside === 0 &&
    zpStep.text === 'Pay $49.50 by cardYou’ll get the button to our secure checkout as soon as you create your account.', JSON.stringify({ noSpouseLink, zpStep }));
  const zpDraft = { gym: 'ironview', memberType: 'remote', payment: 'card', last: 'Event', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP };
  const zpView = async () => pmp.evaluate(() => {
    const c = document.querySelector('.callout-warn') || document.createElement('i');
    return { text: c.textContent, links: Array.from(c.querySelectorAll('a')).map((a) => a.getAttribute('href') + ' ' + a.textContent.trim() + ' ' + a.target + ' ' + a.rel) };
  });
  const zpSeen = {};
  for (const [first, price, extra] of [['Fay', '$99', { price: 99 }], ['Hal', '$49.50', { price: 49.5, spouse: true, spouseName: 'Fay Event' }]]) {
    const email = first.toLowerCase() + '.event@example.com';
    const reg = await api(Object.assign({ action: 'register', first, email }, zpDraft, extra));
    await pmp.goto(asUrl(email, '#/today'));
    await pmp.waitForSelector('.callout-warn');
    const today = await zpView();
    await pmp.screenshot({ path: path.join(OUT, 'card-link-today-' + first.toLowerCase() + '.png') });
    await pmp.goto(asUrl(email, '#/profile'));
    await pmp.waitForSelector('#gymRow');
    const profile = await pmp.evaluate(() => {
      const s = Array.from(document.querySelectorAll('#main section.card')).find((x) => (x.querySelector('h3') || {}).textContent === 'Payment');
      return s ? { text: s.querySelector('.card-body p').textContent, note: (s.querySelector('.pay-note') || {}).textContent, links: Array.from(s.querySelectorAll('a')).map((a) => a.getAttribute('href') + ' ' + a.textContent.trim() + ' ' + a.target + ' ' + a.rel) } : null;
    });
    const mail = ((await get('/dev/emails')).filter((m) => m.to === email).pop() || {}).htmlBody || '';
    zpSeen[first] = { err: reg.error, today, profile, mail: (/remote spot:<\/b>([\s\S]*?)<\/div>/.exec(mail) || [])[1] };
    const btn = ZP + ' Pay ' + price + ' by card _blank noopener', line = 'Pay ' + price + ' by card (choose the ' + price + ' price at checkout). Already paid? You’re all set: we’ll mark it here once we see it.';
    check('a ' + price + ' card payer at Iron View: the same page on Today, the Profile and the welcome email, each saying to choose the ' + price + ' price and where the form is',
      today.text.indexOf(ZPNOTE) > 0 && !!profile && profile.note === ZPNOTE && mail.indexOf('>' + ZPNOTE + '</span>') > 0 && mail.indexOf('Already paid? You’re all set') > 0 &&
      reg.ok && today.text.indexOf('Payment pending. ' + line) === 0 && today.links.join('|') === btn && !!profile && profile.text.indexOf(line) === 0 && profile.links.join('|') === btn &&
      mail.indexOf(' pay by card (choose the ' + price + ' price at checkout).<br><a href="' + ZP + '"') > 0 && mail.indexOf('>Pay ' + price + ' by card</a>') > 0, JSON.stringify(zpSeen[first]).slice(0, 900));
  }
  // The welcome sheet, from a real run through the last step.
  await pmp.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
  await pmp.waitForSelector('[data-type="remote"]');
  await pmp.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, oldDraft, { gym: 'ironview', memberType: 'remote', payment: 'card', first: 'Wes', last: 'Event', email: 'wes.event@example.com', spouse: true, spouseName: 'Fay Event' }));
  await pmp.goto(BASE + '/?restored=zp#/join/review');
  await pmp.waitForSelector('[data-field="password"]');
  const zpReview = await pmp.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /Joining as/.test(t)) || '');
  await pmp.fill('[data-field="password"]', 'koda2027');
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('#sheet', { timeout: 15000 });
  const zpSheet = await pmp.evaluate(() => ({ text: document.querySelector('#sheet .callout').textContent, links: Array.from(document.querySelectorAll('#sheet .callout a')).map((a) => a.getAttribute('href') + ' ' + a.textContent.trim()) }));
  await wait(600); // (the sheet slides up)
  await pmp.screenshot({ path: path.join(OUT, 'card-link-welcome.png') });
  check('Review says “$49.50 by credit card” (no link to wait for), and the welcome sheet has the button and the price to choose',
    /Remote participant\$49\.50 by credit card(?! ·)/.test(zpReview) && /^One more step: pay your \$49\.50 by card with the button below, and choose the \$49\.50 price at checkout\./.test(zpSheet.text) && zpSheet.text.indexOf(ZPNOTE) > 0 && /Already paid there\? You’re all set\.$/.test(zpSheet.text) && zpSheet.links.join('|') === ZP + ' Pay $49.50 by card', JSON.stringify({ zpReview, zpSheet }));
  await gymCell('ironview', 'Card URL', '');
  await gymCell('ironview', 'Spouse Card URL', '');
  await gymCell('ironview', 'Pay Note', '');
  // (Review, 12/5/2026) A spouse choice left from a remote draft doesn't block a member sign-up at a
  // gym whose members owe nothing (OKC with a spouse discount but no Member Price): it was a dead end.
  await get('/dev/gym?gym=okc&col=' + encodeURIComponent('Spouse Discount') + '&value=50');
  await pmp.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await pmp.waitForSelector('[data-type="remote"]');
  await pmp.click('[data-type="remote"]');
  await gymStep(pmp, 'okc');
  await pmp.waitForSelector('[data-act="spouse"]');
  await pmp.click('[data-act="spouse"][data-on="1"]');
  await pmp.fill('[data-field="spouseName"]', 'Lee Left');
  await pmp.evaluate(() => { location.hash = '#/'; });
  await pmp.waitForSelector('[data-type="member"]');
  await pmp.click('[data-type="member"]');
  await gymStep(pmp, 'okc');
  await pmp.waitForSelector('[data-field="first"]');
  await pmp.fill('[data-field="first"]', 'Oki');
  await pmp.fill('[data-field="last"]', 'Member');
  await pmp.fill('[data-field="email"]', 'oki.member@example.com');
  await pmp.fill('[data-field="password"]', 'koda2027');
  await pmp.click('[data-shirt="tee"]');
  await pmp.click('[data-size="M"]');
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('[data-goal="health"]');
  await pmp.click('[data-goal="health"]');
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('[data-act="track"]');
  for (const id of ['nutrition', 'sleep', 'protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await pmp.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('[data-act="next"][data-step="coaches"]'); // (OKC has coaches in this world: Avery, Blake, Casey)
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('.review-sec');
  const okiReview = await pmp.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /^Joining as/.test(t)) || '');
  await pmp.click('[data-act="next"]');
  await pmp.waitForSelector('#sheet', { timeout: 15000 });
  const oki = await row('oki.member@example.com');
  check('a spouse choice left from a remote draft doesn’t block a member sign-up where members owe nothing: Review shows no discount, and it signs up',
    /Current Koda member/.test(okiReview) && !/Spouse|\$/.test(okiReview) && oki.Type === 'Member' && oki.Gym === 'OKC' && oki.Spouse === '' && oki.Price === '' && oki.Paid === 'n/a',
    JSON.stringify({ okiReview, row: [oki.Type, oki.Gym, oki.Spouse, oki.Price, oki.Paid] }));
  await get('/dev/gym?gym=okc&col=' + encodeURIComponent('Spouse Discount') + '&value=');
  await cmp.close();
  // (Review) In a beta, an Iron View member is told nothing is charged on the price step and on Review.
  check('dev world: a beta for the member-price check', (await api({ action: 'adminSetup', key: ADMINKEY, settings: { beta_start: '2026-12-05', beta_days: 7 } })).ok);
  const cbeta = await phone();
  const pb = watch(await cbeta.newPage());
  await pb.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?beta=1&gym=ironview#/'));
  await pb.waitForSelector('[data-type="member"]');
  await pb.click('[data-type="member"]');
  await gymStep(pb, 'ironview');
  await pb.waitForSelector('.member-charge');
  const betaStep = await pb.textContent('.member-charge');
  await pb.click('[data-act="next"]');
  await pb.waitForSelector('[data-field="first"]');
  await pb.fill('[data-field="first"]', 'Bea');
  await pb.fill('[data-field="last"]', 'Price');
  await pb.fill('[data-field="email"]', 'bea.price.beta@example.com');
  await pb.fill('[data-field="password"]', 'koda2027');
  await pb.click('[data-shirt="tee"]');
  await pb.click('[data-size="M"]');
  await pb.click('[data-act="next"]');
  await pb.waitForSelector('[data-goal="health"]');
  await pb.click('[data-goal="health"]');
  await pb.click('[data-act="next"]');
  await pb.waitForSelector('[data-act="track"]');
  for (const id of ['nutrition', 'sleep', 'protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await pb.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await pb.click('[data-act="next"]');
  await pb.waitForSelector('[data-act="next"][data-step="coaches"]');
  await pb.click('[data-act="next"]');
  await pb.waitForSelector('.review-sec');
  const betaReview = await pb.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /^Joining as/.test(t)) || '');
  check('beta: an Iron View member’s price step says nothing to pay, and Review says "Beta test: nothing to pay", never a charge',
    /^Beta test: nothing to pay/.test(betaStep.trim()) && /Current Koda memberBeta test: nothing to pay/.test(betaReview) && !/charged|\$/.test(betaReview), JSON.stringify({ betaStep, betaReview }));
  // (2nd review) A remote spouse in the beta: the price step says $49.50 in the real challenge, and
  // Review says nothing to pay (it said $99 by Venmo).
  await pb.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?beta=1&gym=ironview#/'));
  await pb.waitForSelector('[data-type="remote"]');
  await pb.click('[data-type="remote"]');
  await gymStep(pb, 'ironview');
  await pb.waitForSelector('[data-act="spouse"]');
  await pb.click('[data-act="spouse"][data-on="1"]');
  await pb.fill('[data-field="spouseName"]', 'Rae Remote');
  await pb.click('[data-act="pay"][data-method="venmo"]');
  await pb.waitForSelector('.pay-detail');
  const betaRemoteStep = await pb.textContent('.pay-detail');
  await pb.evaluate(() => { location.hash = '#/join/review'; });
  await pb.waitForSelector('.review-sec');
  const betaRemoteReview = await pb.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /^Joining as/.test(t)) || '');
  check('beta: a remote spouse’s price step says $49.50 in the real challenge, and Review says "Beta test: nothing to pay", no amount',
    /send \$49\.50 on Venmo/.test(betaRemoteStep) && /^Joining asRemote participantBeta test: nothing to pay(Edit)?$/.test(betaRemoteReview) && !/\$/.test(betaRemoteReview), JSON.stringify({ betaRemoteStep, betaRemoteReview }));
  await cbeta.close();
  check('dev world: the beta off again', (await api({ action: 'adminSetup', key: ADMINKEY, settings: { beta_start: '' } })).ok);
  // (2nd review) A slow config (an Apps Script cold start): a member who taps Continue on the gym
  // step before it's in still gets Iron View's price step (Loading, then $99 and the spouse question);
  // at OKC, which takes nothing from members, the step drops out once it's in.
  const slowConfig = async (ctx) => {
    await ctx.route('**/api', async (route) => {
      if (/"action":"config"/.test(route.request().postData() || '')) await wait(2500);
      await route.continue();
    });
  };
  const cslow = await phone();
  await slowConfig(cslow);
  const ps = watch(await cslow.newPage());
  await ps.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
  await ps.waitForSelector('[data-type="member"]');
  await ps.click('[data-type="member"]');
  await gymStep(ps, 'ironview');
  await wait(200);
  const slow1 = await ps.evaluate(() => ({ hash: location.hash, body: document.querySelector('.flow-body').textContent, off: document.querySelector('[data-act="next"]').disabled }));
  await ps.waitForSelector('[data-act="spouse"]', { timeout: 10000 });
  const slow2 = await ps.evaluate(() => ({ hash: location.hash, body: document.querySelector('.flow-body').textContent }));
  check('slow config: an Iron View member’s Continue goes to the price step (Loading, Continue off), then $99 and the spouse question',
    slow1.hash === '#/join/payment' && /Loading/.test(slow1.body) && slow1.off && slow2.hash === '#/join/payment' && /We’ll charge \$99 to the card on file in your Zen Planner account/.test(slow2.body), JSON.stringify({ slow1, slow2: slow2.hash }));
  await ps.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await ps.waitForSelector('[data-type="member"]');
  await ps.click('[data-type="member"]');
  await gymStep(ps, 'okc');
  await wait(200);
  const slow3 = await ps.evaluate(() => location.hash);
  await ps.waitForSelector('[data-field="first"]', { timeout: 10000 });
  const slow4 = await ps.evaluate(() => ({ hash: location.hash, count: document.querySelector('.flow-count').textContent }));
  check('slow config: an OKC member waits on the price step, then goes on to About once OKC turns out not to charge members',
    slow3 === '#/join/payment' && slow4.hash === '#/join/about' && /^2 of \d+$/.test(slow4.count), JSON.stringify({ slow3, slow4 }));
  await cslow.close();
  for (const [col] of ivPricing) await get('/dev/gym?gym=ironview&col=' + encodeURIComponent(col) + '&value=');
  await get('/dev/time?set=' + encodeURIComponent('2027-01-20T19:30:00-07:00'));

  // ---------------------------------------------------------------- habits pre-set by goal (Kevin, 12/7/2026)
  // "pre-set based on the goal where people can change it still": the habits follow the goal picked,
  // except the ones the person answered themselves; after joining, a new goal leaves the checklist be.
  const cpg = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await cpg.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  const pgGoal = async (goal) => {
    await pg.waitForSelector(`[data-goal="${goal}"]`);
    await pg.click(`[data-goal="${goal}"]`);
    await pg.click('[data-act="next"]');
    await pg.waitForSelector('[data-act="track"]');
  };
  const pgBack = async () => { await pg.click('[data-act="back"]'); await pg.waitForSelector('[data-goal]'); };
  const pgStart = async (first, email) => {
    await pg.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await pg.waitForSelector('[data-type="member"]');
    await pg.click('[data-type="member"]');
    await gymStep(pg, 'okc');
    await pg.waitForSelector('[data-field="first"]');
    await pg.fill('[data-field="first"]', first);
    await pg.fill('[data-field="last"]', 'Goals');
    await pg.fill('[data-field="email"]', email);
    await pg.fill('[data-field="password"]', 'koda2027');
    await pg.click('[data-shirt="tee"]');
    await pg.click('[data-size="M"]');
    await pg.click('[data-act="next"]');
  };
  await pgStart('Gina', 'gina.goals@example.com');
  await pgGoal('performance');
  const perf = await habitsOn(pg);
  check('Performance starts on nutrition, workout, sleep, protein and skill work (Recommended), Other unanswered',
    yesOf(perf) === 'nutrition,workout,sleep,protein,skill' && recOf(perf) === 'nutrition,workout,sleep,protein,skill' && perf.h.other.v === '-' && perf.other === null && /recommend for Performance/.test(perf.lead), JSON.stringify(perf));
  await pg.click('[data-act="track"][data-id="skill"][data-val="0"]');
  await pgBack();
  await pgGoal('health');
  const health = await habitsOn(pg);
  // (Kevin, 12/9/2026: "for general health, recommend hydration as a yes and protein minimum".)
  check('back to General Health: protein, hydration and Other "10+ min outside in daylight" on (Recommended), the No they chose for skill kept',
    yesOf(health) === 'nutrition,workout,sleep,protein,hydration,other' && recOf(health) === 'nutrition,workout,sleep,protein,hydration,other' && health.other === '10+ min outside in daylight' && health.h.skill.v === 'N' && /recommend for General Health start on Yes/.test(health.lead), JSON.stringify(health));
  await pg.screenshot({ path: path.join(OUT, 'habits-general-health.png'), fullPage: true });
  const chipOn = await pg.$$eval('[data-act="idea"][data-target="other"].is-on', (els) => els.map((e) => e.dataset.val));
  check('…and its idea chip is lit', chipOn.join() === '10+ min outside in daylight', chipOn.join());
  await pgBack();
  await pgGoal('fatloss');
  const fat2 = await habitsOn(pg);
  check('then Fat Loss: hydration back to unanswered, protein on and Other "8,000+ steps" (skill still No)', yesOf(fat2) === 'nutrition,workout,sleep,protein,other' && fat2.h.hydration.v === '-' && fat2.other === '8,000+ steps' && fat2.h.skill.v === 'N', JSON.stringify(fat2));
  // No to Other, then General Health: Other stays No; turned on, it brings that goal's suggestion.
  await pg.click('[data-act="track"][data-id="other"][data-val="0"]');
  await pgBack();
  await pgGoal('health');
  const health2 = await habitsOn(pg);
  await pg.click('[data-act="track"][data-id="other"][data-val="1"]');
  await pg.waitForSelector('[data-field="other.0"]');
  const health3 = await habitsOn(pg);
  check('a No they chose for Other stays when the goal changes; Yes again brings the new goal’s suggestion',
    health2.h.other.v === 'N' && health3.h.other.v === 'Y' && health3.other === '10+ min outside in daylight', JSON.stringify({ before: health2.h.other, after: health3.other }));
  // A habit they typed themselves stays put too.
  await pg.fill('[data-field="other.0"]', 'Lights out by 10');
  await pgBack();
  await pgGoal('fatloss');
  const fat3 = await habitsOn(pg);
  check('an Other habit they typed stays when the goal changes', fat3.other === 'Lights out by 10' && fat3.h.other.v === 'Y', JSON.stringify(fat3));
  // A draft on this phone keeps all of it through a reload.
  await pg.reload();
  await pg.waitForSelector('[data-act="track"]');
  const fat4 = await habitsOn(pg);
  check('…and after a reload', JSON.stringify(fat4.h) === JSON.stringify(fat3.h) && fat4.other === 'Lights out by 10', JSON.stringify(fat4));
  // …including which ones they answered: hydration (never tapped) still follows the goal.
  await pgBack();
  await pgGoal('health');
  const health4 = await habitsOn(pg);
  check('…so after the reload hydration (never tapped) still follows the goal: on again for General Health', fat4.h.hydration.v === '-' && health4.h.hydration.v === 'Y' && health4.h.skill.v === 'N' && health4.other === 'Lights out by 10', JSON.stringify(health4.h));
  // Typing over the suggestion, or picking an idea, without tapping Yes: Other is theirs, on Yes.
  await pgStart('Tess', 'tess.goals@example.com');
  await pgGoal('health');
  await pg.fill('[data-field="other.0"]', 'Walk the dog');
  await pgBack();
  await pgGoal('performance');
  const tessH = await habitsOn(pg);
  await pgStart('Cora', 'cora.goals@example.com');
  await pgGoal('fatloss');
  await pg.click('[data-act="idea"][data-target="other"][data-val="No alcohol"]');
  await pgBack();
  await pgGoal('muscle');
  const coraH = await habitsOn(pg);
  check('an Other habit typed or picked over the suggestion (no Yes tapped) stays on Yes through a goal without one',
    tessH.h.other.v === 'Y' && tessH.other === 'Walk the dog' && coraH.h.other.v === 'Y' && coraH.other === 'No alcohol', JSON.stringify({ tess: [tessH.h.other.v, tessH.other], cora: [coraH.h.other.v, coraH.other] }));
  // A sign-up saved on a phone by the version before this (no list of answered habits): its answers
  // stay, the unanswered ones take the goal's.
  await pg.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await pg.waitForSelector('[data-type="member"]');
  await pg.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify({
    gym: 'okc', memberType: 'member', first: 'Vera', last: 'Before', email: 'vera.before@example.com', shirt: 'tee', size: 'M', goal: 'fatloss',
    track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: null, finishers: null, skill: null, mobility: null, recovery: null, other: null },
    other: [''], coaches: [],
  })));
  await pg.goto(BASE + '/?gym=okc&restored=2#/join/track');
  await pg.waitForSelector('[data-act="track"]');
  const vera = await habitsOn(pg);
  check('a sign-up saved before this keeps its No for protein; Other takes Fat Loss’s "8,000+ steps"; the rest stay unanswered',
    vera.h.protein.v === 'N' && vera.h.other.v === 'Y' && vera.other === '8,000+ steps' && ['hydration', 'finishers', 'skill', 'mobility', 'recovery'].every((k) => vera.h[k].v === '-') && yesOf(vera) === 'nutrition,workout,sleep,other', JSON.stringify(vera.h));
  // Turning down General Health's Other, then picking it again from Review: one tap back to Review.
  // (Its protein and water goals are needed, and asked for, before that.)
  await pgStart('Nora', 'nora.goals@example.com');
  await pgGoal('health');
  for (const id of ['finishers', 'skill', 'mobility', 'recovery', 'other']) await pg.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('[data-field="proteinG"]');
  await pg.click('[data-plan="recommended"]');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('[data-field="proteinG"].is-invalid');
  check('General Health’s protein and water goals both need filling in', !!(await pg.$('[data-field="bodyweight"].is-invalid')) && /#\/join\/details$/.test(pg.url()), pg.url());
  await pg.fill('[data-field="proteinG"]', '110');
  await pg.fill('[data-field="bodyweight"]', '170');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec, [data-act="next"][data-step="coaches"]');
  if (await pg.$('[data-act="next"][data-step="coaches"]')) await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec');
  await pg.click('[data-act="jump"][data-step="goal"]');
  await pg.waitForSelector('[data-goal="health"]');
  await pg.click('[data-goal="health"]');
  const sameLabel = await pg.textContent('[data-act="next"]');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec');
  check('General Health with its Other turned down → Review → General Health again → "Back to review" goes straight back', /Back to review/.test(sameLabel) && /#\/join\/review$/.test(pg.url()), sameLabel + ' ' + pg.url());
  // A goal that will change the habits says Continue, not "Back to review"; leaving with the phone's
  // Back and tapping Create my account goes to the habits page with what needs an answer marked.
  await pg.click('[data-act="jump"][data-step="goal"]');
  await pg.waitForSelector('[data-goal="fatloss"]');
  await pg.click('[data-goal="fatloss"]');
  const changeLabel = await pg.textContent('[data-act="next"]');
  check('Review → a goal that changes the habits: the button says Continue', /^\s*Continue\s*$/.test(changeLabel), changeLabel);
  await pg.goBack();
  await pg.waitForSelector('.review-sec');
  const noraRev = await pg.textContent('.review-sec');
  if (await pg.$('[data-field="password"]')) await pg.fill('[data-field="password"]', 'koda2027');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('[data-act="track"]');
  await wait(300);
  const noraTrack = await pg.evaluate(() => ({ hash: location.hash, missing: Array.from(document.querySelectorAll('.track.is-missing')).map((e) => e.dataset.track), alert: (document.querySelector('.form-error') || {}).textContent || '', sheet: !!document.querySelector('#sheet') }));
  const noraRow = (await get('/dev/rows?tab=Participants')).filter((r) => r.Email === 'nora.goals@example.com');
  check('…Create my account with hydration left unanswered: no account, the habits page with hydration marked',
    /Protein 110 g/.test(noraRev) && !/Water/.test(noraRev) && noraTrack.hash === '#/join/track' && noraTrack.missing.join() === 'hydration' && /Choose Yes or No for each habit/.test(noraTrack.alert) && !noraTrack.sheet && noraRow.length === 0, JSON.stringify({ noraTrack, rows: noraRow.length }));
  // From Review: a new goal that changes the habits shows the habits page first (Back to review).
  await pgStart('Rhea', 'rhea.goals@example.com');
  await pgGoal('fatloss');
  for (const id of ['hydration', 'finishers', 'skill', 'mobility', 'recovery']) await pg.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('[data-field="proteinG"]');
  await pg.click('[data-plan="recommended"]');
  await pg.fill('[data-field="proteinG"]', '120');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec, [data-act="next"][data-step="coaches"]');
  if (await pg.$('[data-act="next"][data-step="coaches"]')) await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec');
  const rv1 = await pg.textContent('.review-sec');
  check('Review lists the Fat Loss habits: protein and 8,000+ steps', /Protein 120 g/.test(rv1) && /8,000\+ steps/.test(rv1), rv1);
  // Review → Muscle Gain (Other, never tapped, goes back to unanswered) → Back to About → Continue: the
  // habits page, not Review with a habit unanswered.
  await pg.click('[data-act="jump"][data-step="goal"]');
  await pg.waitForSelector('[data-goal="muscle"]');
  await pg.click('[data-goal="muscle"]');
  await pg.click('[data-act="back"]');
  await pg.waitForSelector('[data-field="first"]');
  await pg.fill('[data-field="password"]', 'koda2027');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('[data-act="track"]');
  const viaAbout = await habitsOn(pg);
  await wait(300);
  const aboutMark = await markedOn(pg);
  check('a goal changed from Review and left with Back still goes through the habits page (Other unanswered, marked and on screen)',
    /#\/join\/track$/.test(pg.url()) && viaAbout.h.other.v === '-' && viaAbout.h.protein.v === 'Y' && /recommend for Muscle Gain/.test(viaAbout.lead) &&
    aboutMark.missing.join() === 'other' && aboutMark.inView, pg.url() + ' ' + JSON.stringify({ other: viaAbout.h.other, aboutMark }));
  await pgBack();
  await pg.click('[data-goal="fatloss"]');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec');
  const rv1b = await pg.textContent('.review-sec');
  check('…and picking Fat Loss again there goes back to Review as it was', rv1b === rv1, rv1b);
  await pg.click('[data-act="jump"][data-step="goal"]');
  await pgGoal('performance');
  const jumped = await pg.evaluate(() => ({ hash: location.hash, next: document.querySelector('[data-act="next"]').textContent }));
  const perf2 = await habitsOn(pg);
  await wait(300);
  const perfMark = await markedOn(pg);
  check('Review → new goal that changes the habits → the habits page (Back to review): Other unanswered, marked and scrolled into view, protein kept',
    jumped.hash === '#/join/track' && /Back to review/.test(jumped.next) && perf2.h.other.v === '-' && perf2.h.protein.v === 'Y' && perf2.h.skill.v === 'N' &&
    perfMark.missing.join() === 'other' && perfMark.inView, JSON.stringify({ jumped, h: perf2.h, perfMark }));
  await pg.click('[data-act="track"][data-id="other"][data-val="0"]');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec');
  const rv2 = await pg.textContent('.review-sec');
  check('…then straight back to Review, without the 8,000 steps', /Performance/.test(rv2) && /Protein 120 g/.test(rv2) && !/8,000/.test(rv2), rv2);
  // Review → the same goal again: nothing changes, so one tap goes back to Review.
  await pg.click('[data-act="jump"][data-step="goal"]');
  await pg.waitForSelector('[data-goal="performance"]');
  await pg.click('[data-goal="performance"]');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec');
  check('Review → same goal → one tap back to Review', /#\/join\/review$/.test(pg.url()), pg.url());
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('#sheet', { timeout: 15000 });
  await pg.click('[data-act="close-sheet"]');
  // After joining: a new main focus keeps the checklist; Daily checklist marks the new goal's habits.
  await pg.goto(BASE + '/#/edit/goal');
  await pg.waitForSelector('[data-goal="muscle"]');
  await pg.click('[data-goal="muscle"]');
  await pg.click('[data-act="save-edit"]');
  await pg.waitForFunction(() => location.hash === '#/profile');
  await pg.goto(BASE + '/#/edit/track');
  await pg.waitForSelector('[data-act="track"]');
  const prof = await habitsOn(pg);
  check('Profile: a new main focus leaves the checklist as it was, and Daily checklist marks Muscle Gain’s habits',
    yesOf(prof) === 'nutrition,workout,sleep,protein' && recOf(prof) === 'nutrition,workout,sleep,protein,finishers' && /“Recommended” marks the ones we suggest for Muscle Gain\./.test(prof.lead) && !/start on Yes/.test(prof.lead), JSON.stringify(prof));
  // (Kevin, 12/9/2026) The details page: the sleep goal is time in bed, the protein range follows the
  // main focus, and what's coming in the first week (going over the numbers, a macro calculator).
  const toDetails = async (p, goal) => {
    for (const id of ['hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
    await p.click('[data-act="track"][data-id="protein"][data-val="1"]');
    await p.click('[data-act="next"]');
    await p.waitForSelector('[data-field="proteinG"]');
    await p.click('[data-plan="macros"]');
    await p.waitForSelector('[data-field="macros.protein"]');
  };
  const cardsOn = (p) => p.evaluate(() => {
    const card = (h) => { const c = Array.from(document.querySelectorAll('.detail-card')).find((x) => x.querySelector('h3').textContent === h); return c ? c.textContent.replace(/\s+/g, ' ') : ''; };
    return { plan: card('Your nutrition plan'), sleep: card('Sleep goal'), protein: card('Protein goal'), eg: document.querySelector('[data-field="proteinG"]').placeholder, note: (document.querySelector('.macro-note') || {}).textContent || '', wide: document.documentElement.scrollWidth - screen.width };
  });
  const words = {};
  for (const goal of ['performance', 'fatloss', 'health', 'muscle']) {
    await pgStart('Wynn', 'wynn.' + goal + '@example.com');
    await pgGoal(goal);
    await toDetails(pg, goal);
    words[goal] = await cardsOn(pg);
  }
  const cover = / We’ll cover these numbers at the beginning of the challenge, and you can always adjust yours\./;
  check('the protein range follows the main focus: Performance 1–1.3 g a pound, Muscle Gain 1–1.5, the others 0.7–1 of goal bodyweight, each with its example',
    /For Performance, aim for 1–1\.3 g per pound of bodyweight\./.test(words.performance.protein) && /180 lb works out to about 180–235 g a day/.test(words.performance.protein) && words.performance.eg === 'e.g. 180' &&
    /For Muscle Gain, aim for 1–1\.5 g per pound of bodyweight\./.test(words.muscle.protein) && /180 lb works out to about 180–270 g a day/.test(words.muscle.protein) &&
    ['fatloss', 'health'].every((g) => /about 0\.7–1 g per pound of your goal bodyweight\./.test(words[g].protein) && /about 125–180 g a day/.test(words[g].protein) && !/aim for 1/.test(words[g].protein)), JSON.stringify(words).slice(0, 1500));
  check('…and every one says we’ll cover the numbers at the beginning and they can adjust; the sleep goal says time in bed; nothing runs off the screen',
    Object.values(words).every((w) => cover.test(w.protein) && /This is time in bed, and seven is the minimum\./.test(w.sleep) && w.wide <= 0), JSON.stringify(Object.values(words).map((w) => [w.sleep, w.wide])));
  check('picking Macros says a macro calculator is coming in the first week, so the numbers can wait',
    Object.values(words).every((w) => /We’ll give you a macro calculator during the first week\. Already know your numbers\? Add them now, or leave these blank until then\./.test(w.note)), words.muscle.note);
  await pg.screenshot({ path: path.join(OUT, 'details-muscle-macros.png'), fullPage: true });
  await pg.click('[data-plan="recommended"]');
  check('…and only for Macros', !(await pg.$('.macro-note')));
  await pg.click('[data-plan="macros"]');
  // 450 g (1.5 g a pound at 300 lb) is fine; 501 isn't.
  await pg.fill('[data-field="proteinG"]', '501');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('[data-field="proteinG"].is-invalid');
  const tooMuch = (await cardsOn(pg)).protein;
  await pg.fill('[data-field="proteinG"]', '450');
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec, [data-act="next"][data-step="coaches"]');
  if (await pg.$('[data-act="next"][data-step="coaches"]')) await pg.click('[data-act="next"]');
  await pg.waitForSelector('.review-sec');
  if (await pg.$('[data-field="password"]')) await pg.fill('[data-field="password"]', 'koda2027');
  await get('/dev/time?set=' + encodeURIComponent('2027-01-13T19:30:00-07:00')); // Day 3: the first week
  await pg.click('[data-act="next"]');
  await pg.waitForSelector('#sheet', { timeout: 15000 });
  const wynnSheet = await pg.textContent('#sheet');
  await pg.click('[data-act="close-sheet"]');
  await pg.goto(BASE + '/#/today');
  await pg.waitForFunction(() => /Slept 7\+ hours/.test(document.querySelector('#app').textContent));
  const wynnToday = await pg.evaluate(() => document.querySelector('#app').textContent.replace(/\s+/g, ' '));
  await pg.goto(BASE + '/#/nutrition/mine');
  await pg.waitForSelector('.plan-hero');
  const wynnPlan = await pg.evaluate(() => document.querySelector('.plan-hero').parentNode.textContent.replace(/\s+/g, ' '));
  check('501 g of protein is turned down (30 to 500), 450 g signs up; the welcome screen says to check spam; the checklist says Time in bed; the Nutrition tab says the calculator is coming',
    /Enter your daily protein goal in grams \(30 to 500\)\./.test(tooMuch) && /We sent a welcome email to wynn\.muscle@example\.com\. Don’t see it\? Check your spam folder\./.test(wynnSheet) &&
    /Slept 7\+ hours ?Time in bed/.test(wynnToday) && /Hit 450 g of protein/.test(wynnToday) && /Add your targets on the Profile tab\. We’ll give you a macro calculator during the first week\./.test(wynnPlan), JSON.stringify({ tooMuch, wynnSheet, wynnToday: wynnToday.slice(0, 700), wynnPlan }));
  // Asking for help with them: the calculator and a way to ask, not a call nobody was told to make.
  const helpLine = () => pg.evaluate(() => { const p = document.querySelector('.plan-hero').parentNode.querySelector('p.muted:last-of-type'); return p.textContent + ' [' + Array.from(p.querySelectorAll('a')).map((a) => a.getAttribute('href')).join() + ']'; });
  await pg.goto(BASE + '/#/edit/track');
  await pg.waitForSelector('[data-field="macros.wantHelp"]');
  await pg.check('[data-field="macros.wantHelp"]');
  await pg.click('[data-act="save-edit"]');
  await pg.waitForFunction(() => !/#\/edit\//.test(location.hash));
  await pg.goto(BASE + '/#/nutrition/mine');
  await pg.waitForSelector('.plan-hero');
  const help1 = await helpLine();
  await get('/dev/time?set=' + encodeURIComponent('2027-01-20T19:30:00-07:00'));
  await pg.reload();
  await pg.waitForSelector('.plan-hero');
  const help2 = await helpLine();
  check('"I’d like help setting my macros": the calculator is coming and where to ask in the first week, just where to ask after it',
    help1 === 'You asked for help setting your macros. We’ll give you a macro calculator during the first week, and you can ask us a question any time. [#/faqs]' &&
    help2 === 'You asked for help setting your macros. Ask us a question any time. [#/faqs]', JSON.stringify([help1, help2]));
  // Someone who joins after the first week isn't promised what it covered.
  const late = {};
  for (const [k, at] of [['day7', '2027-01-17T21:00:00-07:00'], ['day8', '2027-01-18T09:00:00-07:00']]) {
    const cl = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
    const pl = watch(await cl.newPage());
    await pl.clock.setFixedTime(new Date(at));
    await pl.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await pl.waitForSelector('[data-type="member"]');
    await pl.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify({
      gym: 'okc', memberType: 'member', first: 'Lana', last: 'Late', email: 'lana.late@example.com', shirt: 'tee', size: 'M', goal: 'muscle', plan: 'macros',
      track: { nutrition: true, workout: true, sleep: true, protein: true, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false },
      other: [''], coaches: [],
    })));
    await pl.goto(BASE + '/?gym=okc&restored=3#/join/details');
    await pl.waitForSelector('[data-field="proteinG"]');
    late[k] = await cardsOn(pl);
    await cl.close();
  }
  check('Day 7 still says both; from Day 8 neither the calculator nor “we’ll cover these numbers” is promised, and the range stays',
    cover.test(late.day7.protein) && late.day7.note && !cover.test(late.day8.protein) && !late.day8.note && /aim for 1–1\.5 g per pound of bodyweight\. You can always adjust it\./.test(late.day8.protein), JSON.stringify(late).slice(0, 1200));
  await cpg.close();

  // ---------------------------------------------------------------- screenshots: demo member, light + dark, phone + desktop
  for (const scheme of ['light', 'dark']) {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme });
    const p2 = await c2.newPage();
    p2.on('pageerror', (e) => errors.push(e.message));
    for (const [name, hash] of [['today', '#/today'], ['leaderboard', '#/leaderboard'], ['nutrition', '#/nutrition'], ['cookbook', '#/cookbook'], ['videos', '#/videos'], ['profile', '#/profile'], ['faqs', '#/faqs']]) {
      await p2.goto(BASE + '/dev/as?email=demo%40koda.test&password=koda2027&to=' + encodeURIComponent(hash));
      await wait(1200);
      await p2.screenshot({ path: path.join(OUT, `phone-${scheme}-${name}.png`), fullPage: true });
    }
    await c2.close();
  }
  const c3 = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p3 = await c3.newPage();
  for (const [name, hash] of [['today', '#/today'], ['leaderboard', '#/leaderboard'], ['cookbook', '#/cookbook']]) {
    await p3.goto(BASE + '/dev/as?email=demo%40koda.test&password=koda2027&to=' + encodeURIComponent(hash));
    await wait(1200);
    await p3.screenshot({ path: path.join(OUT, `desktop-${name}.png`), fullPage: true });
  }
  // Desktop sidebar (11/12): the Koda Cookbook is its own item, right after Nutrition, lit on its page.
  const deskNav = await p3.evaluate(() => ({ items: Array.from(document.querySelectorAll('.sidebar .nav-item span:not(.od-badge)')).map((s) => s.textContent.trim()), on: (document.querySelector('.sidebar .nav-item.is-on') || {}).textContent }));
  check('desktop sidebar: Koda Cookbook is its own item after Nutrition, lit on its page', deskNav.items.join(',') === 'Today,Leaderboard,Nutrition,Koda Cookbook,Videos,FAQs,Profile' && /Koda Cookbook/.test(deskNav.on || ''), JSON.stringify(deskNav));
  await c3.close();

  // ---------------------------------------------------------------- pay links, one-team gyms, add-ons (1.10.0, 12/8/2026)
  // Kevin, 12/8/2026: each gym's PushPress link is how people there pay the $99; Downtown, OKC, Norman
  // and Native are one team each, with no coaches to rank; the gyms offer add-ons. The dev world's
  // extras (dev/server.js EXTRAS): Downtown has a Pay Link with a Pay Note, One Team and four add-ons
  // (one Members-only, one a booking link); Norman a Pay Link, no note and no add-ons; Native an
  // included InBody scan and the recovery pass every gym has (1.11.0). Before Day 1,
  // so Today shows the PushPress reminder. Every address here is @example.com.
  await get('/dev/reset?extras=1&at=' + encodeURIComponent('2026-12-20T10:00:00-07:00'));
  await get('/dev/emails?clear=1');
  const reqTab = async (email) => (await get('/dev/rows?tab=' + encodeURIComponent('Add-on Requests'))).filter((r) => !email || r.Email === email);
  const DOWNTOWN_LINK = 'https://dev-downtown.pushpress.com/landing/resolutions-2027';
  const DOWNTOWN_NOTE = 'PushPress adds 8.25% sales tax ($107.17 total).';
  /** The sign-up from About to the add-ons or review step: workout, sleep and the recommended plan. */
  const joinDetails = async (p, first, email) => {
    await p.waitForSelector('[data-field="first"]');
    await p.fill('[data-field="first"]', first);
    await p.fill('[data-field="last"]', 'Paylink');
    await p.fill('[data-field="email"]', email);
    await p.fill('[data-field="password"]', 'koda2027');
    await p.click('[data-shirt="tee"]');
    await p.click('[data-size="M"]');
    await p.click('[data-act="next"]');
    await p.click('[data-goal="health"]');
    await p.click('[data-act="next"]');
    await p.waitForSelector('[data-act="track"]');
    for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
    await p.click('[data-act="next"]');
    await p.waitForSelector('[data-plan="recommended"]');
    await p.click('[data-plan="recommended"]');
    await p.click('[data-act="next"]');
  };
  const reviewRows = (p) => p.evaluate(() => {
    const rows = {};
    document.querySelectorAll('.review-row').forEach((r) => { rows[r.querySelector('.k').textContent] = r.querySelector('.v').textContent; });
    return { rows, lead: document.querySelector('.flow-body .lead').textContent, addonsEdit: !!document.querySelector('.review-row [data-step="addons"]') };
  });

  // (1) A member at Downtown, from its link: the price step, the Add-ons step, Review, the welcome.
  const c21 = await phone();
  const p21 = watch(await c21.newPage());
  await p21.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=downtown#/'));
  await p21.waitForSelector('[data-type="member"]');
  await p21.click('[data-type="member"]');
  await gymStep(p21, 'downtown');
  await p21.waitForSelector('.pushpress-box');
  const ppStep = await p21.evaluate(() => ({ text: document.querySelector('.flow-body').textContent, links: document.querySelectorAll('.flow-body a[href]').length, note: (document.querySelector('.pushpress-box .pay-note') || {}).textContent || '', next: document.querySelector('[data-act="next"]').disabled }));
  check('pay-link gym, member: the $99 is paid in Koda Downtown’s PushPress once the account is made (its Pay Note under it); no link out of the sign-up',
    /\$99 for all 6 weeks, including your challenge shirt or tank\./.test(ppStep.text) && /Pay in PushPressKoda Downtown takes the \$99 in its PushPress\. You’ll get the button as soon as you create your account\. Already paid there\? You’re all set\./.test(ppStep.text) &&
    ppStep.note === DOWNTOWN_NOTE && ppStep.links === 0 && !ppStep.next && !/card on file|Venmo|Zelle/.test(ppStep.text), JSON.stringify(ppStep).slice(0, 400));
  await p21.screenshot({ path: path.join(OUT, 'paylink-01-member-price.png'), fullPage: true });
  await p21.click('[data-act="next"]');
  await joinDetails(p21, 'Dana', 'dana.paylink@example.com');
  await p21.waitForSelector('[data-act="addon-toggle"]');
  const step = await p21.evaluate(() => ({
    title: document.querySelector('.flow-body h1').textContent,
    lead: document.querySelector('.flow-body .lead').textContent,
    toggles: Array.from(document.querySelectorAll('[data-act="addon-toggle"]')).map((b) => [b.dataset.key, b.getAttribute('aria-pressed'), b.getAttribute('aria-label'), b.textContent].join(':')),
    also: (document.querySelector('.addon-also') || {}).textContent || '',
    alsoNote: (document.querySelector('.addon-also-note') || {}).textContent || '',
    linkCards: Array.from(document.querySelectorAll('.addon-link')).map((c) => c.textContent),
    out: document.querySelectorAll('.flow-body a[href], .addon-link button').length,
    details: Array.from(document.querySelectorAll('details.addon-more')).map((d) => d.id + ':' + d.querySelector('summary').textContent),
    count: document.querySelector('.flow-count').textContent,
    next: document.querySelector('[data-act="next"]').textContent,
    leak: /nutrition\.coach@|frontdesk\.downtown@/.test(document.documentElement.innerHTML),
  }));
  check('add-ons step: "Want any extras?" at Koda Downtown, its three request add-ons to pick (Add it, aria-pressed, named for screen readers), More details by id, "Skip — no add-ons"',
    step.title === 'Want any extras?' && /^Optional extras at Koda Downtown\. Nothing is charged here: we pass on what you add when you create your account, and they’ll reach out about details\. You can also add them later from Profile › Add-ons\.$/.test(step.lead) &&
    step.toggles.join('|') === 'recovery-pass:false:Add Recovery pass (sauna + cold plunge), all 6 weeks:Add it|nutrition-coaching:false:Add 1-on-1 nutrition coaching:Add it|open-gym:false:Add Extra open-gym sessions:Add it' &&
    step.details.join('|') === 'addon-recovery-pass:More details about Recovery pass (sauna + cold plunge), all 6 weeks|addon-nutrition-coaching:More details about 1-on-1 nutrition coaching' &&
    step.count === '7 of 8' && step.next === 'Skip — no add-ons' && !step.leak, JSON.stringify(step).slice(0, 900));
  check('add-ons step: the massage (a booking link) is only listed, under "Also at Downtown", with no button or link out',
    step.also === 'Also at Downtown' && step.alsoNote === 'Book these after you join, from Profile › Add-ons.' && step.linkCards.length === 1 && /^Massage, 30 minutes\$45 per sessionBook a time with the gym’s massage therapist\.$/.test(step.linkCards[0]) && step.out === 0, JSON.stringify({ also: step.also, note: step.alsoNote, cards: step.linkCards, out: step.out }));
  await p21.click('#addon-nutrition-coaching summary');
  await p21.click('[data-act="addon-toggle"][data-key="nutrition-coaching"]');
  const picked = await p21.evaluate(() => {
    const b = document.querySelector('[data-act="addon-toggle"][data-key="nutrition-coaching"]');
    return { pressed: b.getAttribute('aria-pressed'), text: b.textContent, focused: document.activeElement === b, open: document.getElementById('addon-nutrition-coaching').open, next: document.querySelector('[data-act="next"]').textContent, draft: JSON.parse(localStorage.getItem('res27.draft') || '{}').addOns };
  });
  check('add-ons step: Add it turns to Added (aria-pressed, focus kept on it, its More details still open), saved with the sign-up, and the footer says Continue',
    picked.pressed === 'true' && picked.text === 'Added' && picked.focused && picked.open && picked.next === 'Continue' && JSON.stringify(picked.draft) === '["nutrition-coaching"]', JSON.stringify(picked));
  await p21.screenshot({ path: path.join(OUT, 'paylink-02-addons-step.png'), fullPage: true });
  await p21.click('[data-act="next"]');
  await p21.waitForSelector('.review-sec');
  const rev = await reviewRows(p21);
  check('Review: a member at $99, paid in Koda Downtown’s PushPress with the Pay Note; the Add-ons row (sent when the account is made); no coaches anywhere',
    rev.rows['Joining as'] === 'Current Koda member$99 · pay in Koda Downtown’s PushPress' + DOWNTOWN_NOTE && rev.rows['Add-ons'] === '1-on-1 nutrition coaching · $125 for 6 weeksSent when you create your account. Nothing is charged here.' &&
    rev.addonsEdit && !rev.rows.Coaches && rev.lead === 'You can change your checklist and shirt any time after you join.', JSON.stringify(rev));
  await p21.click('[data-act="next"]');
  await p21.waitForSelector('#sheet', { timeout: 15000 });
  const welcome = await p21.evaluate(() => {
    const s = document.getElementById('sheet'), a = s.querySelector('.pushpress-step a[data-pushpress]');
    return { text: s.textContent, href: a && a.getAttribute('href'), target: a && a.getAttribute('target'), rel: a && a.getAttribute('rel'), label: a && a.textContent, note: (s.querySelector('.pushpress-step .pay-note') || {}).textContent || '', addons: (s.querySelector('.addons-sent') || {}).textContent || '' };
  });
  check('welcome: "One more step" pays in Koda Downtown’s PushPress: "Pay in PushPress" (a Pay Note gives the total), a new tab, the note, "Already paid in PushPress?"',
    /One more step: pay your \$99 in Koda Downtown’s PushPress\./.test(welcome.text) && welcome.href === DOWNTOWN_LINK && welcome.target === '_blank' && welcome.rel === 'noopener' &&
    welcome.label === 'Pay in PushPress (opens in a new tab)' && welcome.note === DOWNTOWN_NOTE && /Already paid in PushPress\? You’re all set\./.test(welcome.text), JSON.stringify(welcome).slice(0, 600));
  check('welcome: "Add-ons: we’ve sent your request for 1-on-1 nutrition coaching. You’ll hear back by email."', /Add-ons: we’ve sent your request for 1-on-1 nutrition coaching\. You’ll hear back by email\./.test(welcome.addons), welcome.addons);
  await p21.screenshot({ path: path.join(OUT, 'paylink-03-welcome.png'), fullPage: true });
  const dana = await row('dana.paylink@example.com');
  const danaReqs = await reqTab('dana.paylink@example.com');
  const danaMail = (await get('/dev/emails')).filter((m) => /Add-on request/.test(m.subject));
  check('the sign-up on the sheet: Payment PushPress, Price 99, Paid blank; its add-on request row; an email to that add-on’s own Notify Email, and a copy to the gym’s owner',
    dana.Payment === 'PushPress' && Number(dana.Price) === 99 && String(dana.Paid === undefined || dana.Paid === null ? '' : dana.Paid) === '' && danaReqs.length === 1 && danaReqs[0]['Add-on'] === '1-on-1 nutrition coaching' &&
    danaMail.map((m) => m.to).join() === 'nutrition.coach@example.com,hello.downtown@example.com' && !/Just so you know/.test(danaMail[0].htmlBody) && /Just so you know: this also went to the person who runs it, and they’ll reach out to Dana\./.test(danaMail[1].htmlBody), JSON.stringify({ payment: dana.Payment, price: dana.Price, paid: dana.Paid, requests: danaReqs.length, mails: danaMail.length, toNotify: danaMail.map((m) => m.to === 'nutrition.coach@example.com') }));

  // (2) Signed in at Downtown before Day 1: Today's PushPress card, the one-team gym, the Profile.
  await p21.click('[data-act="close-sheet"]');
  await p21.waitForSelector('.pushpress-card');
  const todayCard = await p21.evaluate(() => { const c = document.querySelector('.pushpress-card'), a = c.querySelector('a[data-pushpress]'); return { text: c.textContent, href: a && a.getAttribute('href'), paid: !!c.querySelector('[data-act="paid-link"]'), rail: (document.querySelector('.rail') || {}).textContent || '', side: (document.querySelector('.side-user') || {}).textContent || '' }; });
  check('Today before Day 1: "Pay in PushPress." with the button and the Pay Note, and "I’ve paid"',
    /^Pay in PushPress\. If you haven’t yet, pay your \$99 in Koda Downtown’s PushPress\./.test(todayCard.text) && todayCard.text.indexOf(DOWNTOWN_NOTE) > 0 && todayCard.href === DOWNTOWN_LINK && todayCard.paid, JSON.stringify(todayCard).slice(0, 400));
  check('one-team gym: the sidebar says Team Downtown; the side panel has Team Downtown and no "Coach: Assigned soon" (Downtown lists no coaches)',
    /Team Downtown/.test(todayCard.side) && /TeamDowntown/.test(todayCard.rail) && !/Coach|Assigned soon/.test(todayCard.rail), JSON.stringify({ side: todayCard.side, rail: todayCard.rail }));
  await p21.screenshot({ path: path.join(OUT, 'paylink-04-today.png'), fullPage: true });
  await p21.click('[data-act="paid-link"]');
  await wait(200);
  const putAway = await p21.evaluate(() => ({ card: !!document.querySelector('.pushpress-card'), marks: Object.keys(JSON.parse(localStorage.getItem('res27.paidLink') || '{}')).length, focus: document.activeElement && (document.activeElement.id || document.activeElement.tagName), toast: (document.querySelector('.toast') || {}).textContent || '' }));
  check('"I’ve paid": focus goes to the checklist heading where the card was, not the top of the page, and the toast says the button stays on the Profile',
    putAway.focus === 'previewHead' && putAway.toast === 'Thanks! The PushPress button stays on your Profile.', JSON.stringify(putAway));
  await p21.reload();
  await p21.waitForSelector('.hero');
  check('"I’ve paid" puts the reminder away on this phone (res27.paidLink, per person), and it stays away after a reload', !putAway.card && putAway.marks === 1 && !(await p21.$('.pushpress-card')), JSON.stringify(putAway));
  await p21.click('.tabbar a[href="#/profile"]');
  await p21.waitForSelector('.pushpress-pay');
  const plProf = await p21.evaluate(() => {
    const b = document.querySelector('.pushpress-pay .badge');
    return { badge: b.textContent, warn: b.classList.contains('badge-warn'), button: ((document.querySelector('.pushpress-pay a[data-pushpress]') || {}).textContent || ''), card: document.querySelector('.pushpress-pay').textContent,
      chips: Array.from(document.querySelectorAll('.chips .badge')).map((x) => x.textContent), addRow: (document.querySelector('.list-row[href="#/addons"]') || {}).textContent || '' };
  });
  check('Profile: Payment has a neutral "PushPress" badge (not Pending), the button and the note; the Team Downtown badge; an Add-ons row, "1 requested"',
    plProf.badge === 'PushPress' && !plProf.warn && /^Pay in PushPress/.test(plProf.button) && plProf.card.indexOf(DOWNTOWN_NOTE) > 0 && /Already paid in PushPress\? You’re all set\./.test(plProf.card) && plProf.chips.indexOf('Team Downtown') >= 0 && plProf.addRow === 'Add-ons1 requested', JSON.stringify(plProf).slice(0, 500));

  // (3) The Add-ons page, from the Profile row on a phone: Your requests first, then the gym's add-ons.
  await p21.click('.list-row[href="#/addons"]');
  await p21.waitForSelector('.addon-reqs');
  const plPage = await p21.evaluate(() => {
    const ext = document.querySelector('.addon a[target="_blank"]');
    return {
      tab: (document.querySelector('.tabbar .tab.is-on') || {}).textContent || '', back: !!document.querySelector('a.phone-only[href="#/profile"]'), title: document.querySelector('.page-title').textContent,
      secs: Array.from(document.querySelectorAll('.addon-sec')).map((h) => h.textContent), mine: Array.from(document.querySelectorAll('.addon-reqs .list-row')).map((r) => r.textContent),
      asks: Array.from(document.querySelectorAll('[data-act="addon-ask"]')).map((b) => b.dataset.key + ':' + b.textContent), done: Array.from(document.querySelectorAll('.addon-done')).map((d) => d.dataset.done + ':' + d.textContent),
      link: ext ? { href: ext.getAttribute('href'), rel: ext.getAttribute('rel'), text: ext.textContent, icon: !!ext.querySelector('svg[aria-hidden="true"]') } : null,
      leak: /nutrition\.coach@|frontdesk\.downtown@/.test(document.documentElement.innerHTML),
    };
  });
  check('Add-ons page from the Profile (phone): the Profile tab lit, a "Profile" back link, "Your requests" first: requested Dec 20, the answer by email, cancel by emailing the gym',
    /Profile/.test(plPage.tab) && plPage.back && plPage.title === 'Add-ons' && plPage.secs.join('|') === 'Your requests|Extras at Downtown' && plPage.mine.length === 1 &&
    plPage.mine[0] === '1-on-1 nutrition coaching · $125 for 6 weeksRequested Dec 20 · You’ll hear back by email. To cancel, email hello.downtown@example.com.', JSON.stringify({ tab: plPage.tab, back: plPage.back, title: plPage.title, secs: plPage.secs, mine: plPage.mine }).slice(0, 600));
  check('Add-ons page: request cards with their button (named for screen readers), the requested one says so; the massage opens its booking page in a new tab (external icon, "opens in a new tab"); no provider address on the page',
    plPage.asks.join('|') === 'recovery-pass:Request it: Recovery pass (sauna + cold plunge), all 6 weeks|open-gym:Request it: Extra open-gym sessions' && plPage.done.join('|') === 'nutrition-coaching:Requested Dec 20' &&
    plPage.link && plPage.link.href === 'https://dev-massage.example.com/book' && plPage.link.rel === 'noopener' && plPage.link.text === 'Book a massage: Massage, 30 minutes (opens in a new tab)' && plPage.link.icon && !plPage.leak, JSON.stringify({ asks: plPage.asks, done: plPage.done, link: plPage.link, leak: plPage.leak }).slice(0, 700));
  await p21.click('[data-act="addon-ask"][data-key="recovery-pass"]');
  const ask = await p21.evaluate(() => ({ text: (document.querySelector('.addon-confirm') || {}).textContent || '', focused: !!document.activeElement && document.activeElement.dataset.act === 'addon-send' && document.activeElement.dataset.key === 'recovery-pass' }));
  check('Request it: "Send a request for …? $99. You’ll hear back by email at … Nothing is charged in the app." on the card, focus on Send request',
    ask.text === 'Send a request for Recovery pass (sauna + cold plunge), all 6 weeks? $99. You’ll hear back by email at dana.paylink@example.com. Nothing is charged in the app.Send requestCancel' && ask.focused, JSON.stringify(ask));
  await p21.screenshot({ path: path.join(OUT, 'paylink-05-addons-confirm.png'), fullPage: true });
  await p21.click('[data-act="addon-cancel"]');
  const backOut = await p21.evaluate(() => ({ open: !!document.querySelector('.addon-confirm'), focused: !!document.activeElement && document.activeElement.dataset.act === 'addon-ask' && document.activeElement.dataset.key === 'recovery-pass' }));
  check('Cancel closes it with focus back on its button, and nothing is sent', !backOut.open && backOut.focused && (await reqTab('dana.paylink@example.com')).length === 1, JSON.stringify(backOut));
  await p21.click('[data-act="addon-ask"][data-key="recovery-pass"]');
  await p21.click('[data-act="addon-send"][data-key="recovery-pass"]');
  await p21.waitForSelector('.addon-done[data-done="recovery-pass"]');
  const sent = await p21.evaluate(() => ({ toast: (document.querySelector('.toast') || {}).textContent || '', done: document.querySelector('.addon-done[data-done="recovery-pass"]').textContent, focused: !!document.activeElement && document.activeElement.dataset.done === 'recovery-pass', mine: document.querySelectorAll('.addon-reqs .list-row').length }));
  check('Send request: "Request sent", the card says Requested Dec 20 (focus on it), Your requests has both, and the sheet has the row',
    sent.toast === 'Request sent' && sent.done === 'Requested Dec 20' && sent.focused && sent.mine === 2 && (await reqTab('dana.paylink@example.com')).length === 2, JSON.stringify(sent));
  await p21.screenshot({ path: path.join(OUT, 'paylink-06-addons-requested.png'), fullPage: true });

  // (4) The one-team Leaderboard and the Ask box at a gym with no coaches.
  await p21.click('.tabbar a[href="#/leaderboard"]');
  await p21.waitForSelector('.lb-you');
  const lb = await p21.evaluate(() => ({ line: document.querySelector('.lb-you-name > span').textContent, place: !!document.querySelector('.lb-place'), one: (document.querySelector('.lb-oneteam') || {}).textContent || '', standings: /Team standings/.test(document.querySelector('.main').textContent) }));
  check('Leaderboard at a one-team gym: "Team Downtown · everyone at Koda Downtown", no team place, and in place of Team standings: "Everyone at Koda Downtown is one team."',
    lb.line === 'Team Downtown · everyone at Koda Downtown' && !lb.place && /^Everyone at Koda Downtown is one team\. See how it stacks up under All gyms\.See all gyms$/.test(lb.one) && !lb.standings, JSON.stringify(lb));
  await p21.screenshot({ path: path.join(OUT, 'paylink-07-leaderboard-one-team.png'), fullPage: true });
  await p21.click('.lb-oneteam [data-act="board-scope"]');
  await p21.waitForSelector('.lb-gyms');
  const scoped = await p21.evaluate(() => ({ on: (document.querySelector('.lb-scope .is-on') || {}).textContent, focused: !!document.activeElement && document.activeElement.dataset.scope === 'all' }));
  check('…its button switches to All gyms (focus on the All gyms toggle)', scoped.on === 'All gyms' && scoped.focused, JSON.stringify(scoped));
  await p21.evaluate(() => { location.hash = '#/faqs'; });
  await p21.waitForSelector('.ask-card');
  const askWhere = await p21.textContent('.ask-card p');
  check('Ask a question at a gym with no coaches: "It goes straight to Koda Downtown by email."', /^It goes straight to Koda Downtown by email\. They’ll reply to dana\.paylink@example\.com\.$/.test(askWhere), askWhere);
  // Kevin's PushPress double-pay guard: someone paying by PushPress isn't re-priced by a move.
  await p21.goto(asUrl('dana.paylink@example.com', '#/edit/gym'));
  await p21.waitForSelector('.gym-paid-note');
  const guard = await p21.textContent('.gym-paid-note');
  await p21.click('[data-act="pick-gym"][data-id="norman"]');
  check('gym picker, a PushPress payer: "Already paid in Koda Downtown’s PushPress? You’re all set: we’ll sort it out." and no new price for Norman',
    guard.trim() === 'Already paid in Koda Downtown’s PushPress? You’re all set: we’ll sort it out.' && !(await p21.$('.gym-price-note')), guard);
  await c21.close();

  // (5) Desktop: the Add-ons item in the sidebar, lit on its page.
  const c22 = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p22 = watch(await c22.newPage());
  await p22.goto(asUrl('dana.paylink@example.com', '#/addons'));
  await p22.waitForSelector('.addon-reqs');
  const deskAdd = await p22.evaluate(() => ({ items: Array.from(document.querySelectorAll('.sidebar .nav-item span:not(.od-badge)')).map((s) => s.textContent.trim()), on: (document.querySelector('.sidebar .nav-item.is-on') || {}).textContent }));
  check('desktop sidebar: an Add-ons item before Profile at a gym with add-ons, lit on its page', deskAdd.items.join(',') === 'Today,Leaderboard,Nutrition,Koda Cookbook,Videos,FAQs,Add-ons,Profile' && /Add-ons/.test(deskAdd.on || ''), JSON.stringify(deskAdd));
  await p22.screenshot({ path: path.join(OUT, 'paylink-08-desktop-addons.png'), fullPage: true });
  // An add-on taken off since the page loaded: the request is refused, its card goes, and focus
  // lands on the page's title through both repaints (the refusal, then the fresh data).
  const ghostMe = async (route) => {
    if (!/"action":"me"/.test(route.request().postData() || '')) return route.fallback();
    const res = await route.fetch();
    const data = await res.json();
    data.me.config.gyms.filter((g) => g.id === 'downtown')[0].addOns.push({ key: 'ghost-pass', name: 'Ghost pass', price: '$10', who: 'Everyone', link: '', button: 'Request it', summary: 'Gone soon.', details: [], kind: 'request' });
    return route.fulfill({ response: res, json: data });
  };
  await p22.route('**/api', ghostMe);
  await p22.goto(asUrl('dana.paylink@example.com', '#/addons'));
  await p22.waitForSelector('[data-act="addon-ask"][data-key="ghost-pass"]');
  await p22.click('[data-act="addon-ask"][data-key="ghost-pass"]');
  await p22.unroute('**/api', ghostMe);
  await p22.click('[data-act="addon-send"][data-key="ghost-pass"]');
  await p22.waitForSelector('.toast.is-error');
  await p22.waitForFunction(() => !document.querySelector('[data-key="ghost-pass"]'));
  await wait(300);
  const gone = await p22.evaluate(() => ({ toast: (document.querySelector('.toast') || {}).textContent || '', focus: document.activeElement && (document.activeElement.id || document.activeElement.tagName), cards: document.querySelectorAll('.addon-list .card').length }));
  check('an add-on taken off since the page loaded: "That add-on isn’t offered any more.", its card gone after the fresh data, and focus on the Add-ons title (not lost to the page)',
    gone.toast === 'That add-on isn’t offered any more.' && gone.focus === 'addonsTitle' && gone.cards === 4 && (await reqTab('dana.paylink@example.com')).length === 2, JSON.stringify(gone));
  await c22.close();

  // (6) A remote spot at Norman (a Pay Link, no Pay Note, no add-ons): nothing to pick, "$99 by
  // PushPress", "Pay $99 in PushPress". The page here was loaded with an add-on Norman has since
  // taken off: the sign-up is refused (code addons), and the page reloads the gym's add-ons.
  const c23 = await phone();
  const p23 = watch(await c23.newPage());
  const ghost = async (route) => {
    if (!/"action":"config"/.test(route.request().postData() || '')) return route.fallback();
    const res = await route.fetch();
    const data = await res.json();
    data.config.gyms.filter((g) => g.id === 'norman')[0].addOns = [{ key: 'ghost-pass', name: 'Ghost pass', price: '$10', who: 'Everyone', link: '', button: 'Request it', summary: 'Gone soon.', details: [], kind: 'request' }];
    return route.fulfill({ response: res, json: data });
  };
  await p23.route('**/api', ghost);
  await p23.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=norman#/'));
  await p23.waitForSelector('[data-type="remote"]');
  await p23.click('[data-type="remote"]');
  await gymStep(p23, 'norman');
  await p23.waitForSelector('.pushpress-box');
  const rStep = await p23.evaluate(() => ({ text: document.querySelector('.flow-body').textContent, methods: document.querySelectorAll('[data-act="pay"]').length, links: document.querySelectorAll('.flow-body a[href]').length, next: document.querySelector('[data-act="next"]').disabled }));
  check('pay-link gym, remote: no ways to pay to pick, the same PushPress box with the remote $99, no link out, no "confirmed once we see your payment"',
    rStep.methods === 0 && rStep.links === 0 && !rStep.next && /Pay in PushPressKoda Norman takes the \$99 in its PushPress\. You’ll get the button as soon as you create your account\. Already paid there\? You’re all set\.$/.test(rStep.text) && !/confirmed once we see your payment/.test(rStep.text), JSON.stringify(rStep).slice(0, 400));
  await p23.screenshot({ path: path.join(OUT, 'paylink-09-remote-price.png'), fullPage: true });
  await p23.click('[data-act="next"]');
  await joinDetails(p23, 'Remy', 'remy.paylink@example.com');
  await p23.waitForSelector('[data-act="addon-toggle"][data-key="ghost-pass"]');
  await p23.click('[data-act="addon-toggle"][data-key="ghost-pass"]');
  await p23.click('[data-act="next"]');
  await p23.waitForSelector('.review-sec');
  const rRev = await reviewRows(p23);
  check('Review (remote): "$99 by PushPress"', rRev.rows['Joining as'] === 'Remote participant$99 by PushPress' && /Ghost pass/.test(rRev.rows['Add-ons'] || ''), JSON.stringify(rRev.rows));
  await p23.unroute('**/api', ghost);
  await p23.click('[data-act="next"]');
  await p23.waitForSelector('.form-error');
  await p23.waitForFunction(() => /#\/join\/review$/.test(location.hash) && !document.querySelector('.review-row [data-step="addons"]'));
  const plRefused = await p23.evaluate(() => ({ error: document.querySelector('.form-error').textContent, hash: location.hash, draft: JSON.parse(localStorage.getItem('res27.draft') || '{}').addOns, count: document.querySelector('.flow-count').textContent, signedIn: !!localStorage.getItem('res27.token') }));
  check('an add-on taken off since the page loaded: the sign-up is refused ("The add-ons at Norman just changed…"), the gym’s add-ons reload, the pick is dropped, back on Review (Norman has no Add-ons step now)',
    /^The add-ons at Norman just changed\. Take another look, then tap Create my account again\.$/.test(plRefused.error) && JSON.stringify(plRefused.draft) === '[]' && plRefused.count === '7 of 7' && !plRefused.signedIn, JSON.stringify(plRefused));
  await p23.click('[data-act="next"]');
  await p23.waitForSelector('#sheet', { timeout: 15000 });
  const rWelcome = await p23.evaluate(() => { const s = document.getElementById('sheet'), a = s.querySelector('.pushpress-step a[data-pushpress]'); return { text: s.textContent, href: a && a.getAttribute('href'), label: a && a.textContent, note: !!s.querySelector('.pay-note'), addons: !!s.querySelector('.addons-sent') }; });
  const remyRow = await row('remy.paylink@example.com');
  check('…then it goes through: the welcome’s "Pay $99 in PushPress" (no Pay Note at Norman), Type Remote, Payment PushPress, Price 99, no add-on rows',
    /One more step: pay your \$99 in Koda Norman’s PushPress\./.test(rWelcome.text) && rWelcome.href === 'https://dev-norman.pushpress.com/landing/resolutions-2027' && rWelcome.label === 'Pay $99 in PushPress (opens in a new tab)' && !rWelcome.note && !rWelcome.addons &&
    remyRow.Type === 'Remote' && remyRow.Payment === 'PushPress' && Number(remyRow.Price) === 99 && (await reqTab('remy.paylink@example.com')).length === 0, JSON.stringify({ welcome: rWelcome, type: remyRow.Type, payment: remyRow.Payment, price: remyRow.Price }).slice(0, 500));
  await p23.screenshot({ path: path.join(OUT, 'paylink-10-remote-welcome.png'), fullPage: true });
  await c23.close();

  // (6b) A member's page loaded before Norman's Pay Link went in (no Pay Link and no Member Price
  // then, so no price step): the sign-up is refused (code reload), and the page reloads the gym
  // itself and shows its new PushPress price step, with the answers kept.
  const c24 = await phone();
  const p24 = watch(await c24.newPage());
  const staleGym = async (route) => {
    if (!/"action":"config"/.test(route.request().postData() || '')) return route.fallback();
    const res = await route.fetch();
    const data = await res.json();
    Object.assign(data.config.gyms.filter((g) => g.id === 'norman')[0], { payLink: '', payNote: '', memberPrice: 0 });
    return route.fulfill({ response: res, json: data });
  };
  await p24.route('**/api', staleGym);
  await p24.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=norman#/'));
  await p24.waitForSelector('[data-type="member"]');
  await p24.click('[data-type="member"]');
  await gymStep(p24, 'norman');
  await joinDetails(p24, 'Noel', 'noel.paylink@example.com');
  await p24.waitForSelector('.review-sec');
  await p24.unroute('**/api', staleGym);
  await p24.click('[data-act="next"]');
  await p24.waitForFunction(() => /#\/join\/payment$/.test(location.hash) && !!document.querySelector('.pushpress-box'));
  const staleStep = await p24.evaluate(() => ({ error: (document.querySelector('.form-error') || {}).textContent || '', box: document.querySelector('.pushpress-box').textContent, count: document.querySelector('.flow-count').textContent, draft: JSON.parse(localStorage.getItem('res27.draft') || '{}').first, signedIn: !!localStorage.getItem('res27.token') }));
  check('a page from before the gym’s Pay Link went in: the sign-up is refused, the page reloads the gym itself (no "Reload the page") and shows the new price step: "Koda Norman takes the $99 in its PushPress", answers kept',
    staleStep.error === 'How Norman takes payment just changed. Take another look, then tap Create my account again.' && /^Pay in PushPressKoda Norman takes the \$99 in its PushPress\./.test(staleStep.box) &&
    staleStep.count === '2 of 7' && staleStep.draft === 'Noel' && !staleStep.signedIn, JSON.stringify(staleStep));
  await p24.click('[data-act="next"]');
  await p24.waitForSelector('.review-sec');
  const noelRev = await reviewRows(p24);
  check('…Continue goes straight back to Review: "$99 · pay in Koda Norman’s PushPress" (no Pay Note at Norman)', noelRev.rows['Joining as'] === 'Current Koda member$99 · pay in Koda Norman’s PushPress' && !noelRev.rows['Add-ons'], JSON.stringify(noelRev.rows));
  await p24.click('[data-act="next"]');
  await p24.waitForSelector('#sheet', { timeout: 15000 });
  const noelRow = await row('noel.paylink@example.com');
  check('…and then it goes through: Type Member, Payment PushPress, Price 99', noelRow.Type === 'Member' && noelRow.Payment === 'PushPress' && Number(noelRow.Price) === 99, JSON.stringify({ type: noelRow.Type, payment: noelRow.Payment, price: noelRow.Price }));
  await c24.close();

  // (6c) Native includes an InBody scan (Kevin, 12/9/2026: "just write that an inbody scan is included.
  // Don't say that we'll reach out to set up a time. Don't even have a button"): shown first, with
  // nothing to tap, at sign-up, on Review and on the Add-ons page; nobody is emailed about it.
  const c24n = await phone();
  const p24n = watch(await c24n.newPage());
  await p24n.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=native#/'));
  await p24n.waitForSelector('[data-type="member"]');
  await p24n.click('[data-type="member"]');
  await gymStep(p24n, 'native');
  await joinDetails(p24n, 'Nell', 'nell.included@example.com');
  await p24n.waitForSelector('.addon-incl');
  const stepCards = () => p24n.evaluate(() => ({
    lead: document.querySelector('.flow-body .lead').textContent,
    cards: Array.from(document.querySelectorAll('.flow-body .addon')).map((c) => c.textContent + ' [' + Array.from(c.querySelectorAll('button, a')).map((b) => b.textContent).join() + ']'),
    tick: !!document.querySelector('.addon-incl .addon-price.is-in svg'), next: document.querySelector('[data-act="next"]').textContent,
  }));
  const inc = await stepCards();
  check('add-ons step at Native: "InBody scan · Included" first, with no button; the recovery pass under it with Add it; Continue, not "Skip — no add-ons"',
    inc.cards.length === 2 && inc.cards[0] === 'InBody scanIncludedAn InBody body-composition scan at Koda Native is included in your challenge. []' && inc.tick && /^Recovery pass .*\[Add it\]$/.test(inc.cards[1]) && inc.next === 'Continue', JSON.stringify(inc));
  await p24n.screenshot({ path: path.join(OUT, 'included-01-step.png'), fullPage: true });
  // A gym with only included extras: nothing to pick, so nothing to skip, and no talk of passing anything on.
  const onlyIncluded = async (route) => {
    if (!/"action":"config"/.test(route.request().postData() || '')) return route.fallback();
    const res = await route.fetch();
    const data = await res.json();
    const n = data.config.gyms.filter((g) => g.id === 'native')[0];
    n.addOns = n.addOns.filter((a) => a.kind === 'included');
    return route.fulfill({ response: res, json: data });
  };
  await p24n.route('**/api', onlyIncluded);
  await p24n.reload();
  await p24n.waitForFunction(() => document.querySelectorAll('.flow-body .addon').length === 1);
  const only = await stepCards();
  check('…and where that’s all there is: "Optional extras at Koda Native." and Continue, not Skip', only.lead === 'Optional extras at Koda Native.' && only.next === 'Continue' && /^InBody scanIncluded/.test(only.cards[0]), JSON.stringify(only));
  await p24n.unroute('**/api', onlyIncluded);
  await p24n.reload();
  await p24n.waitForFunction(() => document.querySelectorAll('.flow-body .addon').length === 2);
  await p24n.click('[data-act="next"]');
  await p24n.waitForSelector('.review-sec');
  const incRev = await reviewRows(p24n);
  check('Review: "Add-ons: InBody scan · Included", with nothing said to be sent', incRev.rows['Add-ons'] === 'InBody scan · Included', JSON.stringify(incRev.rows));
  await p24n.fill('[data-field="password"]', 'koda2027'); // (asked again after the reload)
  await p24n.click('[data-act="next"]');
  await p24n.waitForSelector('#sheet', { timeout: 15000 });
  const incSheet = await p24n.evaluate(() => ({ addons: !!document.querySelector('#sheet .addons-sent'), text: document.getElementById('sheet').textContent }));
  check('…signed up: no request, no row and no email about it', !incSheet.addons && !/InBody/.test(incSheet.text) && (await reqTab('nell.included@example.com')).length === 0 && !(await get('/dev/emails')).some((m) => /InBody/.test(m.subject + m.htmlBody)), incSheet.text.slice(0, 300));
  await p24n.click('[data-act="close-sheet"]');
  await p24n.goto(asUrl('nell.included@example.com', '#/addons'));
  await p24n.waitForSelector('.addon-list');
  const incPage = await p24n.evaluate(() => ({ cards: Array.from(document.querySelectorAll('.addon-list .addon')).map((c) => c.textContent + ' [' + c.querySelectorAll('button, a').length + ']'), secs: Array.from(document.querySelectorAll('.addon-sec')).map((h) => h.textContent).join() }));
  check('Add-ons page: the InBody scan first, only saying it’s included', incPage.secs === 'Extras at Native' && incPage.cards[0] === 'InBody scanIncludedAn InBody body-composition scan at Koda Native is included in your challenge. [0]' && incPage.cards.length === 2 && /\[1\]$/.test(incPage.cards[1]), JSON.stringify(incPage));
  await p24n.screenshot({ path: path.join(OUT, 'included-02-page.png'), fullPage: true });
  await c24n.close();

  // (7) A remote spot at Downtown doesn't see its Members-only add-on; a member moving to Downtown
  // from Iron View is told its price there and that they're on Team Downtown.
  const rae = await api({ action: 'register', gym: 'downtown', memberType: 'remote', payment: 'pushpress', price: 99, first: 'Rae', last: 'Paylink', email: 'rae.paylink@example.com', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  await signUp('ironview', 'Milo', 'milo.paylink@example.com', 'Thunder');
  const c25 = await phone();
  const p25 = watch(await c25.newPage());
  await p25.goto(asUrl('rae.paylink@example.com', '#/addons'));
  await p25.waitForSelector('.addon-list');
  const raeKeys = await p25.evaluate(() => Array.from(document.querySelectorAll('.addon-list .card')).map((c) => { const b = c.querySelector('[data-act="addon-ask"]'); return b ? b.dataset.key : c.querySelector('.addon-name').textContent; }));
  check('a remote spot at Downtown: the Members-only add-on (extra open-gym sessions) isn’t offered', rae.ok && raeKeys.indexOf('open-gym') < 0 && raeKeys.indexOf('recovery-pass') >= 0 && raeKeys.indexOf('nutrition-coaching') >= 0 && raeKeys.length === 3, JSON.stringify(raeKeys));
  await p25.goto(asUrl('milo.paylink@example.com', '#/edit/gym'));
  await p25.waitForSelector('.gym-tile');
  await p25.click('[data-act="pick-gym"][data-id="downtown"]');
  const moveNote = await p25.textContent('.gym-price-note');
  check('gym picker, a member moving to a pay-link gym: "At Koda Downtown, Resolutions is $99 for members, paid in its PushPress."', moveNote.trim() === 'At Koda Downtown, Resolutions is $99 for members, paid in its PushPress.', moveNote);
  await p25.click('[data-act="save-edit"]');
  await p25.waitForSelector('.toast');
  const plMoveToast = await p25.textContent('.toast');
  const milo = await row('milo.paylink@example.com');
  check('saving the move into a one-team gym: "Your team was Iron View’s, so it’s cleared. You’re on Team Downtown now."; the sheet: Price 99, Payment PushPress, Team blank',
    plMoveToast === 'Saved. Your gym is Koda Downtown. Your team was Iron View’s, so it’s cleared. You’re on Team Downtown now.' && Number(milo.Price) === 99 && milo.Payment === 'PushPress' && !String(milo.Team || ''), JSON.stringify({ toast: plMoveToast, price: milo.Price, payment: milo.Payment, team: milo.Team }));
  await c25.close();

  // (8) A gym offering eleven request add-ons (as this page sees Norman's): a sign-up picks up to
  // ten, the server's limit, and the eleventh says so, rather than the server refusing Create my
  // account with "just changed" again and again (review, 12/8/2026).
  const c26 = await phone();
  const p26 = watch(await c26.newPage());
  const eleven = async (route) => {
    if (!/"action":"config"/.test(route.request().postData() || '')) return route.fallback();
    const res = await route.fetch();
    const data = await res.json();
    data.config.gyms.filter((g) => g.id === 'norman')[0].addOns = Array.from({ length: 11 }, (_, i) => ({ key: 'extra-' + i, name: 'Extra ' + i, price: '$' + (10 + i), who: 'Everyone', link: '', button: 'Request it', summary: '', details: [], kind: 'request' }));
    return route.fulfill({ response: res, json: data });
  };
  await p26.route('**/api', eleven);
  await p26.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=norman#/'));
  await p26.waitForSelector('[data-type="member"]');
  await p26.click('[data-type="member"]');
  await gymStep(p26, 'norman');
  await p26.waitForSelector('.pushpress-box');
  await p26.click('[data-act="next"]');
  await joinDetails(p26, 'Tina', 'tina.paylink@example.com');
  await p26.waitForSelector('[data-act="addon-toggle"][data-key="extra-10"]');
  for (let i = 0; i < 11; i++) await p26.click(`[data-act="addon-toggle"][data-key="extra-${i}"]`);
  const capped = await p26.evaluate(() => ({
    pressed: Array.from(document.querySelectorAll('[data-act="addon-toggle"][aria-pressed="true"]')).map((b) => b.dataset.key),
    toast: (document.querySelector('.toast') || {}).textContent || '',
    focused: !!document.activeElement && document.activeElement.dataset.key === 'extra-10',
    draft: JSON.parse(localStorage.getItem('res27.draft') || '{}').addOns,
    next: document.querySelector('[data-act="next"]').textContent,
  }));
  check('eleven request add-ons at a gym: ten can be picked; the eleventh stays off with focus on it, and "You can ask for up to 10 add-ons when you sign up. Add more later from Profile › Add-ons."',
    capped.pressed.length === 10 && capped.pressed.indexOf('extra-10') < 0 && capped.draft.length === 10 && capped.focused && capped.next === 'Continue' &&
    capped.toast === 'You can ask for up to 10 add-ons when you sign up. Add more later from Profile › Add-ons.', JSON.stringify(capped));
  await p26.click('[data-act="addon-toggle"][data-key="extra-0"]');
  await p26.click('[data-act="addon-toggle"][data-key="extra-10"]');
  const swapped = await p26.evaluate(() => JSON.parse(localStorage.getItem('res27.draft') || '{}').addOns);
  check('…taking one off makes room for another', swapped.length === 10 && swapped.indexOf('extra-0') < 0 && swapped.indexOf('extra-10') >= 0, JSON.stringify(swapped));
  await p26.unroute('**/api', eleven);
  await c26.close();

  // ---------------------------------------------------------------- no web links in names (1.7.1, 12/10/2026)
  // The welcome email goes to whatever address is typed, with the name typed: so a name with a web
  // link, an email address or a phone number in it is stopped where it's typed, as on the server.
  const RULE = 'Just a name here: no web links or phone numbers. After a period, add a space, like “St. John”.';
  const nameErrs = (p) => p.evaluate(() => {
    const at = (f) => { const el = document.querySelector('[data-field="' + f + '"]'); const e = el && el.closest('.field').querySelector('.error, .field-error, .err'); return el ? { bad: el.classList.contains('is-invalid'), text: el.closest('.field').textContent.replace((el.closest('.field').querySelector('.label') || {}).textContent || '', '').trim(), err: !!e } : null; };
    return { hash: location.hash, first: at('first'), last: at('last'), email: at('email'), wide: document.documentElement.scrollWidth > screen.width };
  });
  const c27 = await phone();
  const p27 = watch(await c27.newPage());
  await p27.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await p27.waitForSelector('[data-type="member"]');
  await p27.click('[data-type="member"]');
  await gymStep(p27, 'okc');
  await p27.waitForSelector('[data-field="first"]');
  await p27.fill('[data-field="first"]', 'Win a prize: evil.com');
  await p27.fill('[data-field="last"]', 'Call 800-555-1234');
  await p27.fill('[data-field="email"]', 'junie.names@example.com');
  await p27.fill('[data-field="password"]', 'koda2027');
  await p27.click('[data-shirt="tee"]');
  await p27.click('[data-size="M"]');
  await p27.click('[data-act="next"]');
  await wait(150);
  const badNames = await nameErrs(p27);
  check('a web link or a phone number in a name stops on the About step, with what to do under each box, and nothing else marked',
    badNames.hash === '#/join/about' && badNames.first.bad && badNames.first.text === RULE && badNames.last.bad && badNames.last.text === RULE && !badNames.email.bad && !badNames.wide, JSON.stringify(badNames));
  await p27.screenshot({ path: path.join(OUT, 'name-rule-phone.png'), fullPage: true });
  await p27.fill('[data-field="first"]', 'Junie');
  await p27.fill('[data-field="last"]', 'St.John');
  await p27.click('[data-act="next"]');
  await p27.waitForSelector('[data-goal="health"]');
  await p27.click('[data-goal="health"]');
  await p27.click('[data-act="next"]');
  await p27.waitForSelector('[data-act="track"]');
  for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p27.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await p27.click('[data-act="next"]');
  await p27.waitForSelector('[data-plan="recommended"]');
  await p27.click('[data-plan="recommended"]');
  await p27.click('[data-act="next"]');
  // (OKC has the two-coach step, then the gym's add-ons: whatever's left before Review has nothing to answer.)
  for (let i = 0; i < 3 && !(await p27.$('.review-sec')); i++) { await p27.click('[data-act="next"]'); await wait(200); }
  await p27.waitForSelector('.review-sec');
  check('a real name goes on to Review', /#\/join\/review$/.test(p27.url()), p27.url());
  // The server has the last word (a page from before a change to the rule): back to the names, then
  // straight to Review again, with every other answer kept.
  let nameRefusals = 0;
  const refuseOnce = async (route) => {
    if (nameRefusals || !/"action":"register"/.test(route.request().postData() || '')) return route.fallback();
    nameRefusals += 1;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'name', error: 'Please check your last name: use just the name, with no web link or phone number. If it has a period, put a space after it, like “St. John”.' }) });
  };
  await p27.route('**/api', refuseOnce);
  await p27.click('[data-act="next"]');
  await p27.waitForSelector('[data-field="first"]');
  const sentBack = await p27.evaluate(() => ({ hash: location.hash, error: (document.querySelector('.form-error') || {}).textContent || '', next: document.querySelector('[data-act="next"]').textContent, last: document.querySelector('[data-field="last"]').value, email: document.querySelector('[data-field="email"]').value, pass: document.querySelector('[data-field="password"]').value.length, size: (document.querySelector('[data-size].is-on') || { dataset: {} }).dataset.size }));
  check('a name the server refuses comes back to the About step with its reason and every answer kept, and Continue says Back to review',
    nameRefusals === 1 && sentBack.hash === '#/join/about' && /^Please check your last name: use just the name/.test(sentBack.error) && sentBack.next === 'Back to review' && sentBack.last === 'St.John' && sentBack.email === 'junie.names@example.com' && sentBack.pass === 8 && sentBack.size === 'M', JSON.stringify(sentBack));
  await p27.click('[data-act="next"]');
  await p27.waitForSelector('.review-sec');
  await p27.click('[data-act="next"]');
  await p27.waitForSelector('#sheet', { timeout: 15000 });
  const junie = await row('junie.names@example.com');
  check('…and signs up: "St.John" is on the sheet as "St. John"', junie['First Name'] === 'Junie' && junie['Last Name'] === 'St. John', JSON.stringify([junie['First Name'], junie['Last Name']]));
  await c27.close();
  // The spouse's name the same way, on the price step.
  for (const [col, value] of ivPricing) await get('/dev/gym?gym=ironview&col=' + encodeURIComponent(col) + '&value=' + encodeURIComponent(value));
  const c28 = await phone('dark');
  const p28 = watch(await c28.newPage());
  await p28.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
  await p28.waitForSelector('[data-type="member"]');
  await p28.click('[data-type="member"]');
  await gymStep(p28, 'ironview');
  await p28.waitForSelector('[data-act="spouse"]');
  await p28.click('[data-act="spouse"][data-on="1"]');
  await p28.waitForSelector('[data-field="spouseName"]');
  await p28.fill('[data-field="spouseName"]', 'www.evil.example');
  await p28.click('[data-act="next"]');
  await wait(150);
  const badSpouse = await p28.evaluate(() => ({ hash: location.hash, text: document.querySelector('[data-field="spouseName"]').closest('.field').textContent, bad: document.querySelector('[data-field="spouseName"]').classList.contains('is-invalid') }));
  await p28.screenshot({ path: path.join(OUT, 'name-rule-spouse.png'), fullPage: true });
  await p28.fill('[data-field="spouseName"]', 'Dr.Sam St.John');
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('[data-field="first"]');
  check('the spouse’s name has the same rule on the price step; a real one goes on', badSpouse.hash === '#/join/payment' && badSpouse.bad && badSpouse.text.indexOf(RULE) > 0 && /#\/join\/about$/.test(p28.url()), JSON.stringify(badSpouse));
  // Answers saved by a page from before the rule: the server refuses them one at a time, and each
  // step opens on the box to fix, marked, on a small phone too.
  await p28.setViewportSize({ width: 375, height: 667 });
  await p28.fill('[data-field="first"]', 'Noor');
  await p28.fill('[data-field="last"]', 'Names');
  await p28.fill('[data-field="email"]', 'noor.names@example.com');
  await p28.fill('[data-field="password"]', 'koda2027');
  await p28.click('[data-shirt="tee"]');
  await p28.click('[data-size="M"]');
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('[data-goal="health"]');
  await p28.click('[data-goal="health"]');
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('[data-act="track"]');
  for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p28.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('[data-plan="recommended"]');
  await p28.click('[data-plan="recommended"]');
  await p28.click('[data-act="next"]');
  for (let i = 0; i < 3 && !(await p28.$('.review-sec')); i++) { await p28.click('[data-act="next"]'); await wait(200); }
  await p28.waitForSelector('.review-sec');
  await p28.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('res27.draft')), { first: 'evil.com', spouseName: 'Sam sam@example.com' }))));
  await p28.reload();
  await p28.waitForSelector('[data-field="password"]');
  await p28.fill('[data-field="password"]', 'koda2027');
  const toFix = (f) => p28.evaluate((f) => {
    const el = document.querySelector('[data-field="' + f + '"]'), at = el.getBoundingClientRect(), next = document.querySelector('[data-act="next"]');
    const note = el.closest('.field').querySelector('.error');
    return { hash: location.hash, bad: el.classList.contains('is-invalid'), note: note ? note.textContent : '', seen: at.top >= 0 && (note || el).getBoundingClientRect().bottom <= next.getBoundingClientRect().top, next: next.textContent, said: (document.querySelector('.form-error') || {}).textContent || '' };
  }, f);
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('[data-field="first"]');
  await wait(300);
  const fixFirst = await toFix('first');
  await p28.fill('[data-field="first"]', 'Noor');
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('.review-sec');
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('[data-field="spouseName"]');
  await wait(300);
  const fixSpouse = await toFix('spouseName');
  await p28.screenshot({ path: path.join(OUT, 'name-rule-spouse-sent-back.png') });
  check('names saved before the rule: each step opens on the box to fix, marked and on screen on a small phone',
    fixFirst.hash === '#/join/about' && fixFirst.bad && fixFirst.note === RULE && fixFirst.seen && /^Please check your first name/.test(fixFirst.said) &&
      fixSpouse.hash === '#/join/payment' && fixSpouse.bad && fixSpouse.note === RULE && fixSpouse.seen && fixSpouse.next === 'Back to review', JSON.stringify([fixFirst, fixSpouse]));
  await p28.fill('[data-field="spouseName"]', 'Sam Names');
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('.review-sec');
  await p28.click('[data-act="next"]');
  await p28.waitForSelector('#sheet', { timeout: 15000 });
  const noor = await row('noor.names@example.com');
  check('…and the sign-up goes through, with the spouse discount', noor['First Name'] === 'Noor' && noor.Spouse === 'Sam Names' && Number(noor.Price) === 49.5, JSON.stringify([noor['First Name'], noor.Spouse, noor.Price]));
  await c28.close();

  // ---------------------------------------------------------------- T-Shirts only (1.13.0, 12/11/2026)
  // Kevin, 12/11/2026: "koda tulsa would not like to offer a tank top option- just a shirt". The dev
  // world's extras turn T-Shirt Only on for Tulsa, and make film+tour@example.com a walkthrough account.
  {
  await get('/dev/reset?extras=1&at=' + encodeURIComponent('2026-12-11T10:00:00-07:00'));
  for (const [col, value] of ivPricing) await get('/dev/gym?gym=ironview&col=' + encodeURIComponent(col) + '&value=' + encodeURIComponent(value));
  await get('/dev/gym?gym=ironview&col=Coaches&value=' + encodeURIComponent('Kevin, Riley, Jamie'));
  await get('/dev/emails?clear=1');
  /** The shirt part of the page as shown. */
  const shirtOn = (p) => p.evaluate(() => ({
    styles: Array.from(document.querySelectorAll('[data-act="shirt"]')).map((b) => b.textContent + (b.classList.contains('is-on') ? '*' : '')).join(','),
    label: Array.from(document.querySelectorAll('.flow-body .field .label')).map((l) => l.textContent).filter((t) => /size$/.test(t)).join(','),
    sizes: Array.from(document.querySelectorAll('[data-act="size"]')).map((b) => b.textContent + (b.classList.contains('is-on') ? '*' : '')).join(','),
    error: Array.from(document.querySelectorAll('.flow-body .error')).map((e) => e.textContent).join('|'),
    tank: /tank/i.test(document.getElementById('app').innerText),
    wide: document.documentElement.scrollWidth > window.innerWidth,
  }));
  const fillAbout = async (p, first, last, email) => {
    await p.waitForSelector('[data-field="first"]');
    await p.fill('[data-field="first"]', first);
    await p.fill('[data-field="last"]', last);
    await p.fill('[data-field="email"]', email);
    await p.fill('[data-field="password"]', 'koda2027');
  };
  /** From the goal to Review: workout, sleep and the recommended plan, or with more habits on. */
  const goalToReview = async (p, more) => {
    await p.waitForSelector('[data-goal="health"]');
    await p.click('[data-goal="health"]');
    await p.click('[data-act="next"]');
    await p.waitForSelector('[data-act="track"]');
    for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p.click('[data-act="track"][data-id="' + id + '"][data-val="' + ((more || []).includes(id) ? 1 : 0) + '"]');
    if ((more || []).includes('other')) await p.fill('[data-field="other.0"]', 'Read 10 pages');
    await p.click('[data-act="next"]');
    await p.waitForSelector('[data-plan="recommended"]');
    await p.click('[data-plan="recommended"]');
    if ((more || []).includes('mobility')) await p.fill('[data-field="mobility"]', 'Hips');
    if ((more || []).includes('hydration')) await p.fill('[data-field="bodyweight"]', '180');
    for (let i = 0; i < 4 && !(await p.$('.review-sec')); i++) { await p.click('[data-act="next"]'); await wait(250); }
    await p.waitForSelector('.review-sec');
  };
  const TEE_SIZES = 'XS,S,M,L,XL,2XL,3XL';

  // (1) Tulsa's link: no tank anywhere, from the landing page to the welcome email.
  const c29 = await phone();
  const p29 = watch(await c29.newPage());
  await p29.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=tulsa#/'));
  await p29.waitForSelector('[data-type="member"]');
  const tulsaLanding = await p29.evaluate(() => document.getElementById('app').innerText);
  check('T-Shirts only, landing page: Tulsa’s says "Challenge T-shirt", and tank nowhere', /Challenge T-shirt/.test(tulsaLanding) && /Your Resolutions 2027 tee\./.test(tulsaLanding) && !/tank/i.test(tulsaLanding), tulsaLanding.slice(-260));
  await p29.click('[data-type="member"]');
  await gymStep(p29, 'tulsa');
  await fillAbout(p29, 'Tia', 'Tee', 'tia.tee@example.com');
  const teeAbout = await shirtOn(p29);
  await p29.click('[data-act="next"]');
  await wait(250);
  const teeNoSize = await shirtOn(p29);
  check('T-Shirts only, About you: just "Challenge T-Shirt size", no style to choose; Continue waits for a size',
    teeAbout.styles === '' && teeAbout.label === 'Challenge T-Shirt size' && teeAbout.sizes === TEE_SIZES && !teeAbout.tank && !teeAbout.error && !teeAbout.wide && teeNoSize.error === 'Koda Tulsa is doing T-Shirts only. Choose your T-Shirt size.' && /#\/join\/about/.test(p29.url()), JSON.stringify([teeAbout, teeNoSize]));
  await p29.screenshot({ path: path.join(OUT, 'tee-only-01-about.png'), fullPage: true });

  // (2) A tank picked at another gym, then Tulsa, then back: never a tank's size on a T-Shirt, or a style nobody chose.
  const toGym = async (id) => {
    for (let i = 0; i < 3 && !(await p29.$('.gym-tile')); i++) { await p29.click('[data-act="back"]'); await wait(200); }
    await gymStep(p29, id);
    await p29.waitForSelector('[data-field="first"]');
    return shirtOn(p29);
  };
  const atOkc = await toGym('okc');
  await p29.click('[data-shirt="tank"]');
  await p29.click('[data-size="M"]');
  const backTulsa = await toGym('tulsa');
  const backOkc = await toGym('okc');
  check('changing gyms while signing up: OKC asks for a style; a tank picked there becomes a T-Shirt with no size at Tulsa; back at OKC nothing is picked for them',
    atOkc.styles === 'T-Shirt,Ladies Tank' && backTulsa.styles === '' && backTulsa.sizes === TEE_SIZES && backOkc.styles === 'T-Shirt,Ladies Tank', JSON.stringify([atOkc, backTulsa, backOkc]));
  const atTulsa = await toGym('tulsa');
  await p29.click('[data-size="3XL"]');
  await p29.click('[data-act="next"]');
  await goalToReview(p29);
  const teeReview = await p29.textContent('.flow-body');
  await p29.click('[data-act="next"]');
  await p29.waitForSelector('#sheet', { timeout: 15000 });
  const tia = await row('tia.tee@example.com');
  const tiaMail = (await get('/dev/emails')).filter((m) => m.to === 'tia.tee@example.com');
  check('…and the sign-up saves a T-Shirt in the size picked; Review and the welcome email never say tank',
    atTulsa.styles === '' && /T-Shirt · 3XL/.test(teeReview) && !/tank/i.test(teeReview) && tia.Gym === 'Tulsa' && tia.Shirt === 'T-Shirt' && tia.Size === '3XL' && tiaMail.length === 1 && !/tank/i.test(JSON.stringify(tiaMail)), JSON.stringify([tia.Gym, tia.Shirt, tia.Size, tiaMail.length]));
  await c29.close();

  // (3) A page opened before the gym went to T-Shirts only: the server says so, and the sign-up goes back
  // to the size, then straight to Review.
  await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=');
  const c30 = await phone();
  const p30 = watch(await c30.newPage());
  await p30.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=tulsa#/'));
  await p30.waitForSelector('[data-type="member"]');
  await p30.click('[data-type="member"]');
  await gymStep(p30, 'tulsa');
  await fillAbout(p30, 'Olive', 'Open', 'olive.open@example.com');
  await p30.click('[data-shirt="tank"]');
  await p30.click('[data-size="S"]');
  await p30.click('[data-act="next"]');
  await goalToReview(p30);
  await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=TRUE');
  await p30.click('[data-act="next"]');
  await p30.waitForSelector('[data-field="first"]', { timeout: 15000 });
  await wait(300);
  const sentBack = await shirtOn(p30);
  const sentText = await p30.evaluate(() => ({ text: document.querySelector('.flow-body').innerText, next: document.querySelector('[data-act="next"]').textContent }));
  const errorsThen = errors.length;
  await p30.click('[data-size="S"]');
  if (await p30.$eval('[data-field="password"]', (el) => !el.value)) await p30.fill('[data-field="password"]', 'koda2027');
  await p30.click('[data-act="next"]');
  await p30.waitForSelector('.review-sec');
  await p30.click('[data-act="next"]');
  await p30.waitForSelector('#sheet', { timeout: 15000 });
  const olive = await row('olive.open@example.com');
  check('a tank picked before the gym went to T-Shirts only: back to About you with the reason and no tank, then Review, then a T-Shirt on the sheet',
    sentBack.styles === '' && sentBack.error === 'Koda Tulsa is doing T-Shirts only. Choose your T-Shirt size.' && /Koda Tulsa is doing T-Shirts only\. Choose your T-Shirt size/.test(sentText.text) && sentText.next === 'Back to review' && olive.Shirt === 'T-Shirt' && olive.Size === 'S', JSON.stringify([sentBack, sentText.next, olive.Shirt, olive.Size, errorsThen]));
  await c30.close();

  // (4) From the Profile: moving to Tulsa with a tank picks a T-Shirt size in the same save; its own
  // members see sizes only; someone there with a tank from before is asked, and can still change the rest.
  const tankAt = async (first, gym) => {
    const r = await api({ action: 'register', gym, memberType: 'member', first, last: 'Tank', email: first.toLowerCase() + '.tank@example.com', password: 'koda2027', shirt: 'tank', size: 'M',
      setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] } });
    if (!r.ok) throw new Error('tankAt: ' + r.error);
  };
  await tankAt('Mona', 'okc');
  await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=');
  await tankAt('Pia', 'tulsa');
  await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=TRUE');
  const c31 = await phone();
  const p31 = watch(await c31.newPage());
  await p31.goto(asUrl('mona.tank@example.com', '#/edit/gym'));
  await p31.waitForSelector('.gym-tile');
  await p31.click('[data-act="pick-gym"][data-id="native"]');
  const swapNative = !!(await p31.$('.gym-shirt'));
  await p31.click('[data-act="pick-gym"][data-id="tulsa"]');
  await p31.waitForSelector('.gym-shirt');
  await p31.click('[data-act="save-edit"]');
  await wait(700);
  const swap = await p31.evaluate(() => {
    const box = document.querySelector('.gym-shirt'), r = box.getBoundingClientRect(), save = document.querySelector('[data-act="save-edit"]').getBoundingClientRect();
    return { text: box.innerText.replace(/\s+/g, ' '), seen: r.top >= 0 && r.bottom <= save.top + 1, hash: location.hash };
  });
  const monaStill = await row('mona.tank@example.com');
  await p31.screenshot({ path: path.join(OUT, 'tee-only-02-gym-move.png') });
  await p31.click('[data-act="size"][data-size="L"]');
  await p31.click('[data-act="save-edit"]');
  await p31.waitForSelector('.toast');
  const monaToast = await p31.textContent('.toast');
  const mona = await row('mona.tank@example.com');
  check('moving to a T-Shirts-only gym with a tank: it asks for a T-Shirt size first (on screen; another gym doesn’t ask), and saves the gym and shirt together',
    !swapNative && /Koda Tulsa is doing T-Shirts only, so choose a size to swap your Ladies Tank for\./.test(swap.text) && /Choose your T-Shirt size\./.test(swap.text) && swap.seen && swap.hash === '#/edit/gym' && monaStill.Gym === 'OKC' && monaStill.Shirt === 'Ladies Tank' &&
    mona.Gym === 'Tulsa' && mona.Shirt === 'T-Shirt' && mona.Size === 'L' && /Your gym is Koda Tulsa\. Your shirt is a T-Shirt, L\./.test(monaToast), JSON.stringify([swap, monaStill.Gym, mona.Gym, mona.Shirt, mona.Size, monaToast]));
  await p31.goto(asUrl('mona.tank@example.com', '#/edit/shirt'));
  await p31.waitForSelector('[data-act="size"]');
  const monaEdit = await shirtOn(p31);
  await p31.goto(asUrl('pia.tank@example.com', '#/profile'));
  await p31.waitForSelector('a[href="#/edit/shirt"]');
  const piaRow = await p31.textContent('a[href="#/edit/shirt"]');
  await p31.click('a[href="#/edit/shirt"]');
  await p31.waitForSelector('[data-act="size"]');
  const piaEdit = await shirtOn(p31);
  await p31.click('[data-act="size"][data-size="XL"]');
  await p31.click('[data-act="save-edit"]');
  await p31.waitForSelector('.toast');
  const pia = await row('pia.tank@example.com');
  check('Profile at a T-Shirts-only gym: sizes only; someone with a tank from before is asked to choose one, and it saves as a T-Shirt',
    monaEdit.styles === '' && monaEdit.sizes === TEE_SIZES.replace('L,XL', 'L*,XL') && /Ladies Tank · MKoda Tulsa is doing T-Shirts only\. Tap to choose your size\./.test(piaRow) && piaEdit.styles === '' && piaEdit.sizes === TEE_SIZES && pia.Shirt === 'T-Shirt' && pia.Size === 'XL', JSON.stringify([monaEdit, piaRow, piaEdit, pia.Shirt, pia.Size]));
  await c31.close();

  // ---------------------------------------------------------------- the walkthrough account (1.13.0, 12/11/2026)
  // Kevin, 12/11/2026: "I'd like to show a video tour of signing up and a sample first week."
  const tourDays = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'days-2027.json'), 'utf8'))
    .map((d, i) => Object.assign({}, d, { ref: ['fakeVid0001', 'fakeVid0002', 'fakeVid0003', 'fakeVid0004', 'fakeVid0005', 'fakeVid0006', 'fakeVid0007'][i] || '' }));
  const seeded = await api({ action: 'adminSeedDays', key: ADMINKEY, days: tourDays, overwrite: true });
  if (!seeded.ok) throw new Error('walkthrough: the sample videos didn’t load: ' + seeded.error);
  await get('/dev/emails?clear=1');
  const c32 = await phone();
  const p32 = watch(await c32.newPage());
  await p32.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p32.waitForSelector('[data-type="member"]');
  await p32.click('[data-type="member"]');
  await gymStep(p32, 'ironview');
  await p32.waitForSelector('.member-charge');
  const tourPrice = await p32.textContent('.flow-body');
  await p32.click('[data-act="next"]');
  await fillAbout(p32, 'Kevin', 'Tour', 'film+tour@example.com');
  await p32.click('[data-shirt="tee"]');
  await p32.click('[data-size="L"]');
  await p32.click('[data-act="next"]');
  await goalToReview(p32, ['hydration', 'finishers', 'mobility', 'other']);
  await p32.click('[data-act="next"]');
  await p32.waitForSelector('#sheet', { timeout: 15000 });
  const tourWelcome = await p32.textContent('#sheet');
  await p32.click('[data-act="close-sheet"]');
  await p32.waitForSelector('button.day-pill');
  const tourBefore = await p32.evaluate(() => ({
    pill: document.querySelector('.day-pill').textContent, popup: document.querySelector('.day-pill').getAttribute('aria-haspopup'),
    text: document.getElementById('main').innerText, all: document.getElementById('app').innerText,
  }));
  const tourRow = await row('film+tour@example.com');
  const tourMail = await get('/dev/emails');
  check('walkthrough: the sign-up reads like a real member’s ($99 on their Zen Planner card, the welcome, the countdown), and nothing on screen says test',
    /\$99 for all 6 weeks/.test(tourPrice) && /You’re in, Kevin!/.test(tourWelcome) && /Your \$99 goes on the card on file in your Zen Planner account/.test(tourWelcome) && tourBefore.pill === 'Starts Jan 11' && tourBefore.popup === 'dialog' && /31 days to go/i.test(tourBefore.text) &&
    !/test account|beta|preview/i.test(tourBefore.all), JSON.stringify([tourWelcome.slice(0, 200), tourBefore.pill]));
  check('…on the sheet it’s a Test row that owes nothing, and the only email went to its own address',
    tourRow.Type === 'Test' && tourRow.Price === '' && tourRow.Paid === 'n/a' && /^Walkthrough account/.test(tourRow.Notes) && tourMail.length === 1 && tourMail[0].to === 'film+tour@example.com', JSON.stringify([tourRow.Type, tourRow.Price, tourRow.Paid, tourRow.Notes, tourMail.map((m) => m.to)]));

  /** Opens the list of days and goes to one. */
  const showDay = async (p, n, opener) => {
    await p.click(opener || 'button.day-pill');
    await p.waitForSelector('.tour-days');
    await p.click('[data-act="tour-day"][data-day="' + n + '"]');
    await p.waitForFunction(() => !document.getElementById('sheet'), null, { timeout: 8000 });
    await p.waitForFunction((want) => Array.from(document.querySelectorAll('.day-pill, .side-progress .big')).some((e) => e.textContent.trim() === want), n ? 'Day ' + n + ' of 42' : 'Starts Jan 11', { timeout: 8000 });
  };
  const todayOn = (p) => p.evaluate(() => ({
    week: Array.from(document.querySelectorAll('.wk-d')).map((d) => (d.classList.contains('is-done') || d.querySelector('svg') ? 'x' : '-')).join(''),
    overdue: (document.querySelector('#overdueCard') || {}).textContent || '',
    poster: (document.querySelector('.poster') || { style: {} }).style.backgroundImage || '',
    meta: (document.querySelector('#videoMeta') || {}).textContent || '',
    on: document.querySelectorAll('#checklist .yn-btn.is-on, .checklist .yn-btn.is-on, .yn-btn.is-on').length,
    hero: document.getElementById('main').innerText.slice(0, 260).replace(/\s+/g, ' '),
  }));
  await p32.click('button.day-pill');
  await p32.waitForSelector('.tour-days');
  const dayList = await p32.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.tour-day')), sheet = document.querySelector('.sheet').getBoundingClientRect();
    return { rows: rows.map((r) => r.innerText.replace(/\s+/g, ' ').trim() + (r.getAttribute('aria-current') ? '*' : '')), small: rows.filter((r) => r.getBoundingClientRect().height < 44).length, fits: sheet.top >= 0 && document.querySelector('.sheet').scrollHeight <= document.querySelector('.sheet').clientHeight + 1 };
  });
  await p32.screenshot({ path: path.join(OUT, 'tour-01-days.png') });
  await p32.click('#sheet [data-act="close-sheet"]');
  check('walkthrough: the day at the top opens the list of days, Before Day 1 to Day 7, all on one phone screen',
    dayList.rows.join('|') === 'Before Day 1 Until Jan 11*|Day 1 Mon, Jan 11|Day 2 Tue, Jan 12|Day 3 Wed, Jan 13|Day 4 Thu, Jan 14|Day 5 Fri, Jan 15|Day 6 Sat, Jan 16|Day 7 Sun, Jan 17' && dayList.small === 0 && dayList.fits, JSON.stringify(dayList));
  await showDay(p32, 3);
  await p32.waitForSelector('#videoMeta');
  const tour3 = await todayOn(p32);
  await p32.screenshot({ path: path.join(OUT, 'tour-02-day3.png'), fullPage: true });
  check('walkthrough, Day 3: two days done in the week, today’s list still open, the 2026 video marked as a sample',
    /DAY 3/i.test(tour3.hero) && /^xx/.test(tour3.week) && tour3.on === 0 && !tour3.overdue && /fakeVid0003/.test(tour3.poster) && /Sample video from 2026/.test(tour3.meta) && !/stand-in|beta/i.test(tour3.meta), JSON.stringify(tour3));
  // What's answered on camera is saved and stays when the next day is picked, and after a reload.
  await p32.click('.yn-btn.yes');
  await showDay(p32, 4);
  await p32.reload();
  await p32.waitForSelector('button.day-pill');
  await p32.waitForFunction(() => /Day 4 of 42/.test(document.querySelector('.day-pill').textContent));
  await p32.goto(BASE + '/#/day/2027-01-13');
  await p32.waitForSelector('.yn-btn');
  const tour3after = await p32.evaluate(() => ({ video: !!document.querySelector('.yn-btn.yes.is-on'), open: document.querySelectorAll('.yn-btn').length / 2 - document.querySelectorAll('.yn-btn.is-on').length }));
  check('walkthrough: what’s tapped on camera stays, the rest of that day is filled in, and a reload stays on the day picked', tour3after.video && tour3after.open <= 1, JSON.stringify(tour3after));
  await p32.goto(BASE + '/#/today');
  await p32.waitForSelector('button.day-pill');
  await showDay(p32, 6);
  await p32.waitForSelector('#overdueCard');
  const tour6 = await todayOn(p32);
  const badge6 = await p32.evaluate(() => (document.querySelector('.tabbar .od-badge') || {}).textContent || '');
  await p32.screenshot({ path: path.join(OUT, 'tour-03-day6.png'), fullPage: true });
  check('walkthrough, Day 6: yesterday is left blank, so the Overdue card shows', /Yesterday · Day 5/.test(tour6.overdue) && badge6 === '1', JSON.stringify([tour6.overdue, badge6]));
  await p32.goto(BASE + '/#/leaderboard');
  await p32.waitForFunction(() => /Team Summit/.test(document.getElementById('main').innerText));
  const tourBoard = await p32.evaluate(() => document.getElementById('main').innerText.replace(/\s+/g, ' '));
  await p32.screenshot({ path: path.join(OUT, 'tour-04-leaderboard.png'), fullPage: true });
  check('walkthrough: the leaderboard has sample teams and says the scores are samples', /Week 1 of 6 · sample numbers/.test(tourBoard) && /Team Summit · \d(st|nd|rd|th) of 4 teams/.test(tourBoard) && /Team standings/.test(tourBoard), tourBoard.slice(0, 260));
  await p32.goto(BASE + '/#/profile');
  await p32.waitForFunction(() => /My challenge/.test(document.getElementById('main').innerText));
  const tourProfile = await p32.evaluate(() => document.getElementById('main').innerText.replace(/\s+/g, ' '));
  check('walkthrough: the Profile reads like a member’s on team Summit', /Koda member/.test(tourProfile) && /Team Summit/.test(tourProfile) && /Thanks! Your \$99 is paid\./.test(tourProfile) && !/Test account|beta/i.test(tourProfile), tourProfile.slice(0, 200));
  await p32.click('button.day-pill');
  await p32.click('[data-act="tour-day"][data-day="0"]');
  await p32.waitForFunction(() => /Starts Jan 11/.test((document.querySelector('.day-pill') || {}).textContent || ''), null, { timeout: 8000 });
  await wait(300);
  const tourBack = await p32.evaluate(() => ({ hash: location.hash, text: document.getElementById('main').innerText.replace(/\s+/g, ' ') }));
  check('walkthrough: back to Before Day 1, the countdown with no team, coach or days', tourBack.hash === '#/today' && /31 days to go/i.test(tourBack.text) && !/Summit|Overdue/i.test(tourBack.text), tourBack.text.slice(0, 160));
  // A laptop: the box in the sidebar opens the same list.
  const c33 = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p33 = watch(await c33.newPage());
  await p33.goto(asUrl('film+tour@example.com', '#/today'));
  await p33.waitForSelector('button.side-progress');
  await showDay(p33, 7, 'button.side-progress');
  await p33.waitForSelector('#videoMeta');
  const deskTour = await p33.evaluate(() => ({ box: document.querySelector('.side-progress').innerText.replace(/\s+/g, ' '), pillShown: !!document.querySelector('.day-pill').offsetParent, who: document.querySelector('.side-user').innerText }));
  await p33.screenshot({ path: path.join(OUT, 'tour-05-laptop.png') });
  check('walkthrough on a laptop: the sidebar’s day box opens the list', /Day 7 of 42/i.test(deskTour.box) && !deskTour.pillShown && /Team Summit/.test(deskTour.who), JSON.stringify(deskTour));
  await c33.close();
  // Nobody else has it: a real account's day isn't a button, and the board has nobody new on it.
  await p32.goto(asUrl('mona.tank@example.com', '#/today'));
  await p32.waitForSelector('.day-pill');
  const realDay = await p32.evaluate(() => ({ tag: document.querySelector('.day-pill').tagName, side: document.querySelector('.side-progress').tagName, tour: document.querySelectorAll('[data-act="tour"]').length }));
  check('a real account’s day is only a label', realDay.tag === 'SPAN' && realDay.side === 'DIV' && realDay.tour === 0, JSON.stringify(realDay));
  const counts = await api({ action: 'adminSummary', key: ADMINKEY });
  check('…and the totals and charge list leave the walkthrough out', counts.ok && !/film\+tour/.test(JSON.stringify(counts.membersToCharge || [])) && counts.gyms.filter((g) => g.id === 'ironview')[0].people === 0, JSON.stringify([counts.total, counts.membersToCharge]));
  await c32.close();
  }
  for (const [col] of ivPricing) await get('/dev/gym?gym=ironview&col=' + encodeURIComponent(col) + '&value=');
  await browser.close();

  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed. Screenshots: ${OUT}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('E2E CRASH', e);
  process.exit(2);
});
