# Koda Resolutions 2027

The member app for the Koda gyms' six-week nutrition and lifestyle challenge (Jan 11 – Feb 21,
2027), run by Koda CrossFit Iron View for all six gyms (since 11/23/2026). People pick their gym, sign up as a **Current
Koda Member** or a **Remote Participant** ($99), answer a short intake, and get their own daily
checklist. Every day they open the app, watch a short video and tap Yes or No on each habit.
Answers save as they tap, and a 3 AM email each day gives them the day and a link to log yesterday.

- **Site:** https://koda-crossfit.github.io/resolutions/ (GitHub Pages from `main`; a push goes live in about a minute).
  One link per gym, like `/resolutions/okc/` (see [Six gyms](#six-gyms)).
- **Backend:** `apps-script/Resolutions27.js`, deployed inside the hyrox Apps Script project
  (`Desktop\Claude\hyrox-simulation-signup\apps-script`), routed from its `Code.js` by `type: "res27"`.
  The daily email (1.8.0) needs two Google permissions the project didn't have before (calling the
  email service, and the hourly timer): Kevin approves them once, in the order under
  [Deploying](#deploying) ("1.8.0 deploy order").
- **Data:** the Google Sheet **"Koda Resolutions 2027"** in Kevin's Google Drive
  (its id is in the script property `RES27_SHEET_ID`).

## The sheet

Columns are found by their header, so they can be moved. Don't rename headers.

| Tab | What it holds | Who edits it |
|---|---|---|
| Participants | One row per person: their **Phone** (1.18.0: see [Phone numbers](#phone-numbers)), their **Gym**, how a remote person gets their shirt (**Shirt Delivery**, **Shipping Address**: see [Remote people's shirts](#remote-peoples-shirts)), what they owe (**Payment**, **Paid**, **Price**, **Spouse**: see [Member price and spouse discount](#member-price-and-spouse-discount)), the **Add-ons** they asked for (1.10.0), intake answers in readable columns, points, days logged, whether the welcome email went out, **Daily Email** (On/Off: it's on only when blank, On, Yes, Y, TRUE or 1, so anything else typed there, like "Off (asked 1/20)", stops it) | Kevin edits **Paid**, **Coach**, **Team**, **Status**, **Type**, **Gym** (before Day 1; `live.js set-gym` after), **Daily Email**, **Notes**. Change Gym or Type with `set-gym` / `set-type`: they re-price what's owed, a hand edit doesn't (most show on the summary's `priceCheck`). **Add-ons** is the app's: it rewrites it from the Add-on Requests tab. Sort and filter it freely |
| Gyms | One row per gym: name, city, address, time zone, **contact email** (its owner's: see [Gym owners](#gym-owners)), coaches, their **assistant coaches** (1.16.0: see [Head coaches and their assistants](#head-coaches-and-their-assistants)) and coach emails, Venmo / Zelle / card link, remote price, **member price**, **member billing** system and **spouse discount** (1.9.0), **Pay Link**, **Pay Note** and **One Team** (1.10.0: see [Pay links](#pay-links-pushpress) and [One-team gyms](#one-team-gyms)), **Spouse Pay Link**, **Late Pay Link**, **Late Spouse Pay Link** and **Late Pay From** (1.20.0: see [Pay links](#pay-links-pushpress)), **T-Shirt Only** (1.13.0: see [T-Shirts only](#t-shirts-only)), **Spouse Card URL** (1.11.0: see [Card checkout](#card-checkout-iron-views-zen-planner-event)) | Kevin and each gym's owner (or `live.js gym-set`) |
| Add-ons | Each gym's optional extras (1.10.0): Gym (an id, or All), Key, the name, price, who it's for, a Link (a link add-on) or none (a request add-on, or with the Price "Included" one that's only shown: 1.11.0), button, summary, details, **Notify Email** (who gets the requests; the gym's owner gets a copy), Show. See [Add-ons](#add-ons) | Nobody by hand: `live.js addons-load` replaces the whole tab from `content/private/addons-2027.json`, so hand edits are lost at the next load |
| Add-on Requests | One row per request (1.10.0): when, who, their gym and type, the add-on and its price, where it was emailed (**Sent To**) and whether it went (**Emailed**) | The app. Kevin or the gym fills **Billed** (`Cancelled` cancels it: they can then ask again) and **Notes** |
| App Data (hidden tab) | Each person's checklist setup and check-in history, keyed by ID, stamped with that ID | Nobody. If it's ever sorted on one column only, the app refuses to read the mismatched rows (and logs it) rather than mixing people up: undo the sort |
| Check-ins | One row per person per day: done, the day's score out of 10, bonus, points, every answer in words | The app |
| Days | Day 1–42 from the 2027 video plan: title, video link, category, "About", action item, bonus task, presenter, plus filming notes and the 2026 video it can reuse (the last two columns aren't shown in the app) | Kevin and the coaches |
| Finishers | Nothing the app reads since 1.14.0: the finishers are in the app now (see [Finisher days, mobility days and their own habits](#finisher-days-mobility-days-and-their-own-habits)). What was typed there stays | Nobody |
| Settings | Dates, default price and contact email, the daily email switches | Kevin (payment details, coaches and coach emails moved to the Gyms tab on 11/23/2026) |
| Questions | Every "Ask a question" from the FAQs page: who, their coach, where it was emailed, the question | The app |
| Accounts | Sign-in data: salted password hashes, never passwords | Nobody |
| Log | Sign-ups, setup changes, errors | The app |

Changes to Settings and Days show in the app within about a minute.

### Common jobs

- **Add today's video:** paste the YouTube link into `Video URL` on that day's row. Unlisted is fine.
  Several versions (e.g. the hormone videos): one per line, like `Guys: https://youtu.be/…`.
  If a label contains the person's goal (e.g. `Fat Loss: …`), that version opens first for them.
  **One gym's own video:** a line labeled with the gym (`Tulsa: https://youtu.be/…`, or `OKC:`,
  `Native:`, `Norman:`, `Downtown:`, `Iron View:`, or the gym's Name on the Gyms tab) replaces that
  day's video for that gym only; everyone else keeps the shared one. A label that names a gym
  anywhere belongs to the gyms it names, and the rest of it is that version's label:
  `OKC Fat Loss:` is OKC's Fat Loss version, `Tulsa, Native:` and `OKC-Tulsa:` go to both. Any gym
  name in a label makes the line that gym's, so there's no "not" or "except" form (`Not OKC:` is
  OKC's), and a gym name inside an ordinary label counts too (`Downtown 5K:` is Downtown's).
- **A one-day bonus:** fill `Bonus Task` (and `Bonus Points`, default 1) on that day. It shows up on
  everyone's checklist that day only and adds its points on top of the day's score out of 10.
- **Mark a payment:** type `TRUE` in `Paid` (a remote spot when it comes in, a member once you've
  charged them in Zen Planner). Their app then says it's paid. To waive it, type `comp` (their app
  says "All set"). `node dev/live.js summary` lists who's left: `membersToCharge` and `chargeList` (with the amount and
  any spouse discount) and `remoteUnpaid`, and `priceCheck` lists rows to look at before charging
  (see "Member price and spouse discount"). At a gym with a `Pay Link` people pay in its PushPress:
  `payLinkUnpaid` lists who's left there (see [Pay links](#pay-links-pushpress)).
- **Teams and coaches:** fill `Team` and `Coach` on Participants. They show on the person's profile,
  and the person's questions from the FAQs page go to that coach (add the coach to `Coach Emails` on
  their gym's row of the Gyms tab). Teams belong to a gym: "Iron" at OKC and "Iron" at Tulsa are two teams.
  At a gym with `One Team` on, everyone with no Team typed is on the gym's team (see [One-team gyms](#one-team-gyms)).
- **Remove someone:** set `Status` to `Removed`. They're signed out and can't sign back in.
- **Close sign-ups:** set `registration_open` to FALSE in Settings. Signing in keeps working.
- **Close sign-ups by themselves** (1.19.0, 12/27/2026): type the last day in `registration_close` on the Settings
  tab, like `2027-01-17` (Kevin's date, a Sunday). People can sign up through the end of that day, Mountain
  time (the app's clock, for every gym: 1 AM Central). After that it's as if `registration_open` were
  FALSE: the front page says "Sign-ups are closed" with the gym's contact email, and a sign-up
  from a page left open is turned away with the same email. Nothing changes for people already signed
  up, and one whose signal dropped on the last step just before midnight still gets in. New
  walkthrough accounts (`+tour`) and beta sign-ups stop then too. Blank (as `setup` adds it): they never
  close by themselves. To open them again, clear it or type a later day. `node dev/live.js summary` shows
  `signUps`: `openNow`, `closeDate`, and a `problem` if what's typed isn't a date, or is more than 60 days
  before Day 1 (Sheets reads `1/17` typed in December as last January): then nothing closes.
  A change on the sheet takes up to a minute. **After the deploy:** `setup` adds the setting, then type
  the date.
- **Change the dates:** `start_date` and `length_days` in Settings. The app counts from them.
- **How remote people pay (per gym, Gyms tab):** the gym's `Venmo` (the app and welcome email build
  a "Pay $99 on Venmo" button with the amount and "Koda Resolutions 2027 - Name" filled in) and
  `Zelle` when they're filled in, and a credit card at every gym (Kevin, 11/23/2026: "put a
  placeholder for the card link, we'll add one later"). With the gym's checkout link in `Card URL`,
  card payers get a "Pay $99 by card" button once their account is made (Iron View's is its Zen
  Planner event: see [Card checkout](#card-checkout-iron-views-zen-planner-event)); until it's there
  they're told "We'll email you a secure link" (the app and the welcome email say so, and Payment
  says Credit Card), so email them one. Money never falls back to Iron View's details. `Remote Price`
  blank = Settings `remote_price`.
  At a gym with a `Pay Link` (1.10.0), its PushPress is the only way, for members and remote
  people alike: see [Pay links](#pay-links-pushpress).
- **Shirt orders:** put the order date in `shirt_changes_until`. After it, sizes are locked in the
  app and people are told to email you. Every size change is written to the Log tab. Before ordering,
  look at `shirtCheck` in the summary: anyone with a tank at a gym doing T-Shirts only (see
  [T-Shirts only](#t-shirts-only)), or in a size their gym's shirt isn't made in. `shirts` there has the
  counts by style and size, with a T-Shirts-only gym's own shirt on its own ("Tulsa T-Shirt M").
  `remoteShirtUnanswered` is the remote people who haven't said how they want theirs, and `remoteShirts`
  counts each gym's answers (see [Remote people's shirts](#remote-peoples-shirts)).
- **Emails that didn't go out** (the Gmail account sends about 100 a day, shared with the other
  Koda sign-up pages) show on the Log tab as "Email not sent", and the person's Welcome Email cell
  says NOT SENT. Welcome emails stop while fewer than 25 sends are left that day. (Since 12/10/2026
  they go out through Resend instead, 50,000 a month.) `node dev/live.js welcome-resend` sends the
  welcome emails that didn't go: see [Junk sign-ups](#junk-sign-ups).
- **Forgot password:** people reset it themselves with an emailed 6-digit code. If email fails
  they're told to email the contact address (past the hour's lookup limit below, a failed send is
  answered as sent instead; the code screen always ends "Still nothing? Email <the gym's contact>").
- **Checking who has an account is slowed down (1.8.1):** Sign in ("We couldn't find an account
  with that email") and the password reset used to tell anyone, with no limit, whether an email has
  an account, so a gym's member list could be run through them to see who joined. Answers that are
  the same for every email come first and use nothing: a blank or malformed entry, a password over
  128 characters (no account can have one), "Lots of password resets right now", and "We couldn't
  send the email right now" when no email provider is set up and Gmail is nearly out. Every answer
  after those, except a sign-in or a new password, uses one of **120 an hour** for the whole app,
  whether the email has an account or not. Past that, an email with no account gets the answer one
  with an account would ("That password doesn't match", "We sent a code" with nothing sent, "That
  code has expired"), and so does a reset whose code fails to send ("We sent a code"). Failed
  sign-ins and reset codes past those first checks all take at least 2 seconds, and a sign-in with
  no account does the same password hashing as one with an account, so how long an answer takes
  doesn't tell them apart either. The sign-up's "already signed up? Sign in instead" hint has its
  own 120 an hour; past it, the hint just doesn't show (the sign-up still turns a taken email away
  when it's sent). Together this slows a list down to about 240 addresses an hour; it doesn't stop
  one outright. And an account still shows itself to someone willing to lock it out with 8 wrong
  passwords, have its owner emailed a code, or sign up with its email while sign-ups are open (the
  sign-up says it's taken; an email with no account becomes a real sign-up, with a welcome email).
  The hourly limit never turns away a real sign-in or reset (past it, a reset whose email fails is
  answered as sent: see the next point).
- **"My code never came" / "it says my password is wrong":** the hour the 120 run out, the Log
  tab gets a "Lookup limit reached" row. Until that hour ends, someone who typed their email wrong
  hears "That password doesn't match", or is told a code was sent and gets none; a code that failed
  to send is also answered as sent then, with an "Email not sent" row naming the address. When no
  code can go out at all, the Log gets one "Email not sent" row from "(password reset)" an hour.
  Check their address against Participants. The numbers are `RES27_LOOKUPS_PER_HOUR`,
  `RES27_EMAIL_HINTS_PER_HOUR` and `RES27_EVEN_ANSWER_MS` at the top of `Resolutions27.js`; a
  "res27 even-out overran" warning in the Apps Script project's Executions means the last one needs
  raising.

### Phone numbers

Everyone signing up gives a phone number (1.18.0, Kevin 12/22/2026: "I'd like to have phone number in the
registration for anyone signing up going forward"). The box is on the About you step, above the email
(which stays right before the password: that's the box a phone saves as the username). It goes in the
Participants **Phone** column, right after Email, written one way however it was typed:
`(303) 555-0123`. One from outside the US and Canada starts with + and keeps its country code
(`+447911123456`).

- **It's only on the sheet.** It isn't in the app afterward (no box on the Profile), the emails, the Log
  or `live.js summary`. The app never reads it, so a number can be fixed or added there by hand.
- Everyone who signed up before it has a blank cell. Two people can have the same number.
- A page opened before the update has no box for one. It could still sign people up that day, with a
  blank cell; from 12/23/2026 (`RES27_PHONE_SINCE`) it asks them to reload.
- A + in front of a number from around our gyms with no 1 (`+303 555 0123`) is taken as the slip it is.
- The rule is `res27CleanPhone_` in `Resolutions27.js` and `cleanPhone` in `assets/app.js`: change both
  together, and `tests/phone.test.js` checks that they agree.

### Junk sign-ups

The sign-up emails whatever address is typed in it, with the name that was typed, so someone could
use it to send their own message in Koda's name. Two limits since 1.12.0 (Kevin, 12/10/2026):

- **No web links in names.** A first, last or spouse's name with a web address, an email address or a
  phone number (7 digits or more) in it is refused, in the app where it's typed and on the server:
  "Just a name here: no web links or phone numbers. After a period, add a space, like "St. John"."
  A web address is mostly a period right up against the next word, so no list of web endings has to
  be kept up. Initials and titles typed that way get their space instead ("St.John" is kept as
  "St. John", "J.R.Smith" as "J.R. Smith"); "J.-Paul" and "T.J" stay as typed. The rule is
  `res27CleanName_` and `res27NameHasLink_` in `Resolutions27.js`, and `assets/app.js` has the same
  patterns (`cleanName`, `nameHasLink`): change both together, and `tests/welcome.test.js` checks
  that they agree.
- **150 welcome emails an hour** for the whole app (`RES27_WELCOME_PER_HOUR`). Past it people are still
  signed up and can use the app; only their welcome email is held. `Welcome Email` says "HELD (hourly
  limit)", the app's welcome screen says "Bookmark this page" instead of "We sent a welcome email",
  and `notify_email` skips them too. The next hour starts over. The hour it happens the Log tab gets
  a "Welcome emails held" row, and Settings' `contact_email` an email, at most one every 6 hours
  (sending the held ones starts that over, so a hold after it is told again): "Resolutions: welcome
  emails are on hold". If that one can't go out, it's tried again 10 minutes later.

**When that email comes:** look at the newest rows on Participants.
- Real people (it was just announced): once that hour is over (the email says when),
  `node dev/live.js welcome-resend` lists everyone whose welcome email didn't go (held, NOT SENT, or
  a blank cell: cut off, so it may have gone), with a code; `--yes=<code>` sends exactly that list.
  It isn't held by the limit. Each row is read again right before its email goes, so the payment box
  is left out for anyone who has paid since, and Removed or "skip" typed while it runs counts. A
  long list may say how many are left: run it again. If it stops part way (Google drops the answer
  now and then), the send itself may still be going, so a second one is refused for 6 minutes: wait,
  then list them again.
- Junk: set `registration_open` to FALSE, and `Status` to Removed on the junk rows, before
  `welcome-resend` (it skips Removed and Test). Typing anything of your own in someone's `Welcome
  Email` cell ("skip") leaves them out too. A name with a web link in it that got on the sheet some
  other way (a row from before 1.12.0, or typed there) is never emailed. The Log says so: if they're
  real, fix the name and clear the cell, and the next `welcome-resend` has them again.

`node dev/live.js summary` shows `welcomeUnsent` (who's waiting) and, under `email.welcome`, how many
this hour has used.

### Double taps

A quick double tap on the sign-up's Continue used to go on two pages: the next step's button sits in
the same spot, so the second tap landed on it. At Iron View that went past the $49.50 spouse-or-family
choice, and on the page before Review it made the account without Review ever showing. Since
12/27/2026, for half a second after a step appears its Continue takes no tap, click or Enter
(`SETTLE_MS` in `assets/app.js`), and none while the sign-up is being sent. A held Enter counts once.
Nobody reads a page and answers it in half a second, so nobody should notice.

- **Every step**, since they share the one button, and whichever way the step came up (Continue, Back,
  Edit on Review, a link).
- **The same half second covers the other two-step places** that had the weakness: Forgot password's
  code page (Enter twice put "Enter the 6-digit code." on it before it was read), an add-on's "Send
  request" and "Cancel" (the question opens with the cursor on Send, so Enter twice sent the request
  unread), and the welcome's "Let's go", which comes up right where "Create my account" was (a tap
  still on its way to that one closed the welcome, with its payment step, unread).
- **Back isn't held:** going back a page too many loses nothing, and people tap Back several times on
  purpose.
- It's all in the page: nothing on the sheet or in the backend, and nothing to do after a deploy. While
  it waits, the button has the class `is-settling` (it takes no pointer events: `assets/app.css`), but
  the check that counts is the app's own, so a phone still holding an older stylesheet is covered too.
- In `tests/e2e.js` a click or tap on the button waits for it by itself. Before pressing Enter on a
  step, or tapping a spot on the screen, wait as a person would have: `await settled(page)`.

### Email typos

An address like name@gmail.con is a fine address as far as any check can tell, but nobody gets the
email. Since 12/27/2026 (Kevin) the sign-up's email box says "Did you mean **name@gmail.com**?" under
it when the domain looks like a slip in gmail, yahoo, hotmail, outlook, icloud, aol, comcast, msn, live,
me, att, sbcglobal or cox. One tap puts it in. It never stops anyone: Continue works either way.

- The matching is one function, `emailFix` in `assets/app.js` (`tests/email-fix.test.js` has the list of
  what it catches and what it leaves alone). It only knows endings that don't exist (.con, .cmo), .co,
  .cm and .om after the bigger names, and one slip in a bigger name (a letter left out, doubled or
  swapped, or the key beside it). Real domains that look close (ymail.com, mail.com, yahoo.co.uk) and
  gyms' and companies' own are left alone. When in doubt, it says nothing.
- It's all in the page. Addresses already on the sheet aren't checked.

### Lost signal on the last step

A phone that lost its signal just as "Create my account" was sent used to say the sign-up failed, and
then, on the next try, that the email was taken. Since 12/27/2026 (Kevin) both ends cover it:

- **The page tries again by itself,** up to three more times over about 10 seconds (requests that hang
  until they time out stop after about a minute). Still nothing: "We couldn't reach the server. Your
  sign-up may already be saved: tap Try again." Everything they typed stays, and the button says
  **Try again**. A try that gets through carries on as any sign-up does.
- **The server takes the same sign-up twice.** The same email and password, for an account made in the
  last 30 minutes (`RES27_REPEAT_MINUTES`), gets the answer the first one got: signed in, with the
  welcome. No row is added, nothing on the sheet changes, no email goes out again, and what was saved
  the first time stands. If they changed something between tries, the welcome says those changes weren't
  kept and to check their Profile (an add-on they unticked counts: its request went out the first time and
  still stands). Any other case, another name with the same email and password included, is still "That email already has an account. Sign in instead." It can't be used to guess
  a password: five wrong ones, or an account that's locked, end it for that account.
- Nothing to do on the sheet. The page from before this change is helped too: tapping Create my account
  again now signs them in.

### Six gyms

One site, one sheet, six gyms (Kevin, 11/23/2026). Share each gym's own link: it opens in that
gym's colors and picks the gym for the sign-up (the phone remembers it):

| Gym | Link | Colors | Time zone |
|---|---|---|---|
| Koda Iron View | https://koda-crossfit.github.io/resolutions/ironview/ (or the plain https://koda-crossfit.github.io/resolutions/) | navy + silver (the default) | Mountain |
| Koda OKC | https://koda-crossfit.github.io/resolutions/okc/ | black + purple | Central |
| Koda Native (Bethany) | https://koda-crossfit.github.io/resolutions/native/ | black + pink | Central |
| Koda Norman | https://koda-crossfit.github.io/resolutions/norman/ | black + crimson | Central |
| Koda Downtown (Austin) | https://koda-crossfit.github.io/resolutions/downtown/ | black + green | Central |
| Koda Tulsa | https://koda-crossfit.github.io/resolutions/tulsa/ | teal + grey | Central |

The plain link shows Iron View's colors and makes the person pick a gym (nothing is pre-picked).

**Links that survive Facebook** (12/27/2026). The gym used to travel only in the link's `?gym=okc`, which
a link wrapper or an in-app browser can drop or rewrite. (The page's own `og:url` tag also told Facebook that
every gym's link was really the plain one, so it's gone.) Now:

- **Share the path links in the table.** Each is a small page in a folder named for the gym
  (`okc/index.html`) that opens the app with that gym picked and passes on anything else in the link
  (`?beta=1`, `fbclid`, a `#/page`). The gym is in the path, so nothing added or dropped after it matters.
  Type the gym in small letters: GitHub's folder names are exact, so `/OKC/` isn't found.
- **The old `?gym=okc` links still work,** and more loosely: any letter case, a slash on the end, parameters
  before or after, `&` or `=` encoded, or the gym after the `#` (`#gym=okc`). The app tidies the address to
  `?gym=okc` as it opens (`readGymLink` in `assets/app.js`). Emails still use this form.
- A gym page's title, description and picture are `index.html`'s, so link previews look the same. Change
  them there and in all six (`tests/gym-links.test.js` fails until they match). A new gym needs its folder too.
- Facebook keeps a preview it made before. To refresh one, put the link in its Sharing Debugger
  (developers.facebook.com/tools/debug) and choose Scrape Again.

Signed in, the app always uses the person's own gym. Colors are in two places that must match:
`C.gyms` in `assets/content.js` and the `:root[data-gym]` rules in `assets/app.css` (the e2e checks
they match and that every text color is readable). The gym list itself is also `RES27_GYMS` in the
backend (a unit test checks the two lists match).

What changes by gym: colors and name, the Gyms tab row (payment, coaches, contact email used as
Reply-To, one team), its add-ons, videos labeled with the gym, the team standings, and the time
zone of the 3 AM email.
A gym's `Time Zone` must be one of America/New_York, America/Chicago, America/Denver,
America/Phoenix, America/Los_Angeles, America/Anchorage or Pacific/Honolulu (any case); anything
else counts as the gym's own zone from the code.
A person's gym can be changed in the app until Day 1: it locks as soon as Day 1 has started at their
own gym (12:30 AM on Jan 11 in Oklahoma, Day 1 there, is still Jan 10 in Denver), on their phone (a
phone east of the gym reaches Day 1 first, and can log it), or at the gym they'd move to (they
couldn't move back). After that only with `live.js set-gym` (moving someone
mid-challenge lets people work out their total, same as moving teams). Either way a gym change
clears their **Team** and **Coach** (they were for the old gym: teams belong to a gym), and the Log
line ("Changed gym · Tulsa → OKC · Team Thunder and Coach Sam cleared") and `set-gym` say so, so
set the new ones.

### Gym owners

Since 1.11.0 (Kevin, 12/9/2026: "any add ons or automations go to the gym owner of each gym"). A
gym's `Contact Email` on the Gyms tab is its owner's address. One cell covers all of it:

- **Add-on requests:** the gym's own (a sauna pass) come to the owner to handle. The ones somebody
  else runs (an add-on with its own Notify Email) still go to that person, and the owner gets a copy
  that says so: "Just so you know: this also went to the person who runs it".
- **Ask a question:** at a gym with no coaches listed, or from someone with no coach yet (or a coach
  with no address in `Coach Emails`).
- **Replies** to the app's emails: the welcome email, the 3 AM daily email, add-on test emails.
- **In the app:** the "Questions?" and "Email us" lines, "To cancel, email …" on an add-on request, and
  the sign-in and password screens. So it's public on the sign-up page (Kevin's call, 12/9/2026: "Show
  the owner's email").

New sign-ups aren't emailed to the owners (Kevin, 12/9/2026: "No, just add-ons and questions"):
`notify_email` in Settings is blank. Link add-ons are booked on their own site, so nobody is emailed.

```
node dev/live.js gym-set okc "Contact Email" owner@example.com
```

`gym-set` refuses an address no email can go to. Blank on the sheet, or typed wrong there, the gym's
own requests, questions and replies go to Settings' `contact_email` (Iron View's) instead, and nobody
gets the copies. The app and "questions to" in `node dev/live.js gyms` show the address the mail really
goes to, so look there after a hand edit. The addresses live on the sheet only: keep them out of this
repo, which is public.

### Member price and spouse discount

Since 1.9.0 (12/5/2026). Kevin chose **"Zen Planner, like 2026"** for how members pay the $99:
nothing is paid in the app. Three columns on a gym's row of the Gyms tab turn it on:

| Gyms column | What it does | Iron View |
|---|---|---|
| `Member Price` | What a member pays. Blank = members pay nothing through the app (the other five gyms until they fill it) | 99 |
| `Member Billing` | Where the gym charges it: the app says "we'll charge it to the card on file in your *Zen Planner* account". Ignored at a gym with a `Pay Link` (members pay in its PushPress) | Zen Planner |
| `Spouse Discount` | Percent off for a participant's spouse or family, member or remote (`50%`, `50` or 0.5 all mean half). Blank = no spouse option | 50% |

Type them on the sheet, or from the project folder (one cell each, logged on the Log tab):

```
node dev/live.js gym-set ironview "Member Billing" "Zen Planner"
node dev/live.js gym-set ironview "Member Price" 99
node dev/live.js gym-set ironview "Spouse Discount" 50%
node dev/live.js gyms        # each gym's prices, as the app sees them
```

Member Billing (or a Pay Link) goes in first: since 1.10.0 gym-set refuses a Member Price at a gym
with neither, so members are never promised a charge on a card on file by accident, and clearing
the one a Member Price relies on comes back with a warning.

What people see at such a gym: the member tile on the gym's own link shows the price; the member
sign-up gets a price step ("$99 for all 6 weeks … We'll charge $99 to the card on file in your Zen
Planner account. Nothing to pay here"); Review, the welcome screen, the welcome email and the
Profile's Payment card ("Not charged yet" → "Paid") all say the same. The discount ("Regular
price · $99" or "Spouse or family discount · $49.50") is on the member and the remote price step. It's
for a spouse or anyone in the family (Kevin, 12/9/2026, as Iron View's Zen Planner event says; the
columns keep their Spouse names): the first to sign up pays the full price, and everyone else gets the
discount by naming that person. A remote spouse's Venmo button and emails ask for $49.50.

What lands on Participants: `Payment` = the gym's Member Billing (Zen Planner) for a member, or
Venmo / Zelle / Credit Card for a remote spot; `Price` = what they owe ($99 or $49.50); `Spouse` =
the name they gave (who's paying $99); `Paid` blank until you mark it. **To charge members:** `node dev/live.js
summary` → `membersToCharge` lists everyone still owing at a gym that charges members (name · gym ·
amount · spouse), and `chargeList` has the same people with what you need to charge them (below).
Charge each one's card on file in Zen Planner, then type `TRUE` in Paid.

**`chargeList`** (12/27/2026): for each person on `membersToCharge`, in the same order, their name,
`email`, gym, `price`, `billing` (Zen Planner), `spouse`, the date they signed up (`signedUp`), and two
warnings to clear up before charging:
- `sameName: true`: somebody else at that gym (not Test, not Removed) has the same first and last name.
  Usually one person who signed up twice: set `Status` to Removed on the extra row.
- `discountNoPartner: true`: they're at the spouse or family price, but nobody at their gym has the
  name on their `Spouse` cell and the full price. The partner hasn't signed up, took the discount too,
  is at another gym, or is on the sheet under another spelling ("Kate" for "Katherine"). Look before
  charging. Capitals, accents, periods and apostrophes don't matter, and a first name alone is enough when the
  last names match.

How `Paid` is read, everywhere (the app, the summary, every re-price):

| Paid | Means | Listed to charge | A move or set-type re-prices it | Their app |
|---|---|---|---|---|
| blank, `FALSE` (or an unticked checkbox), `no` | still owed | yes | yes | "Not charged yet" / "Pending" |
| `TRUE`, `yes`, `paid` | paid | no | no | "Paid" / "Received" |
| `n/a` with no Price | nothing owed (the app writes this on members' rows) | no (a **Remote** row with it: yes, in `remoteUnpaid`, since a remote spot always costs something) | yes | members: no Payment card; Remote: "Pending" |
| anything else: `comp`, a date, a note, or `n/a` next to a Price | settled, your call | no | no | "All set" |

**`priceCheck`** (in the summary) lists rows whose Price or Payment don't match what their gym and
type give today and that aren't paid or settled: a `Gym` or `Type` typed by hand on the sheet (only
the app, `set-gym` and `set-type` re-price), sign-ups from before a gym's Member Price, or a price
changed since. Look at these before charging: `node dev/live.js set-gym <email> <their gym>` puts a
row on its gym's terms (it works on the gym they're already at; the Log says "Re-priced", and Team,
Coach and the coach ranking stay), or charge it and type `TRUE`, or type `comp`. A member typed over
to a gym that doesn't charge members is only on `priceCheck`, never on `membersToCharge`, and their
app shows no charge. At any gym, change a `Type` or `Gym` with `set-type` / `set-gym` rather than
by hand, so Price, Payment and Paid follow (a Type already typed by hand: `set-type` it back to the old
type, then to the new one).

The page sends the price it showed, and the server works it out again: if a gym's price changed
while someone had the page open, they're shown the new one before signing up. A member sign-up
from a page loaded before 1.9.0 (it never showed the price) is asked to reload. A member sign-up
that owes nothing (a gym that takes nothing from members) ignores a spouse choice left over in the
page. A gym change before Day 1, `set-gym` or `set-type` moves what they owe to the gym's and
type's prices (the Profile's gym picker says what that will be, and the Log line ends "now owes $99
(Zen Planner)" or "now owes nothing"), unless Paid is paid or settled: then the row stays as you left
it. A spouse's name stays on the row through a move to a gym without a discount (where it isn't
called a discount), so a move back gets the discount again. A remote spouse paying by card gets the
gym's `Spouse Card URL`, never its `Card URL` (a checkout charges its own prices); with none, the app
and the welcome email say we'll email them a secure link for $49.50.
Members who signed up before 1.9.0 (3 at Iron View on 12/5/2026, Kevin included) have no Price
(Paid `n/a`), so they show on `priceCheck`, not `membersToCharge`: `set-gym <email> ironview` puts
one on the $99, or type `comp` (or charge them and type `TRUE`).

### Card checkout (Iron View's Zen Planner event)

Kevin, 12/9/2026: Iron View's non-members (the app's Remote participants) who pick Credit card pay
on the gym's own Zen Planner event, "2027 Koda Resolutions". Two columns on a gym's row:

| Gyms column | Who it's for |
|---|---|
| `Card URL` | Remote people who owe the gym's full Remote Price ($99) |
| `Spouse Card URL` (1.11.0) | Remote people on the spouse or family discount ($49.50). Blank: they're told we'll email them a secure link |
| `Pay Note` | Up to 100 characters in small print under the card button, in the app and the welcome email (with a Pay Link it's [PushPress's](#pay-links-pushpress) instead) |

Iron View has the same link in both, because the event has both prices on it ("1st Sign Up" $99,
"2nd Sign Up (Spouse or Family Additional Sign Up)" $49.50). The same link in both cells is what
tells the app the page has a choice on it, so it says which one to take: "Pay $49.50 by card (choose
the $49.50 price at checkout)". Someone who owes neither amount (a Price typed by hand) is told we'll
email them a link. Members aren't sent there: theirs goes on the card on file (`membersToCharge`).

```
node dev/live.js gym-set ironview "Card URL" https://kodaironview.sites.zenplanner.com/event.cfm?eventId=...
node dev/live.js gym-set ironview "Spouse Card URL" <the same link>
node dev/live.js gym-set ironview "Pay Note" "On that page, scroll down to Sign Up Now and enter your own name and email."
node dev/live.js gyms        # "card (kodaironview.sites.zenplanner.com; spouses: same page; with the note "...")"
```

Changing one while the other still has the old link comes back with a warning.

- **The button comes after the account:** the payment step says they'll get it as soon as they create
  their account, then it's on the welcome screen, in the welcome email, on Today (before Day 1) and on
  Profile until Paid is marked. The event page says "Sign Up Now" itself, so someone sent there halfway
  through could pay, stop, and have no account.
- **The note is there because of how the page looks on a phone:** its first button is "Already a
  Member? Log In To Register", which a non-member can't use (the app's login isn't a Zen Planner
  one); the form they need, "Sign Up Now", is further down.
- **The app can't see Zen Planner:** so it says "Already paid? You're all set" next to the button
  until Paid is marked. Check the event's sign-ups, then type `TRUE` in Paid.
  `remoteUnpaid` in the summary lists who's left.
- **Venmo and Zelle say it too** (Kevin, 12/27/2026): the sign-up shows them on page 2, before there's an
  account, so someone may have paid by the time the app asks for the $99. The welcome screen, Today, the
  Profile and the welcome email say "Already paid? You're all set: we'll mark it in the app." to every
  unpaid remote person at a gym with a Venmo, Zelle or Card URL, however they said they'd pay. So match
  what came in against `remoteUnpaid` and type `TRUE` in Paid, as before. A gym with none of the three
  has no such line, and one with a Pay Link keeps [PushPress's own](#pay-links-pushpress).
- **It closes with the event:** every past one now says "Registration is closed for this event" (the
  2025 and 2026 ones were dated Day 3 and Day 5). The 2027 event is dated January 11 at 12:05 AM, so
  expect it to stop taking people as Day 1 starts, while the app keeps taking sign-ups. Kevin moves
  its date in Zen Planner to the day after the last day he'll take people; then check that the same
  link still shows "Sign Up Now".
- **When it has closed for good,** clear both cells (`--clear`). Card payers are then told we'll email
  them a link, and the closed event was the only link, so send them the Venmo or Zelle details.
- **The app says the event's prices,** so if Remote Price or Spouse Discount changes, change the
  event's too.

### Pay links (PushPress)

Since 1.10.0 (Kevin, 12/8/2026: each gym's own PushPress link is how people there pay the $99).
Two columns on a gym's row of the Gyms tab, and since 1.20.0 four more, all blank unless a gym needs them:

| Gyms column | What it does |
|---|---|
| `Pay Link` | The gym's PushPress checkout link for the challenge (a plan or an event). Only a clean `https://` link on a `pushpress.com` address counts. Anything else typed there is ignored (the gym pays the old ways) and flagged: `live.js gyms` says so, and the summary's `gyms` entry has `payLink: "invalid"` |
| `Pay Note` | Up to 100 characters in small print under every PushPress button (Downtown: "PushPress adds 8.25% sales tax ($107.17 total)."). With a note the buttons say "Pay in PushPress" instead of "Pay $99 in PushPress" |
| `Spouse Pay Link` (1.20.0) | The gym's PushPress page for the spouse or family price ($49.50). Used only at a gym with a `Spouse Discount`. Checked the way Pay Link is, as the next two are |
| `Late Pay Link` (1.20.0) | The full-price page for late sign-ups, when the gym makes a new one. It takes over from Pay Link on the Late Pay From day |
| `Late Spouse Pay Link` (1.20.0) | The spouse page from that day on. Blank: the gym sends spouses a link from then on. If the gym's one spouse page keeps working, put its link here as well |
| `Late Pay From` (1.20.0) | The first day of the late links, like `2027-01-11` |

Set the first two before the gym's Member Price:

```
node dev/live.js gym-set downtown "Pay Link" https://<the gym>.pushpress.com/landing/...
node dev/live.js gym-set downtown "Pay Note" "PushPress adds 8.25% sales tax ($107.17 total)."
node dev/live.js gym-set downtown "Member Price" 99
node dev/live.js gyms        # "pays by PushPress (<the gym>.pushpress.com)", "$99 members (paid in PushPress)"
```

A link copied out of Gmail or a Google Doc is a Google redirect (`https://www.google.com/url?q=…`):
gym-set stores the link inside it and says so (an old search result's `url=` too, and a link
wrapped two or three times), and refuses anything that isn't a clean link: https only, no spaces
or quote marks, apostrophes included, since the app drops those (`Card URL` and `Spouse Card URL` go
through the same check). The three link columns from 1.20.0 go through Pay Link's check.

**Who gets which link** (1.20.0, Kevin 1/2/2027: Norman's owner made a PushPress page for the spouse
price and a late sign-up page that opens January 11). A PushPress page charges one fixed amount, so the
link goes by what they owe:

| They owe | Before Late Pay From | From Late Pay From on |
|---|---|---|
| The gym's full price for their type (Member Price or Remote Price) | `Pay Link` | `Late Pay Link` |
| The spouse price | `Spouse Pay Link` | `Late Spouse Pay Link` |
| Any other amount (a Price typed by hand) | no link | no link |

- **No link, or a blank cell:** there's no button, and they're told "Norman will send you a PushPress
  link for $49.50." A spouse never gets a full-price link, or the early spouse link once the late links
  are on.
- **The switch** happens by itself at the start of the Late Pay From day, in the gym's own time zone
  (midnight Central at Norman). `preview_today`, a beta and a walkthrough account don't move it. It needs
  a Pay Link, a Late Pay Link and a Late Pay From; without all three, nothing changes that day.
- **Pay Link stays filled** after the switch: it's what makes the gym a PushPress gym.
- **The app** only ever gets today's links. Someone who opened the page before that day and signs up or
  signs in after it gets the late link.
- **The welcome email** keeps the link it was sent with. So before the switch, when that person's link
  will be a different one (or none) after it, one line goes under the button: "This button works through
  Sunday, January 10. After that, pay from your Profile in the app." With no late link for what they owe
  (a spouse at Norman) it ends "After that, Norman will send you a PushPress link." It isn't there at a gym
  with no late links, for someone whose link stays the same, or from the Late Pay From day on. From Day 1
  the pay button is on the Profile only: Today's pay card is there before Day 1.
- **One link per price, not per type.** A gym using these links needs the same Member Price and Remote
  Price; otherwise its members and remote people are sent to the same page for different amounts.
- **On the Late Pay From day,** run `node dev/live.js summary`. At a gym with no Late Spouse Pay Link,
  everyone on `payLinkUnpaid` at the spouse price needs a link from the gym, and so does each spouse who
  signs up after that. Unpaid people who signed up before 1.20.0 have a welcome email with the first link
  and no end date: point them to Payment on their Profile.

```
node dev/live.js gym-set norman "Spouse Pay Link" "https://yourgym.pushpress.com/landing/events/<spouse page>"
node dev/live.js gym-set norman "Late Pay Link" "https://yourgym.pushpress.com/landing/events/<late page>"
node dev/live.js gym-set norman "Late Pay From" 2027-01-11
node dev/live.js gyms        # who gets which link, and which ones are in use today
```

`gym-set` stores the cell and then warns about anything that doesn't work together yet, so the Late Pay
Link command says it's never used until Late Pay From is in. The same sentences are in `gyms` (lines
starting `!`) and in the summary (`payLinks.issues` on the gym's entry): a link that isn't a clean PushPress
one, a date that isn't a date or is in the wrong year (one long before the challenge is never used, as
with `registration_close`), half a late setup, a spouse link at a gym with no Spouse Discount, a
spouse link that's the same as a full-price one, or any of the four at a gym with no Pay Link. `gyms`
prints these under a gym with any of the four filled:

```
PushPress before 2027-01-11 (the gym’s own date), IN USE TODAY: full price → https://… · spouse price → https://…
PushPress from 2027-01-11 (the gym’s own date): full price → https://… · spouse price → NO LINK (Norman sends them one)
```

With no late links it's one line, `PushPress: full price → … · spouse price → …`. The spouse price shows
only at a gym with a Spouse Discount. Open each link it prints once to check the price on the page: the app
can't see what a PushPress page charges.

At a gym with a Pay Link, PushPress is the only way to pay, for members (the gym's Member Price)
and remote people (its Remote Price) alike: no Venmo, Zelle or card there. Participants gets
`Payment` = `PushPress`, `Price` = what they owe, `Paid` blank. The app takes no money: the welcome
screen, the welcome email, Today (before Day 1) and Profile have a "Pay $99 in PushPress" button
that opens the gym's PushPress, and "Already paid in PushPress? You're all set." The button only
shows when the gym has a link for what they owe (the table above); otherwise they're
told "Downtown will send you a PushPress link for $49.50". A sign-up from a page loaded before
1.10.0 (it offered Venmo, Zelle or a card there) is asked to reload; a page from 1.10.0 on reloads
the gym itself when its Pay Link came or went while it was open, and shows the price step again.
On Today, "I've paid" puts the reminder away on that phone (the app can't see PushPress); the
Profile keeps the button, with a plain "PushPress" badge, until Paid is marked.

**Who still owes there:** `node dev/live.js summary` → `payLinkUnpaid`: everyone at a gym with a
Pay Link who owes and isn't marked paid ("Name <email> · Downtown · $99 · PushPress"; a Payment
that isn't PushPress is flagged "check this row"). Check them against the gym's PushPress, then type
`TRUE` in Paid. They're never on `membersToCharge` (Zen Planner) or `remoteUnpaid`.

**Moves (so nobody pays twice):** someone paying by PushPress who isn't marked paid may already have
paid at their old gym, so a move away (the gym picker before Day 1, or `set-gym`) doesn't re-price
them. Their Notes get "Moved from Downtown (paid by PushPress?): check before charging", `set-gym`
says so, and `priceCheck` lists them until Paid is marked (they're never on `membersToCharge` or
`remoteUnpaid` while their Payment says PushPress). Check the old gym's PushPress: paid there, type
`TRUE`; not paid, `set-gym <email> <their gym>` puts them on the new gym's price (then take the note
off Notes once it's charged, or type `TRUE`). A move onto a gym with a Pay Link re-prices as usual.
Moving again before that is held the same way; the note keeps naming the gym they may have paid
(leaving a gym without a Pay Link adds nothing, leaving another PushPress gym adds that one).

### One-team gyms

Kevin, 12/8/2026: Downtown, OKC, Norman and Native are one team each, with no coach to request.
`One Team` = TRUE on a gym's row (`node dev/live.js gym-set okc "One Team" TRUE`; FALSE or blank
turns it off) puts everyone at that gym whose `Team` cell is blank on the gym's own team, named
after the gym ("Team OKC"): on their Profile, on the leaderboard (grouping and their own team), and
in the Team copied onto Check-ins and Questions. The Team cell is never written, and a Team typed
there still wins. Those gyms have no Coaches, so sign-up skips the coach ranking. `live.js gyms`
ends their line with "one team". In the app, their leaderboard has no team standings ("Everyone at
Koda Downtown is one team", with a button to All gyms), nobody there sees "Coach: Assigned soon",
and their questions go to the gym's owner (see [Gym owners](#gym-owners)).

### Gyms with no coaches listed

A gym with nothing in `Coaches` on the Gyms tab matches nobody with a coach, so since 12/27/2026 (Kevin)
nothing there promises one. Type the coaches in, and the promises come back by themselves.

- **Before signing up:** "What you get" says "Support and guidance from your gym's coaches." instead of
  "Get matched up with a coach…", and a remote spot comes with "support from Koda OKC's coaches" instead
  of "a Koda coach". The plain link with no gym picked is Iron View's page, so it reads as Iron View's.
- **In the app:** the nutrition pages, and the note after a move from another gym (it no longer says a
  coach is coming).
- **Each day's words** (About, Action Item, Bonus Task) on Today and in the 3 AM email: "your coach"
  reads "a coach at your gym" (`res27CoachWords_`). The Days tab keeps one set of words for everyone, so
  write "your coach" there as before.
- The FAQs and the welcome email never promised a coach, so they're the same everywhere.

### Head coaches and their assistants

Kevin, 12/15/2026: "update the sign up to list the head coach and the assistants underneath". The names
in a gym's `Coaches` are its head coaches, the ones people rank. `Assistant Coaches` (1.16.0) lists who
works under each of them, one head coach to a line:

```
Riley: Avery B, Blake C
Jamie: Casey D
```

(or the names on the lines under "Team Riley"). The sign-up's coaches step and Profile › Coach
preference then show a card per team: the head coach, with the assistants underneath. People still rank
the head coaches, so Coach Ranking, the `Coach` column and Ask a question work as before. Type it on the
Gyms tab (it shows within a minute), or `node dev/live.js gym-set ironview "Assistant Coaches" "Riley:
Avery B, Blake C; Jamie: Casey D"`, which turns down a head coach who isn't in `Coaches`. Typed by hand,
that team is just left out. `live.js gyms` prints each head coach's assistants after their name. Blank
(every gym but Iron View): the cards are as they were.

### Nutrition plan previews

Kevin, 12/27/2026: "Let's add a preview button to the nutrition plans when signing up." Every plan on the
sign-up (and on Profile › checklist, which is the same list) has a small **Preview** button. It opens a sheet
with what the Nutrition tab says about that plan: the food lists for Recommended and Plant Based, the few lines
in `C.otherPlans` for Macros, Whole30 and Carnivore, and "Avoid on every plan" under each of them. Change the
words in `assets/content.js` and both places follow.

- Looking never picks a plan. **Choose this plan** picks it and closes; **Close**, Escape, a tap outside or the
  phone's Back only closes, and the page underneath stays as it was.
- The list scrolls and the two buttons stay in view, down to a 320 px phone. The keyboard stays inside it
  while it's open and goes back to where it was after.
- The half-second hold (Double taps) covers it both ways: a second tap on Preview can't choose a plan unread,
  and a second tap on Choose this plan can't land on Continue behind it.

Nothing to do on the sheet.

### The Recommended Plan with their own changes

Kevin, 12/27/2026: 'add an option for "specific modifications to resolutions recommended plan" with a short
answer box'. It's the second plan on the list, "Recommended Plan with specific modifications" (id `modified`).
Picking it opens "What are your modifications?" right under it: 3 to 300 characters, needed to go on.

- **On the sheet:** Nutrition Plan has the plan's name and **Plan Details** has their words, the column that
  already holds Other's and the macro targets. The summary counts it on its own line under `plans`.
- **Everywhere else it is the Recommended plan:** the same four meals, points, food guide and food search. Their
  line ("Your modifications: ...") shows on Review, under the habit on the daily checklist, on Nutrition › My
  plan, on the Profile and beside Today on a computer.
- They change the words, or the plan, on the Profile tab. Picking another plan drops the words.
- No email to them names anyone's plan, so none of them has the words either.
- The lengths are in both files (`RES27_MODS_MIN` and `RES27_MODS_MAX`; `MODS_MIN` and `MODS_MAX`), and
  `tests/plan-mods.test.js` checks that they and the plans' names agree.

**Deploying it:** the backend, then the page. No new column or setting. The page from before it never offers the
plan; someone who has it and saves something else from a phone still on that page keeps their words.
**Rolling back:** move anyone on this plan to Resolutions Recommended Plan first (they can do it on their Profile;
the summary's `plans` says how many there are). The older page can't draw Nutrition › My plan for them, and the older
backend turns down their Profile saves until they pick another plan. Then the page, then the backend.

### Shirt styles

Kevin, 12/15/2026: "add a 3rd apparel option for 'Cropped Muscle Tank'". Sign-up's About you step and
Profile › Shirt show the three styles side by side, each with a plain drawing of its blank; a gym that
does T-Shirts only (Tulsa, Native, Norman) has no styles to choose and no drawings. The blanks he picked, and
the sizes each is made in (1.17.0: `RES27_SIZES` in the backend, which the page reads):

| Style | Blank | Sizes |
| --- | --- | --- |
| T-Shirt | Comfort Colors 1717, Ivory | S to 2XL (no XS) |
| Ladies Tank | Next Level 1533, White | XS to 2XL |
| Cropped Muscle Tank | American Apparel 307GD, Faded Cream | S to 2XL |
| T-Shirt at a T-Shirts-only gym | its own shirt | XS to 2XL |

The drawings are ours (`SHIRTS` in `assets/app.js`), in the blanks' colors and proportions: S&S
Activewear's terms don't let its photos be used on our page. Someone who changes gyms keeps a size the
new gym's shirt isn't made in until they change it: their Profile says so, and the summary's `shirtCheck`
lists them.

**2XL is the top size at every gym** (Kevin, 12/27/2026: "just offer 2XL"; before that T-Shirts went to 4XL,
and to 3XL at a T-Shirts-only gym). Nobody had picked a bigger one. If a row ever holds a size that isn't
offered any more, nothing breaks: the app keeps showing it (and says the shirt doesn't come in it), they can
change anything else, and `shirtCheck` lists them. A page opened before the change still shows the bigger
sizes. Picking one is turned down on the last step, and the page comes back with the sizes there are.

### Remote people's shirts

1.19.0, Kevin 12/27/2026: "ask remote people their address at sign up and give them an option between pick up at
the gym or shipping. As long as it's a US address we won't charge them extra", and for an address outside
the US, "tell them to contact us for options". People of Type Remote, at any gym, are asked "How do you want
your shirt?" under the shirt size on the About you step. Members aren't asked: theirs is at their gym.

| They choose | Shirt Delivery | Shipping Address |
| --- | --- | --- |
| Pick up at their gym | `Pick up` | blank |
| Ship it to me (free in the US) | `Ship` | one line: `123 Main St, Apt 4, Louisville, CO 80027` |
| I'm outside the US | `Outside US` | blank: they're told to email the gym's Contact Email |

- The two columns sit right after Size on Participants. **`node dev/live.js setup` adds them**, so everything
  to the right of Size moves over two columns. Nothing in the app or `dev/live.js` goes by a column's
  letter; a formula or filter of your own on another tab that does is worth a look.
- **Anyone remote who hasn't said** (they signed up before this, came in on a page opened before the update,
  or were a member until `set-type`) has a blank cell and gets a card on Today, before and during the
  challenge, until they answer. They can change it on Profile › Shirt delivery.
- **After `shirt_changes_until`** it's locked along with the sizes, and the card is gone. So before
  ordering, chase the names in the summary's `remoteShirtUnanswered`.
- A remote person who becomes a member keeps what's in the cells, but it isn't used, shown or counted.
- Pick up means the gym they're in now: it follows them if they change gyms.
- **The address is only** on the sheet, in that person's own app and in their own welcome email. It's never in
  the summary, the Log or an email to a coach or an owner.
- It can be typed or fixed on the sheet by hand, the way the table shows. `Ship` with no address counts as
  not answered.
- US means the 50 states and DC. Someone in Puerto Rico or on a military (APO) address picks "I'm outside
  the US" or emails the gym. Boxes keep no periods or commas ("St." is kept as "St"), so the line comes
  apart again on the Profile, and nothing in it turns into a web link in the welcome email.
- The rule is `res27CleanShipping_` in `Resolutions27.js` and `cleanShipping` in `assets/app.js`: change both
  together, and `tests/remote-shirts.test.js` checks that they agree.

**Deploying it:** the backend, then `setup` once at a quiet time (nobody can sign up or save while it runs),
then the page. Until `setup` has run, an answer on a sign-up isn't kept, and the card asks again. The page
from before this keeps working: its remote sign-ups have blank cells and get the card on the new page.
**Rolling back:** revert the page first, then the backend. The columns and what's in them can stay.

### T-Shirts only

Kevin, 12/11/2026: "koda tulsa would not like to offer a tank top option- just a shirt". `T-Shirt
Only` = TRUE on a gym's row (1.13.0; `node dev/live.js gym-set tulsa "T-Shirt Only" TRUE`, FALSE or
blank turns it off; Native and Norman too since 12/15/2026) takes both tanks away there: sign-up and the Profile
only ask for a T-Shirt size, the page says "challenge T-shirt", and the backend turns either tank
down. Someone with a tank who moves to that gym picks a T-Shirt size as part of the move (after `shirt_changes_until` they keep the
tank, since it's been ordered). Anyone who already had a tank there keeps it until they change it:
their Profile asks them to, and the summary's `shirtCheck` lists them.

### Add-ons

Since 1.10.0 (Kevin, 12/8/2026: "Email + list on sheet"). Each gym's optional extras (a recovery
pass, nutrition coaching, a massage booking), offered at sign-up (a step before Review) and any
time after in the app (Profile › Add-ons). Three kinds:

- **Request add-ons** (no Link): people ask for one; the app writes a row on the Add-on Requests
  tab, rewrites their Add-ons cell on Participants, and emails whoever runs it, who reaches out
  (nothing is paid in the app). The email goes to the add-on's Notify Email, with a copy to the gym's
  Contact Email, its owner's (1.11.0: see [Gym owners](#gym-owners)); with no Notify Email (or one that
  isn't valid), to the Contact Email itself; at a gym with neither, to Settings' `contact_email`,
  saying the gym has no working Contact Email. Its Reply-To is the person, and it asks whoever runs the
  add-on to confirm with the person before billing or booking.
- **Link add-ons** (a Link): a button that opens that page (a booking site, a store). Nothing is
  recorded. On the sign-up (under "Also at Downtown") one to a contact or info page has the same
  button, opening a new tab, and the note says to come back to that tab to finish signing up (app
  1.9.2, Kevin, 12/14/2026: "put a link to contact erica on the add ons page on sign up"). One with
  a dollar price in its Price ("$60 for Koda members", "$39") is a booking or a checkout, so the
  sign-up only lists it, to book after joining: someone who pays there and stops has no account.
- **Included add-ons** (1.11.0; a Price starting "Included", and no Link): only shown, first on the
  list, with nothing to tap and nobody emailed. Kevin, 12/9/2026, for Native's and Norman's InBody
  scans: "just write that an inbody scan is included. Don't say that we'll reach out to set up a
  time. Don't even have a button for 'add it.'"

In the app, Profile › Add-ons (and an Add-ons item in the desktop sidebar, when the gym has some
for them) lists their requests first, then the gym's add-ons; a request asks "Send a request for
…?" on its card before anything is sent.

**Where they're kept:** `content/private/addons-2027.json` (git-ignored: it holds the providers'
addresses), loaded with `addons-load`, is the one place: every load replaces the whole Add-ons tab,
so hand edits there are lost at the next load. The file:

```json
{ "rows": [
  { "gym": "All", "key": "recovery-pass", "addOn": "Recovery pass (sauna + cold plunge), all 6 weeks", "price": "$99",
    "summary": "Unlimited sauna and cold plunge for the six weeks.", "details": ["Book at the front desk", "Towels included"] },
  { "gym": "downtown", "key": "nutrition-coaching", "addOn": "1-on-1 nutrition coaching", "price": "$125 for 6 weeks",
    "button": "Request coaching", "notify": "coach@example.com" },
  { "gym": "downtown", "key": "massage", "addOn": "Massage, 30 minutes", "price": "$45 per session",
    "link": "https://…", "button": "Book a massage" },
  { "gym": "native", "addOn": "InBody scan", "price": "Included", "summary": "A scan at Koda Native is included in your challenge." },
  { "gym": "norman", "key": "recovery-pass", "addOn": "Recovery pass (sauna + cold plunge), all 6 weeks", "show": false }
] }
```

Fields: `gym` (a gym id or name, or All: every gym), `key` (lower-case letters, digits and dashes;
left out, it's made from the name; keep it when renaming one, since requests are kept by it),
`addOn` (the name, up to 60 characters), `price` (shown as typed: "$125 for 6 weeks", "Free"; one
starting "Included" makes it an included add-on, which takes no `button` or `notify`), `who`
(Everyone, or Members: hidden from remote people), `link` (https only; makes it a link add-on),
`button`, `summary` (one line, up to 160), `details` (lines shown under "More details"), `notify` (one
to 5 addresses, request add-ons only), `show` (false hides it), `notes` (yours). A gym's list is the
All rows and its own rows, in file order; a gym's row with the same key as an All row takes its
place there (with `show: false`, it hides that one at that gym).

```
node dev/live.js addons-load content/private/addons-2027.json --dry   # each gym's list after it, and what changes
node dev/live.js addons-load content/private/addons-2027.json         # load it
node dev/live.js addons                  # each gym's add-ons: price, link or request, who, where requests go, how many
node dev/live.js addons-test downtown nutrition-coaching   # one sample request marked TEST, to where its requests go (the owner's copy too)
node dev/live.js addons-resend           # requests whose email didn't go, with a code
node dev/live.js addons-resend --yes=<code>                # sends exactly that list, to where each goes now
```

Every row is checked before anything is written (a gym, link, address, Who or Show that isn't
right, a field the tab doesn't take, the same key twice at one gym): with any problem nothing is
loaded, and the errors name the row and the field, never what's in it. Where requests go is only
ever said in words ("its Notify Email, with a copy to the gym's Contact Email"): a Notify Email
never leaves the sheet (not in the app, the summary or anything live.js prints), and live.js prints
nothing from the file (a JSON mistake is reported by its line number only).

**Requests:** one email per address per sign-up or request (two add-ons going to the same address
go together, the owner's copies included), subject "[Downtown] Add-on request: 1-on-1 nutrition
coaching · First Last". The owner's copy goes once whoever runs the add-on has been sent it (Sent To
then ends ", copy to …"); a copy that fails is on the Log tab and doesn't hold the request up. At most
30 add-on emails an hour for the whole app (`RES27_ADDON_MAIL_PER_HOUR`), not counting an owner's
email that's only a copy (so up to 60 in all): past 30 a request is saved with Emailed "HELD (hourly
limit)"; a send that fails is saved with "NOT SENT (see Log)".
Asking again from the app retries one that didn't go, and `addons-resend` sends them all (yours skip
the hourly limit). A person can ask for 5 an hour and 20 a day; asking for one they already have
says so and sends nothing. A sign-up can ask for up to 10 at once. People can't cancel in the app:
they email the gym, and `Cancelled` in that row's Billed cancels it (they can then ask again). A
Test account's requests are saved (Type Test) but never emailed; leaving Test (`set-type`,
`end-beta`) and `purge-tests` delete them. Someone moved to Test after asking is left out of the
summary's lists and of `addons-resend` until they're moved back. If their Add-ons cell on
Participants can't be written (the tab sorted by hand at that moment), the request still counts and
is emailed; the Log says "Add-ons cell not written", and the cell catches up at their next request.

**Summary:** `addOnRequests` ("Downtown · 1-on-1 nutrition coaching: Ann Lee, Sam Ruiz"; not Test,
Cancelled or Removed), `addOnUnsent` (the ones whose email didn't go), `addOnProblems` (rows on the
Add-ons tab the app can't use: a bad Link or Who hides the row, an unknown gym or a repeated key
skips it, a Notify Email that isn't valid sends its requests to the gym's contact), and each gym's
`addOns` and `requests` counts.

### Leaderboard (team standings)

The second tab (it was Progress until 11/10). It shows each person their own four numbers (points,
daily average out of 10, days logged, streak) and the **team standings**: every team ranked by its
average points per person, for the whole challenge or this week, so team size doesn't matter.
Teams come from the `Team` column on Participants ("Iron", "iron" and "Team Iron" are the same team;
the app shows "Team Iron"). Only team averages ever leave the server: nobody sees anyone else's own
score (Kevin's choice), so a team with fewer than **3 people** is listed without a score (its
average would be someone's own). Removed people and people with no team don't count; beta testers
only see the beta testers' teams. The standings refresh about every two minutes. Nothing is ranked
before Day 1.

**Set teams before Day 1.** Mid-challenge, moving one person to another team, removing them or
clearing their Team cell lets anyone who compares the standings before and after work out that
person's total. If a change is needed, make several at once.

**My gym / All gyms** (11/23/2026): "My gym" is the list above with only your gym's teams, plus
your gym's place on the You card. "All gyms" ranks the six gyms by average points per person
(whole challenge or this week). A gym with fewer than 3 people shows no number, and a gym's
number is also held back while only 1 or 2 of its people are outside the teams that show
numbers (otherwise the gym average minus the team averages would give away their own score).

### The daily email (3 AM)

Kevin, 11/23/2026: "an automated email each day for each person with the details of that day and
a link to the website to log the previous days scores … the same email for all participants if
they are doing a good job logging their scores … it should say that they are overdue if they
haven't entered their points for the day 2 days before. Like 3am on a wednesday would say they are
overdue if they didn't enter monday's points."

- **When:** 3 AM in each gym's own time zone. One trigger runs every hour, and each gym's email
  goes on its first run after 3:00 there (so between 3 and 4 AM). A run Google skips is made up
  by the next one, until noon; changing `email_hour` needs nothing else. A run sends a day again
  only to people it failed for, never to people it may already have reached (see the next two
  points); only `email-send --force` sends a deliberate second copy.
- **If sending fails:** when none of a gym's emails went out, its day stays open and the next run
  sends it again; when some did, the next runs that morning send it to just the people it failed
  for. Either way the Log row says so and the run fails, so Google emails Kevin, with the command
  to send it by hand (it names the day: `--date=`). Resend sends a batch "permissively": one
  address it turns down no longer stops the rest of the gym.
- **No answer (unconfirmed):** if a batch's answer never comes back (a timeout, or a gateway's 502
  or 504), Resend may have sent it, so its people are **unconfirmed**: nothing sends it to them
  again on its own, and the Log row and Google's email name them. Check Resend's log (Emails),
  then `node dev/live.js email-send <gym> --date=<day> --yes` sends it to them. Every batch carries
  an Idempotency-Key made from the gym, the day and its people, and Resend keeps it for 24 hours:
  within that time a resend of a batch Resend already took sends nothing again. After 24 hours, or
  if someone left that batch's list meanwhile, it would go out again, so look at the log first.
- **Addresses that aren't valid:** sign-up refuses addresses like `jess@gmail.com.` that an email
  service would turn down. One that got in before that check is skipped by the daily email (so it
  can't hold up the gym's batch), named on that day's Log row ("1 skipped, address not valid"),
  and listed by `node dev/live.js gyms` instead of being counted as "on": fix Email on both
  Participants and Accounts. Their questions from the FAQs page still reach the coach, with
  replies going to their gym's Contact Email (the email says so).
- **Who:** everyone with an email whose challenge is running that day, from Day 1 through the
  Monday after Day 42 (the last week stays open until that midnight), unless their Daily Email is
  Off. Beta testers get it during a beta. Nothing before Day 1.
- **What:** today's day, video, action and bonus; "Log yesterday's points" (from Day 2); on Mondays
  "Last week locks tonight at midnight". Days 1, 2 and 3 end with "Put Resolutions on your home
  screen" (Kevin, 12/27/2026: "Add steps to emails"): the iPhone steps in Safari, the Android ones in
  Chrome, how to get there if the link opens inside their email app, and that they sign in once there. The welcome email ends with the same block
  (`res27HomeScreen_`), in place of its old one-line tip; the beta's welcome doesn't have it. Nothing to do
  on the sheet. The **Overdue** box only for people with nothing logged
  two days ago, and only while that day can still be filled in (so never on Tuesdays: Sunday locked
  at Monday midnight). Its buttons open that day in the app. Where nobody is signed in (an email
  link opens in the mail app's browser, which a home-screen copy doesn't share its sign-in with),
  Sign in comes first and then that day (1.5.1); before, it went to the landing page and then Today.
  The same goes for any member page (Today, Leaderboard, Profile…) opened signed out, including a
  signed-out home-screen copy, which opens on Today.
- **From** `resolutions@kodacrossfitironview.com`, named "<Gym> Resolutions" ("Koda OKC
  Resolutions"); **replies** go to the gym's Contact Email on the Gyms tab (blank: Settings
  `contact_email`, which is also used when the gym's has a typo). A gym Name with a comma is fine
  (it's sent in quotes). Every email has a "Stop these daily emails" link (a page with a button,
  so email scanners can't trip it); people can also switch it in their Profile.
- **Log tab:** one row per gym per run: how many sent, failed, unconfirmed and overdue, and their
  addresses (and anyone skipped). `node dev/live.js gyms` shows the last day each gym's went out
  and, for each day, anyone waiting for a resend.

**Turning it on (once).** Steps 1 to 4 were done on 12/10/2026 (Resend Pro, the domain verified, the key
in, welcome and reset-code emails going out through it); step 6 waits for January.
1. Resend (Kevin's own account): kodacrossfitironview.com added 11/23/2026. It's verified (and moved
   off the old Iron Games team-finder account) once Resend's TXT record is on the domain (cPanel →
   Zone Editor; the record is on Resend's Domains page). Upgrade to Pro ($20/month, 50,000 emails a
   month) before the announcement, not just before Jan 11: the free plan stops at 100 emails a day, and
   until the key is in, welcome and reset-code emails go through Kevin's Gmail (about 75 a day, shared
   with his other scripts).
2. Resend → API Keys → create "Koda Resolutions" (Sending access, that domain). Paste it in the
   Apps Script project (hyrox) → Project Settings → Script Properties as `RES27_EMAIL_API_KEY`.
   It's never in the sheet, the repo or a log.
3. Deploy 1.8.0 in the order under [Deploying](#deploying) ("1.8.0 deploy order"): push, then in
   the script editor run `res27AuthorizeEmail` once and click Allow (new permissions: call the
   email service, run the hourly timer), and only then make the new version live.
4. Settings: `email_provider` = `resend`, `email_from` = `Koda Resolutions <resolutions@kodacrossfitironview.com>`.
5. Try it: `node dev/live.js email-preview okc` (saves the email as a page), `node dev/live.js
   email-send okc --date=2027-01-13` (who would get what, sends nothing), then a real send to your
   own inbox only: `node dev/live.js email-send okc --date=2027-01-13 --to=<your email> --yes`
   (any day; it goes to that one address and marks nothing, so the morning's run still sends that
   day to everyone). To try it, always use `--to`: without it `--yes` is the real send to the
   whole gym (and a later day than today is refused).
6. `node dev/live.js email-triggers on` (the hourly trigger), and set `daily_email` to TRUE (the
   master switch).

If a morning's email failed: the next hourly runs (until noon) send it to whoever it failed for
(never to the unconfirmed ones). Each day keeps its own list of people waiting, so the next
morning's send doesn't touch the day before's. `node dev/live.js email-send <gym> --date=<day>`
shows who's waiting that day (failed, and unconfirmed) and what `--yes` would do;
`email-send <gym> --date=<day> --yes` then sends that day's to just them (or today's to everyone,
if none of it went out), on any later day. Every command the alarm, the Log and `live.js` print
names the day, and once no run is left (after 11 AM, or for an earlier day) they say to send it
by hand. A list waits 7 days; after that, or once the challenge (or a beta) is over, it's dropped
and the Log tab says who never got that day ("dropped the list of …"). `--force` sends a day's
email to everyone again (a deliberate second copy, so it has new Idempotency-Keys). A later day is
always refused (that morning's run sends it); an earlier day's goes only to the people waiting on
its list, or with `--force` to everyone.

### Which address to add to their contacts

Kevin, 12/31/2026: "should we tell people to add certain addresses to their email to make sure to get the
daily emails?", then "can we add those suggested lines when anyone signs up?" (1.19.1, app 1.14.1).

- **The welcome email** says, between the "Open the app" button and the home-screen steps: "To make sure
  you get the daily emails, add **resolutions@…** to your contacts. If this email landed in spam or
  Promotions, move it to your inbox." In both parts, and in one sent again with `welcome-resend`.
- **The after-sign-up screen** has a note above the home-screen tip: "**Daily emails:** to make sure you
  get them, add **resolutions@…** to your contacts. If the welcome email went to spam or Promotions, move
  it to your inbox." The second sentence only when a welcome email went out.
- **The address** is `email_from`'s, whatever is typed there, and only while `email_provider` is `resend`
  or `brevo` (`res27MailFrom_`): every gym's emails come from that one address. With `mailapp` or `off`
  the emails would come from the script owner's own Gmail, so neither place says anything. The app gets
  it as `mailFrom` in the public config; a server before 1.19.1 sends none, and the page then shows no
  note. Change `email_from` and both places follow within a minute.
- **Nothing tells the people who signed up before 12/31/2026:** their welcome email didn't have the line,
  and the note is only on the screen right after a sign-up. Not in the daily emails, the FAQs or the Profile.
- **The beta's welcome email** doesn't have it (no beta is open).

### Koda Cookbook

**Koda Cookbook** is its own page (`#/cookbook`; its own sidebar item since 11/12/2026; on phones a
chip on the Nutrition tab, which stays lit there). It's the 2026 Koda Resolutions Cookbook (the PDF
in the gym's Drive): its six sections (Breakfast, Lunch, Dinner, Soups & Chili, Snacks, Sides) open
to their recipes, each recipe to its photo, ingredients, directions, notes and credit, with a search
box. The data is `content/cookbook.json`, built from the PDF's text by `node dev/build-cookbook.js`
(it reads the git-ignored `content/private/cookbook-2026-pdf.txt`). For a new edition, save the new
PDF's text there and run the script again.

**Photos.** The PDF has none, so each recipe has a free-licensed example photo picked to match it
(Kevin's choice, 11/12/2026): Creative Commons photos from Flickr, Wikimedia and stock sites, found
through Openverse, each licence then checked on the photo's own page. `content/cookbook-photos.json`
lists them by recipe id with each one's alt text, title, creator, source page and licence; the files
are `assets/cookbook/<id>.jpg` (960×640) and `assets/cookbook/thumbs/<id>.jpg` (160×160), crops of
the original. The build merges them in and refuses a missing file, a photo used twice, a licence we
can't use (only CC0, public domain, CC BY and CC BY-SA), or a CC BY photo with no creator. Each
recipe shows the credit the licence asks for (`Example photo: "Title" by … · CC BY 2.0, cropped`,
linked to the source page, the creator and the licence), so keep it. The cropped copies of CC BY-SA
photos are shared under the same licence. To swap a photo, replace both files and its entry, then
run the build again.

### FAQs and Ask a question

**FAQs** is its own item in the sidebar (on phones it's under Profile › Help, because the bottom tab
bar holds five). The questions live in `assets/content.js` (`faq`). Below them, **Ask a question**
is a text box: the question is emailed to the person's coach (the `Coach` column on Participants,
matched to `Coach Emails` on their gym's row of the Gyms tab, e.g. `Riley: riley@example.com`, one
per line), with Reply-To set to the person, so the coach just hits Reply. No coach yet, or a coach
with no email listed: it goes to the gym's `Contact Email`, its [owner's](#gym-owners) (blank: Settings
`contact_email`). Every question is also kept on the Questions tab. Five an hour and twenty a day per person, up to 2,000
characters. Coaches' addresses never reach the app.

**When a question's email doesn't go out** (1.19.0, 12/27/2026): its `Emailed` cell on the Questions tab says
`NOT SENT` (the app told them "Saved. The Koda team will get back to you"), and `node dev/live.js
summary` lists it under `questionsUnsent`: who, their gym, when, and the first 60 characters.
`node dev/live.js questions-resend` lists them with where each one would go (Coach Riley, the gym's
Contact Email: never the address) and a code; `--yes=<code>` sends exactly that list to whoever answers
that person's questions now, says in the email that it's late, and marks each one `Sent`. It works as
`welcome-resend` does: if the list changed since you looked nothing goes, one run at a time (6 minutes),
and it exits 1 when the backend says no. Left out: anyone Removed, on Test or no longer on Participants;
a blank `Emailed` (nobody knows if that one went, so it's never sent again); and anything you type there
yourself, so type `Answered` for one you've dealt with. Nothing to do on the sheet: the `Emailed`
column has been there since the tab was made (`setup` adds it if it's ever gone).

### Missed days (Overdue) and the weekly window

Kevin, 11/11: people can enter or change their scores for **any day of the week until midnight on
the Monday after it**. That's when the week's scores are pulled; they're tallied Tuesday morning.
So on a Monday, all of last week is still open; from Tuesday on, only this week (never a day
ahead). A past day that's still open and not finished (some habit has no Yes or No) is **Overdue**:
a card at the top of Today ("Yesterday · Day 1 — Not filled in yet. You can fill it in until Monday
at midnight", at most three rows), an amber day in the week strip, and a count on the Today tab.
Tapping it opens that day; the last answer says it's caught up. (The old `edit_days_back` setting
is gone.)

### Beta test (a practice run before Jan 11)

Put a date in `beta_start` (Settings), e.g. `2026-11-09`, and a length in `beta_days` (7).
Then send testers **https://koda-crossfit.github.io/resolutions/?beta=1**:

- The landing page shows the beta dates and says it's practice. Sign-ups through that link become
  `Type` = `Test` (Notes says what they picked), pay nothing, and get a beta welcome email that
  says they'll sign up again for the real challenge.
- Have testers open the link in Safari/Chrome and sign up there first, then add it to the home
  screen and sign in once. (An iPhone home-screen app keeps its own storage, and since 1.5.1 a
  signed-out one opens on Sign in; if someone starts there, "New here? Join the challenge" leads to
  the landing page, which shows a "Here for the beta test? Join the beta" link while the beta is open.)
- Testers on the plain link instead? Set `beta_everyone` to `TRUE`: while the beta is open, every
  sign-up joins it (the landing page shows the beta to everyone, and even a page loaded earlier signs
  up a Test account). Once the beta is over, sign-ups are real again either way. Someone who already
  signed up for real can be moved over with `node dev/live.js set-type <email> Test`; type changes are
  written to the Log tab ("Changed type", e.g. `Member → Test`). Moved people are deleted with the
  beta like everyone else on it (Kevin, 11/11), so tell them they'll sign up again.
- Every beta account sees a grey note at the top of Today: practice only, beta accounts are deleted
  when the beta ends, sign up again for Day 1.
- Every Test account goes through Days 1, 2, 3… of the plan on the real dates from `beta_start`. A day
  with no `Video URL` yet plays the 2026 video in `2026 Video (not shown)`, marked as a stand-in (only
  in the beta). A pasted link replaces it.
- After the beta's last day the beta link stops making Test accounts. A beta page left open and sent
  after that is stopped ("The beta test is over…") instead of quietly becoming a real $99 sign-up.
  Beta testers keep their beta week until `beta_start` is cleared; after that their account says
  it's a test account that will be deleted.
- Test rows stay out of the summary (it shows how many there are). While a beta runs, clear one of
  your own practice accounts with `purge-test <email>`: `purge-tests` covers every beta tester too.

From this folder: `node dev/live.js beta 2026-11-09 7` starts one (it checks the live backend is
1.3.0 or later first, and prints what the app now says). A new one is refused while Test accounts
are on Participants and no beta is running (they're left from one that's over, or were moved to
Test: every Test account goes through whatever beta is set, daily emails included): run
`end-beta` first, or add `--force`. The beta that's running can be changed with its testers on
it: a new length (`beta 2026-11-09 14`), or a new start while it's still open. `beta off`,
`end-beta` and `purge-tests` need 1.7.0.

### Ending the beta

Kevin's call (11/11/2026, "Delete with the beta"): when the beta ends, every beta account is deleted,
including people who signed up for real and were moved onto it. They sign up again for January.
Kevin's own account goes back to Member and is kept. One command does it, in the safe order:

1. **When:** not before the Tuesday after the beta's last day. The last week can be filled in until
   midnight on Monday (Mountain); `end-beta` and `beta off` both refuse to run before then.
2. **Look first.** While Kevin is still Test, his Leaderboard shows the beta's final standings, and the
   sheet's Check-ins and Questions tabs hold the testers' days and questions. All of that goes with the
   purge. For a marked copy, use File › Version history › Name current version first; version history
   can also bring rows back after a mistake.
3. **Tell the testers** their beta account is being deleted and to sign up again (the Today note has
   said so since 11/11, but a direct message is the sure way, especially for people who were moved).
4. **Preview:** `node dev/live.js end-beta <kevin's email>` lists who would be deleted and how each
   became Test ("beta sign-up" or "moved to Test"), and flags anyone who may have paid (a Remote
   choice, a payment method or Paid) or who is neither (a Type cell changed by hand, or the Type
   column sorted on its own, looks like that; so do people moved before moves were logged, at about
   11 AM on 11/11/2026: Kevin and the first four testers). It changes nothing, and ends with the exact
   command to run, including a short code for that list: `--yes=<code>`.
5. **Do it:** run that command. If the list changed since the preview, the code no longer matches and
   nothing happens. Otherwise, in order, it:
   - sets Kevin to Member, clearing his practice days (his beta-dated Check-ins rows and history) and
     counting his Points and Days Logged again;
   - deletes exactly the Test accounts on that list, never the kept email or any row with its ID,
     writing each one to the Log tab first ("Deleting test account");
   - turns the beta off (`beta_start` blank, `beta_everyone` FALSE);
   - checks that no Test accounts are left. It ends with `"ok": true`.
6. If it lists rows that "don't line up", a tab was sorted on one column, or an email was changed on
   only one of Participants and Accounts: nothing is deleted. Undo the sort (Edit › Undo is safest;
   restoring an old version also undoes everything since) or make the emails match, then preview again.

The backend checks every row before deleting anything (the Accounts tab says who each ID belongs
to), so a sorted ID, email or data column can't take a real member's rows with it. A Type column
sorted on its own can't be caught that way, which is why the list says how each person became Test.
A Questions row whose email doesn't match is left in place and listed. A phone still signed in to a
deleted account is told "This account no longer exists… Sign up again" and lands on Sign in.
`purge-tests` works the same way (it lists with a code; `--yes=<code>` deletes that list) and takes no
email: for one account use `purge-test <email>`. Every `live.js` command checks its arguments (an
on/off flag like `--overwrite` or `--force` takes no `=value`), says which backend it's talking to,
and exits 1 when the backend says no, so nothing chained after a failed step runs.
`setting <key> --clear` blanks a value (in PowerShell an empty `""` never reaches node), and a
misspelled setting name is refused. `node tests/endbeta-cli.js` runs all of this against the dev
server (see "Running it locally"), with every request kept on this computer.

### Trying one day as a participant

With no beta set, give a Test account a date in `preview_today`, e.g. `2027-01-14`: every Test
account then sees that date as today (Day 4 of the real challenge). `preview_today` is ignored while
a beta is set, so beta testers always see the real date. Clear it when you're done. Use a separate
Test account for this, not your own: days saved this way are on real challenge dates, so they stay
when the account goes back to Member and would count in January.

### Filming a walkthrough

Kevin, 12/11/2026: "I'd like to show a video tour of signing up and a sample first week" (1.13.0, app
1.8.0). Type an address of yours in the `tour_email` row of the Settings tab (two are fine, with a comma
between) and wait a full minute. (Not `live.js setting`: that runs all of `setup`, which holds up
sign-ups.) Signing up with it plus `+tour` before the @
(`name+tour@gmail.com`, then `name+tour2@gmail.com` for another take; the mail still lands in the
same inbox) makes a **walkthrough account**:

- **It looks like a real sign-up** in every step: same screens, same welcome email, "Koda member" or
  "Remote participant", what that gym charges.
- **The day opens a list of days:** the day at the top right on a phone, the navy box in the sidebar
  on a laptop. *Before Day 1* is the real date (the "days to go" screen). *Day 1* to *Day 7* show that
  day of January with nothing checked yet and the days before it filled in with sample answers (Day 3
  is a perfect 10). Day 6 always leaves the day before blank, to show the Overdue card. Any other day
  finished on camera stays as it was left; picking Day 1 starts the week over.
- **In the sample week** it's paid, on a team ("Summit") and with a coach (its first pick), and the
  leaderboard is made up and says "sample numbers". A day with no 2027 video plays the 2026 one it
  reuses, marked "Sample video from 2026".
- **On the sheet it's a Test row** with the note "Walkthrough account…": in no count, charge list,
  shirt total or leaderboard, no Check-ins rows, no daily email. Its questions come back to its own
  address, and its add-on requests email nobody.

Film in a new private window for each take, so your own sign-in stays and nothing is left over from the
last take.

**No little arrow next to the day?** Stop: that's a real account. Either the +tour address was mistyped or
the minute wasn't up, so it's a sign-up that owes money (`set-type <the mistyped email> Test`, then
`purge-test <the mistyped email>`), or it's your own account: the welcome email's "Open the app" button
opens your normal browser.

**Film the Leaderboard on Day 1 or later.** Before that, All gyms shows how many people have really signed
up at each gym.

`preview_today` and a beta don't affect it. When you're done, `purge-tests` lists and
deletes it with the other Test accounts (`purge-test <email>` for just one), and emptying the
`tour_email` cell turns the address back into an ordinary one. Both before Day 1. Delete a walkthrough
account, don't change its Type: its sample days would count as real ones.

## Points: every day is out of 10

Kevin's rules (11/10/2026), so someone tracking two habits and someone tracking all of them
compete fairly. Each habit has a weight:

| On the checklist | Weight |
|---|---|
| Nutrition: Breakfast, Lunch, Dinner, Snacks (or none), each | 1 (4 in all) |
| Daily workout · Sleep | 2 each (half of nutrition) |
| Video · Protein minimum · Water · Recovery · each habit of their own | 1 each (a quarter of nutrition) |
| Finisher · Skill work · Mobility | 1 each, only on the days picked for them (1.14.0; skill work 1.15.0) |

The day's score is 10 × (weight answered Yes) ÷ (weight on that day's list), to one decimal. A
bonus task adds its `Bonus Points` (default 1) **on top** of the 10. A day's points are its
score plus any bonus, and the Participants `Points` column adds them up (42 perfect days = 420,
plus bonuses). The weights live in `RES27_POINTS` at the top of `Resolutions27.js`.

Sign-up asks Yes or No for every habit. Nutrition, workout and sleep start on Yes for every goal,
and each goal adds its own (Kevin, 12/7/2026: "pre-set based on the goal where people can change it
still"; `goals[].preset` in `assets/content.js`): Performance adds protein and skill work, Muscle
Gain protein and finishers, Fat Loss protein and Other "8,000+ steps", General Health protein,
hydration (both Kevin, 12/9/2026) and Other "10+ min outside in daylight". The habits follow the goal picked, except the ones the person answered (or the
Other habit they typed); a new goal from Review that changes them goes through the habits page.
Changing the main focus on Profile never changes the checklist (its page just marks the new goal's
habits Recommended). Turning Other on with nothing typed, at sign-up or on Profile, fills in the
goal's suggestion (they can type over it). Create my account never goes through with a habit
unanswered or missing its details: it goes back to that page, marked. The last page has no consent
checkbox (Kevin, 11/10).

The details page: the sleep goal starts at 7 hours and is time in bed (Kevin, 12/9/2026; it says so
there and on the daily checklist). The protein goal's range follows the main focus (`goals[].protein`
in `assets/content.js`, Kevin 12/9/2026): 1–1.3 g per pound of bodyweight for Performance, 1–1.5 g for
Muscle Gain, and 0.7–1 g per pound of goal bodyweight for the other two; the app takes 30 to 500 g.
Through the first week it also says we'll cover these numbers at the beginning of the challenge, and
anyone who picks Macros is told we'll give them a macro calculator that week (**so there has to be
one by then**; `firstWeekOpen` in `app.js` takes both lines down after Day 7). The finisher, skill
work and mobility days are picked there too, and habits of their own on the habits page (next sections).

### Finisher days, mobility days and their own habits

Kevin, 12/10/2026: "They should be able to pick how many days per week they'd like to do and what
days they will get put on. same with mobility work", and "let's make it so people can pick multiple
of their own additional habits" (1.14.0, app 1.9.0). People pick 1 to 3 days for finishers; for
mobility 1 or 2 areas and 2 or 3 days; and up to three habits of their own.

- **On their days,** the finisher and the mobility are on the checklist with the workout right there,
  and count like any other habit: a missed one lowers that day's score and no other. On other days they
  aren't on the list. The workouts live in `content/programs-2027.js` (`node dev/build-programs.js`
  makes `assets/programs.js` from it, and `tests/programs.test.js` checks the six weeks' rules); the
  backend only says which one a day gets: the week, and
  which of that week's days it is. It says so only while a day can still be filled in, so a locked day
  shows the plain Finisher or Mobility row with its answer, not a workout (worked out from today's
  setup it could be another one, after a change of goal, areas or days a week).
- **Which workout.** The finishers change every week, by goal (Muscle Gain and Performance, or Fat Loss
  and General Health; a third day a week is a core finisher). Week 6 repeats week 1 so they can beat
  what they wrote down (Kevin, 12/13/2026: "put the retests in week 6 and still have them try to beat
  their scores"); someone doing one a week gets A in weeks 1 and 3 and B in weeks 2, 4 and 5 (3 of
  each), and in week 6 week 1's A again, the one they did. Mobility has A weeks (1, 3, 5) and B weeks
  (2, 4, 6), each with its own moves in every area (Kevin, 12/13: "at least have 2 different weeks
  of mobility work").
- **Every mobility session has three steps** (app 1.9.1, Kevin, 12/13/2026: "soft tissue work to
  mobilize the tissue first, then stretches to get into a new position, then using the new position under
  load"): one soft-tissue move, one or two stretches, then one load move. Each drill's `part` (soft, stretch,
  load) shows above its name as 1 · Soft tissue, 2 · Stretch or 3 · Load. The A weeks' load moves come from
  the strength parts of his Fix Shoulder Pain and Fix Knee Pain programs where they fit; the rest are
  from his TrueCoach library and the finishers. No drill says who should skip it (Kevin, 12/13: "remove all
  of these types of comments: Skip this one if ..."): the pain line at the top is for everyone. Two areas
  on one day come from the same list (A or B), so no move or demo video is in two areas' A lists (the same
  for B); `tests/programs.test.js` checks all of it. A row with two areas opens with See the sessions, one
  area with See the session.
- **A change counts from the day it's made.** Anything that changes the list (habits, days, areas, the
  sleep hours) leaves the days before it alone, also the blank ones: filled in later, they get the
  list they had that day. The same goes for last week on the Monday it's still open.
- **A Yes always stays.** A finisher or mobility done on another day than the ones picked goes on that
  day's list and counts. A No there means nothing, so it isn't kept.
- **Their own habits** each have a number that's theirs for good (App Data's answers are under
  `other1`, `other2`…), so adding, moving or removing one never moves a Yes to another. Other words
  are a new habit, with no answer yet. Each day is saved with the words it had, so past days and the
  Check-ins tab always say the right thing.
- **Signed up before 1.14.0,** or on a page opened before it? Until they pick, finishers go on the
  usual days for as many a week as they chose (one: Wed; two: Mon, Wed; three: Mon, Wed, Fri) and
  mobility on Tue and Thu, with the areas their words name (hips when they name none). The app shows
  them a "Pick your days" card. Someone from before 1.14.0 keeps the old words in their Daily Checklist
  cell until they save.
- **Days saved before 1.14.0** (only Test accounts have any) keep the old rule: a weekly finisher
  goal, and on Sunday each one short of it adds 1 to the list. That includes a walkthrough account
  made before the update: its sample days, and its "Pick your days" card, follow the old rules. To
  film, delete it and sign up a new take (+tour2) after the update.

### Skill work days (1.15.0, app 1.10.0)

Kevin, 12/14/2026: "let's build the skill work and give people a choice between 1-2 days of skills and
pick which day they want it to be on". People name a skill and pick 1 or 2 days for it. On those days
the Skill work row ("Skill work: Double-unders", "10 min · Rhythm and wrists") opens a session of
about 10 minutes for that skill, right in the row, and counts like the finisher; on other days it isn't
on the list. Everything in the section above holds for it too: a change counts from the day it's made,
a Yes on another day stays, a locked day shows the plain row.

- **The plans** live in `content/programs-2027.js` (`skills`, built into `assets/programs.js`): double-unders,
  pull-ups, toes-to-bar, handstand push-ups, bar muscle-ups, snatch technique, handstand walk, rope climbs,
  push-ups and compromised running (the last two because members typed them; its heading says "Running on
  tired legs (HYROX)"), and a general plan for anything else. The app finds the plan in the words they
  typed (`skillOf`: the skill named first wins, "HSPU", "dubs", "T2Bs", "C2B", "jump-rope", "HS
  push-ups" and the like included); the sign-up's idea chips each have one. A different skill the plan has
  no sessions for gets the general plan with their own words as its name: ring muscle-ups, legless climbs,
  dumbbell or kettlebell snatches, battle ropes, wall walks, overhead squats, rowing, ski, bike or HYROX
  stations, and plain running (the running plan is for HYROX or compromised running). The general plan
  gives running, rowing, ski, bike and sled a dose of their own. The backend only passes the words on, in
  the day's pick.
- **Three sessions a skill,** one for weeks 1–2, one for 3–4 and one for 5–6, each in three steps:
  1 · Prep, 2 · Build, 3 · Practice, with the dose, how, an at-home swap where it needs one, Easier and
  Harder, and demo videos. Each drill's seconds (`sec`, left out of the build) add up, with 20 seconds
  between drills, to within a minute of what the session says; `tests/programs.test.js` checks that, and
  that there's no skip line and no straight quote. The first skill day of the two weeks is a new session;
  every other one repeats it, with "Done this session before? Make it a little better today: …" (a
  question, since someone who turned skill work on or changed their skill partway through the two weeks
  hasn't). The pain line at the top is for everyone (no "Skip this one if" lines, as for mobility).
- **The skill test** shows under the Day 6 and Day 41 bonus and the Day 29 action (the starting clip
  and its re-films), next to the mobility test.
- **Signed up before 1.15.0,** or on a page opened before it: skill work goes on Tue and Fri until they
  pick, marked as our guess with a flag of its own (`setup.pickSkillDays`, not `pickDays`: a 1.9 page's
  Keep these can't send skill days, so its card would never go). The 1.10.0 page's "Pick your days" card
  asks them. Older pages show skill work only on the days the server lists, with no session, and their
  saves never wipe the skill days. A day kept from before for a blank day (`setup.was`) had skill work
  every day, so it keeps it.

### Two phones, slow replies and midnight (1.14.0)

- **The newest copy wins.** Every copy of someone's data the backend sends carries `at`: the server's
  own clock just before their row was read (a save's reply reads it again after its write). When two
  copies cross on a slow connection, the app keeps the one read later, whichever comes back first. A
  walkthrough's Show a day always goes in.
- **A copy is for the day the phone asked for it.** One asked for before midnight and back after it
  shows yesterday locked ("Updating to today…", every Yes and No off), and the app asks for today's at
  once. Answers tapped just before midnight that hadn't gone out yet wait for it, then save to the day
  they were tapped on.
- **Changes made here stay.** An add-on request, and a daily email turned off with the email's stop
  link, stay on screen when an older copy comes back after them.
- **Edit pages.** One opened while another change is still saving says "One moment… Saving your last
  change…" and opens once it's saved. One nobody has touched yet is drawn again from a fresh copy; its
  errors and its "the most" line stay only while they're still true.
- **Phones.** A Yes or No keeps its width when tapped, so nothing on the row moves.

## Running it locally

```
node dev/server.js            # http://localhost:8790, real backend on an in-memory fake sheet
node --test "tests/*.test.js" # backend, gyms, member price, pay links, add-ons, start date, daily email, lookups + cookbook + junk sign-up + phone numbers + T-Shirts only + shirt styles + walkthrough + finisher, skill work and mobility days + six weeks of workouts and skill sessions + gym links + email typos + repeat sign-ups + remote shirts + plan changes + sign-ups closing + the 1.13.0 page tests + which address to add to their contacts + the page's pay links (397)
node tests/e2e.js             # browser walkthrough (499 checks) + screenshots (needs the dev server;
                              #   E2E_BASE=http://localhost:<port> for another port)
node tests/endbeta-cli.js     # live.js end-beta / purge-tests / beta against the dev server (resets it; 45 checks)
node tests/email-cli.js       # live.js gyms / gym-set / email-* / addons-* / welcome-resend / questions-resend commands against the dev server (121 checks)
```

The two CLI scripts take `BASE=http://localhost:<port>` for a dev server on another port.

Another port: `PORT=8795 node dev/server.js`. The dev world sends daily emails through a fake
Gmail (`email_provider` = `mailapp`): `/dev/run-daily?gym=okc&dry=1` runs a gym's 3 AM email at
the dev clock's time (drop `dry=1` to "send"), and they show in `/dev/emails`. `/dev/gym` edits a
Gyms-tab row; `/dev/email-off` makes a stop link. `/dev/resend?on=1` sends through the mock's
Resend instead (a made-up key; the mock answers on this computer), and
`/dev/resend?fail=<email>&how=refuse|down|lost` makes that address's batch turned down, answered
503, or taken with its answer lost, to see what Kevin would see (`?off=1` goes back to mailapp).

Dev-only URLs: `/dev/reset?demo=1&at=2027-01-20T19:30:00-07:00` (fresh world plus a demo
member, `demo@koda.test` / `koda2027`, with check-ins), `/dev/time?set=ISO`, `/dev/emails`,
`/dev/rows?tab=Participants`, `/dev/as?email=…&password=…&to=%23%2Fprogress` (signs a browser in),
`/dev/slow?ms=900`, `/dev/mail-down` (the fake Gmail refuses every email until `?off=1`). `dev/shot.ps1` takes headless-Edge screenshots of any page.

1.10.0's pay links, a one-team gym and add-ons are opt-in in the dev world (the plain world, which
the tests use, has none of them; the e2e's last part resets to the extras and walks through them,
`paylink-*.png` in dev/screenshots): `/dev/reset?extras=1`, `/dev/extras` on the running world, or
`DEV_EXTRAS=1 node dev/server.js`. That gives **Downtown** a Pay Link
(`https://dev-downtown.pushpress.com/...`), the Pay Note "PushPress adds 8.25% sales tax ($107.17
total).", its own Contact Email, One Team and Member Price 99; **Norman** a Pay Link and Member
Price 99 (no Pay Note); and add-ons: a recovery pass at every gym (hidden at Norman), an included
InBody scan at **Native** (`included-*.png`), and at Downtown 1-on-1 nutrition coaching (its own
Notify Email), extra open-gym sessions (members only, its own Notify Email) and a massage booking link.
**Tulsa** does T-Shirts only, and `tour_email` is film@example.com (so film+tour@example.com is a
walkthrough account). Every address there is @example.com (`EXTRAS` in
`dev/server.js`).

## Deploying

**Front end:** commit and push to `main`.

**Backend** (from `Desktop\Claude\hyrox-simulation-signup\apps-script`, after copying
`apps-script/Resolutions27.js` there):

```
clasp push
clasp create-version "res27: <what changed>"
clasp update-deployment AKfycbwWjHrhE6k3vVPDXD4qi3VLxZVAXMykAFIKocoUiq0BtXdv2XLy7Oo0GRfrP48fHytnyw -V <n> -d "res27: <what changed>"
```

Then, from this folder, run `node dev/live.js setup` **before** pushing the front end: it brings
the sheet up to the new code (new columns, setting descriptions, one-time fixes such as the
11/10 change of bonus tasks from 4 points to 1). Check the backend version with
`…/exec?action=res27Health`; `setup` checks it too, and stops if the live backend isn't 1.20 yet
(an `update-deployment` that pointed at the wrong version), before anything changes.

**1.20.0 (spouse and late pay links, 1/2/2027; app 1.15.0) deploy order:** the backend, then `setup`, then
the page, then the gym's links.

1. All the suites green (see [Running it locally](#running-it-locally)).
2. `node dev/install-backend.js`; `clasp pull` into a scratch copy and diff it against the folder (every
   other Koda page shares this project); `clasp push`, version, deployment. Check that the version says **1.20.0**.
3. `node dev/live.js setup`, once, at a quiet time: it adds the four columns, and nobody can sign up or save
   while it runs (it takes the script lock).
4. Look at the Gyms tab: Spouse Pay Link, Late Pay Link, Late Spouse Pay Link and Late Pay From sit right
   after Pay Note, blank, and each gym's prices are still under their own headers. Then run
   `node dev/live.js summary`: a sign-up that read the Gyms tab in the very moment the columns went in can
   be saved as owing nothing (the prices sit to the right of the new columns). For anyone on `priceCheck`
   with "the row says nothing owed" who signed up while `setup` ran: if they're a spouse, type the spouse's
   name in Spouse on their row first (it wasn't saved, so ask them), then `set-gym <email> <their gym>`
   puts the price back. Tell them what they owe: their welcome email had no payment line.
5. Commit and push the page. With the four cells still blank it shows exactly what 1.14.1 did.
6. The gym's links and date with `gym-set` (see [Pay links](#pay-links-pushpress)), then
   `node dev/live.js gyms`: the links under that gym, the right line marked IN USE TODAY, and no `!` line.

A 1.14.1 page still open works with the new backend: once it reloads or refreshes it gets today's
full-price link, the late one included, and it tells spouses the gym will send theirs (though a spouse's
welcome email has the button; reloading the page shows it there too). One opened before the late day and
used to sign up or sign in on or after it can show the first link until it refreshes.

**Rolling it back:** the page first, `git checkout 39c34a8 -- index.html assets`, commit, push. Then the
backend, if it has to go too: point the deployment back at the previous version (@95, 1.19.1) and push its
file (`git show 39c34a8:apps-script/Resolutions27.js`). The four columns can stay on the sheet, filled or not:
the older backend ignores them. Pay Link must stay filled, or people at that gym are offered the old ways to pay.
On the older backend everyone at the gym who owes the full price gets the first link (Pay Link) again, whatever the
date, and spouses are told the gym will send one. So once the gym's first page has stopped taking
sign-ups, put the late link in Pay Link itself.

**1.19.1 (which address to add to their contacts, 12/31/2026; app 1.14.1) deploy order:** suites green;
`dev/install-backend.js`, diff, push, version, deploy; check that the version says **1.19.1**; push the front
end. No `setup`: there are no new settings, columns or tabs. Either order works and either half can go back
alone: the 1.14.0 page ignores `mailFrom`, and the 1.14.1 page shows no note until the backend sends one.
**Rolling it back:** the page, `git checkout 6826fc7 -- index.html assets`, commit, push; the backend, point
the deployment back at the 1.19.0 version (@94) and push its file (`git show 6826fc7:apps-script/Resolutions27.js`).

**1.19.0 (remote people's shirts, sign-ups closing by themselves and the rest of 12/27/2026; app 1.14.0) deploy
order:** suites green on `release-1.19` (its own folder, `koda-resolutions-2027-build`); in the main folder,
`koda-resolutions-2027`, `git merge release-1.19` into `main` **without pushing** (pushing `main` is what puts
the page live), and run every step from there; `dev/install-backend.js`, diff, push, version, deploy; check that
the version says **1.19.0**; `setup`, once, at a quiet time (nobody can sign up or save while it runs); type
`2027-01-17` in `registration_close` on the Settings tab; `git push` `main`; run `node dev/live.js summary`.

- **What `setup` adds:** two columns on Participants, `Shirt Delivery` and `Shipping Address`, right after
  Size (everything to their right moves over two), and one setting, `registration_close`, blank. Nothing on
  the Questions tab or any other: `questions-resend` uses the `Emailed` column that's there already.
- **Right after `setup`,** look down `Points` and `Last Seen` on Participants. Someone who opened the app in the
  second the columns went in can have a date in `Points` (type 0 there before Day 1; the score itself is kept
  elsewhere, and their next saved day writes it again) or `Off` in `Last Seen` (they had just tapped "Stop these
  daily emails": type `Off` in `Daily Email` and clear `Last Seen`).
- **The backend goes first:** 1.18.0 turns down the plan "Recommended Plan with specific modifications",
  drops a remote person's shirt choice without a word, and still offers the sizes above 2XL. And `setup`
  goes before the page: until the columns are there a choice made on a sign-up isn't kept (Today asks again).
- **`registration_close`:** until the date is typed, sign-ups never close by themselves. It takes up to a
  minute. In the summary, `signUps` should then say `openNow: true`, `closeDate: 2027-01-17` and no
  `problem`.
- **Look at `questionsUnsent` in that summary too.** It goes back to the first question ever asked. Type
  `Answered` in the `Emailed` cell of any that's been dealt with before running `questions-resend`.
- **A 1.13.0 page still open can** sign people up (a remote person's two new cells stay blank, and the new
  page asks them on Today), sign them in, save their days and change their Profile. Sending a sign-up again
  after its answer got lost now signs them in there too. `tests/old-page.test.js` sends what it sends.
- **It can't** take a T-Shirt bigger than 2XL (one opened before the deploy still lists them, and says which
  sizes there are on the last step), offer the new plan or its previews, or ask how a remote person wants
  their shirt. Someone who picked the new plan on another phone gets an error there on Nutrition › My plan
  until that page reloads; their days still save. After the closing date it may still show the sign-up, but
  the last step turns it away.
- **Then share the new gym links** (`/resolutions/okc/` and so on: see [Six gyms](#six-gyms)). They work only
  once the page is out.

**Rolling 1.19.0 back:** the page first, then the backend, the other way round from 1.18.0 (the 1.13.0 page works
with 1.19.0, but the 1.14.0 page offers a plan 1.18.0 turns down). Nobody on "Recommended Plan with specific
modifications" has to be moved first (the summary's `plans` counts them): they can still sign in, save their days
and change their shirt, and what they typed stays in `Plan Details`. But Nutrition › My plan shows them an error on
the 1.13.0 page, and 1.18.0 won't save a change to their habits until they pick another plan. Picking another plan
erases what they typed, so copy their `Plan Details` somewhere first if anyone does. Then:

1. The page: `git checkout a76451e -- index.html assets`, commit, push. Leave the six gym folders (`okc/` and
   the rest) where they are: they work with the 1.13.0 page, and without them every link shared since is a
   "not found".
2. The backend, only if it has to go too: point the deployment back at the 1.18.0 version and push its file
   (`git show a76451e:apps-script/Resolutions27.js`).

With only the page back, sign-ups still close by themselves, the emails keep their new words and nothing on the
sheet is lost; remote people just can't say how they want their shirt. With the backend back too:
`registration_close` does nothing, so set `registration_open` to FALSE by hand after January 17; sizes above
2XL are offered again; a sign-up sent again after a lost answer is told the email is taken; and
`questions-resend`, `chargeList`, `questionsUnsent` and the remote shirt lists are gone. The two columns, what's
in them and the setting can stay: 1.18.0 ignores them, and they're picked up again when 1.19.0 is back.

**1.18.0 (phone numbers) deploy order:** suites green; `dev/install-backend.js`, diff, push, version,
deploy; check the version; `setup`, once, at a quiet time (it adds the Phone column after Email, so
everything to its right moves over one, and nobody can sign up or save while it runs); push the front
end. The setup goes before the page: until the column is there, a number would be dropped without a word.
**All of it on one day, the page out by 11:45 PM Mountain:** from `RES27_PHONE_SINCE` (12/23/2026) on,
1.18.0 turns away every sign-up from the page before it, and reloading can't help until the new one is
out. If it won't make it, move that date first, to the day after the page goes out (and the dates in
`tests/phone.test.js` and under [Phone numbers](#phone-numbers)).

**Rolling 1.18.0 back:** the backend first (point the deployment back at the 1.17.0 version and push its
file, `git show 74d3f1e:apps-script/Resolutions27.js`), then revert the front end. In between, the 1.13.0
page still signs people up, but the numbers they type aren't kept. Never the page first or alone: 1.18.0
refuses every sign-up from a page with no phone box. (To put back only the page, move
`RES27_PHONE_SINCE` later and deploy the backend with it first.) The column and its numbers can stay.

**1.17.0 (Cropped Muscle Tank, sizes by blank) deploy order:** suites green; `dev/install-backend.js`,
diff, push, version, deploy; check the version; push the front end; `gym-set native "T-Shirt Only" TRUE`.
No `setup`: there are no new settings or columns. The backend goes first: it decides the sizes, and the
1.12.0 page shows the third style only once the backend takes it. Push the page right after the backend:
until then the 1.11 page shows the two styles it knows, and one opened before the deploy keeps its old
sizes (an XS T-Shirt is turned down on the last step, with the sizes there are), while one opened after it
lists S to 4XL at a T-Shirts-only gym too (4XL is turned down there). **Rolling it back:** point the deployment back at the 1.16.0 version
and push its file (`git show da8e91a:apps-script/Resolutions27.js`); the 1.12.0 page can stay and goes
back to two styles. The sheet keeps anyone's Cropped Muscle Tank, but the app calls it a T-Shirt until
1.17.0 is back.

**1.16.0 (assistant coaches) deploy order:** suites green; `dev/install-backend.js`, diff, push,
version, deploy; check the version; `setup`, once, at a quiet time (it adds the Assistant Coaches
column, and nobody can sign up or save while it runs); `gym-set ironview "Assistant Coaches"`; push the
front end. The 1.10 pages people still have open keep the plain cards. **Rolling it back:** point the
deployment back at the 1.15.0 version and push its file (`git show
df211ee:apps-script/Resolutions27.js`). The column can stay, and so can the 1.11.0 front end: with no
assistants from the backend its cards are the plain ones.

**1.15.0 (skill work days) deploy order:** suites green; `dev/install-backend.js`, diff, push, version,
deploy; check the version; push the front end. (The backend goes first: 1.14.0 has skill work on every
day and doesn't keep the days picked on the 1.10.0 page.) No `setup`: there are no new settings or
columns. The 1.9 pages people still have open work with it: skill work shows on its days, and saving
there never loses the skill days. Everyone who tracks skill work gets Tue and Fri until they pick. A
walkthrough account made before the update keeps its old sample days: make a new take to film with.

**Rolling 1.15.0 back:** revert the front end, then point the deployment back at the 1.14.0 version and
push its file (`git show 9371223:apps-script/Resolutions27.js`). Days already saved keep their scores and
answers. 1.14.0 has skill work on every day again, and a Profile save there drops the skill days picked
(back on 1.15.0, those people get Tue and Fri and the card again).

**1.14.0 (finisher and mobility days, habits of their own) deploy order:** suites green;
`dev/install-backend.js`, diff, push, version, deploy; check the version; push the front end. (The
backend goes first: 1.13.0 doesn't keep the days people pick on the 1.9.0 page.) No `setup`: there
are no new settings or columns. The 1.8.0 pages people still have open work with it: finishers and
mobility show on their days, and saving there never loses the days, areas or habits picked on the new
page. Only what's changed there changes (another number of finishers a week gets the usual days for
it). Nothing on the sheet changes until someone saves. A walkthrough account made before the update
keeps its old sample days: make a new take to film with.

**Rolling 1.14.0 back:** revert the front end, then point the deployment back at the 1.13.0 version and
push its file (`git log --oneline -- apps-script/Resolutions27.js` lists 1.13.0's commit under
1.14.0's; `git show <that commit>:apps-script/Resolutions27.js`). Days already saved keep their scores
and answers. But 1.13.0 doesn't know the rest: finishers are a weekly goal again and mobility is on
every day; a Profile save there, even a shirt size, drops the days and areas picked and every habit of
their own after the first (back on 1.14.0, those people get the usual days and the "Pick your days"
card); and it names those habits by their place on the list, so a saved day can show the wrong one.
A 1.9.0 page still open then shows the usual days on the Profile (1.13.0 doesn't send the picked ones),
and a save there from someone whose days were still our guess goes back to 2 finishers a week.
Before Day 1 that only costs people some picks. Once they're checking in, fix it forward instead if
you can.

**1.13.0 (T-Shirts only, the walkthrough) deploy order:** suites green; `dev/install-backend.js`,
diff, push, version, deploy; check the version; `setup`, once, at a quiet time (it adds the T-Shirt Only
column and the `tour_email` setting, and nobody can sign up or save while it runs); push the front end;
wait until people's pages have it (GitHub Pages keeps a page 10 minutes), then `gym-set tulsa "T-Shirt
Only" TRUE`; and type the address in the `tour_email` row of the Settings tab (`live.js setting` would
run all of `setup` again). A 1.7 page still open offers Tulsa the tank, and the backend then tells them to
go back and choose a T-Shirt size. **Rolling it back:** point the deployment back at version 87 and
push its file (`git show 144e5bb:apps-script/Resolutions27.js`): Tulsa gets the tank back, and a
walkthrough account is an ordinary Test account. The 1.8.0 front end works with 1.12.0, so it can stay.

**1.12.0 (junk sign-ups) deploy order:** suites green; `dev/install-backend.js`, diff, push, version,
deploy; check the version; push the front end. No `setup`: there are no new settings or columns. The
1.7.0 pages people still have open work with it (a name with a link is refused on their last step).
**Rolling it back:** first `welcome-resend` whoever is held (1.11.0 can't list or send them). Then
point the deployment back at version 86 and push its file (`git show
00aa7d2:apps-script/Resolutions27.js`). The 1.7.1 front end works with 1.11.0, so it can stay.

**1.11.0 (card links for spouses, gym owners, included add-ons) deploy order:** suites green;
`dev/install-backend.js`, diff, push, version, deploy; `setup` (adds Spouse Card URL); push the front
end. Then wait until people's pages have it (GitHub Pages keeps a page 10 minutes) before the data
that needs it: Iron View's two card links and Pay Note, and `addons-load` with the included InBody
scans (a 1.6 page would show those with a button, though the backend drops a request for one). The
owners' Contact Emails work with either version.

**Rolling 1.11.0 back,** in this order: clear Iron View's Card URL and Spouse Card URL (1.10.1 gives
card payers on the $49.50 price no link, and the $99 ones a page with two prices on it and no word
about which, and its `gym-set` doesn't know Spouse Card URL); `addons-load` the list from before
(`content/private/addons-2027.2026-12-08.json`: 1.10.1 would give the included scans a Request it
button); point the deployment back at version 85 and push its file (`git show
16b193f:apps-script/Resolutions27.js`); revert the front-end commits after 16b193f. Leave Member Price
and the Pay Links alone: 1.10.1 uses both.

**1.10.0 (pay links, one-team gyms, add-ons) deploy order:**

1. All suites green (unit, e2e, email-cli, endbeta-cli).
2. `node dev/install-backend.js`, check the hyrox folder against what's live (`clasp pull` into a
   scratch copy and diff), `clasp push`, `clasp create-version`, `clasp update-deployment` (above);
   `…/exec?action=res27Health` says 1.10.0.
3. `node dev/live.js setup`, at a quiet time (it adds the Gyms tab's Pay Link, Pay Note and One
   Team, Participants' Add-ons, and the Add-ons and Add-on Requests tabs).
4. Push the front end.
5. Check each gym's page without submitting a sign-up.
6. For each gym that takes the $99 in its PushPress: its Pay Link (and Downtown's Pay Note), check
   with the gym, then its Member Price 99 (`gym-set`, in that order: see [Pay links](#pay-links-pushpress)).
7. One Team at downtown, okc, norman and native; Tulsa's Coaches "Nolan, Alex, Jon, Espy".
8. `node dev/live.js addons-load content/private/addons-2027.json --dry`, then without `--dry`.
9. `node dev/live.js summary`: anyone who signed up at one of those gyms before its Pay Link (the
   one OKC sign-up so far, on 12/8/2026) shows on `priceCheck`: Kevin's call.

**Rolling 1.10.0 back:** point the deployment back at the 1.9.1 version and push the 1.9.1 file
(the hourly email runs the pushed code); revert the front-end commit; clear Member Price at the
gyms with a Pay Link (1.9.1 doesn't know Pay Links, so it would promise those members a charge to
their gym account); use the 1.9.1 `dev/live.js` (this one's `setup` refuses a 1.9 backend).

**While the daily email's trigger is on** (`email-triggers on`, from January): the hourly run uses
the project's latest **pushed** code, not the deployed version. So every `clasp push` from the
hyrox folder changes the next run's emails at once, before `create-version` or
`update-deployment`, and including pushes made for the other Koda pages in that folder. Push
Resolutions27.js only as part of a full release (push, version, deploy, setup in one go), and to
roll the email back, push the old file too: rolling the deployment back alone doesn't.

The deployment id above is the hyrox web app every Koda sign-up page calls, so check the
other files in that folder match what's live before pushing (`clasp pull` into a scratch copy
and diff).

Admin requests are POSTs to the web app with `{"type":"res27","action":"…","key":"<hyrox admin key>"}`:
`adminSetup` (creates or repairs the sheet; pass `days` to seed an empty Days tab, `settings` to set
values), `adminSeedDays` (`days`, `overwrite: true` to replace), `adminSummary` (counts, shirt sizes,
unpaid remote people, test accounts, per-gym counts), `adminSetType` (`email`, `participantType`:
Member/Remote/Test), `adminPurgeTests` (every Test account, or just `email`), `adminSetGym`,
`adminGymSet`, `adminEmailPreview`, `adminEmailSend`, `adminEmailTriggers`, and (1.10.0)
`adminAddOns` (`rows`, `dryRun`), `adminAddOnList`, `adminAddOnResend` (`dryRun`, or `keys`: the
list's) and `adminAddOnTest` (`gym`, `addOn`), and (1.12.0) `adminWelcomeResend` (`dryRun`, or `ids`:
the list's). `dev/live.js` wraps all of these.

**1.8.0 (six gyms) deploy order.** The editor only asks for permissions the code already in the
project uses, so 1.8.0 has to be pushed before Kevin can approve them, and made live only after:

1. `node dev/install-backend.js` (copies Resolutions27.js into the hyrox folder).
2. `clasp push` **only**. The live web app is pinned to a version, so nothing changes yet.
3. Reload the script editor, pick `res27AuthorizeEmail` and Run, then on Google's screen tick
   **Select all** and Allow (both new permissions: leaving either unticked breaks the web app). It
   should return "Email permissions are on".
4. `clasp create-version "res27: …"`, then `clasp update-deployment … -V <n> -d "res27: …"` (above).
5. Check that `…/exec?action=res27Health` says 1.8.0.
6. `node dev/live.js setup` (adds the Gyms tab, the Gym column after Type and the Daily Email column
   after Welcome Email, and fills blank Gym cells with Iron View). Then `node dev/live.js gyms` and
   check Iron View's line shows `Venmo @kevin-schuetz-5`.
7. Push the front end.

If 1.8.0 is ever made live before step 3, every Koda page on the hyrox web app answers
"Authorization is required…" (and `live.js` says "Not JSON"): run `res27AuthorizeEmail` in the
editor and Allow; no new deployment is needed.

A page cached from before 1.8.0 (an open tab, a phone that hasn't reloaded) can still sign people
up after the deploy: its sign-ups send no gym, so they're Iron View's, the only gym that page knew.
