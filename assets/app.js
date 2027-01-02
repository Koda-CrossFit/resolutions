/* Koda Resolutions 2027 — member app. Plain JS, no build step.
   Talks to the hyrox Apps Script web app (type "res27"); on localhost it talks to dev/server.js. */
(function () {
  'use strict';

  var C = window.RES27_CONTENT;
  var PROD_API_URL = 'https://script.google.com/macros/s/AKfycbwWjHrhE6k3vVPDXD4qi3VLxZVAXMykAFIKocoUiq0BtXdv2XLy7Oo0GRfrP48fHytnyw/exec';
  var API_URL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '/api' : PROD_API_URL;
  var APP_VERSION = '1.15.0';

  /* ============================================================ small helpers */

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function localToday() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  /** The date in a time zone (America/Chicago, say) now, or at the time `ms`. */
  function zoneToday(tz, ms) {
    try {
      var v = {};
      new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms ? new Date(ms) : new Date()).forEach(function (p) { v[p.type] = p.value; });
      if (v.year && v.month && v.day) return v.year + '-' + v.month + '-' + v.day;
    } catch (e) { /* an old browser: the phone's own date */ }
    return localToday();
  }
  /** Today in Mountain time (or the day of the time `ms`): the server's day, which decides when a beta is over. */
  function mountainToday(ms) { return zoneToday('America/Denver', ms); }
  function keyDate(k) { var p = String(k).split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function addDays(k, n) { var d = keyDate(k); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function diffDays(a, b) { return Math.round((keyDate(b) - keyDate(a)) / 86400000); }
  function fmt(k, o) { return keyDate(k).toLocaleDateString('en-US', o || { weekday: 'short', month: 'short', day: 'numeric' }); }
  function fmtLong(k) { return fmt(k, { weekday: 'long', month: 'long', day: 'numeric' }); }
  function initials(p) { return ((p.first || '?')[0] + (p.last || '')[0] || '').toUpperCase(); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function goalInfo(id) { return C.goals.filter(function (x) { return x.id === id; })[0] || null; }
  function goalLabel(id) { var g = goalInfo(id); return g ? g.label : ''; }
  /** Whether a habit starts on Yes for this goal: nutrition, workout and sleep for every goal, plus the goal's own (12/7/2026). */
  function presetOn(goal, id) {
    var g = goalInfo(goal);
    return C.tracking.some(function (x) { return x.id === id && x.recommended; }) || !!(g && (g.preset || []).indexOf(id) >= 0);
  }
  /** The Other habit typed in for this goal ('' for a goal with none). */
  function presetOtherText(goal) { var g = goalInfo(goal); return g && presetOn(goal, 'other') ? String(g.presetOther || '') : ''; }

  // Finisher and mobility days (1.9.0). Kevin, 12/10/2026: "They should be able to pick how many days
  // per week they'd like to do and what days they will get put on. same with mobility work". A day is 1
  // (Monday) to 7 (Sunday), as on the server, and so are the usual days for someone who hasn't picked
  // (res27FillPicks_): finishers by how many a week, and mobility on the days between. Skill work days
  // (1.10.0, Kevin 12/14/2026: "give people a choice between 1-2 days of skills and pick which day they
  // want it to be on"): Tuesday and Friday until they pick.
  var DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var DAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  var FINISHER_DAYS = { 1: [3], 2: [1, 3], 3: [1, 3, 5] };
  var MOBILITY_DAYS = [2, 4];
  var SKILL_DAYS = [2, 5];
  var AREAS_MAX = 2; // "people should be able to choose more than 1" (Kevin, 12/10/2026)
  function weekdayOf(date) { return keyDate(date).getDay() || 7; }
  /** A list of days with each one once, in week order ([] when it isn't a list). */
  function cleanDays(list) {
    return (Array.isArray(list) ? list : []).map(Number).filter(function (n, i, all) { return DAY_SHORT[n - 1] && all.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
  }
  /** "Mon, Wed" */
  function daysText(days) { return days.map(function (n) { return DAY_SHORT[n - 1]; }).join(', '); }
  function areaLabel(id) { var x = C.mobilityAreas.filter(function (a) { return a.id === id; })[0]; return x ? x.label : ''; }
  function cleanAreas(list) { return (Array.isArray(list) ? list : []).filter(function (id, i, all) { return areaLabel(id) && all.indexOf(id) === i; }).slice(0, AREAS_MAX); }
  /** "Hips and quads + Ankles and calves" */
  function areasText(ids) { return ids.map(areaLabel).join('\u00a0+ '); } // (a no-break space: a line never starts with "+")
  /**
   * The areas in words typed before there were any to pick ("Hips and ankles"): the server's rule
   * (res27AreasFrom_), except that words that name none leave it to them.
   */
  function areasFrom(words) {
    var t = String(words || '').toLowerCase();
    return [
      ['shoulders', /shoulder|upper back|thoracic|t-?spine|overhead|front rack|wrist|\blats?\b|\bpecs?\b|chest|neck/],
      ['hips', /\bhips?\b|squat|quad|knee|groin|glute/],
      ['hamstrings', /hamstring|\bhams?\b|\bhamm(?:y|ies)\b/], // ("tight hammies", as on the server since its review, 12/11/2026)
      ['ankles', /ankle|\bcal(f|ves)\b|achilles/],
    ].map(function (x) { return { id: x[0], at: t.search(x[1]) }; }).filter(function (x) { return x.at >= 0; })
      .sort(function (a, b) { return a.at - b.at; }).slice(0, AREAS_MAX).map(function (x) { return x.id; });
  }

  // Habits of their own. Kevin, 12/10/2026: "let's make it so people can pick multiple of their own
  // additional habits" (one until 1.9.0). The server refuses a fourth.
  var OWN_MAX = 3;
  /**
   * Someone's own habits, cleaned: no blanks, no repeats (in any case or spacing), OWN_MAX at most.
   * Takes the boxes of a draft or a setup's `own`. Everything that reads them comes through here: each
   * place that had its own idea of the list was a way to lose one.
   */
  function ownList(list) {
    return (Array.isArray(list) ? list : []).map(function (h) {
      var text = h && typeof h === 'object' ? h.text : h;
      return String(text === null || text === undefined ? '' : text).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
    }).filter(function (text, i, all) {
      return text && all.slice(0, i).every(function (x) { return x.toLowerCase() !== text.toLowerCase(); });
    }).slice(0, OWN_MAX);
  }
  /** The same as the boxes to show for them: an empty one when there are none. */
  function ownBoxes(list) { var own = ownList(list); return own.length ? own : ['']; }
  /**
   * The Protein goal's range and example for a main focus (Kevin 12/9/2026): Performance and Muscle
   * Gain have their own, per pound of bodyweight (content.js `protein`); the others get the range for
   * most people who train, per pound of goal bodyweight.
   */
  function proteinGuide(goal) {
    var g = goalInfo(goal), r = g && g.protein;
    if (!r) return { aim: 'A good target for most people who train is about 0.7–1 g per pound of your goal bodyweight.', example: 'Example: a 180-lb goal works out to about 125–180 g a day.', eg: 140 };
    var grams = r.map(function (x) { return Math.round(180 * x / 5) * 5; });
    return { aim: 'For ' + g.label + ', aim for ' + r.join('–') + ' g per pound of bodyweight.', example: 'Example: 180 lb works out to about ' + grams.join('–') + ' g a day.', eg: grams[0] };
  }
  /**
   * Whether the challenge's first week is still ahead or under way. What we say is coming then (the
   * macro calculator, going over the protein numbers: Kevin 12/9/2026) isn't said to someone who
   * joins, or edits their checklist, later.
   */
  function firstWeekOpen() {
    var p = S.me && S.me.program;
    return diffDays(p ? p.start : S.config.startDate || '2027-01-11', p ? p.today : mountainToday()) < 7;
  }
  function planInfo(id) { return C.plans.filter(function (x) { return x.id === id; })[0] || null; }
  // The Recommended Plan with changes of their own (Kevin, 12/27/2026): the same food guide, and what they
  // wrote shown wherever the plan is. The server checks the same lengths (RES27_MODS_MIN and _MAX).
  var MODS_MIN = 3, MODS_MAX = 300;
  function guideOf(plan) { return plan === 'modified' ? 'recommended' : plan; }
  function modsText(s) { return s.track && s.track.nutrition && s.plan === 'modified' && s.planOther ? 'Your modifications: ' + s.planOther : ''; }
  function cleanMods(text) { return String(text || '').replace(/\s+/g, ' ').trim(); }
  function trackInfo(id) { return C.tracking.filter(function (x) { return x.id === id; })[0] || null; }
  /**
   * An address a sign-up can use: the server's rule for new addresses (res27CleanEmail_), so a typo
   * like "jess@gmail.com." or "john@gmail.com>" is caught here instead of getting in and making the
   * email service turn down that gym's whole morning email (review, 11/23/2026). One @, printable
   * ASCII only, none of , ; : < > ( ) [ ] \ ", no dot at the start or end of the name or two in a
   * row, and a domain of letters, digits and hyphens that ends in letters (.com, not .c0m).
   */
  function validEmail(e) {
    var email = String(e || '').trim().toLowerCase(), at = email.indexOf('@');
    if (email.length > 120 || !/^[^@]+@[^@]+$/.test(email) || /[^\x21-\x7e]|[,;:<>()[\]\\"]/.test(email)) return false;
    if (/^\.|\.\.|\.$/.test(email.slice(0, at))) return false;
    return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(email.slice(at + 1));
  }
  /**
   * A name as the server keeps it (res27CleanName_: "St.John" gets its space), and whether it has
   * something in it that the server refuses (res27NameHasLink_): a web or email address, or a phone
   * number, which would go out in the welcome email (1.7.1, Kevin 12/10/2026). The same patterns as
   * there, so nobody is stopped here for a name it would take, or let through with one it wouldn't.
   */
  var GLUED_INITIAL = /(^|[\s.,("“'‘\/&–-])([a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff]|st|ste|sta|dr|mr|mrs|ms|mt|ma|jr|sr)\.(?=[a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff](?:[a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff]|['’][a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff]{2})[a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff'’-]*(?:[\s.,)"”–]|$))/gi;
  var HIDDEN_CHARS = /[\u0080-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb]|\ud82f[\udca0-\udca3]|\ud834[\udd73-\udd7a]|[\udb40-\udb43][\udc00-\udfff]/g;
  var NAME_LINK = /:\/\/|www\.|@|\b(?:https?|ftp|file|news|tel|sms|callto|mailto|webcal|outlook|onenote|javascript):|\.[a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff]{2}|\d\.\d+\.\d/i;
  var ANY_DIGIT = /[0-9\u0660-\u0669\u06f0-\u06f9\u07c0-\u07c9\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f\u0de6-\u0def\u0e50-\u0e59\u0ed0-\u0ed9\u0f20-\u0f29\u1040-\u1049\u1090-\u1099\u17e0-\u17e9\u1810-\u1819\u1946-\u194f\u19d0-\u19d9\u1a80-\u1a89\u1a90-\u1a99\u1b50-\u1b59\u1bb0-\u1bb9\u1c40-\u1c49\u1c50-\u1c59\ua620-\ua629\ua8d0-\ua8d9\ua900-\ua909\ua9d0-\ua9d9\ua9f0-\ua9f9\uaa50-\uaa59\uabf0-\uabf9]/g;
  var NAME_RULE = 'Just a name here: no web links or phone numbers. After a period, add a space, like “St. John”.';
  function cleanName(v, max) {
    var tidy = function (t, n) { return String(t === null || t === undefined ? '' : t).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); };
    return tidy(tidy(v, 200).replace(GLUED_INITIAL, '$1$2. '), max);
  }
  function nameHasLink(name) {
    var plain = String(name || '').normalize('NFKC').replace(HIDDEN_CHARS, '').replace(/\u3002/g, '.');
    return NAME_LINK.test(plain) || (plain.match(ANY_DIGIT) || []).length > 6;
  }
  /** What's wrong with a name typed at sign-up: `blank` when there's none, the rule when it has a link in it, '' when it's fine. */
  function nameError(v, max, blank) {
    var name = cleanName(v, max);
    return !name ? blank : nameHasLink(name) ? NAME_RULE : '';
  }
  /**
   * A phone number as the server keeps it (res27CleanPhone_, the same rule: change them together),
   * "(303) 555-0123", or '' when it isn't one (1.13.0, Kevin 12/22/2026: "I'd like to have phone number
   * in the registration"). From outside the US and Canada it starts with + and the country code (but one
   * from around our gyms with a stray + and no 1 is still ours).
   */
  function cleanPhone(v) {
    var text = String(v === null || v === undefined ? '' : v).slice(0, 100).normalize('NFKC').replace(HIDDEN_CHARS, '').trim();
    if (text.length > 30 || !/^\+?[0-9\s().\/\u2010-\u2015\u2212-]+$/.test(text)) return '';
    var digits = text.replace(/[^0-9]/g, '');
    if (text.charAt(0) === '+' && digits.charAt(0) !== '1' && !/^(?:303|720|405|918)[2-9][0-9]{6}$/.test(digits)) return /^[2-9][0-9]{7,14}$/.test(digits) ? '+' + digits : '';
    if (digits.length === 11) digits = digits.replace(/^1/, '');
    return /^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(digits) ? '(' + digits.slice(0, 3) + ') ' + digits.slice(3, 6) + '-' + digits.slice(6) : '';
  }
  // Where a shirt ships to free (12/27/2026): the 50 states and DC.
  var STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];
  /**
   * A remote person's mailing address as the server keeps it (res27ShipPart_ and res27CleanShipping_, the
   * same rules: change them together): { line: '123 Main St, Apt 4, Louisville, CO 80027', errors }, with
   * line '' while a box needs fixing. No box keeps a comma or a period, so shipBoxes can take it apart.
   */
  function shipPart(v) {
    return String(v === null || v === undefined ? '' : v).slice(0, 200)
      .replace(/\s*[\u00bc-\u00be]/g, function (c) { return ' ' + { '\u00bc': '1/4', '\u00bd': '1/2', '\u00be': '3/4' }[c.slice(-1)]; })
      .normalize('NFKC').replace(HIDDEN_CHARS, '')
      .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/\b([a-z])\.(?=[a-z]\b)/gi, '$1')
      .replace(/[.,;\s\u0000-\u001f\u007f]+/g, ' ').trim();
  }
  function cleanShipping(d) {
    var street = shipPart(d.street), apt = shipPart(d.apt), city = shipPart(d.city);
    var state = shipPart(d.state).toUpperCase(), zip = /^([0-9]{5})(?:[ -]?([0-9]{4}))?$/.exec(shipPart(d.zip));
    var odd = /[^0-9a-z\u00c0-\u024f #'\/&()-]/i, letter = /[a-z\u00c0-\u024f]/i;
    var digits = function (s) { return s.replace(/[^0-9]/g, '').length; };
    var errors = {};
    if (!street) errors.street = 'Enter your street address.';
    else if (street.length > 80 || odd.test(street) || !letter.test(street) || digits(street) > 9) errors.street = 'Check your street address: just letters, numbers and # / -.';
    if (apt && (apt.length > 40 || odd.test(apt) || digits(apt) > 6)) errors.apt = 'Check your apt or unit: just letters, numbers and # / -.';
    if (!city) errors.city = 'Enter your city.';
    else if (city.length > 50 || odd.test(city) || !letter.test(city) || digits(city) > 2) errors.city = 'Check your city.';
    if (STATES.indexOf(state) < 0) errors.state = 'Choose your state.';
    if (!zip) errors.zip = 'Enter your ZIP code: 5 digits, or ZIP+4.';
    return { line: Object.keys(errors).length ? '' : [street, apt, city, state + ' ' + (zip[2] ? zip[1] + '-' + zip[2] : zip[1])].filter(Boolean).join(', '), errors: errors };
  }
  /** The boxes for an address that's saved (one typed on the sheet some other way goes in Street, to sort out). */
  function shipBoxes(line) {
    var text = String(line || '').trim(), m = /^(.+), ([A-Z]{2}) ([0-9]{5}(?:-[0-9]{4})?)$/.exec(text), parts = m ? m[1].split(', ') : [];
    if (parts.length < 2) return { street: text, apt: '', city: '', state: '', zip: '' };
    var city = parts.pop(), street = parts.shift();
    return { street: street, apt: parts.join(' '), city: city, state: m[2], zip: m[3] };
  }
  /** What's missing from how a remote person wants their shirt (12/27/2026): {} when it's all there. */
  function deliveryErrors(d) {
    if (!/^(pickup|ship|abroad)$/.test(d.delivery)) return { delivery: 'Choose how you want your shirt.' };
    return d.delivery === 'ship' ? cleanShipping(d).errors : {};
  }
  /** What a sign-up or a save sends for it. */
  function deliveryBody(d) {
    return d.delivery === 'ship' ? { delivery: 'ship', shipTo: { street: d.street, apt: d.apt, city: d.city, state: d.state, zip: d.zip } } : { delivery: d.delivery };
  }

  /**
   * An address typed to find an account that's already there (sign-in, Forgot password): the looser
   * check from before 11/23/2026, as on the server (res27LookupEmail_), so someone whose address got
   * in then can still sign in.
   */
  function emailLike(e) { var email = String(e || '').trim(); return email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email); }

  /**
   * The address someone most likely meant, when its domain looks like a slip in a common one
   * (12/27/2026: name@gmail.con went straight through, and that person never got an email). '' when it
   * looks right, or is just another domain. Kept to real slips, so nobody's own domain is questioned:
   *   - the ending: .con, .cmo, .vom… (none of them exists); .co, .cm and .om only after the bigger
   *     names, since those are real endings;
   *   - the bigger names one slip away: a letter left out, doubled, swapped with the next one, or the
   *     key beside it hit. The first letter has to be right (ymail.com, mail.com and email.com are real).
   */
  function emailFix(value) {
    var m = /^\s*([^\s@]+)@([^\s@]+?)\s*$/.exec(String(value || ''));
    if (!m) return '';
    var domain = m[2].toLowerCase(), dot = domain.indexOf('.'), name = domain.slice(0, dot), end = domain.slice(dot + 1);
    if (dot < 1) return '';
    // Each domain, and how much of it is checked: 3 the ending and the spelling, 2 the ending (.co too), 1 only endings that don't exist.
    var known = { 'gmail.com': 3, 'yahoo.com': 3, 'hotmail.com': 3, 'outlook.com': 3, 'icloud.com': 3, 'comcast.net': 3, 'sbcglobal.net': 3, 'aol.com': 2, 'msn.com': 2, 'live.com': 1, 'me.com': 1, 'att.net': 1, 'cox.net': 1 };
    if (known[domain]) return '';
    var ends = { com: /^(con|cmo|ocm|vom|xom|cim|cpm|ckm|comm|coom|ccom|conm|comn|cop|c0m)$/, net: /^(ney|ner|nte|ent|nett|neet|nnet|met)$/ };
    var keys = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    var beside = function (a, b) {
      return keys.some(function (row, r) {
        var i = row.indexOf(a), up = keys[r + 1] || '', at = row.indexOf(b), below = up.indexOf(b);
        return i >= 0 && ((at >= 0 && Math.abs(at - i) === 1) || (below >= 0 && (below === i || below === i - 1)));
      });
    };
    var near = function (a, b) { return beside(a, b) || beside(b, a); };
    var slip = function (typed, right) {
      if (typed.charAt(0) !== right.charAt(0)) return false;
      for (var i = 1; i <= right.length; i++) {
        var head = right.slice(0, i), at = right.charAt(i), tail = right.slice(i + 1);
        if (at && typed === head + tail) return true; // left out
        if (tail && typed === head + tail.charAt(0) + at + tail.slice(1)) return true; // two swapped
        var got = typed.charAt(i);
        if (at && typed === head + got + tail && near(got, at)) return true; // the key beside it
        if (typed === head + got + at + tail && (got === at || got === head.slice(-1) || near(got, head.slice(-1)) || (at && near(got, at)))) return true; // one extra
      }
      return false;
    };
    // (More than one slip, but common ones.)
    if (name === 'icould' || name === 'iclould') name = 'icloud';
    var hit = Object.keys(known).filter(function (k) {
      var right = k.split('.')[0], ending = k.split('.')[1], how = known[k];
      var endOk = end === ending || ends[ending].test(end) || (how > 1 && ending === 'com' && name === right && /^(co|cm|om)$/.test(end));
      return endOk && (name === right || (how === 3 && slip(name, right)));
    })[0];
    return hit ? m[1] + '@' + hit : '';
  }

  var store = {
    get: function (k, fallback) { try { var v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  // The beta test link (…/resolutions/?beta=1) is remembered on this phone; ?beta=0 forgets it.
  (function () {
    var m = /[?&]beta(?:=([^&#]*))?/.exec(location.search);
    if (!m) return;
    if (/^(0|off|false|no)$/i.test(m[1] || '')) store.del('res27.beta');
    else store.set('res27.beta', true);
  })();
  /**
   * The beta test's dates when a beta is open and this phone came in through the beta link, or
   * everyone who signs up joins it (beta_everyone in Settings). It ends by Mountain time's date, as
   * on the server: a phone whose midnight comes first still sees it on the last evening, and a page
   * left open (or a copy saved on an earlier visit) stops showing it once it's over.
   */
  function betaInfo() {
    var b = S.config && S.config.beta ? S.config.beta : null;
    if (!b || !(store.get('res27.beta', false) || b.everyone)) return null;
    return b.end < mountainToday() ? null : b;
  }
  function weeksText(days) { return days % 7 ? plural(days, 'day') : plural(days / 7, 'week'); }

  /* ============================================================ the six gyms (11/23/2026) */

  // Kevin, 11/23/2026: the challenge runs at all six Koda gyms, "at least" each in its own colors, with
  // leaderboards within each gym and between them. One app: the person's gym picks their colors,
  // coaches, ways to pay, videos and leaderboard. Ids are the keys; "The current website should be
  // Iron View's colors", so Iron View is the default.
  var GYM_DEFAULT = 'ironview';
  function gymDef(id) { return C.gyms.filter(function (g) { return g.id === id; })[0] || C.gyms[0]; }
  function lettersOf(v) { return String(v === null || v === undefined ? '' : v).toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  /** A gym's id from a link or a cell, as the server reads it: the id, short name or full name, any case ("okc", "OKC", "Koda OKC"). '' if it isn't one. */
  function gymIdOf(value) {
    var key = lettersOf(value), bare = key.replace(/^koda(?:crossfit)?/, '');
    if (!key) return '';
    var hit = C.gyms.filter(function (g) {
      var names = [lettersOf(g.id), lettersOf(g.short), lettersOf(g.name)];
      return names.indexOf(key) >= 0 || (bare && names.indexOf(bare) >= 0);
    })[0];
    return hit ? hit.id : '';
  }
  /**
   * Reads a gym out of a link however it arrives (12/27/2026): links shared on Facebook or Instagram, or
   * retyped, come back with parameters added (fbclid, igshid, utm_…), "=" or "&" encoded, capitals, a
   * slash on the end, a second "?", or the gym after the #. Returns { id, search, hash }: the gym ('' for
   * none, or one that isn't a gym) and the address tidied to ?gym=<id> with everything else kept.
   */
  function readGymLink(search, hash, idOf) {
    var id = '';
    // (A part that isn't a gym's stays as it was, in its place.)
    var gymOf = function (part) {
      var text = part.replace(/\+/g, ' ');
      try { text = decodeURIComponent(text); } catch (e) {}
      var m = /^\/?(?:amp;)?gym=([^&#?]*)/i.exec(text);
      return m ? idOf(m[1]) : '';
    };
    var tidy = function (text) {
      return text.split(/[?&]/).filter(function (part) {
        var gym = part && gymOf(part);
        if (gym && !id) id = gym;
        return part && !gym;
      });
    };
    var rest = tidy(search || ''), after = hash || '';
    if (!id && /gym/i.test(after)) {
      var parts = tidy(after.replace(/^#/, ''));
      if (id) {
        var page = parts.length && parts[0].charAt(0) === '/' ? parts.shift() : '';
        after = page || parts.length ? '#' + (page || '/') + (parts.length ? '?' + parts.join('&') : '') : '';
      }
    }
    if (!id) return { id: '', search: search || '', hash: hash || '' };
    if ((search || '').split(/[?&]/).indexOf('gym=' + id) >= 0 && (search || '').indexOf('?', 1) < 0) return { id: id, search: search, hash: after }; // (fine as it is)
    return { id: id, search: '?' + ['gym=' + id].concat(rest).join('&'), hash: after };
  }
  // The address is tidied once, as the page opens, so everything after this reads a plain ?gym=<id>.
  (function () {
    var was = readGymLink(location.search, location.hash, gymIdOf);
    if (!was.id || (was.search === location.search && was.hash === location.hash) || !window.history || !history.replaceState) return;
    try { history.replaceState(history.state, '', location.pathname + was.search + was.hash); } catch (e) {}
  })();
  /** The gym in this page's link (…/resolutions/okc/, which opens ?gym=okc: Kevin shares one link per gym); '' when there's none or it isn't a gym. */
  function linkGym() {
    return readGymLink(location.search, location.hash, gymIdOf).id;
  }
  // The link's gym is remembered on this phone (a later visit without it opens in the same colors).
  (function () { var id = linkGym(); if (id) store.set('res27.gym', id); })();
  /** The gym this phone remembers: the last link's, the one picked at sign-up, or the signed-in person's. */
  function rememberedGym() { return gymIdOf(store.get('res27.gym', '')); }
  /** Signed out, the gym someone came for: the link's, else the remembered one. '' on the plain link with nothing remembered. */
  function chosenGym() { return linkGym() || rememberedGym(); }
  /** After a pick on the sign-up, a ?gym= in the link follows it, so a reload or a home-screen copy opens in the same gym. */
  function setLinkGym(id) {
    if (!/[?&]gym=/.test(location.search) || !window.history || !history.replaceState) return;
    try { history.replaceState(history.state, '', location.pathname + location.search.replace(/([?&]gym=)[^&#]*/, '$1' + encodeURIComponent(id)) + location.hash); } catch (e) {}
  }

  /**
   * A gym: its colors and label from content.js, its details from the server's config (the Gyms tab:
   * name, address, coaches, ways to pay, price, contact email). A saved config from before the six
   * gyms only has Iron View's details: they were the top-level ones, and still are.
   */
  function gymInfo(id) {
    var def = gymDef(gymIdOf(id) || GYM_DEFAULT), c = (S && S.config) || DEFAULT_CONFIG;
    var live = (c.gyms || []).filter(function (g) { return g && g.id === def.id; })[0] || null;
    if (!live && def.id === GYM_DEFAULT) live = { coaches: c.coaches, venmo: c.venmo, zelle: c.zelle, cardUrl: c.cardUrl, remotePrice: c.remotePrice, contactEmail: c.contactEmail };
    live = live || {};
    return {
      id: def.id, short: def.short, label: def.label || def.name, swatch: def.swatch, tz: def.tz,
      name: live.name || def.name,
      city: live.city || def.city,
      address: typeof live.address === 'string' ? live.address : def.address || '',
      coaches: Array.isArray(live.coaches) ? live.coaches : [],
      // (1.11.0) Each head coach's assistants, by the head coach's name: { Riley: ['Avery B', 'Blake C'] }.
      assistants: live.assistants || {},
      // (The card checkout links are https only, like the PushPress and add-on links below: 1.10.0.
      // cardSpouseUrl, 1.11.0: the one for the spouse price.)
      venmo: live.venmo || '', zelle: live.zelle || '', cardUrl: httpsOnly(live.cardUrl), cardSpouseUrl: httpsOnly(live.cardSpouseUrl),
      remotePrice: live.remotePrice || c.remotePrice || 99,
      contactEmail: live.contactEmail || c.contactEmail || '',
      // (12/5/2026) A member's price, charged by the gym on the card on file in its Member Billing
      // system (Iron View: $99 in Zen Planner); 0 = members pay nothing here. Spouse Discount: % off.
      memberPrice: Number(live.memberPrice) || 0,
      memberBilling: live.memberBilling || '',
      spouseDiscount: Number(live.spouseDiscount) || 0,
      // (1.10.0, Kevin 12/8/2026) The gym's PushPress link for the $99, with a short note shown under
      // it; whether everyone there is one team; its optional add-ons. Safe defaults, and the links
      // checked again here: a phone may hold a config saved by an older page.
      // (1.15.0, Kevin 1/2/2027) Both are today's: the server changes them over on the gym's late sign-up day.
      payLink: httpsOnly(live.payLink), paySpouseLink: httpsOnly(live.paySpouseLink),
      payNote: String(live.payNote || '').trim().slice(0, 100),
      oneTeam: live.oneTeam === true,
      // (1.8.0) T-Shirts only: no tanks there (Koda Tulsa, Kevin 12/11/2026; Koda Native, 12/15/2026).
      teeOnly: live.teeOnly === true,
      addOns: cleanAddOns(live.addOns),
    };
  }
  /**
   * Whether people at this gym get a coach of their own (12/27/2026): only where the Gyms tab lists
   * coaches. Anywhere else nothing promises a match, and "your coach" reads "a coach at your gym"
   * (coachWords; the server does the same to each day's words: res27CoachWords_).
   */
  function hasCoaches(g) { return g.coaches.length > 0; }
  function coachWords(text, g) {
    return hasCoaches(g) ? String(text || '') : String(text || '').replace(/\b(y)our coach\b/gi, function (m, y) { return (y === 'Y' ? 'A' : 'a') + ' coach at your gym'; });
  }
  /** What a remote spot comes with, on the sign-up's price step. */
  function remoteLead(g) {
    return 'The full program from anywhere: daily coaching videos, your own checklist, nutrition guides, ' + (hasCoaches(g) ? 'a Koda coach and a team. ' : 'support from ' + esc(g.name) + '’s coaches and a team. ');
  }
  /** The sizes this gym's shirt comes in: its own at a T-Shirts-only gym, else the ones that style is made in (1.12.0). */
  function sizesFor(d, g) { var z = S.config.sizes; return (g.teeOnly && z.teeOnly) || z[d.shirt] || []; }
  /**
   * At a gym that does T-Shirts only there's no style to choose: the T-Shirt, and a tank picked before
   * loses its size (they're cut differently). So does anything in a size this gym's shirt isn't made in.
   * A style the server doesn't take (an older backend) is asked for again.
   */
  function fitShirt(d, g) {
    if (g.teeOnly ? d.shirt !== 'tee' : d.shirt && !S.config.sizes[d.shirt]) { d.shirt = g.teeOnly ? 'tee' : ''; d.size = ''; }
    if (d.size && sizesFor(d, g).indexOf(d.size) < 0) d.size = '';
  }
  /** Whether shirts are ordered (Settings shirt_changes_until has passed), so nobody's can change. */
  function shirtsOrdered() { return !!(S.config.shirtChangesUntil && localToday() > S.config.shirtChangesUntil); }
  /** A link the page may use: https only, no spaces or quotes ('' otherwise). */
  function httpsOnly(v) { var s = String(v || '').trim(); return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : ''; }
  /**
   * A gym's add-ons as the page uses them (1.10.0): a request one (sent on to the gym), a link one
   * (booked on another site) or one that's included (1.11.0: only shown, with no button). A link
   * add-on whose link isn't https is left out, never turned into a request; Who is Everyone unless it
   * says Members.
   */
  function cleanAddOns(list) {
    return (Array.isArray(list) ? list : []).filter(function (a) {
      return a && typeof a.key === 'string' && /^[a-z0-9-]{1,60}$/.test(a.key) && String(a.name || '').trim();
    }).map(function (a) {
      var kind = a.kind === 'link' || a.kind === 'included' ? a.kind : 'request';
      return {
        key: a.key, name: String(a.name).trim(), price: String(a.price || '').trim(), who: a.who === 'Members' ? 'Members' : 'Everyone',
        link: kind === 'link' ? httpsOnly(a.link) : '', kind: kind,
        button: kind === 'included' ? '' : String(a.button || '').trim() || (kind === 'link' ? 'Learn more' : 'Request it'),
        summary: String(a.summary || '').trim(),
        details: (Array.isArray(a.details) ? a.details : []).map(function (x) { return String(x || '').trim(); }).filter(Boolean).slice(0, 8),
      };
    }).filter(function (a) { return a.kind !== 'link' || a.link; });
  }
  /** The add-ons someone of this type can see at a gym, included ones first: Members-only ones are hidden from Remote people. */
  function addOnsFor(g, type) {
    var remote = type === 'remote' || type === 'Remote';
    var seen = g.addOns.filter(function (a) { return !(remote && a.who === 'Members'); });
    return seen.filter(isIncluded).concat(seen.filter(function (a) { return !isIncluded(a); }));
  }
  /** An add-on that comes with the challenge (Kevin, 12/9/2026: "just write that an inbody scan is included"). */
  function isIncluded(a) { return a.kind === 'included'; }
  // The most add-ons one sign-up can ask for: the server's RES27_ADDON_PICKS (it refuses more with
  // code 'addons', which would send them back to the step again and again: review, 12/8/2026).
  var ADDON_PICKS = 10;
  /** A sign-up's picked add-ons that are still offered to them (request ones only: nothing is recorded for a link), at most ADDON_PICKS. */
  function pickedAddOns(d) {
    var picked = d.addOns || [];
    return addOnsFor(gymInfo(d.gym), d.memberType).filter(function (a) { return a.kind === 'request' && picked.indexOf(a.key) >= 0; }).slice(0, ADDON_PICKS);
  }
  /** "a", "a and b", "a, b and c". */
  function andList(items) { return items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]; }
  /** Dollars as people write them: $99, or $49.50 when there are cents. */
  function money(n) { var v = Math.round((Number(n) || 0) * 100) / 100; return '$' + (v % 1 ? v.toFixed(2) : String(v)); }
  /**
   * What a sign-up owes, the same sum as the server's: a remote spot is the gym's remote price, a
   * member's its member price (0 where members pay nothing here), and a spouse who takes the gym's
   * spouse discount pays that much less, to the cent.
   */
  function priceFor(g, type, spouse) {
    var base = type === 'remote' || type === 'Remote' ? g.remotePrice : type === 'member' || type === 'Member' ? g.memberPrice : 0;
    if (!base) return 0;
    return spouse && g.spouseDiscount ? Math.round(base * (100 - g.spouseDiscount)) / 100 : base;
  }
  /**
   * Whether this sign-up has a price step: every remote one, and a member's at a gym that charges
   * members. Until the server's config is in, a member's too (2nd review, 12/5/2026): the defaults
   * or a copy saved before 1.9.0 say no gym charges members, which skipped Iron View's $99 and its
   * spouse question; the step shows Loading and drops out once the gym turns out not to charge.
   */
  function hasPriceStep(d) { return d.memberType === 'remote' || (d.memberType === 'member' && (!S.configOk || gymInfo(d.gym).memberPrice > 0)); }
  /** What a signed-up person owes: the price saved at sign-up, else (older rows) their gym's remote price. */
  function owed(p, g) { return Number(p && p.price) || (p && p.type === 'Remote' ? g.remotePrice : 0); }
  // The gym's card checkout link for someone who owes `due` (12/5/2026 review): its Card URL for the
  // full remote price, its Spouse Card URL (1.11.0) for the spouse price, since a checkout charges its
  // own amounts. Anyone else gets a secure link by email, as at a gym with no Card URL yet
  // (res27CardUrlFor_ on the server).
  function cardUrlFor(g, due) {
    if (!due || Number(due) === Number(g.remotePrice)) return g.cardUrl;
    return Number(due) === priceFor(g, 'remote', true) ? g.cardSpouseUrl : '';
  }
  /**
   * Which price to choose, when the gym's checkout page has both on it (the same link for both,
   * 1.11.0: Iron View's Zen Planner event lists $99 and $49.50): "choose the $49.50 price at
   * checkout". '' when there's nothing to choose, or no link for what they owe (res27CardPick_).
   */
  function cardPick(g, due) { return cardUrlFor(g, due) && g.cardUrl === g.cardSpouseUrl ? 'choose the ' + money(due || g.remotePrice) + ' price at checkout' : ''; }
  // The gym's PushPress link for someone of `type` who owes `due` (1.10.0 design review, 12/8/2026):
  // by the amount, since a PushPress page charges its own, as with cardUrlFor (res27PayLinkFor_ on the
  // server): its Pay Link for the gym's own price for the type, its Spouse Pay Link (1.15.0) for the
  // spouse price. '' otherwise: the gym sends a link. (The full price first: it's the same as the
  // spouse price at a gym with no discount.)
  function payLinkFor(g, type, due) {
    var full = type === 'Remote' || type === 'remote' ? g.remotePrice : type === 'Member' || type === 'member' ? g.memberPrice : 0;
    if (!g.payLink || !(Number(due) > 0)) return '';
    if (Number(due) === Number(full)) return g.payLink;
    return g.spouseDiscount && Number(due) === priceFor(g, type, true) ? g.paySpouseLink || '' : '';
  }
  /** The PushPress button: "Pay $99 in PushPress", or "Pay in PushPress" when the gym's Pay Note gives the real total (Downtown adds tax). link: payLinkFor's, for this person. */
  function pushPressButton(g, link, due, cls) {
    return '<a class="' + cls + '" href="' + esc(link) + '" target="_blank" rel="noopener" data-pushpress>' + icon('external', 'ico-sm') +
      esc(g.payNote ? 'Pay in PushPress' : 'Pay ' + money(due) + ' in PushPress') + '<span class="sr-only"> (opens in a new tab)</span></a>';
  }
  /** The gym's Pay Note in small text, under every PushPress line and button (and a card link's: cardNoteHtml). */
  function payNoteHtml(g) { return g.payNote ? '<span class="pay-note">' + esc(g.payNote) + '</span>' : ''; }
  /** Whether a signed-up person pays on their gym's card checkout page: they get its button. */
  function paysByLink(p, g) { return !!p && p.type === 'Remote' && !g.payLink && p.payment === 'Credit Card' && !!cardUrlFor(g, owed(p, g)); }
  /** For them, the gym's Pay Note (1.11.0: Iron View's says which form to fill in on its Zen Planner event). */
  function cardNoteHtml(p, g) { return paysByLink(p, g) ? payNoteHtml(g) : ''; }
  // Whether this sign-up takes the spouse discount: picked, offered at the gym, and something to
  // discount (a member where the gym takes nothing from members has no price step, so a choice left
  // over from another gym or a remote draft doesn't count; the server ignores it too).
  function spouseOn(d, g) { return !!(d.spouse && g.spouseDiscount && priceFor(g, d.memberType, false) > 0); }
  /** The system a gym charges members in, for "the card on file in your … account". */
  function billingName(g) { return g.memberBilling || g.name; }
  /**
   * The ways to pay a gym offers, in the app's order: its own Venmo and Zelle when it has them (never
   * another gym's, Kevin's rule for money), then a card at every gym. Kevin, 11/23/2026: "put a
   * placeholder for the card link, we'll add one later": until a gym's Card URL is in, its card
   * payers are told we'll email them a secure link (as Iron View's were before it had one). A gym
   * with a Pay Link takes it only in its PushPress (1.10.0, Kevin 12/8/2026).
   */
  function payMethods(g) {
    if (g.payLink) return ['pushpress'];
    var out = []; if (g.venmo) out.push('venmo'); if (g.zelle) out.push('zelle'); out.push('card'); return out;
  }
  /** A gym's address for a footer, without the ZIP; the city when there's none yet (Downtown). */
  function gymPlace(g) { return String(g.address || '').replace(/,?\s+\d{5}(?:-\d{4})?$/, '') || g.city; }
  /** A gym's two colors as a round chip (decorative: its name is always written next to it). */
  function swatchHtml(id, cls) {
    var s = gymDef(id).swatch || ['#0c1a2b', '#c9d1da'];
    return '<span class="gym-swatch' + (cls ? ' ' + cls : '') + '" style="--sw-a:' + esc(s[0]) + ';--sw-b:' + esc(s[1]) + '" aria-hidden="true"></span>';
  }

  /**
   * Whose colors the page shows. Signed in: the person's gym (on the Profile's gym picker, the one
   * being picked, as a preview). Signing up: the gym picked on its first step, which switches the
   * colors live. Otherwise the link's ?gym=, then the one this phone remembers, then Iron View.
   */
  function pageGym() {
    var r = route();
    if (S.token && S.me && S.me.person) {
      if (r.name === 'edit' && r.args[0] === 'gym' && S.edit && S.edit.d && gymIdOf(S.edit.d.gym)) return gymIdOf(S.edit.d.gym);
      return gymIdOf(S.me.person.gym) || GYM_DEFAULT;
    }
    if (S.token) return rememberedGym() || GYM_DEFAULT; // until the person loads: the gym this phone last showed them
    if (r.name === 'join' && gymIdOf(S.draft.gym)) return gymIdOf(S.draft.gym);
    return chosenGym() || GYM_DEFAULT;
  }
  /** Puts a gym's colors on the page (<html data-gym>, read by app.css), the browser bar and the tab title. */
  function applyGym(id) {
    var g = gymDef(id), root = document.documentElement;
    if (root.getAttribute('data-gym') !== g.id) root.setAttribute('data-gym', g.id);
    var color = (g.light && g.light['--navy-900']) || '#0c1a2b';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && meta.getAttribute('content') !== color) meta.setAttribute('content', color);
    // Iron View keeps its title; the other gyms' tabs and bookmarks say whose challenge it is.
    var title = g.id === GYM_DEFAULT ? 'Koda Resolutions 2027' : g.name + ' · Resolutions 2027';
    if (document.title !== title) document.title = title;
  }

  /* ============================================================ icons */

  var KX = '<svg class="kx" viewBox="0 0 2000 1118" aria-hidden="true"><polygon points="19,20 335,20 874,559 335,1098 19,1098 558,559"/><polygon points="585,20 901,20 1282,401 1664,20 1980,20 1440,559 1980,1098 1664,1098 1282,717 901,1098 585,1098 1125,559"/></svg>';
  function kx(cls) { return KX.replace('class="kx"', 'class="' + (cls || 'kx') + '"'); }
  var I = {
    today: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 9.5h18"/><path d="m9 15 2 2 4-4"/>',
    chart: '<path d="M5 20.5V12M12 20.5V4.5M19 20.5v-6"/>',
    plate: '<circle cx="12.5" cy="12" r="6.5"/><circle cx="12.5" cy="12" r="3"/><path d="M3 3.5v5.5a1.8 1.8 0 0 0 1.8 1.8M3 3.5v17M22 3.5c-1.6 1.6-2 3.7-2 6.3 0 2.2.7 3.2 2 3.2v7.5"/>',
    play: '<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2Z"/>',
    video: '<rect x="2.5" y="5" width="14" height="14" rx="3"/><path d="m16.5 10 5-3v10l-5-3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    chevR: '<path d="m9 5 7 7-7 7"/>',
    chevL: '<path d="m15 5-7 7 7 7"/>',
    chevD: '<path d="m5 9 7 7 7-7"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    flame: '<path d="M12 21c-4 0-7-2.7-7-6.6 0-3.5 2.6-5.6 4.4-7.9.4 2 1.3 3.2 2.6 3.9C12 7 12.6 4.6 15 2.5c.3 3.5 4 6 4 11.4 0 4.4-3 7.1-7 7.1Z"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M17 5.5h3v1.5a4 4 0 0 1-3.6 4M7 5.5H4v1.5a4 4 0 0 0 3.6 4"/>',
    drop: '<path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3Z"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>',
    dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
    bolt: '<path d="M13 2.5 4.5 13.5h6.5L10 21.5l9-11.5h-6.5L13 2.5Z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    stretch: '<path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1"/><path d="M20.5 4v4.5H16"/>',
    star: '<path d="m12 3.2 2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.4-4.2 6-.9L12 3.2Z"/>',
    spark: '<path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.6 2.6M15.4 15.4 18 18M6 18l2.6-2.6M15.4 8.6 18 6"/>',
    heart: '<path d="M12 20.5s-8-4.6-8-10.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 3.1c0 5.8-8 10.4-8 10.4Z"/>',
    leaf: '<path d="M5 19.5c0-9.5 6-14.5 15-14.5 0 9-5.5 15-14.5 15"/><path d="M5 19.5c3-4.2 6-6.7 9.5-8.2"/>',
    reset: '<path d="M3.5 12a8.5 8.5 0 1 0 2.8-6.3L3.5 8.3"/><path d="M3.5 3.5v4.8h4.8"/>',
    steak: '<path d="M15.5 4C11 4 4 7 4 13.5 4 18 7.5 20 11 20c5 0 9-4.5 9-10 0-3.5-1.8-6-4.5-6Z"/><circle cx="14.5" cy="9.5" r="2"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 9.5h18"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
    key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M16 7l3 3M13.8 9.2l2 2"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m14 6 4 4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.3-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"/>',
    card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    bank: '<path d="M3 9.5 12 4l9 5.5M4 21h16M5.5 10.5v7.5M9.5 10.5v7.5M14.5 10.5v7.5M18.5 10.5v7.5"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18M10.6 5.6c.5-.1.9-.1 1.4-.1 6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.5 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    shirt: '<path d="M8 3.5 3.5 6 5 10.5l2.5-1v11h9v-11l2.5 1L20.5 6 16 3.5c-.8 1.5-2.2 2.3-4 2.3s-3.2-.8-4-2.3Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    medal: '<circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 9.8 6 3h4l2 4.5L14 3h4l-2.5 6.8"/>',
    arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.2-2.5 3.8M12 17v.4"/>',
    book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5v-15Z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/>',
    scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8.5 9a4.5 4.5 0 0 1 7 0l-2 2.5h-3Z"/>',
    home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/>',
    protein: '<path d="M8 8h8l-.9 12.2a1.6 1.6 0 0 1-1.6 1.3h-3a1.6 1.6 0 0 1-1.6-1.3L8 8Z"/><path d="M8.6 8 9 4.4a1 1 0 0 1 1-.9h4a1 1 0 0 1 1 .9L15.4 8M8.7 12.5h6.6"/>',
    recovery: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="m9.6 4.6 2.4 1.9 2.4-1.9M9.6 19.4l2.4-1.9 2.4 1.9"/>',
  };
  /**
   * The challenge shirt's styles (1.12.0, Kevin 12/15/2026: "Include a very simple blank shirt/tank of
   * the 3 options"), each drawn plain in the color of the blank he picked: Comfort Colors 1717 in Ivory,
   * Next Level 1533 in White, American Apparel 307GD in Faded Cream. All at one scale from their size
   * charts, so the cropped one looks cropped. c: fabric, inside and shading, lines. d: inside of the neck,
   * back collar, body, side shading, front collar, seams.
   */
  var SHIRTS = {
    tee: { name: 'T-Shirt', art: { c: ['#f2eadf', '#dccfbd', '#b3a48d'], d: ['M48.8 7.2C54 9.4 66 9.4 71.2 7.2 69.6 14 65.8 18.8 60 18.8 54.2 18.8 50.4 14 48.8 7.2Z',
      'M48.8 7.2C54 9.4 66 9.4 71.2 7.2L70.2 10.8C65.5 12.8 54.5 12.8 49.8 10.8Z',
      'M45.4 8.8C39 12 31.5 13.6 25.6 16.4 19.8 19.2 17.4 24 15 29L6.6 46.4Q6 47.8 7.4 48.5L22 55.6Q23.4 56.2 24 54.8L27 48C27.5 66 27.2 86 27.2 104.2 27.2 105.4 27.6 105.9 28.8 106 39 107.4 81 107.4 91.2 106 92.4 105.9 92.8 105.4 92.8 104.2 92.8 86 92.5 66 93 48L96 54.8Q96.6 56.2 98 55.6L112.6 48.5Q114 47.8 113.4 46.4L105 29C102.6 24 100.2 19.2 94.4 16.4 88.5 13.6 81 12 74.6 8.8 72.6 17 67.5 22.6 60 22.6 52.5 22.6 47.4 17 45.4 8.8Z',
      'M27 48C29 60 31.5 66 31 80 30.6 92 32 100 33 106.4L28.8 106C27.6 105.9 27.2 105.4 27.2 104.2 27.2 86 27.5 66 27 48ZM93 48C91 60 88.5 66 89 80 89.4 92 88 100 87 106.4L91.2 106C92.4 105.9 92.8 105.4 92.8 104.2 92.8 86 92.5 66 93 48Z',
      'M45.4 8.8C47.4 17 52.5 22.6 60 22.6 67.5 22.6 72.6 17 74.6 8.8L71.2 7.2C69.6 14 65.8 18.8 60 18.8 54.2 18.8 50.4 14 48.8 7.2Z',
      'M25.6 16.4C29.4 24 30 36 27 48M94.4 16.4C90.6 24 90 36 93 48M8.3 43 25.4 51.3M111.7 43 94.6 51.3M27.2 102C39 103.4 81 103.4 92.8 102'] } },
    tank: { name: 'Ladies Tank', art: { c: ['#fdfdfe', '#d3d8df', '#a3acb8'], d: ['M46 6.4C51 10.6 69 10.6 74 6.4 73.4 14 67 22 66.4 33L53.6 33C53 22 46.6 14 46 6.4Z',
      '',
      'M40.8 7.6 46 6.4C46.4 20 50.5 31.4 60 31.4 69.5 31.4 73.6 20 74 6.4L79.2 7.6C78.6 19 81.5 28.6 88.6 33.4 88 44 86.2 52 87 62 87.8 72 91 81 91.6 90.4 92 98 80 106.6 60 106.6 40 106.6 28 98 28.4 90.4 29 81 32.2 72 33 62 33.8 52 32 44 31.4 33.4 38.5 28.6 41.4 19 40.8 7.6Z',
      'M31.4 33.4C33.6 44 37.6 52 36.6 63 35.6 74 33 84 34.6 98.6 30.4 96 28.2 93.4 28.4 90.4 29 81 32.2 72 33 62 33.8 52 32 44 31.4 33.4ZM88.6 33.4C86.4 44 82.4 52 83.4 63 84.4 74 87 84 85.4 98.6 89.6 96 91.8 93.4 91.6 90.4 91 81 87.8 72 87 62 86.2 52 88 44 88.6 33.4Z',
      '',
      'M44.2 6.9C44.8 21.6 49.2 33.6 60 33.6 70.8 33.6 75.2 21.6 75.8 6.9M32 36.2C40 30.6 43 20.4 42.6 7.2M88 36.2C80 30.6 77 20.4 77.4 7.2M29.6 94.4C32.4 99.6 43 103.4 60 103.4 77 103.4 87.6 99.6 90.4 94.4'] } },
    crop: { name: 'Cropped Muscle Tank', art: { c: ['#fcecd8', '#e8d1b1', '#c0a179'], d: ['M47.2 7.6C53 10.2 67 10.2 72.8 7.6 71 15 66.6 20 60 20 53.4 20 49 15 47.2 7.6Z',
      'M47.2 7.6C53 10.2 67 10.2 72.8 7.6L71.6 11.8C66 14.2 54 14.2 48.4 11.8Z',
      'M43.6 9.4C36 12.4 27 14 19.2 16.8Q16.8 17.7 17.3 20C19.6 31 23.4 41 28 50 29.4 60 29.4 71 29.4 82.4 29.4 83.6 29.8 84.1 31 84.2 41 85.4 79 85.4 89 84.2 90.2 84.1 90.6 83.6 90.6 82.4 90.6 71 90.6 60 92 50 96.6 41 100.4 31 102.7 20Q103.2 17.7 100.8 16.8C93 14 84 12.4 76.4 9.4 74.2 18.6 68.4 24.6 60 24.6 51.6 24.6 45.8 18.6 43.6 9.4Z',
      'M28 50C31.4 57 34.6 64 34.4 84.6L31 84.2C29.8 84.1 29.4 83.6 29.4 82.4 29.4 71 29.4 60 28 50ZM92 50C88.6 57 85.4 64 85.6 84.6L89 84.2C90.2 84.1 90.6 83.6 90.6 82.4 90.6 71 90.6 60 92 50Z',
      'M43.6 9.4C45.8 18.6 51.6 24.6 60 24.6 68.4 24.6 74.2 18.6 76.4 9.4L72.8 7.6C71 15 66.6 20 60 20 53.4 20 49 15 47.2 7.6Z',
      'M21.2 17.4C23.4 29 27 39 31.6 48.4M98.8 17.4C96.6 29 93 39 88.4 48.4M29.4 80.2C41 81.4 79 81.4 90.6 80.2'] } },
  };
  function shirtName(id) { return (SHIRTS[id] || SHIRTS.tee).name; }
  /**
   * What's off about someone's shirt at their gym, '' when nothing is: a tank from before it went to
   * T-Shirts only (1.8.0), or a size its shirt isn't made in, after they changed gyms (1.12.0) or once
   * that size isn't offered any more (12/27/2026).
   */
  function shirtNote(p, g) {
    if (g.teeOnly && isTank(p.shirt)) return g.name + ' is doing T-Shirts only.';
    var sizes = p.shirt ? sizesFor(p, g) : [];
    return p.size && sizes.length && sizes.indexOf(p.size) < 0 ? g.name + '’s ' + shirtName(p.shirt) + ' doesn’t come in ' + p.size + '.' : '';
  }
  function isTank(id) { return id === 'tank' || id === 'crop'; }
  function shirtArt(id) {
    var a = SHIRTS[id].art, shade = ' fill="' + a.c[1] + '"';
    var extra = [shade, '', '', shade + ' stroke="none" opacity=".38"', '', ' fill="none" stroke-width=".9" opacity=".7"'];
    return '<svg viewBox="4 2 112 108" fill="' + a.c[0] + '" stroke="' + a.c[2] + '" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
      a.d.map(function (d, i) { return d && '<path d="' + d + '"' + extra[i] + '/>'; }).join('') + '</svg>';
  }
  function icon(name, cls) {
    if (name === 'play') return '<svg class="' + (cls || 'ico') + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + I.play + '</svg>';
    return '<svg class="' + (cls || 'ico') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (I[name] || I.star) + '</svg>';
  }

  /* ============================================================ state */

  var DEFAULT_CONFIG = {
    programName: 'Koda Resolutions 2027', startDate: '2027-01-11', endDate: '2027-02-21', lengthDays: 42, registrationOpen: true,
    remotePrice: 99, venmo: '@kevin-schuetz-5', venmoUrl: 'https://venmo.com/u/kevin-schuetz-5', zelle: 'kodaironview@gmail.com', cardUrl: '',
    coaches: ['Kevin', 'Riley', 'Jamie', 'Maggie'], contactEmail: 'kodaironview@gmail.com', siteUrl: '', cookbookUrl: '', mailFrom: '',
    sizes: { tee: ['S', 'M', 'L', 'XL', '2XL'], tank: ['XS', 'S', 'M', 'L', 'XL', '2XL'], crop: ['S', 'M', 'L', 'XL', '2XL'], teeOnly: ['XS', 'S', 'M', 'L', 'XL', '2XL'] }, sleepChoices: [7, 7.5, 8, 8.5, 9], finisherChoices: [1, 2, 3], mobilityChoices: [2, 3], skillChoices: [1, 2],
    beta: null,
  };

  /**
   * Safe values for what older copies don't have (1.9.0): a config or a 'me' saved on this phone by an
   * older page, or sent by the server before 1.14.0 (or 1.15.0, for skill days). Every one of them comes
   * through here, so the rest of the app can count on the days, the areas, `own`, pickDays and
   * pickSkillDays being there (skill days from before them are our guess, as the server says). What isn't filled in
   * is how those older lists score: their finisher is the weekly one, and keeps its own rule (score).
   */
  function safeConfig(c) { return Object.assign({}, DEFAULT_CONFIG, c && typeof c === 'object' ? c : null); }
  function safeMe(me) {
    if (!me || !me.person) return me;
    var s = me.person.setup = Object.assign({}, me.person.setup);
    s.track = s.track || {};
    s.finisherDays = cleanDays(s.finisherDays);
    if (!s.finisherDays.length) s.finisherDays = (FINISHER_DAYS[s.finishersPerWeek] || FINISHER_DAYS[2]).slice();
    s.mobilityAreas = cleanAreas(Array.isArray(s.mobilityAreas) ? s.mobilityAreas : areasFrom(s.mobility));
    s.mobilityDays = cleanDays(s.mobilityDays);
    if (!s.mobilityDays.length) s.mobilityDays = MOBILITY_DAYS.slice();
    var noSkillDays = !Array.isArray(s.skillDays);
    s.skillDays = cleanDays(s.skillDays);
    if (!s.skillDays.length) s.skillDays = SKILL_DAYS.slice();
    s.pickSkillDays = s.pickSkillDays === true || (noSkillDays && s.track.skill === true);
    if (!Array.isArray(s.own)) s.own = (Array.isArray(s.other) ? s.other : []).map(function (text, i) { return { n: i + 1, text: String(text) }; });
    s.pickDays = s.pickDays === true;
    if (me.config) me.config = safeConfig(me.config);
    return me;
  }

  var S = {
    token: store.get('res27.token', ''),
    me: null,
    config: safeConfig(store.get('res27.config', null)),
    draft: normalizeDraft(store.get('res27.draft', null)),
    password: '',
    edit: null,
    pending: store.get('res27.pending', {}) || {},
    inflight: {},
    again: {},
    saveTimers: {},
    saveState: 'idle',
    saveError: '',
    errors: {},
    formError: '',
    busy: false,
    variant: {},
    player: null,
    watchTimer: null,
    lastLoad: 0,
    loadingMe: false,
    nutritionQuery: '',
    resetStage: 'email',
    resetEmail: '',
    emailTaken: false,
    lostSignUp: '', // the email of a sign-up that was sent and never answered (sendSignUp)
    installEvent: null,
    sheet: null,
    renderedDay: null,
    session: 0,
    loadedDay: '',
    retryTimer: null,
    retryDelay: 0,
    lastRouteKey: '',
    lastPaintHash: '',
    returnToReview: false,
    resumeStep: '', // a sign-up saved before the gym step: where it goes after the gym is picked
    configLoaded: false, // the server answered, or couldn't be reached
    configOk: false, // the server answered (S.config is its answer, not a saved copy or the defaults)
    board: null,
    boardAt: 0,
    boardLoading: false,
    boardTriedAt: 0,
    boardError: '',
    boardView: 'overall',
    boardScope: 'gym', // the Leaderboard's My gym / All gyms
    boardGen: 0, // bumped by a gym change: a leaderboard answer asked for before it is dropped
    myTeam: '',
    myGym: '', // the gym the leaderboard is for (the server's answer)
    dailyBusy: false,
    emailOff: null, // the "Stop the daily emails?" page: { key, busy, done, error }
    cookbook: null,
    cookbookLoading: false,
    cookbookError: '',
    cookbookQuery: '',
    askText: '',
    askBusy: false,
    askError: '',
    askSent: null,
    addonAsk: '', // the add-on whose "Send a request?" is open on the Add-ons page (its key)
    addonBusy: false,
    pickOver: '', // the days, areas or own habits someone just tapped past the most of: that line turns to the warning color
    keepBusy: '', // a Today card's button whose save is on its way: 'days' ("Keep these") or 'shirt' ("Pick up at…")
    saving: null, // the edit page (S.edit) whose save is on its way: see editSave
    addOnsAt: 0, // the server's time an add-on request from here was saved: an older copy keeps this list, see applyMe
    emailOffAt: 0, // the server's time the stop link here turned their daily email off: an older copy shows it off too
    programs: null, // the finisher, skill work and mobility sessions (assets/programs.js), once they've loaded
    programsLoading: false,
    programsError: false,
    woOpen: {}, // the workouts opened on the list, by day and item: kept for this visit
    place: store.get('res27.place', '') === 'home' ? 'home' : 'gym', // At the gym or At home, remembered on this phone
    saveLost: 0, // answers the last saves came back without: the list had changed
  };
  var cached = store.get('res27.me', null);
  if (S.token && cached && cached.token === S.token) { S.me = safeMe(cached.me); S.loadedDay = cached.loadedDay || ''; }

  function newDraft() {
    return {
      // The gym (11/23/2026): the sign-up's first step, picked from the link's or remembered gym.
      gym: '',
      memberType: '', payment: '', first: '', last: '', phone: '', email: '', shirt: '', size: '',
      // How a remote person gets their shirt (12/27/2026): 'pickup', 'ship' (to the address) or 'abroad'.
      delivery: '', street: '', apt: '', city: '', state: '', zip: '',
      // The spouse discount (12/5/2026): off unless they choose it and name their spouse.
      spouse: false, spouseName: '',
      // Recommended habits start on Yes (the goal's own too, once it's picked: applyGoalPresets); the
      // rest need a Yes or No before Continue. `touched`: the habits they've answered themselves
      // (and otherText: an Other habit they typed or picked).
      goal: '', track: { nutrition: true, workout: true, sleep: true, protein: null, hydration: null, finishers: null, skill: null, mobility: null, recovery: null, other: null }, touched: {},
      plan: '', planOther: '', planMods: '', macros: { protein: '', carbs: '', fat: '', calories: '', wantHelp: false },
      sleepHours: 7, proteinG: '', bodyweight: '', hydrationOz: '', hydrationMode: 'weight',
      // Finishers start on Mon and Wed, skill work on Tue and Fri and mobility on Tue and Thu, with no
      // area picked: that's theirs.
      finisherDays: FINISHER_DAYS[2].slice(), skillDays: SKILL_DAYS.slice(), mobilityAreas: [], mobilityDays: MOBILITY_DAYS.slice(),
      // other: the boxes for habits of their own, as they're typed (ownList cleans them).
      skill: '', other: [''], coaches: [],
      // The gym's add-ons they picked (1.10.0): keys of request add-ons, sent on with the sign-up.
      addOns: [],
      // This sign-up was shown the beta ("don't send any money"), so it goes as a beta one: if the
      // beta ends before it's sent, the server says so and the real steps come back (payment too).
      sawBeta: false,
    };
  }
  /**
   * A sign-up in progress, restored from this phone. Drafts from the first version had every
   * optional habit set to No by default, so those come back unanswered; goals come back inside
   * today's choices, so Review shows exactly what gets saved.
   */
  function normalizeDraft(saved) {
    var d = Object.assign(newDraft(), saved && typeof saved === 'object' ? saved : {});
    var t = (saved && saved.track) || {};
    var old = !Object.prototype.hasOwnProperty.call(t, 'protein');
    // The habits they answered themselves. A draft saved before 12/7/2026 has no list: there, an
    // answer is a habit set to anything but what sign-up started it on (No for the three that start
    // on Yes; Yes or No for the rest), or an Other habit they typed.
    var had = !!(saved && saved.touched && typeof saved.touched === 'object');
    var touched = {};
    d.track = {};
    C.tracking.forEach(function (x) {
      var v = t[x.id];
      if (v === true) d.track[x.id] = true;
      else if (v === false && (!old || x.recommended)) d.track[x.id] = false;
      else d.track[x.id] = x.recommended && v === undefined ? true : null;
      if (had ? saved.touched[x.id] === true : x.recommended ? d.track[x.id] === false : d.track[x.id] !== null) touched[x.id] = true;
    });
    d.sleepHours = sleepValue(d);
    // A draft from before there were days (1.9.0) has how many finishers a week and the mobility words:
    // the usual days for that many, and the areas the words name, if any. One with days has what they
    // picked so far, even if that's none yet.
    var picked = function (k) { return !!(saved && Array.isArray(saved[k])); };
    d.finisherDays = picked('finisherDays') ? cleanDays(saved.finisherDays) : (FINISHER_DAYS[d.finishersPerWeek] || FINISHER_DAYS[2]).slice();
    d.mobilityAreas = picked('mobilityAreas') ? cleanAreas(saved.mobilityAreas) : areasFrom(d.mobility);
    d.mobilityDays = picked('mobilityDays') ? cleanDays(saved.mobilityDays) : MOBILITY_DAYS.slice();
    d.skillDays = picked('skillDays') ? cleanDays(saved.skillDays) : SKILL_DAYS.slice(); // (1.10.0)
    delete d.finishersPerWeek;
    delete d.mobility;
    d.other = ownBoxes(d.other);
    if (had ? saved.touched.otherText === true : ownList(d.other).length > 0) touched.otherText = true;
    d.touched = touched;
    // The rest follow the goal (a draft from before 12/7/2026 gets its goal's habits now).
    applyGoalPresets(d);
    d.gym = gymIdOf(d.gym);
    d.addOns = (Array.isArray(d.addOns) ? d.addOns : []).filter(function (k) { return typeof k === 'string' && /^[a-z0-9-]{1,60}$/.test(k); }).slice(0, ADDON_PICKS);
    delete d.agree;
    return d;
  }
  /**
   * Sign-up (Kevin, 12/7/2026: "pre-set based on the goal where people can change it still"): the
   * habits start on the goal's recommended ones (the rest wait for a Yes or No) and follow the goal
   * if it changes, except the ones the person answered, which stay as they are. Their own habits come
   * with the goal's suggestion typed in the first box, until they type or pick any: then nothing
   * there changes with the goal.
   */
  function applyGoalPresets(d) {
    var touched = d.touched || (d.touched = {});
    C.tracking.forEach(function (x) { if (!touched[x.id]) d.track[x.id] = presetOn(d.goal, x.id) ? true : null; });
    // Other's habit is the goal's suggestion while Other is on, unless it's theirs: typed or picked,
    // or one showing when they said Yes to Other themselves.
    var own = touched.otherText || (touched.other && d.track.other === true && ownList(d.other).length > 0);
    if (!own) d.other = [d.track.other === true ? presetOtherText(d.goal) : ''];
  }
  /** The habits as they show (to see whether a new goal changed them): their own only while those are on. */
  function habitsKey(d) { return JSON.stringify([d.track, d.track.other === true ? ownList(d.other) : []]); }
  function saveDraft() { store.set('res27.draft', S.draft); }
  function cacheMe() { if (S.me && S.token) store.set('res27.me', { token: S.token, me: S.me, loadedDay: S.loadedDay }); }
  function persistPending() { store.set('res27.pending', S.pending); }

  /* ============================================================ API */

  function api(action, body, opts) {
    var payload = Object.assign({ type: 'res27', action: action, today: localToday() }, body || {});
    if (S.token && !(body && Object.prototype.hasOwnProperty.call(body, 'token'))) payload.token = S.token;
    var session = S.session;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, (opts && opts.timeout) || 35000);
    return fetch(API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload),
      redirect: 'follow', cache: 'no-store', signal: controller ? controller.signal : undefined,
    }).then(function (res) {
      clearTimeout(timer);
      return res.json().catch(function () { throw netErr('Something went wrong. Please try again.'); });
    }, function (e) {
      clearTimeout(timer);
      throw netErr(e && e.name === 'AbortError' ? 'This is taking too long. Check your connection and try again.' : 'Can’t reach Koda right now. Check your connection and try again.');
    }).then(function (data) {
      if (!data || !data.ok) {
        var err = new Error((data && data.error) || 'Something went wrong. Please try again.');
        err.code = data && data.code;
        if ((err.code === 'auth' || err.code === 'inactive') && session === S.session) {
          var was = !!S.token;
          signOutLocal();
          // Signed out by the server (a password change elsewhere): back to this page after signing in.
          if (was) { if (MEMBER_PAGE.test(route().name)) S.after = location.hash; toast(err.message, true); go('#/signin'); }
        }
        throw err;
      }
      // (The day the phone asked for: a copy is for that day, see applyMe.)
      if (data.me) data.me.sentDay = payload.today;
      return data;
    });
  }
  function netErr(msg) { var e = new Error(msg); e.code = 'network'; return e; }

  function loadConfig() {
    return api('config', { token: '' }).then(function (r) {
      S.config = safeConfig(r.config);
      store.set('res27.config', S.config);
      S.configLoaded = true;
      S.configOk = true;
      if (!S.config.beta) store.del('res27.beta'); // the beta test is over: back to the real sign-up
      if (!S.token && !formShown()) render(); // the landing (or the sign-up) shows the fresh dates
    }).catch(function () { S.configLoaded = true; if (!S.token && !formShown()) render(); });
  }
  /**
   * Signed out, whether this route shows Sign in or the reset, which needs nothing from config and
   * which a repaint would wipe as someone types: no data-field keeps their values (review,
   * 11/24/2026: an email's day link showed Sign in, then cleared it when config arrived).
   */
  function formShown() { var n = route().name; return n === 'signin' || n === 'forgot' || MEMBER_PAGE.test(n); }

  function loadMe(quiet) {
    if (!S.token || S.loadingMe) return Promise.resolve();
    S.loadingMe = true;
    var session = S.session;
    return api('me').then(function (r) {
      if (session !== S.session) return;
      S.loadingMe = false;
      applyMe(r.me);
      flushAllPending();
    }, function (e) {
      if (session !== S.session) return;
      S.loadingMe = false;
      if (!quiet && !S.me) { S.loadError = e.message; render(); }
      else if (S.me && hasPending() && S.saveState !== 'error' && !savingNow()) {
        // Answers from before a reload are still unsent and the server can't be reached: say so, and keep trying.
        S.saveState = 'error';
        repaintChecklist();
        scheduleRetry();
      }
    });
  }

  /**
   * The config that comes with a 'me', in place of the one from when the page was opened (1.15.0): a
   * sign-up, sign-in or password reset finished after a gym's late sign-up day shows that day's link.
   */
  function takeConfig(me) {
    if (!me || !me.config) return;
    S.config = safeConfig(me.config);
    store.set('res27.config', S.config);
    S.configOk = true;
  }

  /**
   * Takes a fresh 'me' from the server. A day saved here after that reply was read keeps the newer copy
   * (unless it's a walkthrough that went to another day somewhere else: its days changed with it).
   * A copy older than the one shown is left out (force: a walkthrough's new day, which always goes in).
   */
  function applyMe(me, force) {
    safeMe(me);
    var same = !!(S.me && S.me.person && me.person && S.me.person.id === me.person.id);
    // (Read by the server before a save whose reply, with the newer copy, came back first: taken, it undid
    // that save on screen, and a Save there undid it for good. at: the server's own time, review 12/11/2026.)
    if (same && !force && me.at && S.me.at && me.at < S.me.at) { render(); catchUp(); return; }
    if (same) {
      // An add-on request saved after this copy was read stays on their list.
      if (S.addOnsAt && !(me.at >= S.addOnsAt)) me.person.addOns = S.me.person.addOns;
      // So does a daily email the stop link turned off.
      if (S.emailOffAt && !(me.at >= S.emailOffAt)) me.person.dailyEmail = false;
      if (S.me.program.tour === me.program.tour) Object.keys(S.me.history || {}).forEach(function (d) {
        var mine = S.me.history[d], theirs = me.history[d];
        if (mine && (!theirs || (Number(mine.t) || 0) > (Number(theirs.t) || 0))) me.history[d] = mine;
      });
      // A new gym (from the Profile, or Kevin's change on the sheet): nothing from the old one stays.
      if (gymIdOf(S.me.person.gym) !== gymIdOf(me.person.gym)) forgetGymViews();
    }
    S.me = me;
    // An edit page nobody has changed yet is drawn again from this, not from what it was opened with (a
    // copy from before a save, after a reload while it was on its way: review 12/11/2026).
    if (S.edit && S.edit.d && S.edit.base && S.edit.base === JSON.stringify(S.edit.d)) { S.edit.d = null; S.edit.fresh = true; }
    // The day this copy is for: the day the phone asked for it. (One asked for before midnight and back
    // after it keeps the page waiting for today's, which catchUp asks for: see stale, review 12/11/2026.)
    S.loadedDay = me.sentDay || localToday();
    takeConfig(me);
    if (!S.config.beta) store.del('res27.beta');
    S.lastLoad = Date.now();
    S.loadError = '';
    cacheMe();
    render();
    catchUp();
  }

  /**
   * The copy shown is for an earlier day than this phone's (asked for before midnight, back after it):
   * today's is asked for at once, not at the next minute's check (review 12/11/2026). While another copy
   * is on its way loadMe waits, and that copy's applyMe asks again if it isn't today's either.
   */
  function catchUp() { if (S.token && S.me && stale()) loadMe(true); }

  function signOutLocal() {
    S.session += 1;
    Object.keys(S.saveTimers).forEach(function (k) { clearTimeout(S.saveTimers[k]); });
    clearTimeout(S.retryTimer);
    S.saveTimers = {};
    S.inflight = {};
    S.again = {};
    S.retryDelay = 0;
    S.saveState = 'idle';
    S.loadingMe = false;
    S.token = '';
    S.me = null;
    S.loadedDay = '';
    S.addOnsAt = 0;
    S.emailOffAt = 0;
    S.sheet = null;
    S.after = '';
    store.del('res27.token');
    store.del('res27.me');
    store.del('res27.pending');
    S.pending = {};
    S.board = null;
    S.boardAt = 0;
    S.boardTriedAt = 0;
    S.boardLoading = false;
    S.boardError = '';
    S.myTeam = '';
    S.myGym = '';
    S.dailyBusy = false;
    S.askText = ''; S.askBusy = false; S.askError = ''; S.askSent = null;
    S.addonAsk = ''; S.addonBusy = false;
    S.keepBusy = ''; S.woOpen = {}; S.saveLost = 0;
    S.busy = false; S.saving = null; S.edit = null; // (an edit page's save on its way: see editSave)
    destroyPlayer();
    // Back on the landing page: fresh dates (a beta may have ended while signed in).
    S.configLoaded = false;
    S.configOk = false;
    loadConfig();
  }
  function hasPending() {
    return Object.keys(S.pending || {}).some(function (d) { return S.pending[d] && Object.keys(S.pending[d]).length; });
  }

  /* ============================================================ routing */

  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    var q = h.indexOf('?');
    var path = q >= 0 ? h.slice(0, q) : h;
    var parts = path.split('/').filter(Boolean);
    var params = {};
    if (q >= 0) h.slice(q + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
    return { name: parts[0] || '', args: parts.slice(1), params: params };
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  /**
   * A double tap on Continue (12/27/2026). The next step's button sits in the same spot, so the second
   * tap landed on it and went past a page nobody had seen: Iron View's spouse-or-family price, or
   * Review itself (the account was made from the page before it). So for half a second after a page,
   * a sign-up step, a confirm or a sheet appears, its forward button takes no tap, click or Enter:
   * settling() says so where each one is handled. The buttons carry is-settling meanwhile (no tap
   * reaches them: app.css), and a timer takes it off. The clock is the page's own, which a changed
   * date or time can't move. FORWARD is every button it covers: the sign-up's Continue, Forgot
   * password's button, an add-on's Send request and Cancel, and a sheet's own buttons.
   */
  var SETTLE_MS = 500, settleUntil = 0, settleTimer = null;
  var FORWARD = '[data-act="next"], [data-form="forgot"] button[type="submit"], [data-act="addon-send"], [data-act="addon-cancel"], [data-act="close-sheet"], [data-act="plan-choose"]';
  function ticks() { return window.performance && performance.now ? performance.now() : Date.now(); }
  function settling() { return ticks() < settleUntil; }
  function markSettling() { Array.prototype.forEach.call(document.querySelectorAll(FORWARD), function (b) { b.classList.add('is-settling'); }); }
  function settle() {
    settleUntil = ticks() + SETTLE_MS;
    markSettling();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settled, SETTLE_MS + 30);
  }
  function settled() {
    // (A timer can come a hair early: the mark stays until the moment is over, so a button that looks ready is.)
    if (settling()) { settleTimer = setTimeout(settled, 30); return; }
    Array.prototype.forEach.call(document.querySelectorAll('.is-settling'), function (b) { b.classList.remove('is-settling'); });
  }

  // The pages only a signed-in person sees. A link to one where nobody is signed in (the 3 AM email's
  // "Log yesterday's points" opens in the mail app's browser, which a home-screen copy doesn't share
  // its sign-in with) shows Sign in, then that page (review, 11/24/2026: it showed the landing page
  // and, after signing in, Today).
  var MEMBER_PAGE = /^(today|day|leaderboard|progress|faqs|cookbook|nutrition|videos|profile|addons|edit)$/;
  /** Where signing in goes: the member page a link asked for, else Today. */
  function takeAfter() { var to = S.after || '#/today'; S.after = ''; return to; }

  var app = document.getElementById('app');

  function render() {
    var r = route();
    S.errors = S.errors || {};
    var signedIn = !!S.token;
    var html;
    // The gym's colors first (signed in, the person's gym is also the one this phone remembers).
    if (signedIn && S.me && S.me.person && gymIdOf(S.me.person.gym) && rememberedGym() !== gymIdOf(S.me.person.gym)) store.set('res27.gym', gymIdOf(S.me.person.gym));
    applyGym(pageGym());
    if (r.name !== 'today' && r.name !== 'day' && r.name !== '') { destroyPlayer(); S.renderedDay = null; }
    // "Stop these daily emails" from an email works signed in or out (it needs no account data).
    if (r.name === 'email-off') {
      paint(viewEmailOff(r));
      S.renderedDay = null;
      afterRender(r);
      return;
    }
    if (!signedIn) {
      if (r.name === 'join') html = viewJoin(r.args[0] || 'about');
      else if (r.name === 'signin') html = viewSignIn();
      else if (r.name === 'forgot') html = viewForgot();
      else if (MEMBER_PAGE.test(r.name)) { S.after = location.hash; html = viewSignIn(); }
      else html = viewLanding();
      S.renderedDay = null;
      paint(html);
      afterRender(r);
      return;
    }
    if (!S.me) {
      app.innerHTML = S.loadError
        ? '<div class="auth"><div class="card auth-card center"><div class="brand"><span class="mark">' + kx() + '</span></div><h1>Can’t load your challenge</h1><p class="lead">' + esc(S.loadError) + '</p><button class="btn btn-primary btn-block" data-act="reload">Try again</button><p class="auth-alt"><button class="btn-link" data-act="signout">Sign out</button></p></div></div>'
        : '<div class="loading-screen">' + kx('mark') + '</div>';
      S.renderedDay = null;
      return;
    }
    if (r.name === 'join' || r.name === 'signin' || r.name === 'forgot') { go('#/today'); return; }
    if (r.name === 'edit') { paint(viewEdit(r.args[0] || 'track')); S.renderedDay = null; afterRender(r); return; }
    var tab = 'today';
    var inner;
    // The Progress tab became the Leaderboard (11/10); old #/progress links still land there.
    if (r.name === 'leaderboard' || r.name === 'progress') { tab = 'leaderboard'; inner = viewLeaderboard(); }
    else if (r.name === 'faqs') { tab = 'faqs'; inner = viewFaqs(); }
    // The Koda Cookbook has its own page (11/12); old links to the Nutrition tab of it land there.
    else if (r.name === 'nutrition' && r.args[0] === 'cookbook') { location.replace('#/cookbook'); return; }
    else if (r.name === 'cookbook') { tab = 'cookbook'; inner = viewCookbook(); }
    else if (r.name === 'nutrition') { tab = 'nutrition'; inner = viewNutrition(r.args[0] || 'mine'); }
    else if (r.name === 'videos') { tab = 'videos'; inner = viewVideos(); }
    else if (r.name === 'profile') { tab = 'profile'; inner = viewProfile(); }
    // The gym's add-ons (1.10.0): always there, even with none to offer (a request made before a gym move stays listed).
    else if (r.name === 'addons') { tab = 'addons'; inner = viewAddOns(); }
    else if (r.name === 'day' && r.args[0]) { inner = viewToday(r.args[0]); }
    else { inner = viewToday(null); }
    if (tab === 'today') loadPrograms(); // (only for someone with finishers, skill work or mobility, and only once)
    var dayKey = (tab === 'today') ? (S.renderedDayNext || null) : null;
    if (tab === 'today' && S.renderedDay && dayKey && S.renderedDay === dayKey && document.getElementById('videoMount')) {
      refreshDayParts();
      return;
    }
    destroyPlayer();
    paint(shell(tab, inner));
    S.renderedDay = dayKey;
    afterRender(r);
    if (tab === 'leaderboard') loadBoard(false);
    if (tab === 'cookbook') loadCookbook();
  }

  /**
   * Replaces the page. On a re-render of the same page, the field being typed in keeps focus and
   * caret, and so does a heading given focus after a card went away (an id and tabindex -1: the
   * Add-ons page's title, Today's checklist heading), through fresh data arriving later too.
   */
  /** Change password's fields as they are now: typed, or put there by a password manager, which may send no input event. */
  function syncTyped() {
    ['pwCurrent', 'pwNew'].forEach(function (f) { var n = app.querySelector('[data-field="' + f + '"]'); if (n) S.edit[f] = n.value; });
  }

  function paint(html) {
    var a = document.activeElement, keep = null, same = location.hash === S.lastPaintHash;
    if (same && a && app.contains(a) && a.dataset && (a.dataset.field || a.dataset.search !== undefined || a.dataset.cbsearch !== undefined || a.dataset.ask !== undefined)) {
      keep = { sel: a.dataset.field ? '[data-field="' + a.dataset.field + '"]' : a.dataset.cbsearch !== undefined ? '[data-cbsearch]' : a.dataset.ask !== undefined ? '[data-ask]' : '[data-search]' };
      try { keep.start = a.selectionStart; keep.end = a.selectionEnd; } catch (e) {}
    } else if (same && a && app.contains(a) && a.id && a.getAttribute('tabindex') === '-1') {
      keep = { sel: '#' + a.id };
    }
    // A repaint of the same page (e.g. fresh data after the phone wakes) keeps open dropdowns (a
    // recipe someone is cooking from, an FAQ answer) and the scroll position.
    var opened = same ? Array.prototype.map.call(app.querySelectorAll('details[open][id]'), function (d) { return d.id; }) : [];
    var y = window.scrollY;
    S.lastPaintHash = location.hash;
    if (S.edit && S.edit.section === 'password') syncTyped();
    app.innerHTML = html;
    if (settling()) markSettling(); // (a repaint in the moment after a step appeared: its new button waits too)
    // Typed passwords (Change password) go back into their fields, shown if they were: a repaint (fresh
    // data when the phone wakes, a save's reply) never takes them (review 12/11/2026).
    if (S.edit && S.edit.section === 'password') ['pwCurrent', 'pwNew'].forEach(function (f) {
      var n = app.querySelector('[data-field="' + f + '"]');
      if (!n) return;
      if (S.edit[f]) n.value = S.edit[f];
      var b = S.edit['show_' + f] && n.parentNode.querySelector('[data-act="reveal"]');
      if (b) { n.type = 'text'; b.innerHTML = icon('eyeOff'); b.setAttribute('aria-label', 'Hide password'); }
    });
    opened.forEach(function (id) { var d = document.getElementById(id); if (d && d.tagName === 'DETAILS') d.open = true; });
    if (opened.length) window.scrollTo(0, y);
    if (keep) {
      var n = app.querySelector(keep.sel);
      if (n) {
        n.focus({ preventScroll: true });
        try { if (typeof keep.start === 'number') n.setSelectionRange(keep.start, keep.end); } catch (e) {}
      }
    }
  }

  /** New page (or a new sign-up step): start at the top and focus its first field, or the one to fix. Re-renders of the same page don't. */
  function afterRender(r) {
    if (S.sheet && !document.getElementById('sheet')) openSheet(S.sheet.html);
    var key = location.hash + '|' + (r.name === 'forgot' ? S.resetStage : '');
    if (key === S.lastRouteKey) return;
    S.lastRouteKey = key;
    if (document.querySelector('.plan-sheet')) closeSheet(false, true); // (an address opened under a plan's preview)
    settle(); // (its forward button waits a moment: a second tap meant for the page before isn't for this one)
    var fix = S.scrollToError ? app.querySelector('.track.is-missing, .is-invalid, .error') : null;
    S.scrollToError = false;
    if (fix && fix.scrollIntoView) fix.scrollIntoView({ block: 'center' });
    else window.scrollTo(0, 0);
    // The box to fix gets the cursor, with what's in it selected so typing replaces it. When what's
    // missing isn't a box (a shirt size), none does: a letter would go into First name, out of sight.
    var focus = fix ? (fix.matches('input, textarea') ? fix : null) : app.querySelector('[data-autofocus]');
    if (focus && !('ontouchstart' in window)) {
      focus.focus({ preventScroll: true });
      if (focus === fix) focus.select();
    }
  }

  /* ============================================================ shell */

  function navItems() {
    var items = [
      ['today', 'Today', 'today', '#/today'],
      ['leaderboard', 'Leaderboard', 'trophy', '#/leaderboard'],
      ['nutrition', 'Nutrition', 'plate', '#/nutrition'],
      ['cookbook', 'Koda Cookbook', 'book', '#/cookbook', 'side'],
      ['videos', 'Videos', 'video', '#/videos'],
      ['faqs', 'FAQs', 'help', '#/faqs', 'side'],
      ['profile', 'Profile', 'user', '#/profile'],
    ];
    // Add-ons (1.10.0): in the sidebar when their gym has some for them, or they've asked for one (on phones it's under Profile).
    if (hasAddOnsPage()) items.splice(6, 0, ['addons', 'Add-ons', 'plus', '#/addons', 'side']);
    return items;
  }
  /** Whether the signed-in person's gym offers them add-ons, or they have requests: the sidebar item and the Profile row. */
  function hasAddOnsPage() {
    var p = S.me && S.me.person;
    return !!p && (addOnsFor(gymInfo(p.gym), p.type).length > 0 || (Array.isArray(p.addOns) && p.addOns.length > 0));
  }

  /** The app's name, with the gym's short name in a pill next to it (every gym's, 11/23/2026). */
  function brandHtml(href, gymId) {
    var id = gymIdOf(gymId);
    return '<a class="brand" href="' + href + '"><span class="mark">' + kx() + '</span><span class="name">Resolutions<small>2027</small></span>' +
      (id ? '<span class="gym-pill">' + esc(gymDef(id).short) + '</span>' : '') + '</a>';
  }

  function shell(active, inner) {
    var p = S.me.program;
    var person = S.me.person;
    var dayText = p.phase === 'during' ? 'Day ' + p.dayNumber + ' of ' + p.length : p.phase === 'before' ? 'Starts ' + fmt(p.start, { month: 'short', day: 'numeric' }) : 'Finished';
    var pct = p.phase === 'during' ? Math.round((p.dayNumber / p.length) * 100) : p.phase === 'after' ? 100 : 0;
    // Days still open but not filled in: a count on the Today tab, kept current by refreshStatusParts.
    var od = overdueDays().length;
    var badge = '<span class="od-badge" data-od-badge' + (od ? '' : ' hidden') + ' aria-label="' + plural(od, 'day') + ' overdue">' + od + '</span>';
    var nav = navItems().map(function (n) {
      return '<a class="nav-item' + (active === n[0] ? ' is-on' : '') + '" href="' + n[3] + '"' + (active === n[0] ? ' aria-current="page"' : '') + '>' + icon(n[2]) + '<span>' + n[1] + '</span>' + (n[0] === 'today' ? badge : '') + '</a>';
    }).join('');
    // The phone tab bar has room for five: sidebar-only items live under Profile (FAQs, Add-ons) or
    // Nutrition (the Koda Cookbook) there.
    var tabActive = active === 'faqs' || active === 'addons' ? 'profile' : active === 'cookbook' ? 'nutrition' : active;
    var tabs = navItems().filter(function (n) { return n[4] !== 'side'; }).map(function (n) {
      return '<a class="tab' + (tabActive === n[0] ? ' is-on' : '') + '" href="' + n[3] + '"' + (tabActive === n[0] ? ' aria-current="page"' : '') + '><span class="tab-ico">' + icon(n[2]) + (n[0] === 'today' ? badge : '') + '</span>' + n[1] + '</a>';
    }).join('');
    // (1.8.0) On a walkthrough account, the day itself is the button for its list of days: the sidebar's
    // box, and the pill in the top bar.
    var tour = onTour();
    var box = '<span class="kicker" style="display:block;color:var(--hero-dim)">' + esc(p.beta ? 'Beta test' : p.preview ? 'Preview' : 'Your challenge') + '</span><span class="big">' + esc(dayText) + (tour ? icon('chevD', 'pill-chev') : '') + '</span><span class="bar"><span style="width:' + pct + '%"></span></span>';
    var pill = icon('calendar', 'ico-sm') + esc((p.beta ? 'Beta · ' : '') + dayText);
    var who = person.team ? teamLabel(person.team) : person.type === 'Remote' ? 'Remote participant' : person.type === 'Test' ? (p.beta ? 'Beta tester' : 'Test account') : 'Koda member';
    return '<div class="shell">' +
      '<aside class="sidebar" aria-label="Main">' +
        brandHtml('#/today', person.gym || GYM_DEFAULT) +
        '<nav>' + nav + '</nav>' +
        (tour ? '<button class="side-progress is-tour" data-act="tour" aria-haspopup="dialog">' + box + '</button>' : '<div class="side-progress">' + box + '</div>') +
        '<a class="side-user" href="#/profile"><span class="avatar">' + esc(initials(person)) + '</span><span><b style="display:block;font-size:14px">' + esc(person.first + ' ' + person.last) + '</b><span class="subtle" style="font-size:12.5px">' + esc(who) + '</span></span></a>' +
      '</aside>' +
      '<div class="col">' +
        '<header class="topbar">' + brandHtml('#/today', person.gym || GYM_DEFAULT) + (tour ? '<button class="day-pill is-tour" data-act="tour" aria-haspopup="dialog">' + pill + icon('chevD', 'pill-chev') + '</button>' : '<span class="day-pill' + (p.beta ? ' is-beta' : '') + '">' + pill + '</span>') + '</header>' +
        '<main class="main" id="main">' + inner + '</main>' +
        '<nav class="tabbar" aria-label="Main">' + tabs + '</nav>' +
      '</div>' +
    '</div>' + toastHtml();
  }

  /* ============================================================ the walkthrough */

  /**
   * A walkthrough account (1.8.0). Kevin, 12/11/2026: "I'd like to show a video tour of signing up and
   * a sample first week." Only such an account's program has tour: the day it's showing, 0 for before
   * Day 1. Everything else about it looks like a real sign-up.
   */
  function onTour() { return !!(S.me && S.me.program && S.me.program.tour !== undefined); }

  function tourSheet() {
    var p = S.me.program, rows = [];
    for (var n = 0; n <= 7; n++) {
      var on = p.tour === n, date = addDays(p.start, n - 1);
      rows.push('<button class="list-row tour-day' + (on ? ' is-on' : '') + '" data-act="tour-day" data-day="' + n + '"' + (on ? ' aria-current="true"' : '') + '><span class="grow title">' + (n ? 'Day ' + n : 'Before Day 1') + '</span><span class="meta">' +
        esc(n ? fmt(date) : 'Until ' + fmt(p.start, { month: 'short', day: 'numeric' })) + '</span>' + icon(on ? 'check' : 'chevR', 'ico-sm') + '</button>');
    }
    return '<div class="grab"></div><h2>Show a day</h2><p class="muted" style="margin:0 0 12px;font-size:14.5px">Only your walkthrough account has this list. The days before the one you pick get sample answers. Day 6 leaves yesterday blank, to show catching up. Picking a day again clears it.</p>' +
      '<div class="tour-days">' + rows.join('') + '</div><button class="btn btn-secondary btn-block" style="margin-top:14px" data-act="close-sheet">Cancel</button>';
  }

  /** Goes to a day: what was just tapped is saved first, then the server fills in the days before it and sends the account as of that day. */
  function tourGo(day, el) {
    if (S.tourBusy || !onTour()) return;
    S.tourBusy = true;
    var session = S.session;
    var list = el.closest('.tour-days'), end = el.lastElementChild;
    list.setAttribute('aria-busy', 'true');
    if (end) end.outerHTML = '<span class="spinner" aria-hidden="true"></span>';
    var waiting = Object.keys(S.pending || {}).filter(function (d) { return S.pending[d] && Object.keys(S.pending[d]).length; });
    var cancel = list.parentNode && list.parentNode.querySelector('[data-act="close-sheet"]');
    if (cancel) cancel.disabled = true;
    if (waiting.length || savingNow() || S.saving || S.keepBusy) list.insertAdjacentHTML('afterend', '<p class="muted tour-wait" role="status">Saving your last change first…</p>');
    // (A save already on its way goes first too, so its answer lands in the day it was tapped on. Ten seconds at most.)
    var until = Date.now() + 10000;
    var settled = function () { return (savingNow() || S.saving || S.keepBusy) && Date.now() < until ? new Promise(function (ok) { setTimeout(ok, 150); }).then(settled) : null; };
    Promise.all(waiting.map(function (d) { clearTimeout(S.saveTimers[d]); delete S.saveTimers[d]; return flushSave(d); })).then(settled).then(function () {
      return api('tourDay', { day: day });
    }).then(function (r) {
      S.tourBusy = false;
      if (session !== S.session) return;
      // Nothing from the day it was on carries over: answers on their way, its standings, a playing video.
      S.session += 1;
      Object.keys(S.saveTimers).forEach(function (k) { clearTimeout(S.saveTimers[k]); });
      clearTimeout(S.retryTimer);
      S.saveTimers = {}; S.inflight = {}; S.again = {}; S.pending = {}; S.retryDelay = 0; S.saveState = 'idle';
      S.loadingMe = false; S.dailyBusy = false; S.addonBusy = false; S.askBusy = false; S.askText = ''; S.askError = '';
      S.keepBusy = ''; S.woOpen = {}; S.saveLost = 0;
      S.busy = false; S.saving = null; // (an edit page's save on its way: see editSave)
      persistPending();
      destroyPlayer();
      forgetGymViews();
      S.me.history = {};
      closeSheet();
      applyMe(r.me, true);
      go('#/today');
      window.scrollTo(0, 0);
    }, function (e) {
      S.tourBusy = false;
      closeSheet();
      if (session !== S.session) return; // (signed out by the server: the Sign in page says so)
      toast(e.message, true);
    });
  }

  /* ============================================================ scoring helpers */

  function answersFor(date) {
    var saved = (S.me.history[date] && S.me.history[date].a) || {};
    var out = Object.assign({}, saved, S.pending[date] || {});
    Object.keys(out).forEach(function (k) { if (out[k] === null) delete out[k]; });
    return out;
  }
  function unitsOf(items) { var u = []; items.forEach(function (it) { it.units.forEach(function (x) { u.push(x); }); }); return u; }
  /**
   * A day's score out of 10, the same math as the backend. Units are [key, weight, kind, words or goal]:
   * kind 0 counts every day it's on the list, 2 (bonus task) goes on top of the 10. Only days saved
   * before 1.9.0 have kind 1, the weekly finisher, which counts on days it's done, and a shortfall: the
   * finishers missed that week (times their weight), on its last day.
   */
  function score(units, a, shortfall) {
    var items = {}, earned = 0, max = 0, bonus = 0, answered = 0;
    units.forEach(function (u) {
      var id = String(u[0]).split(':')[0], w = Number(u[1]) || 0, kind = Number(u[2]) || 0, v = a[u[0]];
      if (!items[id]) items[id] = { all: true, kind: kind, any: false };
      if (v !== 1) items[id].all = false;
      if (v === 1 || v === 0) items[id].any = true;
      if (kind === 2) { if (v === 1) bonus += w; return; }
      if (kind === 1) { if (v === 1) { earned += w; max += w; } return; }
      max += w;
      if (v === 1) earned += w;
    });
    max += Math.max(0, Number(shortfall) || 0);
    var done = 0, of = 0;
    Object.keys(items).forEach(function (id) { var it = items[id]; if (it.kind) return; of++; if (it.all) done++; if (it.any) answered++; });
    var s = max ? Math.round(earned / max * 100) / 10 : 0;
    return { done: done, of: of, earned: earned, max: max, score: s, bonus: bonus, points: Math.round((s + bonus) * 10) / 10, answered: answered, pct: Math.round(s * 10) };
  }
  /** 8.6, 10 or 0 for a day's score. */
  function fmtScore(x) { x = Number(x) || 0; return x >= 10 ? '10' : x <= 0 ? '0' : (Math.round(x * 10) / 10).toFixed(1); }
  /** Point totals: 86.4, or 120 with no trailing .0. */
  function fmtPts(x) { var r = Math.round((Number(x) || 0) * 10) / 10; return r % 1 ? r.toFixed(1) : String(r); }
  /** The last day of the challenge week date is in ('' if the final week is cut short). */
  function weekEndOf(date) {
    var p = S.me.program, n = diffDays(p.start, date) + 1;
    if (n < 1) return '';
    var last = Math.ceil(n / 7) * 7;
    return last <= p.length ? addDays(p.start, last - 1) : '';
  }
  function finisherUnit(units) { return units.filter(function (u) { return u[0] === 'finisher'; })[0] || null; }
  function finishersDone(endDate) { var n = 0; for (var i = 0; i < 7; i++) if (answersFor(addDays(endDate, -i)).finisher === 1) n++; return n; }
  /** On days saved before 1.9.0: missed finishers count against the last day of each week, at the goal saved with that day. */
  function shortfallFor(date, units) {
    if (weekEndOf(date) !== date) return 0;
    var f = finisherUnit(units), goal = f ? Number(f[3]) || 0 : 0;
    if (!goal) return 0;
    return Math.max(0, goal - finishersDone(date)) * (Number(f[1]) || 0);
  }
  function itemsForDate(date) {
    if (S.me.checklists && S.me.checklists[date]) return S.me.checklists[date];
    var e = S.me.history[date];
    if (e && e.u && e.u.length) return itemsFromUnits(e.u, date);
    return null;
  }
  /** What one of their own habits (other1, other2…) was called on a saved day: the words saved with it, else that number's now. */
  function ownWords(unit) {
    var now = S.me.person.setup.own.filter(function (h) { return 'other' + h.n === unit[0]; })[0];
    return String(unit[3] || (now && now.text) || 'Habit');
  }
  function itemsFromUnits(units, date) {
    var thatDay = dayInfo(date) || {};
    var today = S.me.checklists && S.me.checklists[S.me.program.today];
    var ref = today || S.me.preview || [];
    var byKey = {};
    ref.forEach(function (it) { it.units.forEach(function (u) { byKey[u[0]] = { item: it, unit: u }; }); });
    var names = { video: 'Watched the video', nutrition: 'Followed my nutrition plan', workout: 'Daily workout', sleep: 'Sleep', protein: 'Protein goal', hydration: 'Hydration', finisher: 'Finisher', skill: 'Skill work', mobility: 'Mobility', recovery: 'Recovery session', bonus: 'Bonus task' };
    var meals = { 'nutrition:m1': 'Breakfast', 'nutrition:m2': 'Lunch', 'nutrition:m3': 'Dinner', 'nutrition:snack': 'Snacks or none' };
    var out = [], seen = {};
    units.forEach(function (u) {
      var id = String(u[0]).split(':')[0];
      if (seen[id]) return;
      seen[id] = true;
      var own = units.filter(function (v) { return String(v[0]).split(':')[0] === id; });
      // Today's list names the rest of them, but not these (1.9.0): which workout it was is that day's
      // own (skill work's too, 1.10.0: today may not have it, or have other words), and so are the words
      // of a habit of theirs. A finisher from before there were days keeps the
      // weekly goal it was saved with, like its score does.
      var weekly = id === 'finisher' && Number(u[2]) === 1, theirs = /^other\d+$/.test(id);
      var m = theirs || /^(bonus|finisher|skill|mobility)$/.test(id) ? null : byKey[u[0]];
      out.push({
        id: id,
        label: id === 'bonus' ? (thatDay.bonus || names.bonus) : theirs ? ownWords(u) : m ? m.item.label : weekly ? 'Finisher workout' : (names[id] || 'Habit'),
        sub: weekly && u[3] ? 'Goal: ' + u[3] + ' a week · counts on the days you do one' : m && id !== 'video' ? m.item.sub : '',
        icon: m ? m.item.icon : ({ video: 'play', nutrition: 'plate', workout: 'dumbbell', sleep: 'moon', protein: 'protein', hydration: 'drop', finisher: 'bolt', skill: 'target', mobility: 'stretch', recovery: 'recovery', bonus: 'spark' })[id] || 'star',
        kind: id === 'nutrition' ? 'meals' : undefined,
        bonus: id === 'bonus',
        // (No pick, so no workout: which one it was is known only while the day is open, and working it
        // out from their setup as it is now showed another one after a change of goal, areas or days a
        // week, review 12/11/2026. A locked day has the plain row with its answer.)
        // slot 4: the meal name, the words of a habit of theirs, or the weekly goal a finisher was saved with
        units: own.map(function (v) { return [v[0], v[1], v[2], v[3] || meals[v[0]]]; }),
      });
    });
    return out;
  }
  function dayScore(date) {
    var items = itemsForDate(date);
    if (!items) { var e = S.me.history[date]; return e ? { done: e.d, of: e.n, score: e.s || 0, bonus: e.b || 0, points: e.p || 0, pct: Math.round((e.s || 0) * 10), answered: 0 } : null; }
    var u = unitsOf(items);
    return score(u, answersFor(date), shortfallFor(date, u));
  }
  function logged(date) { return Object.keys(answersFor(date)).length > 0; }
  function allDates() { var p = S.me.program, out = []; for (var i = 0; i < p.length; i++) out.push(addDays(p.start, i)); return out; }
  /** Points = daily scores plus bonuses. Average = the daily score over every day so far (today once it's logged). */
  function totals() {
    var p = S.me.program, pts = 0, days = 0, scoreSum = 0, counted = 0;
    var last = p.phase === 'after' ? p.end : p.today;
    allDates().forEach(function (d) {
      if (d > last) return;
      var isLogged = logged(d);
      var sc = isLogged ? dayScore(d) : null;
      if (isLogged) days++;
      if (sc) pts += sc.points;
      if (d === p.today && !isLogged) return;
      counted++;
      scoreSum += sc ? sc.score : 0;
    });
    return { points: Math.round(pts * 10) / 10, days: days, average: counted ? Math.round(scoreSum / counted * 10) / 10 : 0, streak: streak() };
  }
  function streak() {
    var p = S.me.program;
    if (p.phase === 'before') return 0;
    var d = p.phase === 'after' ? p.end : p.today;
    if (!logged(d)) d = addDays(d, -1);
    var n = 0;
    while (d >= p.start && logged(d)) { n++; d = addDays(d, -1); }
    return n;
  }
  function dayInfo(date) { return S.me.days.filter(function (d) { return d.date === date; })[0] || null; }
  /** True while the loaded data is from an earlier calendar day than this phone's (the day just changed). */
  function stale() { return !!(S.loadedDay && S.loadedDay !== localToday()); }
  function editable(date) {
    var p = S.me.program;
    if (stale()) return false;
    return !!(S.me.checklists && S.me.checklists[date]) && date >= p.editFrom && date <= p.editTo;
  }

  /* ============================================================ overdue days */

  /**
   * Habits on a day's list with no Yes or No yet, finishers, skill work and mobility included on their
   * days (a bonus task is optional, and so was the weekly finisher of a day saved before 1.9.0; meals are
   * checkboxes: an unchecked meal is an answer, "not on plan"). Null when the day has no list.
   */
  function habitsLeft(date) {
    var items = itemsForDate(date);
    if (!items) return null;
    var a = answersFor(date), n = 0;
    items.forEach(function (it) {
      if (it.kind === 'meals' || it.bonus || it.units.some(function (u) { return Number(u[2]) !== 0; })) return;
      if (it.units.some(function (u) { return a[u[0]] !== 1 && a[u[0]] !== 0; })) n++;
    });
    return n;
  }
  /**
   * Where a challenge day stands: upcoming; today (not finished yet); done (every habit has a Yes
   * or No); overdue (an earlier day still open for changes, not finished); partial (locked, some
   * answers); missed (locked, never filled in). 'out' is outside the challenge.
   */
  function dayState(date) {
    var p = S.me.program, n = diffDays(p.start, date) + 1;
    if (n < 1 || n > p.length) return 'out';
    if (date > p.today) return 'upcoming';
    if (habitsLeft(date) === 0) return 'done';
    var open = !!(S.me.checklists && S.me.checklists[date]) && date >= p.editFrom && date <= p.editTo;
    if (open) return date === p.today ? 'today' : 'overdue';
    return logged(date) ? 'partial' : 'missed';
  }
  /** Earlier days that can still be filled in but aren't finished, oldest first (except the one on screen). */
  function overdueDays(except) {
    var p = S.me.program, out = [];
    if (!S.me.checklists || stale() || p.phase === 'before') return out;
    for (var d = p.editFrom; d < p.today && d <= p.end; d = addDays(d, 1)) if (d !== except && dayState(d) === 'overdue') out.push(d);
    return out;
  }
  function dayName(date) {
    var t = S.me.program.today;
    return date === t ? 'Today' : date === addDays(t, -1) ? 'Yesterday' : fmt(date, { weekday: 'long' });
  }
  /** Kevin, 11/11/2026: a week stays open until midnight on the first day after it (the Monday), when the scores are pulled. */
  function lastOpenDay(date) { return addDays(weekRange(date)[0], 7); }
  function openDayName() { return fmt(S.me.program.start, { weekday: 'long' }); }
  function closesText(date) {
    var last = lastOpenDay(date), t = S.me.program.today;
    if (last <= t) return 'Last chance: it locks at midnight tonight';
    if (last === addDays(t, 1)) return 'You can fill it in until tomorrow at midnight';
    return 'You can fill it in until ' + fmt(last, { weekday: 'long' }) + ' at midnight';
  }
  function leftText(date) {
    var left = habitsLeft(date) || 0;
    return logged(date) ? plural(left, 'habit') + (left === 1 ? ' still needs' : ' still need') + ' a Yes or No' : 'Not filled in yet';
  }
  /** Today's reminder: every earlier day that's still open and unfinished, one tap away. */
  function overdueCard(except) {
    var list = overdueDays(except), p = S.me.program;
    if (!list.length) return '';
    var stripFrom = weekRange(except || p.today)[0];
    var foldable = list.length > 3 && list.slice(3).every(function (d) { return d >= stripFrom; });
    var shown = foldable ? list.slice(0, 3) : list;
    return '<section class="od-card" id="overdueCard" data-except="' + esc(except || '') + '" aria-label="Overdue days"><div class="od-head">' + icon('clock', 'ico-sm') + '<span>' + (list.length === 1 ? 'Overdue' : list.length + ' days overdue') + '</span></div>' +
      shown.map(function (d) {
        return '<a class="od-row" href="#/day/' + d + '"><span class="od-main"><b>' + esc(dayName(d)) + ' · Day ' + (diffDays(p.start, d) + 1) + '</b><span>' + esc(leftText(d) + '. ' + closesText(d) + '.') + '</span></span><span class="od-go">Fill in' + icon('chevR', 'ico-sm') + '</span></a>';
      }).join('') +
      // Rows beyond three are folded only when they're in the week strip below (mid-week). On a
      // Monday, last week's days aren't in it, so they're all listed.
      (shown.length < list.length ? '<p class="od-more">' + esc('And ' + plural(list.length - shown.length, 'more day') + '. The week strip below shows them all.') + '</p>' : '') + '</section>';
  }
  /** On an overdue day's own page: what's missing and how long it stays open. */
  function dayNote(date) {
    if (stale() || dayState(date) !== 'overdue') return '';
    return '<div class="od-note">' + icon('clock', 'ico-sm') + '<span><b>Overdue.</b> ' + esc((logged(date) ? leftText(date) + '.' : 'Tap Yes or No on each habit below to fill in this day.') + ' ' + closesText(date) + '.') + '</span></div>';
  }
  /** The challenge week around a day, one tap to open any day so far. Overdue days stand out. */
  function weekStrip(selected) {
    // After midnight, until today's data arrives, yesterday's view of the week would be wrong: wait.
    if (stale()) return '<section class="card week-strip" id="weekStrip" data-date="' + selected + '" hidden></section>';
    var p = S.me.program, range = weekRange(selected);
    var words = { upcoming: 'coming up', today: 'today, not finished yet', done: 'filled in', overdue: 'overdue, you can still fill it in', partial: 'partly filled in, now locked', missed: 'missed' };
    var count = 0, cells = '';
    for (var d = range[0]; d <= range[1]; d = addDays(d, 1)) {
      var st = dayState(d);
      if (st === 'out') { cells += '<span class="wk-d is-out" aria-hidden="true"></span>'; continue; }
      if (st === 'overdue') count++;
      // A locked, half-filled day shows its score rather than the check a finished day gets.
      var part = st === 'partial' ? dayScore(d) : null;
      var mark = st === 'done' ? icon('check', 'ico-sm') : part ? esc(fmtScore(part.score)) : st === 'overdue' ? '!' : st === 'missed' || st === 'partial' ? '–' : st === 'today' ? '•' : '';
      var cls = 'wk-d is-' + st + (d === selected ? ' is-sel' : '');
      var inner = '<span class="wk-w">' + (d === p.today ? 'Today' : esc(fmt(d, { weekday: 'short' }))) + '</span><span class="wk-n">' + keyDate(d).getDate() + '</span><span class="wk-m" aria-hidden="true">' + mark + '</span>';
      var label = fmt(d, { weekday: 'long', month: 'long', day: 'numeric' }) + ', Day ' + (diffDays(p.start, d) + 1) + ', ' + words[st] + (part ? ', score ' + fmtScore(part.score) + ' out of 10' : '');
      cells += st === 'upcoming'
        ? '<span class="' + cls + '" role="img" aria-label="' + esc(label) + '">' + inner + '</span>'
        : '<a class="' + cls + '" href="' + (d === p.today ? '#/today' : '#/day/' + d) + '" aria-label="' + esc(label) + '"' + (d === selected ? ' aria-current="date"' : '') + '>' + inner + '</a>';
    }
    var thisWeek = range[0] <= p.today && p.today <= range[1];
    return '<section class="card week-strip" id="weekStrip" data-date="' + selected + '"><div class="wk-head"><span class="kicker">' + (thisWeek ? 'This week' : 'Week ' + (Math.floor(diffDays(p.start, range[0]) / 7) + 1)) + '</span>' +
      (count ? '<span class="badge badge-warn">' + count + ' overdue</span>' : '') + '</div><div class="wk-row">' + cells + '</div></section>';
  }
  /** After a tap or a save: repaint what depends on every day's answers (week strip, overdue note and card, the Today badge). */
  function refreshStatusParts() {
    if (!S.me) return;
    var ws = document.getElementById('weekStrip');
    if (ws) ws.outerHTML = weekStrip(ws.getAttribute('data-date'));
    var dn = document.getElementById('dayNote');
    if (dn) dn.innerHTML = dayNote(dn.getAttribute('data-date'));
    var oc = document.getElementById('overdueCard');
    if (oc) { var html = overdueCard(oc.getAttribute('data-except') || ''); if (html) oc.outerHTML = html; else oc.remove(); }
    var od = overdueDays().length;
    Array.prototype.forEach.call(document.querySelectorAll('[data-od-badge]'), function (b) {
      b.textContent = od;
      b.hidden = !od;
      b.setAttribute('aria-label', plural(od, 'day') + ' overdue');
    });
  }

  /* ============================================================ landing */

  function viewLanding() {
    var c = S.config;
    // The gym the link (or this phone) is for. The plain link with none is Iron View's page, as it
    // always was, but it doesn't know the visitor's gym, so it doesn't claim one for them.
    var chosen = chosenGym(), g = gymInfo(chosen || GYM_DEFAULT);
    // Through the beta link: the beta test's dates. Until the first answer from the server, no dates
    // at all rather than the real ones flashing first.
    var b = betaInfo();
    var waiting = !b && store.get('res27.beta', false) && !S.configLoaded;
    var start = b ? b.start : c.startDate, end = b ? b.end : c.endDate;
    // Two halves that each stay whole, so a very narrow phone wraps the line instead of cutting the year off.
    var dateHtml = waiting ? '<span class="nw">' + icon('calendar') + 'Beta test</span>'
      : '<span class="nw">' + icon('calendar') + esc(fmt(start, { month: 'short', day: 'numeric' }) + ' –') + '</span> <span class="nw">' + esc(fmt(end, { month: 'short', day: 'numeric', year: 'numeric' })) + '</span>';
    var lengthText = b ? weeksText(b.days) : weeksText(Math.round(c.lengthDays / 7) * 7);
    var betaNote = b ? '<div class="l-beta">' + icon('info') + '<span><b>This is the beta test.</b> ' + esc(weeksText(b.days)) + ' on the real dates, so you can try the app before the challenge. It’s all practice: beta accounts are deleted when the beta ends, so you’ll sign up again for Day 1 on ' + esc(fmt(c.startDate, { month: 'long', day: 'numeric' })) + '.</span></div>' : '';
    // A gym's own link shows its member price (Iron View's $99, 12/5/2026); the plain link, which
    // doesn't know the visitor's gym, shows none (another gym may not charge members here).
    var memberBadge = chosen && g.memberPrice ? ' <span class="badge badge-brand">' + esc(money(g.memberPrice)) + '</span>' : '';
    var choices = c.registrationOpen
      ? '<button class="choice" data-act="choose-type" data-type="member"><span class="c-icon">' + kx() .replace('class="kx"', 'class="kx" style="width:30px;height:17px;fill:#fff"') + '</span><span><span class="c-title">Current Koda Member' + memberBadge + '</span><span class="c-sub">' + esc(chosen ? 'I train at ' + g.label : 'I train at a Koda gym') + '</span></span><span class="chev">' + icon('chevR') + '</span></button>' +
        '<button class="choice" data-act="choose-type" data-type="remote"><span class="c-icon silver">' + icon('globe', 'ico-lg') + '</span><span><span class="c-title">Remote Participant <span class="badge badge-brand">' + esc(money(g.remotePrice)) + '</span></span><span class="c-sub">Join from anywhere with the full program</span></span><span class="chev">' + icon('chevR') + '</span></button>'
      : '<div class="card card-pad" style="grid-column:1/-1;box-shadow:var(--shadow-lg)"><b>Sign-ups are closed.</b><p class="muted" style="margin:6px 0 0">Already signed up? <a href="#/signin">Sign in</a>. Questions? Email <a href="mailto:' + esc(g.contactEmail) + '">' + esc(g.contactEmail) + '</a>.</p></div>';
    // With a gym chosen, its name is in the hero ("Koda OKC · Resolutions 2027"); Iron View's stays as it was.
    var titleGym = chosen && chosen !== GYM_DEFAULT ? ' ' + esc(g.short) : '';
    return '<div class="landing">' +
      '<section class="l-hero">' + kx('watermark') +
        '<div class="l-inner">' +
          '<div class="l-top"><a class="l-logo" href="#/">' + kx() + '<span>' + esc(g.label) + '</span></a><a class="btn btn-sm btn-secondary l-signin" href="#/signin">Sign in</a></div>' +
          '<div class="l-copy">' +
            (b || waiting ? '<span class="l-beta-tag">Beta test</span>' : '') +
            '<div class="l-when"><span class="l-date">' + dateHtml + '</span>' + (waiting ? '' : '<span class="l-weeks">' + esc(lengthText) + '</span>') + '</div>' +
            '<h1 class="l-title">Koda' + titleGym + '<br><span class="silver">Resolutions 2027</span></h1>' +
            '<p class="l-sub">Six weeks. Your goal, your nutrition plan and your own daily checklist — with the whole Koda community in your corner.</p>' +
            betaNote +
          '</div>' +
        '</div>' +
      '</section>' +
      '<div class="l-choices">' + choices + '</div>' +
      '<p class="l-signin-line">Already signed up? <a href="#/signin">Sign in</a></p>' +
      // While a beta is open, a tester who lost the beta link (e.g. a home-screen app opened first) can still get to it.
      (!b && !waiting && c.beta && !(c.beta.end < mountainToday()) ? '<p class="l-beta-line">Here for the beta test? <button class="btn-link" data-act="join-beta">Join the beta</button></p>' : '') +
      '<section class="l-section"><h2 class="l-callout">How it works</h2><p class="l-callsub">Simple, every single day</p>' +
        '<div class="steps4">' + C.steps.map(function (s, i) { return '<div class="card step4"><div class="n">0' + (i + 1) + '</div><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p></div>'; }).join('') + '</div>' +
      '</section>' +
      '<section class="l-section"><h2 class="l-callout">What you get</h2><p class="l-callsub">Everything in one place</p>' +
        '<div class="perks">' + C.perks.map(function (p) { if (g.teeOnly && p.tee) p = Object.assign({}, p, p.tee); if (!hasCoaches(g) && p.noCoach) p = Object.assign({}, p, p.noCoach); return '<div class="card perk"><span class="p-icon">' + icon(p.icon) + '</span><span><b>' + esc(p.title) + '</b><span>' + esc(p.text) + '</span></span></div>'; }).join('') + '</div>' +
      '</section>' +
      '<footer class="l-foot"><span>' + esc(g.label + ' · ' + gymPlace(g)) + '</span><span>Questions? <a href="mailto:' + esc(g.contactEmail) + '">' + esc(g.contactEmail) + '</a></span></footer>' +
    '</div>' + toastHtml();
  }

  /* ============================================================ sign-up flow */

  function joinSteps(d) {
    // The gym comes first (11/23/2026): it decides the ways to pay and the coaches to rank.
    var steps = ['gym'];
    // The price step: every remote sign-up, and a member's at a gym that charges members (Iron View:
    // $99 on the card on file in Zen Planner, Kevin 12/5/2026), with the spouse discount where offered.
    if (hasPriceStep(d)) steps.push('payment');
    steps.push('about', 'goal', 'track');
    if (needsDetails(d)) steps.push('details');
    // A gym that lists no coaches yet skips ranking them (the server leaves Coach Ranking blank).
    if (!gymIdOf(d.gym) || gymInfo(d.gym).coaches.length) steps.push('coaches');
    // The gym's add-ons (1.10.0, Kevin 12/8/2026), when it has any for them: Members-only ones aren't a remote spot's.
    if (gymIdOf(d.gym) && addOnsFor(gymInfo(d.gym), d.memberType).length) steps.push('addons');
    steps.push('review');
    return steps;
  }
  function needsDetails(d) { var t = d.track; return !!(t.nutrition || t.sleep || t.protein || t.hydration || t.finishers || t.skill || t.mobility); }
  function trackAnswered(d) { return C.tracking.every(function (t) { return d.track[t.id] === true || d.track[t.id] === false; }); }
  /** A habit still to answer, none of their own typed, or a habit missing its details. */
  function habitsIncomplete(d) {
    return !trackAnswered(d) || (d.track.other === true && !ownList(d.other).length) || (needsDetails(d) && Object.keys(validateStep('details', d)).length > 0);
  }
  /** Whether Continue on this step shows the habits first instead of going back to Review (joinNext). */
  function habitsFirst(step, d) {
    return step !== 'track' && step !== 'details' && step !== 'review' && (habitsIncomplete(d) || (step === 'goal' && !!S.habitsAt && habitsKey(d) !== S.habitsAt));
  }
  /**
   * On the way back to Review (12/7/2026), to the habits with what needs an answer marked; when they
   * all have one but a habit is missing its details, straight to Details, marked. A new goal that
   * changed the habits (showChanges) always shows the habits page first.
   */
  function toHabits(d, showChanges) {
    var e = validateStep('track', d);
    // The page opens on the first thing to fix, not at the top: on a long checklist the only mark can
    // be off-screen (Other's text is the last row; Skill work is the fourth card on Details).
    S.scrollToError = true;
    if (!showChanges && !Object.keys(e).length) { S.errors = validateStep('details', d); go('#/join/details'); return; }
    S.errors = e;
    go('#/join/track');
  }

  function flowFrame(opts) {
    var steps = opts.steps || [];
    var idx = steps.indexOf(opts.step);
    var bars = steps.map(function (s, i) { return '<span class="' + (i <= idx ? 'is-on' : '') + '"></span>'; }).join('');
    return '<div class="flow">' +
      '<header class="flow-head"><div class="flow-head-inner">' +
        '<button class="icon-btn" data-act="' + (opts.backAct || 'back') + '" aria-label="Back">' + icon('chevL') + '</button>' +
        (steps.length ? '<div class="flow-steps" aria-hidden="true">' + bars + '</div><span class="flow-count">' + (idx + 1) + ' of ' + steps.length + '</span>' : '<div style="flex:1"></div>') +
      '</div></header>' +
      '<main class="flow-body">' + (S.formError ? '<div class="form-error" role="alert">' + esc(S.formError) + '</div>' : '') + opts.body + '</main>' +
      '<footer class="flow-foot"><div class="flow-foot-inner">' + opts.foot + '</div></footer>' +
    '</div>' + toastHtml();
  }

  function viewJoin(step) {
    var d = S.draft;
    if (!d.memberType) { setTimeout(function () { go('#/'); }, 0); return ''; }
    var steps = joinSteps(d);
    // A member on the price step while the config loaded, at a gym that turned out not to charge
    // members: on to the step after it (or back to Review), not back to the gym step. The same for
    // the Add-ons step at a gym whose add-ons are gone since the page loaded: on to Review.
    if ((step === 'payment' || step === 'addons') && steps.indexOf(step) < 0 && gymIdOf(d.gym)) {
      var onTo = S.returnToReview || step === 'addons' ? 'review' : steps[steps.indexOf('gym') + 1];
      setTimeout(function () { location.replace('#/join/' + onTo); }, 0);
      return '';
    }
    if (steps.indexOf(step) < 0) step = steps[0];
    // Every later step needs the gym. A sign-up saved on this phone before 11/23/2026 has none: the
    // gym step first, then back to the step they were on. It starts on the link's gym, or the one
    // this phone remembers, as a new sign-up does (they can still pick another).
    if (step !== 'gym' && !gymIdOf(d.gym)) {
      S.resumeStep = step;
      var known = linkGym() || rememberedGym();
      if (known) { d.gym = known; fitDraftToGym(d); saveDraft(); }
      setTimeout(function () { location.replace('#/join/gym'); }, 0);
      return '';
    }
    var body = '';
    var nextLabel = 'Continue';
    if (step === 'gym') body = stepGym(d);
    else if (step === 'payment') body = stepPayment(d);
    else if (step === 'about') body = stepAbout(d);
    else if (step === 'goal') body = stepGoal(d, 'What’s your main focus?', 'We’ll tailor your coaching tips to it.');
    else if (step === 'track') body = stepTrack(d);
    else if (step === 'details') body = stepDetails(d);
    else if (step === 'coaches') { body = stepCoaches(d); nextLabel = d.coaches.length ? 'Continue' : 'Skip — no preference'; }
    else if (step === 'addons') {
      // ("Skip — no add-ons" under an included one would read as giving it up, and with nothing to pick
      // there's nothing to skip.)
      var offered = addOnsFor(gymInfo(d.gym), d.memberType);
      body = stepAddOns(d);
      nextLabel = pickedAddOns(d).length || offered.some(isIncluded) || !offered.some(function (a) { return a.kind === 'request'; }) ? 'Continue' : 'Skip — no add-ons';
    }
    else if (step === 'review') { body = stepReview(d); nextLabel = lostSignUp(d) ? 'Try again' : 'Create my account'; S.returnToReview = false; }
    // (Plain Continue when it will show the habits first: a new goal changed them, or one needs an answer.)
    if (S.returnToReview && step !== 'review' && !habitsFirst(step, d)) nextLabel = 'Back to review';
    var foot = '<button class="btn btn-primary" data-act="next" data-step="' + step + '"' + (S.busy || (step === 'payment' && !S.configOk) ? ' disabled' : '') + '>' + (S.busy ? '<span class="spinner"></span>' : esc(nextLabel)) + '</button>';
    return flowFrame({ steps: steps, step: step, body: body, foot: foot });
  }

  /** Whether this sign-up was sent and no answer ever came (sendSignUp): it may be saved already. */
  function lostSignUp(d) { return !!S.lostSignUp && S.lostSignUp === d.email.trim(); }

  function fieldErr(name) { return S.errors[name] ? '<span class="error">' + esc(S.errors[name]) + '</span>' : ''; }

  /**
   * The spouse discount (Kevin, 12/5/2026: "spouses get 50% off", $49.50 at Iron View), at a gym that
   * offers one: the regular price, or the discount with the name of who's paying it. It's for a
   * spouse or anyone in the family, as Iron View's Zen Planner event says (Kevin, 12/9/2026): the
   * first to sign up pays the full price and the others pick the discount.
   */
  function spouseChoice(d, g) {
    if (!g.spouseDiscount) return '';
    var full = money(priceFor(g, d.memberType, false)), less = money(priceFor(g, d.memberType, true)), on = !!d.spouse;
    var opt = function (val, title, sub, ic) {
      var is = on === val;
      return '<button class="option' + (is ? ' is-on' : '') + '" data-act="spouse" data-on="' + (val ? '1' : '0') + '" aria-pressed="' + is + '"><span class="o-icon">' + icon(ic) + '</span><span class="o-text"><span class="o-title">' + esc(title) + '</span><span class="o-sub">' + esc(sub) + '</span></span><span class="radio"></span></button>';
    };
    return '<div class="kicker" style="margin-bottom:10px">Is your spouse or family doing it too?</div>' +
      '<div class="option-list spouse-list">' +
        opt(false, 'Regular price · ' + full, 'Just me, or the first in my family to sign up', 'user') +
        opt(true, 'Spouse or family discount · ' + less, g.spouseDiscount + '% off: my spouse or a family member is signing up at ' + full, 'users') +
      '</div>' +
      (on ? '<label class="field" style="margin-top:14px"><span class="label">Their name</span><input class="input' + (S.errors.spouseName ? ' is-invalid' : '') + '" data-field="spouseName" value="' + esc(d.spouseName) + '" autocomplete="off" autocapitalize="words" maxlength="60" placeholder="First and last name">' +
        (S.errors.spouseName ? fieldErr('spouseName') : '<span class="hint">Name the person paying ' + esc(full) + '. Everyone else in your family gets ' + esc(g.spouseDiscount) + '% off.</span>') + '</label>' : '');
  }

  function stepPayment(d) {
    var c = S.config;
    var member = d.memberType === 'member';
    // Until the server answers, no prices, handles or pay links: during a beta this page is about
    // to say "don't send any money" (and if it can't be reached, a saved copy may be out of date).
    if (!S.configOk) {
      return '<h1>' + (member ? 'Current Koda Member' : 'Remote Participant') + '</h1>' + (S.configLoaded
        ? '<p class="lead">We can’t reach Koda right now, so the ' + (member ? 'price' : 'payment options') + ' can’t show yet.</p><button class="btn btn-secondary" data-act="config-retry">Try again</button>'
        : '<p class="lead muted" role="status">Loading…</p>');
    }
    // Beta test: the same choices, but nothing that sends money.
    var beta = !!betaInfo();
    if (beta) d.sawBeta = true;
    var g = gymInfo(d.gym), weeks = Math.round(c.lengthDays / 7);
    // A gym with a Pay Link (1.10.0, Kevin 12/8/2026): members and remote people alike pay in its
    // PushPress, once their account is made (no link out of the sign-up halfway through: design
    // review, 12/8/2026). Nothing to pick here: the price, the spouse discount, and where it's paid.
    if (g.payLink) {
      var ppType = member ? 'member' : 'remote';
      return '<h1>' + (member ? 'Current Koda Member' : 'Remote Participant') + '</h1><p class="lead">' +
        (member ? '' : remoteLead(g)) +
        '<b style="color:var(--text)">' + esc(money(member ? g.memberPrice : g.remotePrice)) + '</b> for all ' + weeks + ' weeks' + (member ? ', including your challenge ' + (g.teeOnly ? 'T-shirt.' : 'shirt or tank.') : '.') + '</p>' +
        spouseChoice(d, g) + pushPressBox(g, ppType, priceFor(g, ppType, d.spouse), beta);
    }
    // A member at a gym that charges members (Kevin, 12/5/2026: "Zen Planner, like 2026"): the price,
    // the spouse discount, and where it's charged. Nothing is paid here.
    if (member) {
      var due = money(priceFor(g, 'member', d.spouse));
      return '<h1>Current Koda Member</h1><p class="lead"><b style="color:var(--text)">' + esc(money(g.memberPrice)) + '</b> for all ' + weeks + ' weeks, including your challenge ' + (g.teeOnly ? 'T-shirt.' : 'shirt or tank.') + '</p>' +
        spouseChoice(d, g) +
        '<div class="pay-detail member-charge" style="margin-top:16px"><div class="kicker">' + (beta ? 'Beta test: nothing to pay' : 'Nothing to pay here') + '</div><p class="muted" style="margin:6px 0 0;font-size:14px">' +
          (beta ? 'In the real challenge, ' + esc(due) + ' goes on the card on file in your ' + esc(billingName(g)) + ' account.'
            : 'We’ll charge <b style="color:var(--text)">' + esc(due) + '</b> to the card on file in your ' + esc(billingName(g)) + ' account.') + '</p></div>';
    }
    // The gym's own ways to pay (the Gyms tab), never another gym's: a blank Venmo or Zelle isn't
    // offered. A card is, at every gym (Kevin, 11/23/2026: "put a placeholder for the card link,
    // we'll add one later"): with the gym's card link (Iron View's Zen Planner event, 12/9/2026), its
    // checkout, once their account is made; without one yet, we email them a secure link, as Iron View
    // did before it had one. A spouse pays the discounted price.
    var offered = payMethods(g), price = money(priceFor(g, 'remote', d.spouse)), priceNum = priceFor(g, 'remote', d.spouse), cardUrl = cardUrlFor(g, priceNum);
    var methods = [
      { id: 'venmo', title: 'Venmo', sub: g.venmo, icon: 'phone' },
      { id: 'zelle', title: 'Zelle', sub: g.zelle, icon: 'bank' },
      { id: 'card', title: 'Credit card', sub: cardUrl ? 'Secure online checkout' : 'We’ll email you a secure link', icon: 'card' },
    ].filter(function (m) { return offered.indexOf(m.id) >= 0; });
    var picked = offered.indexOf(d.payment) >= 0 ? d.payment : '';
    var detail = '';
    var venmoNote = 'Koda Resolutions 2027' + (d.first || d.last ? ' - ' + (d.first + ' ' + d.last).trim() : '');
    // A card picked with no checkout link yet: its note says the link comes by email and the spot is
    // confirmed once the payment comes in, so the same line under the options is left off.
    var cardLater = picked === 'card' && !cardUrl && !beta;
    if (picked === 'venmo') {
      detail = '<div class="pay-detail"><div class="kicker">Send ' + esc(price) + ' on Venmo to</div><div class="big">' + esc(g.venmo) + '</div><p class="muted" style="margin:6px 0 12px;font-size:14px">Put your name and “Resolutions” in the note.</p>' +
        (!beta && venmoPayUrl(venmoNote, g, priceNum) ? '<a class="btn btn-primary btn-sm" href="' + esc(venmoPayUrl(venmoNote, g, priceNum)) + '" target="_blank" rel="noopener">' + icon('phone', 'ico-sm') + 'Pay ' + esc(price) + ' on Venmo</a>' : '') + '</div>';
    } else if (picked === 'zelle') {
      detail = '<div class="pay-detail"><div class="kicker">Send ' + esc(price) + ' with Zelle to</div><div class="big">' + esc(g.zelle) + '</div><p class="muted" style="margin:6px 0 12px;font-size:14px">Use your bank’s app and put your name in the memo.</p>' +
        '<button class="btn btn-secondary btn-sm" data-act="copy" data-text="' + esc(g.zelle) + '">' + icon('copy', 'ico-sm') + 'Copy</button></div>';
    } else if (cardLater) {
      detail = '<div class="pay-detail card-later"><p style="margin:0;font-size:14px"><b>We’ll email you a secure link to pay ' + esc(price) + ' by card.</b> You can finish signing up now; your spot is confirmed once your payment comes in.</p></div>';
    } else if (picked === 'card') {
      // No link out of the sign-up halfway through (1.11.0, as at a gym with a Pay Link): a checkout
      // page can look like the sign-up itself (Iron View's says "Sign Up Now"), and someone who pays
      // there and stops has no account. Its button comes on the welcome screen, then the welcome
      // email, Today and the Profile.
      detail = '<div class="pay-detail card-checkout"><div class="kicker">Pay ' + esc(price) + ' by card</div><p class="muted" style="margin:6px 0 0;font-size:14px">You’ll get the button to our secure checkout as soon as you create your account.</p></div>';
    }
    if (beta && picked) {
      detail = '<div class="pay-detail"><div class="kicker">Beta test: nothing to pay</div><p class="muted" style="margin:6px 0 0;font-size:14px">In the real challenge, this is where you’d send ' + esc(price) + ' ' +
        esc(picked === 'venmo' ? 'on Venmo to ' + g.venmo : picked === 'zelle' ? 'with Zelle to ' + g.zelle : 'by card') + '.</p></div>';
    }
    // (Every gym has at least the card, so there's always a way to pick.)
    var choose = '<div class="kicker" style="margin-bottom:10px">How would you like to pay?</div>' +
      '<div class="option-list">' + methods.map(function (m) {
        return '<button class="option' + (picked === m.id ? ' is-on' : '') + '" data-act="pay" data-method="' + m.id + '" aria-pressed="' + (picked === m.id) + '"><span class="o-icon">' + icon(m.icon) + '</span><span class="o-text"><span class="o-title">' + esc(m.title) + '</span><span class="o-sub">' + esc(m.sub) + '</span></span><span class="radio"></span></button>';
      }).join('') + '</div>' + fieldErr('payment') + detail;
    return '<h1>Remote Participant</h1><p class="lead">' + remoteLead(g) + '<b style="color:var(--text)">' + esc(money(g.remotePrice)) + '</b> for all ' + weeks + ' weeks.</p>' +
      (beta ? '<div class="callout callout-warn beta-pay" style="margin-bottom:16px">' + icon('info') + '<span><b style="color:inherit">Beta test: don’t send any money.</b> Pick any option to see how it works. Beta sign-ups never pay.</span></div>' : '') +
      (g.spouseDiscount ? spouseChoice(d, g) + '<div style="height:18px"></div>' : '') +
      choose +
      (beta || cardLater ? '' : '<p class="muted" style="font-size:13.5px;margin-top:16px">Your spot is confirmed once we see your payment. You can keep signing up now.</p>');
  }
  /**
   * Where the money goes at a gym with a Pay Link (1.10.0 design review, 12/8/2026): its PushPress,
   * after the account is made (its button comes on the welcome screen, then Today and the Profile).
   * Someone owing another amount than the gym's (a spouse's) hears the gym will send them a link.
   */
  function pushPressBox(g, type, due, beta) {
    var button = !!payLinkFor(g, type, due);
    return '<div class="pay-detail pushpress-box" style="margin-top:16px"><div class="kicker">' + (beta ? 'Beta test: nothing to pay' : 'Pay in PushPress') + '</div>' +
      '<p class="muted" style="margin:6px 0 0;font-size:14px">' + (beta
        ? 'In the real challenge, you’d pay ' + esc(money(due)) + ' in ' + esc(g.name) + '’s PushPress.'
        : esc(g.name) + ' takes the <b style="color:var(--text)">' + esc(money(due)) + '</b> in its PushPress. ' +
          (button ? 'You’ll get the button as soon as you create your account.' : esc(g.short) + ' will send you a PushPress link for it once you create your account.') +
          ' Already paid there? You’re all set.') + '</p>' + payNoteHtml(g) + '</div>';
  }

  /**
   * The sign-up's first step (11/23/2026), and the Profile's gym picker: six tiles with each gym's
   * colors, name and city. Picking one switches the page to that gym's colors.
   */
  function stepGym(d, editing) {
    var lead = editing ? 'Your gym sets your coaches, your team and your leaderboard. You can change it until Day 1.'
      : d.memberType === 'remote' ? 'Which Koda gym’s challenge are you joining? Your coaches, your team and your leaderboard come from that gym.'
      : 'Which Koda gym do you train at? Your coaches, your team and your leaderboard are your gym’s.';
    var mine = gymIdOf(d.gym);
    // A remote participant who moves is then asked to pay the new gym: one who already paid the old
    // one (before Kevin marked it) shouldn't pay twice (review, 11/23/2026).
    var person = editing && S.me && S.me.person;
    // Someone paying by PushPress (1.10.0 design review, 12/8/2026: anyone whose Payment says so,
    // member or remote) may have paid their gym already: a move doesn't re-price them, and Kevin
    // checks before anyone is charged.
    var pushPress = !!person && person.payment === 'PushPress';
    var paidNote = pushPress
      ? '<div class="note gym-paid-note" style="margin-bottom:14px">' + icon('info', 'ico-sm') + ' <b>Already paid in ' + esc(gymInfo(person.gym).name) + '’s PushPress?</b> You’re all set: we’ll sort it out.</div>'
      : person && person.type === 'Remote' && !person.paid
      ? '<div class="note gym-paid-note" style="margin-bottom:14px">' + icon('info', 'ico-sm') + ' <b>Already paid?</b> You’re all set: we’ll move your payment over.</div>' : '';
    // (12/5/2026) Before they save a move: what they'd owe at the gym picked, which the server writes
    // on the move unless they've been marked paid (the same sum as res27RepriceCells_).
    var priceNote = '';
    var reprices = person && !pushPress && (person.payState ? person.payState === 'owed' || person.payState === 'none' : person.paid !== true);
    if (person && mine && mine !== person.gym && reprices && (person.type === 'Member' || person.type === 'Remote')) {
      // (A member the server sends paid null for owes nothing where they are, whatever the row's Price.)
      var ng = gymInfo(mine), now = priceFor(ng, person.type, !!person.spouse && ng.spouseDiscount > 0);
      var before = person.type === 'Member' && (person.paid === null || person.paid === undefined) ? 0 : owed(person, gymInfo(person.gym));
      // (At a gym with a Pay Link it's paid in its PushPress, member or remote: 1.10.0.)
      if (person.type === 'Member' && now) priceNote = 'At ' + ng.name + ', Resolutions is ' + money(now) + ' for members, ' + (ng.payLink ? 'paid in its PushPress.' : 'charged to the card on file in your ' + billingName(ng) + ' account.');
      else if (person.type === 'Member' && before) priceNote = ng.name + ' doesn’t charge members through this app, so nothing would be charged for Resolutions here.';
      else if (person.type === 'Remote' && ng.payLink) priceNote = 'Your remote spot at ' + ng.name + ' is ' + money(now) + ', paid in its PushPress.';
      else if (person.type === 'Remote' && now !== before) priceNote = 'Your remote spot at ' + ng.name + ' is ' + money(now) + '.';
    }
    // (1.8.0) Someone with a tank moving to a gym that does T-Shirts only picks a size with the move.
    var swap = needsTee(d);
    if (swap) fitShirt(d, gymInfo(mine));
    return '<h1>Your gym</h1><p class="lead">' + esc(lead) + '</p>' + paidNote +
      '<div class="gym-grid" role="radiogroup" aria-label="Your gym">' + C.gyms.map(function (def) {
        var g = gymInfo(def.id), on = mine === def.id;
        return '<button class="gym-tile' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + on + '" data-act="pick-gym" data-id="' + def.id + '">' + swatchHtml(def.id) +
          '<span class="g-title">' + esc(g.name) + '</span><span class="g-sub">' + esc(g.city) + '</span>' + (on ? '<span class="g-check">' + icon('check', 'ico-sm') + '</span>' : '') + '</button>';
      }).join('') + '</div>' + fieldErr('gym') +
      (priceNote ? '<div class="note gym-price-note" role="status" style="margin-top:14px">' + icon('info', 'ico-sm') + ' ' + esc(priceNote) + '</div>' : '') +
      (swap ? '<div class="gym-shirt" style="margin-top:18px"><p class="muted" style="margin:0 0 10px;font-size:14px">' + esc(gymInfo(mine).name) + ' is doing T-Shirts only, so choose a size to swap your ' + shirtName(S.me.person.shirt) + ' for.</p>' + sizeChips(d) + '</div>' : '');
  }
  /** Profile's gym picker: whether the gym picked does T-Shirts only and this person has a tank (that isn't ordered yet). */
  function needsTee(d) {
    var person = S.edit && S.edit.section === 'gym' && S.me && S.me.person, mine = gymIdOf(d.gym);
    return !!(person && mine && mine !== person.gym && isTank(person.shirt) && gymInfo(mine).teeOnly && !shirtsOrdered());
  }
  /**
   * After a different gym is picked: a way to pay or coach picks from the gym before don't carry over.
   * sameGym: its details are fresh, but it's still their gym (the server turned the sign-up down).
   */
  function fitDraftToGym(d, sameGym) {
    var g = gymInfo(d.gym);
    if (d.payment && payMethods(g).indexOf(d.payment) < 0) d.payment = '';
    // (The spouse choice and name stay: a gym with no spouse discount just doesn't use them, as on the
    // server, so picking Iron View back still has the discount: 2nd review, 12/5/2026.)
    d.coaches = (d.coaches || []).filter(function (name) { return g.coaches.indexOf(name) >= 0; });
    // (A T-Shirt only because the gym before had no tank, with no size yet, isn't a choice they made.)
    if (!sameGym && !g.teeOnly && d.shirt === 'tee' && !d.size) d.shirt = '';
    fitShirt(d, g);
    // Add-ons picked are the gym's own (and a remote spot doesn't keep a Members-only one).
    d.addOns = pickedAddOns(d).map(function (a) { return a.key; });
  }

  /**
   * The sign-up's Add-ons step (1.10.0, Kevin 12/8/2026: the gyms' optional extras). Request ones
   * can be picked: they're sent on when the account is made, and nothing is charged here. A link one
   * to a contact or info page has its button, opening a new tab (app 1.9.2, Kevin 12/14/2026: "put a
   * link to contact erica on the add ons page on sign up"). One with a dollar price is a booking or a
   * checkout, so it's only listed, to book after joining: someone who pays there and stops has no
   * account (the rule card checkouts follow since 1.11.0). What the gym includes is listed first,
   * with nothing to tap (12/9/2026).
   */
  function stepAddOns(d) {
    var g = gymInfo(d.gym), list = addOnsFor(g, d.memberType), picked = d.addOns || [];
    var asks = list.filter(function (a) { return a.kind === 'request'; }), links = list.filter(function (a) { return a.kind === 'link'; }), included = list.filter(isIncluded);
    return '<h1>Want any extras?</h1><p class="lead">Optional extras at ' + esc(g.name) + '.' + (asks.length ? ' Nothing is charged here: we pass on what you add when you create your account, and they’ll reach out about details. You can also add them later from Profile › Add-ons.' : '') + '</p>' +
      (included.length ? '<div class="addon-list addon-incl">' + included.map(function (a) { return '<div class="card addon">' + addOnHead(a, 'h2') + addOnDetails(a) + '</div>'; }).join('') + '</div>' : '') +
      (asks.length ? '<div class="addon-list">' + asks.map(function (a) {
        var on = picked.indexOf(a.key) >= 0;
        return '<div class="card addon' + (on ? ' is-on' : '') + '">' + addOnHead(a, 'h2') + addOnDetails(a) +
          '<div class="addon-foot"><button class="btn btn-sm addon-toggle ' + (on ? 'btn-primary' : 'btn-secondary') + '" data-act="addon-toggle" data-key="' + esc(a.key) + '" aria-pressed="' + on + '" aria-label="Add ' + esc(a.name) + '">' +
            icon(on ? 'check' : 'plus', 'ico-sm') + (on ? 'Added' : 'Add it') + '</button></div></div>';
      }).join('') + '</div>' : '') +
      (links.length ? '<h2 class="addon-also">Also at ' + esc(g.short) + '</h2><p class="muted addon-also-note">' + linksNote(links) + '</p>' +
        '<div class="addon-list">' + links.map(function (a) { return '<div class="card addon addon-link">' + addOnHead(a, 'h3') + addOnDetails(a) + (paysThere(a) ? '' : '<div class="addon-foot">' + addOnLink(a) + '</div>') + '</div>'; }).join('') + '</div>' : '');
  }
  /** A link add-on with a dollar price ("$60 for Koda members", "$39"): a booking or a checkout, which the sign-up only lists (1.9.2). */
  function paysThere(a) { return a.kind === 'link' && /\$\s*\d/.test(a.price); }
  /** The line under "Also at …" on the sign-up: come back to this tab after a button, and the ones listed only are for after joining. */
  function linksNote(links) {
    var opens = links.filter(function (a) { return !paysThere(a); });
    if (!opens.length) return 'Book these after you join, from Profile › Add-ons.';
    return (opens.length === 1 ? '“' + esc(opens[0].button) + '” opens' : 'Each button opens') + ' in a new tab. Come back to this tab to finish signing up.' +
      (opens.length < links.length ? ' Book the others after you join, from Profile › Add-ons.' : '');
  }
  /** An add-on's name and price, then its one-line summary. */
  function addOnHead(a, tag) {
    return '<div class="addon-head"><' + tag + ' class="addon-name">' + esc(a.name) + '</' + tag + '>' + (a.price ? '<span class="addon-price' + (isIncluded(a) ? ' is-in">' + icon('check', 'ico-sm') : '">') + esc(a.price) + '</span>' : '') + '</div>' +
      (a.summary ? '<p class="addon-sum">' + esc(a.summary) + '</p>' : '');
  }
  /** "More details" (the add-on's name for screen readers), with its lines as a list. Its id keeps it open through a repaint. */
  function addOnDetails(a) {
    if (!a.details.length) return '';
    return '<details class="addon-more" id="addon-' + esc(a.key) + '"><summary>More details<span class="sr-only"> about ' + esc(a.name) + '</span>' + icon('chevR', 'ico-sm acc-chev') + '</summary>' +
      '<ul>' + a.details.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>';
  }
  /** A link add-on's button: its page in a new tab (Profile › Add-ons, and the sign-up's Add-ons step since 1.9.2). */
  function addOnLink(a) {
    return '<a class="btn btn-secondary btn-sm" href="' + esc(a.link) + '" target="_blank" rel="noopener">' + icon('external', 'ico-sm') + esc(a.button) + '<span class="sr-only">: ' + esc(a.name) + ' (opens in a new tab)</span></a>';
  }

  /**
   * How a remote person gets their shirt (12/27/2026, Kevin: "give them an option between pick up at the
   * gym or shipping. As long as it's a US address we won't charge them extra", and from outside the US
   * "tell them to contact us for options"): on the sign-up under the size, and on the Profile.
   */
  function deliveryFields(d, noLabel) {
    var g = gymInfo(d.gym), box = function (f, label, more, cls) {
      return '<label class="field' + (cls || '') + '"><span class="label">' + label + '</span><input class="input' + (S.errors[f] ? ' is-invalid' : '') + '" data-field="' + f + '" value="' + esc(d[f]) + '" ' + more + '>' + fieldErr(f) + '</label>';
    };
    var pick = function (id, ic, title, sub) {
      var on = d.delivery === id;
      return '<button class="option' + (on ? ' is-on' : '') + '" data-act="delivery" data-val="' + id + '" aria-pressed="' + on + '"><span class="o-icon">' + icon(ic) + '</span><span class="o-text"><span class="o-title">' + esc(title) + '</span>' + (sub ? '<span class="o-sub">' + esc(sub) + '</span>' : '') + '</span><span class="radio"></span></button>';
    };
    return '<div class="field delivery">' + (noLabel ? '' : '<span class="label">How do you want your shirt?</span>') +
      '<div class="option-list" role="group" aria-label="How do you want your shirt?">' + pick('pickup', 'shirt', 'Pick up at ' + g.name) + pick('ship', 'home', 'Ship it to me', 'Free to a US address') + pick('abroad', 'globe', 'I’m outside the US') + '</div>' + fieldErr('delivery') +
      (d.delivery === 'ship' ? '<div class="pay-detail ship-to">' +
        box('street', 'Street address', 'autocomplete="shipping address-line1" autocapitalize="words" maxlength="120"') +
        box('apt', 'Apt or unit (optional)', 'autocomplete="shipping address-line2" maxlength="60"') +
        box('city', 'City', 'autocomplete="shipping address-level2" autocapitalize="words" maxlength="60"') +
        '<div class="row-2"><label class="field"><span class="label">State</span><select class="input' + (S.errors.state ? ' is-invalid' : '') + '" data-field="state" autocomplete="shipping address-level1"><option value="">Choose</option>' +
          STATES.map(function (s) { return '<option' + (d.state === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>' + fieldErr('state') + '</label>' +
          box('zip', 'ZIP code', 'inputmode="text" autocomplete="shipping postal-code" maxlength="12"') + '</div>' +
        '</div>'
      : d.delivery === 'abroad' ? '<div class="note ship-abroad">' + icon('mail', 'ico-sm') + ' Email <a href="mailto:' + esc(g.contactEmail) + '">' + esc(g.contactEmail) + '</a> and we’ll go over your options.</div>' : '') + '</div>';
  }
  /** That choice in words, for Review and the Profile ('' when there's none yet). */
  function deliveryText(how, address, g) {
    return how === 'pickup' ? 'Pick up at ' + g.name : how === 'ship' ? 'Ship to ' + address : how === 'abroad' ? 'Outside the US' : '';
  }

  function shirtFields(d) {
    var g = gymInfo(d.gym);
    fitShirt(d, g);
    if (g.teeOnly) return sizeChips(d, 'Challenge T-Shirt size');
    return '<div class="field"><span class="label">Challenge shirt</span>' +
      '<div class="shirt-grid" role="group" aria-label="Shirt style">' +
        // (The styles the server takes: one from before 1.17.0 has no Cropped Muscle Tank.)
        Object.keys(SHIRTS).filter(function (id) { return S.config.sizes[id]; }).map(function (id) {
          var on = d.shirt === id;
          return '<button class="shirt-pick' + (on ? ' is-on' : '') + '" data-act="shirt" data-shirt="' + id + '" aria-pressed="' + on + '">' + shirtArt(id) + '<span>' + esc(shirtName(id)) + '</span></button>';
        }).join('') +
      '</div>' + fieldErr('shirt') + '</div>' + (d.shirt ? sizeChips(d) : '');
  }
  function sizeChips(d, label) {
    return '<div class="field size-field"><span class="label">' + esc(label || shirtName(d.shirt) + ' size') + '</span><div class="chips" role="group" aria-label="Size">' +
      sizesFor(d, gymInfo(d.gym)).map(function (s) { return '<button class="chip' + (d.size === s ? ' is-on' : '') + '" data-act="size" data-size="' + s + '" aria-pressed="' + (d.size === s) + '">' + s + '</button>'; }).join('') +
    '</div>' + fieldErr('size') + '</div>';
  }

  /**
   * A style was picked: its sizes come up under the pictures, behind the Continue bar on most screens,
   * so bring them up above it. (Measured: scrollIntoView with a scroll-margin left them behind the bar
   * in an older Chrome, where they were already inside the window.)
   */
  function showSizes() { showAboveBar('.size-field'); }
  /** (keep: something that stays in sight under the page's top bar, for what's taller than the screen.) */
  function showAboveBar(sel, keep) {
    var sizes = document.querySelector(sel), bar = document.querySelector('.flow-foot'), top = keep && document.querySelector(keep), head = document.querySelector('.flow-head');
    var under = sizes && bar ? sizes.getBoundingClientRect().bottom - bar.getBoundingClientRect().top : 0;
    if (top && head) under = Math.min(under, top.getBoundingClientRect().top - head.getBoundingClientRect().bottom - 8);
    if (under > 0) window.scrollBy({ top: under, behavior: 'smooth' });
  }

  /** "Did you mean name@gmail.com?" under the email box: one tap puts it in, and they can just carry on. */
  function emailFixHtml(d) {
    var fix = S.emailTaken ? '' : emailFix(d.email);
    return fix ? '<span class="hint email-fix">Did you mean <button class="btn-link" type="button" data-act="email-fix">' + esc(fix) + '</button>?</span>' : '';
  }
  /**
   * That line, brought up to date a moment after the last key (not at each one: "gmail.co" is on the way
   * to "gmail.com"), without a repaint, so the box keeps its cursor.
   */
  function showEmailFix() {
    clearTimeout(S.emailFixTimer);
    S.emailFixTimer = setTimeout(function () {
      var el = document.getElementById('emailFix'), html = emailFixHtml(S.draft);
      if (el && el.innerHTML !== html) el.innerHTML = html;
    }, 700);
  }

  function stepAbout(d) {
    return '<h1>About you</h1><p class="lead">You’ll sign in with your email and a simple password. We’ll keep you signed in on this device.</p>' +
      '<div class="row-2">' +
        '<label class="field"><span class="label">First name</span><input class="input' + (S.errors.first ? ' is-invalid' : '') + '" data-field="first" value="' + esc(d.first) + '" autocomplete="given-name" autocapitalize="words" data-autofocus>' + fieldErr('first') + '</label>' +
        '<label class="field"><span class="label">Last name</span><input class="input' + (S.errors.last ? ' is-invalid' : '') + '" data-field="last" value="' + esc(d.last) + '" autocomplete="family-name" autocapitalize="words">' + fieldErr('last') + '</label>' +
      '</div>' +
      // (Above the email, which stays right before the password: that's the box a phone saves as the username.)
      '<label class="field"><span class="label">Phone number</span><input class="input' + (S.errors.phone ? ' is-invalid' : '') + '" type="tel" inputmode="tel" data-field="phone" value="' + esc(d.phone) + '" autocomplete="tel">' +
        (S.errors.phone ? fieldErr('phone') : '<span class="hint">So your gym can reach you about the challenge.</span>') + '</label>' +
      '<label class="field"><span class="label">Email</span><input class="input' + (S.errors.email ? ' is-invalid' : '') + '" type="email" inputmode="email" data-field="email" value="' + esc(d.email) + '" autocomplete="email" autocapitalize="off" spellcheck="false">' + fieldErr('email') +
        '<span id="emailFix" role="status">' + emailFixHtml(d) + '</span>' +
        (S.emailTaken ? '<span class="error">This email is already signed up. <a href="#/signin">Sign in instead</a></span>' : '') + '</label>' +
      '<label class="field"><span class="label">Create a password</span><span class="input-wrap"><input class="input' + (S.errors.password ? ' is-invalid' : '') + '" type="password" data-field="password" value="' + esc(S.password) + '" autocomplete="new-password" minlength="6"><button class="icon-btn reveal" type="button" data-act="reveal" aria-label="Show password">' + icon('eye') + '</button></span>' +
        (S.errors.password ? fieldErr('password') : '<span class="hint">At least 6 characters.</span>') + '</label>' +
      shirtFields(d) + (d.memberType === 'remote' ? deliveryFields(d) : '');
  }

  function stepGoal(d, title, lead) {
    return '<h1>' + esc(title) + '</h1><p class="lead">' + esc(lead) + '</p>' +
      '<div class="goal-grid" role="radiogroup" aria-label="Main focus">' + C.goals.map(function (g) {
        var on = d.goal === g.id;
        return '<button class="goal' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + on + '" data-act="goal" data-goal="' + g.id + '"><span class="g-icon">' + icon(g.icon, 'ico-lg') + '</span><span class="g-title">' + esc(g.label) + '</span><span class="g-sub">' + esc(g.blurb) + '</span></button>';
      }).join('') + '</div>' + fieldErr('goal');
  }

  function ynHtml(act, attrs, value, label) {
    return '<div class="yn" role="group" aria-label="' + esc(label) + '">' +
      '<button class="yn-btn yes' + (value === true ? ' is-on' : '') + '" data-act="' + act + '" ' + attrs + ' data-val="1" aria-pressed="' + (value === true) + '">' + (value === true ? icon('check', 'ico-sm') : '') + 'Yes</button>' +
      '<button class="yn-btn no' + (value === false ? ' is-on' : '') + '" data-act="' + act + '" ' + attrs + ' data-val="0" aria-pressed="' + (value === false) + '">No</button></div>';
  }

  function stepTrack(d, editing) {
    var flag = !!S.errors.track, goal = goalLabel(d.goal);
    // "Recommended" marks the habits for their goal (12/7/2026), on sign-up and on Profile alike.
    return '<h1>' + (editing ? 'Your daily checklist' : 'What do you want to track each day?') + '</h1>' +
      '<p class="lead">Choose Yes or No for each habit.' + (editing ? (goal ? ' “Recommended” marks the ones we suggest for ' + esc(goal) + '.' : '')
        : goal ? ' The ones we recommend for ' + esc(goal) + ' start on Yes. You can change any of them.' : ' The recommended ones start on Yes.') + '</p>' +
      '<div class="note" style="margin-bottom:14px">' + icon('play', 'ico-sm') + ' <b>Everyone</b> also gets a short daily video — it’s always on your list.</div>' +
      (flag ? '<div class="form-error" role="alert">' + esc(S.errors.track) + '</div>' : '') +
      '<div class="track-list">' + C.tracking.map(function (t) {
        var v = d.track[t.id] === true ? true : d.track[t.id] === false ? false : null;
        var html = '<div class="track' + (v === true ? ' is-yes' : '') + (flag && v === null ? ' is-missing' : '') + '" data-track="' + t.id + '"><span class="t-icon">' + icon(t.icon) + '</span><span><span class="t-title">' + esc(t.label) + (presetOn(d.goal, t.id) ? ' <span class="badge badge-silver">Recommended</span>' : '') + '</span><span class="t-sub">' + esc(t.sub) + '</span>' +
          (flag && v === null ? '<span class="t-need">Choose Yes or No</span>' : '') + '</span>' +
          ynHtml('track', 'data-id="' + t.id + '"', v, t.label);
        // Their own habits are typed right here.
        if (t.id === 'other' && v === true) html += '<div class="track-more">' + ownHabits(d) + '</div>';
        return html + '</div>';
      }).join('') + '</div>';
  }

  /**
   * Habits of their own (1.9.0, up to three): a box for each one, together, a button for the next,
   * then ideas to tap. With more than one, each box has a button to take it off.
   */
  function ownHabits(d) {
    var boxes = d.other, ideas = C.otherIdeas.slice();
    var box = function (text, i) {
      return '<div class="field own-box"><label class="' + (i ? 'sr-only' : 'label') + '" for="own' + i + '">' + (i ? 'Habit ' + (i + 1) : boxes.length > 1 ? 'Your habits' : 'Your habit') + '</label>' +
        '<span class="own-row"><input class="input' + (!i && S.errors.other ? ' is-invalid' : '') + '" id="own' + i + '" data-field="other.' + i + '" value="' + esc(text) + '" placeholder="e.g. ' + esc([ideas[0], ideas[2], ideas[3]][i]) + '" maxlength="60" autocapitalize="sentences">' +
        (boxes.length > 1 ? '<button class="own-x" data-act="own-remove" data-i="' + i + '" aria-label="Remove habit ' + (i + 1) + '">' + icon('x') + '</button>' : '') + '</span>' +
        '<span class="hint own-same" role="status">' + (ownRepeat(boxes, i) ? OWN_SAME : '') + '</span>' + (i ? '' : fieldErr('other')) + '</div>';
    };
    var full = ownList(boxes).length >= OWN_MAX;
    return boxes.map(function (text, i) { return box(text, i); }).join('') +
      (boxes.length < OWN_MAX ? '<button class="btn btn-secondary btn-block own-add" data-act="own-add">' + icon('plus', 'ico-sm') + 'Add another habit</button>'
        : full ? pickLine('other', 'That’s three, the most you can add. Take one off to add another.') : '') +
      '<p class="idea-label">Ideas: tap to add or remove.</p>' + ideaChips('other', ideas, ownList(boxes));
  }
  var OWN_SAME = 'You already have this one, so it counts once.';
  /** Whether a box has a habit that's already in one above it. */
  function ownRepeat(boxes, i) {
    var mine = ownList([boxes[i]])[0];
    return !!mine && ideaOn(mine, ownList(boxes.slice(0, i)));
  }
  /** As they type one: which boxes repeat another, and which ideas are on, without a repaint. */
  function ownTyped(d) {
    Array.prototype.forEach.call(app.querySelectorAll('.own-box'), function (el, i) {
      var line = el.querySelector('.own-same'), text = ownRepeat(d.other, i) ? OWN_SAME : '';
      if (line && line.textContent !== text) line.textContent = text;
    });
    var own = ownList(d.other);
    Array.prototype.forEach.call(app.querySelectorAll('[data-act="idea"][data-target="other"]'), function (el) { markIdea(el, own); });
  }
  /** Whether a habit (an idea, say) is in what they have: one typed another way ("no alcohol") is the same one. */
  function ideaOn(x, current) { return [].concat(current).some(function (c) { return String(c || '').trim().toLowerCase() === x.toLowerCase(); }); }
  function markIdea(el, current) { var on = ideaOn(el.dataset.val, current); el.classList.toggle('is-on', on); el.setAttribute('aria-pressed', on); }

  function ideaChips(target, list, current) {
    return '<div class="chips idea-chips">' + list.map(function (x) {
      var on = ideaOn(x, current);
      return '<button class="chip chip-sm' + (on ? ' is-on' : '') + '" data-act="idea" data-target="' + target + '" data-val="' + esc(x) + '" aria-pressed="' + on + '">' + esc(x) + '</button>';
    }).join('') + '</div>';
  }
  /** An idea of their own habits tapped: on the list, or off it again. At three it waits until one comes off (pickOver: that line turns to the warning color). */
  function ownIdea(d, text) {
    var own = ownList(d.other), at = own.map(function (x) { return x.toLowerCase(); }).indexOf(text.toLowerCase());
    if (at >= 0) own.splice(at, 1);
    else if (own.length >= OWN_MAX) { S.pickOver = 'other'; return; }
    else own.push(text);
    d.other = ownBoxes(own);
    ownTouched(d);
  }
  /** Their own habits are theirs now, and so is the Yes they're under: both stay put if they pick another goal. */
  function ownTouched(d) {
    var touched = d.touched || (d.touched = {});
    touched.otherText = true;
    if (d.track && d.track.other === true) touched.other = true;
  }

  /**
   * A plan's preview (Kevin, 12/27/2026: "Let's add a preview button to the nutrition plans when signing
   * up"), from what the Nutrition tab says about it. The words scroll; the two buttons under them stay put.
   */
  function planPreview(id, g) {
    var info = planInfo(id), food = guideOf(id), guide = C.guides[food];
    var text = guide ? (id === 'modified' ? '<p><b>You’ll write your own changes when you choose this plan.</b> The rest is the Recommended Plan:</p>' : '') + '<p>' + esc(guide.intro) + '</p>'
      : id === 'other' ? '<p>A plan of your own. You’ll tell us about it in a line.</p>'
      : planBody(id, g).map(function (x) { return '<p>' + x + '</p>'; }).join('');
    return '<div class="plan-sheet-body" tabindex="0" role="region" aria-label="About this plan"><div class="grab"></div><h2 id="planSheetTitle">' + esc(info.label) + '</h2><div class="prose">' + text + '</div>' +
      (guide ? guideHtml(food, true) : id === 'other' ? '' : avoidHtml()) + '</div>' +
      '<div class="plan-sheet-foot"><button class="btn btn-primary" data-act="plan-choose" data-id="' + id + '">Choose this plan</button><button class="btn btn-secondary" data-act="close-sheet">Close</button></div>';
  }

  function stepDetails(d, editing) {
    var t = d.track, parts = [];
    if (t.nutrition) {
      var macros = d.plan === 'macros'
        ? (firstWeekOpen() ? '<div class="note macro-note" style="margin-top:14px">' + icon('info', 'ico-sm') + ' We’ll give you a macro calculator during the first week. Already know your numbers? Add them now, or leave these blank until then.</div>' : '') +
          '<div class="row-4" style="margin-top:14px">' + [['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)'], ['calories', 'Calories']].map(function (m) {
            return '<label class="field" style="margin:0"><span class="label">' + m[1] + '</span><input class="input" inputmode="numeric" data-field="macros.' + m[0] + '" value="' + esc(d.macros[m[0]]) + '" placeholder="optional"></label>';
          }).join('') + '</div><label class="check-line" style="margin-top:12px"><input type="checkbox" data-field="macros.wantHelp"' + (d.macros.wantHelp ? ' checked' : '') + '><span>I’d like help setting my macros</span></label>'
        : '';
      var other = d.plan === 'other' ? '<label class="field" style="margin:14px 0 0"><span class="label">Tell us about your plan</span><input class="input' + (S.errors.planOther ? ' is-invalid' : '') + '" data-field="planOther" value="' + esc(d.planOther) + '" placeholder="e.g. Mediterranean, gluten-free, keto">' + fieldErr('planOther') + '</label>' : '';
      // (Right under its own card: at the end of the list it would be off a phone's screen.)
      var mods = '<label class="field plan-mods"><span class="label">What are your modifications?</span><textarea class="input ask-box' + (S.errors.planMods ? ' is-invalid' : '') + '" data-field="planMods" rows="3" maxlength="' + MODS_MAX + '" placeholder="Example: I’m keeping Greek yogurt and one coffee creamer a day">' + esc(d.planMods) + '</textarea>' + fieldErr('planMods') + '</label>';
      parts.push('<section class="card detail-card"><h3>' + icon('plate') + 'Your nutrition plan</h3><p class="lead-sm">Choose the plan you’ll follow for all six weeks.</p><div class="option-list">' +
        C.plans.map(function (p) {
          var on = d.plan === p.id;
          return '<div class="plan-pick"><button class="option' + (on ? ' is-on' : '') + '" data-act="plan" data-plan="' + p.id + '" aria-pressed="' + on + '"><span class="o-icon">' + icon(p.icon) + '</span><span class="o-text"><span class="o-title">' + esc(p.label) + (p.recommended ? ' <span class="badge badge-silver">Recommended</span>' : '') + '</span><span class="o-sub">' + esc(p.blurb) + '</span></span><span class="radio"></span></button>' +
            // (Next to the card's own button, not in it: tapping it never picks the plan.)
            '<button class="btn btn-secondary btn-sm plan-peek" type="button" data-act="plan-preview" data-id="' + p.id + '" aria-haspopup="dialog" aria-label="Preview ' + esc(p.label) + '">Preview</button></div>' + (on && p.id === 'modified' ? mods : '');
        }).join('') + '</div>' + fieldErr('plan') + macros + other + '</section>');
    }
    if (t.sleep) {
      parts.push('<section class="card detail-card"><h3>' + icon('moon') + 'Sleep goal</h3><p class="lead-sm">How many hours a night are you aiming for? This is time in bed, and seven is the minimum.</p><div class="chips">' +
        sleepChoices().map(function (h) { return '<button class="chip' + (Number(d.sleepHours) === h ? ' is-on' : '') + '" data-act="sleep" data-val="' + h + '">' + h + (h === 9 ? '+' : '') + ' hrs</button>'; }).join('') + '</div></section>');
    }
    if (t.protein) {
      var guide = proteinGuide(d.goal);
      parts.push('<section class="card detail-card"><h3>' + icon('protein') + 'Protein goal</h3><p class="lead-sm">Your daily minimum, in grams. ' + esc(guide.aim) + (firstWeekOpen() ? ' We’ll cover these numbers at the beginning of the challenge, and you can always adjust yours.' : ' You can always adjust it.') + '</p>' +
        '<label class="field" style="margin:0"><span class="label">Grams of protein a day</span><input class="input' + (S.errors.proteinG ? ' is-invalid' : '') + '" inputmode="numeric" data-field="proteinG" value="' + esc(d.proteinG || '') + '" placeholder="e.g. ' + guide.eg + '" maxlength="3">' +
        (S.errors.proteinG ? fieldErr('proteinG') : '<span class="hint">' + esc(guide.example) + '</span>') + '</label></section>');
    }
    if (t.hydration) {
      var calc = d.bodyweight && Number(d.bodyweight) > 50 ? Math.round(Number(d.bodyweight) / 2) : 0;
      parts.push('<section class="card detail-card"><h3>' + icon('drop') + 'Water goal</h3><p class="lead-sm">Our rule of thumb: half your bodyweight in ounces each day.</p>' +
        '<div class="seg" style="margin-bottom:14px"><button data-act="hydro-mode" data-val="weight" class="' + (d.hydrationMode !== 'custom' ? 'is-on' : '') + '">Use my weight</button><button data-act="hydro-mode" data-val="custom" class="' + (d.hydrationMode === 'custom' ? 'is-on' : '') + '">Set my own</button></div>' +
        (d.hydrationMode === 'custom'
          ? '<label class="field" style="margin:0"><span class="label">Ounces per day</span><input class="input' + (S.errors.hydrationOz ? ' is-invalid' : '') + '" inputmode="numeric" data-field="hydrationOz" value="' + esc(d.hydrationOz) + '" placeholder="e.g. 90">' + fieldErr('hydrationOz') + '</label>'
          : '<label class="field" style="margin:0"><span class="label">Your bodyweight (lbs)</span><input class="input' + (S.errors.hydrationOz ? ' is-invalid' : '') + '" inputmode="numeric" data-field="bodyweight" value="' + esc(d.bodyweight) + '" placeholder="e.g. 180"><span class="hint" id="hydroCalc">' + (calc ? 'Your goal: <b style="color:var(--text)">' + calc + ' oz</b> a day. We only keep the goal, not your weight.' : 'We only keep the goal, not your weight.') + '</span>' + fieldErr('hydrationOz') + '</label>') +
        '</section>');
    }
    // (The health line once, under the last of these three cards.)
    if (t.finishers) parts.push(finisherCard(d) + (t.skill || t.mobility ? '' : healthHtml(d)));
    if (t.skill) parts.push(skillCard(d) + (t.mobility ? '' : healthHtml(d)));
    if (t.mobility) parts.push(mobilityCard(d) + healthHtml(d));
    return (editing ? '' : '<h1>A few details</h1><p class="lead">These fill in your daily checklist.</p>') + parts.join('');
  }

  /* ---- picking finisher, skill work (1.10.0) and mobility days (1.9.0): at sign-up, on the Profile and from Today's card ---- */

  function finisherCard(d) {
    return '<section class="card detail-card" id="finisherCard"><h3>' + icon('bolt') + 'Finishers</h3><p class="lead-sm">Quick workouts for your goal, 10 to 15 minutes each. Do them after class or at home.</p>' +
      '<div class="pick-label">Which days?</div>' + dayButtons(d, 'finisherDays', 'Finisher days') +
      pickLine('finisherDays', 'Pick 1 to 3 days. Leave a day between finishers if you can.') + '</section>';
  }
  /**
   * Skill work (1.10.0): the skill, then its days. One of the ideas gets a plan made for it (programs.js
   * finds it in their words: skillOf); anything else gets the general one.
   */
  function skillCard(d) {
    return '<section class="card detail-card" id="skillCard"><h3>' + icon('target') + 'Skill work</h3><p class="lead-sm">About 10 minutes, with each session in the app. Tap an idea below or type your own: we’ll match it to one of our plans, or give you a general one.</p>' +
      '<label class="field" style="margin:0"><span class="label">Which skill do you want to work on?</span><input class="input' + (S.errors.skill ? ' is-invalid' : '') + '" data-field="skill" value="' + esc(d.skill) + '" placeholder="e.g. Double-unders" maxlength="60">' + fieldErr('skill') + '</label>' +
      ideaChips('skill', C.skillIdeas, d.skill) +
      '<div class="pick-label pick-next">Which days?</div>' + dayButtons(d, 'skillDays', 'Skill work days') +
      pickLine('skillDays', 'Pick 1 or 2 days.') + '</section>';
  }
  function mobilityCard(d) {
    return '<section class="card detail-card" id="mobilityCard"><h3>' + icon('stretch') + 'Mobility</h3>' +
      '<div class="pick-label">What do you want to loosen up?</div><div class="area-grid" role="group" aria-label="What do you want to loosen up?">' +
        C.mobilityAreas.map(function (x) {
          var on = d.mobilityAreas.indexOf(x.id) >= 0;
          return '<button class="pick-btn area-btn' + (on ? ' is-on' : '') + '" data-act="pick" data-target="mobilityAreas" data-val="' + x.id + '" aria-pressed="' + on + '">' + esc(x.label) + '</button>';
        }).join('') + '</div>' +
      pickLine('mobilityAreas', 'Pick 1 or 2. Each takes about 10 minutes, so two is about 20.') +
      '<div class="pick-label pick-next">Which days?</div>' + dayButtons(d, 'mobilityDays', 'Mobility days') +
      pickLine('mobilityDays', 'Pick 2 or 3 days.') + '</section>';
  }
  /** The week in one row of buttons, for one of the draft's lists of days. */
  function dayButtons(d, target, label) {
    return '<div class="day-row" role="group" aria-label="' + esc(label) + '">' + DAY_SHORT.map(function (name, i) {
      var on = d[target].indexOf(i + 1) >= 0;
      return '<button class="pick-btn day-btn' + (on ? ' is-on' : '') + '" data-act="pick" data-target="' + target + '" data-val="' + (i + 1) + '" aria-pressed="' + on + '" aria-label="' + DAY_LONG[i] + '">' + name + '</button>';
    }).join('') + '</div>';
  }
  /**
   * The line under a group of picks: how many to pick, or what's missing after Continue. A tap past the
   * most changes nothing but this line: it says so, in the warning color (and a screen reader reads it out).
   */
  function pickLine(target, text) {
    var over = S.pickOver === target;
    // (Its words say why the tap did nothing, as own habits' do: review 12/11/2026.)
    if (over && target !== 'other') text = 'That’s ' + pickMost(target) + (target === 'mobilityAreas' ? ' areas' : ' days') + ', the most. Tap one off to pick another.';
    return S.errors[target] ? fieldErr(target) : '<p class="pick-line' + (over ? ' is-over" role="alert' : '') + '">' + esc(text) + '</p>';
  }
  /** Once under the finisher, skill work and mobility cards. */
  function healthHtml(d) { return '<p class="health-line">' + icon('info', 'ico-sm') + '<span>' + esc(coachWords(C.healthLine, gymInfo(d.gym))) + '</span></p>'; }
  /** The most days or areas one person can pick. */
  function pickMost(target) { return target === 'mobilityAreas' ? AREAS_MAX : Math.max.apply(null, target === 'finisherDays' ? finisherChoices() : target === 'skillDays' ? skillChoices() : mobilityChoices()); }
  /** Whether a group of picks (or their own habits) is at its most, so its "the most" line still holds. */
  function pickFull(d, target) { return target === 'other' ? ownList(d.other).length >= OWN_MAX : (d[target] || []).length >= pickMost(target); }
  /** A day or an area tapped: on, or off again (pickLine says when that's one too many). */
  function pickTap(d, target, val) {
    var list = d[target], at = list.indexOf(val);
    S.pickOver = '';
    if (at >= 0) list.splice(at, 1);
    else if (list.length >= pickMost(target)) S.pickOver = target;
    else { list.push(val); if (target !== 'mobilityAreas') list.sort(function (a, b) { return a - b; }); }
    if (S.errors[target] && !validateStep('days', d)[target]) delete S.errors[target];
  }
  // Choices from the backend, kept inside Kevin's rules even if an old config is cached on this phone.
  function sleepChoices() { var c = ((S && S.config && S.config.sleepChoices) || []).filter(function (h) { return h >= 7; }); return c.length ? c : [7, 7.5, 8, 8.5, 9]; }
  function finisherChoices() { var c = ((S && S.config && S.config.finisherChoices) || []).filter(function (n) { return n >= 1 && n <= 3; }); return c.length ? c : [1, 2, 3]; }
  function mobilityChoices() { var c = ((S && S.config && S.config.mobilityChoices) || []).filter(function (n) { return n >= 2 && n <= 3; }); return c.length ? c : [2, 3]; }
  function skillChoices() { var c = ((S && S.config && S.config.skillChoices) || []).filter(function (n) { return n >= 1 && n <= 2; }); return c.length ? c : [1, 2]; }
  /** The sleep goal that will be saved (the same on Review). */
  function sleepValue(d) { return sleepChoices().indexOf(Number(d.sleepHours)) >= 0 ? Number(d.sleepHours) : 7; }

  function stepCoaches(d, editing) {
    // The person's gym's own coaches (Gyms tab, 11/23/2026).
    var g = gymInfo(d.gym), coaches = g.coaches;
    if (!coaches.length) return '<h1>' + (editing ? 'Your coaches' : 'Who would you like to work with?') + '</h1><p class="lead">' + esc(g.name) + ' hasn’t listed its coaches here, so there’s nothing to pick. You’ll have support and guidance from your gym’s coaches.</p>';
    // (1.11.0, Kevin 12/15/2026: "list the head coach and the assistants underneath") A gym with
    // Assistant Coaches on its Gyms-tab row: each card is a team. People still rank the head coaches.
    var team = function (name) { return g.assistants[name] || []; };
    var teams = coaches.some(function (name) { return team(name).length; });
    return '<h1>' + (editing ? 'Your coaches' : 'Who would you like to work with?') + '</h1><p class="lead">' +
      (teams ? 'Each head coach has a team of assistant coaches. Tap the teams in order of preference' : 'Tap the coaches in order of preference') +
      ' — your first tap is your #1. Tap again to undo. We’ll do our best to match you.</p>' +
      '<div class="coach-grid' + (teams ? ' is-teams' : '') + '">' + coaches.map(function (name) {
        var rank = d.coaches.indexOf(name), choice = rank < 0 ? '' : (['1st', '2nd', '3rd', '4th', '5th', '6th'][rank] || (rank + 1) + 'th') + ' choice';
        return '<button class="coach' + (rank >= 0 ? ' is-on' : '') + '" data-act="coach" data-name="' + esc(name) + '" aria-pressed="' + (rank >= 0) + '">' + (rank >= 0 ? '<span class="rank">' + (rank + 1) + '</span>' : '') +
          '<span class="avatar">' + esc(name.slice(0, 1).toUpperCase()) + '</span><span>' + esc(name) + '</span><span class="c-sub">' + (teams ? 'Head coach' + (choice && ' · ' + choice) : choice || 'Coach') + '</span>' +
          (team(name).length ? '<span class="c-team"><span class="c-sub">Assistant coach' + (team(name).length > 1 ? 'es' : '') + '</span>' + team(name).map(function (n) { return '<span>' + esc(n) + '</span>'; }).join('') + '</span>' : '') + '</button>';
      }).join('') + '</div>' +
      (d.coaches.length ? '<p class="center" style="margin-top:16px"><button class="btn-link" data-act="coach-none">Clear my picks</button></p>' : '');
  }

  /**
   * What gets saved. ourPicks: someone whose days or areas are still our guess (setup.pickDays, or
   * pickSkillDays for skill work) is saving something else, like a new goal. A save that has days or areas in it counts as their own
   * pick, and Today would stop asking: so those are left out, and so is how many finishers a week
   * (another phone may have picked a different number since this one loaded: the server keeps the days
   * it has, review 12/11/2026). The mobility words, for a server from before 1.14.0, are what's stored.
   */
  function setupFromDraft(d, ourPicks) {
    var t = {};
    C.tracking.forEach(function (x) { t[x.id] = d.track[x.id] === true; });
    var s = { goal: d.goal, track: t };
    if (t.nutrition) {
      s.plan = d.plan;
      if (d.plan === 'other') s.planOther = d.planOther;
      if (d.plan === 'modified') s.planOther = cleanMods(d.planMods);
      if (d.plan === 'macros') s.macros = { protein: d.macros.protein, carbs: d.macros.carbs, fat: d.macros.fat, calories: d.macros.calories, wantHelp: !!d.macros.wantHelp };
    }
    if (t.sleep) s.sleepHours = sleepValue(d);
    if (t.protein) s.proteinG = Math.round(Number(d.proteinG) || 0);
    if (t.hydration) s.hydrationOz = hydrationOz(d);
    if (t.finishers) {
      if (!ourPicks) { s.finishersPerWeek = d.finisherDays.length; s.finisherDays = d.finisherDays.slice(); }
    }
    if (t.skill) {
      s.skill = d.skill;
      if (!ourPicks) s.skillDays = d.skillDays.slice();
    }
    if (t.mobility) {
      s.mobility = ourPicks ? S.me.person.setup.mobility : d.mobilityAreas.map(areaLabel).join(', ');
      if (!ourPicks) { s.mobilityAreas = d.mobilityAreas.slice(); s.mobilityDays = d.mobilityDays.slice(); }
    }
    if (t.other) { s.own = ownList(d.other); s.other = s.own.slice(); } // (other: for the server from before 1.14.0)
    s.coaches = d.coaches.slice();
    return s;
  }
  function hydrationOz(d) {
    if (d.hydrationMode === 'custom') return Math.round(Number(d.hydrationOz) || 0);
    return d.bodyweight && Number(d.bodyweight) > 50 ? Math.round(Number(d.bodyweight) / 2) : Math.round(Number(d.hydrationOz) || 0);
  }

  /**
   * What their checklist will have, for the review step and the Profile: [what it is, its words] for
   * each item. (The Profile goes by what it is: an own habit's words can start "Mobility:" too, review
   * 12/11/2026.)
   */
  function checklistPreview(d) {
    var t = d.track, out = [['video', 'Daily video']];
    if (t.nutrition) out.push(['nutrition', d.plan === 'other' ? 'Nutrition: ' + (d.planOther || 'your plan') : 'Nutrition: ' + ((planInfo(d.plan) || {}).label || 'pick a plan')]);
    if (t.workout) out.push(['workout', 'Daily workout']);
    if (t.sleep) out.push(['sleep', 'Sleep ' + sleepValue(d) + '+ hrs']);
    if (t.protein) out.push(['protein', 'Protein ' + (Number(d.proteinG) || '?') + ' g']);
    if (t.hydration) out.push(['hydration', 'Water ' + (hydrationOz(d) || '?') + ' oz']);
    if (t.finishers) out.push(['finishers', 'Finishers: ' + (daysText(d.finisherDays) || '?')]);
    if (t.skill) out.push(['skill', 'Skill: ' + (d.skill || '?') + (d.skillDays.length ? ' (' + daysText(d.skillDays) + ')' : ''), d.skill || '?']);
    if (t.mobility) out.push(['mobility', 'Mobility: ' + (areasText(d.mobilityAreas) || '?') + (d.mobilityDays.length ? ' (' + daysText(d.mobilityDays) + ')' : '')]);
    if (t.recovery) out.push(['recovery', 'Recovery']);
    if (t.other) ownList(d.other).forEach(function (o) { out.push(['other', o]); });
    return out;
  }

  function stepReview(d) {
    var g = gymInfo(d.gym), offered = payMethods(g), beta = !!betaInfo() || !!d.sawBeta;
    fitShirt(d, g); // (a tank saved before the gym went to T-Shirts only: it says to choose a size)
    // The way picked; a card at a gym with no checkout link yet says we'll email the link (not in a
    // beta, which never pays). Nothing picked yet: "Create my account" sends them back to choose.
    var paying = offered.indexOf(d.payment) < 0 ? ''
      : ' by ' + { venmo: 'Venmo', zelle: 'Zelle', card: 'credit card' }[d.payment] + (d.payment === 'card' && !cardUrlFor(g, priceFor(g, d.memberType, spouseOn(d, g))) && !beta ? ' · we’ll email you a secure link' : '');
    // What they'll owe (12/5/2026): a member at a gym that charges members sees it goes on the card
    // on file there; a spouse sees the discount and who they named. In a beta nobody is charged, so
    // neither one shows a price (as the price step says: "Beta test: nothing to pay").
    var spouse = spouseOn(d, g), due = priceFor(g, d.memberType, spouse);
    var spouseSub = spouse && !beta ? '<span class="sub">Spouse or family discount (' + esc(g.spouseDiscount) + '% off) · with ' + esc(String(d.spouseName || '').trim()) + '</span>' : '';
    // At a gym with a Pay Link (1.10.0): paid in its PushPress, with the gym's Pay Note under it.
    var ppNote = g.payLink && g.payNote ? '<span class="sub pay-note">' + esc(g.payNote) + '</span>' : '';
    var joining = d.memberType === 'remote' && beta ? 'Remote participant<span class="sub">Beta test: nothing to pay</span>'
      : d.memberType === 'remote' && g.payLink ? 'Remote participant<span class="sub">' + esc(money(due)) + ' by PushPress</span>' + ppNote + spouseSub
      : d.memberType === 'remote' ? 'Remote participant<span class="sub">' + esc(money(due)) + esc(paying) + '</span>' + spouseSub
      : due && beta ? 'Current Koda member<span class="sub">Beta test: nothing to pay</span>'
      : due && g.payLink ? 'Current Koda member<span class="sub">' + esc(money(due)) + ' · pay in ' + esc(g.name) + '’s PushPress</span>' + ppNote + spouseSub
      : due ? 'Current Koda member<span class="sub">' + esc(money(due)) + ' · charged to the card on file in your ' + esc(billingName(g)) + ' account</span>' + spouseSub
      : 'Current Koda member';
    var rows = [
      ['You', esc(d.first + ' ' + d.last) + '<span class="sub">' + esc(d.email) + '</span><span class="sub">' + esc(cleanPhone(d.phone) || 'Add your phone number') + '</span>', 'about'],
      ['Gym', esc(g.name) + '<span class="sub">' + esc(g.city) + '</span>', 'gym'],
      ['Joining as', joining, hasPriceStep(d) ? 'payment' : ''],
      ['Shirt', esc(!d.shirt ? 'Choose your shirt' : shirtName(d.shirt) + ' · ' + (d.size || 'choose your size')), 'about'],
    ].concat(d.memberType === 'remote' ? [['Shirt delivery', esc(Object.keys(deliveryErrors(d)).length ? 'Choose how you want your shirt' : deliveryText(d.delivery, cleanShipping(d).line, g)), 'about']] : [], [
      ['Main focus', esc(goalLabel(d.goal)), 'goal'],
      ['Checklist', checklistPreview(d).map(function (x) {
        var mods = x[0] === 'nutrition' ? modsText({ track: d.track, plan: d.plan, planOther: cleanMods(d.planMods) }) : '';
        return esc(x[1]) + (mods ? '<span class="sub">' + esc(mods) + '</span>' : '<br>');
      }).join('').replace(/<br>$/, ''), 'track'],
    ]);
    // (A gym with no coaches listed skips ranking them.)
    if (g.coaches.length) rows.push(['Coaches', d.coaches.length ? d.coaches.map(function (x, i) { return (i + 1) + '. ' + esc(x); }).join('<br>') : 'No preference', 'coaches']);
    // (The gym's add-ons, when it has a step for them: 1.10.0.)
    if (joinSteps(d).indexOf('addons') >= 0) {
      var extras = pickedAddOns(d), shown = addOnsFor(g, d.memberType).filter(isIncluded).concat(extras);
      rows.push(['Add-ons', shown.length ? shown.map(function (a) { return esc(a.name) + (a.price ? ' · ' + esc(a.price) : ''); }).join('<br>') + (extras.length ? '<span class="sub">Sent when you create your account. Nothing is charged here.</span>' : '') : 'None', 'addons']);
    }
    return '<h1>Look good?</h1><p class="lead">' + (g.coaches.length ? 'You can change your checklist, coaches and shirt any time after you join.' : 'You can change your checklist and shirt any time after you join.') + '</p>' +
      '<div class="card review-sec">' + rows.map(function (r) {
        return '<div class="review-row"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + '</span>' + (r[2] ? '<button class="btn-link" style="font-size:14px" data-act="jump" data-step="' + r[2] + '">Edit</button>' : '') + '</div>';
      }).join('') + '</div>' +
      (!S.password || S.askPassword ? (S.askPassword = true, '<label class="field" style="margin-top:18px"><span class="label">Your password</span><span class="input-wrap"><input class="input' + (S.errors.password ? ' is-invalid' : '') + '" type="password" data-field="password" value="' + esc(S.password) + '" autocomplete="new-password" minlength="6"><button class="icon-btn reveal" type="button" data-act="reveal" aria-label="Show password">' + icon('eye') + '</button></span>' +
        (S.errors.password ? fieldErr('password') : '<span class="hint">Type it once more — we don’t keep it on this device while you sign up.</span>') + '</label>') : '');
  }

  function validateStep(step, d, editing) {
    var e = {};
    // (1.8.0) A gym that does T-Shirts only: never a tank, whatever was picked before.
    if (step === 'about' || step === 'shirt') fitShirt(d, gymInfo(d.gym));
    if (editing && step === 'gym' && needsTee(d) && !d.size) e.size = 'Choose your T-Shirt size.';
    if (step === 'gym' && !gymIdOf(d.gym)) e.gym = 'Pick your gym.';
    // A remote spot: one of the ways to pay the gym offers (a card at every gym, so there's always one
    // to pick). Member or remote, the spouse discount needs the spouse's name.
    // (A gym with a Pay Link has nothing to pick: its PushPress, 1.10.0.)
    if (step === 'payment' && d.memberType === 'remote' && !gymInfo(d.gym).payLink && payMethods(gymInfo(d.gym)).indexOf(d.payment) < 0) e.payment = 'Choose how you’d like to pay.';
    var bad;
    if (step === 'payment' && d.spouse && gymInfo(d.gym).spouseDiscount && (bad = nameError(d.spouseName, 60, 'Enter their name, or choose the regular price.'))) e.spouseName = bad;
    if (step === 'about') {
      if ((bad = nameError(d.first, 40, 'Enter your first name.'))) e.first = bad;
      if ((bad = nameError(d.last, 40, 'Enter your last name.'))) e.last = bad;
      if (!cleanPhone(d.phone)) e.phone = String(d.phone || '').trim() ? 'Check your phone number: 10 digits, starting with the area code. Outside the US, start with + and the country code.' : 'Enter your phone number.';
      if (!validEmail(d.email)) e.email = 'Enter a valid email.';
      if (String(S.password).length < 6) e.password = 'Use at least 6 characters.';
      if (!d.shirt) e.shirt = 'Choose a shirt or tank.';
      else if (!d.size) { var sg = gymInfo(d.gym); e.size = sg.teeOnly ? sg.name + ' is doing T-Shirts only. Choose your T-Shirt size.' : 'Choose your size.'; }
      if (d.memberType === 'remote') Object.assign(e, deliveryErrors(d));
    }
    if (step === 'delivery') Object.assign(e, deliveryErrors(d));
    if (step === 'shirt') {
      if (!d.shirt) e.shirt = 'Choose a shirt or tank.';
      else if (!d.size) e.size = 'Choose your size.';
    }
    if (step === 'goal' && !d.goal) e.goal = 'Pick one to continue.';
    if (step === 'track') {
      if (!trackAnswered(d)) e.track = 'Choose Yes or No for each habit.';
      if (d.track.other === true && !ownList(d.other).length) e.other = 'Type the habit you want to track, or choose No.';
    }
    if (step === 'details' || step === 'days' || (editing && step === 'track')) {
      if (d.track.finishers && finisherChoices().indexOf(d.finisherDays.length) < 0) e.finisherDays = 'Pick 1 to 3 days for your finishers.';
      if (d.track.mobility && !d.mobilityAreas.length) e.mobilityAreas = 'Pick what you want to loosen up.';
      if (d.track.mobility && mobilityChoices().indexOf(d.mobilityDays.length) < 0) e.mobilityDays = 'Pick 2 or 3 days for your mobility.';
      if (d.track.skill && skillChoices().indexOf(d.skillDays.length) < 0) e.skillDays = 'Pick 1 or 2 days for your skill work.';
      // (The days page has the skill's box too.)
      if (step === 'days' && d.track.skill && !String(d.skill).trim()) e.skill = 'Name the skill you’ll work on.';
    }
    if (step === 'details' || (editing && step === 'track')) {
      var t = d.track;
      var grams = Number(d.proteinG);
      if (t.nutrition && !d.plan) e.plan = 'Choose your nutrition plan.';
      if (t.nutrition && d.plan === 'other' && !String(d.planOther).trim()) e.planOther = 'Tell us a little about your plan.';
      if (t.nutrition && d.plan === 'modified') {
        var mods = cleanMods(d.planMods).length;
        if (mods < MODS_MIN) e.planMods = 'Tell us your modifications.';
        else if (mods > MODS_MAX) e.planMods = 'Keep it to ' + MODS_MAX + ' characters or fewer.';
      }
      if (t.protein && !(grams >= 30 && grams <= 500)) e.proteinG = 'Enter your daily protein goal in grams (30 to 500).';
      if (t.hydration && hydrationOz(d) < 24) e.hydrationOz = d.hydrationMode === 'custom' ? 'Enter your daily goal in ounces.' : 'Enter your bodyweight to set your goal.';
      if (t.skill && !String(d.skill).trim()) e.skill = 'Name the skill you’ll work on.';
    }
    if (step === 'review' && String(S.password).length < 6) e.password = 'Use at least 6 characters.';
    return e;
  }

  function joinNext(step) {
    var d = S.draft;
    S.errors = validateStep(step, d);
    S.formError = '';
    // An address that's already signed up: "Sign in instead" says it all (even for an older address
    // a new sign-up couldn't use, which would otherwise also say "Enter a valid email"). If the
    // answer saying it's taken comes after this, the focusout handler clears that message then.
    if (step === 'about' && S.emailTaken) S.errors.email = ' ';
    if (Object.keys(S.errors).length) {
      render();
      var first = app.querySelector('.track.is-missing, .is-invalid, .error');
      if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    // Never an account with an unanswered habit or one missing its details (12/7/2026).
    if (step === 'review' && habitsIncomplete(d)) { S.returnToReview = true; toHabits(d, false); return; }
    // Nor one with no shirt size (1.8.0: a tank picked before the gym went to T-Shirts only), or no phone
    // number (1.13.0: answers saved on this phone before it was asked for), or a remote one that doesn't
    // say how they want their shirt (12/27/2026, the same way).
    if (step === 'review') {
      fitShirt(d, gymInfo(d.gym));
      if (!d.shirt || !d.size || !cleanPhone(d.phone) || (d.memberType === 'remote' && Object.keys(deliveryErrors(d)).length)) { saveDraft(); S.errors = validateStep('about', d); S.scrollToError = true; S.returnToReview = true; go('#/join/about'); return; }
    }
    if (step === 'review') return submitRegistration();
    // A sign-up from before the gym step: back to where it was (by way of choosing how to pay, if this
    // gym doesn't take the way picked before).
    if (step === 'gym' && S.resumeStep) {
      var resume = S.resumeStep;
      S.resumeStep = '';
      if (d.memberType === 'remote' && Object.keys(validateStep('payment', d)).length) {
        // One saved on Review comes back to Review once they've chosen how to pay.
        if (resume === 'review') S.returnToReview = true;
        resume = 'payment';
      }
      if (joinSteps(d).indexOf(resume) > 0) { go('#/join/' + resume); return; }
    }
    // A new gym from Review that takes money a different way: choose how first, then back to Review.
    if (S.returnToReview && step === 'gym' && d.memberType === 'remote' && Object.keys(validateStep('payment', d)).length) {
      go('#/join/payment');
      return;
    }
    // A new goal from Review that changed the habits (12/7/2026): the habits page first, to see what
    // changed (then Details if a habit there needs it), then back to Review. Any other step on its
    // way back to Review goes there too while a habit is unanswered or missing its details (a goal
    // changed and left with Back, say).
    if (S.returnToReview && step === 'goal' && S.habitsAt && habitsKey(d) !== S.habitsAt) { toHabits(d, true); return; }
    if (S.returnToReview && step !== 'track' && step !== 'details' && habitsIncomplete(d)) { toHabits(d, false); return; }
    if (S.returnToReview && !(step === 'track' && needsDetails(d) && Object.keys(validateStep('details', d)).length)) {
      S.returnToReview = false;
      go('#/join/review');
      return;
    }
    // The next step in this sign-up's own list, which leaves out Details when no habit needs any and
    // Coaches at a gym that lists none (forcing Coaches there sent people back to the first step,
    // round and round: review, 11/23/2026).
    var steps = joinSteps(d);
    go('#/join/' + steps[steps.indexOf(step) + 1]);
  }

  /**
   * Sends the sign-up, and again on its own when no answer comes back (no signal, a timeout, or a
   * page that isn't the server's answer): the account may be made already, and since 12/27/2026 the
   * server answers the same sign-up sent again as it did the first time. Up to SIGNUP_WAITS.length more
   * tries, none started after SIGNUP_TRY_MS, so a phone whose requests all time out isn't left waiting.
   */
  var SIGNUP_WAITS = [1500, 3000, 6000], SIGNUP_TRY_MS = 60000;
  function sendSignUp(body) {
    var began = ticks(), tries = 0;
    var send = function () {
      return api('register', body).catch(function (e) {
        if (e.code !== 'network' || tries >= SIGNUP_WAITS.length || ticks() - began > SIGNUP_TRY_MS) throw e;
        return new Promise(function (done) { setTimeout(done, SIGNUP_WAITS[tries++]); }).then(send);
      });
    };
    return send();
  }

  function submitRegistration() {
    var d = S.draft;
    if (String(S.password).length < 6) { S.formError = 'Please re-enter your password.'; go('#/join/about'); return; }
    S.busy = true;
    render();
    var g = gymInfo(d.gym), offered = payMethods(g), spouse = spouseOn(d, g);
    // At a gym with a Pay Link everyone pays in its PushPress, members and the beta included (1.10.0):
    // the server wants 'pushpress' there, and refuses it anywhere else (a page from before the change reloads).
    var payment = g.payLink ? 'pushpress' : d.memberType === 'remote' && offered.indexOf(d.payment) >= 0 ? d.payment : '';
    sendSignUp(Object.assign({
      token: '', gym: gymIdOf(d.gym), memberType: d.memberType, payment: payment, first: d.first.trim(), last: d.last.trim(),
      // The price this page showed (12/5/2026): if the gym's changed since, the server says so and
      // they see the new one. And the spouse discount, with the spouse's name.
      price: priceFor(g, d.memberType, spouse), spouse: spouse, spouseName: spouse ? String(d.spouseName || '').trim() : '',
      // The beta link's flag goes as is (or the beta this page showed everyone): the server knows
      // whether a beta is open, and stops a beta sign-up that comes after it ended instead of making
      // it a real one.
      phone: cleanPhone(d.phone), email: d.email.trim(), password: S.password, shirt: d.shirt, size: d.size, setup: setupFromDraft(d), beta: !!store.get('res27.beta', false) || !!betaInfo() || !!d.sawBeta,
      // The add-ons picked (1.10.0): request ones still offered to them, which the server sends on.
      addOns: pickedAddOns(d).map(function (a) { return a.key; }),
    }, d.memberType === 'remote' ? deliveryBody(d) : {})).then(function (r) {
      S.busy = false;
      S.lostSignUp = '';
      S.token = r.token;
      store.set('res27.token', r.token);
      S.password = '';
      S.askPassword = false;
      S.draft = newDraft();
      store.del('res27.draft');
      takeConfig(r.me); // (before the welcome, whose pay button comes from it)
      S.sheet = { html: welcomeSheet(r.me, r.emailed, r) };
      S.me = safeMe(r.me); S.loadedDay = r.me.sentDay || localToday();
      if (onTour()) { store.del('res27.ready'); store.del('res27.noinstall'); } // (another take starts clean)
      cacheMe();
      S.after = ''; // a new sign-up starts on Today, with its welcome
      go('#/today');
      catchUp();
    }, function (e) {
      S.busy = false;
      S.formError = e.message;
      // Still no answer after a few tries (12/27/2026): it may be saved, and sending it again is safe.
      // Everything they typed stays, the password too, and Review's button says Try again.
      if (e.code === 'network') {
        S.lostSignUp = d.email.trim();
        S.formError = 'We couldn’t reach the server. Your sign-up may already be saved: tap Try again.';
        if (route().name === 'join') go('#/join/review'); else render();
        window.scrollTo(0, 0);
        return;
      }
      S.lostSignUp = '';
      if (e.code === 'exists') { S.emailTaken = true; go('#/join/about'); return; }
      // A name the server won't take (1.7.1: it has a web link in it): back to where it's typed, then
      // to Review again. (The About step says so first: only an answer saved before this gets here.)
      // (1.13.0) And a phone number it won't take, or (12/27/2026) a mailing address.
      if (/^(name|phone|delivery|address)$/.test(e.code)) { S.errors = validateStep('about', d); S.scrollToError = true; S.returnToReview = true; go('#/join/about'); return; }
      if (e.code === 'gym') { go('#/join/gym'); return; }
      // The gym went to T-Shirts only since this page loaded (1.8.0), or its sizes changed (1.12.0): its
      // fresh details, then their size on the About step, then Review.
      if (e.code === 'shirt' || e.code === 'size') {
        S.formError = e.code === 'size' ? e.message + ' Then tap Back to review.' : g.name + ' is doing T-Shirts only. Choose your T-Shirt size, then tap Back to review.';
        loadConfig().then(function () { fitDraftToGym(d, true); saveDraft(); S.errors = validateStep('about', d); S.scrollToError = true; S.returnToReview = true; go('#/join/about'); });
        return;
      }
      // The gym's ways to pay changed since this page loaded: fresh details, and choose again.
      if (d.memberType === 'remote' && /how you’d like to pay/.test(e.message)) { loadConfig(); go('#/join/payment'); return; }
      // The price changed since this page loaded, or the spouse discount needs a name or isn't
      // offered (12/5/2026): the gym's prices fresh, and the price step again.
      if (e.code === 'spouse') { S.errors = validateStep('payment', d); S.scrollToError = true; }
      if (e.code === 'price' || e.code === 'spouse') { S.returnToReview = true; loadConfig(); go(joinSteps(d).indexOf('payment') >= 0 ? '#/join/payment' : '#/join/review'); return; }
      // The gym's Pay Link came or went since this page loaded (1.10.0): its fresh details, then
      // the price step again (how to pay changed), else Review. (The answers are all still here, and
      // this page reloads the gym itself, so it doesn't ask them to reload as an older page is.)
      // (Back to Review is set once the gym's loaded: Review, repainted with it, clears it.)
      if (e.code === 'reload') {
        S.formError = 'How ' + g.short + ' takes payment just changed. Take another look, then tap Create my account again.';
        loadConfig().then(function () { fitDraftToGym(d, true); saveDraft(); S.returnToReview = true; go(joinSteps(d).indexOf('payment') >= 0 ? '#/join/payment' : '#/join/review'); });
        return;
      }
      // The gym's add-ons changed since this page loaded (1.10.0 design review): its fresh list, the
      // picks no longer offered dropped, and the Add-ons step again (Review if the gym has none now).
      if (e.code === 'addons') {
        loadConfig().then(function () { fitDraftToGym(d, true); saveDraft(); S.returnToReview = true; go(joinSteps(d).indexOf('addons') >= 0 ? '#/join/addons' : '#/join/review'); });
        return;
      }
      if (e.code === 'beta_over') {
        // The beta ended while this page was open: drop the beta, and go back over the real steps
        // (payment included; the gym stays picked).
        store.del('res27.beta');
        d.sawBeta = false;
        saveDraft();
        S.config = Object.assign({}, S.config, { beta: null });
        store.set('res27.config', S.config);
        loadConfig();
        go('#/join/' + joinSteps(d).filter(function (s) { return s !== 'gym'; })[0]);
        return;
      }
      render();
      window.scrollTo(0, 0);
    });
  }

  /** Whether someone still owes their gym for the challenge, as the server says (paid false: a remote spot or a member's price, not paid or settled). */
  function stillOwes(p) { return !!p && (p.type === 'Remote' || p.type === 'Member') && p.paid === false && owed(p, gymInfo(p.gym)) > 0; }
  /**
   * The welcome screen's add-ons line (1.10.0 design review, 12/8/2026), from the sign-up's reply:
   * which requests went to the gym, which wait to go (held by the hourly limit, or an email that
   * failed), a test account's (nobody is emailed), and any that couldn't be saved at all.
   */
  function addOnsSent(reply, g) {
    var reqs = (reply && Array.isArray(reply.addOnRequests) ? reply.addOnRequests : []).filter(function (a) { return a && a.name; });
    var lost = (reply && Array.isArray(reply.addOnsNotSaved) ? reply.addOnsNotSaved : []).map(function (k) {
      var hit = g.addOns.filter(function (a) { return a.key === k; })[0];
      return hit ? hit.name : '';
    }).filter(Boolean);
    var names = function (status) { return andList(reqs.filter(function (a) { return status.indexOf(a.status) >= 0; }).map(function (a) { return a.name; })); };
    var sent = names(['sent']), later = names(['held', 'not_sent']), test = names(['test']), lines = [];
    if (sent) lines.push('Add-ons: we’ve sent your request for ' + sent + '. You’ll hear back by email.');
    if (later) lines.push('We’ve saved your request for ' + later + ' and will pass it on shortly.');
    if (test) lines.push('Add-ons: we’ve saved your request for ' + test + '. Test account: nobody was emailed.');
    if (lost.length) lines.push('We couldn’t save your request for ' + andList(lost) + '. Add it from Profile › Add-ons.');
    return lines.length ? '<div class="note addons-sent" style="margin-bottom:14px">' + icon('info', 'ico-sm') + ' ' + esc(lines.join(' ')) + '</div>' : '';
  }

  /** They changed an answer after a try that was saved already (12/27/2026): it isn't on the sheet, so it says so. */
  function notKept(reply, g) {
    return reply && reply.answersDiffer === true ? '<div class="note not-kept" style="margin-bottom:14px">' + icon('info', 'ico-sm') + ' Your first try was already saved, so the changes you made after it weren’t kept. Check your shirt and other answers on your Profile. If something there is wrong and you can’t change it, email <a href="mailto:' + esc(g.contactEmail) + '">' + esc(g.contactEmail) + '</a>.</div>' : '';
  }

  /**
   * Which address to add to their contacts so the daily emails arrive (Kevin, 12/31/2026: "can we add
   * those suggested lines when anyone signs up?"). The address is the server's (config.mailFrom, with
   * this sign-up's answer): none from a server before 1.19.1, or when no provider sends the emails, and
   * then there's no note. The spam line only when a welcome email went out. On a 320-wide phone the
   * address is too long for a line, so it may break after the @ (not in the middle of ".com").
   */
  function mailTip(me, emailed) {
    var from = String(((me && me.config) || S.config || {}).mailFrom || '');
    return from ? '<div class="note mail-tip" style="margin-bottom:12px"><b>Daily emails:</b> to make sure you get them, add <b style="overflow-wrap:anywhere">' + esc(from).replace('@', '@<wbr>') + '</b> to your contacts.' +
      (emailed ? ' If the welcome email went to spam or Promotions, move it to your inbox.' : '') + '</div>' : '';
  }

  function welcomeSheet(me, emailed, reply) {
    var p = me.person, prog = me.program;
    S.me = S.me || me;
    // Earlier days that can still be filled in (the edit window), counted so the promise is exact.
    var open = prog.phase === 'during' ? Math.max(0, diffDays(prog.editFrom, prog.today)) : 0;
    var when = prog.phase === 'before' ? (prog.beta ? 'The beta test starts ' : 'Day 1 is ') + fmtLong(prog.start) + '.'
      : prog.phase === 'during' && prog.dayNumber === 1 ? (prog.beta ? 'This is the beta test, and today is Day 1!' : 'Today is Day 1!')
      : prog.phase === 'during' ? (prog.beta ? 'This is the beta test. ' : '') + 'Day 1 was ' + fmtLong(prog.start) + ', so today is Day ' + prog.dayNumber + '.' +
        (open ? ' You can still fill in ' + (open === 1 ? 'yesterday' : 'the last ' + open + ' days') + '.' : '')
      // A beta sign-up "after" it only happens on a phone whose midnight comes before Mountain time's.
      : prog.beta ? 'You joined on the beta test’s last day, so you can still fill in its days until midnight tonight.'
      : 'The challenge ended ' + fmtLong(prog.end) + '.';
    if (prog.beta) when += ' It’s all practice: beta accounts are deleted when the beta ends.';
    // The person's gym's way to pay. A card at a gym with no checkout link yet: the secure link comes
    // by email (Kevin, 11/23/2026: "put a placeholder for the card link, we'll add one later").
    var g = gymInfo(p.gym), how = payHow(p, g), due = money(owed(p, g));
    var btn = p.type === 'Remote' && !p.paid ? payButtons(p, false) : '';
    var tail = p.payment === 'Zelle' ? ', with your name in the memo' : p.payment === 'Credit Card' ? ' \u2014 we\u2019ll email you a secure link' : '';
    var pick = cardPick(g, owed(p, g));
    var step = !how ? 'we\u2019ll email you how to pay the ' + due
      : p.payment === 'Credit Card' && cardUrlFor(g, owed(p, g)) ? 'pay your ' + due + ' by card with the button below' + (pick ? ', and ' + pick : '')
      : 'send your ' + due + ' ' + how + tail;
    var pay = p.type === 'Remote' && !p.paid ? '<div class="callout callout-warn" style="margin-bottom:14px">' + icon('info') + '<span><b style="color:inherit">One more step:</b> ' +
      esc(step + '.') +
      (btn ? '<span style="display:block;margin-top:10px">' + btn + '</span>' : '') + cardNoteHtml(p, g) +
      (mayHavePaid(g) || paysByLink(p, g) ? '<span class="pp-already">' + ALREADY_PAID + '</span>' : '') + '</span></div>'
      // A member at a gym that charges members (Iron View, 12/5/2026): nothing to do, it goes on their card on file.
      : p.type === 'Member' && p.price && p.paid === false ? '<div class="note member-charge-note" style="margin-bottom:14px">' + icon('info', 'ico-sm') + ' Your ' + esc(due) + ' goes on the card on file in your ' + esc(billingName(g)) + ' account. Nothing to pay here.</div>' : '';
    // A gym with a Pay Link (1.10.0, design review 12/8/2026): this is the main place to pay, member
    // or remote, in the gym's PushPress (its button only for the gym's own price: see payLinkFor).
    if (g.payLink && stillOwes(p)) {
      var link = payLinkFor(g, p.type, owed(p, g));
      pay = '<div class="callout callout-warn pushpress-step" style="margin-bottom:14px">' + icon('info') + '<span><b style="color:inherit">One more step:</b> ' +
        esc(link ? 'pay your ' + due + ' in ' + g.name + '\u2019s PushPress.' : g.short + ' will send you a PushPress link for ' + due + '.') +
        (link ? '<span style="display:block;margin-top:10px">' + pushPressButton(g, link, owed(p, g), 'btn btn-primary btn-block') + '</span>' : '') + payNoteHtml(g) +
        '<span class="pp-already">Already paid in PushPress? You\u2019re all set.</span></span></div>';
    }
    return '<div class="grab"></div><div class="center" style="margin-bottom:8px"><span class="avatar avatar-lg" style="margin:0 auto 12px">' + icon('check', 'ico-lg') + '</span></div>' +
      '<h2 class="center">You\u2019re in, ' + esc(p.first) + '!</h2><p class="muted center" style="margin:0 0 18px">' + esc(when) + ' ' + (emailed ? 'We sent a welcome email to ' + esc(p.email) + '. Don’t see it? Check your spam folder.' : 'Bookmark this page so you can find it again.') + '</p>' + notKept(reply, g) + pay + addOnsSent(reply, g) +
      mailTip(me, emailed) +
      '<div class="note" style="margin-bottom:16px"><b>Tip:</b> add this app to your home screen so it\u2019s one tap away. Sign in once there and it remembers you.</div>' +
      '<button class="btn btn-primary btn-block" data-act="close-sheet">Let\u2019s go</button>';
  }

  /* ============================================================ sign in / reset */

  function viewSignIn() {
    return '<div class="auth"><form class="card auth-card" data-form="signin" novalidate>' +
      brandHtml('#/', chosenGym()) +
      '<h1>Welcome back</h1><p class="lead">Sign in with the email you signed up with. We’ll keep you signed in on this device.</p>' +
      (S.formError ? '<div class="form-error" role="alert">' + esc(S.formError) + '</div>' : '') +
      '<label class="field"><span class="label">Email</span><input class="input" type="email" inputmode="email" name="email" autocomplete="username" autocapitalize="off" spellcheck="false" value="' + esc(S.resetEmail || '') + '" required data-autofocus></label>' +
      '<label class="field"><span class="label">Password</span><span class="input-wrap"><input class="input" type="password" name="password" autocomplete="current-password" required><button class="icon-btn reveal" type="button" data-act="reveal" aria-label="Show password">' + icon('eye') + '</button></span></label>' +
      '<button class="btn btn-primary btn-block" type="submit"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '<span class="spinner"></span>' : 'Sign in') + '</button>' +
      '<p class="auth-alt"><a href="#/forgot">Forgot your password?</a></p>' +
      '<p class="auth-alt" style="margin-top:8px">New here? <a href="#/">Join the challenge</a></p>' +
    '</form></div>' + toastHtml();
  }

  function viewForgot() {
    var body;
    if (S.resetStage === 'code') {
      // The same words for everyone (the server's answer doesn't say whether the email has an
      // account), so the way out is here too: the gym's email (final check, 11/24/2026).
      var help = gymInfo(chosenGym()).contactEmail;
      body = '<h1>Check your email</h1><p class="lead">We sent a 6-digit code to <b>' + esc(S.resetEmail) + '</b>. It works for 20 minutes. Nothing after a few minutes? Check your spam folder, and that the email is spelled the way you signed up.' +
        (help ? ' Still nothing? Email <a href="mailto:' + esc(help) + '">' + esc(help) + '</a> and we’ll help.' : '') + '</p>' +
        (S.formError ? '<div class="form-error" role="alert">' + esc(S.formError) + '</div>' : '') +
        '<label class="field"><span class="label">Code</span><input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required data-autofocus style="letter-spacing:.3em;font-weight:700"></label>' +
        '<label class="field"><span class="label">New password</span><span class="input-wrap"><input class="input" type="password" name="password" autocomplete="new-password" minlength="6" required><button class="icon-btn reveal" type="button" data-act="reveal" aria-label="Show password">' + icon('eye') + '</button></span><span class="hint">At least 6 characters.</span></label>' +
        '<button class="btn btn-primary btn-block" type="submit"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '<span class="spinner"></span>' : 'Set password and sign in') + '</button>' +
        '<p class="auth-alt"><button class="btn-link" type="button" data-act="reset-again">Send a new code</button></p>';
    } else {
      body = '<h1>Reset your password</h1><p class="lead">Enter your email and we’ll send you a code.</p>' +
        (S.formError ? '<div class="form-error" role="alert">' + esc(S.formError) + '</div>' : '') +
        '<label class="field"><span class="label">Email</span><input class="input" type="email" inputmode="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" value="' + esc(S.resetEmail || '') + '" required data-autofocus></label>' +
        '<button class="btn btn-primary btn-block" type="submit"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '<span class="spinner"></span>' : 'Send me a code') + '</button>';
    }
    return '<div class="auth"><form class="card auth-card" data-form="forgot" novalidate>' + brandHtml('#/', chosenGym()) + body +
      '<p class="auth-alt"><a href="#/signin">Back to sign in</a></p></form></div>' + toastHtml();
  }

  /**
   * Someone who started a sign-up and signed in instead (they already had an account): what they typed
   * goes, as after a sign-up (1.13.0). On a shared tablet the next person would find their phone number
   * filled in. Theirs is one with their email or, stopped before the email, their first name; a half-done
   * sign-up of someone else's (a spouse's) stays.
   */
  function dropOwnDraft(email) {
    var low = function (v) { return String(v || '').trim().toLowerCase(); };
    var typed = low(S.draft.email), first = low(S.draft.first), me = (S.me && S.me.person) || {};
    if (typed ? typed !== low(email) : first && first !== low(me.first)) return;
    S.draft = newDraft();
    S.password = '';
    S.askPassword = false;
    S.emailTaken = false;
    S.returnToReview = false;
    store.del('res27.draft');
  }

  function submitSignIn(form) {
    if (S.busy) return; // (one sign-in at a time, however the form was sent again)
    var email = form.email.value.trim(), password = form.password.value;
    S.resetEmail = email;
    if (!emailLike(email) || !password) { S.formError = 'Enter your email and password.'; render(); return; }
    S.busy = true; S.formError = ''; render();
    api('login', { token: '', email: email, password: password }).then(function (r) {
      S.busy = false;
      S.token = r.token;
      store.set('res27.token', r.token);
      takeConfig(r.me);
      S.me = safeMe(r.me); S.loadedDay = r.me.sentDay || localToday();
      cacheMe();
      dropOwnDraft(email);
      // Signed in on the page the link asked for, the hash doesn't change: start it at the top anyway.
      S.lastRouteKey = '';
      go(takeAfter());
      catchUp();
    }, function (e) {
      S.busy = false;
      S.formError = e.message;
      render();
    });
  }

  function submitForgot(form) {
    // Two pages, like the sign-up's steps: a second Enter or tap in the moment after the code page
    // appears isn't an answer to it ("Enter the 6-digit code." showed before anyone had read it,
    // 12/27/2026), nor is one while the first is still being sent (see settle).
    if (S.busy || settling()) return;
    S.formError = '';
    if (S.resetStage !== 'code') {
      var email = form.email.value.trim();
      if (!emailLike(email)) { S.formError = 'Enter a valid email.'; render(); return; }
      S.resetEmail = email; S.busy = true; render();
      api('resetStart', { token: '', email: email }).then(function () {
        S.busy = false; S.resetStage = 'code'; render();
      }, function (e) { S.busy = false; S.formError = e.message; render(); });
      return;
    }
    var code = form.code.value.replace(/\D/g, ''), password = form.password.value;
    if (code.length !== 6) { S.formError = 'Enter the 6-digit code.'; render(); return; }
    if (password.length < 6) { S.formError = 'Your new password needs at least 6 characters.'; render(); return; }
    S.busy = true; render();
    api('resetFinish', { token: '', email: S.resetEmail, code: code, password: password }).then(function (r) {
      S.busy = false; S.resetStage = 'email';
      S.token = r.token; store.set('res27.token', r.token);
      takeConfig(r.me);
      S.me = safeMe(r.me); S.loadedDay = r.me.sentDay || localToday(); cacheMe();
      dropOwnDraft(S.resetEmail);
      toast('Password updated. You’re signed in.');
      S.lastRouteKey = '';
      go(takeAfter());
      catchUp();
    }, function (e) { S.busy = false; S.formError = e.message; render(); });
  }

  /* ============================================================ Today / a day */

  function viewToday(dateArg) {
    var p = S.me.program;
    S.renderedDayNext = null;
    // Today's own page (from Videos or the calendar) is the Today screen, Overdue card and all.
    if (dateArg && dateArg === p.today && p.phase === 'during') dateArg = null;
    if (!dateArg) {
      if (p.phase === 'before') return viewBefore();
      if (p.phase === 'after' && !editable(p.end)) return viewAfter();
    }
    var date = dateArg || (p.phase === 'after' ? p.end : p.today);
    var n = diffDays(p.start, date) + 1;
    if (n < 1 || n > p.length) return '<div class="empty card">' + icon('calendar', 'ico-lg') + '<p>That day isn’t part of the challenge.</p><a class="btn btn-secondary" href="#/today">Back to today</a></div>';
    var day = dayInfo(date);
    if (!day || !day.released) return '<a class="btn btn-ghost btn-sm" href="#/today" style="margin-bottom:10px">' + icon('chevL', 'ico-sm') + 'Today</a><div class="empty card">' + icon('lock', 'ico-lg') + '<p><b>Day ' + n + ' unlocks ' + esc(fmtLong(date)) + '.</b></p></div>';
    var key = date + '|' + videoKey(day);
    S.renderedDayNext = key;
    // The main screen lists every earlier day that's still open and unfinished (Overdue), one tap
    // away; an overdue day's own page says what's missing and how long it stays open.
    // (After the last day, the main screen is the last day itself: it gets its own note too.)
    var note = '<div id="dayNote" data-date="' + date + '">' + dayNote(date) + '</div>';
    // A beta account is practice: say so where testers look every day (Kevin, 11/11: beta accounts
    // are deleted when the beta ends, and testers sign up again for the real challenge).
    var practice = p.beta && !dateArg ? '<div class="callout callout-info beta-note" style="margin-bottom:12px">' + icon('info') + '<span><b style="color:inherit">Beta test: practice only.</b> Beta accounts are deleted when the beta ends, so you’ll sign up again for the real challenge. Day 1 is ' + esc(fmtLong(S.config.startDate)) + '.</span></div>' : '';
    var top = dateArg
      ? '<a class="btn btn-ghost btn-sm" href="#/today" style="margin:-4px 0 10px -8px">' + icon('chevL', 'ico-sm') + 'Today</a>' + note
      : practice + overdueCard(date) + (date !== p.today ? note : '');
    return top +
      '<div class="with-rail"><div>' +
        '<section id="dayHero">' + dayHero(date, day) + '</section>' +
        weekStrip(date) +
        '<section class="card video-card" style="margin-top:16px" data-date="' + date + '">' + videoBlock(date, day) + '</section>' +
        '<section id="dayBody">' + dayBody(date, day) + '</section>' +
      '</div><aside class="rail">' + railHtml() + '</aside></div>';
  }

  function videoKey(day) { var v = currentVideo(day); return v ? v.url : 'none'; }
  function currentVideo(day) {
    var list = day.videos || [];
    if (!list.length) return null;
    var idx = S.variant[day.date];
    if (idx === undefined) {
      var goal = goalLabel(S.me.person.setup.goal).toLowerCase();
      idx = 0;
      list.forEach(function (v, i) { if (v.label && goal && v.label.toLowerCase().indexOf(goal.split(' ')[0]) >= 0) idx = i; });
      S.variant[day.date] = idx;
    }
    return list[idx] || list[0];
  }

  /** The Today ring: white into the gym's own ring color (--ring-b; Iron View's silver is the fallback). */
  function ringSvg(pct) {
    var r = 44, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return '<svg viewBox="0 0 104 104" aria-hidden="true"><defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b9c2cc" style="stop-color:var(--ring-b)"/></linearGradient></defs>' +
      '<circle class="track" cx="52" cy="52" r="' + r + '" fill="none" stroke-width="9"/><circle class="fill" cx="52" cy="52" r="' + r + '" fill="none" stroke-width="9" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + off.toFixed(2) + '"/></svg>';
  }

  function dayHero(date, day) {
    var p = S.me.program, sc = dayScore(date) || { pct: 0, done: 0, of: 0, score: 0, bonus: 0, points: 0 };
    var n = diffDays(p.start, date) + 1;
    var t = totals();
    var theme = day.theme ? '<span class="theme"><span class="wk">WK ' + day.week + '</span>' + esc(day.theme) + '</span>' : '<span class="theme"><span class="wk">WK ' + day.week + '</span>Week ' + day.week + '</span>';
    return '<div class="hero">' + kx('watermark') +
      '<div class="hero-top"><div>' +
        // (The beta says so in the top bar and the sidebar; here it would push the date onto a second line.)
        '<div class="kick">' + esc((p.preview && !p.beta ? 'Preview · ' : '') + (date === p.today ? 'Today · ' : '') + fmt(date, { weekday: 'short', month: 'short', day: 'numeric' })) + '</div>' +
        '<div class="day">Day ' + n + '<small>/ ' + p.length + '</small></div>' + theme +
      '</div>' +
      '<div class="ring" role="img" aria-label="Score ' + fmtScore(sc.score) + ' out of 10">' + ringSvg(sc.pct) + '<div class="label"><div><span class="pct">' + fmtScore(sc.score) + '</span><span class="of">out of 10</span></div></div></div></div>' +
      '<div class="hero-stats"><span class="hero-stat">' + icon('check', 'ico-sm') + '<span><b>' + sc.done + ' of ' + sc.of + '</b> done</span></span>' +
        (sc.bonus ? '<span class="hero-stat">' + icon('spark', 'ico-sm') + '<span><b>+' + fmtPts(sc.bonus) + '</b> bonus</span></span>' : '') +
        '<span class="hero-stat">' + icon('flame', 'ico-sm') + '<span><b>' + t.streak + '</b>-day streak</span></span><span class="hero-stat">' + icon('trophy', 'ico-sm') + '<span><b>' + fmtPts(t.points) + '</b> total</span></span></div>' +
    '</div>';
  }

  function videoBlock(date, day) {
    var list = day.videos || [];
    var v = currentVideo(day);
    var variants = list.length > 1 ? '<div class="variant-bar" role="group" aria-label="Choose a version">' + list.map(function (x, i) {
      return '<button class="chip chip-sm' + (S.variant[date] === i ? ' is-on' : '') + '" data-act="variant" data-date="' + date + '" data-i="' + i + '">' + esc(x.label || 'Version ' + (i + 1)) + '</button>';
    }).join('') + '</div><div style="height:12px"></div>' : '';
    var frame;
    if (!v) {
      frame = '<div class="video-frame"><div class="video-empty"><div>' + kx('mark') + (date === S.me.program.today
        ? '<b>Today’s video is on its way</b><span style="font-size:14px">Check back soon. You can still check off your list below.</span>'
        : '<b>No video was posted for this day</b>') + '</div></div></div>';
    } else if (v.youtube) {
      frame = '<div class="video-frame" id="videoMount"><button class="poster" data-act="play" data-date="' + date + '" style="background-image:url(https://i.ytimg.com/vi/' + esc(v.youtube) + '/hqdefault.jpg)" aria-label="Play video: ' + esc(day.title) + '"><span class="play">' + icon('play') + '</span><span class="poster-meta"><span>Day ' + day.n + '</span><span>' + (v.standIn ? (onTour() ? 'Sample video from 2026' : '2026 video (stand-in)') : day.presenter ? 'with ' + esc(day.presenter) : '') + '</span></span></button></div>';
    } else {
      frame = '<div class="video-frame" id="videoMount"><a class="poster" href="' + esc(v.url) + '" target="_blank" rel="noopener" data-act="ext-video" data-date="' + date + '"><span class="play">' + icon('play') + '</span><span class="poster-meta"><span>Opens in a new tab</span><span>' + icon('external', 'ico-sm') + '</span></span></a></div>';
    }
    return variants + frame + '<div class="video-meta" id="videoMeta">' + videoMeta(date, day) + '</div>';
  }

  function videoMeta(date, day) {
    var a = answersFor(date);
    var watched = a.video === 1;
    var v = currentVideo(day);
    return '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' + (day.category ? '<span class="badge">' + esc(day.category) + '</span>' : '') +
      '<span class="badge ' + (watched ? 'badge-good' : '') + '">' + (watched ? icon('check', 'ico-sm') + 'Watched' : 'Counts toward ' + (date === S.me.program.today ? 'today’s' : 'this day’s') + ' score') + '</span>' +
      (v && v.standIn ? onTour() ? '<span class="badge">Sample video from 2026</span>' : '<span class="badge badge-warn" title="The 2027 video isn’t filmed yet. The beta plays the 2026 video this day reuses.">Beta: 2026 stand-in video</span>' : '') + '</div>' +
      '<h2>' + esc(day.title || 'Day ' + day.n) + '</h2>' + (day.about ? '<p>' + esc(day.about) + '</p>' : '') +
      (day.action ? '<div class="action-box">' + icon('target') + '<span><b>' + (date === S.me.program.today ? 'Today’s action' : 'Day ' + day.n + ' action') + '</b>' + esc(day.action) + '</span></div>' + clipTests(day.action, 'action-tests') : '');
  }

  function dayBody(date, day) {
    var parts = [date === S.me.program.today ? shirtAskCard() + pickDaysCard() : '', checklistCard(date, day)];
    var tip = goalTip(day.week);
    if (tip) parts.push('<section class="card card-pad" style="margin-top:16px"><div class="kicker">Coach tip · ' + esc(goalLabel(S.me.person.setup.goal)) + '</div><p style="margin:8px 0 0;font-size:15.5px;font-weight:500">' + esc(tip) + '</p></section>');
    if (date === S.me.program.today) parts.push(installCard());
    return parts.join('');
  }

  function goalTip(week) { var list = C.tips[S.me.person.setup.goal]; return list ? list[Math.max(0, Math.min(list.length - 1, (week || 1) - 1))] : ''; }

  /**
   * "Pick your days" (1.9.0): for someone who had finishers or mobility before those had days. The server
   * puts them on the usual ones and asks (setup.pickDays) until they choose their own or keep these. No X:
   * it can't be put away by accident. Skill work too (1.10.0), with a flag of its own (pickSkillDays): a
   * page from before it can't send skill days, so its card would never go.
   */
  function pickDaysCard() {
    var s = S.me.person.setup, fin = s.pickDays && s.track.finishers === true, skl = s.pickSkillDays && s.track.skill === true, mob = s.pickDays && s.track.mobility === true;
    if (!(fin || skl || mob)) return '';
    var on = function (days) { return ' on ' + andList(days.map(function (n) { return DAY_SHORT[n - 1]; })); };
    var areas = areasText(s.mobilityAreas).toLowerCase();
    var ours = [];
    if (fin) ours.push('your finishers' + on(s.finisherDays));
    if (skl) ours.push('your skill work' + (s.skill ? ' (' + s.skill + ')' : '') + on(s.skillDays));
    if (mob) ours.push('your mobility' + (areas ? ' (' + areas + ')' : '') + on(s.mobilityDays));
    // "Finishers and mobility now have…", "Skill work now has…": what's ours, in the list's order.
    var kinds = [fin && 'finishers', skl && 'skill work', mob && 'mobility'].filter(Boolean), what = andList(kinds);
    var lead = what.charAt(0).toUpperCase() + what.slice(1) + (kinds.length > 1 || fin ? ' now have their own days' : ' now has its own days') + (fin ? ', with the workouts in the app' : ', with each session in the app');
    return '<section class="card card-pad pick-days" style="margin-top:16px"><h3>Pick your days</h3>' +
      '<p>' + esc(lead) + '. We put ' + esc(andList(ours)) + '.</p>' +
      '<div class="pick-days-btns"><a class="btn btn-primary" href="#/edit/days">Choose my days</a><button class="btn btn-secondary" data-act="keep-days"' + (S.keepBusy || S.saving ? ' aria-disabled="true"' : '') + '>' + (S.keepBusy === 'days' ? '<span class="spinner"></span>Saving…' : 'Keep these') + '</button></div></section>';
  }
  /** "Keep these": the days and areas we put them on are their own pick from now on, so the card is done. */
  function keepDays() { cardSave('days', { setup: setupFromDraft(draftFromPerson()) }, '[data-act="keep-days"]', 'Saved. You can change your days any time on your Profile.'); }
  /**
   * "How do you want your shirt?" (12/27/2026): for a remote person who hasn't said (they signed up before it
   * was asked, or were a member until now), the same way: until they answer. Picking it up saves right here;
   * the other two open the page with the address, or who to email. Not once shirts are ordered: it's locked.
   * (delivery isn't there at all from an older backend, which couldn't keep an answer.)
   */
  function shirtAskCard() {
    var p = S.me.person;
    if (p.type !== 'Remote' || p.delivery !== '' || shirtsOrdered()) return '';
    var busy = S.keepBusy || S.saving ? ' aria-disabled="true"' : '';
    return '<section class="card card-pad pick-days shirt-ask" style="margin-top:16px"><h3>How do you want your shirt?</h3>' +
      '<p>Pick it up at your gym, or we’ll ship it to you. Shipping to a US address is free.</p>' +
      '<div class="pick-days-btns"><button class="btn btn-secondary" data-act="shirt-pickup"' + busy + '>' + (S.keepBusy === 'shirt' ? '<span class="spinner"></span>Saving…' : 'Pick up at ' + esc(gymInfo(p.gym).name)) + '</button>' +
      '<a class="btn btn-secondary" href="#/edit/delivery?pick=ship">Ship it to me</a><a class="btn btn-secondary" href="#/edit/delivery?pick=abroad">I’m outside the US</a></div></section>';
  }
  /** A Today card's own button: saves, and the card is done. */
  function cardSave(kind, body, sel, msg) {
    if (!S.me || S.keepBusy || S.saving) return; // (a save from the days page is still on its way)
    var session = S.session;
    S.keepBusy = kind;
    render();
    focusOn(sel);
    api('setup', body).then(function (r) {
      if (session !== S.session) return;
      S.keepBusy = '';
      if (S.edit) S.lastRouteKey = ''; // (an edit page that waited for this opens as a new page: see editSave)
      applyMe(r.me);
      render();
      // (Focus goes to the list that's now in the card's place, not to the top of the page.)
      focusOn('#previewHead, #checklistHead');
      toast(msg, false, 4000);
    }, function (e) {
      if (session !== S.session) return;
      S.keepBusy = '';
      if (S.edit) S.lastRouteKey = '';
      render();
      focusOn(sel);
      toast('That change didn’t save: ' + e.message, true);
    });
  }

  function saveStateHtml() {
    var s = S.saveState;
    if (s === 'saving') return '<span class="save-state is-saving" role="status"><span class="dot"></span>Saving…</span>';
    // (1.9.0) Their list changed somewhere else since this page got it, so the server had no place for an answer.
    if (s === 'saved' && S.saveLost) return '<span class="save-state is-changed" role="status"><span class="dot"></span><span>Your list changed, so ' + (S.saveLost === 1 ? 'one answer wasn’t' : S.saveLost + ' answers weren’t') + ' kept.</span></span>';
    if (s === 'saved') return '<span class="save-state is-saved" role="status"><span class="dot"></span>Saved</span>';
    if (s === 'error') return '<button class="save-state is-error" data-act="retry-save" style="border:0;background:none">' + icon('info', 'ico-sm') + 'Not saved · retry</button>';
    return '<span class="save-state"><span class="dot"></span>Saves as you tap</span>';
  }

  function checklistCard(date, day) {
    var items = itemsForDate(date);
    var can = editable(date);
    if (!items) {
      return '<section class="card" id="checklistCard" data-date="' + date + '" style="margin-top:16px"><div class="card-head"><h3>Your checklist</h3></div><div class="card-body"><p class="muted" style="margin:0">' +
        (stale() ? 'Updating to today…' : date < S.me.program.editFrom ? 'You didn’t check in this day, and it’s locked now.' : 'Nothing here yet.') + '</p></div></section>';
    }
    var a = answersFor(date);
    var units = unitsOf(items);
    var short = shortfallFor(date, units);
    var sc = score(units, a, short);
    var rows = items.map(function (it) { return checkRow(date, it, a, can); }).join('');
    var perfect = sc.of && sc.score >= 10 ? '<div class="perfect">' + icon('medal') + '<span>Perfect day! 10 out of 10.</span></div>' : '';
    // Last day of the week: say why missed finishers lower the score.
    if (short > 0) {
      var goal = Number(finisherUnit(units)[3]) || 0, doneF = finishersDone(date), miss = Math.max(0, goal - doneF);
      perfect += '<div class="note locked-note">' + icon('bolt', 'ico-sm') + ' Finishers this week: ' + doneF + ' of ' + goal + '. ' + (miss === 1 ? 'The one you missed counts' : 'The ' + miss + ' you missed count') + ' against ' + (date === S.me.program.today ? 'today’s' : 'this day’s') + ' score.</div>';
    }
    var lockNote = can ? '' : stale()
      ? '<div class="note locked-note">' + icon('clock', 'ico-sm') + ' Updating to today…</div>'
      : '<div class="note locked-note">' + icon('lock', 'ico-sm') + ' This day is locked. Each week stays open until midnight on the ' + esc(openDayName()) + ' after it, when the scores are pulled.</div>';
    return '<section class="card" id="checklistCard" data-date="' + date + '" style="margin-top:16px"><div class="card-head"><h3 id="checklistHead" tabindex="-1">Your checklist</h3>' + (can ? saveStateHtml() : '<span class="badge">' + fmtScore(sc.score) + ' / 10</span>') + '</div>' +
      '<ul class="checklist">' + rows + '</ul>' + perfect + lockNote + '</section>';
  }

  function checkRow(date, it, a, can) {
    var dis = can ? '' : ' aria-disabled="true"';
    if (it.kind === 'meals') {
      var yes = it.units.filter(function (u) { return a[u[0]] === 1; }).length;
      var cls = yes === it.units.length ? ' is-done' : '';
      // Kevin, 11/12: a big checkbox for each meal. Checked = on plan; unchecked = not (no "All on plan").
      var boxes = it.units.map(function (u) {
        var on = a[u[0]] === 1;
        return '<button class="meal-box' + (on ? ' is-on' : '') + '" role="checkbox" aria-checked="' + on + '" data-act="meal" data-date="' + date + '" data-key="' + esc(u[0]) + '"' + (can ? '' : ' disabled') + '><span class="mb-box">' + (on ? icon('check', 'mb-check') : '') + '</span><span class="mb-label">' + esc(u[3] || 'Meal') + '</span></button>';
      }).join('');
      return '<li class="ci ci-meal-row' + cls + '"><span class="ci-icon">' + (yes === it.units.length ? icon('check') : icon(it.icon || 'plate')) + '</span><div><div class="ci-label">' + esc(it.label) + '</div><div class="ci-sub">' + esc(it.sub || '') + (it.sub ? ' · ' : '') + yes + ' of ' + it.units.length + ' on plan</div></div><span></span>' +
        '<div class="ci-meals" role="group" aria-label="' + esc(it.label) + ': meals on plan"' + dis + '>' + boxes + '</div></li>';
    }
    var k = it.units[0][0];
    var v = a[k];
    var state = v === 1 ? ' is-done' : v === 0 ? ' is-no' : '';
    // A finisher, skill work or mobility on one of its days names its workout and opens it, right in the
    // row (1.9.0; skill work 1.10.0).
    var wo = workoutOf(date, it), label = wo ? wo.label : it.label;
    var sub = wo ? wo.sub : it.bonus && date !== S.me.program.today ? String(it.sub || '').replace(/^Today only/, 'That day only') : it.sub;
    return '<li class="ci' + state + (it.bonus ? ' is-bonus' : '') + (wo ? ' ci-wo' : '') + '"><span class="ci-icon">' + (v === 1 ? icon('check') : icon(it.icon || 'star')) + '</span>' +
      '<div><div class="ci-label">' + esc(label) + '</div>' + (sub ? '<div class="ci-sub">' + esc(sub) + '</div>' : '') + '</div>' +
      '<div class="yn" role="group" aria-label="' + esc(label) + '"' + dis + '>' +
        '<button class="yn-btn yes' + (v === 1 ? ' is-on' : '') + '" data-act="answer" data-date="' + date + '" data-key="' + esc(k) + '" data-val="1" aria-pressed="' + (v === 1) + '"' + (can ? '' : ' disabled') + '>' + (v === 1 ? icon('check', 'ico-sm') : '') + 'Yes</button>' +
        '<button class="yn-btn no' + (v === 0 ? ' is-on' : '') + '" data-act="answer" data-date="' + date + '" data-key="' + esc(k) + '" data-val="0" aria-pressed="' + (v === 0) + '"' + (can ? '' : ' disabled') + '>No</button>' +
      '</div>' + (wo ? workoutHtml(date, wo, can) : it.bonus ? clipTests(it.label, 'ci-wide') : '') + '</li>';
  }

  /* ---- the workout on a finisher, skill work or mobility row (1.9.0). Kevin, 12/10/2026: "let's program the workouts" ---- */

  /**
   * The workouts (assets/programs.js, built from the coaches' program in content/programs-2027.js): loaded
   * the first time Today or a day's page shows for someone with finishers, skill work or mobility, and kept. Nothing
   * waits for it: Yes and No work without it, and the row says so while it loads or if it can't.
   */
  function loadPrograms(force) {
    if (S.programs || S.programsLoading || (!force && S.programsError) || !S.me || S.me.program.phase === 'before' || !hasWorkouts()) return;
    S.programsLoading = true;
    S.programsError = false;
    var tag = document.createElement('script');
    var done = function () {
      clearTimeout(timer);
      S.programsLoading = false;
      S.programs = window.RES27_PROGRAMS || null; // (one that comes in after the 15 seconds still counts)
      S.programsError = !S.programs;
      repaintChecklist();
    };
    var timer = setTimeout(done, 15000);
    tag.onload = done;
    tag.onerror = done;
    tag.src = 'assets/programs.js?v=' + APP_VERSION;
    document.head.appendChild(tag);
  }
  /** Whether there are workouts to show them: they track finishers, skill work or mobility, or did on the day they're looking at. */
  function hasWorkouts() {
    var t = S.me.person.setup.track, r = route();
    return !!(t.finishers || t.skill || t.mobility) || (r.name === 'day' && (itemsForDate(r.args[0]) || []).some(function (it) { return !!it.pick; }));
  }
  /** Which finishers are theirs: the workouts follow their goal. */
  function finisherTrack() { return S.programs.tracks.strength.goals.indexOf(S.me.person.setup.goal) >= 0 ? 'strength' : 'lean'; }

  /**
   * What a finisher, skill work or mobility row says: its name, the line under it, and its workout (fin;
   * skl, the session for the skill they named; or mob, one session for each area). Null for a row without
   * one: anything else on the list, or one with no pick (done on a day that isn't one of theirs), which is
   * just "Finisher", "Skill work" or "Mobility".
   */
  function workoutOf(date, it) {
    var pick = it.pick, P = S.programs;
    if (!pick || (it.id !== 'finisher' && it.id !== 'skill' && it.id !== 'mobility')) return null;
    if (it.id === 'finisher') {
      if (!P) return { id: it.id, label: 'Finisher', sub: '' };
      var f = P.finisherFor(finisherTrack(), pick.w, pick.i - 1, pick.of);
      return f ? { id: it.id, label: 'Finisher: ' + f.name, sub: f.min + ' min · ' + f.focus, pick: pick, fin: f } : null;
    }
    if (it.id === 'skill') {
      var words = String(pick.skill || '').trim(), named = 'Skill work' + (words ? ': ' + words : '');
      if (!P) return { id: it.id, label: named, sub: '' };
      var k = P.skillFor ? P.skillFor(P.skillOf(words), pick.w, pick.i - 1, pick.of) : null;
      return k ? { id: it.id, label: named, sub: k.min + ' min · ' + k.name, pick: pick, skl: k } : null;
    }
    var areas = cleanAreas(pick.areas), label = 'Mobility' + (areas.length ? ': ' + areasText(areas) : '');
    if (!P) return { id: it.id, label: label, sub: '' };
    var mob = areas.map(function (a) { return { area: a, m: P.mobilityFor(a, pick.w, pick.i - 1, pick.of) }; }).filter(function (x) { return x.m; });
    return mob.length ? { id: it.id, label: label, sub: mob.reduce(function (n, x) { return n + x.m.min; }, 0) + ' min', pick: pick, mob: mob } : null;
  }

  /**
   * Under the row's Yes and No: the button that opens its workout, and the workout while it's open
   * (S.woOpen). Skill work and mobility run to a couple of phone screens, so they end with a Hide too,
   * which goes back up to the row and its Yes.
   */
  function workoutHtml(date, wo, can) {
    var open = !!S.woOpen[date + '|' + wo.id], loaded = !!(wo.fin || wo.skl || wo.mob);
    var btn = function (act, text, more) {
      return '<button class="btn btn-secondary btn-block wo-btn" data-act="' + act + '" data-date="' + date + '" data-key="' + wo.id + '"' + (more || '') + '>' + text + '</button>';
    };
    if (!loaded) return '<div class="ci-wide">' + (S.programsError ? btn('wo-load', 'We couldn’t load the workout. Tap to try again.') : btn('wo-load', 'Loading the workout…', ' aria-disabled="true"')) + '</div>';
    return '<div class="ci-wide">' + btn('wo-open', (open ? 'Hide' : wo.fin ? 'See the workout' : wo.skl || wo.mob.length < 2 ? 'See the session' : 'See the sessions') + icon('chevD', 'ico-sm'), ' aria-expanded="' + open + '"') +
      (!open ? '' : '<div class="wo">' + (wo.fin ? finisherHtml(date, wo, can) : (wo.skl ? skillHtml(wo, can) : mobilityHtml(wo)) + btn('wo-open', 'Hide', ' data-val="end"')) + '</div>') + '</div>';
  }

  /** An open finisher: the order is the one to follow it in. At the gym or At home changes the moves, and the phone remembers it. */
  function finisherHtml(date, wo, can) {
    var f = wo.fin, home = S.place === 'home';
    var lines = function (at) {
      return S.programs.linesFor('finisher', at, { day: diffDays(S.me.program.start, date) + 1, week: wo.pick.w, track: finisherTrack(), slot: f.slot, place: S.place });
    };
    return '<div class="seg wo-place" role="group" aria-label="Where you’re doing it">' + [['gym', 'At the gym'], ['home', 'At home']].map(function (x) {
        return '<button data-act="wo-place" data-val="' + x[0] + '" class="' + (S.place === x[0] ? 'is-on' : '') + '" aria-pressed="' + (S.place === x[0]) + '">' + x[1] + '</button>';
      }).join('') + '</div>' +
      lines('top').map(woNote).join('') +
      '<p class="wo-format">' + noBreak(f.format) + '</p>' + lines('warmup').map(woSmall).join('') +
      '<ul class="wo-moves">' + (home ? f.home : f.gym).map(function (move) { return '<li' + (/^Rest\b/.test(move) ? ' class="is-rest"' : '') + '>' + noBreak(move) + '</li>'; }).join('') + '</ul>' +
      woLine('How:', f.how) + woLine('Easier:', f.easier) + lines('easier').map(woSmall).join('') +
      woVideos(S.programs.V, f.videos) +
      (can ? woSmall('Doing it on another day? Come back to this day and tap Yes.') : '');
  }
  /**
   * Open mobility: the week's note once, then each area's session. Each move says which of the three steps it is
   * (Kevin, 12/13/2026: soft tissue first, then stretches into a new position, then that position under load).
   */
  function mobilityHtml(wo) {
    var P = S.programs, note = P.focus[wo.pick.w], STEPS = { soft: '1 · Soft tissue', stretch: '2 · Stretch', load: '3 · Load' };
    return (note ? woNote(note) : '') + woSmall(P.painLine) + wo.mob.map(function (x) {
      return '<section class="wo-area"><h4>' + esc(areaLabel(x.area)) + '</h4><p class="wo-session">' + esc(x.m.name) + ' · ' + x.m.min + ' min</p>' +
        x.m.drills.map(function (drill) {
          return '<div class="wo-drill">' + (STEPS[drill.part] ? '<p class="wo-part">' + STEPS[drill.part] + '</p>' : '') + '<h5>' + esc(drill.name) + '</h5><p class="wo-dose">' + esc(drill.dose) + '</p><p class="wo-line">' + esc(drill.how) + '</p>' +
            (drill.home ? woLine('At home:', drill.home) : '') +
            (drill.caution ? '<p class="wo-line wo-caution">' + icon('info', 'ico-sm') + '<span>' + esc(drill.caution) + '</span></p>' : '') + woVideos(P.MV, drill.videos) + '</div>';
        }).join('') + '</section>';
    }).join('');
  }
  /**
   * Open skill work (1.10.0): the note for its two weeks, the same session again when it's a repeat, the pain
   * line, then the plan's name (or the words they typed, for the general plan), what they'll need, and each
   * drill with its step: prep, then build, then practice.
   */
  function skillHtml(wo, can) {
    var P = S.programs, k = wo.skl, plan = P.skills[k.key] || {}, STEPS = { prep: '1 · Prep', build: '2 · Build', practice: '3 · Practice' };
    var name = k.key === 'other' ? String(wo.pick.skill || '').trim() || plan.label : plan.label, g = gymInfo(S.me.person.gym);
    return woNote(P.skillWeeks[k.block] || '') + (k.again ? woSmall(P.skillAgain) : '') + woSmall(P.skillPain) +
      '<section class="wo-area"><h4>' + esc(name) + '</h4><p class="wo-session">' + esc(k.name) + ' · ' + k.min + ' min</p>' + (plan.needs ? woLine('You’ll need:', plan.needs) : '') +
      k.drills.map(function (drill) {
        return '<div class="wo-drill">' + (STEPS[drill.part] ? '<p class="wo-part">' + STEPS[drill.part] + '</p>' : '') + '<h5>' + esc(drill.name) + '</h5><p class="wo-dose">' + esc(drill.dose) + '</p><p class="wo-line">' + esc(coachWords(drill.how, g)) + '</p>' +
          (drill.home ? woLine('At home:', drill.home) : '') + (drill.easier ? woLine('Easier:', drill.easier) : '') + (drill.harder ? woLine('Harder:', drill.harder) : '') + woVideos(P.SV, drill.videos) + '</div>';
      }).join('') + '</section>' +
      (can ? woSmall('Doing it on another day? Come back to this day and tap Yes.') : '');
  }
  /**
   * A move that fits on a line keeps its hyphenated words whole ("V-ups", not "V-" and "ups" on the next
   * line), and a weight its unit ("35/20 lb", not "lb)" alone on the next one).
   */
  function noBreak(text) { return esc(text).replace(/\S+-\S+/g, '<span class="nw">$&</span>').replace(/(\d) (lb|kg)\b/g, '$1&nbsp;$2'); }
  function woNote(text) { return '<p class="wo-note">' + esc(text) + '</p>'; }
  function woSmall(text) { return '<p class="wo-small">' + esc(text) + '</p>'; }
  function woLine(name, text) { return '<p class="wo-line"><b>' + name + '</b> ' + esc(text) + '</p>'; }
  /** Links to the demo videos (they open YouTube in a new tab). list: the program's videos, as key: [title, YouTube id]. */
  function woVideos(list, keys) {
    var found = (keys || []).filter(function (k) { return list[k]; });
    return found.length ? '<div class="wo-videos">' + found.map(function (k) {
      return '<a href="https://www.youtube.com/watch?v=' + encodeURIComponent(list[k][1]) + '" target="_blank" rel="noopener">' + icon('play', 'ico-sm') + '<span><span class="sr-only">Video: </span>' + esc(list[k][0]) + '</span></a>';
    }).join('') + '</div>' : '';
  }
  /**
   * Under a bonus task or a day's action that asks for a skill or mobility test or clip (the bonus on Days 6
   * and 41, the action on Day 29): the test for the skill they named (1.10.0) and for each of their own
   * areas, for what they track. Nothing until the workouts have loaded. cls: the box it's in.
   */
  function clipTests(text, cls) {
    var s = S.me.person.setup, P = S.programs, words = String(text || ''), out = [];
    if (!P) return '';
    var plan = s.track.skill && P.skills && P.skillOf && /\bskill\b[^.]*\b(test|clip)\b/i.test(words) ? P.skills[P.skillOf(s.skill)] : null;
    if (plan && plan.test) out.push('<p class="wo-line"><b>Your skill test (' + esc(s.skill || plan.label) + '):</b> ' + esc(plan.test) + '</p>');
    if (s.track.mobility && /mobility (test|clip)/i.test(words)) s.mobilityAreas.forEach(function (a) {
      if (P.mobility[a]) out.push('<p class="wo-line"><b>Your mobility test (' + esc(areaLabel(a)) + '):</b> ' + esc(P.mobility[a].test) + '</p>');
    });
    return out.length ? '<div class="' + cls + '">' + out.join('') + '</div>' : '';
  }

  function weekRange(date) {
    var p = S.me.program, n = diffDays(p.start, date), wk = Math.floor(n / 7);
    var from = addDays(p.start, wk * 7);
    return [from, addDays(from, 6)];
  }

  function railHtml() {
    var p = S.me.person, s = p.setup, t = totals();
    var plan = s.track && s.track.nutrition ? (s.plan === 'other' ? s.planOther : (planInfo(s.plan) || {}).label) : 'Not tracking';
    return '<div class="card"><div class="card-head"><h3>Your challenge</h3><a class="btn-link" style="font-size:13.5px" href="#/profile">Edit</a></div>' +
      '<div class="list-row"><span class="grow"><span class="meta">Main focus</span><span class="title" style="display:block">' + esc(goalLabel(s.goal)) + '</span></span></div>' +
      '<div class="list-row"><span class="grow"><span class="meta">Nutrition plan</span><span class="title" style="display:block">' + esc(plan || '') + '</span>' + (modsText(s) ? '<span class="meta" style="display:block">' + esc(modsText(s)) + '</span>' : '') + '</span></div>' +
      // (A gym that lists no coaches has no coach to wait for: no "Assigned soon", 1.10.0 design review.)
      (p.coach || gymInfo(p.gym).coaches.length ? '<div class="list-row"><span class="grow"><span class="meta">Coach</span><span class="title" style="display:block">' + esc(p.coach || 'Assigned soon') + '</span></span></div>' : '') +
      '<div class="list-row"><span class="grow"><span class="meta">Team</span><span class="title" style="display:block">' + esc(p.team || 'Announced soon') + '</span></span></div></div>' +
      '<div class="card card-pad"><div class="kicker">So far</div><div style="display:flex;justify-content:space-between;margin-top:10px"><span><b style="font-size:22px">' + fmtPts(t.points) + '</b><br><span class="subtle" style="font-size:12.5px">points</span></span><span><b style="font-size:22px">' + t.days + '</b><br><span class="subtle" style="font-size:12.5px">days logged</span></span><span><b style="font-size:22px">' + t.streak + '</b><br><span class="subtle" style="font-size:12.5px">streak</span></span></div></div>';
  }

  function refreshDayParts() {
    var r = route();
    var p = S.me.program;
    var date = r.name === 'day' && r.args[0] ? r.args[0] : (p.phase === 'after' ? p.end : p.today);
    var day = dayInfo(date);
    if (!day) return render();
    var hero = document.getElementById('dayHero');
    var meta = document.getElementById('videoMeta');
    var body = document.getElementById('dayBody');
    if (!hero || !body) return;
    hero.innerHTML = dayHero(date, day);
    if (meta) meta.innerHTML = videoMeta(date, day);
    var y = window.scrollY;
    body.innerHTML = dayBody(date, day);
    var rail = app.querySelector('.rail');
    if (rail) rail.innerHTML = railHtml();
    refreshStatusParts();
    window.scrollTo(0, y);
  }

  /** Repaints the checklist after a tap or a save, but only if that day is the one on screen. */
  function updateChecklistOnly(date) {
    if (!S.me) return;
    var rail = app.querySelector('.rail');
    if (rail) rail.innerHTML = railHtml();
    refreshStatusParts();
    var card = document.getElementById('checklistCard');
    var day = dayInfo(date);
    if (!card || !day || card.getAttribute('data-date') !== date) return;
    var a = document.activeElement, sel = '';
    if (a && card.contains(a) && a.dataset && a.dataset.act) {
      sel = '[data-act="' + a.dataset.act + '"]' + (a.dataset.key ? '[data-key="' + a.dataset.key + '"]' : '') + (a.dataset.val ? '[data-val="' + a.dataset.val + '"]' : '');
    }
    var tmp = document.createElement('div');
    tmp.innerHTML = checklistCard(date, day);
    card.replaceWith(tmp.firstChild);
    if (sel) {
      // (After "Tap to try again", the workout that comes in is the button that opens it: the focus goes there.)
      var again = document.querySelector('#checklistCard ' + sel) || (a.dataset.act === 'wo-load' ? document.querySelector('#checklistCard [data-act="wo-open"][data-key="' + a.dataset.key + '"]') : null);
      if (again) again.focus({ preventScroll: true });
    }
    var hero = document.getElementById('dayHero');
    if (hero) hero.innerHTML = dayHero(date, day);
    var meta = document.getElementById('videoMeta');
    if (meta) meta.innerHTML = videoMeta(date, day);
  }

  /** The gym's Venmo link with the amount (theirs: a spouse's is less) and a note filled in, as on the Hyrox pages. */
  function venmoPayUrl(note, g, amount) {
    var handle = String(g.venmo || '').trim().replace(/^@/, '');
    if (!handle) return '';
    var due = Math.round((Number(amount) || g.remotePrice) * 100) / 100;
    return 'https://venmo.com/?txn=pay&audience=private&recipients=' + encodeURIComponent(handle) + '&amount=' + encodeURIComponent(due % 1 ? due.toFixed(2) : String(due)) + '&note=' + encodeURIComponent(note || 'Koda Resolutions 2027');
  }
  /**
   * How a remote participant pays their gym, in words. A card works at every gym (Kevin, 11/23/2026:
   * "put a placeholder for the card link, we'll add one later"): by the gym's checkout button, or
   * until the gym has a link for what they owe (cardUrlFor) by a secure link we email them. '' when
   * we'll email them how to pay: a Venmo or Zelle their gym doesn't have (say, after a gym change), or
   * a Payment the app doesn't know (like "Email them how to pay", from before every gym offered a card).
   */
  function payHow(p, g) {
    // A gym with a Pay Link takes it in its PushPress, whatever the Payment cell says (1.10.0 design review).
    if (g.payLink) return 'in ' + g.name + '’s PushPress';
    if (p.payment === 'Venmo' && g.venmo) return 'on Venmo to ' + g.venmo;
    if (p.payment === 'Zelle' && g.zelle) return 'with Zelle to ' + g.zelle;
    if (p.payment === 'Credit Card') return 'by card';
    return '';
  }
  function payButtons(person, small) {
    var g = gymInfo(person && person.gym), cls = 'btn ' + (small ? 'btn-secondary btn-sm' : 'btn-primary btn-block');
    // The gym's PushPress first (1.10.0): its button for the gym's own price, else none (the gym sends a link).
    if (person && g.payLink) {
      var ppLink = payLinkFor(g, person.type, owed(person, g));
      return ppLink ? pushPressButton(g, ppLink, owed(person, g), cls) : '';
    }
    if (!person || !payHow(person, g)) return '';
    if (person.payment === 'Zelle') return '<button class="' + cls + '" data-act="copy" data-text="' + esc(g.zelle) + '">' + icon('copy', 'ico-sm') + 'Copy Zelle: ' + esc(g.zelle) + '</button>';
    // (No checkout link at their gym yet: no button, the secure link comes by email.)
    var due = money(owed(person, g));
    if (person.payment === 'Credit Card') return cardUrlFor(g, owed(person, g)) ? '<a class="' + cls + '" href="' + esc(cardUrlFor(g, owed(person, g))) + '" target="_blank" rel="noopener">' + icon('card', 'ico-sm') + 'Pay ' + esc(due) + ' by card</a>' : '';
    var url = (S.me && S.me.payUrl) || venmoPayUrl('Koda Resolutions 2027 - ' + person.first + ' ' + person.last, g, owed(person, g));
    return url ? '<a class="' + cls + '" href="' + esc(url) + '" target="_blank" rel="noopener">' + icon('phone', 'ico-sm') + 'Pay ' + esc(due) + ' on Venmo</a>' : '';
  }
  /**
   * Whether a remote participant may have paid their gym already, before this app knew it (12/27/2026):
   * its Venmo or Zelle shows on the sign-up before there's an account, and its card link can be opened
   * from anywhere. They're told a second payment isn't wanted. (A gym with a Pay Link says so its own way.)
   */
  function mayHavePaid(g) { return !g.payLink && !!(g.venmo || g.zelle || g.cardUrl); }
  var ALREADY_PAID = 'Already paid? You’re all set: we’ll mark it in the app.';
  /** The payment-pending sentence for a remote participant (Today before Day 1, the Profile). */
  function payPendingText(p) {
    var g = gymInfo(p.gym), how = payHow(p, g), due = money(owed(p, g));
    // (1.10.0) At a gym with a Pay Link, its PushPress; someone who paid by PushPress and moved since
    // to a gym without one may have paid already (Kevin checks before anyone is charged).
    if (g.payLink) return payLinkFor(g, p.type, owed(p, g)) ? 'If you haven’t yet, pay your ' + due + ' in ' + g.name + '’s PushPress.' : g.short + ' will send you a PushPress link for ' + due + '.';
    if (p.payment === 'PushPress') return 'Already paid in PushPress? You’re all set: we’ll sort it out.';
    var tail = ' ' + (mayHavePaid(g) ? ALREADY_PAID : 'We’ll mark it here when it comes in.');
    if (!how) return 'We’ll email you how to pay the ' + due + '.' + tail;
    if (p.payment === 'Credit Card') {
      var pick = cardPick(g, owed(p, g));
      // (Kevin marks payments by hand, so someone who just paid is told it isn't lost: review, 12/9/2026.)
      return cardUrlFor(g, owed(p, g)) ? 'Pay ' + due + ' by card' + (pick ? ' (' + pick + ')' : '') + '. ' + ALREADY_PAID
        : 'Send ' + due + ' by card. Watch your email for a secure link.' + tail;
    }
    return 'Send ' + due + ' ' + how + ' with your name in the note.' + tail;
  }

  function viewBefore() {
    var p = S.me.program, person = S.me.person;
    var days = diffDays(p.today, p.start);
    var ready = store.get('res27.ready', {}) || {};
    var payBtn = payButtons(person, true);
    // Settled some other way than TRUE (comp, a date) is "all set", as on the Profile: nothing was
    // received (2nd review, 12/5/2026).
    var settled = person.paid && person.payState && person.payState !== 'paid';
    var pay = person.type === 'Remote' && !person.paid
      ? '<div class="callout callout-warn" style="margin-top:16px">' + icon('info') + '<span><b style="color:inherit">Payment pending.</b> ' + esc(payPendingText(person)) +
        (payBtn ? '<span style="display:block;margin-top:10px">' + payBtn + '</span>' : '') + cardNoteHtml(person, gymInfo(person.gym)) + '</span></div>'
      : person.type === 'Remote' && settled ? '<div class="callout callout-good" style="margin-top:16px">' + icon('check') + '<span><b style="color:inherit">You’re all set.</b> Nothing to pay for your remote spot.</span></div>'
      : (person.type === 'Remote' ? '<div class="callout callout-good" style="margin-top:16px">' + icon('check') + '<span><b style="color:inherit">Payment received.</b> You’re all set.</span></div>' : '');
    // A gym with a Pay Link (1.10.0 design review, 12/8/2026): member or remote, a reminder to pay in
    // its PushPress, which "I’ve paid" puts away on this phone (we can't see PushPress; the Profile
    // keeps the button and says Paid once the gym marks it).
    var gp = gymInfo(person.gym);
    if (gp.payLink && stillOwes(person)) {
      var paidHere = (store.get('res27.paidLink', {}) || {})[person.id];
      var ppLink = payLinkFor(gp, person.type, owed(person, gp)), ppBtn = ppLink ? pushPressButton(gp, ppLink, owed(person, gp), 'btn btn-primary btn-sm') : '';
      pay = paidHere ? '' : '<div class="callout callout-info pushpress-card" style="margin-top:16px">' + icon('info') + '<span><b style="color:inherit">Pay in PushPress.</b> ' + esc(payPendingText(person)) + payNoteHtml(gp) +
        '<span class="pp-actions">' + ppBtn + '<button class="btn btn-secondary btn-sm" data-act="paid-link">I’ve paid</button></span></span></div>';
    }
    // A beta tester (or other test account) after the beta: it looks like a real sign-up, but it isn't one.
    if (person.type === 'Test') {
      pay = '<div class="callout callout-warn" style="margin-top:16px">' + icon('info') + '<span><b style="color:inherit">This is a test account.</b> Test and beta accounts are deleted before Day 1, so sign up again for the real challenge when sign-ups open.</span></div>';
    }
    var list = S.me.preview || [];
    // (Its heading takes focus when "I’ve paid" puts the PushPress card above it away.)
    var preview = '<section class="card" style="margin-top:16px"><div class="card-head"><h3 id="previewHead" tabindex="-1">Your daily checklist</h3><a class="btn-link" style="font-size:14px" href="#/edit/track">Edit</a></div>' +
      '<div class="card-body" style="padding-bottom:6px"><p class="muted" style="margin:0">Starting Day 1, here’s your daily checklist.</p></div>' +
      '<ul class="checklist">' + list.map(function (it) {
        // Finishers, skill work and mobility say which days they're on (1.9.0): "2 days a week" for those.
        var on = it.id === 'finisher' ? person.setup.finisherDays : it.id === 'skill' ? person.setup.skillDays : it.id === 'mobility' ? person.setup.mobilityDays : [];
        var days = String(it.sub || '').indexOf(daysText(on)) >= 0 ? on.length : 0;
        return '<li class="ci"><span class="ci-icon">' + icon(it.icon || 'star') + '</span><div><div class="ci-label">' + esc(it.label) + '</div>' + (it.sub ? '<div class="ci-sub">' + esc(it.sub) + '</div>' : '') + '</div><span class="badge">' + (it.kind === 'meals' ? '4 meals' : it.units[0][2] === 1 ? 'weekly goal' : it.units[0][2] === 2 ? 'bonus' : days ? days + (days === 1 ? ' day' : ' days') + ' a week' : 'yes / no') + '</span></li>';
      }).join('') + '</ul></section>';
    var getReady = '<section class="card" style="margin-top:16px"><div class="card-head"><h3>Get ready for Day 1</h3><span class="badge">' + C.getReady.filter(function (x, i) { return ready[i]; }).length + ' of ' + C.getReady.length + '</span></div><ul class="checklist">' +
      C.getReady.map(function (g, i) {
        var on = !!ready[i];
        var more = g.cookbook ? ' <a href="#/cookbook">Open the cookbook</a>' : g.link ? ' <a href="' + g.link + '">Open</a>' : '';
        return '<li class="ci' + (on ? ' is-done' : '') + '"><span class="ci-icon">' + icon(on ? 'check' : 'calendar') + '</span><div><div class="ci-label">' + esc(g.title) + '</div><div class="ci-sub">' + esc(g.text) + more + '</div></div>' +
          '<button class="yn-btn yes ready-btn' + (on ? ' is-on' : '') + '" data-act="ready" data-i="' + i + '" aria-pressed="' + on + '">' + (on ? icon('check', 'ico-sm') + 'Done' : 'Done?') + '</button></li>';
      }).join('') + '</ul></section>';
    var tip = goalTip(1);
    return '<div class="with-rail"><div>' +
      '<section class="hero">' + kx('watermark') +
        '<div class="kick">' + esc(S.config.programName) + '</div>' +
        '<div class="day" style="font-size:52px;margin-top:10px">' + (days === 1 ? 'Starts tomorrow' : days + ' days to go') + '</div>' +
        '<div class="date">Day 1 is ' + esc(fmtLong(p.start)) + ' · ' + esc(weeksText(p.length)) + ', through ' + esc(fmt(p.end, { month: 'short', day: 'numeric' })) + '</div>' +
        '<div class="hero-stats"><span class="hero-stat">' + icon('target', 'ico-sm') + esc(goalLabel(person.setup.goal)) + '</span>' + (person.setup.track && person.setup.track.nutrition ? '<span class="hero-stat">' + icon('plate', 'ico-sm') + esc(person.setup.plan === 'other' ? person.setup.planOther : (planInfo(person.setup.plan) || {}).label) + '</span>' : '') + '</div>' +
      '</section>' + pay + shirtAskCard() + pickDaysCard() + preview + getReady +
      (tip ? '<section class="card card-pad" style="margin-top:16px"><div class="kicker">Coach tip · ' + esc(goalLabel(person.setup.goal)) + '</div><p style="margin:8px 0 0;font-size:15.5px;font-weight:500">' + esc(tip) + '</p></section>' : '') +
      installCard() +
    '</div><aside class="rail">' + railHtml() + '</aside></div>';
  }

  function viewAfter() {
    var t = totals(), p = S.me.program;
    return '<section class="hero">' + kx('watermark') + '<div class="kick">' + esc((p.beta ? 'Beta test · ' : '') + S.config.programName) + '</div><div class="day" style="font-size:54px;margin-top:10px">You finished!</div><div class="date">' + esc(weeksText(p.length)) + ', ' + esc(fmt(p.start, { month: 'short', day: 'numeric' })) + ' – ' + esc(fmt(p.end, { month: 'short', day: 'numeric' })) + '</div>' +
      '<div class="hero-stats"><span class="hero-stat">' + icon('trophy', 'ico-sm') + '<b>' + fmtPts(t.points) + '</b> points</span><span class="hero-stat">' + icon('calendar', 'ico-sm') + '<b>' + t.days + '</b> days logged</span><span class="hero-stat">' + icon('chart', 'ico-sm') + '<b>' + fmtScore(t.average) + '</b> average out of 10</span></div></section>' +
      (p.beta
        ? '<section class="card card-pad" style="margin-top:16px"><h3 style="margin:0 0 6px">Thanks for testing!</h3><p class="muted" style="margin:0 0 14px">That was the beta. Beta accounts are deleted after it, so you’ll sign up again for the real challenge. Day 1 is ' + esc(fmtLong(S.config.startDate)) + '.</p><a class="btn btn-secondary" href="#/leaderboard">See the leaderboard</a></section>'
        : '<section class="card card-pad" style="margin-top:16px"><h3 style="margin:0 0 6px">What’s next?</h3><p class="muted" style="margin:0 0 14px">Keep the habits that worked. Your videos and nutrition guides stay here for you.</p><a class="btn btn-secondary" href="#/leaderboard">See the final standings</a></section>');
  }

  function installCard() {
    if (store.get('res27.noinstall', false)) return '';
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
    var mobile = /iphone|ipad|ipod|android/i.test(navigator.userAgent);
    if (standalone || !mobile) return '';
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    var how = ios ? 'In Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>. Sign in once there and it remembers you.' : (S.installEvent ? 'One tap and it’s on your home screen.' : 'In Chrome, tap the <b>⋮ menu</b>, then <b>Add to Home screen</b>.');
    return '<section class="card install" style="margin-top:16px"><span class="i-icon">' + kx() + '</span><span class="grow"><b>Put Resolutions on your home screen</b>' + how + '</span>' +
      (S.installEvent ? '<button class="btn btn-primary btn-sm" data-act="install">Add</button>' : '') + '<button class="icon-btn" data-act="no-install" aria-label="Dismiss">' + icon('x') + '</button></section>';
  }

  /* ============================================================ video player */

  var ytPromise = null;
  function loadYT() {
    if (ytPromise) return ytPromise;
    ytPromise = new Promise(function (resolve, reject) {
      if (window.YT && window.YT.Player) return resolve(window.YT);
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { if (prev) prev(); resolve(window.YT); };
      var s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = function () { ytPromise = null; reject(new Error('yt')); };
      document.head.appendChild(s);
      setTimeout(function () { reject(new Error('yt timeout')); }, 10000);
    });
    return ytPromise;
  }
  function destroyPlayer() {
    clearInterval(S.watchTimer);
    if (S.player && S.player.destroy) { try { S.player.destroy(); } catch (e) {} }
    S.player = null;
  }
  function playVideo(date) {
    var day = dayInfo(date), v = day && currentVideo(day);
    var mount = document.getElementById('videoMount');
    if (!v || !v.youtube || !mount) return;
    destroyPlayer();
    mount.innerHTML = '<div class="yt-host"><div id="ytHost"></div></div>';
    loadYT().then(function (YT) {
      S.player = new YT.Player('ytHost', {
        videoId: v.youtube, host: 'https://www.youtube-nocookie.com',
        playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onStateChange: function (e) {
            clearInterval(S.watchTimer);
            if (e.data === YT.PlayerState.ENDED) return markWatched(date);
            if (e.data === YT.PlayerState.PLAYING) {
              S.watchTimer = setInterval(function () {
                var pl = S.player;
                if (!pl || !pl.getDuration) return;
                var dur = pl.getDuration(), t = pl.getCurrentTime();
                if (dur > 0 && t / dur >= 0.85) { clearInterval(S.watchTimer); markWatched(date); }
              }, 2000);
            }
          },
        },
      });
    }).catch(function () {
      mount.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(v.youtube) + '?autoplay=1&rel=0&playsinline=1&modestbranding=1" title="' + esc(day.title) + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';
    });
  }
  function markWatched(date) {
    if (!editable(date) || answersFor(date).video === 1) return;
    var caughtUp = setAnswer(date, 'video', 1, undefined, true);
    toast(caughtUp ? 'Video checked off. ' + dayName(date) + ' is all caught up.' : 'Nice — video checked off.');
  }

  /* ============================================================ saving answers */

  /**
   * wasLeft: habits still unanswered before this tap, if the caller already changed some (no caller
   * does since All on plan went, 11/12). Returns true when this answer finished an earlier day (and
   * says so unless quiet).
   */
  function setAnswer(date, key, val, wasLeft, quiet) {
    if (!editable(date)) return false;
    var before = wasLeft === undefined ? habitsLeft(date) : wasLeft;
    S.pending[date] = S.pending[date] || {};
    S.pending[date][key] = val;
    persistPending();
    S.saveState = 'saving';
    S.saveLost = 0;
    updateChecklistOnly(date);
    // An overdue day just got its last answer.
    var caughtUp = date !== S.me.program.today && before > 0 && habitsLeft(date) === 0;
    if (caughtUp && !quiet) toast(dayName(date) + ' is all caught up.');
    clearTimeout(S.saveTimers[date]);
    // A save that's only scheduled still counts as saving (see flushSave), so it never reads as failed.
    S.saveTimers[date] = setTimeout(function () { delete S.saveTimers[date]; flushSave(date); }, 650);
    return caughtUp;
  }

  /**
   * Sends one day's unsent answers as a patch (only what changed; null clears). They stay in
   * storage until the server confirms them, so a closed tab or a dropped connection loses nothing.
   */
  function flushSave(date) {
    var pend = S.pending[date];
    if (!pend || !Object.keys(pend).length) {
      // Nothing left to send (an earlier save already carried it): settle the label unless another save is on its way.
      if (S.saveState === 'saving' && !savingNow()) { S.saveState = hasPending() ? 'error' : 'saved'; repaintChecklist(); }
      return Promise.resolve();
    }
    if (S.inflight[date]) { S.again[date] = true; return Promise.resolve(); }
    if (!S.me || !S.token) return Promise.resolve();
    var session = S.session;
    var sent = clone(pend);
    S.inflight[date] = true;
    S.saveState = 'saving';
    return api('save', { date: date, answers: sent, patch: true }).then(function (r) {
      if (session !== S.session || !S.me) return;
      var kept = (r.entry && r.entry.a) || {};
      var lost = Object.keys(sent).filter(function (k) { return (sent[k] === 1 || sent[k] === 0) && kept[k] !== sent[k]; }).length;
      var was = itemsForDate(date) || [];
      // (A finisher, skill work or mobility kept only for its Yes goes when that Yes does: the list changed without an
      // answer being lost, so it's drawn again with no "wasn't kept", review 12/11/2026.)
      var has = {}, page = {};
      ((r.entry && r.entry.u) || []).forEach(function (u) { has[u[0]] = true; });
      unitsOf(was).forEach(function (u) { page[u[0]] = true; });
      var differs = Object.keys(has).some(function (k) { return !page[k]; }) || Object.keys(page).some(function (k) { return !has[k]; });
      S.me.history[date] = r.entry;
      S.me.totals = r.totals;
      if (lost) S.saveLost += lost;
      if (lost || differs) listChanged(date, was);
      var left = S.pending[date] || {};
      Object.keys(sent).forEach(function (k) { if (left[k] === sent[k]) delete left[k]; });
      if (!Object.keys(left).length) delete S.pending[date];
      persistPending();
      cacheMe();
      S.retryDelay = 0;
    }, function (e) {
      if (session !== S.session) return;
      if (e.code === 'locked_day' || e.code === 'auth' || e.code === 'inactive') {
        delete S.pending[date];
        persistPending();
        if (e.code === 'locked_day') { toast(e.message, true); loadMe(true); }
      } else {
        S.saveError = e.message;
        scheduleRetry();
      }
    }).catch(function () {}).then(function () {
      if (session !== S.session) return;
      S.inflight[date] = false;
      if (S.again[date]) { S.again[date] = false; flushSave(date); return; }
      S.saveState = savingNow() ? 'saving' : hasPending() ? 'error' : 'saved';
      updateChecklistOnly(date);
    });
  }

  /**
   * The answer to a save left out something this page sent (1.9.0): the list changed on another phone or
   * computer since this page got it, and that habit isn't on it any more. The day's list is made again from
   * the answer (keeping what we know of the habits still on it), and fresh data follows for the rest.
   */
  function listChanged(date, was) {
    var now = itemsFromUnits((S.me.history[date] || {}).u || [], date);
    S.me.checklists = S.me.checklists || {};
    S.me.checklists[date] = now.map(function (it) { return was.filter(function (x) { return x.id === it.id; })[0] || it; });
    loadMe(true);
  }

  /** A save on its way or scheduled (a tap's 650 ms timer counts), so the label should say "Saving…". */
  function savingNow() {
    return Object.keys(S.inflight).some(function (d) { return S.inflight[d]; }) || Object.keys(S.saveTimers).length > 0;
  }
  /** Repaints the checklist on screen, whichever day it shows (its header carries the save label). */
  function repaintChecklist() {
    var card = document.getElementById('checklistCard');
    if (card) updateChecklistOnly(card.getAttribute('data-date'));
  }

  /** Failed saves (no signal, server busy) try again on their own: 5 s, 15 s, 45 s, then every 2 minutes. */
  function scheduleRetry() {
    clearTimeout(S.retryTimer);
    S.retryDelay = Math.min(120000, S.retryDelay ? S.retryDelay * 3 : 5000);
    S.retryTimer = setTimeout(function () { if (S.token && navigator.onLine !== false) flushAllPending(); else scheduleRetry(); }, S.retryDelay);
  }

  function flushAllPending() {
    if (!S.me) return;
    var dropped = 0;
    Object.keys(S.pending || {}).forEach(function (date) {
      var p = S.pending[date];
      if (!p || !Object.keys(p).length) { delete S.pending[date]; return; }
      if (stale()) return; // wait for today's data before deciding anything is locked
      if (!editable(date)) { dropped++; delete S.pending[date]; return; }
      flushSave(date);
    });
    persistPending();
    if (dropped) {
      toast('Some answers for a day that’s now locked couldn’t be saved.', true);
      // Nothing is left to retry, so a "Not saved" from before would only mislead.
      if (S.saveState === 'error' && !hasPending() && !savingNow()) { S.saveState = 'idle'; repaintChecklist(); }
    }
  }

  /* ============================================================ leaderboard */

  /** "Team Iron" for "Iron"; a name that already starts with Team stays as it is. */
  function teamLabel(name) { name = String(name || '').trim(); return /^team\b/i.test(name) ? name : 'Team ' + name; }
  function ordinal(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

  /**
   * After a gym change (applyMe sees it): what this page still holds from the old gym (its standings
   * and the team marked as theirs, a video picked from its list, a question sent to its coach) is
   * dropped, so the Leaderboard loads the new gym's at once and nothing shows the old team or coach.
   */
  function forgetGymViews() {
    S.board = null; S.boardAt = 0; S.boardTriedAt = 0; S.boardError = ''; S.myTeam = ''; S.myGym = '';
    S.boardLoading = false; S.boardGen += 1; // (an answer still on its way is the old gym's)
    S.variant = {}; S.renderedDay = null; S.askSent = null;
  }

  /** Team standings from the server (team averages only), refreshed when the page opens if older than a minute. */
  function loadBoard(force) {
    if (!S.token || !S.me || S.boardLoading) return;
    // At most one automatic try a minute, success or not, so a phone with no signal never loops.
    if (!force && Date.now() - S.boardTriedAt < 60000) return;
    S.boardTriedAt = Date.now();
    S.boardLoading = true;
    var session = S.session, gen = S.boardGen;
    api('leaderboard').then(function (r) {
      if (session !== S.session || gen !== S.boardGen) return;
      S.boardLoading = false;
      S.board = r.board;
      S.myTeam = r.myTeam || '';
      S.myGym = r.myGym || '';
      S.boardAt = Date.now();
      S.boardError = '';
      if (route().name === 'leaderboard' || route().name === 'progress') render();
    }, function (e) {
      if (session !== S.session || gen !== S.boardGen) return;
      S.boardLoading = false;
      S.boardError = e.message;
      if (route().name === 'leaderboard' || route().name === 'progress') render();
    });
  }

  /**
   * Leaderboard (Kevin, 11/10/2026): the team standings first, plus your own few numbers. Nobody
   * sees anyone else's own score: the server only sends team averages, and none at all for a team
   * of fewer than 3 people (their average would be someone's own score).
   */
  function rankTeams(teams, view) {
    var scored = teams.filter(function (x) { return x[view] !== null && x[view] !== undefined; });
    scored.sort(function (x, y) { return (y[view] - x[view]) || x.name.localeCompare(y.name); });
    var rank = 0, prev = null;
    scored.forEach(function (x, i) { if (x[view] !== prev) { rank = i + 1; prev = x[view]; } x.rank = rank; });
    var small = teams.filter(function (x) { return scored.indexOf(x) < 0; }).sort(function (x, y) { return x.name.localeCompare(y.name); });
    small.forEach(function (x) { x.rank = 0; });
    return { scored: scored, small: small };
  }

  /**
   * Gym standings (Kevin, 11/23/2026: "overall leaderboards between gyms"): every gym ranked by its
   * average points per person, like the teams, so a gym's size doesn't matter. Ties keep the usual
   * gym order. The server sends no numbers for a gym of fewer than 3 people, or one where 1 or 2
   * people aren't on a team with numbers (taking the team averages away from the gym's would give
   * their own score): those are listed without a rank.
   */
  function rankGyms(gyms, view) {
    var order = C.gyms.map(function (g) { return g.id; });
    var pos = function (x) { var i = order.indexOf(x.id); return i < 0 ? 99 : i; };
    var scored = gyms.filter(function (x) { return x[view] !== null && x[view] !== undefined; });
    scored.sort(function (x, y) { return (y[view] - x[view]) || pos(x) - pos(y); });
    var rank = 0, prev = null;
    scored.forEach(function (x, i) { if (x[view] !== prev) { rank = i + 1; prev = x[view]; } x.rank = rank; });
    var small = gyms.filter(function (x) { return scored.indexOf(x) < 0; }).sort(function (x, y) { return pos(x) - pos(y); });
    small.forEach(function (x) { x.rank = 0; });
    return { scored: scored, small: small };
  }

  function viewLeaderboard() {
    var p = S.me.program, person = S.me.person, t = totals(), b = S.board;
    var weeks = Math.ceil(p.length / 7);
    var started = p.phase !== 'before';
    var sub = !started ? 'Starts ' + fmtLong(p.start) : p.phase === 'after' ? 'Final standings' : 'Week ' + Math.min(Math.ceil(p.dayNumber / 7), weeks) + ' of ' + weeks;
    if (b && b.sample && started) sub += ' · sample numbers'; // (a walkthrough's, 1.8.0)
    var canWeek = !!(b && b.week);
    var view = canWeek && S.boardView === 'week' ? 'week' : 'overall';
    var scope = S.boardScope === 'all' ? 'all' : 'gym';
    var myGym = gymIdOf(S.myGym || person.gym) || GYM_DEFAULT;
    var copy = function () { return b ? (b.teams || []).map(function (x) { return Object.assign({}, x); }) : []; };
    var shownRows = rankTeams(copy(), view);
    // Your place is always the overall one, whichever view the list is on.
    var overall = rankTeams(copy(), 'overall');
    // Teams belong to a gym (11/23/2026): the key is "<gym>:<team>", so Iron at OKC isn't Iron at Tulsa.
    var myKey = S.myTeam || (person.team ? myGym + ':' + String(person.team).trim().replace(/^team\s+/i, '').toLowerCase() : '');
    var mineOverall = overall.scored.concat(overall.small).filter(function (x) { return x.key === myKey; })[0] || null;
    // Before Day 1, or before anyone has a point, there's nothing to rank yet.
    var ranked = started && overall.scored.some(function (x) { return x.overall > 0; });
    var place = ranked && mineOverall && mineOverall.rank ? mineOverall.rank : 0;
    // The gyms, the same way.
    var gymsCopy = function () { return b && b.gyms ? b.gyms.map(function (x) { return Object.assign({}, x); }) : []; };
    var gymsOverall = rankGyms(gymsCopy(), 'overall');
    var gymsRanked = started && gymsOverall.scored.some(function (x) { return x.overall > 0; });
    var myGymRow = gymsOverall.scored.filter(function (x) { return x.id === myGym; })[0] || null;
    var gymPlaceN = gymsRanked && myGymRow && myGymRow.rank ? myGymRow.rank : 0;
    var min = (b && b.minPeople) || 3;
    var weekName = p.phase === 'after' ? 'Last week' : 'This week';
    var viewSeg = function (on) {
      return on ? '<div class="seg seg-sm" role="group" aria-label="Which standings">' +
        '<button data-act="board-view" data-view="overall" class="' + (view === 'overall' ? 'is-on' : '') + '" aria-pressed="' + (view === 'overall') + '">Overall</button>' +
        '<button data-act="board-view" data-view="week" class="' + (view === 'week' ? 'is-on' : '') + '" aria-pressed="' + (view === 'week') + '">' + weekName + '</button></div>' : '';
    };
    var range = function (on) { return view === 'week' && b && on ? '<p class="lb-range">Week ' + b.week + ' · ' + esc(fmt(b.weekFrom, { month: 'short', day: 'numeric' })) + ' – ' + esc(fmt(b.weekTo, { month: 'short', day: 'numeric' })) + '</p>' : ''; };
    var loading = function () {
      return !b && S.boardError
        ? '<div class="lb-empty"><p>' + esc(S.boardError) + '</p><button class="btn btn-secondary btn-sm" data-act="board-retry">Try again</button></div>'
        : '<ol class="lb-list" aria-busy="true">' + [1, 2, 3].map(function () { return '<li class="lb-row"><span class="lb-rank"></span><span class="skeleton" style="height:20px"></span><span></span></li>'; }).join('') + '</ol>';
    };
    // Kevin, 11/23/2026: "leaderboards within the gyms" and "overall leaderboards between gyms".
    var scopeSeg = '<div class="seg seg-block lb-scope" role="group" aria-label="Which leaderboard">' +
      '<button data-act="board-scope" data-scope="gym" class="' + (scope === 'gym' ? 'is-on' : '') + '" aria-pressed="' + (scope === 'gym') + '">My gym</button>' +
      '<button data-act="board-scope" data-scope="all" class="' + (scope === 'all' ? 'is-on' : '') + '" aria-pressed="' + (scope === 'all') + '">All gyms</button></div>';
    var head = '<h1 class="page-title">Leaderboard</h1><p class="page-sub">' + esc(sub) + '</p>' + scopeSeg;

    if (scope === 'all') {
      var gRows = rankGyms(gymsCopy(), view), allGyms = gRows.scored.concat(gRows.small), gBody;
      if (!b) gBody = loading();
      else {
        var gRow = function (x) {
          var isMine = x.id === myGym, has = x.rank > 0;
          // (Withheld: 1 or 2 of its people have no team, or are on a team too small to show. The words
          // cover both, so a gym where everyone has a team isn't told they don't.)
          var score = !has ? '<span class="lb-score is-none"><span>' + esc(x.withheld ? 'Shows once everyone’s on a team of ' + min + ' or more' : 'Fewer than ' + min + ' people') + '</span></span>'
            : gymsRanked ? '<span class="lb-score"><b>' + esc(fmtPts(x[view])) + '</b><span>pts per person</span></span>' : '<span class="lb-score"></span>';
          return '<li class="lb-row lb-gym' + (isMine ? ' is-mine' : '') + (has && gymsRanked ? '' : ' is-unranked') + '" data-gym-row="' + esc(x.id) + '"><span class="lb-rank' + (gymsRanked && x.rank && x.rank <= 3 ? ' r' + x.rank : '') + '">' + (gymsRanked && x.rank ? x.rank : '') + '</span>' +
            '<span class="lb-team"><b class="lb-gym-name">' + swatchHtml(x.id, 'gym-dot') + esc(x.name || gymInfo(x.id).name) + '</b><span>' + esc(plural(x.people, 'person', 'people')) + (isMine ? ' · your gym' : '') + '</span></span>' + score + '</li>';
        };
        gBody = (gymsRanked ? '' : '<p class="lb-range">' + esc(started ? 'Standings show up once gyms start scoring.' : 'Standings start ' + fmtLong(p.start) + '.') + '</p>') +
          '<ol class="lb-list">' + allGyms.map(gRow).join('') + '</ol>';
      }
      return head + '<section class="card lb-board lb-gyms"><div class="card-head"><h3>Gym standings</h3>' + viewSeg(canWeek && gymsRanked) + '</div>' + range(gymsRanked) + gBody +
        (b ? '<p class="lb-foot">A gym’s score is its average points per person, so every gym has the same shot, whatever its size.</p>' : '') + '</section>';
    }

    // You: your team and overall place, your gym's place among the gyms, then four plain numbers.
    var teamName = mineOverall ? mineOverall.name : person.team;
    // A gym that's one team (1.10.0, Kevin 12/8/2026: Downtown, OKC, Norman and Native): no team place
    // to show, since it's the only one there; how it does is its place among the gyms.
    var gi = gymInfo(myGym), oneTeam = gi.oneTeam && lettersOf(String(person.team || '').replace(/^team\s+/i, '')) === lettersOf(gi.short);
    if (oneTeam) place = 0;
    var teamLine = oneTeam ? teamLabel(gi.short) + ' · everyone at ' + gi.name
      : person.team ? teamLabel(teamName) + (place ? ' · ' + ordinal(place) + ' of ' + plural(overall.scored.length, 'team') : '') : (started ? 'Not on a team yet' : 'Teams are announced before Day 1');
    var gymLine = '<span class="lb-you-gym">' + swatchHtml(myGym, 'gym-dot') + '<span>' + esc(gymInfo(myGym).name + (gymPlaceN ? ' · ' + ordinal(gymPlaceN) + ' of ' + plural(gymsOverall.scored.length, 'gym') : '')) + '</span></span>';
    var soFar = Math.min(p.length, p.phase === 'after' ? p.length : Math.max(1, p.dayNumber));
    var stats = started
      ? '<div class="lb-stats">' +
          '<div><b>' + esc(fmtPts(t.points)) + '</b><span>points</span></div>' +
          '<div><b>' + esc(fmtScore(t.average)) + '<small>/10</small></b><span>daily average</span></div>' +
          '<div><b>' + t.days + '<small>/' + soFar + '</small></b><span>days logged</span></div>' +
          '<div><b>' + t.streak + '</b><span>day streak</span></div>' +
        '</div>'
      : '<p class="lb-later">Your points, daily average and streak start counting on Day 1, ' + esc(fmtLong(p.start)) + '.</p>';
    var you = '<section class="card lb-you">' +
      '<div class="lb-you-top"><span class="avatar">' + esc(initials(person)) + '</span><span class="lb-you-name"><b>' + esc(person.first + ' ' + person.last) + '</b><span>' + esc(teamLine) + '</span>' + gymLine + '</span>' +
        (place ? '<span class="lb-place' + (place === 1 ? ' is-first' : '') + '" aria-hidden="true">' + ordinal(place) + '</span>' : '') + '</div>' + stats + '</section>';

    // Team standings: your gym's teams only (the server sends no other gym's).
    var all = shownRows.scored.concat(shownRows.small);
    var mineKey = mineOverall ? mineOverall.key : '';
    var body;
    if (!b) {
      body = loading();
    } else if (!all.length) {
      body = '<div class="lb-empty">' + icon('users', 'ico-lg') + '<p>' + esc(started ? 'Teams aren’t set yet. The standings show up here as soon as they are.' : 'Teams are announced before Day 1. The team standings show up right here.') + '</p></div>';
    } else {
      var row = function (x) {
        var isMine = x.key === mineKey;
        var hasScore = x.rank > 0;
        var score = !hasScore ? '<span class="lb-score is-none"><span>Score shows once the team has ' + min + ' people</span></span>'
          : ranked ? '<span class="lb-score"><b>' + esc(fmtPts(x[view])) + '</b><span>pts per person</span></span>' : '<span class="lb-score"></span>';
        return '<li class="lb-row' + (isMine ? ' is-mine' : '') + (hasScore && ranked ? '' : ' is-unranked') + '"><span class="lb-rank' + (ranked && x.rank && x.rank <= 3 ? ' r' + x.rank : '') + '">' + (ranked && x.rank ? x.rank : '') + '</span>' +
          '<span class="lb-team"><b>' + esc(teamLabel(x.name)) + '</b><span>' + esc(plural(x.people, 'person', 'people')) + (isMine ? ' · your team' : '') + '</span></span>' + score + '</li>';
      };
      body = (ranked ? '' : '<p class="lb-range">' + esc(started ? 'Standings show up once teams start scoring.' : 'Standings start ' + fmtLong(p.start) + '.') + '</p>') +
        '<ol class="lb-list">' + all.map(row).join('') + '</ol>';
    }
    var board = '<section class="card lb-board"><div class="card-head"><h3>Team standings</h3>' + viewSeg(canWeek && ranked) + '</div>' + range(ranked) + body +
      (all.length ? '<p class="lb-foot">A team’s score is its average points per person, so every team has the same shot, whatever its size.</p>' : '') + '</section>';
    // (One team at the gym: the gyms' standings are where it stacks up.)
    if (oneTeam) {
      board = '<section class="card lb-board lb-oneteam"><div class="lb-empty">' + icon('users', 'ico-lg') + '<p>Everyone at ' + esc(gi.name) + ' is one team. See how it stacks up under All gyms.</p>' +
        '<button class="btn btn-secondary btn-sm" data-act="board-scope" data-scope="all">See all gyms</button></div></section>';
    }

    return head + you + board;
  }

  /* ============================================================ nutrition */

  function viewNutrition(tab) {
    var s = S.me.person.setup, t = s.track || {};
    var plan = t.nutrition ? s.plan : 'recommended', food = guideOf(plan), mods = modsText(s);
    var tabs = [['mine', 'My plan'], ['recommended', 'Recommended'], ['plant', 'Plant Based'], ['other', 'Other plans'], ['resources', 'More']];
    // The Koda Cookbook is its own page now (11/12); on phones, with no sidebar, this chip is the way in.
    var head = '<h1 class="page-title">Nutrition</h1><p class="page-sub">Your food rules and resources for all six weeks.</p>' +
      '<div class="tabs-scroll" role="tablist">' + tabs.map(function (x) { return '<a class="tab-chip' + (tab === x[0] ? ' is-on' : '') + '" role="tab" aria-selected="' + (tab === x[0]) + '" href="#/nutrition/' + x[0] + '">' + x[1] + '</a>'; }).join('') +
      '<a class="tab-chip tab-chip-link" role="tab" aria-selected="false" href="#/cookbook">' + icon('book', 'ico-sm') + 'Koda Cookbook</a></div>';
    var body;
    if (tab === 'recommended') body = guideHtml('recommended');
    else if (tab === 'plant') body = guideHtml('plant');
    else if (tab === 'other') body = otherPlansHtml();
    else if (tab === 'resources') body = resourcesHtml();
    else {
      var info = planInfo(plan) || {};
      var label = plan === 'other' && s.planOther ? s.planOther : info.label;
      var heroCard = '<section class="card card-pad"><div class="plan-hero"><span class="icon-tile">' + icon(info.icon || 'plate', 'ico-lg') + '</span><span><span class="kicker">' + (t.nutrition ? 'Your plan' : 'You’re not tracking nutrition') + '</span><span style="display:block;font-size:20px;font-weight:800;letter-spacing:-0.015em">' + esc(label) + '</span><span class="muted" style="font-size:14px">' + esc(t.nutrition ? info.blurb : 'Here’s our recommended plan if you want it. You can add nutrition to your checklist on the Profile tab.') + '</span></span></div>' +
        (plan === 'macros' && s.macros ? macrosLine(s.macros) : '') + (mods ? '<p class="plan-mine">' + esc(mods) + '</p>' : '') + '</section>';
      if (food === 'recommended' || food === 'plant') body = heroCard + searchHtml(food) + guideHtml(food, true);
      else body = heroCard + '<section class="card card-pad prose" style="margin-top:16px">' + planBody(plan).map(function (x) { return '<p>' + x + '</p>'; }).join('') + '</section>' + avoidHtml() + searchHtml('recommended', true);
    }
    return head + body;
  }

  function macrosLine(m) {
    var parts = [['Protein', m.protein, 'g'], ['Carbs', m.carbs, 'g'], ['Fat', m.fat, 'g'], ['Calories', m.calories, '']].filter(function (x) { return x[1]; });
    if (!parts.length) return '<p class="muted" style="margin:14px 0 0;font-size:14px">' + (m.wantHelp
      ? 'You asked for help setting your macros. ' + (firstWeekOpen() ? 'We’ll give you a macro calculator during the first week, and you can <a href="#/faqs">ask us a question</a> any time.' : '<a href="#/faqs">Ask us a question</a> any time.')
      : 'Add your targets on the Profile tab.' + (firstWeekOpen() ? ' We’ll give you a macro calculator during the first week.' : '')) + '</p>';
    return '<div class="stats" style="margin-top:16px">' + parts.map(function (x) { return '<div class="card stat" style="box-shadow:none"><div class="k">' + x[0] + '</div><div class="v">' + esc(x[1]) + '<small>' + x[2] + '</small></div></div>'; }).join('') + '</div>';
  }

  function guideHtml(id, skipIntro) {
    var g = C.guides[id];
    var cat = function (c, kind) {
      return '<div class="food-cat ' + kind + '"><h4 class="' + (kind === 'yes' ? 'yes-head' : kind === 'no' ? 'no-head' : '') + '">' + icon(kind === 'yes' ? 'check' : kind === 'no' ? 'x' : 'info', 'ico-sm') + esc(c.cat) + '</h4><ul>' + c.items.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>' + (c.fine ? '<div class="fine">' + esc(c.fine) + '</div>' : '') + '</div>';
    };
    return (skipIntro ? '' : '<section class="card card-pad"><div class="kicker">Food guide</div><h2 style="margin:4px 0 6px;font-size:21px">' + esc(g.title) + '</h2><p class="muted" style="margin:0">' + esc(g.intro) + '</p></section>' + searchHtml(id)) +
      '<section class="section" style="margin-top:18px"><h3 style="margin:0 0 10px;display:flex;align-items:center;gap:8px" class="yes-head">' + icon('check') + 'Approved</h3><div class="food-grid">' + g.approved.map(function (c) { return cat(c, 'yes'); }).join('') + '</div></section>' +
      (g.moderation ? '<section class="section" style="margin-top:18px"><div class="food-grid">' + g.moderation.map(function (c) { return cat(c, 'mod'); }).join('') + '</div></section>' : '') +
      '<section class="section" style="margin-top:18px"><h3 style="margin:0 0 10px;display:flex;align-items:center;gap:8px" class="no-head">' + icon('x') + 'Not approved</h3><div class="food-grid">' + g.unapproved.map(function (c) { return cat(c, 'no'); }).join('') + '</div></section>' + avoidHtml();
  }

  function avoidHtml() {
    return '<section class="section" style="margin-top:18px"><h3 style="margin:0 0 10px">Avoid on every plan</h3><div class="avoid">' + C.avoidAll.map(function (a) {
      return '<div class="avoid-item">' + icon('x') + '<span><b>' + esc(a.title) + '</b><span>' + esc(a.text) + '</span></span></div>';
    }).join('') + '</div></section>';
  }

  function searchHtml(planId, asReference) {
    return '<section class="card card-pad" style="margin-top:16px"><label class="search-box"><span class="sr-only">Search foods</span>' + icon('search') + '<input class="input" type="search" data-search="' + planId + '" placeholder="Can I eat…? Try “oatmeal”" value="' + esc(S.nutritionQuery) + '" autocomplete="off"></label>' +
      (asReference ? '<p class="subtle" style="font-size:13px;margin:8px 0 0">Searches the Recommended Plan list.</p>' : '') + '<div class="results" id="searchResults">' + searchResults(planId, S.nutritionQuery) + '</div></section>';
  }

  function searchResults(planId, q) {
    q = String(q || '').trim().toLowerCase();
    if (q.length < 2) return '';
    var g = C.guides[planId] || C.guides.recommended, out = [];
    var scan = function (list, kind) {
      (list || []).forEach(function (c) { c.items.forEach(function (i) { if (i.toLowerCase().indexOf(q) >= 0) out.push({ item: i, cat: c.cat, kind: kind }); }); });
    };
    scan(g.approved, 'yes'); scan(g.moderation, 'mod'); scan(g.unapproved, 'no');
    C.avoidAll.forEach(function (a) { if (a.title.toLowerCase().indexOf(q) >= 0 || a.text.toLowerCase().indexOf(q) >= 0) out.push({ item: a.title, cat: 'Every plan', kind: 'no' }); });
    if (!out.length) return '<div class="result">' + icon('info', 'ico-sm') + '<span>Not on the list. Stick to whole, unprocessed foods, and ' + coachWords('ask your coach', gymInfo(S.me.person.gym)) + ' if you’re unsure.</span></div>';
    return out.slice(0, 8).map(function (r) {
      return '<div class="result">' + icon(r.kind === 'yes' ? 'check' : r.kind === 'no' ? 'x' : 'info', 'ico-sm') + '<span><b>' + esc(r.item) + '</b> <span class="subtle">· ' + esc(r.cat) + '</span></span><span class="badge ' + (r.kind === 'yes' ? 'badge-good' : r.kind === 'mod' ? 'badge-warn' : '') + '" ' + (r.kind === 'no' ? 'style="background:var(--bad-bg);color:var(--bad)"' : '') + '>' + (r.kind === 'yes' ? 'Approved' : r.kind === 'mod' ? 'In moderation' : 'Not approved') + '</span></div>';
    }).join('');
  }

  /** A plan's paragraphs, in words that fit whether their gym (gym: the one picked, on the sign-up) has coaches listed. */
  function planBody(id, gym) {
    var g = gym || gymInfo(S.me.person.gym), x = C.otherPlans[id];
    return (!hasCoaches(g) && x.noCoach || x.body).map(function (b) { return coachWords(b, g); });
  }
  function otherPlansHtml() {
    return ['macros', 'whole30', 'carnivore', 'other'].map(function (id) {
      var x = C.otherPlans[id], info = planInfo(id) || {};
      return '<section class="card card-pad prose" style="margin-top:16px"><div class="plan-hero" style="margin-bottom:12px"><span class="icon-tile">' + icon(info.icon || 'plate', 'ico-lg') + '</span><span><span style="display:block;font-size:19px;font-weight:800">' + esc(x.title) + '</span><span class="muted" style="font-size:14px">' + esc(info.blurb || '') + '</span></span></div>' +
        planBody(id).map(function (b) { return '<p>' + b + '</p>'; }).join('') + '</section>';
    }).join('') + avoidHtml();
  }

  function resourcesHtml() {
    var c = { contactEmail: gymInfo(S.me.person.gym).contactEmail }; // the person's gym's
    return '<a class="card list-row" style="border-radius:var(--radius-lg)" href="#/cookbook"><span class="avatar silver">' + icon('book') + '</span><span class="grow"><span class="title">Koda Cookbook</span><span class="meta" style="display:block">Recipes from the Koda community, right here in the app.</span></span>' + icon('chevR') + '</a>' +
      '<section class="card card-pad prose" style="margin-top:16px"><div class="plan-hero" style="margin-bottom:12px"><span class="icon-tile">' + icon('scale', 'ico-lg') + '</span><span><span style="display:block;font-size:19px;font-weight:800">InBody scan</span><span class="muted" style="font-size:14px">Optional, at the start and end of the challenge</span></span></div>' +
        '<p><b>Before your scan:</b></p><ul><li>No eating or exercise for 3 hours before.</li><li>Be hydrated (water alongside any coffee).</li><li>No alcohol or flying the night before.</li><li>Light clothes, with arms and thighs not touching.</li><li>Not for anyone with a pacemaker or who is pregnant.</li></ul>' +
        '<p><b>Taking it:</b> download the InBody app, connect to the scanner over Bluetooth, enter your height, stand barefoot with heels on the back edge, and hold the handles out at about 45°.</p></section>' +
      '<section class="card card-pad" style="margin-top:16px"><b>Questions about your plan?</b><p class="muted" style="margin:4px 0 12px;font-size:14px">' + (hasCoaches(gymInfo(S.me.person.gym)) ? 'Your coach is here to help.' : 'Your gym’s coaches are here to help.') + ' You can also email us.</p><a class="btn btn-secondary btn-sm" href="mailto:' + esc(c.contactEmail) + '">' + icon('mail', 'ico-sm') + esc(c.contactEmail) + '</a></section>';
  }

  /* ============================================================ Koda Cookbook */

  /** The 2026 Koda Resolutions Cookbook (content/cookbook.json, built from the PDF), loaded the first time its tab opens. */
  function loadCookbook(force) {
    if (S.cookbook || S.cookbookLoading || (!force && S.cookbookError)) return;
    S.cookbookLoading = true;
    var onTab = function () { return route().name === 'cookbook'; };
    fetch('content/cookbook.json?v=' + APP_VERSION).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      S.cookbookLoading = false;
      S.cookbook = data;
      S.cookbookError = '';
      if (onTab()) render();
    }, function () {
      S.cookbookLoading = false;
      S.cookbookError = 'The cookbook didn’t load. Check your connection and try again.';
      if (onTab()) render();
    });
  }

  /** The Koda Cookbook's own page (Kevin, 11/12: its own sidebar item). On phones it sits under Nutrition. */
  function viewCookbook() {
    return '<a class="btn btn-ghost btn-sm phone-only" href="#/nutrition" style="margin:-4px 0 10px -8px">' + icon('chevL', 'ico-sm') + 'Nutrition</a>' +
      '<h1 class="sr-only">Koda Cookbook</h1>' + cookbookHtml();
  }

  /**
   * Kevin, 11/10: the PDF's sections as dropdowns with the same titles; each opens to its recipes,
   * and each recipe opens to its ingredients, directions and the rest, just as the PDF has them.
   */
  function cookbookHtml() {
    var cb = S.cookbook;
    if (!cb) {
      return S.cookbookError
        ? '<div class="card lb-empty"><p>' + esc(S.cookbookError) + '</p><button class="btn btn-secondary btn-sm" data-act="cookbook-retry">Try again</button></div>'
        : '<section class="cb-hero" aria-busy="true"><div class="cb-kicker">Koda Resolutions</div><div class="cb-title">Cookbook</div><p class="cb-tag">Loading the recipes…</p></section>';
    }
    return '<section class="cb-hero">' + kx('watermark') +
        '<div class="cb-kicker">Koda Resolutions</div><div class="cb-title">Cookbook</div>' +
        (cb.tagline ? '<p class="cb-tag">' + esc(cb.tagline) + '</p>' : '') +
        '<div class="cb-meta"><span>' + esc(plural(cb.count, 'recipe')) + '</span><span>' + esc(plural(cb.sections.length, 'section')) + '</span>' + (cb.edition ? '<span>' + esc(cb.edition) + '</span>' : '') + '</div>' +
        '<label class="cb-search"><span class="sr-only">Search the cookbook</span>' + icon('search') + '<input type="search" data-cbsearch placeholder="Search recipes or ingredients" value="' + esc(S.cookbookQuery) + '" autocomplete="off" enterkeyhint="search"></label>' +
      '</section>' + cookbookListHtml();
  }

  function cookbookListHtml() {
    var cb = S.cookbook, q = S.cookbookQuery.trim().toLowerCase(), shown = 0;
    var sections = cb.sections.map(function (s) {
      var recipes = q ? s.recipes.filter(function (r) { return recipeMatches(r, q); }) : s.recipes;
      if (q && !recipes.length) return '';
      shown += recipes.length;
      return '<details class="acc-item cb-sec" id="cb-' + esc(s.id) + '"' + (q ? ' open' : '') + '><summary><span class="cb-sec-name"><b>' + esc(s.title) + '</b><span>' + esc(plural(recipes.length, 'recipe')) + (q ? ' found' : '') + '</span></span>' + icon('chevR', 'ico-sm acc-chev') + '</summary>' +
        '<div class="cb-sec-body">' + (s.intro && !q ? '<p class="cb-intro">' + esc(s.intro) + '</p>' : '') +
          recipes.map(function (r) { return recipeHtml(r, q); }).join('') + '</div></details>';
    }).join('');
    var none = '<div class="lb-empty"><p>No recipe has “' + esc(S.cookbookQuery.trim()) + '” in it. Try another word.</p></div>';
    return '<section class="card acc cb-list" id="cbList" aria-live="polite">' + (q && !shown ? none : sections) + '</section>';
  }

  /** A search word anywhere in the title, a tag, an ingredient, a step or a note. */
  function recipeMatches(r, q) {
    var texts = [r.title].concat(r.tags || []);
    (r.blocks || []).forEach(function (b) { (b.lines || []).forEach(function (l) { texts.push(l.text); }); });
    return texts.some(function (t) { return String(t).toLowerCase().indexOf(q) >= 0; });
  }

  /** A recipe's lines, as the PDF has them: bullets as a list, numbered steps as a numbered list, the rest as paragraphs. */
  function cookbookLines(lines) {
    var html = '', i = 0;
    while (i < lines.length) {
      var t = lines[i].t;
      if (t === 'li' || t === 'step') {
        var items = '', num = 0;
        while (i < lines.length && lines[i].t === t) {
          num = Number(lines[i].n) || num + 1; // the PDF's own step numbers; count on if one is missing
          items += '<li' + (t === 'step' ? ' value="' + num + '"' : '') + '>' + esc(lines[i].text) + '</li>';
          i++;
        }
        html += t === 'li' ? '<ul class="cb-ul">' + items + '</ul>' : '<ol class="cb-ol">' + items + '</ol>';
      } else {
        html += '<p>' + esc(lines[i].text) + '</p>';
        i++;
      }
    }
    return html;
  }

  function recipeHtml(r, q) {
    var credit = '';
    var body = (r.blocks || []).map(function (b) {
      if (/^credits?$/i.test(String(b.heading).trim())) { credit = b.lines.map(function (l) { return l.text; }).join(', '); return ''; }
      return '<div class="cb-block">' + (b.heading ? '<h4>' + esc(b.heading) + '</h4>' : '') + cookbookLines(b.lines || []) + '</div>';
    }).join('');
    var tags = (r.tags || []).length ? '<span class="cb-tags">' + r.tags.map(function (t) { return '<span class="cb-tag-chip">' + esc(t) + '</span>'; }).join('') + '</span>' : '';
    // Kevin, 11/12: a picture of each dish (an example photo with its licence credit; see content/cookbook-photos.json).
    var ph = r.photo;
    var lead = ph && ph.thumb ? '<img class="cb-thumb" src="' + esc(ph.thumb) + '" alt="" width="56" height="56" loading="lazy" decoding="async">' : '<span class="cb-num">' + esc(r.n) + '</span>';
    var hero = ph && ph.src ? '<figure class="cb-photo"><img src="' + esc(ph.src) + '" alt="' + esc(ph.alt || r.title) + '" width="960" height="640" loading="lazy" decoding="async"><figcaption>' + photoCredit(ph) + '</figcaption></figure>' : '';
    return '<details class="cb-recipe" id="r-' + esc(r.id) + '"><summary>' + lead + '<span class="cb-rt"><b>' + esc(r.title) + '</b>' + tags + '</span>' + icon('chevR', 'ico-sm acc-chev') + '</summary>' +
      '<div class="cb-body">' + hero + body + (credit ? '<p class="cb-credit">Recipe from ' + esc(credit) + '</p>' : '') + '</div></details>';
  }

  /** The credit a Creative Commons photo needs: its title, who took it, where it's from, its licence, and that it was cropped (CC0 and public domain say so too). */
  function photoCredit(ph) {
    var link = function (url, text) { return url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(text) + '</a>' : esc(text); };
    var lic = ph.license === 'cc0' ? 'CC0' : ph.license === 'pdm' ? 'public domain' : 'CC ' + String(ph.license || '').toUpperCase() + (ph.licenseVersion ? ' ' + ph.licenseVersion : '');
    var title = String(ph.title || '').replace(/\s+/g, ' ').trim();
    var lead = title ? 'Example photo: ' + link(ph.landing, '“' + title + '”') : link(ph.landing, 'Example photo');
    return lead + (ph.creator ? ' by ' + link(ph.creatorUrl, ph.creator) : '') + ' · ' + link(ph.licenseUrl, lic) + ', cropped';
  }

  /* ============================================================ videos */

  function viewVideos() {
    var p = S.me.program, weeks = {};
    S.me.days.forEach(function (d) { (weeks[d.week] = weeks[d.week] || []).push(d); });
    var watchedCount = S.me.days.filter(function (d) { return d.released && answersFor(d.date).video === 1; }).length;
    var released = S.me.days.filter(function (d) { return d.released; }).length;
    var html = '<h1 class="page-title">Videos</h1><p class="page-sub">' + (p.phase === 'before' ? 'A new video unlocks every day starting ' + esc(fmtLong(p.start)) + '.' : 'Watched ' + watchedCount + ' of ' + released + ' so far. Missed one? Watch it here any time.') + '</p>';
    Object.keys(weeks).sort(function (a, b) { return a - b; }).forEach(function (w) {
      var list = weeks[w];
      var theme = list[0].theme;
      html += '<section class="card" style="margin-top:16px"><div class="card-head"><h3>Week ' + w + (theme ? ' · ' + esc(theme) : '') + '</h3><span class="subtle" style="font-size:13px">' + esc(fmt(list[0].date, { month: 'short', day: 'numeric' })) + ' – ' + esc(fmt(list[list.length - 1].date, { month: 'short', day: 'numeric' })) + '</span></div><div style="padding-top:8px">' +
        list.map(function (d) {
          if (!d.released) {
            return '<div class="vrow locked"><span class="thumb"><svg class="lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + I.lock + '</svg></span><span><span class="t">' + esc(d.title || 'Day ' + d.n) + '</span><span class="m" style="display:block">Day ' + d.n + ' · unlocks ' + esc(fmt(d.date)) + '</span></span><span></span></div>';
          }
          var v = (d.videos || [])[0];
          var thumb = v && v.youtube ? ' style="background-image:url(https://i.ytimg.com/vi/' + esc(v.youtube) + '/mqdefault.jpg)"' : '';
          var watched = answersFor(d.date).video === 1;
          return '<a class="vrow" href="#/day/' + d.date + '"><span class="thumb"' + thumb + '>' + (v && v.youtube ? '' : kx()) + '</span><span><span class="t">' + esc(d.title || 'Day ' + d.n) + '</span><span class="m" style="display:block">Day ' + d.n + ' · ' + esc(fmt(d.date)) + (d.category ? ' · ' + esc(d.category) : '') + (v && v.standIn ? onTour() ? ' · sample from 2026' : ' · 2026 stand-in' : '') + '</span></span><span class="watched' + (watched ? '' : ' not') + '" aria-label="' + (watched ? 'Watched' : 'Not watched yet') + '">' + icon(watched ? 'check' : 'play', 'ico-sm') + '</span></a>';
        }).join('') + '</div></section>';
    });
    return html;
  }

  /* ============================================================ profile & edits */

  /**
   * The gym is set for good from Day 1 of the real challenge (start_date), as on the server: after
   * that a move changes the gym and team standings, so it's Kevin's call. The server's clock decides,
   * read in the person's own gym's time zone (review, 11/23/2026): at 12:30 AM in Oklahoma it's Day 1
   * there, and its days can be logged, while it's still the day before in Denver. So does this
   * phone's own date, the one the server took for today (program.today), which their days are
   * logged by: a phone east of the gym has Day 1 first (review, 11/24/2026).
   */
  function gymLocked() {
    var start = S.config.startDate || '2027-01-11';
    var tz = gymInfo(S.me && S.me.person ? S.me.person.gym : GYM_DEFAULT).tz || 'America/Denver';
    var phoneDay = S.me && S.me.program ? S.me.program.today : '';
    return zoneToday(tz, S.me && S.me.serverTime ? S.me.serverTime : 0) >= start || (!!phoneDay && phoneDay >= start);
  }

  function viewProfile() {
    var p = S.me.person, s = p.setup, g = gymInfo(p.gym);
    var dp = draftFromPerson(), preview = checklistPreview(dp).slice(1), short = { nutrition: 'Nutrition', finishers: 'Finishers', mobility: 'Mobility' };
    var checklist = preview.map(function (x) { return short[x[0]] || (x[0] === 'skill' ? x[2] : x[1]); });
    // (Their days get a row of their own, which opens the short days page: review 12/11/2026.)
    var days = preview.filter(function (x) { return x[0] === 'finishers' || x[0] === 'skill' || x[0] === 'mobility'; }).map(function (x) { return x[1]; }).join(' · ');
    var kinds = andList([dp.track.finishers && 'finisher', dp.track.skill && 'skill work', dp.track.mobility && 'mobility'].filter(Boolean)); // ("Finisher and mobility days")
    var daysLabel = kinds.charAt(0).toUpperCase() + kinds.slice(1) + ' days';
    var plan = s.track && s.track.nutrition ? (s.plan === 'other' ? 'Other: ' + s.planOther : (planInfo(s.plan) || {}).label) : 'Not tracking nutrition';
    var row = function (ic, label, value, href) {
      return '<a class="list-row" href="' + href + '"><span class="ci-icon">' + icon(ic) + '</span><span class="grow"><span class="meta">' + esc(label) + '</span><span class="title" style="display:block">' + value + '</span></span>' + icon('chevR') + '</a>';
    };
    // The gym (11/23/2026): changeable until Day 1, then only by Kevin.
    var gymRow = gymLocked()
      ? '<div class="list-row" id="gymRow"><span class="ci-icon">' + swatchHtml(g.id) + '</span><span class="grow"><span class="meta">Gym</span><span class="title" style="display:block">' + esc(g.name) + '</span><span class="meta" style="display:block">Ask Kevin to change it.</span></span></div>'
      : '<a class="list-row" id="gymRow" href="#/edit/gym"><span class="ci-icon">' + swatchHtml(g.id) + '</span><span class="grow"><span class="meta">Gym</span><span class="title" style="display:block">' + esc(g.name) + '</span><span class="meta" style="display:block">' + esc(g.city) + ' · you can change it until Day 1</span></span>' + icon('chevR') + '</a>';
    // Kevin's daily email (3 AM): on unless they turned it off, here or from the email's own link.
    // While it saves, the switch says it's busy but stays focusable (a disabled button would drop
    // keyboard focus); toggleDailyEmail ignores taps until the save is back.
    var daily = p.dailyEmail !== false;
    var dailyCard = '<section class="card" style="margin-top:16px"><div class="list-row"><span class="ci-icon">' + icon('mail') + '</span><span class="grow"><span class="title">Daily email</span><span class="meta" style="display:block">Each morning: that day’s details and a link to log yesterday, plus a heads-up if a day is overdue.</span></span>' +
      '<button class="switch" role="switch" aria-checked="' + daily + '" aria-label="Daily email" data-act="daily-email"' + (S.dailyBusy ? ' aria-disabled="true"' : '') + '><span class="switch-word" aria-hidden="true">' + (daily ? 'On' : 'Off') + '</span><span class="switch-track"></span></button></div></section>';
    // (12/5/2026 review) Settled some other way than TRUE (comp, a date: payState 'settled', or n/a)
    // is "All set": nothing to pay, without saying it was paid. The spouse line only while it's a
    // discount (the name stays on the row through a move to a gym without one).
    var spouseLine = p.spouse && (p.spouseApplied === undefined || p.spouseApplied) ? ' Spouse or family discount (with ' + p.spouse + ').' : '';
    var settled = p.paid && p.payState && p.payState !== 'paid';
    var payment = p.type === 'Remote' ? '<section class="card" style="margin-top:16px"><div class="card-head"><h3>Payment</h3><span class="badge ' + (p.paid ? 'badge-good' : 'badge-warn') + '">' + (settled ? 'All set' : p.paid ? 'Received' : 'Pending') + '</span></div><div class="card-body"><p class="muted" style="margin:0;font-size:14px">' +
      esc((settled ? 'Your remote spot is all set: nothing to pay.' : p.paid ? 'Thanks! Your ' + money(owed(p, g)) + ' remote spot is paid.' : payPendingText(p)) + (settled ? '' : spouseLine)) + '</p>' +
      (p.paid ? '' : (function () { var b = payButtons(p, true); return b ? '<div style="margin-top:12px">' + b + '</div>' : ''; })() + cardNoteHtml(p, g)) + '</div></section>'
      // A member who owes their gym (Iron View: $99 on the card on file in Zen Planner, 12/5/2026).
      // The server sends paid null for a Price left on a member at a gym that doesn't charge members
      // (typed by hand: Kevin's priceCheck), so no charge shows for it.
      : p.type === 'Member' && p.price && p.paid !== null && p.paid !== undefined ? '<section class="card" style="margin-top:16px"><div class="card-head"><h3>Payment</h3><span class="badge ' + (p.paid ? 'badge-good' : 'badge-silver') + '">' + (settled ? 'All set' : p.paid ? 'Paid' : 'Not charged yet') + '</span></div><div class="card-body"><p class="muted" style="margin:0;font-size:14px">' +
        esc((settled ? 'Your spot is all set: nothing to pay.' : p.paid ? 'Thanks! Your ' + money(p.price) + ' is paid.' : 'Your ' + money(p.price) + ' goes on the card on file in your ' + (p.payment || billingName(g)) + ' account. Nothing to pay here.') + (settled ? '' : spouseLine)) + '</p></div></section>' : '';
    // Paid in PushPress (1.10.0 design review, 12/8/2026): at a gym with a Pay Link, member or remote,
    // or after a move away from one before the gym marked it paid. A neutral "PushPress" (we can't see
    // PushPress, so not "Pending") until it's marked, then "Paid".
    if ((g.payLink || p.payment === 'PushPress') && (p.type === 'Remote' || p.type === 'Member') && p.paid !== null && p.paid !== undefined && (p.paid || stillOwes(p))) {
      var ppDue = owed(p, g), ppLink = !p.paid && g.payLink ? payLinkFor(g, p.type, ppDue) : '';
      payment = '<section class="card pushpress-pay" style="margin-top:16px"><div class="card-head"><h3>Payment</h3><span class="badge ' + (p.paid ? 'badge-good' : '') + '">' + (settled ? 'All set' : p.paid ? 'Paid' : 'PushPress') + '</span></div><div class="card-body"><p class="muted" style="margin:0;font-size:14px">' +
        esc((settled ? 'Your spot is all set: nothing to pay.' : p.paid ? 'Thanks! Your ' + money(ppDue) + ' is paid.' : payPendingText(p)) + (settled ? '' : spouseLine)) + '</p>' +
        (!p.paid && g.payLink ? payNoteHtml(g) + (ppLink ? '<div style="margin-top:12px">' + pushPressButton(g, ppLink, ppDue, 'btn btn-secondary btn-sm') + '</div>' : '') + '<p class="muted pp-already" style="font-size:13.5px">Already paid in PushPress? You’re all set.</p>' : '') + '</div></section>';
    }
    // (1.8.0) A shirt their gym doesn't have: it says why, and to pick a size.
    var shirtLocked = shirtsOrdered(), shirtOff = shirtNote(p, g), shirtSwap = shirtOff ? '<span class="meta" style="display:block">' + esc(shirtOff) + ' Tap to choose your size.</span>' : '';
    // (12/27/2026) How a remote person gets it: theirs to change until shirts are ordered, like the size.
    var how = deliveryText(p.delivery, p.shipTo, g), howSub = p.delivery === 'abroad' ? '<span class="meta" style="display:block">Email ' + esc(g.contactEmail) + ' and we’ll go over your options.</span>' : '';
    var deliveryRow = p.type !== 'Remote' || typeof p.delivery !== 'string' ? ''
      : shirtLocked ? '<div class="list-row" id="deliveryRow"><span class="ci-icon">' + icon('home') + '</span><span class="grow"><span class="meta">Shirt delivery</span><span class="title" style="display:block;overflow-wrap:anywhere">' + esc(how || 'Not chosen yet') + '</span>' + (howSub || '<span class="meta" style="display:block">Need a change? Email us.</span>') + '</span></div>'
      : row('home', 'Shirt delivery', '<span style="overflow-wrap:anywhere">' + esc(how || 'Choose how you want your shirt') + '</span>' + howSub, '#/edit/delivery?from=profile');
    return '<h1 class="page-title">Profile</h1><p class="page-sub">Your challenge setup. Change anything, any time.</p>' +
      '<section class="card card-pad" style="display:flex;gap:16px;align-items:center"><span class="avatar avatar-lg">' + esc(initials(p)) + '</span><span style="min-width:0"><b style="font-size:19px;display:block">' + esc(p.first + ' ' + p.last) + '</b><span class="muted" style="font-size:14px;overflow-wrap:anywhere">' + esc(p.email) + '</span>' +
        '<span class="chips" style="margin-top:8px"><span class="badge">' + (p.type === 'Remote' ? 'Remote participant' : p.type === 'Test' ? (S.me.program.beta ? 'Beta tester' : 'Test account') : 'Koda member') + '</span>' + (p.team ? '<span class="badge badge-brand">' + esc(teamLabel(p.team)) + '</span>' : '') + (p.coach ? '<span class="badge badge-silver">Coach ' + esc(p.coach) + '</span>' : '') + '</span></span></section>' +
      '<section class="card" style="margin-top:16px"><div class="card-head"><h3>My challenge</h3></div><div style="padding-top:8px">' +
        gymRow +
        row('target', 'Main focus', esc(goalLabel(s.goal)), '#/edit/goal') +
        row('plate', 'Nutrition plan', esc(plan) + (modsText(s) ? '<span class="meta" style="display:block;font-weight:400">' + esc(modsText(s)) + '</span>' : ''), '#/edit/track') +
        row('check', 'Daily checklist', esc(checklist.join(' · ') || 'Video only'), '#/edit/track') +
        (days ? row('calendar', daysLabel, esc(days), '#/edit/days?from=profile') : '') +
        // (A gym with no coaches listed has no ranking to change.)
        (g.coaches.length ? row('users', 'Coach preference', esc((s.coaches || []).join(', ') || 'No preference'), '#/edit/coaches') : '') +
        (shirtLocked
          ? '<div class="list-row"><span class="ci-icon">' + icon('shirt') + '</span><span class="grow"><span class="meta">Shirt · ordered</span><span class="title" style="display:block">' + esc(shirtName(p.shirt) + ' · ' + p.size) + '</span><span class="meta" style="display:block">Need a swap? Email us.</span></span></div>'
          : row('shirt', 'Shirt', esc(shirtName(p.shirt) + ' · ' + p.size) + shirtSwap, '#/edit/shirt')) +
        deliveryRow +
        // The gym's add-ons (1.10.0): what they've asked for, or that there are some to look at.
        (hasAddOnsPage() ? row('plus', 'Add-ons', esc((p.addOns || []).length ? (p.addOns || []).length + ' requested' : 'Optional extras at ' + g.short), '#/addons') : '') +
      '</div></section>' + dailyCard + payment +
      '<section class="card" style="margin-top:16px"><div class="card-head"><h3>Help</h3></div><div style="padding-top:8px">' +
        '<a class="list-row" href="#/faqs"><span class="ci-icon">' + icon('help') + '</span><span class="grow"><span class="title">FAQs</span><span class="meta" style="display:block">Answers to common questions</span></span>' + icon('chevR') + '</a>' +
        '<a class="list-row" href="mailto:' + esc(g.contactEmail) + '"><span class="ci-icon">' + icon('mail') + '</span><span class="grow"><span class="title">Email us</span><span class="meta" style="display:block">' + esc(g.contactEmail) + '</span></span>' + icon('external') + '</a></div></section>' +
      '<section class="card" style="margin-top:16px"><div class="card-head"><h3>Account</h3></div><div style="padding-top:8px">' +
        '<a class="list-row" href="#/edit/password"><span class="ci-icon">' + icon('key') + '</span><span class="grow"><span class="title">Change password</span></span>' + icon('chevR') + '</a>' +
        '<button class="list-row" data-act="signout"><span class="ci-icon">' + icon('logout') + '</span><span class="grow"><span class="title">Sign out</span><span class="meta" style="display:block">On this device</span></span></button>' +
        '<button class="list-row" data-act="signout-all"><span class="ci-icon">' + icon('logout') + '</span><span class="grow"><span class="title">Sign out everywhere</span><span class="meta" style="display:block">Every phone and computer</span></span></button>' +
      '</div></section><p class="center subtle" style="font-size:12px;margin-top:20px">Koda Resolutions 2027 · v' + APP_VERSION + '</p>';
  }

  /**
   * FAQs (its own sidebar item since 11/11; on phones it's under Profile): the questions, then
   * "Ask a question": a box whose text is emailed to the person's coach (or the gym until they
   * have one), who replies to them by email.
   */
  function viewFaqs() {
    var p = S.me.program;
    var tally = fmt(addDays(p.start, 1), { weekday: 'long' });
    // The week locks at midnight where the gym is (Mountain for Iron View; the Oklahoma and Texas gyms
    // are on Central time, where midnight comes first).
    var tz = gymInfo(S.me.person.gym).tz === 'America/Chicago' ? ' (Central time)' : ' (Mountain time)';
    var items = C.faq.map(function (f, i) {
      var a = f.a.replace(/\{openDay\}/g, openDayName()).replace(/\{tallyDay\}/g, tally).replace(/\{timeZone\}/g, tz);
      return '<details class="acc-item faq-item" id="faq-' + i + '"><summary><span>' + esc(f.q) + '</span>' + icon('chevR', 'ico-sm acc-chev') + '</summary><p>' + esc(a) + '</p></details>';
    }).join('');
    return '<a class="btn btn-ghost btn-sm phone-only" href="#/profile" style="margin:-4px 0 10px -8px">' + icon('chevL', 'ico-sm') + 'Profile</a>' +
      '<h1 class="page-title">FAQs</h1><p class="page-sub">Quick answers about the challenge and the app.</p>' +
      '<section class="card acc">' + items + '</section>' + askCard();
  }

  /**
   * The Ask a question box. The text stays in memory while typing, so a background refresh never
   * loses it. It names the coach only when the server knows the coach's address (askToCoach is a
   * yes/no; the address itself never reaches the app).
   */
  function askCard() {
    var person = S.me.person, coach = String(person.coach || '').trim(), toCoach = !!(coach && person.askToCoach), g = gymInfo(person.gym);
    // (A gym that lists no coaches: its owner gets it, and nobody waits for a coach: 1.11.0.)
    var where = toCoach ? 'It goes straight to your coach, ' + coach + ', by email.'
      : coach ? 'It goes to the Koda team by email, and they’ll pass it to ' + coach + '.'
      : !g.coaches.length ? 'It goes straight to ' + g.name + ' by email.'
      : 'It goes straight to the Koda team by email (you’ll get a coach soon).';
    var done = S.askSent;
    var sent = done ? '<div class="callout ' + (done.sent ? 'callout-good' : 'callout-info') + ' ask-sent" role="status">' + icon(done.sent ? 'check' : 'info') + '<span><b style="color:inherit">' +
      esc(done.sent ? (done.coach ? 'Sent to ' + done.coach + '.' : 'Sent to the Koda team.') : 'Saved.') + '</b> ' +
      esc(done.sent ? 'You’ll get the answer by email at ' + person.email + '.' : 'It didn’t email right away, but the Koda team will see it and get back to you by email.') + '</span></div>' : '';
    var left = 2000 - S.askText.length;
    return '<section class="card card-pad ask-card" style="margin-top:16px"><h3 style="margin:0 0 4px">Ask a question</h3>' +
      '<p class="muted" style="margin:0 0 12px;font-size:14px">' + esc(where) + ' They’ll reply to ' + esc(person.email) + '.</p>' + sent +
      '<label class="sr-only" for="askBox">Your question</label>' +
      '<textarea id="askBox" class="input ask-box" data-ask rows="4" maxlength="2000" placeholder="Type your question here…"' + (S.askBusy ? ' disabled' : '') + '>' + esc(S.askText) + '</textarea>' +
      (S.askError ? '<span class="error" role="alert">' + esc(S.askError) + '</span>' : '') +
      '<div class="ask-foot"><span class="ask-count' + (left < 100 ? ' is-low' : '') + '" aria-live="polite">' + (left < 300 ? left + ' characters left' : '') + '</span>' +
        '<button class="btn btn-primary btn-sm" data-act="ask-send"' + (S.askBusy || S.askText.trim().length < 3 ? ' disabled' : '') + '>' + (S.askBusy ? '<span class="spinner"></span>' : icon('mail', 'ico-sm') + 'Send' + (toCoach ? ' to ' + esc(coach) : '')) + '</button></div>' +
    '</section>';
  }

  function sendQuestion() {
    var q = S.askText.trim();
    if (q.length < 3 || S.askBusy) return;
    S.askBusy = true; S.askError = ''; S.askSent = null;
    render();
    var session = S.session;
    api('ask', { question: q }).then(function (r) {
      if (session !== S.session) return;
      S.askBusy = false;
      S.askText = '';
      S.askSent = { coach: r.coach || '', sent: !!r.sent };
      render();
      toast(!r.sent ? 'Saved. The Koda team will get back to you.' : r.coach ? 'Sent to ' + r.coach + '.' : 'Sent to the Koda team.');
    }, function (e) {
      if (session !== S.session) return;
      S.askBusy = false;
      S.askError = e.message;
      render();
    });
  }

  /**
   * The Add-ons page (1.10.0, Kevin 12/8/2026; design review 12/8/2026): what they've asked for
   * first (at any gym: a move keeps it), then what their gym offers them now. A request add-on asks
   * "Send a request?" right on its card, then the server emails the gym, who reach out; a link one
   * opens its own site; an included one only says so. Nothing is charged in the app, and cancelling
   * is by email.
   */
  function viewAddOns() {
    var p = S.me.person, g = gymInfo(p.gym), mine = Array.isArray(p.addOns) ? p.addOns : [], offers = addOnsFor(g, p.type);
    var day = function (k) { return /^\d{4}-\d{2}-\d{2}$/.test(String(k || '')) ? fmt(k, { month: 'short', day: 'numeric' }) : ''; };
    var asked = function (key) { return mine.filter(function (a) { return a.key === key && gymIdOf(a.gym) === g.id; })[0] || null; };
    var yours = mine.length ? '<h2 class="addon-sec">Your requests</h2><section class="card addon-mine"><ul class="addon-reqs">' + mine.map(function (a) {
      var rg = gymInfo(a.gym), when = day(a.at), elsewhere = gymIdOf(a.gym) && gymIdOf(a.gym) !== g.id;
      return '<li class="list-row"><span class="ci-icon">' + icon('check') + '</span><span class="grow"><span class="title">' + esc(a.name) + (a.price ? ' · ' + esc(a.price) : '') + (elsewhere ? ' · ' + esc(rg.short) : '') + '</span>' +
        '<span class="meta" style="display:block">' + (when ? 'Requested ' + esc(when) + ' · ' : '') + 'You’ll hear back by email. To cancel, email <a href="mailto:' + esc(rg.contactEmail) + '">' + esc(rg.contactEmail) + '</a>.</span></span></li>';
    }).join('') + '</ul></section>' : '';
    var card = function (a) {
      var had = a.kind === 'request' ? asked(a.key) : null, foot;
      if (isIncluded(a)) {
        foot = '';
      } else if (a.kind === 'link') {
        foot = addOnLink(a);
      } else if (had) {
        foot = '<p class="addon-done" tabindex="-1" data-done="' + esc(a.key) + '">' + icon('check', 'ico-sm') + 'Requested' + (day(had.at) ? ' ' + esc(day(had.at)) : '') + '</p>';
      } else if (S.addonAsk === a.key) {
        // (Busy: the buttons say so but keep focus, and their taps wait for the answer.)
        var busy = S.addonBusy ? ' aria-disabled="true"' : '';
        foot = '<div class="addon-confirm" role="group" aria-label="Send a request for ' + esc(a.name) + '"><p>Send a request for <b>' + esc(a.name) + '</b>? ' + (a.price ? esc(a.price) + '. ' : '') + 'You’ll hear back by email at ' + esc(p.email) + '. Nothing is charged in the app.</p>' +
          '<div class="addon-confirm-btns"><button class="btn btn-primary btn-sm" data-act="addon-send" data-key="' + esc(a.key) + '"' + busy + '>' + (S.addonBusy ? 'Sending…' : 'Send request') + '</button>' +
          '<button class="btn btn-secondary btn-sm" data-act="addon-cancel" data-key="' + esc(a.key) + '"' + busy + '>Cancel</button></div></div>';
      } else {
        foot = '<button class="btn btn-secondary btn-sm" data-act="addon-ask" data-key="' + esc(a.key) + '">' + esc(a.button) + '<span class="sr-only">: ' + esc(a.name) + '</span></button>';
      }
      return '<div class="card addon' + (had ? ' is-done' : '') + '">' + addOnHead(a, 'h3') + addOnDetails(a) + (foot ? '<div class="addon-foot">' + foot + '</div>' : '') + '</div>';
    };
    var offered = offers.length ? '<h2 class="addon-sec">Extras at ' + esc(g.short) + '</h2><div class="addon-list">' + offers.map(card).join('') + '</div>'
      : '<section class="card card-pad addon-none" style="margin-top:16px"><p class="muted" style="margin:0">No add-ons at ' + esc(g.short) + ' right now.</p></section>';
    return '<a class="btn btn-ghost btn-sm phone-only" href="#/profile" style="margin:-4px 0 10px -8px">' + icon('chevL', 'ico-sm') + 'Profile</a>' +
      '<h1 class="page-title" id="addonsTitle" tabindex="-1">Add-ons</h1><p class="page-sub">Optional extras at ' + esc(g.name) + '.</p>' + yours + offered;
  }

  /** Sends a request for an add-on from its card (requestAddOn), then shows it as requested. */
  function sendAddOn(key) {
    if (S.addonBusy || !key) return;
    S.addonBusy = true;
    render();
    focusOn('[data-act="addon-send"][data-key="' + key + '"]');
    var session = S.session;
    api('requestAddOn', { addOn: key }).then(function (r) {
      if (session !== S.session) return;
      S.addonBusy = false;
      S.addonAsk = '';
      if (Array.isArray(r.addOns) && S.me && S.me.person) { S.me.person.addOns = r.addOns; if (r.at) S.addOnsAt = r.at; cacheMe(); }
      render();
      focusOn('[data-done="' + key + '"]');
      toast(r.test || r.status === 'test' ? 'Test account: nobody was emailed.' : r.status === 'sent' ? 'Request sent' : 'Saved — we’ll pass it on shortly');
    }, function (e) {
      if (session !== S.session) return;
      S.addonBusy = false;
      // Not offered any more (taken off, or their gym or type changed): the page again from fresh data,
      // with focus on its title, which keeps it through that repaint too (paint), since the card it
      // was on goes away (review, 12/8/2026).
      if (e.code === 'addons') { S.addonAsk = ''; render(); focusOn('#addonsTitle'); toast('That add-on isn’t offered any more.', true); loadMe(true); return; }
      render();
      focusOn('[data-act="addon-send"][data-key="' + key + '"]');
      toast(e.message, true);
    });
  }

  function draftFromPerson() {
    var p = S.me.person, s = p.setup || {};
    var d = newDraft();
    d.goal = s.goal || '';
    d.track = {};
    C.tracking.forEach(function (x) { d.track[x.id] = !!(s.track && s.track[x.id]); });
    d.plan = s.plan || '';
    d.planOther = s.plan === 'modified' ? '' : s.planOther || '';
    d.planMods = s.plan === 'modified' ? s.planOther || '' : '';
    if (s.macros) d.macros = { protein: s.macros.protein || '', carbs: s.macros.carbs || '', fat: s.macros.fat || '', calories: s.macros.calories || '', wantHelp: !!s.macros.wantHelp };
    d.sleepHours = Math.max(7, s.sleepHours || 7);
    d.proteinG = s.proteinG || '';
    d.hydrationOz = s.hydrationOz || '';
    d.hydrationMode = s.hydrationOz ? 'custom' : 'weight';
    d.finisherDays = s.finisherDays.slice();
    d.skill = s.skill || '';
    d.skillDays = s.skillDays.slice();
    d.mobilityAreas = s.mobilityAreas.slice();
    d.mobilityDays = s.mobilityDays.slice();
    d.other = ownBoxes(s.own);
    d.coaches = (s.coaches || []).slice();
    d.shirt = p.shirt;
    d.size = p.size;
    d.delivery = p.delivery || '';
    if (d.delivery === 'ship') Object.assign(d, shipBoxes(p.shipTo));
    d.gym = gymIdOf(p.gym) || GYM_DEFAULT;
    return d;
  }

  /**
   * A save from an edit page, and where its reply finds them (review 12/11/2026). Back pressed while it
   * saves: they stay where they went, and an edit page opened meanwhile waits for the save (viewEdit), so
   * its draft has what was saved: nothing there can undo it, and nothing tapped there is lost.
   * Returns the save's own handlers: landed() is true when they're still on the page (so the reply moves
   * them on), failed(e) shows the error there, or as a message wherever they are now. Both do nothing
   * once they've signed out.
   */
  function editSave() {
    var mine = S.edit, here = location.hash, session = S.session;
    S.busy = true; S.saving = mine;
    render();
    var still = function () { return S.edit === mine && location.hash === here; };
    var done = function () {
      // (Dropped once they've signed out, or a walkthrough moved to another day: neither leaves a page
      // waiting for it, review 12/11/2026.)
      var ours = S.saving === mine;
      if (ours) { S.busy = false; S.saving = null; }
      if (session !== S.session) { if (ours) render(); return false; }
      if (S.edit !== mine && S.edit) {
        S.edit.d = null; // (the page that waited: viewEdit makes its draft now,
        S.lastRouteKey = ''; // and it opens as a new page, its first field focused)
      }
      return true;
    };
    return {
      landed: function () {
        if (!done()) return null;
        var here2 = still();
        if (S.edit === mine) S.edit = null;
        return here2;
      },
      failed: function (e, noScroll) {
        if (!done()) return;
        if (still()) { S.formError = e.message; render(); if (!noScroll) window.scrollTo(0, 0); return; }
        if (S.edit === mine) S.edit = null;
        toast('That change didn’t save: ' + e.message, true);
        render();
      },
    };
  }

  /** An edit page's draft: what's saved, with the choice tapped on Today's shirt card on a delivery that has none. */
  function editDraft() {
    var d = draftFromPerson();
    if (S.edit.section === 'delivery' && !d.delivery && /^(ship|abroad)$/.test(S.edit.pick)) d.delivery = S.edit.pick;
    return d;
  }

  /** The page an edit link draws: the days link with no finishers, skill work or mobility, like any other, shows the habits page ('track'). */
  function editShows(section, d) {
    if (section === 'days') return d.track.finishers || d.track.skill || d.track.mobility ? 'days' : 'track';
    return /^(gym|goal|coaches|shirt|delivery|password)$/.test(section) ? section : 'track';
  }

  /** Where an edit page goes after Save or Cancel: the days and shirt delivery pages go back to Today's card, or to the Profile they were opened from. */
  function editBack() { return S.edit && /^(days|delivery)$/.test(S.edit.section) && S.edit.from !== 'profile' ? '#/today' : '#/profile'; }

  function viewEdit(section) {
    if (!S.edit || S.edit.section !== section) { S.edit = { section: section, from: route().params.from || '', pick: route().params.pick || '' }; S.edit.d = editDraft(); S.errors = {}; S.formError = ''; S.pickOver = ''; }
    // (Opened while another page's change, or "Keep these", is still saving: it waits for that, see editSave.)
    if ((S.saving && S.edit !== S.saving) || S.keepBusy) {
      S.edit.d = null;
      return flowFrame({ steps: [], step: '', body: '<h1>One moment</h1><div class="edit-wait" role="status"><span class="spinner"></span><span>Saving your last change…</span></div>', foot: '<button class="btn btn-secondary" data-act="cancel-edit">Cancel</button>', backAct: 'cancel-edit' });
    }
    if (!S.edit.d) {
      S.edit.d = editDraft(); S.edit.base = '';
      if (S.edit.fresh) {
        // (Made again for fresh data, it's the same page: its "the most" line and errors stay, while
        // they're still so: another phone may have changed what they're about, review 12/11/2026.)
        var shown = editShows(section, S.edit.d);
        var still = shown === 'password' ? S.errors : validateStep(shown, S.edit.d, true);
        Object.keys(S.errors).forEach(function (k) { if (!still[k]) delete S.errors[k]; });
        if (S.pickOver && !pickFull(S.edit.d, S.pickOver)) S.pickOver = '';
      } else { S.errors = {}; S.pickOver = ''; }
      S.edit.fresh = false;
    }
    var d = S.edit.d, body;
    var during = S.me.program.phase === 'during' ? '<p class="muted" style="font-size:13.5px;margin-top:16px">Changes apply to today and every day after. Days you already finished keep their own list.</p>' : '';
    if (section === 'gym' && gymLocked()) {
      // From Day 1 the gym is Kevin's call (the server refuses a change too).
      body = '<h1>Your gym</h1><p class="lead">' + esc(gymInfo(S.me.person.gym).name) + '. Your gym can’t change once the challenge has started. Ask Kevin.</p>';
      return flowFrame({ steps: [], step: '', body: body, foot: '<button class="btn btn-secondary" data-act="cancel-edit">Back</button>', backAct: 'cancel-edit' });
    }
    if (section === 'gym') body = stepGym(d, true);
    else if (section === 'goal') body = stepGoal(d, 'Your main focus', 'Your coaching tips' + (d.track.finishers ? ' and finisher workouts' : '') + ' follow it.');
    else if (section === 'coaches') body = stepCoaches(d, true);
    else if (section === 'shirt') {
      var shirtGym = gymInfo(d.gym), off = shirtNote(S.me.person, shirtGym);
      body = '<h1>Your shirt</h1><p class="lead">' + (off ? esc(off) + (!shirtGym.teeOnly ? ' Choose another size or style.' : isTank(S.me.person.shirt) ? ' Choose your T-Shirt size.' : ' Choose another size.')
        : shirtGym.teeOnly ? 'Change your size.' : 'Change your style or size.') + '</p>' + shirtFields(d);
    }
    else if (section === 'delivery') {
      body = '<h1>How do you want your shirt?</h1><p class="lead">' + (S.me.person.type !== 'Remote' ? 'Your shirt will be at ' + esc(gymInfo(d.gym).name) + '.' : 'You can change this until shirts are ordered.') + '</p>' + (S.me.person.type === 'Remote' ? deliveryFields(d, true) : '');
    }
    else if (section === 'password') {
      body = '<h1>Change password</h1><p class="lead">You’ll stay signed in here. Other devices will need the new password.</p>' +
        '<label class="field"><span class="label">Current password</span><input class="input" type="password" data-field="pwCurrent" autocomplete="current-password" data-autofocus></label>' +
        '<label class="field"><span class="label">New password</span><span class="input-wrap"><input class="input" type="password" data-field="pwNew" autocomplete="new-password"><button class="icon-btn reveal" type="button" data-act="reveal" aria-label="Show password">' + icon('eye') + '</button></span><span class="hint">At least 6 characters.</span></label>';
    } else if (section === 'days' && (d.track.finishers || d.track.skill || d.track.mobility)) {
      // "Choose my days" on Today's card (1.9.0): just these, not the whole checklist (skill work too, 1.10.0).
      var fin = d.track.finishers, kinds = [fin && 'finishers', d.track.skill && 'skill work', d.track.mobility && 'mobility'].filter(Boolean);
      body = '<h1>Pick your days</h1><p class="lead">' + (S.edit.from !== 'profile' ? 'You can change them any time on your Profile.'
        : 'Your ' + andList(kinds) + (kinds.length > 1 || fin ? ' show' : ' shows') + ' on your checklist on the days you pick.') + '</p>' +
        (d.track.finishers ? finisherCard(d) : '') + (d.track.skill ? skillCard(d) : '') + (d.track.mobility ? mobilityCard(d) : '') + healthHtml(d) + during;
    } else {
      section = 'track';
      body = stepTrack(d, true) + (needsDetails(d) ? '<div style="height:18px"></div>' + stepDetails(d, true) : '') + during;
    }
    // (The draft as first drawn: still the same when fresh data comes, it's made again from that, see applyMe.)
    if (!S.edit.base) S.edit.base = JSON.stringify(d);
    var foot = '<button class="btn btn-secondary" data-act="cancel-edit">Cancel</button><button class="btn btn-primary" data-act="save-edit" data-section="' + section + '"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '<span class="spinner"></span>' : 'Save') + '</button>';
    return flowFrame({ steps: [], step: '', body: body, foot: foot, backAct: 'cancel-edit' });
  }

  function saveEdit(section) {
    var d = S.edit.d;
    S.formError = '';
    if (section === 'gym') {
      var gid = gymIdOf(d.gym), was = S.me.person;
      if (!gid) { S.errors = { gym: 'Pick your gym.' }; render(); return; }
      if (gid === gymIdOf(was.gym)) { S.edit = null; go('#/profile'); return; }
      // (1.8.0) A tank, and the new gym does T-Shirts only: the size goes with the move.
      var swap = needsTee(d);
      if (swap && !d.size) {
        S.errors = validateStep('gym', d, true);
        render();
        var sizeErr = app.querySelector('.gym-shirt');
        if (sizeErr && sizeErr.scrollIntoView) sizeErr.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      var hadPicks = (was.setup.coaches || []).length > 0, oldTeam = String(was.team || '').trim(), oldCoach = String(was.coach || '').trim();
      var gymSave = editSave();
      // Only the gym goes. The server keeps everything else, and clears what was the old gym's: coach
      // picks it doesn't list, and the team and coach Kevin gave them there (11/23/2026 review).
      api('setup', swap ? { gym: gid, shirt: 'tee', size: d.size } : { gym: gid }).then(function (r) {
        var stillGym = gymSave.landed();
        if (stillGym === null) return; // (signed out meanwhile)
        applyMe(r.me); // (which drops what the page held from the old gym: forgetGymViews)
        var g = gymInfo(gid), old = gymInfo(was.gym), picks = hadPicks && !(r.me.person.setup.coaches || []).length;
        var c = r.cleared || { team: oldTeam && !r.me.person.team ? oldTeam : '', coach: oldCoach && !r.me.person.coach ? oldCoach : '' };
        // "a team at OKC", not "a OKC team" (review, 11/24/2026: OKC and Iron View need "an").
        // (No new coach is promised at a gym that lists none: 12/27/2026.)
        var gone = c.team && c.coach ? 'Your team and coach were ' + old.short + '’s, so they’re cleared: you’ll get ' + (hasCoaches(g) ? g.short + '’s' : 'a team at ' + g.short) + ' before Day 1.'
          : c.team ? 'Your team was ' + old.short + '’s, so it’s cleared: you’ll get a team at ' + g.short + ' before Day 1.'
          : c.coach ? 'Your coach was ' + old.short + '’s, so that’s cleared' + (hasCoaches(g) ? ': you’ll get a coach at ' + g.short + ' before Day 1.' : '.') : '';
        // Into a gym that's one team (1.10.0, Kevin 12/8/2026): they're on it at once, so nobody
        // waits for a team there (their team now is the gym's, not one typed for them).
        var oneTeam = g.oneTeam && lettersOf(String(r.me.person.team || '').replace(/^team\s+/i, '')) === lettersOf(g.short);
        if (oneTeam) {
          var coachToo = g.coaches.length ? 'you’ll get a coach at ' + g.short + ' before Day 1.' : '';
          gone = (c.team && c.coach ? 'Your team and coach were ' + old.short + '’s, so they’re cleared' + (coachToo ? ': ' + coachToo : '.')
            : c.team ? 'Your team was ' + old.short + '’s, so it’s cleared.'
            : c.coach ? 'Your coach was ' + old.short + '’s, so that’s cleared' + (coachToo ? ': ' + coachToo : '.') : '') + (c.team || c.coach ? ' ' : '') + 'You’re on ' + teamLabel(g.short) + ' now.';
        }
        var msg = 'Saved. Your gym is ' + g.name + '.' + (swap ? ' Your shirt is a T-Shirt, ' + d.size + '.' : '') + (gone ? ' ' + gone : '') +
          (!picks ? '' : g.coaches.length ? ' Your coach picks were from your old gym, so pick again from ' + g.short + '’s coaches.' : ' Your coach picks were from your old gym, so they’re cleared.');
        toast(msg, false, gone || swap ? 6000 : 0);
        if (stillGym) go('#/profile');
      }, function (e) { gymSave.failed(e); });
      return;
    }
    if (section === 'password') {
      syncTyped();
      var cur = S.edit.pwCurrent || '', next = S.edit.pwNew || '';
      if (!cur) { S.formError = 'Enter your current password. Forgot it? Sign out and use Forgot password.'; render(); return; }
      if (next.length < 6) { S.formError = 'Your new password needs at least 6 characters.'; render(); return; }
      var pwSave = editSave();
      api('password', { current: cur, password: next }).then(function (r) {
        var stillPw = pwSave.landed();
        if (stillPw === null) return; // (signed out meanwhile: the new token isn't kept)
        S.token = r.token; store.set('res27.token', r.token); cacheMe();
        toast('Password changed.'); if (stillPw) go('#/profile'); else render();
      }, function (e) { pwSave.failed(e, true); });
      return;
    }
    S.errors = validateStep(section === 'track' ? 'track' : section, d, true);
    if (section === 'goal' && !d.goal) S.errors.goal = 'Pick one.';
    if (Object.keys(S.errors).length) {
      render();
      // The problem can be far down the page (e.g. a new protein goal): bring it into view.
      var first = app.querySelector('.track.is-missing, .is-invalid, .error');
      if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    // A shirt saves on its own (1.9.0), and so does how a remote person gets it (12/27/2026): a size has nothing to do with the habits, so this phone's copy
    // of them doesn't go along (it could be older than what they saved on another one). The days go
    // with the pages that show them, and with the rest once they're their own pick (setupFromDraft).
    var picks = section === 'track' || section === 'days';
    var body = section === 'shirt' ? { shirt: d.shirt, size: d.size } : section === 'delivery' ? deliveryBody(d) : { setup: setupFromDraft(d, !picks && (S.me.person.setup.pickDays || S.me.person.setup.pickSkillDays)) };
    var back = editBack(), save = editSave();
    api('setup', body).then(function (r) {
      var still = save.landed();
      if (still === null) return;
      applyMe(r.me);
      toast('Saved.'); if (still) go(back);
    }, function (e) { save.failed(e); });
  }

  /**
   * The Profile's Daily email switch: flips at once, saves on its own (the server takes it any time),
   * and flips back if it can't. Each repaint replaces the switch, so keyboard and screen-reader focus
   * goes back onto it (review, 11/23/2026), unless the person has moved on to something else.
   */
  function toggleDailyEmail() {
    if (!S.me || S.dailyBusy) return;
    var person = S.me.person, was = person.dailyEmail !== false, session = S.session;
    S.dailyBusy = true;
    person.dailyEmail = !was;
    keepSwitchFocus(render);
    api('setup', { dailyEmail: !was }).then(function (r) {
      if (session !== S.session) return;
      S.dailyBusy = false;
      keepSwitchFocus(function () { applyMe(r.me); });
      toast(was ? 'Daily emails off. You can turn them back on here.' : dailyOnText(r.me.program));
    }, function (e) {
      if (session !== S.session) return;
      S.dailyBusy = false;
      if (S.me) person.dailyEmail = was;
      keepSwitchFocus(render);
      toast(e.message, true);
    });
  }
  /** Repaints, then puts focus back on the Daily email switch if it had it (or nothing had it: a repaint drops it). */
  function keepSwitchFocus(repaint) {
    var a = document.activeElement;
    var had = !a || a === document.body || (a.dataset && a.dataset.act === 'daily-email');
    repaint();
    var sw = had && document.querySelector('[data-act="daily-email"]');
    if (sw) sw.focus({ preventScroll: true });
  }
  /** "Daily emails on", and when the next one comes: they go out from Day 1 to the Monday after the last day. */
  function dailyOnText(p) {
    if (p && p.phase === 'before') return 'Daily emails on. They start on Day 1, ' + fmtLong(p.start) + '.';
    if (p && p.phase === 'after') return 'Daily emails on.';
    return 'Daily emails on. The next one comes tomorrow morning.';
  }

  /**
   * "Stop these daily emails" (the link in each daily email: #/email-off?u=<id>&s=<signature>). A page
   * with a button rather than a link that acts, so an email scanner opening links can't turn them
   * off. Works signed out; the server checks the signature and answers the same for any bad link.
   */
  function emailOffState(r) {
    var key = (r.params.u || '') + '|' + (r.params.s || '');
    if (!S.emailOff || S.emailOff.key !== key) S.emailOff = { key: key, busy: false, done: false, error: '' };
    return S.emailOff;
  }
  function viewEmailOff(r) {
    var st = emailOffState(r), u = r.params.u || '', s = r.params.s || '';
    var gym = S.me && S.me.person ? S.me.person.gym : chosenGym();
    var body;
    // Someone else's link opened on a phone signed in as another person (a shared iPad): their own
    // Profile would still show the emails on, so it isn't offered.
    var other = !!(S.token && S.me && S.me.person && S.me.person.id !== u);
    if (st.done) {
      // The heading takes focus once it's there (sendEmailOff), so a screen reader says it worked.
      body = other
        ? '<h1 tabindex="-1">Done.</h1><p class="lead">Those daily emails are off.</p><p class="auth-alt"><a href="#/today">Back to the app</a></p>'
        : '<h1 tabindex="-1">Done.</h1><p class="lead">You can turn them back on in your Profile.</p>' +
          '<a class="btn btn-primary btn-block" href="' + (S.token ? '#/profile' : '#/signin') + '">' + (S.token ? 'Open my Profile' : 'Sign in') + '</a>';
    } else if (!u || !s) {
      body = '<h1>That link didn’t work</h1><p class="lead">You can turn the daily emails off in your Profile instead.</p>' +
        '<a class="btn btn-primary btn-block" href="' + (S.token ? '#/profile' : '#/signin') + '">' + (S.token ? 'Open my Profile' : 'Sign in') + '</a>';
    } else {
      // (While it's sent, the button says it's busy but keeps keyboard focus; a second tap does nothing.)
      body = '<h1>Stop the daily emails?</h1><p class="lead">You won’t get the morning email with the day’s details anymore. Your challenge and this app stay just as they are.</p>' +
        (st.error ? '<div class="form-error" role="alert">' + esc(st.error) + '</div>' : '') +
        '<button class="btn btn-primary btn-block" data-act="email-off"' + (st.busy ? ' aria-disabled="true"' : '') + '>' + (st.busy ? '<span class="spinner"></span><span class="sr-only">Stopping the daily emails</span>' : 'Stop the daily emails') + '</button>' +
        '<p class="auth-alt"><a href="' + (S.token ? '#/today' : '#/') + '">Keep getting them</a></p>';
    }
    return '<div class="auth"><div class="card auth-card" id="emailOff">' + brandHtml(S.token ? '#/today' : '#/', gym) + body + '</div></div>' + toastHtml();
  }
  /**
   * The "Stop the daily emails" button. Every repaint replaces the card, so focus is put back where a
   * keyboard or screen-reader user is: on the button while it's sent (and after an error, which is
   * read out as an alert), then on the "Done." heading, and the toast says it worked (review, 11/23/2026).
   */
  function sendEmailOff() {
    var r = route(), st = emailOffState(r);
    if (st.busy || st.done) return;
    st.busy = true; st.error = '';
    render();
    focusIn('#emailOff [data-act="email-off"]');
    api('emailOff', { token: '', u: r.params.u || '', s: r.params.s || '' }).then(function (res) {
      st.busy = false; st.done = true; st.first = res.first || '';
      // Signed in as that person on this phone: the Profile's switch shows it at once.
      if (S.me && S.me.person && S.me.person.id === r.params.u) { S.me.person.dailyEmail = false; if (res.at) S.emailOffAt = res.at; cacheMe(); }
      if (route().name !== 'email-off') return;
      render();
      focusIn('#emailOff h1');
      toast('Done. The daily emails are off.');
    }, function (e) {
      st.busy = false; st.error = e.message;
      if (route().name !== 'email-off') return;
      render();
      focusIn('#emailOff [data-act="email-off"]');
    });
  }
  function focusIn(sel) { var el = document.querySelector(sel); if (el) el.focus({ preventScroll: true }); }

  /* ============================================================ toast & sheet */

  var toastTimer = null;
  function toastHtml() { return ''; }
  function toastWrap() {
    var wrap = document.getElementById('toastWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'toast-wrap';
      wrap.id = 'toastWrap';
      wrap.setAttribute('role', 'status');
      wrap.setAttribute('aria-live', 'polite');
      document.body.appendChild(wrap);
    }
    return wrap;
  }
  /** A short message at the bottom (a polite live region, so screen readers read it). ms: how long a longer one stays. */
  function toast(msg, isError, ms) {
    var wrap = toastWrap();
    wrap.innerHTML = '<div class="toast' + (isError ? ' is-error' : '') + '">' + icon(isError ? 'info' : 'check', 'ico-sm') + '<span>' + esc(msg) + '</span></div>';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { wrap.innerHTML = ''; }, ms || (isError ? 5200 : 2800));
  }
  /** Puts keyboard focus back on an element after a repaint replaced it (no scrolling). */
  function focusOn(sel) { var n = document.querySelector(sel); if (n) n.focus({ preventScroll: true }); }
  /**
   * opts (a plan's preview, 12/27/2026): cls, a class for the sheet; title, the id of its heading; back,
   * what gets the keyboard focus again once it's closed. With them the focus goes into the sheet and Tab
   * stays in it (keydown).
   */
  function openSheet(html, opts) {
    closeSheet(true);
    var el = document.createElement('div');
    el.className = 'sheet-backdrop';
    el.id = 'sheet';
    el.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
    el.addEventListener('click', function (e) { if (e.target === el && !settling()) closeSheet(); });
    document.body.appendChild(el);
    if (opts) {
      var box = el.firstChild;
      box.classList.add(opts.cls);
      box.setAttribute('aria-labelledby', opts.title);
      box.tabIndex = -1;
      el.dataset.back = opts.back;
      box.focus({ preventScroll: true });
      // The phone's Back only closes it (popstate): it gets a place of its own in the history, at the same address.
      try { history.pushState({ sheet: 1 }, '', location.href); el.dataset.pushed = '1'; } catch (e) {}
    }
    // The welcome's "Let's go" comes up right where "Create my account" was (on a computer, the dimmed
    // page around it is there): a tap still on its way to that one doesn't close this unread (12/27/2026).
    settle();
  }
  /** moved: the phone's Back (or a new address) took it away, so its place in the history is behind them already. */
  function closeSheet(keepState, moved) {
    if (S.tourBusy && !keepState) return; // a day is loading: tourGo closes the list
    var el = document.getElementById('sheet');
    if (el) el.remove();
    if (el && el.dataset.pushed && !moved) history.back();
    if (!keepState) S.sheet = null;
    // (Its buttons sat right over the sign-up's Continue: a second tap on one doesn't go on a page.)
    if (el && el.dataset.back) { settle(); focusOn(el.dataset.back); }
  }

  /* ============================================================ events */

  function setDraftField(d, field, value) {
    if (field.indexOf('macros.') === 0) { d.macros[field.slice(7)] = value; return; }
    if (field.indexOf('other.') === 0) {
      // A habit of their own (the boxes only show while those are on).
      d.other[Number(field.slice(6))] = value;
      S.pickOver = '';
      ownTouched(d);
      ownTyped(d);
      return;
    }
    d[field] = value;
    // (A skill idea lights up as its words are typed, 1.10.0: each one has a plan of its own.)
    if (field === 'skill') Array.prototype.forEach.call(app.querySelectorAll('[data-act="idea"][data-target="skill"]'), function (el) { markIdea(el, value); });
  }

  document.addEventListener('input', function (e) {
    var el = e.target;
    if (el.dataset && el.dataset.ask !== undefined) {
      // Ask a question: keep the text, and update just the counter and the Send button (no repaint while typing).
      S.askText = el.value.slice(0, 2000);
      if (S.askError) { S.askError = ''; var err = el.parentNode.querySelector('.error'); if (err) err.remove(); }
      var card = el.closest('.ask-card');
      var btn = card && card.querySelector('[data-act="ask-send"]');
      if (btn && !S.askBusy) btn.disabled = S.askText.trim().length < 3;
      var count = card && card.querySelector('.ask-count');
      var left = 2000 - S.askText.length;
      if (count) { count.textContent = left < 300 ? left + ' characters left' : ''; count.classList.toggle('is-low', left < 100); }
      return;
    }
    if (el.dataset && el.dataset.cbsearch !== undefined) {
      // Cookbook search: repaint just the list, so the box keeps focus and the keyboard stays up.
      S.cookbookQuery = el.value;
      var list = document.getElementById('cbList');
      if (list && S.cookbook) list.outerHTML = cookbookListHtml();
      return;
    }
    if (el.dataset && el.dataset.search !== undefined) {
      S.nutritionQuery = el.value;
      var box = document.getElementById('searchResults');
      if (box) box.innerHTML = searchResults(el.dataset.search, el.value);
      return;
    }
    var field = el.dataset && el.dataset.field;
    if (!field) return;
    var value = el.type === 'checkbox' ? el.checked : el.value;
    if (route().name === 'edit' && S.edit) {
      if (field === 'pwCurrent' || field === 'pwNew') { S.edit[field] = value; return; }
      setDraftField(S.edit.d, field, value);
    } else if (field === 'password') {
      S.password = value;
    } else {
      setDraftField(S.draft, field, value);
      saveDraft();
    }
    if (field === 'email') { S.emailTaken = false; showEmailFix(); }
    if ((field === 'bodyweight' || field === 'hydrationOz') && S.errors.hydrationOz) {
      delete S.errors.hydrationOz;
      var hErr = el.closest('.field') && el.closest('.field').querySelector('.error');
      if (hErr) hErr.remove();
      el.classList.remove('is-invalid');
    }
    var errKey = field.indexOf('other.') === 0 ? 'other' : field;
    if (S.errors[errKey]) { delete S.errors[errKey]; el.classList.remove('is-invalid'); var err = el.closest('.field') && el.closest('.field').querySelector('.error'); if (err) err.remove(); }
    if (field === 'bodyweight') {
      var hint = document.getElementById('hydroCalc');
      var n = Number(value);
      if (hint) hint.innerHTML = n > 50 ? 'Your goal: <b style="color:var(--text)">' + Math.round(n / 2) + ' oz</b> a day. We only keep the goal, not your weight.' : 'We only keep the goal, not your weight.';
    }
  });

  document.addEventListener('change', function (e) {
    var el = e.target;
    // (The State list: a phone filling the address in may only say it changed.)
    if (el.tagName === 'SELECT' && el.dataset.field) {
      var sd = route().name === 'edit' && S.edit ? S.edit.d : S.draft;
      if (sd[el.dataset.field] !== el.value) { setDraftField(sd, el.dataset.field, el.value); if (sd === S.draft) saveDraft(); }
      return;
    }
    if (el.type !== 'checkbox' || !el.dataset || !el.dataset.field) return;
    if (route().name === 'edit' && S.edit) setDraftField(S.edit.d, el.dataset.field, el.checked);
    else { setDraftField(S.draft, el.dataset.field, el.checked); saveDraft(); }
    if (S.errors[el.dataset.field]) { delete S.errors[el.dataset.field]; var err = el.closest('label') && el.closest('label').nextElementSibling; if (err && err.classList.contains('error')) err.remove(); }
  });

  document.addEventListener('focusout', function (e) {
    var el = e.target;
    if (!el.dataset || el.dataset.field !== 'email' || route().name !== 'join') return;
    var email = el.value.trim();
    // The looser check: someone already signed up with an address from before the stricter rule
    // is still told to sign in instead.
    if (!emailLike(email)) return;
    api('emailStatus', { token: '', email: email }).then(function (r) {
      // Only the first time it's found taken (review, 11/24/2026): each render replaces the focused
      // field, whose focusout asked again, round and round while the cursor stayed in it. And
      // "Sign in instead" says it all, so an "Enter a valid email." shown meanwhile (Continue was
      // tapped before this answer came back) goes; the field stays marked.
      // (Not for a sign-up of their own whose answer never came: Try again signs them in.)
      if (r.exists && !S.emailTaken && !lostSignUp(S.draft) && S.draft.email.trim() === email) {
        S.emailTaken = true;
        if (S.errors.email) S.errors.email = ' ';
        render();
      }
    }).catch(function () {});
  });

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.dataset || !form.dataset.form) return;
    e.preventDefault();
    if (form.dataset.form === 'signin') submitSignIn(form);
    if (form.dataset.form === 'forgot') submitForgot(form);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.getElementById('sheet')) closeSheet();
    var modal = e.key === 'Tab' && document.querySelector('.plan-sheet');
    if (modal) {
      // Tab goes round inside the preview, never to the page behind it.
      var stops = modal.querySelectorAll('[tabindex="0"], a[href], button'), at = document.activeElement;
      var first = stops[0], last = stops[stops.length - 1], inside = modal.contains(at) && at !== modal;
      if (!inside || at === (e.shiftKey ? first : last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    }
    if (e.key === 'Enter' && route().name === 'join' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
      var next = app.querySelector('[data-act="next"]');
      // (A key held down is one Enter, not one for every step that goes by under it.)
      if (next) { e.preventDefault(); if (!e.repeat) next.click(); }
    }
  });

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.dataset.act;
    var editing = route().name === 'edit' && S.edit;
    var d = editing ? S.edit.d : S.draft;
    var rerender = function () { if (!editing) saveDraft(); render(); };
    switch (act) {
      case 'join-beta': store.set('res27.beta', true); render(); window.scrollTo(0, 0); break;
      case 'config-retry': S.configLoaded = false; render(); loadConfig(); break;
      case 'board-view':
        S.boardView = el.dataset.view === 'week' ? 'week' : 'overall';
        render();
        // The repaint replaced the toggle: keep keyboard and screen-reader focus on the chosen button.
        var pressed = document.querySelector('[data-act="board-view"][data-view="' + S.boardView + '"]');
        if (pressed) pressed.focus({ preventScroll: true });
        break;
      case 'board-retry': S.boardError = ''; render(); loadBoard(true); break;
      case 'ask-send': sendQuestion(); break;
      case 'cookbook-retry': S.cookbookError = ''; loadCookbook(true); render(); break;
      case 'choose-type':
        S.draft.memberType = el.dataset.type;
        // What the screen showed, even if the beta ended since it was painted.
        S.draft.sawBeta = !!betaInfo() || !!document.querySelector('#app .l-beta-tag');
        if (el.dataset.type === 'member') S.draft.payment = '';
        // The gym step comes first, picked already from the link's gym (else the one this phone
        // remembers); the plain link with neither leaves it for them to pick.
        S.draft.gym = linkGym() || gymIdOf(S.draft.gym) || rememberedGym() || '';
        fitDraftToGym(S.draft);
        S.resumeStep = '';
        S.errors = {}; S.formError = ''; saveDraft();
        go('#/join/gym');
        break;
      case 'pick-gym':
        var gid = gymIdOf(el.dataset.id);
        if (!gid) break;
        d.gym = gid;
        delete S.errors.gym;
        S.formError = '';
        if (!editing) {
          // The sign-up's colors switch to the gym picked; this phone (and a ?gym= link) remember it.
          store.set('res27.gym', gid);
          setLinkGym(gid);
          fitDraftToGym(d);
        }
        rerender();
        var pickedTile = document.querySelector('[data-act="pick-gym"][data-id="' + gid + '"]');
        if (pickedTile) pickedTile.focus({ preventScroll: true });
        break;
      case 'daily-email': toggleDailyEmail(); break;
      case 'board-scope':
        S.boardScope = el.dataset.scope === 'all' ? 'all' : 'gym';
        render();
        var scopeBtn = document.querySelector('[data-act="board-scope"][data-scope="' + S.boardScope + '"]');
        if (scopeBtn) scopeBtn.focus({ preventScroll: true });
        break;
      case 'email-off': sendEmailOff(); break;
      case 'addon-toggle':
        // A sign-up's add-on (1.10.0): picked or not, and the button keeps focus through the repaint.
        // Not past ADDON_PICKS (the button keeps focus, and the toast says why).
        var ak = el.dataset.key, picks = S.draft.addOns || (S.draft.addOns = []), ai = picks.indexOf(ak);
        if (ai < 0 && pickedAddOns(S.draft).length >= ADDON_PICKS) { toast('You can ask for up to ' + ADDON_PICKS + ' add-ons when you sign up. Add more later from Profile › Add-ons.', true); break; }
        if (ai >= 0) picks.splice(ai, 1); else picks.push(ak);
        saveDraft(); render();
        focusOn('[data-act="addon-toggle"][data-key="' + ak + '"]');
        break;
      case 'addon-ask':
        // The Add-ons page: "Send a request?" opens on the card, with focus on its Send button.
        if (S.addonBusy) break;
        S.addonAsk = el.dataset.key; render();
        focusOn('[data-act="addon-send"][data-key="' + S.addonAsk + '"]');
        // Its Send button has the focus now: Enter pressed twice, or held, sent the request before the
        // question was read (12/27/2026). Send and Cancel wait a moment, like Continue (see settle).
        settle();
        break;
      case 'addon-cancel':
        if (S.addonBusy || settling()) break;
        var asking = S.addonAsk; S.addonAsk = ''; render();
        focusOn('[data-act="addon-ask"][data-key="' + asking + '"]');
        break;
      case 'addon-send': if (!settling()) sendAddOn(el.dataset.key); break;
      case 'paid-link':
        // "I’ve paid" (1.10.0): the PushPress reminder on Today goes away on this phone for this person
        // (we can't see PushPress; the Profile keeps the button until the gym marks it paid). Focus
        // goes to the card that takes its place, not to the top of the page (review, 12/8/2026).
        var paidMarks = store.get('res27.paidLink', {}) || {};
        if (S.me && S.me.person) { paidMarks[S.me.person.id] = localToday(); store.set('res27.paidLink', paidMarks); }
        render();
        focusOn('#previewHead');
        toast('Thanks! The PushPress button stays on your Profile.');
        break;
      case 'pay': d.payment = el.dataset.method; delete S.errors.payment; rerender(); break;
      case 'spouse':
        // The spouse discount (12/5/2026): on shows the spouse's name box (focused while it's empty).
        d.spouse = el.dataset.on === '1';
        if (!d.spouse) delete S.errors.spouseName;
        rerender();
        var spouseName = document.querySelector('[data-field="spouseName"]');
        var spouseBtn = document.querySelector('[data-act="spouse"][data-on="' + (d.spouse ? '1' : '0') + '"]');
        if (d.spouse && spouseName && !spouseName.value) spouseName.focus();
        else if (spouseBtn) spouseBtn.focus({ preventScroll: true });
        break;
      case 'shirt':
        d.shirt = el.dataset.shirt; // (a size it isn't made in is cleared: fitShirt)
        delete S.errors.shirt;
        rerender();
        focusOn('[data-act="shirt"][data-shirt="' + d.shirt + '"]');
        showSizes();
        break;
      case 'size':
        d.size = el.dataset.size;
        delete S.errors.size;
        rerender();
        focusOn('[data-act="size"][data-size="' + d.size + '"]');
        break;
      case 'delivery':
        d.delivery = el.dataset.val;
        ['delivery', 'street', 'apt', 'city', 'state', 'zip'].forEach(function (k) { delete S.errors[k]; });
        rerender();
        focusOn('[data-act="delivery"][data-val="' + d.delivery + '"]');
        showAboveBar('.delivery', '.delivery');
        break;
      case 'shirt-pickup': cardSave('shirt', { delivery: 'pickup' }, '[data-act="shirt-pickup"]', 'Saved. You can change it on your Profile until shirts are ordered.'); break;
      case 'goal':
        d.goal = el.dataset.goal;
        delete S.errors.goal;
        // Sign-up: the habits follow the goal, except the ones they've answered (12/7/2026). After
        // joining, a new goal leaves their checklist as it is.
        if (!editing) applyGoalPresets(d);
        rerender(); break;
      case 'track':
        d.track[el.dataset.id] = el.dataset.val === '1';
        // Their own answer: it stays put if they pick another goal.
        (d.touched || (d.touched = {}))[el.dataset.id] = true;
        // Other turned on with nothing typed: their goal's suggestion, if it has one.
        if (el.dataset.id === 'other' && d.track.other && !ownList(d.other).length) d.other = [presetOtherText(d.goal)];
        if (S.errors.track && trackAnswered(d)) delete S.errors.track;
        if (el.dataset.id === 'other' && d.track.other !== true) delete S.errors.other;
        rerender(); break;
      case 'plan': d.plan = el.dataset.plan; delete S.errors.plan; rerender(); break;
      case 'plan-preview':
        openSheet(planPreview(el.dataset.id, gymInfo(d.gym)), { cls: 'plan-sheet', title: 'planSheetTitle', back: '[data-act="plan-preview"][data-id="' + el.dataset.id + '"]' });
        break;
      case 'plan-choose':
        if (settling()) break;
        d.plan = el.dataset.id; delete S.errors.plan;
        closeSheet(); rerender(); focusOn('[data-act="plan"][data-plan="' + d.plan + '"]');
        break;
      case 'sleep': d.sleepHours = Number(el.dataset.val); rerender(); break;
      case 'pick':
        // A day for finishers, skill work or mobility, or an area (1.9.0). The button keeps focus through the repaint.
        pickTap(d, el.dataset.target, el.dataset.target === 'mobilityAreas' ? el.dataset.val : Number(el.dataset.val));
        rerender();
        focusOn('[data-act="pick"][data-target="' + el.dataset.target + '"][data-val="' + el.dataset.val + '"]');
        break;
      case 'own-add':
        // Another habit of their own (1.9.0): the next box, or one that's there and still empty.
        S.pickOver = '';
        var emptyBox = d.other.map(function (x) { return ownList([x]).length; }).indexOf(0);
        if (emptyBox < 0) { d.other.push(''); emptyBox = d.other.length - 1; rerender(); }
        var ownBox = document.getElementById('own' + emptyBox);
        if (ownBox) ownBox.focus();
        break;
      case 'own-remove':
        S.pickOver = '';
        d.other.splice(Number(el.dataset.i), 1);
        if (!d.other.length) d.other = [''];
        ownTouched(d);
        delete S.errors.other;
        rerender();
        focusOn('[data-act="own-add"]');
        break;
      case 'hydro-mode':
        d.hydrationMode = el.dataset.val;
        if (d.hydrationMode === 'custom' && !d.hydrationOz && d.bodyweight > 50) d.hydrationOz = Math.round(d.bodyweight / 2);
        rerender(); break;
      case 'idea':
        if (el.dataset.target === 'other') {
          S.pickOver = '';
          ownIdea(d, el.dataset.val);
          delete S.errors.other;
        } else { d[el.dataset.target] = el.dataset.val; delete S.errors[el.dataset.target]; }
        rerender();
        focusOn('[data-act="idea"][data-target="' + el.dataset.target + '"][data-val="' + el.dataset.val.replace(/["\\]/g, '\\$&') + '"]');
        break;
      case 'coach':
        var name = el.dataset.name, i = d.coaches.indexOf(name);
        if (i >= 0) d.coaches.splice(i, 1); else d.coaches.push(name);
        rerender(); break;
      case 'coach-none': d.coaches = []; rerender(); break;
      case 'next':
        // A second tap, click or Enter in the moment after a step appears, or while the sign-up is being
        // sent, does nothing (12/27/2026: see settle). The moment starts with the tap that moves on, so
        // one that lands before the next step is drawn is covered as well.
        if (S.busy || settling()) break;
        var cameFrom = location.hash;
        joinNext(el.dataset.step);
        if (location.hash !== cameFrom) settle();
        break;
      case 'jump': S.errors = {}; S.returnToReview = true; S.habitsAt = habitsKey(S.draft); go('#/join/' + el.dataset.step); break;
      case 'back':
        S.errors = {}; S.formError = '';
        var r = route();
        if (r.name === 'join') {
          var steps = joinSteps(S.draft), at2 = steps.indexOf(r.args[0] || steps[0]);
          go(at2 > 0 ? '#/join/' + steps[at2 - 1] : '#/');
        } else history.back();
        break;
      case 'reveal':
        var input = el.parentNode.querySelector('input');
        if (input) { var show = input.type === 'password'; input.type = show ? 'text' : 'password'; el.innerHTML = icon(show ? 'eyeOff' : 'eye'); el.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); }
        if (input && S.edit && input.dataset.field) S.edit['show_' + input.dataset.field] = show; // (kept through a repaint: see paint)
        break;
      case 'copy':
        var text = el.dataset.text;
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied ' + text); }, function () { toast(text); });
        break;
      case 'answer':
        var date = el.dataset.date, key = el.dataset.key, val = Number(el.dataset.val);
        var cur = answersFor(date)[key];
        setAnswer(date, key, cur === val ? null : val);
        break;
      case 'meal':
        // A checkbox: on plan (1), or unchecked = no answer (null clears it), so ticking and
        // unticking leaves the day exactly as it was (not logged, not a 0).
        var md = el.dataset.date, mk = el.dataset.key, mv = answersFor(md)[mk];
        setAnswer(md, mk, mv === 1 ? null : 1);
        break;
      case 'play': playVideo(el.dataset.date); break;
      case 'ext-video': setTimeout(function () { markWatched(el.dataset.date); }, 1500); break;
      case 'variant':
        S.variant[el.dataset.date] = Number(el.dataset.i);
        destroyPlayer();
        S.renderedDay = null;
        render();
        break;
      case 'keep-days': keepDays(); break;
      case 'wo-open':
        // A finisher, skill work or mobility opens right in its row, and stays open (or closed) for this visit (1.9.0).
        var woKey = el.dataset.date + '|' + el.dataset.key;
        S.woOpen[woKey] = !S.woOpen[woKey];
        updateChecklistOnly(el.dataset.date);
        if (el.dataset.val === 'end') {
          var woBtn = document.querySelector('[data-act="wo-open"][data-key="' + el.dataset.key + '"]');
          if (woBtn) { woBtn.focus({ preventScroll: true }); woBtn.scrollIntoView({ block: 'center' }); }
        }
        break;
      case 'wo-place':
        S.place = el.dataset.val === 'home' ? 'home' : 'gym';
        store.set('res27.place', S.place);
        repaintChecklist();
        break;
      case 'wo-load': loadPrograms(true); repaintChecklist(); break;
      case 'retry-save': Object.keys(S.pending).forEach(function (dt) { flushSave(dt); }); break;
      case 'ready':
        var ready = store.get('res27.ready', {}) || {};
        ready[el.dataset.i] = !ready[el.dataset.i];
        store.set('res27.ready', ready);
        render();
        break;
      case 'no-install': store.set('res27.noinstall', true); var card = el.closest('.install'); if (card) card.remove(); break;
      case 'install':
        if (S.installEvent) { S.installEvent.prompt(); S.installEvent = null; }
        break;
      case 'email-fix':
        // (Focus goes to the box, so leaving it asks whether this address is signed up already.)
        d.email = emailFix(d.email) || d.email;
        S.emailTaken = false; delete S.errors.email;
        rerender(); focusOn('[data-field="email"]');
        break;
      case 'close-sheet': if (!settling()) closeSheet(); break;
      case 'tour': openSheet(tourSheet()); break;
      case 'tour-day': tourGo(Number(el.dataset.day), el); break;
      case 'save-edit': saveEdit(el.dataset.section); break;
      case 'cancel-edit':
        var back = editBack(); // (the days page is opened from Today's card, or from the Profile)
        S.edit = null; S.errors = {}; S.formError = '';
        go(back);
        break;
      case 'signout':
        if (hasPending() && !window.confirm('Some answers haven’t saved yet. Sign out anyway and lose them?')) break;
        signOutLocal(); toast('Signed out.'); go('#/');
        break;
      case 'signout-all':
        if (!window.confirm('Sign out on every phone and computer?')) break;
        api('signoutAll').then(function () { signOutLocal(); toast('Signed out everywhere.'); go('#/'); }, function (err) { toast(err.message, true); });
        break;
      case 'reset-again': S.resetStage = 'email'; S.formError = ''; render(); break;
      case 'reload': S.loadError = ''; render(); loadMe(); break;
    }
  });

  function addressChanged() {
    if (route().name !== 'join') S.formError = '';
    if (route().name !== 'edit') S.edit = null;
    S.pickOver = '';
    if (route().name !== 'addons' && !S.addonBusy) S.addonAsk = '';
    if (route().name !== 'forgot') S.resetStage = S.resetStage === 'code' && route().name === 'forgot' ? 'code' : 'email';
    render();
  }
  window.addEventListener('hashchange', addressChanged);
  // Back from the gym step of a gym's link, after another gym was picked there: its ?gym= changed too
  // (setLinkGym), so the browser fires no hashchange, and Back did nothing the first time (12/15/2026).
  window.addEventListener('popstate', function () {
    if (document.querySelector('.plan-sheet')) closeSheet(false, true); // (Back with a plan's preview open: it closes, the page stays)
    setTimeout(function () { if (!S.token && location.hash !== S.lastPaintHash) addressChanged(); }, 0);
  });

  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); S.installEvent = e; });

  /** A signed-out page still showing a beta that has ended (by Mountain time) is painted again. */
  function repaintEndedBeta() {
    var waiting = store.get('res27.beta', false) && !S.configLoaded;
    if (!waiting && !betaInfo() && document.querySelector('#app .l-beta-tag, #app .l-beta, #app .beta-pay')) render();
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    if (!S.token) { repaintEndedBeta(); return; }
    var old = Date.now() - S.lastLoad > 10 * 60 * 1000;
    if (stale()) render(); // yesterday's screen locks until today's data arrives
    if (old || stale()) loadMe(true);
    flushAllPending();
  });
  window.addEventListener('online', function () {
    S.boardTriedAt = 0; S.cookbookError = '';
    if (S.programsError) { loadPrograms(true); repaintChecklist(); }
    flushAllPending();
  });
  // A tab left open past midnight: lock yesterday's screen and fetch today.
  setInterval(function () {
    if (S.token && S.me && document.visibilityState === 'visible' && stale()) { render(); loadMe(true); }
    if (!S.token) repaintEndedBeta();
  }, 60000);

  /* ============================================================ start */

  toastWrap();
  render();
  if (S.token) loadMe();
  else loadConfig();
})();

