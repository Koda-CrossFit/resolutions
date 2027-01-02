/**
 * KODA RESOLUTIONS 2027 — backend for the member app at koda-crossfit.github.io/resolutions
 *
 * Lives in the hyrox Apps Script project next to Sim1025.js, Trial1025.js, MendWomens.js and
 * Friendsday.js. Code.js routes to it:
 *   doPost: data.type === "res27"          → res27Post(data)
 *   doGet:  action starting with "res27"   → res27Get(action, e)
 * Every name here starts with res27 / RES27_ so nothing collides with the other files.
 *
 * PERMISSIONS (1.8.0, 11/23/2026): the daily email uses UrlFetchApp (the email provider) and
 * ScriptApp (its hourly trigger), which are new to the hyrox project. Before deploying this version,
 * Kevin pushes it, opens the script editor, runs res27AuthorizeEmail once and clicks Allow (README
 * "1.8.0 deploy order"). Deployed before that, the web app answers "Authorization required" for
 * every Koda page it serves.
 *
 * Six gyms (11/23/2026): one app, one backend, one sheet for all six Koda gyms. A person's gym
 * (Participants Gym column) picks their colors, coaches, payment details, videos, leaderboards and
 * daily email. Each gym's details are on the Gyms tab.
 *
 * Member price and spouse discount (1.9.0, 12/5/2026): Kevin chose "Zen Planner, like 2026" for
 * how members pay the $99. A gym's Member Price, Member Billing and Spouse Discount (Gyms tab) make
 * its member sign-up show the price and say it goes on the card on file in that system; nothing is
 * paid in the app. The sign-up then writes Payment (e.g. Zen Planner), Price and Spouse on
 * Participants and leaves Paid blank until Kevin charges it and marks it. Spouses (member or
 * remote) can take the gym's discount by naming their spouse: $49.50 at Iron View. A gym with no
 * Member Price takes nothing from members, as before. The Paid cell is read one way everywhere
 * (res27PaidState_): blank or a plain no (FALSE, an unticked box) is still owed; TRUE, yes or paid
 * is paid; n/a on a row with no Price is the app's own "nothing owed" (on a member's row: a remote
 * spot always costs something, so a Remote row with it still owes the gym's remote price); anything
 * else Kevin types (comp, a date) is settled, his call. A gym move or a set-type re-prices a row that's still owed
 * or owes nothing; a paid or settled row is left as it is. The summary's priceCheck lists rows
 * whose cells don't match their gym and type (a Gym or Type typed by hand), so nobody is charged
 * the wrong amount.
 *
 * Pay links, one-team gyms and add-ons (1.10.0, Kevin 12/8/2026): a gym with a Pay Link (its own
 * PushPress checkout, Gyms tab) takes the $99 there, from members and remote people alike, and
 * nothing else (Payment "PushPress"; Kevin charges nobody there in Zen Planner, and the summary's
 * payLinkUnpaid lists who hasn't been marked paid). A gym with One Team on is one team: everyone
 * there without a typed Team is on "Team <gym>" in the app and the standings (the Team cell is
 * never written). Add-ons are each gym's optional extras (sauna, nutrition coaching...), loaded onto
 * the Add-ons tab from content/private/addons-2027.json with node dev/live.js addons-load: people
 * ask for one at sign-up or from Profile, the request goes on the Add-on Requests tab and is
 * emailed to whoever runs it there (Notify Email, which never leaves the server).
 *
 * A card link for spouses too (1.11.0, Kevin 12/9/2026: "add this zen planner link to non members as
 * their credit card payment"): Iron View's checkout is a Zen Planner event with both its prices on
 * the page ($99, and $49.50 for a spouse). Card URL is still only for the full remote price; the new
 * Spouse Card URL is the link for the spouse price. The same link in both cells means the page has
 * both, so people are told which one to choose. The discount is for a spouse or anyone in the family,
 * as the event says (Kevin, 12/9/2026); the columns keep their Spouse names.
 *
 * Gym owners (1.11.0, Kevin 12/9/2026: "any add ons or automations go to the gym owner of each gym"):
 * a gym's Contact Email is its owner's. The app shows it under "Questions?", replies to the app's
 * emails go there, and so do questions with no coach's email to go to. It now hears about every
 * add-on request at the gym: its own to handle, and a copy of the ones a Notify Email handles. An
 * add-on whose Price says Included (InBody scans at Native and Norman) is only shown, with no button.
 *
 * Junk sign-ups (1.12.0, Kevin 12/10/2026: "Yes, add it", to blocking web links in the name boxes and
 * limiting the welcome emails per hour): the sign-up emails whatever address is typed in it, with the
 * name that was typed. So a name with a web link, an @ or a phone number in it is refused
 * (res27NameHasLink_), and past RES27_WELCOME_PER_HOUR in an hour people still get signed up but
 * their welcome emails are held until somebody sends them (node dev/live.js welcome-resend). Kevin
 * gets an email when that starts.
 *
 * Finishers, mobility and their own habits (1.14.0, Kevin 12/10/2026: "They should be able to pick how
 * many days per week they'd like to do and what days they will get put on. same with mobility work",
 * and "let's make it so people can pick multiple of their own additional habits"): finishers (1 to 3
 * days) and mobility (1 or 2 areas, 2 or 3 days) are on the checklist only on the days picked for
 * them, and count there like any other habit. The workouts are in the app (assets/programs.js), so
 * the Finishers tab isn't read any more; the server says which one a day gets (res27PickOf_). Up to
 * three habits of their own, each with a number that's its own for good (res27NumberOwn_). A change
 * to the list counts from the day it's made: the setup before it is kept for that week's blank days
 * (setup.was). The weekly finisher goal and its Sunday penalty are only for days saved before this
 * (kind 1). Someone who signed up before it, or on a page opened before it, gets days and areas from
 * what they chose, marked as our guess so the app asks them to pick (res27FillPicks_).
 *
 * Skill work days (1.15.0, Kevin 12/14/2026: "let's build the skill work and give people a choice between
 * 1-2 days of skills and pick which day they want it to be on"): skill work is on the checklist only on
 * the 1 or 2 days picked for it, like finishers, and opens a 10-minute session in the app for the skill
 * they named (the pick carries their words; assets/programs.js matches them to a plan). Someone who
 * signed up before it gets RES27_SKILL_DAYS, marked as our guess. That guess has its own flag
 * (pickSkillDays), so a page from before 1.15.0, which can't send skill days, never keeps asking.
 *
 * Phone numbers (1.18.0, Kevin 12/22/2026: "I'd like to have phone number in the registration for anyone
 * signing up going forward"): sign-up asks for one and it goes in the Participants Phone column, next to
 * Email. It's only there: not in the app afterward, the emails or the Log. Everyone from before
 * has a blank cell.
 *
 * Remote people's shirts (Kevin 12/27/2026: "ask remote people their address at sign up and give them an
 * option between pick up at the gym or shipping. As long as it's a US address we won't charge them
 * extra", and from outside the US "tell them to contact us for options"): Shirt Delivery (Pick up, Ship or
 * Outside US) and Shipping Address, next to Size on Participants. Only for Type Remote; a Remote row with
 * no answer gets a card on Today. The address is on the sheet, in that person's own app and in their own
 * welcome email: never in the summary, the Log or an email to anyone else.
 *
 * Spouse and late pay links (1.20.0, Kevin 1/2/2027: Norman's owner made PushPress pages for the spouse
 * price and for late sign-ups): a PushPress page charges one fixed amount, and a gym may make a new one
 * for late sign-ups. So a gym with a Pay Link can have three more on the Gyms tab: Spouse Pay Link (the
 * spouse price), and Late Pay Link and Late Spouse Pay Link, used from Late Pay From on, the gym's own
 * date. The app and the welcome email give each person the link for what they owe that day
 * (res27PayLinkFor_). When there isn't one, they're told the gym will send it, as before. Cells that
 * don't work together are in the summary and gym-set's warning (res27PayLinkIssues_).
 *
 * Data lives in its own spreadsheet, "Koda Resolutions 2027" (id in the script property
 * RES27_SHEET_ID), made by the adminSetup request. Columns are found by header name.
 *
 * What Kevin edits in the sheet: Settings (dates, prices, the daily email), Gyms (each gym's
 * address, coaches, payment info), Days (titles and video links), and on Participants: Paid, Coach,
 * Team, Status, Type, Gym, Daily Email, Notes (and Price/Spouse, if a deal changes; a Gym or Type
 * typed by hand isn't re-priced, so the summary's priceCheck lists it).
 * Participants can be sorted and filtered freely: each person's checklist setup and check-in
 * history live on the hidden "App Data" tab, keyed by ID, and every write re-checks that the
 * row it is about to change still belongs to that ID.
 *
 * Passwords are never stored: Accounts keeps a salted PBKDF2-HMAC-SHA256 hash. Sign-in returns a
 * signed token the phone keeps, so people stay signed in. Changing a password (or "sign out
 * everywhere") bumps Token Version, which ends every older token.
 */

var RES27_VERSION = '1.20.0 (2027-01-02)';
var RES27_TZ = 'America/Denver';
var RES27_SHEET_PROP = 'RES27_SHEET_ID';
var RES27_SECRET_PROP = 'RES27_SECRET';
var RES27_ADMIN_PROP = 'RES27_ADMIN_KEY';
var RES27_HASH_ROUNDS = 300;
var RES27_TOKEN_MAX_DAYS = 400;
var RES27_MAX_FAILED_LOGINS = 8;
var RES27_LOCK_MINUTES = 15;
var RES27_RESET_MINUTES = 20;
var RES27_RESET_MAX_TRIES = 6;
var RES27_RESET_BAD_BUDGET = 12; // wrong codes per account per 6 hours, across all codes
var RES27_RESET_STARTS_PER_HOUR = 30; // reset emails per hour, whole app
// Answers from sign-in and the password reset, per hour, whole app (review, 11/24/2026): every one
// but a sign-in or a new password says whether the email has an account (res27LookupAllowed_).
var RES27_LOOKUPS_PER_HOUR = 120;
// The sign-up's "already signed up?" hint, per hour, whole app: its own allowance, so a rush of
// sign-ups can't use up sign-in's and the reset's.
var RES27_EMAIL_HINTS_PER_HOUR = 120;
// A failed sign-in or reset code takes at least this long, writes included (second review,
// 11/24/2026): an account's wrong password does a row read and a write that an email with no
// account doesn't, so without it the time an answer took told them apart. (Both do the hashing.)
var RES27_EVEN_ANSWER_MS = 2000;
// A sign-up sent again within this long, with the same password, is answered as the first one was
// (12/27/2026: res27SameSignUp_), for a phone that lost its signal before the answer came back.
var RES27_REPEAT_MINUTES = 30;
var RES27_REPEAT_BAD_TRIES = 5; // wrong passwords per account; past them a repeat is "already has an account"
var RES27_CLOSE_EARLIEST = 60; // registration_close more days than this before Day 1 is a typo (res27CloseDate_)
var RES27_MAIL_RESERVE = 25; // welcome/notify emails leave this many sends for the other Koda pages
// Welcome emails per clock hour, whole app (1.12.0), so a script filling in the sign-up can't send
// thousands of them in Koda's name. A real rush stays under it: 400 to 600 people are expected in
// all, and the sheet takes about 100 sign-ups an hour comfortably. Past it a sign-up still goes
// through, with Welcome Email "HELD (hourly limit)" (node dev/live.js welcome-resend).
var RES27_WELCOME_PER_HOUR = 150;
var RES27_HOME_STEPS_DAYS = 3; // the daily emails for Days 1 to 3 end with the home-screen steps
var RES27_WELCOME_HELD = 'HELD (hourly limit)';
var RES27_WELCOME_NOT_SENT = 'NOT SENT (see Log)';
var RES27_WELCOME_ALERT_SECONDS = 21600; // one "welcome emails are on hold" email to Kevin in this long (the cache keeps nothing longer)
var RES27_WELCOME_ALERT_RETRY_SECONDS = 600; // one that couldn't go out is tried again after this long
var RES27_WELCOME_ALERT_RESERVE = 10; // that email may use Gmail sends the welcome emails leave (they stop with RES27_MAIL_RESERVE left), all but this many
var RES27_WELCOME_RESEND_MS = 200000; // welcome-resend starts no new email after this (live.js waits 5 minutes for an answer)
// Add-on requests (1.10.0): emails to the people who run the add-ons, per hour for the whole app
// (sign-ups and requestAddOn together), so a rush can't use up the shared email allowance. Past it
// a request is still saved, with Emailed "HELD (hourly limit)" (node dev/live.js addons-resend).
var RES27_ADDON_MAIL_PER_HOUR = 30;
var RES27_ADDON_PER_HOUR = 5; // requests from one person per hour
var RES27_ADDON_PER_DAY = 20; // Add-on Requests rows for one person in the last 24 hours
var RES27_ADDON_PICKS = 10; // add-ons one sign-up can ask for
var RES27_ADDON_NOTIFY_MAX = 5; // addresses in one Notify Email cell
var RES27_ADDON_SENDING_MS = 120000; // a request with no Emailed yet, this new, is still being sent (requestAddOn)

var RES27_GOALS = { performance: 'Performance', muscle: 'Muscle Gain', fatloss: 'Fat Loss', health: 'General Health' };
var RES27_PLANS = {
  recommended: 'Resolutions Recommended Plan',
  modified: 'Recommended Plan with specific modifications', // (12/27/2026) works as recommended; their changes are planOther
  plant: 'Plant Based',
  whole30: 'Whole30',
  carnivore: 'Carnivore',
  macros: 'Macros',
  other: 'Other',
};
var RES27_MODS_MIN = 3; // characters in "What are your modifications?" (the app's MODS_MIN and MODS_MAX)
var RES27_MODS_MAX = 300;
var RES27_TRACK_KEYS = ['nutrition', 'workout', 'sleep', 'protein', 'hydration', 'finishers', 'skill', 'mobility', 'recovery', 'other'];
var RES27_SHIRTS = { tee: 'T-Shirt', tank: 'Ladies Tank', crop: 'Cropped Muscle Tank' };
// (1.17.0, Kevin 12/15/2026) The sizes each blank he picked is made in: Comfort Colors 1717 (no XS), Next
// Level 1533 and American Apparel 307GD. teeOnly: a gym doing T-Shirts only has its own shirt, so its
// sizes start at XS. Every style stops at 2XL, at every gym (Kevin 12/27/2026: "just offer 2XL"). A row in
// a size that isn't here any more keeps it, and the summary's shirtCheck lists it.
var RES27_SIZES = {
  tee: ['S', 'M', 'L', 'XL', '2XL'],
  tank: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
  crop: ['S', 'M', 'L', 'XL', '2XL'],
  teeOnly: ['XS', 'S', 'M', 'L', 'XL', '2XL']
};
// pushpress (1.10.0, Kevin 12/8/2026): the only way to pay at a gym with a Pay Link, members included.
var RES27_PAYMENTS = { venmo: 'Venmo', zelle: 'Zelle', card: 'Credit Card', pushpress: 'PushPress' };
// What Payment says for a remote sign-up made at a gym with no way to pay (the first six-gym build,
// 11/23/2026, before every gym offered a card): the app tells those people "We'll email you how to
// pay", as it does for any Payment it can't show. New sign-ups never get it: since Kevin's "put a
// placeholder for the card link, we'll add one later" every gym offers a card (res27GymPayments_),
// so a remote sign-up always picks one of RES27_PAYMENTS.
var RES27_PAY_LATER = 'Email them how to pay';
var RES27_SLEEP_CHOICES = [7, 7.5, 8, 8.5, 9];
var RES27_FINISHER_CHOICES = [1, 2, 3]; // finisher days a week
var RES27_SKILL_CHOICES = [1, 2]; // skill work days a week (1.15.0)
/**
 * Mobility areas, and the days of the week finishers, skill work (1.15.0) and mobility go on (1.14.0,
 * Kevin 12/10/2026). Days are numbers here, in App Data and in the app: 1 Monday to 7 Sunday. The usual
 * days are for someone who hasn't picked any: finishers by how many a week they chose, and skill work
 * and mobility on days of their own.
 */
var RES27_MOBILITY = { shoulders: 'Shoulders and upper back', hips: 'Hips and quads', hamstrings: 'Hamstrings', ankles: 'Ankles and calves' };
var RES27_MOBILITY_AREAS = 2; // areas one person can pick ("people should be able to choose more than 1")
var RES27_MOBILITY_CHOICES = [2, 3]; // mobility days a week ("programs for 2x per week and 3x per week")
var RES27_FINISHER_DAYS = { 1: [3], 2: [1, 3], 3: [1, 3, 5] };
var RES27_MOBILITY_DAYS = [2, 4]; // (3 a week is only ever picked day by day)
var RES27_SKILL_DAYS = [2, 5]; // Tuesday and Friday
var RES27_OWN_MAX = 3; // habits of their own
var RES27_OWN_PAST = 40; // ones taken off the list that keep their number, in case they're put back
/**
 * How much each yes counts toward the day's score out of 10 (Kevin, 11/10/2026): the four meals are
 * 1 each, workout and sleep are half of nutrition, the video and every other habit a quarter.
 * The day's score is 10 x (weight answered yes) / (weight on the list), so it's out of 10 however
 * many habits someone tracks. Bonus tasks add their points on top of the 10.
 */
var RES27_POINTS = { video: 1, meal: 1, workout: 2, sleep: 2, protein: 1, hydration: 1, finisher: 1, skill: 1, mobility: 1, recovery: 1, other: 1, bonus: 1 };
var RES27_MEALS = [['m1', 'Breakfast'], ['m2', 'Lunch'], ['m3', 'Dinner'], ['snack', 'Snacks or none']];

// How a remote person gets their shirt (12/27/2026): the app's keys, and what Shirt Delivery says.
var RES27_DELIVERY = { pickup: 'Pick up', ship: 'Ship', abroad: 'Outside US' };

/**
 * The six Koda gyms (Kevin, 11/23/2026: the challenge runs at all six, with "a different color
 * scheme" for each and "overall leaderboards between gyms along with leaderboards within the
 * gyms"). One app, one backend, one sheet: the person's gym picks their colors, coaches, payment
 * details, videos and leaderboards. Ids are the code's keys; the Participants Gym column shows the
 * short name. assets/content.js has the same list (C.gyms, with the site's colors) and a test keeps
 * the two in step. Address and time zone are what setup puts on the Gyms tab, where Kevin keeps
 * each gym's details (a gym with no row there gets these).
 * `mail` is the email colors, since emails can't use the site's CSS. Text on a color is at least
 * 4.5:1 (WCAG), so the light brand colors (pink, green, teal) take black text, and headings on
 * white use a deeper shade of the brand. Iron View keeps the emails it has always sent, under its
 * old name line ("Koda CrossFit Iron View"); the others show their Name from the Gyms tab.
 */
var RES27_GYMS = [
  { id: 'ironview', name: 'Koda Iron View', short: 'Iron View', city: 'Louisville, CO', address: '740 S Pierce Ave #5, Louisville, CO 80027', tz: 'America/Denver',
    mail: { label: 'Koda CrossFit Iron View', head: '#0C1A2B', headSub: '#AEB7C2', bar: '', ink: '#0C1A2B', button: '#0C1A2B', buttonText: '#FFFFFF' } },
  { id: 'okc', name: 'Koda OKC', short: 'OKC', city: 'Oklahoma City, OK', address: '7016 Ozzy Ave, Oklahoma City, OK 73105', tz: 'America/Chicago',
    mail: { head: '#000000', headSub: '#C4A5F3', bar: '#7C28E6', ink: '#6A1FCB', button: '#7C28E6', buttonText: '#FFFFFF' } },
  { id: 'native', name: 'Koda Native', short: 'Native', city: 'Bethany, OK', address: '4310 N Martin Ave, Building A, Bethany, OK 73008', tz: 'America/Chicago',
    mail: { head: '#000000', headSub: '#FAB1D8', bar: '#FAB1D8', ink: '#4B6886', button: '#FAB1D8', buttonText: '#000000' } },
  { id: 'norman', name: 'Koda Norman', short: 'Norman', city: 'Norman, OK', address: '1210 McGee Dr, Norman, OK 73069', tz: 'America/Chicago',
    mail: { head: '#000000', headSub: '#F0A3A1', bar: '#891C1A', ink: '#891C1A', button: '#891C1A', buttonText: '#FFFFFF' } },
  { id: 'downtown', name: 'Koda Downtown', short: 'Downtown', city: 'Austin, TX', address: '', tz: 'America/Chicago',
    mail: { head: '#000000', headSub: '#00AD40', bar: '#00AD40', ink: '#007A2D', button: '#00AD40', buttonText: '#000000' } },
  { id: 'tulsa', name: 'Koda Tulsa', short: 'Tulsa', city: 'Tulsa, OK', address: '1141 S Frankfort Ave, Tulsa, OK 74104', tz: 'America/Chicago',
    mail: { head: '#141414', headSub: '#02AFAD', bar: '#02AFAD', ink: '#00706F', button: '#02AFAD', buttonText: '#000000' } },
];
// Before 11/23/2026 there was one gym, so everyone who signed up then (a blank Gym cell) is Iron View.
var RES27_DEFAULT_GYM = 'ironview';

var RES27_TABS = {
  participants: {
    name: 'Participants',
    // Price (1.9.0, 12/5/2026): what they owe in dollars (blank: nothing); Spouse: the spouse they
    // named for the spouse discount. Payment is how: Venmo, Zelle or Credit Card for a remote spot,
    // the gym's Member Billing (Zen Planner at Iron View) for a member. Paid stays blank until Kevin
    // marks it (TRUE, Yes, Paid, x); "n/a" when nothing is owed. At a gym with a Pay Link (1.10.0)
    // Payment is PushPress for members and remote people alike.
    // Add-ons (1.10.0): a read-only copy of the person's requests on the Add-on Requests tab, which
    // the app rewrites whenever they change ("Recovery pass ($99); Nutrition coaching ($125)").
    // Shirt Delivery and Shipping Address (12/27/2026): remote people's (res27Delivery_). Blank for a
    // member, and for a remote person who hasn't answered yet.
    headers: ['ID', 'Signed Up', 'First Name', 'Last Name', 'Email', 'Phone', 'Type', 'Gym', 'Payment', 'Paid', 'Price', 'Spouse', 'Add-ons', 'Shirt', 'Size', 'Shirt Delivery', 'Shipping Address', 'Goal',
      'Nutrition Plan', 'Plan Details', 'Daily Checklist', 'Coach Ranking', 'Coach', 'Team', 'Status', 'Points', 'Days Logged',
      'Last Seen', 'Welcome Email', 'Daily Email', 'Notes'],
    // A column added to a sheet that already has rows goes at the end, except these, which go next
    // to the column named (where Kevin looks for them).
    after: { 'Phone': 'Email', 'Gym': 'Type', 'Daily Email': 'Welcome Email', 'Price': 'Paid', 'Spouse': 'Price', 'Add-ons': 'Spouse', 'Shirt Delivery': 'Size', 'Shipping Address': 'Shirt Delivery' },
    dates: ['Signed Up', 'Last Seen'],
    numbers: ['Days Logged'],
    decimals: ['Points'],
    money: ['Price'],
    widths: { 'ID': 80, 'First Name': 110, 'Last Name': 120, 'Email': 210, 'Phone': 120, 'Gym': 90, 'Price': 80, 'Spouse': 140, 'Add-ons': 260, 'Shirt Delivery': 110, 'Shipping Address': 300, 'Daily Checklist': 320, 'Plan Details': 200, 'Coach Ranking': 180, 'Welcome Email': 140, 'Daily Email': 100, 'Notes': 200 },
    hidden: [],
  },
  appdata: {
    name: 'App Data',
    headers: ['ID', 'Setup', 'History', 'Updated'],
    dates: ['Updated'],
    numbers: [],
    widths: { 'Setup': 360, 'History': 480 },
    hidden: [],
    hiddenTab: true,
  },
  accounts: {
    name: 'Accounts',
    headers: ['ID', 'Email', 'Password Hash', 'Salt', 'Rounds', 'Token Version', 'Failed Logins', 'Locked Until', 'Reset Code',
      'Reset Expires', 'Reset Tries', 'Last Login', 'Created'],
    dates: ['Locked Until', 'Reset Expires', 'Last Login', 'Created'],
    numbers: ['Rounds', 'Token Version', 'Failed Logins', 'Reset Tries'],
    widths: { 'Email': 210, 'Password Hash': 120, 'Salt': 90, 'Reset Code': 90 },
    hidden: [],
  },
  checkins: {
    name: 'Check-ins',
    headers: ['Key', 'ID', 'Name', 'Team', 'Gym', 'Date', 'Day', 'Done', 'Of', 'Score', 'Bonus', 'Points', 'Answers', 'Updated'],
    after: { 'Gym': 'Team' },
    dates: ['Updated'],
    numbers: ['Day', 'Done', 'Of', 'Bonus'],
    decimals: ['Score', 'Points'],
    widths: { 'Key': 150, 'Name': 150, 'Answers': 420 },
    hidden: ['Key'],
    retired: ['Max Points'], // v1.1, before the out-of-10 score
  },
  days: {
    name: 'Days',
    headers: ['Day', 'Date', 'Week', 'Week Theme', 'Title', 'Video URL', 'Category', 'About', 'Action Item', 'Bonus Task',
      'Bonus Points', 'Presenter', 'Notes (not shown)', '2026 Video (not shown)'],
    dates: [],
    numbers: ['Day', 'Week', 'Bonus Points'],
    widths: { 'Date': 110, 'Week Theme': 180, 'Title': 240, 'Video URL': 240, 'About': 320, 'Action Item': 280, 'Bonus Task': 220, 'Notes (not shown)': 240, '2026 Video (not shown)': 220 },
    hidden: [],
  },
  // (Not read since 1.14.0: the finishers are in the app now. The tab and what's on it stay as they are.)
  finishers: {
    name: 'Finishers',
    headers: ['Week', 'Name', 'Workout', 'Video URL'],
    dates: [],
    numbers: ['Week'],
    widths: { 'Name': 180, 'Workout': 420, 'Video URL': 240 },
    hidden: [],
  },
  settings: {
    name: 'Settings',
    headers: ['Setting', 'Value', 'What it does'],
    dates: [],
    numbers: [],
    widths: { 'Setting': 190, 'Value': 300, 'What it does': 460 },
    hidden: [],
  },
  // One row per gym (11/23/2026), keyed by the Gym column (the gym's id). Blank Venmo or Zelle: that
  // way to pay isn't offered at that gym (never another gym's). A card is offered at every gym
  // (Kevin: "put a placeholder for the card link, we'll add one later"): Card URL is where each gym's
  // checkout link goes, and until it's pasted in, card payers are told we'll email them a secure
  // link. Spouse Card URL (1.11.0): the checkout link for the spouse price; blank: those spouses are
  // emailed a secure link. The same link in both: that page has both prices on it. Blank Remote Price
  // or Contact Email: the one in Settings. Blank Coaches: that gym's sign-up skips ranking coaches.
  // Member Price (1.9.0, 12/5/2026): what a member pays, charged by the gym itself on the card on
  // file in its Member Billing system (Kevin: "Zen Planner, like 2026"); blank = members pay nothing
  // through the app. Spouse Discount: percent off for a participant's spouse or family, member or
  // remote (Iron View: 50%); blank = no spouse option. Plain text, so a typed "50%" stays 50 (a number
  // cell would turn it into 0.5, which is read as 50% too).
  // Pay Link (1.10.0, Kevin 12/8/2026: "each gym's PushPress link is how people there pay the
  // $99"): the gym's own PushPress checkout (https, a pushpress.com address). With it, PushPress is
  // the only way to pay there, for members (its Member Price) and remote people (its Remote Price);
  // Venmo, Zelle, both card links and Member Billing are left alone but not used. Without one, the Pay
  // Note goes under the card button (1.11.0). Anything that isn't a
  // clean PushPress link is ignored (the gym pays as before) and the summary says "invalid". Pay
  // Note: one short line shown under every PushPress button (Downtown's sales tax). One Team: TRUE
  // makes everyone at the gym one team, "Team <short name>" (a typed Team still wins).
  // Spouse Pay Link (1.20.0, Kevin 1/2/2027): the gym's PushPress page for the spouse price; blank:
  // those spouses are told the gym will send them a link. Late Pay Link and Late Spouse Pay Link take
  // over from Late Pay From on (a day, like 2027-01-11, by the gym's own clock). That's plain text and
  // not in dates below, which would make it a date with a time. All four need the Pay Link.
  // T-Shirt Only (1.13.0, Kevin 12/11/2026: "koda tulsa would not like to offer a tank top option-
  // just a shirt"): TRUE takes both tanks off that gym's sign-up and Profile.
  // Assistant Coaches (1.16.0, Kevin 12/15/2026: "list the head coach and the assistants underneath"):
  // a line for each head coach in Coaches, "Riley: Avery B, Blake C". The sign-up's coach cards show
  // them under that head coach; people still rank the head coaches.
  gyms: {
    name: 'Gyms',
    headers: ['Gym', 'Name', 'City', 'Address', 'Time Zone', 'Contact Email', 'Coaches', 'Assistant Coaches', 'Coach Emails', 'One Team', 'T-Shirt Only', 'Venmo', 'Zelle', 'Card URL', 'Spouse Card URL',
      'Pay Link', 'Pay Note', 'Spouse Pay Link', 'Late Pay Link', 'Late Spouse Pay Link', 'Late Pay From', 'Remote Price', 'Member Price', 'Member Billing', 'Spouse Discount', 'Notes'],
    after: { 'Assistant Coaches': 'Coaches', 'One Team': 'Coach Emails', 'Spouse Card URL': 'Card URL', 'Pay Link': 'Spouse Card URL', 'Pay Note': 'Pay Link', 'Spouse Pay Link': 'Pay Note', 'Late Pay Link': 'Spouse Pay Link', 'Late Spouse Pay Link': 'Late Pay Link', 'Late Pay From': 'Late Spouse Pay Link', 'Member Price': 'Remote Price', 'Member Billing': 'Member Price', 'Spouse Discount': 'Member Billing' },
    dates: [],
    numbers: ['Remote Price', 'Member Price'],
    widths: { 'Gym': 90, 'Name': 150, 'City': 140, 'Address': 280, 'Time Zone': 140, 'Contact Email': 210, 'Coaches': 220, 'Assistant Coaches': 260, 'Coach Emails': 320, 'One Team': 90, 'T-Shirt Only': 110, 'Venmo': 150, 'Zelle': 190, 'Card URL': 240, 'Spouse Card URL': 240, 'Pay Link': 260, 'Pay Note': 260, 'Spouse Pay Link': 260, 'Late Pay Link': 260, 'Late Spouse Pay Link': 260, 'Late Pay From': 120, 'Member Billing': 140, 'Spouse Discount': 120, 'Notes': 240 },
    hidden: [],
  },
  // Add-ons (1.10.0, Kevin 12/8/2026): each gym's optional extras, one row each, in the order the
  // app shows them. Gym: an id or name, or All (every gym; a gym's own row with the same Key takes
  // its place there). Key: what the app and the requests know it by (blank: made from the name).
  // A row with a Link opens that page; one without is a request, emailed to its Notify Email (which
  // never leaves the server) with a copy to the gym's Contact Email, or to the Contact Email itself
  // (none: Settings' contact_email). One whose Price says Included, with no Link, is only shown: no
  // button, nothing to ask for (1.11.0). Who: Everyone or Members. Show: blank or TRUE shows it.
  // Loaded from content/private/addons-2027.json by node dev/live.js addons-load, which replaces the
  // whole tab.
  addons: {
    name: 'Add-ons',
    headers: ['Gym', 'Key', 'Add-on', 'Price', 'Who', 'Link', 'Button', 'Summary', 'Details', 'Notify Email', 'Show', 'Notes'],
    dates: [],
    numbers: [],
    widths: { 'Gym': 90, 'Key': 170, 'Add-on': 240, 'Price': 150, 'Who': 90, 'Link': 240, 'Button': 140, 'Summary': 320, 'Details': 360, 'Notify Email': 230, 'Show': 70, 'Notes': 220 },
    hidden: [],
  },
  // One row per request (1.10.0). Key (hidden): ID|gym|add-on key. Billed and Notes are Kevin's and
  // the gym's (the app never writes them after the row is made); Billed "Cancelled" cancels it.
  addonrequests: {
    name: 'Add-on Requests',
    headers: ['When', 'Key', 'ID', 'Name', 'Email', 'Gym', 'Type', 'Add-on', 'Price', 'Sent To', 'Emailed', 'Billed', 'Notes'],
    dates: ['When'],
    numbers: [],
    widths: { 'Key': 160, 'ID': 80, 'Name': 150, 'Email': 210, 'Gym': 90, 'Add-on': 240, 'Price': 150, 'Sent To': 230, 'Emailed': 150, 'Billed': 100, 'Notes': 220 },
    hidden: ['Key'],
  },
  questions: {
    name: 'Questions',
    headers: ['When', 'ID', 'Name', 'Email', 'Team', 'Coach', 'Sent To', 'Question', 'Emailed'],
    dates: ['When'],
    numbers: [],
    widths: { 'Name': 150, 'Email': 210, 'Sent To': 210, 'Question': 480 },
    hidden: [],
  },
  log: {
    name: 'Log',
    headers: ['When', 'Who', 'What', 'Detail'],
    dates: ['When'],
    numbers: [],
    widths: { 'Who': 200, 'What': 160, 'Detail': 480 },
    hidden: [],
  },
};

var RES27_SETTINGS_DEFAULTS = [
  ['program_name', 'Koda Resolutions 2027', 'The name at the top of the app'],
  ['start_date', '2027-01-11', 'Day 1 of the challenge, typed like 2027-01-11'],
  ['length_days', 42, 'How many days the challenge runs'],
  ['registration_open', true, 'FALSE stops new sign-ups (signing in keeps working)'],
  ['registration_close', '', 'The last day people can sign up, typed like 2027-01-17: sign-ups at every gym close by themselves at midnight at the end of it, Mountain time (signing in keeps working). Blank = they stay open until registration_open is FALSE'],
  ['remote_price', 99, 'What a remote participant pays, in dollars, at any gym whose Remote Price is blank on the Gyms tab'],
  // Since 11/23/2026 each gym's payment details and coaches are on the Gyms tab. These five filled in
  // Iron View's row there when the tab was made; the app no longer reads them.
  ['venmo', '@kevin-schuetz-5', 'Not used since 11/23/2026: each gym’s Venmo is on the Gyms tab (this filled in Iron View’s row there once)'],
  ['zelle', 'kodaironview@gmail.com', 'Not used since 11/23/2026: each gym’s Zelle is on the Gyms tab (this filled in Iron View’s row there once)'],
  ['card_url', '', 'Not used since 11/23/2026: each gym’s card checkout link is on the Gyms tab (this filled in Iron View’s row there once)'],
  ['coaches', 'Kevin, Riley, Jamie, Maggie', 'Not used since 11/23/2026: each gym’s coaches are on the Gyms tab (this filled in Iron View’s row there once)'],
  ['contact_email', 'kodaironview@gmail.com', 'Where participants send questions (also the reply-to on emails) for any gym whose Contact Email is blank on the Gyms tab'],
  ['site_url', 'https://koda-crossfit.github.io/resolutions/', 'The app link used in emails'],
  ['shirt_changes_until', '', 'Last day people can change their shirt style, size or delivery, e.g. 2026-12-15 (blank = any time). Before then, look at remoteShirtUnanswered in the summary: remote people who haven’t said how they want theirs'],
  ['cookbook_url', 'https://docs.google.com/document/d/1GYO72pgnYteRCpjKJSa0rvk4ZRN1DRvGElrm0lFWy6o/edit?usp=sharing', 'The Koda Cookbook link on the Nutrition tab'],
  ['welcome_email', true, 'TRUE sends a welcome email after sign-up'],
  ['notify_email', '', 'Optional: also email this address about every new sign-up'],
  ['coach_emails', '', 'Not used since 11/23/2026: each gym’s coach emails are on the Gyms tab (Coach Emails, same format, like  Riley: riley@example.com). This filled in Iron View’s row there once'],
  ['show_upcoming_titles', false, 'TRUE shows the titles of videos that have not unlocked yet'],
  ['preview_today', '', 'Test accounts (Type = Test on Participants) see this date as today, e.g. 2027-01-14. Blank = the real date. Ignored while a beta test is set (beta_start), so beta testers always see the real date'],
  ['tour_email', '', 'For filming a walkthrough of the app: an email address of yours (or two, with a comma between). Signing up with it plus +tour (name+tour@gmail.com, then name+tour2@gmail.com for another take) makes a walkthrough account: it looks like a real one, and a tap on the day at the top of the app shows any day of a sample first week. It is never counted, charged or on a leaderboard, and its emails only go to that address. After typing it here, wait a full minute before signing up with it. Blank = off'],
  ['beta_start', '', 'Beta test: Day 1 of a practice run, e.g. 2026-11-09. Everyone who signs up through the beta link (the app link with ?beta=1 on the end), or anyone at all while beta_everyone is TRUE, becomes a Test account, and every Test account goes through Days 1, 2, 3… on the real dates from here. Blank = no beta test'],
  ['beta_days', 7, 'How many days the beta test runs (1 to 42)'],
  ['beta_everyone', false, 'TRUE: while the beta test is open, everyone who signs up joins it as a Test account, with or without the beta link (the sign-up page shows the beta to everyone). FALSE: only the beta link does. Once the beta is over, sign-ups are real again either way'],
  // The daily email (Kevin, 11/23/2026): "an automated email each day for each person with the
  // details of that day and a link to the website to log the previous days scores", at 3 AM.
  ['daily_email', false, 'TRUE sends the daily email every morning at email_hour in each gym’s own time zone: the day’s video, action and bonus, a link to log yesterday, and an Overdue note for anyone who hasn’t logged the day two days before. It also needs email_provider, email_from, the API key (Script Properties RES27_EMAIL_API_KEY) and the hourly trigger (node dev/live.js email-triggers on). FALSE: nothing is sent'],
  ['email_provider', 'off', 'Who sends the emails: resend or brevo (their API key goes in the Apps Script project’s Script Properties as RES27_EMAIL_API_KEY, never in this sheet), mailapp (tests only: Kevin’s Gmail sends about 100 a day in all, shared with Koda’s other pages), or off. With resend or brevo, the welcome, password-code and question emails go through it too, with Gmail as the fallback'],
  ['email_from', '', 'Who the emails come from with resend or brevo, e.g. Koda Resolutions <resolutions@kodacrossfitironview.com> (that domain has to be verified with the provider). Required for resend and brevo'],
  ['email_hour', 3, 'The hour the daily email goes out, in each gym’s own time zone (0 to 11; 3 = 3 AM): the first hourly run after that hour sends that gym’s (with 3, between 3 and 4 AM), and a missed run is made up by the next one, until noon. Nothing else needs changing after it'],
];
// edit_days_back: replaced 11/11/2026 by the weekly window (a week stays open until midnight the Monday after it).
var RES27_RETIRED_SETTINGS = ['venmo_url', 'edit_days_back'];

var RES27_REQ_ = {};

/* ================================================================ entry points ==== */

function res27Post(data) {
  RES27_REQ_ = {};
  var out;
  try {
    out = res27Route_(data || {});
  } catch (err) {
    out = res27ErrorOut_(err, data);
  }
  RES27_REQ_ = {};
  return res27Json_(out);
}

function res27Get(action, e) {
  RES27_REQ_ = {};
  var out;
  try {
    if (action === 'res27Health') {
      out = { ok: true, version: RES27_VERSION, ready: !!res27Prop_(RES27_SHEET_PROP) };
    } else {
      out = { ok: false, error: 'Unknown request.', code: 'unknown' };
    }
  } catch (err) {
    out = res27ErrorOut_(err, { action: action });
  }
  RES27_REQ_ = {};
  return res27Json_(out);
}

function res27Json_(out) {
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function res27Route_(d) {
  var action = String(d.action || '');
  var open = {
    config: res27ConfigAction_,
    emailStatus: res27EmailStatus_,
    register: res27Register_,
    login: res27Login_,
    resetStart: res27ResetStart_,
    resetFinish: res27ResetFinish_,
    emailOff: res27EmailOff_,
  };
  var signedIn = {
    me: res27Me_,
    save: res27Save_,
    setup: res27UpdateSetup_,
    password: res27ChangePassword_,
    signoutAll: res27SignOutAll_,
    leaderboard: res27Leaderboard_,
    tourDay: res27TourDay_,
    ask: res27Ask_,
    requestAddOn: res27RequestAddOn_,
  };
  var admin = {
    adminSetup: res27AdminSetup_,
    adminSeedDays: res27AdminSeedDays_,
    adminSummary: res27AdminSummary_,
    adminSetType: res27AdminSetType_,
    adminPurgeTests: res27AdminPurgeTests_,
    adminSetGym: res27AdminSetGym_,
    adminGymSet: res27AdminGymSet_,
    adminAddOns: res27AdminAddOns_,
    adminAddOnList: res27AdminAddOnList_,
    adminAddOnResend: res27AdminAddOnResend_,
    adminAddOnTest: res27AdminAddOnTest_,
    adminWelcomeResend: res27AdminWelcomeResend_,
    adminQuestionResend: res27AdminQuestionResend_,
    adminEmailPreview: res27AdminEmailPreview_,
    adminEmailSend: res27AdminEmailSend_,
    adminEmailTriggers: res27AdminEmailTriggers_,
  };
  if (open[action]) return open[action](d);
  if (signedIn[action]) return signedIn[action](d, res27Auth_(d.token));
  if (admin[action]) {
    if (!res27IsAdmin_(d.key)) res27Fail_('Not allowed.', 'forbidden');
    return admin[action](d);
  }
  res27Fail_('Unknown request.', 'unknown');
}

/* ================================================================ errors, utils ==== */

function res27Fail_(message, code) {
  var err = new Error(message);
  err.res27 = true;
  err.code = code || 'bad_request';
  throw err;
}

function res27ErrorOut_(err, data) {
  if (err && err.res27) return { ok: false, error: err.message, code: err.code };
  var detail = String((err && err.stack) || err);
  try {
    console.error('res27 ' + ((data && data.action) || '') + ': ' + detail);
  } catch (ignore) {}
  try {
    res27Log_('(server)', 'Error in ' + ((data && data.action) || '?'), detail.slice(0, 1500));
  } catch (ignore) {}
  if (/lock timeout|holding the lock/i.test(detail)) {
    return { ok: false, error: 'Lots of people are saving right now. Please try again in a few seconds.', code: 'busy' };
  }
  return { ok: false, error: 'Something went wrong on our end. Please try again in a minute.', code: 'server' };
}

function res27Now_() {
  return typeof __NOW__ !== 'undefined' && __NOW__ ? new Date(__NOW__).getTime() : Date.now();
}

function res27Prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function res27IsDate_(value) {
  return Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime());
}

function res27Pad_(n) {
  return (n < 10 ? '0' : '') + n;
}

function res27KeyToUtc_(key) {
  var p = String(key).split('-');
  return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function res27UtcToKey_(ms) {
  var d = new Date(ms);
  return d.getUTCFullYear() + '-' + res27Pad_(d.getUTCMonth() + 1) + '-' + res27Pad_(d.getUTCDate());
}

function res27AddDays_(key, n) {
  return res27UtcToKey_(res27KeyToUtc_(key) + n * 86400000);
}

function res27DiffDays_(from, to) {
  return Math.round((res27KeyToUtc_(to) - res27KeyToUtc_(from)) / 86400000);
}

/** True for a real calendar day written yyyy-MM-dd (so 2027-01-32 and 2027-02-00 are not). */
function res27IsDayKey_(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(key)) && res27UtcToKey_(res27KeyToUtc_(key)) === String(key);
}

/** A yyyy-MM-dd key from a Date, a yyyy-MM-dd string, or a m/d/yyyy string. Null if it isn't a real day. */
function res27ParseDateKey_(value) {
  if (value === null || value === undefined || value === '') return null;
  if (res27IsDate_(value)) return Utilities.formatDate(value, RES27_TZ, 'yyyy-MM-dd');
  var text = String(value).trim();
  var key = null;
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (m) key = m[1] + '-' + res27Pad_(Number(m[2])) + '-' + res27Pad_(Number(m[3]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (m) key = m[3] + '-' + res27Pad_(Number(m[1])) + '-' + res27Pad_(Number(m[2]));
  return key && res27IsDayKey_(key) ? key : null;
}

function res27TodayKey_() {
  return Utilities.formatDate(new Date(res27Now_()), RES27_TZ, 'yyyy-MM-dd');
}

function res27Time_(value) {
  if (res27IsDate_(value)) return value.getTime();
  if (typeof value === 'number' && value > 1e11) return value;
  if (value) {
    var t = new Date(value).getTime();
    if (!isNaN(t)) return t;
  }
  return 0;
}

function res27Truthy_(value) {
  if (value === true) return true;
  if (value === false || value === null || value === undefined) return false;
  return /^(true|yes|y|1|on|x|✓|paid)$/i.test(String(value).trim());
}

function res27CleanText_(value, max) {
  var cut = String(value === null || value === undefined ? '' : value)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max || 80);
  // Half an emoji (the cut can split one, or a request can send one) takes 6 characters in App
  // Data's JSON and could fill a person's 50,000-character cell: pairs stay, halves go, and so does a
  // space the half leaves at either end ("Walk " for "Walk " + half: review 12/11/2026).
  var whole = cut.replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, function (c) {
    return c.length === 2 ? c : '';
  });
  return whole === cut ? cut : whole.trim();
}

// Names (1.12.0). The app has the same four patterns: change them together (tests/welcome.test.js
// compares the two), with no \p{L} and no lookbehind, since an older phone's browser can't read a
// page with either one. A letter here is one of any alphabet (not the quotes, dashes and symbols at
// U+2000 to U+2BFF).
// An initial or a title typed right up against the name after it ("St.John", "J.R.Smith",
// "J.O'Brien"), which gets the space it's missing. "J.-Paul", “T.J” and "T.J's" aren't missing one.
var RES27_GLUED_INITIAL = /(^|[\s.,("“'‘\/&–-])([a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff]|st|ste|sta|dr|mr|mrs|ms|mt|ma|jr|sr)\.(?=[a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff](?:[a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff]|['’][a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff]{2})[a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff'’-]*(?:[\s.,)"”–]|$))/gi;
// Characters nobody sees, and ones that turn the text around: left out of the copy that's checked.
var RES27_HIDDEN_CHARS = /[\u0080-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb]|\ud82f[\udca0-\udca3]|\ud834[\udd73-\udd7a]|[\udb40-\udb43][\udc00-\udfff]/g;
// A web link, an email address or an @handle: "://", "www.", "@", "tel:" and the like, a period right
// before 2 or more letters (evil.com: no list of endings to keep up), or a numeric address (1.2.3.4).
var RES27_NAME_LINK = /:\/\/|www\.|@|\b(?:https?|ftp|file|news|tel|sms|callto|mailto|webcal|outlook|onenote|javascript):|\.[a-z\u00c0-\u1fff\u2c00-\ud7ff\uf900-\uffff]{2}|\d\.\d+\.\d/i;
// The digits 0 to 9 in every alphabet (full-width ones are 0 to 9 by the time this looks).
var RES27_ANY_DIGIT = /[0-9\u0660-\u0669\u06f0-\u06f9\u07c0-\u07c9\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f\u0de6-\u0def\u0e50-\u0e59\u0ed0-\u0ed9\u0f20-\u0f29\u1040-\u1049\u1090-\u1099\u17e0-\u17e9\u1810-\u1819\u1946-\u194f\u19d0-\u19d9\u1a80-\u1a89\u1a90-\u1a99\u1b50-\u1b59\u1bb0-\u1bb9\u1c40-\u1c49\u1c50-\u1c59\ua620-\ua629\ua8d0-\ua8d9\ua900-\ua909\ua9d0-\ua9d9\ua9f0-\ua9f9\uaa50-\uaa59\uabf0-\uabf9]/g;
var RES27_NAME_RULE = 'use just the name, with no web link or phone number. If it has a period, put a space after it, like “St. John”.';

/**
 * A name as typed at sign-up (first, last, a spouse's), up to `max` characters: "St.John" is kept as
 * "St. John". So no name that passes res27NameHasLink_ has a period right up against the next word,
 * which is what mail apps turn into a link.
 */
function res27CleanName_(value, max) {
  return res27CleanText_(res27CleanText_(value, 200).replace(RES27_GLUED_INITIAL, '$1$2. '), max);
}

/**
 * Whether a name (res27CleanName_'s, as it would be kept) has something in it that a mail app or a
 * phone would turn into a link: a web or email address, or a phone number (7 digits or more). It
 * looks at a plain copy, with full-width letters, look-alike periods and hidden characters undone.
 */
function res27NameHasLink_(name) {
  var plain = String(name || '').normalize('NFKC').replace(RES27_HIDDEN_CHARS, '').replace(/\u3002/g, '.');
  return RES27_NAME_LINK.test(plain) || (plain.match(RES27_ANY_DIGIT) || []).length > 6;
}

/**
 * A new email address (a sign-up, the Gyms tab, Settings), lower-cased, or '' when it isn't one an
 * email service will take. The 11/23/2026 review found "jess@gmail.com." and "john@gmail.com>"
 * getting in, and one such address can make the provider turn down a whole gym's daily email. So:
 * one @, printable ASCII only, none of , ; : < > ( ) [ ] \ " (they mean something in an address
 * line), no dot at the start or end of the name or two in a row, and a domain of letters, digits
 * and hyphens that ends in letters (.com, not .c0m).
 */
function res27CleanEmail_(value) {
  var email = String(value || '').trim().toLowerCase();
  if (email.length > 120) return '';
  if (!/^[^@]+@[^@]+$/.test(email) || /[^\x21-\x7e]|[,;:<>()[\]\\"]/.test(email)) return '';
  var at = email.indexOf('@');
  if (/^\.|\.\.|\.$/.test(email.slice(0, at))) return '';
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(email.slice(at + 1)) ? email : '';
}

// Phone numbers (1.18.0). A page loaded before that day's update has no box for one: it still signed
// people up that day, and from this date (Mountain time) it's asked to reload.
var RES27_PHONE_SINCE = '2026-12-23';
var RES27_PHONE_RULE = 'Please check your phone number: 10 digits, starting with the area code. Outside the US, start with + and the country code.';

/**
 * A phone number as it's kept, "(303) 555-0123", or '' when it isn't one. Typed any usual way, with or
 * without the 1 in front, and as a phone fills it in (hidden characters, odd spaces and dashes). An
 * area code and the three digits after it never start with 0 or 1, which catches most slips. From
 * outside the US and Canada: + and the country code, 8 to 15 digits in all, kept as +447911123456. (A +
 * in front of a number from around our gyms, without the 1, is a slip: +303 555 0123 isn't Greece's.) The
 * app has the same cleaner (cleanPhone): change them together (tests/phone.test.js compares the two).
 */
function res27CleanPhone_(value) {
  var text = String(value === null || value === undefined ? '' : value).slice(0, 100).normalize('NFKC').replace(RES27_HIDDEN_CHARS, '').trim();
  if (text.length > 30 || !/^\+?[0-9\s().\/\u2010-\u2015\u2212-]+$/.test(text)) return '';
  var digits = text.replace(/[^0-9]/g, '');
  if (text.charAt(0) === '+' && digits.charAt(0) !== '1' && !/^(?:303|720|405|918)[2-9][0-9]{6}$/.test(digits)) return /^[2-9][0-9]{7,14}$/.test(digits) ? '+' + digits : '';
  if (digits.length === 11) digits = digits.replace(/^1/, '');
  return /^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(digits) ? '(' + digits.slice(0, 3) + ') ' + digits.slice(3, 6) + '-' + digits.slice(6) : '';
}

// The 50 states and DC (12/27/2026): where a shirt ships to free.
var RES27_STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];

/**
 * One box of a mailing address as it's kept: one line, with no commas or periods in it. So the address
 * on the sheet comes apart again where its commas are, and nothing in it turns into a web link in the
 * welcome email (as with names: it goes to whatever email was typed). "P.O. Box 12" is "PO Box 12".
 */
function res27ShipPart_(value) {
  return String(value === null || value === undefined ? '' : value).slice(0, 200)
    .replace(/\s*[\u00bc-\u00be]/g, function (c) { return ' ' + { '\u00bc': '1/4', '\u00bd': '1/2', '\u00be': '3/4' }[c.slice(-1)]; })
    .normalize('NFKC').replace(RES27_HIDDEN_CHARS, '')
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\b([a-z])\.(?=[a-z]\b)/gi, '$1')
    .replace(/[.,;\s\u0000-\u001f\u007f]+/g, ' ').trim();
}

/**
 * A US mailing address from its boxes ({ street, apt, city, state, zip }): { line, errors }. line is how
 * it's kept, "123 Main St, Apt 4, Louisville, CO 80027", '' while any box needs fixing; errors says what
 * for each. The app has the same check (cleanShipping): change them together (tests/remote-shirts.test.js
 * compares the two).
 */
function res27CleanShipping_(raw) {
  var from = raw && typeof raw === 'object' ? raw : {};
  var street = res27ShipPart_(from.street), apt = res27ShipPart_(from.apt), city = res27ShipPart_(from.city);
  var state = res27ShipPart_(from.state).toUpperCase(), zip = /^([0-9]{5})(?:[ -]?([0-9]{4}))?$/.exec(res27ShipPart_(from.zip));
  var odd = /[^0-9a-z\u00c0-\u024f #'\/&()-]/i, letter = /[a-z\u00c0-\u024f]/i;
  var digits = function (s) { return s.replace(/[^0-9]/g, '').length; }; // (too many is a phone number)
  var errors = {};
  if (!street) errors.street = 'Enter your street address.';
  else if (street.length > 80 || odd.test(street) || !letter.test(street) || digits(street) > 9) errors.street = 'Check your street address: just letters, numbers and # / -.';
  if (apt && (apt.length > 40 || odd.test(apt) || digits(apt) > 6)) errors.apt = 'Check your apt or unit: just letters, numbers and # / -.';
  if (!city) errors.city = 'Enter your city.';
  else if (city.length > 50 || odd.test(city) || !letter.test(city) || digits(city) > 2) errors.city = 'Check your city.';
  if (RES27_STATES.indexOf(state) < 0) errors.state = 'Choose your state.';
  if (!zip) errors.zip = 'Enter your ZIP code: 5 digits, or ZIP+4.';
  return { line: Object.keys(errors).length ? '' : [street, apt, city, state + ' ' + (zip[2] ? zip[1] + '-' + zip[2] : zip[1])].filter(Boolean).join(', '), errors: errors };
}

/**
 * How a remote person wants their shirt, from a sign-up or their Profile (12/27/2026): d.delivery is
 * 'pickup', 'ship' (with d.shipTo, a complete US address) or 'abroad'. Returns the two cells. A change
 * from Ship clears the address.
 */
function res27Delivery_(d) {
  var how = String(d.delivery || '');
  if (!Object.prototype.hasOwnProperty.call(RES27_DELIVERY, how)) res27Fail_('Choose how you want your shirt.', 'delivery');
  var address = how === 'ship' ? res27CleanShipping_(d.shipTo) : { line: '', errors: {} };
  var wrong = Object.keys(address.errors)[0];
  if (wrong) res27Fail_(address.errors[wrong], 'address');
  return { 'Shirt Delivery': RES27_DELIVERY[how], 'Shipping Address': address.line };
}

/** What a Shirt Delivery cell says ('pickup', 'ship', 'abroad'), '' for blank or anything else, and for Ship with no address. */
function res27DeliveryKey_(cell, address) {
  var text = String(cell === null || cell === undefined ? '' : cell).trim().toLowerCase();
  var key = Object.keys(RES27_DELIVERY).filter(function (k) {
    return RES27_DELIVERY[k].toLowerCase() === text;
  })[0] || '';
  return key === 'ship' && !address ? '' : key;
}

/**
 * An email typed to find an account or row that's already there (sign-in, a password reset, the
 * admin commands): trimmed and lower-cased, with the looser check from before 11/23/2026, so
 * someone whose address got in then can still sign in, and Kevin can still fix their row.
 */
function res27LookupEmail_(value) {
  var email = String(value || '').trim().toLowerCase();
  if (email.length > 120) return '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : '';
}

/** Text that Sheets would read as a formula gets a leading apostrophe, so it stays text. */
function res27SafeCell_(value) {
  if (typeof value === 'string' && /^[=+\-@]/.test(value)) return "'" + value;
  return value;
}

/** Whether a link is a Google redirect wrapper (https://www.google.com/url?q=<the link>&...), as links copied out of Gmail or a Doc often are. */
function res27IsGoogleRedirect_(value) {
  return /^https?:\/\/(?:www\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?\/url\?/i.test(String(value || '').trim());
}

/**
 * The link inside a Google redirect: its first q= or url= that is a web link, or ''. (An old search
 * result has a blank q= before its url=.)
 */
function res27RedirectInner_(url) {
  var inner = '';
  url.slice(url.indexOf('?') + 1).split('&').some(function (part) {
    var m = /^(?:q|url)=(.+)$/.exec(part);
    if (!m) return false;
    try {
      inner = decodeURIComponent(m[1]).trim();
    } catch (e) {
      inner = '';
    }
    return /^https?:\/\//i.test(inner);
  });
  return /^https?:\/\//i.test(inner) ? inner : '';
}

/**
 * A link that becomes a button (a gym's card links or Pay Link, an add-on's Link), cleaned the one
 * way everywhere so the app, the emails and the summary agree (1.10.0 design review, 12/8/2026):
 * trimmed; a Google redirect unwrapped to the link inside it; then only https://, no spaces or
 * quote marks, no name@ before the host (https://pay.example.com@evil.example opens evil.example)
 * and a real host name. '' for anything else, so a typo can only remove a button, never point it
 * somewhere odd. (The page's own check, httpsOnly in assets/app.js, drops a link with an apostrophe:
 * one the server kept left that gym's sign-ups reloading in a loop. Review, 12/8/2026.)
 */
function res27CleanLink_(value) {
  var url = String(value === null || value === undefined ? '' : value).trim().replace(/^'(?=[=+\-@])/, '');
  // Up to three wraps deep (a link copied out of Gmail into a Doc, then out again); one still
  // wrapped after that is refused, so it's stored clean or not at all.
  for (var depth = 0; depth < 3 && res27IsGoogleRedirect_(url); depth++) url = res27RedirectInner_(url);
  if (!url || url.length > 2000 || res27IsGoogleRedirect_(url) || !/^https:\/\//i.test(url) || /[\s<>"'\\]/.test(url)) return '';
  var authority = url.slice(8).split(/[\/?#]/)[0];
  if (!authority || authority.indexOf('@') >= 0) return '';
  var host = authority.replace(/:\d{1,5}$/, '').toLowerCase();
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host) ? url : '';
}

/** The host of a link res27CleanLink_ took (dev-downtown.pushpress.com), lower-cased. */
function res27LinkHost_(url) {
  return String(url || '').slice(8).split(/[\/?#]/)[0].replace(/:\d{1,5}$/, '').toLowerCase();
}

/** A gym's Pay Link (1.10.0): a clean https link (res27CleanLink_) to its PushPress (a host ending in .pushpress.com), else ''. */
function res27PayLink_(value) {
  var url = res27CleanLink_(value);
  return url && /\.pushpress\.com$/.test(res27LinkHost_(url)) ? url : '';
}

function res27ParseJson_(text, fallback) {
  if (!text) return fallback;
  try {
    var value = JSON.parse(String(text));
    return value && typeof value === 'object' ? value : fallback;
  } catch (e) {
    return fallback;
  }
}

function res27Hex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i] + 256) % 256;
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function res27RandomHex_(count) {
  var out = '';
  while (out.length < count * 2) out += Utilities.getUuid().replace(/-/g, '');
  return out.slice(0, count * 2);
}

function res27Bytes_(text) {
  return Utilities.newBlob(String(text)).getBytes();
}

/** PBKDF2-HMAC-SHA256, one 32-byte block, as hex. An empty password never matches anything. */
function res27HashPassword_(password, saltHex, rounds) {
  if (!password) return '';
  var key = res27Bytes_(password);
  var salt = res27Bytes_(saltHex);
  var u = Utilities.computeHmacSha256Signature(salt.concat([0, 0, 0, 1]), key);
  var out = u.slice();
  for (var i = 1; i < rounds; i++) {
    u = Utilities.computeHmacSha256Signature(u, key);
    for (var j = 0; j < out.length; j++) out[j] = out[j] ^ u[j];
  }
  return res27Hex_(out);
}

function res27Secret_() {
  // Kept for the request: the daily email signs one "stop" link per person.
  if (RES27_REQ_.secret) return RES27_REQ_.secret;
  var secret = res27Prop_(RES27_SECRET_PROP);
  if (!secret) {
    secret = res27RandomHex_(32);
    PropertiesService.getScriptProperties().setProperty(RES27_SECRET_PROP, secret);
  }
  RES27_REQ_.secret = secret;
  return secret;
}

function res27Sign_(payload) {
  var sig = Utilities.computeHmacSha256Signature(res27Bytes_(payload), res27Bytes_(res27Secret_()));
  return Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
}

function res27IssueToken_(id, version) {
  var payload = id + '.' + (Number(version) || 1) + '.' + res27Now_().toString(36);
  return payload + '.' + res27Sign_(payload);
}

function res27NewId_() {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (var attempt = 0; attempt < 20; attempt++) {
    var hex = res27RandomHex_(6);
    var id = 'R';
    for (var i = 0; i < 6; i++) id += alphabet.charAt(parseInt(hex.substr(i * 2, 2), 16) % alphabet.length);
    if (!res27FindRow_('accounts', 'ID', id)) return id;
  }
  throw new Error('Could not make a new participant id');
}

function res27RandomCode_() {
  var n = parseInt(res27RandomHex_(4), 16) % 1000000;
  return ('000000' + n).slice(-6);
}

function res27IsAdmin_(key) {
  key = String(key || '');
  if (key.length < 6) return false;
  var own = res27Prop_(RES27_ADMIN_PROP);
  if (own && key === own) return true;
  if (typeof sim1025Authorized === 'function') {
    try {
      return !!sim1025Authorized(key);
    } catch (e) {
      return false;
    }
  }
  return false;
}

/** Adds one to a CacheService counter and returns the new count (good enough for rate limits). */
function res27Bump_(key, seconds) {
  var cache = CacheService.getScriptCache();
  var n = (parseInt(cache.get(key), 10) || 0) + 1;
  cache.put(key, String(n), seconds);
  return n;
}

function res27Count_(key) {
  return parseInt(CacheService.getScriptCache().get(key), 10) || 0;
}

/**
 * Uses one of the hour's sign-in and reset answers, and says whether one was left (review,
 * 11/24/2026). Sign-in and the password reset told anyone whether an email has an account, with no
 * limit, so a list of addresses (a gym's members) could be run through them to see who joined. Now
 * every answer they give after the checks that are the same for everyone (blank or malformed input,
 * resets busy, can't send) uses one of RES27_LOOKUPS_PER_HOUR, an email with an account or not,
 * except a sign-in or a new password; past them, an email with none gets the answer one with an
 * account would, and failed answers all take RES27_EVEN_ANSWER_MS (res27EvenOut_). With the
 * sign-up hint's own allowance, that slows a list down to about 240 addresses an hour; it doesn't
 * stop one outright. An account still shows itself to someone who locks it out, has its owner sent a
 * code, or signs up with its email while sign-ups are open (a new email makes a real sign-up). The
 * Log gets one row the hour they run out, so a "my code never came" can be explained.
 */
function res27LookupAllowed_() {
  var n = res27Bump_('res27:lk:' + res27HourKey_(), 3700);
  if (n === RES27_LOOKUPS_PER_HOUR + 1) {
    try {
      res27Log_('(sign-in)', 'Lookup limit reached', 'Sign-in and password-reset answers used up this hour (' + RES27_LOOKUPS_PER_HOUR + '): until the hour ends, an email with no account is answered as if it had one. A mistyped email then hears "That password doesn’t match" or waits for a code that never comes.');
    } catch (ignore) {}
  }
  return n <= RES27_LOOKUPS_PER_HOUR;
}

/** This hour (or the one `now` is in) in Mountain time: the rate-limit counters' key. */
function res27HourKey_(now) {
  return Utilities.formatDate(new Date(now || res27Now_()), RES27_TZ, 'yyyy-MM-dd-HH');
}

// The answers sign-in and the reset code give after looking the email up (res27EvenOut_).
var RES27_EVENED_CODES = ['no_account', 'bad_password', 'locked', 'too_many', 'expired', 'bad_code'];

/**
 * Runs a sign-in or a reset code (`work`) and holds any answer it gives after looking the email up
 * until RES27_EVEN_ANSWER_MS after `t0`, writes included, so how long it took says nothing about
 * whether the email has an account (second review, 11/24/2026). Successes aren't held.
 */
function res27EvenOut_(t0, work) {
  try {
    return work();
  } catch (err) {
    if (err && err.res27 && RES27_EVENED_CODES.indexOf(err.code) >= 0) {
      try { SpreadsheetApp.flush(); } catch (ignore) {}
      var wait = t0 + RES27_EVEN_ANSWER_MS - Date.now();
      if (wait > 0) Utilities.sleep(Math.min(wait, RES27_EVEN_ANSWER_MS));
      // Shows in the Apps Script project's Executions: if it ever does, raise RES27_EVEN_ANSWER_MS.
      else console.warn('res27 even-out overran by ' + (-wait) + ' ms (' + err.code + ')');
    }
    throw err;
  }
}

/* ================================================================ the sheet ==== */

function res27Book_() {
  if (RES27_REQ_.book) return RES27_REQ_.book;
  var id = res27Prop_(RES27_SHEET_PROP);
  if (!id) res27Fail_('The Resolutions app is not set up yet. Please check back soon.', 'not_setup');
  RES27_REQ_.book = SpreadsheetApp.openById(id);
  return RES27_REQ_.book;
}

function res27Sheet_(tabKey) {
  RES27_REQ_.sheets = RES27_REQ_.sheets || {};
  if (RES27_REQ_.sheets[tabKey]) return RES27_REQ_.sheets[tabKey];
  var sheet = res27Book_().getSheetByName(RES27_TABS[tabKey].name);
  if (!sheet) throw new Error('Missing tab: ' + RES27_TABS[tabKey].name);
  RES27_REQ_.sheets[tabKey] = sheet;
  return sheet;
}

function res27Headers_(tabKey) {
  RES27_REQ_.headers = RES27_REQ_.headers || {};
  if (RES27_REQ_.headers[tabKey]) return RES27_REQ_.headers[tabKey];
  var sheet = res27Sheet_(tabKey);
  var lastColumn = Math.max(1, sheet.getLastColumn());
  var headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  RES27_REQ_.headers[tabKey] = headers;
  return headers;
}

function res27Col_(tabKey, header) {
  var col = res27Headers_(tabKey).indexOf(header) + 1;
  if (!col) throw new Error('Missing column "' + header + '" on ' + RES27_TABS[tabKey].name);
  return col;
}

function res27RowObject_(headers, values, rowNumber) {
  var row = { _row: rowNumber };
  headers.forEach(function (h, i) {
    if (h) row[h] = values[i];
  });
  return row;
}

/**
 * The first row whose `header` cell matches `value` (trimmed, any case), or null. The whole row is
 * read after the match, so it re-checks that cell and looks again if the sheet moved in between.
 */
function res27FindRow_(tabKey, header, value) {
  var want = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  if (!want) return null;
  var sheet = res27Sheet_(tabKey);
  var headers = res27Headers_(tabKey);
  var col = res27Col_(tabKey, header);
  for (var attempt = 0; attempt < 3; attempt++) {
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return null;
    var column = sheet.getRange(2, col, lastRow - 1, 1).getValues();
    var at = -1;
    for (var i = 0; i < column.length; i++) {
      if (String(column[i][0]).trim().toLowerCase() === want) {
        at = i;
        break;
      }
    }
    if (at < 0) return null;
    var rowNumber = at + 2;
    var row = res27RowObject_(headers, sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0], rowNumber);
    if (String(row[header]).trim().toLowerCase() === want) return row;
  }
  throw new Error('Rows on ' + RES27_TABS[tabKey].name + ' kept moving while looking for ' + value);
}

/** Before writing to a row by number: make sure it still holds what it held when it was read. */
function res27AssertRow_(tabKey, rowNumber, header, value) {
  var cell = res27Sheet_(tabKey).getRange(rowNumber, res27Col_(tabKey, header)).getValue();
  if (String(cell).trim().toLowerCase() !== String(value).trim().toLowerCase()) {
    res27Fail_('The sheet was just rearranged. Please try again.', 'busy');
  }
}

function res27AllRows_(tabKey) {
  var sheet = res27Sheet_(tabKey);
  var headers = res27Headers_(tabKey);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  return values.map(function (cells, i) {
    return res27RowObject_(headers, cells, i + 2);
  });
}

function res27AppendRow_(tabKey, obj) {
  var sheet = res27Sheet_(tabKey);
  var headers = res27Headers_(tabKey);
  var row = headers.map(function (h) {
    return Object.prototype.hasOwnProperty.call(obj, h) ? res27SafeCell_(obj[h]) : '';
  });
  sheet.appendRow(row);
  return sheet.getLastRow();
}

/** Writes only the named cells of one row, so nothing else on it (like Kevin's Team) is touched. */
function res27UpdateRow_(tabKey, rowNumber, obj) {
  var sheet = res27Sheet_(tabKey);
  Object.keys(obj).forEach(function (h) {
    sheet.getRange(rowNumber, res27Col_(tabKey, h)).setValue(res27SafeCell_(obj[h]));
  });
}

function res27Log_(who, what, detail) {
  var sheet = res27Sheet_('log');
  sheet.appendRow([new Date(res27Now_()), res27SafeCell_(String(who || '')), res27SafeCell_(String(what || '')), res27SafeCell_(String(detail || '').slice(0, 2000))]);
}

/* ================================================================ settings & content ==== */

function res27Settings_() {
  if (RES27_REQ_.settings) return RES27_REQ_.settings;
  var cache = CacheService.getScriptCache();
  var hit = cache.get('res27:settings');
  if (hit) {
    RES27_REQ_.settings = JSON.parse(hit);
    return RES27_REQ_.settings;
  }
  var out = {};
  RES27_SETTINGS_DEFAULTS.forEach(function (r) {
    out[r[0]] = r[1];
  });
  var values = res27Sheet_('settings').getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    var key = String(values[i][0]).trim();
    if (!key) continue;
    var value = values[i][1];
    out[key] = res27IsDate_(value) ? Utilities.formatDate(value, RES27_TZ, 'yyyy-MM-dd') : value;
  }
  cache.put('res27:settings', JSON.stringify(out), 60);
  RES27_REQ_.settings = out;
  return out;
}

/** A comma-separated coach list (a gym's Coaches cell) as names, in the order typed. */
function res27Coaches_(text) {
  return String(text || '')
    .split(',')
    .map(function (c) {
      return res27CleanText_(c, 40);
    })
    .filter(Boolean);
}

/** The style ('tee', 'tank', 'crop') a Shirt cell names, '' for anything else. */
function res27ShirtKey_(label) {
  return Object.keys(RES27_SHIRTS).filter(function (key) {
    return RES27_SHIRTS[key] === String(label || '');
  })[0] || '';
}

/** The sizes a style comes in at a gym (1.17.0): one doing T-Shirts only has its own shirt. */
function res27SizesFor_(gym, shirt) {
  return RES27_SIZES[gym.teeOnly ? 'teeOnly' : shirt];
}

/** Refuses a size that style isn't made in, saying which ones are. */
function res27CheckSize_(gym, shirt, size) {
  var sizes = res27SizesFor_(gym, shirt);
  if (sizes.indexOf(size) < 0) res27Fail_('Choose your ' + RES27_SHIRTS[shirt] + ' size: ' + sizes.join(', ') + '.', 'size');
}

/**
 * A gym's Assistant Coaches cell (1.16.0): { teams: { Riley: ['Avery B', 'Blake C'] }, unknown }, each
 * head coach spelled as in the gym's Coaches. A line for each head coach with their assistants after a
 * colon ("Riley: Avery B, Blake C"), or on the lines under the name, as Kevin lists them ("Team Riley",
 * "Avery B", "Blake C"). unknown: anyone there as a head coach who isn't in Coaches, and names with no
 * head coach before them; the sign-up leaves both out.
 */
function res27Assistants_(text, coaches) {
  var teams = {};
  var unknown = [];
  var head = null; // whose assistants come next; '' after a head coach who isn't in Coaches
  String(text || '').split(/[\r\n;]+/).forEach(function (line) {
    line.split(',').forEach(function (part, i) {
      var m = /^([^:=]*)[:=](.*)$/.exec(part);
      var name = res27CleanText_(m ? m[1] : part, 60);
      var key = name.toLowerCase().replace(/^team\s+/, '');
      var found = coaches.filter(function (c) {
        return c.toLowerCase() === key;
      })[0] || '';
      // A name before a colon is a head coach. So is one that starts a line and is in Coaches, or says Team.
      if (name && (m || (!i && (found || /^team\s/i.test(name))))) {
        head = found;
        if (!found) unknown.push(name);
        name = '';
      }
      var assistant = res27CleanText_(m ? m[2] : name, 40);
      if (!assistant) return;
      if (head === null) unknown.push(assistant);
      else if (head && (teams[head] = teams[head] || []).indexOf(assistant) < 0) teams[head].push(assistant);
    });
  });
  return { teams: teams, unknown: unknown };
}

/* ---------------------------------------------------------------------------- gyms ---- */

function res27Alnum_(value) {
  return String(value === null || value === undefined ? '' : value).toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * A gym's id from what someone typed (Participants Gym column, live.js, a Days video label): the
 * id, the short name or the full name, any case or spacing ("okc", "OKC", "Koda OKC"; "Iron View",
 * "ironview"; "Koda CrossFit Tulsa" too). '' for blank or for anything else.
 */
function res27GymId_(value) {
  var key = res27Alnum_(value);
  if (!key) return '';
  var bare = key.replace(/^koda(?:crossfit)?/, '');
  for (var i = 0; i < RES27_GYMS.length; i++) {
    var g = RES27_GYMS[i];
    var names = [res27Alnum_(g.id), res27Alnum_(g.short), res27Alnum_(g.name)];
    if (names.indexOf(key) >= 0 || (bare && names.indexOf(bare) >= 0)) return g.id;
  }
  return '';
}

function res27GymDef_(id) {
  for (var i = 0; i < RES27_GYMS.length; i++) if (RES27_GYMS[i].id === id) return RES27_GYMS[i];
  return RES27_GYMS[0];
}

/** A price typed as 99, "99" or "$99". 0 when blank or not a price. */
function res27Price_(value) {
  var n = Number(String(value === null || value === undefined ? '' : value).replace(/[^0-9.]/g, ''));
  return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

/**
 * A Spouse Discount cell as a percent: "50%", "50" and 0.5 (a "50%" typed into a number cell) are
 * all 50. 0 when blank, or not between 0 and 100 (100% off isn't a discount Kevin would give).
 */
function res27Percent_(value) {
  var n = Number(String(value === null || value === undefined ? '' : value).replace(/[^0-9.]/g, ''));
  if (!isFinite(n) || n <= 0) return 0;
  if (n < 1) n = n * 100;
  return n < 100 ? Math.round(n * 100) / 100 : 0;
}

/** Dollars as people write them: $99, or $49.50 when there are cents. */
function res27Money_(n) {
  var v = Math.round((Number(n) || 0) * 100) / 100;
  return '$' + (v % 1 ? v.toFixed(2) : String(v));
}

/**
 * What a sign-up at a gym owes (1.9.0, 12/5/2026): a remote spot is the gym's Remote Price, a
 * member's the gym's Member Price (0 at a gym that takes nothing from members), and a spouse who
 * takes the gym's Spouse Discount pays that much less, to the cent. Test accounts owe nothing.
 */
function res27PriceFor_(gym, type, spouse) {
  var base = type === 'Remote' ? gym.remotePrice : type === 'Member' ? gym.memberPrice : 0;
  if (!base) return 0;
  if (spouse && gym.spouseDiscount) return Math.round(base * (100 - gym.spouseDiscount)) / 100;
  return base;
}

/** What the Payment column says for a member who owes something: the gym's Member Billing system. */
function res27MemberBilling_(gym) {
  return gym.memberBilling || 'Gym account';
}

/**
 * What a row's Paid cell says, read the same way by the app, the summary and every re-price
 * (1.9.0 review, 12/5/2026): 'paid' (TRUE, yes, paid, ✓), 'owed' (blank, or a plain no: FALSE, an
 * unticked checkbox, no, 0, unpaid), 'none' (n/a on a row with no Price: the app's own "nothing
 * owed", which a gym move or a type change may re-price; a Remote row with it still owes, since a
 * remote spot always costs something), or 'settled' (anything else Kevin typed:
 * comp, a date, a note, or n/a next to a Price). A settled row is his call: it isn't listed to
 * charge, a move doesn't re-price it, and the app shows nothing to pay.
 */
function res27PaidState_(paid, price) {
  if (res27Truthy_(paid)) return 'paid';
  var t = paid === null || paid === undefined || paid === false ? '' : String(paid).trim().toLowerCase();
  if (!t || /^(false|no|n|0|unpaid|not paid|not yet)$/.test(t)) return 'owed';
  if (t === 'n/a' && !res27Price_(price)) return 'none';
  return 'settled';
}

/**
 * The spouse discount a row really has: the spouse it named, while its gym offers a discount and
 * the row owes something. The name stays on the row through a move to a gym without one, so a move
 * back gets the discount again; until then nothing calls it a discount. '' otherwise.
 */
function res27SpouseFor_(p, gym) {
  return p.spouse && gym.spouseDiscount && res27Price_(p.price) ? p.spouse : '';
}

/**
 * The gym's card checkout link for someone who owes `price`: its Card URL for the full remote price,
 * its Spouse Card URL (1.11.0) for the spouse price, since a checkout charges its own amounts. Anyone
 * else (a spouse at a gym with no Spouse Card URL, a Price Kevin typed) gets a secure link by email
 * instead, as at a gym with no Card URL yet. '' when there's no link to use.
 */
function res27CardUrlFor_(gym, price) {
  var due = res27Price_(price);
  if (!due || due === gym.remotePrice) return gym.cardUrl || '';
  return due === res27PriceFor_(gym, 'Remote', true) ? gym.cardSpouseUrl || '' : '';
}

/**
 * Which price to choose, when the gym's checkout page has both on it (the same link in Card URL and
 * Spouse Card URL, 1.11.0: Iron View's Zen Planner event lists $99 and $49.50): " (choose the $49.50
 * price at checkout)". '' when there's nothing to choose, or no link for what they owe.
 */
function res27CardPick_(gym, price) {
  return res27CardUrlFor_(gym, price) && gym.cardUrl === gym.cardSpouseUrl
    ? ' (choose the ' + res27Money_(res27Price_(price) || gym.remotePrice) + ' price at checkout)' : '';
}

/**
 * A gym's Late Pay From as it's used (1.20.0): { day: 'yyyy-mm-dd' or '', problem: what's wrong with it,
 * '' when nothing is }. "1/11/2026" typed for January 2027 would put the late links on at once, before
 * their page takes sign-ups: a day more than RES27_CLOSE_EARLIEST before Day 1 is taken for that and
 * isn't used, as with registration_close (res27CloseDate_). One after the challenge is kept, and named.
 */
function res27LateFrom_(typed, cfg) {
  if (!String(typed || '').trim()) return { day: '', problem: '' };
  var day = res27ParseDateKey_(typed);
  if (!day) return { day: '', problem: 'Late Pay From isn’t a date, so the late links never start: write it like 2027-01-11.' };
  var dates = res27ProgramDates_(cfg, null);
  if (res27DiffDays_(day, dates.start) > RES27_CLOSE_EARLIEST) {
    return { day: '', problem: 'Late Pay From says ' + day + ', long before the challenge starts, so the late links never start: check the year.' };
  }
  if (day > res27AddDays_(dates.start, dates.length - 1)) {
    return { day: day, problem: 'Late Pay From says ' + day + ', after the challenge ends, so the late links never start in time: check the date.' };
  }
  return { day: day, problem: '' };
}

/**
 * Whether a gym's late links are the ones in use today (1.20.0): it has a Pay Link, a Late Pay Link and
 * a Late Pay From, and it's that day or later by the gym's own clock (never Mountain time, the phone's
 * date or preview_today: PushPress opens and closes its pages on the real day).
 */
function res27PayLate_(gym) {
  return !!(gym.payLink && gym.payLateLink && gym.payLateFrom) && res27GymNow_(gym).date >= gym.payLateFrom;
}

/**
 * A gym's PushPress links before (late false) or from (late true) its Late Pay From (1.20.0):
 * { full, spouse }, each '' when there's none. No spouse link at a gym with no Spouse Discount. Late,
 * never the early spouse link: its page may have stopped taking sign-ups.
 */
function res27PayLinks_(gym, late) {
  if (!gym.payLink) return { full: '', spouse: '' };
  return {
    full: late ? gym.payLateLink : gym.payLink,
    spouse: gym.spouseDiscount > 0 ? (late ? gym.payLateSpouseLink : gym.paySpouseLink) : '',
  };
}

/**
 * The gym's PushPress link for someone of `type` who owes `price` (1.10.0 design review), by the
 * amount, since a PushPress page charges its own fixed one, as res27CardUrlFor_ does for a card
 * checkout: the full link for the gym's own price for the type (Member Price, Remote Price), the
 * spouse link (1.20.0) for its spouse price. Anyone else (a Price Kevin typed, a spouse with no spouse
 * link) hears the gym will send them a PushPress link for what they owe: ''. late: true or false for
 * the links from or before the gym's Late Pay From; today's when not given.
 */
function res27PayLinkFor_(gym, type, price, late) {
  var due = res27Price_(price);
  if (!due || !gym.payLink) return '';
  var links = res27PayLinks_(gym, late === undefined ? res27PayLate_(gym) : late);
  // The full price first: with no Spouse Discount the two prices are the same.
  if (due === res27PriceFor_(gym, type, false)) return links.full;
  return gym.spouseDiscount > 0 && due === res27PriceFor_(gym, type, true) ? links.spouse : '';
}

/**
 * What's wrong with a gym's spouse and late pay cells (1.20.0), a sentence each, for the summary and
 * gym-set's warning. [] when there's nothing wrong, or all four are blank. A late period with no Late
 * Spouse Pay Link isn't a problem: Norman's late page tells spouses to ask the gym.
 */
function res27PayLinkIssues_(gym) {
  var typed = gym.payCells;
  var filled = Object.keys(typed).filter(function (h) {
    return typed[h];
  });
  var links = { 'Spouse Pay Link': gym.paySpouseLink, 'Late Pay Link': gym.payLateLink, 'Late Spouse Pay Link': gym.payLateSpouseLink };
  var spouseLinks = ['Spouse Pay Link', 'Late Spouse Pay Link'].filter(function (h) {
    return links[h];
  });
  var out = [];
  if (!filled.length) return out;
  if (!gym.payLink) out.push(gym.short + ' has no working Pay Link, so people there don’t pay in PushPress and these aren’t used: ' + filled.join(', ') + '.');
  Object.keys(links).forEach(function (h) {
    if (typed[h] && !links[h]) out.push(h + ' isn’t a clean PushPress link, so it isn’t used.');
  });
  var lateFrom = res27LateFrom_(typed['Late Pay From'], res27Settings_());
  if (lateFrom.problem) out.push(lateFrom.problem);
  if (gym.payLateFrom && !gym.payLateLink) out.push('Late Pay From is set, but ' + gym.short + ' has no working Late Pay Link, so nothing changes that day.');
  if (gym.payLateLink && !gym.payLateFrom) out.push('Late Pay Link is set, but ' + gym.short + ' has no working Late Pay From, so it’s never used.');
  if (gym.payLateSpouseLink && !(gym.payLateLink && gym.payLateFrom)) out.push('Late Spouse Pay Link is never used until ' + gym.short + ' has both a Late Pay Link and a Late Pay From.');
  if (!gym.spouseDiscount) {
    spouseLinks.forEach(function (h) {
      out.push(h + ' is set, but ' + gym.short + ' has no Spouse Discount, so nobody owes the spouse price and it’s never used.');
    });
  }
  spouseLinks.forEach(function (h) {
    var same = [['Pay Link', gym.payLink], ['Late Pay Link', gym.payLateLink]].filter(function (full) {
      return full[1] === links[h];
    }).map(function (full) {
      return full[0];
    });
    if (same.length) out.push(h + ' is the same link as ' + same.join(' and ') + ', so a spouse would be sent to the full-price page.');
  });
  return out;
}

/** A gym's PushPress links for the summary (1.20.0), or null when its spouse and late cells are all blank. */
function res27PayLinksSummary_(gym) {
  var any = Object.keys(gym.payCells).some(function (h) {
    return gym.payCells[h];
  });
  return any ? {
    full: gym.payLink, spouse: gym.paySpouseLink, lateFull: gym.payLateLink, lateSpouse: gym.payLateSpouseLink, lateFrom: gym.payLateFrom,
    late: res27PayLate_(gym), issues: res27PayLinkIssues_(gym),
  } : null;
}

/** Whether a Payment cell says PushPress (any case). */
function res27IsPushPress_(payment) {
  return String(payment || '').trim().toLowerCase() === RES27_PAYMENTS.pushpress.toLowerCase();
}

// The time zones a gym's row can name. Since the daily email runs every hour and goes out once it's
// past email_hour in the gym's own zone, a zone Apps Script quietly read as GMT (a typo like
// "America/Austin" may not throw there) would send each day's email the evening before. So only
// these are taken; anything else is the gym's own zone from RES27_GYMS.
var RES27_TIME_ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];

/** A time zone typed on the Gyms tab, like America/Chicago (any case). '' if it isn't one of RES27_TIME_ZONES. */
function res27ValidTz_(tz) {
  var want = String(tz || '').trim().toLowerCase();
  for (var i = 0; i < RES27_TIME_ZONES.length; i++) {
    if (RES27_TIME_ZONES[i].toLowerCase() === want) return RES27_TIME_ZONES[i];
  }
  return '';
}

/**
 * What setup puts on a gym's row (and what a gym with no row gets): name, city, address and time
 * zone. Iron View's row also takes today's details from Settings, where they lived when Iron View
 * was the only gym. The other gyms start with no payment details and no coaches: Kevin fills them
 * in. Nothing falls back to Iron View's money.
 */
function res27GymSeed_(g, cfg) {
  var iv = g.id === RES27_DEFAULT_GYM;
  var from = function (key) {
    return iv && cfg[key] !== null && cfg[key] !== undefined ? cfg[key] : '';
  };
  return {
    'Gym': g.id,
    'Name': g.name,
    'City': g.city,
    'Address': g.address,
    'Time Zone': g.tz,
    'Contact Email': from('contact_email'),
    'Coaches': from('coaches'),
    'Assistant Coaches': '',
    'Coach Emails': from('coach_emails'),
    // Kevin turns these on per gym (1.10.0): node dev/live.js gym-set, or typed on the tab.
    'One Team': '',
    'T-Shirt Only': '',
    'Venmo': from('venmo'),
    'Zelle': from('zelle'),
    'Card URL': from('card_url'),
    'Spouse Card URL': '',
    'Pay Link': '',
    'Pay Note': '',
    'Spouse Pay Link': '',
    'Late Pay Link': '',
    'Late Spouse Pay Link': '',
    'Late Pay From': '',
    'Remote Price': from('remote_price'),
    // Typed in by each gym (Iron View's with node dev/live.js gym-set, 12/5/2026).
    'Member Price': '',
    'Member Billing': '',
    'Spouse Discount': '',
    'Notes': '',
  };
}

/** The Gyms tab's rows by gym id, as text (cached a minute, like Settings). {} before setup makes the tab. */
function res27GymRows_() {
  if (RES27_REQ_.gymRows) return RES27_REQ_.gymRows;
  var cache = CacheService.getScriptCache();
  var hit = cache.get('res27:gyms');
  var out = hit ? JSON.parse(hit) : null;
  if (!out) {
    out = {};
    if (res27Book_().getSheetByName(RES27_TABS.gyms.name)) {
      res27AllRows_('gyms').forEach(function (r) {
        var id = res27GymId_(r['Gym']);
        if (!id || out[id]) return; // the first row for a gym wins
        var o = {};
        RES27_TABS.gyms.headers.forEach(function (h) {
          var v = r[h];
          // (1.20.0) Late Pay From pasted in as a real date is that day; a date in any other cell is blank.
          if (h === 'Late Pay From' && res27IsDate_(v)) v = res27ParseDateKey_(v);
          // The tab is plain text, and a plain-text cell may keep as a real character the
          // apostrophe res27SafeCell_ puts before '@kevin-schuetz-5 (or one typed by hand), which
          // would break the Venmo link. Taken off here, so it's right either way.
          o[h] = v === null || v === undefined || res27IsDate_(v) ? '' : String(v).trim().replace(/^'(?=[=+\-@])/, '');
        });
        out[id] = o;
      });
    }
    try {
      cache.put('res27:gyms', JSON.stringify(out), 60);
    } catch (e) {}
  }
  RES27_REQ_.gymRows = out;
  return out;
}

/**
 * Every gym with its details from the Gyms tab, in RES27_GYMS order: { list, byId }. Per gym and no
 * fallback to another gym for money: a blank Venmo or Zelle means that way to pay isn't offered
 * there, and a blank Card URL means the card (offered at every gym) has no checkout link yet, so
 * card payers there are emailed a secure link. A blank Remote Price or Contact Email is the one in
 * Settings; a blank Name, City or Time Zone is the gym's own from RES27_GYMS. coachEmails stays on
 * the server. The card links and Pay Link only as clean https links (res27CleanLink_, 1.10.0): anything
 * else is no link. payLinkState says what the Pay Link cell holds for the summary: 'set', 'invalid'
 * (typed, but not a clean PushPress link, so ignored) or ''. payLink is the Pay Link cell's own, and
 * means "this gym takes payment in PushPress"; which link somebody gets today is res27PayLinkFor_'s.
 * payCells: the four 1.20.0 cells as typed, for res27PayLinkIssues_.
 */
function res27Gyms_() {
  if (RES27_REQ_.gyms) return RES27_REQ_.gyms;
  var cfg = res27Settings_();
  var rows = res27GymRows_();
  var byId = {};
  var list = RES27_GYMS.map(function (g) {
    var r = rows[g.id] || res27GymSeed_(g, cfg);
    var cell = function (h) {
      var v = r[h];
      return v === null || v === undefined ? '' : String(v).trim();
    };
    var payLink = res27PayLink_(cell('Pay Link'));
    var coaches = res27Coaches_(cell('Coaches'));
    var gym = {
      id: g.id,
      short: g.short,
      name: res27CleanText_(cell('Name'), 60) || g.name,
      city: res27CleanText_(cell('City'), 60) || g.city,
      address: res27CleanText_(cell('Address'), 160),
      tz: res27ValidTz_(cell('Time Zone')) || g.tz,
      // (Typed wrong, no email can go to it, so the app shows the one the mail does go to: 1.11.0.)
      contactEmail: res27CleanEmail_(cell('Contact Email')) || String(cfg.contact_email || ''),
      coaches: coaches,
      assistants: res27Assistants_(cell('Assistant Coaches'), coaches).teams,
      coachEmails: cell('Coach Emails'),
      venmo: cell('Venmo'),
      zelle: cell('Zelle'),
      cardUrl: res27CleanLink_(cell('Card URL')),
      cardSpouseUrl: res27CleanLink_(cell('Spouse Card URL')),
      payLink: payLink,
      payLinkState: payLink ? 'set' : cell('Pay Link') ? 'invalid' : '',
      payNote: res27CleanText_(cell('Pay Note'), 100),
      paySpouseLink: res27PayLink_(cell('Spouse Pay Link')),
      payLateLink: res27PayLink_(cell('Late Pay Link')),
      payLateSpouseLink: res27PayLink_(cell('Late Spouse Pay Link')),
      payLateFrom: res27LateFrom_(cell('Late Pay From'), cfg).day,
      payCells: {
        'Spouse Pay Link': cell('Spouse Pay Link'),
        'Late Pay Link': cell('Late Pay Link'),
        'Late Spouse Pay Link': cell('Late Spouse Pay Link'),
        'Late Pay From': cell('Late Pay From'),
      },
      oneTeam: res27Truthy_(cell('One Team')),
      teeOnly: res27Truthy_(cell('T-Shirt Only')),
      remotePrice: res27Price_(cell('Remote Price')) || res27Price_(cfg.remote_price) || 99,
      // No fallback to Settings or another gym: blank is "members pay nothing in the app" and "no
      // spouse option" (1.9.0, 12/5/2026).
      memberPrice: res27Price_(cell('Member Price')),
      memberBilling: res27CleanText_(cell('Member Billing'), 40),
      spouseDiscount: res27Percent_(cell('Spouse Discount')),
      mail: g.mail,
    };
    byId[g.id] = gym;
    return gym;
  });
  RES27_REQ_.gyms = { list: list, byId: byId };
  return RES27_REQ_.gyms;
}

/** One gym's details (Iron View for an unknown id). */
function res27Gym_(id) {
  var all = res27Gyms_();
  return all.byId[id] || all.byId[RES27_DEFAULT_GYM];
}

/**
 * The ways to pay a gym offers, in the order the app shows them: its own Venmo and Zelle when it has
 * them, then a card at every gym. Kevin, 11/23/2026: "put a placeholder for the card link, we'll add
 * one later". With the gym's Card URL, card payers get a "Pay $99 by card" button; until then
 * they're told we'll email them a secure link, as Iron View's card payers were before it had one.
 * A gym with a Pay Link (1.10.0, Kevin 12/8/2026) takes only its PushPress.
 */
function res27GymPayments_(gym) {
  if (gym.payLink) return ['pushpress'];
  var out = [];
  if (gym.venmo) out.push('venmo');
  if (gym.zelle) out.push('zelle');
  out.push('card');
  return out;
}

/** A coach ranking fits a gym when every coach in it is one of that gym's. */
function res27RankingFits_(coaches, gym) {
  return (coaches || []).every(function (c) {
    return gym.coaches.indexOf(c) >= 0;
  });
}

/**
 * A link into the app from an email: site_url, with ?gym=<id> for every gym but Iron View (the
 * app's own look), so the page opens in the gym's colors even before signing in, then the #/route.
 */
function res27SiteLink_(cfg, gymId, route, query) {
  var site = String(cfg.site_url || '');
  if (!site) return '';
  var q = [];
  if (query) q.push(query);
  if (gymId && gymId !== RES27_DEFAULT_GYM) q.push('gym=' + encodeURIComponent(gymId));
  if (q.length) site += (site.indexOf('?') >= 0 ? '&' : '?') + q.join('&');
  return site + (route || '');
}

/**
 * The gym's Venmo link, as on the Hyrox pages: opens Venmo with the amount and a note filled in.
 * amount: what this person owes (a spouse's $49.50); the gym's remote price when not given.
 */
function res27VenmoPayUrl_(gym, note, amount) {
  var handle = String(gym.venmo || '').trim().replace(/^@/, '');
  if (!handle) return '';
  var due = res27Price_(amount) || gym.remotePrice || 99;
  return 'https://venmo.com/?txn=pay&audience=private&recipients=' + encodeURIComponent(handle) +
    '&amount=' + encodeURIComponent(due % 1 ? due.toFixed(2) : String(due)) + '&note=' + encodeURIComponent(note || 'Koda Resolutions 2027');
}

/**
 * What the app may know about a gym (never its coaches' email addresses, nor who its add-ons'
 * requests are emailed to). At a gym with a Pay Link its PushPress is the only way to pay (1.10.0,
 * Kevin 12/8/2026), so its Venmo, Zelle and card links stay off the page there. payLink and
 * paySpouseLink (1.20.0) are today's: the late ones from the gym's Late Pay From on, so a page from
 * before 1.20.0 changes over too.
 */
function res27PublicGym_(g) {
  var link = !!g.payLink;
  var payLinks = res27PayLinks_(g, res27PayLate_(g));
  return {
    id: g.id,
    name: g.name,
    short: g.short,
    city: g.city,
    address: g.address,
    coaches: g.coaches.slice(),
    assistants: g.assistants,
    venmo: link ? '' : g.venmo,
    zelle: link ? '' : g.zelle,
    cardUrl: link ? '' : g.cardUrl,
    cardSpouseUrl: link ? '' : g.cardSpouseUrl,
    remotePrice: g.remotePrice,
    contactEmail: g.contactEmail,
    memberPrice: g.memberPrice,
    memberBilling: g.memberBilling,
    spouseDiscount: g.spouseDiscount,
    payLink: payLinks.full,
    paySpouseLink: payLinks.spouse,
    payNote: g.payNote,
    oneTeam: g.oneTeam,
    teeOnly: g.teeOnly,
    addOns: res27GymAddOns_(g.id).map(res27PublicAddOn_),
  };
}

/**
 * registration_close as it's used: { day: 'yyyy-mm-dd' or '', problem: what's wrong with it, '' when nothing is }.
 * "1/17" typed on the tab in December 2026 is January 2026 to Google Sheets, and would close every gym at once:
 * a day more than RES27_CLOSE_EARLIEST before Day 1 is taken for that, and closes nothing.
 */
function res27CloseDate_(cfg) {
  if (!String(cfg.registration_close || '').trim()) return { day: '', problem: '' };
  var day = res27ParseDateKey_(cfg.registration_close);
  if (!day) return { day: '', problem: 'registration_close isn’t a date like 2027-01-17, so sign-ups won’t close by themselves' };
  if (res27DiffDays_(day, res27Program_(cfg, null, null).start) > RES27_CLOSE_EARLIEST) {
    return { day: '', problem: 'registration_close says ' + day + ', long before the challenge starts, so sign-ups won’t close by themselves. Type it with the year, like 2027-01-17' };
  }
  return { day: day, problem: '' };
}

/**
 * Whether anyone can sign up right now, at any gym: registration_open, and not past registration_close
 * (12/27/2026: its whole day counts, on the app's own clock). A date that can't be read closes
 * nothing, and neither does one long before the challenge (res27CloseDate_); the summary's signUps says so.
 */
function res27SignUpsOpen_(cfg) {
  var last = res27CloseDate_(cfg).day;
  return res27Truthy_(cfg.registration_open) && !(last && res27TodayKey_() > last);
}

function res27PublicConfig_(cfg) {
  var program = res27Program_(cfg, null, null);
  var beta = res27BetaOpen_(cfg);
  var gyms = res27Gyms_();
  var publicGyms = gyms.list.map(function (g) {
    return res27PublicGym_(g);
  });
  var iv = publicGyms.filter(function (g) {
    return g.id === RES27_DEFAULT_GYM;
  })[0];
  return {
    programName: String(cfg.program_name || 'Koda Resolutions 2027'),
    startDate: program.start,
    endDate: program.end,
    lengthDays: program.length,
    registrationOpen: res27SignUpsOpen_(cfg),
    // Each gym's own details. The six keys after it are Iron View's, as before there were gyms, so
    // a page cached from before 11/23/2026 still works.
    gyms: publicGyms,
    remotePrice: iv.remotePrice,
    venmo: iv.venmo,
    zelle: iv.zelle,
    cardUrl: iv.cardUrl,
    coaches: iv.coaches.slice(),
    contactEmail: iv.contactEmail,
    siteUrl: String(cfg.site_url || ''),
    cookbookUrl: String(cfg.cookbook_url || ''),
    // (12/31/2026) The address the daily emails come from ('' when no provider sends them), for the
    // after-sign-up screen's "add it to your contacts".
    mailFrom: res27MailFrom_(cfg),
    shirtChangesUntil: res27ParseDateKey_(cfg.shirt_changes_until) || '',
    sizes: RES27_SIZES,
    sleepChoices: RES27_SLEEP_CHOICES,
    finisherChoices: RES27_FINISHER_CHOICES,
    mobilityChoices: RES27_MOBILITY_CHOICES,
    skillChoices: RES27_SKILL_CHOICES,
    points: RES27_POINTS,
    // The beta test's dates, for the beta link's landing page (null when there's no beta). With
    // everyone (beta_everyone), every sign-up joins it, so the landing page shows it to everyone.
    beta: beta ? { start: beta.start, end: res27AddDays_(beta.start, beta.length - 1), days: beta.length, everyone: res27Truthy_(cfg.beta_everyone) } : null,
  };
}

/**
 * The beta test from Settings: a practice run that Test accounts go through on the real dates,
 * Day 1 on beta_start. Null when beta_start is blank (or isn't a date).
 */
function res27Beta_(cfg) {
  var start = res27ParseDateKey_(cfg.beta_start);
  if (!start) return null;
  return { start: start, length: Math.max(1, Math.min(42, parseInt(cfg.beta_days, 10) || 7)) };
}

/**
 * The beta test while people can still join it, through its last day. After that the beta link
 * signs people up for the real challenge, even if beta_start is never cleared (Test accounts
 * keep their beta calendar until it is).
 */
function res27BetaOpen_(cfg) {
  var beta = res27Beta_(cfg);
  return beta && res27TodayKey_() <= res27AddDays_(beta.start, beta.length - 1) ? beta : null;
}

/**
 * The 2026 video a day's plan reuses, from "2026 Video (not shown)": a YouTube link, or the video
 * id at the start of the cell ("AbCdEfGhIjK 'Day 1- 2026…' - re-record…"). Only the beta shows it.
 */
function res27StandInId_(cell) {
  var text = String(cell || '').trim();
  var m = /^([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/.exec(text);
  return res27YouTubeId_(text) || (m ? m[1] : '');
}

/** Day content keyed by day number, from the Days tab (cached a minute). */
function res27DaysContent_() {
  if (RES27_REQ_.days) return RES27_REQ_.days;
  var cache = CacheService.getScriptCache();
  var hit = cache.get('res27:days');
  if (hit) {
    RES27_REQ_.days = JSON.parse(hit);
    return RES27_REQ_.days;
  }
  var out = {};
  res27AllRows_('days').forEach(function (r) {
    var n = parseInt(r['Day'], 10);
    if (!n) return;
    out[n] = {
      week: parseInt(r['Week'], 10) || Math.ceil(n / 7),
      theme: res27CleanText_(r['Week Theme'], 80),
      title: res27CleanText_(r['Title'], 120),
      video: String(r['Video URL'] || '').trim().slice(0, 2000),
      category: res27CleanText_(r['Category'], 60),
      about: String(r['About'] || '').trim().slice(0, 1200),
      action: String(r['Action Item'] || '').trim().slice(0, 600),
      bonus: res27CleanText_(r['Bonus Task'], 160),
      bonusPoints: Math.max(0, Math.min(20, parseInt(r['Bonus Points'], 10) || RES27_POINTS.bonus)),
      presenter: res27CleanText_(r['Presenter'], 60),
      standIn: res27StandInId_(r['2026 Video (not shown)']),
    };
  });
  try {
    cache.put('res27:days', JSON.stringify(out), 60);
  } catch (e) {
    /* too big for the cache: fine, it's read each request */
  }
  RES27_REQ_.days = out;
  return out;
}

/**
 * One or more videos from the Video URL cell: a link per line, optionally "Label: link" or
 * "Label | link". Six at most, unless `all` (res27VideosFor_ picks a gym's lines out of them first).
 */
function res27ParseVideos_(cell, all) {
  var list = String(cell || '')
    .split(/\n+/)
    .map(function (line) {
      line = line.trim();
      if (!line) return null;
      var label = '';
      var url = line;
      var m = /^(.{1,60}?)\s*(?:\||:)\s*(https?:\/\/\S+)$/.exec(line);
      if (m) {
        label = m[1].trim();
        url = m[2].trim();
      }
      if (!/^https?:\/\//i.test(url)) return null;
      return { label: label, url: url, youtube: res27YouTubeId_(url) };
    })
    .filter(Boolean);
  return all ? list.slice(0, 40) : list.slice(0, 6);
}

/**
 * A day's videos for one gym. Kevin, 11/23/2026: same videos for all gyms, but they "might have
 * some slightly different ones". A line whose label names a gym ("OKC: link", "Koda Tulsa | link",
 * "OKC Fat Loss: link", "OKC, Tulsa: link") belongs to the gyms it names only: for their people it
 * replaces the day's shared lines (unlabeled and goal versions), keeping the rest of its label
 * ("Fat Loss") as its own version, and nobody else sees it. A gym with no line of its own gets the
 * shared ones. (Before the review a label had to be a gym's name and nothing else, so "OKC Fat
 * Loss" reached every gym.)
 */
function res27VideosFor_(cell, gymId) {
  var mine = gymId || RES27_DEFAULT_GYM;
  var own = [];
  var shared = [];
  res27ParseVideos_(cell, true).forEach(function (v) {
    var named = v.label ? res27VideoLabel_(v.label) : null;
    if (!named || !named.gyms.length) shared.push(v);
    else if (named.gyms.indexOf(mine) >= 0) own.push({ label: named.label, url: v.url, youtube: v.youtube });
  });
  return (own.length ? own : shared).slice(0, 6);
}

/**
 * The gyms a Video URL label names, wherever in the label (a gym's id, short or full name, 1 to 3
 * words, or its Name on the Gyms tab), and the label without them: "OKC Fat Loss" is { gyms:
 * ['okc'], label: 'Fat Loss' }, "Iron View & OKC" is both gyms with no label, "Fat Loss" names none.
 * Gyms joined by a hyphen or dash count too ("OKC-Tulsa", "OKC – Tulsa"; the 11/24/2026 review found
 * those shown at every gym), and a dash between two words of the rest stays ("OKC Fat-Loss" is
 * OKC's "Fat-Loss"). Any gym name counts, so there's no "not" form: "Not OKC" is OKC's.
 */
function res27VideoLabel_(label) {
  // Each word with what joined it to the one before (spaces, a dash, a comma), for the rest's label.
  var text = String(label || '');
  var words = [];
  var gaps = [];
  var re = /[^\s,&\/+;\-–—]+/g;
  var m;
  var end = 0;
  while ((m = re.exec(text))) {
    words.push(m[0]);
    gaps.push(text.slice(end, m.index));
    end = m.index + m[0].length;
  }
  // A gym renamed on the Gyms tab ("Koda Austin") is known by that name too.
  var names = res27Gyms_().list.map(function (g) {
    var key = res27Alnum_(g.name);
    return { id: g.id, key: key, bare: key.replace(/^koda(?:crossfit)?/, '') };
  });
  var byName = function (text) {
    var key = res27Alnum_(text);
    for (var n = 0; n < names.length; n++) {
      if (key && (key === names[n].key || (names[n].bare.length >= 3 && key === names[n].bare))) return names[n].id;
    }
    return '';
  };
  var gyms = [];
  var rest = []; // indexes of the words that aren't a gym's name
  var i = 0;
  while (i < words.length) {
    var hit = '';
    var size = 1;
    for (var k = Math.min(3, words.length - i); k >= 1; k--) {
      var name = words.slice(i, i + k).join(' ');
      hit = res27GymId_(name) || byName(name);
      if (hit) {
        size = k;
        break;
      }
    }
    if (hit && gyms.indexOf(hit) < 0) gyms.push(hit);
    if (!hit) rest.push(i);
    i += size;
  }
  if (!gyms.length) return { gyms: [], label: text.trim() };
  // What's left is that version's own label; joining words ("OKC and Tulsa", "OKC only") aren't one.
  // Two words that stood side by side keep the dash between them ("Fat-Loss"); others get a space.
  var kept = rest.filter(function (n) {
    return !/^(?:and|only)$/i.test(words[n]);
  });
  var out = '';
  kept.forEach(function (n, j) {
    if (j) {
      var gap = kept[j - 1] === n - 1 ? gaps[n].replace(/[,&\/+;]+/g, ' ').replace(/\s+/g, ' ') : ' ';
      out += gap.trim() ? gap : ' ';
    }
    out += words[n];
  });
  return { gyms: gyms, label: out };
}

function res27YouTubeId_(url) {
  var m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(String(url));
  return m ? m[1] : '';
}

/**
 * The first day that can still be filled in or changed (Kevin, 11/11/2026): each challenge week
 * (7 days from Day 1, Monday–Sunday) stays open until midnight on the first day after it, the
 * Monday. Kevin pulls the scores then and tallies them Tuesday morning. So on a week's first day
 * last week is still open; from its second day on, only this week.
 */
function res27OpenFrom_(start, today) {
  var yesterday = res27DiffDays_(start, today) - 1;
  if (yesterday < 0) return start;
  return res27AddDays_(start, Math.floor(yesterday / 7) * 7);
}

/** "Monday" for a yyyy-MM-dd key. */
function res27WeekdayName_(key) {
  return Utilities.formatDate(new Date(res27KeyToUtc_(key) + 12 * 3600000), 'UTC', 'EEEE');
}

/** 1 (Monday) to 7 (Sunday) for a yyyy-MM-dd key. */
function res27Weekday_(key) {
  return ((new Date(res27KeyToUtc_(key)).getUTCDay() + 6) % 7) + 1;
}

/* ---- the walkthrough (1.13.0) ---- */

// Kevin, 12/11/2026: "I'd like to show a video tour of signing up and a sample first week." A sign-up
// with Settings' tour_email plus +tour is a walkthrough account: Type Test on the sheet (so it's
// in no count, charge list or standings, and purge-tests clears it), while the app shows it as the
// Member or Remote participant it signed up as. Its App Data Setup keeps tour: { as, day, payment,
// spouse }. day 0 is the real date (what people see before Day 1); 1 to 7 is that day of the
// challenge's first week, with the days before it filled in (tourDay). Nothing it does emails
// anyone but its own address.
var RES27_TOUR_DAYS = 7;
// What each filled-in day missed (by answer key, whichever of them are on the list), so the sample
// week looks like a good, real one: Day 3 is a perfect 10. Finishers, skill work and mobility are done
// on each of their days (1.14.0 and 1.15.0: they're on the list like any other habit).
var RES27_TOUR_MISSED = [['sleep'], ['nutrition:snack'], [], ['workout'], ['hydration', 'nutrition:m3'], ['sleep', 'nutrition:m3']];
// Day 6 finds the day before it not filled in, to show the Overdue card and catching up.
var RES27_TOUR_OVERDUE = 5;
// The sample standings: made-up teams, each a little above or below its gym's number.
var RES27_TOUR_TEAMS = [['Granite', 0.4, 9], ['Summit', 0.1, 10], ['Timber', -0.1, 10], ['River', -0.4, 9]];
var RES27_TOUR_MY_TEAM = 'Summit';
var RES27_TOUR_GYMS = { ironview: [8.3, 38], okc: [8.2, 24], native: [8.4, 22], norman: [8, 18], downtown: [8.1, 17], tulsa: [8.5, 38] };

/** Whether an address is one of Settings' tour_email addresses with +tour (+tour2, +tour-b…) before the @. */
function res27IsTourEmail_(cfg, email) {
  return String(cfg.tour_email || '').split(/[\s,;]+/).some(function (part) {
    var base = res27CleanEmail_(part.replace(/[<>]/g, '')).replace(/\+tour[^@]*@/, '@');
    var at = base.indexOf('@');
    if (at < 1) return false;
    var name = base.slice(0, at) + '+tour';
    return String(email || '').indexOf(name) === 0 && String(email).slice(String(email).indexOf('@')) === base.slice(at);
  });
}

/** Someone's walkthrough: { as: 'Member' or 'Remote', day: 0 to 7, payment, spouse }, or null when they aren't one. */
function res27TourOf_(type, setup) {
  var t = type === 'Test' && setup ? setup.tour : null;
  if (!t || typeof t !== 'object') return null;
  return {
    as: t.as === 'Remote' ? 'Remote' : 'Member',
    day: Math.max(0, Math.min(RES27_TOUR_DAYS, parseInt(t.day, 10) || 0)),
    payment: String(t.payment || ''),
    spouse: res27CleanText_(t.spouse, 60),
  };
}

/**
 * A walkthrough account as the app shows it: the type it signed up as and what that owes at its gym,
 * as for a real sign-up. In the sample week it's paid, on a team and with a coach (its first pick, or
 * the gym's first), since everyone has those by Day 1. Anyone else comes back as they are.
 */
function res27TourPerson_(p) {
  var t = p.tour;
  if (!t) return p;
  var gym = res27Gym_(p.gym);
  var price = res27PriceFor_(gym, t.as, !!t.spouse);
  var picks = (p.setup && p.setup.coaches) || [];
  return Object.assign({}, p, {
    type: t.as,
    price: price,
    spouse: price ? t.spouse : '',
    payment: !price ? '' : gym.payLink ? RES27_PAYMENTS.pushpress : t.as === 'Member' ? res27MemberBilling_(gym) : t.payment || RES27_PAYMENTS.card,
    paid: t.day ? 'TRUE' : '',
    team: res27TeamOf_(p) || (t.day ? RES27_TOUR_MY_TEAM : ''),
    coach: p.coach || (t.day ? picks[0] || gym.coaches[0] || '' : ''),
  });
}

/**
 * The days before the one a walkthrough goes to, scored as any saved day is. A day finished on camera
 * stays as it was left (was: the history so far); a half-done one keeps its answers, and the rest of
 * it gets the sample ones, so nothing is overdue that isn't meant to be.
 */
function res27TourHistory_(person, program, content, cfg, was) {
  var history = {};
  var isMeal = function (u) {
    return String(u[0]).indexOf('nutrition:') === 0;
  };
  for (var n = 1; n < person.tour.day; n++) {
    var date = res27AddDays_(program.start, n - 1);
    var mine = was && was[date] && was[date].u && was[date].u.length && was[date].a && Object.keys(was[date].a).length ? was[date] : null;
    if (n === RES27_TOUR_OVERDUE && person.tour.day === n + 1) continue; // (blank, however he gets there)
    var units = mine ? mine.u : res27UnitsOf_(res27Checklist_(person, res27DayPublic_(n, program, content, cfg, person.gym)));
    var answers = Object.assign({}, mine ? mine.a : {});
    var left = units.filter(function (u) {
      return answers[u[0]] !== 1 && answers[u[0]] !== 0;
    });
    // (Finished: a Yes or No on every everyday habit. Meals are checkboxes, so an empty one is an answer.)
    if (mine && !left.some(function (u) {
      return Number(u[2]) === 0 && !isMeal(u);
    })) {
      history[date] = mine;
      continue;
    }
    var mealsDone = units.some(function (u) {
      return isMeal(u) && answers[u[0]] === 1;
    });
    var missed = RES27_TOUR_MISSED[n - 1] || [];
    left.forEach(function (u) {
      if (isMeal(u)) {
        if (!mealsDone && missed.indexOf(u[0]) < 0) answers[u[0]] = 1;
      } else answers[u[0]] = missed.indexOf(u[0]) < 0 ? 1 : 0;
    });
    history[date] = { a: answers, u: units };
    history[date] = res27Entry_(units, answers, res27Shortfall_(history, program, date, units), 0, mine ? mine.x : null);
  }
  return history;
}

/**
 * tourDay { day: 0 to 7 } (walkthrough accounts only): the day the app shows them from now on, on any
 * phone. The days before it are filled in (res27TourHistory_), and it starts with nothing checked,
 * however often it's picked: Day 1 is a fresh start. Reply: { ok, me }.
 */
function res27TourDay_(d, auth) {
  if (!auth.person.tour) res27Fail_('That’s only for a walkthrough account.', 'forbidden');
  var day = Number(d.day);
  if (!(day >= 0 && day <= RES27_TOUR_DAYS && Math.floor(day) === day)) res27Fail_('Pick a day from 1 to ' + RES27_TOUR_DAYS + ', or 0 for before Day 1.', 'day');
  var cfg = res27Settings_();
  var content = res27DaysContent_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    RES27_REQ_.headers = {};
    var person = res27LoadPerson_(auth.id);
    if (!person || !person.appRow || !person.tour) res27Fail_('Please sign in again.', 'auth');
    person.setup.tour.day = day;
    person.tour.day = day;
    var program = res27Program_(cfg, person, d.today);
    res27TrimWas_(person.setup, program);
    var history = res27TourHistory_(person, program, content, cfg, person.history);
    var totals = res27Totals_(history, program);
    var now = new Date(res27Now_());
    res27AssertRow_('appdata', person.appRow, 'ID', person.id);
    res27UpdateRow_('appdata', person.appRow, { 'Setup': res27SetupJson_(person.setup, person.id), 'History': res27HistoryJson_(history, person.id), 'Updated': now });
    res27AssertRow_('participants', person.row, 'ID', person.id);
    res27UpdateRow_('participants', person.row, { 'Points': totals.points, 'Days Logged': totals.days, 'Last Seen': now });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  RES27_REQ_ = {};
  return { ok: true, me: res27Bootstrap_(res27LoadPerson_(auth.id), d.today) };
}

/** The sample standings for a day of the walkthrough, in the leaderboard's own shape (sample: true, so the app says what they are). */
function res27TourBoard_(person, program) {
  var gyms = res27Gyms_();
  var days = person.tour.day - 0.5; // everyone has logged the days before, and half have logged today
  var pts = function (rate) {
    return Math.round(rate * days * 10) / 10;
  };
  var rate = RES27_TOUR_GYMS[person.gym] || RES27_TOUR_GYMS[RES27_DEFAULT_GYM];
  var mine = res27TeamName_(res27TourPerson_(person).team).replace(/^team\s+/i, '');
  var teams = (res27Gym_(person.gym).oneTeam ? [[mine, 0, rate[1]]] : RES27_TOUR_TEAMS.map(function (t) {
    return t[0] === RES27_TOUR_MY_TEAM ? [mine, t[1], t[2]] : t;
  })).map(function (t) {
    return { key: person.gym + ':' + res27TeamKey_(t[0]), name: t[0], people: t[2], overall: pts(rate[0] + t[1]), week: pts(rate[0] + t[1]) };
  });
  return {
    ok: true,
    board: {
      teams: teams,
      gyms: RES27_GYMS.map(function (g) {
        var r = RES27_TOUR_GYMS[g.id];
        return { id: g.id, name: gyms.byId[g.id].name, short: g.short, people: r[1], overall: pts(r[0]), week: pts(r[0]), withheld: false };
      }).sort(function (a, b) {
        return b.overall - a.overall;
      }),
      week: 1,
      weeks: Math.ceil(program.length / 7),
      weekFrom: program.start,
      weekTo: res27AddDays_(program.start, 6),
      minPeople: RES27_BOARD_MIN_PEOPLE,
      updated: res27Now_(),
      sample: true,
    },
    myTeam: person.gym + ':' + res27TeamKey_(mine),
    myGym: person.gym,
  };
}

/**
 * Day 1 and the length of someone's own challenge: while a beta test is set, Test accounts go through
 * it instead (never a walkthrough, which shows the challenge itself).
 */
function res27ProgramDates_(cfg, person) {
  var beta = person && person.type === 'Test' && !person.tour ? res27Beta_(cfg) : null;
  return {
    beta: beta,
    start: beta ? beta.start : res27ParseDateKey_(cfg.start_date) || '2027-01-11',
    length: beta ? beta.length : Math.max(1, Math.min(120, parseInt(cfg.length_days, 10) || 42)),
  };
}

function res27Program_(cfg, person, clientToday) {
  // While a beta test is set, Test accounts go through it instead, on the real dates.
  var dates = res27ProgramDates_(cfg, person);
  var beta = dates.beta;
  var start = dates.start;
  var length = dates.length;
  var end = res27AddDays_(start, length - 1);
  var serverToday = res27TodayKey_();
  var today = serverToday;
  var asked = res27ParseDateKey_(clientToday);
  if (asked && Math.abs(res27DiffDays_(serverToday, asked)) <= 1) today = asked;
  // preview_today moves every Test account, so it's off while a beta test runs: beta testers are
  // Test accounts too, and they must always be on the real date.
  var tour = person && person.tour ? person.tour : null;
  var preview = beta || tour ? null : res27ParseDateKey_(cfg.preview_today);
  if (person && person.type === 'Test' && preview) today = preview;
  // (1.13.0) A walkthrough is on the day it picked, whatever the date is; on "before Day 1" it's the
  // real date, or the day before Day 1 once the challenge is on.
  if (tour) today = tour.day ? res27AddDays_(start, tour.day - 1) : today < start ? today : res27AddDays_(start, -1);
  var dayNumber = res27DiffDays_(start, today) + 1;
  var phase = dayNumber < 1 ? 'before' : dayNumber > length ? 'after' : 'during';
  // The week locks at midnight Mountain time (when Kevin pulls the scores) or at the phone's own
  // midnight, whichever comes first, so a phone that's a day behind Denver can't reopen last week.
  var lockDay = tour || (person && person.type === 'Test' && preview) ? today : serverToday > today ? serverToday : today;
  var editFrom = res27OpenFrom_(start, lockDay);
  var editTo = today < end ? today : end;
  var program = {
    start: start,
    end: end,
    length: length,
    today: today,
    dayNumber: dayNumber,
    phase: phase,
    week: phase === 'during' ? Math.ceil(dayNumber / 7) : 0,
    editFrom: editFrom,
    editTo: editTo,
    preview: !!(person && person.type === 'Test' && preview),
    beta: !!beta,
  };
  // Only a walkthrough's has this: the day it's showing (0: before Day 1), which puts the day picker in the app.
  if (tour) program.tour = tour.day;
  return program;
}

/**
 * A day's words as they read at a gym (Kevin, 12/27/2026): "your coach" is "a coach at your gym" where
 * the Gyms tab lists no coaches, since nobody there is matched with one. The Days tab keeps one set of
 * words for every gym. (The app does the same with its own: coachWords.)
 */
function res27CoachWords_(text, gym) {
  return gym.coaches.length ? String(text || '') : String(text || '').replace(/\b(y)our coach\b/gi, function (m, y) {
    return (y === 'Y' ? 'A' : 'a') + ' coach at your gym';
  });
}

/** One day as the app shows it to someone at gymId (the videos and "your coach" can differ by gym). */
function res27DayPublic_(n, program, content, cfg, gymId) {
  var date = res27AddDays_(program.start, n - 1);
  var c = content[n] || {};
  var released = date <= program.today;
  var weekday = Utilities.formatDate(new Date(res27KeyToUtc_(date) + 12 * 3600000), 'UTC', 'EEE');
  var day = {
    n: n,
    date: date,
    weekday: weekday,
    week: c.week || Math.ceil(n / 7),
    theme: c.theme || '',
    released: released,
  };
  if (released) {
    day.title = c.title || '';
    day.videos = res27VideosFor_(c.video, gymId);
    // Beta test and the walkthrough: a day with no video yet plays the 2026 video its plan reuses, marked as a stand-in.
    if (!day.videos.length && (program.beta || program.tour) && c.standIn) {
      day.videos = [{ label: '', url: 'https://www.youtube.com/watch?v=' + c.standIn, youtube: c.standIn, standIn: true }];
    }
    day.category = c.category || '';
    var gym = res27Gym_(gymId);
    day.about = res27CoachWords_(c.about, gym);
    day.action = res27CoachWords_(c.action, gym);
    day.bonus = res27CoachWords_(c.bonus, gym);
    day.bonusPoints = c.bonus ? c.bonusPoints || RES27_POINTS.bonus : 0;
    day.presenter = c.presenter || '';
  } else if (res27Truthy_(cfg.show_upcoming_titles)) {
    day.title = c.title || '';
  }
  return day;
}

/* ================================================================ people & setup ==== */

/**
 * A person from their Participants row and App Data row. The JSON on App Data carries the owner's
 * ID; if it doesn't match, nothing is read or written and the mismatch is logged for Kevin.
 */
function res27Person_(row, app) {
  if (!row) return null;
  var id = String(row['ID']).trim();
  var setup = res27ParseJson_(app && app['Setup'], {});
  var history = res27ParseJson_(app && app['History'], {});
  if ((setup.id && String(setup.id) !== id) || (history._id && String(history._id) !== id)) {
    throw new Error('App Data does not match ID ' + id + ' (App Data row ' + (app && app._row) + '). Was the App Data tab sorted? Undo the sort.');
  }
  delete setup.id;
  delete history._id;
  res27FillPicks_(setup); // (1.14.0: someone from before it has no days, areas or habit numbers)
  res27FillOwn_(setup, history);
  var shipTo = res27CellText_(row['Shipping Address']);
  var type = String(row['Type'] || 'Member').trim() || 'Member';
  return {
    row: row._row,
    appRow: app ? app._row : 0,
    id: id,
    first: String(row['First Name'] || ''),
    last: String(row['Last Name'] || ''),
    email: String(row['Email'] || ''),
    type: type,
    // (1.13.0) A walkthrough account (res27TourOf_), null for everyone else.
    tour: res27TourOf_(type, setup),
    payment: String(row['Payment'] || ''),
    paid: row['Paid'],
    // (1.9.0) What they owe, and the spouse named for the spouse discount. 0 / '' on rows from before.
    price: res27Price_(row['Price']),
    spouse: res27CleanText_(row['Spouse'], 60),
    shirt: res27ShirtKey_(row['Shirt']),
    size: String(row['Size'] || ''),
    // (12/27/2026) A remote person's: read through res27PublicPerson_ or with their Type, since a member's isn't used.
    delivery: res27DeliveryKey_(row['Shirt Delivery'], shipTo),
    shipTo: shipTo,
    coach: String(row['Coach'] || ''),
    team: String(row['Team'] || ''),
    status: String(row['Status'] || 'Active'),
    // Blank is Iron View (everyone before 11/23/2026). Something that isn't a gym (a typo) is Iron
    // View too, and the summary lists it (gymCell) so Kevin can fix it.
    gym: res27GymId_(row['Gym']) || RES27_DEFAULT_GYM,
    gymCell: row['Gym'] === null || row['Gym'] === undefined ? '' : String(row['Gym']).trim(),
    dailyEmail: res27DailyOn_(row['Daily Email']),
    // (1.10.0) Read for the PushPress move note (RES27_PUSHPRESS_MOVED); never sent to the app.
    notes: String(row['Notes'] === null || row['Notes'] === undefined ? '' : row['Notes']),
    // (1.12.0) For welcome-resend (res27UnsentWelcomes_); never sent to the app either.
    welcome: String(row['Welcome Email'] === null || row['Welcome Email'] === undefined ? '' : row['Welcome Email']).trim(),
    signedUp: res27Time_(row['Signed Up']),
    setup: setup,
    history: history,
  };
}

/**
 * The team someone is on in the app and the standings (1.10.0, Kevin 12/8/2026: "Downtown, OKC,
 * Norman, Native are one team each"): their Team cell, else, at a gym with One Team on, the gym's
 * short name ("OKC"). Only where Team is read for showing or grouping (the side panel, the
 * leaderboard, the Check-ins and Questions copies); p.team itself stays the cell, so a gym move
 * never reports clearing a team nobody typed, and the Team cell is never written.
 */
function res27TeamOf_(p) {
  if (String(p.team || '').trim()) return p.team;
  var gym = res27Gym_(p.gym);
  return gym.oneTeam ? gym.short : '';
}

/**
 * The Daily Email cell: on only when it's blank (everyone before the column), TRUE, or On / Yes /
 * Y / 1 (any case). Anything else is off, so a stop written in Kevin's own words ("Off (asked
 * 1/20)", "Unsubscribed", "Stop emails") stops it, rather than only a few exact words doing so.
 */
function res27DailyOn_(cell) {
  if (cell === true) return true;
  if (cell === false) return false;
  var text = String(cell === null || cell === undefined ? '' : cell).trim();
  return !text || /^(?:on|yes|y|true|1)$/i.test(text);
}

function res27LoadPerson_(id) {
  // (1.14.0) When their row was read, by the server's own clock (never a test date): a copy built from
  // it carries this as its at, see res27Bootstrap_. (A save reads them again after its write.)
  RES27_REQ_.at = Date.now();
  var row = res27FindRow_('participants', 'ID', id);
  if (!row) return null;
  return res27Person_(row, res27FindRow_('appdata', 'ID', id));
}

function res27AllPeople_() {
  var apps = {};
  res27AllRows_('appdata').forEach(function (a) {
    apps[String(a['ID']).trim()] = a;
  });
  var out = [];
  res27AllRows_('participants').forEach(function (r) {
    if (!String(r['ID']).trim()) return;
    try {
      out.push(res27Person_(r, apps[String(r['ID']).trim()]));
    } catch (e) {
      /* a mismatched row is reported when that person opens the app */
    }
  });
  return out;
}

function res27SetupJson_(setup, id) {
  var o = { id: id };
  Object.keys(setup || {}).forEach(function (k) {
    if (k !== 'id') o[k] = setup[k];
  });
  return JSON.stringify(o);
}

function res27HistoryJson_(history, id) {
  var o = { _id: id };
  Object.keys(history || {}).forEach(function (k) {
    if (res27IsDayKey_(k)) o[k] = history[k];
  });
  return JSON.stringify(o);
}

function res27PublicPerson_(p) {
  var s = p.setup || {};
  var own = s.own || [];
  // (1.9.0) A remote spot, or a member who owes their gym (Iron View: $99 in Zen Planner). paid:
  // nothing more to collect (paid, or settled some other way: comp, a date). payState: the Paid
  // cell as res27PaidState_ reads it, for any Member or Remote row: the app's gym picker says what a
  // move would cost only when the server would re-price it. spouse: the name on the row (a move
  // back to a gym with the discount uses it); spouseApplied: whether it's a discount right now.
  // A remote spot always costs something, so a Remote row's 'none' (n/a with no Price: a Type typed
  // over a member's row) still owes, as in the summary's remoteUnpaid. A member's Price still owed
  // at a gym that doesn't charge members (typed by hand) is the summary's priceCheck, and the app
  // shows no charge for it (paid null); paid or settled, it still shows as such (2nd review, 12/5/2026).
  var state = p.type === 'Member' || p.type === 'Remote' ? res27PaidState_(p.paid, p.price) : null;
  var gym = res27Gym_(p.gym);
  var paid = p.type === 'Remote' ? state !== 'owed' && state !== 'none'
    : p.type === 'Member' && p.price && (gym.memberPrice > 0 || state !== 'owed') ? state !== 'owed' : null;
  return {
    id: p.id,
    first: p.first,
    last: p.last,
    email: p.email,
    type: p.type,
    payment: p.payment,
    paid: paid,
    payState: state,
    price: p.price || 0,
    spouse: p.spouse || '',
    spouseApplied: !!res27SpouseFor_(p, gym),
    shirt: p.shirt,
    size: p.size,
    // (12/27/2026) '' : a remote person who hasn't said yet (Today asks). null: a member, who gets theirs
    // at the gym (one stored from when they were remote isn't shown). shipTo: their own address, to them only.
    delivery: p.type === 'Remote' ? p.delivery : null,
    shipTo: p.type === 'Remote' && p.delivery === 'ship' ? p.shipTo : '',
    coach: p.coach,
    team: res27TeamOf_(p),
    gym: p.gym,
    dailyEmail: p.dailyEmail !== false,
    setup: {
      goal: s.goal || '',
      track: s.track || {},
      plan: s.plan || '',
      planOther: s.planOther || '',
      macros: s.macros || null,
      sleepHours: s.sleepHours || 7,
      proteinG: s.proteinG || 0,
      hydrationOz: s.hydrationOz || 0,
      finishersPerWeek: s.finishersPerWeek || 2,
      finisherDays: s.finisherDays || [],
      skill: s.skill || '',
      skillDays: s.skillDays || [],
      mobility: s.mobility || '',
      mobilityAreas: s.mobilityAreas || [],
      mobilityDays: s.mobilityDays || [],
      // (other: the same habits as plain words, for a page from before 1.14.0.)
      own: own,
      other: own.map(function (h) {
        return h.text;
      }),
      pickDays: res27OurPicks_(s), // some of their days or areas are our guess: the app asks them to pick
      pickSkillDays: res27OurSkillPick_(s), // (1.15.0) their skill days are our guess: on its own, see the top
      coaches: s.coaches || [],
    },
  };
}

function res27Num_(value, min, max) {
  if (value === '' || value === null || value === undefined) return null;
  var n = Number(value);
  if (!isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Validates and normalizes the goal / tracking / follow-up answers. Throws a friendly message.
 * The coach ranking keeps only coaches of the person's gym (none when the gym lists no coaches).
 * old: the setup they have now (none at sign-up), for what the request leaves out (1.14.0).
 */
function res27CleanSetup_(raw, cfg, gym, old) {
  raw = raw || {};
  old = old || {};
  var s = {};
  s.goal = String(raw.goal || '');
  if (!RES27_GOALS[s.goal]) res27Fail_('Pick your main focus for the challenge.');
  s.track = {};
  var rawTrack = raw.track || {};
  RES27_TRACK_KEYS.forEach(function (k) {
    s.track[k] = rawTrack[k] === true;
  });
  if (s.track.nutrition) {
    s.plan = String(raw.plan || '');
    if (!RES27_PLANS[s.plan]) res27Fail_('Choose the nutrition plan you will follow.');
    if (s.plan === 'other') {
      s.planOther = res27CleanText_(raw.planOther, 120);
      if (!s.planOther) res27Fail_('Tell us a little about the nutrition plan you will follow.');
    }
    // (Kevin, 12/27/2026) The Recommended Plan with their own changes, kept where Other's words are. A
    // page from before it, still open on another phone, saves a shirt size without them: they stay.
    if (s.plan === 'modified') {
      var mods = raw.planOther === undefined && old.plan === 'modified' ? old.planOther : raw.planOther;
      s.planOther = res27CleanText_(mods, RES27_MODS_MAX + 1);
      if (s.planOther.length < RES27_MODS_MIN) res27Fail_('Tell us your modifications to the Recommended Plan.');
      if (s.planOther.length > RES27_MODS_MAX) res27Fail_('Keep your modifications to ' + RES27_MODS_MAX + ' characters or fewer.');
    }
    if (s.plan === 'macros') {
      var m = raw.macros || {};
      s.macros = {
        protein: res27Num_(m.protein, 0, 600),
        carbs: res27Num_(m.carbs, 0, 1200),
        fat: res27Num_(m.fat, 0, 400),
        calories: res27Num_(m.calories, 0, 10000),
        wantHelp: m.wantHelp === true,
      };
    }
  }
  if (s.track.sleep) {
    var hours = Number(raw.sleepHours);
    s.sleepHours = RES27_SLEEP_CHOICES.indexOf(hours) >= 0 ? hours : 7;
  }
  if (s.track.protein) {
    var grams = Number(raw.proteinG);
    // (500 since 1.11.0: Muscle Gain's 1.5 g per pound is more than 400 for anyone over 266 lb.)
    if (!isFinite(grams) || grams < 30 || grams > 500) res27Fail_('Set a daily protein goal between 30 and 500 grams.');
    s.proteinG = Math.round(grams);
  }
  if (s.track.hydration) {
    s.hydrationOz = res27Num_(raw.hydrationOz, 0, 400);
    if (!s.hydrationOz || s.hydrationOz < 24) res27Fail_('Set a daily water goal (in ounces).');
  }
  if (s.track.skill) {
    s.skill = res27CleanText_(raw.skill, 60);
    if (!s.skill) res27Fail_('Tell us which skill you want to work on.');
  }
  res27CleanPicks_(s, raw, old);
  res27CleanOwn_(s, raw, old);
  var known = (gym || res27Gym_(RES27_DEFAULT_GYM)).coaches;
  var seen = {};
  s.coaches = res27RawRanking_(raw).filter(function (c) {
    if (known.indexOf(c) < 0 || seen[c]) return false;
    seen[c] = true;
    return true;
  });
  return s;
}

/* ---- finisher, skill work (1.15.0) and mobility days, and habits of their own (1.14.0) ---- */

/**
 * The finisher, skill work and mobility part of a setup being saved. What the request has is checked,
 * and is their own pick. What it leaves out stays as it's stored: a page opened before 1.14.0 knows only how
 * many finishers a week and the mobility words, and its saves (a shirt size, say) must never wipe the
 * days and areas they picked. Another number a week, or other words, is a change they made on that
 * page: those days or areas are worked out again, as our guess. A habit that's off keeps its picks
 * for when it's turned back on. res27FillPicks_ fills in whatever is still missing. Skill days
 * (1.15.0) are only ever sent as days: a page from before them sends none, so they stay as they are.
 */
function res27CleanPicks_(s, raw, old) {
  var ours = {};
  var sent = function (k) {
    return raw[k] !== undefined && raw[k] !== null;
  };
  var keep = function (k) {
    if (!(old[k] || []).length) return;
    s[k] = old[k].slice();
    if (old.ourPick && old.ourPick[k]) ours[k] = true;
  };
  var perWeek = Number(raw.finishersPerWeek);
  if (RES27_FINISHER_CHOICES.indexOf(perWeek) < 0) perWeek = 0;
  if (s.track.finishers && sent('finisherDays')) {
    s.finisherDays = res27CleanDays_(raw.finisherDays);
    if (RES27_FINISHER_CHOICES.indexOf(s.finisherDays.length) < 0) res27Fail_('Pick 1 to 3 days for your finishers.');
  } else if (!s.track.finishers || !perWeek || perWeek === (old.finisherDays || []).length) {
    keep('finisherDays');
  }
  if (s.track.finishers) s.finishersPerWeek = perWeek || 2;

  if (s.track.mobility && sent('mobilityAreas')) {
    var areas = (Array.isArray(raw.mobilityAreas) ? raw.mobilityAreas : []).map(String);
    if (!areas.length || areas.some(function (k) {
      return Object.keys(RES27_MOBILITY).indexOf(k) < 0;
    })) res27Fail_('Pick what you want to loosen up.');
    // (Each once only after that check, when there are four names at most: a request can send any number, review 12/11/2026.)
    areas = areas.filter(function (k, i, all) {
      return all.indexOf(k) === i;
    });
    if (areas.length > RES27_MOBILITY_AREAS) res27Fail_('Pick 1 or 2 areas for your mobility.');
    s.mobilityAreas = areas;
    s.mobility = res27AreasText_(areas);
    // What they had typed before they picked ("Hips"): a page still open from then goes on sending it,
    // and its shirt size mustn't cost them their areas.
    var typed = (old.ourPick || {}).mobilityAreas ? old.mobility : old.mobilityTyped;
    if (typed) s.mobilityTyped = typed;
  } else {
    var words = s.track.mobility ? res27CleanText_(raw.mobility, 60) : old.mobility;
    if (s.track.mobility && !words) res27Fail_('Tell us what mobility you want to work on.');
    if ([old.mobility, old.mobilityTyped].some(function (w) {
      return String(w || '').toLowerCase() === String(words || '').toLowerCase();
    })) {
      if (old.mobility) s.mobility = old.mobility;
      if (old.mobilityTyped) s.mobilityTyped = old.mobilityTyped;
      keep('mobilityAreas');
    } else {
      s.mobility = words;
    }
  }
  if (s.track.mobility && sent('mobilityDays')) {
    s.mobilityDays = res27CleanDays_(raw.mobilityDays);
    if (RES27_MOBILITY_CHOICES.indexOf(s.mobilityDays.length) < 0) res27Fail_('Pick 2 or 3 days for your mobility.');
  } else {
    keep('mobilityDays');
  }
  if (s.track.skill && sent('skillDays')) {
    s.skillDays = res27CleanDays_(raw.skillDays);
    if (RES27_SKILL_CHOICES.indexOf(s.skillDays.length) < 0) res27Fail_('Pick 1 or 2 days for your skill work.');
  } else {
    keep('skillDays');
  }
  if (Object.keys(ours).length) s.ourPick = ours;
  res27FillPicks_(s);
}

/**
 * What a setup has no pick for gets ours, marked in ourPick so the app asks them to choose: the usual
 * days for as many finishers a week as they chose, the areas their mobility words name, Tuesday and
 * Thursday, and Tuesday and Friday for skill work. A sign-up from before 1.14.0 (or 1.15.0, for skill)
 * has none of it, so this runs each time one is read too (it's stored the next time they save).
 */
function res27FillPicks_(s) {
  var t = s.track || {};
  var ours = s.ourPick || {};
  var fill = function (k, value) {
    if ((s[k] || []).length) return;
    s[k] = value;
    ours[k] = true;
    s.ourPick = ours;
  };
  if (t.finishers) fill('finisherDays', (RES27_FINISHER_DAYS[s.finishersPerWeek] || RES27_FINISHER_DAYS[2]).slice());
  if (t.mobility) {
    fill('mobilityAreas', res27AreasFrom_(s.mobility));
    fill('mobilityDays', RES27_MOBILITY_DAYS.slice());
  }
  if (t.skill) fill('skillDays', RES27_SKILL_DAYS.slice());
  if ((s.finisherDays || []).length) s.finishersPerWeek = s.finisherDays.length;
}

/** Whether any of the days or areas on their list are our guess, not their pick (res27FillPicks_). */
function res27OurPicks_(s) {
  var t = s.track || {};
  var ours = s.ourPick || {};
  return !!((t.finishers && ours.finisherDays) || (t.mobility && (ours.mobilityAreas || ours.mobilityDays)));
}

/**
 * Whether their skill days are our guess (1.15.0). Not part of res27OurPicks_: a page from before skill
 * days shows its Pick your days card for that, and its Keep these can't send skill days, so the card
 * would never go.
 */
function res27OurSkillPick_(s) {
  return !!((s.track || {}).skill && (s.ourPick || {}).skillDays);
}

/** The days in a list someone sent (1 Monday to 7 Sunday), in week order, each once. [] if anything in it isn't a day. */
function res27CleanDays_(raw) {
  var days = (Array.isArray(raw) ? raw : []).map(Number);
  if (days.some(function (n) {
    return !(n >= 1 && n <= 7 && Math.floor(n) === n);
  })) return [];
  // (The seven days, each looked for once: a request can send any number, review 12/11/2026.)
  return [1, 2, 3, 4, 5, 6, 7].filter(function (n) {
    return days.indexOf(n) >= 0;
  });
}

/** "Mon, Wed, Fri" */
function res27DaysText_(days) {
  return (days || []).map(function (n) {
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][n - 1];
  }).join(', ');
}

/** "Hips and quads, Shoulders and upper back" (the mobility words kept for pages from before 1.14.0) */
function res27AreasText_(areas) {
  return (areas || []).map(function (k) {
    return RES27_MOBILITY[k];
  }).join(', ');
}

/**
 * "Hips and quads + Shoulders and upper back", the way the app writes two areas (review 12/11/2026).
 * glue: ' + ' on the sheet; for the app, with a no-break space so a line never starts with "+".
 */
function res27AreasShown_(areas, glue) {
  return (areas || []).map(function (k) {
    return RES27_MOBILITY[k];
  }).join(glue);
}

/**
 * The areas in words someone typed before there were any to pick ("Hips and ankles", "Front rack"), in
 * the order written, two at most. Hips if they name none.
 */
function res27AreasFrom_(text) {
  var t = String(text || '').toLowerCase();
  var found = [
    ['shoulders', /shoulder|upper back|thoracic|t-?spine|overhead|front rack|wrist|\blats?\b|\bpecs?\b|chest|neck/],
    ['hips', /\bhips?\b|squat|quad|knee|groin|glute/],
    ['hamstrings', /hamstring|\bhams?\b|\bhamm(?:y|ies)\b/], // ("tight hammies": gym talk for them, review 12/11/2026)
    ['ankles', /ankle|\bcal(f|ves)\b|achilles/],
  ].map(function (x) {
    return { area: x[0], at: t.search(x[1]) };
  }).filter(function (x) {
    return x.at >= 0;
  }).sort(function (a, b) {
    return a.at - b.at;
  }).slice(0, RES27_MOBILITY_AREAS).map(function (x) {
    return x.area;
  });
  return found.length ? found : ['hips'];
}

/**
 * Their own habits in a setup being saved: up to three, without blanks and repeats. A fourth is
 * refused, never cut off without a word. A page opened before 1.14.0 shows and sends only the first
 * one (other[0]): it goes in the first one's place, changed or not, and the others stay. (Any more
 * words in other, which no page of ours sends, are added after them.)
 */
function res27CleanOwn_(s, raw, old) {
  var have = old.own || [];
  var list = [];
  if (s.track.other) {
    var older = raw.own === undefined || raw.own === null;
    var sent = older ? raw.other : raw.own;
    list = res27OneOfEach_((Array.isArray(sent) ? sent : []).map(function (h) {
      return { text: res27CleanText_(h && typeof h === 'object' ? h.text : h, 60) };
    }));
    if (!list.length) res27Fail_('Add the habit you want to track, or turn it off.');
    if (older && have.length) list = res27OneOfEach_([list[0]].concat(have.slice(1), list.slice(1)));
    if (list.length > RES27_OWN_MAX) res27Fail_('Pick up to ' + RES27_OWN_MAX + ' habits of your own.');
    s.other = list.map(function (h) {
      return h.text;
    });
  }
  res27NumberOwn_(s, s.other || [], old);
}

/**
 * Numbers for habits of their own from before they had any (1.14.0): a saved day has the first one's
 * answer under other1, the second one's under other2. ownMax covers every number those days have.
 */
function res27FillOwn_(s, history) {
  if (s.own || !s.track) return;
  var words = s.track.other ? s.other || [] : [];
  var max = words.length;
  Object.keys(history).forEach(function (date) {
    ((history[date] || {}).u || []).forEach(function (u) {
      max = Math.max(max, res27OwnNumber_(u[0]));
    });
  });
  s.own = res27OneOfEach_(words.map(function (text, i) {
    return { n: i + 1, text: String(text) };
  }));
  if (max) s.ownMax = max;
}

/**
 * Numbers for their own habits, since a day's answers are saved under them (other1, other2). A habit
 * gets one the first time its words are seen, and keeps it when the list is reordered, or when it's
 * taken off and put back. Other words never get it: reworded, it's a new habit with no answer yet, so
 * a saved Yes is always for the habit it was tapped on. ownMax is the highest number used, ownPast the
 * habits taken off.
 */
function res27NumberOwn_(s, words, old) {
  var known = (old.ownPast || []).concat(old.own || []);
  var max = known.reduce(function (n, h) {
    return Math.max(n, h.n);
  }, Number(old.ownMax) || 0);
  s.own = words.map(function (text) {
    var was = known.filter(function (h) {
      return res27OwnKey_(h.text) === res27OwnKey_(text);
    })[0];
    if (!was) max += 1;
    return { n: was ? was.n : max, text: text };
  });
  var past = known.filter(function (h) {
    return !s.own.some(function (o) {
      return o.n === h.n;
    });
  }).slice(-RES27_OWN_PAST);
  if (max) s.ownMax = max;
  if (past.length) s.ownPast = past;
}

/** One habit's words the way they're compared: in any case and with any spacing it's the same habit. */
function res27OwnKey_(text) {
  return res27CleanText_(text, 60).trim().toLowerCase();
}

/**
 * A list of habits ({ text }) without the blanks, and only the first of any that are the same. In one
 * pass: a request can send any number, and comparing each with all the ones before it took minutes for
 * a long one, inside the lock that every save waits for (review, 12/11/2026).
 */
function res27OneOfEach_(list) {
  var seen = {};
  return list.filter(function (h) {
    var key = res27OwnKey_(h.text);
    if (!key || seen['=' + key]) return false;
    seen['=' + key] = true;
    return true;
  });
}

/** 2 for other2; 0 for a key that isn't one of their own habits. */
function res27OwnNumber_(key) {
  var m = /^other(\d+)$/.exec(String(key));
  return m ? Number(m[1]) : 0;
}

/**
 * What one of their own habits was called on a saved day: the words saved with it (slot 4), or on a
 * day from before 1.14.0, which has none, the words its number has now. '' for any other unit.
 */
function res27OwnName_(setup, unit) {
  var n = res27OwnNumber_(unit[0]);
  if (!n) return '';
  if (unit[3]) return String(unit[3]);
  var h = (setup.own || []).concat(setup.ownPast || []).filter(function (x) {
    return x.n === n;
  })[0];
  return h ? h.text : '';
}

/**
 * The part of a setup that makes the daily list: which habits are on, and what each of those needs.
 * (Not the goal, the macros or the coaches: changing those changes no list.)
 */
function res27ListPart_(s) {
  var t = s.track || {};
  var part = { track: {} };
  RES27_TRACK_KEYS.forEach(function (k) {
    part.track[k] = t[k] === true;
  });
  [['nutrition', 'plan'], ['nutrition', 'planOther'], ['sleep', 'sleepHours'], ['protein', 'proteinG'], ['hydration', 'hydrationOz'], ['finishers', 'finisherDays'],
    ['skill', 'skill'], ['skill', 'skillDays'], ['mobility', 'mobilityAreas'], ['mobility', 'mobilityDays'], ['other', 'own']].forEach(function (x) {
    if (part.track[x[0]] && s[x[1]] !== undefined) part[x[1]] = s[x[1]];
  });
  return part;
}

/**
 * setup.was for a setup being saved: the ones that were in force before it, oldest first, each with
 * the last day it covered (until). A change counts from the day it's made: a blank day before that,
 * while it can still be filled in, gets the list it had then (res27SetupOn_), also last week on the
 * Monday it stays open and the last week on the Monday after Day 42. Changed twice in a day, the one
 * from before the first change stays. Nothing to keep before Day 1, on it, or once it's all locked.
 */
function res27WasFor_(setup, old, program) {
  res27TrimWas_(old, program);
  var was = (old.was || []).slice();
  var yesterday = res27AddDays_(program.today, -1);
  var open = yesterday >= program.editFrom && program.editFrom <= program.editTo;
  var kept = was.length > 0 && was[was.length - 1].until === yesterday;
  var part = res27ListPart_(old);
  if (open && !kept && JSON.stringify(part) !== JSON.stringify(res27ListPart_(setup))) was.push(Object.assign({ until: yesterday }, part));
  return was;
}

/**
 * Only the setups in was that can still count: one whose days are all locked never makes a list again.
 * Today's list is always the setup's as it is now, so one that still covers today (a change made on a
 * phone in a time zone where it's tomorrow) is cut to yesterday, and one from a day that hasn't come
 * (a Test account's preview_today, a walkthrough going back) is dropped.
 */
function res27TrimWas_(setup, program) {
  if (!setup.was) return;
  var yesterday = res27AddDays_(program.today, -1);
  setup.was = setup.was.filter(function (w) {
    return w.until <= program.today;
  }).map(function (w) {
    return w.until > yesterday ? Object.assign({}, w, { until: yesterday }) : w;
  }).filter(function (w) {
    return w.until >= program.editFrom;
  });
  if (!setup.was.length) delete setup.was;
}

/** The setup in force on a date: the first one in was that still covered it, else the one they have now. */
function res27SetupOn_(setup, date) {
  return (setup.was || []).filter(function (w) {
    return w.until >= date;
  })[0] || setup;
}

/** The coach names a request ranked, cleaned, before checking them against a gym's coaches. */
function res27RawRanking_(raw) {
  return (raw && Array.isArray(raw.coaches) ? raw.coaches : [])
    .map(function (c) {
      return res27CleanText_(c, 40);
    })
    .filter(Boolean);
}

function res27PlanLabel_(s) {
  if (!s.track || !s.track.nutrition) return '';
  if (s.plan === 'other' && s.planOther) return 'Other: ' + s.planOther;
  return RES27_PLANS[s.plan] || '';
}

/** The plan as their checklist shows it: under "Followed my nutrition plan", with their own changes to it. */
function res27PlanSub_(s) {
  return s.plan === 'modified' && s.planOther ? 'Recommended Plan. Your modifications: ' + s.planOther : res27PlanLabel_(s);
}

function res27PlanDetails_(s) {
  if (!s.track || !s.track.nutrition) return '';
  if (s.plan === 'macros' && s.macros) {
    var m = s.macros;
    var parts = [];
    if (m.protein) parts.push('P ' + m.protein + 'g');
    if (m.carbs) parts.push('C ' + m.carbs + 'g');
    if (m.fat) parts.push('F ' + m.fat + 'g');
    if (m.calories) parts.push(m.calories + ' cal');
    if (m.wantHelp) parts.push('WANTS HELP setting macros');
    return parts.join(' · ') || 'No targets yet';
  }
  if (s.plan === 'other' || s.plan === 'modified') return s.planOther || '';
  return '';
}

function res27ChecklistText_(s) {
  var parts = [];
  var t = s.track || {};
  if (t.nutrition) parts.push('Nutrition (' + (RES27_PLANS[s.plan] || '') + ')');
  if (t.workout) parts.push('Workout');
  if (t.sleep) parts.push('Sleep ' + s.sleepHours + 'h');
  if (t.protein) parts.push('Protein ' + s.proteinG + ' g');
  if (t.hydration) parts.push('Water ' + s.hydrationOz + ' oz');
  if (t.finishers) parts.push('Finishers ' + res27DaysText_(s.finisherDays));
  if (t.skill) parts.push('Skill: ' + s.skill + ((s.skillDays || []).length ? ' (' + res27DaysText_(s.skillDays) + ')' : ''));
  if (t.mobility) parts.push('Mobility: ' + res27AreasShown_(s.mobilityAreas, ' + ') + ((s.mobilityDays || []).length ? ' (' + res27DaysText_(s.mobilityDays) + ')' : ''));
  if (t.recovery) parts.push('Recovery');
  if (t.other) (s.own || []).forEach(function (h) {
    parts.push('Other: ' + h.text);
  });
  return parts.join(' · ');
}

/** The readable Participants columns that come from the setup. */
function res27SetupColumns_(s, gym) {
  return {
    'Goal': RES27_GOALS[s.goal] || '',
    'Nutrition Plan': res27PlanLabel_(s),
    'Plan Details': res27PlanDetails_(s),
    'Daily Checklist': res27ChecklistText_(s),
    'Coach Ranking': res27RankingText_(s, gym),
  };
}

/** "1. Maggie  2. Kevin", "No preference", or blank at a gym that lists no coaches (its sign-up skips the step). */
function res27RankingText_(s, gym) {
  var text = (s.coaches || []).map(function (c, i) {
    return i + 1 + '. ' + c;
  }).join('  ');
  if (text) return text;
  return (gym || res27Gym_(RES27_DEFAULT_GYM)).coaches.length ? 'No preference' : '';
}

/* ================================================================ the checklist ==== */

/**
 * The yes/no items for one person on one day, from the setup in force that day (res27SetupOn_). Each
 * item has units: [key, weight, kind, words]. A unit is one yes/no answer; key "item:sub" groups
 * sub-answers under one item (meals). words: the meal, or one of their own habits. kind 0 counts
 * toward the day's score out of 10; kind 2 is the bonus task, added on top of it. (kind 1 is only on
 * days saved before 1.14.0: the weekly finisher, with its goal in slot 4. It counted on the days it
 * was done, and the missed ones against the last day of the week: res27Shortfall_.)
 * Finishers, skill work and mobility are only on the list on the days picked for them, with which of
 * the week's workouts it is (pick; skill work's also has the skill they named, for the app to find its
 * session). A day with no date (the list shown before Day 1) has them all, with their days. A setup
 * from before skill days (1.15.0) kept for a blank day (setup.was) had skill work every day, so it
 * keeps it.
 */
function res27Checklist_(person, day) {
  var dated = !!(day && day.date);
  var s = (person && person.setup) || {};
  if (dated) s = res27SetupOn_(s, day.date);
  var t = s.track || {};
  var finisher = t.finishers && dated ? res27PickOf_(s.finisherDays, day) : null;
  var mobility = t.mobility && dated ? res27PickOf_(s.mobilityDays, day) : null;
  if (mobility) mobility.areas = s.mobilityAreas;
  var skillDaily = t.skill && dated && !Array.isArray(s.skillDays);
  var skill = t.skill && dated && !skillDaily ? res27PickOf_(s.skillDays, day) : null;
  if (skill) skill.skill = s.skill || '';
  var items = [];
  items.push({ id: 'video', label: 'Watched the daily video', sub: day && day.title ? day.title : '', icon: 'play', units: [['video', RES27_POINTS.video, 0]] });
  if (t.nutrition) {
    items.push({
      id: 'nutrition',
      label: 'Followed my nutrition plan',
      sub: res27PlanSub_(s),
      icon: 'plate',
      kind: 'meals',
      units: RES27_MEALS.map(function (m) {
        return ['nutrition:' + m[0], RES27_POINTS.meal, 0, m[1]];
      }),
    });
  }
  if (t.workout) items.push({ id: 'workout', label: 'Daily workout', sub: 'Koda Workout, run, bike, swim, walk, hike, sports…', icon: 'dumbbell', units: [['workout', RES27_POINTS.workout, 0]] });
  if (t.sleep) items.push({ id: 'sleep', label: 'Slept ' + (s.sleepHours || 7) + '+ hours', sub: 'Time in bed', icon: 'moon', units: [['sleep', RES27_POINTS.sleep, 0]] });
  if (t.protein) items.push({ id: 'protein', label: 'Hit ' + (s.proteinG || 0) + ' g of protein', sub: 'Your daily minimum', icon: 'protein', units: [['protein', RES27_POINTS.protein, 0]] });
  if (t.hydration) items.push({ id: 'hydration', label: 'Drank ' + (s.hydrationOz || 0) + ' oz of water', sub: '', icon: 'drop', units: [['hydration', RES27_POINTS.hydration, 0]] });
  if (finisher || (t.finishers && !dated)) {
    items.push({ id: 'finisher', label: 'Finisher', sub: dated ? '' : res27DaysText_(s.finisherDays), icon: 'bolt', units: [['finisher', RES27_POINTS.finisher, 0]], pick: finisher || undefined });
  }
  if (skill || skillDaily || (t.skill && !dated)) {
    var skillDays = dated ? '' : res27DaysText_(s.skillDays);
    items.push({ id: 'skill', label: 'Skill work', sub: [s.skill || '', skillDays].filter(String).join(' · '), icon: 'target', units: [['skill', RES27_POINTS.skill, 0]], pick: skill || undefined });
  }
  if (mobility || (t.mobility && !dated)) {
    items.push({ id: 'mobility', label: 'Mobility', sub: res27AreasShown_(s.mobilityAreas, '\u00a0+ ') + (dated ? '' : ' · ' + res27DaysText_(s.mobilityDays)), icon: 'stretch', units: [['mobility', RES27_POINTS.mobility, 0]], pick: mobility || undefined });
  }
  if (t.recovery) items.push({ id: 'recovery', label: 'Recovery session', sub: 'Cold plunge, sauna, massage or similar', icon: 'recovery', units: [['recovery', RES27_POINTS.recovery, 0]] });
  if (t.other) {
    (s.own || []).forEach(function (h) {
      items.push({ id: 'other' + h.n, label: h.text, sub: '', icon: 'star', units: [['other' + h.n, RES27_POINTS.other, 0, h.text]] });
    });
  }
  if (day && day.bonus) {
    var bp = day.bonusPoints || RES27_POINTS.bonus;
    items.push({ id: 'bonus', label: day.bonus, sub: 'Today only · +' + bp + ' bonus point' + (bp === 1 ? '' : 's'), icon: 'spark', bonus: true, units: [['bonus', bp, 2]] });
  }
  return items;
}

/**
 * Which of the week's workouts a day gets, from the days picked for them: { w: the challenge week,
 * i: 1 for the week's first, of: how many a week }; null on any other day. The app takes the workout
 * itself from it (assets/programs.js). Counted from the start of the challenge week: a Monday, though
 * a beta can start on any day.
 */
function res27PickOf_(days, day) {
  var weekday = res27Weekday_(day.date);
  if (!days || days.indexOf(weekday) < 0) return null;
  var nth = 0;
  for (var back = 0; back <= (day.n - 1) % 7; back++) {
    if (days.indexOf(((weekday - back + 6) % 7) + 1) >= 0) nth += 1;
  }
  return { w: Math.ceil(day.n / 7), i: nth, of: days.length };
}

/**
 * What gets saved with a day: [key, weight, kind], and for one of their own habits its words, so the
 * day always shows the right name.
 */
function res27UnitsOf_(items) {
  var units = [];
  items.forEach(function (item) {
    item.units.forEach(function (u) {
      var unit = [u[0], Number(u[1]) || 0, Number(u[2]) || 0];
      if (res27OwnNumber_(u[0])) unit.push(String(u[3]));
      units.push(unit);
    });
  });
  return units;
}

/** A saved day's units follow the Days tab's current bonus for that day (added, changed or removed). */
function res27SyncBonus_(units, day) {
  var out = (units || []).filter(function (u) {
    return u[0] !== 'bonus';
  });
  if (day && day.bonus) out.push(['bonus', day.bonusPoints || RES27_POINTS.bonus, 2]);
  return out;
}

/**
 * A day's score out of 10: 10 x (weight answered yes) / (weight on the list), to one decimal.
 * kind 0 units always count, kind 2 (the bonus) goes on top. done/of count the kind 0 items, so
 * "4 of 6 done" ignores the bonus. Only on days saved before 1.14.0: kind 1 (the weekly finisher)
 * counts when it's done, and shortfall (missed finishers x their weight, last day of a week only) is
 * added to the list.
 */
function res27Score_(units, answers, shortfall) {
  var items = {};
  var earned = 0;
  var max = 0;
  var bonus = 0;
  (units || []).forEach(function (u) {
    var itemId = String(u[0]).split(':')[0];
    var weight = Number(u[1]) || 0;
    var kind = Number(u[2]) || 0;
    var yes = answers[u[0]] === 1;
    if (!items[itemId]) items[itemId] = { all: true, kind: kind };
    if (!yes) items[itemId].all = false;
    if (kind === 2) {
      if (yes) bonus += weight;
      return;
    }
    if (kind === 1) {
      if (yes) {
        earned += weight;
        max += weight;
      }
      return;
    }
    max += weight;
    if (yes) earned += weight;
  });
  max += Math.max(0, Number(shortfall) || 0);
  var done = 0;
  var of = 0;
  Object.keys(items).forEach(function (id) {
    if (items[id].kind) return;
    of += 1;
    if (items[id].all) done += 1;
  });
  var score = max ? Math.round((earned / max) * 100) / 10 : 0;
  return { done: done, of: of, earned: earned, max: max, score: score, bonus: bonus, points: Math.round((score + bonus) * 10) / 10 };
}

/** The last day of the challenge week that date falls in ('' if the final week is cut short). */
function res27WeekEnd_(program, date) {
  var n = res27DiffDays_(program.start, date) + 1;
  if (n < 1) return '';
  var last = Math.ceil(n / 7) * 7;
  return last <= program.length ? res27AddDays_(program.start, last - 1) : '';
}

/**
 * On the last day of a week: finishers short of that day's weekly goal, times their weight. Only a day
 * saved before 1.14.0 has a goal (slot 4 of its finisher), so it's 0 for every list made since.
 */
function res27Shortfall_(history, program, date, units) {
  if (res27WeekEnd_(program, date) !== date) return 0;
  var f = (units || []).filter(function (u) {
    return u[0] === 'finisher';
  })[0];
  var goal = f ? Number(f[3]) || 0 : 0;
  if (!goal) return 0;
  var done = 0;
  for (var i = 0; i < 7; i++) {
    var e = history[res27AddDays_(date, -i)];
    if (e && e.a && e.a.finisher === 1) done += 1;
  }
  return Math.max(0, goal - done) * (Number(f[1]) || 0);
}

/** Whether a saved day has the weekly finisher from before 1.14.0 (kind 1). */
function res27OldFinisher_(units) {
  return (units || []).some(function (u) {
    return u[0] === 'finisher' && Number(u[2]) === 1;
  });
}

/** units with u added in its usual place on the list. */
function res27PutUnit_(units, u) {
  var order = ['video', 'nutrition', 'workout', 'sleep', 'protein', 'hydration', 'finisher', 'skill', 'mobility', 'recovery', 'other', 'bonus'];
  var place = function (x) {
    return order.indexOf(String(x[0]).split(':')[0].replace(/\d+$/, ''));
  };
  var before = units.filter(function (x) {
    return place(x) <= place(u);
  });
  var after = units.filter(function (x) {
    return place(x) > place(u);
  });
  return before.concat([u], after);
}

/**
 * A Yes to a finisher, skill work (1.15.0) or mobility always stays (1.14.0). One done on a day whose
 * list doesn't have it (they moved their days after doing it, or a page opened before there were days
 * sent it) goes on that day's list: { units, x }, where x says which are there only for their Yes.
 * When it isn't a Yes any more it's off the list again: a No only counts on one of its days. x: the
 * saved day's, if it has one. said: the day's answers by key.
 */
function res27KeepYes_(units, x, said) {
  var out = { units: units, x: [] };
  ['finisher', 'skill', 'mobility'].forEach(function (key) {
    var mine = function (u) {
      return u[0] === key;
    };
    if (out.units.some(mine)) {
      if ((x || []).indexOf(key) < 0) return; // it's on that day's list anyway
      out.units = out.units.filter(function (u) {
        return !mine(u);
      });
    }
    if (said[key] !== 1) return;
    out.units = res27PutUnit_(out.units, [key, RES27_POINTS[key], 0]);
    out.x.push(key);
  });
  return out;
}

/** The answers that count on a list: the Yes (1) or No (0) said to each thing on it, if there is one. */
function res27AnswersFor_(units, said) {
  var answers = {};
  units.forEach(function (u) {
    if (said[u[0]] === 1 || said[u[0]] === 0) answers[u[0]] = said[u[0]];
  });
  return answers;
}

/** The saved form of a day. p (score + bonus) is what totals add up. x: see res27KeepYes_. */
function res27Entry_(units, answers, shortfall, time, x) {
  var sc = res27Score_(units, answers, shortfall);
  var entry = { a: answers, u: units, d: sc.done, n: sc.of, s: sc.score, b: sc.bonus, p: sc.points, e: sc.earned, m: sc.max, f: shortfall || 0, t: time || res27Now_() };
  if (x && x.length) entry.x = x;
  return entry;
}

/** A saved day as the app gets it (without x, which only the server needs). */
function res27PublicEntry_(e) {
  return { a: e.a || {}, u: e.u || [], d: e.d || 0, n: e.n || 0, s: e.s || 0, b: e.b || 0, p: e.p || 0, e: e.e || 0, m: e.m || 0, f: e.f || 0, t: e.t || 0 };
}

/** Points (daily scores plus bonuses) and days logged, counting only real days inside the challenge. */
function res27Totals_(history, program) {
  var points = 0;
  var days = 0;
  Object.keys(history || {}).forEach(function (date) {
    if (!res27IsDayKey_(date)) return;
    if (program && (date < program.start || date > program.end)) return;
    var e = history[date];
    if (!e || !e.a || !Object.keys(e.a).length) return;
    points += Number(e.p) || 0;
    days += 1;
  });
  return { points: Math.round(points * 10) / 10, days: days };
}

function res27AnswersText_(items, answers) {
  return items
    .map(function (item) {
      if (item.kind === 'meals') {
        var yes = item.units.filter(function (u) {
          return answers[u[0]] === 1;
        }).length;
        // Meals are checkboxes since 11/12: unchecked means not on plan, so always a count ("Meals 0/4").
        return 'Meals ' + yes + '/' + item.units.length;
      }
      var a = answers[item.units[0][0]];
      var mark = a === 1 ? '✓' : a === 0 ? '✗' : '–';
      var name = item.id === 'video' ? 'Video' : item.id === 'bonus' ? 'Bonus' : item.label;
      return name + ' ' + mark;
    })
    .join(' · ');
}

/**
 * The items of a saved day, from its own units: what was on the list that day, named as in the setup
 * in force then (simple names for what isn't in it any more). One of their own habits has the words it
 * was saved with. A finisher, skill work or mobility done on a day that isn't one of its days is just
 * that, with no workout (no pick).
 */
function res27ItemsForUnits_(person, day, units) {
  var current = {};
  res27Checklist_(person, day).forEach(function (item) {
    current[item.id] = item;
  });
  var names = { video: 'Watched the daily video', nutrition: 'Followed my nutrition plan', workout: 'Daily workout', sleep: 'Sleep', protein: 'Protein goal', hydration: 'Hydration', finisher: 'Finisher', skill: 'Skill work', mobility: 'Mobility', recovery: 'Recovery session', bonus: 'Bonus task' };
  var icons = { video: 'play', nutrition: 'plate', workout: 'dumbbell', sleep: 'moon', protein: 'protein', hydration: 'drop', finisher: 'bolt', skill: 'target', mobility: 'stretch', recovery: 'recovery', bonus: 'spark' };
  var meals = {};
  RES27_MEALS.forEach(function (m) {
    meals['nutrition:' + m[0]] = m[1];
  });
  var seen = {};
  var items = [];
  units.forEach(function (u) {
    var id = String(u[0]).split(':')[0];
    if (seen[id]) return;
    seen[id] = true;
    var old = res27OldFinisher_([u]); // (it keeps the weekly goal it was saved with, slot 4)
    var name = res27OwnName_(person.setup || {}, u);
    var item = old ? { label: 'Finisher workout', sub: u[3] ? 'Goal: ' + u[3] + ' a week · counts on the days you do one' : '', icon: icons.finisher }
      : current[id] || { label: names[id] || 'Habit', sub: '', icon: icons[id] || 'star', kind: id === 'nutrition' ? 'meals' : undefined, bonus: id === 'bonus' || undefined };
    items.push({ id: id, label: name || item.label, sub: item.sub, icon: item.icon, kind: item.kind, bonus: item.bonus, pick: item.pick, units: units.filter(function (v) {
      return String(v[0]).split(':')[0] === id;
    }).map(function (v) {
      var words = old ? v[3] : name || meals[v[0]];
      return words ? [v[0], v[1], v[2], words] : [v[0], v[1], v[2]];
    }) });
  });
  return items;
}

/** The checklist for every day people can still edit, from the saved snapshot when there is one. */
function res27EditableChecklists_(person, program, content, cfg) {
  var out = {};
  if (program.phase === 'before') return out;
  for (var date = program.editFrom; date <= program.editTo; date = res27AddDays_(date, 1)) {
    var n = res27DiffDays_(program.start, date) + 1;
    if (n < 1 || n > program.length) continue;
    var day = res27DayPublic_(n, program, content, cfg, person.gym);
    var saved = person.history[date];
    out[date] = saved && saved.u && saved.u.length ? res27ItemsForUnits_(person, day, res27SyncBonus_(saved.u, day)) : res27Checklist_(person, day);
  }
  return out;
}

function res27PublicHistory_(person, program) {
  var out = {};
  Object.keys(person.history || {}).forEach(function (date) {
    if (!res27IsDayKey_(date)) return;
    if (program && (date < program.start || date > program.end)) return;
    if (person.history[date]) out[date] = res27PublicEntry_(person.history[date]);
  });
  return out;
}

/* ================================================================ bootstrap ==== */

function res27Bootstrap_(person, clientToday) {
  var cfg = res27Settings_();
  var program = res27Program_(cfg, person, clientToday);
  res27TrimWas_(person.setup, program);
  var content = res27DaysContent_();
  var gym = res27Gym_(person.gym);
  var shown = res27TourPerson_(person); // (a walkthrough as the real sign-up it stands for; anyone else as they are)
  var days = [];
  for (var n = 1; n <= program.length; n++) days.push(res27DayPublic_(n, program, content, cfg, person.gym));
  var checklists = res27EditableChecklists_(person, program, content, cfg);
  return {
    // addOns (1.10.0): their add-on requests, newest first: [{ key, gym, name, price, at }].
    person: Object.assign(res27PublicPerson_(shown), { askToCoach: !!res27CoachEmail_(gym.coachEmails, shown.coach), addOns: res27MyAddOns_(person) }),
    program: program,
    config: res27PublicConfig_(cfg),
    days: days,
    history: res27PublicHistory_(person, program),
    checklists: checklists,
    preview: program.phase === 'before' ? res27Checklist_(person, { title: '', bonus: '' }) : null,
    finishers: [], // (1.14.0: they're on the checklist now. A page from before lists the Finishers tab's rows when there are any.)
    totals: res27Totals_(person.history, program),
    // (Never at a gym with a Pay Link: its PushPress is the only way to pay there, 1.10.0.)
    payUrl: shown.type === 'Remote' && !gym.payLink ? res27VenmoPayUrl_(gym, 'Koda Resolutions 2027 - ' + person.first + ' ' + person.last, shown.price) : '',
    serverTime: res27Now_(),
    // (1.14.0) When their row was read for this copy, by the server's own clock (after a save's write,
    // in a save's reply: see res27LoadPerson_): the app keeps the newer of two copies, whichever comes
    // back first (review 12/11/2026).
    at: RES27_REQ_.at || Date.now(),
  };
}

/* ================================================================ auth ==== */

function res27Auth_(token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 4) res27Fail_('Please sign in again.', 'auth');
  var payload = parts.slice(0, 3).join('.');
  if (res27Sign_(payload) !== parts[3]) res27Fail_('Please sign in again.', 'auth');
  var issued = parseInt(parts[2], 36);
  if (!issued || res27Now_() - issued > RES27_TOKEN_MAX_DAYS * 86400000) res27Fail_('Please sign in again.', 'auth');
  // A phone still signed in to an account that's gone (beta and test accounts are deleted after the
  // beta) is told so, instead of a sign-in that then says there's no such account.
  var gone = 'This account no longer exists (beta and test accounts are deleted after the beta). Sign up again to join the challenge.';
  var acct = res27FindRow_('accounts', 'ID', parts[0]);
  if (!acct) res27Fail_(gone, 'auth');
  if (String(Number(acct['Token Version']) || 1) !== parts[1]) res27Fail_('Please sign in again.', 'auth');
  // An account with no Participants row wasn't purged (the purge takes both): signing in again
  // leads to "We couldn't find your sign-up… we'll fix it", not to a sign-up that starts over.
  var person = res27LoadPerson_(parts[0]);
  if (!person) res27Fail_('Please sign in again.', 'auth');
  if (/removed/i.test(person.status)) res27Fail_('This account is no longer active. Questions? Email ' + res27Gym_(person.gym).contactEmail + '.', 'inactive');
  return { acct: acct, person: person, id: parts[0] };
}

function res27TouchSeen_(person) {
  var cache = CacheService.getScriptCache();
  var key = 'res27:seen:' + person.id;
  if (cache.get(key)) return;
  cache.put(key, '1', 1800);
  res27AssertRow_('participants', person.row, 'ID', person.id);
  res27UpdateRow_('participants', person.row, { 'Last Seen': new Date(res27Now_()) });
}

/* ================================================================ public actions ==== */

function res27ConfigAction_(d) {
  return { ok: true, config: res27PublicConfig_(res27Settings_()) };
}

function res27EmailStatus_(d) {
  var email = res27LookupEmail_(d.email);
  if (!email) return { ok: true, valid: false, exists: false };
  // valid: whether a sign-up would take it; exists: an account has it (even one from before the
  // stricter check). Each answer uses one of the hour's RES27_EMAIL_HINTS_PER_HOUR (review,
  // 11/24/2026); past them, exists is null (not known): the sign-up still says so when it's sent,
  // so all that's lost is the early hint.
  var valid = !!res27CleanEmail_(email);
  if (res27Bump_('res27:eh:' + res27HourKey_(), 3700) > RES27_EMAIL_HINTS_PER_HOUR) return { ok: true, valid: valid, exists: null };
  return { ok: true, valid: valid, exists: !!res27FindRow_('accounts', 'Email', email) };
}

/**
 * Whether a sign-up for an email that's signed up already is the same one sent again (Kevin,
 * 12/27/2026): the same password, for an account made in the last RES27_REPEAT_MINUTES. A phone that
 * lost its signal on the last step never heard that it worked, and was then told the email is taken.
 * It can't be used to guess a password: a locked account or a few wrong ones (counted in the cache,
 * never on the sheet) end it, and the answer to a wrong one is what it always was.
 */
function res27SameSignUp_(acct, password) {
  var now = res27Now_();
  var made = res27Time_(acct['Created']);
  if (!made || now - made > RES27_REPEAT_MINUTES * 60000 || res27Time_(acct['Locked Until']) > now) return false;
  var key = 'res27:again:' + acct['ID'];
  if (res27Count_(key) >= RES27_REPEAT_BAD_TRIES) return false;
  if (res27HashPassword_(password, String(acct['Salt']), Number(acct['Rounds']) || RES27_HASH_ROUNDS) === String(acct['Password Hash'])) return true;
  res27Bump_(key, RES27_REPEAT_MINUTES * 60 + 60);
  return false;
}

/**
 * Whether a sign-up sent again is by someone else than the row it would sign in to: a couple with one email
 * and password between them (row: that account's on Participants).
 */
function res27OtherName_(row, first, last) {
  var plain = function (v) { return String(v === undefined || v === null ? '' : v).trim().toLowerCase(); };
  return plain(row['First Name']) !== plain(first) || plain(row['Last Name']) !== plain(last);
}

/**
 * Whether a sign-up sent again has other answers than the ones saved the first time (answers: its columns
 * on Participants). A column the tab doesn't have yet isn't looked at. Both sides go through res27CellText_:
 * a phone like +44… or words starting with - are written with an apostrophe a plain-text cell may keep.
 */
function res27AnswersDiffer_(row, answers) {
  return Object.keys(answers).some(function (h) {
    return row[h] !== undefined && res27CellText_(row[h]) !== res27CellText_(answers[h]);
  });
}

/**
 * The answer to a sign-up sent again: signed in, in the shape the first answer had, from what's on
 * the sheet. Nothing is written and nobody is emailed. picks: the add-ons this request asked for (any
 * with no row on Add-on Requests is said to be not saved, so they can ask from the Profile).
 */
function res27SignedUpAnswer_(id, d, gym, picks, tour) {
  RES27_REQ_ = {};
  var person = res27LoadPerson_(id);
  var account = res27FindRow_('accounts', 'ID', id);
  var mine = picks.length ? res27PersonRequests_(id, person.email) : [];
  var requests = [];
  var notSaved = [];
  picks.forEach(function (item) {
    var had = res27OpenRequest_(mine, id + '|' + gym.id + '|' + item.key, person.type === 'Test');
    if (had) requests.push({ key: item.key, name: item.name, price: item.price, status: tour ? 'sent' : res27RequestStatus_(had['Emailed']) });
    else notSaved.push(item.key);
  });
  return {
    ok: true,
    token: res27IssueToken_(id, Number(account && account['Token Version']) || 1),
    emailed: /^sent$/i.test(person.welcome),
    me: res27Bootstrap_(person, d.today),
    addOnRequests: requests,
    addOnsNotSaved: notSaved,
  };
}

/**
 * Whether this is a sign-up that went through already, sent again because its answer got lost
 * (res27SameSignUp_): one made just before sign-ups closed still gets its answer.
 */
function res27SignedUpAlready_(d) {
  var email = res27CleanEmail_(d.email);
  var acct = email ? res27FindRow_('accounts', 'Email', email) : null;
  var row = acct ? res27FindRow_('participants', 'ID', acct['ID']) : null;
  return !!row && !/removed/i.test(String(row['Status'])) && res27SameSignUp_(acct, String(d.password || ''));
}

function res27Register_(d) {
  var cfg = res27Settings_();
  if (!res27SignUpsOpen_(cfg) && !res27SignedUpAlready_(d)) {
    var at = res27GymId_(d.gym);
    res27Fail_('Sign-ups are closed. Questions? Email ' + (at ? res27Gym_(at).contactEmail : cfg.contact_email) + '.', 'closed');
  }
  // The person's gym (11/23/2026) picks their payment details, coaches, colors and leaderboards.
  // A request with no gym at all comes from a page cached from before the gyms, which has no gym
  // step and only ever showed Iron View's details and coaches: that's an Iron View sign-up. Today's
  // page always sends one, so a blank or unknown gym from it is still refused.
  var gymId = d.gym === undefined ? RES27_DEFAULT_GYM : res27GymId_(d.gym);
  if (!gymId) res27Fail_('Pick your gym.', 'gym');
  var gym = res27Gym_(gymId);
  // Until setup has added the Gym column, a gym other than Iron View couldn't be stored (the row
  // would read as Iron View, and setup would then write Iron View in). Only if the order of a
  // deploy slips: setup runs before the front end goes out.
  if (gymId !== RES27_DEFAULT_GYM && res27Headers_('participants').indexOf('Gym') < 0) {
    res27Fail_('We’re still setting up sign-ups for ' + gym.name + '. Please try again in a few minutes.', 'not_ready');
  }
  var type = d.memberType === 'remote' ? 'Remote' : d.memberType === 'member' ? 'Member' : '';
  if (!type) res27Fail_('Choose Current Koda Member or Remote Participant.');
  // Only the ways to pay that gym offers: its own Venmo and Zelle, and a card at any gym (Kevin,
  // 11/23/2026: "put a placeholder for the card link, we'll add one later"; until the gym's Card URL
  // is in, the app and the welcome email say we'll email them a secure link). So every remote
  // sign-up picks one, and none is written as "Email them how to pay" (RES27_PAY_LATER) any more.
  var offered = res27GymPayments_(gym);
  var pay = type === 'Remote' ? String(d.payment || '') : '';
  // A gym with a Pay Link takes the $99 only in its PushPress (1.10.0, Kevin 12/8/2026), and today's
  // page says so by sending payment 'pushpress' there, members and remote alike. Anything else is a
  // page loaded before the gym's Pay Link went in (or came out again): it reloads, rather than sign
  // someone up to pay a way the gym no longer takes.
  var reload = 'Sign-up changed since this page loaded. Reload the page, then sign up again (your answers are saved).';
  if (gym.payLink ? d.payment !== 'pushpress' : d.payment === 'pushpress') res27Fail_(reload, 'reload');
  if (gym.payLink) pay = 'pushpress';
  if (type === 'Remote' && offered.indexOf(pay) < 0) res27Fail_('Choose how you’d like to pay.');
  var first = res27CleanName_(d.first, 40);
  var last = res27CleanName_(d.last, 40);
  if (!first || !last) res27Fail_('Please enter your first and last name.');
  // No web links in a name (1.12.0): it goes in an email to whatever address they typed. Today's
  // page says so where the name is typed; one from before it shows this on its last step.
  if (res27NameHasLink_(first)) res27Fail_('Please check your first name: ' + RES27_NAME_RULE, 'name');
  if (res27NameHasLink_(last)) res27Fail_('Please check your last name: ' + RES27_NAME_RULE, 'name');
  var email = res27CleanEmail_(d.email);
  if (!email) res27Fail_('Please enter a valid email address.');
  // (1.18.0) Their phone number. Today's page won't go on without one; one from before it sends none
  // and, once its day is over, shows this on its last step.
  var phone = res27CleanPhone_(d.phone);
  if (!phone && d.phone !== undefined) res27Fail_(RES27_PHONE_RULE, 'phone');
  if (!phone && res27TodayKey_() >= RES27_PHONE_SINCE) res27Fail_('We ask for a phone number now. Reload this page, then tap Create my account again (your answers are saved).', 'old_page');
  var password = String(d.password || '');
  if (password.length < 6) res27Fail_('Your password needs at least 6 characters.');
  if (password.length > 128) res27Fail_('That password is too long.');
  var shirt = String(d.shirt || '');
  if (!RES27_SHIRTS[shirt]) res27Fail_('Choose a T-Shirt, a Ladies Tank or a Cropped Muscle Tank.');
  // (1.13.0) A gym with T-Shirt Only on. Today's page shows no tank there; one loaded before it was
  // turned on shows this on its last step, with every style still on its About step.
  if (gym.teeOnly && shirt !== 'tee') res27Fail_(gym.name + ' is doing T-Shirts only. Please go back and choose a T-Shirt size.', 'shirt');
  var size = String(d.size || '');
  res27CheckSize_(gym, shirt, size);
  // (12/27/2026) How a remote person gets it. A page from before this sends nothing: both cells stay
  // blank, and the app asks them on Today.
  var delivery = type === 'Remote' && d.delivery !== undefined ? res27Delivery_(d) : {};
  var setup = res27CleanSetup_(d.setup, cfg, gym);
  // Through the beta link while a beta test is open (or any sign-up then, with beta_everyone on,
  // even from a page loaded before it was): a Test account (no payment, left out of the summary,
  // cleared before launch). A beta page sent after the beta ended is stopped, so a practice
  // sign-up never quietly turns into a real one that owes $99; the app reloads and asks again.
  // (1.13.0) Kevin filming: his tour_email plus +tour is a walkthrough account, beta or not. Everything
  // it's asked and told is a real sign-up's; only the row is a Test one.
  var tour = res27IsTourEmail_(cfg, email);
  var beta = !tour && (d.beta === true || res27Truthy_(cfg.beta_everyone)) ? res27BetaOpen_(cfg) : null;
  if (d.beta === true && !beta && !tour) {
    res27Fail_('The beta test is over, so this would be a real sign-up for the challenge. Check your details, then tap Create my account again.', 'beta_over');
  }
  var payLabel = RES27_PAYMENTS[pay] || '';
  var chose = type === 'Remote' ? 'Remote · ' + payLabel : 'Koda Member';
  // What they owe (1.9.0, 12/5/2026): a remote spot, or a member's spot at a gym with a Member
  // Price (charged on the card on file in its Member Billing system, Zen Planner at Iron View), less
  // the gym's Spouse Discount for a spouse who names their spouse. Beta sign-ups owe nothing.
  var spouse = d.spouse === true;
  var spouseName = spouse ? res27CleanName_(d.spouseName, 60) : '';
  var price = beta ? 0 : res27PriceFor_(gym, type, false);
  // A sign-up that owes nothing (a member where the gym takes nothing from members, or the beta)
  // has no price to discount, so a spouse choice left in the page from another gym or a remote
  // draft is ignored rather than refused (review, 12/5/2026: it left the sign-up stuck).
  if (price && spouse) {
    if (!gym.spouseDiscount) res27Fail_(gym.name + ' doesn’t have a spouse or family discount. Go back and choose the regular price.', 'price');
    if (!spouseName) res27Fail_('Enter the name of your spouse or family member for the discount.', 'spouse');
    if (res27NameHasLink_(spouseName)) res27Fail_('Please check the name of your spouse or family member: ' + RES27_NAME_RULE, 'spouse');
    price = res27PriceFor_(gym, type, true);
  }
  // The page sends the price it showed. If the gym's price changed since it loaded, they choose
  // again with the new one instead of being signed up for an amount they never saw. A page from
  // before 1.9.0 sends none: fine for a remote spot (it showed the gym's price), but at a gym that
  // charges members it never showed a member the price, so it's asked to reload.
  if (price && d.price !== undefined && d.price !== null && Math.abs((Number(d.price) || 0) - price) > 0.001) {
    res27Fail_('The price changed since this page loaded: it’s ' + res27Money_(price) + '. Check it, then tap Create my account again.', 'price');
  }
  if (!beta && type === 'Member' && price && (d.price === undefined || d.price === null)) {
    res27Fail_(reload, 'reload');
  }
  // At a gym with a Pay Link it's PushPress, member or remote (1.10.0): Member Billing isn't used there.
  var payment = !price ? '' : gym.payLink ? RES27_PAYMENTS.pushpress : type === 'Remote' ? payLabel : res27MemberBilling_(gym);
  // Add-ons picked on the sign-up's Add-ons step (1.10.0): the request add-ons still offered at this
  // gym to this type (a link add-on's key is dropped: nothing is recorded for those).
  var picks = res27AddOnPicks_(d.addOns, gym, type);
  var rowType = beta || tour ? 'Test' : type;
  if (tour) setup.tour = { as: type, day: 0, payment: type === 'Remote' ? payLabel : '', spouse: price ? spouseName : '' };
  // What they answered, as their row on Participants has it.
  var answers = {
    'Phone': phone,
    'Type': rowType,
    'Gym': gym.short,
    'Payment': tour ? '' : payment,
    'Spouse': price && !tour ? spouseName : '',
    'Shirt': RES27_SHIRTS[shirt],
    'Size': size,
  };
  [res27SetupColumns_(setup, gym), delivery].forEach(function (cols) {
    Object.keys(cols).forEach(function (k) {
      answers[k] = cols[k];
    });
  });

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var id;
  var requests = [];
  var notSaved = [];
  try {
    RES27_REQ_.headers = {};
    var now = new Date(res27Now_());
    var salt = res27RandomHex_(16);
    var hash = res27HashPassword_(password, salt, RES27_HASH_ROUNDS);
    var existing = res27FindRow_('accounts', 'Email', email);
    if (existing) {
      // (Under the lock: a first try that's still being saved is finished before this looks.)
      var already = res27FindRow_('participants', 'ID', existing['ID']);
      if (already) {
        if (/removed/i.test(String(already['Status'])) || !res27SameSignUp_(existing, password)) res27Fail_('That email already has an account. Sign in instead.', 'exists');
        if (res27OtherName_(already, first, last)) res27Fail_('That email already has an account. Sign in instead.', 'exists');
        var answer = res27SignedUpAnswer_(String(existing['ID']), d, gym, picks, tour);
        // Changed between the tries: what was saved first stands, and the page says so. An add-on unticked
        // between them counts too: its request was made the first time and still stands.
        var asked = (answer.me && answer.me.person && answer.me.person.addOns) || [];
        var dropped = asked.some(function (a) { return !picks.some(function (p) { return p.key === a.key; }); });
        if (res27AnswersDiffer_(already, answers) || dropped) answer.answersDiffer = true;
        return answer;
      }
      // A sign-up that died between its writes left an account with no participant: finish it.
      id = String(existing['ID']);
      res27AssertRow_('accounts', existing._row, 'Email', email);
      res27UpdateRow_('accounts', existing._row, {
        'Password Hash': hash,
        'Salt': salt,
        'Rounds': RES27_HASH_ROUNDS,
        'Token Version': (Number(existing['Token Version']) || 1) + 1,
        'Failed Logins': 0,
        'Locked Until': '',
        'Last Login': now,
      });
    } else {
      id = res27NewId_();
      res27AppendRow_('accounts', {
        'ID': id,
        'Email': email,
        'Password Hash': hash,
        'Salt': salt,
        'Rounds': RES27_HASH_ROUNDS,
        'Token Version': 1,
        'Failed Logins': 0,
        'Reset Tries': 0,
        'Last Login': now,
        'Created': now,
      });
    }
    var oldApp = res27FindRow_('appdata', 'ID', id);
    if (oldApp) res27Sheet_('appdata').deleteRow(oldApp._row);
    res27AppendRow_('appdata', { 'ID': id, 'Setup': res27SetupJson_(setup, id), 'History': res27HistoryJson_({}, id), 'Updated': now });
    var row = {
      'ID': id,
      'Signed Up': now,
      'First Name': first,
      'Last Name': last,
      'Email': email,
      'Paid': price && !tour ? '' : 'n/a',
      'Price': tour ? '' : price || '',
      'Status': 'Active',
      'Points': 0,
      'Days Logged': 0,
      'Last Seen': now,
      'Daily Email': 'On',
    };
    if (beta) row['Notes'] = 'Beta test sign-up (chose ' + chose + ')';
    if (tour) row['Notes'] = 'Walkthrough account (chose ' + chose + '): not counted or charged';
    Object.keys(answers).forEach(function (k) {
      row[k] = answers[k];
    });
    var personRow = res27AppendRow_('participants', row);
    // Their add-on requests, right after their row and under the same lock (1.10.0): the rows in one
    // write, then their Add-ons cell. Rows that can't be saved are logged and the sign-up still goes
    // through; the reply says which weren't saved (addOnsNotSaved). (An Add-ons cell that can't be
    // written isn't one of those: res27AddRequests_ logs it, and the rows still count.)
    if (picks.length) {
      try {
        requests = res27AddRequests_({ id: id, first: first, last: last, email: email, type: rowType, row: personRow }, gym, picks);
      } catch (e) {
        notSaved = picks.map(function (item) {
          return item.key;
        });
        try {
          res27Log_(email, 'Add-ons not saved', notSaved.join(', ') + ' · ' + String((e && e.message) || e).slice(0, 300));
        } catch (ignore) {}
      }
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  try {
    var owes = price ? ' · ' + res27Money_(price) + (type === 'Remote' || gym.payLink ? ' by ' + payment : ' (' + payment + ')') + (spouseName ? ' · spouse discount (spouse: ' + spouseName + ')' : '') : '';
    var extras = requests.length ? ' · add-ons: ' + requests.map(function (r) {
      return r.item.name;
    }).join(', ') : '';
    res27Log_(email, 'Signed up', (beta ? 'Beta test (chose ' + chose + ')' : tour ? 'Walkthrough account (chose ' + chose + ')' : type + owes) + ' · ' + RES27_GOALS[setup.goal] + ' · ' + gym.short + extras);
  } catch (e) {}
  // The people who run the add-ons hear first, then the welcome email goes (it lists the requests).
  var statuses = {};
  var fresh = requests.filter(function (r) {
    return r.added;
  });
  if (fresh.length) {
    try {
      statuses = res27SendRequests_(cfg, { id: id, first: first, last: last, email: email, type: rowType }, gym, fresh);
    } catch (e) {
      try {
        console.error('res27 add-on emails: ' + e);
      } catch (ignore) {}
    }
  }
  var emailed = false;
  try {
    emailed = res27SendWelcome_(cfg, { id: id, first: first, last: last, email: email, type: beta ? 'Test' : type, beta: !!beta, tour: tour, pay: pay, payment: payment, price: price, spouse: price ? spouseName : '', gym: gymId, setup: setup, shirt: RES27_SHIRTS[shirt], size: size,
      delivery: res27DeliveryKey_(delivery['Shirt Delivery'], delivery['Shipping Address']), shipTo: delivery['Shipping Address'] || '',
      addOns: requests.map(function (r) {
        return { name: r.item.name, price: r.item.price };
      }) });
  } catch (e) {
    try {
      console.error('res27 welcome email: ' + e);
    } catch (ignore) {}
  }
  RES27_REQ_ = {};
  var person = res27LoadPerson_(id);
  var account = res27FindRow_('accounts', 'ID', id);
  return {
    ok: true,
    token: res27IssueToken_(id, Number(account && account['Token Version']) || 1),
    emailed: emailed,
    me: res27Bootstrap_(person, d.today),
    // (1.10.0) Each add-on request saved with the sign-up and what happened to its email:
    // status 'sent', 'held' (the hour's add-on emails are used up: it goes later), 'not_sent' or
    // 'test' (a Test account's: nobody is emailed). addOnsNotSaved: keys that couldn't be saved.
    addOnRequests: requests.map(function (r) {
      // (A walkthrough's says sent, as a real one would: nobody was emailed.)
      return { key: r.item.key, name: r.item.name, price: r.item.price, status: tour ? 'sent' : statuses[r.key] || res27RequestStatus_(r.emailed) };
    }),
    addOnsNotSaved: notSaved,
  };
}

var RES27_BAD_PASSWORD_MSG = 'That password doesn’t match. Try again, or reset it.';
var RES27_DUMMY_SALT = '0123456789abcdef0123456789abcdef'; // hashing for an email with no account (res27LoginWork_)

function res27Login_(d) {
  var t0 = Date.now();
  return res27EvenOut_(t0, function () { return res27LoginWork_(d); });
}

function res27LoginWork_(d) {
  var cfg = res27Settings_();
  var email = res27LookupEmail_(d.email);
  var password = String(d.password || '');
  if (!email || !password) res27Fail_('Enter your email and password.');
  // No password is longer (sign-up, the reset and Change password all refuse one), and a huge one
  // would make an account's hashing outlast RES27_EVEN_ANSWER_MS (third check, 11/24/2026).
  if (password.length > 128) res27Fail_('That password is too long.');
  var acct = res27FindRow_('accounts', 'Email', email);
  // Every answer but a sign-in uses one of the hour's lookups, an email with an account or not;
  // past them, an email with none gets a wrong password's answer (res27LookupAllowed_). It does an
  // account's hashing too, so the floor in res27EvenOut_ has less to even out.
  if (!acct) {
    res27HashPassword_(password, RES27_DUMMY_SALT, RES27_HASH_ROUNDS);
    if (!res27LookupAllowed_()) res27Fail_(RES27_BAD_PASSWORD_MSG, 'bad_password');
    res27Fail_('We couldn’t find an account with that email. Check the spelling, or sign up first.', 'no_account');
  }
  var now = res27Now_();
  var lockedUntil = res27Time_(acct['Locked Until']);
  if (lockedUntil > now) {
    res27LookupAllowed_();
    res27Fail_('Too many tries. Wait ' + Math.max(1, Math.ceil((lockedUntil - now) / 60000)) + ' minutes, or reset your password.', 'locked');
  }
  var hash = res27HashPassword_(password, String(acct['Salt']), Number(acct['Rounds']) || RES27_HASH_ROUNDS);
  if (hash !== String(acct['Password Hash'])) {
    res27LookupAllowed_();
    var fails = (Number(acct['Failed Logins']) || 0) + 1;
    var update = { 'Failed Logins': fails };
    if (fails >= RES27_MAX_FAILED_LOGINS) {
      update['Failed Logins'] = 0;
      update['Locked Until'] = new Date(now + RES27_LOCK_MINUTES * 60000);
    }
    res27AssertRow_('accounts', acct._row, 'Email', email);
    res27UpdateRow_('accounts', acct._row, update);
    res27Fail_(RES27_BAD_PASSWORD_MSG, 'bad_password');
  }
  res27AssertRow_('accounts', acct._row, 'Email', email);
  res27UpdateRow_('accounts', acct._row, { 'Failed Logins': 0, 'Locked Until': '', 'Last Login': new Date(now) });
  var person = res27LoadPerson_(acct['ID']);
  if (!person) res27Fail_('We couldn’t find your sign-up. Email ' + cfg.contact_email + ' and we’ll fix it.', 'missing');
  if (/removed/i.test(person.status)) res27Fail_('This account is no longer active. Questions? Email ' + res27Gym_(person.gym).contactEmail + '.', 'inactive');
  return { ok: true, token: res27IssueToken_(person.id, Number(acct['Token Version']) || 1), me: res27Bootstrap_(person, d.today) };
}

function res27ResetCodeHash_(code, id) {
  return res27Sign_('reset|' + code + '|' + id);
}

function res27ResetStart_(d) {
  var cfg = res27Settings_();
  var email = res27LookupEmail_(d.email);
  if (!email) res27Fail_('Enter the email you signed up with.');
  var now = res27Now_();
  var hour = res27HourKey_();
  var busy = 'Lots of password resets right now. Try again in an hour, or email ' + cfg.contact_email + '.';
  var noMail = 'We couldn’t send the email right now. Email ' + cfg.contact_email + ' and we’ll reset it for you.';
  // Answers that don't depend on the email come before the account is looked up (review,
  // 11/24/2026), so they're the same for every email: the hour's resets used up, or no way to send
  // a code at all right now.
  if (res27Count_('res27:rs:' + hour) >= RES27_RESET_STARTS_PER_HOUR) res27Fail_(busy, 'busy');
  if (!res27CanMail_(cfg, 3)) {
    try {
      if (res27Bump_('res27:nm:' + hour, 3700) === 1) {
        var problem = res27ProviderProblem_(cfg);
        res27Log_('(password reset)', 'Email not sent', 'Reset codes can’t go out right now (' + (problem ? problem + '; ' : '') + 'Gmail has fewer than 3 sends left today). Logged once an hour.');
      }
    } catch (ignore) {}
    res27Fail_(noMail, 'mail');
  }
  // Each request uses one of the hour's lookups, an email with an account or not; past them, an
  // email with none gets what one with an account gets, "we sent a code", and nothing is sent.
  var allowed = res27LookupAllowed_();
  var acct = res27FindRow_('accounts', 'Email', email);
  if (!acct) {
    if (!allowed) return { ok: true };
    res27Fail_('We couldn’t find an account with that email. Check the spelling.', 'no_account');
  }
  if (res27Count_('res27:rf:' + acct['ID']) >= RES27_RESET_BAD_BUDGET) {
    res27Fail_('Too many wrong codes. Email ' + cfg.contact_email + ' and we’ll reset it for you.', 'too_many');
  }
  var expires = res27Time_(acct['Reset Expires']);
  if (expires && expires - RES27_RESET_MINUTES * 60000 + 60000 > now) {
    res27Fail_('We just sent you a code. Check your inbox (and spam), or try again in a minute.', 'wait');
  }
  if (res27Bump_('res27:rs:' + hour, 3700) > RES27_RESET_STARTS_PER_HOUR) res27Fail_(busy, 'busy');
  var code = res27RandomCode_();
  var name = String(cfg.program_name || 'Koda Resolutions 2027');
  // In the colors of the person's gym (their Participants row says which).
  var owner = res27FindRow_('participants', 'ID', acct['ID']);
  var gym = res27Gym_(owner ? res27GymId_(owner['Gym']) || RES27_DEFAULT_GYM : RES27_DEFAULT_GYM);
  var html = res27EmailFrame_(cfg, 'Your sign-in code',
    '<p style="margin:0 0 16px">Use this code to set a new password for ' + res27Html_(name) + ':</p>' +
    '<p style="margin:0 0 20px;font-size:34px;letter-spacing:8px;font-weight:700;color:' + gym.mail.ink + '">' + code + '</p>' +
    '<p style="margin:0;color:#5F6B7A">It works for ' + RES27_RESET_MINUTES + ' minutes. If you didn’t ask for it, you can ignore this email.</p>', gym);
  var sent = res27Mail_(cfg, email, 'Your ' + name + ' code: ' + code, html, 'Your code is ' + code + '. It works for ' + RES27_RESET_MINUTES + ' minutes.', 3, gym.contactEmail, res27FromName_(gym));
  if (!sent) {
    // Past the hour's lookups, the answer a sent code gets, so a send that fails says nothing about
    // whether the email has an account (third check, 11/24/2026). res27Mail_ put it on the Log.
    if (!allowed) return { ok: true };
    res27Fail_(noMail, 'mail');
  }
  res27AssertRow_('accounts', acct._row, 'Email', email);
  res27UpdateRow_('accounts', acct._row, {
    'Reset Code': res27ResetCodeHash_(code, acct['ID']),
    'Reset Expires': new Date(now + RES27_RESET_MINUTES * 60000),
    'Reset Tries': 0,
  });
  return { ok: true };
}

var RES27_CODE_EXPIRED_MSG = 'That code has expired. Ask for a new one.';

function res27ResetFinish_(d) {
  var t0 = Date.now();
  // The wait comes after the script lock below is let go, so it holds up nobody else.
  return res27EvenOut_(t0, function () { return res27ResetFinishWork_(d); });
}

function res27ResetFinishWork_(d) {
  var cfg = res27Settings_();
  var email = res27LookupEmail_(d.email);
  var code = String(d.code || '').replace(/\D/g, '');
  var password = String(d.password || '');
  if (!email) res27Fail_('Enter the email you signed up with.');
  if (code.length !== 6) res27Fail_('Enter the 6-digit code from the email.');
  if (password.length < 6) res27Fail_('Your new password needs at least 6 characters.');
  if (password.length > 128) res27Fail_('That password is too long.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var acct;
  try {
    acct = res27FindRow_('accounts', 'Email', email);
    // Every answer but a new password uses one of the hour's lookups, an email with an account or
    // not; past them, an email with none gets what an account with no code waiting gets
    // (res27LookupAllowed_).
    if (!acct) {
      if (!res27LookupAllowed_()) res27Fail_(RES27_CODE_EXPIRED_MSG, 'expired');
      res27Fail_('We couldn’t find an account with that email.', 'no_account');
    }
    var budgetKey = 'res27:rf:' + acct['ID'];
    if (res27Count_(budgetKey) >= RES27_RESET_BAD_BUDGET) {
      res27LookupAllowed_();
      res27Fail_('Too many wrong codes. Email ' + cfg.contact_email + ' and we’ll reset it for you.', 'too_many');
    }
    var now = res27Now_();
    var tries = Number(acct['Reset Tries']) || 0;
    if (!acct['Reset Code'] || res27Time_(acct['Reset Expires']) < now || tries >= RES27_RESET_MAX_TRIES) {
      res27LookupAllowed_();
      res27Fail_(RES27_CODE_EXPIRED_MSG, 'expired');
    }
    if (res27ResetCodeHash_(code, acct['ID']) !== String(acct['Reset Code'])) {
      res27LookupAllowed_();
      res27Bump_(budgetKey, 21600);
      res27AssertRow_('accounts', acct._row, 'Email', email);
      res27UpdateRow_('accounts', acct._row, { 'Reset Tries': tries + 1 });
      SpreadsheetApp.flush();
      res27Fail_('That code doesn’t match. Check the email and try again.', 'bad_code');
    }
    var salt = res27RandomHex_(16);
    var version = (Number(acct['Token Version']) || 1) + 1;
    res27AssertRow_('accounts', acct._row, 'Email', email);
    res27UpdateRow_('accounts', acct._row, {
      'Password Hash': res27HashPassword_(password, salt, RES27_HASH_ROUNDS),
      'Salt': salt,
      'Rounds': RES27_HASH_ROUNDS,
      'Token Version': version,
      'Reset Code': '',
      'Reset Expires': '',
      'Reset Tries': 0,
      'Failed Logins': 0,
      'Locked Until': '',
      'Last Login': new Date(now),
    });
    SpreadsheetApp.flush();
    acct['Token Version'] = version;
  } finally {
    lock.releaseLock();
  }
  var person = res27LoadPerson_(acct['ID']);
  if (!person) res27Fail_('We couldn’t find your sign-up.', 'missing');
  return { ok: true, token: res27IssueToken_(person.id, acct['Token Version']), me: res27Bootstrap_(person, d.today) };
}

/* ================================================================ signed-in actions ==== */

function res27Me_(d, auth) {
  try {
    res27TouchSeen_(auth.person);
  } catch (e) {}
  // (Their row was read with no lock, as the request came in: a save that finishes meanwhile is newer.)
  return { ok: true, me: res27Bootstrap_(auth.person, d.today) };
}

/**
 * Saves one day's answers. With patch: true (what the app sends) only the answers in the request
 * change, so two phones editing the same day don't erase each other. Null clears an answer. The
 * reply's entry says what was kept: an answer to something that isn't on the day's list isn't, except
 * a Yes to a finisher, skill work or mobility (res27KeepYes_).
 */
function res27Save_(d, auth) {
  var cfg = res27Settings_();
  var date = res27ParseDateKey_(d.date);
  var program = res27Program_(cfg, auth.person, d.today);
  if (!date) res27Fail_('Missing the day to save.');
  var n = res27DiffDays_(program.start, date) + 1;
  if (date < program.start || n < 1) res27Fail_('The challenge hasn’t started yet.', 'locked_day');
  if (date > program.today) res27Fail_('You can’t check in for a day that hasn’t happened yet.', 'locked_day');
  if (date > program.end || n > program.length) res27Fail_('That day is after the challenge ended.', 'locked_day');
  if (date < program.editFrom) {
    res27Fail_('That week is locked. Each week stays open until midnight on the ' + res27WeekdayName_(program.start) + ' after it.', 'locked_day');
  }
  var raw = d.answers && typeof d.answers === 'object' ? d.answers : {};
  var patch = d.patch === true;
  var content = res27DaysContent_();

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var entry;
  var totals;
  try {
    RES27_REQ_.headers = {};
    var person = res27LoadPerson_(auth.id);
    if (!person || !person.appRow) res27Fail_('Please sign in again.', 'auth');
    res27TrimWas_(person.setup, program);
    var day = res27DayPublic_(n, program, content, cfg, person.gym);
    var prior = person.history[date];
    var saved = !!(prior && prior.u && prior.u.length);
    // Their answers so far, with what the request says about each on top (null: no answer).
    var said = Object.assign({}, patch && prior ? prior.a : {});
    Object.keys(raw).forEach(function (k) {
      var v = raw[k];
      said[k] = v === 1 || v === true || v === 'yes' ? 1 : v === 0 || v === false || v === 'no' ? 0 : null;
    });
    // A saved day keeps the list it was saved with; a blank one gets the list in force that day.
    var list = res27KeepYes_(saved ? res27SyncBonus_(prior.u, day) : res27UnitsOf_(res27Checklist_(person, day)), saved ? prior.x : [], said);
    var answers = res27AnswersFor_(list.units, said);
    // The new answers go in first so a finisher from before 1.14.0 counts toward its week.
    person.history[date] = { a: answers, u: list.units };
    entry = res27Entry_(list.units, answers, res27Shortfall_(person.history, program, date, list.units), 0, list.x);
    person.history[date] = entry;
    // A week whose last day was saved before 1.14.0, with a weekly finisher goal: a finisher changed
    // earlier in the week moves that day's score. Its Check-ins row is always rewritten, so one that
    // failed to write before gets repaired.
    var end = res27WeekEnd_(program, date);
    var endDay = null;
    if (end && end !== date && person.history[end] && res27OldFinisher_(person.history[end].u)) {
      var was = person.history[end];
      endDay = res27DayPublic_(res27DiffDays_(program.start, end) + 1, program, content, cfg, person.gym);
      var endUnits = res27SyncBonus_(was.u, endDay);
      person.history[end] = res27Entry_(endUnits, was.a || {}, res27Shortfall_(person.history, program, end, endUnits), was.t, was.x);
    }
    totals = res27Totals_(person.history, program);
    var stamp = new Date(res27Now_());
    res27AssertRow_('appdata', person.appRow, 'ID', person.id);
    res27UpdateRow_('appdata', person.appRow, { 'History': res27HistoryJson_(person.history, person.id), 'Updated': stamp });
    res27AssertRow_('participants', person.row, 'ID', person.id);
    res27UpdateRow_('participants', person.row, { 'Points': totals.points, 'Days Logged': totals.days, 'Last Seen': stamp });
    res27WriteCheckin_(person, date, n, day, entry, stamp);
    if (endDay) res27WriteCheckin_(person, end, endDay.n, endDay, person.history[end], stamp);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { ok: true, date: date, entry: res27PublicEntry_(entry), totals: totals };
}

/** One person-day on the Check-ins tab: added the first time, updated after. (Not a walkthrough's: its week is made up.) */
function res27WriteCheckin_(person, date, n, day, entry, stamp) {
  if (person.tour) return;
  var items = res27ItemsForUnits_(person, day, entry.u);
  var key = person.id + '|' + date;
  var log = {
    'Key': key,
    'ID': person.id,
    'Name': person.first + ' ' + person.last,
    'Team': res27TeamOf_(person), // a one-team gym's name when the cell is blank (1.10.0)
    'Gym': res27GymDef_(person.gym).short,
    'Date': date,
    'Day': n,
    'Done': entry.d,
    'Of': entry.n,
    'Score': entry.s,
    'Bonus': entry.b,
    'Points': entry.p,
    'Answers': res27AnswersText_(items, entry.a || {}),
    'Updated': stamp,
  };
  // Only the columns the tab has: a tab not yet updated by setup can't make a save fail.
  var have = res27Headers_('checkins');
  Object.keys(log).forEach(function (h) {
    if (have.indexOf(h) < 0) delete log[h];
  });
  var existing = res27FindRow_('checkins', 'Key', key);
  if (existing && String(existing['ID']).trim() === person.id) {
    res27AssertRow_('checkins', existing._row, 'Key', key);
    res27UpdateRow_('checkins', existing._row, log);
  } else {
    res27AppendRow_('checkins', log);
  }
}

/**
 * The Profile's changes, whichever the request has: setup (goal, habits, coach ranking), shirt, how a
 * remote person gets it (delivery, shipTo: also Today's card), gym and daily email. Six gyms (11/23/2026): the gym can change only before Day 1 of the real
 * challenge (at their gym, on their phone, and at the gym they'd move to), after which it's Kevin's
 * call (adminSetGym), since it moves the person between gym and team standings. The daily email
 * can be turned on or off any time.
 * A gym change also clears Team and Coach: Kevin set those for the old gym (teams belong to a gym,
 * so the mover would be a team of one at the new one), and the Log line says what was cleared.
 */
function res27UpdateSetup_(d, auth) {
  var cfg = res27Settings_();
  var me = auth.person;
  var gymId = me.gym;
  var program = res27Program_(cfg, me, d.today);
  if (d.gym !== undefined && d.gym !== null) {
    gymId = res27GymId_(d.gym);
    if (!gymId) res27Fail_('Pick your gym.', 'gym');
    if (gymId !== me.gym) {
      // Day 1 has started for them once it has by their own gym's clock (12:30 AM in Oklahoma is
      // Day 1 there, and its days can be logged, while it's still the day before in Denver), or on
      // their phone: its date (program.today, within a day of Denver's) is the one their days are
      // logged by, and a phone east of the gym reaches Day 1 first. Either way their Day 1 points
      // would move with them (11/24/2026 review, Kevin's call: any of the three locks it).
      if (res27GymLocked_(cfg, res27Gym_(me.gym)) || program.today >= (res27ParseDateKey_(cfg.start_date) || '2027-01-11')) {
        res27Fail_('Your gym can’t change once the challenge has started. Ask Kevin.', 'locked_gym');
      }
      // ...or once it has at the gym they'd move to: they'd join it in the middle of its Day 1, and
      // then couldn't move back (their old gym would be locked by then).
      var target = res27Gym_(gymId);
      if (res27GymLocked_(cfg, target)) {
        res27Fail_('Day 1 has already started at ' + target.name + ', so you can’t move there now. Ask Kevin.', 'locked_gym');
      }
      // Until setup has added the Gym column, a move can't be stored: only Team, Coach and the coach
      // ranking would be cleared, with "Saved" in the app (11/24/2026 review). The same wait as a
      // sign-up at another gym (res27Register_), if the order of a deploy slips.
      if (res27Headers_('participants').indexOf('Gym') < 0) {
        res27Fail_('We’re still setting up sign-ups for ' + target.name + '. Please try again in a few minutes.', 'not_ready');
      }
    }
  }
  var gym = res27Gym_(gymId);
  var setup = d.setup === undefined || d.setup === null ? null : res27CleanSetup_(d.setup, cfg, gym, me.setup);
  // Each gym ranks its own coaches: a ranking with a coach who isn't at the new gym is cleared.
  var rankingCleared = false;
  if (setup && gymId !== me.gym && !res27RankingFits_(res27RawRanking_(d.setup), gym)) {
    rankingCleared = true;
    setup.coaches = [];
  }
  var daily = d.dailyEmail === true ? 'On' : d.dailyEmail === false ? 'Off' : null;
  var shirt = d.shirt === undefined ? null : String(d.shirt || '');
  var size = d.size === undefined ? null : String(d.size || '');
  if (shirt !== null && !RES27_SHIRTS[shirt]) res27Fail_('Choose a T-Shirt, a Ladies Tank or a Cropped Muscle Tank.');
  var shirtChanged = shirt !== null && (shirt !== me.shirt || size !== me.size);
  var until = res27ParseDateKey_(cfg.shirt_changes_until);
  var ordered = !!until && res27TodayKey_() > until;
  if (shirtChanged && ordered) {
    res27Fail_('Shirts are already ordered, so sizes are locked. Email ' + res27Gym_(me.gym).contactEmail + ' if you need a swap.', 'locked_shirt');
  }
  // (1.13.0) T-Shirt Only: no changing to a tank there, and someone with one brings a T-Shirt size
  // along when they move there (once shirts are ordered, theirs stands). Someone who already had a
  // tank there when it was turned on keeps it until they change it: the summary's shirtCheck.
  if (gym.teeOnly && (shirtChanged ? shirt !== 'tee' : gymId !== me.gym && !ordered && me.shirt && me.shirt !== 'tee')) {
    res27Fail_(gym.name + ' is doing T-Shirts only. Choose a T-Shirt size' + (gymId !== me.gym ? ' first, then change your gym.' : '.'), 'shirt');
  }
  // (1.17.0) Only a size being picked now. One from before that this gym's shirt isn't made in (an XS
  // T-Shirt from Tulsa, say) never blocks another change: the summary's shirtCheck lists it.
  if (shirtChanged) res27CheckSize_(gym, shirt, size);
  // (12/27/2026) How a remote person gets it: locked with the sizes once shirts are ordered.
  var delivery = d.delivery === undefined ? null : res27DeliveryFor_(d, me);
  if (delivery && ordered && (delivery['Shirt Delivery'] !== (RES27_DELIVERY[me.delivery] || '') || delivery['Shipping Address'] !== (me.delivery === 'ship' ? me.shipTo : ''))) {
    res27Fail_('Shirts are already ordered, so how you get yours is locked. Email ' + res27Gym_(me.gym).contactEmail + ' if you need a change.', 'locked_shirt');
  }
  var content = res27DaysContent_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var old = { shirt: me.shirt, size: me.size, delivery: me.delivery, shipTo: me.shipTo, gym: me.gym, daily: me.dailyEmail, team: me.team, coach: me.coach };
  var gymChanged = false;
  var owesText = '';
  var held = false;
  try {
    RES27_REQ_.headers = {};
    var person = res27LoadPerson_(auth.id);
    if (!person || !person.appRow) res27Fail_('Please sign in again.', 'auth');
    old = { shirt: person.shirt, size: person.size, delivery: person.delivery, shipTo: person.shipTo, gym: person.gym, daily: person.dailyEmail, team: person.team, coach: person.coach };
    gymChanged = gymId !== person.gym;
    var update = {};
    var appUpdate = null;
    if (setup) {
      // Again on the setup as it is now (1.14.0): what the request leaves out, and the numbers of their
      // own habits, have to come from what another phone may have saved since this request was read.
      setup = Object.assign(res27CleanSetup_(d.setup, cfg, gym, person.setup), { coaches: setup.coaches });
      var before = res27WasFor_(setup, person.setup, program);
      if (before.length) setup.was = before;
      if (person.tour) setup.tour = person.setup.tour; // (a walkthrough stays one, on the day it's showing)
      person.setup = setup;
      update = res27SetupColumns_(setup, gym);
      appUpdate = { 'Setup': res27SetupJson_(setup, person.id), 'Updated': new Date(res27Now_()) };
    } else if (gymChanged) {
      var kept = person.setup || {};
      if ((kept.coaches || []).length && !res27RankingFits_(kept.coaches, gym)) {
        kept.coaches = [];
        rankingCleared = true;
        appUpdate = { 'Setup': res27SetupJson_(kept, person.id), 'Updated': new Date(res27Now_()) };
      }
      update['Coach Ranking'] = res27RankingText_(kept, gym);
    }
    if (gymChanged) {
      update['Gym'] = gym.short;
      // Kevin's Team and Coach were for the old gym.
      if (String(old.team).trim()) update['Team'] = '';
      if (String(old.coach).trim()) update['Coach'] = '';
      // What they owe follows the new gym's prices, unless Kevin has already marked it (1.9.0), or
      // they may have paid in the old gym's PushPress already (1.10.0: left as it is, with a note).
      held = res27PushPressHold_(person, gym.id);
      if (held) {
        update['Notes'] = res27MovedNote_(person);
      } else {
        var repriced = res27RepriceCells_(person, gym);
        Object.keys(repriced).forEach(function (k) {
          update[k] = repriced[k];
        });
        owesText = res27OwesText_(repriced, gym);
      }
    }
    if (daily !== null) update['Daily Email'] = daily;
    if (shirt !== null) {
      update['Shirt'] = RES27_SHIRTS[shirt];
      update['Size'] = size;
    }
    if (delivery) {
      update['Shirt Delivery'] = delivery['Shirt Delivery'];
      update['Shipping Address'] = delivery['Shipping Address'];
    }
    // Today's saved check-in follows the new checklist, keeping the answers to what's still on it (their
    // own habits' by number, so by their words) and a finisher, skill work or mobility already done.
    // Earlier days keep theirs.
    var today = program.today;
    var todayDay = null;
    if (setup && program.phase === 'during' && person.history[today]) {
      todayDay = res27DayPublic_(res27DiffDays_(program.start, today) + 1, program, content, cfg, person.gym);
      var said = person.history[today].a || {};
      var list = res27KeepYes_(res27UnitsOf_(res27Checklist_(person, todayDay)), [], said);
      person.history[today] = res27Entry_(list.units, res27AnswersFor_(list.units, said), 0, 0, list.x);
      var totals = res27Totals_(person.history, program);
      appUpdate['History'] = res27HistoryJson_(person.history, person.id);
      update['Points'] = totals.points;
      update['Days Logged'] = totals.days;
    }
    if (appUpdate) {
      res27AssertRow_('appdata', person.appRow, 'ID', person.id);
      res27UpdateRow_('appdata', person.appRow, appUpdate);
    }
    // (Gym and Daily Email only once setup has added those columns.)
    update = res27OnlyHave_('participants', update);
    if (!Object.prototype.hasOwnProperty.call(update, 'Daily Email')) daily = null;
    if (Object.keys(update).length) {
      res27AssertRow_('participants', person.row, 'ID', person.id);
      res27UpdateRow_('participants', person.row, update);
    }
    if (todayDay) res27WriteCheckin_(person, today, todayDay.n, todayDay, person.history[today], new Date(res27Now_()));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  var cleared = gymChanged ? { ranking: rankingCleared, team: String(old.team).trim(), coach: String(old.coach).trim() } : null;
  try {
    var who = me.email;
    if (setup) res27Log_(who, 'Changed setup', res27ChecklistText_(setup));
    if (shirtChanged) res27Log_(who, 'Changed shirt', (RES27_SHIRTS[old.shirt] || '?') + ' ' + old.size + ' → ' + RES27_SHIRTS[shirt] + ' ' + size);
    // (Never the address itself.)
    var was = RES27_DELIVERY[old.delivery] || 'Not chosen', now = delivery && delivery['Shirt Delivery'];
    if (delivery && (was !== now || (now === RES27_DELIVERY.ship && old.shipTo !== delivery['Shipping Address']))) res27Log_(who, 'Changed shirt delivery', was === now ? now + ', new address' : was + ' → ' + now);
    if (gymChanged) res27Log_(who, 'Changed gym', res27GymMoveText_(old.gym, gym, cleared, owesText, held));
    if (daily !== null && (daily === 'On') !== old.daily) res27Log_(who, 'Daily email', (old.daily ? 'On' : 'Off') + ' → ' + daily + ' (Profile)');
  } catch (e) {}
  RES27_REQ_ = {};
  var out = { ok: true, me: res27Bootstrap_(res27LoadPerson_(auth.id), d.today) };
  // On a gym change, what went with the old gym: { ranking: true/false, team: 'Thunder', coach: 'Sam' } ('' when there was none).
  if (cleared) out.cleared = cleared;
  return out;
}

/**
 * A saved change to how someone gets their shirt (12/27/2026): the two cells. Only for a remote person (or
 * a walkthrough of one): a member's shirt is at their gym. Until setup has added the columns there's
 * nowhere to keep it, so it isn't answered "Saved".
 */
function res27DeliveryFor_(d, me) {
  if (res27TourPerson_(me).type !== 'Remote') res27Fail_('Your shirt will be at your gym, so there’s nothing to choose here.', 'not_remote');
  var cells = res27Delivery_(d);
  if (Object.keys(res27OnlyHave_('participants', cells)).length < 2) res27Fail_('We’re still setting this up. Please try again in a few minutes.', 'not_ready');
  return cells;
}

/**
 * A move to another gym, or a new Type (1.9.0, 12/5/2026): what they owe follows the gym and type.
 * A remote spot is the gym's Remote Price; a member owes its Member Price on the card on file in its
 * Member Billing system (the app shows that before a move), or nothing at a gym that takes nothing
 * from members. A spouse named on the row gets the gym's discount where there is one (the name
 * stays where there isn't, for a move back). Only a row still owed or owing nothing is re-priced
 * (res27PaidState_): once Kevin has marked Paid (TRUE, comp, a date), nothing changes, since a
 * refund or a transfer is his call. A member who becomes remote has no way to pay picked yet
 * (Payment blank: the app says we'll email them how). type: the new Type (default: the row's).
 * {} for Test, and when the cells already say this.
 * At a gym with a Pay Link (1.10.0, design review 12/8/2026, decided by the gym's Pay Link, not the
 * Payment cell) anyone who owes pays in its PushPress, member or remote. A remote spot with PushPress
 * at a gym without one has no way to pay picked yet (blank), like a member who becomes remote. (A
 * move away from a PushPress gym that may already be paid isn't re-priced at all: res27PushPressHold_.)
 */
function res27RepriceCells_(person, gym, type) {
  type = type || person.type;
  var state = res27PaidState_(person.paid, person.price);
  if (state === 'paid' || state === 'settled' || (type !== 'Member' && type !== 'Remote')) return {};
  var price = res27PriceFor_(gym, type, !!person.spouse);
  var want = { 'Price': price || '' };
  if (gym.payLink) want['Payment'] = price ? RES27_PAYMENTS.pushpress : '';
  else if (type === 'Member') want['Payment'] = price ? res27MemberBilling_(gym) : '';
  else if (person.type !== 'Remote' || res27IsPushPress_(person.payment)) want['Payment'] = '';
  if (!price) want['Paid'] = 'n/a';
  else if (state === 'none') want['Paid'] = '';
  var now = {
    'Price': res27Price_(person.price) || '',
    'Payment': String(person.payment || ''),
    'Paid': person.paid === null || person.paid === undefined ? '' : String(person.paid).trim(),
  };
  var changed = Object.keys(want).some(function (k) {
    return String(now[k]) !== String(want[k]);
  });
  return changed ? want : {};
}

/** Whether Day 1 of the real challenge (start_date) has started at a gym, by that gym's own date: no moves out of it, or into it (res27UpdateSetup_). */
function res27GymLocked_(cfg, gym) {
  return res27GymNow_(gym).date >= (res27ParseDateKey_(cfg.start_date) || '2027-01-11');
}

/**
 * The Log line for a gym move: "Iron View → OKC · coach ranking cleared · Team Thunder and Coach Sam
 * cleared". held: the PushPress double-pay guard left their money cells as they were (1.10.0).
 */
function res27GymMoveText_(fromId, gym, cleared, owes, held) {
  var c = cleared || {};
  var people = [c.team ? 'Team ' + c.team : '', c.coach ? 'Coach ' + c.coach : ''].filter(Boolean);
  return res27GymDef_(fromId).short + ' → ' + gym.short + (c.by ? ' (by ' + c.by + ')' : '') + (c.ranking ? ' · coach ranking cleared' : '') +
    (people.length ? ' · ' + people.join(' and ') + ' cleared' : '') + (owes ? ' · now owes ' + owes : '') +
    (held ? ' · not re-priced: they pay by PushPress and aren’t marked paid (check before charging)' : '');
}

/**
 * "$99 (Zen Planner)", "$99 (PushPress)", "$49.50" or "nothing": what a move's new cells
 * (res27RepriceCells_) say they owe. At a gym with a Pay Link it's the row's Payment (PushPress),
 * never Member Billing (1.10.0). '' when they don't say.
 */
function res27OwesText_(cells, gym) {
  if (!Object.prototype.hasOwnProperty.call(cells, 'Price')) return '';
  if (!cells['Price']) return 'nothing';
  return res27Money_(cells['Price']) + (cells['Payment'] ? ' (' + (gym.payLink ? cells['Payment'] : res27MemberBilling_(gym)) + ')' : '');
}

// The double-pay guard (1.10.0 design review, 12/8/2026): someone who pays by PushPress and isn't
// marked paid may already have paid the gym they're leaving, so a move doesn't re-price them. This
// goes on their Notes, and the summary's priceCheck lists them until Kevin marks Paid (or comp) or
// takes the note off.
var RES27_PUSHPRESS_MOVED = '(paid by PushPress?): check before charging';

/** Whether a move to gym toId leaves this person's Price, Payment and Paid as they are: Payment PushPress, not marked paid or settled. */
function res27PushPressHold_(person, toId) {
  if (!person || person.gym === toId || !res27IsPushPress_(person.payment)) return false;
  var state = res27PaidState_(person.paid, person.price);
  return state !== 'paid' && state !== 'settled';
}

/**
 * Their Notes with "Moved from Downtown (paid by PushPress?): check before charging" added. A later
 * move is held too (their Payment still says PushPress), but leaving a gym without a Pay Link adds
 * nothing when a note already names the gym whose PushPress they may have paid (review, 12/8/2026:
 * "Moved from Iron View" sent Kevin to a PushPress Iron View doesn't have).
 */
function res27MovedNote_(person) {
  var notes = String(person.notes || '').trim();
  if (!res27Gym_(person.gym).payLink && res27MovedNotes_(person).length) return notes;
  return ((notes ? notes + ' · ' : '') + 'Moved from ' + res27GymDef_(person.gym).short + ' ' + RES27_PUSHPRESS_MOVED).slice(0, 2000);
}

/** The PushPress move notes on someone's Notes while they aren't marked paid or settled (the summary's priceCheck lists them). */
function res27MovedNotes_(p) {
  var state = res27PaidState_(p.paid, p.price);
  if (state === 'paid' || state === 'settled') return [];
  return String(p.notes || '').split(' · ').map(function (part) {
    return part.trim();
  }).filter(function (part) {
    return part.indexOf(RES27_PUSHPRESS_MOVED) >= 0;
  });
}

/** obj without the columns the tab doesn't have yet (a column setup adds can't make a save fail before setup runs). */
function res27OnlyHave_(tabKey, obj) {
  var have = res27Headers_(tabKey);
  var out = {};
  Object.keys(obj).forEach(function (h) {
    if (have.indexOf(h) >= 0) out[h] = obj[h];
  });
  return out;
}

function res27ChangePassword_(d, auth) {
  var current = String(d.current || '');
  var next = String(d.password || '');
  if (!current) res27Fail_('Enter your current password. Forgot it? Sign out and use Forgot password.', 'bad_password');
  // No password is longer, and hashing a huge one would tie the script up (final check, 11/24/2026).
  if (current.length > 128) res27Fail_('Your current password doesn’t match.', 'bad_password');
  if (next.length < 6) res27Fail_('Your new password needs at least 6 characters.');
  if (next.length > 128) res27Fail_('That password is too long.');
  var acct = auth.acct;
  if (res27HashPassword_(current, String(acct['Salt']), Number(acct['Rounds']) || RES27_HASH_ROUNDS) !== String(acct['Password Hash'])) {
    res27Fail_('Your current password doesn’t match.', 'bad_password');
  }
  var salt = res27RandomHex_(16);
  var version = (Number(acct['Token Version']) || 1) + 1;
  res27AssertRow_('accounts', acct._row, 'ID', auth.id);
  res27UpdateRow_('accounts', acct._row, {
    'Password Hash': res27HashPassword_(next, salt, RES27_HASH_ROUNDS),
    'Salt': salt,
    'Rounds': RES27_HASH_ROUNDS,
    'Token Version': version,
  });
  return { ok: true, token: res27IssueToken_(auth.id, version) };
}

function res27SignOutAll_(d, auth) {
  var version = (Number(auth.acct['Token Version']) || 1) + 1;
  res27AssertRow_('accounts', auth.acct._row, 'ID', auth.id);
  res27UpdateRow_('accounts', auth.acct._row, { 'Token Version': version });
  return { ok: true };
}

/* ================================================================ ask your coach ==== */

var RES27_ASK_MAX = 2000;
var RES27_ASK_PER_HOUR = 5;
var RES27_ASK_PER_DAY = 20;
var RES27_ASK_ALL_PER_HOUR = 40; // the whole app, so questions can't use up the shared daily email allowance
var RES27_ASK_NOT_SENT = 'NOT SENT'; // a Questions row's Emailed when its email failed (questions-resend sends those)

/** A gym's Coach Emails cell ("Riley: riley@x.com, Maggie: maggie@x.com" or one per line) as { riley: 'riley@x.com' }. */
function res27CoachEmails_(text) {
  var out = {};
  String(text || '').split(/[\n,;]+/).forEach(function (part) {
    var m = /^\s*(.+?)\s*[:=]\s*<?(\S+@[^\s>]+)>?\s*$/.exec(part) || /^\s*(.+?)\s+<?(\S+@[^\s>]+)>?\s*$/.exec(part);
    if (!m) return;
    var name = res27CleanText_(m[1], 60).toLowerCase();
    var email = res27CleanEmail_(m[2]);
    if (name && email) out[name] = email;
  });
  return out;
}

/** The email for a person's coach (Participants Coach column) in their gym's Coach Emails: the full name, else a unique first-name match. '' if none. */
function res27CoachEmail_(coachEmails, coach) {
  var map = res27CoachEmails_(coachEmails);
  var key = res27CleanText_(coach, 60).toLowerCase();
  if (!key) return '';
  if (map[key]) return map[key];
  // A first-name match only when one side is just a first name ("Riley" vs "Riley Smith"); two
  // different last names ("Riley Jones" vs "Riley Smith") are different coaches.
  var first = key.split(' ')[0];
  var bare = key.indexOf(' ') < 0;
  var hits = Object.keys(map).filter(function (k) {
    return k.split(' ')[0] === first && (bare || k.indexOf(' ') < 0);
  });
  return hits.length === 1 ? map[hits[0]] : '';
}

/**
 * "Ask a question" on the FAQs page (Kevin, 11/11/2026): the question is emailed to the person's
 * coach, with Reply-To set to the person so the coach just answers it. No coach yet (or no email
 * for that coach): it goes to the gym's contact email, its owner's, and says why (a gym with no
 * coaches listed, like the one-team ones, needs no reason: 1.11.0). Every question is also kept on
 * the Questions tab. The coach's address never goes back to the app. Since 11/23/2026 both come from
 * the person's gym (Gyms tab: Coach Emails, Contact Email; a blank Contact Email is Settings').
 * One whose email fails is kept with Emailed "NOT SENT": the summary's questionsUnsent lists it, and
 * node dev/live.js questions-resend sends it (12/27/2026).
 */
function res27Ask_(d, auth) {
  var cfg = res27Settings_();
  var p = res27TourPerson_(auth.person);
  var gym = res27Gym_(p.gym);
  var q = String(d.question || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (q.length < 3) res27Fail_('Type your question first.', 'bad_question');
  if (q.length > RES27_ASK_MAX) res27Fail_('That’s a long one. Please keep it under ' + RES27_ASK_MAX + ' characters.', 'bad_question');
  var hour = Utilities.formatDate(new Date(res27Now_()), RES27_TZ, 'yyyy-MM-dd-HH');
  var dayAgo = res27Now_() - 86400000;
  var lastDay = 0;
  try {
    lastDay = res27AllRows_('questions').filter(function (r) {
      return String(r['ID']).trim() === p.id && res27Time_(r['When']) > dayAgo;
    }).length;
  } catch (e) {
    /* no Questions tab yet (setup adds it): no daily count */
  }
  if (res27Count_('res27:ask:h:' + p.id + ':' + hour) >= RES27_ASK_PER_HOUR || lastDay >= RES27_ASK_PER_DAY) {
    res27Fail_('That’s a lot of questions for one day. Please wait a little, or email ' + gym.contactEmail + '.', 'busy_asks');
  }
  if (res27Count_('res27:ask:all:' + hour) >= RES27_ASK_ALL_PER_HOUR) {
    res27Fail_('Lots of questions are coming in right now. Please try again in a little while, or email ' + gym.contactEmail + '.', 'busy_asks');
  }
  res27Bump_('res27:ask:h:' + p.id + ':' + hour, 3700);
  res27Bump_('res27:ask:all:' + hour, 3700);
  var program = res27Program_(cfg, p, d.today);
  var when = program.phase === 'during' ? 'Day ' + program.dayNumber + ' of ' + program.length : program.phase === 'before' ? 'before Day 1' : 'after the challenge';
  var mail = res27EmailQuestion_(cfg, p, gym, q, when, '');
  var kept = true;
  try {
    res27AppendRow_('questions', { 'When': new Date(res27Now_()), 'ID': p.id, 'Name': p.first + ' ' + p.last, 'Email': p.email, 'Team': res27TeamOf_(p), 'Coach': mail.coach, 'Sent To': mail.to, 'Question': q, 'Emailed': mail.sent ? 'Sent' : RES27_ASK_NOT_SENT });
  } catch (e) {
    kept = false;
  }
  if (!mail.sent && !kept) res27Fail_('That didn’t go through. Please try again in a minute, or email ' + gym.contactEmail + '.', 'server');
  return { ok: true, sent: mail.sent, to: mail.toCoach ? 'coach' : 'gym', coach: mail.toCoach && mail.sent ? mail.coach : '' };
}

/** Where a person's question goes now: { to, coach, toCoach }: their coach, else the gym's contact, else Settings'. */
function res27QuestionRoute_(cfg, p, gym) {
  var coach = res27CleanText_(p.coach, 60);
  var coachEmail = res27CoachEmail_(gym.coachEmails, coach);
  return { to: coachEmail || res27CleanEmail_(gym.contactEmail) || res27CleanEmail_(cfg.contact_email), coach: coach, toCoach: !!coachEmail };
}

/**
 * Emails one question to whoever answers this person's now (res27QuestionRoute_). when: where they
 * were in the challenge ("Day 10 of 42"), or when it was asked for one sent again. late: a line
 * saying why it comes late, '' for a new one. Returns the route with sent.
 */
function res27EmailQuestion_(cfg, p, gym, q, when, late) {
  var route = res27QuestionRoute_(cfg, p, gym);
  var coach = route.coach;
  var coachEmail = route.toCoach;
  var to = route.to;
  var name = p.first + ' ' + p.last;
  var note = coachEmail ? '' : coach ? 'We don’t have an email address for Coach ' + coach + ' yet (Coach Emails on the Gyms tab), so this came to you.'
    : gym.coaches.length ? p.first + ' doesn’t have a coach assigned yet, so this came to you.' : '';
  // (1.13.0) A walkthrough's question comes back to its own address; the app answers as if it had gone on.
  if (p.tour) {
    note = 'This is from your walkthrough account, so it only went to you. In the challenge it goes to ' + (coachEmail ? 'Coach ' + coach : gym.name) + '.';
    to = res27CleanEmail_(p.email);
  }
  // Reply-To is the person, so the coach just hits Reply. An address from before the stricter check
  // ("jess@gmail.com.") can't be a Reply-To (res27Mail_ would put Settings' contact, Iron View's, in
  // its place), so replies go to the person's own gym, and the email says so instead of promising
  // that Reply reaches them (11/24/2026 review).
  var replyTo = res27CleanEmail_(p.email);
  var replyLine = replyTo ? 'Reply to this email to answer ' + p.first + ' directly.'
    : p.first + '’s email address on file (' + p.email + ') isn’t one we can send to, so replies go to ' + gym.name + ', not to ' + p.first + '.';
  var html = res27EmailFrame_(cfg, 'A question from ' + name,
    '<div style="background:#F0F2F5;border-radius:12px;padding:14px 16px;margin:0 0 16px;font-size:15px;color:#0F1925">' + res27Html_(q).replace(/\n/g, '<br>') + '</div>' +
    '<p style="margin:0 0 6px"><b>' + res27Html_(name) + '</b> · ' + res27Html_(p.email) + (res27TeamOf_(p) ? ' · Team ' + res27Html_(res27TeamOf_(p)) : '') + ' · ' + res27Html_(gym.name) + ' · ' + res27Html_(when) + '</p>' +
    (late ? '<p style="margin:0 0 6px;color:#5F6B7A">' + res27Html_(late) + '</p>' : '') +
    (note ? '<p style="margin:0 0 6px;color:#5F6B7A">' + res27Html_(note) + '</p>' : '') +
    '<p style="margin:12px 0 0;color:#5F6B7A">' + res27Html_(replyLine) + '</p>', gym);
  var text = q + '\n\n- ' + name + ' (' + p.email + ')' + (late ? '\n' + late : '') + (note ? '\n' + note : '') + '\n' + replyLine;
  var subject = (p.tour ? '[Walkthrough] ' : p.type === 'Test' ? '[Beta] ' : '') + 'Resolutions question from ' + name;
  route.to = to;
  route.sent = to ? res27Mail_(cfg, to, subject, html, text, RES27_MAIL_RESERVE, replyTo || gym.contactEmail) : false;
  return route;
}

/** The Questions tab's rows as questions-resend knows them. key: who, when and how it starts (a row number can change). */
function res27QuestionRows_() {
  return res27AllRows_('questions').map(function (r) {
    var id = res27CellText_(r['ID']);
    var at = res27Time_(r['When']);
    var question = res27CellText_(r['Question']);
    return {
      key: id + '|' + at + '|' + res27CleanText_(question, 60), id: id, at: at, question: question, row: r._row,
      sent: /^sent$/i.test(res27CellText_(r['Emailed'])), waiting: /^not sent( \(see log\))?$/i.test(res27CellText_(r['Emailed'])),
    };
  });
}

/**
 * The questions whose email didn't go (12/27/2026): Emailed says NOT SENT, from someone still taking
 * part (on Participants, not Removed, not a Test account). A blank Emailed was never recorded either
 * way, so it's never sent again, and anything else typed there ("Answered") is Kevin's call. A row
 * somebody copied on the sheet counts once, and not at all once either one says Sent.
 * [{ key, p, gym, at, question }], in sheet order. No Questions tab yet: none.
 */
function res27UnsentQuestions_(everyone) {
  if (!res27Book_().getSheetByName(RES27_TABS.questions.name)) return [];
  var people = {};
  everyone.forEach(function (p) {
    if (p && p.id && !/removed/i.test(p.status) && p.type !== 'Test') people[p.id] = p;
  });
  var rows = res27QuestionRows_();
  var seen = {};
  rows.forEach(function (r) {
    if (r.sent) seen[r.key] = true;
  });
  return rows.filter(function (r) {
    if (!people[r.id] || !r.question || seen[r.key] || !r.waiting) return false;
    seen[r.key] = true;
    return true;
  }).map(function (r) {
    return { key: r.key, p: people[r.id], gym: people[r.id].gym, at: r.at, question: r.question };
  });
}

/** When a question was asked, for people: "Jan 20, 7:00 PM". */
function res27AskedText_(at) {
  return at ? Utilities.formatDate(new Date(at), RES27_TZ, 'MMM d, h:mm a') : '?';
}

/**
 * adminQuestionResend { dryRun?, keys? } (12/27/2026, node dev/live.js questions-resend): sends the
 * questions whose email didn't go (res27UnsentQuestions_, the summary's questionsUnsent) to whoever
 * answers that person's now, and marks each one as it goes. dryRun: the list ({ key, name, email, gym,
 * asked, question (its first 60 characters), to: 'coach', 'gym contact', 'settings contact' or 'none',
 * never the address, coach }). Otherwise keys must be exactly that list's (else code 'changed',
 * nothing sent). Each row is read again right before its email goes, so one marked meanwhile is
 * skipped. Reply: { ok, sent, notSent, left, skipped }, as adminWelcomeResend's, and one run at a time
 * (code 'busy') for the same reason.
 */
function res27AdminQuestionResend_(d) {
  var cfg = res27Settings_();
  var list = res27UnsentQuestions_(res27AllPeople_());
  if (d.dryRun === true) {
    return {
      ok: true,
      dryRun: true,
      questions: list.map(function (x) {
        var gym = res27Gym_(x.gym);
        var route = res27QuestionRoute_(cfg, x.p, gym);
        return {
          key: x.key, name: (x.p.first + ' ' + x.p.last).trim(), email: x.p.email, gym: x.gym, asked: res27AskedText_(x.at), question: res27CleanText_(x.question, 60),
          to: route.toCoach ? 'coach' : res27CleanEmail_(gym.contactEmail) ? 'gym contact' : route.to ? 'settings contact' : 'none', coach: route.toCoach ? route.coach : '',
        };
      }),
    };
  }
  var want = [].concat(d.keys === undefined || d.keys === null ? [] : d.keys).map(function (k) {
    return String(k);
  }).sort();
  var have = list.map(function (x) {
    return x.key;
  }).sort();
  if (want.join('\n') !== have.join('\n')) {
    res27Fail_('The questions to send aren’t the ones on the list (' + have.length + ' now, ' + want.length + ' listed). Nothing was sent: list them again.', 'changed');
  }
  var cache = CacheService.getScriptCache();
  if (cache.get('res27:qresend')) res27Fail_('Questions are still being sent, or a send was cut off in the last few minutes. Wait 6 minutes, then list them again: the ones that went are marked Sent.', 'busy');
  cache.put('res27:qresend', '1', 360);
  var t0 = Date.now();
  var sent = 0;
  var notSent = 0;
  var left = 0;
  var skipped = 0;
  list.forEach(function (listed) {
    if (Date.now() - t0 > RES27_WELCOME_RESEND_MS) {
      left += 1;
      return;
    }
    var ok = false;
    RES27_REQ_.headers = {}; // in case somebody moved a column meanwhile
    try {
      var row = res27FindRow_('participants', 'ID', listed.p.id);
      var x = res27UnsentQuestions_(row ? [res27Person_(row, null)] : []).filter(function (q) {
        return q.key === listed.key;
      })[0];
      if (!x) {
        skipped += 1;
        return;
      }
      var asked = res27AskedText_(x.at);
      var mail = res27EmailQuestion_(cfg, x.p, res27Gym_(x.gym), x.question, 'asked ' + asked, 'This was asked on ' + asked + '. The email didn’t go out then, so it’s coming to you late.');
      ok = mail.sent;
      if (ok) res27MarkQuestion_(listed.key, mail);
      else if (!mail.to) res27Log_(x.p.email, 'Email not sent', 'Question · there’s no coach’s email or contact email to send it to');
    } catch (e) {
      console.error('res27 questions-resend ' + listed.p.id + ': ' + e);
      try {
        res27Log_(listed.p.email, 'Email not sent', 'Question · ' + String(e).slice(0, 200));
      } catch (ignore) {}
    }
    if (ok) sent += 1;
    else notSent += 1;
    try {
      SpreadsheetApp.flush();
    } catch (ignore) {}
  });
  try {
    cache.remove('res27:qresend');
  } catch (ignore) {}
  try {
    if (list.length) res27Log_('(admin)', 'Questions resent', sent + ' sent' + (notSent ? ', ' + notSent + ' not sent (see Log)' : '') + (skipped ? ', ' + skipped + ' skipped (their row changed)' : '') + (left ? ', ' + left + ' left for another run' : ''));
  } catch (e) {}
  return { ok: true, sent: sent, notSent: notSent, left: left, skipped: skipped };
}

/** Marks a question that was just sent again (a copied row too). One more try if the sheet can't be written, then the Log says so. */
function res27MarkQuestion_(key, mail) {
  for (var attempt = 0; attempt < 2; attempt++) {
    RES27_REQ_.headers = {}; // an email takes a few seconds: a column could have moved meanwhile
    try {
      res27QuestionRows_().forEach(function (r) {
        if (r.key !== key || !r.waiting) return;
        res27AssertRow_('questions', r.row, 'ID', r.id);
        res27UpdateRow_('questions', r.row, { 'Emailed': 'Sent', 'Sent To': mail.to, 'Coach': mail.coach });
      });
      return;
    } catch (e) {}
  }
  try {
    res27Log_(key.split('|')[0], 'Questions row not marked', 'Its email went out again: type Sent in its Emailed cell');
  } catch (ignore) {}
}

/* ================================================================ add-ons ==== */

/**
 * A Key as the app knows an add-on: lower case a–z, 0–9 and dashes, up to 60 characters
 * ("Sauna + cold plunge" → sauna-cold-plunge).
 */
function res27Slug_(value) {
  return String(value === null || value === undefined ? '' : value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 60).replace(/-+$/, '');
}

/** Whether an add-on's Price says it's part of the challenge ("Included"): with no Link, it's only shown. */
function res27IsIncluded_(price) {
  return /^included\b/i.test(String(price || '').trim());
}

/** The Add-ons tab's rows, [] before setup adds the tab. */
function res27AddOnRows_() {
  return res27Book_().getSheetByName(RES27_TABS.addons.name) ? res27AllRows_('addons') : [];
}

/**
 * The Add-ons tab read into each gym's list (1.10.0): { items, byGym: { okc: [item index, ...] },
 * hidden: { okc: [index, ...] }, problems: [...] }. Never throws: a row it can't use is left out
 * and listed in problems (the summary's addOnProblems, live.js addons), which name the row and
 * the column, never what's in it (a Notify Email stays on the server).
 * Each cell loses a leading apostrophe before = + - @ (the one that keeps it text). Who: Members,
 * Everyone or blank; anything else hides the row (fail closed). Show: blank or TRUE shows it,
 * anything else hides it. A Link that isn't a clean https link hides the row (it never becomes a
 * request). A Price that says Included, with no Link, is only shown (1.11.0, Kevin 12/9/2026: "just
 * write that an inbody scan is included"). A gym's list is the rows for that gym or All in sheet
 * order; a gym's own row with an All row's Key takes its place there (before Show, so Show FALSE on
 * it hides the All row for that gym); a second row with the same Key for the same gym is skipped.
 * An item: { key, gym ('all' or an id), name, price, who ('Everyone'|'Members'), link, button,
 * summary, details: [lines], kind ('link'|'request'|'included'), notify: [addresses], notifyState ('set',
 * 'invalid' or ''), show, why (what hides it), row }.
 */
function res27ParseAddOns_(rows) {
  var items = [];
  var problems = [];
  var columns = ['Gym', 'Key', 'Add-on', 'Price', 'Who', 'Link', 'Button', 'Summary', 'Details', 'Notify Email', 'Show'];
  rows.forEach(function (r) {
    var cell = function (h) {
      var v = r[h];
      if (v === true || v === false) return v ? 'TRUE' : 'FALSE';
      return v === null || v === undefined || res27IsDate_(v) ? '' : String(v).trim().replace(/^'(?=[=+\-@])/, '');
    };
    if (!columns.some(function (h) { return cell(h); })) return; // a blank row
    var where = 'Add-ons row ' + r._row + ': ';
    var gymText = cell('Gym');
    var gym = /^all$/i.test(gymText) ? 'all' : res27GymId_(gymText);
    if (!gym) return problems.push(where + 'Gym isn’t a gym (use a gym’s id or name, or All), so it’s skipped');
    var name = res27CleanText_(cell('Add-on'), 60);
    if (!name) return problems.push(where + 'no Add-on name, so it’s skipped');
    var key = res27Slug_(cell('Key')) || res27Slug_(name);
    if (!key) return problems.push(where + 'no Key (and no letters or digits in the name to make one), so it’s skipped');
    var item = {
      key: key, gym: gym, name: name, price: res27CleanText_(cell('Price'), 60), who: 'Everyone', link: '', button: '',
      summary: res27CleanText_(cell('Summary'), 160), details: [], kind: 'request', notify: [], notifyState: '', show: true, why: '', row: r._row,
    };
    var who = cell('Who');
    if (/^members?\b/i.test(who)) item.who = 'Members';
    else if (who && !/^everyone$/i.test(who)) item.why = 'Who isn’t Everyone or Members';
    if (cell('Link')) {
      item.kind = 'link';
      item.link = res27CleanLink_(cell('Link'));
      if (!item.link) item.why = item.why || 'Link isn’t a clean https:// link';
    } else if (res27IsIncluded_(item.price)) {
      item.kind = 'included';
    }
    item.button = item.kind === 'included' ? '' : res27CleanText_(cell('Button'), 40) || (item.kind === 'link' ? 'Learn more' : 'Request it');
    item.details = cell('Details').slice(0, 1200).split(/\r?\n/).map(function (line) {
      return res27CleanText_(line, 1200).replace(/^[-•*]+\s*/, '');
    }).filter(Boolean).slice(0, 8);
    var notify = cell('Notify Email');
    if (notify && item.kind === 'request') {
      var parts = notify.split(/[\s,;]+/).filter(Boolean);
      var clean = parts.map(res27CleanEmail_);
      if (!parts.length || parts.length > RES27_ADDON_NOTIFY_MAX || clean.some(function (e) { return !e; })) {
        item.notifyState = 'invalid';
        problems.push(where + 'Notify Email isn’t one or more valid addresses, so its requests go to the gym’s contact');
      } else {
        item.notify = clean.filter(function (e, i) { return clean.indexOf(e) === i; });
        item.notifyState = 'set';
      }
    }
    var show = cell('Show');
    if (show && !res27Truthy_(show)) item.show = false;
    if (item.why) problems.push(where + item.why + ', so it’s hidden');
    items.push(item);
  });
  var byGym = {};
  var hidden = {};
  var dups = {};
  RES27_GYMS.forEach(function (g) {
    var slots = [];
    var at = {};
    items.forEach(function (item, i) {
      if (item.gym !== 'all' && item.gym !== g.id) return;
      if (!Object.prototype.hasOwnProperty.call(at, item.key)) {
        at[item.key] = slots.length;
        slots.push(i);
        return;
      }
      var there = items[slots[at[item.key]]];
      if (there.gym === 'all' && item.gym !== 'all') slots[at[item.key]] = i; // the gym's own row takes the All row's place
      else if (!(there.gym !== 'all' && item.gym === 'all')) dups[item.row] = there.row; // the same Key twice: the later is skipped
    });
    byGym[g.id] = slots.filter(function (i) {
      return items[i].show && !items[i].why;
    });
    hidden[g.id] = slots.filter(function (i) {
      return !(items[i].show && !items[i].why);
    });
  });
  Object.keys(dups).forEach(function (row) {
    problems.push('Add-ons row ' + row + ': the same Key as row ' + dups[row] + ' for the same gym, so it’s skipped');
  });
  return { items: items, byGym: byGym, hidden: hidden, problems: problems };
}

/** res27ParseAddOns_ of the Add-ons tab, cached a minute like the Gyms tab ('res27:addons'; adminAddOns and setup clear it). */
function res27AddOnData_() {
  if (RES27_REQ_.addOns) return RES27_REQ_.addOns;
  var cache = CacheService.getScriptCache();
  var hit = cache.get('res27:addons');
  var out = hit ? JSON.parse(hit) : null;
  if (!out) {
    out = res27ParseAddOns_(res27AddOnRows_());
    try {
      cache.put('res27:addons', JSON.stringify(out), 60);
    } catch (e) {
      /* too big to cache: read each time */
    }
  }
  RES27_REQ_.addOns = out;
  return out;
}

/** A gym's add-ons people can see, in order (none before setup adds the tab). */
function res27GymAddOns_(gymId) {
  var data = res27AddOnData_();
  return (data.byGym[gymId] || []).map(function (i) {
    return data.items[i];
  });
}

/** One of a gym's add-ons people can see, by key, or null. */
function res27FindAddOn_(gymId, key) {
  return res27GymAddOns_(gymId).filter(function (item) {
    return item.key === key;
  })[0] || null;
}

/** An add-on as the app sees it (never who it's emailed to). */
function res27PublicAddOn_(item) {
  return { key: item.key, name: item.name, price: item.price, who: item.who, link: item.link, button: item.button, summary: item.summary, details: item.details.slice(), kind: item.kind };
}

/**
 * Where an add-on's requests are emailed (1.10.0): its Notify Email(s), with a copy to the gym's
 * Contact Email, its owner's (1.11.0, Kevin 12/9/2026: "any add ons ... go to the gym owner of each
 * gym"); with no Notify Email (or one that isn't valid), the Contact Email itself; a gym with none:
 * Settings' contact_email (fallback: true, so the email and Sent To say so). { to: [addresses],
 * copy: the gym's address when it's only copied (else ''), via: 'set'|'gym contact'|
 * 'settings contact'|'', fallback }.
 */
function res27AddOnRoute_(cfg, gym, item) {
  var gymContact = res27CleanEmail_((res27GymRows_()[gym.id] || {})['Contact Email']);
  if (item.notify && item.notify.length) {
    return { to: item.notify.slice(), copy: gymContact && item.notify.indexOf(gymContact) < 0 ? gymContact : '', via: 'set', fallback: false };
  }
  if (gymContact) return { to: [gymContact], copy: '', via: 'gym contact', fallback: false };
  var contact = res27CleanEmail_(cfg.contact_email);
  return { to: contact ? [contact] : [], copy: '', via: contact ? 'settings contact' : '', fallback: true };
}

/**
 * A route in words, never the address: 'set' (its own Notify Email; ', copy to gym contact' when the
 * gym hears too), 'gym contact', 'settings contact' or 'none' (no address anywhere).
 */
function res27RouteWord_(route) {
  return (route.via || 'none') + (route.copy ? ', copy to gym contact' : '');
}

/**
 * Where an add-on's requests go, as admin replies and live.js say it: res27RouteWord_, or 'invalid'
 * (a Notify Email that isn't valid, so the gym's contact gets them). '' for an add-on nobody asks for
 * (a link or an included one).
 */
function res27NotifyWord_(cfg, gym, item) {
  if (item.kind !== 'request') return '';
  return item.notifyState === 'invalid' ? 'invalid' : res27RouteWord_(res27AddOnRoute_(cfg, gym, item));
}

/** A cell as text: trimmed, without the apostrophe res27SafeCell_ puts before = + - @ (a plain-text cell may keep it). */
function res27CellText_(v) {
  return v === null || v === undefined || res27IsDate_(v) ? '' : String(v).trim().replace(/^'(?=[=+\-@])/, '');
}

/**
 * The add-ons a sign-up asked for (register's addOns: keys from the Add-ons step), checked before
 * the lock: request add-ons still offered at this gym to this type, deduplicated, at most
 * RES27_ADDON_PICKS (a link add-on's key is dropped: nothing is recorded for those). Anything else
 * means the page's list is out of date: code 'addons', and the page loads the gym's add-ons again.
 */
function res27AddOnPicks_(raw, gym, type) {
  if (raw === undefined || raw === null) return [];
  var changed = 'The add-ons at ' + gym.short + ' just changed. Take another look, then tap Create my account again.';
  if (!Array.isArray(raw) || raw.length > 50) res27Fail_(changed, 'addons');
  var seen = {};
  var out = [];
  raw.forEach(function (k) {
    if (typeof k !== 'string' || !k.trim() || k.length > 60) res27Fail_(changed, 'addons');
    var key = k.trim().toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    var item = res27FindAddOn_(gym.id, key);
    if (!item || (item.who === 'Members' && type === 'Remote')) res27Fail_(changed, 'addons');
    if (item.kind === 'request') out.push(item);
  });
  if (out.length > RES27_ADDON_PICKS) res27Fail_(changed, 'addons');
  return out;
}

/** The Add-on Requests tab's rows, read once per request (1.10.0); [] before setup adds the tab. */
function res27RequestRows_() {
  if (RES27_REQ_.requestRows) return RES27_REQ_.requestRows;
  var rows = res27Book_().getSheetByName(RES27_TABS.addonrequests.name) ? res27AllRows_('addonrequests') : [];
  RES27_REQ_.requestRows = rows;
  return rows;
}

/** Billed "Cancelled" (any case; Canceled too): Kevin or the gym called the request off. */
function res27RequestCancelled_(r) {
  return /^cancell?ed$/i.test(String(r['Billed'] === null || r['Billed'] === undefined ? '' : r['Billed']).trim());
}

/** A request row a Test account made (never emailed, never in the summary's lists). */
function res27RequestIsTest_(r) {
  return String(r['Type'] === null || r['Type'] === undefined ? '' : r['Type']).trim() === 'Test';
}

/** A person's request rows: only where both ID and Email match, so a column sorted on its own can't show or count someone else's. */
function res27PersonRequests_(id, email) {
  var want = String(email || '').trim().toLowerCase();
  return res27RequestRows_().filter(function (r) {
    return String(r['ID']).trim() === id && String(r['Email']).trim().toLowerCase() === want;
  });
}

/** 'sent', 'held', 'test' or 'not_sent', from a request row's Emailed cell. */
function res27RequestStatus_(emailed) {
  var t = String(emailed === null || emailed === undefined ? '' : emailed).trim();
  if (t === 'Sent') return 'sent';
  if (/^test/i.test(t)) return 'test';
  if (/^held/i.test(t)) return 'held';
  return 'not_sent';
}

/** The Participants Add-ons cell: "Recovery pass ($99); Nutrition coaching ($125 for 6 weeks)", from rows that aren't cancelled or Test. */
function res27MirrorText_(rows) {
  return rows.filter(function (r) {
    return !res27RequestCancelled_(r) && !res27RequestIsTest_(r);
  }).map(function (r) {
    var name = res27CellText_(r['Add-on']);
    var price = res27CellText_(r['Price']);
    return name + (name && price ? ' (' + price + ')' : '');
  }).filter(Boolean).join('; ').slice(0, 2000);
}

/** Rewrites someone's Add-ons cell on Participants from the tab, inside the caller's lock (nothing before setup adds the column). Returns the text. */
function res27WriteMirror_(rowNumber, id, email) {
  RES27_REQ_.requestRows = null;
  var text = res27MirrorText_(res27PersonRequests_(id, email));
  var cells = res27OnlyHave_('participants', { 'Add-ons': text });
  if (Object.keys(cells).length && rowNumber) {
    res27AssertRow_('participants', rowNumber, 'ID', id);
    res27UpdateRow_('participants', rowNumber, cells);
  }
  return text;
}

/** Adds rows to the end of a tab in one write, making room first (a sign-up's add-on requests). Returns the first row's number. */
function res27AppendRows_(tabKey, objs) {
  var sheet = res27Sheet_(tabKey);
  var headers = res27Headers_(tabKey);
  var values = objs.map(function (obj) {
    return headers.map(function (h) {
      return h && Object.prototype.hasOwnProperty.call(obj, h) ? res27SafeCell_(obj[h]) : '';
    });
  });
  var start = sheet.getLastRow() + 1;
  var last = start + values.length - 1;
  if (last > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), last - sheet.getMaxRows());
  sheet.getRange(start, 1, values.length, headers.length).setValues(values);
  RES27_REQ_.requestRows = null;
  return start;
}

/**
 * Puts new add-on requests on the Add-on Requests tab in one write and rewrites the person's
 * Add-ons cell, inside the caller's script lock (1.10.0). who: { id, first, last, email, type, row
 * (their Participants row) }. One they already have (not cancelled) isn't added again: a sign-up
 * that died between its writes and is finished later, or a second tap. Returns, per item,
 * { item, key (the row's Key), added, emailed (that row's Emailed) }.
 */
function res27AddRequests_(who, gym, items) {
  var test = who.type === 'Test';
  var mine = res27PersonRequests_(who.id, who.email);
  var now = new Date(res27Now_());
  var out = [];
  var rows = [];
  items.forEach(function (item) {
    var key = who.id + '|' + gym.id + '|' + item.key;
    var had = res27OpenRequest_(mine, key, test);
    if (had) return out.push({ item: item, key: key, added: false, emailed: String(had['Emailed'] || '') });
    var row = {
      'When': now, 'Key': key, 'ID': who.id, 'Name': (who.first + ' ' + who.last).trim(), 'Email': who.email, 'Gym': gym.short, 'Type': who.type,
      'Add-on': item.name, 'Price': item.price, 'Sent To': '', 'Emailed': test ? 'Test: not sent' : '',
    };
    rows.push(row);
    out.push({ item: item, key: key, added: true, emailed: row['Emailed'] });
  });
  if (rows.length) {
    res27AppendRows_('addonrequests', rows);
    // Sent now, so a write that fails counts as not saved here, never as the Add-ons cell below.
    SpreadsheetApp.flush();
  }
  // The Add-ons cell is only a copy of the tab. One that can't be written (Participants sorted by
  // hand, a passing Sheets error) is logged, and the saved requests still count and still go out
  // (review, 12/8/2026: the sign-up said they weren't saved and nobody was emailed). The cell
  // catches up the next time their requests change.
  try {
    res27WriteMirror_(who.row, who.id, who.email);
    SpreadsheetApp.flush();
  } catch (e) {
    try {
      res27Log_(who.email, 'Add-ons cell not written', String((e && e.message) || e).slice(0, 300));
    } catch (ignore) {}
  }
  return out;
}

/**
 * Their request with this Key that still counts, or null: not cancelled, and not a Test row unless
 * they're a Test account themselves (a beta tester's own practice requests count for them).
 */
function res27OpenRequest_(mine, key, test) {
  return mine.filter(function (r) {
    return String(r['Key']).trim() === key && !res27RequestCancelled_(r) && (test || !res27RequestIsTest_(r));
  }).pop() || null;
}

/** "A", "A and B", "A, B and C". */
function res27JoinNames_(names) {
  return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
}

/**
 * The email about some add-on requests (1.10.0, Kevin 12/8/2026: "Email + list on sheet"): who
 * asked, for what, and that Reply reaches them (Reply-To is the person). theirs: [{ item, key }], the
 * ones this address handles; copies (1.11.0): ones somebody else handles, that the gym's owner is
 * only told about. opts.fallback: it came here because the gym has no working Contact Email. opts.sample:
 * addons-test's made-up request, marked TEST, in words for the people who run the add-on (they've
 * never heard of live.js, and a reply to it reaches the gym, not a person: 1.10.1).
 */
function res27RequestEmail_(cfg, who, gym, theirs, copies, opts) {
  var sample = !!(opts && opts.sample);
  var entries = theirs.concat(copies);
  var name = (who.first + ' ' + who.last).trim();
  var n = entries.length;
  var subject = (sample ? '[TEST] ' : '') + '[' + gym.short + '] ' + (n === 1 ? 'Add-on request: ' + entries[0].item.name : 'Add-on requests (' + n + ')') + ' · ' + name;
  var lines = entries.map(function (e) {
    return e.item.name + (e.item.price ? ' — ' + e.item.price : '');
  });
  var reply = res27CleanEmail_(who.email);
  var intro = name + (who.email ? ' (' + who.email + ')' : '') + ' at ' + gym.name + ' (' + (who.type === 'Remote' ? 'Remote' : 'Member') + ') asked for:';
  var noReply = 'Their email address on file isn’t one a reply can reach, so look it up on Participants.';
  var one = copies.length === 1;
  var replyLine;
  var copyLine = '';
  if (theirs.length) {
    replyLine = sample ? 'On a real one, your reply goes straight to the person who asked. Please confirm with them before billing or booking.' :
      (reply ? 'Reply to this email to reach them.' : noReply) + ' Please confirm with ' + who.first + ' before billing or booking.';
    if (copies.length) {
      copyLine = res27JoinNames_(copies.map(function (e) {
        return e.item.name;
      })) + ' also went to ' + (one ? 'the person who runs it, so that one is' : 'the people who run them, so those are') + ' just so you know.';
    }
  } else {
    // The gym's copy: somebody else handles it.
    replyLine = 'Just so you know: ' + (one ? 'this also went to the person who runs it' : 'these also went to the people who run them') + ', and they’ll reach out to ' + (sample ? 'the person who asked' : who.first) + '.' +
      (sample ? '' : ' ' + (reply ? 'Replying to this email reaches ' + who.first + ' too.' : noReply));
  }
  var fallbackLine = opts && opts.fallback ? gym.name + ' has no working Contact Email on the Gyms tab, so this came to you. It’s also listed on the Add-on Requests tab.' : '';
  var sampleLine = sample ? 'This is a test, so you can see what a request looks like. Nobody asked for anything, and there’s nothing to do.' : '';
  var html = res27EmailFrame_(cfg, (sample ? 'TEST: ' : '') + (n === 1 ? 'Add-on request' : 'Add-on requests'),
    (sampleLine ? '<p style="margin:0 0 14px;color:#B42318"><b>' + res27Html_(sampleLine) + '</b></p>' : '') +
    '<p style="margin:0 0 12px">' + res27Html_(intro) + '</p>' +
    '<div style="background:#F0F2F5;border-radius:12px;padding:14px 16px;margin:0 0 16px;font-size:15px;color:#0F1925">' + lines.map(res27Html_).join('<br>') + '</div>' +
    '<p style="margin:0">' + res27Html_(replyLine) + '</p>' +
    (copyLine ? '<p style="margin:12px 0 0">' + res27Html_(copyLine) + '</p>' : '') +
    (fallbackLine ? '<p style="margin:12px 0 0;color:#5F6B7A">' + res27Html_(fallbackLine) + '</p>' : ''), gym);
  var text = (sampleLine ? sampleLine + '\n\n' : '') + intro + '\n' + lines.map(function (l) {
    return '- ' + l;
  }).join('\n') + '\n\n' + replyLine + (copyLine ? '\n' + copyLine : '') + (fallbackLine ? '\n' + fallbackLine : '');
  return { subject: subject, html: html, text: text, replyTo: reply || gym.contactEmail };
}

/**
 * Emails a person's new add-on requests (1.10.0): one email per address, holding all of this
 * person's requests that go to it, then each row's Emailed and Sent To say what happened ('Sent',
 * 'HELD (hourly limit)', 'NOT SENT (see Log)'). A Test account's are never emailed. Past
 * RES27_ADDON_MAIL_PER_HOUR in the hour (the whole app) a request waits: node dev/live.js
 * addons-resend sends it. opts.admin (Kevin's addons-resend) skips that limit. The gym's own address
 * goes last: it's copied (1.11.0) on the requests whoever runs them has been sent, in the same email
 * as any of its own. A copy never holds a request up: one that fails is only on the Log, and one
 * on its own doesn't count toward the hour. entries: [{ item, key }].
 * Returns { key: 'sent'|'held'|'not_sent'|'test' }.
 */
function res27SendRequests_(cfg, who, gym, entries, opts) {
  opts = opts || {};
  var status = {};
  if (who.type === 'Test') {
    entries.forEach(function (e) {
      status[e.key] = 'test';
    });
    return status;
  }
  var routes = {};
  var order = [];
  var gymCopy = '';
  entries.forEach(function (e) {
    var route = routes[e.key] = res27AddOnRoute_(cfg, gym, e.item);
    gymCopy = gymCopy || route.copy;
    route.to.forEach(function (to) {
      if (order.indexOf(to) < 0) order.push(to);
    });
  });
  if (gymCopy) {
    order = order.filter(function (to) {
      return to !== gymCopy;
    }).concat(gymCopy);
  }
  var hourKey = 'res27:aomail:' + res27HourKey_();
  var result = {};
  var copied = {};
  order.forEach(function (to) {
    var theirs = entries.filter(function (e) {
      return routes[e.key].to.indexOf(to) >= 0;
    });
    var copies = entries.filter(function (e) {
      return routes[e.key].copy === to && routes[e.key].to.every(function (t) {
        return result[t] === 'sent';
      });
    });
    if (theirs.length && !opts.admin && res27Count_(hourKey) >= RES27_ADDON_MAIL_PER_HOUR) {
      result[to] = 'held';
      try {
        if (res27Bump_('res27:aoheld:' + res27HourKey_(), 3700) === 1) {
          res27Log_('(add-ons)', 'Add-on emails held', 'More than ' + RES27_ADDON_MAIL_PER_HOUR + ' add-on emails this hour: the rest are saved with Emailed "HELD (hourly limit)". Send them with node dev/live.js addons-resend.');
        }
      } catch (ignore) {}
      theirs = [];
    }
    if (!theirs.length && !copies.length) return;
    if (theirs.length && !opts.admin) res27Bump_(hourKey, 3700);
    var mail = res27RequestEmail_(cfg, who, gym, theirs, copies, {
      fallback: theirs.some(function (e) {
        return routes[e.key].fallback;
      }),
    });
    var ok = res27Mail_(cfg, to, mail.subject, mail.html, mail.text, RES27_MAIL_RESERVE, mail.replyTo, res27FromName_(gym));
    if (theirs.length) result[to] = ok ? 'sent' : 'failed';
    if (ok) {
      copies.forEach(function (e) {
        copied[e.key] = to;
      });
    }
  });
  RES27_REQ_.requestRows = null;
  var mine = res27PersonRequests_(who.id, who.email);
  entries.forEach(function (e) {
    var route = routes[e.key];
    var got = route.to.map(function (to) {
      return result[to];
    });
    var s = !route.to.length || got.indexOf('failed') >= 0 ? 'not_sent' : got.indexOf('held') >= 0 ? 'held' : 'sent';
    status[e.key] = s;
    var row = res27OpenRequest_(mine, e.key, false);
    if (!row) return;
    try {
      res27AssertRow_('addonrequests', row._row, 'Key', e.key);
      res27UpdateRow_('addonrequests', row._row, {
        'Sent To': route.to.join(', ') + (route.fallback && route.to.length ? ' (fallback)' : '') + (copied[e.key] ? ', copy to ' + copied[e.key] : ''),
        'Emailed': s === 'sent' ? 'Sent' : s === 'held' ? 'HELD (hourly limit)' : route.to.length ? 'NOT SENT (see Log)' : 'NOT SENT (no address)',
      });
    } catch (err) {
      /* the tab was just rearranged: the row keeps its old Emailed, and the summary lists it */
    }
  });
  return status;
}

/** A person's requests for the app, newest first: [{ key, gym, name, price, at: 'yyyy-mm-dd' }] (cancelled ones left out). */
function res27MyAddOns_(person) {
  var rows;
  try {
    rows = res27PersonRequests_(person.id, person.email);
  } catch (e) {
    return [];
  }
  var test = person.type === 'Test';
  return rows.filter(function (r) {
    return !res27RequestCancelled_(r) && (test || !res27RequestIsTest_(r));
  }).map(function (r) {
    var parts = String(r['Key']).trim().split('|');
    var when = r['When'];
    return {
      key: parts[2] || res27Slug_(r['Add-on']),
      gym: parts[1] || res27GymId_(r['Gym']) || '',
      name: res27CellText_(r['Add-on']),
      price: res27CellText_(r['Price']),
      at: res27IsDate_(when) ? Utilities.formatDate(when, RES27_TZ, 'yyyy-MM-dd') : '',
      t: res27Time_(when),
      row: r._row,
    };
  }).sort(function (a, b) {
    return b.t - a.t || b.row - a.row;
  }).map(function (a) {
    return { key: a.key, gym: a.gym, name: a.name, price: a.price, at: a.at };
  });
}

/**
 * requestAddOn { token, addOn } (1.10.0): asks for one of the person's gym's request add-ons from the
 * app. Under the script lock: the person read again, a request they already have (not cancelled)
 * found, else the row added and their Add-ons cell rewritten. Then, after the lock, the email to
 * whoever runs it. Already asked and emailed: ok with already: true, nothing new. Already asked but
 * its email didn't go (failed, or held by the hourly limit): the email is tried again, unless that
 * request is still being sent (no Emailed yet, under RES27_ADDON_SENDING_MS old: a second tap, or
 * the sign-up's own emails), which answers already: true, status 'held'. At most
 * RES27_ADDON_PER_HOUR an hour and RES27_ADDON_PER_DAY new rows a day per person (code 'slow'). A
 * Test account's requests are saved but never emailed (status 'test', test: true).
 * Reply: { ok, status: 'sent'|'held'|'not_sent'|'test', request: { key, gym, name, price, at },
 * addOns: (all their requests, as on the person), already?, test? }.
 */
function res27RequestAddOn_(d, auth) {
  var cfg = res27Settings_();
  var book = res27Book_();
  if (!book.getSheetByName(RES27_TABS.addons.name) || !book.getSheetByName(RES27_TABS.addonrequests.name)) {
    res27Fail_('Add-ons aren’t ready yet. Please try again in a few minutes.', 'not_ready');
  }
  var key = typeof d.addOn === 'string' ? d.addOn.trim().toLowerCase() : '';
  var gone = 'That add-on isn’t offered any more.';
  if (!key || key.length > 60) res27Fail_(gone, 'addons');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var person;
  var gym;
  var entry;
  var had = null;
  var status = '';
  try {
    RES27_REQ_.headers = {};
    RES27_REQ_.requestRows = null;
    person = res27LoadPerson_(auth.id);
    if (!person) res27Fail_('Please sign in again.', 'auth');
    gym = res27Gym_(person.gym);
    if (/removed/i.test(person.status)) res27Fail_('This account is no longer active. Questions? Email ' + gym.contactEmail + '.', 'inactive');
    var item = res27FindAddOn_(person.gym, key);
    if (!item || item.kind !== 'request' || (item.who === 'Members' && person.type === 'Remote')) res27Fail_(gone, 'addons');
    var mine = res27PersonRequests_(person.id, person.email);
    entry = { item: item, key: person.id + '|' + gym.id + '|' + item.key };
    had = res27OpenRequest_(mine, entry.key, person.type === 'Test');
    if (had) {
      status = res27RequestStatus_(had['Emailed']);
      if (status === 'not_sent' && !res27CellText_(had['Emailed']) && res27Now_() - res27Time_(had['When']) < RES27_ADDON_SENDING_MS) status = 'sending';
    }
    if (!had || status === 'not_sent' || status === 'held') {
      var slow = 'That’s a lot of requests at once. Please try again later, or email ' + gym.contactEmail + '.';
      var hourKey = 'res27:ao:' + person.id + ':' + res27HourKey_();
      var dayAgo = res27Now_() - 86400000;
      if (res27Count_(hourKey) >= RES27_ADDON_PER_HOUR) res27Fail_(slow, 'slow');
      if (!had && mine.filter(function (r) {
        return res27Time_(r['When']) > dayAgo;
      }).length >= RES27_ADDON_PER_DAY) res27Fail_(slow, 'slow');
      res27Bump_(hourKey, 3700);
      if (!had) res27AddRequests_({ id: person.id, first: person.first, last: person.last, email: person.email, type: person.type, row: person.row }, gym, [item]);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  var out = { ok: true };
  if (had && /^(sent|test|sending)$/.test(status)) {
    out.already = true;
    if (status === 'sending') status = 'held';
  } else if (person.type === 'Test') {
    status = 'test';
  } else {
    try {
      status = res27SendRequests_(cfg, person, gym, [entry])[entry.key] || 'not_sent';
    } catch (e) {
      status = 'not_sent';
    }
  }
  if (!had) {
    try {
      res27Log_(person.email, 'Asked for an add-on', gym.short + ' · ' + entry.item.name + (entry.item.price ? ' (' + entry.item.price + ')' : '') + (person.type === 'Test' ? ' · Test account: not emailed' : ''));
    } catch (e) {}
  }
  RES27_REQ_.requestRows = null;
  var at = Date.now(); // (just before the list is read again: see res27Bootstrap_'s at)
  var mineNow = res27MyAddOns_(person);
  out.status = status;
  out.request = mineNow.filter(function (a) {
    return a.key === entry.item.key && a.gym === gym.id;
  })[0] || null;
  out.addOns = mineNow;
  // (A walkthrough's reads as a real one's would: nobody was emailed.)
  if (person.tour) out.status = 'sent';
  else if (person.type === 'Test') out.test = true;
  out.at = at; // (the app keeps this list over an older copy's)
  return out;
}

/**
 * The request rows that count (1.10.0): not cancelled, not a Test row, and not someone whose Status
 * is Removed or who is a Test account now (a row keeps the Type it was made with, and Kevin may move
 * someone to Test after they asked: review, 12/8/2026, addons-resend emailed the gym about them).
 * [{ key, id, name, email, gym, addOnKey, addOn, price, type, emailed, row }], in sheet order. The
 * summary's lists and addons-resend read these.
 */
function res27CountedRequests_(everyone) {
  var skip = {};
  (everyone || []).forEach(function (p) {
    if (p && p.id && (/removed/i.test(p.status) || p.type === 'Test')) skip[p.id] = true;
  });
  return res27RequestRows_().filter(function (r) {
    var id = res27CellText_(r['ID']);
    return id && !res27RequestCancelled_(r) && !res27RequestIsTest_(r) && !skip[id];
  }).map(function (r) {
    var key = res27CellText_(r['Key']);
    var parts = key.split('|');
    return {
      key: key,
      id: res27CellText_(r['ID']),
      name: res27CellText_(r['Name']),
      email: res27CellText_(r['Email']).toLowerCase(),
      gym: res27GymId_(parts[1]) || res27GymId_(r['Gym']) || RES27_DEFAULT_GYM,
      addOnKey: parts[2] || res27Slug_(r['Add-on']),
      addOn: res27CellText_(r['Add-on']),
      price: res27CellText_(r['Price']),
      type: res27CellText_(r['Type']),
      emailed: res27CellText_(r['Emailed']),
      row: r._row,
    };
  });
}

/** "OKC · Recovery pass: Sam Lee, Ann Ruiz": one line per gym and add-on, gyms in their usual order. */
function res27RequestLines_(requests) {
  var groups = {};
  var order = [];
  requests.forEach(function (r) {
    var k = r.gym + '|' + r.addOnKey;
    if (!groups[k]) {
      groups[k] = { gym: r.gym, addOn: r.addOn, names: [] };
      order.push(k);
    }
    groups[k].names.push(r.name || r.email);
  });
  var rank = {};
  RES27_GYMS.forEach(function (g, i) {
    rank[g.id] = i;
  });
  return order.map(function (k, i) {
    return { g: groups[k], i: i };
  }).sort(function (a, b) {
    return rank[a.g.gym] - rank[b.g.gym] || a.i - b.i;
  }).map(function (x) {
    return res27GymDef_(x.g.gym).short + ' · ' + x.g.addOn + ': ' + x.g.names.join(', ');
  });
}

/** The requests that count whose email didn't go: failed, held by the hourly limit, or never tried. */
function res27UnsentRequests_(everyone) {
  return res27CountedRequests_(everyone).filter(function (r) {
    return r.emailed !== 'Sent';
  });
}

/**
 * An add-on as it is now at a gym, shown there or not (Show FALSE, a bad Who): what addons-resend
 * and addons-test route by. One that's gone from the tab is the request row's own name and price,
 * with no Notify Email, so it goes to the gym's contact. Null only for a key the tab never had,
 * when `row` isn't given.
 */
function res27AnyAddOn_(gymId, key, row) {
  var data = res27AddOnData_();
  var found = null;
  [].concat(data.byGym[gymId] || [], data.hidden[gymId] || []).forEach(function (i) {
    if (!found && data.items[i].key === key) found = data.items[i];
  });
  if (found || !row) return found;
  return { key: key, gym: gymId, name: res27CellText_(row['Add-on']) || key, price: res27CellText_(row['Price']), who: 'Everyone', link: '', button: '', summary: '', details: [], kind: 'request', notify: [], notifyState: '', show: false, why: '', row: 0 };
}

/* ---------------------------------------------------------------- add-ons: admin ---- */

/** What adminAddOns takes for each row, and what each field becomes on the tab. */
var RES27_ADDON_FIELDS = ['gym', 'key', 'addOn', 'price', 'who', 'link', 'button', 'summary', 'details', 'notify', 'show', 'notes'];

/**
 * adminAddOns { rows, dryRun? } (1.10.0): replaces the whole Add-ons tab with `rows` (node dev/live.js
 * addons-load, from content/private/addons-2027.json, the one place they're kept: hand edits on the
 * tab are replaced at the next load). A row: { gym (id, name or All), key?, addOn, price?, who?
 * (Everyone or Members), link?, button?, summary?, details? (text, or a list of lines), notify?
 * (an address or a list, request add-ons only), show? (true/false), notes? }. Every row is checked
 * first; any problem and nothing is written: { ok: false, code: 'rows', error, errors: ['row 3:
 * link isn’t a clean https:// link'] } (the row and the field, never what's in it). dryRun: what
 * each gym's list would be, and what's added, removed or changed against the tab now. Notify
 * addresses never come back: only where requests would go ('set', 'gym contact', 'settings contact').
 * Reply: { ok, dryRun?, rows, byGym: { okc: { count, added, removed, changed, hidden, list: [{ key,
 * name, kind, who, notify }] } } }.
 */
function res27AdminAddOns_(d) {
  if (!res27Book_().getSheetByName(RES27_TABS.addons.name)) res27Fail_('The Add-ons tab isn’t there yet: run node dev/live.js setup first.', 'not_ready');
  var rows = d.rows;
  if (!Array.isArray(rows)) res27Fail_('rows needs to be a list of add-ons, like { "rows": [ { "gym": "okc", "addOn": "..." } ] }.', 'rows');
  if (rows.length > 200) res27Fail_('That’s more than 200 add-ons. Nothing was written.', 'rows');
  var errors = [];
  var cells = [];
  rows.forEach(function (raw, i) {
    var where = 'row ' + (i + 1) + ': ';
    var bad = function (why) {
      errors.push(where + why);
    };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('isn’t an add-on ({ "gym": ..., "addOn": ... })');
    Object.keys(raw).forEach(function (k) {
      if (RES27_ADDON_FIELDS.indexOf(k) < 0) bad('has a field the tab doesn’t take (' + res27CleanText_(k, 30) + '); use ' + RES27_ADDON_FIELDS.join(', '));
    });
    var text = function (field, max) {
      var v = raw[field];
      if (v === null || v === undefined) return '';
      if (typeof v !== 'string' && typeof v !== 'number') {
        bad(field + ' needs to be text');
        return '';
      }
      // (All of it, then the length: cut at max + 1 first, an emoji there was dropped as a half and
      // the rest went quietly instead of being refused, review 12/11/2026.)
      var t = res27CleanText_(v, 100000);
      if (t.length > max) bad(field + ' is longer than ' + max + ' characters');
      return t.slice(0, max);
    };
    var gymText = text('gym', 60);
    var gym = /^all$/i.test(gymText) ? 'All' : res27GymId_(gymText);
    if (!gym) bad(gymText ? 'gym isn’t a gym id or name (or All)' : 'gym is missing (a gym id or name, or All)');
    var name = text('addOn', 60);
    if (!name && !errors.some(function (e) { return e.indexOf(where + 'addOn') === 0; })) bad('addOn (the name people see) is missing');
    var key = text('key', 60);
    if (key && res27Slug_(key) !== key) bad('key needs lower-case letters, digits and single dashes (like recovery-pass)');
    key = key || res27Slug_(name);
    if (name && !key) bad('addOn needs a letter or digit in it to make a key (or give a key)');
    var price = text('price', 60);
    var whoText = text('who', 20);
    var who = !whoText || /^everyone$/i.test(whoText) ? 'Everyone' : /^members?$/i.test(whoText) ? 'Members' : '';
    if (!who) bad('who needs to be Everyone or Members');
    var linkText = text('link', 2000);
    var link = linkText ? res27CleanLink_(linkText) : '';
    if (linkText && !link) bad('link isn’t a clean https:// link');
    var button = text('button', 40);
    if (button && !linkText && res27IsIncluded_(price)) bad('button isn’t for an included add-on (there’s nothing to ask for, so it has none)');
    var summary = text('summary', 160);
    var details = '';
    if (Array.isArray(raw.details)) {
      if (raw.details.some(function (line) { return typeof line !== 'string'; })) bad('details needs to be text, or a list of lines of text');
      else details = raw.details.join('\n');
    } else if (raw.details !== null && raw.details !== undefined) {
      if (typeof raw.details !== 'string') bad('details needs to be text, or a list of lines of text');
      else details = raw.details;
    }
    details = details.replace(/\r\n?/g, '\n').trim();
    if (details.length > 1200) bad('details is longer than 1200 characters');
    var notify = [];
    var notifyRaw = raw.notify;
    if (notifyRaw !== null && notifyRaw !== undefined && notifyRaw !== '') {
      var parts = Array.isArray(notifyRaw) ? notifyRaw : typeof notifyRaw === 'string' ? notifyRaw.split(/[\s,;]+/) : null;
      parts = parts ? parts.filter(function (p) { return p !== ''; }) : null;
      var clean = parts && parts.every(function (p) { return typeof p === 'string'; }) ? parts.map(res27CleanEmail_) : null;
      if (!clean || !clean.length || clean.length > RES27_ADDON_NOTIFY_MAX || clean.some(function (e) { return !e; })) {
        bad('notify needs one to ' + RES27_ADDON_NOTIFY_MAX + ' valid email addresses');
      } else if (linkText) {
        bad('notify is only for request add-ons (this one has a link, so nothing is emailed)');
      } else if (res27IsIncluded_(price)) {
        bad('notify is only for request add-ons (this one is included, so there’s nothing to ask for)');
      } else {
        notify = clean.filter(function (e, j) {
          return clean.indexOf(e) === j;
        });
      }
    }
    var show = '';
    if (raw.show === true || raw.show === false) show = raw.show ? 'TRUE' : 'FALSE';
    else if (raw.show !== null && raw.show !== undefined && raw.show !== '') {
      if (typeof raw.show === 'string' && /^(true|false|yes|no)$/i.test(raw.show.trim())) show = /^(true|yes)$/i.test(raw.show.trim()) ? 'TRUE' : 'FALSE';
      else bad('show needs to be true or false');
    }
    var notes = text('notes', 500);
    cells.push({
      'Gym': gym, 'Key': key, 'Add-on': name, 'Price': price, 'Who': who === 'Members' ? 'Members' : whoText ? 'Everyone' : '', 'Link': link,
      'Button': button, 'Summary': summary, 'Details': details, 'Notify Email': notify.join(', '), 'Show': show, 'Notes': notes,
    });
  });
  // The same Key twice in one gym's list (two All rows, or two for one gym) can't both be shown.
  if (!errors.length) {
    var seen = {};
    RES27_GYMS.forEach(function (g) {
      var at = {};
      cells.forEach(function (c, i) {
        if (c['Gym'] !== 'All' && c['Gym'] !== g.id) return;
        if (!Object.prototype.hasOwnProperty.call(at, c['Key'])) return (at[c['Key']] = i);
        var there = cells[at[c['Key']]];
        if (there['Gym'] === 'All' && c['Gym'] !== 'All') return (at[c['Key']] = i);
        if (there['Gym'] !== 'All' && c['Gym'] === 'All') return;
        var msg = 'row ' + (i + 1) + ': key is the same as row ' + (at[c['Key']] + 1) + '’s for the same gym (give one a different key)';
        if (!seen[msg]) errors.push(msg);
        seen[msg] = true;
      });
    });
  }
  if (errors.length) {
    return { ok: false, code: 'rows', error: 'Nothing was written: ' + errors.length + ' problem' + (errors.length === 1 ? '' : 's') + '. ' + errors.slice(0, 5).join('; ') + (errors.length > 5 ? '; …' : ''), errors: errors };
  }
  var cfg = res27Settings_();
  var before = res27ParseAddOns_(res27AddOnRows_());
  var after = res27ParseAddOns_(cells.map(function (c, i) {
    var r = { _row: i + 2 };
    Object.keys(c).forEach(function (h) {
      r[h] = c[h];
    });
    return r;
  }));
  var byGym = {};
  var shown = function (data, gymId) {
    var out = {};
    (data.byGym[gymId] || []).forEach(function (i) {
      var item = data.items[i];
      out[item.key] = JSON.stringify([res27PublicAddOn_(item), item.notify, item.notifyState]);
    });
    return out;
  };
  RES27_GYMS.forEach(function (g) {
    var was = shown(before, g.id);
    var now = shown(after, g.id);
    var gym = res27Gym_(g.id);
    byGym[g.id] = {
      count: Object.keys(now).length,
      added: Object.keys(now).filter(function (k) {
        return !Object.prototype.hasOwnProperty.call(was, k);
      }),
      removed: Object.keys(was).filter(function (k) {
        return !Object.prototype.hasOwnProperty.call(now, k);
      }),
      changed: Object.keys(now).filter(function (k) {
        return Object.prototype.hasOwnProperty.call(was, k) && was[k] !== now[k];
      }),
      hidden: (after.hidden[g.id] || []).map(function (i) {
        return after.items[i].key;
      }),
      list: (after.byGym[g.id] || []).map(function (i) {
        var item = after.items[i];
        return { key: item.key, name: item.name, kind: item.kind, who: item.who, notify: res27NotifyWord_(cfg, gym, item) };
      }),
    };
  });
  if (d.dryRun === true) return { ok: true, dryRun: true, rows: cells.length, byGym: byGym };
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    RES27_REQ_.headers = {};
    var sheet = res27Sheet_('addons');
    var headers = res27Headers_('addons');
    var last = sheet.getLastRow();
    if (last > 1) sheet.getRange(2, 1, last - 1, Math.max(headers.length, sheet.getLastColumn())).clearContent();
    if (cells.length) {
      var values = cells.map(function (c) {
        return headers.map(function (h) {
          return h && Object.prototype.hasOwnProperty.call(c, h) ? res27SafeCell_(c[h]) : '';
        });
      });
      var end = values.length + 1;
      if (end > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), end - sheet.getMaxRows());
      sheet.getRange(2, 1, values.length, headers.length).setValues(values);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove('res27:addons');
  RES27_REQ_.addOns = null;
  try {
    res27Log_('(admin)', 'Add-ons loaded', cells.length + ' row' + (cells.length === 1 ? '' : 's') + ' · ' + RES27_GYMS.map(function (g) {
      return g.short + ' ' + byGym[g.id].count;
    }).join(', '));
  } catch (e) {}
  return { ok: true, rows: cells.length, byGym: byGym };
}

/**
 * adminAddOnList {} (1.10.0, node dev/live.js addons): each gym's add-ons as people there see them,
 * with where requests go (as a word, never the address) and how many real requests each has; the
 * rows hidden from each gym (Show off, a bad Who or Link: why, in words); and the tab's problems.
 * Read fresh from the tab, not the minute's cache.
 */
function res27AdminAddOnList_(d) {
  if (!res27Book_().getSheetByName(RES27_TABS.addons.name)) res27Fail_('The Add-ons tab isn’t there yet: run node dev/live.js setup first.', 'not_ready');
  var cfg = res27Settings_();
  var data = res27ParseAddOns_(res27AddOnRows_());
  RES27_REQ_.addOns = data;
  var counts = {};
  res27CountedRequests_(res27AllPeople_()).forEach(function (r) {
    var k = r.gym + '|' + r.addOnKey;
    counts[k] = (counts[k] || 0) + 1;
  });
  return {
    ok: true,
    gyms: res27Gyms_().list.map(function (g) {
      return {
        id: g.id,
        short: g.short,
        name: g.name,
        addOns: (data.byGym[g.id] || []).map(function (i) {
          var item = data.items[i];
          return { key: item.key, name: item.name, price: item.price, kind: item.kind, who: item.who, notify: res27NotifyWord_(cfg, g, item), requests: counts[g.id + '|' + item.key] || 0 };
        }),
        hidden: (data.hidden[g.id] || []).map(function (i) {
          var item = data.items[i];
          return { key: item.key, name: item.name, why: item.why || 'Show is off' };
        }),
      };
    }),
    problems: data.problems,
  };
}

/**
 * adminAddOnResend { dryRun?, keys? } (1.10.0, node dev/live.js addons-resend): sends the requests
 * whose email didn't go (the summary's addOnUnsent: failed, held by the hourly limit, or never
 * tried) to where each add-on's requests go now, one email per person and address, and marks
 * Emailed and Sent To. The hourly limit doesn't apply: Kevin is the one sending. dryRun: the list
 * ({ key, name, email, gym, addOn, emailed, to }: to is res27RouteWord_'s, never the address).
 * Otherwise keys must be exactly that list's (else code 'changed', nothing sent). Reply: { ok, sent,
 * notSent, people }.
 */
function res27AdminAddOnResend_(d) {
  if (!res27Book_().getSheetByName(RES27_TABS.addonrequests.name)) res27Fail_('The Add-on Requests tab isn’t there yet: run node dev/live.js setup first.', 'not_ready');
  var cfg = res27Settings_();
  var everyone = res27AllPeople_();
  var rows = res27UnsentRequests_(everyone);
  var routed = rows.map(function (r) {
    var gym = res27Gym_(r.gym);
    var item = res27AnyAddOn_(gym.id, r.addOnKey, { 'Add-on': r.addOn, 'Price': r.price });
    return { r: r, gym: gym, item: item, route: res27AddOnRoute_(cfg, gym, item) };
  });
  var list = routed.map(function (x) {
    return { key: x.r.key, name: x.r.name, email: x.r.email, gym: x.gym.id, addOn: x.r.addOn, emailed: x.r.emailed || 'not sent yet', to: res27RouteWord_(x.route) };
  });
  if (d.dryRun === true) return { ok: true, dryRun: true, requests: list };
  var want = [].concat(d.keys === undefined || d.keys === null ? [] : d.keys).map(function (k) {
    return String(k).trim();
  }).sort();
  var have = list.map(function (x) {
    return x.key;
  }).sort();
  if (want.join('\n') !== have.join('\n')) {
    res27Fail_('The requests to send aren’t the ones on the list (' + have.length + ' now, ' + want.length + ' listed). Nothing was sent: list them again.', 'changed');
  }
  var people = {};
  var order = [];
  var byId = {};
  everyone.forEach(function (p) {
    if (p && p.id) byId[p.id] = p;
  });
  routed.forEach(function (x) {
    var k = x.r.id + '|' + x.r.email + '|' + x.gym.id;
    if (!people[k]) {
      var p = byId[x.r.id];
      var names = x.r.name.split(' ');
      people[k] = {
        who: {
          id: x.r.id,
          first: p ? p.first : names[0] || x.r.name,
          last: p ? p.last : names.slice(1).join(' '),
          email: x.r.email,
          type: x.r.type === 'Remote' ? 'Remote' : 'Member',
        },
        gym: x.gym,
        entries: [],
      };
      order.push(k);
    }
    people[k].entries.push({ item: x.item, key: x.r.key });
  });
  var sent = 0;
  var notSent = 0;
  order.forEach(function (k) {
    var group = people[k];
    var status = {};
    try {
      status = res27SendRequests_(cfg, group.who, group.gym, group.entries, { admin: true });
    } catch (e) {
      status = {};
    }
    group.entries.forEach(function (e) {
      if (status[e.key] === 'sent') sent += 1;
      else notSent += 1;
    });
  });
  try {
    res27Log_('(admin)', 'Add-on emails resent', sent + ' sent' + (notSent ? ', ' + notSent + ' not sent (see Log)' : '') + ' · ' + order.length + ' ' + (order.length === 1 ? 'person' : 'people'));
  } catch (e) {}
  return { ok: true, sent: sent, notSent: notSent, people: order.length };
}

/**
 * adminAddOnTest { gym, addOn } (1.10.0, node dev/live.js addons-test): one made-up request for that
 * add-on, marked TEST, to wherever its requests go now (shown or not), the gym's copy included, so
 * they can see what they'll get. Nothing is written to the tabs. Reply: { ok, gym, addOn, name, to
 * (res27RouteWord_'s), sent, failed }: never the address.
 */
function res27AdminAddOnTest_(d) {
  if (!res27Book_().getSheetByName(RES27_TABS.addons.name)) res27Fail_('The Add-ons tab isn’t there yet: run node dev/live.js setup first.', 'not_ready');
  var cfg = res27Settings_();
  var gym = res27AdminGym_(d.gym);
  var key = typeof d.addOn === 'string' ? d.addOn.trim().toLowerCase() : '';
  RES27_REQ_.addOns = res27ParseAddOns_(res27AddOnRows_());
  var item = key ? res27AnyAddOn_(gym.id, key, null) : null;
  if (!item) res27Fail_('No add-on with that key at ' + gym.short + ': node dev/live.js addons lists them.', 'addons');
  if (item.kind !== 'request') res27Fail_('That one is ' + (item.kind === 'included' ? 'included' : 'a link add-on') + ': nothing is emailed for it.', 'addons');
  var route = res27AddOnRoute_(cfg, gym, item);
  if (!route.to.length) res27Fail_('There’s nowhere to send it: no Notify Email, no Contact Email for ' + gym.short + ' and no contact_email in Settings.', 'value');
  var who = { id: 'TEST', first: 'Sample', last: 'Person', email: '', type: 'Member' };
  var entry = [{ item: item, key: 'TEST' }];
  var sent = 0;
  var failed = 0;
  route.to.concat(route.copy || []).forEach(function (to) {
    var copy = to === route.copy;
    var mail = res27RequestEmail_(cfg, who, gym, copy ? [] : entry, copy ? entry : [], { fallback: route.fallback, sample: true });
    if (res27Mail_(cfg, to, mail.subject, mail.html, mail.text, RES27_MAIL_RESERVE, mail.replyTo, res27FromName_(gym))) sent += 1;
    else failed += 1;
  });
  try {
    res27Log_('(admin)', 'Add-on test email', gym.short + ' · ' + item.name + ' · to ' + res27RouteWord_(route) + ' · ' + sent + ' sent' + (failed ? ', ' + failed + ' not sent' : ''));
  } catch (e) {}
  return { ok: true, gym: gym.id, addOn: item.key, name: item.name, to: res27RouteWord_(route), sent: sent, failed: failed };
}

/* ================================================================ leaderboard ==== */

var RES27_BOARD_SECONDS = 120;
// A team's average is only shown once it has this many people: with 1 or 2, it would give away
// someone's own score (Kevin's rule: nobody sees anyone else's).
var RES27_BOARD_MIN_PEOPLE = 3;

/** A team as typed on Participants (Team column). */
function res27TeamName_(team) {
  return res27CleanText_(team, 40);
}

/** The key that makes "Iron", "iron " and "Team Iron" one team. */
function res27TeamKey_(team) {
  return res27TeamName_(team).replace(/^team\s+/i, '').toLowerCase();
}

/**
 * Team standings (Kevin, 11/10/2026): every team's average points per person, for the whole
 * challenge and for this challenge week, so team size doesn't matter. Only team numbers leave the
 * server: no one sees anyone else's own score. Beta testers see the beta testers' teams, everyone
 * else the real teams. Cached two minutes per group and day, so a change on the Team column shows
 * within a couple of minutes.
 * Six gyms (Kevin, 11/23/2026: "overall leaderboards between gyms along with leaderboards within
 * the gyms"): teams belong to a gym ("Iron" at OKC and "Iron" at Tulsa are two teams), and people
 * see their own gym's teams plus the gym standings, every gym's average per person. The cached
 * board holds every gym's teams; each answer keeps the asker's gym's. A walkthrough (1.13.0) gets
 * sample standings on its sample days, and before Day 1 what everyone sees: the gyms, with no scores.
 */
function res27Leaderboard_(d, auth) {
  var cfg = res27Settings_();
  var program = res27Program_(cfg, auth.person, d.today);
  if (auth.person.tour && auth.person.tour.day) return res27TourBoard_(auth.person, program);
  var test = auth.person.type === 'Test' && !auth.person.tour;
  // board2: the six-gym board (a board cached by 1.7 has no gyms and would be read wrong).
  var key = 'res27:board2:' + (test ? 'test' : 'real') + ':' + program.start + ':' + program.length + ':' + program.today;
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  var board = hit ? JSON.parse(hit) : res27BuildBoard_(test, program);
  if (!hit) {
    try {
      cache.put(key, JSON.stringify(board), RES27_BOARD_SECONDS);
    } catch (e) {
      /* too big to cache: fine, it's built each time */
    }
  }
  var myGym = auth.person.gym;
  var myTeam = res27TeamKey_(res27TeamOf_(auth.person));
  return {
    ok: true,
    board: {
      teams: board.teams.filter(function (t) {
        return t.gym === myGym;
      }).map(function (t) {
        return { key: t.key, name: t.name, people: t.people, overall: t.overall, week: t.week };
      }),
      gyms: board.gyms,
      week: board.week,
      weeks: board.weeks,
      weekFrom: board.weekFrom,
      weekTo: board.weekTo,
      minPeople: board.minPeople,
      updated: board.updated,
    },
    myTeam: myTeam ? myGym + ':' + myTeam : '',
    myGym: myGym,
  };
}

/** A group's average per person, to one decimal, or null when the group is too small to show (Kevin's rule). */
function res27BoardAverage_(points, people) {
  return people >= RES27_BOARD_MIN_PEOPLE ? Math.round((points / people) * 10) / 10 : null;
}

function res27BuildBoard_(test, program) {
  // Days that count: from Day 1 through today (the last day once it's over). "This week" is the
  // challenge week today falls in.
  var last = program.today < program.end ? program.today : program.end;
  var index = res27DiffDays_(program.start, last);
  var week = index < 0 ? 0 : Math.floor(index / 7) + 1;
  var weekFrom = week ? res27AddDays_(program.start, (week - 1) * 7) : '';
  var weekTo = week ? res27AddDays_(weekFrom, 6) : '';
  if (weekTo > program.end) weekTo = program.end;
  var gyms = res27Gyms_();
  var teams = {};
  var byGym = {};
  RES27_GYMS.forEach(function (g) {
    byGym[g.id] = { people: 0, points: 0, week: 0 };
  });
  res27AllPeople_().forEach(function (p) {
    if (!p || !p.id || /removed/i.test(p.status) || (p.type === 'Test') !== test || p.tour) return; // (a walkthrough is on nobody's board)
    var points = 0;
    var inWeek = 0;
    Object.keys(p.history || {}).forEach(function (date) {
      if (!res27IsDayKey_(date) || date < program.start || date > last) return;
      var e = p.history[date];
      if (!e || !e.a || !Object.keys(e.a).length) return;
      var pts = Number(e.p) || 0;
      points += pts;
      if (week && date >= weekFrom && date <= weekTo) inWeek += pts;
    });
    // Everyone at a gym counts toward its standing, with a team or not.
    var g = byGym[p.gym] || byGym[RES27_DEFAULT_GYM];
    g.people += 1;
    g.points += points;
    g.week += inWeek;
    // At a one-team gym everyone without a typed Team is on the gym's team (1.10.0).
    var name = res27TeamName_(res27TeamOf_(p));
    var k = res27TeamKey_(res27TeamOf_(p));
    if (!k) return;
    var key = p.gym + ':' + k;
    var t = teams[key] || (teams[key] = { key: key, gym: p.gym, name: name.replace(/^team\s+/i, ''), people: 0, points: 0, week: 0 });
    t.people += 1;
    t.points += points;
    t.week += inWeek;
  });
  var covered = {}; // per gym, how many people are on a team whose numbers are shown
  var list = Object.keys(teams).map(function (k) {
    var t = teams[k];
    if (t.people >= RES27_BOARD_MIN_PEOPLE) covered[t.gym] = (covered[t.gym] || 0) + t.people;
    return { key: t.key, gym: t.gym, name: t.name, people: t.people, overall: res27BoardAverage_(t.points, t.people), week: res27BoardAverage_(t.week, t.people) };
  });
  // Every gym is listed, even with no one yet; ranked by the whole challenge, those without a
  // number last, in the usual gym order. Kevin's rule covers subtraction too: if only 1 or 2 of a
  // gym's people aren't on a team with numbers (no team, or a team under 3), the gym's average
  // minus its teams' would be their own score, so that gym's numbers are withheld.
  var standings = RES27_GYMS.map(function (def, i) {
    var g = byGym[def.id];
    var rest = g.people - (covered[def.id] || 0);
    var withheld = g.people >= RES27_BOARD_MIN_PEOPLE && rest > 0 && rest < RES27_BOARD_MIN_PEOPLE;
    return {
      id: def.id,
      name: gyms.byId[def.id].name,
      short: def.short,
      people: g.people,
      overall: withheld ? null : res27BoardAverage_(g.points, g.people),
      week: withheld ? null : res27BoardAverage_(g.week, g.people),
      withheld: withheld,
      order: i,
    };
  });
  standings.sort(function (a, b) {
    if (a.overall === null || b.overall === null) return a.overall === b.overall ? a.order - b.order : a.overall === null ? 1 : -1;
    return b.overall - a.overall || a.order - b.order;
  });
  standings.forEach(function (g) {
    delete g.order;
  });
  return { teams: list, gyms: standings, week: week, weeks: Math.ceil(program.length / 7), weekFrom: weekFrom, weekTo: weekTo, minPeople: RES27_BOARD_MIN_PEOPLE, updated: res27Now_() };
}

/* ================================================================ email ==== */

function res27Html_(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The frame every email goes in: the gym's colors and name across the top, its address and contact
 * email along the bottom (six gyms, 11/23/2026). Iron View's is the frame its emails always had.
 * footerHtml goes at the end of the footer (the daily email's "Stop these daily emails" link).
 */
function res27EmailFrame_(cfg, heading, bodyHtml, gym, footerHtml) {
  gym = gym || res27Gym_(RES27_DEFAULT_GYM);
  var m = gym.mail;
  var label = res27Html_(m.label || gym.name);
  var name = res27Html_(cfg.program_name || 'Koda Resolutions 2027');
  var contact = gym.contactEmail;
  return '<div style="background:#F4F6F8;padding:24px 12px;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#0F1925">' +
    '<div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E8ED;border-radius:16px;overflow:hidden">' +
    '<div style="background:' + m.head + ';padding:22px 28px;color:#FFFFFF' + (m.bar ? ';border-bottom:4px solid ' + m.bar : '') + '">' +
    '<div style="font-size:12px;letter-spacing:2px;color:' + m.headSub + ';text-transform:uppercase">' + label + '</div>' +
    '<div style="font-size:24px;font-weight:800;letter-spacing:.5px;margin-top:4px">' + name + '</div></div>' +
    '<div style="padding:26px 28px;font-size:15px;line-height:1.55">' +
    '<h1 style="font-size:20px;margin:0 0 14px;color:' + m.ink + '">' + res27Html_(heading) + '</h1>' + bodyHtml + '</div>' +
    '<div style="padding:16px 28px;border-top:1px solid #E4E8ED;font-size:12px;color:#8B95A3">' + label + (gym.address ? ' · ' + res27Html_(gym.address) : '') +
    (contact ? ' · ' + res27Html_(contact) : '') + (footerHtml || '') + '</div></div></div>';
}

/** A button link in the gym's colors: the main one, or `small` (the payment buttons). label is HTML. */
function res27MailButton_(gym, href, label, small) {
  var m = gym.mail;
  return '<a href="' + res27Html_(href) + '" style="display:inline-block;background:' + m.button + ';color:' + m.buttonText + ';text-decoration:none;padding:' + (small ? '10px 16px' : '12px 20px') +
    ';border-radius:10px;font-weight:600' + (small ? ';margin-top:10px' : '') + '">' + label + '</a>';
}

/**
 * "Put Resolutions on your home screen" (Kevin, 12/27/2026: "Add steps to emails"), for the welcome
 * email and the first three daily ones: { html, text }. site: the app link in that person's email.
 */
function res27HomeScreen_(site) {
  var head = 'Put Resolutions on your home screen';
  var link = site ? '<a href="' + res27Html_(site) + '" style="color:#0F1925">the app link</a>' : 'the app link';
  var iphone = ' in Safari, tap Share, then “Add to Home Screen”.';
  var android = 'open it in Chrome, tap the menu (three dots), then “Add to Home screen”.';
  var inside = 'If it opens inside your email app, use the menu there to open it in Safari or Chrome first.';
  var last = 'Then sign in once there and it remembers you.';
  return {
    html: '<div style="background:#F0F2F5;border-radius:12px;padding:14px 16px;margin:18px 0 0"><b>' + head + '</b><br>' +
      '<b>iPhone:</b> open ' + link + iphone + '<br><b>Android:</b> ' + android + '<br>' + inside + '<br>' + last + '</div>',
    text: head + '\niPhone: open the app link' + (site ? ' (' + site + ')' : '') + iphone + '\nAndroid: ' + android + '\n' + inside + '\n' + last,
  };
}

/**
 * Whether res27Mail_ could send at all right now, in its own order: an email provider that's set
 * up, else Gmail with at least `reserve` sends left today. (The reset asks first, so "can't send"
 * is the same answer for every email: review, 11/24/2026.) A provider that's set up counts even
 * right after a failure, as res27Mail_ tries it first anyway: a send that still fails is handled
 * where it happens (res27ResetStart_), not by turning resets away for a while.
 */
function res27CanMail_(cfg, reserve) {
  var provider = res27Provider_(cfg);
  if ((provider === 'resend' || provider === 'brevo') && !res27ProviderProblem_(cfg)) return true;
  try {
    return MailApp.getRemainingDailyQuota() >= (reserve || 3);
  } catch (e) {
    return false;
  }
}

/**
 * Sends one email. With an email provider set (email_provider resend or brevo, 11/23/2026) it goes
 * through it, so 400 sign-ups, codes and questions don't use up the Gmail account's ~100 sends a
 * day, which Koda's other pages share. Otherwise, or if the provider fails, it goes from the script
 * owner's Gmail: `reserve` keeps that many of the day's sends for the other pages. Anything not
 * sent is written to the Log tab, so it can be resent.
 */
function res27Mail_(cfg, to, subject, htmlBody, textBody, reserve, replyTo, fromName) {
  if (!to) return false;
  var why = '';
  // A Reply-To that isn't a real address (a typo in a gym's Contact Email) would get the email
  // turned down, so it falls back to Settings' contact_email.
  var reply = res27CleanEmail_(replyTo) || res27CleanEmail_(cfg.contact_email);
  var provider = res27Provider_(cfg);
  if ((provider === 'resend' || provider === 'brevo') && !res27ProviderProblem_(cfg)) {
    var res = res27SendOne_(cfg, provider, { to: to, subject: subject, html: htmlBody, text: textBody || '', replyTo: reply, fromName: fromName });
    if (res.ok) return true;
    why = provider + ' failed (' + res.error + '); ';
    // Once an hour on the Log, so a bad key or sender shows up without a line per email.
    try {
      if (res27Bump_('res27:pf:' + Utilities.formatDate(new Date(res27Now_()), RES27_TZ, 'yyyy-MM-dd-HH'), 3700) === 1) {
        res27Log_('(email)', 'Email provider failed', provider + ': ' + res.error + ' · sending with Gmail instead');
      }
    } catch (ignore) {}
  }
  try {
    var left = MailApp.getRemainingDailyQuota();
    if (left < (reserve || 3)) {
      why += 'daily email limit (' + left + ' left)';
    } else {
      var message = { to: to, subject: subject, htmlBody: htmlBody, body: textBody || '', name: fromName || 'Koda Resolutions' };
      if (reply) message.replyTo = reply;
      MailApp.sendEmail(message);
      return true;
    }
  } catch (e) {
    why += String(e && e.message || e).slice(0, 200);
  }
  try {
    res27Log_(to, 'Email not sent', subject + ' · ' + why);
  } catch (ignore) {}
  return false;
}

/** "Monday, November 9" for a yyyy-MM-dd key. */
function res27DayText_(key) {
  return Utilities.formatDate(new Date(res27KeyToUtc_(key) + 12 * 3600000), 'UTC', 'EEEE, MMMM d');
}

/**
 * Takes one of the hour's RES27_WELCOME_PER_HOUR welcome emails, and says whether one was left
 * (1.12.0, a limit on junk sign-ups). The hour they run out, the Log gets one row and Kevin an email
 * (res27WelcomeAlert_). `wanted` false: welcome emails are off and only notify_email's notice is
 * asking, so nobody is waiting for one and there's nothing to tell. If the count itself can't be
 * kept, the email goes: that must never cost a real person theirs.
 */
function res27WelcomeTurn_(cfg, wanted) {
  var now = res27Now_();
  var n;
  try {
    n = res27Bump_('res27:we:' + res27HourKey_(now), 3700);
  } catch (e) {
    return true;
  }
  if (n <= RES27_WELCOME_PER_HOUR) return true;
  if (!wanted) return false;
  if (n === RES27_WELCOME_PER_HOUR + 1) {
    try {
      res27Log_('(welcome emails)', 'Welcome emails held', 'More than ' + RES27_WELCOME_PER_HOUR + ' sign-ups this hour: everyone after that is signed up, with Welcome Email "' + RES27_WELCOME_HELD + '". Junk? Set registration_open to FALSE, and Status to Removed on the junk rows. Then node dev/live.js welcome-resend sends the ones held.');
    } catch (ignore) {}
  }
  try {
    res27WelcomeAlert_(cfg, now);
  } catch (ignore) {}
  return false;
}

/**
 * Tells Kevin (Settings' contact_email) that welcome emails are on hold since the hour `now` is in:
 * what it means if the challenge was just announced, and what to do if the sign-ups look like junk.
 * At most once every 6 hours, until welcome-resend sends the ones held (a hold after that is news
 * again). One that can't go out is tried again by a held sign-up 10 minutes later.
 */
function res27WelcomeAlert_(cfg, now) {
  var to = res27CleanEmail_(cfg.contact_email);
  var cache = CacheService.getScriptCache();
  if (!to || cache.get('res27:wealert')) return;
  cache.put('res27:wealert', '1', RES27_WELCOME_ALERT_RETRY_SECONDS);
  var clock = function (t) {
    return Utilities.formatDate(new Date(t), RES27_TZ, 'h a');
  };
  var url = res27Book_().getUrl();
  var what = 'More than ' + RES27_WELCOME_PER_HOUR + ' people have signed up since ' + clock(now) + ', and that’s as many welcome emails as the app sends in an hour. Everyone after that is signed up and can use the app: only their welcome email is waiting. The count starts over at ' + clock(now + 3600000) + '.';
  var real = 'good news, then. After ' + clock(now + 3600000) + ', ask Claude to send the welcome emails that are on hold.';
  var junk = 'somebody may be filling in the form with junk. On the sheet’s Settings tab, set registration_open to FALSE: that stops new sign-ups. Then ask Claude to clean up before anything is sent.';
  var html = res27EmailFrame_(cfg, 'Welcome emails are on hold',
    '<p style="margin:0 0 14px">' + res27Html_(what) + '</p>' +
    '<p style="margin:0 0 14px"><b>Just announced it?</b> That’s ' + res27Html_(real) + '</p>' +
    '<p style="margin:0 0 18px"><b>Do the names or emails look made up?</b> Then ' + res27Html_(junk) + '</p>' +
    res27MailButton_(res27Gym_(RES27_DEFAULT_GYM), url, 'Open the sheet'));
  var text = what + '\n\nJust announced it? That’s ' + real + '\n\nDo the names or emails look made up? Then ' + junk + '\n\nThe sheet: ' + url;
  if (res27Mail_(cfg, to, 'Resolutions: welcome emails are on hold', html, text, RES27_WELCOME_ALERT_RESERVE)) cache.put('res27:wealert', '1', RES27_WELCOME_ALERT_SECONDS);
}

/**
 * Writes someone's Welcome Email cell. A sheet that can't be written right now never stops a sign-up:
 * one more try, then the Log has what the cell should say.
 */
function res27MarkWelcome_(id, text) {
  for (var attempt = 0; attempt < 2; attempt++) {
    RES27_REQ_.headers = {}; // an email takes a few seconds: a column could have moved meanwhile
    try {
      var row = res27FindRow_('participants', 'ID', id);
      if (row) res27UpdateRow_('participants', row._row, { 'Welcome Email': text });
      return;
    } catch (e) {}
  }
  try {
    res27Log_(id, 'Welcome Email cell not written', text);
  } catch (ignore) {}
}

/**
 * The welcome email, in the person's gym's colors, with that gym's payment details for a remote spot
 * (and, at a gym with a Pay Link, its PushPress button for members too), and the add-ons they asked
 * for (p.addOns: [{ name, price }]). Returns whether it went. Past RES27_WELCOME_PER_HOUR in the hour
 * nothing goes out for a sign-up (1.12.0): its welcome email is held, and notify_email's "New
 * Resolutions sign-up" skipped (the sheet has the row). opts.resend (welcome-resend, Kevin sending):
 * no limit and no notify_email. p.noPay: no payment box (res27WelcomeFromRow_). p.tour: a walkthrough's,
 * the same email as a real sign-up's, with no notify_email.
 */
function res27SendWelcome_(cfg, p, opts) {
  var resend = !!(opts && opts.resend);
  var wanted = res27Truthy_(cfg.welcome_email);
  var notify = resend || p.tour ? '' : res27CleanEmail_(cfg.notify_email);
  if (!resend && (wanted || notify) && !res27WelcomeTurn_(cfg, wanted)) {
    res27MarkWelcome_(p.id, wanted ? RES27_WELCOME_HELD : 'Off');
    return false;
  }
  var gym = res27Gym_(p.gym);
  var program = res27Program_(cfg, null, null);
  var startText = res27DayText_(program.start);
  var site = res27SiteLink_(cfg, gym.id, '');
  // What they owe (1.9.0): register's price (a spouse's is less); the gym's remote price for a call
  // that doesn't say.
  var price = res27Money_(p.price || gym.remotePrice);
  var spouseLine = p.spouse ? ' Spouse or family discount with ' + res27Html_(p.spouse) + '.' : '';
  var beta = p.beta ? res27Beta_(cfg) : null;
  var payHtml = '';
  var box = function (html) {
    return '<div style="background:#F0F2F5;border-radius:12px;padding:14px 16px;margin:0 0 18px">' + html + '</div>';
  };
  if (gym.payLink && p.price && (p.type === 'Remote' || p.type === 'Member')) {
    // A gym with a Pay Link (1.10.0, Kevin 12/8/2026): members and remote people pay in its
    // PushPress. The button only when there's a link for what they owe (res27PayLinkFor_); with a Pay Note
    // (Downtown's sales tax) it reads "Pay in PushPress", with the note under it. We can't see
    // PushPress, so no "we'll mark you paid" here: "Already paid? You're all set."
    var link = res27PayLinkFor_(gym, p.type, p.price);
    // (1.20.0) The email is kept, and its button opens today's page. So before the gym's Late Pay From,
    // when that day changes this person's link (or leaves them none), it says how long the button works.
    var lateLink = res27PayLinkFor_(gym, p.type, p.price, true);
    var until = link && gym.payLateLink && gym.payLateFrom && !res27PayLate_(gym) && lateLink !== link
      ? res27DayText_(res27AddDays_(gym.payLateFrom, -1)) : '';
    // (From that day the button is on their Profile: Today's pay card is only there before Day 1. With
    // no late link for what they owe, the gym sends one, as the app says then.)
    var after = lateLink ? 'pay from your Profile in the app.' : res27Html_(gym.short) + ' will send you a PushPress link.';
    var label = gym.payNote ? 'Pay in PushPress' : 'Pay ' + price + ' in PushPress';
    payHtml = box('<b>Your ' + price + (p.type === 'Remote' ? ' remote spot' : ' spot') + ':</b> ' +
      (link ? 'pay it in ' + res27Html_(gym.name) + '’s PushPress.<br>' + res27MailButton_(gym, link, res27Html_(label), true) +
        (until ? '<br><span style="font-size:13px;color:#5F6B7A">This button works through ' + until + '. After that, ' + after + '</span>' : '')
        : res27Html_(gym.short) + ' will send you a PushPress link for ' + price + '.') +
      (gym.payNote ? '<br><span style="font-size:13px;color:#5F6B7A">' + res27Html_(gym.payNote) + '</span>' : '') +
      '<br>Already paid? You’re all set.' + spouseLine);
  } else if (p.type === 'Remote') {
    // p.pay is always one of the gym's ways to pay (register checks): its Venmo or Zelle, or a card.
    // The sentence, then the button when there's one, on its own line.
    var venmo = p.pay === 'venmo' ? res27VenmoPayUrl_(gym, 'Koda Resolutions 2027 - ' + p.first + ' ' + p.last, p.price) : '';
    var card = p.pay === 'card' ? res27CardUrlFor_(gym, p.price) : '';
    var how = p.pay === 'venmo' ? 'pay on Venmo to <b>' + res27Html_(gym.venmo) + '</b>'
      : p.pay === 'zelle' ? 'pay with Zelle to <b>' + res27Html_(gym.zelle) + '</b>, with your name in the memo'
      : card ? 'pay by card' + res27CardPick_(gym, p.price)
      // No card link for what they owe yet (Kevin, 11/23/2026: "put a placeholder for the card link,
      // we'll add one later"): the line Iron View's welcome email had before it had one.
      : 'pay by card. We’ll email you a secure link within a day';
    var button = venmo ? res27MailButton_(gym, venmo, 'Pay ' + price + ' on Venmo', true) : card ? res27MailButton_(gym, card, 'Pay ' + price + ' by card', true) : '';
    // On a card checkout, the gym's Pay Note under the button. And, at a gym that takes Venmo, Zelle or
    // a card link, a line for someone who paid already: the sign-up shows its Venmo and Zelle before
    // there's an account (12/27/2026; the app's mayHavePaid).
    var mayHavePaid = !!(gym.venmo || gym.zelle || gym.cardUrl || card);
    payHtml = box('<b>Your ' + price + ' remote spot:</b> ' + how + '.' + (button ? '<br>' + button + '<br>' : ' ') +
      (card && gym.payNote ? '<span style="font-size:13px;color:#5F6B7A">' + res27Html_(gym.payNote) + '</span><br>' : '') +
      (mayHavePaid ? 'Already paid? You’re all set: we’ll mark it in the app.' : 'We’ll mark you paid in the app.') + spouseLine);
  } else if (p.type === 'Member' && p.price) {
    // A member at a gym that charges members (Iron View: Zen Planner, Kevin 12/5/2026): nothing to do.
    payHtml = box('<b>Your ' + price + ' spot:</b> we’ll charge it to the card on file in your ' + res27Html_(gym.memberBilling || gym.name) +
      ' account, so there’s nothing to pay now.' + spouseLine);
  }
  if (p.noPay) payHtml = '';
  // The add-ons they asked for at sign-up (1.10.0): passed on to whoever runs each one, who reaches out.
  var addOns = (p.addOns || []).filter(function (a) {
    return a && a.name;
  });
  var addOnHtml = addOns.length ? box('<b>Add-ons you asked for:</b><br>' + addOns.map(function (a) {
    return res27Html_(a.name) + (a.price ? ' — ' + res27Html_(a.price) : '');
  }).join('<br>') + '<br>' + (p.type === 'Test' ? 'This is a test account, so nobody was emailed.' : 'You’ll hear back by email about the details. To cancel, email ' + res27Html_(gym.contactEmail) + '.')) : '';
  var addOnText = addOns.length ? ' Add-ons you asked for: ' + addOns.map(function (a) {
    return a.name;
  }).join(', ') + '.' + (p.type === 'Test' ? '' : ' To cancel, email ' + gym.contactEmail + '.') : '';
  // (12/27/2026) How a remote person gets their shirt. Their own email only: the address goes nowhere else.
  var shipHtml = '';
  var shipText = '';
  if (p.type === 'Remote' && p.delivery) {
    var shirtWord = p.delivery === 'pickup' ? 'Your shirt: pick up at ' + gym.name + '.'
      : p.delivery === 'ship' ? 'Your shirt ships to: ' + p.shipTo + '.'
      : 'Your shirt: you’re outside the US, so email ' + gym.contactEmail + ' and we’ll go over your options.';
    shipHtml = '<p style="margin:0 0 14px">' + res27Html_(shirtWord) + '</p>';
    shipText = ' ' + shirtWord;
  }
  var sent = false;
  if (wanted && beta) {
    var betaEnd = res27AddDays_(beta.start, beta.length - 1);
    var betaLink = res27SiteLink_(cfg, gym.id, '', 'beta=1');
    var betaBody = '<p style="margin:0 0 14px">Hi ' + res27Html_(p.first) + ', you’re in the <b>beta test</b> of the Resolutions app. It runs <b>' + res27DayText_(beta.start) + ' – ' + res27DayText_(betaEnd) +
      '</b> on the real dates, so you can try ' + (beta.length === 7 ? 'a week' : beta.length === 1 ? 'a day' : beta.length + ' days') + ' of check-ins before the challenge.</p>' +
      '<p style="margin:0 0 14px">Each day, open the app, watch the video and tap Yes or No on your list. ' +
      'A day you miss shows up as <b>Overdue</b>, and you can still fill it in until midnight on ' + res27WeekdayName_(beta.start) + ', when the week’s scores are pulled.</p>' +
      (betaLink ? '<p style="margin:0 0 18px">' + res27MailButton_(gym, betaLink, 'Open the app') + '</p>' : '') + addOnHtml +
      '<p style="margin:0;color:#5F6B7A">Everything in the beta is practice. Beta accounts are deleted before the real challenge starts ' + startText + ', so you’ll sign up again for that one.</p>';
    sent = res27Mail_(cfg, p.email, 'You’re in the beta: ' + String(cfg.program_name || 'Koda Resolutions 2027'), res27EmailFrame_(cfg, 'Welcome to the beta test', betaBody, gym),
      'Hi ' + p.first + ', you are in the beta test of the Resolutions app, ' + res27DayText_(beta.start) + ' to ' + res27DayText_(betaEnd) + '. Open the app: ' + betaLink + addOnText, RES27_MAIL_RESERVE, gym.contactEmail, res27FromName_(gym));
  } else if (wanted) {
    var steps = res27HomeScreen_(site);
    // (12/31/2026) Which address to add to their contacts, between the button and the home-screen steps.
    var keep = res27KeepLine_(cfg);
    var body = '<p style="margin:0 0 14px">Hi ' + res27Html_(p.first) + ', you’re signed up! Day 1 is <b>' + startText + '</b>.</p>' + payHtml + shipHtml + addOnHtml +
      '<p style="margin:0 0 14px">Every day you’ll open the app, watch a short video, and check off your own daily list. Your checklist is already built from your answers, and you can change it any time on the Profile tab.</p>' +
      (site ? '<p style="margin:0 0 18px">' + res27MailButton_(gym, site, 'Open the app') + '</p>' : '') + keep.html + steps.html;
    sent = res27Mail_(cfg, p.email, 'You’re in: ' + String(cfg.program_name || 'Koda Resolutions 2027'), res27EmailFrame_(cfg, 'Welcome to the challenge', body, gym),
      'Hi ' + p.first + ', you are signed up! Day 1 is ' + startText + '.' + shipText + ' Open the app: ' + site + addOnText + (keep.text ? '\n\n' + keep.text : '') + '\n\n' + steps.text, RES27_MAIL_RESERVE, gym.contactEmail, res27FromName_(gym));
  }
  res27MarkWelcome_(p.id, sent ? 'Sent' : wanted ? RES27_WELCOME_NOT_SENT : 'Off');
  if (notify) {
    res27Mail_(cfg, notify, 'New Resolutions sign-up: ' + p.first + ' ' + p.last + ' (' + p.type + ', ' + gym.short + ')',
      res27EmailFrame_(cfg, 'New sign-up', '<p style="margin:0">' + res27Html_(p.first + ' ' + p.last) + ' · ' + res27Html_(p.email) + '<br>' + res27Html_(gym.name) + ' · ' + res27Html_(p.type) +
        // "$99 by PushPress" at a gym with a Pay Link (1.10.0), members included.
        (p.price ? ' · ' + res27Html_(price + (gym.payLink ? ' by ' + RES27_PAYMENTS.pushpress : p.type === 'Remote' ? ' by ' + RES27_PAYMENTS[p.pay] : ' (' + res27MemberBilling_(gym) + ')') + (p.spouse ? ', spouse discount (spouse: ' + p.spouse + ')' : '')) : '') +
        (addOns.length ? '<br>Add-ons: ' + res27Html_(addOns.map(function (a) {
          return a.name;
        }).join(', ')) : '') +
        '<br>' + res27Html_(RES27_GOALS[p.setup.goal] || '') +
        ' · ' + res27Html_(p.shirt + ' ' + p.size) + '<br>' + res27Html_(res27ChecklistText_(p.setup)) + '</p>', gym),
      p.first + ' ' + p.last + ' signed up (' + p.type + ', ' + gym.name + ').', RES27_MAIL_RESERVE);
  }
  return sent;
}

/**
 * Real people (not Test, not Removed) whose welcome email didn't go (1.12.0): held by the hourly
 * limit, failed, or a blank cell (their sign-up was cut off; one from the last 2 minutes is still
 * being sent). Anything else typed in the cell is Kevin's call, and leaves them out. A row somebody
 * copied on the sheet counts once, and not at all once either one says Sent.
 */
function res27UnsentWelcomes_(everyone) {
  var now = res27Now_();
  var waiting = [RES27_WELCOME_HELD.toLowerCase(), RES27_WELCOME_NOT_SENT.toLowerCase()];
  var seen = {};
  everyone.forEach(function (p) {
    if (p && /^sent$/i.test(p.welcome)) seen[p.id] = true;
  });
  return everyone.filter(function (p) {
    if (!p || !p.id || seen[p.id]) return false;
    seen[p.id] = true;
    if (/removed/i.test(p.status) || p.type === 'Test') return false;
    return p.welcome ? waiting.indexOf(p.welcome.toLowerCase()) >= 0 : now - p.signedUp > RES27_ADDON_SENDING_MS;
  });
}

/** Their Welcome Email cell, in words for a list of them. */
function res27WelcomeWord_(p) {
  return p.welcome || 'blank (cut off: it may have gone)';
}

/**
 * What res27SendWelcome_ needs about someone already signed up, from their rows as they are now. The
 * payment box is left out (noPay) once there's nothing left to pay, or when their Payment isn't a
 * way their gym takes (a gym changed since, say): the app and the summary have the rest. A gym with
 * a Pay Link is paid there whatever Payment says, and a member owes nothing at a gym with no Member
 * Price whatever Price says, as in the app. Add-ons are the ones asked for at the gym they're at now
 * (it's the one the email says to write to about them).
 */
function res27WelcomeFromRow_(p) {
  var gym = res27Gym_(p.gym);
  var label = p.payment.trim().toLowerCase();
  var pay = Object.keys(RES27_PAYMENTS).filter(function (k) {
    return RES27_PAYMENTS[k].toLowerCase() === label;
  })[0] || '';
  var state = res27PaidState_(p.paid, p.price);
  var owes = state === 'owed' || (p.type === 'Remote' && state === 'none');
  var takes = p.type === 'Remote' ? !!gym.payLink || res27GymPayments_(gym).indexOf(pay) >= 0
    : gym.memberPrice > 0 && (!!gym.payLink || (pay !== 'pushpress' && (!label || label === res27MemberBilling_(gym).toLowerCase())));
  return {
    id: p.id, first: res27CleanName_(p.first, 40), last: res27CleanName_(p.last, 40), email: p.email, type: p.type, gym: gym.id, setup: p.setup,
    pay: pay, payment: p.payment, price: p.price || (p.type === 'Remote' ? gym.remotePrice : 0), noPay: !(owes && takes),
    spouse: res27CleanName_(res27SpouseFor_(p, gym), 60),
    delivery: p.delivery, shipTo: p.shipTo,
    addOns: res27PersonRequests_(p.id, p.email).filter(function (r) {
      return !res27RequestCancelled_(r) && !res27RequestIsTest_(r) && String(r['Key']).trim().split('|')[1] === gym.id;
    }).map(function (r) {
      return { name: res27CellText_(r['Add-on']), price: res27CellText_(r['Price']) };
    }),
  };
}

/**
 * adminWelcomeResend { dryRun?, ids? } (1.12.0, node dev/live.js welcome-resend): sends the welcome
 * emails that didn't go (res27UnsentWelcomes_, the summary's welcomeUnsent) and marks each one as it
 * goes. The hourly limit doesn't apply: Kevin is the one sending. dryRun: the list ({ id, name,
 * email, gym, type, signedUp, welcome }). Otherwise ids must be exactly that list's (else code
 * 'changed', nothing sent). Each person's row is read again right before theirs goes, since a run
 * takes minutes: Removed, skip, Sent or Paid typed meanwhile counts. A name with a web link in it
 * (a row from before 1.12.0, or typed on the sheet) gets no email, and the Log says so. Reply: { ok,
 * sent, notSent, left, skipped }: left is how many it didn't get to (RES27_WELCOME_RESEND_MS), for
 * another run; skipped, the ones whose row changed. One run at a time (code 'busy'): when Google
 * drops the answer the run itself goes on, and a second one would send everyone left a second copy.
 */
function res27AdminWelcomeResend_(d) {
  var cfg = res27Settings_();
  if (!res27Truthy_(cfg.welcome_email)) res27Fail_('welcome_email is FALSE in Settings, so no welcome emails go out. Set it to TRUE first.', 'off');
  var people = res27UnsentWelcomes_(res27AllPeople_());
  if (d.dryRun === true) {
    return {
      ok: true,
      dryRun: true,
      people: people.map(function (p) {
        return { id: p.id, name: (p.first + ' ' + p.last).trim(), email: p.email, gym: p.gym, type: p.type, signedUp: p.signedUp ? Utilities.formatDate(new Date(p.signedUp), RES27_TZ, 'MMM d, h:mm a') : '?', welcome: res27WelcomeWord_(p) };
      }),
    };
  }
  var want = [].concat(d.ids === undefined || d.ids === null ? [] : d.ids).map(function (id) {
    return String(id).trim();
  }).sort();
  var have = people.map(function (p) {
    return p.id;
  }).sort();
  if (want.join('\n') !== have.join('\n')) {
    res27Fail_('The welcome emails to send aren’t the ones on the list (' + have.length + ' now, ' + want.length + ' listed). Nothing was sent: list them again.', 'changed');
  }
  var cache = CacheService.getScriptCache();
  if (cache.get('res27:wresend')) res27Fail_('Welcome emails are still being sent, or a send was cut off in the last few minutes. Wait 6 minutes, then list them again: the ones that went are marked Sent.', 'busy');
  cache.put('res27:wresend', '1', 360);
  // Whoever is held from here on isn't on this list, so that's news to Kevin again (res27WelcomeAlert_).
  try {
    if (people.length) cache.remove('res27:wealert');
  } catch (ignore) {}
  var t0 = Date.now();
  var sent = 0;
  var notSent = 0;
  var left = 0;
  var skipped = 0;
  var why = function (email, text) {
    try {
      res27Log_(email, 'Email not sent', 'Welcome email · ' + text);
    } catch (ignore) {}
  };
  people.forEach(function (listed) {
    if (Date.now() - t0 > RES27_WELCOME_RESEND_MS) {
      left += 1;
      return;
    }
    var ok = false;
    RES27_REQ_.headers = {}; // in case somebody moved a column meanwhile
    try {
      var row = res27FindRow_('participants', 'ID', listed.id);
      var p = row ? res27Person_(row, null) : null;
      if (!res27UnsentWelcomes_([p]).length) {
        skipped += 1;
        return;
      }
      var to = res27WelcomeFromRow_(p);
      if (!res27CleanEmail_(p.email)) {
        why(p.id, 'their row has no email address that works');
      } else if ([to.first, to.last, to.spouse].some(res27NameHasLink_)) {
        res27MarkWelcome_(p.id, 'NOT SENT (web link in the name)');
        why(p.email, 'there’s a web link in their name. Fix it, clear their Welcome Email cell, then run welcome-resend again');
      } else {
        ok = res27SendWelcome_(cfg, to, { resend: true });
      }
    } catch (e) {
      console.error('res27 welcome-resend ' + listed.id + ': ' + e);
      why(listed.email, String(e).slice(0, 200));
    }
    if (ok) sent += 1;
    else notSent += 1;
    try {
      SpreadsheetApp.flush();
    } catch (ignore) {}
  });
  try {
    cache.remove('res27:wresend');
  } catch (ignore) {}
  try {
    if (people.length) res27Log_('(admin)', 'Welcome emails resent', sent + ' sent' + (notSent ? ', ' + notSent + ' not sent (see Log)' : '') + (skipped ? ', ' + skipped + ' skipped (their row changed)' : '') + (left ? ', ' + left + ' left for another run' : ''));
  } catch (e) {}
  return { ok: true, sent: sent, notSent: notSent, left: left, skipped: skipped };
}

/* ================================================================ email providers ==== */

// The provider's API key lives only in Script Properties (Kevin pastes it in the Apps Script
// project settings): never on the sheet, never in a log line or a reply.
var RES27_EMAIL_KEY_PROP = 'RES27_EMAIL_API_KEY';
var RES27_RESEND_URL = 'https://api.resend.com/emails';
var RES27_RESEND_BATCH_URL = 'https://api.resend.com/emails/batch';
var RES27_BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
var RES27_RESEND_BATCH = 100; // Resend takes up to 100 emails in one batch request
var RES27_BREVO_CHUNK = 50; // Brevo takes one email per request: 50 at a time through fetchAll
// UrlFetchApp has no timeout option (a request can take up to about a minute), and Apps Script
// stops a run at 6 minutes, so no new send starts after 4.5. ~400 emails take a few seconds.
var RES27_DAILY_BUDGET_MS = 270000;

/** email_provider: 'resend', 'brevo', 'mailapp', or '' (off, or anything else). */
function res27Provider_(cfg) {
  var p = String(cfg.email_provider || '').trim().toLowerCase();
  return p === 'resend' || p === 'brevo' || p === 'mailapp' ? p : '';
}

function res27EmailKey_() {
  return String(res27Prop_(RES27_EMAIL_KEY_PROP) || '').trim();
}

/**
 * The name members see on their emails (Kevin, 11/23/2026: "I'm good with all emails coming from
 * resolutions@kodacrossfitironview.com but I think the reply to should be different for each gym"):
 * one address for everyone, each gym's own name ("Koda OKC Resolutions") and its own Reply-To.
 */
function res27FromName_(gym) {
  return gym && gym.name ? res27CleanText_(gym.name + ' Resolutions', 60) : 'Koda Resolutions';
}

/**
 * The From line, "Koda OKC Resolutions <resolutions@…>". A name with a comma, period or another
 * mark that means something in an address line goes in quotes: unquoted, "Koda OKC, Oklahoma City
 * Resolutions <…>" reads as two addresses, and the provider would turn down every email that gym sends.
 */
function res27FromLine_(name, email) {
  var n = String(name || '').replace(/["\\\r\n]+/g, '').trim();
  if (!n) return email;
  return (/[()<>\[\]:;@,.]/.test(n) ? '"' + n + '"' : n) + ' <' + email + '>';
}

/** email_from as { name, email }: "Koda Resolutions <resolutions@x.com>" or a bare address. Null without an address. */
function res27Sender_(cfg) {
  var text = String(cfg.email_from || '').trim();
  var m = /^"?([^"<]*?)"?\s*<\s*([^<>\s]+)\s*>$/.exec(text);
  var email = res27CleanEmail_(m ? m[2] : text);
  if (!email) return null;
  var name = m ? res27CleanText_(m[1], 60) : '';
  return { name: name || 'Koda Resolutions', email: email };
}

/**
 * The address the daily emails come from, for "add it to your contacts" (Kevin, 12/31/2026: "can we
 * add those suggested lines when anyone signs up?") in the welcome email and on the app's
 * after-sign-up screen: email_from's, when resend or brevo sends them. '' otherwise: with mailapp
 * (tests only) they'd come from the script owner's own Gmail, which is nobody's to add or to see.
 */
function res27MailFrom_(cfg) {
  var provider = res27Provider_(cfg);
  var sender = provider === 'resend' || provider === 'brevo' ? res27Sender_(cfg) : null;
  return sender ? sender.email : '';
}

/**
 * The welcome email's line about it, { html, text }, or blanks when there's no such address. "This
 * email" is the welcome email itself: found in spam or Promotions, it's the one to move.
 */
function res27KeepLine_(cfg) {
  var from = res27MailFrom_(cfg);
  if (!from) return { html: '', text: '' };
  var a = 'To make sure you get the daily emails, add ';
  var b = ' to your contacts. If this email landed in spam or Promotions, move it to your inbox.';
  return { html: '<p style="margin:0">' + a + '<b>' + res27Html_(from) + '</b>' + b + '</p>', text: a + from + b };
}

/** Why emails can't go out through email_provider right now, in words for the Log ('' when they can). */
function res27ProviderProblem_(cfg) {
  var provider = res27Provider_(cfg);
  if (!provider) return 'email_provider is off';
  if (provider === 'mailapp') return '';
  if (!res27Sender_(cfg)) return 'email_from is blank (it needs an address, like Koda Resolutions <resolutions@kodacrossfitironview.com>)';
  if (!res27EmailKey_()) return 'no API key (add ' + RES27_EMAIL_KEY_PROP + ' in the Apps Script project’s Script Properties)';
  return '';
}

/** Text that came back from a provider (or UrlFetchApp), with the API key taken out, so it can be logged. */
function res27Scrub_(text, key) {
  text = String(text === null || text === undefined ? '' : text);
  return key ? text.split(key).join('[key]') : text;
}

function res27JsonPost_(headers, body) {
  return { method: 'post', contentType: 'application/json', headers: headers, payload: JSON.stringify(body), muteHttpExceptions: true };
}

/** A provider's answer as { ok, code, error, text }: 2xx is ok (text: its body); anything else carries the provider's own message. */
function res27FetchResult_(response, key) {
  var code = Number(response.getResponseCode()) || 0;
  var text = '';
  try {
    text = String(response.getContentText() || '');
  } catch (e) {}
  if (code >= 200 && code < 300) return { ok: true, code: code, error: '', text: text };
  var json = res27ParseJson_(text, null);
  var why = json ? json.message || json.error || json.name || json.code || text : text;
  if (typeof why !== 'string') why = JSON.stringify(why);
  return { ok: false, code: code, error: res27Scrub_(code + ' ' + why.replace(/\s+/g, ' ').trim(), key).slice(0, 300) };
}

/** One request; a network failure (no answer at all) comes back as { ok: false } too. */
function res27Fetch_(url, params, key) {
  try {
    return res27FetchResult_(UrlFetchApp.fetch(url, params), key);
  } catch (e) {
    return { ok: false, code: 0, error: res27Scrub_(String((e && e.message) || e), key).slice(0, 300) };
  }
}

/** One email (welcome, code, question) through Resend or Brevo: { ok, error }. */
function res27SendOne_(cfg, provider, m) {
  var key = res27EmailKey_();
  var sender = res27Sender_(cfg);
  if (provider === 'resend') {
    var item = { from: res27FromLine_(m.fromName || sender.name, sender.email), to: [m.to], subject: m.subject, html: m.html, text: m.text };
    if (m.replyTo) item.reply_to = m.replyTo;
    return res27Fetch_(RES27_RESEND_URL, res27JsonPost_({ Authorization: 'Bearer ' + key }, item), key);
  }
  var brevo = { sender: { name: m.fromName || sender.name, email: sender.email }, to: [{ email: m.to }], subject: m.subject, htmlContent: m.html };
  if (m.text) brevo.textContent = m.text;
  if (m.replyTo) brevo.replyTo = { email: m.replyTo };
  return res27Fetch_(RES27_BREVO_URL, res27JsonPost_({ 'api-key': key, accept: 'application/json' }, brevo), key);
}

/**
 * The emails a permissive Resend batch turned down, from its 2xx answer ({ data: [...], errors:
 * [{ index, message }] }), as { index: 'its error' }. Indexes that aren't a place in the batch are
 * left out; an answer that isn't JSON means none were turned down (the request itself went through).
 */
function res27BatchRefused_(text, size, key) {
  var out = {};
  var json = res27ParseJson_(text, null);
  var errors = json && Array.isArray(json.errors) ? json.errors : [];
  errors.forEach(function (e) {
    var at = e ? Number(e.index) : NaN;
    if (!(at >= 0 && at < size && Math.floor(at) === at)) return;
    var why = String((e && (e.message || e.name)) || 'turned down by Resend').replace(/\s+/g, ' ').trim();
    out[at] = res27Scrub_('refused: ' + why, key).slice(0, 300);
  });
  return out;
}

/**
 * A request whose answer never came, so its emails may well have gone out (the 11/24/2026 review):
 * no answer at all (UrlFetchApp threw: a timeout, a dropped connection), or a gateway's 502 or 504
 * (the gateway lost Resend's answer, not Resend the emails). From Resend also a 409: that batch's
 * Idempotency-Key was used before, so an earlier send of the very same batch reached Resend.
 */
function res27NoAnswer_(res, resend) {
  return !res.ok && (res.code === 0 || res.code === 502 || res.code === 504 || (resend === true && res.code === 409));
}

/**
 * The Idempotency-Key on one Resend batch of a gym's daily email: the gym, the date, and a hash of
 * the batch's people (sorted, so the same people make the same key; Resend takes 256 characters,
 * too few for 100 IDs). Resend keeps a key for 24 hours and answers the same key with the same
 * emails with its first answer, sending nothing again. So a batch whose answer was lost, or turned
 * down after Resend had taken it, can't reach anyone twice when it goes again whole (Kevin's 11/24
 * decision on the review). A forced send (email-send --force) is meant as a second copy, so its
 * keys are new ones: with the day's own keys Resend would hand back the first answer and send nothing.
 */
function res27BatchKey_(gymId, date, ids, force) {
  var hash = res27Hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, res27Bytes_(ids.slice().sort().join(',')))).slice(0, 32);
  return 'res27/' + gymId + '/' + date + '/' + (force ? 'again-' + res27RandomHex_(4) + '/' : '') + hash;
}

/**
 * A send's batches (up to size emails each), with their Idempotency-Keys when opts has the gym and
 * date: [{ messages, key }]. opts.groups sends those groups as they are (each in batches of size): an
 * unconfirmed batch that goes again whole keeps the key it had (res27SendDay_), so Resend can tell
 * it's the same batch; anything else gets the key of its own people.
 */
function res27DailyChunks_(messages, opts, size) {
  var o = opts || {};
  var out = [];
  (o.groups || [{ messages: messages }]).forEach(function (g) {
    for (var i = 0; i < g.messages.length; i += size) {
      var part = g.messages.slice(i, i + size);
      var key = '';
      if (o.gymId && o.date) {
        key = g.key && part.length === g.messages.length ? g.key : res27BatchKey_(o.gymId, o.date, part.map(function (m) {
          return m.id || m.to;
        }), o.force === true);
      }
      out.push({ messages: part, key: key });
    }
  });
  return out;
}

/**
 * Sends a day's emails (from res27DailyBatch_) through email_provider: Resend in batches of up to
 * 100, Brevo one request per person, 50 at a time through fetchAll, mailapp one by one (tests only).
 * Resend's batches are "permissive" (the 11/23/2026 review): by default Resend turns down a whole
 * batch, a whole gym, for one bad address in it; permissive sends the rest and lists the ones it
 * refused by their place in the batch (errors[].index), and only those count as failed.
 * A request that comes back with an error counts its emails as failed (the provider's own error),
 * and they're sent again later. Except when no answer came (res27NoAnswer_: a timeout, a 502 or
 * 504; the 11/24/2026 review): those emails may have gone out, so they're "unconfirmed", never sent
 * again on their own (a second copy for a whole batch is worse than Kevin looking at Resend's log
 * first), and the Log row and the alarm name them.
 * started: when the run began (the time budget is for the whole run).
 * opts (the daily email's own sends; a send to one address has none): gymId and date put an
 * Idempotency-Key on each Resend batch (res27BatchKey_), force makes them new, and groups sends
 * batches as they went before (res27DailyChunks_).
 * { sent, failed, failures: [{ email, error }], failedIds: [person IDs, for the retry],
 *   unconfirmed, unconfirmedTo: [{ email, error }], unconfirmedChunks: [{ key, ids }] (each batch,
 *   to go again as it was) }.
 */
function res27DeliverDaily_(cfg, messages, started, opts) {
  var o = opts || {};
  var provider = res27Provider_(cfg);
  var key = res27EmailKey_();
  var sender = res27Sender_(cfg);
  var out = { sent: 0, failed: 0, failures: [], failedIds: [], unconfirmed: 0, unconfirmedTo: [], unconfirmedChunks: [] };
  var fail = function (list, error) {
    list.forEach(function (m) {
      out.failed += 1;
      out.failures.push({ email: m.to, error: error });
      if (m.id) out.failedIds.push(m.id);
    });
  };
  var unsure = function (list, batchKey, error) {
    if (!list.length) return;
    out.unconfirmed += list.length;
    list.forEach(function (m) {
      out.unconfirmedTo.push({ email: m.to, error: error });
    });
    out.unconfirmedChunks.push({ key: batchKey || '', ids: list.map(function (m) {
      return m.id;
    }).filter(Boolean) });
  };
  var t0 = started || Date.now();
  var late = function () {
    return Date.now() - t0 > RES27_DAILY_BUDGET_MS;
  };
  // Mail apps show an unsubscribe button from this header; it opens the same page as the link.
  var headers = function (m) {
    return { 'List-Unsubscribe': '<' + m.unsubscribe + '>' };
  };
  var problem = res27ProviderProblem_(cfg);
  if (problem) {
    fail(messages, problem);
  } else if (provider === 'resend') {
    var chunks = res27DailyChunks_(messages, o, RES27_RESEND_BATCH);
    for (var i = 0; i < chunks.length; i++) {
      var chunk = chunks[i].messages;
      if (late()) {
        fail(chunk, 'ran out of time');
        continue;
      }
      if (i) Utilities.sleep(600); // Resend takes 2 requests a second
      var head = { Authorization: 'Bearer ' + key, 'x-batch-validation': 'permissive' };
      if (chunks[i].key) head['Idempotency-Key'] = chunks[i].key;
      var params = res27JsonPost_(head, chunk.map(function (m) {
        var item = { from: res27FromLine_(m.fromName || sender.name, sender.email), to: [m.to], subject: m.subject, html: m.html, text: m.text, headers: headers(m) };
        if (m.replyTo) item.reply_to = m.replyTo;
        return item;
      }));
      var res = res27Fetch_(RES27_RESEND_BATCH_URL, params, key);
      if (res.code === 429) {
        Utilities.sleep(2000);
        res = res27Fetch_(RES27_RESEND_BATCH_URL, params, key);
      }
      if (res27NoAnswer_(res, true)) {
        unsure(chunk, chunks[i].key, res.error);
        continue;
      }
      if (!res.ok) {
        fail(chunk, res.error);
        continue;
      }
      var refused = res27BatchRefused_(res.text, chunk.length, key);
      chunk.forEach(function (m, k) {
        if (Object.prototype.hasOwnProperty.call(refused, k)) fail([m], refused[k]);
        else out.sent += 1;
      });
    }
  } else if (provider === 'brevo') {
    // (Brevo has no Idempotency-Key: an unconfirmed one there is resent as a new email.)
    var parts = res27DailyChunks_(messages, null, RES27_BREVO_CHUNK);
    for (var j = 0; j < parts.length; j++) {
      var part = parts[j].messages;
      if (late()) {
        fail(part, 'ran out of time');
        continue;
      }
      var requests = part.map(function (m) {
        var body = { sender: { name: m.fromName || sender.name, email: sender.email }, to: [m.name ? { email: m.to, name: m.name } : { email: m.to }], subject: m.subject, htmlContent: m.html, textContent: m.text, headers: headers(m) };
        if (m.replyTo) body.replyTo = { email: m.replyTo };
        var request = res27JsonPost_({ 'api-key': key, accept: 'application/json' }, body);
        request.url = RES27_BREVO_URL;
        return request;
      });
      var responses = null;
      try {
        responses = UrlFetchApp.fetchAll(requests);
      } catch (e) {
        // No answer for any of them, though Brevo may have taken some (fetchAll gives none back).
        unsure(part, '', res27Scrub_(String((e && e.message) || e), key).slice(0, 300));
        continue;
      }
      var lost = [];
      var lostWhy = '';
      responses.forEach(function (r, k) {
        var one = res27FetchResult_(r, key);
        if (one.ok) {
          out.sent += 1;
        } else if (res27NoAnswer_(one, false)) {
          lost.push(part[k]);
          lostWhy = lostWhy || one.error;
        } else {
          fail([part[k]], one.error);
        }
      });
      unsure(lost, '', lostWhy);
    }
  } else {
    messages.forEach(function (m) {
      if (late()) return fail([m], 'ran out of time');
      try {
        var left = MailApp.getRemainingDailyQuota();
        if (left < RES27_MAIL_RESERVE) return fail([m], 'Gmail daily email limit (' + left + ' left)');
        var message = { to: m.to, subject: m.subject, htmlBody: m.html, body: m.text, name: m.fromName || 'Koda Resolutions' };
        if (m.replyTo) message.replyTo = m.replyTo;
        MailApp.sendEmail(message);
        out.sent += 1;
      } catch (e) {
        fail([m], String((e && e.message) || e).slice(0, 200));
      }
    });
  }
  return out;
}

/* ================================================================ the daily email ==== */

/*
 * Kevin, 11/23/2026: "I'd like to do an automated email each day for each person with the details
 * of that day and a link to the website to log the previous days scores. It would be the same
 * email for all participants if they are doing a good job logging their scores, but could say if
 * they are overdue on entering their scores from previous day. I would like the email to go out at
 * 3am each day. and it should say that they are overdue if they haven't entered their points for
 * the day 2 days before. Like 3am on a wednesday would say they are overdue if they didn't enter
 * monday's points."
 * Each gym's email goes at email_hour (3 AM) in that gym's own time zone: Iron View's at 3 AM
 * Denver, the other five at 3 AM Chicago. adminEmailTriggers puts in one trigger that runs every
 * hour (11/23/2026 review: a daily trigger per zone gave Iron View no second chance when Google
 * skipped its run, and an email_hour change silently stopped every email until the triggers were
 * made again). Each run sends for every gym whose own clock is past email_hour and before noon
 * and whose day hasn't gone out yet, so the first run after 3:00 sends it (between 3 and 4 AM),
 * a missed run is made up by the next one, and the extra runs do nothing (res27DailyEmails).
 * Whoever it fails for is sent it again by the next runs that morning. Whoever it may have reached
 * (no answer came back: res27NoAnswer_) isn't sent it again on its own, and Kevin is told to check
 * Resend's log first (11/24/2026 review: a lost answer had made the next run send the whole gym a
 * second copy). Each Resend batch also carries an Idempotency-Key (res27BatchKey_), so a batch sent
 * again within 24 hours goes out once. A forced send by hand (--force) is the only deliberate second copy.
 */

/** The hour the daily email goes out, 0 to 11 (it's only ever sent before noon). */
function res27EmailHour_(cfg) {
  var h = parseInt(cfg.email_hour, 10);
  return h >= 0 && h <= 11 ? h : 3;
}

/** A gym's own date and hour at ms (default now). */
function res27GymNow_(gym, ms) {
  var at = new Date(ms === undefined ? res27Now_() : ms);
  return { date: Utilities.formatDate(at, gym.tz, 'yyyy-MM-dd'), hour: Number(Utilities.formatDate(at, gym.tz, 'H')) };
}

/**
 * Where someone's own challenge is on a date (the beta for Test accounts while one is set), or null
 * when there's no email for them that day: before Day 1, and after the last day except the Monday
 * right after it (the last week can still be filled in until that midnight).
 */
function res27DailyProgram_(cfg, person, date) {
  var dates = res27ProgramDates_(cfg, person);
  var n = res27DiffDays_(dates.start, date) + 1;
  var lastOpen = 7 * Math.ceil(dates.length / 7) + 1;
  if (n < 1 || (n > dates.length && n !== lastOpen)) return null;
  return { start: dates.start, length: dates.length, n: n, after: n > dates.length, beta: !!dates.beta };
}

/**
 * The day for someone's Overdue box, or null. Kevin: overdue "if they haven't entered their points
 * for the day 2 days before", so the day two before today with nothing logged at all (no answers).
 * Only a day of their challenge that can still be filled in: on a Tuesday that's Sunday, locked at
 * Monday midnight, so Tuesday emails never have one.
 */
function res27DailyOverdue_(person, prog, date) {
  var day = res27AddDays_(date, -2);
  var n = res27DiffDays_(prog.start, day) + 1;
  if (n < 1 || n > prog.length) return null;
  if (day < res27OpenFrom_(prog.start, date)) return null;
  var e = person.history && person.history[day];
  if (e && e.a && Object.keys(e.a).length) return null;
  // Its week locks at midnight on the first day after that week (a Monday).
  var locks = res27AddDays_(prog.start, Math.ceil(n / 7) * 7);
  return { date: day, n: n, locksToday: locks === date };
}

/** About, cut to a couple of lines for the email (the whole thing is in the app). */
function res27Short_(text, max) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  var cut = text.slice(0, max);
  var space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '') + '…';
}

/** The parts of a day's email that are the same for everyone at a gym on one program (the real challenge, or the beta). */
function res27DailyShared_(cfg, gym, prog, date, content) {
  var m = gym.mail;
  var n = prog.n;
  var weeks = Math.ceil(prog.length / 7);
  var tag = prog.beta ? '[Beta] ' : '';
  var box = 'background:#F0F2F5;border-radius:12px;padding:12px 16px;margin:0 0 12px';
  var kicker = 'font-size:12px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#5F6B7A;margin:0 0 4px';
  var top = '';
  var rest = '';
  var textTop = [];
  var textRest = [];
  var subject;
  var heading;
  if (!prog.after) {
    var c = content[n] || {};
    var title = c.title || '';
    var where = 'Day ' + n + ' of ' + prog.length + ' · Week ' + (c.week || Math.ceil(n / 7)) + (c.theme ? ': ' + c.theme : '');
    subject = tag + 'Day ' + n + (title ? ' · ' + title : '') + ' · Koda Resolutions';
    heading = title || 'Day ' + n;
    top = '<p style="' + kicker + ';margin-bottom:14px">' + res27Html_(where) + '</p>';
    textTop.push(where, heading);
    var action = res27CoachWords_(c.action, gym);
    var bonus = res27CoachWords_(c.bonus, gym);
    var about = res27Short_(res27CoachWords_(c.about, gym), 280);
    if (about) {
      rest += '<p style="margin:0 0 14px">' + res27Html_(about) + '</p>';
      textRest.push(about);
    }
    if (action) {
      rest += '<div style="' + box + '"><p style="' + kicker + '">Today’s action</p>' + res27Html_(action).replace(/\n/g, '<br>') + '</div>';
      textRest.push('Today’s action: ' + action);
    }
    if (bonus) {
      var bp = c.bonusPoints || RES27_POINTS.bonus;
      var bonusLabel = 'Bonus task (+' + bp + ' point' + (bp === 1 ? '' : 's') + ')';
      rest += '<div style="' + box + '"><p style="' + kicker + '">' + bonusLabel + '</p>' + res27Html_(bonus) + '</div>';
      textRest.push(bonusLabel + ': ' + bonus);
    }
    // The button opens Today in the app, where the gym's own video plays (or a beta stand-in).
    var hasVideo = res27VideosFor_(c.video, gym.id).length > 0 || !!(prog.beta && c.standIn);
    var todayUrl = res27SiteLink_(cfg, gym.id, '#/today');
    var watch = hasVideo ? 'Watch today’s video' : 'Open today in the app';
    if (todayUrl) {
      rest += '<p style="margin:18px 0 12px">' + res27MailButton_(gym, todayUrl, watch) + '</p>';
      textRest.push(watch + ': ' + todayUrl);
    }
  } else {
    subject = tag + 'Last day to log week ' + weeks + ' · Koda Resolutions';
    heading = 'Last day to log week ' + weeks;
    var ended = prog.beta ? 'The beta test ended yesterday.' : 'The challenge ended yesterday: great work!';
    top = '<p style="margin:0 0 14px">' + ended + '</p>';
    textTop.push(heading, ended);
  }
  // Day 1 has no yesterday to log.
  var logUrl = n > 1 ? res27SiteLink_(cfg, gym.id, '#/day/' + res27AddDays_(date, -1)) : '';
  if (logUrl) {
    rest += '<p style="margin:0 0 12px"><a href="' + res27Html_(logUrl) + '" style="display:inline-block;background:#FFFFFF;color:' + m.ink + ';border:2px solid ' + m.button +
      ';text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:600">Log yesterday’s points</a></p>';
    textRest.push('Log yesterday’s points: ' + logUrl);
  }
  // Days 1 to 3 only: how to put the app on the home screen (Kevin, 12/27/2026).
  if (!prog.after && n <= RES27_HOME_STEPS_DAYS) {
    var steps = res27HomeScreen_(res27SiteLink_(cfg, gym.id, ''));
    rest += steps.html;
    textRest.push(steps.text);
  }
  // Each Monday from the second one (and the Monday after the end), the week before locks at midnight.
  if (n > 1 && (n - 1) % 7 === 0) {
    var line = 'Last week locks tonight at midnight: make sure every day is filled in.';
    rest += '<p style="margin:16px 0 0;padding:10px 14px;border-radius:10px;background:#F0F2F5;font-weight:600">' + line + '</p>';
    textRest.push(line);
  }
  return { subject: subject, heading: heading, top: top, rest: rest, textTop: textTop.join('\n'), textRest: textRest.join('\n\n'), weekday: res27WeekdayName_(prog.start) };
}

/** One person's email: the shared parts, their own Overdue box (if any), and their own stop link. */
function res27DailyMessage_(cfg, gym, shared, p, email, late) {
  var off = res27SiteLink_(cfg, gym.id, '#/email-off?u=' + encodeURIComponent(p.id) + '&s=' + res27EmailOffSig_(p.id));
  var box = '';
  var boxText = '';
  if (late) {
    var dayUrl = res27SiteLink_(cfg, gym.id, '#/day/' + late.date);
    var weekday = res27WeekdayName_(late.date);
    var line1 = 'You haven’t logged ' + res27DayText_(late.date) + ' (Day ' + late.n + ') yet.';
    var line2 = 'You can still fill it in until ' + (late.locksToday ? 'tonight' : shared.weekday) + ' at midnight.';
    box = '<div style="background:#FFF4E0;border:1px solid #F2C57C;border-radius:12px;padding:14px 16px;margin:0 0 16px;color:#7A4B00"><b>' + res27Html_(line1) + '</b> ' + res27Html_(line2) +
      (dayUrl ? '<br>' + res27MailButton_(gym, dayUrl, 'Log ' + res27Html_(weekday), true) : '') + '</div>';
    boxText = line1 + ' ' + line2 + (dayUrl ? '\nLog ' + weekday + ': ' + dayUrl : '');
  }
  var foot = off ? '<br><a href="' + res27Html_(off) + '" style="color:#5F6B7A;text-decoration:underline">Stop these daily emails</a>' : '';
  var html = res27EmailFrame_(cfg, shared.heading, shared.top + box + shared.rest, gym, foot);
  var text = [shared.textTop, boxText, shared.textRest].filter(Boolean).join('\n\n') +
    '\n\n--\n' + [gym.mail.label || gym.name, gym.address, gym.contactEmail].filter(Boolean).join(' · ') + (off ? '\nStop these daily emails: ' + off : '');
  return {
    to: email,
    name: res27CleanText_((p.first || '') + ' ' + (p.last || ''), 80),
    id: p.id,
    subject: shared.subject,
    html: html,
    text: text,
    overdue: !!late,
    overdueDate: late ? late.date : '',
    // A gym Contact Email with a typo would get every one of that gym's emails turned down, so
    // replies then go to Settings' contact_email instead.
    replyTo: res27CleanEmail_(gym.contactEmail) || res27CleanEmail_(cfg.contact_email),
    fromName: res27FromName_(gym),
    unsubscribe: off,
  };
}

/**
 * Everything for one gym's daily email on one date (the gym's own date), from one read of the
 * sheet: who gets it and each person's message. Everyone on Participants at that gym, not Removed,
 * Daily Email not Off, whose own challenge is on that day (res27DailyProgram_), and whose address an
 * email service takes. Someone whose address it wouldn't take (one from before the stricter check,
 * like "jess@gmail.com.", or a typo on the sheet) is left out, so their address can't put the
 * gym's batch at risk, and listed in skipped: the day's Log row and `live.js gyms` name them, so
 * Kevin can fix it (11/24/2026 review: they used to drop out with nothing said).
 * { gym, date, messages, overdue (how many have the box), subject, shared (the common parts),
 *   skipped: [{ id, email, name }] }.
 */
function res27DailyBatch_(cfg, gym, date, people) {
  var content = res27DaysContent_();
  var groups = {};
  var first = null;
  var messages = [];
  var skipped = [];
  var overdue = 0;
  (people || []).forEach(function (p) {
    if (!p || !p.id || p.gym !== gym.id) return;
    if (/removed/i.test(p.status) || !p.dailyEmail || p.tour) return; // (a walkthrough gets none: it goes to someone who has their own)
    var prog = res27DailyProgram_(cfg, p, date);
    if (!prog) return;
    var email = res27CleanEmail_(p.email);
    if (!email) {
      skipped.push({ id: p.id, email: String(p.email || '').trim(), name: res27CleanText_((p.first || '') + ' ' + (p.last || ''), 80) });
      return;
    }
    var key = prog.start + ':' + prog.length;
    var shared = groups[key] || (groups[key] = res27DailyShared_(cfg, gym, prog, date, content));
    first = first || shared;
    var late = res27DailyOverdue_(p, prog, date);
    if (late) overdue += 1;
    messages.push(res27DailyMessage_(cfg, gym, shared, p, email, late));
  });
  return { gym: gym.id, date: date, messages: messages, overdue: overdue, subject: first ? first.subject : '', shared: first, skipped: skipped };
}

/** Up to max addresses for a Log line or the alarm: "a@x.com, b@x.com and 3 more". */
function res27Names_(emails, max) {
  var list = (emails || []).filter(Boolean);
  if (list.length <= max) return list.join(', ');
  return list.slice(0, max).join(', ') + ' and ' + (list.length - max) + ' more';
}

/**
 * The hourly trigger (adminEmailTriggers puts it in; it can also be run from the script editor).
 * Sends for every gym whose own clock is past email_hour and before noon and whose day hasn't gone
 * out yet, so the first run after 3:00 there sends it, and a run Google skipped is made up by the
 * next one that morning. If none of a gym's emails went out, its day is given back and the next
 * run sends it again; if some did, the people it failed for are kept and the next runs that
 * morning send to just them. A run sends a day again only to people it failed for, never to people
 * it may have reached: those whose batch got no answer are only named (res27DeliverDaily_). Any failure, any
 * unconfirmed batch, or an error makes the run fail once its Log rows are written, so Google
 * emails Kevin about it, with the command (and --date) to see and send it by hand.
 * Does nothing unless daily_email is TRUE and a provider is set: then it logs one "Daily email
 * skipped" line per gym per day instead (when someone would have got it).
 */
function res27DailyEmails() {
  RES27_REQ_ = {};
  try {
    return res27RunDaily_(Date.now());
  } catch (err) {
    var detail = String((err && err.stack) || err);
    try {
      console.error('res27 daily email: ' + detail);
    } catch (ignore) {}
    try {
      res27Log_('(daily email)', 'Error in the daily email', detail.slice(0, 1500));
    } catch (ignore) {}
    throw err; // so the trigger shows as failed (Google emails the script owner about those)
  } finally {
    RES27_REQ_ = {};
  }
}

function res27RunDaily_(started) {
  var cfg = res27Settings_();
  var props = PropertiesService.getScriptProperties();
  var hour = res27EmailHour_(cfg);
  var blocked = res27Truthy_(cfg.daily_email) ? res27ProviderProblem_(cfg) : 'daily_email is FALSE in Settings';
  var people = null;
  var out = [];
  var errors = [];
  res27Gyms_().list.forEach(function (gym) {
    var row = { gym: gym.id, date: '', status: '' };
    out.push(row);
    // One gym's trouble (a lock that won't come free, say) doesn't stop the others.
    try {
      res27RunDailyGym_(cfg, props, hour, blocked, gym, row, started, function () {
        people = people || res27AllPeople_();
        return people;
      });
    } catch (err) {
      row.status = 'error';
      row.error = String((err && err.message) || err).slice(0, 300);
      errors.push(gym.short + ': ' + row.error);
    }
  });
  // Then the run fails, so it's on the Log (res27DailyEmails) and Google tells the script owner: a
  // gym that hit an error, and a gym whose emails didn't all go out (its Log row says who). Each
  // command names the day (--date), so it still means that day when Kevin reads it the next
  // morning (11/24/2026 review: without it, the next day's send answered "already sent").
  out.forEach(function (row) {
    if (!(row.failed > 0) && !(row.unconfirmed > 0) && !row.problem) return;
    var g = res27GymDef_(row.gym).short;
    var cmd = 'node dev/live.js email-send ' + row.gym + ' --date=' + row.date;
    var total = (row.sent || 0) + (row.failed || 0) + (row.unconfirmed || 0);
    if (row.problem) {
      errors.push(g + ': ' + ((row.failed || 0) + (row.unconfirmed || 0)) + ' of ' + total + ' not sent (couldn’t note it for the next run: ' + row.problem + '; see ' + cmd + '; the Log tab lists them)');
      return;
    }
    if (row.failed > 0) {
      var next = row.lastRun ? 'that was the last run before noon, so send it by hand: ' + cmd + ' --yes sends it to ' + (row.status === 'failed' ? 'everyone' : 'them')
        : row.status === 'failed' ? 'nothing went out, so the next run sends it again' : 'the next runs until noon send it to them again';
      errors.push(g + ': ' + row.failed + ' of ' + total + ' not sent (' + next + '; the Log tab lists them)');
    }
    if (row.unconfirmed > 0) {
      errors.push(g + ': ' + row.unconfirmed + ' of ' + total + ' got no answer from Resend, so they may have it, and nothing sends it to them again on its own (check Resend’s log, then ' + cmd +
        ' --yes sends it again; within 24 hours Resend skips anyone that batch already reached): ' + row.unconfirmedNames);
    }
  });
  if (errors.length) throw new Error('The daily email failed for ' + errors.join('; ') + '. The other gyms: ' + JSON.stringify(out));
  return { ok: true, gyms: out };
}

/**
 * One gym's part of a daily run (row says what happened): 'not due', 'already sent', 'nobody',
 * 'skipped', 'sent' (some may have failed: row.failed, or got no answer: row.unconfirmed),
 * 'retried' (sent to the people the morning's send failed for), or 'failed' (nothing went out, so
 * the day was given back for the next run). row.skipped: how many were left out for their address.
 */
function res27RunDailyGym_(cfg, props, hour, blocked, gym, row, started, everyone) {
  var now = res27GymNow_(gym);
  row.date = now.date;
  // Lists of people waiting for a resend that nobody can use any more go first, at any hour.
  res27ExpireRetries_(cfg, props, gym, now.date, everyone);
  if (now.hour < hour || now.hour >= 12) return (row.status = 'not due');
  // Gone out already, unless some of it failed: then it goes again to the people it failed for
  // (never on its own to the unconfirmed ones: they may have it).
  var done = props.getProperty('RES27_DAILY_' + gym.id) === now.date;
  var retry = done ? res27Retry_(props, gym.id, now.date) : null;
  if (done && !(retry && retry.ids.length)) return (row.status = 'already sent');
  var batch = res27DailyBatch_(cfg, gym, now.date, everyone());
  var waiting = done ? res27OnlyIds_(batch.messages, retry.ids) : batch.messages;
  if (!waiting.length) {
    if (done) {
      res27TakeRetry_(gym.id, now.date, false); // they've turned it off or left since: nobody to resend to
      return (row.status = 'already sent');
    }
    // Nobody to send it to. If some were left out for their address, the day still gets its Log
    // row naming them, once (the day is marked); otherwise there's nothing to note.
    if (blocked || !batch.skipped.length) return (row.status = 'nobody');
  }
  if (blocked) {
    row.status = 'skipped';
    row.why = blocked;
    if (props.getProperty('RES27_DAILY_SKIP_' + gym.id) !== now.date) {
      props.setProperty('RES27_DAILY_SKIP_' + gym.id, now.date);
      res27Log_('(daily email)', 'Daily email skipped: ' + gym.short + ' · ' + now.date, blocked + ' (' + waiting.length + ' would have got it)');
    }
    return row.status;
  }
  // The runs come every hour, so one before 11 there has another after it before noon.
  var nextRun = now.hour < 11;
  var result = res27SendDay_(cfg, gym, now.date, batch, { mode: done ? 'retry' : 'all', claim: true, started: started, nextRun: nextRun });
  if (!result) return (row.status = 'already sent'); // another run got there first
  row.status = result.released ? 'failed' : done ? 'retried' : 'sent';
  row.sent = result.sent;
  // A forced send by hand that went to everyone meanwhile covers whoever this one missed.
  row.failed = result.superseded ? 0 : result.failed;
  row.unconfirmed = result.superseded ? 0 : result.unconfirmed;
  if (row.unconfirmed) {
    row.unconfirmedNames = res27Names_(result.unconfirmedTo.map(function (u) {
      return u.email;
    }), 10);
  }
  row.overdue = result.overdue;
  if (!done && batch.skipped.length) row.skipped = batch.skipped.length;
  if (result.superseded) row.superseded = true;
  if (result.problem) row.problem = result.problem;
  if (row.failed && !nextRun) row.lastRun = true; // no run after this one sends it today
  return row.status;
}

/**
 * Sends one gym's emails for a date and keeps the books, for the hourly run and a send by hand:
 *   mode 'all': everyone on the list. With claim (it's the gym's today) the day is marked as sent
 *     first (res27ClaimDay_; refused if it already was, unless force), and if none of it went out
 *     (and none of it may have) the day is given back (res27SettleDay_), so the next run sends it again.
 *   mode 'retry': only the people waiting on that day's list, taken under the lock
 *     (res27TakeRetry_) so two runs can't both send to them: the hourly run takes the ones it
 *     failed for; a send by hand (opts.hand) the unconfirmed ones too, each batch as it went, so its
 *     Idempotency-Key is the one Resend saw (if that batch did go out, Resend sends nothing again).
 * Whoever it fails for, or gets no answer for, is kept on that date's list (res27SettleDay_) for the
 * next run or `email-send <gym> --date=<day> --yes`. Writes the day's Log row, even when that
 * bookkeeping fails once the emails are out (result.problem says why). opts.nextRun: an hourly run
 * still comes this morning for whoever it fails for (the Log row says so, or to send it by hand).
 * { sent, failed, failures, failedIds, unconfirmed, unconfirmedTo, unconfirmedChunks, overdue,
 *   released, superseded, mode, problem }, or null when another run took the day or the people to
 * resend to first.
 */
function res27SendDay_(cfg, gym, date, batch, opts) {
  var claim = null;
  var token = null; // the day's claim when this send began (res27SettleDay_)
  var groups = null;
  var again = false; // unconfirmed ones in this resend
  var messages = batch.messages;
  if (opts.mode === 'retry') {
    var took = res27TakeRetry_(gym.id, date, opts.hand === true);
    if (!took) return null;
    token = took.token;
    groups = [{ messages: res27OnlyIds_(batch.messages, took.ids) }];
    took.unconfirmed.forEach(function (u) {
      var part = res27OnlyIds_(batch.messages, u.ids);
      again = again || part.length > 0;
      // Its own key only if it's the very same batch (someone who left the list since makes it another).
      if (part.length) groups.push({ messages: part, key: part.length === u.ids.length ? u.key : '' });
    });
    messages = [];
    groups.forEach(function (g) {
      messages = messages.concat(g.messages);
    });
  } else {
    if (opts.claim) {
      claim = res27ClaimDay_(gym.id, date, opts.force === true);
      if (!claim) return null;
      token = claim.token;
    }
    // Everyone is getting it now: the ones waiting for a resend too, unconfirmed or not.
    res27TakeRetry_(gym.id, date, true);
  }
  var result = res27DeliverDaily_(cfg, messages, opts.started || Date.now(), { gymId: gym.id, date: date, force: opts.mode === 'all' && opts.force === true, groups: groups });
  result.mode = opts.mode;
  result.overdue = messages.filter(function (m) {
    return m.overdue;
  }).length;
  result.released = false;
  result.superseded = false;
  result.problem = '';
  // The emails are out: from here on, trouble (the lock busy, say) is reported, not thrown, so the
  // Log row below is still written.
  try {
    var how = res27SettleDay_(gym.id, date, claim, token, messages.length, result);
    result.released = how === 'released';
    result.superseded = how === 'superseded';
  } catch (err) {
    result.problem = String((err && err.message) || err).slice(0, 200);
  }
  // Each note's command names the day (--date): a list waits for its own day's send by hand.
  var byHand = 'email-send ' + gym.id + ' --date=' + date + ' --yes';
  var notes = [];
  if (opts.note) notes.push(opts.note);
  if (opts.mode === 'retry') notes.push('sent again to the ones it failed for' + (again ? ' and the unconfirmed ones' : ''));
  if (result.superseded) {
    notes.push('a forced send by hand went to everyone meanwhile, so nobody is kept for a resend');
  } else if (!result.problem) {
    if (result.released) notes.push(opts.nextRun ? 'nothing went out, so the next run sends it again' : 'nothing went out: send it by hand (' + byHand + ')');
    else if (result.failed) notes.push('the ' + result.failed + ' it failed for are kept: ' + (opts.nextRun ? 'the next run before noon sends it to them' : 'send it by hand (' + byHand + ')'));
    if (result.unconfirmed) notes.push('the ' + result.unconfirmed + ' unconfirmed got no answer from Resend, so they may have it: check Resend’s log, then ' + byHand);
  }
  if (result.problem) notes.push('couldn’t note who to send it to again (' + result.problem + '): see email-send ' + gym.id + ' --date=' + date);
  var skipped = opts.mode === 'all' ? batch.skipped || [] : [];
  if (skipped.length) notes.push(skipped.length + ' skipped, address not valid');
  res27LogDaily_(gym, date, result, result.overdue, notes.join(' · '), skipped);
  return result;
}

// Next to the mark (RES27_DAILY_<gym>, the date), the token of the send that claimed that day.
var RES27_CLAIM_PROP = 'RES27_DAILY_CLAIM_';

/**
 * Marks a gym's day as sent (Script Properties RES27_DAILY_<gym> = its date) under the script lock,
 * before anything is sent: a second trigger, or a run from the editor, that starts meanwhile sees
 * it and stops. Each claim also gets a random token (RES27_DAILY_CLAIM_<gym>), so a send can tell
 * whether the day is still its own claim when it's done (res27SettleDay_). Null if it was already
 * marked (unless force), else { prev: what the mark was before, token }.
 */
function res27ClaimDay_(gymId, date, force) {
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var prev = props.getProperty('RES27_DAILY_' + gymId);
    if (!force && prev === date) return null;
    var token = res27RandomHex_(8);
    props.setProperty('RES27_DAILY_' + gymId, date);
    props.setProperty(RES27_CLAIM_PROP + gymId, token);
    return { prev: prev, token: token };
  } finally {
    lock.releaseLock();
  }
}

/**
 * After a send, under the script lock: gives the day back if nothing went out on its first send
 * (and nothing may have: none unconfirmed), or keeps whoever it failed for, or got no answer for,
 * on that date's list. Unless a forced send by hand claimed the day after this one began (token:
 * the claim then; null for an earlier day's send, which claims nothing): that one went to everyone
 * on the day's list, so this one's misses have it, and its mark mustn't be given back (11/24/2026
 * review: a failed run's release undid a forced send's mark, and the next run sent the gym a
 * second copy). A day given back keeps everyone it failed for on its list, so a send by hand on a
 * later day still reaches just them. 'released', 'superseded' or 'kept'.
 */
function res27SettleDay_(gymId, date, claim, token, tried, result) {
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var markKey = 'RES27_DAILY_' + gymId;
    var marked = props.getProperty(markKey) === date;
    if (token !== null && marked && (props.getProperty(RES27_CLAIM_PROP + gymId) || '') !== token) return 'superseded';
    if (claim && tried && marked && !result.sent && !result.unconfirmed && claim.prev !== date) {
      if (claim.prev) props.setProperty(markKey, claim.prev);
      else props.deleteProperty(markKey);
      props.deleteProperty(RES27_CLAIM_PROP + gymId);
      res27AddRetry_(props, gymId, date, result.failedIds, []);
      return 'released';
    }
    if (result.failedIds.length || result.unconfirmedChunks.length) res27AddRetry_(props, gymId, date, result.failedIds, result.unconfirmedChunks);
    return 'kept';
  } finally {
    lock.releaseLock();
  }
}

// The people a gym's send for one date failed for, or got no answer for: Script Properties
// RES27_DAILY_RETRY_<gym>_<date> = {"ids":["R…"],"unconfirmed":[{"key":"res27/…","ids":["R…"]}]}.
// One list per gym per date (11/24/2026 review: one list per gym, the latest day's, let the next
// morning's send delete the day before's without a word), so `email-send <gym> --date=<day> --yes`
// reaches just them on any later day. ids: sent again by the hourly runs that morning;
// unconfirmed: each batch that got no answer, only ever sent again by hand.
var RES27_RETRY_PROP = 'RES27_DAILY_RETRY_';
// A list waits this many days for a send by hand, then it's dropped, with a Log line (res27ExpireRetries_).
var RES27_RETRY_DAYS = 7;

function res27RetryKey_(gymId, date) {
  return RES27_RETRY_PROP + gymId + '_' + date;
}

/** A gym's list for a date, { date, ids, unconfirmed: [{ key, ids }] }, or null when nobody is on it. */
function res27Retry_(props, gymId, date) {
  var r = res27ParseJson_(props.getProperty(res27RetryKey_(gymId, date)), null);
  if (!r || typeof r !== 'object') return null;
  var ids = Array.isArray(r.ids) ? r.ids.map(String) : [];
  var unconfirmed = (Array.isArray(r.unconfirmed) ? r.unconfirmed : []).filter(function (u) {
    return u && Array.isArray(u.ids) && u.ids.length;
  }).map(function (u) {
    return { key: String(u.key || ''), ids: u.ids.map(String) };
  });
  if (!ids.length && !unconfirmed.length) return null;
  return { date: date, ids: ids, unconfirmed: unconfirmed };
}

/** Everyone on a list's unconfirmed batches. */
function res27UnconfirmedIds_(list) {
  var out = [];
  ((list && list.unconfirmed) || []).forEach(function (u) {
    out = out.concat(u.ids);
  });
  return out;
}

/** Every list a gym has, oldest day first. */
function res27Retries_(props, gymId) {
  var prefix = RES27_RETRY_PROP + gymId + '_';
  return props.getKeys().filter(function (k) {
    return k.indexOf(prefix) === 0 && res27IsDayKey_(k.slice(prefix.length));
  }).map(function (k) {
    return k.slice(prefix.length);
  }).sort().map(function (date) {
    return res27Retry_(props, gymId, date);
  }).filter(Boolean);
}

/**
 * Takes a gym's list for date under the script lock, so two sends can't both resend to it: all of
 * it (whole), or only the ones it failed for (the hourly run; the unconfirmed ones stay). Returns
 * { ids, unconfirmed, token } (token: the day's claim, when the day is marked as sent; null for an
 * earlier day), or null when there's nobody to take.
 */
function res27TakeRetry_(gymId, date, whole) {
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var r = res27Retry_(props, gymId, date);
    if (!r || (!whole && !r.ids.length)) return null;
    var token = props.getProperty('RES27_DAILY_' + gymId) === date ? props.getProperty(RES27_CLAIM_PROP + gymId) || '' : null;
    if (whole || !r.unconfirmed.length) props.deleteProperty(res27RetryKey_(gymId, date));
    else props.setProperty(res27RetryKey_(gymId, date), JSON.stringify({ ids: [], unconfirmed: r.unconfirmed }));
    return { ids: r.ids, unconfirmed: whole ? r.unconfirmed : [], token: token };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Adds to a gym's list for date (under the script lock, which the caller holds): ids to send it to
 * again, and unconfirmed batches ({ key, ids }). Someone in an unconfirmed batch is left out of ids:
 * they may have it, so only a send by hand goes to them.
 */
function res27AddRetry_(props, gymId, date, ids, unconfirmed) {
  var r = res27Retry_(props, gymId, date) || { ids: [], unconfirmed: [] };
  var batches = r.unconfirmed.concat(unconfirmed || []);
  var seen = {};
  batches.forEach(function (u) {
    u.ids.forEach(function (id) {
      seen[id] = true;
    });
  });
  var all = r.ids.concat(ids || []).filter(function (id) {
    if (seen[id]) return false;
    seen[id] = true;
    return true;
  });
  if (all.length || batches.length) props.setProperty(res27RetryKey_(gymId, date), JSON.stringify({ ids: all, unconfirmed: batches }));
  else props.deleteProperty(res27RetryKey_(gymId, date));
}

/**
 * Why a list for date can't be used any more on today (the gym's date), or '' while it can: the
 * challenge (or the beta) its day belongs to is over (past the Monday after its last day: nothing
 * can be logged any more, and no email goes out), or it has waited RES27_RETRY_DAYS days.
 */
function res27RetryOver_(cfg, date, today) {
  var real = res27ProgramDates_(cfg, null);
  var realLast = res27AddDays_(real.start, 7 * Math.ceil(real.length / 7));
  var beta = res27BetaDates_(cfg);
  var inReal = date >= real.start && date <= realLast;
  var inBeta = !!beta && date >= beta.start && date <= beta.lastOpen;
  if (!inReal && !inBeta) return 'that day isn’t part of the challenge or a beta any more';
  var last = inReal && (!inBeta || realLast >= beta.lastOpen) ? realLast : beta.lastOpen;
  if (today > last) return inReal ? 'the challenge is over' : 'the beta is over';
  if (res27DiffDays_(date, today) > RES27_RETRY_DAYS) return 'it waited ' + RES27_RETRY_DAYS + ' days and nobody sent it by hand';
  return '';
}

/**
 * Drops a gym's lists that can't be used any more (res27RetryOver_), each with a Log line naming
 * who never got that day (11/24/2026 review: a list used to disappear without a word). Every hourly
 * run does this for every gym, so the lists end with the challenge (and the beta).
 */
function res27ExpireRetries_(cfg, props, gym, today, everyone) {
  res27Retries_(props, gym.id).forEach(function (r) {
    var why = res27RetryOver_(cfg, r.date, today);
    if (!why) return;
    var took = res27TakeRetry_(gym.id, r.date, true); // (a send by hand may have just taken it)
    if (!took) return;
    var emails = {};
    everyone().forEach(function (p) {
      if (p && p.id) emails[p.id] = p.email;
    });
    var name = function (id) {
      return emails[id] || id;
    };
    var unsure = res27UnconfirmedIds_(took);
    var n = took.ids.length + unsure.length;
    var detail = [took.ids.length ? 'never got it: ' + took.ids.map(name).join(', ') : '', unsure.length ? 'unconfirmed (no answer from Resend, so they may have it): ' + unsure.map(name).join(', ') : ''];
    try {
      res27Log_('(daily email)', 'Daily email · ' + gym.short + ' · ' + r.date + ' · dropped the list of ' + n + ' waiting for a resend: ' + why, detail.filter(Boolean).join(' | ').slice(0, 1500));
    } catch (ignore) {}
  });
}

/** The messages for the people with these IDs. */
function res27OnlyIds_(messages, ids) {
  var want = {};
  (ids || []).forEach(function (id) {
    want[id] = true;
  });
  return messages.filter(function (m) {
    return want[m.id] === true;
  });
}

/**
 * One Log row per gym per run ("Daily email · OKC · 2027-01-13 · 63 sent, 0 failed, 4 overdue";
 * "…, 3 unconfirmed, …" when some got no answer), with the addresses in Detail: the failed ones by
 * their error, the unconfirmed ones, and the people skipped for an address that isn't valid
 * (skipped: from res27DailyBatch_). No row per person.
 */
function res27LogDaily_(gym, date, result, overdue, note, skipped) {
  var counts = result.sent + ' sent, ' + result.failed + ' failed' + (result.unconfirmed ? ', ' + result.unconfirmed + ' unconfirmed' : '') + ', ' + overdue + ' overdue';
  var what = 'Daily email · ' + gym.short + ' · ' + date + ' · ' + counts + (note ? ' · ' + note : '');
  var byError = {};
  var order = [];
  var add = function (label, email) {
    if (!byError[label]) {
      byError[label] = [];
      order.push(label);
    }
    byError[label].push(email);
  };
  result.failures.forEach(function (f) {
    add(f.error, f.email);
  });
  (result.unconfirmedTo || []).forEach(function (u) {
    add('unconfirmed, no answer (' + u.error + ')', u.email);
  });
  (skipped || []).forEach(function (s) {
    add('skipped, address not valid (fix Email on Participants and Accounts)', s.email || s.name + ' (no address)');
  });
  var detail = order.map(function (e) {
    return e + ': ' + byError[e].join(', ');
  }).join(' | ');
  if (detail.length > 1500) detail = detail.slice(0, 1499) + '…';
  try {
    res27Log_('(daily email)', what, detail);
  } catch (ignore) {}
}

/**
 * Run this once from the script editor (and click Allow) after `clasp push` and before deploying
 * 1.8.0 (the editor only asks for what the pushed code uses): the daily email needs two new
 * permissions for the hyrox project, connecting to an outside service (UrlFetchApp: the email
 * provider) and managing its triggers (ScriptApp: the hourly run). It sends nothing and changes
 * nothing. If 1.8.0 was ever deployed first, running this fixes it (no new deployment needed).
 */
function res27AuthorizeEmail() {
  var triggers = ScriptApp.getProjectTriggers().length;
  UrlFetchApp.getRequest(RES27_RESEND_URL); // builds a request without sending it
  return 'Email permissions are on (' + triggers + ' trigger' + (triggers === 1 ? '' : 's') + ' in this project).';
}

/* ================================================================ stop the daily emails ==== */

var RES27_EMAIL_OFF_PER_HOUR = 120; // the whole app, like the other public actions' limits

/** The signature in someone's "Stop these daily emails" link: the first 24 hex of HMAC-SHA256(secret, 'email-off:' + id). */
function res27EmailOffSig_(id) {
  return res27Hex_(Utilities.computeHmacSha256Signature(res27Bytes_('email-off:' + id), res27Bytes_(res27Secret_()))).slice(0, 24);
}

/**
 * "Stop these daily emails" (no sign-in). The link in each email opens a page with a button (so an
 * email scanner that opens links can't turn them off), and the button sends { u: id, s: signature }.
 * A wrong signature and an ID that isn't anyone's get the same answer, so it can't be used to find
 * out who has an account. Turned back on from the Profile.
 */
function res27EmailOff_(d) {
  var hour = Utilities.formatDate(new Date(res27Now_()), RES27_TZ, 'yyyy-MM-dd-HH');
  if (res27Bump_('res27:off:' + hour, 3700) > RES27_EMAIL_OFF_PER_HOUR) {
    res27Fail_('Lots of people are doing this right now. Please try again in a little while, or turn the emails off in your Profile.', 'busy');
  }
  var bad = 'That link didn’t work. You can turn the daily emails off in your Profile instead.';
  var id = String(d.u || '').trim();
  var sig = String(d.s || '').trim().toLowerCase();
  if (!/^R[A-Z0-9]{6}$/.test(id) || !/^[0-9a-f]{24}$/.test(sig) || sig !== res27EmailOffSig_(id)) res27Fail_(bad, 'bad_link');
  var row = res27FindRow_('participants', 'ID', id);
  if (!row || res27Headers_('participants').indexOf('Daily Email') < 0) res27Fail_(bad, 'bad_link');
  var first = String(row['First Name'] || '');
  // (1.14.0) at: the server's time it was Off, after the write: a copy of their data read before it
  // still says On, and the app shows Off over it (review 12/11/2026).
  if (!res27DailyOn_(row['Daily Email'])) return { ok: true, first: first, at: Date.now() };
  res27AssertRow_('participants', row._row, 'ID', id);
  res27UpdateRow_('participants', row._row, { 'Daily Email': 'Off' });
  var at = Date.now();
  try {
    res27Log_(String(row['Email'] || id), 'Daily email', 'On → Off (the link in the email)');
  } catch (e) {}
  return { ok: true, first: first, at: at };
}

/* ================================================================ admin ==== */

function res27EnsureTab_(book, tabKey) {
  var def = RES27_TABS[tabKey];
  var sheet = book.getSheetByName(def.name);
  if (!sheet) sheet = book.insertSheet(def.name);
  var lastColumn = sheet.getLastColumn();
  var existing = lastColumn ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (h) {
    return String(h).trim();
  }) : [];
  // A tab that still has a retired column (Check-ins' Max Points) and no rows yet takes the current
  // layout, keeping any column Kevin added after it. Every other tab only ever gains columns.
  var retired = def.retired || [];
  if (lastColumn && sheet.getLastRow() <= 1 && existing.some(function (h) { return retired.indexOf(h) >= 0; })) {
    var extra = existing.filter(function (h) {
      return h && retired.indexOf(h) < 0 && def.headers.indexOf(h) < 0;
    });
    var layout = def.headers.concat(extra);
    sheet.getRange(1, 1, 1, lastColumn).clearContent();
    if (lastColumn > 1) sheet.showColumns(1, lastColumn);
    sheet.getRange(1, 1, 1, layout.length).setValues([layout]);
    existing = layout;
  }
  // A new column with a neighbor (Participants Gym after Type and Daily Email after Welcome Email,
  // Check-ins Gym after Team) is put in right after it on a sheet that already has columns; every
  // other new column goes at the end. The app reads columns by header, so the place only matters
  // to Kevin.
  var after = def.after || {};
  def.headers.forEach(function (h) {
    if (existing.indexOf(h) >= 0 || !after[h]) return;
    var at = existing.indexOf(after[h]);
    if (at < 0) return;
    sheet.insertColumnsAfter(at + 1, 1);
    sheet.getRange(1, at + 2).setValue(h);
    // An inserted column takes on its left neighbor's dropdown, if Kevin gave it one (Type's
    // Member/Remote/Test would flag every "Iron View" in Gym): the new column starts without.
    if (sheet.getMaxRows() > 1) sheet.getRange(2, at + 2, sheet.getMaxRows() - 1, 1).clearDataValidations();
    existing.splice(at + 1, 0, h);
  });
  var missing = def.headers.filter(function (h) {
    return existing.indexOf(h) < 0;
  });
  if (missing.length) {
    // After the last column in use, blank headers included: counting only the filled-in headers
    // (as before 11/23/2026) put the first new header over one of Kevin's own columns whenever row 1
    // had a blank cell (a spacer, or a cleared header).
    var start = existing.length + 1;
    var need = start + missing.length - 1;
    if (need > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), need - sheet.getMaxColumns());
    sheet.getRange(1, start, 1, missing.length).setValues([missing]);
  }
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  // A few empty columns after the last one, so there's room for a column Kevin adds (a new tab
  // has 26, and Participants uses 25 since the gyms).
  var room = headers.length + 4;
  if (sheet.getMaxColumns() < room) sheet.insertColumnsAfter(sheet.getMaxColumns(), room - sheet.getMaxColumns());
  // Formats only reach rows that exist, so make room for the whole challenge up front
  // (about 200 people x 42 days of check-ins).
  var wantRows = { checkins: 12000, log: 4000 }[tabKey] || 1000;
  if (sheet.getMaxRows() < wantRows) sheet.insertRowsAfter(sheet.getMaxRows(), wantRows - sheet.getMaxRows());
  var maxRows = Math.max(sheet.getMaxRows(), 2);
  headers.forEach(function (h, i) {
    var col = i + 1;
    // Only the tab's own columns: a column Kevin added (dates of his own, say) keeps his format.
    if (def.headers.indexOf(h) < 0) return;
    if (def.dates.indexOf(h) >= 0) sheet.getRange(2, col, maxRows - 1, 1).setNumberFormat('m/d/yyyy h:mm am/pm');
    else if (def.numbers.indexOf(h) >= 0) sheet.getRange(2, col, maxRows - 1, 1).setNumberFormat('0');
    else if ((def.decimals || []).indexOf(h) >= 0) sheet.getRange(2, col, maxRows - 1, 1).setNumberFormat('0.0');
    else if ((def.money || []).indexOf(h) >= 0) sheet.getRange(2, col, maxRows - 1, 1).setNumberFormat('$0.00');
    else if (!(tabKey === 'settings' && h === 'Value') && !(tabKey === 'days' && h === 'Date')) sheet.getRange(2, col, maxRows - 1, 1).setNumberFormat('@');
    if (def.widths[h]) sheet.setColumnWidth(col, def.widths[h]);
  });
  var head = sheet.getRange(1, 1, 1, headers.length);
  head.setFontWeight('bold').setBackground('#0C1A2B').setFontColor('#FFFFFF');
  sheet.setFrozenRows(1);
  def.hidden.forEach(function (h) {
    var col = headers.indexOf(h) + 1;
    if (col) sheet.hideColumns(col);
  });
  if (def.hiddenTab) sheet.hideSheet();
  return sheet;
}

/** v1.0 kept Setup/History on Participants. Move any of it to App Data and drop the old columns. */
function res27MigrateAppData_(book) {
  var people = book.getSheetByName(RES27_TABS.participants.name);
  var app = book.getSheetByName(RES27_TABS.appdata.name);
  var lastColumn = people.getLastColumn();
  if (!lastColumn) return 0;
  var headers = people.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  var setupCol = headers.indexOf('Setup (app data)') + 1;
  var historyCol = headers.indexOf('History (app data)') + 1;
  if (!setupCol && !historyCol) return 0;
  var moved = 0;
  if (people.getLastRow() > 1) {
    var rows = people.getRange(2, 1, people.getLastRow() - 1, lastColumn).getValues();
    var have = {};
    if (app.getLastRow() > 1) app.getRange(2, 1, app.getLastRow() - 1, 1).getValues().forEach(function (r) {
      have[String(r[0]).trim()] = true;
    });
    rows.forEach(function (r) {
      var id = String(r[headers.indexOf('ID')]).trim();
      if (!id || have[id]) return;
      var setup = res27ParseJson_(setupCol ? r[setupCol - 1] : '', {});
      var history = res27ParseJson_(historyCol ? r[historyCol - 1] : '', {});
      app.appendRow([id, res27SetupJson_(setup, id), res27HistoryJson_(history, id), new Date(res27Now_())]);
      moved += 1;
    });
  }
  [historyCol, setupCol].filter(Boolean).sort(function (a, b) {
    return b - a;
  }).forEach(function (col) {
    people.deleteColumn(col);
  });
  return moved;
}

function res27AdminSetup_(d) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var props = PropertiesService.getScriptProperties();
    var id = props.getProperty(RES27_SHEET_PROP);
    var book = null;
    var created = false;
    if (id) {
      try {
        book = SpreadsheetApp.openById(id);
      } catch (e) {
        book = null;
      }
    }
    if (!book) {
      book = SpreadsheetApp.create(String(d.sheetName || 'Koda Resolutions 2027'));
      props.setProperty(RES27_SHEET_PROP, book.getId());
      created = true;
    }
    RES27_REQ_ = { book: book };
    try {
      book.setSpreadsheetTimeZone(RES27_TZ);
    } catch (e) {}
    var newFinishers = !book.getSheetByName(RES27_TABS.finishers.name);
    ['participants', 'checkins', 'days', 'finishers', 'settings', 'gyms', 'accounts', 'questions', 'log', 'appdata', 'addons', 'addonrequests'].forEach(function (k) {
      res27EnsureTab_(book, k);
    });
    var migrated = res27MigrateAppData_(book);
    var blank = book.getSheetByName('Sheet1');
    if (blank && book.getSheets().length > 1 && blank.getLastRow() === 0) book.deleteSheet(blank);

    // Settings: add any missing keys (never overwrite Kevin's values unless asked), drop retired ones.
    var settings = book.getSheetByName(RES27_TABS.settings.name);
    var values = settings.getDataRange().getValues();
    for (var r = values.length - 1; r >= 1; r--) {
      if (RES27_RETIRED_SETTINGS.indexOf(String(values[r][0]).trim()) >= 0) settings.deleteRow(r + 1);
    }
    values = settings.getDataRange().getValues();
    var have = {};
    for (var i = 1; i < values.length; i++) have[String(values[i][0]).trim()] = i + 1;
    var overrides = d.settings && typeof d.settings === 'object' ? d.settings : {};
    // A misspelled setting is reported back (dev/live.js setting fails on it) instead of quietly ignored.
    var unknown = Object.keys(overrides).filter(function (k) {
      return !RES27_SETTINGS_DEFAULTS.some(function (row) {
        return row[0] === k;
      });
    });
    RES27_SETTINGS_DEFAULTS.forEach(function (row) {
      var value = Object.prototype.hasOwnProperty.call(overrides, row[0]) ? overrides[row[0]] : row[1];
      if (!have[row[0]]) settings.appendRow([row[0], res27SafeCell_(value), row[2]]);
      else {
        settings.getRange(have[row[0]], 3).setValue(row[2]);
        if (Object.prototype.hasOwnProperty.call(overrides, row[0])) settings.getRange(have[row[0]], 2).setValue(res27SafeCell_(value));
      }
    });

    // Finishers: a sample row so the format is obvious, only on a brand-new tab (setup runs again
    // with every settings change, e.g. `live.js beta off`: a tab Kevin emptied stays empty).
    var fin = book.getSheetByName(RES27_TABS.finishers.name);
    if (newFinishers && fin.getLastRow() < 2) fin.appendRow([1, 'Example finisher (replace me)', 'e.g. 3 rounds: 10 burpees, 15 KB swings, 200m run', '']);

    res27Secret_();
    if (d.adminKey && String(d.adminKey).length >= 12) props.setProperty(RES27_ADMIN_PROP, String(d.adminKey));
    var bonusFixed = res27MigrateBonusPoints_(book, props);
    CacheService.getScriptCache().removeAll(['res27:settings', 'res27:days', 'res27:gyms', 'res27:addons']);
    // After the settings above, so Iron View's row starts from the values just stored.
    RES27_REQ_ = { book: book };
    var gymsSeeded = res27SeedGyms_();
    var gymsFilled = res27FillBlankGyms_();
    var daysDated = res27RefreshDayDates_(book);
    CacheService.getScriptCache().removeAll(['res27:settings', 'res27:days', 'res27:gyms', 'res27:addons']);
    SpreadsheetApp.flush();
    var seeded = 0;
    if (Array.isArray(d.days) && d.days.length) {
      seeded = res27WriteDays_(book, d.days, d.overwriteDays === true);
    }
    return { ok: true, created: created, sheetId: book.getId(), url: book.getUrl(), seededDays: seeded, daysDated: daysDated, migrated: migrated, bonusFixed: bonusFixed, unknown: unknown, gymsSeeded: gymsSeeded, gymsFilled: gymsFilled };
  } finally {
    lock.releaseLock();
  }
}

/**
 * The Days tab's Date column is only there for people reading the sheet: the app works every date out
 * from start_date and the Day number. So setup rewrites it from the current start_date each time it
 * runs (e.g. after `live.js setting start_date 2027-01-11`), the same way seeding writes it. Rows
 * without a Day number are left alone. Returns how many rows changed.
 */
function res27RefreshDayDates_(book) {
  var sheet = book.getSheetByName(RES27_TABS.days.name);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  var dayAt = head.indexOf('Day');
  var dateAt = head.indexOf('Date');
  if (dayAt < 0 || dateAt < 0) return 0;
  var start = res27ParseDateKey_(res27Settings_().start_date) || '2027-01-11';
  var rows = sheet.getLastRow() - 1;
  var dayCells = sheet.getRange(2, dayAt + 1, rows, 1).getValues();
  var dateRange = sheet.getRange(2, dateAt + 1, rows, 1);
  var old = dateRange.getValues();
  var changed = 0;
  var next = dayCells.map(function (r, i) {
    var n = parseInt(r[0], 10);
    if (!(n >= 1 && n <= 120 && String(n) === String(r[0]).trim())) return [old[i][0]];
    var want = new Date(res27KeyToUtc_(res27AddDays_(start, n - 1)) + 12 * 3600000);
    var had = old[i][0];
    if (!res27IsDate_(had) || had.getTime() !== want.getTime()) changed += 1;
    return [want];
  });
  if (changed) {
    dateRange.setValues(next);
    dateRange.setNumberFormat('ddd m/d/yyyy');
  }
  return changed;
}

/**
 * The Gyms tab gets a row for each gym that has none: name, city, address and time zone, and for
 * Iron View also its details from Settings, where they were before there were six gyms (Kevin
 * fills in the other gyms). A row that's there is never changed, so typed values stay. Returns
 * how many rows were added (six the first time).
 */
function res27SeedGyms_() {
  var cfg = res27Settings_();
  var have = {};
  res27AllRows_('gyms').forEach(function (r) {
    var id = res27GymId_(r['Gym']);
    if (id) have[id] = true;
  });
  var added = 0;
  RES27_GYMS.forEach(function (g) {
    if (have[g.id]) return;
    res27AppendRow_('gyms', res27GymSeed_(g, cfg));
    added += 1;
  });
  return added;
}

/**
 * Blank Gym cells on Participants become "Iron View": everyone who signed up before 11/23/2026
 * did so at Iron View, the only gym then. Written as one column, under setup's lock. Logged.
 */
function res27FillBlankGyms_() {
  var sheet = res27Sheet_('participants');
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var idCol = res27Col_('participants', 'ID');
  var gymCol = res27Col_('participants', 'Gym');
  var ids = sheet.getRange(2, idCol, lastRow - 1, 1).getValues();
  var range = sheet.getRange(2, gymCol, lastRow - 1, 1);
  var gyms = range.getValues();
  var filled = 0;
  gyms.forEach(function (r, i) {
    if (String(ids[i][0]).trim() && !String(r[0]).trim()) {
      r[0] = res27GymDef_(RES27_DEFAULT_GYM).short;
      filled += 1;
    }
  });
  if (filled) {
    range.setValues(gyms);
    res27Log_('(setup)', 'Filled blank gyms', filled + ' participant' + (filled === 1 ? '' : 's') + ' with no Gym set to ' + res27GymDef_(RES27_DEFAULT_GYM).short + ' (everyone before 11/23/2026 signed up at Iron View)');
  }
  return filled;
}

/**
 * 11/10/2026: a bonus task went from 4 points to 1 on top of the day's score out of 10. Days seeded
 * before that say 4; this changes those cells to 1 once (a script property remembers it ran), so a
 * bonus Kevin sets to 4 later is left alone. Only Bonus Points cells change.
 */
function res27MigrateBonusPoints_(book, props) {
  if (props.getProperty('RES27_BONUS_IS_1')) return 0;
  var sheet = book.getSheetByName(RES27_TABS.days.name);
  var changed = 0;
  if (sheet && sheet.getLastRow() > 1) {
    var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
      return String(h).trim();
    });
    var taskCol = head.indexOf('Bonus Task') + 1;
    var pointsCol = head.indexOf('Bonus Points') + 1;
    if (taskCol && pointsCol) {
      var count = sheet.getLastRow() - 1;
      var tasks = sheet.getRange(2, taskCol, count, 1).getValues();
      var points = sheet.getRange(2, pointsCol, count, 1);
      var values = points.getValues();
      values.forEach(function (r, i) {
        if (String(tasks[i][0]).trim() && Number(r[0]) === 4) {
          r[0] = 1;
          changed += 1;
        }
      });
      if (changed) points.setValues(values);
    }
  }
  props.setProperty('RES27_BONUS_IS_1', '1');
  return changed;
}

/**
 * Writes the Days tab from a list of {day, week, theme, title, video, category, about, action, bonus,
 * bonusPoints, presenter, notes, ref}. Rewriting a filled tab keeps the video links already pasted
 * in, matched by title, so a link follows its video even when a day moves.
 */
function res27WriteDays_(book, days, overwrite) {
  var sheet = book.getSheetByName(RES27_TABS.days.name);
  if (sheet.getLastRow() > 1 && !overwrite) return 0;
  var keepVideo = {};
  if (sheet.getLastRow() > 1) {
    var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
      return String(h).trim();
    });
    var titleAt = head.indexOf('Title');
    var videoAt = head.indexOf('Video URL');
    if (titleAt >= 0 && videoAt >= 0) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, head.length).getValues().forEach(function (r) {
        var title = String(r[titleAt]).trim();
        var video = String(r[videoAt]).trim();
        if (title && video) keepVideo[title] = video;
      });
    }
    sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).clearContent();
  }
  RES27_REQ_.keptVideos = 0;
  RES27_REQ_.headers = {};
  RES27_REQ_.sheets = {};
  var cfg = res27Settings_();
  var start = res27ParseDateKey_(cfg.start_date) || '2027-01-11';
  var headers = res27Headers_('days');
  var rows = days.slice(0, 120).map(function (x) {
    var n = parseInt(x.day, 10);
    var kept = !x.video && keepVideo[String(x.title || '').trim()];
    if (kept) RES27_REQ_.keptVideos += 1;
    var obj = {
      'Day': n,
      'Date': new Date(res27KeyToUtc_(res27AddDays_(start, n - 1)) + 12 * 3600000),
      'Week': parseInt(x.week, 10) || Math.ceil(n / 7),
      'Week Theme': x.theme || '',
      'Title': x.title || '',
      'Video URL': x.video || kept || '',
      'Category': x.category || '',
      'About': x.about || '',
      'Action Item': x.action || '',
      'Bonus Task': x.bonus || '',
      'Bonus Points': x.bonus ? parseInt(x.bonusPoints, 10) || RES27_POINTS.bonus : '',
      'Presenter': x.presenter || '',
      'Notes (not shown)': x.notes || '',
      '2026 Video (not shown)': x.ref || '',
    };
    return headers.map(function (h) {
      return Object.prototype.hasOwnProperty.call(obj, h) ? res27SafeCell_(obj[h]) : '';
    });
  });
  if (rows.length) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
    var dateCol = headers.indexOf('Date') + 1;
    if (dateCol) sheet.getRange(2, dateCol, rows.length, 1).setNumberFormat('ddd m/d/yyyy');
  }
  CacheService.getScriptCache().remove('res27:days');
  return rows.length;
}

function res27AdminSeedDays_(d) {
  if (!Array.isArray(d.days) || !d.days.length) res27Fail_('No days to write.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var seeded = res27WriteDays_(res27Book_(), d.days, d.overwrite === true);
    return { ok: true, seededDays: seeded, keptVideos: RES27_REQ_.keptVideos || 0 };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Changes someone's Type (Member, Remote or Test). Moving someone off Test (Kevin back to Member
 * after the beta) also clears their practice days: days saved outside the real challenge's dates
 * (the beta week) come out of their history and the Check-ins tab, and Points / Days Logged are
 * counted again, so their row starts from zero like everyone else's. Days inside the real challenge
 * are never touched. clearPractice: true does the same for someone already Member or Remote (a Type
 * cell changed by hand); it's safe to repeat. Each change goes on the Log tab. Since 1.9.0 what they
 * owe follows the new type at their gym (res27RepriceCells_), unless Paid is marked: owesNow says it.
 */
function res27AdminSetType_(d) {
  var email = res27LookupEmail_(d.email);
  // (not d.type: the hyrox router already uses type for routing)
  var type = String(d.participantType || '');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var was;
  var cleared = null;
  var owes = '';
  try {
    RES27_REQ_.headers = {};
    var row = res27FindRow_('participants', 'Email', email);
    if (!row) res27Fail_('No participant with that email.');
    if (['Member', 'Remote', 'Test'].indexOf(type) < 0) res27Fail_('participantType must be Member, Remote or Test.');
    res27AssertRow_('participants', row._row, 'Email', email);
    was = String(row['Type'] || '').trim();
    var update = { 'Type': type };
    // (1.9.0 review) What they owe follows the new type at their gym, as a gym move does: a remote
    // spot becoming a member at a gym that takes nothing from members owes nothing, and the other
    // way round. A row Kevin marked paid or settled stays as it is.
    if (was !== type) {
      var priced = res27Person_(row, null);
      var pgym = res27Gym_(priced.gym);
      var cells = res27RepriceCells_(priced, pgym, type);
      owes = res27OwesText_(cells, pgym);
      Object.keys(cells).forEach(function (k) {
        update[k] = cells[k];
      });
      update = res27OnlyHave_('participants', update);
    }
    if (type !== 'Test' && (was === 'Test' || d.clearPractice === true)) {
      cleared = res27ClearPractice_(row, type, email);
      update['Points'] = cleared.points;
      update['Days Logged'] = cleared.daysLogged;
      // (1.10.0) Their Add-ons cell, rebuilt from the requests left (practice ones were just deleted).
      if (res27Book_().getSheetByName(RES27_TABS.addonrequests.name)) {
        RES27_REQ_.requestRows = null;
        var mirror = res27OnlyHave_('participants', { 'Add-ons': res27MirrorText_(res27PersonRequests_(String(row['ID']).trim(), email)) });
        Object.keys(mirror).forEach(function (k) {
          update[k] = mirror[k];
        });
      }
    }
    res27UpdateRow_('participants', row._row, update);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  // On the Log tab, so after a beta it's clear who signed up for real before being moved onto it.
  if (was !== type || (cleared && cleared.days)) {
    try {
      res27Log_(email, 'Changed type', (was || '(blank)') + ' → ' + type + (cleared && cleared.days ? ' · cleared ' + cleared.days + ' practice day' + (cleared.days === 1 ? '' : 's') : '') + (owes ? ' · now owes ' + owes : ''));
    } catch (e) {}
  }
  var out = { ok: true, was: was, type: type, cleared: cleared };
  if (owes) out.owesNow = owes;
  return out;
}

/**
 * For someone leaving Test: drops their days dated outside the real challenge (a beta's practice
 * days) from App Data and the Check-ins tab, and returns their totals counted again for the new
 * type. Runs inside the caller's lock. If the rows don't line up (an ID column sorted on its own
 * would clear someone else's days), it stops before writing anything and says why.
 */
function res27ClearPractice_(row, type, email) {
  var id = String(row['ID']).trim();
  if (!id) res27Fail_('That participant’s row has no ID. Nothing was changed.', 'mismatch');
  // The Accounts tab says who an ID belongs to (the app writes it; nobody edits it by hand).
  var acct = res27FindRow_('accounts', 'ID', id);
  if (acct && String(acct['Email']).trim().toLowerCase() !== email) {
    res27Fail_('The Participants row for ' + email + ' has ID ' + id + ', but the Accounts tab gives that ID to ' + String(acct['Email']).trim() + '. Was the ID column sorted on its own? Undo the sort, then try again. Nothing was changed.', 'mismatch');
  }
  var app = res27FindRow_('appdata', 'ID', id);
  var person;
  try {
    person = res27Person_(row, app);
  } catch (e) {
    res27Fail_(String((e && e.message) || e) + ' Nothing was changed.', 'mismatch');
  }
  var wasTour = !!person.tour; // (a walkthrough's sample days are on challenge dates: none of them are real)
  person.type = type;
  var program = res27Program_(res27Settings_(), person, null);
  var outside = function (date) {
    return res27IsDayKey_(date) && (wasTour || date < program.start || date > program.end);
  };
  var dropped = Object.keys(person.history).filter(outside);
  dropped.forEach(function (date) {
    delete person.history[date];
  });
  // (1.14.0) Nor does a setup kept for a practice day (a beta's, or preview_today's) make a list again.
  var kept = (person.setup.was || []).length;
  // (A walkthrough's kept setups all came from its sample days, which run ahead of the calendar: trimmed
  // by its sample date, one could last into the real week 1, review 12/11/2026. So none stays.)
  if (wasTour) delete person.setup.was;
  else res27TrimWas_(person.setup, program);
  var unkept = (person.setup.was || []).length < kept;
  if ((dropped.length || unkept) && app) {
    var cells = { 'Updated': new Date(res27Now_()) };
    if (dropped.length) cells['History'] = res27HistoryJson_(person.history, id);
    if (unkept) cells['Setup'] = res27SetupJson_(person.setup, id);
    res27AssertRow_('appdata', app._row, 'ID', id);
    res27UpdateRow_('appdata', app._row, cells);
  }
  // That person's Check-ins rows (Key = ID|date) dated outside the challenge, from the bottom up.
  var rows = res27AllRows_('checkins')
    .filter(function (r) {
      var key = String(r['Key']).trim();
      return String(r['ID']).trim() === id && key.indexOf(id + '|') === 0 && outside(key.slice(id.length + 1));
    })
    .sort(function (a, c) {
      return c._row - a._row;
    });
  rows.forEach(function (r) {
    res27Sheet_('checkins').deleteRow(r._row);
  });
  // (1.10.0) Their practice add-on requests (Type Test, on their ID and email), from the bottom up.
  var practice = res27PersonRequests_(id, email).filter(res27RequestIsTest_).sort(function (a, c) {
    return c._row - a._row;
  });
  practice.forEach(function (r) {
    res27AssertRow_('addonrequests', r._row, 'Key', String(r['Key']).trim());
    res27Sheet_('addonrequests').deleteRow(r._row);
  });
  RES27_REQ_.requestRows = null;
  var totals = res27Totals_(person.history, program);
  return { days: dropped.length, checkins: rows.length, addOns: practice.length, points: totals.points, daysLogged: totals.days };
}

/**
 * Deletes every participant whose Type is Test, with their account, app data, check-ins,
 * questions and add-on requests (for clearing practice runs and beta testers before launch). With `email`, only that
 * Test participant. Guards for the after-beta cleanup (Kevin, 11/11):
 *   dryRun: true   only lists who would go (and any rows that don't line up), deleting nothing.
 *   keep: [emails] never deleted, nor any row carrying their IDs, even if Test (Kevin's own account).
 *   ids: [...]     refuses, deleting nothing, unless exactly those IDs would go (the dry run's list).
 *   expect: n      the same, by count.
 * Every row is checked before anything is deleted. The Accounts tab says who each ID belongs to; if
 * any row of those people doesn't line up (a tab sorted on one column, so an ID sits next to someone
 * else's data), nothing is deleted and the reply says which rows. Each person goes on the Log tab
 * before their rows are deleted.
 */
function res27AdminPurgeTests_(d) {
  var only = '';
  if (d.email !== undefined && d.email !== null && d.email !== '') {
    only = res27LookupEmail_(d.email);
    if (!only) res27Fail_('That email isn’t valid.');
  }
  var keep = {};
  [].concat(d.keep === undefined || d.keep === null ? [] : d.keep).forEach(function (e) {
    var clean = res27LookupEmail_(e);
    if (!clean) res27Fail_('A keep email isn’t valid: ' + e);
    keep[clean] = true;
  });
  var expect = d.expect === undefined || d.expect === null || d.expect === '' ? null : Number(d.expect);
  if (expect !== null && !(expect >= 0 && Math.floor(expect) === expect)) res27Fail_('expect must be a whole number.');
  var want = d.ids === undefined || d.ids === null ? null : [].concat(d.ids).map(function (x) {
    return String(x).trim();
  }).filter(Boolean).sort();
  var has = function (o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
  };
  var lower = function (v) {
    return String(v === null || v === undefined ? '' : v).trim().toLowerCase();
  };
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    RES27_REQ_.headers = {};
    var participants = res27AllRows_('participants');
    var accounts = res27AllRows_('accounts');
    var owners = {}; // ID → the emails the Accounts tab gives it
    var keepIds = {}; // every ID a kept email has, on Participants or Accounts
    accounts.forEach(function (r) {
      var id = String(r['ID']).trim();
      if (!id) return;
      (owners[id] = owners[id] || []).push(lower(r['Email']));
      if (keep[lower(r['Email'])]) keepIds[id] = true;
    });
    var rowsWithId = {}; // ID → how many Participants rows have it
    var kept = [];
    participants.forEach(function (r) {
      var id = String(r['ID']).trim();
      if (id) rowsWithId[id] = (rowsWithId[id] || 0) + 1;
      if (keep[lower(r['Email'])]) {
        if (id) keepIds[id] = true;
        kept.push({ email: lower(r['Email']), type: String(r['Type']).trim() });
      }
    });
    // How each person came to be Test, so the list can flag anyone who is neither a beta sign-up
    // nor moved there with set-type (a Type column sorted on its own looks just like a move).
    var movedToTest = {};
    if (res27Book_().getSheetByName(RES27_TABS.log.name)) {
      res27AllRows_('log').forEach(function (r) {
        if (String(r['What']).trim() === 'Changed type' && /→ Test$/.test(String(r['Detail']).trim())) movedToTest[lower(r['Who'])] = true;
      });
    }
    var ids = {}; // ID → email, for each Test participant being removed
    var people = []; // who that is, for the dry run, the reply and the Log
    var problems = [];
    participants.forEach(function (r) {
      var email = lower(r['Email']);
      if (keep[email] || String(r['Type']).trim() !== 'Test') return;
      if (only && email !== only) return;
      var id = String(r['ID']).trim();
      if (!id) return;
      var where = 'Participants row ' + r._row + ' (' + email + ', ID ' + id + ')';
      if (keepIds[id]) problems.push(where + ': that ID belongs to a kept account');
      else if (rowsWithId[id] > 1) problems.push(where + ': ' + rowsWithId[id] + ' Participants rows have that ID');
      else if (has(owners, id) && (owners[id].length > 1 || owners[id][0] !== email)) problems.push(where + ': the Accounts tab gives that ID to ' + owners[id].join(', ') + ' (a sorted ID column, or an email changed on only one of the two tabs)');
      ids[id] = email;
      var signed = r['Signed Up'];
      var notes = String(r['Notes'] || '');
      people.push({
        id: id,
        name: (String(r['First Name'] || '') + ' ' + String(r['Last Name'] || '')).trim(),
        email: email,
        signedUp: res27IsDate_(signed) ? Utilities.formatDate(signed, RES27_TZ, 'MMM d, h:mm a') : String(signed || ''),
        points: Number(r['Points']) || 0,
        days: Number(r['Days Logged']) || 0,
        payment: String(r['Payment'] || '').trim(),
        paid: res27Truthy_(r['Paid']),
        notes: notes,
        how: /^Beta test sign-up/.test(notes) ? 'beta sign-up' : /^Walkthrough account/.test(notes) ? 'walkthrough account' : movedToTest[email] ? 'moved to Test' : '',
      });
    });
    if (only && !people.length) res27Fail_(keep[only] ? 'That email is on the keep list.' : 'No Test participant with that email.');
    // Every other row of those IDs must agree it belongs to them, so a tab sorted on one column
    // (IDs no longer next to their data) can't take someone else's rows with it.
    var belongs = {
      checkins: function (r, id) {
        return String(r['Key']).trim().indexOf(id + '|') === 0;
      },
      accounts: function (r, id) {
        return lower(r['Email']) === ids[id];
      },
      appdata: function (r, id) {
        var setup = res27ParseJson_(r['Setup'], {});
        var history = res27ParseJson_(r['History'], {});
        return (!setup.id || String(setup.id) === id) && (!history._id || String(history._id) === id);
      },
      participants: function (r, id) {
        return lower(r['Email']) === ids[id];
      },
      questions: function (r, id) {
        return lower(r['Email']) === ids[id];
      },
      // (1.10.0) Their add-on requests: the Key (ID|gym|add-on) and the Email both say so.
      addonrequests: function (r, id) {
        return lower(r['Email']) === ids[id] && String(r['Key']).trim().indexOf(id + '|') === 0;
      },
    };
    var tabs = ['checkins', 'accounts', 'appdata', 'questions', 'addonrequests', 'participants'];
    var plan = {};
    var leftAlone = []; // Questions and Add-on Requests rows that don't match: records, never anyone's identity, so kept
    tabs.forEach(function (tab) {
      plan[tab] = [];
      if (!res27Book_().getSheetByName(RES27_TABS[tab].name)) return; // a tab setup hasn't added yet
      var rows = tab === 'participants' ? participants : tab === 'accounts' ? accounts : res27AllRows_(tab);
      rows.forEach(function (r) {
        var id = String(r['ID']).trim();
        if (!has(ids, id)) return;
        if (belongs[tab](r, id)) plan[tab].push(r);
        else if (tab === 'questions' || tab === 'addonrequests') leftAlone.push(RES27_TABS[tab].name + ' row ' + r._row + ' (ID ' + id + ', ' + lower(r['Email']) + ') kept: ' + (tab === 'questions' || lower(r['Email']) !== ids[id] ? 'its email isn’t ' + ids[id] : 'its Key isn’t that ID’s'));
        else problems.push(RES27_TABS[tab].name + ' row ' + r._row + ' (ID ' + id + (tab === 'accounts' ? ', ' + lower(r['Email']) : '') + ') doesn’t match the rest of its row');
      });
    });
    if (d.dryRun === true) return { ok: true, dryRun: true, people: people, kept: kept, problems: problems, leftAlone: leftAlone };
    if (problems.length) {
      res27Fail_('Nothing was deleted: some rows don’t line up (was a tab sorted on one column, or an email changed on only one tab?). Undo the sort or make the emails match, then try again. ' + problems.join('; ') + '.', 'mismatch');
    }
    if (expect !== null && expect !== people.length) {
      res27Fail_('Expected ' + expect + ' test account' + (expect === 1 ? '' : 's') + ' to delete, but found ' + people.length + '. Nothing was deleted: look at the list again.', 'expect');
    }
    if (want && want.join(',') !== Object.keys(ids).sort().join(',')) {
      res27Fail_('The test accounts to delete aren’t the ones on the list (' + people.length + ' now, ' + want.length + ' listed). Nothing was deleted: list them again.', 'changed');
    }
    // On the Log first, so the sheet keeps who went even if a delete fails partway.
    people.forEach(function (p) {
      try {
        var paying = p.payment ? 'pays by ' + p.payment + (p.paid ? ' (PAID)' : ' (not paid)') : '';
        res27Log_(p.email, 'Deleting test account', [p.name, p.id, p.points + ' pts', p.days + (p.days === 1 ? ' day' : ' days'), paying, p.notes].filter(Boolean).join(' · '));
      } catch (e) {}
    });
    var removed = { participants: 0, accounts: 0, appdata: 0, checkins: 0, questions: 0, addonrequests: 0 };
    tabs.forEach(function (tab) {
      plan[tab]
        .sort(function (a, c) {
          return c._row - a._row;
        })
        .forEach(function (r) {
          res27Sheet_(tab).deleteRow(r._row);
          removed[tab] += 1;
        });
    });
    SpreadsheetApp.flush();
    return { ok: true, removed: removed, skipped: [], people: people, kept: kept, leftAlone: leftAlone };
  } finally {
    lock.releaseLock();
  }
}

/** A gym an admin typed (id, short name or full name), or a refusal that lists them. */
function res27AdminGym_(value) {
  var id = res27GymId_(value);
  if (!id) {
    res27Fail_('No gym is called "' + res27CleanText_(value, 40) + '". Use one of: ' + RES27_GYMS.map(function (g) {
      return g.id + ' (' + g.short + ')';
    }).join(', ') + '.', 'gym');
  }
  return res27Gym_(id);
}

/** An admin's date (yyyy-mm-dd), or the gym's own today when there's none. */
function res27AdminDate_(value, gym) {
  if (value === undefined || value === null || value === '') return res27GymNow_(gym).date;
  var key = res27ParseDateKey_(value);
  if (!key) res27Fail_('The date needs to look like 2027-01-13.');
  return key;
}

/**
 * adminSetGym { email, gym }: Kevin moves someone to another gym, any time (after Day 1 people are
 * told "Ask Kevin"). Moving someone mid-challenge moves their points between gym and team
 * standings, which lets anyone comparing the standings before and after work out their total, so
 * make such changes together. A coach ranking made for the old gym is cleared, and so are Team and
 * Coach (set for the old gym: teams belong to a gym); the reply (teamCleared, coachCleared: what
 * they were) and the Log line say so, so Kevin can set the new ones. What they owe follows the gym
 * (1.9.0, unless Paid is marked), also when it's the gym they're already at: that puts a row the
 * summary's priceCheck lists (a Gym or Price typed by hand) back on its gym's terms (owesNow, and a
 * "Re-priced" Log line), and Team, Coach and the coach ranking stay as they are.
 */
function res27AdminSetGym_(d) {
  var email = res27LookupEmail_(d.email);
  if (!email) res27Fail_('That email isn’t valid.');
  var gym = res27AdminGym_(d.gym);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var was;
  var cleared = false;
  var team = '';
  var coach = '';
  var owes = '';
  var held = false;
  var shirtLabel = '';
  try {
    RES27_REQ_.headers = {};
    if (res27Headers_('participants').indexOf('Gym') < 0) res27Fail_('Participants has no Gym column yet: run node dev/live.js setup first.');
    var row = res27FindRow_('participants', 'Email', email);
    if (!row) res27Fail_('No participant with that email.');
    shirtLabel = String(row['Shirt'] || '');
    var app = res27FindRow_('appdata', 'ID', row['ID']);
    var person;
    try {
      person = res27Person_(row, app);
    } catch (e) {
      res27Fail_(String((e && e.message) || e) + ' Nothing was changed.', 'mismatch');
    }
    was = person.gym;
    var update = { 'Gym': gym.short };
    var setup = person.setup || {};
    // Only on a real move: set-gym on their own gym (the priceCheck fix) leaves the ranking alone,
    // even if a coach on it has since left that gym's list (2nd review, 12/5/2026).
    if (was !== gym.id) {
      if ((setup.coaches || []).length && !res27RankingFits_(setup.coaches, gym)) {
        setup.coaches = [];
        cleared = true;
        if (app) {
          res27AssertRow_('appdata', app._row, 'ID', person.id);
          res27UpdateRow_('appdata', app._row, { 'Setup': res27SetupJson_(setup, person.id), 'Updated': new Date(res27Now_()) });
        }
      }
      update['Coach Ranking'] = res27RankingText_(setup, gym);
      team = String(person.team).trim();
      coach = String(person.coach).trim();
      if (team) update['Team'] = '';
      if (coach) update['Coach'] = '';
    }
    // (1.9.0) What they owe follows the gym, unless Paid is already marked. Also at the gym they're
    // already at: set-gym is how Kevin puts a row the summary's priceCheck lists on its gym's terms.
    // (1.10.0) Not on a move away from a PushPress gym they may have paid already: a note instead.
    held = was !== gym.id && res27PushPressHold_(person, gym.id);
    var repriced = {};
    if (held) update['Notes'] = res27MovedNote_(person);
    else repriced = res27RepriceCells_(person, gym);
    Object.keys(repriced).forEach(function (k) {
      update[k] = repriced[k];
    });
    owes = res27OwesText_(repriced, gym);
    update = res27OnlyHave_('participants', update);
    res27AssertRow_('participants', row._row, 'Email', email);
    res27UpdateRow_('participants', row._row, update);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  if (was !== gym.id || cleared) {
    try {
      res27Log_(email, 'Changed gym', res27GymMoveText_(was, gym, { by: 'Kevin', ranking: cleared, team: team, coach: coach }, owes, held));
    } catch (e) {}
  } else if (owes) {
    try {
      res27Log_(email, 'Re-priced', gym.short + ' (by Kevin) · now owes ' + owes);
    } catch (e) {}
  }
  var out = { ok: true, email: email, was: was, gym: gym.id, coachRankingCleared: cleared, teamCleared: team, coachCleared: coach };
  if (owes) out.owesNow = owes;
  // (1.10.0) They pay by PushPress at the gym they left and aren't marked paid: not re-priced.
  if (held) out.pushPressHold = true;
  // (1.13.0) They picked a tank (either one) and the gym does T-Shirts only: they're asked to swap (shirtCheck).
  if (gym.teeOnly && /^(tank|crop)$/.test(res27ShirtKey_(shirtLabel))) out.tankAtTeeOnly = true;
  return out;
}

/**
 * adminGymSet { gym, column, value } (1.9.0, 12/5/2026): one cell of a gym's row on the Gyms tab,
 * the same as typing it there (node dev/live.js gym-set; first used for Iron View's Member Price,
 * Member Billing and Spouse Discount). Any column but Gym itself; a blank value clears the cell.
 * Prices must read as dollars and Spouse Discount as a percent, so a typo can't quietly make a
 * gym free. Logged (without the value for Coach Emails). Returns what the app now sees.
 * (1.10.0) Pay Link and the card links go in clean or not at all (res27CleanLink_; a Pay Link must be
 * a pushpress.com address), a link copied out of Gmail or a Doc (a Google redirect) as the link inside
 * it (unwrapped: true). One Team and T-Shirt Only (1.13.0) take TRUE, FALSE, yes or no; Pay Note up to 100 characters.
 * Member Price needs the gym's Pay Link or Member Billing first, and clearing the one a Member
 * Price relies on comes back with a warning. So does changing one card link while the other still has
 * the old one (1.11.0: one checkout page in both cells). Assistant Coaches (1.16.0) needs every head
 * coach it names to be in Coaches, and is stored one head coach to a line.
 * (1.20.0) Spouse Pay Link, Late Pay Link and Late Spouse Pay Link are checked like Pay Link; Late Pay
 * From needs a date and is stored like 2027-01-11. Changing one of these, Pay Link or Spouse Discount
 * comes back with a warning naming whatever doesn't work together (res27PayLinkIssues_).
 */
function res27AdminGymSet_(d) {
  var gym = res27AdminGym_(d.gym);
  var def = RES27_TABS.gyms;
  var asked = String(d.column || '').trim().toLowerCase();
  var column = def.headers.filter(function (h) {
    return h.toLowerCase() === asked;
  })[0];
  if (!column || column === 'Gym') {
    res27Fail_('The Gyms tab has no column "' + res27CleanText_(d.column, 40) + '" to set. Use one of: ' + def.headers.filter(function (h) {
      return h !== 'Gym';
    }).join(', ') + '.', 'column');
  }
  var value = d.value === null || d.value === undefined ? '' : String(d.value).trim();
  if (value.length > 500) res27Fail_('That value is too long.');
  var money = def.numbers.indexOf(column) >= 0;
  if (value && money && !res27Price_(value)) res27Fail_(column + ' needs a dollar amount, like 99.', 'value');
  if (value && column === 'Spouse Discount' && !res27Percent_(value)) res27Fail_('Spouse Discount needs a percent between 0 and 100, like 50%.', 'value');
  if (value && column === 'Time Zone' && !res27ValidTz_(value)) res27Fail_('Time Zone needs one of: ' + RES27_TIME_ZONES.join(', ') + '.', 'value');
  // (1.11.0) The gym owner's: add-on requests, questions and replies go there, and the app shows it.
  if (value && column === 'Contact Email') {
    value = res27CleanEmail_(value);
    if (!value) res27Fail_('Contact Email needs one email address, like owner@example.com. Nothing was changed.', 'value');
  }
  // (1.10.0) The same check the app makes when it reads the link, so what Kevin sets is what people get.
  var unwrapped = false;
  var payLinkColumn = ['Pay Link', 'Spouse Pay Link', 'Late Pay Link', 'Late Spouse Pay Link'].indexOf(column) >= 0;
  if (value && (payLinkColumn || column === 'Card URL' || column === 'Spouse Card URL')) {
    var clean = payLinkColumn ? res27PayLink_(value) : res27CleanLink_(value);
    if (!clean) {
      res27Fail_(payLinkColumn
        ? column + ' needs the gym’s PushPress checkout link: https:// and a pushpress.com address, like https://yourgym.pushpress.com/landing/... Nothing was changed.'
        : column + ' needs a secure checkout link starting https://. Nothing was changed.', 'value');
    }
    unwrapped = res27IsGoogleRedirect_(value);
    value = clean;
  }
  if (value && column === 'Late Pay From') {
    value = res27ParseDateKey_(value);
    if (!value) res27Fail_('Late Pay From needs a date, like 2027-01-11. Nothing was changed.', 'value');
  }
  if (column === 'One Team' || column === 'T-Shirt Only') {
    if (value && !/^(true|false|yes|no)$/i.test(value)) res27Fail_(column + ' needs TRUE or FALSE (blank is the same as FALSE).', 'value');
    value = value ? (/^(true|yes)$/i.test(value) ? 'TRUE' : 'FALSE') : '';
  }
  if (column === 'Pay Note') {
    if (value.length > 100) res27Fail_('Pay Note can be up to 100 characters; that one is ' + value.length + '. Nothing was changed.', 'value');
    value = res27CleanText_(value, 100);
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var was = '';
  var warning = '';
  try {
    RES27_REQ_.headers = {};
    if (res27Headers_('gyms').indexOf(column) < 0) res27Fail_('The Gyms tab has no ' + column + ' column yet: run node dev/live.js setup first.', 'not_ready');
    var row = res27AllRows_('gyms').filter(function (r) {
      return res27GymId_(r['Gym']) === gym.id;
    })[0];
    if (!row) res27Fail_('The Gyms tab has no row for ' + gym.name + ': run node dev/live.js setup first.', 'not_ready');
    was = row[column] === null || row[column] === undefined ? '' : String(row[column]).trim();
    if (column === 'Late Pay From' && res27IsDate_(row[column])) was = res27ParseDateKey_(row[column]);
    var rowText = function (h) {
      return row[h] === null || row[h] === undefined ? '' : String(row[h]).trim();
    };
    // (1.16.0) A head coach who isn't in Coaches has no card, so their assistants would show nowhere.
    if (column === 'Assistant Coaches' && value) {
      var heads = res27Coaches_(rowText('Coaches'));
      var read = res27Assistants_(value, heads);
      if (read.unknown.length || !Object.keys(read.teams).length) {
        res27Fail_('Assistant Coaches needs each head coach and then their assistants, like "' + (heads[0] || 'Riley') + ': Avery B, Blake C". ' +
          (!heads.length ? gym.short + ' has no head coaches yet: set Coaches first. ' : read.unknown.length ? 'Not a head coach at ' + gym.short + ' (Coaches: ' + heads.join(', ') + '): ' + read.unknown.join(', ') + '. ' : '') + 'Nothing was changed.', 'value');
      }
      value = heads.filter(function (h) {
        return read.teams[h];
      }).map(function (h) {
        return h + ': ' + read.teams[h].join(', ');
      }).join('\n');
    }
    // Kevin, 12/8/2026 (design review): members are never promised a charge on their card on file
    // by accident. A Member Price needs a way to pay first: the gym's PushPress (Pay Link) or its
    // own billing (Member Billing, Zen Planner at Iron View).
    if (column === 'Member Price' && value && !res27PayLink_(rowText('Pay Link')) && !rowText('Member Billing')) {
      res27Fail_('Set the gym’s Pay Link (or Member Billing) first: ' + gym.short + ' has neither, so members wouldn’t know how they pay. Nothing was changed.', 'value');
    }
    if (!value && was && res27Price_(rowText('Member Price')) && (column === 'Pay Link' ? !rowText('Member Billing') : column === 'Member Billing' && !res27PayLink_(rowText('Pay Link')))) {
      warning = gym.short + ' still has a Member Price, but now no Pay Link or Member Billing, so members there are told it’s charged to their gym account. Set one of them again, or clear Member Price too.';
    }
    // One checkout page in both card cells: a new link in one leaves the other on the old page.
    var twin = column === 'Card URL' ? 'Spouse Card URL' : column === 'Spouse Card URL' ? 'Card URL' : '';
    if (twin && was && was !== value && rowText(twin) === was) {
      warning = gym.short + '’s ' + twin + ' still has the link that was here. If that one changed too, set it as well.';
    }
    // (1.16.0) A head coach taken out of Coaches takes their card, so their assistants show nowhere.
    var orphans = column === 'Coaches' ? res27Assistants_(rowText('Assistant Coaches'), res27Coaches_(value)).unknown : [];
    if (orphans.length) warning = gym.short + '’s Assistant Coaches still has ' + orphans.join(', ') + ', who isn’t in Coaches now, so those assistants don’t show. Change that cell too.';
    var cell = {};
    cell[column] = value && money ? res27Price_(value) : value;
    res27UpdateRow_('gyms', row._row, cell);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove('res27:gyms');
  RES27_REQ_ = {};
  var secret = column === 'Coach Emails';
  try {
    res27Log_('(admin)', 'Gyms tab', gym.short + ' · ' + column + (secret ? ' changed' : ': ' + (was || '(blank)') + ' → ' + (value || '(blank)')));
  } catch (e) {}
  var out = { ok: true, gym: gym.id, column: column, was: secret ? '(hidden)' : was, value: secret ? '(hidden)' : value, now: res27PublicGym_(res27Gym_(gym.id)) };
  if (unwrapped) out.unwrapped = true;
  if (payLinkColumn || column === 'Late Pay From' || column === 'Spouse Discount') {
    warning = (warning ? [warning] : []).concat(res27PayLinkIssues_(res27Gym_(gym.id))).join(' ');
  }
  if (warning) out.warning = warning;
  return out;
}

/** Why someone isn't getting a gym's daily email on a date, in words (for the preview). */
function res27WhyNoEmail_(cfg, gym, date, people, email) {
  var p = people.filter(function (x) {
    return x && String(x.email).trim().toLowerCase() === email;
  })[0];
  if (!p) return 'nobody on Participants has that email';
  if (p.gym !== gym.id) return 'they’re at ' + res27GymDef_(p.gym).short + ', not ' + gym.short;
  if (/removed/i.test(p.status)) return 'their Status is Removed';
  if (!p.dailyEmail) return 'their Daily Email is Off';
  if (p.tour) return 'it’s a walkthrough account, which gets no daily email';
  if (!res27DailyProgram_(cfg, p, date)) return 'their challenge has no email that day (before Day 1, or after the Monday after the last day)';
  return 'their email address isn’t valid';
}

/**
 * adminEmailPreview { gym, email?, date? }: that gym's daily email for a date (default: today
 * there) without sending: { subject, html, text, recipients (how many get it), overdue (how many
 * of them with the Overdue box) }. With email: that person's own email (and person: whether they
 * get it, and why not). Without: the one everyone without an Overdue box gets.
 */
function res27AdminEmailPreview_(d) {
  var cfg = res27Settings_();
  var gym = res27AdminGym_(d.gym);
  var date = res27AdminDate_(d.date, gym);
  var people = res27AllPeople_();
  var batch = res27DailyBatch_(cfg, gym, date, people);
  var out = { ok: true, gym: gym.id, date: date, subject: '', html: '', text: '', recipients: batch.messages.length, overdue: batch.overdue };
  var pick = null;
  if (d.email !== undefined && d.email !== null && d.email !== '') {
    var email = res27LookupEmail_(d.email);
    if (!email) res27Fail_('That email isn’t valid.');
    pick = batch.messages.filter(function (m) {
      return m.to === email;
    })[0] || null;
    out.person = { email: email, gets: !!pick, overdue: !!(pick && pick.overdue), why: pick ? '' : res27WhyNoEmail_(cfg, gym, date, people, email) };
  }
  if (!pick) {
    // The common one, with a stop link that does nothing (no one has the ID PREVIEW).
    var prog = res27DailyProgram_(cfg, null, date);
    var shared = batch.shared || (prog ? res27DailyShared_(cfg, gym, prog, date, res27DaysContent_()) : null);
    if (shared) pick = res27DailyMessage_(cfg, gym, shared, { id: 'PREVIEW', first: '', last: '' }, '', null);
  }
  if (pick) {
    out.subject = pick.subject;
    out.html = pick.html;
    out.text = pick.text;
  } else {
    out.note = 'No daily email on ' + date + ': it goes out from Day 1 through the last day, and on the Monday after it.';
  }
  return out;
}

/**
 * adminEmailSend { gym, date?, dryRun, force?, email? }: that gym's daily email now (default date:
 * today there), whatever daily_email says, through email_provider. dryRun (the default) sends
 * nothing: it lists who's on that day's list, who's waiting on that day's list for a resend
 * (retry: their send failed; unconfirmed: it got no answer, so they may have it), and what a real
 * send would do (send: 'all' | 'retry' | '' with refused and code). A real send (11/23/2026 review:
 * a hand send of another day used to go to the whole gym unmarked, so the morning run sent it again):
 *   - today: everyone, marked as sent so the hourly run won't send it again; once it has gone
 *     out, only the people waiting on today's list (if any), or everyone again with force.
 *   - an earlier day: only the people waiting on that day's list; everyone again only with force.
 *   - a later day: refused, even with force (that morning's run sends it). To try it before then,
 *     send it to one address.
 * The people waiting include the unconfirmed ones, each batch sent as it went with its
 * Idempotency-Key, so Resend sends it only to a batch it never took (within 24 hours of the first).
 * The reply says what happened (sent, failed, unconfirmed, released) and nextRun: whether an hourly
 * run still comes this morning for whoever it failed for (else they need a send by hand).
 * email (live.js --to=): just that one address, on any date, and nothing is marked or kept: that
 * person's own email if they're on the gym's list that day, else the gym's common one (as in the
 * preview, whose stop link does nothing). For trying the email in a real inbox.
 */
function res27AdminEmailSend_(d) {
  var cfg = res27Settings_();
  var gym = res27AdminGym_(d.gym);
  var date = res27AdminDate_(d.date, gym);
  var today = res27GymNow_(gym).date;
  var when = date > today ? 'future' : date < today ? 'past' : 'today';
  var dry = d.dryRun !== false;
  var force = d.force === true;
  var people = res27AllPeople_();
  var batch = res27DailyBatch_(cfg, gym, date, people);
  var out = { ok: true, gym: gym.id, date: date, today: today, when: when, dryRun: dry, subject: batch.subject, count: batch.messages.length, overdue: batch.overdue };
  if (d.email !== undefined && d.email !== null && d.email !== '') return res27AdminEmailSendTo_(cfg, gym, date, batch, people, d.email, dry, out);
  var props = PropertiesService.getScriptProperties();
  var list = res27Retry_(props, gym.id, date);
  var waiting = list ? res27OnlyIds_(batch.messages, list.ids) : [];
  var unsure = list ? res27OnlyIds_(batch.messages, res27UnconfirmedIds_(list)) : [];
  out.retry = waiting.length; // whose send failed that day: a real send without force goes to just them (and the unconfirmed ones)
  out.unconfirmed = unsure.length; // whose send that day got no answer from Resend: they may have it
  out.alreadySent = when === 'today' && props.getProperty('RES27_DAILY_' + gym.id) === today;
  out.nextRun = res27NextRun_(cfg, gym, date);
  out.skipped = batch.skipped.map(function (s) {
    return s.email || s.name + ' (no address)';
  });
  var plan = res27HandSendPlan_(gym, date, when, out.alreadySent, waiting.length + unsure.length, force);
  if (dry) {
    out.recipients = batch.messages.map(function (m) {
      return { email: m.to, overdue: m.overdue, subject: m.subject };
    });
    out.retryRecipients = waiting.map(function (m) {
      return m.to;
    });
    out.unconfirmedRecipients = unsure.map(function (m) {
      return m.to;
    });
    out.problem = res27ProviderProblem_(cfg); // what would stop a real send ('' if nothing)
    out.send = batch.messages.length ? plan.mode || '' : '';
    if (plan.why && batch.messages.length) {
      out.refused = plan.why;
      out.code = plan.code;
    }
    return out;
  }
  var why = res27ProviderProblem_(cfg);
  if (why) res27Fail_('Nothing was sent: ' + why + '.', 'no_provider');
  out.sent = 0;
  out.failed = 0;
  out.unconfirmed = 0;
  out.failures = [];
  out.unconfirmedTo = [];
  if (when !== 'future' && !batch.messages.length) return out;
  if (plan.why) res27Fail_(plan.why, plan.code);
  var result = res27SendDay_(cfg, gym, date, batch, { mode: plan.mode, claim: when === 'today', force: force, hand: true, nextRun: out.nextRun, started: Date.now(), note: 'sent by hand' });
  if (!result) res27Fail_('Another run sent ' + gym.short + '’s email for ' + date + ' just now: see the Log tab, then look again.', 'already_sent');
  out.send = plan.mode;
  out.sent = result.sent;
  out.failed = result.failed;
  out.unconfirmed = result.unconfirmed;
  out.failures = result.failures.slice(0, 100);
  out.unconfirmedTo = result.unconfirmedTo.slice(0, 100);
  out.released = result.released; // none of it went out, so the day is open again
  out.superseded = result.superseded; // a forced send went to everyone meanwhile: nobody is kept
  return out;
}

/**
 * Whether an hourly run still comes this morning to send a gym's email for date to whoever its
 * send failed for: it's that gym's today, before 11 there (a run at 11-something is the last one
 * before noon), and the runs are on (daily_email TRUE, the provider ready, the trigger in). If not,
 * a hint or Log row says to send it by hand (11/24/2026 review: one said "the next run before noon
 * sends it" in the afternoon).
 */
function res27NextRun_(cfg, gym, date) {
  var now = res27GymNow_(gym);
  if (date !== now.date || now.hour >= 11) return false;
  if (!res27Truthy_(cfg.daily_email) || res27ProviderProblem_(cfg)) return false;
  return ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'res27DailyEmails';
  });
}

/**
 * What a real hand send of a gym's email for date would do: { mode: 'all' | 'retry' } or { why, code }
 * (refused). Today's not marked as sent yet goes to everyone even when its list has people on it (a
 * day given back keeps them there), so the day is marked again and the hourly run won't send it too.
 */
function res27HandSendPlan_(gym, date, when, alreadySent, waiting, force) {
  if (when === 'future') {
    return { why: 'That day hasn’t come yet: ' + gym.short + '’s email for ' + date + ' goes out that morning, with the hourly run. To try it before then, send it to one address (email; live.js: --to=<email>).', code: 'future' };
  }
  if (force) return { mode: 'all' };
  if (when === 'today' && !alreadySent) return { mode: 'all' };
  if (waiting) return { mode: 'retry' };
  if (when === 'today') {
    return { why: 'Today’s email for ' + gym.short + ' has already gone out, and nobody is waiting for it to be sent again. To send it to everyone again anyway, add force: true (live.js: --force).', code: 'already_sent' };
  }
  return { why: gym.short + '’s email for ' + date + ' is an earlier day’s: everyone who got it then would get it again. To send it anyway, add force: true (live.js: --force).', code: 'past' };
}

/** adminEmailSend with email: just that one address (see res27AdminEmailSend_). */
function res27AdminEmailSendTo_(cfg, gym, date, batch, people, raw, dry, out) {
  var to = res27CleanEmail_(raw);
  if (!to) res27Fail_('That email isn’t valid.');
  var mine = batch.messages.filter(function (m) {
    return m.to === to;
  })[0] || null;
  var why = mine ? '' : res27WhyNoEmail_(cfg, gym, date, people, to);
  if (!mine) {
    // Not on that day's list: the gym's common email, with a stop link that does nothing (no one has the ID PREVIEW).
    var prog = res27DailyProgram_(cfg, null, date);
    var shared = batch.shared || (prog ? res27DailyShared_(cfg, gym, prog, date, res27DaysContent_()) : null);
    if (shared) mine = res27DailyMessage_(cfg, gym, shared, { id: 'PREVIEW', first: '', last: '' }, to, null);
  }
  if (!mine) {
    res27Fail_('No daily email on ' + date + ': it goes out from Day 1 through the last day, and on the Monday after it. Pick one of those days (date; live.js: --date=yyyy-mm-dd).', 'no_email');
  }
  // onList: their own email (Overdue box and stop link included); otherwise why they aren't on it.
  out.to = { email: to, onList: !why, overdue: !!mine.overdue, why: why };
  out.subject = mine.subject;
  out.count = 1;
  out.overdue = mine.overdue ? 1 : 0;
  if (dry) {
    out.recipients = [{ email: to, overdue: !!mine.overdue, subject: mine.subject }];
    out.problem = res27ProviderProblem_(cfg);
    out.send = 'one';
    return out;
  }
  var problem = res27ProviderProblem_(cfg);
  if (problem) res27Fail_('Nothing was sent: ' + problem + '.', 'no_provider');
  // No Idempotency-Key: this is a test send Kevin may repeat on purpose (with the same key, Resend
  // would send the first one only, and a changed email would be turned down).
  var result = res27DeliverDaily_(cfg, [mine], Date.now());
  res27LogDaily_(gym, date, result, out.overdue, 'sent by hand to ' + to + ' only');
  out.send = 'one';
  out.sent = result.sent;
  out.failed = result.failed;
  out.unconfirmed = result.unconfirmed;
  out.failures = result.failures;
  out.unconfirmedTo = result.unconfirmedTo;
  return out;
}

/** Every gym time zone, once each, in gym order (America/Denver, America/Chicago). */
function res27DailyZones_() {
  var zones = [];
  res27Gyms_().list.forEach(function (g) {
    if (zones.indexOf(g.tz) < 0) zones.push(g.tz);
  });
  return zones;
}

/**
 * adminEmailTriggers { on }: true puts in the one trigger that runs res27DailyEmails every hour,
 * after taking out any old ones (an earlier 1.8.0 build made one daily trigger per time zone);
 * false takes it out; leave it off to just list. Each run decides by each gym's own clock and
 * email_hour, so changing email_hour needs nothing here. Apps Script can't say how often a trigger
 * runs, so that's kept with its ID in Script Properties (RES27_DAILY_TRIGGERS).
 * { on, triggers: [{ id, every }], hour (email_hour), zones (the gyms' time zones), note? }.
 */
function res27AdminEmailTriggers_(d) {
  var cfg = res27Settings_();
  var props = PropertiesService.getScriptProperties();
  var mine = function (t) {
    return t.getHandlerFunction() === 'res27DailyEmails';
  };
  var record = res27ParseJson_(props.getProperty('RES27_DAILY_TRIGGERS'), {});
  var hour = res27EmailHour_(cfg);
  var zones = res27DailyZones_();
  if (d.on === true || d.on === false) {
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      ScriptApp.getProjectTriggers().filter(mine).forEach(function (t) {
        ScriptApp.deleteTrigger(t);
      });
      record = {};
      if (d.on === true) {
        var t = ScriptApp.newTrigger('res27DailyEmails').timeBased().everyHours(1).create();
        record[t.getUniqueId()] = { every: 'hour' };
      }
      props.setProperty('RES27_DAILY_TRIGGERS', JSON.stringify(record));
    } finally {
      lock.releaseLock();
    }
    try {
      res27Log_('(admin)', 'Daily email triggers ' + (d.on ? 'on' : 'off'), d.on ? 'every hour: each gym’s goes out after ' + hour + ':00 in its own time zone (' + zones.join(', ') + ')' : '');
    } catch (e) {}
  }
  var triggers = ScriptApp.getProjectTriggers().filter(mine).map(function (t) {
    var r = record[t.getUniqueId()] || {};
    return { id: t.getUniqueId(), every: r.every || (r.timeZone ? 'day, ' + r.timeZone : '') };
  });
  var out = { ok: true, on: triggers.length > 0, triggers: triggers, hour: hour, zones: zones };
  // What would still stop the emails, so turning the triggers on says what's left to do.
  var blocked = res27Truthy_(cfg.daily_email) ? res27ProviderProblem_(cfg) : 'daily_email is FALSE in Settings';
  if (triggers.length && blocked) out.note = 'The triggers are on, but nothing goes out until this is fixed: ' + blocked + '.';
  return out;
}

/**
 * The beta's dates as the backend locks them: its last week can still be filled in through
 * lastOpen (the day after that week), so the after-beta cleanup waits for lockedFrom.
 */
function res27BetaDates_(cfg) {
  var beta = res27Beta_(cfg);
  if (!beta) return null;
  var lastOpen = res27AddDays_(beta.start, 7 * Math.ceil(beta.length / 7));
  return { start: beta.start, end: res27AddDays_(beta.start, beta.length - 1), days: beta.length, lastOpen: lastOpen, lockedFrom: res27AddDays_(lastOpen, 1) };
}

/** A name as two rows are compared: lower case, no accents, apostrophes or periods, single spaces. */
function res27NameKey_(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[\s,-]+/g, ' ').trim().toLowerCase();
}

/**
 * One person on the summary's chargeList (12/27/2026), with what to look at before charging them.
 * people: everyone real (not Test, not Removed). sameName: somebody else at their gym has the same first
 * and last name (a second sign-up?). discountNoPartner: they're at the spouse or family price, and
 * nobody else at their gym has the name on their Spouse cell and that gym's full price. A first name
 * alone counts as the spouse's when the last names match.
 */
function res27ChargeLine_(p, people) {
  var g = res27Gym_(p.gym);
  var mine = res27NameKey_(p.first + ' ' + p.last);
  var others = people.filter(function (o) {
    return o.id !== p.id && o.gym === p.gym;
  });
  var spouse = res27NameKey_(p.spouse);
  if (spouse && spouse.indexOf(' ') < 0) spouse += ' ' + res27NameKey_(p.last);
  var full = res27PriceFor_(g, p.type, false);
  var discounted = p.price < full && p.price === res27PriceFor_(g, p.type, true);
  return {
    name: p.first + ' ' + p.last,
    email: p.email,
    gym: g.short,
    price: p.price,
    billing: p.payment || '?',
    spouse: res27SpouseFor_(p, g),
    signedUp: p.signedUp ? Utilities.formatDate(new Date(p.signedUp), RES27_TZ, 'yyyy-MM-dd') : '',
    sameName: others.some(function (o) {
      return res27NameKey_(o.first + ' ' + o.last) === mine;
    }),
    discountNoPartner: discounted && !others.some(function (o) {
      return !!spouse && res27NameKey_(o.first + ' ' + o.last) === spouse && o.price > 0 && o.price === res27PriceFor_(g, o.type, false);
    }),
  };
}

function res27AdminSummary_(d) {
  var cfg = res27Settings_();
  var everyone = res27AllPeople_();
  var people = everyone.filter(function (p) {
    return p && p.id && !/removed/i.test(p.status) && p.type !== 'Test';
  });
  var requests = res27CountedRequests_(everyone);
  // (1.9.0) Members to charge on the card on file, per gym system (Zen Planner at Iron View): a
  // Price, Paid still owed, at a gym that charges members (a member typed over to a gym that
  // doesn't is on priceCheck instead). Kevin marks Paid TRUE once it's charged, or comp to waive it.
  // (1.10.0) Never at a gym with a Pay Link (members there pay in its PushPress: payLinkUnpaid), and
  // never anyone whose Payment is PushPress (moved away before being marked paid: priceCheck).
  var toCharge = people.filter(function (p) {
    var g = res27Gym_(p.gym);
    return p.type === 'Member' && p.price && res27PaidState_(p.paid, p.price) === 'owed' && g.memberPrice > 0 && !g.payLink && !res27IsPushPress_(p.payment);
  });
  var count = function (list, fn) {
    var out = {};
    list.forEach(function (p) {
      [].concat(fn(p)).forEach(function (k) {
        if (k) out[k] = (out[k] || 0) + 1;
      });
    });
    return out;
  };
  return {
    ok: true,
    total: people.length,
    // Test accounts (beta testers included) aren't in any count below. Counted straight from the
    // Participants rows, so a row whose App Data doesn't load is still counted.
    testAccounts: res27AllRows_('participants').filter(function (r) {
      return String(r['ID']).trim() && String(r['Type']).trim() === 'Test';
    }).length,
    byType: count(people, function (p) {
      return p.type;
    }),
    // Remote spots still owed (Paid blank, FALSE or no: res27PaidState_; comp or a date is settled).
    // n/a with no Price too (a Type typed over a member's row): a remote spot always costs something.
    // (1.10.0) Not at a gym with a Pay Link: those pay in its PushPress (payLinkUnpaid). Nor anyone
    // whose Payment is PushPress (moved away from such a gym, maybe paid there): priceCheck has them.
    remoteUnpaid: people.filter(function (p) {
      var state = res27PaidState_(p.paid, p.price);
      return p.type === 'Remote' && (state === 'owed' || state === 'none') && !res27Gym_(p.gym).payLink && !res27IsPushPress_(p.payment);
    }).map(function (p) {
      var g = res27Gym_(p.gym);
      var spouse = res27SpouseFor_(p, g);
      return p.first + ' ' + p.last + ' (' + res27Money_(p.price || g.remotePrice) + (p.payment ? ' ' + p.payment : ', no way to pay picked yet') + (spouse ? ', spouse discount: ' + spouse : '') + ')';
    }),
    membersToCharge: toCharge.map(function (p) {
      var g = res27Gym_(p.gym);
      var spouse = res27SpouseFor_(p, g);
      return p.first + ' ' + p.last + ' · ' + g.short + ' · ' + res27Money_(p.price) + ' in ' + (p.payment || '?') + (spouse ? ' (spouse discount: ' + spouse + ')' : '');
    }),
    // (12/27/2026) The same people in the same order, with their email, when they signed up and two
    // things to check before charging (res27ChargeLine_).
    chargeList: toCharge.map(function (p) {
      return res27ChargeLine_(p, people);
    }),
    // (1.9.0 review) Rows whose Price or Payment don't match what their gym and type give today, and
    // that aren't marked paid or settled: a Gym or Type typed by hand (only the app, set-gym and
    // set-type re-price), sign-ups from before a gym's Member Price, or a price changed since. Check
    // these before charging anyone: `set-gym <email> <their gym>` puts a row on its gym's terms, or
    // charge it and mark TRUE, or type comp.
    // (1.10.0) Also anyone moved away from a PushPress gym before they were marked paid (their note
    // says so): they may have paid there already. Mark Paid, or delete the note, once it's sorted.
    priceCheck: people.filter(function (p) {
      return Object.keys(res27RepriceCells_(p, res27Gym_(p.gym))).length > 0 || res27MovedNotes_(p).length > 0;
    }).map(function (p) {
      var g = res27Gym_(p.gym);
      var want = res27PriceFor_(g, p.type, !!p.spouse);
      var has = res27Price_(p.price);
      var how = g.payLink ? RES27_PAYMENTS.pushpress : p.type === 'Member' ? res27MemberBilling_(g) : '';
      return p.first + ' ' + p.last + ' <' + p.email + '> · ' + g.short + ' ' + p.type + ': the row says ' +
        (has ? res27Money_(has) + (p.payment ? ' (' + p.payment + ')' : '') : 'nothing owed') + '; ' + g.short + ' gives ' +
        (want ? res27Money_(want) + (how ? ' (' + how + ')' : '') : 'nothing') + (want && p.spouse && g.spouseDiscount ? ' with the spouse discount' : '') +
        res27MovedNotes_(p).map(function (note) {
          return ' · ' + note;
        }).join('');
    }),
    // (1.10.0) Everyone at a gym with a Pay Link who still owes, member or remote, whatever their
    // Payment cell says: they pay in that gym's PushPress, and Kevin or the gym marks Paid once it
    // shows there. A Payment that isn't PushPress (a row from before the Pay Link) is flagged.
    payLinkUnpaid: people.filter(function (p) {
      var state = res27PaidState_(p.paid, p.price);
      return !!res27Gym_(p.gym).payLink && (p.type === 'Member' ? !!p.price && state === 'owed' : p.type === 'Remote' && (state === 'owed' || state === 'none'));
    }).map(function (p) {
      var g = res27Gym_(p.gym);
      return p.first + ' ' + p.last + ' <' + p.email + '> · ' + g.short + ' · ' + res27Money_(p.price || g.remotePrice) + ' · ' + (p.payment || 'no Payment') +
        (res27IsPushPress_(p.payment) ? '' : ' (not PushPress: check this row)');
    }),
    // (1.17.0) A gym doing T-Shirts only has its own shirt, so it's counted on its own: "Tulsa T-Shirt M".
    shirts: count(people, function (p) {
      var gym = res27Gym_(p.gym);
      return (gym.teeOnly && p.shirt === 'tee' ? gym.short + ' ' : '') + (RES27_SHIRTS[p.shirt] || '?') + ' ' + p.size;
    }),
    // (1.13.0) People at a T-Shirt Only gym who have a tank: they picked it before it was turned on,
    // or set-gym moved them there. And (1.17.0) anyone in a size their gym's shirt isn't made in: after
    // a move, or one that isn't offered any more (12/27/2026). Ask them for a size (they can change it on their Profile) before the shirts are ordered.
    shirtCheck: people.filter(function (p) {
      var gym = res27Gym_(p.gym);
      return p.shirt && ((gym.teeOnly && p.shirt !== 'tee') || res27SizesFor_(gym, p.shirt).indexOf(p.size) < 0);
    }).map(function (p) {
      return p.first + ' ' + p.last + ' <' + p.email + '> · ' + res27GymDef_(p.gym).short + ': ' + RES27_SHIRTS[p.shirt] + ' ' + p.size;
    }),
    // (12/27/2026) Remote people who haven't said how they want their shirt (the app asks them on Today),
    // names only; and each gym's remote answers. Never an address: those are on Participants.
    remoteShirtUnanswered: people.filter(function (p) {
      return p.type === 'Remote' && !p.delivery;
    }).map(function (p) {
      return p.first + ' ' + p.last;
    }),
    remoteShirts: res27Gyms_().list.reduce(function (o, g) {
      var here = people.filter(function (p) {
        return p.type === 'Remote' && p.delivery && p.gym === g.id;
      });
      if (here.length) {
        o[g.short] = Object.keys(RES27_DELIVERY).reduce(function (c, k) {
          c[RES27_DELIVERY[k]] = here.filter(function (p) {
            return p.delivery === k;
          }).length;
          return c;
        }, {});
      }
      return o;
    }, {}),
    goals: count(people, function (p) {
      return RES27_GOALS[p.setup.goal];
    }),
    plans: count(people, function (p) {
      return p.setup.track && p.setup.track.nutrition ? RES27_PLANS[p.setup.plan] : 'Not tracking nutrition';
    }),
    tracking: count(people, function (p) {
      return RES27_TRACK_KEYS.filter(function (k) {
        return p.setup.track && p.setup.track[k];
      });
    }),
    firstChoiceCoach: count(people, function (p) {
      return (p.setup.coaches || [])[0] || 'No preference';
    }),
    // Per gym (11/23/2026): real people (as in total), Test accounts, and the real people's Daily
    // Email: on, off, and on but with an address the daily email skips (badEmail; 11/24/2026
    // review: they were counted as on while every send left them out).
    gyms: res27Gyms_().list.map(function (g) {
      var here = everyone.filter(function (p) {
        return p && p.id && !/removed/i.test(p.status) && p.gym === g.id;
      });
      var real = here.filter(function (p) {
        return p.type !== 'Test';
      });
      var on = real.filter(function (p) {
        return p.dailyEmail && !!res27CleanEmail_(p.email);
      }).length;
      var bad = real.filter(function (p) {
        return p.dailyEmail && !res27CleanEmail_(p.email);
      }).length;
      // (1.10.0) payLink: 'set', 'invalid' (typed but not a clean PushPress link, so not used) or
      // ''; addOns: how many people there can see; requests: real ones made there. (1.20.0) payLinks:
      // null with no spouse or late pay cells; else the links that work, whether the late ones are in
      // use today, and what's wrong.
      return { id: g.id, short: g.short, name: g.name, people: real.length, test: here.length - real.length, dailyOn: on, dailyOff: real.length - on - bad, badEmail: bad,
        payLink: g.payLinkState, payLinks: res27PayLinksSummary_(g), oneTeam: g.oneTeam, teeOnly: g.teeOnly, addOns: res27GymAddOns_(g.id).length, requests: requests.filter(function (r) {
          return r.gym === g.id;
        }).length };
    }),
    // (1.10.0) Add-on requests, one line per gym and add-on: "OKC · Recovery pass: Sam Lee, Ann Ruiz"
    // (not Test, cancelled or Removed). addOnUnsent: the ones whose email didn't go (failed, held
    // by the hourly limit, or never tried): node dev/live.js addons-resend sends them.
    // addOnProblems: Add-ons rows the app can't use (row and column, never what's in them).
    addOnRequests: res27RequestLines_(requests),
    addOnUnsent: res27UnsentRequests_(everyone).map(function (r) {
      return r.name + ' <' + r.email + '> · ' + res27GymDef_(r.gym).short + ' · ' + r.addOn + ': ' + (r.emailed || 'not sent yet');
    }),
    addOnProblems: res27AddOnData_().problems,
    // (1.12.0) Real people whose welcome email didn't go (held by the hourly limit, failed, or never
    // tried): node dev/live.js welcome-resend sends them.
    welcomeUnsent: res27UnsentWelcomes_(everyone).map(function (p) {
      return p.first + ' ' + p.last + ' <' + p.email + '> · ' + res27GymDef_(p.gym).short + ': ' + res27WelcomeWord_(p);
    }),
    // (12/27/2026) Questions whose email to the coach or gym didn't go: who, their gym, when, and how it
    // starts (60 characters at most). node dev/live.js questions-resend sends them.
    questionsUnsent: res27UnsentQuestions_(everyone).map(function (x) {
      return x.p.first + ' ' + x.p.last + ' <' + x.p.email + '> · ' + res27GymDef_(x.gym).short + ' · ' + res27AskedText_(x.at) + ': ' + res27CleanText_(x.question, 60);
    }),
    // Gym cells that aren't a gym (a typo): counted as Iron View until fixed.
    unknownGym: everyone.filter(function (p) {
      return p && p.id && p.gymCell && !res27GymId_(p.gymCell);
    }).map(function (p) {
      return p.first + ' ' + p.last + ' <' + p.email + '> (Gym: ' + p.gymCell + ')';
    }),
    // Daily Email on, but an address the email service wouldn't take ("jess@gmail.com.", from
    // before the stricter check): the daily email skips them until Email is fixed on both
    // Participants and Accounts (Test accounts too, marked, since a beta emails them).
    badEmail: everyone.filter(function (p) {
      return p && p.id && !/removed/i.test(p.status) && p.dailyEmail && !res27CleanEmail_(p.email);
    }).map(function (p) {
      return p.first + ' ' + p.last + ' <' + p.email + '> (' + res27GymDef_(p.gym).short + (p.type === 'Test' ? ', Test' : '') + ')';
    }),
    // (12/27/2026) Whether sign-ups are open right now, and the last day they are (registration_close,
    // '' when there's none). problem: what's typed there isn't a date, or is last year's: nothing closes by itself.
    signUps: {
      openNow: res27SignUpsOpen_(cfg),
      closeDate: res27CloseDate_(cfg).day,
      problem: res27CloseDate_(cfg).problem,
    },
    // The stored values the beta commands check (dev/live.js beta / end-beta), and the server's date.
    settings: {
      beta_start: res27ParseDateKey_(cfg.beta_start) || '',
      beta_days: Math.max(1, Math.min(42, parseInt(cfg.beta_days, 10) || 7)),
      beta_everyone: res27Truthy_(cfg.beta_everyone),
      preview_today: res27ParseDateKey_(cfg.preview_today) || '',
      registration_open: res27Truthy_(cfg.registration_open),
      welcome_email: res27Truthy_(cfg.welcome_email),
    },
    // The daily email (never the key itself, only whether there is one): its settings, what would
    // stop it, its triggers, and the last day each gym's went out.
    email: {
      daily_email: res27Truthy_(cfg.daily_email),
      email_provider: res27Provider_(cfg) || 'off',
      email_from: String(cfg.email_from || ''),
      email_hour: res27EmailHour_(cfg),
      apiKey: !!res27EmailKey_(),
      // (1.12.0) This hour's sign-ups that had a welcome email coming, and how many the hour sends.
      welcome: { thisHour: res27Count_('res27:we:' + res27HourKey_()), limit: RES27_WELCOME_PER_HOUR },
      problem: res27Truthy_(cfg.daily_email) ? res27ProviderProblem_(cfg) : 'daily_email is FALSE in Settings',
      triggers: ScriptApp.getProjectTriggers().filter(function (t) {
        return t.getHandlerFunction() === 'res27DailyEmails';
      }).length,
      lastSent: RES27_GYMS.reduce(function (o, g) {
        o[g.id] = res27Prop_('RES27_DAILY_' + g.id) || '';
        return o;
      }, {}),
      // Gyms with people waiting on a day's list for a resend (the next run, or email-send <gym>
      // --date=<day> --yes), a list per day, oldest first: { okc: [{ date, count, unconfirmed }] }
      // (count: their send failed; unconfirmed: it got no answer, so they may have it).
      retry: RES27_GYMS.reduce(function (o, g) {
        var lists = res27Retries_(PropertiesService.getScriptProperties(), g.id).map(function (r) {
          return { date: r.date, count: r.ids.length, unconfirmed: res27UnconfirmedIds_(r).length };
        });
        if (lists.length) o[g.id] = lists;
        return o;
      }, {}),
    },
    beta: res27BetaDates_(cfg),
    today: res27TodayKey_(),
  };
}
