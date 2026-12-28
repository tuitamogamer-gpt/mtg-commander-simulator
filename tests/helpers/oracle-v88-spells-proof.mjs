import assert from 'node:assert/strict';
import { scenario, stickerSetup, total } from './oracle-scenario.mjs';

export async function operationProofV88Spells(M, entry, op, role, h) {
  if (op.kind !== 'printed-card-v88') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Camouflage':
      case 'Melee':
      case 'Gaze of Pain': {
        const { g, b, perm, play, zone, choices, settle, fire, creature } = start();

        const foe = creature(),
          host = perm();
        if (name === 'Gaze of Pain') await play();
        host.attacking = b;
        host.wasBlocked = !positive;
        g.tap(host);
        g.phase = 'combat';
        g.step = 'attackers';
        g.combat = { attackers: [host] };
        if (name !== 'Gaze of Pain') await play();
        if (name === 'Camouflage') {
          choices({ options: [positive ? '0' : 'none'] }, b);
          const blocks = await M.oracleChooseBlocksV88(g, b, [host], [foe], b);
          assert.equal(blocks.length, +positive);
          if (positive) assert.ok(blocks[0].attacker === host && blocks[0].blocker === foe);
        } else {
          choices({ aim: [foe], may: true });
          await fire('blockersDeclared');
          await g.checkSBA();
          await settle();
          if (name === 'Gaze of Pain') {
            zone(foe, positive ? 'graveyard' : 'battlefield');
            assert.equal(g.dmgAmount(host, 'normal'), positive ? 0 : 2);
          } else {
            assert.equal(!!host.attacking, !positive);
            assert.equal(!!host.tapped, !positive);
          }
        }
        break;
      }
      case 'Celestial Reunion': {
        const { perm, put, play, zone, choices, top } = start();

        const host = perm(),
          other = put('Grizzly Bears'),
          card = top('Grizzly Bears');
        choices({
          x: 2,
          may: positive,
          options: positive ? ['yes', 'Bear'] : ['no'],
          cards: positive ? [[host, other], card] : [card],
        });
        await play(put(name), { xVal: 2 });
        zone(card, positive ? 'battlefield' : 'hand');
        zone(other, 'hand');
        break;
      }
      case "Ertai's Meddling": {
        const { put, announce, play, zone, targets, fire, counter } = start();

        const card = put('Grizzly Bears'),
          so = await announce(card);
        targets(so);
        await play(put(name), { xVal: positive ? 1 : 2 });
        zone(card, 'exile');
        assert.equal(counter(card, 'delay'), positive ? 1 : 2);
        await fire('upkeep');
        zone(card, positive ? 'battlefield' : 'exile');
        if (!positive) {
          await fire('upkeep');
          zone(card, 'battlefield');
        }
        break;
      }
      case 'Formation':
      case 'Escape Detection': {
        const { a, perm, play, zone, targets, fire, creature } = start();

        const one = perm(),
          other = creature(),
          host = positive ? one : other,
          n = a.library.length;
        targets(host);
        await play();
        if (name === 'Formation') {
          assert.ok(host.kw('banding'));
          assert.equal(a.library.length, n);
          await fire('upkeep');
        } else zone(host, 'hand');
        assert.equal(a.library.length, n - 1);
        zone(positive ? other : one, 'battlefield');
        break;
      }
      case 'Fatal Lore': {
        const { a, b, play, zone, choices, creature } = start();

        const x = creature(),
          y = creature(),
          n = a.library.length;
        choices({ aim: positive ? [[x, y]] : [] });
        choices({ options: [positive ? 'destroy' : 'draw'], x: 2 }, b);
        await play();
        zone(x, positive ? 'graveyard' : 'battlefield');
        zone(y, x.zone);
        assert.equal(a.library.length, n - (positive ? 0 : 3));
        assert.equal(b.hand.length, positive ? 2 : 0);
        break;
      }
      case 'Fear of Abduction': {
        const { b, perm, play, zone, choices, kill, creature } = start();

        const mine = perm(),
          enemy = creature(),
          second = perm('Serra Angel', b);
        choices({ cards: [mine], aim: [positive ? enemy : second] });
        const s = await play();
        zone(mine, 'exile');
        zone(positive ? enemy : second, 'exile');
        zone(positive ? second : enemy, 'battlefield');
        await kill(s);
        zone(mine, 'hand');
        zone(positive ? enemy : second, 'hand');
        break;
      }
      case "Hulk's Thunderclap":
      case 'Finishing Move': {
        const { g, a, b, perm, dummy, play, zone, choices, creature } = start();

        const s = perm(),
          target = creature(),
          ring = perm('Sol Ring', b);
        if (name === 'Finishing Move') {
          const key = stickerSetup(M, g, a);
          choices({ aim: [s, target], cards: [positive ? s : []], options: [key('Ancestral')] });
          await play();
          assert.equal(a.counters.ticket, 2);
          assert.equal(s.name.includes('Ancestral'), positive);
        } else {
          const gamma = perm(dummy('Mutant', ['Creature'], { subtypes: ['Gamma'] }));
          choices({ aim: [s, target, ...(positive ? [ring] : [])], may: positive, cards: positive ? [gamma] : [] });
          await play();
          zone(ring, positive ? 'graveyard' : 'battlefield');
        }
        zone(target, 'graveyard');
        zone(s, 'battlefield');
        break;
      }
      case 'Guardian Angel':
      case 'Martyrdom': {
        const { g, a, perm, put, play, targets, activate, own, creature } = start();

        const host = perm('Serra Angel'),
          foe = creature();
        if (name === 'Guardian Angel') {
          targets(a);
          const s = await play(put(name), { xVal: 2 });
          if (positive) await activate(s, r => r.v88PriorityAction?.kind === 'guardian');
          await g.damageBatch([{ src: foe, target: a, n: 4 }]);
          assert.equal(a.life, own - (positive ? 1 : 2));
        } else {
          targets(host);
          await play();
          if (positive) {
            targets(a);
            await activate(host);
          }
          await g.damageBatch([{ src: foe, target: a, n: 1 }]);
          assert.equal(host.damage, +positive);
          assert.equal(a.life, own - !positive);
        }
        break;
      }
      case 'Light Up the Night': {
        const { b, perm, put, play, targets, life } = start();

        const s = perm('Serra Angel', b);
        targets(positive ? s : b);
        await play(put(name), { xVal: 2 });
        assert.equal(s.damage, positive ? 3 : 0);
        assert.equal(b.life, life - (positive ? 0 : 2));
        break;
      }
      case 'Lightning Storm':
      case 'Torrent of Lava': {
        const { b, perm, put, announce, zone, targets, choices, settle, activate, life } = start();

        const lightning = name === 'Lightning Storm',
          s = put(name),
          land = put('Forest'),
          ally = perm(),
          angel = perm('Serra Angel');
        if (lightning) targets(b);
        await announce(s, lightning ? {} : { xVal: 2 });
        if (positive) {
          choices({ cards: [land], may: false });
          await activate(lightning ? s : ally, r => r.v88PriorityAction);
        } else await settle();
        if (lightning) {
          zone(land, positive ? 'graveyard' : 'hand');
          assert.equal(b.life, life - (positive ? 5 : 3));
        } else {
          zone(ally, positive ? 'battlefield' : 'graveyard');
          assert.equal(angel.damage, 0);
          if (positive) assert.ok(ally.tapped && ally.damage === 1);
        }
        break;
      }
      case "Nahiri's Sacrifice":
      case 'Spoils of War': {
        const { b, perm, put, play, zone, choices, creature, counter } = start();

        const spoils = name === 'Spoils of War',
          ally = perm('Serra Angel'),
          target = spoils ? ally : creature();
        const first = put('Grizzly Bears', 'graveyard', b);
        put('Forest', 'graveyard', b);
        if (positive) put('Sol Ring', 'graveyard', b);
        const paid = perm(positive ? 'Grizzly Bears' : 'Sol Ring');
        choices({ aim: [target], cards: spoils ? [] : [paid] });
        await play(put(name), spoils ? {} : { xVal: paid.mv });
        if (spoils) {
          assert.equal(counter(ally), positive ? 2 : 1);
          zone(first, 'graveyard');
        } else {
          zone(paid, 'graveyard');
          zone(target, positive ? 'graveyard' : 'battlefield');
        }
        break;
      }
      case 'Piracy': {
        const { g, a, b, perm, put, play, zone, settle, offer } = start();

        const land = perm('Forest', b);
        if (positive) await play();
        for (const k of Object.keys(a.pool)) a.pool[k] = 0;
        const spell = put('Llanowar Elves');
        assert.equal(!!offer(spell), positive);
        if (positive) {
          assert.ok(await g.castSpell(a, spell, { from: 'hand' }));
          await settle();
          zone(spell, 'battlefield');
        }
        assert.equal(!!land.tapped, positive);
        break;
      }
      case 'Quenchable Fire': {
        const { b, play, targets, fire, activate, life } = start();

        targets(b);
        const s = await play();
        assert.equal(b.life, life - 3);
        if (positive) await activate(s, r => r.v88PriorityAction?.kind === 'quench', b);
        await fire('upkeep');
        assert.equal(b.life, life - (positive ? 3 : 6));
        await fire('upkeep');
        assert.equal(b.life, life - (positive ? 3 : 6));
        break;
      }
      case 'Secret of Bloodbending': {
        const { g, a, b, put, zone, targets, allowed } = start();

        targets(b);
        const s = put(name),
          before = total(a);
        await allowed(s, a, r => !!r.alt?.oracleOptionalCostV14 === positive);
        zone(s, 'exile');
        assert.equal(total(a), before - (positive ? 14 : 4));
        assert.equal(!!g.c1516TurnControls?.some(r => r.subject === b.idx && r.controller === a.idx), positive);
        assert.equal(!!g.v88CombatControls?.some(r => r.controller === a && r.player === b), !positive);
        break;
      }
      case "Shaman's Trance": {
        const { a, b, put, play, zone, offer, allowed } = start();

        const spell = put('Think Twice', 'graveyard', b);
        assert.ok(offer(spell, b));
        assert.ok(!offer(spell));
        if (positive) await play();
        assert.equal(!!offer(spell), positive);
        assert.equal(!!offer(spell, b), !positive);
        await allowed(spell, positive ? a : b);
        zone(spell, 'exile');
        assert.equal(spell.owner, b);
        assert.equal((positive ? a : b).hand.length, 1);
        break;
      }
      case 'Soul Immolation': {
        const { b, perm, put, play, zone, choices, life, creature, counter } = start();

        const ally = perm('Serra Angel'),
          target = creature(),
          x = positive ? 2 : 1;
        choices({ cards: [ally] });
        await play(put(name), { xVal: x });
        assert.equal(counter(ally, '-1/-1'), x);
        assert.equal(b.life, life - x);
        zone(target, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Stunning Reversal': {
        const { g, a, play, zone, settle } = start();

        const s = await play();
        zone(s, 'exile');
        a.life = positive ? 0 : 2;
        await g.checkSBA();
        await settle();
        assert.ok(!a.lost);
        assert.equal(a.life, positive ? 1 : 2);
        assert.equal(a.hand.length, positive ? 7 : 0);
        break;
      }
      case 'Urgent Necropsy': {
        const { b, perm, put, play, zone, choices, creature } = start();

        const x = perm('Sol Ring', b),
          y = creature(),
          evidence = put('Serra Angel', 'graveyard');
        choices({ aim: [x, positive ? y : [], [], []], cards: [evidence] });
        await play();
        zone(evidence, 'exile');
        zone(x, 'graveyard');
        zone(y, positive ? 'graveyard' : 'battlefield');
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
