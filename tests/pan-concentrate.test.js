import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOCATIONS, LOCATION_ORDER, PANS, PAN_ORDER } from '../src/data.js';
import { installFakeDom, fakeCanvas, seedRandom, playTo } from './helpers/fake-canvas.js';

installFakeDom();
const { Pan } = await import('../src/pan.js');

const SEEDS = 50;
const HOOKS = [
  'onPhase', 'onMeter', 'onLoss', 'onWashedOut', 'onDry', 'onCovered', 'onEmptyTap', 'onCollect', 'onNuggetLost',
  'onDogFind', 'onDustFound', 'onLost', 'onDustLost', 'onSieve', 'onDustLoose', 'onDone',
];
const NO_BULK = { light: 0, heavy: 0, gravel: 0, clay: 0 };
const BULK = { light: 200, heavy: 300, gravel: 40, clay: 20 };
const FINDS = [
  { id: 3, type: 'grain', count: 1 }, { id: 4, type: 'grain', count: 1 }, { id: 9, type: 'grain', count: 1 },
  { id: 11, type: 'flake', count: 1 }, { id: 12, type: 'flake', count: 1 },
  { id: 20, type: 'picker', count: 1 }, { id: 31, type: 'garnet', count: 1 },
];
const BIG_FINDS = [
  { id: 40, type: 'nugget', count: 1 }, { id: 41, type: 'fossil', count: 1 }, { id: 42, type: 'meteorite', count: 1 },
];
const DUST = [{ id: 1, type: 'dust', count: 12 }, { id: 2, type: 'dust', count: 8 }];

/** Een lege pan die onthoudt welke hooks er werden geroepen: calls = [[naam, ...argumenten], ...]. */
function newPan(options = {}, answers = {}) {
  const calls = [];
  const hooks = Object.fromEntries(HOOKS.map((name) => [name, (...args) => { calls.push([name, ...args]); return answers[name]; }]));
  hooks.getOptions = () => ({ location: LOCATIONS.adelfors, pan: PANS.tin, large: false, night: 0, ...options });
  const canvas = fakeCanvas();
  const pan = new Pan(canvas, hooks);
  return { pan, canvas, calls, called: (name) => calls.filter(([hook]) => hook === name).map(([, ...args]) => args) };
}

const contents = (pan) => [...pan.finds, ...pan.sieveFinds].map(({ src, type }) => [src, type]);
const parcels = (finds) => finds.map(({ id, type }) => [id, type]);

/** Voert `check` uit bij een vaste reeks toevalsgetallen, voor elk zaadje. */
function forSeeds(count, check) {
  for (let seed = 1; seed <= count; seed++) {
    const restore = seedRandom(seed);
    try { check(seed); } finally { restore(); }
  }
}

// ---- gewoon scheppen ----

const VARIANTS = { gewoon: {}, lamp: { light: 'uvlamp', night: 1 }, hond: { dogFind: 1 } };
const LETTERS = {
  grain: 'g', flake: 'f', picker: 'p', nugget: 'N', garnet: 'r', quartz: 'q', amethyst: 'a', copper: 'c', magnetite: 'm',
  fossil: 'F', coin: 'o', bead: 'b', meteorite: 'M',
};

/**
 * Eén woord per zaadje (1 tot en met 30): de vondsten in de pan, een streepje, de vondsten in de zeef, en na de
 * dubbele punt het volgende toevalsgetal. Dat laatste klopt alleen als er precies evenveel getrokken is.
 */
function scoopLine(panKey, variant) {
  const words = [];
  forSeeds(30, (seed) => {
    const location = LOCATIONS[LOCATION_ORDER[seed % 4]];
    const { pan } = newPan({ location, pan: PANS[panKey], large: seed % 8 > 3, ...VARIANTS[variant] });
    pan.scoop();
    const letters = (finds) => finds.map(({ type }) => LETTERS[type]).join('');
    words.push(`${letters(pan.finds)}-${letters(pan.sieveFinds)}:${Math.floor(Math.random() * 1000)}`);
  });
  return words.join(' ');
}

// opgenomen met src/pan.js van vóór loadConcentrate
const SCOOPED = {
  tin: {
    gewoon: 'ggog-:700 fagg-N:360 ggmfffg-:264 ffgfg-:507 gcggqpgg-:294 rgfpggf-N:693 gfgfff-:729 gfgp-:768 ffg-:690 gfgg-:598 mfgfmf-:863 qfrggr-:813 bpcg-NN:803 fgfqfgpqg-:680 ffggfgf-N:593 ffpo-:582 fogc-:876 pgg-N:500 gfmgg-N:126 rpgrg-:489 qcpggg-FF:489 fgqpfg-:59 ffpfg-NNN:831 frqq-:123 cp-N:507 pgfgg-:196 gfmmfgg-:173 roggg-:305 opgcqc-:619 fprrgfg-N:60',
    lamp: 'ggoggq-:499 faggrr-N:75 ggmfffga-:453 ffgfggr-:380 gcggqpgg-:275 rgfpggfr-N:729 gfgfffga-:293 gfgpr-:527 ffgq-:728 gfgg-:23 mfgfmfm-:578 qfrggr-:359 bpcgcq-NN:499 fgfqfgpqg-:783 ffggfgf-N:332 ffpor-:564 fogcg-:835 pgg-N:880 gfmgga-N:927 rpgrgr-:704 qcpggggq-FF:831 fgqpfgfr-:101 ffpfgg-NNN:621 frqqr-:474 cp-N:902 pgfggfa-:625 gfmmfggfa-:240 roggggq-:345 opgcqcoq-:663 fprrgfga-N:867',
    hond: 'ggogg-:916 faggr-N:152 ggmfffgf-:446 ffgfgg-:661 gcggqpggF-:856 rgfpggfg-N:624 gfgfffg-:808 gfgpg-:325 ffgg-:194 gfgga-:330 mfgfmfm-:190 qfrggrf-:149 bpcgc-NN:133 fgfqfgpqgp-:428 ffggfgfa-N:266 ffpog-:575 fogcg-:506 pggf-N:189 gfmggf-N:856 rpgrgf-:191 qcpgggg-FF:85 fgqpfgf-:362 ffpfgg-NNN:370 frqqg-:696 cpq-N:58 pgfggf-:909 gfmmfggf-:106 rogggg-:143 opgcqco-:420 fprrgfgg-N:761',
  },
  copper: {
    gewoon: 'ggogg-:737 faggg-N:778 ggmfffg-N:43 ffgfgg-:559 gcggqpggq-:803 rgfpggfq-N:973 gfgfffgg-:335 gfgpq-:904 ffgc-:157 gfggf-:103 mfgfmff-:394 qfrggrqq-:149 bpcggc-NN:814 fgfqfgpqgff-:272 ffggfgfa-N:763 ffpog-:929 fogcg-:745 pggf-N:774 gfmggm-N:120 rpgrgq-:968 qcpgggg-FF:924 fgqpfgfq-:857 ffpfgg-NNN:303 frqqf-:560 cpf-N:4 pgfggg-:2 gfmmfggg-:397 rogggg-:995 opgcqcgg-:284 fprrgfgf-N:207',
    lamp: 'ggogggq-:165 fagggr-N:75 ggmfffga-N:741 ffgfggg-:380 gcggqpggq-:814 rgfpggfqp-N:769 gfgfffggga-:784 gfgpqgr-:331 ffgccq-:400 gfggfg-:919 mfgfmffma-:711 qfrggrqqgq-:830 bpcggcg-NN:789 fgfqfgpqgffg-:219 ffggfgfag-N:541 ffpogr-:549 fogcgc-:681 pggfr-N:623 gfmggmga-N:349 rpgrgqq-:76 qcpggggg-FF:831 fgqpfgfqg-:598 ffpfgg-NNN:621 frqqfg-:640 cpfg-N:465 pgfggga-:625 gfmmfgggg-:240 roggggq-:345 opgcqcgggq-:882 fprrgfgfgr-N:685',
    hond: 'ggoggg-:418 fagggg-N:951 ggmfffgf-N:334 ffgfggg-:215 gcggqpggqc-:814 rgfpggfqp-N:777 gfgfffggg-:122 gfgpqg-:528 ffgcc-:569 gfggfg-:871 mfgfmffm-:837 qfrggrqqg-:5 bpcggcg-NN:369 fgfqfgpqgffg-:706 ffggfgfag-N:391 ffpogg-:150 fogcgc-:295 pggfg-N:630 gfmggmg-N:914 rpgrgqg-:704 qcpggggg-FF:386 fgqpfgfqg-:616 ffpfggf-NNN:616 frqqfg-:289 cpfg-N:381 pgfgggg-:760 gfmmfgggg-:508 roggggg-:648 opgcqcggg-:663 fprrgfgfg-N:999',
  },
  riffle: {
    gewoon: 'ggoggg-:319 fagggp-N:75 ggmfffgf-N:409 ffgfgggg-:215 gcggqpggqfc-:449 rgfpggfqgg-N:796 gfgfffggg-:415 gfgpqg-:325 ffgcg-:194 gfggfg-:23 mfgfmffg-:81 qfrggrqqg-:440 bpcggcg-NN:686 fgfqfgpqgffg-:850 ffggfgfaff-N:21 ffpogg-:583 fogcgg-:202 pggfa-N:939 gfmggmf-N:211 rpgrgqgf-:455 qcpgggggg-FF:166 fgqpfgfqg-:791 ffpfggff-NNN:314 frqqfg-:146 cpfg-N:919 pgfggg-N:503 gfmmfgggg-:222 roggggfq-:597 opgcqcggg-:420 fprrgfgfgg-N:262',
    lamp: 'ggogggq-:165 fagggpgq-N:309 ggmfffgf-N:741 ffgfggggqq-:109 gcggqpggqfc-:212 rgfpggfqggq-N:635 gfgfffggga-:784 gfgpqggr-:649 ffgcgq-:400 gfggfgq-:855 mfgfmffga-:711 qfrggrqqgq-:830 bpcggcg-NN:789 fgfqfgpqgffgN-:86 ffggfgfaff-N:929 ffpoggr-:872 fogcggcq-:209 pggfaf-N:150 gfmggmfa-N:349 rpgrgqgfr-:999 qcpgggggggq-FF:946 fgqpfgfqg-:598 ffpfggffa-NNN:306 frqqfgpr-:995 cpfg-N:465 pgfggg-N:614 gfmmfgggg-:240 roggggfqg-:86 opgcqcgggq-:882 fprrgfgfggf-N:258',
    hond: 'ggogggg-:95 fagggpg-N:139 ggmfffgfa-N:172 ffgfggggq-:699 gcggqpggqfcf-:212 rgfpggfqggg-N:777 gfgfffgggf-:725 gfgpqgg-:740 ffgcgg-:441 gfggfgq-:942 mfgfmffgg-:2 qfrggrqqgg-:112 bpcggcgF-NN:143 fgfqfgpqgffgN-:34 ffggfgfaffp-N:337 ffpoggg-:553 fogcggc-:527 pggfaf-N:725 gfmggmff-N:5 rpgrgqgfg-:767 qcpggggggg-FF:455 fgqpfgfqgr-:992 ffpfggfff-NNN:957 frqqfgp-:457 cpfgc-N:957 pgfgggf-N:985 gfmmfgggga-:952 roggggfqg-:686 opgcqcgggf-:442 fprrgfgfggf-N:308',
  },
  master: {
    gewoon: 'ggogggf-:138 fagggpg-N:100 ggmfffgff-N:334 ffgfggggg-:5 gcggqpggqfco-:691 rgfpggfqggf-N:79 gfgfffgggpg-:721 gfgpqgg-:596 ffgcgf-:873 gfggfgg-:871 mfgfmffgm-:842 qfrggrqqggf-:678 bpcggcgqg-NN:970 fgfqfgpqgffggf-:277 ffggfgfaffp-N:664 ffpoggf-:228 fogcggg-:835 pggfag-N:253 gfmggmfp-N:349 rpgrgqgfr-:103 qcpggggggg-FF:221 fgqpfgfqgfg-:197 ffpfggff-NNNN:50 frqqfgg-:34 cpfgq-N:381 pgfgggf-N:310 gfmmfggggm-:148 roggggfqg-:780 opgcqcgggpf-:976 fprrgfgfggf-N:160',
    lamp: 'ggogggfq-:625 fagggpgq-N:309 ggmfffgffa-N:192 ffgfgggggq-:109 gcggqpggqfcoq-:258 rgfpggfqggfr-N:592 gfgfffgggpga-:712 gfgpqgggq-:93 ffgcgfq-:980 gfggfgg-:855 mfgfmffgmg-:464 qfrggrqqggfq-:886 bpcggcgqgoq-NN:229 fgfqfgpqgffggf-:662 ffggfgfaffpfa-N:220 ffpoggfgr-:302 fogcggggq-:410 pggfag-N:150 gfmggmfp-N:499 rpgrgqgfr-:999 qcpgggggggq-FF:946 fgqpfgfqgfg-:624 ffpfggff-NNNN:766 frqqfggg-:953 cpfgqF-N:172 pgfgggfg-N:895 gfmmfggggm-:878 roggggfqg-:86 opgcqcgggpff-:607 fprrgfgfggf-N:258',
    hond: 'ggogggfg-:470 fagggpgf-N:544 ggmfffgffg-N:227 ffgfgggggg-:476 gcggqpggqfcog-:333 rgfpggfqggfg-N:635 gfgfffgggpgf-:139 gfgpqggg-:389 ffgcgfg-:15 gfggfggf-:950 mfgfmffgmg-:465 qfrggrqqggfg-:791 bpcggcgqgo-NN:45 fgfqfgpqgffggfr-:194 ffggfgfaffpf-N:882 ffpoggfg-:791 fogcgggg-:273 pggfagr-N:150 gfmggmfpM-N:46 rpgrgqgfrf-:632 qcpgggggggg-FF:509 fgqpfgfqgfgN-:404 ffpfggffp-NNNN:202 frqqfggg-:39 cpfgqF-N:970 pgfgggfg-N:545 gfmmfggggma-:207 roggggfqgr-:86 opgcqcgggpff-:375 fprrgfgfggfp-N:190',
  },
  xp: {
    gewoon: 'gfggggcgg-:694 ffggagfgq-N:867 fggggggf-:445 ggrgqgqgpgg-:533 ggcfgggfpgc-F:923 gffqgfaffqfgqpf-:545 aggfggggfm-NM:408 fgfgpqg-:325 gcggcgqg-:205 pgfgggrqp-N:623 gmfgfmff-:394 rqggqgggggr-:149 gggqcgbgqcg-:613 gfqggagrpgagrg-:949 pgfffgpfgmfffpf-:154 gggggggg-:309 ggqggcqgg-:918 fqggfagggp-:347 pfgggfaf-N:856 ggrgqgfrfgq-:219 ggcggqcqgg-F:305 gggragfgggaq-:12 mpgfgggggfgfffa-:625 gfrrggr-:123 gbpgfggff-:259 ggfgfagag-:192 fgfggpfg-NN:853 gggfggqfgggo-:765 pgfqggoggogg-NF:106 gfprrgfgfggfq-N:308',
    lamp: 'gfggggcggq-:23 ffggagfgqgr-N:983 fggggggfga-:899 ggrgqgqgpgggq-:814 ggcfgggfpgcg-F:882 gffqgfaffqfgqpfa-:99 aggfggggfm-NM:122 fgfgpqggr-:649 gcggcgqgq-:954 pgfgggrqpa-N:56 gmfgfmffma-:711 rqggqgggggrg-:112 gggqcgbgqcgp-:527 gfqggagrpgagrggq-:763 pgfffgpfgmfffpffa-:911 ggggggggg-:889 ggqggcqggc-:835 fqggfagggp-:577 pfgggfafga-N:491 ggrgqgfrfgqgr-:463 ggcggqcqggg-F:686 gggragfgggaq-:38 mpgfgggggfgfffaf-:642 gfrrggrgq-:217 gbpgfggffq-:225 ggfgfagaggq-:985 fgfggpfga-NN:326 gggfggqfgggofq-:218 pgfqggoggoggcq-NF:460 gfprrgfgfggfqa-N:29',
    hond: 'gfggggcggg-:824 ffggagfgqg-N:516 fggggggfg-:260 ggrgqgqgpggg-:10 ggcfgggfpgcg-F:343 gffqgfaffqfgqpfg-:216 aggfggggfmm-NM:122 fgfgpqgg-:740 gcggcgqgg-:946 pgfgggrqpf-N:155 gmfgfmffm-:837 rqggqgggggrg-:659 gggqcgbgqcgp-:758 gfqggagrpgagrgg-:706 pgfffgpfgmfffpff-:543 ggggggggg-:99 ggqggcqggc-:347 fqggfagggpp-:696 pfgggfafg-N:480 ggrgqgfrfgqg-:141 ggcggqcqggg-F:749 gggragfgggaqa-:600 mpgfgggggfgfffaf-:620 gfrrggrg-:146 gbpgfggffg-:458 ggfgfagagg-:2 fgfggpfgg-NN:250 gggfggqfgggof-:996 pgfqggoggoggc-NF:503 gfprrgfgfggfqa-N:347',
  },
};

test('gewoon scheppen is niet veranderd', () => {
  for (const panKey of PAN_ORDER) {
    for (const variant of Object.keys(VARIANTS)) assert.equal(scoopLine(panKey, variant), SCOOPED[panKey][variant], `${panKey}, ${variant}`);
  }
});

// ---- een vaste lading ----

/** Laadt de pan en zet hem meteen bij de laatste stap, met alles in zicht. */
function loadAndLift(made, load, { held = 0, order = [] } = {}) {
  const { pan } = made;
  assert.equal(pan.loadConcentrate(load), true);
  if (pan.dust) pan.dust.held = held;
  pan.zoneOrder = order;
  pan.stage = 'ready';
  pan.liftPan();
  for (const find of pan.finds) find.exposure = 1;
  if (pan.dustPend) pan.dustPend.sep = 1;
}

test('een geladen pan bevat precies de opgegeven vondsten', () => {
  forSeeds(SEEDS, () => {
    const { pan } = newPan();
    assert.equal(pan.loadConcentrate({ finds: FINDS, bulk: BULK }), true);
    assert.equal(pan.fixed, true);
    assert.equal(pan.stage, 'sieve');
    assert.deepEqual(pan.finds.map(({ src, type }) => [src, type]), parcels(FINDS));
    assert.deepEqual(pan.sieveFinds, []);
  });
});

test('grote vondsten liggen in de zeef, zoals bij gewoon scheppen', () => {
  const { pan } = newPan();
  pan.loadConcentrate({ finds: [...FINDS, ...BIG_FINDS], bulk: BULK });
  assert.deepEqual(pan.finds.map(({ src }) => src), FINDS.map(({ id }) => id));
  assert.deepEqual(pan.sieveFinds.map(({ src, type }) => [src, type]), parcels(BIG_FINDS));
  assert.ok(pan.sieveFinds.every(({ clean, dirt }) => clean && !dirt)); // uit de goot zijn ze al schoon gespoeld
  const raw = newPan().pan;
  const nugget = (raw.scoop(), raw.addFind('nugget'));
  assert.deepEqual([nugget.clean, nugget.dirt], [undefined, 1]);
});

/** Een vaste lading bij de stap van de stenen. */
function atStones(bulk, finds = [BIG_FINDS[0]]) {
  const made = newPan();
  made.pan.loadConcentrate({ finds, bulk });
  made.pan.stage = 'stones';
  return made;
}

test('de stenen weggooien laat de vondsten uit een vaste lading liggen', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const gravel of [0, 40]) {
    const { pan, canvas, called } = atStones({ ...NO_BULK, light: 100, gravel });
    assert.deepEqual(pan.sieveLeft, { stones: gravel > 0, finds: true });
    pan.tossAllStones();
    t.mock.timers.tick(5000);
    assert.equal(pan.stage, 'stones'); // eerst oprapen
    assert.deepEqual(pan.sieveLeft, { stones: false, finds: true });
    assert.equal(called('onSieve').length, 1); // het scherm hoort dat er iets blijft liggen
    assert.deepEqual([...called('onLost'), ...called('onNuggetLost'), ...called('onCollect')], []);

    const [x, y] = pan.toScreen(pan.sieveFinds[0].x, pan.sieveFinds[0].y);
    canvas.fire('pointerdown', x, y);
    canvas.fire('pointerup', x, y);
    assert.deepEqual(called('onCollect'), [['nugget', 1, 40]]);
    t.mock.timers.tick(5000);
    assert.equal(pan.stage, 'soak');
    assert.deepEqual(called('onLost'), []);
  }
});

test('bij gewoon scheppen gaat een modderig klompje nog steeds met de stenen mee', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pan, called } = newPan();
  pan.scoop();
  pan.sieveFinds = [];
  pan.addFind('nugget');
  pan.stage = 'stones';
  pan.tossAllStones();
  assert.equal(called('onNuggetLost').length, 1);
  assert.deepEqual([called('onSieve'), called('onCollect')], [[], []]);
  t.mock.timers.tick(5000);
  assert.equal(pan.stage, 'soak');
});

test('een lege lading eindigt meteen en netjes', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const loads = { 'koperen pan': ['copper', []], 'XP-pan': ['xp', []], 'stof in een pan zonder zones': ['copper', DUST] };
  for (const [name, [key, finds]] of Object.entries(loads)) {
    const { pan, called } = newPan({ pan: PANS[key], light: 'headlamp', night: 1 });
    assert.equal(pan.loadConcentrate({ finds, bulk: NO_BULK }), true, name);
    assert.equal(pan.panLight.key, 'headlamp');
    assert.deepEqual(called('onPhase'), [['reveal']], 'het scherm hoort dat de pan bezig is');
    assert.equal(pan.loadConcentrate({ finds: FINDS, bulk: BULK }), false, 'hij is nog bezig');
    t.mock.timers.tick(5000);
    assert.deepEqual(called('onDone'), [[{ fixed: true, empty: true, washedOut: false, collected: 0, lost: 0, large: false, zones: 0 }]], name);
    assert.deepEqual([...called('onWashedOut'), ...called('onCollect')], []);
    assert.equal(pan.stage, 'empty');
    assert.equal(pan.fixed, false);
  }
});

test('een leeg concentraat geeft een pan zonder goud', () => {
  forSeeds(SEEDS, (seed) => {
    const { pan } = newPan({ pan: PANS[PAN_ORDER[seed % PAN_ORDER.length]] });
    assert.equal(pan.loadConcentrate({ finds: [], bulk: { light: 200, heavy: 300, gravel: 0, clay: 0 } }), true);
    assert.deepEqual(contents(pan), []);
    assert.ok(pan.dust === null || pan.dust.pool === 0);
  });
});

test('lamp en hond voegen niets toe', () => {
  forSeeds(SEEDS, () => {
    const { pan, called } = newPan({ pan: PANS.xp, light: 'uvlamp', night: 1, dogFind: 1 });
    pan.loadConcentrate({ finds: FINDS, bulk: BULK });
    assert.deepEqual(contents(pan), parcels(FINDS));
    assert.equal(pan.dust, null);
    assert.equal(pan.panLight.key, 'uvlamp');
    assert.deepEqual(called('onDogFind'), []);
  });
});

test('zand, stenen, klei en wortels volgen de lading', () => {
  const kinds = (pan, kind) => pan.grains.filter((grain) => grain.kind === kind).length;
  forSeeds(SEEDS, () => {
    const raw = newPan().pan;
    raw.scoop();
    const { pan } = newPan();
    pan.loadConcentrate({ finds: FINDS, bulk: { light: 200, heavy: 300, gravel: 0, clay: 0 } });
    assert.ok(kinds(pan, 'black') > 2 * kinds(raw, 'black'));
    assert.ok(kinds(pan, 'sand') > 0 && kinds(pan, 'sand') < kinds(raw, 'sand'));
    assert.deepEqual([pan.stones, pan.pebbles, pan.lumps, pan.roots], [[], [], [], []]);

    const stony = newPan().pan;
    stony.loadConcentrate({ finds: FINDS, bulk: { ...NO_BULK, gravel: 1, clay: 1 } });
    assert.ok(stony.stones.length > 0 && stony.lumps.length > 0 && stony.roots.length > 0);
    assert.ok(stony.lumps.every(({ hide }) => hide === null) && stony.finds.every(({ inLump }) => !inLump));
  });
});

test('een pan vol zwart zand past in het 3D-beeld', () => {
  const { pan } = newPan({ large: true });
  pan.loadConcentrate({ finds: [], bulk: { ...NO_BULK, heavy: 1500 } });
  // elke korrel zwart zand is daar een plukje van 9 spikkels, en er is plaats voor 2600
  assert.ok(pan.grains.reduce((sum, { sp }) => sum + (sp?.length ?? 1), 0) <= 2600);
});

test('elke stap is door te komen, ook als er niets in ligt', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const bulks = [
    NO_BULK, { ...NO_BULK, light: 100 }, { ...NO_BULK, heavy: 100 }, { ...NO_BULK, gravel: 100 }, { ...NO_BULK, clay: 30 }, BULK,
  ];
  for (const key of ['copper', 'xp']) {
    for (const bulk of bulks) {
      forSeeds(3, (seed) => {
        const { pan, called } = newPan({ pan: PANS[key] });
        // één vondst, in de zeef of in de pan: zo is ook de lading zonder zand niet leeg
        const find = seed === 1 ? BIG_FINDS[0] : FINDS[5];
        pan.loadConcentrate({ finds: [find], bulk });
        playTo(pan, t.mock.timers, ['reveal']);
        const where = `${key}, ${JSON.stringify(bulk)}, zaadje ${seed}`;
        assert.equal(pan.stage, 'reveal', where);
        for (const left of pan.finds) if (!left.lost) pan.take(left);
        t.mock.timers.tick(5000);
        assert.equal(pan.stage, 'empty', where);
        assert.equal(called('onDone').length, 1, where);
        assert.equal(called('onDone')[0][0].fixed, true);
        assert.ok(!called('onDone')[0][0].empty);
      });
    }
  }
});

test('het stof komt uit de partij', () => {
  const made = newPan({ pan: PANS.xp, light: 'headlamp', night: 1 });
  const { pan } = made;
  pan.loadConcentrate({ finds: [...DUST, ...FINDS], bulk: BULK });
  assert.deepEqual(pan.dust, { pool: 20, loose: 20, held: 0 });
  assert.deepEqual(contents(pan), parcels(FINDS));
  pan.dust.held = 14.9;
  pan.zoneOrder = ['smooth', 'snake', 'fine', 'coarse'];
  pan.startDust();
  assert.equal(pan.dustPend.n, 15);
});

test('bij gewoon scheppen is het stof niet veranderd', () => {
  const PERFECT = ['coarse', 'fine', 'snake', 'smooth'];
  const WRONG = ['smooth', 'snake', 'fine', 'coarse'];
  const HEADLAMP = { key: 'headlamp', dust: 0.25 };
  for (const [held, order, light, n] of [
    [20, PERFECT, null, 20], [20, WRONG, null, 10], [20, [], null, 10], [20, PERFECT, HEADLAMP, 25], [20, WRONG, HEADLAMP, 13],
    [2, PERFECT, null, 2], [1.4, PERFECT, null, 1], [2, WRONG, null, 1], [0, PERFECT, HEADLAMP, 0],
  ]) {
    const { pan, called } = newPan({ pan: PANS.xp });
    pan.scoop();
    pan.dust.held = held;
    pan.zoneOrder = order;
    pan.panLight = light;
    pan.startDust();
    const where = `${held}, ${order.join(' ')}, ${light?.key}`;
    assert.equal(pan.dustResult.n, n, where);
    // minder dan twee stofjes geeft geen gouden lijn
    assert.equal(pan.dustPend?.n, n < 2 ? undefined : n, where);
    assert.deepEqual(called('onDustFound'), n < 2 ? [] : [[n]], where);
  }
});

test('één stofje glinstert niet als een volle pan', () => {
  const glow = (pool, held, load) => {
    const { pan } = newPan({ pan: PANS.xp });
    if (load) pan.loadConcentrate({ finds: [{ id: 1, type: 'dust', count: pool }], bulk: BULK });
    else { pan.scoop(); pan.dust.pool = pool; }
    pan.dust.held = held;
    return pan.dustGlow;
  };
  assert.equal(glow(1, 1, true), 1 / 30);
  assert.equal(glow(60, 30, true), 0.5);
  assert.equal(glow(60, 61, true), 1);
  assert.equal(glow(26, 13, false), 0.5); // gewoon scheppen: zoals altijd
});

test('één stofje telt ook, en er komt nooit meer uit dan erin zat', () => {
  for (const [pool, held, n] of [[20, 14.4, 14], [20, 1.2, 1], [1, 0.6, 1], [20, 20.4, 20], [20, 25, 20]]) {
    const { pan, called } = newPan({ pan: PANS.xp });
    pan.loadConcentrate({ finds: [{ id: 1, type: 'dust', count: pool }], bulk: BULK });
    pan.dust.held = held;
    pan.startDust();
    assert.equal(pan.dustPend?.n, n, `${held} van ${pool}`);
    assert.deepEqual(called('onDustLost'), pool > n ? [[pool - n]] : [], `${held} van ${pool}`);
  }
});

test('stof dat bij het optillen niet gevangen was, wordt gemeld', () => {
  const made = newPan({ pan: PANS.xp });
  loadAndLift(made, { finds: [{ id: 1, type: 'dust', count: 5 }, FINDS[0]], bulk: BULK }, { held: 0.2 });
  assert.deepEqual(made.called('onDustLost'), [[5]]);
  assert.deepEqual(made.called('onDustFound'), []);
  assert.equal(made.pan.dustPend, null);

  // zonder stof in de lading valt er niets te missen, en bij gewoon scheppen blijft het stil
  const none = newPan({ pan: PANS.xp });
  loadAndLift(none, { finds: [FINDS[0]], bulk: BULK });
  const raw = newPan({ pan: PANS.xp });
  raw.pan.scoop();
  raw.pan.startDust();
  assert.deepEqual([...none.called('onDustLost'), ...raw.called('onDustLost')], []);
});

test('een vondst die over de rand spoelt wordt één keer met zijn nummer gemeld', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const overboard = ({ pan }) => {
    playTo(pan, t.mock.timers, ['pan']);
    const [find] = pan.finds;
    find.inLump = false;
    for (let i = 0; i < 300 && !find.lost; i++) {
      Object.assign(find, { x: 0, y: -1, z: 1 }); // vlak voor de voorrand
      pan.holdTilt = true;
      pan.update(1 / 30);
    }
    assert.ok(find.lost);
    for (let i = 0; i < 5; i++) pan.update(1 / 30);
  };
  const made = newPan();
  made.pan.loadConcentrate({ finds: FINDS, bulk: BULK });
  overboard(made);
  const gone = made.called('onLost').map(([src]) => src);
  assert.equal(gone.filter((src) => src === FINDS[0].id).length, 1);
  assert.deepEqual(gone.sort(), made.pan.finds.filter(({ lost }) => lost).map(({ src }) => src).sort());

  const raw = newPan();
  raw.pan.scoop();
  overboard(raw);
  assert.deepEqual(raw.called('onLost'), []); // gewoon scheppen heeft geen nummers
});

test('een weggegooid klompje is verloren, behalve als de hond het terugbrengt', () => {
  for (const rescued of [false, true]) {
    const { pan, called } = newPan({}, { onNuggetLost: rescued });
    pan.loadConcentrate({ finds: [BIG_FINDS[0]], bulk: BULK });
    pan.discardNugget(pan.sieveFinds[0]);
    assert.deepEqual(called('onLost'), rescued ? [] : [[40]]);
    assert.deepEqual(called('onCollect'), rescued ? [['nugget', 1, 40]] : []);
  }
  const raw = newPan();
  raw.pan.scoop();
  raw.pan.discardNugget(raw.pan.makeFind('nugget'));
  assert.deepEqual(raw.called('onLost'), []);
});

test('een pan met zones begint altijd met licht zand, met of zonder stof', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sandIn = (pan) => pan.grains.filter(({ kind }) => kind === 'sand').length;
  const bulk = { ...NO_BULK, heavy: 300 };
  for (const large of [false, true]) {
    const raw = newPan({ pan: PANS.xp, large }).pan;
    raw.scoop();
    const [withDust, without] = [[...DUST, BIG_FINDS[0]], [BIG_FINDS[0]]].map((finds) => {
      const { pan } = newPan({ pan: PANS.xp, large });
      pan.loadConcentrate({ finds, bulk });
      return pan;
    });
    assert.equal(sandIn(withDust), sandIn(without));
    assert.ok(sandIn(withDust) >= 0.4 * sandIn(raw));
    for (const pan of [withDust, without]) {
      const start = sandIn(pan);
      playTo(pan, t.mock.timers, ['pan', 'ready']);
      for (let i = 0; i < 30; i++) pan.update(1 / 30);
      assert.equal(pan.stage, 'pan');
      playTo(pan, t.mock.timers, ['ready']);
      assert.equal(pan.stage, 'ready');
      assert.ok(sandIn(pan) < 0.04 * start);
    }
  }
  const { pan } = newPan({ pan: PANS.copper });
  pan.loadConcentrate({ finds: [...DUST, FINDS[0]], bulk });
  assert.equal(sandIn(pan), 0);
});

test('een pan zonder zones krijgt geen stof', () => {
  const { pan } = newPan({ pan: PANS.copper });
  pan.loadConcentrate({ finds: [...DUST, ...FINDS], bulk: BULK });
  assert.equal(pan.dust, null);
  assert.deepEqual(contents(pan), parcels(FINDS));
});

test('een pakketje van meer dan één stuk is alleen stof: anders wordt er niets geladen', () => {
  const { pan, calls } = newPan();
  assert.equal(pan.loadConcentrate({ finds: [...FINDS, { id: 50, type: 'grain', count: 2 }], bulk: BULK }), false);
  assert.equal(pan.stage, 'empty');
  assert.equal(pan.fixed, false);
  assert.deepEqual([pan.finds, pan.grains, calls], [[], [], []]);
});

test('oprapen meldt het nummer van het pakketje', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const made = newPan({ pan: PANS.xp });
  const { pan, called } = made;
  loadAndLift(made, { finds: [...DUST, FINDS[3]], bulk: BULK }, { held: 14.9 });
  pan.take(pan.finds[0]);
  assert.deepEqual(called('onCollect'), [['flake', 1, 11]]);
  pan.collectDust();
  assert.deepEqual(called('onCollect'), [['flake', 1, 11], ['dust', 15, 'dust']]);
  t.mock.timers.tick(5000);
  assert.deepEqual(called('onDone'), [[{ fixed: true, empty: false, washedOut: false, collected: 2, lost: 0, large: false, zones: 0 }]]);
  assert.equal(pan.fixed, false);
});

test('ook uit de zeef en via de hond komt het nummer mee', () => {
  const { pan, called } = newPan({}, { onNuggetLost: true });
  pan.loadConcentrate({ finds: BIG_FINDS, bulk: BULK });
  pan.discardNugget(pan.sieveFinds[0]); // de hond brengt het terug
  for (const find of pan.sieveFinds.slice(1)) pan.take(find);
  assert.deepEqual(called('onCollect'), [['nugget', 1, 40], ['fossil', 1, 41], ['meteorite', 1, 42]]);
});

test('bij elke vondst uit een vaste lading is te zien dat hij vast is', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const [flake, [nugget, fossil]] = [FINDS[3], BIG_FINDS];
  const lifted = (load, held, pick) => (made) => { loadAndLift(made, load, { held }); pick(made.pan); };
  const sieved = (made) => { made.pan.loadConcentrate({ finds: [nugget, fossil], bulk: BULK }); made.pan.stage = 'stones'; };
  const cases = {
    'uit de pan': [['flake'], lifted({ finds: [flake], bulk: BULK }, 0, (pan) => pan.take(pan.finds[0]))],
    'uit de zeef': [['fossil'], (made) => { sieved(made); made.pan.take(made.pan.sieveFinds[1]); }],
    'door de hond gered': [['nugget'], (made) => { sieved(made); made.pan.discardNugget(made.pan.sieveFinds[0]); }],
    stof: [['dust'], lifted({ finds: DUST, bulk: BULK }, 14, (pan) => pan.collectDust())],
  };
  for (const [name, [types, play]] of Object.entries(cases)) {
    const made = newPan({ pan: PANS.xp }, { onNuggetLost: true });
    const seen = [];
    made.pan.hooks.onCollect = (type) => { seen.push([type, made.pan.fixed]); };
    play(made);
    assert.deepEqual(seen, types.map((type) => [type, true]), name);
  }
});

test('zonder vaste lading komt er geen nummer of vlag mee', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pan, called } = newPan();
  pan.scoop();
  assert.equal(pan.fixed, false);
  pan.finds = pan.finds.slice(0, 1);
  pan.finds[0].inLump = false;
  pan.stage = 'ready';
  pan.liftPan();
  pan.take(pan.finds[0]);
  t.mock.timers.tick(5000);
  assert.equal(called('onCollect')[0][2], undefined);
  assert.deepEqual(Object.keys(called('onDone')[0][0]).sort(), ['large', 'lost', 'zones']);
});

test('een vaste lading heeft één einde, ook als er niets in de pan overbleef', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pan, called } = newPan();
  pan.loadConcentrate({ finds: [BIG_FINDS[0]], bulk: BULK });
  pan.stage = 'stones';
  pan.take(pan.sieveFinds[0]);
  pan.checkStones();
  playTo(pan, t.mock.timers, ['reveal']);
  t.mock.timers.tick(5000);
  assert.deepEqual(called('onCollect'), [['nugget', 1, 40]]);
  assert.deepEqual(called('onWashedOut'), []);
  assert.deepEqual(called('onDone'), [[{ fixed: true, empty: false, washedOut: true, collected: 1, lost: 0, large: false, zones: 0 }]]);
});

test('gewoon scheppen eindigt nog steeds met onWashedOut als alles weg is', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pan, called } = newPan();
  pan.scoop();
  pan.finds = [];
  pan.stage = 'ready';
  pan.liftPan();
  t.mock.timers.tick(5000);
  assert.deepEqual(called('onWashedOut'), [[]]);
  assert.deepEqual(called('onDone'), [[{ lost: 0, large: false, zones: 0, washedOut: true }]]);
});

test('tijdens het einde is te zien dat het een vaste lading was, daarna niet meer', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pan } = newPan();
  const seen = [];
  pan.hooks.onPhase = (stage) => { if (stage === 'empty') seen.push(pan.fixed); };
  pan.hooks.onDone = () => { seen.push(pan.fixed); };
  pan.loadConcentrate({ finds: [], bulk: NO_BULK });
  t.mock.timers.tick(5000);
  assert.deepEqual(seen, [true, true]);
  assert.equal(pan.fixed, false);

  // wie in onDone meteen weer vult, krijgt een pan die klopt
  for (const [refill, fixed] of [[() => pan.scoop(), false], [() => pan.loadConcentrate({ finds: FINDS, bulk: BULK }), true]]) {
    pan.hooks.onDone = refill;
    pan.loadConcentrate({ finds: [], bulk: NO_BULK });
    t.mock.timers.tick(5000);
    assert.equal(pan.stage, 'sieve');
    assert.equal(pan.fixed, fixed);
    pan.abandon();
  }
});

test('loslaten roept niets aan', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const load = { finds: [...DUST, ...FINDS, ...BIG_FINDS], bulk: BULK };
  // bij elke wachttijd van de pan: na de stenen, na de klei, na het laatste oprapen en na het wegspoelen
  const moments = {
    'net geladen': () => {},
    'na de stenen': (pan) => { pan.stage = 'stones'; pan.sieveFinds = []; pan.stones = []; pan.checkStones(); },
    'na de klei': (pan) => { pan.stage = 'soak'; pan.lumps = []; pan.roots = []; pan.checkSoak(); },
    'na het oprapen': (pan) => { pan.stage = 'reveal'; pan.finds = []; pan.checkDone(); },
    'na het wegspoelen': (pan) => { pan.stage = 'reveal'; pan.finds = []; pan.checkWashedOut(); },
  };
  for (const [name, reach] of Object.entries(moments)) {
    const { pan, calls } = newPan({ pan: PANS.xp });
    pan.loadConcentrate(load);
    reach(pan);
    calls.length = 0;
    pan.abandon();
    assert.equal(pan.stage, 'empty', name);
    assert.equal(pan.fixed, false, name);
    assert.deepEqual([contents(pan), pan.grains, pan.dust, pan.dustPend], [[], [], null, null], name);
    t.mock.timers.tick(5000);
    pan.update(1 / 30);
    assert.deepEqual(calls, [], name);
    assert.equal(pan.stage, 'empty', name);
    assert.equal(pan.loadConcentrate(load), true, name);
  }
});

test('een vinger die nog op de pan lag, schept na het loslaten niet opnieuw', () => {
  const { pan, canvas, calls } = newPan();
  pan.loadConcentrate({ finds: FINDS, bulk: BULK });
  canvas.fire('pointerdown', pan.cx, pan.cy);
  calls.length = 0;
  pan.abandon();
  canvas.fire('pointerup', pan.cx, pan.cy);
  assert.deepEqual(calls, []);
});

test('laden kan alleen in een lege pan', () => {
  const { pan } = newPan();
  pan.scoop();
  const before = structuredClone([pan.finds, pan.sieveFinds, pan.grains, pan.stones, pan.dust]);
  assert.equal(pan.loadConcentrate({ finds: FINDS, bulk: BULK }), false);
  assert.deepEqual([pan.finds, pan.sieveFinds, pan.grains, pan.stones, pan.dust], before);
  assert.equal(pan.stage, 'sieve');
  assert.equal(pan.fixed, false);
});
