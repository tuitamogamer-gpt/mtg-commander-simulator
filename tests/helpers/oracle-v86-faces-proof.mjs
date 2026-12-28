import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV86Faces(M, entry, op, role, h) {
  if (op.kind !== 'complete-face-v86') return null;
  for (const positive of [true, false]) {
    const {
      name,
      g,
      a,
      b,
      perm,
      put,
      dummy,
      play,
      zone,
      targets,
      drive,
      force,
      choices,
      settle,
      fire,
      offer,
      allowed,
      hit,
      top,
      activate,
      attack,
      kill,
      yes,
    } = scenario(M, entry, role, h);
    const life = b.life,
      own = a.life;
    const creature = (p = b) => perm('Grizzly Bears', p);
    const tokens = (type, p = a) => g.creatures(p).filter(c => c.isToken && c.hasSub(type));
    const pick = (...cards) => drive(q => (q.type === 'chooseCards' ? force(q, ...cards) : q));
    const available = (source, p = a) => g.activatableList(p).some(r => r.card === source);
    const counter = (c, k = '+1/+1') => c.counters[k] || 0;
    const source = () => perm(name),
      side = entry.oraclePrintedName || name;
    const testFace = (s, change = positive) =>
      assert.equal(s.oracleFace, change ? (entry.oracleFace === 'front' ? 'back' : 'front') : entry.oracleFace, side);
    const walk = () => {
      const s = source();
      s.counters.loyalty = 9;
      g.recalc();
      return s;
    };
    const loyalty = (src, n) => activate(src, r => r.ability?.loyalty === n);
    const combat = (...cards) => {
      g.phase = 'combat';
      g.step = 'attackers';
      g.combat = { attackers: cards };
      for (const c of cards) c.attacking = b;
    };
    const clear = () => {
      for (const k in a.pool) a.pool[k] = 0;
    };
    const red = () => perm('Raging Goblin');
    const storeMana = c => {
      clear();
      a.pool.C = Number(!positive);
      if (!positive) c.tapped = true;
    };
    switch (side) {
      case 'Aang, at the Crossroads': {
        const s = source();
        await kill(perm('Grizzly Bears', positive ? a : b));
        testFace(s, false);
        await fire('upkeep', { player: b });
        testFace(s);
        break;
      }
      case 'Ajani, Nacatl Pariah': {
        const s = source();
        yes(positive);
        await kill(perm('Savannah Lions'));
        testFace(s);
        if (positive) assert.ok(s.counters.loyalty > 0);
        break;
      }
      case 'Ajani, Nacatl Avenger': {
        const s = walk();
        if (positive) red();
        targets(b);
        await loyalty(s, 0);
        assert.equal(tokens('Cat').length, 1);
        assert.equal(b.life, positive ? life - 2 : life);
        break;
      }
      case 'Arcee, Sharpshooter':
      case 'Jetfire, Ingenious Scientist': {
        const s = source(),
          jet = side.startsWith('Jetfire'),
          foe = creature(),
          host = jet ? perm('Sol Ring') : s;
        if (positive) g.addCounters(host, '+1/+1', 1, false, a);
        assert.equal(available(s), positive);
        if (positive) {
          if (jet) clear();
          choices({ aim: [jet ? a : foe], cards: [host], x: 1 });
          await activate(s);
          assert.equal(counter(host), 0);
          if (jet) assert.equal(a.pool.C, 1);
          else assert.equal(foe.damage, 1);
        }
        testFace(s);
        break;
      }
      case 'Arcee, Acrobatic Coupe': {
        const s = source(),
          ally = perm('Serra Angel', positive ? a : b);
        targets(ally);
        await play(put('Lightning Bolt'));
        assert.equal(counter(s), Number(positive));
        break;
      }
      case 'Avatar Aang': {
        const s = source();
        for (const event of ['earthbend', 'airbend', 'waterbend', positive ? 'firebend' : 'waterbend'])
          await fire(event);
        testFace(s);
        assert.ok(a.hand.length >= 4);
        break;
      }
      case 'Aang, Master of Elements': {
        const s = source();
        yes(positive);
        await fire('upkeep');
        testFace(s);
        assert.equal(counter(s), positive ? 4 : 0);
        assert.equal(a.life, positive ? own + 4 : own);
        assert.equal(b.life, positive ? life - 4 : life);
        break;
      }
      case 'Tecutlan, the Searing Rift':
      case 'The Myriad Pools':
      case 'Barracks of the Thousand': {
        const s = source(),
          ally = perm(),
          gift = top('Sol Ring');
        storeMana(s);
        choices({ aim: [ally], cards: [gift], may: false });
        assert.ok(await g.castSpell(a, put('Sol Ring'), { from: 'hand' }));
        await settle();
        assert.equal(s.tapped, true);
        if (side.startsWith('The Myriad')) assert.equal(ally.name === 'Sol Ring', positive);
        else if (side.startsWith('Barracks')) assert.equal(tokens('Gnome').length, Number(positive));
        else assert.equal(gift.zone !== 'library', positive);
        break;
      }
      case 'Cyclonus, Cybertronian Fighter': {
        const s = source();
        await hit(positive ? s : perm());
        testFace(s);
        break;
      }
      case 'Eirdu, Carrier of Dawn': {
        const s = source(),
          ally = perm();
        s.tapped = true;
        clear();
        a.pool.C = 1;
        if (!positive) ally.tapped = true;
        const c = put('Grizzly Bears');
        assert.equal(!!offer(c), positive);
        if (positive) {
          await allowed(c);
          assert.ok(ally.tapped);
        }
        break;
      }
      case 'Enduring Angel': {
        const s = source();
        await g.loseLife(a, own - (positive ? 0 : 1));
        await settle();
        testFace(s);
        assert.equal(a.life, positive ? 3 : 1);
        assert.ok(!a.lost);
        break;
      }
      case 'Grist, Voracious Larva': {
        const s = source();
        yes(true);
        await g.putPermanentOntoBattlefield(put('Grizzly Bears', positive ? 'graveyard' : 'hand'), a);
        await settle();
        testFace(s);
        break;
      }
      case 'Grist, the Plague Swarm': {
        const s = walk(),
          one = top('Forest'),
          two = top(positive ? 'Black Knight' : 'Forest');
        await loyalty(s, 1);
        zone(one, 'graveyard');
        zone(two, 'graveyard');
        assert.equal(counter(tokens('Insect')[0], 'deathtouch'), Number(positive));
        break;
      }
      case 'Grub, Notorious Auntie': {
        const s = source(),
          ally = perm();
        combat(s);
        pick(...(positive ? [ally] : []));
        await attack(s);
        assert.equal(counter(ally, '-1/-1'), Number(positive));
        assert.equal(tokens('Bear').length, Number(positive));
        await fire('endStep');
        assert.equal(tokens('Bear').length, 0);
        break;
      }
      case 'Ravager of the Fells': {
        const s = source(),
          foe = creature();
        targets(b, positive ? [foe] : []);
        await fire('transformed', { card: s });
        assert.equal(b.life, life - 2);
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case "Innkeeper's Talent": {
        const s = source(),
          ally = perm();
        await activate(s);
        if (positive) await activate(s);
        targets(ally);
        await fire('beginCombat');
        assert.equal(counter(ally), positive ? 2 : 1);
        break;
      }
      case 'Jacob Hauken, Inspector': {
        const s = source(),
          gift = top('Grizzly Bears');
        choices({ cards: [gift], may: positive });
        await activate(s);
        testFace(s);
        zone(gift, 'exile');
        assert.ok(gift.faceDown);
        assert.equal(!!offer(gift), positive);
        break;
      }
      case "Hauken's Insight": {
        const s = source(),
          gift = top('Grizzly Bears');
        await fire('upkeep');
        zone(gift, 'exile');
        assert.ok(gift.faceDown);
        if (!positive) await kill(s);
        assert.equal(!!offer(gift), positive);
        if (positive) {
          const bank = total(a);
          await allowed(gift);
          assert.equal(total(a), bank);
        }
        break;
      }
      case 'Jadzi, Oracle of Arcavios': {
        source();
        const gift = top(positive ? 'Forest' : 'Grizzly Bears'),
          bank = total(a);
        choices({ aim: [b], may: true, cards: [gift] });
        await play(put('Lightning Bolt'));
        zone(gift, 'battlefield');
        assert.equal(bank - total(a), positive ? 1 : 2);
        break;
      }
      case 'Megatron, Tyrant': {
        const s = source(),
          bolt = put('Lightning Bolt', 'hand', b);
        g.phase = 'combat';
        assert.ok(!offer(bolt, b));
        g.phase = 'main2';
        await g.loseLife(b, 3);
        yes(positive);
        const n = a.pool.C;
        await fire('postcombatMain');
        testFace(s);
        assert.equal(a.pool.C - n, positive ? 3 : 0);
        break;
      }
      case 'Megatron, Destructive Force': {
        const s = source(),
          ring = perm('Sol Ring'),
          foe = creature();
        combat(s);
        choices({ cards: [positive ? [ring] : []], aim: [foe] });
        await attack(s);
        zone(ring, positive ? 'graveyard' : 'battlefield');
        assert.equal(foe.damage, Number(positive));
        break;
      }
      case 'Green Goblin': {
        source();
        const card = put('Grizzly Bears');
        if (positive) await g.discard(a, [card]);
        else await g.move(card, 'graveyard');
        assert.equal(!!offer(card, a, r => r.alt?.mayhem), positive);
        if (positive) await allowed(card);
        break;
      }
      case 'Ojer Axonil, Deepest Might': {
        const s = source(),
          ally = red();
        await g.damageBatch([{ src: ally, target: b, n: 1 }], { combat: !positive });
        assert.equal(life - b.life, positive ? s.power : 1);
        break;
      }
      case 'Temple of Power': {
        const s = source(),
          goblin = red(),
          foe = creature();
        await g.damageBatch([
          { src: goblin, target: b, n: 2 },
          { src: goblin, target: foe, n: positive ? 2 : 1 },
        ]);
        await g.damageBatch([{ src: goblin, target: b, n: 2 }], { combat: true });
        await settle();
        assert.equal(a.turnState.v86RedNoncombat, positive ? 4 : 3);
        const ability = r => r.ability?.cost.mana === '{2}{R}';
        assert.equal(
          g.activatableList(a).some(r => r.card === s && ability(r)),
          positive
        );
        if (positive) await activate(s, ability);
        testFace(s);
        break;
      }
      case 'Oko, Lorwyn Liege': {
        const s = walk(),
          c = perm();
        targets(positive ? [c] : []);
        await loyalty(s, 2);
        assert.equal(c.hasSub('Elf'), positive);
        break;
      }
      case 'Oko, Shadowmoor Scion': {
        const s = walk(),
          c = perm();
        choices({ options: [positive ? 'Bear' : 'Elf'] });
        await loyalty(s, -6);
        assert.equal(a.emblems.length, 1);
        assert.equal(c.power, positive ? 5 : 2);
        break;
      }
      case 'Optimus Prime, Autobot Leader': {
        const s = source(),
          ally = perm('Savannah Lions');
        combat(ally);
        pick(ally);
        await fire('attackersDeclared', { player: a, attackers: [ally] });
        assert.equal(counter(ally), 2);
        assert.ok(ally.kw('trample'));
        await hit(positive ? ally : perm());
        testFace(s);
        break;
      }
      case 'Path of Mettle': {
        const ally = perm(),
          one = red(),
          two = red(),
          s = await play();
        assert.equal(ally.damage, 1);
        assert.equal(one.damage, 0);
        await fire('attackersDeclared', { player: a, attackers: [one, positive ? two : ally] });
        testFace(s);
        break;
      }
      case 'Metzali, Tower of Triumph': {
        const s = source(),
          ally = perm();
        if (positive) await attack(ally);
        await activate(s, r => r.ability?.cost.mana === '{2}{W}');
        zone(ally, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Amazing Spider-Man': {
        source();
        const ally = perm();
        ally.tapped = positive;
        const spell = put('Isamaru, Hound of Konda');
        const web = r => r.alt?.oracleWebSlingingCost;
        assert.equal(!!offer(spell, a, web), positive);
        if (positive) {
          pick(ally);
          await allowed(spell, a, web);
          zone(ally, 'hand');
        }
        break;
      }
      case 'Prowl, Stoic Strategist': {
        const s = source(),
          ally = perm();
        ally.tapped = true;
        targets(positive ? [ally] : []);
        await attack(s);
        zone(ally, positive ? 'exile' : 'battlefield');
        if (positive) await allowed(ally);
        testFace(s);
        break;
      }
      case 'Ral, Monsoon Mage': {
        const s = source(),
          rnd = g.rnd;
        choices({ aim: [b], options: ['heads'], may: true });
        g.rnd = () => (positive ? 0.1 : 0.9);
        try {
          await play(put('Lightning Bolt'));
        } finally {
          g.rnd = rnd;
        }
        testFace(s);
        assert.equal(a.life, own - Number(!positive));
        if (positive) assert.equal(s.counters.loyalty, 3);
        break;
      }
      case 'Ral, Leyline Prodigy': {
        const s = walk(),
          spell = top('Lightning Bolt'),
          card = put('Divination');
        if (positive) {
          await loyalty(s, -8);
          zone(spell, 'exile');
          targets(b);
          const bank = total(a);
          await allowed(spell);
          assert.equal(total(a), bank);
          assert.equal(b.life, life - 3);
        } else {
          const base = g.spellCost(a, card).generic;
          await loyalty(s, 1);
          assert.equal(g.spellCost(a, card).generic, base - 1);
        }
        break;
      }
      case 'Ratchet, Field Medic': {
        const s = source(),
          card = put('Sol Ring', 'graveyard');
        choices({ may: positive, aim: [card] });
        await g.gainLife(a, 2, s);
        await settle();
        testFace(s);
        zone(card, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Runo Stromkirk': {
        const s = source(),
          gift = top(positive ? 'Colossal Dreadmaw' : 'Grizzly Bears');
        yes(true);
        await fire('upkeep');
        testFace(s);
        zone(gift, 'library');
        break;
      }
      case 'Krothuss, Lord of the Deep': {
        const s = source(),
          ally = perm(dummy('Sea', ['Creature'], { subtypes: [positive ? 'Kraken' : 'Fish'] }));
        combat(s, ally);
        targets(ally);
        await attack(s);
        assert.equal(g.creatures(a).filter(c => c.isToken && c.tapped && c.attacking === b).length, positive ? 2 : 1);
        break;
      }
      case 'Sephiroth, Fabled SOLDIER': {
        const s = source(),
          n = positive ? 4 : 3;
        for (let i = 0; i < n; i++) {
          targets(b);
          await kill(perm());
        }
        testFace(s);
        assert.equal(a.life, own + n);
        assert.equal(b.life, life - n);
        assert.equal(a.emblems.length, Number(positive));
        break;
      }
      case 'Sephiroth, One-Winged Angel': {
        const s = source(),
          ally = perm();
        pick(...(positive ? [ally] : []));
        await attack(s);
        zone(ally, positive ? 'graveyard' : 'battlefield');
        assert.equal(a.hand.length, Number(positive));
        break;
      }
      case 'Soundwave, Sonic Spy': {
        const s = source(),
          spell = put('Lightning Bolt', 'graveyard', b);
        const [token] = await g.makeTokens(M.TOKENS.zombie22, a);
        assert.ok(token?.isToken);
        drive(q =>
          q.type === 'chooseCards'
            ? force(q, q.from[0])
            : q.type === 'chooseTargets'
              ? force(q, q.candidates.includes(spell) ? spell : b)
              : q
        );
        await g.damageBatch([{ src: token, target: b, n: 1 }], { combat: positive });
        await settle();
        testFace(s);
        zone(spell, positive ? 'exile' : 'graveyard');
        assert.equal(b.life, positive ? life - 4 : life - 1);
        break;
      }
      case 'Soundwave, Superior Captain': {
        const s = source();
        await play(put(positive ? 'Sol Ring' : 'Grizzly Bears'));
        testFace(s, true);
        assert.ok(tokens('Robot').some(c => c.name === (positive ? 'Ravage' : 'Laserbeak')));
        break;
      }
      case 'Sygg, Wanderwine Wisdom': {
        const ally = perm();
        targets(ally);
        await play();
        await hit(positive ? ally : perm());
        assert.equal(a.hand.length, Number(positive));
        break;
      }
      case 'Sygg, Wanderbrine Shield': {
        const s = source(),
          ally = perm(),
          other = perm();
        targets(positive ? ally : other);
        await fire('transformed', { card: s });
        assert.equal(!!ally.cur.protectionFrom?.length, positive);
        assert.equal(!!other.cur.protectionFrom?.length, !positive);
        break;
      }
      case 'Tamiyo, Inquisitive Student': {
        const s = source();
        await g.draw(a, positive ? 3 : 2);
        await settle();
        testFace(s);
        break;
      }
      case 'Tamiyo, Seasoned Scholar': {
        const s = walk(),
          spell = put(positive ? 'Giant Growth' : 'Lightning Bolt', 'graveyard'),
          bank = total(a);
        targets(spell);
        await loyalty(s, -3);
        zone(spell, 'hand');
        assert.equal(total(a) - bank, Number(positive));
        break;
      }
      case 'The Tomb of Aclazotz': {
        const s = source(),
          gift = put('Grizzly Bears', 'graveyard'),
          other = put('Serra Angel', 'graveyard');
        if (positive) await activate(s);
        assert.equal(!!offer(gift), positive);
        if (positive) {
          await allowed(gift);
          assert.ok(gift.hasSub('Vampire') && counter(gift, 'finality') === 1);
          assert.ok(!offer(other));
          await kill(gift);
          zone(gift, 'exile');
        }
        break;
      }
      case 'Tetzin, Gnome Champion': {
        const gift = top('Sol Ring');
        pick(...(positive ? [gift] : []));
        await play();
        zone(gift, positive ? 'hand' : 'graveyard');
        assert.equal(a.graveyard.length, positive ? 2 : 3);
        break;
      }
      case 'The Golden-Gear Colossus': {
        const s = source(),
          relic = perm('The Everflowing Well // The Myriad Pools');
        targets(positive ? [relic] : []);
        await attack(s);
        assert.equal(relic.oracleFace, positive ? 'back' : 'front');
        assert.equal(tokens('Gnome').length, 2);
        break;
      }
      case 'Tovolar, Dire Overlord':
      case 'Tovolar, the Midnight Scourge': {
        const s = source();
        if (entry.oracleFace === 'front') {
          g.bomDayNight = 'day';
          const wolf = dummy('Howler', ['Creature'], { subtypes: ['Wolf'] });
          perm(wolf);
          if (positive) perm(wolf);
          await fire('upkeep');
          testFace(s);
        } else {
          g.bomDayNight = 'night';
          g.bomPreviousActive = a.idx;
          a.lastTurnSpellsCast = positive ? 2 : 1;
          await g.bomUpdateDayNight();
          testFace(s);
        }
        break;
      }
      case 'Ultimecia, Time Sorceress': {
        const s = source();
        for (let i = 0; i < (positive ? 8 : 7); i++) put('Island', 'graveyard');
        yes(true);
        await fire('endStep');
        testFace(s);
        assert.equal(a.exile.length, positive ? 8 : 0);
        break;
      }
      case 'Unstable Glyphbridge': {
        const ally = perm(),
          foe = creature(),
          angel = perm('Serra Angel', b);
        if (positive) {
          choices({ cards: [ally, foe] });
          await play();
        } else {
          await g.putPermanentOntoBattlefield(put(name), a);
          await settle();
        }
        zone(ally, 'battlefield');
        zone(foe, 'battlefield');
        zone(angel, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Sandswirl Wanderglyph': {
        source();
        const foe = creature(),
          spell = put('Grizzly Bears', 'hand', b);
        g.turnPlayer = b;
        if (positive) {
          await play(spell, {}, b);
          assert.ok(!g.canAttack(foe, a));
        } else {
          await fire('attackedPlayer', { player: b, defender: a });
          assert.ok(!offer(spell, b));
        }
        break;
      }
      case 'Uvilda, Dean of Perfection': {
        const s = source(),
          spell = put('Lightning Bolt');
        pick(spell);
        await activate(s);
        zone(spell, 'exile');
        assert.equal(counter(spell, 'refine'), 3);
        choices({ aim: [b], cards: [spell], may: true });
        for (let i = 0; i < (positive ? 3 : 2); i++) await fire('upkeep');
        zone(spell, positive ? 'graveyard' : 'exile');
        assert.equal(b.life, positive ? life - 3 : life);
        break;
      }
      case 'Volatile Arsonist':
      case 'Dire-Strain Anarchist': {
        const s = source(),
          foe = perm('Serra Angel', b),
          n = entry.oracleFace === 'front' ? 1 : 2;
        targets([foe], positive ? [b] : [], []);
        await attack(s);
        assert.equal(foe.damage, n);
        assert.equal(life - b.life, positive ? n : 0);
        break;
      }
      case 'Zenos yae Galvus': {
        const chosen = creature(),
          ally = perm();
        pick(chosen);
        const s = await play();
        zone(ally, 'graveyard');
        zone(chosen, 'battlefield');
        await kill(positive ? chosen : creature());
        testFace(s);
        break;
      }
      case 'Shinryu, Transcendent Rival': {
        const s = source();
        s.meta.v86Shinryu = b;
        await fire('playerLost', { player: positive ? b : a });
        assert.equal(g.winner === a, positive);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
