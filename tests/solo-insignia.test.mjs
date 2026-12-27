import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function client(journey = {}, values = new Map()) {
  const sandbox = {
    MTG: { soloJourney: () => journey },
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
  };
  for (const file of ['player-tools', 'solo-insignia']) {
    runInNewContext(readFileSync(new URL(`../src/modules/${file}.js`, import.meta.url), 'utf8'), sandbox);
  }
  return { U: sandbox.MTG, sandbox, values };
}
function adventureClient(values) {
  const state = client({}, values);
  for (const file of ['daily-decks', 'solo-ember', 'solo-journey']) {
    runInNewContext(readFileSync(new URL(`../src/modules/${file}.js`, import.meta.url), 'utf8'), state.sandbox);
  }
  return state;
}
const equipped = U => U.soloInsignias().find(item => item.equipped)?.id;
const unlocked = U => Array.from(U.soloInsignias().filter(item => item.unlocked), item => item.id);
const winningStats = { turns: 10, ownTurns: 8, life: 40, creatures: 12, lands: 14, artifacts: 9, tokens: 6, spells: 18, commander: 1 };

test('all insignias have distinct local art and only the starter is available before the first match', () => {
  const { U, values } = client({ campaign: [], challenges: [] });
  assert.deepEqual(unlocked(U), ['wayfinder']);
  const art = new Set();
  for (const item of U.soloInsignias()) {
    assert.ok(item.name && item.goal);
    const svg = U.soloInsigniaArt(item.id);
    assert.match(svg, /^<svg .*<path.*<\/svg>$/s);
    assert.doesNotMatch(svg, /href|<script|<foreignObject|<image|onload|url\(/i);
    art.add(svg);
  }
  assert.equal(art.size, 16);
  assert.equal(equipped(U), undefined);
  assert.equal(values.size, 0, 'listing and previewing art are read only');
});

test('renown thresholds, boss victories, challenge clears and a personal best streak unlock different titles', () => {
  const journey = { renown: 0, bestStreak: 2, challenges: [{ cleared: false }, { cleared: false }] };
  const { U } = client(journey);
  for (const item of U.soloInsignias().filter(item => item.points)) {
    journey.renown = item.points - 1;
    assert.ok(!unlocked(U).includes(item.id));
    journey.renown++;
    assert.ok(unlocked(U).includes(item.id));
  }
  assert.equal(unlocked(U).length, 6);
  journey.renown = 0;
  journey.campaign = [1, 2, 3].map(chapter => ({ chapter, cleared: true, boss: false }));
  assert.deepEqual(unlocked(U), ['wayfinder']);
  journey.campaign[1].boss = true;
  assert.deepEqual(unlocked(U), ['wayfinder', 'archivist']);
  journey.campaign.forEach(stage => { stage.boss = true; });
  journey.challenges[0].cleared = true;
  assert.deepEqual(unlocked(U), ['wayfinder', 'beacon', 'archivist', 'star-warden', 'duelist']);
  journey.challenges[1].cleared = true;
  journey.bestStreak = 3;
  journey.streak = 0;
  assert.deepEqual(unlocked(U), ['wayfinder', 'beacon', 'archivist', 'star-warden', 'duelist', 'trialmaster', 'sunrise']);
  assert.equal(equipped(U), undefined, 'unlocking a reward does not equip it');
});

test('the Ember bosses earn their own seals without replacing the equipped Lantern reward', () => {
  const journey = { campaign: [{ chapter: 1, boss: true, cleared: true }] };
  const { U, values } = client(journey);
  assert.deepEqual(unlocked(U), ['wayfinder', 'beacon']);
  assert.ok(U.equipSoloInsignia('beacon'));
  journey.ember = [1, 2, 3].flatMap(chapter => [
    { chapter, boss: false, cleared: true }, { chapter, boss: true, cleared: false },
  ]);
  const expected = ['wayfinder', 'beacon'];
  for (const [i, id] of ['copper-captain', 'glassheart', 'crownsmith'].entries()) {
    assert.equal(U.equipSoloInsignia(id), false);
    journey.ember.find(stage => stage.chapter === i + 1 && stage.boss).cleared = true;
    expected.push(id);
    assert.deepEqual(unlocked(U), expected);
    assert.equal(equipped(U), 'beacon');
  }
  assert.ok(U.equipSoloInsignia('crownsmith'));
  assert.equal(equipped(client(journey, values).U), 'crownsmith');
});

test('Living Legend requires all bonuses in one campaign, including optional routes', () => {
  const journey = { campaign: [], ember: [] };
  const { U } = client(journey);
  assert.equal(U.equipSoloInsignia('legend'), false);
  for (let i = 0; i < 12; i++) {
    journey.ember.push({ cleared: i !== 2, mastered: i !== 2 });
    journey.campaign.push({ cleared: true, mastered: i !== 7 });
  }
  assert.equal(U.equipSoloInsignia('legend'), false, 'partial mastery in two campaigns does not stack');
  journey.ember[2].cleared = true;
  assert.equal(U.equipSoloInsignia('legend'), false, 'a missed bonus still matters on the second route');
  journey.ember[2].mastered = true;
  assert.ok(U.equipSoloInsignia('legend'));
  assert.equal(equipped(U), 'legend');
});

test('a single route through each Ember chapter earns all boss designs but leaves mastery open', () => {
  const { U, values } = adventureClient();
  const { ember } = U.soloJourney();
  for (const [index, stage] of ember.entries()) {
    if (index % 4 === 2) continue;
    const result = U.recordSoloJourney(stage.setup, true, stage.id, winningStats);
    assert.ok(result?.firstMastery, stage.id);
  }
  const restored = adventureClient(values).U;
  const earned = unlocked(restored);
  for (const id of ['copper-captain', 'glassheart', 'crownsmith']) assert.ok(earned.includes(id), id);
  for (const id of ['beacon', 'archivist', 'star-warden', 'legend']) assert.ok(!earned.includes(id), id);
  for (const stage of restored.soloJourney().ember.filter(item => !item.cleared)) {
    assert.ok(!unlocked(restored).includes('legend'));
    assert.ok(restored.recordSoloJourney(stage.setup, true, stage.id, winningStats)?.firstMastery, stage.id);
  }
  assert.ok(unlocked(restored).includes('legend'));
});

test('one cosmetic can persist or be removed independently, rejecting locked and unknown selections', () => {
  const journey = Object.freeze({ renown: 25 });
  const { U, values } = client(journey);
  for (const id of ['<script/>', undefined, ['wayfinder'], 'constructor', '__proto__']) {
    assert.equal(U.soloInsigniaArt(id), '');
    assert.equal(U.equipSoloInsignia(id), false);
  }
  assert.equal(U.equipSoloInsignia('wayfinder'), true);
  assert.equal(U.equipSoloInsignia('sun-sovereign'), false);
  assert.equal(equipped(U), 'wayfinder');
  assert.equal(U.equipSoloInsignia('emberwing'), true);
  assert.equal(values.size, 1);
  const resumed = client(journey, values).U;
  assert.equal(equipped(resumed), 'emberwing');
  assert.equal(equipped(client({}, values).U), undefined, 'a preference cannot unlock the selected design');
  assert.equal(resumed.equipSoloInsignia(null), true);
  assert.equal(equipped(client(journey, values).U), undefined);
});

test('storage errors preserve both equipping and removing a title for the session', () => {
  const { U, sandbox } = client();
  sandbox.localStorage = { getItem() { throw Error('disabled'); }, setItem() { throw Error('quota'); } };
  assert.equal(U.equipSoloInsignia('wayfinder'), false);
  assert.equal(equipped(U), 'wayfinder');
  assert.equal(U.equipSoloInsignia(null), false);
  assert.equal(equipped(U), undefined);
});

test('campaign, challenge and daily receipts unlock persistent artwork through actual journey scoring', () => {
  const { U, values } = adventureClient();
  const { campaign, challenges } = U.soloJourney();
  const now = Date.now();
  for (const [i, entry] of [...campaign, ...challenges].entries()) {
    const result = U.recordSoloJourney(entry.setup, true, entry.id, winningStats, now - (i < 2 ? 2 - i : 0) * 86400000);
    assert.ok(result.firstClear, entry.id);
  }
  assert.ok(U.soloJourney().renown >= 900);
  assert.equal(unlocked(U).length, 13);
  const receipts = values.get('mtgSoloJourney.v1');
  assert.ok(U.equipSoloInsignia('star-warden'));
  const restored = adventureClient(values).U;
  assert.equal(equipped(restored), 'star-warden');
  assert.ok(unlocked(restored).includes('legend'), 'an existing mastered campaign earns the new title on reload');
  assert.equal(values.get('mtgSoloJourney.v1'), receipts, 'selecting art leaves the match history intact');
});

test('only the human Solo Commander portrait and personal details receive art, without touching gameplay state', () => {
  const { U, sandbox } = client();
  U.equipSoloInsignia('wayfinder');
  const me = Object.freeze({ isAI: false });
  const game = Object.freeze({ format: 'commander' });
  const icon = [], details = [];
  const root = { querySelector: selector => selector.includes('ct-inspect-commander')
    ? { getAttribute: () => 'Inspect commander', append: node => icon.push(node) }
    : { append: node => details.push(node) } };
  sandbox.document = { createElement: () => ({ append(text) { this.text = text; } }) };
  for (const flags of [{ soloAdventure: false }, { liveSession: {} }, { standardMatch: {} }, { diagnosticReplay: true }, { accountReplay: {} }, { me: { isAI: true } }]) {
    U.renderSoloInsignia({ me, soloAdventure: true, ...flags }, game, root);
  }
  U.renderSoloInsignia({ me, soloAdventure: true }, { format: 'standard' }, root);
  U.renderSoloInsignia({ me, soloAdventure: true }, { ...game, onlinePresentation: true }, root);
  assert.equal(icon.length, 0);
  const ui = { me, soloAdventure: true, playerSheet: { isAI: true } };
  U.renderSoloInsignia(ui, game, root);
  assert.equal(icon[0].innerHTML, U.soloInsigniaArt('wayfinder'));
  assert.equal(details.length, 0);
  ui.playerSheet = me;
  U.soloJourney = () => assert.fail('do not read journey state every render');
  U.renderSoloInsignia(ui, game, root);
  assert.equal(details[0].text, 'Wayfinder');
  U.soloJourney = () => ({});
  U.equipSoloInsignia(null);
  U.renderSoloInsignia(ui, game, root);
  assert.equal(details.length, 1, 'after removal, the next render no longer adds a title');
});
