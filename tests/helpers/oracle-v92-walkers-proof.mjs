import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV92Walkers(M, entry, op, role, h) {
  if (op.kind === 'commander-eligible-v62' && entry.implementation.some(o => o.kind === 'complete-face-v92')) {
    const { name, a, put, play, zone } = scenario(M, entry, role, h);
    const c = put(name, 'command');
    assert.ok(M.canBeCommander(c.def, { trustedFaceCommander: false }));
    c.commander = true;
    a.commanders.push(c);
    await play(c);
    zone(c, 'battlefield');
    assert.equal(c.cmdCasts, 1);
    return 2;
  }
  if (op.kind !== 'complete-face-v92') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Ashiok, Wicked Manipulator': {
        const { g, a, play, fire, own, tokens, counter, loyalty } = start();

        const s = await play(),
          n = a.library.length;
        await loyalty(s, -2);
        if (positive) await g.payLifeV92(a, 3, { source: s });
        else await g.loseLife(a, 3, s);
        assert.equal(a.library.length, n - 3 * positive);
        assert.equal(a.life, own - 3 * !positive);
        await fire('beginCombat');
        const nightmares = tokens('Nightmare');
        assert.equal(nightmares.length, 2);
        assert.ok(nightmares.every(c => counter(c) === Number(positive)));
        break;
      }
      case 'Chandra, Pyromaster': {
        const { b, play, targets, life, creature, loyalty } = start();

        const s = await play(),
          foe = creature();
        targets(b, positive ? foe : []);
        await loyalty(s, 1);
        assert.equal(b.life, life - 1);
        assert.equal(foe.damage, +positive);
        assert.equal(foe.cur.cantBlock, positive);
        break;
      }
      case 'Comet, Stellar Pup': {
        const { g, play, tokens, available, counter, loyalty } = start();

        const s = await play();
        g.rnd = () => (positive ? 0.99 : 0);
        await loyalty(s, 0);
        assert.equal(counter(s, 'loyalty'), positive ? 6 : 7);
        assert.equal(tokens('Squirrel').length, 2 * !positive);
        assert.equal(available(s), positive);
        if (positive) {
          g.rnd = () => 0;
          await loyalty(s, 0);
          await loyalty(s, 0);
          assert.ok(!available(s));
        }
        assert.ok(tokens('Squirrel').every(c => c.kw('haste')));
        break;
      }
      case 'Jace, Reality Sculptor': {
        const { g, a, b, perm, play, counter, loyalty } = start();

        const s = await play();
        perm('Island');
        perm('Island');
        const zero = r => r.card === s && r.ability?.loyalty === 0;
        assert.ok(!g.activatableList(a).some(zero));
        if (positive) {
          const last = b.library[0];
          s.counters.loyalty = 25;
          g.recalc();
          await loyalty(s, 0);
          assert.equal(b.library.length, 1);
          assert.ok(b.library[0] === last);
        } else {
          await loyalty(s, 1);
          const token = g.bf().find(c => c.isToken && c.hasSub('Jace'));
          assert.ok(token);
          assert.equal(counter(token, 'loyalty'), 2);
        }
        break;
      }
      case 'Kaito, Dancing Shadow': {
        const { a, b, perm, play, zone, choices, fire, available, loyalty } = start();

        const s = await play(),
          ally = perm(),
          n = a.hand.length;
        await loyalty(s, 0);
        assert.ok(!available(s));
        choices({ cards: [positive ? ally : []] });
        await fire('combatDamageGroupToPlayer', { cards: [ally], player: b });
        zone(ally, positive ? 'hand' : 'battlefield');
        assert.equal(available(s), positive);
        if (positive) await loyalty(s, 0);
        assert.ok(!available(s));
        assert.equal(a.hand.length, n + 1 + 2 * positive);
        break;
      }
      case 'Karn Liberated': {
        const { g, a, b, play, zone, targets, creature, loyalty } = start();

        const s = await play(),
          foe = creature();
        s.counters.loyalty = 17;
        targets(foe);
        await loyalty(s, -3);
        zone(foe, 'exile');
        if (!positive) await g.move(foe, 'hand');
        for (const p of [a, b])
          p.deck = {
            name: 'Restart',
            commander: 'Isamaru, Hound of Konda',
            cards: [
              { name: 'Isamaru, Hound of Konda', n: 1 },
              { name: 'Plains', n: 19 },
              { name: 'Grizzly Bears', n: 1 },
            ],
          };
        g.turnNo++;
        g.recalc();
        await assert.rejects(loyalty(s, -14), e => e === g.v92RestartSignal && e.restart);
        assert.equal(g.v92RestartPending.cards.length, +positive);
        await g.performRestartV92();
        assert.ok(g.turnPlayer === a);
        assert.equal(g.creatures(a).filter(c => c.name === foe.name && c.owner === b).length, +positive);
        assert.equal(b.hand.length, 7);
        assert.equal(b.library.length, 13 - positive);
        break;
      }
      case 'Karn, Living Legacy': {
        const { g, a, b, perm, play, zone, choices, top, activate, life, loyalty } = start();

        const s = await play(),
          n = total(a);
        if (positive) {
          const rock = perm('Sol Ring');
          s.counters.loyalty = 7;
          g.recalc();
          await loyalty(s, -7);
          const emblem = a.emblems.at(-1);
          assert.ok(emblem);
          choices({ cards: [rock], aim: [b] });
          await activate(emblem, r => r.v92KarnEmblem);
          assert.ok(rock.tapped);
          assert.equal(b.life, life - 1);
        } else {
          const card = top('Grizzly Bears'),
            last = top('Forest');
          choices({ x: 2, cards: [card] });
          await loyalty(s, -1);
          zone(card, 'hand');
          assert.ok(a.library[0] === last);
          assert.equal(total(a), n - 2);
          g.turnNo++;
          const hand = a.hand.length;
          choices({ x: 0 });
          await loyalty(s, -1);
          assert.equal(a.hand.length, hand);
        }
        break;
      }
      case "Kaya, Spirits' Justice": {
        const { g, a, put, play, choices, settle } = start();

        await play();
        const card = put('Grizzly Bears', 'graveyard');
        const [token] = await g.makeTokens(M.TOKENS.treasure, a);
        choices({ aim: [token], cards: [positive ? card : []] });
        await g.move(card, 'exile');
        await settle();
        assert.equal(token.hasSub('Bear'), positive);
        assert.equal(token.kw('flying'), positive);
        await g.runCleanupPhaseV80(a);
        assert.ok(token.hasSub('Treasure') && !token.kw('flying'));
        break;
      }
      case 'Ob Nixilis, the Adversary': {
        const { g, perm, play, zone, choices, counter } = start();

        const host = perm();
        choices({ may: positive, cards: [host] });
        const s = await play();
        zone(host, positive ? 'graveyard' : 'battlefield');
        const copies = g.bf().filter(c => c.isToken && c.name === name);
        assert.equal(copies.length, +positive);
        assert.equal(counter(s, 'loyalty'), 3);
        if (positive) {
          assert.equal(counter(copies[0], 'loyalty'), 2);
          assert.ok(!copies[0].cur.super.includes('Legendary'));
        }
        break;
      }
      case 'Sivitri, Dragon Master': {
        const { g, a, play, creature, loyalty } = start();

        const s = await play(),
          foe = creature();
        await loyalty(s, 1);
        assert.ok(!g.attackTargetIsFree(foe, positive ? a : s));
        await g.runBeginningPhase(a);
        assert.ok(g.attackTargetIsFree(foe, positive ? a : s));
        break;
      }
      case 'Space Beleren': {
        const { g, b, put, play, choices, settle, counter, loyalty } = start();

        const s = await play();
        choices({ options: ['alpha'] });
        const ally = await play(put('Grizzly Bears'));
        choices({ options: [positive ? 'alpha' : 'beta'] }, b);
        const foe = put('Grizzly Bears', 'hand', b);
        await g.putPermanentOntoBattlefield(foe, b);
        await settle();
        choices({ options: ['alpha'] });
        await loyalty(s, -1);
        assert.equal(counter(ally), 1);
        assert.equal(counter(foe), +positive);
        break;
      }
      case 'Tamiyo, Collector of Tales': {
        const { a, play, zone, choices, top, loyalty } = start();

        const s = await play(),
          n = a.library.length,
          card = top('Grizzly Bears'),
          extra = top('Island');
        choices({ options: [positive ? 'Grizzly Bears' : 'Serra Angel'] });
        await loyalty(s, 1);
        zone(card, positive ? 'hand' : 'graveyard');
        zone(extra, 'graveyard');
        assert.equal(a.library.length, n - 2);
        break;
      }
      case 'Tasha, the Witch Queen': {
        const { g, a, b, put, play, zone, targets, tokens, pick, counter, loyalty } = start();

        const s = await play(),
          card = put('Divination', 'graveyard', b),
          n = a.hand.length;
        targets(positive ? card : []);
        await loyalty(s, 1);
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(counter(card, 'page'), +positive);
        assert.equal(a.hand.length, n + 1);
        if (positive) {
          g.turnNo++;
          pick(card);
          await loyalty(s, -3);
          zone(card, 'graveyard');
          assert.equal(tokens('Demon').length, 1);
          assert.equal(a.hand.length, n + 3);
        }
        break;
      }
      case 'Vivien, Arkbow Ranger': {
        const { g, a, play, zone, choices, outside, loyalty } = start();

        const [card] = outside('Grizzly Bears');
        const s = await play();
        s.counters.loyalty = 5;
        g.recalc();
        choices({ cards: [positive ? card : []] });
        await loyalty(s, -5);
        zone(card, positive ? 'hand' : 'outside-game');
        assert.equal(a.outsideGameV87.includes(card), !positive);
        assert.ok(a.outsideGameV87 === a['outside-game']);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
