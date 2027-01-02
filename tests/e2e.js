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
/**
 * Holds the reply to a page's /api requests with that action (h.handler, a route handler for the page's /api): each goes
 * on to the server at once, but the page gets its reply only after h.letGo(), as on a slow connection. h.reached: the
 * server has answered; h.delivered: the page has the reply (not once that page has gone: a reload). Let it go and unroute
 * it in a finally.
 */
const holdReply = (action) => {
  let letGo;
  const gate = new Promise((r) => { letGo = r; });
  const h = { reached: false, delivered: false, letGo: () => letGo() };
  h.handler = async (route) => {
    if (!new RegExp('"action":"' + action + '"').test(route.request().postData() || '')) return route.fallback();
    try {
      const reply = await route.fetch();
      h.reached = true;
      await gate;
      await route.fulfill({ response: reply });
      h.delivered = true;
    } catch (e) { /* (the page it was for has gone) */ }
  };
  return h;
};
/**
 * Holds a page's /api requests with that action on their way (h.handler, as holdReply's): the server gets each only after
 * h.letGo(), as on a slow connection, and the page gets its reply then. h.held: one is waiting; h.delivered: the page has
 * the reply. Let it go and unroute it in a finally.
 */
const holdRequest = (action) => {
  let letGo;
  const gate = new Promise((r) => { letGo = r; });
  const h = { held: false, delivered: false, letGo: () => letGo() };
  h.handler = async (route) => {
    if (!new RegExp('"action":"' + action + '"').test(route.request().postData() || '')) return route.fallback();
    h.held = true;
    await gate;
    try {
      const reply = await route.fetch();
      await route.fulfill({ response: reply });
      h.delivered = true;
    } catch (e) { /* (the page it was for has gone) */ }
  };
  return h;
};

// The six gyms (11/23/2026) as the app has them (assets/content.js), for the color checks.
const CONTENT = (() => { const window = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'content.js'), 'utf8'), { window }); return JSON.parse(JSON.stringify(window.RES27_CONTENT)); })();
const GYM_IDS = CONTENT.gyms.map((g) => g.id);
// The finisher and mobility workouts (1.9.0), as the app loads them.
const PROGRAMS = (() => { const window = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'programs.js'), 'utf8'), { window }); return window.RES27_PROGRAMS; })();
/** The sign-up's first step: pick a gym (and Continue). */
const pickGym = async (p, id) => { await p.waitForSelector('.gym-tile'); await p.click(`[data-act="pick-gym"][data-id="${id}"]`); };
const gymStep = async (p, id) => { await pickGym(p, id); await p.click('[data-act="next"]'); };
/**
 * The half second after a page, a sign-up step, a confirm or a sheet appears (settle in assets/app.js, 12/27/2026): its
 * forward button takes no tap, click or Enter, so a double tap can't go past a page unseen. p.click and p.tap wait for it
 * by themselves (the button takes no pointer events meanwhile). Wait for this before pressing Enter there, or tapping a
 * spot on the screen, as a person reading the page would have.
 */
const settled = (p) => p.waitForFunction(() => !document.querySelector('.is-settling'));
/** The habits page as shown: each habit's Yes (Y) / No (N) / unanswered (-), its Recommended badge, the Other habit typed and the lead line. */
const habitsOn = (p) => p.evaluate(() => {
  const h = {};
  document.querySelectorAll('.track[data-track]').forEach((row) => {
    h[row.dataset.track] = { v: row.querySelector('.yn-btn.yes.is-on') ? 'Y' : row.querySelector('.yn-btn.no.is-on') ? 'N' : '-', rec: !!row.querySelector('.t-title .badge') };
  });
  const other = document.querySelector('[data-field="other.0"]');
  const own = Array.from(document.querySelectorAll('[data-field^="other."]')).map((e) => e.value).join('|');
  return { h, other: other ? other.value : null, own, lead: (document.querySelector('.flow-body .lead') || {}).textContent || '' };
});
/** The habits marked as needing an answer, and whether the first of them is on screen. */
const markedOn = (p) => p.evaluate(() => {
  const els = Array.from(document.querySelectorAll('.track.is-missing'));
  const r = els[0] ? els[0].getBoundingClientRect() : null;
  return { missing: els.map((e) => e.dataset.track), inView: !!r && r.top >= 0 && r.bottom <= window.innerHeight, scrollY: Math.round(window.scrollY) };
});
/**
 * The finisher and mobility cards as shown (1.9.0): the days (1 = Monday) and areas picked, each card's
 * lines under its buttons ("!" in front: the warning color), and how many health lines the page has.
 */
const picksOn = (p) => p.evaluate(() => {
  const on = (target) => Array.from(document.querySelectorAll('[data-act="pick"][data-target="' + target + '"][aria-pressed="true"]')).map((b) => b.dataset.val).join(',');
  const lines = (sel) => Array.from(document.querySelectorAll(sel + ' .pick-line, ' + sel + ' .error')).map((l) => (l.classList.contains('is-over') ? '!' : '') + l.textContent.trim()).filter(Boolean);
  return { fin: on('finisherDays'), areas: on('mobilityAreas'), mob: on('mobilityDays'), finLines: lines('#finisherCard'), mobLines: lines('#mobilityCard'), health: document.querySelectorAll('.health-line').length };
});
/** Taps finisher or mobility days (1 = Monday) or areas, one after another (picksOn reads them back in screen order). */
const tapPicks = async (p, target, vals) => { for (const v of vals) await p.click('[data-act="pick"][data-target="' + target + '"][data-val="' + v + '"]'); };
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
  await page.fill('[data-field="phone"]', '303-555-0123');
  await page.fill('[data-field="email"]', 'taylor.e2e@example.com');
  await page.fill('[data-field="password"]', 'koda2027');
  await page.click('[data-shirt="tank"]');
  await page.click('[data-size="M"]');
  await page.click('[data-act="delivery"][data-val="pickup"]');
  await page.click('[data-act="next"]');
  await page.click('[data-goal="fatloss"]');
  await page.click('[data-act="next"]');
  // Habits: every one needs a Yes or No; the three every goal recommends start on Yes, and Fat Loss
  // adds protein and Other "8,000+ steps" (12/7/2026).
  await page.waitForSelector('[data-act="track"]');
  const trackText = await page.textContent('.flow-body');
  // (1.9.0) Finishers and mobility say how many days a week, and the last row is up to three habits of their own.
  check('habits page wording: Koda Workout first, Skill work, finisher and mobility days, your own habits',
    /Koda Workout, Run, Bike/.test(trackText) && /Skill work/.test(trackText) && !/CF skill/i.test(trackText) && /Quick 10 to 15 minute workouts, 1 to 3 days a week/.test(trackText) &&
    /Soft tissue, stretch, then load: about 10 minutes, 2 or 3 days a week/.test(trackText) && /Your own habits/.test(trackText) && /Anything else you want to track\. Add up to 3\./.test(trackText) &&
    !/Focused improvement in one area/.test(trackText) && /Daily protein minimum/.test(trackText) && /Cold plunge, sauna/.test(trackText), trackText.replace(/\s+/g, ' ').slice(0, 300));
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
  check('nutrition plans: Recommended, then the one with your own changes (12/27/2026), then Macros', plans[0] === 'recommended' && plans[1] === 'modified' && plans[2] === 'macros', plans.join(','));
  // (1.9.0) Finishers and mobility have days, picked on the week's buttons, and mobility its areas.
  const dayNames = await page.$$eval('#finisherCard .day-btn', (els) => els.map((e) => e.textContent + ':' + e.getAttribute('aria-label')).join(','));
  const startPicks = await picksOn(page);
  check('details page: the week in buttons (Mon to Sun, full names for screen readers), finishers on Mon and Wed, mobility on Tue and Thu with no area picked yet, one health line',
    dayNames === 'Mon:Monday,Tue:Tuesday,Wed:Wednesday,Thu:Thursday,Fri:Friday,Sat:Saturday,Sun:Sunday' && startPicks.fin === '1,3' && startPicks.areas === '' && startPicks.mob === '2,4' && startPicks.health === 1 &&
    startPicks.finLines.join('|') === 'Pick 1 to 3 days. Leave a day between finishers if you can.' && startPicks.mobLines.join('|') === 'Pick 1 or 2. Each takes about 10 minutes, so two is about 20.|Pick 2 or 3 days.', JSON.stringify([dayNames, startPicks]));
  check('no Other card on the details page (it moved to the habits page)', !/Your other habits/.test(await page.textContent('.flow-body')));
  await page.click('[data-plan="recommended"]');
  await tapPicks(page, 'finisherDays', [5]);
  await page.fill('[data-field="bodyweight"]', '170');
  await tapPicks(page, 'mobilityAreas', ['hips']);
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
  check('Review: no consent checkbox, their own habit, the finisher days and the mobility area and days are listed', (await page.$('input[type="checkbox"]')) === null && !/I understand this is a fitness/.test(review) && /Read 10 pages/.test(review) &&
    /Finishers: Mon, Wed, Fri/.test(review) && /Mobility: Hips and quads \(Tue, Thu\)/.test(review), review.replace(/\s+/g, ' ').slice(0, 400));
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
  const flipState = await page.textContent('#checklistCard .save-state');
  await get('/dev/slow?ms=0');
  check('saving: flipping a box back to the value being saved still ends on "Saved"', /Saved/.test(flipState || ''), flipState);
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

  // ---------------------------------------------------------------- finishers on their own days (1.9.0)
  // Until 1.9.0 finishers were a weekly goal, and the ones missed counted against Sunday. Now they're on
  // the days picked, like any other habit (Kevin, 12/10/2026: "They should be able to pick how many days
  // per week they'd like to do and what days they will get put on"). Sunday Jan 24 (Day 14): someone signed
  // up from a page that only knew "2 a week" (so Mon and Wed, the usual two), who did one on Friday anyway.
  await get('/dev/time?set=' + encodeURIComponent('2027-01-24T19:00:00-07:00'));
  const api = (body) => fetch(BASE + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ type: 'res27' }, body)) }).then((r) => r.json());
  const fin = await api({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Fin', last: 'Isher', email: 'fin.isher@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'performance', track: { workout: true, finishers: true }, finishersPerWeek: 2, coaches: [] } });
  check('finisher tester signs up (from a page that sends only how many a week): finishers on Mon and Wed, as our pick', fin.ok && fin.me.person.setup.finisherDays.join() === '1,3' && fin.me.person.setup.pickDays === true, fin.error || JSON.stringify(fin.me.person.setup));
  const friday = await api({ action: 'save', token: fin.token, date: '2027-01-22', answers: { video: 1, workout: 1, finisher: 1 } });
  check('a finisher done on Friday, not one of their days, is kept', friday.ok && friday.entry.a.finisher === 1 && friday.entry.u.some((u) => u[0] === 'finisher'), friday.error || JSON.stringify(friday.entry));
  const c4 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p4 = await c4.newPage();
  p4.on('pageerror', (e) => errors.push(e.message));
  await p4.goto(BASE + '/dev/as?email=fin.isher%40example.com&password=koda2027&to=' + encodeURIComponent('#/today'));
  await p4.waitForSelector('#checklistCard .ci');
  await wait(600);
  let finText = await p4.textContent('#checklistCard');
  check('Sunday has no finisher on its list, and nothing about the week’s finishers', !(await p4.$('[data-act="answer"][data-key="finisher"]')) && !/Finishers this week|counts against today/.test(finText), finText.slice(0, 200));
  await p4.click('[data-act="answer"][data-key="video"][data-val="1"]');
  await p4.click('[data-act="answer"][data-key="workout"][data-val="1"]');
  await wait(1800);
  const ring = (await p4.textContent('#dayHero .ring .pct')).trim();
  finText = await p4.textContent('#checklistCard');
  const sunday = (await get('/dev/rows?tab=Check-ins')).filter((r) => r.Name === 'Fin Isher' && r.Date === '2027-01-24');
  check('nothing counts against Sunday: the video and the workout make it a 10, in the app and the sheet', ring === '10' && /Perfect day/.test(finText) && sunday.length === 1 && Number(sunday[0].Score) === 10, ring + ' vs ' + (sunday[0] && sunday[0].Score));
  await p4.screenshot({ path: path.join(OUT, '05-sunday-no-finisher.png'), fullPage: true });
  // Friday's page: just "Finisher" with its Yes (no workout: it wasn't one of their days). Wednesday's:
  // the 2nd of week 2's two, by name, with its workout to open.
  await p4.goto(BASE + '/#/day/2027-01-22');
  await p4.waitForSelector('[data-act="answer"][data-key="finisher"]');
  const friRow = await p4.evaluate(() => { const li = document.querySelector('[data-act="answer"][data-key="finisher"]').closest('.ci'); return { label: li.querySelector('.ci-label').textContent, yes: !!li.querySelector('.yn-btn.yes.is-on'), open: !!li.querySelector('[data-act="wo-open"], [data-act="wo-load"]') }; });
  await p4.goto(BASE + '/#/day/2027-01-20');
  await p4.waitForSelector('[data-act="wo-open"][data-key="finisher"]', { timeout: 15000 });
  const wedRow = await p4.evaluate(() => { const li = document.querySelector('[data-act="answer"][data-key="finisher"]').closest('.ci'); return { label: li.querySelector('.ci-label').textContent, sub: li.querySelector('.ci-sub').textContent, button: li.querySelector('[data-act="wo-open"]').textContent }; });
  const wk2 = PROGRAMS.finisherFor('strength', 2, 1, 2); // (Performance: the strength finishers)
  check('…Friday’s page shows just "Finisher" with its Yes; Wednesday’s shows week 2’s second finisher by name, with "See the workout"',
    friRow.label === 'Finisher' && friRow.yes && !friRow.open && wedRow.label === 'Finisher: ' + wk2.name && wedRow.sub === wk2.min + ' min · ' + wk2.focus && /See the workout/.test(wedRow.button), JSON.stringify([friRow, wedRow]));
  // (Review 12/11/2026) Friday's Yes taken back: a finisher there only for its Yes goes with it. The page draws the list
  // again at once, so its score is the server's without a reload, and nothing says an answer "wasn't kept".
  await p4.goto(BASE + '/#/day/2027-01-22');
  await p4.waitForSelector('#checklistCard[data-date="2027-01-22"] [data-act="answer"][data-key="finisher"]');
  await p4.click('[data-act="answer"][data-key="finisher"][data-val="1"]');
  await p4.waitForFunction(() => /^Saved$|Your list changed/.test(((document.querySelector('#checklistCard .save-state') || {}).textContent || '').trim()), null, { timeout: 8000 });
  await wait(300);
  const friAfter = await p4.evaluate(() => ({ ring: document.querySelector('#dayHero .ring .pct').textContent, done: document.querySelector('#dayHero .hero-stat b').textContent, state: document.querySelector('#checklistCard .save-state').textContent.trim(), finisher: !!document.querySelector('#checklistCard [data-act="answer"][data-key="finisher"]') }));
  const friServer = (await api({ action: 'me', token: fin.token })).me.history['2027-01-22'];
  check('…Friday’s Yes taken back: the finisher, there only for its Yes, goes from the page at once; the page’s score is the server’s (no reload) and it says just "Saved"',
    !friAfter.finisher && Number(friAfter.ring) === friServer.s && friAfter.done === friServer.d + ' of ' + friServer.n && friAfter.state === 'Saved' && !friServer.u.some((u) => u[0] === 'finisher') && friServer.a.finisher === undefined,
    JSON.stringify([friAfter, friServer.s, friServer.d, friServer.n]));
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
    memberType: 'member', first: 'Old', last: 'Draft', phone: '(303) 555-0123', email: 'old@example.com', shirt: 'tee', size: 'M', goal: 'health',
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
  // (Its two habits of its own come back in two boxes, 1.9.0.)
  const oldOwn = await p5.$$eval('.own-box input', (els) => els.map((e) => e.value));
  check('an old saved sign-up asks again about the optional habits, with "Choose Yes or No" on each (its goal’s Other on, with both habits of its own)',
    oldMissing.join(',') === 'skill,mobility,recovery' && needText === 3 && yesOf(oldOther) === 'nutrition,workout,sleep,protein,hydration,finishers,other' && oldOther.other === 'a' && oldOwn.join('|') === 'a|b', oldMissing.join(',') + ' / ' + needText + ' / ' + JSON.stringify(oldOther.h.other) + ' ' + oldOwn.join('|'));
  // Its "5 a week" (more than there can be now) turns into the usual days for two; mobility, turned on
  // now, starts on Tue and Thu with no area picked.
  for (const [id, v] of [['skill', 0], ['mobility', 1], ['recovery', 0]]) await p5.click(`[data-act="track"][data-id="${id}"][data-val="${v}"]`);
  await p5.click('[data-act="next"]');
  await p5.waitForSelector('#finisherCard');
  const oldPicks = await picksOn(p5);
  check('…its finishers come back on Mon and Wed, and mobility on Tue and Thu with no area picked', oldPicks.fin === '1,3' && oldPicks.areas === '' && oldPicks.mob === '2,4', JSON.stringify(oldPicks));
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
  await b7.fill('[data-field="phone"]', '303-555-0123');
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
    const r = await api({ action: 'register', gym: 'ironview', memberType: 'member', first, last: 'Mate', email: first.toLowerCase() + '.beta@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] }, beta: true });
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
  await api({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Dark', last: 'Mode', email: 'dark.beta@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] }, beta: true });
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
  await p10e.fill('[data-field="phone"]', '303-555-0123');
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
  await p10b.fill('[data-field="phone"]', '303-555-0123');
  await p10b.fill('[data-field="email"]', 'late.night@example.com');
  await p10b.fill('[data-field="password"]', 'koda2027');
  await p10b.click('[data-shirt="tee"]');
  await p10b.click('[data-size="L"]');
  await p10b.click('[data-act="delivery"][data-val="pickup"]');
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
    const r = await api({ action: 'register', gym, memberType: 'member', first, last: 'Gymtest', email, phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: setup || GYM_SETUP });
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
  await p13.fill('[data-field="phone"]', '303-555-0123');
  await p13.fill('[data-field="email"]', 'olive.okc@example.com');
  await p13.fill('[data-field="password"]', 'koda2027');
  await p13.click('[data-shirt="tank"]');
  await p13.click('[data-size="S"]');
  await p13.click('[data-act="delivery"][data-val="pickup"]');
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
  for (const email of ['demo@koda.test', 'taylor.e2e@example.com', 'fin.isher@example.com']) await get('/dev/cell?email=' + encodeURIComponent(email) + '&col=Team&value=Iron');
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
  await p17.fill('[data-field="phone"]', '303-555-0123');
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
    await px.fill('[data-field="phone"]', '303-555-0123');
    await px.fill('[data-field="password"]', 'koda2027');
    await px.click('[data-shirt="tee"]');
    await px.click('[data-size="M"]');
    await px.fill('[data-field="email"]', 'old.typo@gmail.com.');
    asks.length = 0;
    if (how === 'tap') await px.tap('[data-act="next"]');
    else { await settled(px); await px.press('[data-field="email"]', 'Enter'); }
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
  const oldDraft = { memberType: 'member', first: 'Old', last: 'Draft', phone: '(303) 555-0123', email: 'old.draft@example.com', shirt: 'tee', size: 'M', goal: 'health', track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, plan: 'recommended', coaches: [] };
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
  await p17.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, oldDraft, { memberType: 'remote', delivery: 'pickup', payment: 'venmo', email: 'old.remote@example.com' }));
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
  const remy = await api({ action: 'register', gym: 'ironview', memberType: 'remote', payment: 'venmo', first: 'Remy', last: 'Remote', email: 'remy.remote@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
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
  const tara = await api({ action: 'register', gym: 'tulsa', memberType: 'remote', payment: 'card', first: 'Tara', last: 'Card', email: 'tara.tulsa@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  const taraPay = await payView('tara.tulsa@example.com');
  await p18.screenshot({ path: path.join(OUT, 'fix-card-later-profile.png'), fullPage: true });
  check('a card at a gym with no checkout link yet (Tulsa): Today and the Profile say “Send $99 by card. Watch your email for a secure link”, with no card button',
    tara.ok && /Payment pending\. Send \$99 by card\. Watch your email for a secure link\. We’ll mark it here when it comes in\./.test(taraPay.today.text) && taraPay.today.links.length === 0 &&
    !!taraPay.profile && taraPay.profile.text === 'Send $99 by card. Watch your email for a secure link. We’ll mark it here when it comes in.' && taraPay.profile.links.length === 0,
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
  const nate = await api({ action: 'register', gym: 'native', memberType: 'remote', payment: 'card', first: 'Nate', last: 'Card', email: 'nate.native@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  const nateMail = (await get('/dev/emails')).filter((m) => m.to === 'nate.native@example.com').pop() || {};
  const natePay = await payView('nate.native@example.com');
  await gymCell('native', 'Card URL', '');
  const nateButton = 'https://pay.example.com/native Pay $99 by card';
  check('with a Card URL (Native) the card is that checkout: “Secure online checkout”, the button once the account is made (no link out of the sign-up), then “Pay $99 by card” in the welcome email, on Today and the Profile',
    nativeSub === 'Secure online checkout' && nativeDetail.text === 'Pay $99 by cardYou’ll get the button to our secure checkout as soon as you create your account.' && nativeDetail.links === 0 && nativeDetail.outside === 0 && !nativeDetail.later &&
    nate.ok && /pay by card\.<br><a href="https:\/\/pay\.example\.com\/native"[^>]*>Pay \$99 by card<\/a><br>Already paid\? You’re all set: we’ll mark it in the app\./.test(nateMail.htmlBody || '') && !/secure link/.test(nateMail.htmlBody || '') &&
    /Payment pending\. Pay \$99 by card\. Already paid\? You’re all set: we’ll mark it in the app\./.test(natePay.today.text) && natePay.today.links.join('|') === nateButton &&
    !!natePay.profile && natePay.profile.text === 'Pay $99 by card. Already paid? You’re all set: we’ll mark it in the app.' && natePay.profile.links.join('|') === nateButton,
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
  await pmp.fill('[data-field="phone"]', '303-555-0123');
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
  const remyComp = await api({ action: 'register', gym: 'ironview', memberType: 'remote', payment: 'venmo', price: 99, first: 'Remy', last: 'Comp', email: 'remy.comp@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { workout: true }, coaches: [] } });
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
  const zpDraft = { gym: 'ironview', memberType: 'remote', payment: 'card', last: 'Event', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP };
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
    const btn = ZP + ' Pay ' + price + ' by card _blank noopener', line = 'Pay ' + price + ' by card (choose the ' + price + ' price at checkout). Already paid? You’re all set: we’ll mark it in the app.';
    check('a ' + price + ' card payer at Iron View: the same page on Today, the Profile and the welcome email, each saying to choose the ' + price + ' price and where the form is',
      today.text.indexOf(ZPNOTE) > 0 && !!profile && profile.note === ZPNOTE && mail.indexOf('>' + ZPNOTE + '</span>') > 0 && mail.indexOf('Already paid? You’re all set') > 0 &&
      reg.ok && today.text.indexOf('Payment pending. ' + line) === 0 && today.links.join('|') === btn && !!profile && profile.text.indexOf(line) === 0 && profile.links.join('|') === btn &&
      mail.indexOf(' pay by card (choose the ' + price + ' price at checkout).<br><a href="' + ZP + '"') > 0 && mail.indexOf('>Pay ' + price + ' by card</a>') > 0, JSON.stringify(zpSeen[first]).slice(0, 900));
  }
  // The welcome sheet, from a real run through the last step.
  await pmp.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
  await pmp.waitForSelector('[data-type="remote"]');
  await pmp.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, oldDraft, { gym: 'ironview', memberType: 'remote', delivery: 'pickup', payment: 'card', first: 'Wes', last: 'Event', email: 'wes.event@example.com', spouse: true, spouseName: 'Fay Event' }));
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
    /Remote participant\$49\.50 by credit card(?! ·)/.test(zpReview) && /^One more step: pay your \$49\.50 by card with the button below, and choose the \$49\.50 price at checkout\./.test(zpSheet.text) && zpSheet.text.indexOf(ZPNOTE) > 0 && /Already paid\? You’re all set: we’ll mark it in the app\.$/.test(zpSheet.text) && zpSheet.links.join('|') === ZP + ' Pay $49.50 by card', JSON.stringify({ zpReview, zpSheet }));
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
  await pmp.fill('[data-field="phone"]', '303-555-0123');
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
  // (The phone on the server's date, Dec 6: the app shows the beta only through its last day by the phone's own date, so
  // on the real clock these checks failed from Dec 12, 2026 on.)
  await pb.clock.setFixedTime(new Date('2026-12-06T10:00:00-07:00'));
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
  await pb.fill('[data-field="phone"]', '303-555-0123');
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
    await pg.fill('[data-field="phone"]', '303-555-0123');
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
  // Typing over the suggestion, or tapping an idea, without tapping Yes: their own habits are theirs, on
  // Yes. (Since 1.9.0 an idea goes in next to the suggestion, and both are theirs then.)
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
  check('an own habit typed over the suggestion, or an idea tapped next to it (no Yes tapped), stays on Yes through a goal without one',
    tessH.h.other.v === 'Y' && tessH.own === 'Walk the dog' && coraH.h.other.v === 'Y' && coraH.own === '8,000+ steps|No alcohol', JSON.stringify({ tess: [tessH.h.other.v, tessH.own], cora: [coraH.h.other.v, coraH.own] }));
  // A sign-up saved on a phone by the version before this (no list of answered habits): its answers
  // stay, the unanswered ones take the goal's.
  await pg.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await pg.waitForSelector('[data-type="member"]');
  await pg.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify({
    gym: 'okc', memberType: 'member', first: 'Vera', last: 'Before', phone: '(303) 555-0123', email: 'vera.before@example.com', shirt: 'tee', size: 'M', goal: 'fatloss',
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
      gym: 'okc', memberType: 'member', first: 'Lana', last: 'Late', phone: '(303) 555-0123', email: 'lana.late@example.com', shirt: 'tee', size: 'M', goal: 'muscle', plan: 'macros',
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
    await p.fill('[data-field="phone"]', '303-555-0123');
    await p.fill('[data-field="email"]', email);
    await p.fill('[data-field="password"]', 'koda2027');
    await p.click('[data-shirt="tee"]');
    await p.click('[data-size="M"]');
    if (await p.$('[data-act="delivery"]')) await p.click('[data-act="delivery"][data-val="pickup"]'); // (a remote spot)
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

  // (1b) Link add-ons on the sign-up (1.9.2, Kevin 12/14/2026: "put a link to contact erica on the
  // add ons page on sign up"): one to a contact or info page has its button, opening a new tab; one
  // with a dollar price (a booking or a checkout) is only listed, to book after joining. Downtown's
  // list is swapped for a mix of both, then for one contact link.
  const linkRows = (rows) => async (route) => {
    if (!/"action":"config"/.test(route.request().postData() || '')) return route.fallback();
    const res = await route.fetch();
    const data = await res.json();
    data.config.gyms.filter((g) => g.id === 'downtown')[0].addOns = rows;
    return route.fulfill({ response: res, json: data });
  };
  const massageRow = { key: 'massage', name: 'Massage, 30 minutes', price: '$45 per session', who: 'Everyone', link: 'https://dev-massage.example.com/book', button: 'Book a massage', summary: 'Book a time with the gym’s massage therapist.', details: ['Pay at the front desk'], kind: 'link' };
  const contactRow = { key: 'coach-contact', name: '1-on-1 nutrition coaching', price: 'Contact the coach for pricing', who: 'Everyone', link: 'https://dev-coach.example.com/contact', button: 'Contact the coach', summary: 'Private coaching.', details: ['A free 15-minute call first'], kind: 'link' };
  const infoRow = { key: 'coach-info', name: 'Coaching options', price: 'Pricing from the coach', who: 'Everyone', link: 'https://dev-coach.example.com/options', button: 'See the options', summary: 'What the coaching includes.', details: [], kind: 'link' };
  const c21b = await phone();
  const p21b = watch(await c21b.newPage());
  await p21b.route('**/api', linkRows([massageRow, contactRow, infoRow]));
  await p21b.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=downtown#/'));
  await p21b.waitForSelector('[data-type="member"]');
  await p21b.click('[data-type="member"]');
  await gymStep(p21b, 'downtown');
  await p21b.waitForSelector('.pushpress-box');
  await p21b.click('[data-act="next"]');
  await joinDetails(p21b, 'Lia', 'lia.links@example.com');
  await p21b.waitForSelector('.addon-also');
  const linkStep = () => p21b.evaluate(() => ({
    note: document.querySelector('.addon-also-note').textContent,
    cards: Array.from(document.querySelectorAll('.addon-link')).map((c) => {
      const a = c.querySelector('a[href]'), more = c.querySelector('details.addon-more');
      return [c.querySelector('.addon-name').textContent, a ? [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel'), a.textContent].join(' ') : 'no button', more ? more.id : 'no details'].join(' | ');
    }),
    out: document.querySelectorAll('.flow-body a[href]').length,
    next: document.querySelector('[data-act="next"]').textContent,
  }));
  const mixed = await linkStep();
  check('add-ons step, link add-ons (1.9.2): a contact or info page has its button (a new tab, named for screen readers); one with a dollar price (a booking) is only listed; More details by id; the note says to come back to this tab',
    mixed.note === 'Each button opens in a new tab. Come back to this tab to finish signing up. Book the others after you join, from Profile › Add-ons.' &&
    mixed.cards.join(' || ') === 'Massage, 30 minutes | no button | addon-massage || 1-on-1 nutrition coaching | https://dev-coach.example.com/contact _blank noopener Contact the coach: 1-on-1 nutrition coaching (opens in a new tab) | addon-coach-contact || Coaching options | https://dev-coach.example.com/options _blank noopener See the options: Coaching options (opens in a new tab) | no details' &&
    mixed.out === 2 && mixed.next === 'Continue', JSON.stringify(mixed));
  await p21b.screenshot({ path: path.join(OUT, 'addons-links-mixed.png'), fullPage: true });
  await p21b.unroute('**/api');
  await p21b.route('**/api', linkRows([contactRow]));
  await p21b.reload();
  await p21b.waitForSelector('.addon-also');
  const single = await linkStep();
  check('…with only a contact link: "“Contact the coach” opens in a new tab. Come back to this tab to finish signing up."',
    single.note === '“Contact the coach” opens in a new tab. Come back to this tab to finish signing up.' && single.cards.length === 1 && single.out === 1, JSON.stringify(single));
  await c21b.close();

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
  // (Sixth review 12/11/2026) An add-on asked for while fresh data asked for before it is still on its way (the phone woke
  // on the Add-ons page): that copy is older than the request, so when it lands after it the request stays on their list.
  // (It put the list back as it was: the add-on said "Request it" again, and the Profile's row one request fewer.)
  const c22b = await phone();
  const p22b = watch(await c22b.newPage());
  /** The Add-ons page: the add-ons it says were requested, the rows in Your requests, and the add-ons with a Request button. */
  const askedOn = () => p22b.evaluate(() => ({
    done: Array.from(document.querySelectorAll('.addon-done')).map((d) => d.dataset.done).join(','), mine: document.querySelectorAll('.addon-reqs .list-row').length,
    asks: Array.from(document.querySelectorAll('[data-act="addon-ask"]')).map((b) => b.dataset.key).join(','),
  }));
  await p22b.goto(asUrl('dana.paylink@example.com', '#/addons'));
  await p22b.waitForSelector('[data-act="addon-ask"][data-key="open-gym"]');
  const olderCopy = { first: await askedOn() };
  const heldOlder = holdReply('me');
  await p22b.route('**/api', heldOlder.handler);
  try {
    await p22b.clock.setFixedTime(new Date(Date.now() + 11 * 60 * 1000));
    await p22b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    for (let i = 0; i < 60 && !heldOlder.reached; i++) await wait(50);
    olderCopy.reached = heldOlder.reached; // (the server has read their list, from before the request)
    await p22b.click('[data-act="addon-ask"][data-key="open-gym"]');
    await p22b.click('[data-act="addon-send"][data-key="open-gym"]');
    await p22b.waitForSelector('.addon-done[data-done="open-gym"]', { timeout: 8000 }).catch(() => {});
    olderCopy.sent = await askedOn();
    heldOlder.letGo();
    for (let i = 0; i < 60 && !heldOlder.delivered; i++) await wait(50);
    await wait(300);
    olderCopy.delivered = heldOlder.delivered;
    olderCopy.after = await askedOn();
  } finally {
    heldOlder.letGo();
    await p22b.unroute('**/api', heldOlder.handler);
  }
  await p22b.click('.tabbar a[href="#/profile"]');
  await p22b.waitForSelector('.list-row[href="#/addons"]');
  olderCopy.row = await p22b.textContent('.list-row[href="#/addons"]');
  const danaAll = await reqTab('dana.paylink@example.com');
  const hasOpenGym = (s) => s.done.split(',').indexOf('open-gym') >= 0 && s.asks.split(',').indexOf('open-gym') < 0;
  check('an add-on requested while fresh data asked for before it is on its way (the phone woke): that older copy, landing after, leaves it requested (its card, Your requests, the Profile’s Add-ons row)',
    olderCopy.first.mine === 2 && !hasOpenGym(olderCopy.first) && olderCopy.reached && hasOpenGym(olderCopy.sent) && olderCopy.sent.mine === 3 && olderCopy.delivered &&
    hasOpenGym(olderCopy.after) && olderCopy.after.mine === 3 && olderCopy.row === 'Add-ons3 requested' && danaAll.length === 3, JSON.stringify([olderCopy, danaAll.length]));
  await c22b.close();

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
  const rae = await api({ action: 'register', gym: 'downtown', memberType: 'remote', payment: 'pushpress', price: 99, first: 'Rae', last: 'Paylink', email: 'rae.paylink@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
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

  // (9) Spouse and late pay links (1.15.0, Kevin 1/2/2027: Norman's owner made PushPress pages for the
  // spouse price and for late sign-ups): Norman with a
  // Spouse Discount, a PushPress page for the spouse price, and a late $99 page from January 11, its own
  // date (Central: 11 PM on January 10 here). No late spouse page: from then on the gym sends spouses a link.
  const NORMAN_LINK = 'https://dev-norman.pushpress.com/landing/resolutions-2027';
  const NORMAN_SPOUSE = 'https://dev-norman.pushpress.com/landing/resolutions-2027-spouse';
  const NORMAN_LATE = 'https://dev-norman.pushpress.com/landing/resolutions-2027-late';
  const NORMAN_CELLS = [['Spouse Discount', '50%'], ['Spouse Pay Link', NORMAN_SPOUSE], ['Late Pay Link', NORMAN_LATE], ['Late Pay From', '2027-01-11']];
  const JAN10 = '2027-01-10T22:50:00-07:00'; // (11:50 PM in Norman)
  const JAN11 = '2027-01-10T23:05:00-07:00'; // (12:05 AM on the 11th in Norman, still the 10th on a phone in Denver)
  const normanCells = [];
  for (const [col, value] of NORMAN_CELLS) normanCells.push((await gymCell('norman', col, value)).ok);
  check('dev world: Norman’s Spouse Discount, Spouse Pay Link, Late Pay Link and Late Pay From are in', normanCells.join() === 'true,true,true,true', normanCells.join());
  /** A phone whose clock says `iso`, so its day is the server's. */
  const phoneAt = async (iso) => {
    const ctx = await phone();
    const p = watch(await ctx.newPage());
    await p.clock.setFixedTime(new Date(iso));
    return { ctx, p };
  };
  /** A sign-up at Norman up to Review, as a spouse or not; what its price step said. */
  const normanToReview = async (p, type, first, email, spouseOf) => {
    await p.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=norman#/'));
    await p.waitForSelector('[data-type="' + type + '"]');
    await p.click('[data-type="' + type + '"]');
    await gymStep(p, 'norman');
    await p.waitForSelector('.pushpress-box');
    if (spouseOf) {
      await p.click('[data-act="spouse"][data-on="1"]');
      await p.fill('[data-field="spouseName"]', spouseOf);
    }
    const said = await p.evaluate(() => ({ options: Array.from(document.querySelectorAll('.spouse-list .o-title')).map((t) => t.textContent), box: document.querySelector('.pushpress-box').textContent, links: document.querySelectorAll('.flow-body a[href]').length }));
    await p.click('[data-act="next"]');
    await joinDetails(p, first, email);
    await p.waitForSelector('.review-sec');
    return said;
  };
  /** Create my account, then the welcome sheet's PushPress step. */
  const normanWelcome = async (p) => {
    await p.click('[data-act="next"]');
    await p.waitForSelector('#sheet', { timeout: 15000 });
    return p.evaluate(() => {
      const s = document.querySelector('#sheet .pushpress-step'), links = Array.from(s.querySelectorAll('a[data-pushpress]'));
      return { text: s.textContent, hrefs: links.map((a) => a.getAttribute('href')).join(), label: links.map((a) => a.textContent).join() };
    });
  };
  /** The PushPress card where `sel` is (Today's or the Profile's): its words and its button. */
  const ppCard = async (p, sel) => {
    await p.waitForSelector(sel);
    return p.evaluate((q) => { const c = document.querySelector(q), links = Array.from(c.querySelectorAll('a[data-pushpress]')); return { text: c.textContent, hrefs: links.map((a) => a.getAttribute('href')).join(), label: links.map((a) => a.textContent).join() }; }, sel);
  };
  /** Someone signed in at that time (a phone of its own): Today's card and the Profile's. */
  const cardsAt = async (iso, email) => {
    await get('/dev/time?set=' + encodeURIComponent(iso));
    const { ctx, p } = await phoneAt(iso);
    await p.goto(asUrl(email, '#/today'));
    const today = await ppCard(p, '.pushpress-card');
    await p.evaluate(() => { location.hash = '#/profile'; });
    const profile = await ppCard(p, '.pushpress-pay');
    await ctx.close();
    return { today, profile };
  };
  const OPENS = ' in PushPress (opens in a new tab)';
  const SENDS = 'Norman will send you a PushPress link for $49.50.';
  const noLink = (c) => c.hrefs === '' && c.text.indexOf(SENDS) >= 0 && !/pay your/.test(c.text);

  const sp1 = await phoneAt('2026-12-20T10:00:00-07:00');
  const spStep = await normanToReview(sp1.p, 'member', 'Skye', 'skye.spouse@example.com', 'Sam Paylink');
  check('Norman with a spouse link: the price step offers the spouse price, and says the button comes with the account; no link out of the sign-up',
    spStep.options.join('|') === 'Regular price · $99|Spouse or family discount · $49.50' && /Koda Norman takes the \$49\.50 in its PushPress\. You’ll get the button as soon as you create your account\./.test(spStep.box) && spStep.links === 0, JSON.stringify(spStep));
  const spWelcome = await normanWelcome(sp1.p);
  const skye = await row('skye.spouse@example.com');
  check('a spouse’s welcome: "Pay $49.50 in PushPress" opens the spouse link, never the full-price one; Price 49.5 on the sheet',
    /One more step: pay your \$49\.50 in Koda Norman’s PushPress\./.test(spWelcome.text) && spWelcome.hrefs === NORMAN_SPOUSE && spWelcome.label === 'Pay $49.50' + OPENS && Number(skye.Price) === 49.5 && skye.Payment === 'PushPress', JSON.stringify({ spWelcome, price: skye.Price, payment: skye.Payment }));
  await wait(600); // (the sheet slides up)
  await sp1.p.screenshot({ path: path.join(OUT, 'paylink-11-spouse-welcome.png') });
  await sp1.p.click('[data-act="close-sheet"]');
  const spToday = await ppCard(sp1.p, '.pushpress-card');
  await sp1.p.click('.tabbar a[href="#/profile"]');
  const spProfile = await ppCard(sp1.p, '.pushpress-pay');
  check('…and so do Today (before Day 1) and the Profile',
    [spToday, spProfile].every((c) => c.hrefs === NORMAN_SPOUSE && c.label === 'Pay $49.50' + OPENS && /pay your \$49\.50 in Koda Norman’s PushPress\./.test(c.text)), JSON.stringify({ spToday, spProfile }));
  await sp1.ctx.close();

  const sp2 = await phoneAt('2026-12-20T10:00:00-07:00');
  await normanToReview(sp2.p, 'remote', 'Fulton', 'fulton.full@example.com', '');
  const fullWelcome = await normanWelcome(sp2.p);
  const fullEarly = await cardsAt('2026-12-20T10:00:00-07:00', 'fulton.full@example.com');
  check('full price there: "Pay $99 in PushPress" opens the first link on the welcome, Today and the Profile',
    /pay your \$99 in Koda Norman’s PushPress\./.test(fullWelcome.text) && [fullWelcome, fullEarly.today, fullEarly.profile].every((c) => c.hrefs === NORMAN_LINK && c.label === 'Pay $99' + OPENS), JSON.stringify({ fullWelcome, fullEarly }));
  await sp2.ctx.close();

  // No Spouse Pay Link (as every gym was before): the gym sends them one, said in all the places.
  await gymCell('norman', 'Spouse Pay Link', '');
  const sp3 = await phoneAt('2026-12-20T10:00:00-07:00');
  const bareStep = await normanToReview(sp3.p, 'member', 'Nola', 'nola.spouse@example.com', 'Sam Paylink');
  const bareWelcome = await normanWelcome(sp3.p);
  await sp3.ctx.close();
  const bareCards = await cardsAt('2026-12-20T10:00:00-07:00', 'skye.spouse@example.com');
  check('with no Spouse Pay Link, a spouse reads "Norman will send you a PushPress link for $49.50." on the welcome, Today and the Profile, with no button; the price step says so too',
    /Norman will send you a PushPress link for it once you create your account\./.test(bareStep.box) && [bareWelcome, bareCards.today, bareCards.profile].every(noLink), JSON.stringify({ box: bareStep.box, bareWelcome, bareCards }));
  await gymCell('norman', 'Spouse Pay Link', NORMAN_SPOUSE);

  // The night before, then just past Norman's midnight.
  const lateBefore = { full: await cardsAt(JAN10, 'fulton.full@example.com'), spouse: await cardsAt(JAN10, 'skye.spouse@example.com') };
  check('at 11:50 PM on January 10 in Norman both links are still the first ones',
    [lateBefore.full.today, lateBefore.full.profile].every((c) => c.hrefs === NORMAN_LINK) && [lateBefore.spouse.today, lateBefore.spouse.profile].every((c) => c.hrefs === NORMAN_SPOUSE), JSON.stringify(lateBefore));
  const lateAfter = { full: await cardsAt(JAN11, 'fulton.full@example.com'), spouse: await cardsAt(JAN11, 'skye.spouse@example.com') };
  check('from Norman’s own midnight (the phone still says January 10): "Pay $99 in PushPress" opens the late link; a spouse has no button and Norman sends them a link',
    [lateAfter.full.today, lateAfter.full.profile].every((c) => c.hrefs === NORMAN_LATE && c.label === 'Pay $99' + OPENS) && [lateAfter.spouse.today, lateAfter.spouse.profile].every(noLink), JSON.stringify(lateAfter));

  // Pages opened before that midnight and finished after it: the reply's own config counts, not the page's.
  /** Opens a page at 11:50 PM in Norman, does `before`, lets its midnight pass, then `after`. */
  const acrossMidnight = async (before, after) => {
    await get('/dev/time?set=' + encodeURIComponent(JAN10));
    const { ctx, p } = await phoneAt(JAN10);
    await before(p);
    const had = await p.evaluate(() => JSON.parse(localStorage.getItem('res27.config')).gyms.filter((g) => g.id === 'norman')[0].payLink);
    await get('/dev/time?set=' + encodeURIComponent(JAN11));
    await p.clock.setFixedTime(new Date(JAN11));
    const out = await after(p);
    await ctx.close();
    return { had, out };
  };
  const lateFull = await acrossMidnight((p) => normanToReview(p, 'member', 'Lana', 'lana.late@example.com', ''), async (p) => {
    const sheet = await normanWelcome(p);
    await wait(600); // (the sheet slides up)
    await p.screenshot({ path: path.join(OUT, 'paylink-12-late-welcome.png') });
    await p.click('[data-act="close-sheet"]');
    return { sheet, today: await ppCard(p, '.pushpress-card') };
  });
  check('a sign-up page opened before the late date and finished after it: the welcome’s button opens the late link, and Today’s after it',
    lateFull.had === NORMAN_LINK && lateFull.out.sheet.hrefs === NORMAN_LATE && lateFull.out.sheet.label === 'Pay $99' + OPENS && lateFull.out.today.hrefs === NORMAN_LATE, JSON.stringify(lateFull));
  const lateSpouse = await acrossMidnight((p) => normanToReview(p, 'member', 'Lars', 'lars.late@example.com', 'Lana Paylink'), normanWelcome);
  check('…and a spouse’s has no button: never the early spouse link', lateSpouse.had === NORMAN_LINK && noLink(lateSpouse.out), JSON.stringify(lateSpouse));
  const openForm = (hash, form) => async (p) => {
    await p.goto(BASE + '/dev/blank?to=' + encodeURIComponent(hash));
    await p.waitForSelector('form[data-form="' + form + '"]');
    await p.waitForFunction(() => !!localStorage.getItem('res27.config'));
  };
  const lateSignIn = await acrossMidnight(openForm('#/signin', 'signin'), async (p) => {
    await p.fill('input[name="email"]', 'fulton.full@example.com');
    await p.fill('input[name="password"]', 'koda2027');
    await p.click('form[data-form="signin"] button[type="submit"]');
    return ppCard(p, '.pushpress-card');
  });
  check('a sign-in page opened before the late date and used after it: Today has the late link', lateSignIn.had === NORMAN_LINK && lateSignIn.out.hrefs === NORMAN_LATE, JSON.stringify(lateSignIn));
  const lateReset = await acrossMidnight(openForm('#/forgot', 'forgot'), async (p) => {
    await p.fill('input[name="email"]', 'fulton.full@example.com');
    await p.click('form[data-form="forgot"] button[type="submit"]');
    await p.waitForSelector('input[name="code"]');
    const mail = (await get('/dev/emails')).filter((m) => [].concat(m.to).join() === 'fulton.full@example.com' && /\b\d{6}\b/.test(m.body || '')).pop() || {};
    await settled(p);
    await p.fill('input[name="code"]', (/\b\d{6}\b/.exec(mail.body || '') || [''])[0]);
    await p.fill('input[name="password"]', 'koda2027');
    await p.click('form[data-form="forgot"] button[type="submit"]');
    return ppCard(p, '.pushpress-card');
  });
  check('…and so does a password reset', lateReset.had === NORMAN_LINK && lateReset.out.hrefs === NORMAN_LATE, JSON.stringify(lateReset));
  // (Norman and the clock back as they were, for what follows.)
  for (const [col] of NORMAN_CELLS) await gymCell('norman', col, '');
  await get('/dev/time?set=' + encodeURIComponent('2026-12-20T10:00:00-07:00'));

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
  await p27.fill('[data-field="phone"]', '303-555-0123');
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
  await p28.fill('[data-field="phone"]', '303-555-0123');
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

  // ---------------------------------------------------------------- a phone number on the sign-up (1.18.0, 12/22/2026)
  // Kevin, 12/22/2026: "I'd like to have phone number in the registration for anyone signing up going forward".
  {
    const ASK = 'Enter your phone number.', TEN = 'Check your phone number: 10 digits, starting with the area code. Outside the US, start with + and the country code.';
    const phoneBox = (p) => p.evaluate(() => {
      const el = document.querySelector('[data-field="phone"]'), field = el.closest('.field'), note = field.querySelector('.error'), mail = document.querySelector('[data-field="email"]');
      const next = document.querySelector('[data-act="next"]'), at = el.getBoundingClientRect();
      return {
        hash: location.hash, label: field.querySelector('.label').textContent, kind: [el.type, el.inputMode, el.autocomplete].join(), value: el.value, hint: (field.querySelector('.hint') || {}).textContent || '', note: note ? note.textContent : '',
        marked: Array.from(document.querySelectorAll('.is-invalid')).map((x) => x.dataset.field).join(), order: Array.from(document.querySelectorAll('.flow-body input')).map((x) => x.dataset.field).join(),
        seen: at.top >= 0 && (note || el).getBoundingClientRect().bottom <= next.getBoundingClientRect().top, tall: at.height >= 44, even: Math.abs(at.width - mail.getBoundingClientRect().width) < 1,
        wide: document.documentElement.scrollWidth > window.innerWidth, said: (document.querySelector('.form-error') || {}).textContent || '', next: next.textContent, pass: document.querySelector('[data-field="password"]').value.length,
      };
    });
    const youRow = (p) => p.evaluate(() => ({ hash: location.hash, you: Array.from(document.querySelectorAll('.review-row')).find((r) => r.querySelector('.k').textContent === 'You').querySelector('.v').innerText.split('\n').map((s) => s.trim()).filter(Boolean).join('|') }));
    const cPh = await phone();
    const pPh = watch(await cPh.newPage());
    await pPh.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await pPh.waitForSelector('[data-type="member"]');
    await pPh.click('[data-type="member"]');
    await gymStep(pPh, 'okc');
    await pPh.waitForSelector('[data-field="phone"]');
    const asked = await phoneBox(pPh);
    await pPh.screenshot({ path: path.join(OUT, 'phone-number.png'), fullPage: true });
    check('About you asks for a phone number: between the names and the email (which stays right before the password), a phone keypad, filled in by the phone, and why we ask',
      asked.label === 'Phone number' && asked.kind === 'tel,tel,tel' && asked.order === 'first,last,phone,email,password' && asked.hint === 'So your gym can reach you about the challenge.' && !asked.note && asked.tall && asked.even && !asked.wide, JSON.stringify(asked));
    await pPh.fill('[data-field="first"]', 'Robin');
    await pPh.fill('[data-field="last"]', 'Ringer');
    await pPh.fill('[data-field="email"]', 'robin.ringer@example.com');
    await pPh.fill('[data-field="password"]', 'koda2027');
    await pPh.click('[data-shirt="tee"]');
    await pPh.click('[data-size="M"]');
    await pPh.click('[data-act="next"]');
    await wait(500); // (it scrolls to the box)
    const none = await phoneBox(pPh);
    await pPh.fill('[data-field="phone"]', '555-0123');
    const typing = await phoneBox(pPh);
    await pPh.click('[data-act="next"]');
    await wait(500);
    const short = await phoneBox(pPh);
    await pPh.screenshot({ path: path.join(OUT, 'phone-number-short.png') });
    check('Continue without one, or with one missing its area code, stays there: that box marked and nothing else, what to type under it, on screen; typing clears it',
      none.hash === '#/join/about' && none.note === ASK && none.marked === 'phone' && none.seen && !typing.note && !typing.marked && short.hash === '#/join/about' && short.note === TEN && short.marked === 'phone' && short.value === '555-0123' && short.seen && !short.wide, JSON.stringify([none, typing, short]));
    const toReview = async (p) => {
      await p.waitForSelector('[data-goal="health"]');
      await p.click('[data-goal="health"]');
      await p.click('[data-act="next"]');
      await p.waitForSelector('[data-act="track"]');
      for (const id of ['protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other']) await p.click(`[data-act="track"][data-id="${id}"][data-val="0"]`);
      await p.click('[data-act="next"]');
      await p.waitForSelector('[data-plan="recommended"]');
      await p.click('[data-plan="recommended"]');
      for (let i = 0; i < 4 && !(await p.$('.review-sec')); i++) { await p.click('[data-act="next"]'); await wait(250); }
      await p.waitForSelector('.review-sec');
    };
    await pPh.fill('[data-field="phone"]', '1 303.555.0123');
    await pPh.click('[data-act="next"]');
    await toReview(pPh);
    const seenOnce = await youRow(pPh);
    await pPh.screenshot({ path: path.join(OUT, 'phone-number-review.png'), fullPage: true });
    await pPh.click('[data-act="jump"][data-step="about"]');
    await pPh.waitForSelector('[data-field="phone"]');
    const kept = await phoneBox(pPh);
    await pPh.fill('[data-field="phone"]', '+44 7911 123456');
    await pPh.click('[data-act="next"]');
    await pPh.waitForSelector('.review-sec');
    const seenTwice = await youRow(pPh);
    check('Review shows it under the email, written one way; Edit goes back to it as typed, and one from outside the US is fine with its +',
      seenOnce.you === 'Robin Ringer|robin.ringer@example.com|(303) 555-0123' && kept.value === '1 303.555.0123' && kept.next === 'Back to review' && seenTwice.you === 'Robin Ringer|robin.ringer@example.com|+447911123456', JSON.stringify([seenOnce, kept.value, kept.next, seenTwice]));
    // The server has the last word (a page from before a change to the rule).
    let phoneNo = 0;
    await pPh.route('**/api', async (route) => {
      if (phoneNo || !/"action":"register"/.test(route.request().postData() || '')) return route.fallback();
      phoneNo += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'phone', error: 'Please check your phone number: 10 digits, starting with the area code.' }) });
    });
    await pPh.click('[data-act="next"]');
    await pPh.waitForSelector('[data-field="phone"]');
    const back = await phoneBox(pPh);
    await pPh.fill('[data-field="phone"]', '(405) 555-0199');
    await pPh.click('[data-act="next"]');
    await pPh.waitForSelector('.review-sec');
    await pPh.click('[data-act="next"]');
    await pPh.waitForSelector('#sheet', { timeout: 15000 });
    const robin = await row('robin.ringer@example.com');
    const leftOn = await pPh.evaluate(() => Object.keys(localStorage).filter((k) => /555.{0,2}0199|5550199/.test(localStorage.getItem(k))).join());
    check('a number the server won’t take comes back to About you with its reason and every answer kept; the next one signs up, is on the sheet, and isn’t kept on their phone',
      phoneNo === 1 && back.hash === '#/join/about' && back.said === 'Please check your phone number: 10 digits, starting with the area code.' && back.value === '+44 7911 123456' && back.pass === 8 && back.next === 'Back to review' && robin.Phone === '(405) 555-0199' && robin.Email === 'robin.ringer@example.com' && robin.Type === 'Member' && leftOn === '', JSON.stringify([phoneNo, back, robin.Phone, robin.Type, leftOn]));
    await cPh.close();
    // Answers saved on a phone before it was asked for: Review says so, and Create my account opens
    // the box to fill in, on a small phone too, with everything else kept.
    const cPb = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const pPb = watch(await cPb.newPage());
    await pPb.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await pPb.waitForSelector('[data-type="member"]');
    await pPb.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, oldDraft, { gym: 'okc', first: 'Saved', last: 'Before', email: 'saved.before@example.com', phone: undefined }));
    await pPb.goto(BASE + '/?gym=okc&restored=ph#/join/review');
    await pPb.waitForSelector('[data-field="password"]');
    const asks = await youRow(pPb);
    await pPb.fill('[data-field="password"]', 'koda2027');
    await pPb.click('[data-act="next"]');
    await pPb.waitForSelector('[data-field="phone"]');
    await wait(400);
    const sent = await phoneBox(pPb);
    await pPb.screenshot({ path: path.join(OUT, 'phone-number-saved-before.png') });
    await pPb.fill('[data-field="phone"]', '3035550123');
    await pPb.click('[data-act="next"]');
    await pPb.waitForSelector('.review-sec');
    const then = await youRow(pPb);
    await pPb.click('[data-act="next"]');
    await pPb.waitForSelector('#sheet', { timeout: 15000 });
    const before = await row('saved.before@example.com');
    check('a sign-up saved before this: Review says “Add your phone number”, and Create my account goes to the box, marked and on screen on a small phone; then back to Review and signed up',
      asks.you === 'Saved Before|saved.before@example.com|Add your phone number' && sent.hash === '#/join/about' && sent.note === ASK && sent.marked === 'phone' && sent.seen && sent.pass === 8 && sent.next === 'Back to review' && then.you === 'Saved Before|saved.before@example.com|(303) 555-0123' && before.Phone === '(303) 555-0123', JSON.stringify([asks, sent, then, before.Phone]));
    await cPb.close();
    // On a computer the cursor goes in the box to fix, not in First name (review, 12/22/2026).
    const cDesk = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pDesk = watch(await cDesk.newPage());
    await pDesk.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await pDesk.waitForSelector('[data-type="member"]');
    await pDesk.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, oldDraft, { gym: 'okc', first: 'Dee', last: 'Desk', email: 'dee.desk@example.com', phone: undefined }));
    await pDesk.goto(BASE + '/?gym=okc&restored=desk#/join/review');
    await pDesk.waitForSelector('[data-field="password"]');
    await pDesk.fill('[data-field="password"]', 'koda2027');
    await pDesk.click('[data-act="next"]');
    await pDesk.waitForSelector('[data-field="phone"]');
    await wait(300);
    await pDesk.keyboard.type('303 555 0123');
    const typedAt = await pDesk.evaluate(() => ({ at: document.activeElement.dataset.field, first: document.querySelector('[data-field="first"]').value, phone: document.querySelector('[data-field="phone"]').value }));
    await settled(pDesk); // (Enter in the moment after a step appears does nothing: 12/27/2026)
    await pDesk.keyboard.press('Enter');
    await pDesk.waitForSelector('.review-sec');
    const deskYou = await youRow(pDesk);
    check('on a computer, sent back for a phone number, the cursor is in that box: type it, Enter, and back on Review', typedAt.at === 'phone' && typedAt.first === 'Dee' && typedAt.phone === '303 555 0123' && deskYou.hash === '#/join/review' && deskYou.you === 'Dee Desk|dee.desk@example.com|(303) 555-0123', JSON.stringify([typedAt, deskYou]));
    // (review 2) A wrong number already in the box: it's selected, so typing the right one replaces it.
    await pDesk.click('[data-act="jump"][data-step="about"]');
    await pDesk.waitForSelector('[data-field="phone"]');
    await pDesk.fill('[data-field="phone"]', '303-555-012');
    await pDesk.goBack();
    await pDesk.waitForSelector('.review-sec');
    await pDesk.click('[data-act="next"]');
    await pDesk.waitForSelector('[data-field="phone"].is-invalid');
    await wait(300);
    await pDesk.keyboard.type('720 555 0144');
    const replaced = await pDesk.inputValue('[data-field="phone"]');
    await settled(pDesk);
    await pDesk.keyboard.press('Enter');
    await pDesk.waitForSelector('.review-sec');
    const deskAgain = await youRow(pDesk);
    // A missing shirt size isn't a box: no cursor anywhere, so a letter doesn't land in First name.
    await pDesk.evaluate(() => { const d = JSON.parse(localStorage.getItem('res27.draft')); d.size = ''; localStorage.setItem('res27.draft', JSON.stringify(d)); });
    await pDesk.goto(BASE + '/?gym=okc&restored=desk2#/join/review');
    await pDesk.waitForSelector('[data-field="password"]');
    await pDesk.fill('[data-field="password"]', 'koda2027');
    await pDesk.click('[data-act="next"]');
    await pDesk.waitForSelector('[data-field="phone"]');
    await wait(300);
    await pDesk.keyboard.type('L');
    const noBox = await pDesk.evaluate(() => ({ at: (document.activeElement && document.activeElement.dataset && document.activeElement.dataset.field) || '', first: document.querySelector('[data-field="first"]').value, says: Array.from(document.querySelectorAll('.flow-body .error')).map((e) => e.textContent).join('|') }));
    check('on a computer, a wrong number in the box is selected, so typing replaces it; sent back for a shirt size, no box has the cursor and a typed letter goes nowhere', replaced === '720 555 0144' && deskAgain.you === 'Dee Desk|dee.desk@example.com|(720) 555-0144' && noBox.at === '' && noBox.first === 'Dee' && /size/i.test(noBox.says), JSON.stringify([replaced, deskAgain, noBox]));
    await cDesk.close();
    // A shared tablet: someone already signed up starts over, signs in instead and signs out. The next
    // person's boxes are empty; a half-done sign-up with another email (a spouse's) is still there. So too
    // when they stopped before the email: theirs if the first name is, a spouse's if not.
    const cTab = await browser.newContext({ viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true });
    const pTab = watch(await cTab.newPage());
    const shared = async (email, first) => {
      await pTab.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
      await pTab.waitForSelector('[data-type="member"]');
      await pTab.click('[data-type="member"]');
      await gymStep(pTab, 'okc');
      await pTab.waitForSelector('[data-field="phone"]');
      for (const [f, v] of [['first', first || 'Al'], ['last', 'Ready'], ['phone', '405 555 0199'], ['email', email]]) await pTab.fill('[data-field="' + f + '"]', v);
      await pTab.press('[data-field="email"]', 'Tab');
      if (email === 'robin.ringer@example.com') await pTab.click('.flow-body a[href="#/signin"]'); // (already signed up: Sign in instead)
      else await pTab.evaluate(() => { location.hash = '#/signin'; });
      await pTab.waitForSelector('form[data-form="signin"]');
      await pTab.fill('form[data-form="signin"] [name="email"]', 'Robin.Ringer@example.com');
      await pTab.fill('form[data-form="signin"] [name="password"]', 'koda2027');
      await pTab.click('form[data-form="signin"] button[type="submit"]');
      await pTab.waitForFunction(() => /^#\/today/.test(location.hash));
      await pTab.evaluate(() => { location.hash = '#/profile'; });
      await pTab.waitForSelector('button[data-act="signout"]');
      await pTab.click('button[data-act="signout"]');
      await pTab.waitForSelector('[data-type="member"]');
      await pTab.click('[data-type="member"]');
      await gymStep(pTab, 'okc');
      await pTab.waitForSelector('[data-field="phone"]');
      return pTab.evaluate(() => ({ boxes: ['first', 'last', 'phone', 'email', 'password'].map((f) => document.querySelector('[data-field="' + f + '"]').value).join('|'), errors: Array.from(document.querySelectorAll('.flow-body .error')).map((e) => e.textContent).join('|'), next: document.querySelector('[data-act="next"]').textContent }));
    };
    const nextPerson = await shared('robin.ringer@example.com');
    const spouseKept = await shared('sam.ringer@example.com');
    const noEmail = await shared('', 'Robin');
    const noEmailSpouse = await shared('', 'Sam');
    check('shared tablet: after “Sign in instead” and Sign out, the next person’s boxes are empty (no phone number left in them); a half-done sign-up with another email is kept; stopped before the email, theirs goes and a spouse’s stays',
      nextPerson.boxes === '||||' && nextPerson.errors === '' && nextPerson.next === 'Continue' && spouseKept.boxes.indexOf('Al|Ready|405 555 0199|sam.ringer@example.com|') === 0 && spouseKept.errors === '' && noEmail.boxes === '||||' && noEmailSpouse.boxes === 'Sam|Ready|405 555 0199||', JSON.stringify([nextPerson, spouseKept, noEmail, noEmailSpouse]));
    await cTab.close();
    // The smallest phone (dark), and a laptop: the box fits, as wide as the email's, with its error too.
    const fits = [];
    for (const [name, opts] of [['320-dark', { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }], ['laptop', { viewport: { width: 1280, height: 800 } }]]) {
      const cx = await browser.newContext(opts);
      const px = watch(await cx.newPage());
      await px.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
      await px.waitForSelector('[data-type="member"]');
      await px.click('[data-type="member"]');
      await gymStep(px, 'okc');
      await px.waitForSelector('[data-field="phone"]');
      await px.fill('[data-field="phone"]', '303-555-012');
      await settled(px);
      await px.press('[data-field="phone"]', 'Enter');
      await wait(500);
      const at = await phoneBox(px);
      fits.push([name, at.hash, at.note === TEN, at.tall, at.even, at.wide].join());
      await px.screenshot({ path: path.join(OUT, 'phone-number-' + name + '.png'), fullPage: true });
      await cx.close();
    }
    check('on a 320px phone (dark) and a laptop the phone box is as wide as the email box, nothing scrolls sideways, and Enter in it is Continue', fits.join(' ') === '320-dark,#/join/about,true,true,true,false laptop,#/join/about,true,true,true,false', fits.join(' '));
  }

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
    await p.fill('[data-field="phone"]', '303-555-0123');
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
    if ((more || []).includes('mobility')) await p.click('[data-act="pick"][data-target="mobilityAreas"][data-val="hips"]');
    if ((more || []).includes('hydration')) await p.fill('[data-field="bodyweight"]', '180');
    for (let i = 0; i < 4 && !(await p.$('.review-sec')); i++) { await p.click('[data-act="next"]'); await wait(250); }
    await p.waitForSelector('.review-sec');
  };
  const TEE_SIZES = 'XS,S,M,L,XL,2XL'; // (2XL is the top size at every gym: Kevin 12/27/2026)
  const STYLES = 'T-Shirt,Ladies Tank,Cropped Muscle Tank';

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
    atOkc.styles === STYLES && backTulsa.styles === '' && backTulsa.sizes === TEE_SIZES && backOkc.styles === STYLES, JSON.stringify([atOkc, backTulsa, backOkc]));
  const atTulsa = await toGym('tulsa');
  await p29.click('[data-size="2XL"]');
  await p29.click('[data-act="next"]');
  await goalToReview(p29);
  const teeReview = await p29.textContent('.flow-body');
  await p29.click('[data-act="next"]');
  await p29.waitForSelector('#sheet', { timeout: 15000 });
  const tia = await row('tia.tee@example.com');
  const tiaMail = (await get('/dev/emails')).filter((m) => m.to === 'tia.tee@example.com');
  check('…and the sign-up saves a T-Shirt in the size picked; Review and the welcome email never say tank',
    atTulsa.styles === '' && /T-Shirt · 2XL/.test(teeReview) && !/tank/i.test(teeReview) && tia.Gym === 'Tulsa' && tia.Shirt === 'T-Shirt' && tia.Size === '2XL' && tiaMail.length === 1 && !/tank/i.test(JSON.stringify(tiaMail)), JSON.stringify([tia.Gym, tia.Shirt, tia.Size, tiaMail.length]));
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
    const r = await api({ action: 'register', gym, memberType: 'member', first, last: 'Tank', email: first.toLowerCase() + '.tank@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tank', size: 'M',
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

  // ---------------------------------------------------------------- Back on a gym's link (12/15/2026)
  // Another gym picked on the link's gym step rewrites its ?gym=, and the first Back then did nothing.
  {
    const cB = await phone();
    const pB = watch(await cB.newPage());
    await pB.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await pB.waitForSelector('[data-type="member"]');
    await pB.click('[data-type="member"]');
    await gymStep(pB, 'native');
    await wait(300);
    const shown = () => pB.evaluate(() => ({ hash: location.hash, tiles: document.querySelectorAll('.gym-tile').length, landing: !!document.querySelector('[data-type="member"]') }));
    const path1 = [await shown()];
    for (let i = 0; i < 2; i++) { await pB.evaluate(() => history.back()); await wait(500); path1.push(await shown()); }
    await pB.evaluate(() => history.forward());
    await wait(500);
    path1.push(await shown());
    check('on a gym’s link, Back after picking another gym goes to the gym step, then the first page; Forward comes back',
      path1[0].tiles === 0 && !path1[0].landing && path1[1].tiles === 6 && path1[2].landing && path1[2].hash === '#/' && path1[3].tiles === 6, JSON.stringify(path1));
    await cB.close();
  }

  // ---------------------------------------------------------------- the three shirt styles (1.17.0, 12/15/2026)
  // Kevin, 12/15/2026: "add a 3rd apparel option for 'Cropped Muscle Tank'", with "a very simple blank
  // shirt/tank of the 3 options". Sizes are the ones each blank is made in.
  {
    const cS = await phone();
    const pS = watch(await cS.newPage());
    /** The pictures: how many, on how many rows, each drawn at a fair size, and whether anything runs off. */
    const pictures = (p) => p.evaluate(() => {
      const all = Array.from(document.querySelectorAll('.shirt-pick'));
      return {
        n: all.length, rows: new Set(all.map((b) => b.offsetTop)).size,
        drawn: all.every((b) => { const r = b.querySelector('svg').getBoundingClientRect(); return r.width >= 70 && r.height >= 66 && Math.max(...Array.from(b.querySelectorAll('path')).map((x) => x.getBBox().height)) > 70; }),
        cut: document.documentElement.scrollWidth > window.innerWidth || all.some((b) => b.scrollWidth > b.clientWidth),
      };
    });
    await pS.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
    await pS.waitForSelector('[data-type="member"]');
    const styleLanding = await pS.evaluate(() => document.getElementById('app').innerText);
    await pS.click('[data-type="member"]');
    await gymStep(pS, 'ironview');
    for (let i = 0; i < 2 && !(await pS.$('[data-field="first"]')); i++) { await pS.click('[data-act="next"]'); await wait(250); }
    await fillAbout(pS, 'Cass', 'Crop', 'cass.crop@example.com');
    const styles = await shirtOn(pS), pics = [await pictures(pS)];
    for (const width of [320, 360, 768, 1100]) { await pS.setViewportSize({ width, height: 844 }); pics.push(await pictures(pS)); }
    await pS.setViewportSize({ width: 390, height: 844 });
    await pS.click('[data-act="next"]');
    await wait(250);
    const noStyle = await shirtOn(pS);
    check('About you: three styles side by side, each with its picture, at every width; Continue waits for one',
      /tee, ladies tank or cropped muscle tank\./.test(styleLanding) && styles.styles === STYLES && styles.sizes === '' && pics.every((x) => x.n === 3 && x.rows === 1 && x.drawn && !x.cut) && noStyle.error === 'Choose a shirt or tank.', JSON.stringify([styles, pics, noStyle.error]));
    // Each style's own sizes: one picked is kept only where the next style is made in it.
    const tap = async (p, shirt, size) => { await p.click('[data-shirt="' + shirt + '"]'); if (size) await p.click('[data-size="' + size + '"]'); return shirtOn(p); };
    await pS.evaluate(() => window.scrollTo(0, 0));
    const crop = await tap(pS, 'crop');
    await wait(900);
    const inView = await pS.evaluate(() => { const last = Array.from(document.querySelectorAll('[data-act="size"]')).pop().getBoundingClientRect(), bar = document.querySelector('[data-act="next"]').getBoundingClientRect(); return last.top > 0 && last.bottom <= bar.top; });
    await pS.screenshot({ path: path.join(OUT, 'shirt-styles.png') });
    // At 1280x800 they come up right behind the Continue bar; and the keyboard stays on what it picked.
    await pS.setViewportSize({ width: 1280, height: 800 });
    await pS.evaluate(() => window.scrollTo(0, 0));
    const where = () => pS.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect(), a = document.activeElement;
      return { sizes: box('.size-field').bottom <= box('.flow-foot').top + 1, card: box('.shirt-pick.is-on').top >= box('.flow-head').bottom, y: Math.round(scrollY), focus: a.dataset.shirt || a.dataset.size || a.tagName };
    });
    await pS.focus('[data-shirt="tank"]');
    await pS.keyboard.press('Enter');
    await wait(900);
    const wideTank = await where();
    await pS.keyboard.press('Tab');
    await pS.keyboard.press('Tab');
    await pS.keyboard.press('Space');
    const wideSize = await where();
    await pS.setViewportSize({ width: 390, height: 844 });
    check('picking a style brings its sizes up above the Continue bar on a computer too, and the keyboard stays on the style or size it picked',
      wideTank.sizes && wideTank.card && wideTank.y > 0 && wideTank.focus === 'tank' && wideSize.focus === 'XS' && wideSize.sizes, JSON.stringify([wideTank, wideSize]));
    const cropXl = await tap(pS, 'crop', 'XL'), teeKept = await tap(pS, 'tee'), tee2 = await tap(pS, 'tee', '2XL'), tankNone = await tap(pS, 'tank'), tankXs = await tap(pS, 'tank', 'XS'), cropNone = await tap(pS, 'crop');
    await pS.click('[data-act="next"]');
    await wait(250);
    const noSize = await shirtOn(pS);
    check('each style lists the sizes its blank is made in, in view above Continue; a size carries over only where it’s made',
      crop.label === 'Cropped Muscle Tank size' && crop.sizes === 'S,M,L,XL,2XL' && inView && cropXl.sizes === 'S,M,L,XL*,2XL' && teeKept.label === 'T-Shirt size' && teeKept.sizes === 'S,M,L,XL*,2XL' && /2XL\*/.test(tee2.sizes) &&
      tankNone.label === 'Ladies Tank size' && tankNone.sizes === 'XS,S,M,L,XL,2XL*' && /^XS\*/.test(tankXs.sizes) && cropNone.sizes === 'S,M,L,XL,2XL' && cropNone.styles === 'T-Shirt,Ladies Tank,Cropped Muscle Tank*' && noSize.error === 'Choose your size.', JSON.stringify([crop, inView, cropXl, teeKept, tee2, tankNone, tankXs, cropNone, noSize.error]));
    await pS.click('[data-size="M"]');
    await pS.click('[data-act="next"]');
    await goalToReview(pS);
    const cropReview = await pS.textContent('.flow-body');
    await pS.click('[data-act="next"]');
    await pS.waitForSelector('#sheet', { timeout: 15000 });
    const cass = await row('cass.crop@example.com');
    await pS.goto(asUrl('cass.crop@example.com', '#/profile'));
    await pS.waitForSelector('a[href="#/edit/shirt"]');
    const cassRow = await pS.textContent('a[href="#/edit/shirt"]');
    await pS.click('a[href="#/edit/shirt"]');
    await pS.waitForSelector('.shirt-pick');
    const cassEdit = await shirtOn(pS), cassPics = await pictures(pS);
    await pS.goto(asUrl('cass.crop@example.com', '#/edit/gym'));
    await pS.waitForSelector('.gym-tile');
    await pS.click('[data-act="pick-gym"][data-id="tulsa"]');
    const cassSwap = await pS.textContent('.gym-shirt');
    check('the Cropped Muscle Tank through Review to the sheet, and on the Profile: its row, the pictures with it picked, and the swap a T-Shirts-only gym asks for',
      /Cropped Muscle Tank · M/.test(cropReview) && cass.Shirt === 'Cropped Muscle Tank' && cass.Size === 'M' && /Cropped Muscle Tank · M/.test(cassRow) && cassEdit.styles === 'T-Shirt,Ladies Tank,Cropped Muscle Tank*' && cassEdit.sizes === 'S,M*,L,XL,2XL' && cassPics.n === 3 && cassPics.drawn && !cassPics.cut &&
      /Koda Tulsa is doing T-Shirts only, so choose a size to swap your Cropped Muscle Tank for\./.test(cassSwap) && /T-Shirt sizeXSSMLXL2XL$/.test(cassSwap), JSON.stringify([cass.Shirt, cass.Size, cassRow, cassEdit, cassPics, cassSwap]));
    await cS.close();
    await get('/dev/cell?email=cass.crop%40example.com&col=Status&value=Removed'); // (the counts below start at none)

    // A move to a gym whose shirt isn't made in their size: their Profile says so, and the shirt page too.
    const mo = await api({ action: 'register', gym: 'tulsa', memberType: 'member', first: 'Mo', last: 'Moved', email: 'mo.moved@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'XS',
      setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] } });
    if (!mo.ok) throw new Error('mo.moved: ' + mo.error);
    const cM = await phone();
    const pM = watch(await cM.newPage());
    const shirtPages = async () => {
      await pM.goto(asUrl('mo.moved@example.com', '#/profile'));
      await pM.waitForSelector('a[href="#/edit/shirt"]');
      const line = await pM.textContent('a[href="#/edit/shirt"]');
      await pM.click('a[href="#/edit/shirt"]');
      await pM.waitForSelector('[data-act="size"]');
      return [line, await pM.textContent('.flow-body .lead')];
    };
    const atHome = await shirtPages();
    const moved = await api({ action: 'setup', token: mo.token, gym: 'okc' });
    const atNew = await shirtPages();
    // …and the same for a size that isn't offered any more (12/27/2026: 2XL is the top one).
    await get('/dev/cell?email=mo.moved%40example.com&col=Size&value=4XL');
    const tooBig = await shirtPages();
    await pM.click('[data-size="2XL"]');
    await pM.click('[data-act="save-edit"]');
    await pM.waitForSelector('a[href="#/edit/shirt"]');
    const moFixed = await pM.textContent('a[href="#/edit/shirt"]');
    check('a gym change to one whose shirt isn’t made in their size, or a size that isn’t offered any more: the Profile and the shirt page say so until they pick another',
      moved.ok && atHome.join(' / ') === 'ShirtT-Shirt · XS / Change your size.' && atNew.join(' / ') === 'ShirtT-Shirt · XSKoda OKC’s T-Shirt doesn’t come in XS. Tap to choose your size. / Koda OKC’s T-Shirt doesn’t come in XS. Choose another size or style.' &&
      tooBig.join(' / ') === 'ShirtT-Shirt · 4XLKoda OKC’s T-Shirt doesn’t come in 4XL. Tap to choose your size. / Koda OKC’s T-Shirt doesn’t come in 4XL. Choose another size or style.' && moFixed === 'ShirtT-Shirt · 2XL', JSON.stringify([moved.error, atHome, atNew, tooBig, moFixed]));
    await cM.close();
    await get('/dev/cell?email=mo.moved%40example.com&col=Status&value=Removed');

    // A sign-up left open from before (an XS T-Shirt picked), and a page whose sizes are from an older
    // backend: no third style there, and the server's answer brings the fresh sizes and the reason.
    const cO = await phone();
    const pO = watch(await cO.newPage());
    let oldSizes = false;
    await pO.route('**/api', async (route) => {
      const res = await route.fetch(), body = await res.json();
      if (oldSizes && body.config) body.config.sizes = { tee: ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'], tank: ['XS', 'S', 'M', 'L', 'XL', '2XL'] };
      await route.fulfill({ response: res, json: body });
    });
    let oldPick = { gym: 'ironview', memberType: 'member', first: 'Xan', last: 'Small', phone: '(303) 555-0123', email: 'xan.small@example.com', shirt: 'tee', size: 'XS', goal: 'health', plan: 'recommended', coaches: [],
      track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false } };
    const openWith = async (n, hash) => {
      await pO.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
      await pO.waitForSelector('[data-type="member"]');
      await pO.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), oldPick);
      await pO.goto(BASE + '/?restored=' + n + hash);
      await pO.waitForSelector('.flow-body h1');
      await wait(400);
    };
    await openWith('xs', '#/join/review');
    const xsReview = await pO.textContent('.flow-body');
    oldSizes = true;
    await openWith('old', '#/join/about');
    const oldPage = await shirtOn(pO);
    await pO.goto(BASE + '/?restored=old2#/join/review');
    await pO.waitForSelector('.review-sec');
    await wait(400);
    const oldReview = await pO.textContent('.flow-body');
    await pO.fill('[data-field="password"]', 'koda2027');
    oldSizes = false;
    await pO.click('[data-act="next"]');
    await pO.waitForSelector('[data-field="first"]', { timeout: 15000 });
    await wait(300);
    const xsBack = await shirtOn(pO), xsText = await pO.evaluate(() => document.querySelector('.flow-body').innerText);
    check('an XS T-Shirt from before: today’s page asks for a size on Review; an older backend’s sizes show no third style, and the server sends the person back to pick from the fresh ones',
      /T-Shirt · choose your size/.test(xsReview) && oldPage.styles === 'T-Shirt*,Ladies Tank' && /^XS\*/.test(oldPage.sizes) && /T-Shirt · XS/.test(oldReview) &&
      /Choose your T-Shirt size: S, M, L, XL, 2XL\. Then tap Back to review\./.test(xsText) && xsBack.styles === 'T-Shirt*,Ladies Tank,Cropped Muscle Tank' && xsBack.sizes === 'S,M,L,XL,2XL' && !(await row('xan.small@example.com')).Email, JSON.stringify([oldPage, xsBack, xsText.slice(-260)]));
    // A Cropped Muscle Tank saved on this phone, and a backend put back to one without it: it asks again.
    oldSizes = true;
    oldPick = Object.assign({}, oldPick, { shirt: 'crop', size: 'M' });
    await openWith('crop', '#/join/review');
    const goneReview = await pO.textContent('.flow-body');
    await openWith('crop2', '#/join/about');
    const gone = await shirtOn(pO);
    check('a style the backend doesn’t have (after a rollback) is asked for again, never a size heading with no sizes',
      /Choose your shirt/.test(goneReview) && !/Cropped/.test(goneReview) && gone.styles === 'T-Shirt,Ladies Tank' && gone.sizes === '' && gone.label === '', JSON.stringify([gone, /Choose your shirt/.test(goneReview)]));
    await cO.close();
  }

  // ---------------------------------------------------------------- head coaches and their assistants (1.16.0, 12/15/2026)
  // Kevin, 12/15/2026: "update the sign up to list the head coach and the assistants underneath."
  {
    /** The coaches as shown: the line above them, each card's words top to bottom, and whether anything runs off. */
    const cards = (p) => p.evaluate(() => {
      const all = Array.from(document.querySelectorAll('[data-act="coach"]'));
      return {
        lead: document.querySelector('.flow-body .lead').textContent.split('.')[0],
        cards: all.map((b) => Array.from(b.querySelectorAll('span:not(.avatar):not(.c-team)')).map((s) => s.textContent).join('|')),
        row: all.filter((b) => b.offsetTop === all[0].offsetTop).length,
        wide: document.documentElement.scrollWidth > window.innerWidth || all.some((b) => b.scrollWidth > b.clientWidth),
      };
    });
    const teamsCell = (value) => get('/dev/gym?gym=ironview&col=' + encodeURIComponent('Assistant Coaches') + '&value=' + encodeURIComponent(value));
    const cT = await phone();
    const pT = watch(await cT.newPage());
    await pT.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
    await pT.waitForSelector('[data-type="member"]');
    await pT.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify({ gym: 'ironview', memberType: 'member', first: 'Asa', last: 'Team', phone: '(303) 555-0123', email: 'asa.team@example.com', shirt: 'tee', size: 'M', goal: 'health', plan: 'recommended', coaches: [],
      track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false } })));
    let loads = 0;
    const toCoaches = async () => { await pT.goto(BASE + '/?restored=' + (++loads) + '#/join/coaches'); await pT.waitForSelector('[data-act="coach"]'); return cards(pT); };
    const noTeams = await toCoaches();
    await teamsCell('Kevin: Avery B\nRiley: Blake C, Casey D');
    const teams = await toCoaches();
    check('coaches step: with no Assistant Coaches it’s the plain cards; with them each card has the head coach and the assistants underneath',
      noTeams.lead === 'Tap the coaches in order of preference — your first tap is your #1' && noTeams.cards.join(' / ') === 'Kevin|Coach / Riley|Coach / Jamie|Coach' &&
      teams.lead === 'Each head coach has a team of assistant coaches' && teams.cards.join(' / ') === 'Kevin|Head coach|Assistant coach|Avery B / Riley|Head coach|Assistant coaches|Blake C|Casey D / Jamie|Head coach' && teams.row === 2 && !teams.wide, JSON.stringify([noTeams, teams]));
    await pT.click('[data-name="Riley"] .c-team span:last-child');
    await pT.click('[data-act="coach"][data-name="Kevin"]');
    const ranked = await cards(pT);
    await pT.screenshot({ path: path.join(OUT, 'coach-teams.png'), fullPage: true });
    const phoneWide = [];
    for (const width of [320, 360, 768]) {
      await pT.setViewportSize({ width, height: 844 });
      const at = await cards(pT);
      if (at.wide || at.row !== 2) phoneWide.push(width);
    }
    await pT.setViewportSize({ width: 390, height: 844 });
    await pT.click('[data-act="next"]');
    await pT.waitForFunction(() => !/join\/coaches/.test(location.hash));
    const picked = await pT.evaluate(() => JSON.parse(localStorage.getItem('res27.draft')).coaches.join());
    check('…a tap anywhere on the card, an assistant’s name too, ranks that head coach; two cards to a row at every width',
      ranked.cards[1] === '1|Riley|Head coach · 1st choice|Assistant coaches|Blake C|Casey D' && ranked.cards[0] === '2|Kevin|Head coach · 2nd choice|Assistant coach|Avery B' && !ranked.wide && phoneWide.length === 0 && picked === 'Riley,Kevin', JSON.stringify([ranked, phoneWide, picked]));
    const asa = await api({ action: 'register', gym: 'ironview', memberType: 'member', price: 99, first: 'Asa', last: 'Team', email: 'asa.team@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M',
      setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: ['Riley'] } });
    if (!asa.ok) throw new Error('asa.team: ' + asa.error);
    await pT.goto(asUrl('asa.team@example.com', '#/edit/coaches'));
    await pT.waitForSelector('[data-act="coach"]');
    const onProfile = await cards(pT);
    check('Profile › Coach preference lists the same teams', onProfile.cards.join(' / ') === 'Kevin|Head coach|Assistant coach|Avery B / 1|Riley|Head coach · 1st choice|Assistant coaches|Blake C|Casey D / Jamie|Head coach', JSON.stringify(onProfile));
    await cT.close();
    await teamsCell('');
    await get('/dev/cell?email=asa.team%40example.com&col=Status&value=Removed'); // (the counts below start at none)
  }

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
  // (Their own card says Team Summit before the standings are in: wait for those too.)
  await p32.waitForFunction(() => /Team Summit/.test(document.getElementById('main').innerText) && !document.querySelector('#main [aria-busy="true"]'));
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
  // (Fourth and fifth review 12/11/2026) "Show a day" while a change from an edit page is still saving (its reply slow, the
  // Back arrow at once): it waits for that save, as it does for check-ins (the list stays up, busy, and the day isn't asked
  // for yet), ten seconds at most (the page's clock is moved on here). Then it goes to the day and drops that reply, and
  // nothing waits for it any more: every edit page opens as usual at once, before the reply comes and after it (each said
  // "Saving your last change…" for good).
  /** The list of days: its aria-busy while it's up (null: it's gone). */
  const tourList = (p) => p.evaluate(() => { const l = document.querySelector('#sheet .tour-days'); return l ? l.getAttribute('aria-busy') : null; });
  /** Whether the day at the top says want (within 8 seconds), the list gone. */
  const tourOn = (p, want) => p.waitForFunction((want) => !document.getElementById('sheet') && Array.from(document.querySelectorAll('.day-pill, .side-progress .big')).some((e) => e.textContent.trim() === want), want, { timeout: 8000 }).then(() => true, () => false);
  const c34 = await phone();
  const p34 = watch(await c34.newPage());
  await p34.goto(asUrl('film+tour@example.com', '#/profile'));
  await p34.waitForSelector('a[href="#/edit/goal"]');
  /** Each edit page in turn, opened as its Profile row does: what it shows within 3 seconds (its heading and buttons, or "waiting"), then Cancel. */
  const editPages = async (p) => {
    const seen = [];
    for (const hash of ['#/edit/goal', '#/edit/track', '#/edit/coaches', '#/edit/shirt', '#/edit/password']) {
      await p.evaluate((h) => { location.hash = h; }, hash);
      await p.waitForSelector('.flow-foot [data-act="save-edit"]', { timeout: 3000 }).catch(() => {});
      seen.push(await p.evaluate(() => location.hash + ' ' + (document.querySelector('.flow-body .edit-wait') ? 'waiting' :
        ((document.querySelector('.flow-body h1') || {}).textContent || '') + ': ' + Array.from(document.querySelectorAll('.flow-foot button')).map((b) => b.textContent.trim()).join('|'))));
      await p.click('.flow-foot [data-act="cancel-edit"]');
      await p.waitForFunction(() => !/^#\/edit\//.test(location.hash), null, { timeout: 3000 }).catch(() => {});
    }
    return seen;
  };
  const EDIT_PAGES = ['#/edit/goal Your main focus', '#/edit/track Your daily checklist', '#/edit/coaches Your coaches', '#/edit/shirt Your shirt', '#/edit/password Change password'].map((s) => s + ': Cancel|Save').join();
  await p34.click('a[href="#/edit/goal"]');
  await p34.click('[data-goal="muscle"]');
  const tourSave = {};
  const heldTour = holdReply('setup');
  let tourAsked = 0;
  const countTour = (r) => { if (/\/api$/.test(r.url()) && /"action":"tourDay"/.test(r.postData() || '')) tourAsked += 1; };
  p34.on('request', countTour);
  await p34.route('**/api', heldTour.handler);
  try {
    await p34.click('[data-act="save-edit"]');
    await p34.click('.flow-head [data-act="cancel-edit"]');
    await p34.waitForFunction(() => location.hash === '#/profile');
    await p34.click('button.day-pill');
    await p34.waitForSelector('.tour-days');
    await p34.click('[data-act="tour-day"][data-day="2"]');
    await wait(700);
    tourSave.waiting = { list: await tourList(p34), asked: tourAsked };
    await p34.clock.setFixedTime(new Date(Date.now() + 11000)); // (ten seconds on: it stops waiting)
    tourSave.went = await tourOn(p34, 'Day 2 of 42');
    tourSave.before = await editPages(p34);
    tourSave.reached = heldTour.reached;
    const reply = p34.waitForResponse((r) => /"action":"setup"/.test(r.request().postData() || ''), { timeout: 3000 }).catch(() => {});
    heldTour.letGo();
    await reply;
  } finally {
    heldTour.letGo();
    p34.off('request', countTour);
    await p34.unroute('**/api', heldTour.handler);
  }
  await wait(300);
  tourSave.delivered = heldTour.delivered;
  tourSave.after = await editPages(p34);
  await p34.waitForSelector('.day-pill');
  tourSave.day = await p34.evaluate(() => document.querySelector('.day-pill').textContent.trim());
  tourSave.asked = tourAsked;
  check('walkthrough: a goal saving (its reply slow), the Back arrow, then Show a day: it waits for the save (the list busy, the day not asked for), ten seconds at most; then it goes to the day, and every edit page opens as usual at once (no "Saving your last change…"), before the reply comes and after it',
    tourSave.waiting.list === 'true' && tourSave.waiting.asked === 0 && tourSave.went && tourSave.asked === 1 &&
    tourSave.reached && tourSave.delivered && tourSave.before.join() === EDIT_PAGES && tourSave.after.join() === EDIT_PAGES && tourSave.day === 'Day 2 of 42', JSON.stringify(tourSave));
  await c34.close();
  // (Fifth review 12/11/2026) …a goal saved on a slow connection (the request itself slow on its way), the Back arrow, then
  // Show a day: it waits for the save, so the server has it before the day is asked for. The day keeps it, the next edit page
  // shows it, and a habit saved there keeps it. (The day used to be asked for at once and answered from before the save; the
  // save's own reply was then dropped with the day it was for, and a Save on the next page put the old goal back.)
  const c35 = await phone();
  const p35 = watch(await c35.newPage());
  await p35.goto(asUrl('film+tour@example.com', '#/profile'));
  await p35.waitForSelector('a[href="#/edit/goal"]');
  await p35.click('a[href="#/edit/goal"]');
  await p35.click('[data-goal="performance"]');
  const tourSlow = {};
  const slowSave = holdRequest('setup');
  let slowAsked = 0, savedFirst = null;
  const countSlow = (r) => { if (/\/api$/.test(r.url()) && /"action":"tourDay"/.test(r.postData() || '')) { slowAsked += 1; if (savedFirst === null) savedFirst = slowSave.delivered; } };
  p35.on('request', countSlow);
  await p35.route('**/api', slowSave.handler);
  try {
    await p35.click('[data-act="save-edit"]');
    await p35.click('.flow-head [data-act="cancel-edit"]');
    await p35.waitForFunction(() => location.hash === '#/profile');
    await p35.click('button.day-pill');
    await p35.waitForSelector('.tour-days');
    await p35.click('[data-act="tour-day"][data-day="3"]');
    await wait(700);
    tourSlow.waiting = { held: slowSave.held, list: await tourList(p35), asked: slowAsked };
    slowSave.letGo();
    tourSlow.went = await tourOn(p35, 'Day 3 of 42');
  } finally {
    slowSave.letGo();
    p35.off('request', countSlow);
    await p35.unroute('**/api', slowSave.handler);
  }
  tourSlow.savedFirst = savedFirst;
  await p35.evaluate(() => { location.hash = '#/edit/goal'; });
  await p35.waitForSelector('.flow-foot [data-act="save-edit"]', { timeout: 3000 }).catch(() => {});
  tourSlow.goal = await p35.evaluate(() => (document.querySelector('[data-act="goal"][aria-checked="true"]') || { dataset: {} }).dataset.goal || '');
  await p35.click('.flow-foot [data-act="cancel-edit"]');
  await p35.evaluate(() => { location.hash = '#/edit/track'; });
  await p35.waitForSelector('[data-act="track"][data-id="recovery"]', { timeout: 3000 }).catch(() => {});
  tourSlow.lead = await p35.evaluate(() => (document.querySelector('.flow-body .lead') || {}).textContent || '');
  if (await p35.$('[data-act="track"][data-id="recovery"]')) {
    await p35.click('[data-act="track"][data-id="recovery"][data-val="1"]');
    await p35.click('[data-act="save-edit"]');
    await p35.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).catch(() => {});
  }
  const tourIn = await api({ action: 'login', email: 'film+tour@example.com', password: 'koda2027' });
  const tourSetup = (await api({ action: 'me', token: tourIn.token })).me.person.setup;
  check('walkthrough: a goal saved on a slow connection, the Back arrow, then Show a day: the day is asked for only once the save is in, the next edit page shows the goal saved, and a habit saved there keeps it',
    tourSlow.waiting.held && tourSlow.waiting.list === 'true' && tourSlow.waiting.asked === 0 && tourSlow.savedFirst === true && tourSlow.went &&
    tourSlow.goal === 'performance' && /for Performance\.$/.test(tourSlow.lead) && tourSetup.goal === 'performance' && tourSetup.track.recovery === true, JSON.stringify([tourSlow, tourSetup.goal, tourSetup.track]));
  await c35.close();
  // (Sixth review 12/11/2026) …while it waits for that save, the list says so ("Saving your last change first…", a status
  // a screen reader reads) and its Cancel is off. With nothing saving first there's no such line; Cancel is off while
  // the day loads either way.
  /** The list of days: its aria-busy, the line under it (and its role), and whether its Cancel is off. */
  const tourWait = (p) => p.evaluate(() => {
    const l = document.querySelector('#sheet .tour-days'), note = document.querySelector('#sheet .tour-wait'), cancel = document.querySelector('#sheet [data-act="close-sheet"]');
    return { list: l ? l.getAttribute('aria-busy') : null, note: note ? note.textContent.trim() : '', role: note ? note.getAttribute('role') : '', cancelOff: !!cancel && cancel.disabled };
  });
  const c36 = await phone();
  const p36 = watch(await c36.newPage());
  await p36.goto(asUrl('film+tour@example.com', '#/profile'));
  await p36.waitForSelector('a[href="#/edit/goal"]');
  await p36.click('a[href="#/edit/goal"]');
  await p36.click('[data-goal="health"]');
  const firstSave = {};
  const heldFirst = holdReply('setup');
  await p36.route('**/api', heldFirst.handler);
  try {
    await p36.click('[data-act="save-edit"]');
    await p36.click('.flow-head [data-act="cancel-edit"]');
    await p36.waitForFunction(() => location.hash === '#/profile');
    await p36.click('button.day-pill');
    await p36.waitForSelector('.tour-days');
    await p36.click('[data-act="tour-day"][data-day="2"]');
    await p36.waitForSelector('#sheet .tour-wait', { timeout: 3000 }).catch(() => {});
    firstSave.waiting = await tourWait(p36);
    heldFirst.letGo();
    firstSave.went = await tourOn(p36, 'Day 2 of 42');
  } finally {
    heldFirst.letGo();
    await p36.unroute('**/api', heldFirst.handler);
  }
  const heldDay = holdRequest('tourDay');
  await p36.route('**/api', heldDay.handler);
  try {
    await p36.click('button.day-pill');
    await p36.waitForSelector('.tour-days');
    await p36.click('[data-act="tour-day"][data-day="4"]');
    for (let i = 0; i < 60 && !heldDay.held; i++) await wait(50);
    firstSave.plain = await tourWait(p36);
    heldDay.letGo();
    firstSave.went2 = await tourOn(p36, 'Day 4 of 42');
  } finally {
    heldDay.letGo();
    await p36.unroute('**/api', heldDay.handler);
  }
  check('walkthrough: Show a day while a change saves first says so under the list ("Saving your last change first…", role status), its Cancel off, then goes to the day; with nothing saving first there’s no such line, and Cancel is off while the day loads',
    firstSave.waiting.list === 'true' && firstSave.waiting.note === 'Saving your last change first…' && firstSave.waiting.role === 'status' && firstSave.waiting.cancelOff && firstSave.went &&
    heldDay.held && firstSave.plain.list === 'true' && firstSave.plain.note === '' && firstSave.plain.cancelOff && firstSave.went2, JSON.stringify(firstSave));
  await c36.close();
  // (Sixth review 12/11/2026) Show a day whose answer comes after fresh data the phone asked for meanwhile (it woke), read
  // once the day had changed: that copy is newer by the server's clock, but Show a day's answer still goes in, so the days
  // before have their sample answers. (Left out as the older copy, they were empty: Show a day clears them for the new day's.)
  const c37 = await phone();
  const p37 = watch(await c37.newPage());
  await p37.goto(asUrl('film+tour@example.com', '#/today'));
  await p37.waitForSelector('button.day-pill');
  const forced = {};
  const heldShow = holdReply('tourDay');
  await p37.route('**/api', heldShow.handler);
  try {
    await p37.click('button.day-pill');
    await p37.waitForSelector('.tour-days');
    await p37.click('[data-act="tour-day"][data-day="5"]');
    for (let i = 0; i < 60 && !heldShow.reached; i++) await wait(50);
    forced.reached = heldShow.reached; // (the server is on Day 5 now; the page hasn't heard yet)
    const woke = p37.waitForResponse((r) => /"action":"me"/.test(r.request().postData() || ''), { timeout: 5000 }).then((r) => r.json()).catch(() => null);
    await p37.clock.setFixedTime(new Date(Date.now() + 11 * 60 * 1000));
    await p37.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const wokeMe = await woke;
    forced.wokeDay = wokeMe && wokeMe.me ? wokeMe.me.program.tour : null;
    await wait(300);
    forced.before = heldShow.delivered;
    heldShow.letGo();
    forced.went = await tourOn(p37, 'Day 5 of 42');
  } finally {
    heldShow.letGo();
    await p37.unroute('**/api', heldShow.handler);
  }
  await wait(300);
  forced.day = await todayOn(p37);
  forced.hash = await p37.evaluate(() => location.hash);
  check('walkthrough: Show a day answered after fresh data the phone asked for meanwhile, read once the day had changed: it still lands on the new day as Show a day sent it, the days before with their sample answers',
    forced.reached && forced.wokeDay === 5 && !forced.before && forced.went && forced.hash === '#/today' && /^xxxx/.test(forced.day.week) && !forced.day.overdue, JSON.stringify(forced));
  await c37.close();
  }
  // ---------------------------------------------------------------- finishers, mobility and own habits (1.9.0, 12/10/2026)
  // Kevin, 12/10/2026: "They should be able to pick how many days per week they'd like to do and what days they will
  // get put on. same with mobility work", "For mobility people should be able to choose more than 1", and "let's make
  // it so people can pick multiple of their own additional habits". The workouts come from assets/programs.js (PROGRAMS).
  {
  await get('/dev/reset?at=' + encodeURIComponent('2026-12-11T10:00:00-07:00'));
  const at = (iso) => get('/dev/time?set=' + encodeURIComponent(iso));
  const P = PROGRAMS;
  // A copy of someone's data saved on a phone by app 1.8.0 with backend 1.13.0 (a real one, made by the app as it was
  // before 1.9.0, 12/11/2026; trimmed to what the page reads from it: its days and settings come from the server here).
  const OLD_COPY = {"person":{"id":"RESVR9M","first":"Saved","last":"Looker","email":"saved.look@example.com","type":"Member","payment":"","paid":null,"payState":"none","price":0,"spouse":"","spouseApplied":false,"shirt":"tee","size":"M","coach":"","team":"","gym":"ironview","dailyEmail":true,"setup":{"goal":"fatloss","track":{"nutrition":true,"workout":true,"sleep":true,"protein":false,"hydration":false,"finishers":true,"skill":false,"mobility":true,"recovery":false,"other":true},"plan":"recommended","planOther":"","macros":null,"sleepHours":7,"proteinG":0,"hydrationOz":0,"finishersPerWeek":2,"skill":"","mobility":"Hips and ankles","other":["No alcohol"],"coaches":[]},"askToCoach":false,"addOns":[]},"program":{"start":"2027-01-11","end":"2027-02-21","length":42,"today":"2027-01-20","dayNumber":10,"phase":"during","week":2,"editFrom":"2027-01-18","editTo":"2027-01-20","preview":false,"beta":false},"history":{"2027-01-11":{"a":{"video":1,"workout":1,"finisher":1,"mobility":1},"u":[["video",1,0],["nutrition:m1",1,0],["nutrition:m2",1,0],["nutrition:m3",1,0],["nutrition:snack",1,0],["workout",2,0],["sleep",2,0],["finisher",1,1,2],["mobility",1,0],["other1",1,0],["bonus",1,2]],"d":3,"n":6,"s":4.2,"b":0,"p":4.2,"e":5,"m":12,"f":0,"t":1799712000000},"2027-01-13":{"a":{"video":1,"workout":1,"other1":1},"u":[["video",1,0],["nutrition:m1",1,0],["nutrition:m2",1,0],["nutrition:m3",1,0],["nutrition:snack",1,0],["workout",2,0],["sleep",2,0],["finisher",1,1,2],["mobility",1,0],["other1",1,0],["bonus",1,2]],"d":3,"n":6,"s":3.6,"b":0,"p":3.6,"e":4,"m":11,"f":0,"t":1799884800000},"2027-01-15":{"a":{"video":1,"workout":1,"other1":1},"u":[["video",1,0],["nutrition:m1",1,0],["nutrition:m2",1,0],["nutrition:m3",1,0],["nutrition:snack",1,0],["workout",2,0],["sleep",2,0],["finisher",1,1,2],["mobility",1,0],["other1",1,0]],"d":3,"n":6,"s":3.6,"b":0,"p":3.6,"e":4,"m":11,"f":0,"t":1800057600000},"2027-01-17":{"a":{"video":1,"workout":1,"other1":1},"u":[["video",1,0],["nutrition:m1",1,0],["nutrition:m2",1,0],["nutrition:m3",1,0],["nutrition:snack",1,0],["workout",2,0],["sleep",2,0],["finisher",1,1,2],["mobility",1,0],["other1",1,0],["bonus",1,2]],"d":3,"n":6,"s":3.3,"b":0,"p":3.3,"e":4,"m":12,"f":1,"t":1800230400000},"2027-01-20":{"a":{"video":1,"finisher":1},"u":[["video",1,0],["nutrition:m1",1,0],["nutrition:m2",1,0],["nutrition:m3",1,0],["nutrition:snack",1,0],["workout",2,0],["sleep",2,0],["finisher",1,1,2],["mobility",1,0],["other1",1,0]],"d":1,"n":6,"s":1.7,"b":0,"p":1.7,"e":2,"m":12,"f":0,"t":1800489600000}},"checklists":{"2027-01-18":[{"id":"video","label":"Watched the daily video","sub":"Build Your Plate by Hand","icon":"play","units":[["video",1,0]]},{"id":"nutrition","label":"Followed my nutrition plan","sub":"Resolutions Recommended Plan","icon":"plate","kind":"meals","units":[["nutrition:m1",1,0,"Breakfast"],["nutrition:m2",1,0,"Lunch"],["nutrition:m3",1,0,"Dinner"],["nutrition:snack",1,0,"Snacks or none"]]},{"id":"workout","label":"Daily workout","sub":"Koda Workout, run, bike, swim, walk, hike, sports…","icon":"dumbbell","units":[["workout",2,0]]},{"id":"sleep","label":"Slept 7+ hours","sub":"Time in bed","icon":"moon","units":[["sleep",2,0]]},{"id":"finisher","label":"Finisher workout","sub":"Goal: 2 a week · counts on the days you do one","icon":"bolt","units":[["finisher",1,1,2]]},{"id":"mobility","label":"Mobility","sub":"Hips and ankles","icon":"stretch","units":[["mobility",1,0]]},{"id":"other1","label":"No alcohol","sub":"","icon":"star","units":[["other1",1,0]]}],"2027-01-19":[{"id":"video","label":"Watched the daily video","sub":"Protein First: Your Target and 7 Rules","icon":"play","units":[["video",1,0]]},{"id":"nutrition","label":"Followed my nutrition plan","sub":"Resolutions Recommended Plan","icon":"plate","kind":"meals","units":[["nutrition:m1",1,0,"Breakfast"],["nutrition:m2",1,0,"Lunch"],["nutrition:m3",1,0,"Dinner"],["nutrition:snack",1,0,"Snacks or none"]]},{"id":"workout","label":"Daily workout","sub":"Koda Workout, run, bike, swim, walk, hike, sports…","icon":"dumbbell","units":[["workout",2,0]]},{"id":"sleep","label":"Slept 7+ hours","sub":"Time in bed","icon":"moon","units":[["sleep",2,0]]},{"id":"finisher","label":"Finisher workout","sub":"Goal: 2 a week · counts on the days you do one","icon":"bolt","units":[["finisher",1,1,2]]},{"id":"mobility","label":"Mobility","sub":"Hips and ankles","icon":"stretch","units":[["mobility",1,0]]},{"id":"other1","label":"No alcohol","sub":"","icon":"star","units":[["other1",1,0]]}],"2027-01-20":[{"id":"video","label":"Watched the daily video","sub":"Wig Wednesday: Week 1 Standings","icon":"play","units":[["video",1,0]]},{"id":"nutrition","label":"Followed my nutrition plan","sub":"Resolutions Recommended Plan","icon":"plate","kind":"meals","units":[["nutrition:m1",1,0,"Breakfast"],["nutrition:m2",1,0,"Lunch"],["nutrition:m3",1,0,"Dinner"],["nutrition:snack",1,0,"Snacks or none"]]},{"id":"workout","label":"Daily workout","sub":"Koda Workout, run, bike, swim, walk, hike, sports…","icon":"dumbbell","units":[["workout",2,0]]},{"id":"sleep","label":"Slept 7+ hours","sub":"Time in bed","icon":"moon","units":[["sleep",2,0]]},{"id":"finisher","label":"Finisher workout","sub":"Goal: 2 a week · counts on the days you do one","icon":"bolt","units":[["finisher",1,1,2]]},{"id":"mobility","label":"Mobility","sub":"Hips and ankles","icon":"stretch","units":[["mobility",1,0]]},{"id":"other1","label":"No alcohol","sub":"","icon":"star","units":[["other1",1,0]]}]},"totals":{"points":16.4,"days":5}};
  // …and a sign-up left half-done on a phone by that app (3 finishers a week, the mobility words, one habit of its own).
  const OLD_DRAFT = {"gym":"ironview","memberType":"member","payment":"","first":"Draft","last":"Old","phone":"(303) 555-0123","email":"draft.old@example.com","shirt":"tee","size":"M","spouse":false,"spouseName":"","goal":"fatloss","track":{"nutrition":true,"workout":true,"sleep":true,"protein":false,"hydration":false,"finishers":true,"skill":false,"mobility":true,"recovery":false,"other":true},"touched":{"hydration":true,"protein":true,"finishers":true,"skill":true,"mobility":true,"recovery":true,"otherText":true,"other":true},"plan":"recommended","planOther":"","macros":{"protein":"","carbs":"","fat":"","calories":"","wantHelp":false},"sleepHours":7,"proteinG":"","bodyweight":"","hydrationOz":"","hydrationMode":"weight","finishersPerWeek":3,"skill":"","mobility":"Hips and ankles","other":["Read 10 pages"],"coaches":[],"addOns":[],"sawBeta":false};
  const tokenOf = async (email) => (await api({ action: 'login', email, password: 'koda2027' })).token;
  const setupFor = async (token) => (await api({ action: 'me', token })).me.person.setup;
  /** A change to someone's setup made on "another phone" (the API), starting from what the server has. */
  const changeSetup = async (token, more) => {
    const s = await setupFor(token);
    const words = s.own.map((h) => h.text);
    const r = await api({ action: 'setup', token, setup: Object.assign({}, s, { own: words, other: words }, more) });
    if (!r.ok) throw new Error('changeSetup: ' + r.error);
    return r;
  };
  const tiny = (scheme) => browser.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme || 'light' });
  /** Their own habits on the habits page: the boxes, the notes under them, the Add button, the line at three ("!": the warning color), the ideas on, each remove button's size, and what has focus. */
  const ownOn = (p) => p.evaluate(() => {
    const line = document.querySelector('.track-more .pick-line'), el = document.activeElement || {};
    return {
      boxes: Array.from(document.querySelectorAll('.own-box input')).map((i) => i.value),
      same: Array.from(document.querySelectorAll('.own-same')).map((s) => s.textContent).filter(Boolean),
      add: !!document.querySelector('[data-act="own-add"]'),
      line: line ? (line.classList.contains('is-over') ? '!' : '') + line.textContent : '',
      ideas: Array.from(document.querySelectorAll('[data-act="idea"][data-target="other"][aria-pressed="true"]')).map((c) => c.dataset.val),
      removes: Array.from(document.querySelectorAll('[data-act="own-remove"]')).map((b) => Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))),
      focus: el.id || (el.dataset && el.dataset.act) || '',
    };
  });
  /** How far the page runs past the screen's right edge (0 or less: no sideways scroll). */
  const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  /** This feature's buttons under 44px tall and its words under 13px, as the page is now. */
  const tooSmall = (p) => p.evaluate(() => {
    const shown = (e) => !!e.offsetParent;
    const buttons = Array.from(document.querySelectorAll('.pick-btn, .own-x, .own-add, .idea-chips .chip, .wo-btn, .wo-place button, .wo-videos a, .pick-days .btn')).filter(shown)
      .filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.className + ' ' + Math.round(b.getBoundingClientRect().height) + 'px');
    const words = Array.from(document.querySelectorAll('.pick-label, .pick-btn, .pick-line, .health-line, .own-same, .pick-days p, .save-state.is-changed, .wo-note, .wo-format, .wo-small, .wo-moves li, .wo-line, .wo-session, .wo-dose, .wo-videos a, .wo-area h4, .wo-drill h5, .wo-part')).filter(shown)
      .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.className + ' ' + getComputedStyle(e).fontSize);
    return buttons.concat(words);
  });
  /** The week's day buttons in a card: all in one row, on screen and 44px tall. */
  const dayRow = (p, card) => p.evaluate((card) => {
    const r = Array.from(document.querySelectorAll(card + ' .day-btn')).map((b) => b.getBoundingClientRect());
    return r.length === 7 && new Set(r.map((x) => Math.round(x.top))).size === 1 && r.every((x) => x.left >= 0 && x.right <= window.innerWidth && x.height >= 44);
  }, card);
  /** A checklist row by its key, with its workout as shown (null when it isn't on the list). */
  const rowOf = (p, key) => p.evaluate((key) => {
    const btn = document.querySelector('#checklistCard [data-act="answer"][data-key="' + key + '"]');
    if (!btn) return null;
    const li = btn.closest('.ci'), open = li.querySelector('[data-act="wo-open"]:not([data-val="end"])'), load = li.querySelector('[data-act="wo-load"]'), wo = li.querySelector('.wo');
    const all = (sel) => (wo ? Array.from(wo.querySelectorAll(sel)).map((e) => e.textContent.replace(/\u00a0/g, ' ').trim()) : []);
    const place = wo && wo.querySelector('[data-act="wo-place"][aria-pressed="true"]');
    return {
      label: li.querySelector('.ci-label').textContent, sub: (li.querySelector('.ci-sub') || {}).textContent || '', done: li.classList.contains('is-done'),
      button: open ? open.textContent.trim() : load ? load.textContent.trim() : '', expanded: open ? open.getAttribute('aria-expanded') : null,
      buttonH: open ? Math.round(open.getBoundingClientRect().height) : 0, open: !!wo, place: place ? place.textContent : '',
      notes: all('.wo-note'), small: all('.wo-small'), format: all('.wo-format').join(''), moves: all('.wo-moves li'), rest: all('.wo-moves li.is-rest'),
      lines: all('.wo-line'), areas: all('.wo-area h4'), sessions: all('.wo-session'), drills: all('.wo-drill h5'), parts: all('.wo-part'),
      videos: wo ? Array.from(wo.querySelectorAll('.wo-videos a')).map((a) => [a.textContent.replace(/^Video: /, ''), a.getAttribute('href'), a.getAttribute('target')]) : [],
      order: wo ? Array.from(wo.children).map((e) => e.classList[0] || e.tagName.toLowerCase()) : [],
    };
  }, key);
  /** Today or a day's page, once it's that day's list (the page shows the copy it saved first). */
  const dayOn = (p, date) => p.waitForSelector('#checklistCard[data-date="' + date + '"]', { timeout: 15000 });
  /** Once a row's workout has loaded (its button says See …). */
  const loaded = (p, key) => p.waitForSelector('#checklistCard [data-act="wo-open"][data-key="' + key + '"]', { timeout: 15000 });
  const saved = (p) => p.waitForFunction(() => /^Saved$/.test(((document.querySelector('#checklistCard .save-state') || {}).textContent || '').trim()), null, { timeout: 8000 });
  /** The Profile's rows that open something: { their label: [what they say, where they go] }. */
  const profileRows = (p) => p.evaluate(() => {
    const o = {};
    document.querySelectorAll('#main a.list-row').forEach((a) => { const m = a.querySelector('.meta'), t = a.querySelector('.title'); if (m && t) o[m.textContent] = [t.textContent, a.getAttribute('href')]; });
    return o;
  });
  /** The Profile's "Finisher and mobility days" row opens the days page, which then goes back to the Profile (review 12/11/2026). */
  const DAYS_ROW_HREF = '#/edit/days?from=profile';

  // (1) The new pieces' colors at every gym, light and dark: words read at 4.5:1 or better on what's behind
  // them (3:1 when big), and a picked day or area shows against the card (fill or edge at 3:1), as in (1) above.
  const INK_HTML = '<section class="card card-pad detail-card"><h3>Finishers</h3><div class="pick-label" data-ink="pick label">Which days?</div>' +
    '<div class="day-row"><button class="pick-btn day-btn is-on" data-ink="picked day" data-edge="picked day">Mon</button><button class="pick-btn day-btn" data-ink="day">Tue</button></div>' +
    '<div class="area-grid"><button class="pick-btn area-btn is-on" data-ink="picked area" data-edge="picked area">Hips and quads</button><button class="pick-btn area-btn" data-ink="area">Hamstrings</button></div>' +
    '<p class="pick-line" data-ink="help line">Pick 2 or 3 days.</p><p class="pick-line is-over" data-ink="help line past the most">Pick 2 or 3 days.</p>' +
    '<div class="field own-box"><span class="hint own-same" data-ink="repeat note">You already have this one, so it counts once.</span></div></section>' +
    '<p class="health-line"><span data-ink="health line">Ask your doctor first.</span></p>' +
    '<section class="card card-pad pick-days"><h3 data-ink="pick-days title">Pick your days</h3><p data-ink="pick-days words">Finishers now have their own days.</p></section>' +
    '<section class="card"><div class="card-head"><h3>Your checklist</h3><span class="save-state is-changed"><span class="dot"></span><span data-ink="list changed">Your list changed, so one answer wasn’t kept.</span></span></div>' +
    '<ul class="checklist"><li class="ci"><span class="ci-icon"></span><div><div class="ci-label">Finisher: Press and row</div><div class="ci-sub">15 min · Chest and back</div></div><div class="yn"></div>' +
    '<div class="ci-wide"><button class="btn btn-secondary btn-block wo-btn" data-ink="workout button">Hide</button><div class="wo">' +
    '<div class="seg wo-place"><button class="is-on" data-ink="place picked">At the gym</button><button data-ink="place">At home</button></div>' +
    '<p class="wo-note" data-ink="note">Do your tester first.</p><p class="wo-format" data-ink="format">Every 3:00 for 5 rounds</p><p class="wo-small" data-ink="small line">Warm up first.</p>' +
    '<ul class="wo-moves"><li data-ink="move">8–10 heavy dumbbell bench presses</li><li class="is-rest" data-ink="rest">Rest until the next round</li></ul>' +
    '<p class="wo-line" data-ink="how line"><b>How:</b> Pick weights.</p><div class="wo-videos"><a href="#" data-ink="video link">Bench press</a></div>' +
    '<section class="wo-area"><h4 data-ink="area name">Hips and quads</h4><p class="wo-session" data-ink="session">Roll and open · 10 min</p><div class="wo-drill"><p class="wo-part" data-ink="step">1 · Soft tissue</p><h5 data-ink="drill">Foam roll</h5>' +
    '<p class="wo-dose" data-ink="dose">90 seconds each leg</p><p class="wo-line wo-caution"><span data-ink="caution">Ease off if it pinches.</span></p></div></section></div></div></li></ul></section>';
  for (const scheme of ['light', 'dark']) {
    const cc = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme });
    const pc = watch(await cc.newPage());
    const low = [];
    for (const g of CONTENT.gyms) {
      await pc.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=' + g.id + '#/'));
      await pc.waitForSelector('.l-hero');
      const found = await pc.evaluate((html) => {
        const box = document.createElement('div');
        box.className = 'container';
        box.innerHTML = html;
        document.body.appendChild(box);
        const parse = (s) => { const m = String(s).match(/[\d.]+/g) || ['0', '0', '0']; return { r: +m[0], g: +m[1], b: +m[2], a: m.length > 3 ? +m[3] : 1 }; };
        const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
        const behind = (el) => {
          const layers = [];
          for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
          let out = { r: 255, g: 255, b: 255, a: 1 };
          for (let i = layers.length - 1; i >= 0; i--) out = over(layers[i], out);
          return out;
        };
        const lum = (c) => { const ch = [c.r, c.g, c.b].map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]; };
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const out = [];
        box.querySelectorAll('[data-ink]').forEach((el) => {
          const cs = getComputedStyle(el), bg = behind(el), size = parseFloat(cs.fontSize);
          const need = size >= 24 || (Number(cs.fontWeight) >= 700 && size >= 18.66) ? 3 : 4.5;
          const r = ratio(over(parse(cs.color), bg), bg);
          if (!(r >= need)) out.push(el.dataset.ink + ' ' + r.toFixed(2));
        });
        box.querySelectorAll('[data-edge]').forEach((el) => {
          const cs = getComputedStyle(el), card = behind(el.parentElement);
          const best = Math.max(ratio(over(parse(cs.backgroundColor), card), card), ratio(over(parse(cs.borderTopColor), card), card));
          if (!(best >= 3)) out.push(el.dataset.edge + ' fill or edge ' + best.toFixed(2));
        });
        box.remove();
        return out;
      }, INK_HTML);
      found.forEach((x) => low.push(g.id + ' ' + x));
    }
    check('days, areas, own habits and the workouts (' + scheme + '): their words read at 4.5:1 or better at all six gyms (3:1 when big), and a picked day or area shows against the card', low.length === 0, low.slice(0, 8).join(' | '));
    await cc.close();
  }

  // (2) A sign-up with three habits of their own, finishers on two days, and two mobility areas on three days.
  const c40 = await phone();
  const p40 = watch(await c40.newPage());
  await p40.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p40.waitForSelector('[data-type="member"]');
  await p40.click('[data-type="member"]');
  await gymStep(p40, 'ironview');
  await p40.waitForSelector('[data-field="first"]');
  await p40.fill('[data-field="first"]', 'Pat');
  await p40.fill('[data-field="last"]', 'Picks');
  await p40.fill('[data-field="phone"]', '303-555-0123');
  await p40.fill('[data-field="email"]', 'pat.picks@example.com');
  await p40.fill('[data-field="password"]', 'koda2027');
  await p40.click('[data-shirt="tee"]');
  await p40.click('[data-size="M"]');
  await p40.click('[data-act="next"]');
  await p40.waitForSelector('[data-goal="fatloss"]');
  await p40.click('[data-goal="fatloss"]');
  await p40.click('[data-act="next"]');
  await p40.waitForSelector('[data-act="track"]');
  for (const [id, v] of [['hydration', 0], ['finishers', 1], ['skill', 0], ['mobility', 1], ['recovery', 0]]) await p40.click(`[data-act="track"][data-id="${id}"][data-val="${v}"]`);
  const own1 = await ownOn(p40);
  await p40.click('[data-act="idea"][data-target="other"][data-val="No alcohol"]');
  const own2 = await ownOn(p40);
  check('own habits: Fat Loss’s "8,000+ steps" in the first box; a tapped idea goes in a box of its own, each box with a 44px remove button, and "Add another habit" under them',
    own1.boxes.join('|') === '8,000+ steps' && own1.add && own1.removes.length === 0 && own2.boxes.join('|') === '8,000+ steps|No alcohol' && own2.ideas.join('|') === 'No alcohol|8,000+ steps' &&
    own2.removes.length === 2 && own2.removes.every((n) => n >= 44) && own2.add, JSON.stringify([own1, own2]));
  // (Review 12/11/2026: a shorter label over the ideas.)
  const ideaLabels = await p40.$$eval('.idea-label', (els) => els.map((e) => [e.textContent, e.nextElementSibling ? e.nextElementSibling.className : '']));
  check('own habits: the ideas under them are labelled "Ideas: tap to add or remove."', ideaLabels.length === 1 && ideaLabels[0][0] === 'Ideas: tap to add or remove.' && /idea-chips/.test(ideaLabels[0][1]), JSON.stringify(ideaLabels));
  await p40.click('[data-act="own-add"]');
  await p40.waitForSelector('#own2');
  const own3 = await ownOn(p40);
  await p40.locator('#own2').pressSequentially('no  ALCOHOL');
  const own4 = await ownOn(p40);
  await p40.fill('#own2', 'Read 10 pages');
  const own5 = await ownOn(p40);
  check('"Add another habit" opens a third box with the cursor in it (and goes: three is the most); one typed again says so nicely, and the note goes when it’s changed',
    own3.boxes.join('|') === '8,000+ steps|No alcohol|' && own3.focus === 'own2' && !own3.add && own4.same.join('|') === 'You already have this one, so it counts once.' && own5.same.length === 0, JSON.stringify([own3, own4, own5]));
  const fourth = CONTENT.otherIdeas.find((x) => !['8,000+ steps', 'No alcohol', 'Read 10 pages'].includes(x));
  await p40.click(`[data-act="idea"][data-target="other"][data-val="${fourth}"]`);
  const own6 = await ownOn(p40);
  check('a fourth habit tapped changes nothing: the line under them turns to the warning color',
    own6.boxes.join('|') === '8,000+ steps|No alcohol|Read 10 pages' && own6.line === '!That’s three, the most you can add. Take one off to add another.' && !own6.ideas.includes(fourth), JSON.stringify(own6));
  await p40.click('[data-act="own-remove"][data-i="1"]');
  const own7 = await ownOn(p40);
  await p40.click('[data-act="idea"][data-target="other"][data-val="No alcohol"]');
  const own8 = await ownOn(p40);
  check('taking one off moves the rest up and brings back "Add another habit" (focus on it); an idea then fills the free place',
    own7.boxes.join('|') === '8,000+ steps|Read 10 pages' && own7.add && own7.focus === 'own-add' && own8.boxes.join('|') === '8,000+ steps|Read 10 pages|No alcohol' && own8.line === 'That’s three, the most you can add. Take one off to add another.', JSON.stringify([own7, own8]));
  await p40.screenshot({ path: path.join(OUT, 'picks-01-own-habits.png'), fullPage: true });
  // Typed three, then a reload, then a new goal: all three stay.
  await p40.reload();
  await p40.waitForSelector('.own-box');
  const own9 = await ownOn(p40);
  await p40.click('[data-act="back"]');
  await p40.waitForSelector('[data-goal="muscle"]');
  await p40.click('[data-goal="muscle"]');
  await p40.click('[data-act="next"]');
  await p40.waitForSelector('.own-box');
  const own10 = await ownOn(p40);
  const habits10 = await habitsOn(p40);
  check('…the three stay through a reload and a new goal (Muscle Gain, with no habit of its own to suggest)',
    own9.boxes.join('|') === own8.boxes.join('|') && own10.boxes.join('|') === own8.boxes.join('|') && habits10.h.other.v === 'Y' && yesOf(habits10) === 'nutrition,workout,sleep,protein,finishers,mobility,other', JSON.stringify([own9.boxes, own10.boxes, habits10.h]));
  await p40.click('[data-act="next"]');
  await p40.waitForSelector('#finisherCard');
  await p40.click('[data-plan="recommended"]');
  await p40.fill('[data-field="proteinG"]', '150');
  // Nothing picked where it has to be: no finisher day, no area, one mobility day.
  await tapPicks(p40, 'finisherDays', [1, 3]);
  await tapPicks(p40, 'mobilityDays', [2]);
  await p40.click('[data-act="next"]');
  await wait(300);
  const short = await picksOn(p40);
  check('Continue with no finisher day, no area and one mobility day: each says what it needs, and the page stays',
    /#\/join\/details$/.test(p40.url()) && short.fin === '' && short.finLines.join('|') === 'Pick 1 to 3 days for your finishers.' && short.mobLines.join('|') === 'Pick what you want to loosen up.|Pick 2 or 3 days for your mobility.', JSON.stringify(short));
  await tapPicks(p40, 'finisherDays', [1, 3, 5, 6]);
  const finOver = await picksOn(p40);
  await tapPicks(p40, 'finisherDays', [3, 5, 4]);
  await tapPicks(p40, 'mobilityAreas', ['hips', 'shoulders', 'ankles']);
  const areaOver = await picksOn(p40);
  await tapPicks(p40, 'mobilityDays', [2, 6, 7]);
  const dayOver = await picksOn(p40);
  // (Review 12/11/2026: the line says why the tap did nothing, in the warning color; the next tap puts the usual words back.)
  check('a tap past the most changes nothing, and the line under it says so in the warning color ("That’s 3 days, the most. Tap one off to pick another."): a 4th finisher day, a 3rd area, a 4th mobility day; the next tap puts the usual line back',
    finOver.fin === '1,3,5' && finOver.finLines.join('|') === '!That’s 3 days, the most. Tap one off to pick another.' &&
    areaOver.areas === 'shoulders,hips' && areaOver.mobLines[0] === '!That’s 2 areas, the most. Tap one off to pick another.' && areaOver.finLines.join('|') === 'Pick 1 to 3 days. Leave a day between finishers if you can.' &&
    dayOver.fin === '1,4' && dayOver.mob === '2,4,6' && dayOver.mobLines.join('|') === 'Pick 1 or 2. Each takes about 10 minutes, so two is about 20.|!That’s 3 days, the most. Tap one off to pick another.', JSON.stringify([finOver, areaOver, dayOver]));
  const detailsLook = [await sideways(p40), await tooSmall(p40), await dayRow(p40, '#finisherCard'), await dayRow(p40, '#mobilityCard'), (await picksOn(p40)).health];
  await p40.screenshot({ path: path.join(OUT, 'picks-02-details.png'), fullPage: true });
  check('…the details page on a phone: nothing sideways, the days in one row of 44px buttons, nothing too small, and the health line once', detailsLook[0] <= 0 && detailsLook[1].length === 0 && detailsLook[2] && detailsLook[3] && detailsLook[4] === 1, JSON.stringify(detailsLook));
  for (let i = 0; i < 4 && !(await p40.$('.review-sec')); i++) { await p40.click('[data-act="next"]'); await wait(250); }
  await p40.waitForSelector('.review-sec');
  const patReview = (await p40.textContent('.flow-body')).replace(/\s+/g, ' ');
  check('Review lists the finisher days, both areas and their days, and all three habits of their own',
    /Finishers: Mon, Thu/.test(patReview) && /Mobility: Hips and quads \+ Shoulders and upper back \(Tue, Thu, Sat\)/.test(patReview) && /8,000\+ steps/.test(patReview) && /Read 10 pages/.test(patReview) && /No alcohol/.test(patReview), patReview.slice(0, 500));
  if (await p40.$('[data-field="password"]')) await p40.fill('[data-field="password"]', 'koda2027');
  await p40.click('[data-act="next"]');
  await p40.waitForSelector('#sheet', { timeout: 15000 });
  await p40.click('[data-act="close-sheet"]');
  const patRow = await row('pat.picks@example.com');
  const patToken = await tokenOf('pat.picks@example.com');
  const patSetup = await setupFor(patToken);
  // (Two areas read "A + B (days)" on the sheet, plain spaces: review 12/11/2026.)
  check('…saved as picked: the sheet says "Finishers Mon, Thu", "Mobility: Hips and quads + Shoulders and upper back (Tue, Thu, Sat)" and each habit; they’re numbered 1 to 3, with nothing left to pick',
    /Finishers Mon, Thu/.test(patRow['Daily Checklist']) && String(patRow['Daily Checklist']).indexOf('Mobility: Hips and quads + Shoulders and upper back (Tue, Thu, Sat)') >= 0 && /Other: 8,000\+ steps · Other: Read 10 pages · Other: No alcohol/.test(patRow['Daily Checklist']) &&
    patSetup.own.map((h) => h.n + ':' + h.text).join('|') === '1:8,000+ steps|2:Read 10 pages|3:No alcohol' && patSetup.finisherDays.join() === '1,4' && patSetup.mobilityAreas.join() === 'hips,shoulders' && patSetup.mobilityDays.join() === '2,4,6' && patSetup.pickDays === false,
    patRow['Daily Checklist'] + ' ' + JSON.stringify(patSetup));
  await p40.waitForSelector('#previewHead');
  const patBefore = await p40.evaluate(() => {
    const card = document.getElementById('previewHead').closest('.card');
    return { lead: card.querySelector('.card-body').textContent, rows: Array.from(card.querySelectorAll('.ci')).map((li) => [li.querySelector('.ci-label').textContent, (li.querySelector('.ci-sub') || {}).textContent || '', li.querySelector('.badge').textContent]), card: !!document.querySelector('.pick-days') };
  });
  const rowNamed = (rows, re) => rows.find((r) => re.test(r[0])) || [];
  check('before Day 1: "Starting Day 1, here’s your daily checklist.", the finisher on Mon, Thu ("2 days a week"), mobility with its areas and days ("3 days a week"), each habit of their own, and no "Pick your days" card',
    /Starting Day 1, here’s your daily checklist\./.test(patBefore.lead) && rowNamed(patBefore.rows, /^Finisher/).slice(1).join('|') === 'Mon, Thu|2 days a week' &&
    rowNamed(patBefore.rows, /^Mobility/).slice(1).join('|') === 'Hips and quads\u00a0+ Shoulders and upper back · Tue, Thu, Sat|3 days a week' &&
    ['8,000+ steps', 'Read 10 pages', 'No alcohol'].every((h) => patBefore.rows.some((r) => r[0] === h && r[2] === 'yes / no')) && !patBefore.card, JSON.stringify(patBefore));
  await p40.screenshot({ path: path.join(OUT, 'picks-03-before-day1.png'), fullPage: true });

  // (3) The bug to avoid: three typed, a reload, a new goal, then a new shirt size on the Profile, and one was gone.
  await p40.goto(BASE + '/#/edit/goal');
  await p40.waitForSelector('[data-goal="performance"]');
  await p40.click('[data-goal="performance"]');
  await p40.click('[data-act="save-edit"]');
  await p40.waitForFunction(() => location.hash === '#/profile');
  await p40.goto(BASE + '/#/edit/shirt');
  await p40.waitForSelector('[data-act="size"][data-size="L"]');
  await p40.click('[data-act="size"][data-size="L"]');
  await p40.click('[data-act="save-edit"]');
  await p40.waitForFunction(() => location.hash === '#/profile');
  await wait(300);
  const patProfile = (await p40.textContent('#main')).replace(/\s+/g, ' ');
  const patAfter = await setupFor(patToken);
  const patRow2 = await row('pat.picks@example.com');
  check('…a new goal, then a new shirt size on the Profile: all three habits, the days and the areas are still there (Profile and sheet)',
    patAfter.goal === 'performance' && patRow2.Size === 'L' && patAfter.own.map((h) => h.text).join('|') === '8,000+ steps|Read 10 pages|No alcohol' && patAfter.finisherDays.join() === '1,4' && patAfter.mobilityDays.join() === '2,4,6' &&
    /Other: 8,000\+ steps · Other: Read 10 pages · Other: No alcohol/.test(patRow2['Daily Checklist']) && /Finishers: Mon, Thu/.test(patProfile) && /Mobility: Hips and quads \+ Shoulders and upper back \(Tue, Thu, Sat\)/.test(patProfile) && /Read 10 pages/.test(patProfile),
    JSON.stringify([patAfter.goal, patAfter.own, patRow2.Size]) + ' ' + patProfile.slice(0, 300));
  // (Review 12/11/2026) The Profile's "Daily checklist" names Finishers and Mobility without their days: those have a
  // row of their own, "Finisher and mobility days", which opens the short days page (from=profile).
  const patRows = await profileRows(p40);
  check('Profile: "Daily checklist" lists just "Finishers" and "Mobility"; "Finisher and mobility days" says "Finishers: Mon, Thu · Mobility: Hips and quads + Shoulders and upper back (Tue, Thu, Sat)" and opens the days page from the Profile',
    !!patRows['Daily checklist'] && patRows['Daily checklist'][0].split(' · ').filter((x) => /^(Finishers|Mobility)\b/.test(x)).join('|') === 'Finishers|Mobility' &&
    !!patRows['Finisher and mobility days'] && patRows['Finisher and mobility days'][0] === 'Finishers: Mon, Thu · Mobility: Hips and quads\u00a0+ Shoulders and upper back (Tue, Thu, Sat)' && patRows['Finisher and mobility days'][1] === DAYS_ROW_HREF,
    JSON.stringify(patRows));
  // A shirt saved on a page opened before a change on another phone changes only the shirt.
  const sam = await api({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Sam', last: 'Stale', email: 'sam.stale@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M',
    setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true, other: true }, plan: 'recommended', sleepHours: 7, own: ['Walk the dog', 'No phone in bed'], other: ['Walk the dog', 'No phone in bed'], coaches: [] } });
  const c41 = await phone();
  const p41 = watch(await c41.newPage());
  await p41.goto(asUrl('sam.stale@example.com', '#/edit/shirt'));
  await p41.waitForSelector('[data-act="size"][data-size="XL"]');
  await changeSetup(sam.token, { own: ['No phone in bed'], other: ['No phone in bed'] });
  await p41.click('[data-act="size"][data-size="XL"]');
  await p41.click('[data-act="save-edit"]');
  await p41.waitForFunction(() => location.hash === '#/profile');
  const samAfter = await setupFor(sam.token);
  check('a shirt size saved on a page left open before a change on another phone: only the size changes, the habits stay as changed',
    sam.ok && (await row('sam.stale@example.com')).Size === 'XL' && samAfter.own.map((h) => h.text).join('|') === 'No phone in bed', JSON.stringify([sam.error, samAfter.own]));
  await c41.close();
  // A 320px phone (dark): the habits page with three habits of their own (one long), and the details page.
  const c48 = await tiny('dark');
  const p48 = watch(await c48.newPage());
  await p48.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p48.waitForSelector('[data-type="member"]');
  await p48.click('[data-type="member"]');
  await gymStep(p48, 'ironview');
  await p48.waitForSelector('[data-field="first"]');
  await p48.fill('[data-field="first"]', 'Tia');
  await p48.fill('[data-field="last"]', 'Tiny');
  await p48.fill('[data-field="phone"]', '303-555-0123');
  await p48.fill('[data-field="email"]', 'tia.tiny@example.com');
  await p48.fill('[data-field="password"]', 'koda2027');
  await p48.click('[data-shirt="tee"]');
  await p48.click('[data-size="S"]');
  await p48.click('[data-act="next"]');
  await p48.waitForSelector('[data-goal="fatloss"]');
  await p48.click('[data-goal="fatloss"]');
  await p48.click('[data-act="next"]');
  await p48.waitForSelector('[data-act="track"]');
  for (const id of ['hydration', 'finishers', 'skill', 'mobility', 'recovery']) await p48.click(`[data-act="track"][data-id="${id}"][data-val="1"]`);
  await p48.click('[data-act="idea"][data-target="other"][data-val="No phone in bed"]');
  await p48.click('[data-act="own-add"]');
  await p48.fill('#own2', 'Ten thousand steps before lunch every day, rain or shine');
  const tinyHabits = [await sideways(p48), await tooSmall(p48)];
  await p48.screenshot({ path: path.join(OUT, 'picks-04-habits-320-dark.png'), fullPage: true });
  await p48.click('[data-act="next"]');
  await p48.waitForSelector('#finisherCard');
  await tapPicks(p48, 'mobilityAreas', ['shoulders', 'ankles']);
  const tinyDetails = [await sideways(p48), await tooSmall(p48), await dayRow(p48, '#finisherCard'), await dayRow(p48, '#mobilityCard'), await dayRow(p48, '#skillCard')];
  await p48.screenshot({ path: path.join(OUT, 'picks-05-details-320-dark.png'), fullPage: true });
  check('a 320px phone (dark): the habits page with three habits of their own (one long) and the details page have no sideways scroll, the days in one row of 44px buttons, nothing too small',
    tinyHabits[0] <= 0 && tinyHabits[1].length === 0 && tinyDetails[0] <= 0 && tinyDetails[1].length === 0 && tinyDetails[2] && tinyDetails[3] && tinyDetails[4], JSON.stringify([tinyHabits, tinyDetails]));
  await c48.close();

  // (4) Signed up before there were days (that page sent how many finishers a week and the mobility words): Today
  // asks them to pick, above the list, with the days we put them on, until they choose or keep them.
  const before = (first, email, setup) => api({ action: 'register', gym: 'ironview', memberType: 'member', first, last: 'Before', email, phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M',
    setup: Object.assign({ goal: 'fatloss', plan: 'recommended', sleepHours: 7, coaches: [] }, setup) });
  const kim = await before('Kim', 'kim.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true, mobility: true }, finishersPerWeek: 2, mobility: 'Hips' });
  const cole = await before('Cole', 'cole.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 3 });
  const mia = await before('Mia', 'mia.before@example.com', { track: { nutrition: true, workout: true, sleep: true, mobility: true }, mobility: 'Shoulders and ankles' });
  check('three sign-ups from a page before this: their days and areas are our pick for now', [kim, cole, mia].every((r) => r.ok && r.me.person.setup.pickDays === true), JSON.stringify([kim, cole, mia].map((r) => r.error || r.me.person.setup.pickDays)));
  const cardOn = (p) => p.evaluate(() => {
    const c = document.querySelector('.pick-days'), list = document.getElementById('previewHead') || document.getElementById('checklistHead');
    return c ? {
      title: c.querySelector('h3').textContent, text: c.querySelector('p').textContent,
      buttons: Array.from(c.querySelectorAll('.btn')).map((b) => b.textContent.trim() + ':' + Math.round(b.getBoundingClientRect().height)),
      closer: !!c.querySelector('[aria-label*="lose"], .close, [data-act="close"]'), above: !!list && !!(c.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING),
    } : null;
  });
  const c42 = await phone();
  const p42 = watch(await c42.newPage());
  const cards = {};
  for (const who of ['kim', 'mia', 'cole']) {
    await p42.goto(asUrl(who + '.before@example.com', '#/today'));
    await p42.waitForSelector('.pick-days');
    cards[who] = await cardOn(p42);
  }
  await p42.screenshot({ path: path.join(OUT, 'picks-06-pick-your-days.png') });
  // (Review 12/11/2026: two areas read "A + B". 12/13/2026: mobility is soft tissue, stretch and load, so not just "stretches".)
  check('"Pick your days" on Today, above the list, with no X: the days we put them on, only the parts that apply to each',
    cards.kim.title === 'Pick your days' && cards.kim.text === 'Finishers and mobility now have their own days, with the workouts in the app. We put your finishers on Mon and Wed and your mobility (hips and quads) on Tue and Thu.' &&
    cards.mia.text === 'Mobility now has its own days, with each session in the app. We put your mobility (shoulders and upper back\u00a0+ ankles and calves) on Tue and Thu.' &&
    cards.cole.text === 'Finishers now have their own days, with the workouts in the app. We put your finishers on Mon, Wed and Fri.' &&
    Object.values(cards).every((c) => c.above && !c.closer && c.buttons.map((b) => b.split(':')[0]).join('|') === 'Choose my days|Keep these' && c.buttons.every((b) => Number(b.split(':')[1]) >= 44)), JSON.stringify(cards));
  // Cole: a new goal saved on the Profile leaves the card; "Choose my days" opens just the finisher card.
  await p42.goto(BASE + '/#/edit/goal');
  await p42.waitForSelector('[data-goal="health"]');
  await p42.click('[data-goal="health"]');
  await p42.click('[data-act="save-edit"]');
  await p42.waitForFunction(() => location.hash === '#/profile');
  await p42.goto(BASE + '/#/today');
  await p42.waitForSelector('#previewHead');
  const coleStill = await cardOn(p42);
  const coleSetup1 = await setupFor(cole.token);
  await p42.click('.pick-days a[href="#/edit/days"]');
  await p42.waitForSelector('#finisherCard');
  const daysPage = await p42.evaluate(() => ({ h1: document.querySelector('.flow-body h1').textContent, lead: document.querySelector('.flow-body .lead').textContent, mob: !!document.getElementById('mobilityCard'), health: document.querySelectorAll('.health-line').length, habits: !!document.querySelector('[data-act="track"]') }));
  const colePicks = await picksOn(p42);
  await tapPicks(p42, 'finisherDays', [1, 3, 5, 2, 5]);
  await p42.click('[data-act="save-edit"]');
  await p42.waitForFunction(() => location.hash === '#/today');
  await p42.waitForSelector('#previewHead');
  await wait(300);
  const coleAfter = await cardOn(p42);
  const coleSetup2 = await setupFor(cole.token);
  const coleRow = await row('cole.before@example.com');
  check('…a new goal saved on the Profile leaves the card; "Choose my days" opens just the finisher card and the health line, and Save goes back to Today, the card gone for good',
    !!coleStill && coleSetup1.pickDays === true && coleSetup1.goal === 'health' && daysPage.h1 === 'Pick your days' && daysPage.lead === 'You can change them any time on your Profile.' && !daysPage.mob && daysPage.health === 1 && !daysPage.habits &&
    colePicks.fin === '1,3,5' && coleAfter === null && coleSetup2.pickDays === false && coleSetup2.finisherDays.join() === '2,5' && /Finishers Tue, Fri/.test(coleRow['Daily Checklist']),
    JSON.stringify([!!coleStill, coleSetup1.pickDays, daysPage, colePicks, coleAfter, coleSetup2.finisherDays, coleSetup2.pickDays, coleRow['Daily Checklist']]));
  // Kim: "Keep these".
  await p42.goto(asUrl('kim.before@example.com', '#/today'));
  await p42.waitForSelector('[data-act="keep-days"]');
  await p42.click('[data-act="keep-days"]');
  await p42.waitForSelector('.toast');
  const keepToast = await p42.textContent('.toast');
  await p42.waitForFunction(() => !document.querySelector('.pick-days'));
  const keepFocus = await p42.evaluate(() => (document.activeElement || {}).id);
  await p42.reload();
  await p42.waitForSelector('#previewHead');
  await wait(800);
  const kimAfter = await cardOn(p42);
  const kimSetup = await setupFor(kim.token);
  check('"Keep these" saves the days as they are: the card goes for good (after a reload too), focus goes to the list in its place, and a toast says where to change them',
    /Saved\. You can change your days any time on your Profile\./.test(keepToast) && keepFocus === 'previewHead' && kimAfter === null && kimSetup.pickDays === false &&
    kimSetup.finisherDays.join() === '1,3' && kimSetup.mobilityAreas.join() === 'hips' && kimSetup.mobilityDays.join() === '2,4', JSON.stringify([keepToast, keepFocus, kimAfter, kimSetup]));
  // (Review 12/11/2026) Kim's Profile: "Finisher and mobility days" opens the days page; there Cancel and Save go back to
  // the Profile (from Today's card they go back to Today: Cole and Mia above and below).
  await p42.goto(BASE + '/#/profile');
  await p42.waitForSelector('a[href="#/edit/shirt"]');
  const kimRows1 = await profileRows(p42);
  const kimFlow = {};
  if (await p42.$('a[href="' + DAYS_ROW_HREF + '"]')) {
    await p42.click('a[href="' + DAYS_ROW_HREF + '"]');
    await p42.waitForSelector('#finisherCard');
    kimFlow.page = await p42.evaluate(() => ({ hash: location.hash, h1: document.querySelector('.flow-body h1').textContent, fin: !!document.getElementById('finisherCard'), mob: !!document.getElementById('mobilityCard'), habits: !!document.querySelector('[data-act="track"]') }));
    await p42.click('[data-act="cancel-edit"]');
    await p42.waitForFunction((h) => location.hash !== h, DAYS_ROW_HREF, { timeout: 8000 });
    kimFlow.cancel = await p42.evaluate(() => location.hash);
    await p42.goto(BASE + '/#/profile');
    await p42.click('a[href="' + DAYS_ROW_HREF + '"]');
    await p42.waitForSelector('#finisherCard');
    await tapPicks(p42, 'finisherDays', [5]);
    await p42.click('[data-act="save-edit"]');
    await p42.waitForFunction((h) => location.hash !== h, DAYS_ROW_HREF, { timeout: 8000 });
    kimFlow.save = await p42.evaluate(() => location.hash);
    await p42.goto(BASE + '/#/profile');
    await p42.waitForSelector('a[href="#/edit/shirt"]');
    kimFlow.rows = await profileRows(p42);
  }
  const kimSetup2 = await setupFor(kim.token);
  check('…her Profile: "Finisher and mobility days" ("Finishers: Mon, Wed · Mobility: Hips and quads (Tue, Thu)") opens the days page with both cards; Cancel goes back to the Profile, and so does Save, the new day in the row and saved',
    !!kimRows1['Finisher and mobility days'] && kimRows1['Finisher and mobility days'][0] === 'Finishers: Mon, Wed · Mobility: Hips and quads (Tue, Thu)' && !!kimFlow.page && kimFlow.page.hash === DAYS_ROW_HREF && kimFlow.page.h1 === 'Pick your days' &&
    kimFlow.page.fin && kimFlow.page.mob && !kimFlow.page.habits && kimFlow.cancel === '#/profile' && kimFlow.save === '#/profile' &&
    (kimFlow.rows['Finisher and mobility days'] || [])[0] === 'Finishers: Mon, Wed, Fri · Mobility: Hips and quads (Tue, Thu)' && kimSetup2.finisherDays.join() === '1,3,5',
    JSON.stringify([kimRows1['Finisher and mobility days'], kimFlow, kimSetup2.finisherDays]));
  await c42.close();
  // (Review 12/11/2026) A page left open while the days were still our pick (setup.pickDays) that saves something else,
  // like a new goal, sends no number of finishers a week: days picked since on another phone stay as picked.
  const dee = await before('Dee', 'dee.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
  const c50 = await phone();
  const p50 = watch(await c50.newPage());
  await p50.goto(asUrl('dee.before@example.com', '#/edit/goal'));
  await p50.waitForSelector('[data-goal="muscle"]');
  const deeElsewhere = await changeSetup(dee.token, { finisherDays: [2, 4, 6] });
  await p50.click('[data-goal="muscle"]');
  await p50.click('[data-act="save-edit"]');
  await p50.waitForFunction(() => location.hash === '#/profile');
  const deeAfter = await setupFor(dee.token);
  const deeRow = await row('dee.before@example.com');
  check('a goal saved on a page opened while the days were our pick, after another phone picked 3 finisher days: the goal changes, the 3 days stay (theirs: no "Pick your days" again)',
    dee.ok && dee.me.person.setup.pickDays === true && dee.me.person.setup.finisherDays.join() === '1,3' && deeElsewhere.me.person.setup.finisherDays.join() === '2,4,6' && deeElsewhere.me.person.setup.pickDays === false &&
    deeAfter.goal === 'muscle' && deeAfter.finisherDays.join() === '2,4,6' && deeAfter.pickDays === false && /Finishers Tue, Thu, Sat/.test(deeRow['Daily Checklist']),
    JSON.stringify([dee.error, deeAfter.goal, deeAfter.finisherDays, deeAfter.pickDays, deeRow['Daily Checklist']]));
  await c50.close();
  // Mia on a 320px phone: the card and the days page fit; Cancel goes back to Today, card and all.
  const c43 = await tiny();
  const p43 = watch(await c43.newPage());
  await p43.goto(asUrl('mia.before@example.com', '#/today'));
  await p43.waitForSelector('.pick-days');
  const miaCard = [await sideways(p43), await tooSmall(p43)];
  await p43.click('.pick-days a[href="#/edit/days"]');
  await p43.waitForSelector('#mobilityCard');
  const miaPage = [await sideways(p43), await tooSmall(p43), await dayRow(p43, '#mobilityCard'), !!(await p43.$('#finisherCard')), await picksOn(p43)];
  await p43.screenshot({ path: path.join(OUT, 'picks-07-days-page-320.png'), fullPage: true });
  await p43.click('[data-act="cancel-edit"]');
  await p43.waitForFunction(() => location.hash === '#/today');
  await p43.waitForSelector('.pick-days');
  check('a 320px phone: the card and the days page (just mobility for her, its areas picked from her words) fit with no sideways scroll and nothing too small; Cancel goes back to Today, the card still there',
    miaCard[0] <= 0 && miaCard[1].length === 0 && miaPage[0] <= 0 && miaPage[1].length === 0 && miaPage[2] && !miaPage[3] && miaPage[4].areas === 'shoulders,ankles' && miaPage[4].mob === '2,4', JSON.stringify([miaCard, miaPage]));
  // (Review 12/11/2026) Back pressed while the days page saves (a slow server): when the reply comes she stays where
  // she went (it used to take her to the Profile), and the save still counts.
  await p43.click('.pick-days a[href="#/edit/days"]');
  await p43.waitForSelector('#mobilityCard');
  await tapPicks(p43, 'mobilityDays', [6]);
  await get('/dev/slow?ms=1500');
  await p43.click('[data-act="save-edit"]');
  await wait(150);
  await p43.goBack();
  await p43.waitForFunction(() => location.hash === '#/today');
  await p43.waitForSelector('.toast', { timeout: 8000 }).catch(() => {}); // (the save's "Saved.")
  await wait(600);
  await get('/dev/slow?ms=0');
  const miaBack = await p43.evaluate(() => ({ hash: location.hash, toast: (document.querySelector('.toast') || {}).textContent || '', card: !!document.querySelector('.pick-days'), list: !!document.getElementById('previewHead') }));
  const miaSetup = await setupFor(mia.token);
  check('…Back pressed while the days page saves (slow server): she stays on Today when the reply comes, and the save counts (Sat added, the card gone)',
    miaBack.hash === '#/today' && /Saved/.test(miaBack.toast) && !miaBack.card && miaBack.list && miaSetup.mobilityDays.join() === '2,4,6' && miaSetup.pickDays === false, JSON.stringify([miaBack, miaSetup.mobilityDays, miaSetup.pickDays]));
  await c43.close();

  // (Re-review and third review 12/11/2026) A save's reply after they left its page (the Back arrow, while a slow server
  // saves): they stay where they went. An edit page they open meanwhile waits for the save ("Saving your last change…", with
  // only a Cancel), then opens with what was saved: its own Save can't undo the save, and nothing tapped there is lost (the
  // re-review let them edit that page, then made it again on the reply, which wiped what they'd typed). The gym's and the
  // password's saves too.
  const member = (first, email, setup) => api({ action: 'register', gym: 'ironview', memberType: 'member', first, last: 'Again', email, phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M',
    setup: Object.assign({ goal: 'fatloss', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] }, setup) });
  const c51 = await phone();
  const p51 = watch(await c51.newPage());
  /** Signed in, on the Profile (the server still quick). */
  const onProfile = async (email) => { await p51.goto(asUrl(email, '#/profile')); await p51.waitForSelector('a[href="#/edit/goal"]'); };
  /**
   * An edit page as shown: where it is, its lead, the goal picked, Save busy (a save on its way), and the waiting page's
   * words, the footer's buttons and everything on the page that can be tapped or typed in (by data-act, else tag).
   */
  const editOn = () => p51.evaluate(() => ({
    hash: location.hash, lead: (document.querySelector('.flow-body .lead') || {}).textContent || '', goal: (document.querySelector('[data-act="goal"][aria-checked="true"]') || { dataset: {} }).dataset.goal || '',
    busy: !!document.querySelector('[data-act="save-edit"][disabled]'), waiting: ((document.querySelector('.flow-body .edit-wait') || {}).textContent || '').trim(),
    foot: Array.from(document.querySelectorAll('.flow-foot button')).map((b) => b.textContent.trim()),
    taps: Array.from(document.querySelectorAll('#app button, #app a[href], #app input, #app select, #app textarea')).map((e) => e.dataset.act || e.tagName.toLowerCase()),
  }));
  /** The waiting page: "Saving your last change…", and nothing to tap but Cancel (in the footer, and the Back arrow, which does the same). */
  const waits = (s) => !!s && s.waiting === 'Saving your last change…' && s.foot.join('|') === 'Cancel' && s.taps.length > 0 && s.taps.every((t) => t === 'cancel-edit');
  /** Waits a moment for the waiting page (a page that doesn't wait: the check after it fails, and the walk goes on). */
  const waitPage = () => p51.waitForSelector('.flow-body .edit-wait', { timeout: 3000 }).catch(() => {});
  /** Whether the toast says re (a save's reply) within 8 seconds. */
  const toastSays = (re) => p51.waitForFunction((re) => new RegExp(re).test((document.querySelector('#toastWrap .toast') || {}).textContent || ''), re.source, { timeout: 8000 }).then(() => true, () => false);
  /**
   * Save on a slow server (/dev/slow), the Back arrow at once, then meanwhile(): what they do before the reply. The page
   * just before the reply and after it, and whether the reply came (its toast). The server is quick again after.
   */
  const leftSaving = async (meanwhile, reply) => {
    const seen = {};
    await get('/dev/slow?ms=1500');
    try {
      await p51.click('[data-act="save-edit"]');
      await p51.click('.flow-head [data-act="cancel-edit"]');
      await p51.waitForFunction(() => location.hash === '#/profile');
      await meanwhile();
      seen.before = await editOn();
      seen.replied = await toastSays(reply || /^Saved\./);
    } finally {
      await get('/dev/slow?ms=0');
    }
    await wait(300);
    seen.after = await editOn();
    return seen;
  };
  const toProfile = () => p51.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).catch(() => {});
  /** An edit page that opened (not the waiting page), at hash. */
  const opened = (s, hash) => !!s && s.hash === hash && !s.waiting && s.foot.join('|') === 'Cancel|Save';
  // (i) A new goal saved, then Daily checklist opened before the reply: it waits for the save, then opens with the new
  // goal in it, so a habit saved there keeps it (a copy made before the save would save the old goal back).
  const ava = await member('Ava', 'ava.again@example.com');
  await onProfile('ava.again@example.com');
  await p51.click('a[href="#/edit/goal"]');
  await p51.click('[data-goal="muscle"]');
  const left1 = await leftSaving(async () => {
    await p51.locator('#main a.list-row').filter({ has: p51.locator('.meta', { hasText: /^Daily checklist$/ }) }).click();
    await waitPage();
  });
  left1.rec = recOf(await habitsOn(p51));
  if (opened(left1.after, '#/edit/track')) { // (taken elsewhere, or still waiting: the check below fails, and the walk goes on)
    await p51.click('[data-act="track"][data-id="recovery"][data-val="1"]');
    await p51.click('[data-act="save-edit"]');
    await toProfile();
  }
  const avaSetup = await setupFor(ava.token);
  check('a new goal saved, the Back arrow at once, then Daily checklist (slow server): until the reply it says "Saving your last change…" with only a Cancel, then it opens with the new goal in it, and a habit saved there keeps the new goal',
    waits(left1.before) && left1.before.hash === '#/edit/track' && left1.replied && opened(left1.after, '#/edit/track') && /for Muscle Gain\.$/.test(left1.after.lead) &&
    left1.rec === 'nutrition,workout,sleep,protein,finishers' && avaSetup.goal === 'muscle' && avaSetup.track.recovery === true, JSON.stringify([left1, avaSetup.goal, avaSetup.track]));
  // (ii) Days picked while they were our guess, then Main focus opened before the reply, and a goal saved there after it.
  const gus = await before('Gus', 'gus.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
  await onProfile('gus.before@example.com');
  await p51.click('a[href="' + DAYS_ROW_HREF + '"]');
  await p51.waitForSelector('#finisherCard');
  await tapPicks(p51, 'finisherDays', [3, 5]);
  const gusPicked = (await picksOn(p51)).fin;
  const left2 = await leftSaving(async () => { await p51.click('a[href="#/edit/goal"]'); await waitPage(); });
  if (opened(left2.after, '#/edit/goal')) {
    await p51.click('[data-goal="muscle"]');
    await p51.click('[data-act="save-edit"]');
    await toProfile();
  }
  const gusSetup = await setupFor(gus.token);
  check('…days picked on the days page while they were our guess (Mon, Fri for Mon, Wed), Back, Main focus opened before the reply: it waits for the save, then a goal saved there keeps the picked days, now theirs',
    gus.me.person.setup.pickDays === true && gus.me.person.setup.finisherDays.join() === '1,3' && gusPicked === '1,5' && waits(left2.before) && left2.before.hash === '#/edit/goal' && left2.replied && opened(left2.after, '#/edit/goal') &&
    gusSetup.goal === 'muscle' && gusSetup.finisherDays.join() === '1,5' && gusSetup.pickDays === false, JSON.stringify([left2, gusPicked, gusSetup.goal, gusSetup.finisherDays, gusSetup.pickDays]));
  // (iii) The same page opened again before the reply: it waits, and it isn't for the reply to take them to the Profile.
  const rae = await member('Rae', 'rae.again@example.com');
  await onProfile('rae.again@example.com');
  await p51.click('a[href="#/edit/goal"]');
  await p51.click('[data-goal="performance"]');
  const left3 = await leftSaving(async () => { await p51.click('a[href="#/edit/goal"]'); await waitPage(); });
  if (opened(left3.after, '#/edit/goal')) {
    await p51.click('[data-act="save-edit"]');
    await toProfile();
  }
  const raeSetup = await setupFor(rae.token);
  check('…Main focus saved, Back, Main focus opened again before the reply: it waits for the save, then they stay on it, the goal just saved picked, and its own Save keeps it',
    waits(left3.before) && left3.before.hash === '#/edit/goal' && left3.replied && opened(left3.after, '#/edit/goal') && left3.after.goal === 'performance' && !left3.after.busy && raeSetup.goal === 'performance', JSON.stringify([left3, raeSetup.goal]));
  // (iv) The gym's save (before Day 1): Main focus opened before its reply waits too, then a goal saved there keeps the gym.
  const ivy = await member('Ivy', 'ivy.again@example.com');
  await onProfile('ivy.again@example.com');
  await p51.click('#gymRow');
  await pickGym(p51, 'okc');
  const left4 = await leftSaving(async () => { await p51.click('a[href="#/edit/goal"]'); await waitPage(); }, /^Saved\. Your gym is Koda OKC\./);
  if (opened(left4.after, '#/edit/goal')) {
    await p51.click('[data-goal="health"]');
    await p51.click('[data-act="save-edit"]');
    await toProfile();
  }
  const ivyRow = await row('ivy.again@example.com');
  const ivySetup = await setupFor(ivy.token);
  check('…a new gym saved (before Day 1), Back, Main focus opened before the reply: it waits for the save, then they stay on Main focus, and a goal saved there keeps the new gym',
    waits(left4.before) && left4.before.hash === '#/edit/goal' && left4.replied && opened(left4.after, '#/edit/goal') && ivyRow.Gym === 'OKC' && ivySetup.goal === 'health', JSON.stringify([left4, ivyRow.Gym, ivySetup.goal]));
  // (v) The password's save: Main focus opened before its reply waits, then they're still signed in there (the page has the
  // new token: a goal saved there counts), and the new password works.
  await member('Pia', 'pia.again@example.com');
  await onProfile('pia.again@example.com');
  await p51.click('a[href="#/edit/password"]');
  await p51.fill('[data-field="pwCurrent"]', 'koda2027');
  await p51.fill('[data-field="pwNew"]', 'koda2028');
  const left5 = await leftSaving(async () => { await p51.click('a[href="#/edit/goal"]'); await waitPage(); }, /^Password changed\./);
  if (opened(left5.after, '#/edit/goal')) {
    await p51.click('[data-goal="muscle"]');
    await p51.click('[data-act="save-edit"]');
    await toProfile();
  }
  const piaIn = await api({ action: 'login', email: 'pia.again@example.com', password: 'koda2028' });
  const piaGoal = piaIn.ok ? (await setupFor(piaIn.token)).goal : '';
  check('…a new password saved, Back, Main focus opened before the reply: it waits for the save, then they stay on Main focus, still signed in (a goal saved there counts), and the new password works',
    waits(left5.before) && left5.before.hash === '#/edit/goal' && left5.replied && opened(left5.after, '#/edit/goal') && piaIn.ok && piaGoal === 'muscle', JSON.stringify([left5, piaIn.error, piaGoal]));

  // (Third review 12/11/2026) "Keep these" on Today's card is a save too: the days page opened while it saves ("Choose my
  // days") waits for it, then opens with the days kept, and its own Save goes on from them.
  const lou = await before('Lou', 'lou.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true, mobility: true }, finishersPerWeek: 2, mobility: 'Hips' });
  await p51.goto(asUrl('lou.before@example.com', '#/today'));
  await p51.waitForSelector('[data-act="keep-days"]');
  const keep1 = {};
  await get('/dev/slow?ms=1500');
  try {
    await p51.click('[data-act="keep-days"]');
    await p51.click('.pick-days a[href="#/edit/days"]');
    await waitPage();
    keep1.before = await editOn();
    keep1.replied = await toastSays(/^Saved\. You can change your days/);
  } finally {
    await get('/dev/slow?ms=0');
  }
  await wait(300);
  keep1.after = await editOn();
  keep1.picks = await picksOn(p51);
  if (opened(keep1.after, '#/edit/days')) {
    await tapPicks(p51, 'finisherDays', [5]);
    await p51.click('[data-act="save-edit"]');
    await p51.waitForFunction(() => location.hash === '#/today', null, { timeout: 8000 }).catch(() => {});
  }
  const louSetup = await setupFor(lou.token);
  check('"Keep these" on a slow server, then "Choose my days" before its reply: the days page says "Saving your last change…" with only a Cancel, then opens with the days kept, and a day added there is saved with them',
    waits(keep1.before) && keep1.before.hash === '#/edit/days' && keep1.replied && opened(keep1.after, '#/edit/days') && keep1.picks.fin === '1,3' && keep1.picks.areas === 'hips' && keep1.picks.mob === '2,4' &&
    louSetup.pickDays === false && louSetup.finisherDays.join() === '1,3,5' && louSetup.mobilityDays.join() === '2,4', JSON.stringify([keep1, louSetup.finisherDays, louSetup.mobilityDays, louSetup.pickDays]));
  // …Cancel on a waiting page goes back as Cancel does: to Today from the card (where the days kept come in with the reply),
  // and to the Profile from its days row (a goal saving meanwhile). Either way they stay there when the reply comes.
  const ned = await before('Ned', 'ned.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
  await p51.goto(asUrl('ned.before@example.com', '#/today'));
  await p51.waitForSelector('[data-act="keep-days"]');
  const cancels = {};
  await get('/dev/slow?ms=1500');
  try {
    await p51.click('[data-act="keep-days"]');
    await p51.click('.pick-days a[href="#/edit/days"]');
    await waitPage();
    cancels.card = await editOn();
    await p51.click('.flow-foot [data-act="cancel-edit"]');
    await p51.waitForFunction(() => !/^#\/edit\//.test(location.hash), null, { timeout: 3000 }).catch(() => {});
    cancels.cardTo = await p51.evaluate(() => location.hash);
    cancels.cardReplied = await toastSays(/^Saved\. You can change your days/);
  } finally {
    await get('/dev/slow?ms=0');
  }
  await wait(300);
  cancels.today = await p51.evaluate(() => ({ hash: location.hash, card: !!document.querySelector('.pick-days'), list: !!document.getElementById('previewHead') }));
  const nedSetup = await setupFor(ned.token);
  await onProfile('lou.before@example.com');
  await p51.click('a[href="#/edit/goal"]');
  await p51.click('[data-goal="muscle"]');
  const fromRow = await leftSaving(async () => {
    await p51.click('a[href="' + DAYS_ROW_HREF + '"]');
    await waitPage();
    cancels.row = await editOn();
    await p51.click('.flow-foot [data-act="cancel-edit"]');
    await p51.waitForFunction(() => !/^#\/edit\//.test(location.hash), null, { timeout: 3000 }).catch(() => {});
    cancels.rowTo = await p51.evaluate(() => location.hash);
  });
  const louSetup2 = await setupFor(lou.token);
  check('…Cancel on that waiting page goes back as Cancel does: to Today from the card (the card gone with the days kept when the reply comes), and to the Profile from its days row (where they stay, the goal saving meanwhile saved)',
    waits(cancels.card) && cancels.card.hash === '#/edit/days' && cancels.cardTo === '#/today' && cancels.cardReplied && cancels.today.hash === '#/today' && !cancels.today.card && cancels.today.list && nedSetup.pickDays === false &&
    waits(cancels.row) && cancels.row.hash === DAYS_ROW_HREF && cancels.rowTo === '#/profile' && fromRow.replied && fromRow.after.hash === '#/profile' && louSetup2.goal === 'muscle',
    JSON.stringify([cancels, nedSetup.pickDays, fromRow, louSetup2.goal]));

  // (Third review 12/11/2026) A save that fails after they left its page says so wherever they are ("That change didn’t
  // save: …"), with no jump to the top and no error put on the page they're on. On its own page the error shows at the top,
  // as before.
  const REFUSED = 'Something went wrong. Please try again.';
  /** Answers setup saves after ms with a refusal; everything else goes through. */
  const refuseSetup = (ms) => async (route) => {
    if (!/"action":"setup"/.test(route.request().postData() || '')) return route.fallback();
    await wait(ms);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: REFUSED }) });
  };
  /** Where they are, the error toast, the errors on the page (and whether the first is at its top, on screen), the scroll and Save busy. */
  const failOn = () => p51.evaluate(() => {
    const err = document.querySelector('.form-error'), r = err && err.getBoundingClientRect();
    return {
      hash: location.hash, toast: ((document.querySelector('#toastWrap .toast.is-error') || {}).textContent || '').trim(), errors: Array.from(document.querySelectorAll('.form-error')).map((e) => e.textContent),
      atTop: !!err && err === (document.querySelector('.flow-body') || {}).firstElementChild && r.top >= 0 && r.bottom <= window.innerHeight, y: Math.round(window.scrollY),
      busy: !!document.querySelector('[data-act="save-edit"][disabled]'), keep: (document.querySelector('[data-act="keep-days"]') || { getAttribute: () => 'gone' }).getAttribute('aria-disabled'),
    };
  });
  // A days save refused after Back to Today (scrolled down meanwhile).
  const ott = await before('Ott', 'ott.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true, mobility: true }, finishersPerWeek: 2, mobility: 'Hips' });
  await p51.goto(asUrl('ott.before@example.com', '#/today'));
  await p51.click('.pick-days a[href="#/edit/days"]');
  await p51.waitForSelector('#finisherCard');
  await tapPicks(p51, 'finisherDays', [5]);
  const fail1 = {};
  const refuse1 = refuseSetup(1500);
  await p51.route('**/api', refuse1);
  try {
    await p51.click('[data-act="save-edit"]');
    await p51.click('.flow-head [data-act="cancel-edit"]');
    await p51.waitForFunction(() => location.hash === '#/today');
    await p51.waitForSelector('.pick-days');
    await p51.evaluate(() => window.scrollTo(0, 400));
    fail1.y = await p51.evaluate(() => Math.round(window.scrollY));
    fail1.replied = await toastSays(/^That change didn’t save: /);
  } finally {
    await p51.unroute('**/api', refuse1);
  }
  await wait(300);
  fail1.after = await failOn();
  await p51.click('.pick-days a[href="#/edit/days"]');
  await p51.waitForSelector('#finisherCard');
  fail1.page = await failOn();
  const ottSetup1 = await setupFor(ott.token);
  check('a days save refused after Back to Today (scrolled down meanwhile): "That change didn’t save: <the reason>" in a message, no jump to the top, no error on Today or on the days page opened after, and nothing saved',
    fail1.replied && fail1.y > 0 && fail1.after.hash === '#/today' && fail1.after.toast === 'That change didn’t save: ' + REFUSED && fail1.after.errors.length === 0 && fail1.after.y === fail1.y && fail1.after.keep === null &&
    fail1.page.errors.length === 0 && ottSetup1.pickDays === true && ottSetup1.finisherDays.join() === '1,3', JSON.stringify([fail1, ottSetup1.pickDays, ottSetup1.finisherDays]));
  // A goal save refused while they're on another edit page's waiting page: the message, and that page opens with no error.
  await onProfile('ott.before@example.com');
  await p51.click('a[href="#/edit/goal"]');
  await p51.click('[data-goal="muscle"]');
  const fail2 = {};
  const refuse2 = refuseSetup(1500);
  await p51.route('**/api', refuse2);
  try {
    await p51.click('[data-act="save-edit"]');
    await p51.click('.flow-head [data-act="cancel-edit"]');
    await p51.waitForFunction(() => location.hash === '#/profile');
    await p51.locator('#main a.list-row').filter({ has: p51.locator('.meta', { hasText: /^Daily checklist$/ }) }).click();
    await waitPage();
    fail2.before = await editOn();
    fail2.replied = await toastSays(/^That change didn’t save: /);
  } finally {
    await p51.unroute('**/api', refuse2);
  }
  await wait(300);
  fail2.after = await editOn();
  fail2.errors = (await failOn()).errors;
  const ottSetup2 = await setupFor(ott.token);
  check('…a goal save refused while Daily checklist waits for it: the same message, and Daily checklist opens with no error on it, from what was saved before (Fat Loss)',
    waits(fail2.before) && fail2.replied && opened(fail2.after, '#/edit/track') && /for Fat Loss\.$/.test(fail2.after.lead) && fail2.errors.length === 0 && ottSetup2.goal === 'fatloss', JSON.stringify([fail2, ottSetup2.goal]));
  // Refused while still on the days page (scrolled to the bottom): the error at the top, scrolled up to it, no message.
  await p51.goto(asUrl('ott.before@example.com', '#/today')); // (a fresh page: the last message gone)
  await p51.click('.pick-days a[href="#/edit/days"]');
  await p51.waitForSelector('#finisherCard');
  await tapPicks(p51, 'finisherDays', [5]);
  await p51.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const fail3 = { y: await p51.evaluate(() => Math.round(window.scrollY)) };
  const refuse3 = refuseSetup(600);
  await p51.route('**/api', refuse3);
  try {
    await p51.click('[data-act="save-edit"]');
    await p51.waitForSelector('.form-error', { timeout: 8000 }).catch(() => {});
    await wait(200);
    fail3.after = await failOn();
  } finally {
    await p51.unroute('**/api', refuse3);
  }
  const ottSetup3 = await setupFor(ott.token);
  check('…refused while still on the days page (scrolled down): the reason at the top of the page, scrolled up to it, Save ready again, no message, nothing saved',
    fail3.y > 0 && fail3.after.hash === '#/edit/days' && fail3.after.errors.join('|') === REFUSED && fail3.after.atTop && fail3.after.y === 0 && !fail3.after.busy && fail3.after.toast === '' &&
    ottSetup3.pickDays === true && ottSetup3.finisherDays.join() === '1,3', JSON.stringify([fail3, ottSetup3.pickDays, ottSetup3.finisherDays]));
  // The server's own refusal of a new password (a wrong current one, slow server) after Back to the Profile: the message with
  // its reason, the Profile where it was scrolled. On the password page itself the reason shows at the top, as before.
  await member('Uma', 'uma.again@example.com');
  await onProfile('uma.again@example.com');
  await p51.click('a[href="#/edit/password"]');
  await p51.fill('[data-field="pwCurrent"]', 'not-my-password');
  await p51.fill('[data-field="pwNew"]', 'koda2030');
  const fail4 = {};
  await get('/dev/slow?ms=1500');
  try {
    await p51.click('[data-act="save-edit"]');
    await p51.click('.flow-head [data-act="cancel-edit"]');
    await p51.waitForFunction(() => location.hash === '#/profile');
    await p51.waitForSelector('a[href="#/edit/password"]'); // (the Profile drawn, so it's scrolled from its top)
    await p51.evaluate(() => window.scrollTo(0, 300));
    fail4.y = await p51.evaluate(() => Math.round(window.scrollY));
    fail4.replied = await toastSays(/^That change didn’t save: /);
  } finally {
    await get('/dev/slow?ms=0');
  }
  await wait(300);
  fail4.after = await failOn();
  await p51.click('a[href="#/edit/password"]');
  await p51.fill('[data-field="pwCurrent"]', 'not-my-password');
  await p51.fill('[data-field="pwNew"]', 'koda2030');
  await p51.click('[data-act="save-edit"]');
  await p51.waitForSelector('.form-error', { timeout: 8000 }).catch(() => {});
  fail4.page = await failOn();
  fail4.typed = await p51.evaluate(() => [document.querySelector('[data-field="pwCurrent"]').value, document.querySelector('[data-field="pwNew"]').value].join('|'));
  const umaIn = await api({ action: 'login', email: 'uma.again@example.com', password: 'koda2027' });
  check('…a new password refused (a wrong current one) after Back to the Profile: "That change didn’t save: Your current password doesn’t match." in a message, no jump to the top, no error there; on the password page itself the reason at the top, what was typed still there to fix; the old password still works',
    fail4.replied && fail4.y > 0 && fail4.after.hash === '#/profile' && fail4.after.toast === 'That change didn’t save: Your current password doesn’t match.' && fail4.after.errors.length === 0 && fail4.after.y === fail4.y &&
    fail4.page.hash === '#/edit/password' && fail4.page.errors.join('|') === 'Your current password doesn’t match.' && fail4.page.atTop && !fail4.page.busy && fail4.typed === 'not-my-password|koda2030' && umaIn.ok,
    JSON.stringify([fail4, umaIn.error]));

  // (Third review 12/11/2026) Signed out while a new password saves (slow server): its reply is dropped, so this phone
  // stays signed out (the reply used to store its new token, signing the phone back in), after a reload too, and Sign in is
  // ready at once (it waited for that reply). The new password itself counts.
  await member('Sid', 'sid.again@example.com');
  await onProfile('sid.again@example.com');
  await p51.click('a[href="#/edit/password"]');
  await p51.fill('[data-field="pwCurrent"]', 'koda2027');
  await p51.fill('[data-field="pwNew"]', 'koda2029');
  /** Signed out or not: where they are, what shows (the landing, Sign in, the loading screen or the app), the sign-in this phone keeps, and the toast. */
  const outOn = () => p51.evaluate(() => ({
    hash: location.hash, token: localStorage.getItem('res27.token'), toast: ((document.querySelector('#toastWrap .toast') || {}).textContent || '').trim(),
    shows: document.querySelector('form[data-form="signin"]') ? 'signin' : document.querySelector('[data-type="remote"]') ? 'landing' : document.querySelector('.loading-screen') ? 'loading' : document.querySelector('#main') ? 'app' : '?',
  }));
  const out1 = {};
  await get('/dev/slow?ms=1500');
  try {
    const pwReply = p51.waitForResponse((r) => /\/api$/.test(r.url()) && /"action":"password"/.test(r.request().postData() || ''), { timeout: 8000 });
    await p51.click('[data-act="save-edit"]');
    await p51.click('.flow-head [data-act="cancel-edit"]');
    await p51.waitForFunction(() => location.hash === '#/profile');
    await p51.click('[data-act="signout"]');
    await p51.waitForSelector('[data-type="remote"]');
    out1.before = await outOn();
    await p51.click('.l-signin-line a[href="#/signin"]');
    await p51.waitForSelector('form[data-form="signin"] button[type="submit"]');
    out1.signIn = await p51.evaluate(() => { const b = document.querySelector('form[data-form="signin"] button[type="submit"]'); return { off: b.disabled, says: b.textContent.trim() }; });
    out1.replied = await pwReply.then(() => true, () => false);
  } finally {
    await get('/dev/slow?ms=0');
  }
  await wait(400);
  out1.after = await outOn();
  await p51.reload();
  await p51.waitForSelector('form[data-form="signin"], [data-type="remote"], .loading-screen, #main', { timeout: 8000 }).catch(() => {});
  await wait(600);
  out1.reloaded = await outOn();
  const sidIn = await api({ action: 'login', email: 'sid.again@example.com', password: 'koda2029' });
  check('signed out while a new password saves (slow server): Sign in is ready at once, and when the reply comes the phone stays signed out (Sign in still showing, no sign-in kept, no "Password changed."), after a reload too; the new password works',
    out1.before.shows === 'landing' && !out1.before.token && !out1.signIn.off && out1.signIn.says === 'Sign in' && out1.replied &&
    out1.after.hash === '#/signin' && out1.after.shows === 'signin' && !out1.after.token && !/Password changed/.test(out1.after.toast) &&
    out1.reloaded.shows === 'signin' && !out1.reloaded.token && sidIn.ok, JSON.stringify([out1, sidIn.error]));

  // (Third review 12/11/2026) While a save from the days page is on its way (Back to Today, slow server), "Keep these" on
  // the card waits: it's aria-disabled, and Enter or a tap on it sends nothing, so it can't put back the days just picked.
  const kit = await before('Kit', 'kit.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
  await p51.goto(asUrl('kit.before@example.com', '#/today'));
  await p51.click('.pick-days a[href="#/edit/days"]');
  await p51.waitForSelector('#finisherCard');
  await tapPicks(p51, 'finisherDays', [1, 5]);
  const kitPicked = (await picksOn(p51)).fin;
  /** "Keep these": aria-disabled, and what it says (null: the card is gone). */
  const keepOn = () => p51.evaluate(() => { const b = document.querySelector('[data-act="keep-days"]'); return b ? { off: b.getAttribute('aria-disabled'), says: b.textContent.trim() } : null; });
  let setups = 0;
  const countSetups = (r) => { if (/\/api$/.test(r.url()) && /"action":"setup"/.test(r.postData() || '')) setups += 1; };
  const kept = {};
  p51.on('request', countSetups);
  await get('/dev/slow?ms=1500');
  try {
    await p51.click('[data-act="save-edit"]');
    await p51.click('.flow-head [data-act="cancel-edit"]');
    await p51.waitForFunction(() => location.hash === '#/today');
    await p51.waitForSelector('[data-act="keep-days"]');
    kept.before = await keepOn();
    await p51.focus('[data-act="keep-days"]');
    await p51.keyboard.press('Enter');
    await p51.$eval('[data-act="keep-days"]', (b) => b.click()); // (a tap that gets past pointer-events: none)
    kept.tapped = await keepOn();
    kept.replied = await toastSays(/^Saved\./);
  } finally {
    await get('/dev/slow?ms=0');
    p51.off('request', countSetups);
  }
  await wait(300);
  kept.after = await keepOn();
  const kitSetup = await setupFor(kit.token);
  check('"Keep these" while a days save is on its way (Back to Today, slow server): aria-disabled, and Enter or a tap on it does nothing (one save sent), so the days just picked are kept and the card goes with the reply',
    kitPicked === '3,5' && !!kept.before && kept.before.off === 'true' && kept.before.says === 'Keep these' && !!kept.tapped && kept.tapped.off === 'true' && kept.tapped.says === 'Keep these' && setups === 1 &&
    kept.replied && kept.after === null && kitSetup.pickDays === false && kitSetup.finisherDays.join() === '3,5', JSON.stringify([kitPicked, kept, setups, kitSetup.finisherDays, kitSetup.pickDays]));

  // (Third review 12/11/2026) The password fields are drawn with what's typed, so a repaint while typing (fresh data when
  // the phone wakes after 10 minutes) keeps it: the new password is all of what was typed, not just what came after the
  // repaint.
  await member('Tess', 'tess.again@example.com');
  const c53 = await phone();
  const p53 = watch(await c53.newPage());
  await p53.goto(asUrl('tess.again@example.com', '#/edit/password'));
  await p53.waitForSelector('[data-field="pwNew"]');
  await p53.fill('[data-field="pwCurrent"]', 'koda2027');
  await p53.focus('[data-field="pwNew"]');
  await p53.keyboard.type('koda-new-');
  await p53.evaluate(() => { document.querySelector('[data-field="pwNew"]').typedHere = true; });
  await p53.clock.setFixedTime(new Date(Date.now() + 11 * 60 * 1000));
  await p53.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const repainted = await p53.waitForFunction(() => !document.querySelector('[data-field="pwNew"]').typedHere, null, { timeout: 8000 }).then(() => true, () => false);
  const midway = await p53.evaluate(() => ({ current: document.querySelector('[data-field="pwCurrent"]').value, next: document.querySelector('[data-field="pwNew"]').value, focus: (document.activeElement.dataset || {}).field || '' }));
  await p53.keyboard.type('pass-2029');
  const typed = await p53.inputValue('[data-field="pwNew"]');
  await p53.click('[data-act="save-edit"]');
  await p53.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).catch(() => {});
  const tessIn = await api({ action: 'login', email: 'tess.again@example.com', password: 'koda-new-pass-2029' });
  check('Change password: a repaint while the new one is typed (fresh data when the phone wakes after 10 minutes) keeps both fields as typed, and Save makes the new password all of what was typed',
    repainted && midway.current === 'koda2027' && midway.next === 'koda-new-' && midway.focus === 'pwNew' && typed === 'koda-new-pass-2029' && tessIn.ok, JSON.stringify([repainted, midway, typed, tessIn.error]));
  await c53.close();

  // (Fourth review 12/11/2026) A reload while a save is on its way (its reply slow), on the page opened during it: that page
  // now opens at once, from this phone's copy from before the save. Nothing on it was changed yet, so the fresh data from
  // the server draws it again: it shows what was saved, and its own Save keeps that (it used to save the old goal back).
  const zed = await member('Zed', 'zed.again@example.com');
  await onProfile('zed.again@example.com');
  await p51.click('a[href="#/edit/goal"]');
  await p51.click('[data-goal="muscle"]');
  const reload1 = {};
  const heldSave = holdReply('setup'), heldMe = holdReply('me');
  await p51.route('**/api', heldSave.handler);
  try {
    await p51.click('[data-act="save-edit"]');
    await p51.click('.flow-head [data-act="cancel-edit"]');
    await p51.waitForFunction(() => location.hash === '#/profile');
    await p51.locator('#main a.list-row').filter({ has: p51.locator('.meta', { hasText: /^Daily checklist$/ }) }).click();
    await waitPage();
    reload1.waiting = await editOn();
    for (let i = 0; i < 60 && !heldSave.reached; i++) await wait(50); // (the server has the save; its reply is still held)
    reload1.reached = heldSave.reached;
    await p51.route('**/api', heldMe.handler);
    await p51.reload();
    await p51.waitForSelector('.flow-foot [data-act="save-edit"]', { timeout: 8000 }).catch(() => {});
    reload1.copy = await editOn();
    heldMe.letGo();
    await p51.waitForFunction(() => /for Muscle Gain\.$/.test((document.querySelector('.flow-body .lead') || {}).textContent || ''), null, { timeout: 3000 }).catch(() => {});
    reload1.fresh = await editOn();
  } finally {
    heldSave.letGo();
    heldMe.letGo();
    await p51.unroute('**/api', heldSave.handler);
    await p51.unroute('**/api', heldMe.handler);
  }
  if (opened(reload1.fresh, '#/edit/track')) {
    await p51.click('[data-act="track"][data-id="recovery"][data-val="1"]');
    await p51.click('[data-act="save-edit"]');
    await toProfile();
  }
  const zedSetup = await setupFor(zed.token);
  check('a goal saving (its reply slow), Back, Daily checklist opened (it waits), then a reload before the reply: the page opens from this phone’s copy (Fat Loss), then the fresh data shows the goal saved, and a habit saved there keeps it',
    waits(reload1.waiting) && reload1.reached && opened(reload1.copy, '#/edit/track') && /for Fat Loss\.$/.test(reload1.copy.lead) && opened(reload1.fresh, '#/edit/track') && /for Muscle Gain\.$/.test(reload1.fresh.lead) &&
    zedSetup.goal === 'muscle' && zedSetup.track.recovery === true, JSON.stringify([reload1, zedSetup.goal, zedSetup.track]));
  // …and fresh data when the phone wakes (after 10 minutes): Main focus, untouched, shows the goal saved meanwhile on another
  // phone; once they've tapped a goal there, the next fresh data keeps their tap, and Save saves it.
  const yan = await member('Yan', 'yan.again@example.com');
  const c54 = await phone();
  const p54 = watch(await c54.newPage());
  await p54.goto(asUrl('yan.again@example.com', '#/edit/goal'));
  await p54.waitForSelector('[data-goal="performance"]');
  /** Fresh data as when the phone wakes mins minutes on (visibilitychange): whether it drew the page again. */
  const wake = async (p, mins) => {
    await p.evaluate(() => { document.querySelector('.flow-body').drawnBefore = true; });
    await p.clock.setFixedTime(new Date(Date.now() + mins * 60 * 1000));
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    return p.waitForFunction(() => !(document.querySelector('.flow-body') || {}).drawnBefore, null, { timeout: 8000 }).then(() => true, () => false);
  };
  const goalOn = () => p54.evaluate(() => (document.querySelector('[data-act="goal"][aria-checked="true"]') || { dataset: {} }).dataset.goal || '');
  const woke = { first: await goalOn() };
  await changeSetup(yan.token, { goal: 'performance' });
  woke.drawn1 = await wake(p54, 11);
  woke.untouched = await goalOn();
  await p54.click('[data-goal="health"]');
  await changeSetup(yan.token, { goal: 'muscle' });
  woke.drawn2 = await wake(p54, 22);
  woke.touched = await goalOn();
  await p54.click('[data-act="save-edit"]');
  await p54.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).catch(() => {});
  const yanSetup = await setupFor(yan.token);
  check('…fresh data when the phone wakes (after 10 minutes) on Main focus: untouched, it shows the goal saved meanwhile on another phone; once they’ve tapped a goal there, the next fresh data keeps their tap, and Save saves it',
    woke.first === 'fatloss' && woke.drawn1 && woke.untouched === 'performance' && woke.drawn2 && woke.touched === 'health' && yanSetup.goal === 'health', JSON.stringify([woke, yanSetup.goal]));
  await c54.close();

  // (Fourth review 12/11/2026) The page that waited opens as a new page once the save is in: on a laptop, Change password
  // has the cursor in Current password, as when it's opened any other time. While it waits, it says "One moment".
  await member('Vic', 'vic.again@example.com');
  const c55 = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p55 = watch(await c55.newPage());
  await p55.goto(asUrl('vic.again@example.com', '#/profile'));
  await p55.waitForSelector('a[href="#/edit/goal"]');
  await p55.click('a[href="#/edit/goal"]');
  await p55.click('[data-goal="muscle"]');
  /** The edit page: where it is, its headings, the waiting page's words, and the field with the cursor (else what has focus). */
  const cursorOn = () => p55.evaluate(() => {
    const a = document.activeElement || {};
    return { hash: location.hash, h1: Array.from(document.querySelectorAll('.flow-body h1')).map((h) => h.textContent).join('|'), waiting: ((document.querySelector('.flow-body .edit-wait') || {}).textContent || '').trim(), focus: (a.dataset || {}).field || a.tagName || '' };
  });
  const vic = {};
  await get('/dev/slow?ms=1500');
  try {
    await p55.click('[data-act="save-edit"]');
    await p55.click('.flow-head [data-act="cancel-edit"]');
    await p55.waitForFunction(() => location.hash === '#/profile');
    await p55.click('a[href="#/edit/password"]');
    await p55.waitForSelector('.flow-body .edit-wait', { timeout: 3000 }).catch(() => {});
    vic.waiting = await cursorOn();
    vic.replied = await p55.waitForFunction(() => /^Saved\./.test((document.querySelector('#toastWrap .toast') || {}).textContent || ''), null, { timeout: 8000 }).then(() => true, () => false);
  } finally {
    await get('/dev/slow?ms=0');
  }
  await p55.waitForSelector('[data-field="pwCurrent"]', { timeout: 3000 }).catch(() => {});
  vic.opened = await cursorOn();
  check('a laptop: Change password opened while a goal saves says "One moment" over "Saving your last change…", then, once the save is in, opens with the cursor in Current password',
    vic.waiting.hash === '#/edit/password' && vic.waiting.h1 === 'One moment' && vic.waiting.waiting === 'Saving your last change…' && vic.replied && vic.opened.hash === '#/edit/password' && vic.opened.h1 === 'Change password' && vic.opened.focus === 'pwCurrent',
    JSON.stringify(vic));
  await c55.close();

  // (Fourth review 12/11/2026) "Keep these" refused says what didn't save, as every other save does.
  const ray = await before('Ray', 'ray.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
  await p51.goto(asUrl('ray.before@example.com', '#/today'));
  await p51.waitForSelector('[data-act="keep-days"]');
  const refuse5 = refuseSetup(300);
  let keepFail = {};
  await p51.route('**/api', refuse5);
  try {
    await p51.click('[data-act="keep-days"]');
    await p51.waitForSelector('#toastWrap .toast.is-error', { timeout: 8000 }).catch(() => {});
    keepFail = await failOn();
  } finally {
    await p51.unroute('**/api', refuse5);
  }
  const raySetup = await setupFor(ray.token);
  check('"Keep these" refused: "That change didn’t save: <the reason>" in a message, the card still there with Keep these ready again, nothing saved',
    keepFail.hash === '#/today' && keepFail.toast === 'That change didn’t save: ' + REFUSED && keepFail.keep === null && raySetup.pickDays === true, JSON.stringify([keepFail, raySetup.pickDays]));

  // (Fourth review 12/11/2026) Change password: what's typed goes back into the fields as their value, never into the page's
  // HTML (no value attribute), and a New password shown with Show password stays shown through a repaint (hidden again, it
  // stays hidden).
  await member('Wes', 'wes.again@example.com');
  const c56 = await phone();
  const p56 = watch(await c56.newPage());
  await p56.goto(asUrl('wes.again@example.com', '#/edit/password'));
  await p56.waitForSelector('[data-field="pwNew"]');
  await p56.fill('[data-field="pwCurrent"]', 'koda2027');
  await p56.fill('[data-field="pwNew"]', 'wes-new-2030');
  await p56.click('[data-act="reveal"]');
  /** The two fields: what's in them, their value attributes, whether the page's HTML has what was typed, their types, and the eye button's label. */
  const pwOn = () => p56.evaluate(() => {
    const c = document.querySelector('[data-field="pwCurrent"]'), n = document.querySelector('[data-field="pwNew"]'), b = n.parentNode.querySelector('[data-act="reveal"]');
    return { typed: c.value + '|' + n.value, attrs: [c.getAttribute('value'), n.getAttribute('value')], inHtml: /koda2027|wes-new-2030/.test(document.getElementById('app').innerHTML), types: c.type + '|' + n.type, label: b.getAttribute('aria-label') };
  });
  const pwSeen = { shown: await pwOn() };
  pwSeen.drawn1 = await wake(p56, 11);
  pwSeen.after1 = await pwOn();
  await p56.click('[data-act="reveal"]');
  pwSeen.hidden = await pwOn();
  pwSeen.drawn2 = await wake(p56, 22);
  pwSeen.after2 = await pwOn();
  await p56.click('[data-act="save-edit"]');
  await p56.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).catch(() => {});
  const wesIn = await api({ action: 'login', email: 'wes.again@example.com', password: 'wes-new-2030' });
  const typedOk = (s) => s.typed === 'koda2027|wes-new-2030' && s.attrs.every((a) => a === null) && !s.inHtml;
  check('Change password: through a repaint (fresh data when the phone wakes) both fields keep what was typed, with no value attribute and nothing typed in the page’s HTML; a New password shown with Show password stays shown (“Hide password”), and hidden again stays hidden; the new password works',
    typedOk(pwSeen.shown) && pwSeen.shown.types === 'password|text' && pwSeen.shown.label === 'Hide password' && pwSeen.drawn1 && typedOk(pwSeen.after1) && pwSeen.after1.types === 'password|text' && pwSeen.after1.label === 'Hide password' &&
    pwSeen.hidden.types === 'password|password' && pwSeen.drawn2 && typedOk(pwSeen.after2) && pwSeen.after2.types === 'password|password' && pwSeen.after2.label === 'Show password' && wesIn.ok, JSON.stringify([pwSeen, wesIn.error]));
  await c56.close();

  // (Fifth review 12/11/2026) Fresh data asked for before a save and answered after the save's reply (the phone woke on Main
  // focus, and a goal was saved there before that answer came): it's from before the save, so it's left out and the save's
  // own copy stays. The Profile and the next edit page show the goal saved, and a habit saved there keeps it. (That answer
  // put the old goal back on the phone, and a Save on the next page put it back on the sheet too.)
  const una = await member('Una', 'una.again@example.com');
  const c57 = await phone();
  const p57 = watch(await c57.newPage());
  await p57.goto(asUrl('una.again@example.com', '#/edit/goal'));
  await p57.waitForSelector('[data-goal="muscle"]');
  /** What the Profile's Main focus row says. */
  const focusRow = async (p) => ((await profileRows(p))['Main focus'] || [''])[0];
  const lateMe = {};
  const heldWake = holdReply('me');
  await p57.route('**/api', heldWake.handler);
  try {
    await p57.clock.setFixedTime(new Date(Date.now() + 11 * 60 * 1000));
    await p57.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    for (let i = 0; i < 60 && !heldWake.reached; i++) await wait(50); // (the server has answered it, with the goal as it was)
    lateMe.reached = heldWake.reached;
    await p57.click('[data-goal="muscle"]');
    await p57.click('[data-act="save-edit"]');
    await p57.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).catch(() => {});
    lateMe.saved = await focusRow(p57);
    heldWake.letGo();
    for (let i = 0; i < 60 && !heldWake.delivered; i++) await wait(50);
    await wait(300);
    lateMe.delivered = heldWake.delivered;
    lateMe.after = await focusRow(p57);
  } finally {
    heldWake.letGo();
    await p57.unroute('**/api', heldWake.handler);
  }
  await p57.locator('#main a.list-row').filter({ has: p57.locator('.meta', { hasText: /^Daily checklist$/ }) }).click();
  await p57.waitForSelector('[data-act="track"][data-id="recovery"]');
  lateMe.lead = await p57.textContent('.flow-body .lead');
  await p57.click('[data-act="track"][data-id="recovery"][data-val="1"]');
  await p57.click('[data-act="save-edit"]');
  await p57.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).catch(() => {});
  const unaSetup = await setupFor(una.token);
  check('fresh data asked for before a save (the phone woke on Main focus) and answered after the save’s reply: it’s left out, so the Profile keeps the goal saved, Daily checklist opens with it, and a habit saved there keeps it',
    lateMe.reached && lateMe.saved === 'Muscle Gain' && lateMe.delivered && lateMe.after === 'Muscle Gain' && /for Muscle Gain\.$/.test(lateMe.lead) && unaSetup.goal === 'muscle' && unaSetup.track.recovery === true,
    JSON.stringify([lateMe, unaSetup.goal, unaSetup.track.recovery]));
  await c57.close();
  // …the same for "Keep these" on Today's card and the Profile's Daily email switch, saves that bring fresh data too: an
  // answer asked for before either (the phone woke) and answered after its reply is left out, so the card stays gone and the
  // switch stays off (that answer brought the card back, and turned the switch on again on screen).
  const kai = await before('Kai', 'kai.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
  await member('Dot', 'dot.again@example.com');
  const c58 = await phone();
  const p58 = watch(await c58.newPage());
  /** Fresh data asked for as when the phone wakes mins minutes on, its answer held once the server has given it (held.letGo() lets it in). */
  const wakeHeld = async (p, mins) => {
    const held = holdReply('me');
    await p.route('**/api', held.handler);
    await p.clock.setFixedTime(new Date(Date.now() + mins * 60 * 1000));
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    for (let i = 0; i < 60 && !held.reached; i++) await wait(50);
    return held;
  };
  /** Lets a held answer in, and gives it a moment: whether it came. */
  const letIn = async (p, held) => {
    held.letGo();
    for (let i = 0; i < 60 && !held.delivered; i++) await wait(50);
    await wait(300);
    await p.unroute('**/api', held.handler);
    return held.delivered;
  };
  const lateSaves = {};
  await p58.goto(asUrl('kai.before@example.com', '#/today'));
  await p58.waitForSelector('[data-act="keep-days"]');
  const heldKeep = await wakeHeld(p58, 11);
  try {
    lateSaves.keepReached = heldKeep.reached;
    await p58.click('[data-act="keep-days"]');
    lateSaves.kept = await p58.waitForFunction(() => /^Saved\. You can change your days/.test((document.querySelector('#toastWrap .toast') || {}).textContent || ''), null, { timeout: 8000 }).then(() => true, () => false);
    lateSaves.keepCame = await letIn(p58, heldKeep);
    lateSaves.card = !!(await p58.$('.pick-days'));
  } finally {
    heldKeep.letGo();
    await p58.unroute('**/api', heldKeep.handler);
  }
  const kaiSetup = await setupFor(kai.token);
  await p58.goto(asUrl('dot.again@example.com', '#/profile'));
  await p58.waitForSelector('[data-act="daily-email"]');
  const heldSwitch = await wakeHeld(p58, 22);
  /** The Daily email switch: on or off, and whether it's still saving. */
  const switchOn = () => p58.evaluate(() => { const s = document.querySelector('[data-act="daily-email"]'); return s.getAttribute('aria-checked') + (s.getAttribute('aria-disabled') === 'true' ? ' busy' : ''); });
  try {
    lateSaves.switchReached = heldSwitch.reached;
    await p58.click('[data-act="daily-email"]');
    await p58.waitForFunction(() => { const s = document.querySelector('[data-act="daily-email"]'); return s.getAttribute('aria-checked') === 'false' && s.getAttribute('aria-disabled') !== 'true'; }, null, { timeout: 8000 }).catch(() => {});
    lateSaves.switched = await switchOn();
    lateSaves.switchCame = await letIn(p58, heldSwitch);
    lateSaves.switchAfter = await switchOn();
  } finally {
    heldSwitch.letGo();
    await p58.unroute('**/api', heldSwitch.handler);
  }
  const dotRow = await row('dot.again@example.com');
  check('…the same for "Keep these" and the Profile’s Daily email switch: fresh data asked for before either and answered after its reply is left out, so the card stays gone and the switch stays off',
    lateSaves.keepReached && lateSaves.kept && lateSaves.keepCame && !lateSaves.card && kaiSetup.pickDays === false &&
    lateSaves.switchReached && lateSaves.switched === 'false' && lateSaves.switchCame && lateSaves.switchAfter === 'false' && dotRow['Daily Email'] === 'Off', JSON.stringify([lateSaves, kaiSetup.pickDays, dotRow['Daily Email']]));
  await c58.close();

  // (Fifth review 12/11/2026) Fresh data on an edit page nobody has changed yet (drawn again from it, see the fourth review's
  // checks) keeps what that page was saying: the "the most" line after a 4th finisher day was tapped, in the warning color,
  // and an error Save put up (a tank from before Tulsa went T-Shirts only, Save with no size: "Choose your size.").
  const mya = await member('Mya', 'mya.most@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 3, finisherDays: [1, 3, 5] });
  await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=');
  const tea = await api({ action: 'register', gym: 'tulsa', memberType: 'member', first: 'Tea', last: 'Tank', email: 'tea.tank@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tank', size: 'M',
    setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] } });
  const c59 = await phone();
  const p59 = watch(await c59.newPage());
  const keptOn = {};
  await p59.goto(asUrl('mya.most@example.com', DAYS_ROW_HREF));
  await p59.waitForSelector('#finisherCard');
  await tapPicks(p59, 'finisherDays', [7]);
  keptOn.most = await picksOn(p59);
  keptOn.mostDrawn = await wake(p59, 11);
  keptOn.mostWoke = await picksOn(p59);
  /** The shirt page's errors as shown, and its sizes (the one picked starred). */
  const shirtErr = () => p59.evaluate(() => ({
    error: Array.from(document.querySelectorAll('.flow-body .error')).map((e) => e.textContent).join('|'),
    sizes: Array.from(document.querySelectorAll('[data-act="size"]')).map((b) => b.textContent + (b.classList.contains('is-on') ? '*' : '')).join(','),
  }));
  await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=TRUE');
  try {
    await p59.goto(asUrl('tea.tank@example.com', '#/edit/shirt'));
    await p59.waitForSelector('[data-act="size"]');
    await p59.click('[data-act="save-edit"]');
    await p59.waitForSelector('.flow-body .error', { timeout: 3000 }).catch(() => {});
    keptOn.saved = await shirtErr();
    keptOn.errDrawn = await wake(p59, 22);
    keptOn.errWoke = await shirtErr();
  } finally {
    await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=');
  }
  const myaSetup = await setupFor(mya.token);
  const MOST3 = '!That’s 3 days, the most. Tap one off to pick another.';
  check('fresh data on an edit page nobody has changed yet keeps what it was saying: the days page’s "the most" line after a 4th day was tapped (in the warning color), and the shirt page’s "Choose your size." from Save',
    tea.ok && keptOn.most.fin === '1,3,5' && keptOn.most.finLines.join('|') === MOST3 && keptOn.mostDrawn && keptOn.mostWoke.fin === '1,3,5' && keptOn.mostWoke.finLines.join('|') === MOST3 &&
    keptOn.saved.error === 'Choose your size.' && keptOn.errDrawn && keptOn.errWoke.error === 'Choose your size.' && keptOn.errWoke.sizes === 'XS,S,M,L,XL,2XL' && myaSetup.finisherDays.join() === '1,3,5',
    JSON.stringify([keptOn, tea.error, myaSetup.finisherDays]));
  await c59.close();
  // (Sixth review 12/11/2026) …but only while it still holds for the fresh data: "the most" line goes when another phone saved
  // fewer days meanwhile (2 now: there's room again), and stays when it saved 3 others; Save's "Choose your size." goes once
  // another phone saved a size. (Both stayed, over a page that no longer had anything to say them about.)
  const FIN3 = { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 3, finisherDays: [1, 3, 5] };
  const nora = await member('Nora', 'nora.most@example.com', FIN3);
  const noel = await member('Noel', 'noel.most@example.com', FIN3);
  await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=');
  const tia = await api({ action: 'register', gym: 'tulsa', memberType: 'member', first: 'Tia', last: 'Tank', email: 'tia.tank@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tank', size: 'M',
    setup: { goal: 'health', track: { nutrition: true, workout: true, sleep: true }, plan: 'recommended', sleepHours: 7, coaches: [] } });
  const c62 = await phone();
  const p62 = watch(await c62.newPage());
  const PLAIN = 'Pick 1 to 3 days. Leave a day between finishers if you can.';
  const stillSo = {};
  for (const [who, email, token, days] of [['fewer', 'nora.most@example.com', nora.token, [1, 3]], ['three', 'noel.most@example.com', noel.token, [2, 4, 6]]]) {
    const seen = stillSo[who] = {};
    await p62.goto(asUrl(email, DAYS_ROW_HREF));
    await p62.waitForSelector('#finisherCard');
    await tapPicks(p62, 'finisherDays', [7]);
    seen.tapped = await picksOn(p62);
    await changeSetup(token, { finisherDays: days, finishersPerWeek: days.length }); // (another phone)
    seen.drawn = await wake(p62, who === 'fewer' ? 11 : 22);
    seen.woke = await picksOn(p62);
  }
  const shirtNow = () => p62.evaluate(() => ({
    error: Array.from(document.querySelectorAll('.flow-body .error')).map((e) => e.textContent).join('|'),
    sizes: Array.from(document.querySelectorAll('[data-act="size"]')).map((b) => b.textContent + (b.classList.contains('is-on') ? '*' : '')).join(','),
  }));
  await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=TRUE');
  try {
    await p62.goto(asUrl('tia.tank@example.com', '#/edit/shirt'));
    await p62.waitForSelector('[data-act="size"]');
    await p62.click('[data-act="save-edit"]');
    await p62.waitForSelector('.flow-body .error', { timeout: 3000 }).catch(() => {});
    stillSo.saved = await shirtNow();
    stillSo.other = (await api({ action: 'setup', token: tia.token, shirt: 'tee', size: 'L' })).ok; // (another phone)
    stillSo.drawn = await wake(p62, 33);
    stillSo.woke = await shirtNow();
  } finally {
    await get('/dev/gym?gym=tulsa&col=' + encodeURIComponent('T-Shirt Only') + '&value=');
  }
  check('…only while it still holds: "the most" line goes when another phone saved fewer days meanwhile (2, room again), and stays, in the warning color, when it saved 3 others; Save’s "Choose your size." goes once another phone saved a size (the fresh page shows it)',
    stillSo.fewer.tapped.fin === '1,3,5' && stillSo.fewer.tapped.finLines.join('|') === MOST3 && stillSo.fewer.drawn && stillSo.fewer.woke.fin === '1,3' && stillSo.fewer.woke.finLines.join('|') === PLAIN &&
    stillSo.three.tapped.finLines.join('|') === MOST3 && stillSo.three.drawn && stillSo.three.woke.fin === '2,4,6' && stillSo.three.woke.finLines.join('|') === MOST3 &&
    tia.ok && stillSo.saved.error === 'Choose your size.' && stillSo.other && stillSo.drawn && stillSo.woke.error === '' && stillSo.woke.sizes === 'XS,S,M,L*,XL,2XL', JSON.stringify([stillSo, tia.error]));
  await c62.close();

  // (Fifth review 12/11/2026) The page that waited for "Keep these" opens as a new page once it's in, or refused, as one that
  // waited for an edit page's save does: on a laptop, Change password opened while Keep these saves has the cursor in Current
  // password.
  await before('Kip', 'kip.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
  await before('Lea', 'lea.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
  const c60 = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p60 = watch(await c60.newPage());
  /** Where they are, the page's heading, the waiting page's words, and the field with the cursor (else what has focus). */
  const pwCursor = () => p60.evaluate(() => {
    const a = document.activeElement || {};
    return { hash: location.hash, h1: Array.from(document.querySelectorAll('.flow-body h1')).map((h) => h.textContent).join('|'), waiting: ((document.querySelector('.flow-body .edit-wait') || {}).textContent || '').trim(), focus: (a.dataset || {}).field || a.tagName || '' };
  });
  const keepPw = {};
  for (const [email, how] of [['kip.before@example.com', 'saved'], ['lea.before@example.com', 'refused']]) {
    await p60.goto(asUrl(email, '#/today'));
    await p60.waitForSelector('[data-act="keep-days"]');
    const refuse = how === 'refused' ? refuseSetup(1500) : null;
    if (refuse) await p60.route('**/api', refuse);
    else await get('/dev/slow?ms=1500');
    const seen = keepPw[how] = {};
    try {
      await p60.click('[data-act="keep-days"]');
      await p60.click('.sidebar a.nav-item[href="#/profile"]');
      await p60.click('a[href="#/edit/password"]');
      await p60.waitForSelector('.flow-body .edit-wait', { timeout: 3000 }).catch(() => {});
      seen.waiting = await pwCursor();
      seen.replied = await p60.waitForFunction((re) => new RegExp(re).test((document.querySelector('#toastWrap .toast') || {}).textContent || ''), how === 'saved' ? '^Saved\\. You can change your days' : '^That change didn’t save: ', { timeout: 8000 }).then(() => true, () => false);
    } finally {
      if (refuse) await p60.unroute('**/api', refuse);
      else await get('/dev/slow?ms=0');
    }
    await p60.waitForSelector('[data-field="pwCurrent"]', { timeout: 3000 }).catch(() => {});
    seen.opened = await pwCursor();
  }
  const pwOpened = (s) => !!s && s.waiting.hash === '#/edit/password' && s.waiting.h1 === 'One moment' && s.waiting.waiting === 'Saving your last change…' && s.replied &&
    s.opened.hash === '#/edit/password' && s.opened.h1 === 'Change password' && !s.opened.waiting && s.opened.focus === 'pwCurrent';
  check('a laptop: Change password opened while "Keep these" saves says "One moment", then, once Keep these is in, opens with the cursor in Current password; the same once it’s refused',
    pwOpened(keepPw.saved) && pwOpened(keepPw.refused), JSON.stringify(keepPw));
  await c60.close();

  // (Fifth review 12/11/2026) Change password filled in by a password manager, which may put the passwords in with no input
  // event: Save reads the fields as they are, so it changes the password, and a repaint (fresh data when the phone wakes)
  // keeps what was put there.
  await member('Ari', 'ari.again@example.com');
  await member('Bo', 'bo.again@example.com');
  const c61 = await phone();
  const p61 = watch(await c61.newPage());
  /** Puts the two passwords in their fields the way a password manager may: the value only, no input event. */
  const autofill = (p, cur, next) => p.evaluate(([cur, next]) => {
    document.querySelector('[data-field="pwCurrent"]').value = cur;
    document.querySelector('[data-field="pwNew"]').value = next;
  }, [cur, next]);
  /** After Save: whether it went on to the Profile, and the page's error, if any. */
  const pwSaved = async (p) => ({
    profile: await p.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).then(() => true, () => false),
    error: await p.evaluate(() => ((document.querySelector('.form-error') || {}).textContent || '').trim()),
  });
  const filled = {};
  await p61.goto(asUrl('ari.again@example.com', '#/edit/password'));
  await p61.waitForSelector('[data-field="pwNew"]');
  await autofill(p61, 'koda2027', 'ari-new-2031');
  await p61.click('[data-act="save-edit"]');
  filled.saved = await pwSaved(p61);
  const ariIn = await api({ action: 'login', email: 'ari.again@example.com', password: 'ari-new-2031' });
  check('Change password filled in with no input event (as a password manager may): Save changes the password, and the new one signs in',
    filled.saved.profile && !filled.saved.error && ariIn.ok, JSON.stringify([filled, ariIn.error]));
  await p61.goto(asUrl('bo.again@example.com', '#/edit/password'));
  await p61.waitForSelector('[data-field="pwNew"]');
  await autofill(p61, 'koda2027', 'bo-new-2031');
  filled.drawn = await wake(p61, 11);
  filled.kept = await p61.evaluate(() => document.querySelector('[data-field="pwCurrent"]').value + '|' + document.querySelector('[data-field="pwNew"]').value);
  await p61.click('[data-act="save-edit"]');
  filled.savedAfter = await pwSaved(p61);
  const boIn = await api({ action: 'login', email: 'bo.again@example.com', password: 'bo-new-2031' });
  check('…filled in that way, a repaint (fresh data when the phone wakes) keeps both fields as they were filled in, and Save then changes the password',
    filled.drawn && filled.kept === 'koda2027|bo-new-2031' && filled.savedAfter.profile && !filled.savedAfter.error && boIn.ok, JSON.stringify([filled, boIn.error]));
  await c61.close();

  // (Sixth review 12/11/2026) A copy is left out only when it's older than the one the phone has (the server's clock when it
  // was read): fresh data asked for when the phone woke, with a goal saved meanwhile on another phone, answered after a
  // password change's reply (that reply brings no copy) still shows that goal. (A change saved on the phone left out any
  // copy asked for before it: the Profile kept the old goal until the next fresh data.)
  const pax = await member('Pax', 'pax.wake@example.com');
  const c63 = await phone();
  const p63 = watch(await c63.newPage());
  await p63.goto(asUrl('pax.wake@example.com', '#/edit/password'));
  await p63.waitForSelector('[data-field="pwNew"]');
  const pwWake = {};
  await changeSetup(pax.token, { goal: 'performance' }); // (another phone)
  const heldPw = holdReply('me');
  await p63.route('**/api', heldPw.handler);
  try {
    await p63.clock.setFixedTime(new Date(Date.now() + 11 * 60 * 1000));
    await p63.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    for (let i = 0; i < 60 && !heldPw.reached; i++) await wait(50);
    pwWake.reached = heldPw.reached; // (read with the goal saved on the other phone, before the password changes)
    await p63.fill('[data-field="pwCurrent"]', 'koda2027');
    await p63.fill('[data-field="pwNew"]', 'pax-new-2031');
    await p63.click('[data-act="save-edit"]');
    pwWake.profile = await p63.waitForFunction(() => location.hash === '#/profile', null, { timeout: 8000 }).then(() => true, () => false);
    pwWake.before = await focusRow(p63);
    heldPw.letGo();
    for (let i = 0; i < 60 && !heldPw.delivered; i++) await wait(50);
    await wait(300);
    pwWake.delivered = heldPw.delivered;
    pwWake.after = await focusRow(p63);
  } finally {
    heldPw.letGo();
    await p63.unroute('**/api', heldPw.handler);
  }
  const paxIn = await api({ action: 'login', email: 'pax.wake@example.com', password: 'pax-new-2031' });
  check('fresh data asked for when the phone woke (a goal saved meanwhile on another phone) answered after a password change’s reply: the Profile shows that goal, and the new password signs in',
    pwWake.reached && pwWake.profile && pwWake.before === 'Fat Loss' && pwWake.delivered && pwWake.after === 'Performance' && paxIn.ok, JSON.stringify([pwWake, paxIn.error]));
  await c63.close();

  // (Seventh review 12/11/2026) The stop link in a daily email, opened on a phone signed in as that person: the page's own
  // fresh data, asked for as it opened (the server read it with the emails on), lands after the stop. The Profile's switch
  // still shows Off, as the server has it, and so does the copy kept on the phone; turned back On there, it shows On, and
  // fresh data after that keeps it On. (That copy turned the switch back On on screen, and in the copy kept on the phone.)
  await member('Eve', 'eve.stop@example.com');
  const eveLink = await get('/dev/email-off?email=' + encodeURIComponent('eve.stop@example.com'));
  const c69 = await phone();
  const p69 = watch(await c69.newPage());
  await p69.goto(asUrl('eve.stop@example.com', '#/profile'));
  await p69.waitForSelector('[data-act="daily-email"]');
  /** The Profile's Daily email switch (null when it isn't there), and what the copy kept on the phone says. */
  const eveSays = () => p69.evaluate(() => {
    const s = document.querySelector('[data-act="daily-email"]'), kept = JSON.parse(localStorage.getItem('res27.me') || 'null');
    return { on: s ? s.getAttribute('aria-checked') + (s.getAttribute('aria-disabled') === 'true' ? ' busy' : '') : null, kept: kept && kept.me && kept.me.person ? kept.me.person.dailyEmail : null };
  });
  const stopped = { first: await eveSays() };
  const heldStop = holdReply('me');
  await p69.route('**/api', heldStop.handler);
  try {
    await p69.goto(BASE + '/?stop=1' + eveLink.path.replace(/^\//, '')); // (a new page load: it asks for fresh data as it opens)
    for (let i = 0; i < 60 && !heldStop.reached; i++) await wait(50);
    stopped.reached = heldStop.reached; // (the server has read it, the emails still on)
    await p69.waitForSelector('#emailOff [data-act="email-off"]');
    await p69.click('#emailOff [data-act="email-off"]');
    await p69.waitForFunction(() => ((document.querySelector('#emailOff h1') || {}).textContent || '') === 'Done.', null, { timeout: 8000 }).catch(() => {});
    stopped.done = await eveSays();
    heldStop.letGo();
    for (let i = 0; i < 60 && !heldStop.delivered; i++) await wait(50);
    await wait(300);
    stopped.delivered = heldStop.delivered;
    stopped.landed = await eveSays();
  } finally {
    heldStop.letGo();
    await p69.unroute('**/api', heldStop.handler);
  }
  await p69.click('#emailOff a[href="#/profile"]');
  await p69.waitForSelector('[data-act="daily-email"]');
  stopped.profile = await eveSays();
  stopped.sheet = (await row('eve.stop@example.com'))['Daily Email'];
  await p69.click('[data-act="daily-email"]');
  await p69.waitForFunction(() => { const s = document.querySelector('[data-act="daily-email"]'); return s.getAttribute('aria-checked') === 'true' && s.getAttribute('aria-disabled') !== 'true'; }, null, { timeout: 8000 }).catch(() => {});
  stopped.backOn = await eveSays();
  const woke69 = p69.waitForResponse((r) => /"action":"me"/.test(r.request().postData() || ''), { timeout: 5000 }).then(() => true, () => false);
  await p69.clock.setFixedTime(new Date(Date.now() + 11 * 60 * 1000));
  await p69.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  stopped.woke = await woke69;
  await wait(300);
  stopped.after = await eveSays();
  stopped.sheetAfter = (await row('eve.stop@example.com'))['Daily Email'];
  check('the stop link opened on a phone signed in as that person, the page’s own fresh data (read before the stop) landing after it: the Profile’s switch still shows Off, and so does the copy kept on the phone; turned back On there, it shows On, also after fresh data',
    eveLink.ok && stopped.first.on === 'true' && stopped.reached && stopped.done.kept === false && stopped.delivered && stopped.landed.kept === false && stopped.profile.on === 'false' && stopped.profile.kept === false && stopped.sheet === 'Off' &&
    stopped.backOn.on === 'true' && stopped.backOn.kept === true && stopped.woke && stopped.after.on === 'true' && stopped.after.kept === true && stopped.sheetAfter === 'On', JSON.stringify([stopped, eveLink.error]));
  await c69.close();

  // (Seventh review 12/11/2026) The days link with finishers and mobility both off draws the habits page, and fresh data
  // keeps that page's errors while they still hold, as on any other: here a protein goal in the server's copy that the page
  // can't save (600 g, over its 500) gives Save's error; it stays through fresh data that still has it, and goes once
  // another phone has saved one it can. (Checked as the days page, which has no such error, it went with any fresh data.)
  const pia = await member('Pia', 'pia.protein@example.com', { track: { nutrition: true, workout: true, sleep: true, protein: true }, proteinG: 120 });
  const c70 = await phone();
  const p70 = watch(await c70.newPage());
  let over500 = true;
  /** The server's copies of her data with a protein goal of 600 g, while over500 is on. */
  const proteinOver = async (route) => {
    if (!over500 || !/"action":"me"/.test(route.request().postData() || '')) return route.fallback();
    const res = await route.fetch();
    const data = await res.json();
    if (data.me) data.me.person.setup.proteinG = 600;
    return route.fulfill({ response: res, json: data });
  };
  /** The page: its heading, whether it has the finisher card or the habits, the protein box (its value, marked wrong or not) and the errors shown. */
  const proteinOn = () => p70.evaluate(() => {
    const box = document.querySelector('[data-field="proteinG"]');
    return { h1: Array.from(document.querySelectorAll('.flow-body h1')).map((h) => h.textContent).join('|'), fin: !!document.getElementById('finisherCard'), habits: !!document.querySelector('[data-act="track"]'),
      value: box ? box.value : null, invalid: !!box && box.classList.contains('is-invalid'), errors: Array.from(document.querySelectorAll('.flow-body .error')).map((e) => e.textContent).join('|') };
  });
  const PROTEIN_ERR = 'Enter your daily protein goal in grams (30 to 500).';
  const daysErr = {};
  await p70.route('**/api', proteinOver);
  try {
    await p70.goto(asUrl('pia.protein@example.com', '#/edit/days'));
    await p70.waitForSelector('[data-field="proteinG"]');
    daysErr.drawn = await proteinOn();
    await p70.click('[data-act="save-edit"]');
    await p70.waitForSelector('[data-field="proteinG"].is-invalid', { timeout: 3000 }).catch(() => {});
    daysErr.saved = await proteinOn();
    daysErr.woke1 = await wake(p70, 11);
    daysErr.still = await proteinOn();
    over500 = false;
    await changeSetup(pia.token, { proteinG: 150 }); // (another phone)
    daysErr.woke2 = await wake(p70, 22);
    daysErr.fixed = await proteinOn();
  } finally {
    over500 = false;
    await p70.unroute('**/api', proteinOver);
  }
  daysErr.hash = await p70.evaluate(() => location.hash);
  check('#/edit/days with finishers and mobility both off (the habits page): Save’s error for a protein goal the page can’t save stays through fresh data that still has it, and goes once another phone saved one it can',
    pia.ok && !daysErr.drawn.fin && daysErr.drawn.habits && daysErr.drawn.value === '600' && daysErr.saved.invalid && daysErr.saved.errors === PROTEIN_ERR && daysErr.woke1 && daysErr.still.value === '600' && daysErr.still.invalid && daysErr.still.errors === PROTEIN_ERR &&
    daysErr.woke2 && daysErr.fixed.value === '150' && !daysErr.fixed.invalid && daysErr.fixed.errors === '' && daysErr.hash === '#/edit/days', JSON.stringify([daysErr, pia.error]));
  await c70.close();

  // (Third, fourth and fifth review 12/11/2026) A tap never changes a button's width (laptop, tablet and phone). Before Day 1,
  // "Get ready for Day 1": a button is as wide done as with "Done?". A done one shows no ✓ at any width: its row's icon turns
  // into one (a mark that isn't its color alone). (Wider than a phone it showed one inside the button too, 12/11 fourth review.)
  const WIDTHS = [['a laptop (1366)', { viewport: { width: 1366, height: 900 } }], ['a tablet (768)', { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
    ['a phone (375)', { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]];
  for (const [name, opts] of WIDTHS) {
    const cw = await browser.newContext(opts);
    const pw = watch(await cw.newPage());
    await pw.goto(asUrl('ava.again@example.com', '#/today'));
    await pw.waitForSelector('[data-act="ready"][data-i="0"]');
    /** The button: what it says, its width, its ✓ (how it's displayed; '' when there is none), and whether its row's icon is that ✓. */
    const readyOn = () => pw.evaluate(() => {
      const b = document.querySelector('[data-act="ready"][data-i="0"]'), tick = b.querySelector('.ico-sm'), r = b.getBoundingClientRect();
      return { says: b.textContent.trim(), w: Math.round(r.width * 10) / 10, tick: tick ? getComputedStyle(tick).display : '', rowTick: !!tick && b.closest('.ci').querySelector('.ci-icon svg').innerHTML === tick.innerHTML };
    });
    const ready = [await readyOn()];
    await pw.click('[data-act="ready"][data-i="0"]');
    ready.push(await readyOn());
    await pw.click('[data-act="ready"][data-i="0"]');
    ready.push(await readyOn());
    /** Every Yes and No button's side padding on the page (left/right, each different one once). */
    const sidePads = () => pw.evaluate(() => Array.from(new Set(Array.from(document.querySelectorAll('.yn-btn')).map((b) => getComputedStyle(b).paddingLeft + '/' + getComputedStyle(b).paddingRight))).join(','));
    const pads = { ready: await sidePads() };
    const wide = opts.viewport.width > 440;
    check(name + ', before Day 1: a "Get ready for Day 1" button keeps its width (within a pixel) through Done? → Done → Done?, and a done one shows no ✓ (its row’s icon is one)',
      ready.map((r) => r.says).join('|') === 'Done?|Done|Done?' && ready[1].tick === 'none' && ready[1].rowTick && ready.every((r) => Math.abs(r.w - ready[0].w) <= 1), JSON.stringify(ready));
    // (Fourth review 12/11/2026) …and the habits page's Yes and No (Daily checklist on the Profile) are the same buttons:
    // a chosen Yes shows its ✓ wider than a phone and not on one, and a tap changes neither's width. Nothing is saved.
    await pw.goto(BASE + '/#/edit/track');
    await pw.waitForSelector('[data-act="track"][data-id="skill"]');
    /** Skill work's row: its answer, its Yes and No widths, the Yes's ✓ ('' when there is none) and whether the ✓ shows inside it. */
    const habitOn = () => pw.evaluate(() => {
      const yes = document.querySelector('[data-act="track"][data-id="skill"][data-val="1"]'), no = document.querySelector('[data-act="track"][data-id="skill"][data-val="0"]'), tick = yes.querySelector('.ico-sm');
      const y = yes.getBoundingClientRect(), t = tick ? tick.getBoundingClientRect() : null;
      return { on: yes.classList.contains('is-on') ? 'Y' : no.classList.contains('is-on') ? 'N' : '-', yes: Math.round(y.width * 10) / 10, no: Math.round(no.getBoundingClientRect().width * 10) / 10, tick: tick ? getComputedStyle(tick).display : '', tickIn: !!t && t.width > 0 && t.left >= y.left && t.right <= y.right };
    });
    const habit = [await habitOn()];
    await pw.click('[data-act="track"][data-id="skill"][data-val="1"]');
    habit.push(await habitOn());
    await pw.click('[data-act="track"][data-id="skill"][data-val="0"]');
    habit.push(await habitOn());
    pads.habits = await sidePads();
    await pw.click('.flow-foot [data-act="cancel-edit"]');
    check(name + ': on the habits page a chosen Yes shows ' + (wide ? 'its ✓' : 'no ✓') + ', and a habit’s Yes and No keep their width (within a pixel) through a Yes and then a No',
      habit.map((h) => h.on).join('') === 'NYN' && (wide ? habit[1].tick !== 'none' && habit[1].tickIn : habit[1].tick === 'none') && habit.every((h) => Math.abs(h.yes - habit[0].yes) <= 1 && Math.abs(h.no - habit[0].no) <= 1), JSON.stringify(habit));
    // (Fifth review 12/11/2026, numbers from the sixth) …and how wide they are, through those taps: Get ready's button is
    // 66px at every width (its "Done?" is about 66 at its widest); wider than a phone the habits page's Yes is 67px (room for
    // its ✓) and No 58px, on a phone 50px and 50px. (Fifth review: 74, 72 and 58; 70, 50 and 50 on a phone.)
    const want = wide ? { ready: 66, yes: 67, no: 58 } : { ready: 66, yes: 50, no: 50 };
    check(name + ': Get ready’s button is ' + want.ready + 'px, and on the habits page Yes is ' + want.yes + 'px and No ' + want.no + 'px (within a pixel), through the taps',
      ready.every((r) => Math.abs(r.w - want.ready) <= 1) && habit.every((h) => Math.abs(h.yes - want.yes) <= 1 && Math.abs(h.no - want.no) <= 1), JSON.stringify([ready.map((r) => r.w), habit.map((h) => [h.yes, h.no])]));
    // (Sixth review 12/11/2026) …with 10px each side at every width (it was 12px wider than a phone).
    check(name + ': every Yes and No (Get ready’s and the habits page’s) has 10px of padding each side', pads.ready === '10px/10px' && pads.habits === '10px/10px', JSON.stringify(pads));
    await cw.close();
  }

  // (Re-review 12/11/2026) The Profile goes by what each item is: habits of their own typed "Mobility: …", "Nutrition: …"
  // or "Skill: …" stay as typed and make no days row. The days row is named for what they track, and the days page opened
  // from it says what the days do (from Today's card it still says where to change them).
  const ownWords = ['Mobility: 10 min stretch', 'Nutrition: no sugar', 'Skill: handstands'];
  await member('Nell', 'nell.own@example.com', { goal: 'health', track: { workout: true, sleep: true, other: true }, own: ownWords, other: ownWords });
  await member('Finn', 'finn.days@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2, finisherDays: [2, 4] });
  await member('Moe', 'moe.days@example.com', { track: { nutrition: true, workout: true, sleep: true, mobility: true }, mobility: 'Hips and quads', mobilityAreas: ['hips'], mobilityDays: [1, 3] });
  await member('Bea', 'bea.days@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true, mobility: true }, finishersPerWeek: 1, finisherDays: [6], mobility: 'Ankles and calves', mobilityAreas: ['ankles'], mobilityDays: [2, 5] });
  await before('Tad', 'tad.before@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true, mobility: true }, finishersPerWeek: 1, mobility: 'Hips' });
  const rowsOf = {}, leadOf = {};
  for (const who of ['nell.own', 'finn.days', 'moe.days', 'bea.days']) {
    await onProfile(who + '@example.com');
    rowsOf[who] = await profileRows(p51);
    if (await p51.$('a[href="' + DAYS_ROW_HREF + '"]')) {
      await p51.click('a[href="' + DAYS_ROW_HREF + '"]');
      await p51.waitForSelector('.flow-body .lead');
      leadOf[who] = await p51.textContent('.flow-body .lead');
    }
  }
  await p51.goto(asUrl('tad.before@example.com', '#/today'));
  await p51.click('.pick-days a[href="#/edit/days"]');
  await p51.waitForSelector('#mobilityCard');
  leadOf.tad = await p51.textContent('.flow-body .lead');
  /** Their days row, if there is one: [its label, what it says, where it goes]. */
  const daysRows = (rows) => ['Finisher and mobility days', 'Finisher days', 'Mobility days'].filter((l) => rows[l]).map((l) => [l].concat(rows[l]));
  const listOf = (who) => ((rowsOf[who] || {})['Daily checklist'] || [''])[0].split(' · ');
  check('Profile: habits of their own typed "Mobility: …", "Nutrition: …" and "Skill: …" show as typed in "Daily checklist", and with no finishers or mobility there’s no days row',
    listOf('nell.own').join(' · ') === ['Daily workout', 'Sleep 7+ hrs'].concat(ownWords).join(' · ') && daysRows(rowsOf['nell.own']).length === 0 && !leadOf['nell.own'], JSON.stringify(rowsOf['nell.own']));
  check('Profile: the days row is named for what they track: "Finisher days" (finishers only), "Mobility days" (mobility only), "Finisher and mobility days" (both), and "Daily checklist" names just "Finishers" or "Mobility"',
    JSON.stringify(daysRows(rowsOf['finn.days'])) === JSON.stringify([['Finisher days', 'Finishers: Tue, Thu', DAYS_ROW_HREF]]) &&
    JSON.stringify(daysRows(rowsOf['moe.days'])) === JSON.stringify([['Mobility days', 'Mobility: Hips and quads (Mon, Wed)', DAYS_ROW_HREF]]) &&
    JSON.stringify(daysRows(rowsOf['bea.days'])) === JSON.stringify([['Finisher and mobility days', 'Finishers: Sat · Mobility: Ankles and calves (Tue, Fri)', DAYS_ROW_HREF]]) &&
    listOf('finn.days').includes('Finishers') && !listOf('finn.days').some((x) => /Mobility/.test(x)) && listOf('moe.days').includes('Mobility') && !listOf('moe.days').some((x) => /Finishers/.test(x)),
    JSON.stringify([rowsOf['finn.days'], rowsOf['moe.days'], rowsOf['bea.days']]));
  check('the days page from the Profile says what the days do (finishers only, mobility only, both); from Today’s card it still says "You can change them any time on your Profile."',
    leadOf['finn.days'] === 'Your finishers show on your checklist on the days you pick.' && leadOf['moe.days'] === 'Your mobility shows on your checklist on the days you pick.' &&
    leadOf['bea.days'] === 'Your finishers and mobility show on your checklist on the days you pick.' && leadOf.tad === 'You can change them any time on your Profile.', JSON.stringify(leadOf));

  // (Re-review 12/11/2026) Hover looks are for a mouse: a phone keeps :hover on what was tapped, so a refused 4th day kept
  // the hover edge and looked half picked. (Playwright's touch tap leaves no :hover; its click, as a phone's tap does.)
  await p51.goto(asUrl('finn.days@example.com', DAYS_ROW_HREF));
  await p51.waitForSelector('#finisherCard');
  await tapPicks(p51, 'finisherDays', [6, 1]);
  // (Each tap draws the card again: the new button under the finger gets :hover a moment later, as on a phone.)
  await p51.waitForFunction(() => document.querySelector('[data-act="pick"][data-target="finisherDays"][data-val="1"]').matches(':hover'), null, { timeout: 3000 }).catch(() => {});
  const dayLook = (p) => p.evaluate(() => {
    const b = (v) => document.querySelector('[data-act="pick"][data-target="finisherDays"][data-val="' + v + '"]');
    return { touch: matchMedia('(hover: none)').matches, hovered: b(1).matches(':hover'), refused: getComputedStyle(b(1)).borderTopColor, plain: getComputedStyle(b(7)).borderTopColor, sun: b(7).matches(':hover') };
  });
  const tapped = await dayLook(p51);
  const finnPicks = await picksOn(p51);
  check('a phone (touch): a refused 4th finisher day has the edge of a day not picked, no hover look left on it from the tap',
    tapped.touch && tapped.hovered && tapped.refused === tapped.plain && finnPicks.fin === '2,4,6' && finnPicks.finLines.join('|') === '!That’s 3 days, the most. Tap one off to pick another.', JSON.stringify([tapped, finnPicks]));
  await c51.close();
  const c52 = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p52 = watch(await c52.newPage());
  await p52.goto(asUrl('finn.days@example.com', DAYS_ROW_HREF));
  await p52.waitForSelector('#finisherCard');
  const unhovered = await dayLook(p52);
  await p52.hover('[data-act="pick"][data-target="finisherDays"][data-val="7"]');
  const hovered = await dayLook(p52);
  check('…a laptop (a mouse): hovering a day still gives it the hover edge',
    !unhovered.touch && !unhovered.sun && hovered.sun && hovered.plain !== unhovered.plain, JSON.stringify([unhovered, hovered]));
  await c52.close();

  // (5) Day 1 (Mon Jan 11): Pat's finisher (Performance: the strength ones), by name and opened in its row.
  // Oona at OKC (Fat Loss: the lean ones) picked everything on the new page, with a long habit of her own.
  const oona = await api({ action: 'register', gym: 'okc', memberType: 'member', first: 'Oona', last: 'Picks', email: 'oona.okc@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M',
    setup: { goal: 'fatloss', track: { nutrition: true, workout: true, sleep: true, finishers: true, mobility: true, other: true }, plan: 'recommended', sleepHours: 7, finishersPerWeek: 3, finisherDays: [1, 3, 5],
      mobility: 'Hamstrings', mobilityAreas: ['hamstrings'], mobilityDays: [1, 3, 5], own: ['Ten thousand steps before lunch every day, rain or shine'], other: ['Ten thousand steps before lunch every day, rain or shine'], coaches: [] } });
  check('a sign-up at OKC with its days picked', oona.ok && oona.me.person.setup.pickDays === false, oona.error);
  await at('2027-01-11T18:00:00-07:00');
  await p40.goto(BASE + '/#/today');
  await p40.reload();
  await dayOn(p40, '2027-01-11');
  await loaded(p40, 'finisher');
  const F11 = P.finisherFor('strength', 1, 0, 2);
  const where = (day, week, f, place) => ({ day, week, track: 'strength', slot: f.slot, place });
  const fin1 = await rowOf(p40, 'finisher');
  const noMob1 = await rowOf(p40, 'mobility');
  check('Day 1: the finisher reads "Finisher: <its name>" with its minutes and focus, and a 44px "See the workout", closed; no mobility on a Monday',
    fin1.label === 'Finisher: ' + F11.name && fin1.sub === F11.min + ' min · ' + F11.focus && /^See the workout/.test(fin1.button) && fin1.expanded === 'false' && fin1.buttonH >= 44 && !fin1.open && noMob1 === null, JSON.stringify([fin1, noMob1]));
  await p40.click('[data-act="wo-open"][data-key="finisher"]');
  const fin2 = await rowOf(p40, 'finisher');
  const top1 = P.linesFor('finisher', 'top', where(1, 1, F11, 'gym'));
  const warm = P.linesFor('finisher', 'warmup', where(1, 1, F11, 'gym'));
  const easyGym = P.linesFor('finisher', 'easier', where(1, 1, F11, 'gym'));
  // (Review 12/11/2026: the line at the end of an open finisher on a day that can still be filled in.)
  const anotherDay = 'Doing it on another day? Come back to this day and tap Yes.';
  check('…opened (Hide): the gym/home switch, Day 1’s line, the format, the warm-up line, the moves (Rest lighter), How, Easier and its lines, the demo videos (YouTube, new tab), the "Doing it on another day?" line, in that order',
    fin2.expanded === 'true' && /^Hide/.test(fin2.button) && fin2.place === 'At the gym' && top1.join('|') === 'Do your tester first. This finisher can wait a day or two and still count.' && fin2.notes.join('|') === top1.join('|') &&
    fin2.format === F11.format && fin2.moves.join('|') === F11.gym.join('|') && fin2.rest.join('|') === F11.gym.filter((m) => /^Rest\b/.test(m)).join('|') && fin2.rest.length > 0 &&
    fin2.lines.join('|') === 'How: ' + F11.how + '|Easier: ' + F11.easier && fin2.small.join('|') === warm.concat(easyGym, [anotherDay]).join('|') &&
    fin2.videos.map((v) => v[0]).join('|') === F11.videos.filter((k) => P.V[k]).map((k) => P.V[k][0]).join('|') && fin2.videos.length > 0 && fin2.videos.every((v) => /^https:\/\/www\.youtube\.com\/watch\?v=/.test(v[1]) && v[2] === '_blank') &&
    fin2.order.join(',') === ['seg', 'wo-note', 'wo-format'].concat(warm.map(() => 'wo-small'), ['wo-moves', 'wo-line', 'wo-line'], easyGym.map(() => 'wo-small'), ['wo-videos', 'wo-small']).join(','), JSON.stringify(fin2));
  await p40.click('[data-act="wo-place"][data-val="home"]');
  const fin3 = await rowOf(p40, 'finisher');
  const easyHome = P.linesFor('finisher', 'easier', where(1, 1, F11, 'home'));
  const placeKept = await p40.evaluate(() => localStorage.getItem('res27.place'));
  check('…"At home" swaps in the home moves and the home lines, and the phone remembers it',
    fin3.place === 'At home' && fin3.moves.join('|') === F11.home.join('|') && fin3.small.join('|') === warm.concat(easyHome, [anotherDay]).join('|') && easyHome.join() !== easyGym.join() && placeKept === '"home"', JSON.stringify([fin3, placeKept]));
  await p40.click('[data-act="answer"][data-key="finisher"][data-val="1"]');
  await saved(p40);
  const fin4 = await rowOf(p40, 'finisher');
  check('…a Yes keeps it open, done and saved', fin4.open && fin4.done && fin4.place === 'At home', JSON.stringify(fin4));
  // Their list changed on another phone (no more "No alcohol"): a Yes for it here isn't kept, and the page says so.
  await changeSetup(patToken, { own: ['8,000+ steps', 'Read 10 pages'], other: ['8,000+ steps', 'Read 10 pages'] });
  await p40.click('[data-act="answer"][data-key="other3"][data-val="1"]');
  await p40.waitForFunction(() => /Your list changed/.test((document.querySelector('#checklistCard .save-state') || {}).textContent || ''), null, { timeout: 8000 });
  const changedSays = (await p40.textContent('#checklistCard .save-state')).trim();
  await p40.waitForFunction(() => !document.querySelector('[data-act="answer"][data-key="other3"]'), null, { timeout: 8000 });
  const fin5 = await rowOf(p40, 'finisher');
  const changedLook = [await sideways(p40), await tooSmall(p40)];
  await p40.screenshot({ path: path.join(OUT, 'picks-08-day1-list-changed.png'), fullPage: true });
  check('a Yes to a habit turned off on another phone: "Your list changed, so one answer wasn’t kept." in place of Saved, the list redrawn without it, the finisher still done and open',
    changedSays === 'Your list changed, so one answer wasn’t kept.' && fin5.done && fin5.open && changedLook[0] <= 0 && changedLook[1].length === 0, JSON.stringify([changedSays, fin5.done, fin5.open, changedLook]));
  const back3 = await changeSetup(patToken, { own: ['8,000+ steps', 'Read 10 pages', 'No alcohol'], other: ['8,000+ steps', 'Read 10 pages', 'No alcohol'] });
  check('…and "No alcohol" back again is habit 3 again (matched by its words)', back3.me.person.setup.own.map((h) => h.n + ':' + h.text).join('|') === '1:8,000+ steps|2:Read 10 pages|3:No alcohol', JSON.stringify(back3.me.person.setup.own));
  // (Review 12/11/2026) A 375px phone: a finisher or mobility row names its workout, so its Yes and No go under the name;
  // every other row keeps them at the right. A No is as wide before it's tapped as after (✕ and all), so tapping it
  // doesn't move the row. Oona has both on Mondays.
  const c49 = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p49 = watch(await c49.newPage());
  await p49.goto(asUrl('oona.okc@example.com', '#/today'));
  await dayOn(p49, '2027-01-11');
  await loaded(p49, 'finisher');
  await loaded(p49, 'mobility');
  const ynAt = (key, p) => (p || p49).evaluate((key) => {
    const li = document.querySelector('#checklistCard [data-act="answer"][data-key="' + key + '"]').closest('.ci');
    const box = (e) => e.getBoundingClientRect();
    const text = box(li.querySelector('.ci-label').parentElement), yn = box(li.querySelector('.yn')), row = box(li), pad = parseFloat(getComputedStyle(li).paddingRight);
    return {
      under: yn.top >= text.bottom - 1 && Math.abs(yn.left - text.left) <= 1,
      right: Math.abs(row.right - pad - yn.right) <= 1 && yn.left >= text.right && yn.top < text.bottom,
      no: Math.round(box(li.querySelector('.yn-btn.no')).width * 10) / 10, label: Math.round(box(li.querySelector('.ci-label')).width * 10) / 10,
    };
  }, key);
  const at375 = {};
  for (const k of ['finisher', 'mobility', 'workout', 'sleep', 'other1']) at375[k] = await ynAt(k);
  await p49.screenshot({ path: path.join(OUT, 'picks-14-yes-no-375.png'), fullPage: true });
  await p49.click('[data-act="answer"][data-key="workout"][data-val="0"]');
  await saved(p49);
  const workoutNo = await ynAt('workout');
  await p49.click('[data-act="answer"][data-key="workout"][data-val="0"]'); // (taken back again)
  await saved(p49);
  check('375px phone: the finisher’s and the mobility’s Yes and No sit under the name, the other rows’ at the right; a No keeps its width when tapped (within a pixel), so its row doesn’t move',
    at375.finisher.under && at375.mobility.under && !at375.finisher.right && !at375.mobility.right && ['workout', 'sleep', 'other1'].every((k) => at375[k].right && !at375[k].under) &&
    Math.abs(workoutNo.no - at375.workout.no) < 1 && Math.abs(workoutNo.label - at375.workout.label) < 1, JSON.stringify([at375, workoutNo]));
  await c49.close();
  // (Re-review 12/11/2026) The phone checklist goes up to 440 wide, so the iPhone Plus and Pro Max (428, 430, 440) get it too.
  for (const [w, h] of [[430, 932], [440, 956]]) {
    const cw = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const pw = watch(await cw.newPage());
    await pw.goto(asUrl('oona.okc@example.com', '#/today'));
    await dayOn(pw, '2027-01-11');
    await loaded(pw, 'finisher');
    await loaded(pw, 'mobility');
    const seen = { width: await pw.evaluate(() => window.innerWidth) };
    for (const k of ['finisher', 'mobility', 'workout', 'other1']) seen[k] = await ynAt(k, pw);
    await pw.screenshot({ path: path.join(OUT, 'picks-15-yes-no-' + w + '.png'), fullPage: true });
    check(w + 'px phone (an iPhone Plus or Pro Max): the finisher’s and the mobility’s Yes and No sit under the name, the other rows’ at the right',
      seen.width === w && seen.finisher.under && seen.mobility.under && !seen.finisher.right && !seen.mobility.right && ['workout', 'other1'].every((k) => seen[k].right && !seen[k].under), JSON.stringify(seen));
    await cw.close();
  }
  // Wider than a phone, a No has room for its ✕ (a chosen Yes shows no ✓ there: its row's icon is one, fifth review): a tap
  // changes neither's width, and every row's Yes lines up whatever was answered (a chosen one used to be wider, so its row's
  // buttons moved over).
  /** Each row's answer (Y, N or -), its Yes and No widths, and where the Yes starts. */
  const ynSizes = (p) => p.evaluate(() => Array.from(document.querySelectorAll('#checklistCard .ci .yn')).map((yn) => {
    const yes = yn.querySelector('.yn-btn.yes'), no = yn.querySelector('.yn-btn.no'), y = yes.getBoundingClientRect(), n = no.getBoundingClientRect();
    return { key: yes.dataset.key, on: yes.classList.contains('is-on') ? 'Y' : no.classList.contains('is-on') ? 'N' : '-', yes: Math.round(y.width * 10) / 10, no: Math.round(n.width * 10) / 10, x: Math.round(y.left * 10) / 10 };
  }));
  const MIXED = [['video', 1], ['sleep', 0], ['finisher', 1], ['mobility', 0], ['other1', 1]];
  for (const [name, opts] of [['a laptop (1366)', { viewport: { width: 1366, height: 900 } }], ['a tablet (768)', { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    const cw = await browser.newContext(opts);
    const pw = watch(await cw.newPage());
    await pw.goto(asUrl('oona.okc@example.com', '#/today'));
    await dayOn(pw, '2027-01-11');
    await loaded(pw, 'finisher');
    await loaded(pw, 'mobility');
    const workoutYn = async () => (await ynSizes(pw)).find((r) => r.key === 'workout');
    const sizes = [await workoutYn()];
    await pw.click('[data-act="answer"][data-key="workout"][data-val="1"]');
    sizes.push(await workoutYn());
    await pw.click('[data-act="answer"][data-key="workout"][data-val="0"]');
    sizes.push(await workoutYn());
    for (const [k, v] of MIXED) await pw.click(`[data-act="answer"][data-key="${k}"][data-val="${v}"]`);
    await saved(pw);
    const rows = await ynSizes(pw);
    await pw.screenshot({ path: path.join(OUT, 'picks-16-yes-no-' + opts.viewport.width + '.png'), fullPage: true });
    for (const [k, v] of [['workout', 0]].concat(MIXED)) await pw.click(`[data-act="answer"][data-key="${k}"][data-val="${v}"]`); // (taken back again)
    await saved(pw);
    const xs = rows.map((r) => r.x);
    check(name + ': a checklist row’s Yes and No keep their width (within a pixel) through a Yes and then a No, and with some rows on Yes and some on No every row’s Yes lines up',
      sizes.map((s) => s.on).join('') === '-YN' && sizes.every((s) => Math.abs(s.yes - sizes[0].yes) <= 1 && Math.abs(s.no - sizes[0].no) <= 1) &&
      rows.length >= 6 && rows.filter((r) => r.on === 'Y').length >= 2 && rows.filter((r) => r.on === 'N').length >= 2 && Math.max.apply(null, xs) - Math.min.apply(null, xs) <= 1, JSON.stringify([sizes, rows]));
    await cw.close();
  }
  // (Third, fourth and fifth review 12/11/2026) …and on Day 1's checklist a chosen Yes shows no ✓ at any width: its row's
  // icon turns into one (wider than a phone it showed one inside the button too, 12/11 fourth review). A row's Yes and No
  // keep their width through a Yes and then a No on a laptop, a tablet and a phone, a No with room for its ✕.
  for (const [name, opts] of WIDTHS) {
    const cw = await browser.newContext(opts);
    const pw = watch(await cw.newPage());
    await pw.goto(asUrl('oona.okc@example.com', '#/today'));
    await dayOn(pw, '2027-01-11');
    await loaded(pw, 'finisher');
    /** The workout row: its answer, its Yes and No widths, the Yes's ✓ (how it's displayed; '' when there is none), and whether the row's icon is that ✓. */
    const workoutOn = () => pw.evaluate(() => {
      const yes = document.querySelector('#checklistCard [data-act="answer"][data-key="workout"][data-val="1"]'), no = yes.parentElement.querySelector('[data-val="0"]'), tick = yes.querySelector('.ico-sm');
      const y = yes.getBoundingClientRect();
      return { on: yes.classList.contains('is-on') ? 'Y' : no.classList.contains('is-on') ? 'N' : '-', yes: Math.round(y.width * 10) / 10, no: Math.round(no.getBoundingClientRect().width * 10) / 10, tick: tick ? getComputedStyle(tick).display : '',
        rowTick: !!tick && yes.closest('.ci').querySelector('.ci-icon svg').innerHTML === tick.innerHTML };
    });
    const seen = [await workoutOn()];
    await pw.click('[data-act="answer"][data-key="workout"][data-val="1"]');
    seen.push(await workoutOn());
    await pw.click('[data-act="answer"][data-key="workout"][data-val="0"]');
    seen.push(await workoutOn());
    await saved(pw);
    await pw.click('[data-act="answer"][data-key="workout"][data-val="0"]'); // (taken back again)
    await saved(pw);
    const wide = opts.viewport.width > 440;
    check(name + ', Day 1: a chosen Yes on the checklist shows no ✓ (its row’s icon is one), and the row’s Yes and No keep their width (within a pixel) through a Yes and then a No',
      seen.map((s) => s.on).join('') === '-YN' && seen[1].tick === 'none' && seen[1].rowTick && seen.every((s) => Math.abs(s.yes - seen[0].yes) <= 1 && Math.abs(s.no - seen[0].no) <= 1), JSON.stringify(seen));
    // (Fifth review 12/11/2026, numbers from the sixth and seventh) …and how wide they are, through those taps: a No is 60px
    // wider than a phone (a chosen one, with its ✕, is about 60 at its widest) and 50px on one, its ✕ a little smaller there
    // (seventh); Yes is 58px wider than a phone and 50px on one. (Fifth review: No 66, 62 on a phone; sixth: 60 on a phone.)
    const want = wide ? { yes: 58, no: 60 } : { yes: 50, no: 50 };
    check(name + ', Day 1: a checklist row’s Yes is ' + want.yes + 'px and its No ' + want.no + 'px (within a pixel), through the taps',
      seen.every((s) => Math.abs(s.yes - want.yes) <= 1 && Math.abs(s.no - want.no) <= 1), JSON.stringify(seen.map((s) => [s.yes, s.no])));
    await cw.close();
  }

  // (Seventh review 12/11/2026) Phones (375 and 360): every No on the checklist is 50px before it's tapped, chosen (its ✕ a
  // little smaller, about 11px) and after a Yes, and a chosen one still shows its ✕, with "No" after it. So a row answered No
  // keeps the room its words had on 1.8.0: a plain row's label column there was 147px at 375 and 132 at 360 (measured
  // 12/11/2026 on 3c2b5c0; 137.4 and 122.4 once answered No, its No 59.6px with the ✕; with the sixth review's 60px No,
  // 137 and 122 on every row).
  const LABEL_180 = { 375: 147, 360: 132 };
  for (const w of [375, 360]) {
    const cw = await browser.newContext({ viewport: { width: w, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const pw = watch(await cw.newPage());
    await pw.goto(asUrl('oona.okc@example.com', '#/today'));
    await dayOn(pw, '2027-01-11');
    await loaded(pw, 'finisher');
    await loaded(pw, 'mobility');
    /**
     * Each row's No: its key, chosen or not, its width, its ✕ (width/height, '' when there's none: no content, not shown
     * or no mask), where "No" starts in it, and the row's label column (null on a finisher or mobility: its Yes and No
     * are under the name).
     */
    const noLook = () => pw.evaluate(() => Array.from(document.querySelectorAll('#checklistCard .ci')).filter((li) => li.querySelector('.yn-btn.no')).map((li) => {
      const no = li.querySelector('.yn-btn.no'), b = no.getBoundingClientRect(), x = getComputedStyle(no, '::before');
      const text = Array.from(no.childNodes).find((n) => n.nodeType === 3 && n.textContent.trim());
      const range = document.createRange();
      if (text) range.selectNodeContents(text);
      const masked = (x.maskImage && x.maskImage !== 'none') || (x.webkitMaskImage && x.webkitMaskImage !== 'none');
      return {
        key: no.dataset.key, on: no.classList.contains('is-on'), w: Math.round(b.width * 10) / 10,
        x: x.content !== 'none' && x.display !== 'none' && masked ? parseFloat(x.width) + '/' + parseFloat(x.height) : '',
        textAt: text ? Math.round((range.getBoundingClientRect().left - b.left) * 10) / 10 : null,
        label: li.classList.contains('ci-wo') ? null : Math.round(li.querySelector('.ci-label').getBoundingClientRect().width * 10) / 10,
      };
    }));
    const keys = (await noLook()).map((r) => r.key);
    const seen = { start: await noLook() };
    for (const k of keys) await pw.click('#checklistCard [data-act="answer"][data-key="' + k + '"][data-val="0"]');
    seen.no = await noLook();
    for (const k of keys) await pw.click('#checklistCard [data-act="answer"][data-key="' + k + '"][data-val="1"]');
    seen.yes = await noLook();
    for (const k of keys) await pw.click('#checklistCard [data-act="answer"][data-key="' + k + '"][data-val="1"]'); // (taken back again)
    await saved(pw);
    const all = seen.start.concat(seen.no, seen.yes);
    const name = 'a ' + w + 'px phone, Day 1';
    check(name + ': every checklist No is 50px (within a pixel) before it’s tapped, chosen and after a Yes; a chosen No still shows its ✕ (at least 10px), with "No" after it',
      keys.length >= 6 && keys.includes('finisher') && keys.includes('mobility') && seen.no.every((r) => r.on) && seen.start.concat(seen.yes).every((r) => !r.on) && all.every((r) => Math.abs(r.w - 50) <= 1) &&
      seen.no.every((r) => /^(\d+(\.\d+)?)\/\1$/.test(r.x) && parseFloat(r.x) >= 10 && r.textAt >= parseFloat(r.x) + 2), JSON.stringify(seen));
    check(name + ': a row answered No keeps the label column a plain row had on 1.8.0 (' + LABEL_180[w] + 'px, within a pixel), as unanswered and after a Yes',
      all.filter((r) => r.label !== null).length >= 12 && all.every((r) => r.label === null || r.label >= LABEL_180[w] - 1), JSON.stringify(all.filter((r) => r.label !== null).map((r) => [r.key, r.on, r.label])));
    await cw.close();
  }

  // (6) Day 2 (Tue Jan 12): mobility, two areas in one row.
  await at('2027-01-12T18:00:00-07:00');
  await p40.reload();
  await dayOn(p40, '2027-01-12');
  await loaded(p40, 'mobility');
  const M2 = ['hips', 'shoulders'].map((a) => P.mobilityFor(a, 1, 0, 3));
  const mob1 = await rowOf(p40, 'mobility');
  const noFin2 = await rowOf(p40, 'finisher');
  await p40.click('[data-act="wo-open"][data-key="mobility"]');
  const mob2 = await rowOf(p40, 'mobility');
  const drillLines = M2.reduce((n, m) => n + m.drills.reduce((k, d) => k + 1 + (d.home ? 1 : 0) + (d.caution ? 1 : 0), 0), 0);
  check('Day 2: "Mobility: Hips and quads + Shoulders and upper back" with the minutes of both; opened, the week’s note and the pain line once at the top, then each area with its session and drills (how, at home, caution)',
    mob1.label === 'Mobility: Hips and quads\u00a0+ Shoulders and upper back' && mob1.sub === (M2[0].min + M2[1].min) + ' min' && mob1.button === 'See the sessions' && noFin2 === null &&
    mob2.notes.join('|') === P.focus[1] && mob2.small.join('|') === P.painLine && mob2.areas.join('|') === 'Hips and quads|Shoulders and upper back' &&
    mob2.sessions.join('|') === M2.map((m) => m.name + ' · ' + m.min + ' min').join('|') && mob2.drills.join('|') === M2.map((m) => m.drills.map((d) => d.name).join('|')).join('|') && mob2.lines.length === drillLines &&
    mob2.order.join(',') === 'wo-note,wo-small,wo-area,wo-area,btn', JSON.stringify(mob2).slice(0, 700));
  // (12/13/2026) Mobility has A weeks (1, 3, 5) and B weeks (2, 4, 6), each with its own moves: week 1 is from the A lists.
  check('Day 2 (week 1): each area’s session is one of its A-week sessions', mob2.sessions.length === 2 && ['hips', 'shoulders'].every((a, i) => P.mobility[a].A.some((m) => mob2.sessions[i] === m.name + ' · ' + m.min + ' min')), JSON.stringify(mob2.sessions));
  // (Kevin, 12/13/2026) Each move says its step: soft tissue first, then the stretches, then the load. No move says who should skip it.
  const STEP = { soft: '1 · Soft tissue', stretch: '2 · Stretch', load: '3 · Load' };
  check('Day 2: every move shows its step, in order (1 · Soft tissue, 2 · Stretch, 3 · Load), and none says to skip it',
    mob2.parts.length === mob2.drills.length && mob2.parts.join('|') === M2.map((m) => m.drills.map((d) => STEP[d.part]).join('|')).join('|') && !mob2.lines.some((l) => /\bskip\b/i.test(l)), JSON.stringify([mob2.parts, mob2.lines.filter((l) => /skip/i.test(l))]));
  await p40.screenshot({ path: path.join(OUT, 'picks-09-day2-mobility.png'), fullPage: true });
  await p40.click('[data-act="answer"][data-key="video"][data-val="1"]');
  await wait(300);
  const mob3 = await rowOf(p40, 'mobility');
  await p40.goto(BASE + '/#/profile');
  await p40.waitForSelector('a[href="#/edit/shirt"]');
  await p40.goto(BASE + '/#/today');
  await dayOn(p40, '2027-01-12');
  const mob4 = await rowOf(p40, 'mobility');
  await p40.click('[data-act="wo-open"][data-key="mobility"][data-val="end"]');
  await wait(400);
  const mob5 = await rowOf(p40, 'mobility');
  const mobFocus = await p40.evaluate(() => { const el = document.activeElement, r = el.getBoundingClientRect(); return { act: el.dataset.act, key: el.dataset.key, end: el.dataset.val || '', seen: r.top >= 0 && r.bottom <= window.innerHeight }; });
  check('…it stays open through a Yes on another row and a trip to the Profile and back; the Hide at its end closes it and brings the row’s button back on screen, with focus',
    mob3.open && mob4.open && !mob5.open && mob5.expanded === 'false' && mobFocus.act === 'wo-open' && mobFocus.key === 'mobility' && mobFocus.end === '' && mobFocus.seen, JSON.stringify([mob3.open, mob4.open, mob5.open, mobFocus]));
  await p40.click('[data-act="wo-open"][data-key="mobility"]');
  await p40.reload();
  await dayOn(p40, '2027-01-12');
  await loaded(p40, 'mobility');
  const mob6 = await rowOf(p40, 'mobility');
  await p40.goto(BASE + '/#/day/2027-01-11');
  await dayOn(p40, '2027-01-11');
  await loaded(p40, 'finisher');
  await p40.click('[data-act="wo-open"][data-key="finisher"]');
  const fin6 = await rowOf(p40, 'finisher');
  check('a new visit starts with the rows closed; yesterday’s page (still open) shows its finisher the same way, done, "At home" as picked the day before',
    !mob6.open && fin6.label === 'Finisher: ' + F11.name && fin6.done && fin6.place === 'At home' && fin6.moves.join('|') === F11.home.join('|') && fin6.small.includes(anotherDay), JSON.stringify([mob6.open, fin6]));

  // (7) The workouts file doesn't load: the rows keep their Yes and No, and say how to try again.
  const c44 = await phone();
  const p44 = await c44.newPage();
  p44.on('pageerror', (e) => errors.push(e.message)); // (a file that doesn't load is a console error, on purpose here)
  const noFile = (r) => r.abort();
  await p44.route('**/assets/programs.js*', noFile);
  await p44.goto(asUrl('pat.picks@example.com', '#/today'));
  await dayOn(p44, '2027-01-12');
  await p44.waitForSelector('[data-act="wo-load"]:not([aria-disabled])', { timeout: 20000 });
  const bad1 = await rowOf(p44, 'mobility');
  await p44.click('[data-act="answer"][data-key="mobility"][data-val="1"]');
  await saved(p44);
  const bad2 = await rowOf(p44, 'mobility');
  await p44.unroute('**/assets/programs.js*', noFile);
  await p44.click('[data-act="wo-load"][data-key="mobility"]');
  await loaded(p44, 'mobility');
  const bad3 = await rowOf(p44, 'mobility');
  // (The focus goes on to the button that opens it, not back to the top of the page: review 12/11/2026.)
  const badFocus = await p44.evaluate(() => { const a = document.activeElement; return [a.getAttribute('data-act'), a.getAttribute('data-key'), a.getAttribute('data-val')].join('|'); });
  check('the workouts file doesn’t load: the row still says Mobility with its areas, its Yes saves, and "We couldn’t load the workout. Tap to try again." does, with the focus on the button that opens it',
    bad1.label === 'Mobility: Hips and quads\u00a0+ Shoulders and upper back' && bad1.button === 'We couldn’t load the workout. Tap to try again.' && bad2.done && bad3.button === 'See the sessions' && bad3.sub === mob1.sub && badFocus === 'wo-open|mobility|', JSON.stringify([bad1, bad2.done, bad3.button, badFocus]));
  await c44.close();

  // (8) Day 6 (Sat Jan 16): the bonus task asks for a mobility test, so it shows theirs, one line for each area.
  await at('2027-01-16T18:00:00-07:00');
  const c45 = await tiny('dark');
  const p45 = watch(await c45.newPage());
  await p45.goto(asUrl('pat.picks@example.com', '#/today'));
  await dayOn(p45, '2027-01-16');
  await loaded(p45, 'mobility');
  const tests6 = await p45.evaluate(() => { const li = document.querySelector('[data-act="answer"][data-key="bonus"]').closest('.ci'); return { label: li.querySelector('.ci-label').textContent, tests: Array.from(li.querySelectorAll('.ci-wide .wo-line')).map((l) => l.textContent) }; });
  check('Day 6: the bonus task asks for a mobility test, so it shows their own test, one line for each area',
    /mobility test/.test(tests6.label) && tests6.tests.join('|') === ['hips', 'shoulders'].map((a) => 'Your mobility test (' + P.mobility[a].label + '): ' + P.mobility[a].test).join('|'), JSON.stringify(tests6));
  await p45.click('[data-act="wo-open"][data-key="mobility"]');
  const tinyDay = [await sideways(p45), await tooSmall(p45)];
  await p45.screenshot({ path: path.join(OUT, 'picks-10-day6-320-dark.png'), fullPage: true });
  check('…on a 320px phone (dark), with the session open: no sideways scroll, nothing too small', tinyDay[0] <= 0 && tinyDay[1].length === 0, JSON.stringify(tinyDay));
  await c45.close();

  // (9) Week 5 (Day 29, Mon Feb 8): a finisher of its own with no line at the top (since 12/13 week 6 repeats week 1). Oona at OKC on 360px, light and dark.
  await at('2027-02-08T18:00:00-07:00');
  await p40.goto(BASE + '/#/today');
  await p40.reload();
  await dayOn(p40, '2027-02-08');
  await loaded(p40, 'finisher');
  await p40.click('[data-act="wo-open"][data-key="finisher"]');
  const fin29 = await rowOf(p40, 'finisher');
  // (Kevin, 12/13/2026) The repeat of week 1 moved to week 6, so week 5 has a workout of its own and no line at the top.
  const F51 = P.finisherFor('strength', 5, 0, 2), sameAsWk1 = 'Same workout as week 1. Find what you wrote down and beat it. Missed week 1? Go by feel today.';
  check('week 5: a finisher of its own (not week 1’s again), with no line at the top', fin29.label === 'Finisher: ' + F51.name && F51.name !== F11.name && !F51.repeat && fin29.notes.length === 0, JSON.stringify([fin29.label, fin29.notes]));
  // (Review 12/11/2026) Day 29's action asks to re-film the mobility clip: their own test shows under it (a Monday,
  // not one of Pat's mobility days), as Days 6 and 41 show it under the bonus.
  await p40.waitForSelector('#videoMeta .action-tests', { timeout: 5000 }).catch(() => {});
  const action29 = await p40.evaluate(() => {
    const box = document.querySelector('#videoMeta .action-box'), next = box && box.nextElementSibling;
    return { action: box ? box.textContent : '', next: next ? next.className : '', tests: Array.from(document.querySelectorAll('#videoMeta .action-tests .wo-line')).map((l) => l.textContent), small: next ? Array.from(next.querySelectorAll('.wo-line')).filter((l) => parseFloat(getComputedStyle(l).fontSize) < 13).length : -1 };
  });
  check('Day 29: Today’s action asks to re-film the mobility clip, so their mobility test for each area shows right under it',
    /^Today’s action/.test(action29.action) && /Re-film your skill or mobility clip/.test(action29.action) && action29.next === 'action-tests' && action29.small === 0 &&
    action29.tests.join('|') === ['hips', 'shoulders'].map((a) => 'Your mobility test (' + P.mobility[a].label + '): ' + P.mobility[a].test).join('|'), JSON.stringify(action29));
  const FO = P.finisherFor('lean', 5, 0, 3), MO = P.mobilityFor('hamstrings', 5, 0, 3);
  for (const scheme of ['light', 'dark']) {
    const co = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme });
    const po = watch(await co.newPage());
    await po.goto(asUrl('oona.okc@example.com', '#/today'));
    await dayOn(po, '2027-02-08');
    await loaded(po, 'finisher');
    await po.click('[data-act="wo-open"][data-key="finisher"]');
    // One area: one session, so the button is singular (two areas say "See the sessions").
    const okcMobBtn = await po.evaluate(() => document.querySelector('[data-act="wo-open"][data-key="mobility"]').textContent.trim());
    await po.click('[data-act="wo-open"][data-key="mobility"]');
    const okcFin = await rowOf(po, 'finisher'), okcMob = await rowOf(po, 'mobility');
    const okcLook = [await sideways(po), await tooSmall(po), await po.evaluate(() => document.documentElement.dataset.gym), !!(await rowOf(po, 'other1'))];
    await po.screenshot({ path: path.join(OUT, 'picks-11-okc-week5-360-' + scheme + '.png'), fullPage: true });
    check('OKC on 360px (' + scheme + '), week 5: week 5’s lean finisher with no line at the top, hamstrings, and a long habit of her own, all fitting with nothing too small',
      okcFin.label === 'Finisher: ' + FO.name && !FO.repeat && okcFin.notes.length === 0 && okcMob.label === 'Mobility: Hamstrings' && okcMob.sub === MO.min + ' min' && okcMobBtn === 'See the session' && okcMob.areas.join() === 'Hamstrings' &&
      okcMob.sessions.join() === MO.name + ' · ' + MO.min + ' min' && P.mobility.hamstrings.A.some((m) => m.name === MO.name) &&
      okcLook[0] <= 0 && okcLook[1].length === 0 && okcLook[2] === 'okc' && okcLook[3], JSON.stringify([okcFin.label, okcFin.notes, okcMob.label, okcMob.sub, okcMobBtn, okcLook]));
    await co.close();
  }

  // (10) Day 39 (Thu Feb 18, week 6), on a laptop in dark mode: week 1's finisher again with its line, B-week mobility, and a locked day's workout read-only.
  await at('2027-02-18T18:00:00-07:00');
  const c47 = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: 'dark' });
  const p47 = watch(await c47.newPage());
  await p47.goto(asUrl('pat.picks@example.com', '#/today'));
  await dayOn(p47, '2027-02-18');
  await loaded(p47, 'finisher');
  await p47.click('[data-act="wo-open"][data-key="finisher"]');
  await p47.click('[data-act="wo-open"][data-key="mobility"]');
  const F62 = P.finisherFor('strength', 6, 1, 2);
  const fin39 = await rowOf(p47, 'finisher');
  // (12/13/2026) Week 6 is a B week: Pat's hips and shoulders sessions are B-week ones, none from the A weeks.
  const mob39 = await rowOf(p47, 'mobility');
  const inList = (a, L, s) => P.mobility[a][L].some((m) => s === m.name + ' · ' + m.min + ' min');
  check('Day 39 (week 6): the mobility sessions are B-week ones for both areas', !!mob39 && mob39.areas.join('|') === 'Hips and quads|Shoulders and upper back' && mob39.sessions.length === 2 &&
    inList('hips', 'B', mob39.sessions[0]) && inList('shoulders', 'B', mob39.sessions[1]) && !inList('hips', 'A', mob39.sessions[0]) && !inList('shoulders', 'A', mob39.sessions[1]), JSON.stringify(mob39 && [mob39.areas, mob39.sessions]));
  const lap = await p47.evaluate(() => {
    const li = document.querySelector('[data-act="answer"][data-key="finisher"]').closest('.ci');
    const label = li.querySelector('.ci-label').getBoundingClientRect(), wide = li.querySelector('.ci-wide').getBoundingClientRect(), yn = li.querySelector('.yn').getBoundingClientRect();
    return { lined: Math.abs(wide.left - label.left) <= 1, under: wide.top >= yn.bottom - 1, width: Math.round(wide.width), sideways: document.documentElement.scrollWidth - window.innerWidth, dark: matchMedia('(prefers-color-scheme: dark)').matches };
  });
  await p47.screenshot({ path: path.join(OUT, 'picks-12-day39-laptop-dark.png'), fullPage: true });
  check('Day 39 (week 6) on a laptop, dark: the finisher is week 1’s again, "Same workout as week 1…" at the top and no "Write down" under How; the opened workouts sit under the row’s name at full width, nothing sideways',
    fin39.label === 'Finisher: ' + F62.name && F62.repeat && F62.name === P.finisherFor('strength', 1, 1, 2).name && fin39.notes.join('|') === sameAsWk1 &&
    fin39.lines.some((l) => l === 'How: ' + F62.how) && !fin39.lines.some((l) => /Write down/.test(l)) && lap.lined && lap.under && lap.width >= 400 && lap.sideways <= 0 && lap.dark, JSON.stringify([fin39.label, fin39.notes, lap]));
  // (Review 12/11/2026) A locked day doesn't guess which workout it had: worked out from the setup as it is now, it
  // could be another one (after a change of goal, areas or days a week). It's the plain row with its answer.
  const plainRow = async (date, key) => {
    await p47.goto(BASE + '/#/day/' + date);
    await dayOn(p47, date);
    await p47.waitForSelector('#checklistCard [data-act="answer"][data-key="' + key + '"]');
    await wait(300);
    const r = await rowOf(p47, key);
    return Object.assign(r, await p47.evaluate((key) => {
      const li = document.querySelector('#checklistCard [data-act="answer"][data-key="' + key + '"]').closest('.ci');
      return { wo: li.classList.contains('ci-wo'), disabled: Array.from(li.querySelectorAll('[data-act="answer"]')).map((b) => b.disabled), programs: !!window.RES27_PROGRAMS };
    }, key));
  };
  const lockedFin = await plainRow('2027-01-11', 'finisher');
  const lockedMob = await plainRow('2027-01-12', 'mobility');
  await p47.screenshot({ path: path.join(OUT, 'picks-13-locked-day-laptop-dark.png'), fullPage: true });
  check('a locked day (seen on Day 39) shows the plain "Finisher" (Day 1) and "Mobility" (Day 2) rows with their Yes, read-only, and no workout to open (with the workouts file loaded: no guess)',
    lockedFin.label === 'Finisher' && lockedMob.label === 'Mobility' && [lockedFin, lockedMob].every((r) => r.done && r.sub === '' && r.button === '' && !r.open && !r.wo && r.disabled.length === 2 && r.disabled.every(Boolean) && r.programs),
    JSON.stringify([lockedFin, lockedMob]));
  await c47.close();
  await c40.close();

  // (11) A copy saved on a phone by the app before this (OLD_COPY): its lists open with no server as they were (the
  // weekly finisher, the mobility words), and the server's fresh copy then brings the days, the workout and the card.
  await at('2027-01-20T19:00:00-07:00');
  const looker = await api({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Saved', last: 'Looker', email: 'saved.look@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M',
    setup: { goal: 'fatloss', track: { nutrition: true, workout: true, sleep: true, finishers: true, mobility: true, other: true }, plan: 'recommended', sleepHours: 7, finishersPerWeek: 2, mobility: 'Hips and ankles', other: ['No alcohol'], coaches: [] } });
  const fresh = (await api({ action: 'me', token: looker.token })).me;
  const oldConfig = Object.assign({}, fresh.config);
  delete oldConfig.mobilityChoices;
  const oldMe = Object.assign({}, OLD_COPY, { person: Object.assign({}, OLD_COPY.person, { id: fresh.person.id }), config: oldConfig, days: fresh.days, preview: null, finishers: [], payUrl: '', serverTime: Date.now() });
  const c46 = await phone();
  const p46 = await c46.newPage();
  p46.on('pageerror', (e) => errors.push(e.message)); // (no server at first: failed requests are console errors, on purpose)
  const offline = (r) => r.abort();
  await p46.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p46.waitForSelector('[data-type="member"]');
  await p46.route('**/api', offline);
  await p46.evaluate(([token, me, config]) => {
    const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('res27.token', JSON.stringify(token));
    localStorage.setItem('res27.me', JSON.stringify({ token, me, loadedDay: today }));
    localStorage.setItem('res27.config', JSON.stringify(config));
  }, [looker.token, oldMe, oldConfig]);
  await p46.goto(BASE + '/?saved=1#/today');
  await dayOn(p46, '2027-01-20');
  await wait(500);
  const listOn = (p) => p.evaluate(() => Array.from(document.querySelectorAll('#checklistCard .ci')).map((li) => li.querySelector('.ci-label').textContent + '|' + ((li.querySelector('.ci-sub') || {}).textContent || '') + (li.querySelector('[data-act="wo-open"], [data-act="wo-load"]') ? '|workout' : '')));
  const oldToday = await listOn(p46);
  await p46.goto(BASE + '/#/day/2027-01-17');
  await dayOn(p46, '2027-01-17');
  const oldSunday = await p46.evaluate(() => ((document.querySelector('#checklistCard .card-head .badge') || {}).textContent || '').trim());
  await p46.goto(BASE + '/#/profile');
  await p46.waitForSelector('a[href="#/edit/shirt"]');
  const oldProfile = (await p46.textContent('#main')).replace(/\s+/g, ' ');
  await p46.unroute('**/api', offline);
  await p46.goto(BASE + '/#/today');
  await p46.reload();
  await p46.waitForSelector('.pick-days', { timeout: 15000 });
  await dayOn(p46, '2027-01-20');
  await loaded(p46, 'finisher');
  const newToday = await listOn(p46);
  const FL = P.finisherFor('lean', 2, 1, 2);
  check('a copy saved by the app before this opens with no server: its weekly finisher and mobility words as they were, its Sunday’s old score (3.3 with the missed finisher), the Profile with the usual days',
    oldToday.includes('Finisher workout|Goal: 2 a week · counts on the days you do one') && oldToday.includes('Mobility|Hips and ankles') && oldToday.includes('No alcohol|') && oldSunday === '3.3 / 10' &&
    /Finishers: Mon, Wed/.test(oldProfile) && /Mobility: Hips and quads \+ Ankles and calves \(Tue, Thu\)/.test(oldProfile), JSON.stringify([oldToday, oldSunday, oldProfile.slice(0, 300)]));
  check('…then the server’s fresh copy: "Pick your days", and Wednesday’s finisher by name with its workout (no mobility on a Wednesday)',
    newToday.includes('Finisher: ' + FL.name + '|' + FL.min + ' min · ' + FL.focus + '|workout') && !newToday.some((x) => /^Mobility/.test(x)) && newToday.includes('No alcohol|'), JSON.stringify(newToday));
  // …and a sign-up left half-done by that app.
  await p46.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/'));
  await p46.waitForSelector('[data-type="member"]');
  await p46.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), OLD_DRAFT);
  await p46.goto(BASE + '/?restored=9#/join/track');
  await p46.waitForSelector('.own-box');
  const oldDraftOwn = await ownOn(p46);
  await p46.click('[data-act="next"]');
  await p46.waitForSelector('#finisherCard');
  const oldDraftPicks = await picksOn(p46);
  check('a sign-up saved by the app before this (3 finishers a week, "Hips and ankles", one habit of its own): Mon, Wed and Fri, hips and ankles on Tue and Thu, its habit kept',
    oldDraftOwn.boxes.join('|') === 'Read 10 pages' && oldDraftPicks.fin === '1,3,5' && oldDraftPicks.areas === 'hips,ankles' && oldDraftPicks.mob === '2,4', JSON.stringify([oldDraftOwn.boxes, oldDraftPicks]));
  await c46.close();

  // (12) Skill work days (app 1.10.0, backend 1.15.0. Kevin, 12/14/2026: "give people a choice between 1-2 days of skills and
  // pick which day they want it to be on"). Two sign-ups from a page before them: Tue and Fri are our guess, and Today asks.
  // Choose my days opens just the skill card; the session opens in the row on its days only.
  await at('2027-01-20T19:00:00-07:00'); // Wed, Day 10
  const skSetup = (track, more) => Object.assign({ goal: 'performance', track: Object.assign({ nutrition: true, workout: true, sleep: true, skill: true }, track), plan: 'recommended', sleepHours: 7, coaches: [] }, more);
  const skSam = await api({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Sam', last: 'Skill', email: 'sam.skill@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: skSetup({}, { skill: 'Double-unders' }) });
  const skKit = await api({ action: 'register', gym: 'ironview', memberType: 'member', first: 'Kit', last: 'Skill', email: 'kit.skill@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: skSetup({ finishers: true }, { skill: 'Pull-ups', finishersPerWeek: 2 }) });
  const skOf = (r) => r.me ? [r.me.person.setup.skillDays.join(), r.me.person.setup.pickSkillDays, r.me.person.setup.pickDays] : r.error;
  check('skill days: two sign-ups from a page before them get Tue and Fri as our guess, on a flag of its own',
    JSON.stringify([skOf(skSam), skOf(skKit)]) === JSON.stringify([['2,5', true, false], ['2,5', true, true]]), JSON.stringify([skOf(skSam), skOf(skKit)]));
  const cSk = await phone();
  const pSk = watch(await cSk.newPage());
  const skCard = (p) => p.evaluate(() => { const c = document.querySelector('.pick-days'); return c ? c.querySelector('p').textContent : null; });
  await pSk.goto(asUrl('kit.skill@example.com', '#/today'));
  await pSk.waitForSelector('.pick-days');
  const kitCard = await skCard(pSk);
  await pSk.click('[data-act="keep-days"]');
  await pSk.waitForFunction(() => !document.querySelector('.pick-days'), null, { timeout: 8000 });
  const kitKept = (await api({ action: 'me', token: skKit.token })).me.person.setup;
  await pSk.goto(asUrl('sam.skill@example.com', '#/today'));
  await pSk.waitForSelector('.pick-days');
  const samCard = await skCard(pSk);
  check('"Pick your days" says which skill and where we put it, alone and with finishers; Keep these makes both theirs',
    samCard === 'Skill work now has its own days, with each session in the app. We put your skill work (Double-unders) on Tue and Fri.' &&
    kitCard === 'Finishers and skill work now have their own days, with the workouts in the app. We put your finishers on Mon and Wed and your skill work (Pull-ups) on Tue and Fri.' &&
    kitKept.pickDays === false && kitKept.pickSkillDays === false && kitKept.skillDays.join() === '2,5' && kitKept.finisherDays.join() === '1,3', JSON.stringify([samCard, kitCard, kitKept.pickDays, kitKept.pickSkillDays]));
  await pSk.click('.pick-days a[href="#/edit/days"]');
  await pSk.waitForSelector('#skillCard');
  const skIdeas = (p) => p.evaluate(() => Array.from(document.querySelectorAll('[data-act="idea"][data-target="skill"]')).map((b) => b.dataset.val + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')));
  const skPage = await pSk.evaluate(() => ({
    lead: document.querySelector('.flow-body .lead').textContent, cards: Array.from(document.querySelectorAll('.detail-card')).map((c) => c.id).join(), health: document.querySelectorAll('.health-line').length,
    skill: document.querySelector('[data-field="skill"]').value, label: document.querySelector('#skillCard .field .label').textContent,
    days: Array.from(document.querySelectorAll('[data-target="skillDays"][aria-pressed="true"]')).map((b) => b.dataset.val).join(), line: document.querySelector('#skillCard .pick-line').textContent,
  }));
  const ideas1 = await skIdeas(pSk), skRow = await dayRow(pSk, '#skillCard');
  check('Choose my days: just the skill card (its box, its ideas with Double-unders on, Tue and Fri on, "Pick 1 or 2 days."), the days in one row, one health line',
    skPage.lead === 'You can change them any time on your Profile.' && skPage.cards === 'skillCard' && skPage.health === 1 && skPage.skill === 'Double-unders' && skPage.label === 'Which skill do you want to work on?' &&
    skPage.days === '2,5' && skPage.line === 'Pick 1 or 2 days.' && ideas1.join('|') === CONTENT.skillIdeas.map((x, i) => x + (i ? '' : '*')).join('|') && ideas1.length === 10 && skRow, JSON.stringify([skPage, ideas1, skRow]));
  await tapPicks(pSk, 'skillDays', [3]);
  const skOver = await pSk.evaluate(() => { const l = document.querySelector('#skillCard .pick-line'); return (l.classList.contains('is-over') ? '!' : '') + l.textContent; });
  await tapPicks(pSk, 'skillDays', [2, 5]);
  await pSk.click('[data-act="save-edit"]');
  await pSk.waitForSelector('#skillCard .error');
  const skNone = await pSk.evaluate(() => document.querySelector('#skillCard .error').textContent.trim());
  await pSk.fill('[data-field="skill"]', 'dubs');
  const ideas2 = await skIdeas(pSk);
  await pSk.fill('[data-field="skill"]', 'double-unders');
  const ideas3 = await skIdeas(pSk);
  await tapPicks(pSk, 'skillDays', [3, 5]);
  await pSk.click('[data-act="save-edit"]');
  await pSk.waitForFunction(() => location.hash === '#/today', null, { timeout: 8000 });
  await dayOn(pSk, '2027-01-20');
  const samNow = (await api({ action: 'me', token: skSam.token })).me.person.setup;
  check('…a third day says "That’s 2 days, the most…", none "Pick 1 or 2 days for your skill work."; an idea lights up as its words are typed; saved, it’s Today with no card',
    skOver === '!That’s 2 days, the most. Tap one off to pick another.' && skNone === 'Pick 1 or 2 days for your skill work.' && !ideas2.some((x) => /\*$/.test(x)) && ideas3[0] === 'Double-unders*' &&
    samNow.skillDays.join() === '3,5' && samNow.pickSkillDays === false && samNow.skill === 'double-unders' && !(await pSk.$('.pick-days')), JSON.stringify([skOver, skNone, ideas2, ideas3[0], samNow.skillDays, samNow.pickSkillDays]));
  // Day 10 (Wed) is one of the days picked: week 2's first, so the same session as week 1's.
  await loaded(pSk, 'skill');
  const K2 = P.skillFor('du', 2, 0, 2), sk1 = await rowOf(pSk, 'skill');
  await pSk.click('[data-act="wo-open"][data-key="skill"]');
  const sk2 = await rowOf(pSk, 'skill');
  const skLines = 1 + K2.drills.reduce((n, d) => n + 1 + (d.home ? 1 : 0) + (d.easier ? 1 : 0) + (d.harder ? 1 : 0), 0);
  check('Day 10 (a skill day): "Skill work: double-unders" with its session and minutes; opened, the two weeks’ note, "Done this session before?" (week 2), the pain line, then the plan, what they’ll need and each drill with its step, lines and videos, and a Hide',
    sk1.label === 'Skill work: double-unders' && sk1.sub === K2.min + ' min · ' + K2.name && sk1.button === 'See the session' && K2.again &&
    sk2.notes.join('|') === P.skillWeeks[0] && sk2.small.join('|') === [P.skillAgain, P.skillPain, anotherDay].join('|') && sk2.areas.join('|') === 'Double-unders' &&
    sk2.sessions.join('|') === K2.name + ' · ' + K2.min + ' min' && sk2.drills.join('|') === K2.drills.map((d) => d.name).join('|') && sk2.parts.join('|') === '1 · Prep|2 · Build|3 · Practice' &&
    sk2.lines[0] === 'You’ll need: ' + P.skills.du.needs && sk2.lines.length === skLines && !sk2.lines.some((l) => /\bskip\b/i.test(l)) &&
    sk2.videos.length === K2.drills.reduce((n, d) => n + d.videos.length, 0) && sk2.videos.every((v) => /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(v[1]) && v[2] === '_blank') &&
    sk2.order.join(',') === 'wo-note,wo-small,wo-small,wo-area,wo-small,btn', JSON.stringify(sk2).slice(0, 900));
  await pSk.screenshot({ path: path.join(OUT, 'skill-01-day10-session.png'), fullPage: true });
  const tinySk = [await sideways(pSk), await tooSmall(pSk)];
  await pSk.click('[data-act="wo-open"][data-key="skill"][data-val="end"]');
  await wait(300);
  const sk3 = await rowOf(pSk, 'skill');
  check('…nothing too small or sideways, and its Hide closes it', tinySk[0] <= 0 && tinySk[1].length === 0 && !sk3.open, JSON.stringify([tinySk, sk3.open]));
  // The change counts from today: Monday has no skill work either way, and Tuesday (blank) keeps the days it had.
  await pSk.goto(BASE + '/#/day/2027-01-18');
  await dayOn(pSk, '2027-01-18');
  const skMon = await rowOf(pSk, 'skill');
  await pSk.goto(BASE + '/#/day/2027-01-19');
  await dayOn(pSk, '2027-01-19');
  await loaded(pSk, 'skill');
  const skTue = await rowOf(pSk, 'skill');
  check('a day that isn’t one of its days has no skill work; a blank day before the change keeps its list (Tue, with the words it had)',
    skMon === null && skTue && skTue.label === 'Skill work: Double-unders' && skTue.sub === P.skillFor('du', 2, 0, 2).min + ' min · ' + K2.name, JSON.stringify([skMon, skTue && [skTue.label, skTue.sub]]));
  await pSk.goto(BASE + '/#/profile');
  await pSk.waitForSelector('a[href="#/edit/shirt"]');
  const skRows = await profileRows(pSk);
  await pSk.goto(BASE + '/#/edit/days?from=profile');
  await pSk.waitForSelector('#skillCard');
  const skLead = await pSk.evaluate(() => document.querySelector('.flow-body .lead').textContent);
  check('Profile: "Skill work days" says the skill and its days and opens the days page, which says skill work shows on the days picked',
    JSON.stringify(skRows['Skill work days']) === JSON.stringify(['Skill: double-unders (Wed, Fri)', '#/edit/days?from=profile']) && skLead === 'Your skill work shows on your checklist on the days you pick.', JSON.stringify([skRows, skLead]));
  await pSk.click('[data-act="cancel-edit"]');
  // Day 6 (Sat): the bonus asks for the starting clip of their skill or mobility test, so it shows the skill's test.
  await at('2027-01-16T18:00:00-07:00');
  await pSk.goto(BASE + '/#/today');
  await pSk.reload();
  await dayOn(pSk, '2027-01-16');
  await pSk.waitForSelector('#checklistCard .ci.is-bonus .ci-wide .wo-line', { timeout: 15000 });
  const skTest = await pSk.evaluate(() => Array.from(document.querySelectorAll('#checklistCard .ci.is-bonus .ci-wide .wo-line')).map((l) => l.textContent));
  check('Day 6: the bonus task asks for a skill or mobility clip, so it shows their skill test', skTest.join('|') === 'Your skill test (double-unders): ' + P.skills.du.test, JSON.stringify(skTest));
  // Week 3 (Day 17, Wed): the next session, new this week, so no "Done this session before?" line.
  await at('2027-01-27T18:00:00-07:00');
  await pSk.reload();
  await dayOn(pSk, '2027-01-27');
  await loaded(pSk, 'skill');
  await pSk.click('[data-act="wo-open"][data-key="skill"]');
  const K3 = P.skillFor('du', 3, 0, 2), sk4 = await rowOf(pSk, 'skill');
  check('week 3: the next session ("' + K3.name + '"), its two weeks’ note, and no "Done this session before?" line: it’s new this week',
    K3.name !== K2.name && sk4.sub === K3.min + ' min · ' + K3.name && sk4.notes.join('|') === P.skillWeeks[1] && sk4.small.join('|') === [P.skillPain, anotherDay].join('|'), JSON.stringify(sk4).slice(0, 400));
  // Before Day 1: the list says the skill and its days, "2 days a week".
  await at('2027-01-05T10:00:00-07:00');
  await pSk.reload();
  await pSk.waitForSelector('#previewHead');
  const skBefore = await pSk.evaluate(() => Array.from(document.querySelectorAll('.ci')).filter((li) => (li.querySelector('.ci-label') || {}).textContent === 'Skill work').map((li) => li.querySelector('.ci-sub').textContent + '|' + li.querySelector('.badge').textContent));
  check('before Day 1: "Skill work", "double-unders · Wed, Fri", 2 days a week', skBefore.join() === 'double-unders · Wed, Fri|2 days a week', JSON.stringify(skBefore));
  await cSk.close();
  await at('2027-01-20T19:00:00-07:00');

  // (Sixth review 12/11/2026) Midnight. Each copy says which day it was asked for (the today its request carried), and a
  // page holding a copy asked for before the phone's midnight is "Updating to today…" until today's is in. Phones on the
  // gym's time (Denver), the server's clock moved with theirs.
  /** Today as shown: the list's date, the day pill, the lock line, every Yes and No off (or all on), the Pick your days card and the week strip. */
  const todayLook = (p) => p.evaluate(() => {
    const card = document.getElementById('checklistCard'), btns = Array.from(document.querySelectorAll('#checklistCard [data-act="answer"]'));
    return { date: card ? card.dataset.date : '', pill: ((document.querySelector('.day-pill') || {}).textContent || '').trim(), lock: ((document.querySelector('#checklistCard .locked-note') || {}).textContent || '').trim(),
      off: btns.length > 0 && btns.every((b) => b.disabled), on: btns.length > 0 && btns.every((b) => !b.disabled), card: !!document.querySelector('.pick-days'), strip: !!document.querySelector('#weekStrip:not([hidden])') };
  });
  const denver = () => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Denver' });
  /** Taps Yes on the workout row if it can be tapped, and waits for it to save: the date of the list it was on ('' if it couldn't). */
  const tapWorkout = async (p) => {
    const date = await p.evaluate(() => { const b = document.querySelector('#checklistCard [data-act="answer"][data-key="workout"][data-val="1"]'); return b && !b.disabled ? b.dataset.date : ''; });
    if (!date) return '';
    await p.click('#checklistCard [data-act="answer"][data-key="workout"][data-val="1"]');
    await saved(p).catch(() => {});
    return date;
  };
  try {
    // "Keep these" tapped at 23:59:30, its reply held; at 00:00:30 the phone wakes and the app's own reload (asked for the
    // new day) is answered too, its reply held as well. Whichever comes in first, the app ends on the new day, and a Yes
    // saves to it. (The save's copy, from before midnight, came in as today's: the page sat on yesterday, unlocked, and a
    // Yes went to yesterday.)
    for (const order of ['save', 'reload']) {
      const email = 'nia.' + order + '@example.com';
      await at('2027-01-20T23:45:00-07:00');
      const nia = await before('Nia', email, { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
      const c64 = await denver();
      const p64 = watch(await c64.newPage());
      await p64.clock.setFixedTime(new Date('2027-01-20T23:45:00-07:00'));
      await p64.goto(asUrl(email, '#/today'));
      await p64.waitForSelector('[data-act="keep-days"]');
      await dayOn(p64, '2027-01-20');
      const mid = { first: await todayLook(p64) };
      const heldNightSave = holdReply('setup'), heldNightLoad = holdReply('me');
      await p64.route('**/api', heldNightSave.handler);
      try {
        await at('2027-01-20T23:59:30-07:00');
        await p64.clock.setFixedTime(new Date('2027-01-20T23:59:30-07:00'));
        await p64.click('[data-act="keep-days"]');
        for (let i = 0; i < 60 && !heldNightSave.reached; i++) await wait(50);
        mid.keepReached = heldNightSave.reached;
        await at('2027-01-21T00:00:20-07:00');
        await p64.route('**/api', heldNightLoad.handler);
        await p64.clock.setFixedTime(new Date('2027-01-21T00:00:30-07:00'));
        await p64.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        for (let i = 0; i < 60 && !heldNightLoad.reached; i++) await wait(50);
        mid.loadReached = heldNightLoad.reached;
        const [first, second] = order === 'save' ? [heldNightSave, heldNightLoad] : [heldNightLoad, heldNightSave];
        first.letGo();
        for (let i = 0; i < 60 && !first.delivered; i++) await wait(50);
        await wait(300);
        second.letGo();
        for (let i = 0; i < 60 && !second.delivered; i++) await wait(50);
        await wait(300);
        mid.delivered = heldNightSave.delivered && heldNightLoad.delivered;
        mid.end = await todayLook(p64);
      } finally {
        heldNightSave.letGo();
        heldNightLoad.letGo();
        await p64.unroute('**/api', heldNightSave.handler);
        await p64.unroute('**/api', heldNightLoad.handler);
      }
      mid.tapped = await tapWorkout(p64);
      const niaMe = (await api({ action: 'me', token: nia.token })).me;
      check((order === 'save' ? '"Keep these" tapped just before the phone’s midnight, its reply held until the app’s own reload after midnight has been answered, the save’s reply in first' : '…the same, the reload’s reply in first, then the save’s') +
        ': the app ends on the new day (Day 11), unlocked, and a Yes saves to the new date',
        mid.first.date === '2027-01-20' && mid.first.card && mid.keepReached && mid.loadReached && mid.delivered && mid.end.date === '2027-01-21' && mid.end.pill === 'Day 11 of 42' && mid.end.on && !mid.end.lock && !mid.end.card &&
        mid.tapped === '2027-01-21' && !!niaMe.history['2027-01-21'] && niaMe.history['2027-01-21'].a.workout === 1 && !niaMe.history['2027-01-20'] && niaMe.person.setup.pickDays === false,
        JSON.stringify([mid, Object.keys(niaMe.history)]));
      await c64.close();
    }

    // Fresh data asked for when the phone woke at 23:59:50 and back at 00:00:30, with no other reload on its way: the page
    // shows that day locked ("Updating to today…", every Yes and No off, no week strip) until today's copy is in (asked for
    // at once since the seventh review, before that when the phone woke again or by the app's own timer; held here), then
    // the new day. (It took that copy as today's: yesterday, unlocked, nothing asking for today.)
    await at('2027-01-20T23:45:00-07:00');
    await member('Mo', 'mo.night@example.com');
    const c65 = await denver();
    const p65 = watch(await c65.newPage());
    const askedFor = [];
    const meAsked = (r) => { if (/\/api$/.test(r.url()) && /"action":"me"/.test(r.postData() || '')) askedFor.push(JSON.parse(r.postData()).today); };
    p65.on('request', meAsked);
    await p65.clock.setFixedTime(new Date('2027-01-20T23:45:00-07:00'));
    await p65.goto(asUrl('mo.night@example.com', '#/today'));
    await dayOn(p65, '2027-01-20');
    const late = { first: await todayLook(p65) };
    const heldLate = holdReply('me'), heldToday = holdReply('me');
    await p65.route('**/api', heldLate.handler);
    try {
      await at('2027-01-20T23:59:40-07:00');
      await p65.clock.setFixedTime(new Date('2027-01-20T23:59:50-07:00'));
      await p65.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      for (let i = 0; i < 60 && !heldLate.reached; i++) await wait(50);
      late.reached = heldLate.reached;
      await at('2027-01-21T00:00:20-07:00');
      await p65.clock.setFixedTime(new Date('2027-01-21T00:00:30-07:00'));
      await p65.route('**/api', heldToday.handler); // (a reload from here on waits until it's let go)
      heldLate.letGo();
      for (let i = 0; i < 60 && !heldLate.delivered; i++) await wait(50);
      await wait(300);
      late.delivered = heldLate.delivered;
      late.landed = await todayLook(p65);
      if (!heldToday.reached) await p65.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      for (let i = 0; i < 60 && !heldToday.reached; i++) await wait(50);
      late.todayAsked = heldToday.reached;
      late.waiting = await todayLook(p65);
      heldToday.letGo();
      await dayOn(p65, '2027-01-21').catch(() => {});
      await wait(300);
      late.end = await todayLook(p65);
    } finally {
      heldLate.letGo();
      heldToday.letGo();
      p65.off('request', meAsked);
      await p65.unroute('**/api', heldLate.handler);
      await p65.unroute('**/api', heldToday.handler);
    }
    const lockedOn = (s, date) => !!s && s.date === date && s.lock === 'Updating to today…' && s.off && !s.strip;
    check('fresh data asked for just before the phone’s midnight and back just after it, with no other reload on its way: the page shows that day locked ("Updating to today…", every Yes and No off, no week strip) until today’s copy is in, then the new day',
      late.first.on && late.first.strip && late.reached && late.delivered && lockedOn(late.landed, '2027-01-20') && late.todayAsked && lockedOn(late.waiting, '2027-01-20') &&
      late.end.date === '2027-01-21' && late.end.pill === 'Day 11 of 42' && late.end.on && !late.end.lock && late.end.strip &&
      askedFor.slice(0, 2).join() === '2027-01-20,2027-01-20' && askedFor.length > 2 && askedFor.slice(2).every((d) => d === '2027-01-21'), JSON.stringify([late, askedFor]));
    await c65.close();

    // (Seventh review 12/11/2026) …and today's copy is asked for at once, not at the app's minute check: fresh data asked for
    // just before the phone's midnight that lands after it, the same when that copy is left out as older (a save's reply,
    // read after it, came in first), and a sign-in sent at 23:59:55 that's answered after midnight. Each page here is new, so
    // the minute timer (60 s after the page opened) doesn't fire while it waits, and nothing wakes the phone after midnight:
    // only the app can ask. (Each sat on "Updating to today…" until that timer.)
    /** The page's requests for fresh data from here on: the day each asked for, and when it was sent (this computer's clock). */
    const meAsks = (p) => {
      const log = [];
      p.on('request', (r) => { if (/\/api$/.test(r.url()) && /"action":"me"/.test(r.postData() || '')) log.push({ day: JSON.parse(r.postData()).today, t: Date.now() }); });
      return log;
    };
    /** How many ms after since the page asked for that day's data, waiting up to 2.5 s for it (-1: it didn't). */
    const askedAfter = async (log, day, since) => {
      for (let i = 0; i < 50; i++) {
        const hit = log.find((x) => x.day === day && x.t >= since);
        if (hit) return hit.t - since;
        await wait(50);
      }
      return -1;
    };
    await at('2027-01-20T23:45:00-07:00');
    await member('Lu', 'lu.night@example.com');
    const c66 = await denver();
    const p66 = watch(await c66.newPage());
    const luAsks = meAsks(p66);
    await p66.clock.setFixedTime(new Date('2027-01-20T23:45:00-07:00'));
    await p66.goto(asUrl('lu.night@example.com', '#/today'));
    await dayOn(p66, '2027-01-20');
    const soon = { first: await todayLook(p66) };
    const heldSoon = holdReply('me');
    await p66.route('**/api', heldSoon.handler);
    try {
      await at('2027-01-20T23:59:40-07:00');
      await p66.clock.setFixedTime(new Date('2027-01-20T23:59:50-07:00'));
      await p66.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      for (let i = 0; i < 60 && !heldSoon.reached; i++) await wait(50);
      soon.reached = heldSoon.reached;
      await at('2027-01-21T00:00:20-07:00');
      await p66.clock.setFixedTime(new Date('2027-01-21T00:00:30-07:00'));
      const landed = Date.now();
      heldSoon.letGo();
      soon.asked = await askedAfter(luAsks, '2027-01-21', landed);
      soon.delivered = heldSoon.delivered;
      await dayOn(p66, '2027-01-21').catch(() => {});
      soon.end = await todayLook(p66);
    } finally {
      heldSoon.letGo();
      await p66.unroute('**/api', heldSoon.handler);
    }
    check('…and today’s copy is asked for at once: fresh data asked for just before the phone’s midnight and back just after it, with nothing else asking, has today’s asked for within 2 s (not at the minute’s check), then shows the new day (Day 11), unlocked',
      soon.first.on && soon.reached && soon.delivered && soon.asked >= 0 && soon.asked <= 2000 && soon.end.date === '2027-01-21' && soon.end.pill === 'Day 11 of 42' && soon.end.on && !soon.end.lock && soon.end.strip &&
      luAsks.map((x) => x.day).join() === '2027-01-20,2027-01-20,2027-01-21', JSON.stringify([soon, luAsks.map((x) => x.day)]));
    await c66.close();

    // …the same when that copy is left out as older: "Keep these" tapped at 23:59:55 while it's on its way (the server read
    // it first), the save's reply in first after midnight (asked for on Jan 20, so the page waits for today's, which can't be
    // asked for while that copy is still on its way), then the older copy, left out: today's is asked for as it lands.
    await at('2027-01-20T23:45:00-07:00');
    const vi = await before('Vi', 'vi.night@example.com', { track: { nutrition: true, workout: true, sleep: true, finishers: true }, finishersPerWeek: 2 });
    const c67 = await denver();
    const p67 = watch(await c67.newPage());
    const viAsks = meAsks(p67);
    await p67.clock.setFixedTime(new Date('2027-01-20T23:45:00-07:00'));
    await p67.goto(asUrl('vi.night@example.com', '#/today'));
    await p67.waitForSelector('[data-act="keep-days"]');
    await dayOn(p67, '2027-01-20');
    const older = { first: await todayLook(p67) };
    const heldOld = holdReply('me'), heldKept = holdReply('setup');
    await p67.route('**/api', heldOld.handler);
    await p67.route('**/api', heldKept.handler);
    try {
      await at('2027-01-20T23:59:40-07:00');
      await p67.clock.setFixedTime(new Date('2027-01-20T23:59:50-07:00'));
      await p67.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      for (let i = 0; i < 60 && !heldOld.reached; i++) await wait(50);
      older.oldReached = heldOld.reached; // (read before the save: the older copy)
      await p67.clock.setFixedTime(new Date('2027-01-20T23:59:55-07:00'));
      await p67.click('[data-act="keep-days"]');
      for (let i = 0; i < 60 && !heldKept.reached; i++) await wait(50);
      older.keptReached = heldKept.reached;
      await at('2027-01-21T00:00:20-07:00');
      await p67.clock.setFixedTime(new Date('2027-01-21T00:00:30-07:00'));
      heldKept.letGo();
      for (let i = 0; i < 60 && !heldKept.delivered; i++) await wait(50);
      await wait(300);
      older.keptIn = await todayLook(p67);
      older.askedBefore = viAsks.filter((x) => x.day === '2027-01-21').length;
      const landed = Date.now();
      heldOld.letGo();
      older.asked = await askedAfter(viAsks, '2027-01-21', landed);
      older.delivered = heldOld.delivered;
      await dayOn(p67, '2027-01-21').catch(() => {});
      older.end = await todayLook(p67);
    } finally {
      heldOld.letGo();
      heldKept.letGo();
      await p67.unroute('**/api', heldOld.handler);
      await p67.unroute('**/api', heldKept.handler);
    }
    const viSetup = await setupFor(vi.token);
    check('…the same when that copy is left out as older ("Keep these" tapped at 23:59:55 while it was on its way, the save’s reply in first after midnight): today’s is asked for within 2 s of it landing, then Day 11, unlocked, the card gone (the save counts)',
      older.first.card && older.oldReached && older.keptReached && lockedOn(older.keptIn, '2027-01-20') && older.askedBefore === 0 && older.delivered && older.asked >= 0 && older.asked <= 2000 &&
      older.end.date === '2027-01-21' && older.end.pill === 'Day 11 of 42' && older.end.on && !older.end.lock && !older.end.card && viSetup.pickDays === false, JSON.stringify([older, viAsks.map((x) => x.day), viSetup.pickDays]));
    await c67.close();

    // …and a sign-in sent at 23:59:55, answered after midnight: its copy is for Jan 20, so today's is asked for at once.
    await at('2027-01-20T23:45:00-07:00');
    await member('Sid', 'sid.night@example.com');
    const c68 = await denver();
    const p68 = watch(await c68.newPage());
    const sidAsks = meAsks(p68);
    await p68.clock.setFixedTime(new Date('2027-01-20T23:59:50-07:00'));
    await p68.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/signin'));
    await p68.waitForSelector('[data-form="signin"] input[name="password"]');
    await p68.fill('[data-form="signin"] input[name="email"]', 'sid.night@example.com');
    await p68.fill('[data-form="signin"] input[name="password"]', 'koda2027');
    const lateIn = {};
    const heldIn = holdReply('login');
    await p68.route('**/api', heldIn.handler);
    try {
      await at('2027-01-20T23:59:45-07:00');
      await p68.clock.setFixedTime(new Date('2027-01-20T23:59:55-07:00'));
      await p68.click('[data-form="signin"] button[type="submit"]');
      for (let i = 0; i < 60 && !heldIn.reached; i++) await wait(50);
      lateIn.reached = heldIn.reached;
      await at('2027-01-21T00:00:20-07:00');
      await p68.clock.setFixedTime(new Date('2027-01-21T00:00:30-07:00'));
      const landed = Date.now();
      heldIn.letGo();
      lateIn.asked = await askedAfter(sidAsks, '2027-01-21', landed);
      lateIn.delivered = heldIn.delivered;
      await dayOn(p68, '2027-01-21').catch(() => {});
      lateIn.end = await todayLook(p68);
      lateIn.hash = await p68.evaluate(() => location.hash);
    } finally {
      heldIn.letGo();
      await p68.unroute('**/api', heldIn.handler);
    }
    check('…and a sign-in sent at 23:59:55 and answered after midnight: today’s copy is asked for within 2 s, then Today shows Day 11, unlocked',
      lateIn.reached && lateIn.delivered && lateIn.asked >= 0 && lateIn.asked <= 2000 && lateIn.hash === '#/today' && lateIn.end.date === '2027-01-21' && lateIn.end.pill === 'Day 11 of 42' && lateIn.end.on && !lateIn.end.lock &&
      sidAsks.map((x) => x.day).join() === '2027-01-21', JSON.stringify([lateIn, sidAsks.map((x) => x.day)]));
    await c68.close();
  } finally {
    await at('2027-01-20T19:00:00-07:00');
    await get('/dev/slow?ms=0');
  }
  }

  // ---------------------------------------------------------------- sign-up flow fixes (12/27/2026)
  // The extras world (add-ons at every gym, so the page before Review is Add-ons), before the challenge, with Iron View's
  // member price and its spouse-or-family discount.
  {
  await get('/dev/reset?extras=1&at=' + encodeURIComponent('2026-12-28T10:00:00-07:00'));
  for (const [col, value] of ivPricing) await get('/dev/gym?gym=ironview&col=' + encodeURIComponent(col) + '&value=' + encodeURIComponent(value));
  const signedUp = async (email) => (await get('/dev/rows?tab=Participants')).filter((r) => r.Email === email).length;
  const asked = async () => (await get('/dev/rows?tab=' + encodeURIComponent('Add-on Requests'))).length;
  const spot = async (p, sel) => { const b = await p.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const desk = () => browser.newContext({ viewport: { width: 1366, height: 900 } });
  const NO_HABITS = ['nutrition', 'sleep', 'protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other'];
  /** Where the sign-up is: the step its button is for, the spouse choice, Review, the welcome, and how many boxes are marked wrong. */
  const where = (p) => p.evaluate(() => ({
    hash: location.hash, step: (document.querySelector('[data-act="next"]') || { dataset: {} }).dataset.step || '', spouse: !!document.querySelector('[data-act="spouse"]'), review: !!document.querySelector('.review-sec'),
    sheet: !!document.getElementById('sheet'), marked: document.querySelectorAll('.is-invalid, .flow-body .error').length, focus: (document.activeElement && document.activeElement.dataset && document.activeElement.dataset.field) || '',
  }));

  // (1) A double tap on Continue. The next step's button sits in the same spot, so the second tap went past a page nobody
  // had seen: Iron View's spouse-or-family price, or Review itself (the account was made from the page before it). Twice,
  // 150 ms apart, as a double tap is: with a finger, with a mouse, and (script) two clicks that get past pointer-events:
  // none, as on a phone still holding an older app.css, where only the app's own check stands in the way.
  const twice = async (p, how) => {
    await settled(p);
    if (!(await p.$('[data-act="next"]'))) return where(p); // (past the sign-up already: the account was made)
    const [x, y] = await spot(p, '[data-act="next"]');
    if (how === 'finger') { await p.touchscreen.tap(x, y); await wait(150); await p.touchscreen.tap(x, y); }
    else if (how === 'mouse') { await p.mouse.click(x, y); await wait(150); await p.mouse.click(x, y); }
    else await p.evaluate(() => new Promise((done) => { document.querySelector('[data-act="next"]').click(); setTimeout(() => { const again = document.querySelector('[data-act="next"]'); if (again) again.click(); done(); }, 150); })).catch(() => {});
    await wait(700);
    return where(p).catch(() => ({}));
  };
  const doubles = [];
  for (const how of ['finger', 'mouse', 'script']) {
    const cx = how === 'mouse' ? await desk() : await phone();
    const px = watch(await cx.newPage());
    const email = 'dot.' + how + '@example.com';
    await px.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
    await px.waitForSelector('[data-type="member"]');
    await px.click('[data-type="member"]');
    await px.waitForSelector('.gym-tile[aria-checked="true"]');
    const price = await twice(px, how);
    await px.click('[data-act="next"]');
    await px.waitForSelector('[data-field="first"]');
    await px.fill('[data-field="first"]', 'Dot');
    await px.fill('[data-field="last"]', 'Tapper');
    await px.fill('[data-field="phone"]', '303-555-0123');
    await px.fill('[data-field="email"]', email);
    await px.fill('[data-field="password"]', 'koda2027');
    await px.click('[data-shirt="tee"]');
    await px.click('[data-size="M"]');
    await px.click('[data-act="next"]');
    await px.waitForSelector('[data-goal="health"]');
    await px.click('[data-goal="health"]');
    await px.click('[data-act="next"]');
    await px.waitForSelector('[data-act="track"]');
    for (const id of NO_HABITS) await px.click('[data-act="track"][data-id="' + id + '"][data-val="0"]');
    await px.click('[data-act="next"]');
    await px.waitForSelector('[data-act="next"][data-step="coaches"]');
    const addOns = await twice(px, how);
    const last = await twice(px, how);
    const before = await signedUp(email);
    if (how === 'finger') await px.screenshot({ path: path.join(OUT, 'double-tap-review.png') });
    await px.click('[data-act="next"]', { timeout: 5000 }).catch(() => {});
    await px.waitForSelector('#sheet', { timeout: 15000 }).catch(() => {});
    doubles.push([how, price.step + (price.spouse ? '+choice' : ''), addOns.step, last.step + (last.review ? '+shown' : '') + (last.sheet ? '+welcome' : ''), before, await signedUp(email)].join(' '));
    await cx.close();
  }
  check('a double tap on Continue goes on one page, not two (finger, mouse, and with only the app’s own check): from Your gym to Iron View’s price with its spouse-or-family choice, from Coaches to Add-ons, and from Add-ons to Review with no account made until Create my account is tapped there',
    doubles.join(' | ') === ['finger', 'mouse', 'script'].map((h) => h + ' payment+choice addons review+shown 0 1').join(' | '), doubles.join(' | '));

  // Enter (a computer). In the name box on the price step, pressed twice: the second one was About you's own Continue, so
  // that page opened with every box marked wrong. And held down: one Enter, however long (a key that repeats).
  const cEnter = await desk();
  const pEnter = watch(await cEnter.newPage());
  await pEnter.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
  await pEnter.waitForSelector('[data-type="member"]');
  await pEnter.click('[data-type="member"]');
  await gymStep(pEnter, 'ironview');
  await pEnter.click('[data-act="spouse"][data-on="1"]');
  await pEnter.fill('[data-field="spouseName"]', 'Sam Spouse');
  await settled(pEnter);
  await pEnter.press('[data-field="spouseName"]', 'Enter');
  await wait(120);
  await pEnter.keyboard.press('Enter');
  await wait(700);
  const enterTwice = await where(pEnter);
  await pEnter.click('[data-act="back"]');
  await pEnter.waitForSelector('[data-field="spouseName"]');
  await pEnter.focus('[data-field="spouseName"]');
  await settled(pEnter);
  await pEnter.keyboard.down('Enter');
  await wait(700);
  await pEnter.keyboard.down('Enter'); // (still down: the key repeating, long after the moment is over)
  await wait(200);
  const enterHeld = await where(pEnter);
  await pEnter.keyboard.up('Enter');
  await pEnter.keyboard.press('Enter');
  await wait(300);
  const enterAgain = await where(pEnter);
  check('Enter twice in a box goes on one step and the next page opens with nothing marked; a held Enter counts once; pressed again there, it is that page’s Continue',
    enterTwice.step === 'about' && enterTwice.marked === 0 && enterTwice.focus === 'first' && enterHeld.step === 'about' && enterHeld.marked === 0 && enterAgain.step === 'about' && enterAgain.marked > 3, JSON.stringify({ enterTwice, enterHeld, enterAgain }));
  await cEnter.close();

  // While the sign-up is on its way more taps send nothing more. And the welcome comes up with "Let's go" right where
  // "Create my account" was: a click on it the instant it appears (by script, so the stylesheet isn't what stops it) and a
  // tap on the spot right after don't close it unread.
  const cSend = await phone();
  const pSend = watch(await cSend.newPage());
  const sends = [];
  pSend.on('request', (req) => { if (/\/api$/.test(req.url()) && /"action":"register"/.test(req.postData() || '')) sends.push(1); });
  await pSend.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await pSend.waitForSelector('[data-type="member"]');
  await pSend.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify({
    gym: 'okc', memberType: 'member', first: 'Wes', last: 'Waits', phone: '(303) 555-0123', email: 'wes.waits@example.com', shirt: 'tee', size: 'M', goal: 'health', plan: 'recommended', sleepHours: 7,
    track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, other: [''], coaches: [],
  })));
  await pSend.goto(BASE + '/?gym=okc&restored=send#/join/review');
  await pSend.waitForSelector('[data-field="password"]');
  await pSend.fill('[data-field="password"]', 'koda2027');
  await settled(pSend);
  const [sx, sy] = await spot(pSend, '[data-act="next"]');
  await pSend.evaluate(() => {
    new MutationObserver((list, seen) => {
      const sheet = document.getElementById('sheet');
      if (!sheet) return;
      seen.disconnect();
      sheet.querySelector('[data-act="close-sheet"]').click();
      window.__welcome = { open: !!document.getElementById('sheet') };
    }).observe(document.body, { childList: true });
  });
  const heldSend = holdRequest('register');
  await pSend.route('**/api', heldSend.handler);
  const sending = {};
  try {
    await pSend.touchscreen.tap(sx, sy);
    for (let i = 0; i < 100 && !heldSend.held; i++) await wait(50);
    await pSend.touchscreen.tap(sx, sy);
    await wait(150);
    await pSend.touchscreen.tap(sx, sy);
    await pSend.evaluate(() => document.querySelector('[data-act="next"]').click());
    sending.busy = await pSend.evaluate(() => { const b = document.querySelector('[data-act="next"]'); return b.disabled && !!b.querySelector('.spinner'); });
    heldSend.letGo();
    await pSend.waitForFunction(() => !!window.__welcome, null, { timeout: 15000 }).catch(() => {});
    await pSend.touchscreen.tap(sx, sy);
    await wait(300);
    sending.welcome = await pSend.evaluate(() => Object.assign({ stillOpen: !!document.getElementById('sheet') }, window.__welcome));
    await settled(pSend);
    const go = await pSend.locator('#sheet [data-act="close-sheet"]').boundingBox({ timeout: 5000 }).catch(() => null);
    sending.sameSpot = !!go && sx > go.x && sx < go.x + go.width && sy > go.y && sy < go.y + go.height;
    await pSend.click('#sheet [data-act="close-sheet"]', { timeout: 5000 }).catch(() => {});
    await wait(200);
    sending.closed = !(await pSend.$('#sheet'));
  } finally {
    heldSend.letGo();
    await pSend.unroute('**/api', heldSend.handler);
  }
  check('while the sign-up is being sent, three more taps and a click send nothing more (one request, one row); the welcome’s "Let’s go" sits where the button was, and a tap in the moment it appears doesn’t close it; tapped after that, it closes',
    sends.length === 1 && sending.busy && (await signedUp('wes.waits@example.com')) === 1 && sending.welcome.stillOpen && sending.welcome.open && sending.sameSpot && sending.closed, JSON.stringify({ sends: sends.length, sending }));
  await cSend.close();

  // (3) A slip in the email's domain: one line under the box offers the right one, and never stops anyone.
  const cTypo = await phone();
  const pTypo = watch(await cTypo.newPage());
  await pTypo.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await pTypo.waitForSelector('[data-type="member"]');
  await pTypo.click('[data-type="member"]');
  await gymStep(pTypo, 'okc');
  await pTypo.waitForSelector('[data-field="email"]');
  const fixLine = () => pTypo.evaluate(() => ({ line: (document.querySelector('.email-fix') || {}).textContent || '', value: document.querySelector('[data-field="email"]').value, focus: document.activeElement.dataset.field || '' }));
  await pTypo.click('[data-field="email"]');
  await pTypo.keyboard.type('Terry.Typo@gmail.co', { delay: 20 });
  const onTheWay = await fixLine(); // (still typing: "gmail.com" may be coming)
  await pTypo.keyboard.type('n');
  await wait(1000);
  const offeredFix = await fixLine();
  await pTypo.screenshot({ path: path.join(OUT, 'signup-email-typo.png') });
  await pTypo.tap('[data-act="email-fix"]');
  await wait(900);
  const fixTaken = Object.assign(await fixLine(), { saved: await pTypo.evaluate(() => JSON.parse(localStorage.getItem('res27.draft')).email) });
  await pTypo.fill('[data-field="email"]', 'terry@ymail.com');
  await wait(1000);
  const realOne = await fixLine();
  await pTypo.fill('[data-field="first"]', 'Terry');
  await pTypo.fill('[data-field="last"]', 'Typo');
  await pTypo.fill('[data-field="phone"]', '303-555-0123');
  await pTypo.fill('[data-field="email"]', 'terry@gmail.con');
  await pTypo.fill('[data-field="password"]', 'koda2027');
  await pTypo.click('[data-shirt="tee"]');
  await pTypo.click('[data-size="M"]');
  const kept = await fixLine();
  await pTypo.click('[data-act="next"]');
  await pTypo.waitForSelector('[data-goal="health"]', { timeout: 5000 }).catch(() => {});
  const passed = await where(pTypo);
  check('an email typo: "Did you mean Terry.Typo@gmail.com?" a moment after typing stops, one tap puts it in and the line goes; ymail.com gets no line; ignored, Continue goes on',
    onTheWay.line === '' && offeredFix.line === 'Did you mean Terry.Typo@gmail.com?' && offeredFix.value === 'Terry.Typo@gmail.con' && offeredFix.focus === 'email' && fixTaken.value === 'Terry.Typo@gmail.com' && fixTaken.saved === 'Terry.Typo@gmail.com' && fixTaken.line === '' && fixTaken.focus === 'email' &&
    realOne.line === '' && kept.line === 'Did you mean terry@gmail.com?' && passed.step === 'goal', JSON.stringify({ onTheWay, offeredFix, fixTaken, realOne, kept, passed }));
  await cTypo.close();

  // (4) A gym with no coaches listed promises no match: OKC here lists none, Iron View does.
  const cCoach = await phone();
  const pCoach = watch(await cCoach.newPage());
  const promises = {};
  for (const gym of ['ironview', 'okc']) {
    await pCoach.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=' + gym + '#/'));
    await pCoach.waitForSelector('.perks');
    await wait(500);
    const perk = await pCoach.evaluate(() => Array.from(document.querySelectorAll('.perk')).map((x) => x.textContent).filter((t) => /Support and guidance/.test(t)).join('|'));
    await pCoach.click('[data-type="remote"]');
    await gymStep(pCoach, gym);
    await pCoach.waitForSelector('[data-act="pay"]');
    promises[gym] = { perk, lead: await pCoach.textContent('.flow-body .lead') };
  }
  check('a gym with coaches promises a match (the landing, a remote spot); one with none listed says support from its gym’s coaches instead',
    /Get matched up with a coach/.test(promises.ironview.perk) && /a Koda coach and a team\./.test(promises.ironview.lead) && promises.okc.perk === 'Support and guidanceSupport and guidance from your gym’s coaches.' &&
    /support from Koda (?:CrossFit )?OKC’s coaches and a team\./.test(promises.okc.lead), JSON.stringify(promises));
  await cCoach.close();

  // (5) A remote spot at Iron View can be paid by Venmo or Zelle from page 2, before there's an account. The welcome, Today
  // and the Profile ask for the $99 with "Already paid?" next to it; Native, which takes neither here, has no such line.
  const PAID_LINE = 'Already paid? You’re all set: we’ll mark it in the app.';
  const cPaid = await phone();
  const pPaid = watch(await cPaid.newPage());
  const payCards = async () => {
    const today = await pPaid.evaluate(() => (Array.from(document.querySelectorAll('#main .callout')).find((c) => /Payment pending/.test(c.textContent)) || {}).textContent || '');
    await pPaid.click('.tabbar a[href="#/profile"]');
    await pPaid.waitForSelector('#gymRow');
    return { today, profile: await pPaid.evaluate(() => (Array.from(document.querySelectorAll('#main section.card')).find((x) => (x.querySelector('h3') || {}).textContent === 'Payment') || {}).textContent || '') };
  };
  await pPaid.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=ironview#/'));
  await pPaid.waitForSelector('[data-type="remote"]');
  await pPaid.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify({
    gym: 'ironview', memberType: 'remote', delivery: 'pickup', payment: 'venmo', first: 'Vera', last: 'Venmo', phone: '(303) 555-0123', email: 'vera.venmo@example.com', shirt: 'tee', size: 'M', goal: 'health', plan: 'recommended', sleepHours: 7,
    track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, other: [''], coaches: [],
  })));
  await pPaid.goto(BASE + '/?gym=ironview&restored=paid#/join/review');
  await pPaid.waitForSelector('[data-field="password"]');
  await pPaid.fill('[data-field="password"]', 'koda2027');
  await pPaid.click('[data-act="next"]');
  await pPaid.waitForSelector('#sheet');
  const veraSheet = await pPaid.textContent('#sheet .callout');
  await pPaid.click('#sheet [data-act="close-sheet"]');
  const vera = await payCards();
  const zed = await api({ action: 'register', gym: 'ironview', memberType: 'remote', payment: 'zelle', price: 99, first: 'Zed', last: 'Zelle', email: 'zed.zelle@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  await pPaid.goto(asUrl('zed.zelle@example.com', '#/today'));
  await pPaid.waitForSelector('#main .callout');
  const zedCards = await payCards();
  const nat = await api({ action: 'register', gym: 'native', memberType: 'remote', payment: 'card', price: 99, first: 'Nat', last: 'Native', email: 'nat.native@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  await pPaid.goto(asUrl('nat.native@example.com', '#/today'));
  await pPaid.waitForSelector('#main .callout');
  const natCards = await payCards();
  check('Iron View remote, Venmo or Zelle: the welcome, Today and the Profile say "Already paid? You’re all set" next to the $99; Native, with only a link by email, doesn’t',
    zed.ok && nat.ok && [veraSheet, vera.today, vera.profile, zedCards.today, zedCards.profile].every((t) => t.split(PAID_LINE).length === 2 && /\$99/.test(t)) &&
    [natCards.today, natCards.profile].every((t) => /secure link/.test(t) && !/Already paid/.test(t)), JSON.stringify({ veraSheet, vera, zedCards, natCards }).slice(0, 1200));
  await cPaid.close();

  // (6) Each gym's own page (/okc/) opens the app with that gym picked, whatever a link wrapper adds; so do ?gym= links
  // that came back rewritten. From the landing, Current Koda Member opens the sign-up on Your gym.
  const links = [];
  for (const id of GYM_IDS) links.push(['/' + id + '/', id], ['/' + id + '/?fbclid=abc', id]);
  links.push(['/okc?igshid=x1', 'okc'], ['/okc/?gym=tulsa&utm_source=ig#/', 'okc'], ['/?fbclid=abc&gym=NORMAN/', 'norman'], ['/?gym%3Dnative&fbclid=abc', 'native'], ['/#gym=Tulsa', 'tulsa'], ['/?fbclid=abc#/?gym=downtown', 'downtown']);
  const wrongLinks = [];
  for (const [to, id] of links) {
    const cLink = await phone();
    const pLink = watch(await cLink.newPage());
    await pLink.goto(BASE + to);
    await pLink.waitForSelector('[data-type="member"]', { timeout: 10000 }).catch(() => {});
    const opened = await pLink.evaluate(() => ({ path: location.pathname, search: location.search, gym: document.documentElement.dataset.gym }));
    await pLink.click('[data-type="member"]', { timeout: 5000 }).catch(() => {});
    await pLink.waitForSelector('.gym-tile[aria-checked="true"]', { timeout: 5000 }).catch(() => {});
    const picked = await pLink.evaluate(() => ({ hash: location.hash, id: (document.querySelector('.gym-tile[aria-checked="true"]') || { dataset: {} }).dataset.id || '' }));
    const extra = (/(?:fbclid|igshid|utm_source)=\w+/.exec(to) || [''])[0];
    if (opened.path !== '/' || opened.gym !== id || picked.id !== id || picked.hash !== '#/join/gym' || opened.search.indexOf('gym=' + id) < 0 || opened.search.indexOf(extra) < 0) wrongLinks.push(to + ' ' + JSON.stringify({ opened, picked }));
    await cLink.close();
  }
  check('all six gym pages (/okc/) open the sign-up with that gym picked, with and without ?fbclid=abc, keeping it; so do ?gym= links with capitals, a slash, an encoded = or the gym after the #', wrongLinks.length === 0, wrongLinks.slice(0, 4).join(' | '));

  // (2) The signal goes just as the sign-up is sent. The first try is saved but its answer is lost, the second gets a page
  // that isn't an answer, and the third goes through: no failure shown meanwhile, the welcome, one row, one email.
  const cLost = await phone();
  const pLost = await cLost.newPage();
  pLost.on('pageerror', (e) => errors.push(e.message)); // (not its console: a dropped request is logged there)
  const readyToSend = async (first, email) => {
    await pLost.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await pLost.waitForSelector('[data-type="member"]');
    await pLost.evaluate(([f, e]) => localStorage.setItem('res27.draft', JSON.stringify({
      gym: 'okc', memberType: 'member', first: f, last: 'Signal', phone: '(303) 555-0123', email: e, shirt: 'tee', size: 'M', goal: 'health', plan: 'recommended', sleepHours: 7,
      track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, other: [''], coaches: [],
    })), [first, email]);
    await pLost.goto(BASE + '/?gym=okc&restored=' + first + '#/join/review');
    await pLost.waitForSelector('[data-field="password"]');
    await pLost.fill('[data-field="password"]', 'koda2027');
  };
  const welcomes = async (email) => (await get('/dev/emails')).filter((m) => m.to === email).length;
  const reviewNow = () => pLost.evaluate(() => ({ hash: location.hash, error: (document.querySelector('.form-error') || {}).textContent || '', button: (document.querySelector('[data-act="next"]') || {}).textContent || '', pw: (document.querySelector('[data-field="password"]') || {}).value || '', review: (document.querySelector('.review-sec') || {}).textContent || '', sheet: !!document.getElementById('sheet'), kept: !!document.querySelector('.not-kept') }));
  let tries = 0, dead = false;
  const badSignal = async (route) => {
    if (!/"action":"register"/.test(route.request().postData() || '')) return route.fallback();
    tries += 1;
    if (dead) return route.abort();
    if (tries === 1) { await route.fetch(); return route.abort(); }
    if (tries === 2) return route.fulfill({ status: 502, contentType: 'text/html', body: '<html>Bad gateway</html>' });
    return route.continue();
  };
  await pLost.route('**/api', badSignal);
  await readyToSend('Lou', 'lou.signal@example.com');
  await pLost.click('[data-act="next"]');
  await wait(1000);
  const meanwhile = await reviewNow();
  await pLost.waitForSelector('#sheet', { timeout: 20000 }).catch(() => {});
  const louIn = await pLost.evaluate(() => ({ hash: location.hash, sheet: (document.getElementById('sheet') || {}).textContent || '', token: !!localStorage.getItem('res27.token'), draft: localStorage.getItem('res27.draft') }));
  check('a sign-up whose answer is lost tries again quietly (nothing says it failed) and carries on: signed in, the welcome, one row, one welcome email',
    tries === 3 && meanwhile.error === '' && meanwhile.hash === '#/join/review' && louIn.hash === '#/today' && /You’re in, Lou!/.test(louIn.sheet) && /We sent a welcome email/.test(louIn.sheet) && louIn.token && !louIn.draft &&
    (await signedUp('lou.signal@example.com')) === 1 && (await welcomes('lou.signal@example.com')) === 1, JSON.stringify({ tries, meanwhile, louIn }).slice(0, 700));
  // No signal at all for a while: it says so in plain words, keeps everything, and Try again finishes it.
  dead = true; tries = 0;
  await readyToSend('Nell', 'nell.signal@example.com');
  await pLost.click('[data-act="next"]');
  await pLost.waitForSelector('.form-error', { timeout: 30000 }).catch(() => {});
  const cutOff = Object.assign(await reviewNow(), { tries });
  await pLost.screenshot({ path: path.join(OUT, 'signup-no-signal.png') });
  dead = false; tries = 0; // (its first try now is saved with its answer lost, as Lou's was)
  await pLost.click('[data-act="next"]');
  await pLost.waitForSelector('#sheet', { timeout: 20000 }).catch(() => {});
  const nellIn = await reviewNow();
  check('no signal for four tries: "We couldn’t reach the server…" with everything still there and a Try again button, which signs them up once',
    cutOff.tries === 4 && cutOff.error === 'We couldn’t reach the server. Your sign-up may already be saved: tap Try again.' && cutOff.button === 'Try again' && cutOff.pw === 'koda2027' && /Nell Signal/.test(cutOff.review) && /nell\.signal@example\.com/.test(cutOff.review) &&
    nellIn.sheet && nellIn.hash === '#/today' && (await signedUp('nell.signal@example.com')) === 1 && (await welcomes('nell.signal@example.com')) === 1, JSON.stringify({ cutOff, nellIn }).slice(0, 700));
  // The same, but the shirt is changed before Try again: the first try's size stands, and the welcome says so.
  await pLost.unroute('**/api', badSignal);
  const savedNoAnswer = async (route) => {
    if (!/"action":"register"/.test(route.request().postData() || '')) return route.fallback();
    await route.fetch();
    return route.abort();
  };
  await pLost.route('**/api', savedNoAnswer);
  await readyToSend('Sia', 'sia.signal@example.com');
  await pLost.click('[data-act="next"]');
  await pLost.waitForSelector('.form-error', { timeout: 30000 }).catch(() => {});
  await pLost.unroute('**/api', savedNoAnswer);
  await pLost.click('[data-act="jump"][data-step="about"]');
  await pLost.waitForSelector('[data-act="size"][data-size="XL"]');
  await pLost.click('[data-act="size"][data-size="XL"]');
  await settled(pLost);
  await pLost.click('[data-act="next"]');
  await pLost.waitForSelector('.review-sec');
  await settled(pLost);
  await pLost.click('[data-act="next"]');
  await pLost.waitForSelector('#sheet', { timeout: 20000 }).catch(() => {});
  const siaIn = await pLost.evaluate(() => ({ hash: location.hash, note: (document.querySelector('#sheet .not-kept') || {}).textContent || '' }));
  const siaRow = (await get('/dev/rows?tab=Participants')).filter((r) => r.Email === 'sia.signal@example.com').map((r) => r.Size).join();
  check('a shirt size changed after a try that was already saved isn’t kept, and the welcome says so and to check the Profile (Nell, who changed nothing, isn’t told that)',
    nellIn.sheet && !nellIn.kept && siaIn.hash === '#/today' && /Your first try was already saved, so the changes you made after it weren’t kept\. Check your shirt and other answers on your Profile\./.test(siaIn.note) && siaRow === 'M', JSON.stringify({ siaIn, siaRow, kept: nellIn.kept }));
  await cLost.close();

  // The other two-step places had the same weakness. Add-ons: "Request it" opens a question with the focus on Send
  // request, so Enter twice sent the request unread, and a second tap in the same spot cancelled it before it was seen.
  const adaIn = await api({ action: 'register', gym: 'downtown', memberType: 'member', payment: 'pushpress', price: 99, first: 'Ada', last: 'Addon', email: 'ada.addon@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP });
  const cAda = await phone();
  const pAda = watch(await cAda.newPage());
  await pAda.goto(asUrl('ada.addon@example.com', '#/addons'));
  await pAda.waitForSelector('[data-act="addon-ask"][data-key="recovery-pass"]');
  await settled(pAda);
  const askOn = () => pAda.evaluate(() => ({ open: !!document.querySelector('.addon-confirm'), done: Array.from(document.querySelectorAll('.addon-done')).map((d) => d.dataset.done).join() }));
  const [ax, ay] = await spot(pAda, '[data-act="addon-ask"][data-key="nutrition-coaching"]');
  await pAda.touchscreen.tap(ax, ay);
  await wait(150);
  await pAda.touchscreen.tap(ax, ay);
  await wait(700);
  const tapTwice = await askOn();
  await pAda.click('[data-act="addon-cancel"][data-key="nutrition-coaching"]');
  await pAda.focus('[data-act="addon-ask"][data-key="recovery-pass"]');
  await settled(pAda);
  await pAda.keyboard.press('Enter');
  await wait(120);
  await pAda.keyboard.press('Enter');
  await wait(700);
  const enterAsk = Object.assign(await askOn(), { sent: await asked() });
  await pAda.keyboard.press('Enter');
  await pAda.waitForSelector('[data-done="recovery-pass"]', { timeout: 15000 }).catch(() => {});
  const enterSent = Object.assign(await askOn(), { sent: await asked() });
  check('Add-ons: two taps on "Request it" leave its question open, Enter twice sends nothing and leaves it open too, and Enter once it has been up a moment sends the request',
    adaIn.ok && tapTwice.open && tapTwice.done === '' && enterAsk.open && enterAsk.sent === 0 && enterSent.done === 'recovery-pass' && enterSent.sent === 1, JSON.stringify({ tapTwice, enterAsk, enterSent }));
  await cAda.close();

  // Forgot password's two pages: Enter twice in the email box put "Enter the 6-digit code." on the code page before it was read.
  const cCode = await desk();
  const pCode = watch(await cCode.newPage());
  await pCode.goto(BASE + '/dev/blank?to=' + encodeURIComponent('#/forgot'));
  await pCode.waitForSelector('[data-form="forgot"] input[name="email"]');
  await pCode.fill('[data-form="forgot"] input[name="email"]', 'ada.addon@example.com');
  await settled(pCode);
  await pCode.press('[data-form="forgot"] input[name="email"]', 'Enter');
  await wait(150);
  await pCode.keyboard.press('Enter');
  await wait(700);
  const codePage = await pCode.evaluate(() => ({ h1: document.querySelector('h1').textContent, error: (document.querySelector('.form-error') || {}).textContent || '', focus: (document.activeElement || {}).name || '' }));
  await pCode.keyboard.press('Enter');
  await wait(300);
  const codeAsked = await pCode.evaluate(() => (document.querySelector('.form-error') || {}).textContent || '');
  check('Forgot password: Enter twice in the email box opens the code page with no error on it; Enter there afterward asks for the code',
    codePage.h1 === 'Check your email' && codePage.error === '' && codePage.focus === 'code' && codeAsked === 'Enter the 6-digit code.', JSON.stringify({ codePage, codeAsked }));
  await cCode.close();
  }

  // Remote people's shirts (Kevin, 12/27/2026: "ask remote people their address at sign up and give them an option between
  // pick up at the gym or shipping. As long as it's a US address we won't charge them extra"; outside the US, "tell them to
  // contact us for options"). A sign-up kept on a phone from before it was asked goes back to About once, from Review.
  {
  const HOW = 'How do you want your shirt?', LINE = '123 Main St, Apt 4, Louisville, CO 80027';
  const cShip = await phone();
  const pShip = watch(await cShip.newPage());
  const shipCells = async (email) => { const r = await row(email); return [r['Shirt Delivery'], r['Shipping Address']].join('|'); };
  const shipDraft = { gym: 'okc', memberType: 'remote', payment: 'card', first: 'Shay', last: 'Shipper', phone: '(303) 555-0123', email: 'shay.ship@example.com', shirt: 'tee', size: 'M', goal: 'health', plan: 'recommended', sleepHours: 7,
    track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, other: [''], coaches: [] };
  const openDraft = async (more, hash) => {
    await pShip.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await pShip.waitForSelector('[data-type="remote"]');
    await pShip.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, shipDraft, more));
    await pShip.goto(BASE + '/?gym=okc&restored=ship' + more.email + hash);
  };
  const about = () => pShip.evaluate(() => ({
    hash: location.hash, choices: Array.from(document.querySelectorAll('[data-act="delivery"]')).map((e) => e.textContent + ':' + e.getAttribute('aria-pressed')).join('|'),
    errors: Array.from(document.querySelectorAll('.delivery .error')).map((e) => e.textContent).join('|'), boxes: Array.from(document.querySelectorAll('.ship-to [data-field]')).map((e) => e.dataset.field).join(','),
    text: (document.querySelector('.delivery') || {}).textContent || '', mail: Array.from(document.querySelectorAll('.ship-abroad a')).map((a) => a.getAttribute('href')).join(','),
    states: document.querySelectorAll('[data-field="state"] option[value=""] ~ option').length, overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  await openDraft({ email: 'shay.ship@example.com' }, '#/join/review');
  await pShip.waitForSelector('.review-sec [data-field="password"], [data-field="password"]');
  const shipOldReview = await pShip.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /^Shirt delivery/.test(t)) || '');
  await pShip.fill('[data-field="password"]', 'koda2027');
  await pShip.click('[data-act="next"]');
  await pShip.waitForSelector('[data-act="delivery"]');
  const shipAsked = await about();
  check('remote sign-up: three ways to get the shirt under the size, none picked; one saved before this was asked goes from Review back to them',
    /Choose how you want your shirt/.test(shipOldReview) && /#\/join\/about/.test(shipAsked.hash) && shipAsked.text.indexOf(HOW) === 0 && shipAsked.choices === 'Pick up at Koda OKC:false|Ship it to meFree to a US address:false|I’m outside the US:false' && shipAsked.boxes === '', JSON.stringify({ shipOldReview, shipAsked }));
  await pShip.click('[data-act="next"]');
  await wait(300);
  const shipNone = await about();
  await pShip.click('[data-act="delivery"][data-val="abroad"]');
  const shipAbroad = await about();
  await pShip.click('[data-act="delivery"][data-val="ship"]');
  await wait(700);
  await pShip.click('[data-act="next"]');
  await wait(300);
  const shipEmpty = await about();
  check('…Continue needs one; outside the US says to email the gym and takes no address; Ship it to me needs the address',
    shipNone.errors === 'Choose how you want your shirt.' && /#\/join\/about/.test(shipNone.hash) && shipAbroad.boxes === '' && /^mailto:.+@/.test(shipAbroad.mail) && /Email .+@.+ and we’ll go over your options\./.test(shipAbroad.text) &&
    shipEmpty.boxes === 'street,apt,city,state,zip' && shipEmpty.states === 51 && shipEmpty.errors === 'Enter your street address.|Enter your city.|Choose your state.|Enter your ZIP code: 5 digits, or ZIP+4.' && /Free to a US address/.test(shipEmpty.text) && shipEmpty.overflow <= 0, JSON.stringify({ shipNone, shipAbroad, shipEmpty }));
  await pShip.fill('[data-field="street"]', '123 Main St.');
  await pShip.fill('[data-field="apt"]', 'Apt 4');
  await pShip.fill('[data-field="city"]', 'Louisville');
  await pShip.selectOption('[data-field="state"]', 'CO');
  await pShip.fill('[data-field="zip"]', '8002');
  await pShip.click('[data-act="next"]');
  await wait(300);
  const shipZip = await about();
  await pShip.fill('[data-field="zip"]', '80027');
  await pShip.screenshot({ path: path.join(OUT, 'remote-shirt-about.png'), fullPage: true });
  if (!(await pShip.inputValue('[data-field="password"]'))) await pShip.fill('[data-field="password"]', 'koda2027');
  await pShip.click('[data-act="next"]');
  await pShip.waitForSelector('.review-sec');
  const shipReview = await pShip.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /^Shirt delivery/.test(t)) || '');
  await pShip.click('[data-act="next"]');
  await pShip.waitForSelector('#sheet', { timeout: 15000 });
  await pShip.click('#sheet [data-act="close-sheet"]');
  await pShip.waitForSelector('.tabbar');
  const shipMail = (await get('/dev/emails')).filter((m) => /Shay|shay\.ship/.test(m.to + m.subject + m.htmlBody));
  const shayCells = await shipCells('shay.ship@example.com');
  check('remote sign-up, shipped: a short ZIP is caught, Review has the address, and it’s on the sheet on one line and in their own welcome email only; no card on Today',
    shipZip.errors === 'Enter your ZIP code: 5 digits, or ZIP+4.' && shipReview.indexOf('Shirt deliveryShip to ' + LINE) === 0 && shayCells === 'Ship|' + LINE &&
    shipMail.some((m) => m.to === 'shay.ship@example.com' && m.htmlBody.indexOf('Your shirt ships to: ' + LINE + '.') > 0) && !shipMail.some((m) => m.to !== 'shay.ship@example.com' && /123 Main/.test(m.htmlBody + m.body)) && !(await pShip.$('.shirt-ask')),
    JSON.stringify({ shipZip: shipZip.errors, shipReview, shayCells, mails: shipMail.map((m) => m.to) }));
  // Their Profile: the address back in its boxes, then a change.
  await pShip.goto(asUrl('shay.ship@example.com', '#/profile'));
  await pShip.waitForSelector('a[href="#/edit/delivery?from=profile"]');
  const shipRow = await pShip.textContent('a[href="#/edit/delivery?from=profile"]');
  await pShip.click('a[href="#/edit/delivery?from=profile"]');
  await pShip.waitForSelector('[data-field="street"]');
  const shipBoxes = await pShip.$$eval('.ship-to [data-field]', (els) => els.map((e) => e.value).join('|'));
  await pShip.click('[data-act="delivery"][data-val="abroad"]');
  await pShip.click('[data-act="save-edit"]');
  await pShip.waitForSelector('#gymRow');
  const shipMoved = await pShip.textContent('a[href="#/edit/delivery?from=profile"]');
  check('the Profile shows where the shirt ships, opens with the address in its boxes, and a change saves (the address goes)',
    shipRow.indexOf('Shirt deliveryShip to ' + LINE) === 0 && shipBoxes === '123 Main St|Apt 4|Louisville|CO|80027' && /^Shirt deliveryOutside the USEmail .+@.+ and we’ll go over your options\./.test(shipMoved) && (await shipCells('shay.ship@example.com')) === 'Outside US|', JSON.stringify({ shipRow, shipBoxes, shipMoved }));

  // Pick up, all the way from the landing's choice of type.
  await openDraft({ email: 'pip.pickup@example.com', first: 'Pip' }, '#/join/about');
  await pShip.waitForSelector('[data-act="delivery"]');
  await pShip.fill('[data-field="password"]', 'koda2027');
  await pShip.click('[data-act="delivery"][data-val="pickup"]');
  for (let i = 0; i < 8 && !(await pShip.$('.review-sec')); i++) { await pShip.click('[data-act="next"]'); await wait(300); }
  const pipReview = await pShip.evaluate(() => Array.from(document.querySelectorAll('.review-row')).map((r) => r.textContent).find((t) => /^Shirt delivery/.test(t)) || '');
  await pShip.click('[data-act="next"]');
  await pShip.waitForSelector('#sheet', { timeout: 15000 });
  check('remote sign-up, picked up: Review and the sheet say so, with no address', pipReview.indexOf('Shirt deliveryPick up at Koda OKC') === 0 && (await shipCells('pip.pickup@example.com')) === 'Pick up|', pipReview);

  // Someone who signed up before it was asked: the card on Today until they answer. A member never sees it.
  const askers = [];
  for (const [first, memberType] of [['Una', 'remote'], ['Uma', 'remote'], ['Mel', 'member']]) askers.push((await api({ action: 'register', gym: 'okc', memberType, payment: memberType === 'remote' ? 'card' : '', first, last: 'Unasked', email: first.toLowerCase() + '.unasked@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: GYM_SETUP })).ok);
  const askCard = () => pShip.evaluate(() => { const c = document.querySelector('.shirt-ask'); return c ? { text: c.textContent, links: Array.from(c.querySelectorAll('a')).map((a) => a.getAttribute('href')).join(','), overflow: document.documentElement.scrollWidth - innerWidth } : null; });
  await pShip.goto(asUrl('mel.unasked@example.com', '#/today'));
  await pShip.waitForSelector('.tabbar');
  await wait(400);
  const melCard = await askCard();
  await pShip.goto(asUrl('una.unasked@example.com', '#/today'));
  await pShip.waitForSelector('.shirt-ask');
  const unaCard = await askCard();
  await pShip.screenshot({ path: path.join(OUT, 'remote-shirt-card.png') });
  await pShip.click('[data-act="shirt-pickup"]');
  await pShip.waitForFunction(() => !document.querySelector('.shirt-ask'), null, { timeout: 15000 });
  const unaCells = await shipCells('una.unasked@example.com');
  await pShip.reload();
  await pShip.waitForSelector('.tabbar');
  await wait(400);
  check('a remote person who hasn’t said gets the card on Today; Pick up saves right there and it’s gone for good; a member has none',
    askers.every(Boolean) && melCard === null && unaCard.text === HOW + 'Pick it up at your gym, or we’ll ship it to you. Shipping to a US address is free.Pick up at Koda OKCShip it to meI’m outside the US' && unaCard.links === '#/edit/delivery?pick=ship,#/edit/delivery?pick=abroad' && unaCard.overflow <= 0 &&
    unaCells === 'Pick up|' && !(await pShip.$('.shirt-ask')), JSON.stringify({ askers, melCard, unaCard, unaCells }));
  await pShip.goto(asUrl('uma.unasked@example.com', '#/today'));
  await pShip.waitForSelector('.shirt-ask');
  await pShip.click('.shirt-ask a[href$="pick=ship"]');
  await pShip.waitForSelector('[data-field="street"]');
  await pShip.fill('[data-field="street"]', '9 Elm Ave');
  await pShip.fill('[data-field="city"]', 'Tulsa');
  await pShip.selectOption('[data-field="state"]', 'OK');
  await pShip.fill('[data-field="zip"]', '74104-1234');
  await pShip.click('[data-act="save-edit"]');
  await pShip.waitForSelector('.tabbar');
  await wait(400);
  check('…and Ship it to me opens the address, saves it and goes back to Today without the card', /#\/today/.test(pShip.url()) && !(await pShip.$('.shirt-ask')) && (await shipCells('uma.unasked@example.com')) === 'Ship|9 Elm Ave, Tulsa, OK 74104-1234', pShip.url());
  // Shirts ordered: nothing to ask or change any more.
  await get('/dev/cell?email=una.unasked%40example.com&col=' + encodeURIComponent('Shirt Delivery') + '&value=');
  const orderedOn = (await api({ action: 'adminSetup', key: ADMINKEY, settings: { shirt_changes_until: '2026-01-01' } })).ok;
  await pShip.goto(asUrl('una.unasked@example.com', '#/today'));
  await pShip.waitForSelector('.tabbar');
  await wait(400);
  const orderedCard = await askCard();
  await pShip.goto(asUrl('uma.unasked@example.com', '#/profile'));
  await pShip.waitForSelector('#deliveryRow');
  const orderedRow = await pShip.textContent('#deliveryRow');
  check('once shirts are ordered: no card, and the Profile’s delivery is locked with the size', orderedOn && orderedCard === null && /^Shirt deliveryShip to 9 Elm Ave.*Need a change\? Email us\.$/.test(orderedRow) && !(await pShip.$('a[href^="#/edit/delivery"]')), JSON.stringify({ orderedOn, orderedCard, orderedRow }));
  await api({ action: 'adminSetup', key: ADMINKEY, settings: { shirt_changes_until: '' } });
  await cShip.close();
  }

  // A nutrition plan's preview (Kevin, 12/27/2026: "Let's add a preview button to the nutrition plans when signing up."), on
  // the narrowest phone: what's in each one, the list scrolls with both buttons in reach, and looking never picks a plan.
  {
  const cPeek = await browser.newContext({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pPeek = watch(await cPeek.newPage());
  const peekDraft = { gym: 'okc', memberType: 'member', first: 'Pru', last: 'Viewer', phone: '(303) 555-0123', email: 'pru.view@example.com', shirt: 'tee', size: 'M', goal: 'health', plan: '', sleepHours: 7,
    track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, other: [''], coaches: [] };
  await pPeek.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await pPeek.waitForSelector('[data-type="member"]');
  await pPeek.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), peekDraft);
  await pPeek.goto(BASE + '/?gym=okc&restored=peek#/join/details');
  await pPeek.waitForSelector('[data-act="plan-preview"]');
  const peek = () => pPeek.evaluate(() => {
    const box = document.querySelector('.plan-sheet'), body = document.querySelector('.plan-sheet-body');
    const inView = (n) => { const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && r.height >= 40; };
    return {
      picked: Array.from(document.querySelectorAll('[data-act="plan"][aria-pressed="true"]')).map((e) => e.dataset.plan).join(), wide: document.documentElement.scrollWidth - innerWidth,
      open: !!box, title: box ? document.getElementById(box.getAttribute('aria-labelledby')).textContent : '', dialog: !!box && box.getAttribute('role') === 'dialog' && box.getAttribute('aria-modal') === 'true',
      text: body ? body.textContent.replace(/\s+/g, ' ') : '', scrolls: !!body && body.scrollHeight > body.clientHeight, sideways: body ? body.scrollWidth - body.clientWidth : 0,
      buttons: box ? Array.from(box.querySelectorAll('.plan-sheet-foot button')).map((b) => b.textContent + ':' + inView(b)).join('|') : '', inside: !!box && box.contains(document.activeElement),
      focus: document.activeElement.dataset.act + ':' + (document.activeElement.dataset.id || document.activeElement.dataset.plan || ''), hash: location.hash,
    };
  });
  const seen = {};
  const peekIds = await pPeek.$$eval('[data-act="plan-preview"]', (els) => els.map((e) => e.dataset.id));
  const peekNames = await pPeek.$$eval('[data-act="plan-preview"]', (els) => els.every((e) => /^Preview ./.test(e.getAttribute('aria-label')) && e.textContent === 'Preview' && !e.closest('[data-act="plan"]')));
  await pPeek.screenshot({ path: path.join(OUT, 'plan-cards-320.png'), fullPage: true });
  for (const id of peekIds) {
    await pPeek.click('[data-act="plan-preview"][data-id="' + id + '"]');
    await pPeek.waitForSelector('.plan-sheet');
    await wait(300); // (it has slid up)
    seen[id] = await peek();
    if (id === 'recommended') { await pPeek.screenshot({ path: path.join(OUT, 'plan-preview-320.png') }); }
    await settled(pPeek);
    await pPeek.click('.plan-sheet [data-act="close-sheet"]');
    seen[id].after = await peek();
  }
  const each = Object.values(seen);
  check('every plan has a Preview button of its own; at 320 px each opens a named dialog with both buttons in view and nothing off the side, and closing it picks nothing and puts the focus back',
    peekNames && peekIds.length === 7 && each.every((x) => x.open && x.dialog && x.title && x.buttons === 'Choose this plan:true|Close:true' && x.inside && x.picked === '' && x.wide <= 0 && x.sideways <= 0) &&
    peekIds.every((id) => { const a = seen[id].after; return !a.open && a.picked === '' && a.focus === 'plan-preview:' + id; }), JSON.stringify(seen).slice(0, 1500));
  check('the previews say what each plan is: food lists that scroll, the other plans’ own words (no coach of "yours" at a gym with none listed) with what every plan avoids, and one line for Other',
    /Build every meal from the approved list/.test(seen.recommended.text) && /Oatmeal/.test(seen.recommended.text) && /Not approved/.test(seen.recommended.text) && /Avoid on every plan/.test(seen.recommended.text) && seen.recommended.scrolls &&
    /^Recommended Plan with specific modifications ?You’ll write your own changes when you choose this plan\./.test(seen.modified.text) && /Oatmeal/.test(seen.modified.text) && /Not approved/.test(seen.modified.text) && /In moderation/.test(seen.plant.text) && /Same principles, built around plant proteins/.test(seen.plant.text) && /whole30\.com/.test(seen.whole30.text) && /Animal foods only/.test(seen.carnivore.text) &&
    /daily protein, carb and fat targets/.test(seen.macros.text) && ['macros', 'whole30', 'carnivore'].every((id) => /No alcohol of any kind/.test(seen[id].text)) && !/your coach/i.test(seen.macros.text + seen.carnivore.text) &&
    seen.other.text === 'OtherA plan of your own. You’ll tell us about it in a line.', JSON.stringify([seen.other.text, seen.macros.text]));
  // The keyboard: Enter opens it, Tab stays in it both ways, Escape closes it, and Choose this plan picks it.
  await pPeek.focus('[data-act="plan-preview"][data-id="plant"]');
  await pPeek.keyboard.press('Enter');
  await pPeek.waitForSelector('.plan-sheet');
  const tabs = [];
  for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab']) { await pPeek.keyboard.press(key); tabs.push(await pPeek.evaluate(() => (document.activeElement.closest('.plan-sheet') ? document.activeElement.dataset.act || 'list' : 'OUT'))); }
  await pPeek.keyboard.press('Escape');
  const escaped = await peek();
  await pPeek.keyboard.press('Enter');
  await pPeek.waitForSelector('.plan-sheet');
  await settled(pPeek);
  await pPeek.focus('[data-act="plan-choose"]');
  await pPeek.keyboard.press('Enter');
  const chose = await peek();
  check('by keyboard: Tab goes round inside the preview, Escape closes it with nothing picked, and Enter on Choose this plan picks it with the focus on its card',
    tabs.join() === 'list,plan-choose,close-sheet,list,close-sheet' && !escaped.open && escaped.picked === '' && escaped.focus === 'plan-preview:plant' && !chose.open && chose.picked === 'plant' && chose.focus === 'plan:plant', JSON.stringify({ tabs, escaped, chose }));
  // Two quick taps on Preview don't choose anything, two on Choose this plan don't go on a page, and the phone's Back takes the preview away.
  await settled(pPeek);
  await pPeek.click('[data-act="plan-preview"][data-id="carnivore"]');
  await pPeek.waitForSelector('.plan-sheet');
  await pPeek.evaluate(() => document.querySelector('[data-act="plan-choose"]').click());
  const hasty = await peek();
  await settled(pPeek);
  await wait(300);
  const chb = await pPeek.locator('[data-act="plan-choose"]').boundingBox(), chx = chb.x + chb.width / 2, chy = chb.y + chb.height / 2;
  await pPeek.touchscreen.tap(chx, chy);
  await wait(120);
  await pPeek.touchscreen.tap(chx, chy);
  await wait(300);
  const tapped = await peek();
  await pPeek.evaluate(() => { location.hash = '#/join/track'; });
  await pPeek.waitForSelector('[data-act="track"]');
  await pPeek.evaluate(() => { location.hash = '#/join/details'; });
  await pPeek.waitForSelector('[data-act="plan-preview"]');
  await pPeek.click('[data-act="plan-preview"][data-id="macros"]');
  await pPeek.waitForSelector('.plan-sheet');
  await pPeek.goBack();
  await wait(300);
  const backed = await peek();
  await pPeek.goBack(); // (nothing of the preview is left in the way: the next Back is the page before)
  await pPeek.waitForSelector('[data-act="track"]', { timeout: 5000 }).catch(() => {});
  const backTwice = await peek();
  check('a second tap never chooses a plan unread or skips a page; Back closes the preview and stays on the step, and Back again goes to the step before',
    hasty.open && hasty.picked === 'plant' && !tapped.open && tapped.picked === 'carnivore' && tapped.hash === '#/join/details' && !backed.open && backed.hash === '#/join/details' && backed.picked === 'carnivore' && backed.focus === 'plan-preview:macros' && backTwice.hash === '#/join/track',
    JSON.stringify({ hasty: [hasty.open, hasty.picked], tapped: [tapped.open, tapped.picked, tapped.hash], backed: [backed.open, backed.hash, backed.picked, backed.focus], backTwice: backTwice.hash }));
  // On the Profile the same list isn't saved until Save: Back on a preview, or its Close, keeps what was changed.
  await api({ action: 'register', gym: 'okc', memberType: 'member', first: 'Peg', last: 'Peeker', email: 'peg.peeker@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { nutrition: true, workout: true }, plan: 'recommended' } });
  const pPeg = watch(await cPeek.newPage());
  await pPeg.goto(asUrl('peg.peeker@example.com', '#/profile'));
  await pPeg.waitForSelector('a[href="#/edit/track"]');
  await pPeg.click('a[href="#/edit/track"]');
  await pPeg.waitForSelector('[data-act="track"][data-id="sleep"][data-val="1"]');
  await pPeg.click('[data-act="track"][data-id="sleep"][data-val="1"]');
  const pegNow = () => pPeg.evaluate(() => ({ open: !!document.querySelector('.plan-sheet'), hash: location.hash, sleep: (document.querySelector('[data-act="track"][data-id="sleep"][data-val="1"]') || { className: '' }).className }));
  const pegOn = (await pegNow()).sleep, pegSeen = [];
  for (const how of ['back', 'close']) {
    await pPeg.click('[data-act="plan-preview"][data-id="whole30"]');
    await pPeg.waitForSelector('.plan-sheet');
    await settled(pPeg);
    if (how === 'back') await pPeg.goBack(); else await pPeg.click('.plan-sheet [data-act="close-sheet"]');
    await wait(400);
    pegSeen.push(await pegNow());
  }
  await pPeg.goBack();
  await pPeg.waitForSelector('a[href="#/edit/track"]', { timeout: 5000 }).catch(() => {});
  check('Profile: closing a plan preview with the phone’s Back or its Close button stays on the page with the unsaved changes, and Back after that goes to the Profile',
    /is-on/.test(pegOn) && pegSeen.every((x) => !x.open && x.hash === '#/edit/track' && x.sleep === pegOn) && /#\/profile$/.test(pPeg.url()), JSON.stringify({ pegOn, pegSeen, url: pPeg.url() }));
  // "your coach" reads "a coach at your gym" where none are listed (OKC here): the health line under the habits, and a
  // skill session's words. Iron View keeps "your coach".
  const healthAt = {};
  for (const gym of ['ironview', 'okc']) {
    await pPeek.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=' + gym + '#/'));
    await pPeek.waitForSelector('[data-type="member"]');
    await pPeek.evaluate((d) => localStorage.setItem('res27.draft', JSON.stringify(d)), Object.assign({}, peekDraft, { gym, track: Object.assign({}, peekDraft.track, { finishers: true }) }));
    await pPeek.goto(BASE + '/?gym=' + gym + '&restored=health#/join/details');
    await pPeek.waitForSelector('.health-line');
    healthAt[gym] = await pPeek.textContent('.health-line');
  }
  await api({ action: 'register', gym: 'okc', memberType: 'member', first: 'Jo', last: 'Juggler', email: 'jo.juggler@example.com', phone: '303-555-0123', password: 'koda2027', shirt: 'tee', size: 'M', setup: { goal: 'health', track: { nutrition: true, workout: true, skill: true }, skill: 'Juggling', skillDays: [3], plan: 'recommended' } });
  await get('/dev/time?set=' + encodeURIComponent('2027-01-20T19:00:00-07:00')); // (a Wednesday)
  await pPeg.goto(asUrl('jo.juggler@example.com', '#/edit/days'));
  await pPeg.waitForSelector('.health-line');
  healthAt.signedIn = await pPeg.textContent('.health-line');
  await pPeg.goto(BASE + '/#/today');
  await pPeg.waitForSelector('#checklistCard [data-act="wo-open"][data-key="skill"]', { timeout: 15000 });
  await pPeg.click('#checklistCard [data-act="wo-open"][data-key="skill"]');
  await pPeg.waitForSelector('.wo-drill');
  const jugWords = await pPeg.textContent('#checklistCard');
  await get('/dev/time?set=' + encodeURIComponent('2026-12-28T10:00:00-07:00'));
  check('a gym with no coaches listed: the health line and a skill session say "a coach at your gym"; Iron View’s says "your coach"',
    /then your coach for swaps\.$/.test(healthAt.ironview) && [healthAt.okc, healthAt.signedIn].every((t) => /then a coach at your gym for swaps\.$/.test(t)) && /a coach at your gym can send you one/.test(jugWords) && /Ask a coach at your gym in the app/.test(jugWords) && !/your coach/i.test(jugWords), JSON.stringify(healthAt) + jugWords.slice(0, 900));
  await cPeek.close();
  }

  // The Recommended Plan with their own changes (Kevin, 12/27/2026: 'add an option for "specific modifications to resolutions
  // recommended plan" with a short answer box'): chosen with its text on the sign-up, shown back to them, and edited.
  {
  const MINE = 'Greek yogurt, and one coffee creamer a day', NEW_MINE = 'Greek yogurt only <b>';
  const cMod = await phone();
  const pMod = watch(await cMod.newPage());
  await pMod.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
  await pMod.waitForSelector('[data-type="member"]');
  await pMod.evaluate(() => localStorage.setItem('res27.draft', JSON.stringify({ gym: 'okc', memberType: 'member', first: 'Mo', last: 'Difier', phone: '(303) 555-0123', email: 'mo.difier@example.com', shirt: 'tee', size: 'M', goal: 'health', plan: '', sleepHours: 7,
    track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, other: [''], coaches: [] })));
  await pMod.goto(BASE + '/?gym=okc&restored=mods#/join/details');
  await pMod.waitForSelector('[data-plan="modified"]');
  const noBox = (await pMod.$('[data-field="planMods"]')) === null;
  await pMod.click('[data-act="plan-preview"][data-id="modified"]');
  await pMod.waitForSelector('.plan-sheet');
  await settled(pMod);
  await wait(300);
  await pMod.click('[data-act="plan-choose"]');
  await pMod.waitForSelector('[data-field="planMods"]');
  await settled(pMod);
  await pMod.click('[data-act="next"]');
  await wait(300);
  const modBox = await pMod.evaluate(() => { const b = document.querySelector('[data-field="planMods"]'); return { hash: location.hash, label: b.closest('label').textContent, max: b.maxLength, hint: b.placeholder, bad: b.classList.contains('is-invalid'), under: b.closest('label').previousElementSibling.querySelector('[data-plan]').dataset.plan }; });
  check('Recommended with modifications: its box comes up right under it once it’s chosen, and it’s needed to go on',
    noBox && modBox.hash === '#/join/details' && modBox.label === 'What are your modifications?Tell us your modifications.' && modBox.max === 300 && modBox.hint === 'Example: I’m keeping Greek yogurt and one coffee creamer a day' && modBox.bad && modBox.under === 'modified', JSON.stringify(modBox));
  await pMod.fill('[data-field="planMods"]', MINE);
  await pMod.screenshot({ path: path.join(OUT, 'plan-mods-signup.png'), fullPage: true });
  await pMod.reload();
  await pMod.waitForSelector('[data-field="planMods"]');
  const modKept = await pMod.inputValue('[data-field="planMods"]');
  await settled(pMod);
  await pMod.click('[data-act="next"]');
  await pMod.waitForFunction(() => !/details/.test(location.hash));
  for (let i = 0; i < 3 && !/review/.test(pMod.url()); i++) { await settled(pMod); await pMod.click('[data-act="next"]'); await wait(300); }
  await pMod.waitForSelector('.review-sec');
  const modReview = await pMod.textContent('.review-sec');
  await pMod.fill('[data-field="password"]', 'koda2027');
  await settled(pMod);
  await pMod.click('[data-act="next"]');
  await pMod.waitForSelector('#sheet', { timeout: 15000 });
  await settled(pMod);
  await pMod.click('[data-act="close-sheet"]');
  const modCells = async () => { const r = await row('mo.difier@example.com'); return [r['Nutrition Plan'], r['Plan Details']].join('|'); };
  const modRow = await modCells();
  check('…the text stays through a reload, is on Review, and is saved in Plan Details',
    modKept === MINE && modReview.indexOf('Nutrition: Recommended Plan with specific modificationsYour modifications: ' + MINE + 'Daily workout') >= 0 && modRow === 'Recommended Plan with specific modifications|' + MINE, JSON.stringify({ modKept, modReview, modRow }));
  const planPage = async () => {
    await pMod.goto(BASE + '/#/nutrition/mine');
    await pMod.waitForSelector('.plan-hero');
    return pMod.evaluate(() => ({ mine: (document.querySelector('.plan-mine') || {}).textContent || '', text: document.querySelector('#main').textContent, search: document.querySelector('[data-search]').dataset.search, wide: document.documentElement.scrollWidth - innerWidth }));
  };
  const profilePlan = async () => {
    await pMod.goto(BASE + '/#/profile');
    await pMod.waitForSelector('a[href="#/edit/track"]');
    return pMod.evaluate(() => Array.from(document.querySelectorAll('a[href="#/edit/track"]')).map((a) => a.textContent).find((t) => /^Nutrition plan/.test(t)) || '');
  };
  const modPlan = await planPage();
  await pMod.screenshot({ path: path.join(OUT, 'plan-mods-page.png') });
  const modProfile = await profilePlan();
  check('My plan shows their line over the Recommended food guide and its search, and the Profile shows it too',
    modPlan.mine === 'Your modifications: ' + MINE && /Oatmeal/.test(modPlan.text) && /Not approved/.test(modPlan.text) && modPlan.search === 'recommended' && modPlan.wide <= 0 && modProfile === 'Nutrition planRecommended Plan with specific modificationsYour modifications: ' + MINE, JSON.stringify({ mine: modPlan.mine, search: modPlan.search, modProfile }));
  await pMod.screenshot({ path: path.join(OUT, 'plan-mods-profile.png') });
  // The Profile: new words (kept as words), then away from it, and back to it (the box starts empty).
  const saveMods = async (id, words) => {
    await pMod.goto(BASE + '/#/edit/track');
    await pMod.waitForSelector('[data-plan="modified"]');
    if (id) await pMod.click('[data-act="plan"][data-plan="' + id + '"]');
    const had = await pMod.evaluate(() => (document.querySelector('[data-field="planMods"]') || {}).value);
    if (words !== undefined) await pMod.fill('[data-field="planMods"]', words);
    await pMod.click('[data-act="save-edit"]');
    await pMod.waitForFunction(() => /#\/profile/.test(location.hash), null, { timeout: 15000 });
    return { had, cells: await modCells() };
  };
  const edited = await saveMods('', NEW_MINE);
  const editedPage = await planPage();
  const away = await saveMods('recommended');
  const awayPage = await planPage();
  const again = await saveMods('modified', 'No dairy at all');
  check('the Profile edits the text, switches away from it (the text goes) and back to it with new text',
    edited.had === MINE && edited.cells.endsWith('|' + NEW_MINE) && editedPage.mine === 'Your modifications: ' + NEW_MINE && away.cells === 'Resolutions Recommended Plan|' && awayPage.mine === '' && again.had === '' && again.cells === 'Recommended Plan with specific modifications|No dairy at all', JSON.stringify({ edited, mine: editedPage.mine, away, again }));
  await cMod.close();
  }
  for (const [col] of ivPricing) await get('/dev/gym?gym=ironview&col=' + encodeURIComponent(col) + '&value=');

  // ---------------------------------------------------------------- 12/27/2026: sign-ups close by themselves
  {
  const closeSet = (await api({ action: 'adminSetup', key: ADMINKEY, settings: { registration_close: '2027-01-17' } })).ok;
  await get('/dev/gym?gym=okc&col=' + encodeURIComponent('Contact Email') + '&value=' + encodeURIComponent('hello.okc@example.com'));
  const cShut = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pShut = watch(await cShut.newPage());
  const front = async (at, q) => {
    await get('/dev/time?set=' + encodeURIComponent(at));
    await Promise.all([pShut.waitForResponse((r) => /\/api/.test(r.url())), pShut.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?' + q + '#/'))]);
    await wait(500);
    return pShut.evaluate(() => ({ choices: document.querySelectorAll('[data-act="choose-type"]').length, box: (document.querySelector('.l-choices') || {}).textContent || '', mail: (document.querySelector('.l-choices a[href^="mailto:"]') || {}).href || '' }));
  };
  const lastDay = await front('2027-01-17T23:58:00-07:00', 'gym=okc');
  const after = await front('2027-01-18T00:01:00-07:00', 'gym=okc');
  await pShut.screenshot({ path: path.join(OUT, 'signups-closed.png') });
  const afterIv = await front('2027-01-18T00:01:00-07:00', 'gym=ironview');
  check('registration_close: the front page takes sign-ups through the last day, then says they’re closed with that gym’s contact email',
    closeSet && lastDay.choices === 2 && after.choices === 0 && /^Sign-ups are closed\./.test(after.box) && after.mail === 'mailto:hello.okc@example.com' && afterIv.choices === 0 && /closed/.test(afterIv.box) && !!afterIv.mail && afterIv.mail !== after.mail, JSON.stringify({ closeSet, lastDay, after, afterIv }));
  const shutIn = await api({ action: 'login', email: 'mo.difier@example.com', password: 'koda2027' });
  await pShut.click('.l-choices a[href="#/signin"]');
  await pShut.waitForSelector('[data-field="signinEmail"], input[type="email"]');
  check('…and people already signed up sign in as before', shutIn.ok === true, shutIn.error);
  await cShut.close();
  await api({ action: 'adminSetup', key: ADMINKEY, settings: { registration_close: '' } });
  await get('/dev/gym?gym=okc&col=' + encodeURIComponent('Contact Email') + '&value=');
  }

  // ---------------------------------------------------------------- 12/31/2026: which address to add to their contacts
  {
  await get('/dev/time?set=' + encodeURIComponent('2027-01-05T10:00:00-07:00'));
  // A sign-up on a phone, from a draft with every answer in it: what the welcome sheet says.
  const joinOnPhone = async (first, email, file) => {
    const c = await phone();
    const p = watch(await c.newPage());
    await p.goto(BASE + '/dev/blank?to=' + encodeURIComponent('?gym=okc#/'));
    await p.waitForSelector('[data-type="member"]');
    await p.evaluate(([f, e]) => localStorage.setItem('res27.draft', JSON.stringify({
      gym: 'okc', memberType: 'member', first: f, last: 'Inbox', phone: '(303) 555-0123', email: e, shirt: 'tee', size: 'M', goal: 'health', plan: 'recommended', sleepHours: 7,
      track: { nutrition: true, workout: true, sleep: true, protein: false, hydration: false, finishers: false, skill: false, mobility: false, recovery: false, other: false }, other: [''], coaches: [],
    })), [first, email]);
    await p.goto(BASE + '/?gym=okc&restored=' + first + '#/join/review');
    await p.waitForSelector('[data-field="password"]');
    await p.fill('[data-field="password"]', 'koda2027');
    await p.click('[data-act="next"]');
    await p.waitForSelector('#sheet', { timeout: 20000 });
    await wait(300);
    const out = await p.evaluate(() => {
      const tip = document.querySelector('#sheet .mail-tip'), sheet = document.getElementById('sheet');
      const box = tip ? tip.getBoundingClientRect() : null;
      return { text: sheet.textContent, tip: tip ? tip.textContent : '', inside: !box || (box.left >= 0 && box.right <= window.innerWidth + 0.5 && tip.scrollWidth <= tip.clientWidth + 1), sideways: document.documentElement.scrollWidth > window.innerWidth + 1,
        before: !!tip && !!tip.nextElementSibling && /Tip:/.test(tip.nextElementSibling.textContent) };
    });
    if (file) await p.screenshot({ path: path.join(OUT, file) });
    await c.close();
    return out;
  };
  const plain = await joinOnPhone('Gia', 'gia.inbox@example.com');
  check('the fake Gmail sends the emails (the dev world as it starts): the welcome sheet names no address to add',
    /We sent a welcome email to gia\.inbox@example\.com\./.test(plain.text) && plain.tip === '' && !/contacts/.test(plain.text), JSON.stringify(plain).slice(0, 400));
  const resendOn = await get('/dev/resend?on=1');
  const tipped = await joinOnPhone('Hal', 'hal.inbox@example.com', 'welcome-mail-tip.png');
  const halMail = (await get('/dev/emails')).filter((m) => m.to === 'hal.inbox@example.com' || [].concat(m.to).join() === 'hal.inbox@example.com').pop() || {};
  check('with a provider sending them, the welcome sheet says which address to add to their contacts and what to do about spam, above the home-screen tip, inside a phone’s width; the welcome email says the same',
    resendOn.ok === true && tipped.tip === 'Daily emails: to make sure you get them, add resolutions@example.com to your contacts. If the welcome email went to spam or Promotions, move it to your inbox.' &&
    tipped.before && tipped.inside && !tipped.sideways && /We sent a welcome email to hal\.inbox@example\.com\. Don’t see it\? Check your spam folder\./.test(tipped.text) &&
    /To make sure you get the daily emails, add <b>resolutions@example\.com<\/b> to your contacts\. If this email landed in spam or Promotions, move it to your inbox\./.test(halMail.htmlBody || ''),
    JSON.stringify({ resendOn, tipped, mail: String(halMail.htmlBody || '').slice(-700) }).slice(0, 1400));
  // No welcome email went (here: welcome_email is off): the address still, without the line about finding that email in spam.
  const welcomeOff = (await api({ action: 'adminSetup', key: ADMINKEY, settings: { welcome_email: false } })).ok;
  const bare = await joinOnPhone('Ida', 'ida.inbox@example.com');
  check('…and when no welcome email went, the sheet still names the address, with no line about that email',
    welcomeOff && bare.tip === 'Daily emails: to make sure you get them, add resolutions@example.com to your contacts.' && /Bookmark this page/.test(bare.text) && !/We sent a welcome email/.test(bare.text) && bare.inside && !bare.sideways,
    JSON.stringify(bare).slice(0, 500));
  await api({ action: 'adminSetup', key: ADMINKEY, settings: { welcome_email: true } });
  await get('/dev/resend?off=1');
  }
  await browser.close();

  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed. Screenshots: ${OUT}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('E2E CRASH', e);
  process.exit(2);
});
