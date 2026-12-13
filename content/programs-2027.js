// Koda Resolutions 2027: six weeks of finishers and mobility (Kevin, 12/10/2026: "help me build the mobility
// work and finishers"), from his own past Resolutions finishers and his Fix Shoulder Pain and Fix Knee Pain programs.
// dev/build-programs.js turns this into assets/programs.js for the app, without from, ask, clock and sec.
// Finishers: three a week. A = upper body, B = legs / full body, C = core and bodyweight (the same for everyone).
// `clock` is only for check.js: how long the work takes a typical member, in seconds.
const V = {
  bench: ['Dumbbell bench press', 'VmB1G1K7v94'],
  saRow: ['Single-arm row', 'ma__uqUlYmE'],
  bandRow: ['Band row', 'VtLxvPDGYlE'],
  dbRow: ['Dumbbell bent-over row', '6TSP1TRMUzs'],
  splitSquat: ['Split squat, back foot up', 'uODWo4YqbT8'],
  rdl: ['Romanian deadlift', 'FQKfr1YDhEk'],
  slRdl: ['Single-leg Romanian deadlift', '-B7v7IAtPso'],
  altV: ['Alternating V-up', 'dFVjNxRREKk'],
  twist: ['Russian twist', '7XUglHKRyMo'],
  legLift: ['Leg lift over a kettlebell', 'EvleorZT7wU'],
  swing: ['Russian swing', '8C56NDNZ1i4'],
  burpee: ['Burpee', 'TU8QYVW0gDU'],
  arnold: ['Seated Arnold press', 'qkdcQIWTLB4'],
  pressDown: ['Band press-down', 'z6Rw0As2sms'],
  stagRdl: ['Staggered-stance Romanian deadlift', '5lgbgXyuJ50'],
  thrust: ['Hip thrust', 'hg9MMvd-MY8'],
  slBridge: ['Single-leg glute bridge', '3NXv0Nany-Q'],
  pushPress: ['Dumbbell push press', 'HOnv9PkxhMw'],
  palmsUpRow: ['Palms-up barbell row', 'mTQ_qg37MJk'],
  ringRow: ['Ring row', 'NJJVacuovEA'],
  hammer: ['Hammer curl', 'EdWCF9-ZAJI'],
  goblet: ['Goblet squat', 'FwsA7UvgF4E'],
  devil: ['Devil’s press', '_-iCGodEZNo'],
  tPush: ['T push-up', 'NW86tPhCWTc'],
  pullApart: ['Band pull-apart', '1lQdu_U4AAI'],
  taps: ['Plank shoulder tap', 'qGVomxz_QAc'],
  dbDead: ['Dumbbell deadlift', 'JNpUNRPQkAk'],
  stepUp: ['Dumbbell step-up', '8apVstrFT4Y'],
  boxStep: ['Box step-up', 'SthDMCPC7ro'],
  hangKnee: ['Strict hanging knees-to-chest', '_r4RMHlYMCw'],
  bodySaw: ['Plank body saw', 'EqGVH1qHzwU'],
  tuckUp: ['Tuck-up', 'obVuc0wZoss'],
  bandCurl: ['Band curl', 'YZhnV2UX_EQ'],
  lungePulse: ['Goblet lunge pulse', 'dJsFG_-vT64'],
};

const REST = 'Rest until the next round';

const finishers = {
  // ---------- Muscle Gain and Performance ----------
  strength: {
    1: {
      A: { name: 'Press and row', focus: 'Chest and back', format: 'Every 3:00 for 5 rounds', min: 15,
        gym: ['8–10 heavy dumbbell bench presses', '8–10 single-arm dumbbell rows, each arm', REST],
        how: 'Pick weights that make the last 2 reps hard. Write down your weights and reps to beat in week 6.',
        easier: 'Go lighter, or stop after 3 rounds.',
        home: ['10–15 slow push-ups, hands on a counter if you need it', '12–15 band rows, or 10 backpack rows each arm', REST],
        videos: ['bench', 'saRow', 'bandRow'], from: '2021 and 2022, week 1 Finisher #2 and #3', clock: { every: 180, rounds: 5, work: 110 } },
      B: { name: 'Split squat and hinge', focus: 'Legs and glutes', format: 'Every 3:30 for 4 rounds', min: 14,
        gym: ['8 split squats each leg, back foot on a bench, dumbbells in your hands', '10–12 dumbbell Romanian deadlifts', REST],
        how: 'Pick weights to keep for all 4 rounds: last 2 reps hard, back flat. Write down your weights and reps to beat in week 6.',
        easier: 'Back foot on the floor and no weight.',
        home: ['8–10 split squats each leg, back foot on a couch, 3 seconds down', '8 single-leg Romanian deadlifts each leg, one hand on a wall', REST],
        videos: ['splitSquat', 'rdl', 'slRdl'], from: '2022 and 2023, week 6 Finisher #2', clock: { every: 210, rounds: 4, work: 125 } },
    },
    2: {
      A: { name: 'Arnold press and press-down', focus: 'Shoulders and triceps', format: 'Every 3:00 for 5 rounds', min: 15,
        gym: ['8–12 heavy seated dumbbell Arnold presses', '12–15 band triceps press-downs', REST],
        how: 'On both moves, stop when you have about 1 good rep left.',
        easier: 'Lighter dumbbells with your palms facing each other, or 3 rounds.',
        home: ['8–12 pike push-ups (hips high, head toward the floor), or 12–15 band or backpack shoulder presses', '10–15 close-grip push-ups, hands on a counter if you need it', REST],
        videos: ['arnold', 'pressDown'], from: '2023, week 2 Finisher #2', clock: { every: 180, rounds: 5, work: 95 } },
      B: { name: 'Hinge and hip thrust', focus: 'Hamstrings and glutes', format: '3 rounds, resting 1 minute after each move', min: 13,
        gym: ['10 staggered-stance dumbbell Romanian deadlifts each leg', 'Rest 1 minute', '8 heavy barbell hip thrusts, holding 2 seconds at the top', 'Rest 1 minute'],
        how: 'At the gym, set up your hip thrust before you start. Add weight only if you can still hold the top.',
        easier: 'Hip thrusts with one dumbbell across your hips, or no weight.',
        home: ['10 staggered-stance Romanian deadlifts each leg with a loaded backpack', 'Rest 1 minute', '12 single-leg glute bridges each leg', 'Rest 1 minute'],
        videos: ['stagRdl', 'thrust', 'slBridge'], from: '2023, week 2 Finisher #3', clock: { rounds: 3, parts: [70, 60, 45, 60], setup: 90 } },
    },
    3: {
      A: { name: 'Row, row, curl', focus: 'Back and biceps', format: 'Every 3:00 for 4 rounds', min: 12,
        gym: ['8–10 heavy bent-over barbell rows, palms up', '10–12 ring rows', '10–12 dumbbell hammer curls', REST],
        how: 'Keep your back flat on the rows. If it rounds, take weight off.',
        easier: 'Single-arm dumbbell rows with your free hand on a bench, and stand more upright for the ring rows.',
        home: ['12–15 band rows with a 1-second squeeze', '10 backpack rows each arm', '15 band curls', REST],
        videos: ['palmsUpRow', 'ringRow', 'hammer', 'bandRow', 'bandCurl'], from: '2022, week 4 Finisher #2', clock: { every: 180, rounds: 4, work: 115 } },
      B: { name: 'Slow leg burner', focus: 'Quads and glutes', format: '3 rounds, resting 1 minute after each move', min: 13,
        gym: ['10 split squats each leg, back foot on a bench, dumbbells in your hands', 'Rest 1 minute', '15–20 goblet squats with your heels on small plates, 2 seconds down and 2 seconds up', 'Rest 1 minute'],
        how: 'Go as heavy as you can without pausing between reps. This one is meant to burn.',
        easier: '8 split squats each leg with no weight and your back foot on the floor, and goblet squats to a box with your heels flat.',
        home: ['10 split squats each leg, back foot on a couch, holding a loaded backpack', 'Rest 1 minute', '20 slow squats holding a backpack, 2 seconds down and 2 seconds up', 'Rest 1 minute'],
        videos: ['splitSquat', 'goblet'], from: '2023, week 3 Finisher #3', clock: { rounds: 3, parts: [75, 60, 78, 60], setup: 0 } },
    },
    4: {
      A: { name: 'Chest burnout', focus: 'Chest, triceps and upper back', format: 'Every 3:30 for 4 rounds', min: 14,
        gym: ['30 seconds of dumbbell bench press, flat or incline', 'Rest 15 seconds', '20 seconds of T push-ups, or regular push-ups', 'Rest 15 seconds', '20 seconds of band pull-aparts', REST],
        how: 'At the gym, use dumbbells you can press for the full 30 seconds without stopping (50/35 lb or lighter).',
        easier: 'Light dumbbells, and push-ups with your hands on a box.',
        home: ['30 seconds of push-ups, hands on a counter if you need it', 'Rest 15 seconds', '20 seconds of plank shoulder taps', 'Rest 15 seconds', '20 seconds of band pull-aparts, or lie face down and lift both arms in a Y', REST],
        videos: ['bench', 'tPush', 'pullApart', 'taps'], from: '2023, week 4 and 2024, week 5', clock: { every: 210, rounds: 4, work: 105 } },
      B: { name: 'Deadlift and step-up', focus: 'Whole leg', format: 'Two parts, 14 minutes', min: 14,
        gym: ['Every 2:00 for 4 sets: 8 heavy deadlifts with dumbbells, kettlebells or a barbell', 'Then every minute for 6 minutes: 30 seconds of step-ups with a heavy dumbbell at your chest, switching legs every rep'],
        how: 'Deadlifts: a tough weight with perfect form, every set.',
        easier: 'Start the weights up on plates, and do the step-ups on a lower box with no weight.',
        home: ['Every 2:00 for 4 sets: 15 slow Romanian deadlifts with a loaded backpack', 'Then every minute for 6 minutes: 30 seconds of step-ups on the bottom stair, or step-back lunges, switching legs every rep'],
        videos: ['dbDead', 'stepUp', 'rdl'], from: '2022, week 2 Finisher #3, with dumbbells or kettlebells as options', clock: { total: 840 } },
    },
    5: {
      A: { name: 'Pull-up, press, curl', focus: 'Back, shoulders and biceps', format: 'Every 3:00 for 5 rounds', min: 15,
        gym: ['5 strict pull-ups, in the hardest version you can do well', '8–10 dumbbell strict presses', '15–20 band curls', REST],
        how: 'At the gym, add weight to the pull-ups or use a band, whichever makes 5 hard.',
        easier: '8–10 ring rows in place of the pull-ups.',
        home: ['12–15 band rows, or 10 backpack rows each arm', '8–12 pike push-ups (hips high, head toward the floor), or 12–15 band or backpack shoulder presses', '15–20 band curls', REST],
        videos: ['ringRow', 'bandCurl', 'bandRow'], from: '2022, week 6 Finisher #3 and 2024, week 5', clock: { every: 180, rounds: 5, work: 110 } },
      B: { name: 'Goblet lunge burner', focus: 'Quads and glutes', format: '5 rounds: 30 seconds of each move, resting 30 seconds after each', min: 15,
        gym: ['Goblet lunge pulses, left leg forward (35/26 lb)', 'Goblet lunge pulses, right leg forward', 'Goblet squats'],
        how: 'Pulses: stay low in the lunge and move up and down a few inches. Same weight all the way through.',
        easier: 'Step-back lunges with no weight in place of the pulses, or 3 rounds.',
        home: ['Lunge pulses holding a backpack, left leg forward', 'Lunge pulses holding a backpack, right leg forward', 'Squats holding the backpack'],
        videos: ['lungePulse', 'goblet'], from: '2021 to 2023, week 6 Finisher #2', clock: { total: 900 } },
    },
  },

  // ---------- Fat Loss and General Health ----------
  lean: {
    1: {
      A: { name: 'Rows and machine', focus: 'Back and engine', format: 'Every 2:00 for 7 rounds, no rest between rounds', min: 14,
        gym: ['15 bent-over dumbbell rows (35/20 lb)', 'Row, bike or ski for the rest of the 2 minutes'],
        how: 'Hold one strong pace. Write down your machine and total calories (at home, your move and reps in round 7) to beat in week 6.',
        easier: '10 rows with light dumbbells, an easy machine pace, or 5 rounds.',
        home: ['15 band rows, or 15 backpack rows', 'Jump rope, high knees or step-ups on the bottom stair for the rest of the 2 minutes'],
        videos: ['dbRow', 'bandRow'], from: '2021 and 2022, week 1 Finisher #2', clock: { total: 840 } },
      B: { name: 'Swings, cals, burpees', focus: 'Full body', format: 'As many rounds as you can in 12 minutes', min: 12,
        gym: ['15 Russian kettlebell swings (53/35 lb)', '12 calories on the ski, rower or bike', '6 burpees'],
        how: 'Stay steady from start to finish. Write down your machine, rounds and reps to beat in week 6.',
        easier: 'Lighter swings (35/18 lb) or kettlebell deadlifts, 8 calories, and step back into your burpees.',
        home: ['20 glute bridges (on your back, lift your hips)', '40 mountain climbers', '6 burpees'],
        videos: ['swing', 'burpee'], from: '2022, week 1 Finisher #3', clock: { total: 720 } },
    },
    2: {
      A: { name: 'Press, cals, sit-ups', focus: 'Shoulders, engine and core', format: 'Every 2:00 for 6 rounds, no rest between rounds', min: 12,
        gym: ['10 dumbbell push presses (35/20 lb)', '10/8 calories on any machine', 'Sit-ups for the rest of the 2 minutes'],
        how: 'Score: total sit-ups.',
        easier: 'Lighter dumbbells and 8/6 calories.',
        home: ['10 band or backpack push presses', '40 seconds of jump rope, high knees or step-ups on the bottom stair', 'Sit-ups for the rest of the 2 minutes'],
        videos: ['pushPress'], from: '2024, week 1', clock: { total: 720 } },
      B: { name: 'Slam, row, lunge', focus: 'Full body', format: 'As many rounds as you can in 12 minutes', min: 12,
        gym: ['12 slam balls (30/20 lb)', '250/200 m row, or 1 minute on any machine', '20 walking lunges (10 each leg)'],
        how: 'Pick a pace where you never have to stop.',
        easier: 'A lighter ball, a 150 m row and 10 step-back lunges. At home, 5 burpees.',
        home: ['10 burpees', '20 step-back lunges (10 each leg)', '30 seconds of high knees'],
        videos: ['burpee'], from: '2021 to 2023, week 2 Finisher #3', clock: { total: 720 } },
    },
    3: {
      A: { name: 'Bench and burpees', focus: 'Chest and engine', format: 'Every 3:00 for 5 rounds', min: 15,
        gym: ['15 dumbbell bench presses', '5 burpees', 'Easy bike, row or ski until the next round'],
        how: 'Use dumbbells you can press 15 times without stopping. Go hard on the first two moves, then easy until the next round.',
        easier: '10 presses, and step back into your burpees.',
        home: ['10–15 push-ups, hands on a counter if you need it', '5 burpees', 'Walk or march in place until the next round'],
        videos: ['bench', 'burpee'], from: '2021 and 2022, week 3 Finisher #2', clock: { every: 180, rounds: 5, work: 70 } },
      B: { name: 'Squat and devil’s press', focus: 'Full body', format: '3 minutes on, 1 minute off, 4 times', min: 15,
        gym: ['15 goblet squats (35/20 lb)', '10 devil’s presses with the same dumbbell, switching arms every rep', '8 calories on any machine'],
        how: 'Keep going round until the 3 minutes are up. Start back at the squats each time and try to match your first rep count.',
        easier: '10 squats, and 6 step-back burpees with no weight in place of the devil’s presses.',
        home: ['15 squats holding a backpack', '8 burpees', '30 seconds of high knees'],
        videos: ['goblet', 'devil'], from: '2021 and 2022, week 3 Finisher #3', clock: { total: 900 } },
    },
    4: {
      A: { name: 'Rows and burpees', focus: 'Back and engine', format: 'Every 3:00 for 5 rounds', min: 15,
        gym: ['30 seconds of bent-over rows with a light barbell or dumbbells, as many good reps as you can', '8–10 burpees', 'Easy bike, row or ski until the next round'],
        how: 'Score: total rows.',
        easier: 'Light dumbbells and 5 burpees, stepping back.',
        home: ['30 seconds of band or backpack rows', '8–10 burpees', 'Walk or march in place until the next round'],
        videos: ['dbRow', 'burpee', 'bandRow'], from: '2021 and 2022, week 4 Finisher #2', clock: { every: 180, rounds: 5, work: 85 } },
      B: { name: 'Three big rounds', focus: 'Full body', format: 'Every 5:00 for 3 rounds', min: 15,
        gym: ['300 m row, or 1 minute on any machine', '20 Russian kettlebell swings (53/35 lb)', '12 box step-ups (6 each leg), or 12 box jumps, stepping back down', REST],
        how: 'Score: your slowest round, so don’t go all out on the first one.',
        easier: 'A 200 m row, lighter swings or kettlebell deadlifts, and a lower box.',
        home: ['1 minute of jump rope or high knees', '20 glute bridges (on your back, lift your hips)', '12 step-ups on the bottom stair (6 each leg), or step-back lunges', '5 burpees', REST],
        videos: ['swing', 'boxStep'], from: '2021 and 2022, week 4 Finisher #3', clock: { every: 300, rounds: 3, work: 190 } },
    },
    5: {
      A: { name: '12 minutes for calories', focus: 'Shoulders and engine', format: '12 minutes, with presses every 2 minutes', min: 12,
        gym: ['Start with 15 seated dumbbell Arnold presses (35/20 lb or lighter), then do 15 more every 2 minutes', 'In between, row, bike or ski for as many calories as you can'],
        how: 'Score: total calories (at home, total presses). Choose dumbbells you can press 15 times without stopping.',
        easier: '10 presses with light dumbbells, palms facing each other, and a steady pace.',
        home: ['Start with 12–15 band or backpack shoulder presses, then do 12–15 more every 2 minutes', 'In between, do step-ups on the bottom stair, jump rope or fast walking'],
        videos: ['arnold'], from: '2023, week 2 Finisher #2', clock: { total: 720 } },
      B: { name: 'Bike, lunge, push-up', focus: 'Full body', format: '3 minutes on, 1 minute off, 4 times', min: 15,
        gym: ['16/12 calories on the bike, or any machine', '20 walking lunges (10 each leg)', '10 push-ups', 'Back on the machine until the 3 minutes are up'],
        how: 'Score: the extra calories (at home, burpees) you get at the end of each round.',
        easier: '12/9 calories, 10 lunges, and push-ups with your hands on a box.',
        home: ['45 seconds of high knees or jump rope', '20 step-back lunges (10 each leg)', '10 push-ups', 'Burpees until the 3 minutes are up'],
        videos: ['burpee'], from: '2024, week 4', clock: { total: 900 } },
    },
  },

  // ---------- Core and bodyweight: the same for everyone ----------
  core: {
    1: { name: 'Core EMOM', focus: 'Core', format: '15-minute EMOM, 5 times through', min: 15,
      gym: ['Minute 1: 30 seconds of alternating V-ups', 'Minute 2: 30 seconds of Russian twists with a light kettlebell', 'Minute 3: 30 seconds of seated leg lifts over a kettlebell'],
      how: 'Work 30 seconds, rest 30 seconds. Write down your total V-ups to beat in week 6.',
      easier: 'Bend your knees on the V-ups, drop the weight on the twists, and lift one leg at a time.',
      home: ['Minute 1: 30 seconds of alternating V-ups', 'Minute 2: 30 seconds of Russian twists, no weight needed', 'Minute 3: 30 seconds of seated leg lifts over a water bottle'],
      videos: ['altV', 'twist', 'legLift'], from: '2023, week 1 Finisher #1', clock: { total: 900 } },
    2: { name: 'Tens', focus: 'Core and chest', format: 'As many rounds as you can in 10 minutes', min: 10,
      gym: ['10 sit-ups', '10 alternating V-ups', '10 push-ups'],
      how: 'Score: rounds and reps.',
      easier: '6 of each, with bent knees on the V-ups and your hands on a box for the push-ups.',
      home: ['10 sit-ups', '10 alternating V-ups', '10 push-ups'],
      videos: ['altV'], from: '2022 and 2023, week 2 Finisher #1', clock: { total: 600 } },
    3: { name: 'Three Tabatas', focus: 'Core and bodyweight', format: 'Three 4-minute Tabatas, 1 minute between them', min: 14,
      gym: ['Tabata 1: sit-ups and V-ups', 'Tabata 2: push-ups and mountain climbers', 'Tabata 3: jump lunges and squat jumps'],
      how: 'Go 20 seconds, rest 10, and switch moves every time.',
      easier: 'Step-back lunges and air squats in place of the jumps, and bent knees on the V-ups.',
      home: ['Tabata 1: sit-ups and V-ups', 'Tabata 2: push-ups and mountain climbers', 'Tabata 3: jump lunges and squat jumps'],
      videos: [], from: '2023, week 4 Finisher #1', clock: { total: 840 } },
    4: { name: 'Slow and strict', focus: 'Core', format: '12-minute EMOM, 3 times through', min: 12,
      gym: ['Minute 1: strict hanging knees-to-chest, slow on the way down', 'Minute 2: plank body saw with your feet in the rings, 3 seconds each way', 'Minute 3: 20 alternating V-ups', 'Minute 4: rest'],
      how: 'At the gym, hang the rings just off the floor before you start. Stop at 40 seconds in minutes 1 and 2.',
      easier: 'Lying knee tucks, a regular plank, and 10 V-ups with bent knees.',
      home: ['Minute 1: tuck-ups, slow on the way down', 'Minute 2: body saw in socks on a smooth floor, or a plank', 'Minute 3: 20 alternating V-ups', 'Minute 4: rest'],
      videos: ['hangKnee', 'bodySaw', 'altV', 'tuckUp'], from: '2024, week 4', clock: { total: 720 } },
    5: { name: 'Squat, push-up, pull-up', focus: 'Bodyweight', format: '3 minutes on, 1 minute off, 4 times', min: 15,
      gym: ['10 air squats', '8 push-ups', '6 pull-ups or ring rows'],
      how: 'Keep going round until the 3 minutes are up. Start back at the first move each time and try to beat your last rep count.',
      easier: 'Squats to a bench, push-ups with your hands on a box, and ring rows.',
      home: ['12 band rows or backpack rows', '10 air squats', '8 push-ups'],
      videos: ['ringRow', 'bandRow'], from: '2021 to 2023, week 6 Finisher #1', clock: { total: 900 } },
  },
};

const tracks = {
  strength: { label: 'Muscle Gain and Performance', goals: ['muscle', 'performance'] },
  lean: { label: 'Fat Loss and General Health', goals: ['fatloss', 'health'] },
};

// ---------- Mobility ----------
// Every session goes in three steps (Kevin, 12/13/2026: "make each day of mobility follow this framework: soft tissue
// work to mobilize the tissue first, then stretches to get into a new position, then using the new position under
// load"). Each drill's `part` says which: 'soft' (one drill, first), 'stretch' (one or two) and 'load' (one, last).
// No drill says who should skip it (Kevin, 12/13: "remove all of these types of comments: Skip this one if your
// shoulder has ever popped out of place or you’ve had shoulder surgery"): the pain line at the top covers everyone.
const MV = {
  // A weeks
  tRoll: ['Upper back roll', 'RNgZ0XNzD0k'],
  tExt: ['Backbends over the roller', 'uzWOECAhsAM'],
  sideRot: ['Side-lying rotation', 'ItnKYGGUWNU'],
  powell: ['Powell raise', 'BxK60HYw760'],
  lats: ['Lat roll', 'ht2_L4wGH4w'],
  wing: ['Chicken wing', '378W8yC9mnQ'],
  bandIR: ['Banded shoulder stretch', '7k5iLE1x7SU'],
  dbER: ['Dumbbell external rotation', 'g8_WmUr_ybM'],
  ballPec: ['Ball on the chest', 'dHwBlD-uABo'],
  ballTrap: ['Ball by the shoulder blade', '4-BijFQb4_I'],
  bretzel: ['Bretzel', 'uPLkECewRUs'],
  waiter: ['Waiter’s walk', 'wzEPS0-uU8Q'],
  quadRoll: ['Quad roll', 'cv57kA6rktc'],
  itRoll: ['Outer thigh roll', 'w4GnEJaUQX8'],
  openers: ['3 hip openers', 'O7uXc-2Bpuk'],
  splitSquat: V.splitSquat,
  psoas: ['Ball on the hip flexor', 'nIJWMCQGeAs'],
  bandHip: ['Banded hip stretches', '2cwCzPIXK20'],
  slBridge: V.slBridge,
  ballGlute: ['Ball under the glute', 'FbNdwhWJTlk'],
  pigeon: ['Elevated pigeon', 'Ah1NGD5meGQ'],
  bandHipIR: ['Banded hip rotation', 'rGmWggiav6g'],
  clams: ['Seated banded clamshell', 'QjKyGqrAaP4'],
  hamRoll: ['Hamstring roll', 'UtGRLosmUug'],
  elephant: ['Elephant walk', 'cxGfrD9_Uzs'],
  lyingHam: ['Lying hamstring stretch', 'PaqH3eV3xkk'],
  jeff: ['Jefferson curl', 'kto7wVtmXac'],
  hamBar: ['Barbell hamstring smash', 'NkNRP9gMrOc'],
  seatedHam: ['Seated hamstring stretch', 'I-nhmnzTJn0'],
  door: ['Doorway stretch', 'YJ9MjdWC2aE'],
  dbRdl: ['Dumbbell Romanian deadlift', 'mpg_qmBdmxc'],
  calf: ['Calf smash', 'ek9T-QrwMBc'],
  bandAnkle: ['Banded ankle stretch', 'D8RdaHyOAME'],
  calfRaise: ['Calf raise on a plate', '_m1KWTxHAwE'],
  footRoll: ['Roller under the foot', 'BZEgqilQ044'],
  ankle2: ['Two ankle stretches', '7hrTiJIqvr4'],
  bandRock: ['Banded ankle rock', '1IzC-6uDqSE'],
  gobletHold: ['Goblet squat hold', 'erafWsJ21Xw'],
  // B weeks
  barRoll: ['Barbell roll-out', 'nGhc_HOVRqw'],
  bandLat: ['Banded lat stretch', 'oInW21AHHXU'],
  prayer: ['Elevated prayer stretch', 'frGZ1Atk2vw'],
  ytw: ['Band Y, T and W', 'TGxxHEivBsk'],
  dblBall: ['Two balls under the upper back', 'kMr8FkLldKs'],
  doorPec: ['Doorway chest stretch', 'Dmm8_S23I74'],
  needle: ['Thread the needle', 'TSHjwy0IE_g'],
  pullApart: V.pullApart,
  ballShoulder: ['Ball under the back of the shoulder', 'Hks1W_a62Kw'],
  bandRoutine: ['Banded stretch routine', 'kEc41vJdl0c'],
  arnold: V.arnold,
  quadSmash: ['Barbell quad smash', '7SDrsGZVI_w'],
  wgs: ['World’s greatest stretch', '-CiWQ2IvY34'],
  quadSide: ['Side-lying quad stretch', 'AP7J-foKtPw'],
  lungePulse: V.lungePulse,
  gluteRoll: ['Glute roll', 'hte5i_qa6UY'],
  rockBack: ['Inner thigh rock-back', 'GGBZknpG5mA'],
  fig4: ['Figure-4 stretch', '20oj5K0ee6k'],
  cossackFree: ['Cossack squat', 'sFnwqhbOMu0'],
  cossack: ['Assisted Cossack squat', 'P2rVFn2DfxQ'],
  tfl: ['Ball on the front of the hip', 'vAjW1ipmxIE'],
  hipCARs: ['Hip circles on hands and knees', '9hmX3xwrUh0'],
  h9090: ['90/90 stretch', 'BTMYVwRihiU'],
  kb9090: ['90/90 kettlebell flow', 'D2ThOWxGbSI'],
  hamBall: ['Ball under the hamstring', 'wnwB1D-lj1o'],
  lungeHam: ['Lunge to hamstring stretch', 'WSgCZBoPMDo'],
  pike: ['Seated pike stretch', '6JSB2y2lOKM'],
  bandGM: ['Banded good morning', 'F3LM8_pbw1g'],
  addRoll: ['Inner thigh roll', 'swGbSruHmL0'],
  toeSquat: ['Toe touch to squat', 'awLc73ajzF8'],
  straddle: ['Standing straddle stretch', 'vWw2ISphDP4'],
  slRdl: V.slRdl,
  calfRoll: ['Calf roll', 'nZZe9ai7Vvw'],
  calfWall: ['Wall calf stretch', 'y01ri_43G50'],
  ankleCAR: ['Ankle circles', 'AMTX0Bv6l78'],
  kotCalf: ['Bent-knee calf raise', '0F347Sbd458'],
  tibBall: ['Ball on the shin', 'ada_m2eKpKY'],
  shin: ['Kneeling shin stretch', 'IDeiMRF2NWk'],
  toeStretch: ['Kneeling toe stretch', 'h6_fPW2G2rk'],
  tibRaise: ['Toe raise', 'nn0avIe473A'],
};

// Each area has A weeks (1, 3 and 5) and B weeks (2, 4 and 6), each with its own moves (Kevin, 12/13/2026: "have the
// mobility work change movements every week. It can alternate between an A week and B week"). Two areas on the same
// day come from the same list (A or B) and can land on any pair of its sessions, so no move (by name or demo video)
// is in two areas' A lists, or two areas' B lists.
const mobility = {
  shoulders: {
    label: 'Shoulders and upper back', from: 'Your Fix Shoulder Pain program, now with its strength moves as the load step (Powell raises, dumbbell external rotations, the waiter’s walk and band Y-T-Ws). Changed: a banded stretch replaces voodoo flossing, the Bretzel is 3 minutes, not 6, and the rig rotation stretch (it had no video), the arm circles, the band retractions and the scap pull-ups are out. B weeks: your barbell roll-out and Banded Stretch Routine videos, soft tissue and stretches from your TrueCoach library, and band pull-aparts and the Arnold press from the finishers',
    test: 'Lie on your side with your knees bent and stacked. Open your top arm to the floor behind you. How close does that shoulder get? Check both sides.',
    A: [
      { name: 'Roll, rotate, raise', min: 9, drills: [
        { part: 'soft', name: 'Foam roll your upper back', dose: '1 minute', how: 'Lie back with the roller across your upper back and your hands behind your head. Roll slowly up and down between your shoulder blades. Stay off your lower back.', home: 'Lean on a firm ball against a wall.', videos: ['tRoll'], sec: 75 },
        { part: 'stretch', name: 'Backbends over the roller', dose: '1 minute', how: 'Roller across your upper back, hands behind your head, abs tight. Bend back over it, not from your lower back. After a few reps, move it a little higher.', home: 'A tightly rolled towel works.', videos: ['tExt'], sec: 75 },
        { part: 'stretch', name: 'Side-lying rotations', dose: '2 sets of 10 each side', how: 'Lie on your side with your knees bent and stacked. Open your top arm to the floor behind you and follow it with your eyes.', videos: ['sideRot'], sec: 150 },
        { part: 'load', name: 'Powell raises', dose: '2 sets of 10 each arm, light', how: 'Lie on your side, propped on your bottom forearm, with a light dumbbell on the floor in front of you. Keep your top arm straight and raise the weight until your arm points at the ceiling, then take 3 seconds to lower it.', home: 'Use a water bottle or a can of soup.', videos: ['powell'], sec: 185 },
      ] },
      { name: 'Lats and rotation', min: 10, drills: [
        { part: 'soft', name: 'Foam roll your lats', dose: '1 minute each side', how: 'Lie on your side with the roller just below your armpit and your arm overhead. Roll slowly.', home: 'Use a firm ball against a wall.', videos: ['lats'], sec: 130 },
        { part: 'stretch', name: 'Chicken wing', dose: '3 sets of 5 each side', how: 'Kneel and sit back toward your heels, one forearm on the floor and the other hand behind your head. Turn that elbow up to the ceiling, a little further each set.', videos: ['wing'], sec: 150 },
        { part: 'stretch', name: 'Banded shoulder stretch', dose: '45 seconds each arm', how: 'Loop a band on the rig at waist height, face away and hold it behind your back. Step forward until you feel a gentle stretch.', home: 'Hold a towel behind your back and pull up gently with your top hand.', videos: ['bandIR'], sec: 105 },
        { part: 'load', name: 'Dumbbell external rotations', dose: '2 sets of 10 each arm, light', how: 'Sit on the floor with one knee up and rest that elbow on it, upper arm level with your shoulder and a light dumbbell in your hand. Keep the elbow still and turn the weight up until your forearm points straight up, then take 3 seconds to lower it.', home: 'Use a water bottle or a can of soup.', videos: ['dbER'], sec: 175 },
      ] },
      { name: 'Ball, Bretzel, carry', min: 10, drills: [
        { part: 'soft', name: 'Lacrosse ball on the wall', dose: '45 seconds high on your chest and 45 seconds by your shoulder blade, each side', how: 'Just enough pressure that you can still relax into it. Stay off the bone.', home: 'Any firm ball works.', videos: ['ballPec', 'ballTrap'], sec: 195 },
        { part: 'stretch', name: 'Bretzel', dose: '90 seconds each side', how: 'Lie on your side. Bring your top knee toward your chest and hold it on the floor with your bottom hand. With your top hand or a towel, hold your bottom foot behind you. Slowly turn your top shoulder back toward the floor.', videos: ['bretzel'], sec: 200 },
        { part: 'load', name: 'Waiter’s walk', dose: '2 walks of 30 seconds each arm', how: 'Press a light kettlebell straight overhead and lock your arm, biceps by your ear and ribs down. Walk slowly, then switch arms.', home: 'Hold a full water jug overhead.', videos: ['waiter'], sec: 150 },
      ] },
    ],
    B: [
      { name: 'Reach overhead', min: 10, drills: [
        { part: 'soft', name: 'Barbell roll-out', dose: '1 minute each arm', how: 'Rack a bar at chest height. Rest your forearm on it, then your biceps, then your triceps, and roll slowly.', home: 'Use a foam roller or a ball on a counter.', videos: ['barRoll'], sec: 130 },
        { part: 'stretch', name: 'Banded lat stretch', dose: '1 minute each arm', how: 'Loop a band on the rig above your head and hold it with one hand. Step back and push your hips back until that arm is overhead and you feel it down your side.', home: 'Hold a door frame or the edge of a counter and push your hips back.', videos: ['bandLat'], sec: 135 },
        { part: 'stretch', name: 'Elevated prayer stretch', dose: '3 holds of 30 seconds', how: 'Kneel facing a bench or box with your elbows on it and your hands together behind your head. Sit your hips back and let your chest sink toward the floor.', home: 'Use a sturdy chair (no wheels) or the edge of a couch.', videos: ['prayer'], sec: 110 },
        { part: 'load', name: 'Band Y-T-Ws', dose: '2 sets of 5 of each letter', how: 'Face a light band anchored at chest height, an end in each hand and your arms straight. Raise your arms up and out into a Y, then straight out to the sides into a T, then bend your elbows and pull them down into a W. Squeeze your shoulder blades back on each one.', home: 'Lie face down and lift your arms into each letter, thumbs up.', videos: ['ytw'], sec: 150 },
      ] },
      { name: 'Open the chest', min: 9, drills: [
        { part: 'soft', name: 'Two balls under your upper back', dose: '1 minute', how: 'Put two tennis or lacrosse balls in a sock, or tape them together. Lie on your back with your knees bent and the balls at the top of your upper back, one on each side of your spine. Cross your arms over your chest and do small, slow crunches.', videos: ['dblBall'], sec: 90 },
        { part: 'stretch', name: 'Doorway chest stretch', dose: '1 minute each side', how: 'Put your hand up high on a rig post or door frame. Step through and turn your chest away until you feel it across your chest. Halfway through, move your hand down to shoulder height, arm straight.', videos: ['doorPec'], sec: 135 },
        { part: 'stretch', name: 'Thread the needle', dose: '2 sets of 8 each side', how: 'On hands and knees, slide one arm under your body, palm up, until that shoulder rests on the floor. Pause, then come back up.', videos: ['needle'], sec: 150 },
        { part: 'load', name: 'Band pull-aparts', dose: '2 sets of 15', how: 'Hold a light band in front of your chest with straight arms, hands about shoulder-width apart. Pull it apart until it touches your chest, squeezing your shoulder blades together, then let it back slowly.', home: 'No band? Lie face down and lift your arms out to the sides, thumbs up.', videos: ['pullApart'], sec: 100 },
      ] },
      { name: 'Ball, band, press', min: 9, drills: [
        { part: 'soft', name: 'Ball under the back of your shoulder', dose: '1 minute each side', how: 'Lie on your back, knees bent, with a lacrosse ball under the back of one shoulder. Put that arm out to the side with the elbow bent, and slowly turn your hand down toward your hips and back up toward your head.', home: 'Any firm ball works.', videos: ['ballShoulder'], sec: 130 },
        { part: 'stretch', name: 'Banded stretch routine', dose: 'Follow the video once (about 3½ minutes)', how: 'Loop a band on the rig and follow along: hold the band with your arm overhead or out in front, then step, lunge or push your hips away until you feel the pull. Breathe in each position.', home: 'No band? Hold a door frame and lean away the same way.', videos: ['bandRoutine'], sec: 220 },
        { part: 'load', name: 'Seated Arnold press', dose: '2 sets of 10, light', how: 'Sit tall with a light dumbbell in each hand at your shoulders, palms facing you. Press up as you turn your palms forward, finish with your arms by your ears, then lower slowly the same way.', home: 'Use water bottles or cans of soup.', videos: ['arnold'], sec: 120 },
      ] },
    ],
  },
  hips: {
    label: 'Hips and quads', from: 'Your Fix Knee Pain program, now with a load step: its clam shells, and split squats and single-leg glute bridges from the finishers. Changed: no voodoo flossing or hip airplanes, the hip flexor ball is 2 minutes, not 6, the hip openers and banded stretches are 45 seconds a position, the seated hip switches are out, and Jefferson curls, DB RDLs, banded good mornings and single-leg RDLs moved to Hamstrings. B weeks: soft tissue, stretches and a kettlebell 90/90 flow from your TrueCoach library, and goblet lunge pulses from the finishers',
    test: 'Kneel on a pad with one shin up a wall and your other foot flat in front. How tall can you get your chest? Check both sides.',
    A: [
      { name: 'Roll, open, split squat', min: 10, drills: [
        { part: 'soft', name: 'Foam roll the front and outside of your thighs', dose: '1 minute each leg', how: 'Lie face down with the roller under your thighs and roll slowly from your hips to just above your knees. Then turn a little onto your side to roll the outside.', home: 'Use a rolling pin.', videos: ['quadRoll', 'itRoll'], sec: 130 },
        { part: 'stretch', name: '3 hip openers', dose: '45 seconds each side in each position', how: 'Position 1: split stance with a straight back leg. Position 2: bottom of a lunge, back knee on a pad. Position 3: couch stretch, knee on the pad, back foot up on a couch or box. Squeeze the back glute in all three.', videos: ['openers'], sec: 300 },
        { part: 'load', name: 'Split squats, back foot up', dose: '2 sets of 5 each leg, slow', how: 'Back foot on a bench or box behind you. Hold the rig or a wall with one hand if you need it. Take 3 seconds to lower until your back knee is just above a pad, chest tall, and squeeze your back glute before you stand. Bodyweight, or light dumbbells once it’s easy.', home: 'Put your back foot on a couch, or a sturdy chair against a wall, and hold a counter.', videos: ['splitSquat'], sec: 140 },
      ] },
      { name: 'Hip flexors and bands', min: 11, drills: [
        { part: 'soft', name: 'Ball on the hip flexor', dose: '1 minute each side', how: 'Lie face down with a slam ball just inside the front of your hip bone. Breathe and let your weight sink in. A softball is more intense. Feel a pulse? Move the ball a little out, toward your hip bone. Tingling? Ease off.', home: 'Use a rolled towel or a firm pillow.', videos: ['psoas'], sec: 135 },
        { part: 'stretch', name: 'Banded hip stretches', dose: '45 seconds each side in each position', how: 'Follow the video, band high on your thigh. Position 1: hands on the floor, bend and straighten that knee. Position 2: low pigeon. Position 3: one knee down, one arm overhead.', home: 'Same three positions without the band.', videos: ['bandHip'], sec: 300 },
        { part: 'load', name: 'Single-leg glute bridges', dose: '2 sets of 8 each leg', how: 'Lie on your back with one knee bent, foot flat near your glutes, and your other foot off the floor. Push through that heel to lift your hips, squeeze for 2 seconds at the top, and lower slowly.', videos: ['slBridge'], sec: 180 },
      ] },
      { name: 'Hip rotation', min: 9, drills: [
        { part: 'soft', name: 'Ball under your glute', dose: '1 minute each side', how: 'Sit with a lacrosse ball under one glute and cross that ankle over your other knee. Lean into that side and roll slowly, stopping on the tight spots.', home: 'Any firm ball works.', videos: ['ballGlute'], sec: 130 },
        { part: 'stretch', name: 'Elevated pigeon', dose: '2 sets of 30 seconds each side', how: 'Rest one shin across a bench or box in front of you, get your chest tall, then lean forward from your hips.', home: 'Use a couch or the edge of a bed.', videos: ['pigeon'], sec: 160 },
        { part: 'stretch', name: 'Banded hip rotation stretch', dose: '45 seconds each side', how: 'Follow the video: on hands and knees with the band high on one thigh, brace that foot out to the side against the rig and lean your hips toward it.', home: 'Same position without the band, foot against a wall.', videos: ['bandHipIR'], sec: 115 },
        { part: 'load', name: 'Seated banded clamshells', dose: '2 sets of 15', how: 'Sit on the floor with your knees bent, feet together and a mini band just above your knees. Push your knees apart against the band, pause, then let them come back slowly.', home: 'No band? Push your knees out against your hands for 5 seconds at a time.', videos: ['clams'], sec: 100 },
      ] },
    ],
    B: [
      { name: 'Lunge and quads', min: 9, drills: [
        { part: 'soft', name: 'Barbell quad smash', dose: '1 minute each leg', how: 'Sit on the floor with your legs straight and slowly roll an empty barbell up and down the front of one thigh, pressing down with your hands. Pause on the tight spots.', home: 'Use a rolling pin.', videos: ['quadSmash'], sec: 130 },
        { part: 'stretch', name: 'World’s greatest stretch', dose: '4 slow reps each side', how: 'Step into a long lunge with both hands on the floor inside your front foot. Sink your hips, then turn toward your front knee and reach the arm on that side up to the ceiling, eyes on your hand. Hand back down and repeat. Floor too far? Put your back knee down, or your hands on a box.', videos: ['wgs'], sec: 120 },
        { part: 'stretch', name: 'Side-lying quad stretch', dose: '45 seconds each side', how: 'Lie on your side and hold your top ankle. Pull that heel toward your glute with your knees together, then squeeze your glute to feel it in the front of your hip.', home: 'Can’t reach your ankle? Loop a towel or strap around it.', videos: ['quadSide'], sec: 105 },
        { part: 'load', name: 'Goblet lunge pulses', dose: '2 sets of 10 each leg', how: 'Hold a light dumbbell or kettlebell at your chest. Step into a long lunge, lower until your back knee is just above the floor, and pulse up and down a few inches. Chest tall, back glute squeezed.', home: 'Hold a loaded backpack, or no weight.', videos: ['lungePulse'], sec: 150 },
      ] },
      { name: 'Glutes and groin', min: 9, drills: [
        { part: 'soft', name: 'Foam roll your glutes', dose: '1 minute each side', how: 'Sit on the roller and lean onto one glute. Roll slowly and stop on the tight spots. For more, cross that ankle over your other knee.', home: 'Use a firm ball.', videos: ['gluteRoll'], sec: 130 },
        { part: 'stretch', name: 'Inner thigh rock-backs', dose: '2 sets of 8 each side', how: 'On hands and knees, straighten one leg out to the side with that foot flat. Rock your hips back toward your heels, then forward again, a little further each rep.', videos: ['rockBack'], sec: 120 },
        { part: 'stretch', name: 'Figure-4 stretch', dose: '45 seconds each side', how: 'Lie on your back and cross one ankle over your other knee. Hold behind that other thigh and pull it toward your chest.', videos: ['fig4'], sec: 105 },
        { part: 'load', name: 'Cossack squats', dose: '2 sets of 5 each side', how: 'Feet wide, toes turned out a little. Sit down toward one heel, keeping it flat, while your other leg stays straight with its toes up. Push back to the middle and switch. Hold the rig if you need help, or a light kettlebell at your chest once it’s easy.', home: 'Hold a counter or a door frame, or a loaded backpack at your chest.', videos: ['cossackFree', 'cossack'], sec: 150 },
      ] },
      { name: 'Circles and 90/90', min: 9, drills: [
        { part: 'soft', name: 'Ball on the front of your hip', dose: '1 minute each side', how: 'Lean on a wall with a lacrosse ball between the wall and the front corner of your hip, just below the bony point. Make small circles and stop on the tight spots.', home: 'Any firm ball works.', videos: ['tfl'], sec: 130 },
        { part: 'stretch', name: 'Hip circles on hands and knees', dose: '3 slow circles each way, each side', how: 'On hands and knees, lift one knee and draw the biggest, slowest circle you can with it. Keep your back and the rest of your body still, then go the other way.', videos: ['hipCARs'], sec: 100 },
        { part: 'stretch', name: '90/90 stretch', dose: '45 seconds each side', how: 'Sit with your front leg bent at 90 degrees in front of you and your back leg bent at 90 degrees behind you. Sit tall, then lean your chest forward over your front shin.', videos: ['h9090'], sec: 105 },
        { part: 'load', name: '90/90 kettlebell flow', dose: '2 sets of 6 switches', how: 'Sit in the 90/90 position, chest tall, holding a light kettlebell at your chest. Turn both knees to the other side to switch, then lift your hips up toward kneeling and sit back down. Follow the video, slow and smooth.', home: 'Hold a loaded backpack or a full water jug.', videos: ['kb9090'], sec: 150 },
      ] },
    ],
  },
  hamstrings: {
    label: 'Hamstrings', from: 'New: soft tissue and stretches from your TrueCoach library, with load moves from your Fix Knee Pain program (Jefferson curls, DB RDLs, banded good mornings and single-leg RDLs). Your banded hip video stays in Hips, so a hips + hamstrings day doesn’t do the same floss twice. B weeks: other moves from the same library',
    test: 'Lie on your back and lift one leg with the knee straight. How close to straight up does it get? Check both sides.',
    A: [
      { name: 'Roll, stretch, curl', min: 10, drills: [
        { part: 'soft', name: 'Foam roll your hamstrings', dose: '1 minute each leg', how: 'Sit on the roller and roll slowly from your glutes to just above the knee.', home: 'Use a rolling pin, or a firm ball on a hard chair.', videos: ['hamRoll'], sec: 125 },
        { part: 'stretch', name: 'Elephant walks', dose: '2 sets of 20 steps', how: 'Hands on the floor or a low box. Straighten one knee, then the other.', videos: ['elephant'], sec: 110 },
        { part: 'stretch', name: 'Lying hamstring stretch', dose: '1 minute each leg', how: 'Lie on your back with a band or strap around one foot. Pull that leg up and slowly straighten the knee.', home: 'A belt or towel works.', videos: ['lyingHam'], sec: 135 },
        { part: 'load', name: 'Jefferson curls', dose: '2 sets of 6 to 8 slow reps, light', how: 'Stand on the floor, not on a box, with straight knees, holding nothing or a 5 or 10 lb plate. Roll down for 3 seconds, one bone at a time, then take 3 seconds to roll back up. Range over weight: go only as low as you can control. Feels easy? Go a little lower or slower, and keep it to 10 lb or less.', home: 'Hold a heavy book, or nothing.', videos: ['jeff'], sec: 150 },
      ] },
      { name: 'Smash, stretch, hinge', min: 10, drills: [
        { part: 'soft', name: 'Barbell hamstring smash', dose: '1 minute each leg', how: 'Rack a bar at about hip height. Stand between the uprights and sit the back of one thigh on the bar, never out past the hooks, hands on the bar. Slowly bend and straighten that knee, then shift to a new spot.', home: 'Sit on a hard chair with a firm ball under your hamstring.', videos: ['hamBar'], sec: 130 },
        { part: 'stretch', name: 'Seated hamstring stretch', dose: '1 minute each leg', how: 'Sit on the edge of a box with one leg straight out in front, heel down and toes up. Sit tall and lean forward from your hips until you feel it.', home: 'Sit on the edge of a chair.', videos: ['seatedHam'], sec: 135 },
        { part: 'stretch', name: 'Doorway stretch', dose: '1 minute each leg', how: 'Lie beside a post or door frame with one heel up on it and the other leg flat. Scoot closer as it eases.', videos: ['door'], sec: 135 },
        { part: 'load', name: 'Dumbbell Romanian deadlifts', dose: '2 sets of 10, slow', how: 'Hold light dumbbells in front of your thighs. Soften your knees and push your hips back, sliding the weights down your legs with a flat back until you feel your hamstrings, then stand tall. Take 3 seconds on the way down.', home: 'Hold a loaded backpack or water jugs.', videos: ['dbRdl'], sec: 120 },
      ] },
    ],
    B: [
      { name: 'Ball, lunge, good morning', min: 9, drills: [
        { part: 'soft', name: 'Ball under your hamstring', dose: '1 minute each leg', how: 'Sit on a box with a lacrosse ball under one hamstring. Slowly straighten and bend that knee, then move the ball and repeat. Keep it above the back of your knee.', home: 'Sit on a hard chair.', videos: ['hamBall'], sec: 130 },
        { part: 'stretch', name: 'Lunge to hamstring stretch', dose: '2 sets of 6 each side', how: 'Step into a lunge with your hands on the floor. Shift your hips back and straighten your front leg until you feel your hamstring, then bend back into the lunge. Floor too far? Put your back knee down on a pad, or your hands on a box.', videos: ['lungeHam'], sec: 150 },
        { part: 'stretch', name: 'Seated pike stretch', dose: '2 holds of 45 seconds', how: 'Sit with your legs straight out together, toes up. Sit tall, then lean forward from your hips and reach toward your toes.', videos: ['pike'], sec: 110 },
        { part: 'load', name: 'Banded good mornings', dose: '2 sets of 12', how: 'Stand on a band with your feet hip-width and loop the other end behind your neck, across your upper back. Soften your knees and push your hips back with a flat back until you feel your hamstrings, then drive your hips forward to stand tall.', home: 'No band? Hands behind your head, same move.', videos: ['bandGM'], sec: 110 },
      ] },
      { name: 'Roll, fold, straddle', min: 10, drills: [
        { part: 'soft', name: 'Foam roll your inner thighs', dose: '1 minute each leg', how: 'Lie face down and bring one knee out to the side with the inside of that thigh on the roller. Roll slowly from above your knee toward your groin.', home: 'Use a rolling pin.', videos: ['addRoll'], sec: 130 },
        { part: 'stretch', name: 'Toe touch to squat', dose: '2 sets of 8', how: 'Stand with your feet hip-width and hold your toes, bending your knees as much as you need. Drop into a squat, then lift your hips and straighten your legs as far as you can while you still hold on.', videos: ['toeSquat'], sec: 110 },
        { part: 'stretch', name: 'Standing straddle stretch', dose: '2 holds of 45 seconds', how: 'Stand with your feet wide and your toes forward. Push your hips back, lean forward with a long back and reach your hands toward the floor. Breathe, and come up slowly.', videos: ['straddle'], sec: 120 },
        { part: 'load', name: 'Single-leg Romanian deadlifts', dose: '2 sets of 6 each leg, slow', how: 'Hold a light dumbbell in the hand opposite your standing leg. Soften that knee and reach the weight toward the floor as your other leg goes straight back, hips square, until you feel your hamstring. Stand back up slowly. Hold the rig with your free hand if you need it.', home: 'One hand on a wall, holding a water jug or nothing.', videos: ['slRdl'], sec: 150 },
      ] },
    ],
  },
  ankles: {
    label: 'Ankles and calves', from: 'New: your own banded ankle video and moves from your TrueCoach library, with calf raises, a goblet squat hold and toe raises as the load step. B weeks: other moves from your TrueCoach library',
    test: 'Face a wall and touch one knee to it with that heel down. How far from the wall can your toes be? Check both sides.',
    A: [
      { name: 'Smash, stretch, raise', min: 9, drills: [
        { part: 'soft', name: 'Calf smash', dose: '1 minute each leg', how: 'Sit with a lacrosse ball under your calf. Roll slowly and stop on the tight spots.', home: 'A foam roller or any firm ball works.', videos: ['calf'], sec: 130 },
        { part: 'stretch', name: 'Banded ankle stretch', dose: '90 seconds each side', how: 'Put a low band around the front of your ankle and step away from the rig. Squat, or kneel on your other knee, and push the knee of the banded leg over your toes, heel down.', home: 'Do it without the band.', videos: ['bandAnkle'], sec: 215 },
        { part: 'load', name: 'Calf raises on a plate', dose: '2 sets of 12, slow', how: 'Stand with the balls of your feet on a plate and your heels hanging off, holding the rig for balance. Rise all the way onto your toes, then take 3 seconds to lower your heels as far as they go.', home: 'Use the edge of a stair, holding the rail.', videos: ['calfRaise'], sec: 130 },
      ] },
      { name: 'Foot, rock, squat', min: 9, drills: [
        { part: 'soft', name: 'Roll the bottom of your foot', dose: '1 minute each foot', how: 'Stand and roll one foot slowly over a foam roller or lacrosse ball, heel to toes. Hold the rig for balance and press down as much as feels good.', home: 'A tennis ball or a water bottle works. Hold a counter, or sit.', videos: ['footRoll'], sec: 130 },
        { part: 'stretch', name: 'Toes-up ankle stretch', dose: '1 minute each side', how: 'Kneel on one knee with your front toes up on a small plate. Push that front knee over your toes for 30 seconds. Then stand, toes still up and heel down, and lean forward with that leg straight for 30.', home: 'Use a thick book.', videos: ['ankle2'], sec: 135 },
        { part: 'stretch', name: 'Banded ankle rocks', dose: '45 seconds each side', how: 'Same kneeling position, now with your front foot flat and a low band around the front of that ankle, pulling back. Rock your knee forward and back, heel down.', home: 'Do it without the band.', videos: ['bandRock'], sec: 115 },
        { part: 'load', name: 'Goblet squat hold', dose: '2 holds of 45 seconds', how: 'Hold a light kettlebell at your chest and sit into your deepest squat, heels down. Use your elbows to nudge your knees out over your toes, and shift slowly side to side.', home: 'Hold a loaded backpack or a full water jug.', videos: ['gobletHold'], sec: 120 },
      ] },
    ],
    B: [
      { name: 'Calf and circles', min: 10, drills: [
        { part: 'soft', name: 'Foam roll your calves', dose: '1 minute each leg', how: 'Sit with the roller under one calf and your other foot on the floor. Roll slowly from your ankle to just below your knee, turning your leg in and out. For more pressure, stack your other leg on top.', home: 'Use a rolling pin.', videos: ['calfRoll'], sec: 130 },
        { part: 'stretch', name: 'Wall calf stretch', dose: '30 seconds knee straight, then 30 seconds knee bent, each side', how: 'Hands on a wall, one foot back with that heel down and toes forward. Keep the back knee straight and lean in. Then bend that knee a little, heel still down, to feel it lower in the calf.', videos: ['calfWall'], sec: 140 },
        { part: 'stretch', name: 'Ankle circles', dose: '5 slow circles each way, each foot', how: 'Sit and hold your shin still. Draw the biggest, slowest circle you can with your toes, then go the other way.', videos: ['ankleCAR'], sec: 110 },
        { part: 'load', name: 'Bent-knee calf raises', dose: '2 sets of 10 each leg', how: 'Stand on one foot, holding the rig, and bend that knee so it’s forward over your toes. Keep it bent as you rise onto your toes, then take 3 seconds to lower.', home: 'Hold a counter or a wall.', videos: ['kotCalf'], sec: 175 },
      ] },
      { name: 'Shins and toes', min: 9, drills: [
        { part: 'soft', name: 'Ball on your shin', dose: '1 minute each leg', how: 'On hands and knees, put a lacrosse ball under one shin, just to the outside of the bone. Shift some weight onto it and roll slowly from below your knee toward your ankle. Or sit on a box, cross that ankle over your other knee and roll the ball down the outside of your shin with your hand.', home: 'Any firm ball works.', videos: ['tibBall'], sec: 130 },
        { part: 'stretch', name: 'Kneeling shin stretch', dose: '3 holds of 30 seconds', how: 'Kneel with the tops of your feet flat on the floor and sit back on your heels. Lean back on your hands to feel more down the front of your shins. Kneeling hurts your knees? Stand instead, holding the rig or a wall: put the tops of your toes on the floor behind you, foot pointed, and gently press that ankle toward the floor for 45 seconds. Then the other foot.', videos: ['shin'], sec: 110 },
        { part: 'stretch', name: 'Kneeling toe stretch', dose: '3 holds of 30 seconds', how: 'Kneel with your toes tucked under and sit back toward your heels. Too much? Take some weight in your hands. Kneeling hurts your knees? Stand instead, holding the rig or a wall: step one foot back onto the ball of your foot, toes bent back and heel up, and gently bend that knee toward the floor for 45 seconds. Then the other foot.', videos: ['toeStretch'], sec: 110 },
        { part: 'load', name: 'Toe raises', dose: '2 sets of 15', how: 'Stand tall, or lean your back on a wall with your heels a foot out. Keep your heels down and lift your toes as high as you can, then lower them slowly.', videos: ['tibRaise'], sec: 100 },
      ] },
    ],
  },
};

// One line that changes every two weeks (an A week, then a B week), so the work keeps moving forward.
const focus = {
  1: 'Three steps each time: loosen the tissue, stretch into a new position, then use that position under a light load. Stretch to about 5 out of 10 and breathe slowly.',
  2: 'Three steps each time: loosen the tissue, stretch into a new position, then use that position under a light load. Stretch to about 5 out of 10 and breathe slowly.',
  3: 'On any stretch you hold, gently tense the muscle you’re stretching for 5 seconds, relax, then ease a little deeper. Do that 2 or 3 times. Load step feels easy? Add a little weight, use a stronger band or go slower.',
  4: 'On any stretch you hold, gently tense the muscle you’re stretching for 5 seconds, relax, then ease a little deeper. Do that 2 or 3 times. Load step feels easy? Add a little weight, use a stronger band or go slower.',
  5: 'On any stretch you hold, spend the last 15 seconds moving slowly in and out of your deepest comfortable position.',
  6: 'On any stretch you hold, spend the last 15 seconds moving slowly in and out of your deepest comfortable position.',
};
const painLine = 'Best done warm, after class or your finisher. If anything hurts, pinches or tingles, ease off or skip it today.';

// Lines that only go with some workouts. at: 'top' (above the workout), 'warmup' (small, right above the
// moves) or 'easier' (right under Easier). The rest narrows it down: tracks, weeks, days of the challenge, slots, and place ('home' = only when At home is picked).
const lines = [
  { on: 'finisher', at: 'top', days: [1, 41], text: 'Do your tester first. This finisher can wait a day or two and still count.' },
  { on: 'finisher', at: 'top', weeks: [6], text: 'Same workout as week 1. Find what you wrote down and beat it. Missed week 1? Go by feel today.' },
  { on: 'finisher', at: 'warmup', text: 'Not coming from class? Warm up for 3 minutes first. A burn is fine, but pain or dizziness means stop.' },
  { on: 'finisher', at: 'easier', weeks: [1, 2, 3, 4, 6], slots: ['C'], text: 'Bad back, pregnant or a new baby? Swap the ab moves for bird dogs: on hands and knees, reach one arm and the opposite leg.' },
  { on: 'finisher', at: 'easier', tracks: ['lean'], weeks: [2], slots: ['A'], text: 'Bad back, pregnant or a new baby? Swap the ab moves for bird dogs: on hands and knees, reach one arm and the opposite leg.' },
  { on: 'finisher', at: 'easier', tracks: ['lean'], slots: ['A', 'B'], place: 'home', text: 'No jumping today? Swap jump rope or high knees for fast marching. Step back into any burpees and skip the jump at the top.' },
  { on: 'finisher', at: 'easier', tracks: ['strength'], slots: ['A', 'B'], place: 'home', text: 'Too easy? Slow down, add reps or fill a backpack until the last 2 reps are hard.' },
];

// (The functions below go into assets/programs.js as they are, so they're written for older phones too.)

// Which finisher lands on the person's nth finisher day of the week (0-based). Week 6 repeats week 1, to beat it
// (Kevin, 12/13/2026: "put the retests in week 6 and still have them try to beat their scores"): the line above
// (weeks: [6]) says so in place of "Write down ...". One a week gets A in weeks 1 and 3 and B in weeks 2, 4 and 5
// (3 of each), and week 6 is week 1's A again, the one they did.
function finisherFor(track, week, nth, perWeek) {
  var w = week === 6 ? 1 : week;
  var slot = perWeek === 3 ? ['A', 'B', 'C'][nth] : perWeek === 2 ? ['A', 'B'][nth] : w % 2 && week !== 5 ? 'A' : 'B';
  var f = slot === 'C' ? finishers.core[w] : finishers[track] && finishers[track][w] && finishers[track][w][slot];
  return f ? Object.assign({ slot: slot, repeat: week === 6 }, f, week === 6 ? { how: f.how.split(' Write down')[0] } : null) : null;
}
// Which mobility session: odd weeks from the area's A list, even weeks from its B list. Within each, keep going
// through the list in order, A week after A week (and B week after B week).
function mobilityFor(area, week, nth, perWeek) {
  var a = mobility[area];
  var list = a && (week % 2 ? a.A : a.B);
  return list && list.length ? list[(Math.floor((week - 1) / 2) * perWeek + nth) % list.length] : null;
}
// The extra lines for a workout: where is { day, week, track, slot, place }.
function linesFor(on, at, where) {
  var has = function (list, v) {
    return !list || list.indexOf(v) >= 0;
  };
  var x = where || {};
  return lines.filter(function (l) {
    return l.on === on && l.at === at && has(l.tracks, x.track) && has(l.weeks, x.week) && has(l.days, x.day) && has(l.slots, x.slot) && (!l.place || l.place === x.place);
  }).map(function (l) {
    return l.text;
  });
}

if (typeof module !== 'undefined') module.exports = { V, MV, finishers, tracks, mobility, focus, painLine, lines, finisherFor, mobilityFor, linesFor };
