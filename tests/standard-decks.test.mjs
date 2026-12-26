import assert from 'node:assert/strict';
import {statSync} from 'node:fs';
import test from 'node:test';
import { loadEngine } from './helpers/load-engine.mjs';

const M = loadEngine();
await M.ensureFullCatalog();
M.installStandardCards();
const D = M.StandardDecks;
const imported = text => D.validate(D.parse(text));
const size = (deck, section, name) => deck[section].find(c => c.name === name)?.n || 0;

test('both starter decks include local card scans throughout the main deck and sideboard', () => {
  for (const id of ['standard-dinosaur-ramp','standard-white-angels']) {
    const deck = D.presets.find(d => d.id === id);
    assert.ok(deck, id);
    for (const {name} of [...deck.cards, ...deck.sideboard]) {
      const path = M.cardImageURL(name);
      assert.equal(path, M.CARD_IMAGE_PATHS[name.split(' // ')[0]], name);
      assert.notEqual(path, M.CARD_IMAGE_PLACEHOLDER, name);
      assert.ok(statSync(path).size > 0, name);
    }
  }
});

test('every Standard preset is a distinct legal 60 + 15, round-trips through plain text, and stays out of Commander', () => {
  assert.ok(D.presets.length >= 20 && D.presets.length <= 30);
  assert.equal(new Set(D.presets.map(d => d.id)).size, D.presets.length);
  assert.equal(new Set(D.presets.map(d => D.exportText(d))).size, D.presets.length);
  assert.equal(new Set(D.presets.map(d => d.standardArchetype)).size, 6);
  for (const deck of D.presets) {
    const v = D.validate(deck);
    assert.ok(v.ok, deck.name + ' — ' + v.errors.join(' '));
    assert.equal(v.mainCount, 60);
    assert.equal(v.sideCount, 15);
    assert.ok(deck.opening?.trim(), deck.name + ' opening hand guide');
    assert.equal(v.deck.colors.join(''), deck.colors.join(''), deck.name);
    assert.ok(size(deck, 'cards', deck.cover));
    assert.equal(M.DECKS[deck.name], undefined);
    const second = imported(D.exportText(deck));
    assert.ok(second.ok, second.errors.join(' '));
    assert.equal(D.exportText(second.deck), D.exportText(deck));
  }
});

test('two-color precons can cast their key one-drops on turn one from at least 12 lands', async () => {
  // Play each distinct land by itself. A Verge needs its other land type
  // for the second color and the AI must choose to pay for a shock land.
  for (const [key, spell] of [
    ['gruul-landfall', 'Llanowar Elves'], ['gruul-dragons', 'Llanowar Elves'],
    ['simic-frogs', 'Valley Mightcaller'], ['golgari-value', 'Llanowar Elves'],
    ['boros-tokens', 'Novice Inspector'], ['orzhov-bats', 'Ruin-Lurker Bat'],
    ['azorius-auras', 'Optimistic Scavenger'], ['dimir-flash', 'Spyglass Siren'],
    ['izzet-prowess', 'Elusive Otter'], ['rakdos-sacrifice', 'Fear of Lost Teeth'],
  ]) {
    const deck = D.presets.find(d => d.id === 'standard-' + key);
    assert.ok(size(deck, 'cards', spell));
    let sources = 0;
    for (const {name,n} of deck.cards.filter(c => M.DEFS[c.name].types.includes('Land'))) {
      const game = new M.Game({format:'standard', seed:17, paced:false});
      const bot = game.addPlayer('Bot', deck, null, true);
      const other = game.addPlayer('Rival', deck, null, true);
      for (const p of [bot,other]) p.controller = new M.AIController(p, {difficulty:'normal'});
      game.turnNo = 1;
      game.turnPlayer = bot;
      game.phase = 'main1';
      game.step = 'main';
      const [land, oneDrop] = [name,spell].map(card => new M.CardInst(M.DEFS[card],bot));
      land.zone = oneDrop.zone = 'hand';
      bot.hand.push(land, oneDrop);
      game.recalc();
      assert.ok(await game.playLand(bot,land), name);
      if (game.canPayMana(bot, M.parseCost(oneDrop.def.cost))) sources += n;
    }
    assert.ok(sources >= 12, deck.name + ' has only ' + sources + ' first-turn sources for ' + spell);
  }
});

test('the entire supported Standard pool, including Standard-only additions, resolves without alias collisions', () => {
  const names = M.STANDARD_CATALOG.legal;
  const list = imported(['Deck', ...names.map(name => '1 ' + name)].join('\n'));
  assert.ok(list.ok, list.errors.join(' '));
  assert.equal(list.mainCount, names.length);
  assert.equal(list.deck.cards.length, names.length);
  assert.ok(list.deck.cards.some(({name}) => M.CARD_CATALOG[name].standardImportEligible));
});

test('Arena, Moxfield and SB: exports retain sideboards, counts, tags and canonical card names', () => {
  const list = D.parse([
    'About', 'Name Practice list', 'Deck', '56 Plains (FDN) 272',
    '1x Healer’s Hawk (GRN) 14 *F*', "2 [FDN:17] Healer's Hawk", "1 healer's hawk", '',
    'Sideboard (3)', 'Instants (2)', '2x Get Lost', '1 Elspeth’s Smite',
    'Maybeboard', '3 Sol Ring', 'Tokens', '1 Rabbit',
  ].join('\r\n'));
  const v = D.validate(list);
  assert.ok(v.ok, v.errors.join(' '));
  assert.equal(v.deck.name, 'Practice list');
  assert.equal(size(v.deck,'cards',"Healer's Hawk"), 4);
  assert.equal(size(v.deck,'sideboard','Get Lost'), 2);
  assert.equal(size(v.deck,'sideboard',"Elspeth's Smite"), 1);
  assert.equal(v.sideCount, 3);
  const sb = imported('60 Island\nSB: 3 Negate\n1 Spell Pierce [Sideboard]\n2 Forest');
  assert.ok(sb.ok, sb.errors.join(' '));
  assert.equal(sb.mainCount, 62);
  assert.equal(sb.sideCount, 4);
});

test('Standard enforces shared copy limits across aliases and zones while allowing printed exceptions', () => {
  assert.equal(D.copyLimit('Island'), Infinity);
  assert.equal(D.copyLimit('Hare Apparent'), Infinity);
  assert.equal(D.copyLimit('Llanowar Elves'), 4);
  assert.equal(D.copyLimit('Unholy Annex // Ritual Chamber'), 4);
  assert.ok(imported('30 Plains\n30 Hare Apparent\nSideboard\n15 Hare Apparent').ok);
  assert.ok(imported('53 Forest\n7 Slime Against Humanity').ok);
  assert.ok(imported('60 Forest\n4 Llanowar Elves').ok);
  assert.ok(imported('56 Swamp\n4 Unholy Annex\nSideboard\n1 Unholy Annex // Ritual Chamber').errors.join(' ').includes('at most 4'));
  assert.equal(imported('60 Island\nSideboard\n4 Negate\n1 negate').ok, false);
  assert.equal(imported('59 Forest\nSideboard\n1 Forest').ok, false);
  assert.equal(imported('60 Forest\nSideboard\n16 Forest').ok, false);
  assert.equal(imported('60 Forest\nSideboard\n15 Forest').ok, true);
});

test('unknown, banned, unsupported, malformed and Commander-only entries cannot reach the engine', () => {
  const banned = M.STANDARD_CATALOG.banned[0];
  assert.ok(D.isBanned(banned));
  assert.equal(D.isLegal(banned), false);
  assert.match(imported('60 Island\nSideboard\n1 ' + banned).errors.join(' '), /banned/);
  assert.match(imported('60 Island\n1 Sol Ring').errors.join(' '), /not legal/);
  for (const line of ['1 Unrecognized deck card', '1 __proto__', 'https://example.org/decks/1',
    'Commander\n1 Island', '1 Island *CMDR*', '0 Island', 'SB: 0 Island', '-2 Island', '2.5 Island',
    'Sideboard\n999999999999999999999 Island', 'Sideboard\n4x', '999999999 Island']) {
    assert.equal(imported('60 Island\n' + line).ok, false, line);
  }
  for (const n of [0, -1, NaN, Infinity, 0.5, '1']) {
    assert.equal(D.validate({cards: [{name: 'Island', n: 60}, {name: 'Island', n}]}).ok, false);
  }
  assert.equal(D.validate({cards: [{name: 'Island', n: 60}], commanders:['Island']}).ok, false);
});

test('AI post-board lists respond to public strategy and preserve registered cards and land counts', () => {
  const strategies = ['aggro','tempo','midrange','ramp','combo','control'];
  for (const deck of D.presets) {
    const original = D.exportText(deck);
    const plans = new Set();
    for (const standardArchetype of strategies) {
      const opponent = {standardArchetype, get cards() { throw new Error('private list'); }};
      const post = D.sideboard(deck, opponent);
      const v = D.validate(post);
      assert.ok(v.ok, deck.name + ' — ' + v.errors.join(' '));
      assert.ok(D.samePool(deck, post));
      assert.equal(v.mainCount, 60);
      assert.equal(v.sideCount, 15);
      for (const {name,n} of deck.cards.filter(c => M.DEFS[c.name].types.includes('Land'))) {
        assert.equal(size(post, 'cards', name), n);
      }
      plans.add(D.exportText(post));
    }
    assert.ok(plans.size > 1, deck.name);
    assert.equal(D.exportText(deck), original);
  }
  const black = D.presets.find(d => d.id === 'standard-black-demons');
  const fast = D.sideboard(black, {standardArchetype:'aggro'});
  const slow = D.sideboard(black, {standardArchetype:'control'});
  assert.ok(size(fast,'cards','Stab') > size(slow,'cards','Stab'));
  assert.ok(size(fast,'cards','Duress') < size(slow,'cards','Duress'));
  fast.sideboard[0].n++;
  assert.equal(D.samePool(black, fast), false);
});

// Set MTG_STANDARD_GAMES=1 to play each pairing twice, before and after boarding.
test('full bot games with every Standard preset', {skip: process.env.MTG_STANDARD_GAMES !== '1'}, async t => {
  for (let i = 0; i < D.presets.length; i += 2) {
    const a = D.presets[i], b = D.presets[(i + 1) % D.presets.length];
    for (const first of [0, 1]) {
      const players = first ? [D.sideboard(a,b), D.sideboard(b,a)] : [a,b];
      const game = M.newGame({format:'standard', standardDecks:players, startingPlayerIndex:first,
        seed:3500+i+first, difficulty:'normal', aiStyles:['balanced'], paced:false, maxTurns:100});
      let decisions = 0;
      for (const player of game.players) {
        const choose = player.controller.decide.bind(player.controller);
        player.controller.decide = async (...args) => {
          if (++decisions > 3000) throw new Error('Decision loop in ' + player.deck.name);
          return choose(...args);
        };
      }
      await game.start();
      assert.ok(game.gameOver && game.winner && game.turnNo < game.maxTurns, a.name + ' vs ' + b.name);
      t.diagnostic([a.name, b.name, game.winner.deck.name, game.turnNo, decisions].join(' / '));
    }
  }
});
