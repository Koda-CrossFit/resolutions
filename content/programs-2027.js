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
const MV = {
  barRoll: ['Barbell roll-out', 'nGhc_HOVRqw'],
  tRoll: ['Upper back roll', 'RNgZ0XNzD0k'],
  tExt: ['Backbends over the roller', 'uzWOECAhsAM'],
  sideRot: ['Side-lying rotation', 'ItnKYGGUWNU'],
  lats: ['Lat roll', 'ht2_L4wGH4w'],
  wing: ['Chicken wing', '378W8yC9mnQ'],
  bandIR: ['Banded shoulder stretch', '7k5iLE1x7SU'],
  ballPec: ['Ball on the chest', 'dHwBlD-uABo'],
  ballTrap: ['Ball by the shoulder blade', '4-BijFQb4_I'],
  bretzel: ['Bretzel', 'uPLkECewRUs'],
  circles: ['Side-lying arm circle', 'QvYBdXSndPU'],
  itRoll: ['Outer thigh roll', 'w4GnEJaUQX8'],
  addRoll: ['Inner thigh roll', 'swGbSruHmL0'],
  gluteRoll: ['Glute roll', 'hte5i_qa6UY'],
  openers: ['3 hip openers', 'O7uXc-2Bpuk'],
  psoas: ['Ball on the hip flexor', 'nIJWMCQGeAs'],
  bandHip: ['Banded hip stretches', '2cwCzPIXK20'],
  hipIR: ['Seated hip switch', 'vfk-srdrPxw'],
  pigeon: ['Elevated pigeon', 'Ah1NGD5meGQ'],
  bandHipIR: ['Banded hip rotation', 'rGmWggiav6g'],
  elephant: ['Elephant walk', 'cxGfrD9_Uzs'],
  lyingHam: ['Lying hamstring stretch', 'PaqH3eV3xkk'],
  jeff: ['Jefferson curl', 'kto7wVtmXac'],
  hamRoll: ['Hamstring roll', 'UtGRLosmUug'],
  door: ['Doorway stretch', 'YJ9MjdWC2aE'],
  calf: ['Calf smash', 'ek9T-QrwMBc'],
  bandAnkle: ['Banded ankle stretch', 'D8RdaHyOAME'],
  ankle2: ['Two ankle stretches', '7hrTiJIqvr4'],
  bandRock: ['Banded ankle rock', '1IzC-6uDqSE'],
  squatHold: ['Supported squat hold', 'ZYP2WraGcK0'],
  // B weeks (12/13/2026)
  bandLat: ['Banded lat stretch', 'oInW21AHHXU'],
  prayer: ['Elevated prayer stretch', 'frGZ1Atk2vw'],
  wallAngel: ['Wall angel', '2PSxsXqsY6o'],
  doorPec: ['Doorway chest stretch', 'Dmm8_S23I74'],
  needle: ['Thread the needle', 'TSHjwy0IE_g'],
  crossBody: ['Cross-body stretch', 'XMsBC9-vSDs'],
  bandRoutine: ['Banded stretch routine', 'kEc41vJdl0c'],
  passThru: ['PVC pass-through', 'qyEM1zyqoaY'],
  rollerSlide: ['Foam roller wall slide', 'jrr17yGoA2E'],
  wgs: ['World’s greatest stretch', '-CiWQ2IvY34'],
  quadSide: ['Side-lying quad stretch', 'AP7J-foKtPw'],
  fig4: ['Figure-4 stretch', '20oj5K0ee6k'],
  rockBack: ['Inner thigh rock-back', 'GGBZknpG5mA'],
  cossack: ['Assisted Cossack squat', 'P2rVFn2DfxQ'],
  ballGlute: ['Ball under the glute', 'FbNdwhWJTlk'],
  hipCARs: ['Hip circles on hands and knees', '9hmX3xwrUh0'],
  h9090: ['90/90 stretch', 'BTMYVwRihiU'],
  lizard: ['Lizard stretch', 'BSjh9I8xMX4'],
  hamBall: ['Ball under the hamstring', 'wnwB1D-lj1o'],
  lungeHam: ['Lunge to hamstring stretch', 'WSgCZBoPMDo'],
  pike: ['Seated pike stretch', '6JSB2y2lOKM'],
  toeSquat: ['Toe touch to squat', 'awLc73ajzF8'],
  straddle: ['Standing straddle stretch', 'vWw2ISphDP4'],
  seatedHam: ['Seated hamstring stretch', 'I-nhmnzTJn0'],
  footRoll: ['Roller under the foot', 'BZEgqilQ044'],
  calfWall: ['Wall calf stretch', 'y01ri_43G50'],
  shin: ['Kneeling shin stretch', 'IDeiMRF2NWk'],
  toeStretch: ['Kneeling toe stretch', 'h6_fPW2G2rk'],
  ankleCAR: ['Ankle circles', 'AMTX0Bv6l78'],
};

// Each area has A weeks (1, 3 and 5) and B weeks (2, 4 and 6), each with its own stretches (Kevin, 12/13/2026: "have the
// mobility work change movements every week. It can alternate between an A week and B week").
const mobility = {
  shoulders: {
    label: 'Shoulders and upper back', from: 'Your Fix Shoulder Pain program, stretching only. Changed: a banded stretch replaces voodoo flossing, the ball skips the trap, the Bretzel is 4 minutes, not 6, and the rig rotation stretch is out (it had no video). B weeks: your Banded Stretch Routine video and stretches from your TrueCoach library',
    test: 'Lie on your side with your knees bent and stacked. Open your top arm to the floor behind you. How close does that shoulder get? Check both sides.',
    A: [
      { name: 'Roll and rotate', min: 8, drills: [
        { name: 'Barbell roll-out', dose: '1 minute each arm', how: 'Rack a bar at chest height. Rest your forearm on it, then your biceps, then your triceps, and roll slowly.', home: 'Use a foam roller or a ball on a counter.', videos: ['barRoll'], sec: 130 },
        { name: 'Foam roll your upper back', dose: '1 minute of rolling, then 1 minute of backbends', how: 'Hands behind your head, abs tight. Bend back over the roller, not from your lower back.', home: 'A tightly rolled towel works for the backbends.', videos: ['tRoll', 'tExt'], sec: 130 },
        { name: 'Side-lying rotations', dose: '2 sets of 10 each side', how: 'Lie on your side with your knees bent and stacked. Open your top arm to the floor behind you and follow it with your eyes.', videos: ['sideRot'], sec: 150 },
      ] },
      { name: 'Lats and rotation', min: 8, drills: [
        { name: 'Foam roll your lats', dose: '1 minute each side', how: 'Lie on your side with the roller just below your armpit and your arm overhead. Roll slowly.', home: 'Use a firm ball against a wall.', videos: ['lats'], sec: 130 },
        { name: 'Chicken wing', dose: '3 sets of 5 each side', how: 'Kneel and sit back toward your heels, one forearm on the floor and the other hand behind your head. Turn that elbow up to the ceiling, a little further each set.', videos: ['wing'], sec: 150 },
        { name: 'Banded shoulder stretch', dose: '1 minute each arm', how: 'Loop a band on the rig at waist height, face away and hold it behind your back. Step forward until you feel a gentle stretch.', home: 'Hold a towel behind your back and pull up gently with your top hand.', videos: ['bandIR'], sec: 135 },
      ] },
      { name: 'Loosen and open', min: 10, drills: [
        { name: 'Lacrosse ball on the wall', dose: '45 seconds high on your chest and 45 seconds by your shoulder blade, each side', how: 'Just enough pressure that you can still relax into it. Stay off the bone.', home: 'Any firm ball works.', videos: ['ballPec', 'ballTrap'], sec: 195 },
        { name: 'Bretzel', dose: '2 minutes each side', how: 'Lie on your side. Bring your top knee toward your chest and hold it on the floor with your bottom hand. With your top hand or a towel, hold your bottom foot behind you. Slowly turn your top shoulder back toward the floor.', videos: ['bretzel'], sec: 255 },
        { name: 'Side-lying arm circles', dose: '2 sets of 5 each side', how: 'Draw a big, slow circle around your head with your top hand. Reach further every rep.', videos: ['circles'], sec: 110 },
      ] },
    ],
    B: [
      { name: 'Reach overhead', min: 7, drills: [
        { name: 'Banded lat stretch', dose: '1 minute each arm', how: 'Loop a band on the rig above your head and hold it with one hand. Step back and push your hips back until that arm is overhead and you feel it down your side.', home: 'Hold a door frame or the edge of a counter and push your hips back.', videos: ['bandLat'], sec: 135 },
        { name: 'Elevated prayer stretch', dose: '3 holds of 30 seconds', how: 'Kneel facing a bench or box with your elbows on it and your hands together behind your head. Sit your hips back and let your chest sink toward the floor.', home: 'Use a sturdy chair (no wheels) or the edge of a couch.', caution: 'Skip this one if your shoulder has ever popped out of place or you’ve had shoulder surgery.', videos: ['prayer'], sec: 110 },
        { name: 'Wall angels', dose: '2 sets of 10 slow reps', how: 'Stand with your feet a small step from a wall and your back, head and arms against it, elbows bent like a goalpost. Slide your arms up as high as you can while your arms and lower back stay on the wall, then back down.', videos: ['wallAngel'], sec: 120 },
      ] },
      { name: 'Open the chest', min: 8, drills: [
        { name: 'Doorway chest stretch', dose: '1 minute each side', how: 'Put your hand up high on a rig post or door frame. Step through and turn your chest away until you feel it across your chest. Halfway through, move your hand down to shoulder height, arm straight.', caution: 'Skip this one if your shoulder has ever popped out of place or you’ve had shoulder surgery.', videos: ['doorPec'], sec: 135 },
        { name: 'Thread the needle', dose: '2 sets of 8 each side', how: 'On hands and knees, slide one arm under your body, palm up, until that shoulder rests on the floor. Pause, then come back up.', videos: ['needle'], sec: 150 },
        { name: 'Cross-body stretch', dose: '2 holds of 30 seconds each arm', how: 'Bring one arm across your chest and hold it above the elbow with your other hand. Pull it in gently and keep that shoulder down, away from your ear.', videos: ['crossBody'], sec: 140 },
      ] },
      { name: 'Band and wall', min: 8, drills: [
        { name: 'Banded stretch routine', dose: 'Follow the video once (about 3½ minutes)', how: 'Loop a band on the rig and follow along: hold the band with your arm overhead or out in front, then step, lunge or push your hips away until you feel the pull. Breathe in each position.', home: 'No band? Hold a door frame and lean away the same way.', caution: 'Skip any position with a hand or elbow behind your head if your shoulder has ever popped out of place or you’ve had shoulder surgery.', videos: ['bandRoutine'], sec: 220 },
        { name: 'PVC pass-throughs', dose: '2 sets of 10', how: 'Hold a PVC pipe with a wide grip and straight arms. Slowly lift it over your head and behind you, then back. Too tight? Grip wider.', home: 'Use a broomstick, a long towel or a strap.', caution: 'Skip this one if your shoulder has ever popped out of place or you’ve had shoulder surgery.', videos: ['passThru'], sec: 100 },
        { name: 'Foam roller wall slides', dose: '2 sets of 8', how: 'Face a wall with a foam roller under your forearms. Lean in a little and roll it up the wall as your arms reach overhead, then slowly back down.', home: 'Slide your forearms up the wall without the roller.', videos: ['rollerSlide'], sec: 100 },
      ] },
    ],
  },
  hips: {
    label: 'Hips and quads', from: 'Your Fix Knee Pain program, stretching only. Changed: no voodoo flossing or hip airplanes, the hip flexor ball is 3 minutes, not 6, and Jefferson curls moved to Hamstrings. B weeks: stretches from your TrueCoach library',
    test: 'Kneel on a pad with one shin up a wall and your other foot flat in front. How tall can you get your chest? Check both sides.',
    A: [
      { name: 'Roll and open', min: 10, drills: [
        { name: 'Foam roll your legs', dose: '90 seconds each leg', how: 'Front and outside of the thigh, then the inside, then your glutes.', home: 'Use a rolling pin on your thighs and a firm ball under your glutes.', videos: ['itRoll', 'addRoll', 'gluteRoll'], sec: 190 },
        { name: '3 hip openers', dose: '1 minute each side in each position', how: 'Position 1: split stance with a straight back leg. Position 2: bottom of a lunge, back knee on a pad. Position 3: couch stretch, knee on the pad, back foot up on a couch or box. Squeeze the back glute in all three.', videos: ['openers'], sec: 390 },
      ] },
      { name: 'Hip flexors and bands', min: 10, drills: [
        { name: 'Ball on the hip flexor', dose: '90 seconds each side', how: 'Lie face down with a slam ball just inside the front of your hip bone. Breathe and let your weight sink in. A softball is more intense.', home: 'Use a rolled towel or a firm pillow.', caution: 'Skip this one if you’re pregnant, have a hernia, or had a baby or belly surgery in the last year. Stop if you feel tingling or a pulse.', videos: ['psoas'], sec: 195 },
        { name: 'Banded hip stretches', dose: '1 minute each side in each position', how: 'Follow the video, band high on your thigh. Position 1: hands on the floor, bend and straighten that knee. Position 2: low pigeon. Position 3: one knee down, one arm overhead.', home: 'Same three positions without the band.', videos: ['bandHip'], sec: 395 },
      ] },
      { name: 'Hip rotation', min: 9, drills: [
        { name: 'Seated hip switches', dose: '2 sets of 45 seconds', how: 'Sit with your feet wide and your hands behind you, and drop both knees from side to side. Too easy? Take your hands off the floor.', caution: 'Skip this one if you’ve had a hip replacement.', videos: ['hipIR'], sec: 120 },
        { name: 'Elevated pigeon', dose: '2 sets of 30 seconds each side', how: 'Rest one shin across a bench or box in front of you, get your chest tall, then lean forward from your hips.', home: 'Use a couch or the edge of a bed.', videos: ['pigeon'], sec: 160 },
        { name: 'Banded hip rotation stretch', dose: '1 minute each side', how: 'Follow the video: on hands and knees with the band high on one thigh, brace that foot out to the side against the rig and lean your hips toward it.', home: 'Same position without the band, foot against a wall.', caution: 'Skip this one if you’ve had a hip replacement.', videos: ['bandHipIR'], sec: 160 },
      ] },
    ],
    B: [
      { name: 'Lunge and quads', min: 8, drills: [
        { name: 'World’s greatest stretch', dose: '5 slow reps each side', how: 'Step into a long lunge with both hands on the floor inside your front foot. Sink your hips, then turn toward your front knee and reach the arm on that side up to the ceiling, eyes on your hand. Hand back down and repeat. Floor too far? Put your back knee down, or your hands on a box.', videos: ['wgs'], sec: 150 },
        { name: 'Side-lying quad stretch', dose: '1 minute each side', how: 'Lie on your side and hold your top ankle. Pull that heel toward your glute with your knees together, then squeeze your glute to feel it in the front of your hip.', home: 'Can’t reach your ankle? Loop a towel or strap around it.', videos: ['quadSide'], sec: 135 },
        { name: 'Figure-4 stretch', dose: '1 minute each side', how: 'Lie on your back and cross one ankle over your other knee. Hold behind that other thigh and pull it toward your chest.', videos: ['fig4'], sec: 135 },
      ] },
      { name: 'Groin and glutes', min: 8, drills: [
        { name: 'Inner thigh rock-backs', dose: '2 sets of 10 each side', how: 'On hands and knees, straighten one leg out to the side with that foot flat. Rock your hips back toward your heels, then forward again, a little further each rep.', videos: ['rockBack'], sec: 150 },
        { name: 'Assisted Cossack squats', dose: '2 sets of 5 each side', how: 'Hold the rig with your feet wide. Sit down toward one heel, keeping it flat, while your other leg stays straight with its toes up. Push back to the middle and switch.', home: 'Hold a counter or a door frame.', videos: ['cossack'], sec: 150 },
        { name: 'Ball under your glute', dose: '1 minute each side', how: 'Sit with a lacrosse ball under one glute and cross that ankle over your other knee. Lean into that side and roll slowly, stopping on the tight spots.', home: 'Any firm ball works.', videos: ['ballGlute'], sec: 130 },
      ] },
      { name: 'Circles and holds', min: 8, drills: [
        { name: 'Hip circles on hands and knees', dose: '5 slow circles each way, each side', how: 'On hands and knees, lift one knee and draw the biggest, slowest circle you can with it. Keep your back and the rest of your body still, then go the other way.', caution: 'Skip this one if you’ve had a hip replacement.', videos: ['hipCARs'], sec: 150 },
        { name: '90/90 stretch', dose: '1 minute each side', how: 'Sit with your front leg bent at 90 degrees in front of you and your back leg bent at 90 degrees behind you. Sit tall, then lean your chest forward over your front shin.', caution: 'Skip this one if you’ve had a hip replacement.', videos: ['h9090'], sec: 135 },
        { name: 'Lizard stretch', dose: '1 minute each side', how: 'From a lunge, put both hands on the floor inside your front foot, back knee down on a pad. Let your hips sink and breathe. Floor too far? Put your hands on a box.', videos: ['lizard'], sec: 135 },
      ] },
    ],
  },
  hamstrings: {
    label: 'Hamstrings', from: 'New: built from stretches in your TrueCoach library and your own banded hip video. B weeks: other stretches from the same library',
    test: 'Lie on your back and lift one leg with the knee straight. How close to straight up does it get? Check both sides.',
    A: [
      { name: 'Walk, stretch, curl', min: 9, drills: [
        { name: 'Elephant walks', dose: '2 sets of 20 steps', how: 'Hands on the floor or a low box. Straighten one knee, then the other.', videos: ['elephant'], sec: 110 },
        { name: 'Lying hamstring stretch', dose: '2 minutes each leg', how: 'Lie on your back with a band or strap around one foot. Pull that leg up and slowly straighten the knee.', home: 'A belt or towel works.', videos: ['lyingHam'], sec: 255 },
        { name: 'Jefferson curls', dose: '2 sets of 6 to 8 slow reps', how: 'Stand on the floor with straight knees and little or no weight. Roll down for 3 seconds, one bone at a time, then take 3 seconds to roll back up.', caution: 'Skip this one if you have back pain, a past disc injury or osteoporosis.', videos: ['jeff'], sec: 150 },
      ] },
      { name: 'Roll, floss, hold', min: 9, drills: [
        { name: 'Foam roll your hamstrings', dose: '1 minute each leg', how: 'Sit on the roller and roll slowly from your glutes to just above the knee.', home: 'Use a rolling pin, or a firm ball on a hard chair.', videos: ['hamRoll'], sec: 125 },
        { name: 'Banded hamstring floss', dose: '1 minute each leg', how: 'Band high on your thigh, pulling behind you. Fold forward with your hands on the floor or a box, then slowly bend and straighten that knee.', home: 'Do it without the band, hands on a counter.', videos: ['bandHip'], sec: 145 },
        { name: 'Doorway stretch', dose: '2 minutes each leg', how: 'Lie beside a post or door frame with one heel up on it and the other leg flat. Scoot closer as it eases.', videos: ['door'], sec: 260 },
      ] },
    ],
    B: [
      { name: 'Ball, lunge, pike', min: 7, drills: [
        { name: 'Ball under your hamstring', dose: '1 minute each leg', how: 'Sit on a box with a lacrosse ball under one hamstring. Slowly straighten and bend that knee, then move the ball and repeat. Keep it above the back of your knee.', home: 'Sit on a hard chair.', videos: ['hamBall'], sec: 130 },
        { name: 'Lunge to hamstring stretch', dose: '2 sets of 6 each side', how: 'Step into a lunge with your hands on the floor. Shift your hips back and straighten your front leg until you feel your hamstring, then bend back into the lunge. Floor too far? Put your back knee down on a pad, or your hands on a box.', videos: ['lungeHam'], sec: 150 },
        { name: 'Seated pike stretch', dose: '2 holds of 45 seconds', how: 'Sit with your legs straight out together, toes up. Sit tall, then lean forward from your hips and reach toward your toes.', videos: ['pike'], sec: 110 },
      ] },
      { name: 'Fold and straddle', min: 7, drills: [
        { name: 'Toe touch to squat', dose: '2 sets of 8', how: 'Stand with your feet hip-width and hold your toes, bending your knees as much as you need. Drop into a squat, then lift your hips and straighten your legs as far as you can while you still hold on.', caution: 'Skip this one if you have back pain, a past disc injury or osteoporosis.', videos: ['toeSquat'], sec: 110 },
        { name: 'Standing straddle stretch', dose: '2 holds of 45 seconds', how: 'Stand with your feet wide and your toes forward. Push your hips back, lean forward with a long back and reach your hands toward the floor. Breathe, and come up slowly.', videos: ['straddle'], sec: 120 },
        { name: 'Seated hamstring stretch', dose: '1 minute each leg', how: 'Sit on the edge of a box with one leg straight out in front, heel down and toes up. Sit tall and lean forward from your hips until you feel it.', home: 'Sit on the edge of a chair.', videos: ['seatedHam'], sec: 135 },
      ] },
    ],
  },
  ankles: {
    label: 'Ankles and calves', from: 'New: built from your own banded ankle video and your TrueCoach library. B weeks: other stretches from your TrueCoach library',
    test: 'Face a wall and touch one knee to it with that heel down. How far from the wall can your toes be? Check both sides.',
    A: [
      { name: 'Smash and stretch', min: 8, drills: [
        { name: 'Calf smash', dose: '1 minute each leg', how: 'Sit with a lacrosse ball under your calf. Roll slowly and stop on the tight spots.', home: 'A foam roller or any firm ball works.', videos: ['calf'], sec: 130 },
        { name: 'Banded ankle stretch', dose: '90 seconds each side', how: 'Put a low band around the front of your ankle and step away from the rig. Squat, or kneel on your other knee, and push the knee of the banded leg over your toes, heel down.', home: 'Do it without the band.', videos: ['bandAnkle'], sec: 215 },
        { name: 'Weighted ankle stretch', dose: '1 minute each side', how: 'In a deep squat, rest a light plate on one knee and lean it forward, heel down. Can’t squat that low? Kneel on your other knee.', home: 'Use a loaded backpack, or lean on your knee with your elbows.', videos: ['ankle2'], sec: 135 },
      ] },
      { name: 'Rock and sit', min: 8, drills: [
        { name: 'Toes-up ankle stretch', dose: '1 minute each side', how: 'Kneel on one knee with your front toes up on a small plate. Push that front knee over your toes for 30 seconds. Then stand, toes still up and heel down, and lean forward with that leg straight for 30.', home: 'Use a thick book.', videos: ['ankle2'], sec: 135 },
        { name: 'Banded ankle rocks', dose: '1 minute each side', how: 'Same kneeling position, now with your front foot flat and a low band around the front of that ankle, pulling back. Rock your knee forward and back, heel down.', home: 'Do it without the band.', videos: ['bandRock'], sec: 155 },
        { name: 'Supported squat hold', dose: '2 holds of 1 minute', how: 'Hold the rig, sit into your deepest squat with your heels down, and shift gently side to side.', home: 'Hold a door frame or a counter.', videos: ['squatHold'], sec: 150 },
      ] },
    ],
    B: [
      { name: 'Foot and calf', min: 7, drills: [
        { name: 'Roll the bottom of your foot', dose: '1 minute each foot', how: 'Stand and roll one foot slowly over a foam roller or lacrosse ball, heel to toes. Hold the rig for balance and press down as much as feels good.', home: 'A tennis ball or a water bottle works. Hold a counter, or sit.', videos: ['footRoll'], sec: 130 },
        { name: 'Wall calf stretch', dose: '2 rounds each side: 30 seconds knee straight, then 30 seconds knee bent', how: 'Hands on a wall, one foot back with that heel down and toes forward. Keep the back knee straight and lean in. Then bend that knee a little, heel still down, to feel it lower in the calf.', videos: ['calfWall'], sec: 260 },
      ] },
      { name: 'Shins and toes', min: 6, drills: [
        { name: 'Kneeling shin stretch', dose: '3 holds of 30 seconds', how: 'Kneel with the tops of your feet flat on the floor and sit back on your heels. Lean back on your hands to feel more down the front of your shins.', caution: 'Kneeling hurts your knees? Stand instead, holding the rig or a wall: put the tops of your toes on the floor behind you, foot pointed, and gently press that ankle toward the floor. Then the other foot.', videos: ['shin'], sec: 110 },
        { name: 'Kneeling toe stretch', dose: '3 holds of 30 seconds', how: 'Kneel with your toes tucked under and sit back toward your heels. Too much? Take some weight in your hands.', caution: 'Kneeling hurts your knees? Stand instead: step one foot back onto the ball of your foot, toes bent back and heel up, and gently bend that knee toward the floor. Then the other foot.', videos: ['toeStretch'], sec: 110 },
        { name: 'Ankle circles', dose: '5 slow circles each way, each foot', how: 'Sit and hold your shin still. Draw the biggest, slowest circle you can with your toes, then go the other way.', videos: ['ankleCAR'], sec: 110 },
      ] },
    ],
  },
};

// One line that changes every two weeks (an A week, then a B week), so the stretches keep moving forward.
const focus = {
  1: 'Learn the positions. Stretch to about 5 out of 10 and breathe slowly.',
  2: 'Learn the positions. Stretch to about 5 out of 10 and breathe slowly.',
  3: 'On any stretch you hold, gently tense the muscle you’re stretching for 5 seconds, relax, then ease a little deeper. Do that 2 or 3 times.',
  4: 'On any stretch you hold, gently tense the muscle you’re stretching for 5 seconds, relax, then ease a little deeper. Do that 2 or 3 times.',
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
