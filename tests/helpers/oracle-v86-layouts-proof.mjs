import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV86Layouts(M, entry, op, role, h) {
  const title = entry.raw.name.split(' // ')[0];
  const modes = {
    'Sasaya, Orochi Ascendant': 'flip-faces-v20',
    Research: 'split-faces',
    'Fae of Wishes': 'adventure-face',
    'Smoky Lounge': 'room-doors-v20',
  };
  const layouts = [
    'Blaster, Combat DJ',
    'Curse of Leeches',
    'Esper Origins',
    'Extus, Oriq Overlord',
    'Eye of Ojer Taq',
    'Faithbound Judge',
    'Havengul Laboratory',
    "Paleontologist's Pick-Axe",
    'Sorin of House Markov',
    'The Enigma Jewel',
    'Throne of the Grim Captain',
    'Twists and Turns',
    'Toralf, God of Fury',
  ];
  if (op.kind !== (modes[title] || (layouts.includes(title) ? 'double-faced-v8' : null))) return null;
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

    const counter = (c, k = '+1/+1') => c.counters[k] || 0;
    const outside = label => {
      const card = new M.CardInst(M.DEFS[label], a);
      card.zone = 'outside-game';
      (a.outsideGameV87 ||= []).push(card);
      return card;
    };
    const side = (card, back) => assert.equal(card.oracleFace, back ? 'back' : 'front', name);
    switch (title) {
      case 'Blaster, Combat DJ': {
        const s = put(name),
          receiver = perm('Ornithopter');
        if (positive) {
          await allowed(s, a, row => row.alt?.oracleConvertedV22);
          side(s, true);
          assert.equal(counter(s), 3);
          s.sick = false;
          choices({ aim: [receiver], x: 1 });
          await activate(s);
          assert.equal(counter(receiver), 1);
          assert.equal(counter(s), 2);
          choices({ aim: [receiver], may: true });
          await kill(s);
          assert.equal(counter(receiver), 3);
        } else {
          await play(s, { alt: { oracleFace: 'front' } });
          side(s, false);
          const ally = await play(put('Ornithopter'));
          assert.equal(counter(ally), 1);
          g.addCounters(s, '+1/+1', 1, false, a);
          await settle();
          side(s, true);
          assert.equal(counter(s), 1);
        }
        break;
      }
      case 'Curse of Leeches': {
        targets(b);
        const s = await play();
        side(s, false);
        assert.ok(s.meta.cursedPlayer === b);
        await fire('upkeep', { player: positive ? b : a });
        assert.equal(life - b.life, Number(positive));
        assert.equal(a.life - own, Number(positive));
        g.bomPreviousActive = a.idx;
        a.lastTurnSpellsCast = 0;
        await g.bomUpdateDayNight();
        side(s, true);
        assert.ok(s.is('Creature') && s.kw('lifelink'));
        a.lastTurnSpellsCast = 2;
        targets(positive ? b : a);
        await g.bomUpdateDayNight();
        side(s, false);
        assert.ok(s.meta.cursedPlayer);
        break;
      }
      case 'Esper Origins': {
        const s = await play();
        zone(s, 'graveyard');
        assert.equal(a.life, own + 2);
        if (positive) {
          await allowed(s, a, row => row.alt?.flashback);
          zone(s, 'battlefield');
          side(s, true);
          assert.equal(counter(s, 'finality'), 1);
          await kill(s);
          zone(s, 'exile');
        } else await g.move(s, 'exile');
        break;
      }
      case 'Extus, Oriq Overlord': {
        const s = put(name);
        if (positive) {
          const ally = perm(),
            foe = creature(),
            bank = total(a);
          pick(ally);
          await allowed(s, a, r => r.alt?.oracleFace === 'back');
          assert.equal(bank - total(a), 6);
          zone(ally, 'graveyard');
          zone(foe, 'graveyard');
          zone(s, 'graveyard');
          const [avatar] = tokens('Avatar');
          assert.ok(avatar.kw('haste'));
          await attack(avatar);
          assert.equal(b.life, life - 3);
        } else {
          await allowed(s, a, r => r.alt?.oracleFace === 'front');
          side(s, false);
          assert.ok(s.kw('double strike'));
          const dead = put('Grizzly Bears', 'graveyard');
          targets(b, dead);
          await play(put('Lightning Bolt'));
          zone(dead, 'hand');
        }
        break;
      }
      case 'Faithbound Judge': {
        const s = await play();
        for (let i = 0; i < 4; i++) await fire('upkeep');
        assert.equal(counter(s, 'judgment'), 3);
        await kill(s);
        targets(b);
        await allowed(s, a, r => r.alt?.bomKind === 'disturb');
        side(s, true);
        assert.ok(s.meta.cursedPlayer === b);
        await fire('upkeep');
        await fire('upkeep');
        assert.ok(!b.lost);
        if (positive) {
          await fire('upkeep');
          assert.ok(b.lost);
        } else {
          await kill(s);
          zone(s, 'exile');
        }
        break;
      }
      case 'Havengul Laboratory': {
        const s = await play(),
          body = put('Grizzly Bears', 'graveyard');
        for (let i = 0; i < (positive ? 3 : 2); i++) {
          await activate(s, r => r.ability?.cost.mana === '{4}');
          const clue = g.bf().find(c => c.hasSub('Clue'));
          assert.ok(clue);
          await g.sacrifice(a, clue);
          await settle();
          g.untap(s);
        }
        targets(body);
        await fire('endStep');
        side(s, positive);
        zone(body, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          await kill(body);
          side(s, false);
        }
        break;
      }
      case 'Eye of Ojer Taq':
      case 'The Enigma Jewel':
      case 'Throne of the Grim Captain':
      case "Paleontologist's Pick-Axe": {
        const s = await play(),
          eye = title === 'Eye of Ojer Taq',
          jewel = title === 'The Enigma Jewel',
          throne = title === 'Throne of the Grim Captain';
        const cards = eye
          ? ['Grizzly Bears', 'Serra Angel']
          : jewel
            ? Array(4).fill('Sol Ring')
            : throne
              ? ['Dinosaur', 'Merfolk', 'Pirate', 'Vampire'].map(t =>
                  dummy(t + ' mariner', ['Creature'], { subtypes: [t] })
                )
              : ['Serra Angel'];
        const pieces = cards.slice(0, positive ? cards.length : cards.length - 1).map(c => put(c, 'graveyard'));
        const craft = r => r.card === s && r.ability?.oracleCraftV20;
        assert.equal(g.activatableList(a).some(craft), positive);
        if (positive) {
          const ally = !eye && !jewel && !throne ? perm() : null;
          choices({ cards: [pieces, ...(ally ? [pieces[0]] : [])], aim: ally ? [ally] : [] });
          await activate(s, craft);
          side(s, true);
          for (const c of pieces) zone(c, 'exile');
          if (eye) {
            assert.ok(s.tapped);
            g.untap(s);
            await activate(s);
            const gift = put('Serra Angel'),
              bank = total(a);
            await allowed(gift, a, r => r.alt?.free);
            assert.equal(bank, total(a));
            assert.ok(!offer(put('Grizzly Bears'), a, r => r.alt?.free));
          } else if (throne) {
            const foe = creature();
            g.phase = 'combat';
            g.combat = { attackers: [s] };
            pick(pieces[0]);
            await attack(s);
            zone(foe, 'graveyard');
            zone(pieces[0], 'battlefield');
            assert.ok(pieces[0].tapped && pieces[0].attacking === b);
          } else if (jewel) assert.ok(s.cur.extraMana?.length >= 4);
          else {
            assert.equal(s.attachedTo, ally.iid);
            assert.ok(ally.kw('flying'));
            await kill(s);
            assert.ok(!ally.kw('flying'));
          }
        }
        break;
      }
      case 'Sorin of House Markov': {
        const s = await play();
        yes(true);
        await play(put('Sol Ring'));
        assert.equal(a.life, own + 1);
        assert.equal(b.life, life - 1);
        await g.gainLife(a, positive ? 2 : 1, s);
        await fire('postcombatMain');
        side(s, positive);
        if (positive) {
          assert.ok(s.counters.loyalty > 0);
          yes(true);
          await play(put('Mind Stone'));
          assert.equal(b.life, life - 2);
          g.addCounters(s, 'loyalty', 6, false, a);
          const ally = perm('Savannah Lions'),
            foe = creature();
          targets(foe);
          await activate(s, r => r.ability?.loyalty === -6);
          assert.ok(foe.ctrl === a && foe.hasSub('Vampire') && foe.kw('lifelink'));
          zone(ally, 'battlefield');
        }
        break;
      }
      case 'Twists and Turns': {
        const ally = perm(),
          one = top('Island'),
          two = top('Island');
        targets(ally);
        const s = await play();
        assert.ok(one.zone === 'hand' || two.zone === 'hand');
        for (let i = 0; i < (positive ? 6 : 5); i++) perm('Island');
        await play(put('Forest'));
        side(s, positive);
        if (positive) assert.ok(s.is('Land'));
        break;
      }
      case 'Toralf, God of Fury': {
        const s = put(name);
        if (positive) {
          await allowed(s, a, r => r.alt?.oracleFace === 'front');
          const foe = creature();
          targets(b);
          await g.damageBatch([{ src: s, target: foe, n: 5 }]);
          await settle();
          zone(foe, 'graveyard');
          assert.equal(b.life, life - 3);
        } else {
          const ally = perm('Isamaru, Hound of Konda'),
            power = ally.power;
          await allowed(s, a, r => r.alt?.oracleFace === 'back');
          targets(ally);
          await activate(s, r => r.equip || r.ability?.equip);
          assert.equal(ally.power, power + 3);
          targets(b);
          await activate(ally);
          assert.ok(ally.tapped);
          zone(s, 'hand');
          assert.equal(b.life, life - 3);
        }
        break;
      }
      case 'Sasaya, Orochi Ascendant': {
        const s = await play();
        for (let i = 0; i < (positive ? 7 : 6); i++) put('Forest');
        await activate(s);
        assert.equal(s.is('Enchantment'), positive);
        const land = perm('Forest'),
          other = perm('Forest');
        for (const k in a.pool) a.pool[k] = 0;
        const row = g.manaSources(a).find(r => r.card === land);
        assert.ok(await g.activateManaSource(a, row, row.produce[0], null, []));
        await settle();
        assert.ok(land.tapped && !other.tapped);
        assert.equal(a.pool.G, positive ? 2 : 1);
        await g.move(s, 'hand');
        assert.ok(s.is('Creature'));
        break;
      }
      case 'Fae of Wishes':
      case 'Research': {
        const s = put(name),
          fae = title === 'Fae of Wishes',
          gift = outside('Sol Ring');
        pick(...(positive ? [gift] : []));
        await allowed(s, a, r => (fae ? r.alt?.adventure : r.alt?.splitHalf));
        zone(gift, positive ? (fae ? 'hand' : 'library') : 'outside-game');
        if (fae) {
          zone(s, 'exile');
          await allowed(s);
          zone(s, 'battlefield');
          assert.ok(s.kw('flying'));
        } else zone(s, 'graveyard');
        break;
      }
      case 'Smoky Lounge': {
        const s = put(name),
          first = positive ? 'left' : 'right',
          second = positive ? 'right' : 'left';
        await allowed(s, a, r => r.alt?.bdfDoor === first);
        assert.equal(tokens('Spirit').length, Number(!positive));
        await activate(s, r => r.oracleUnlockRoomV20 === second);
        const [spirit] = tokens('Spirit');
        assert.equal(spirit.power, positive ? 2 : 1);
        assert.ok(spirit.kw('flying'));
        const n = a.pool.R;
        await fire('precombatMain', { player: a, ordinal: 1 });
        assert.equal(a.pool.R, n + 2);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
