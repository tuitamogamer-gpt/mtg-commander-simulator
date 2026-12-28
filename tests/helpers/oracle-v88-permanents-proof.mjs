import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV88Permanents(M, entry, op, role, h) {
  if (op.kind !== 'printed-card-v88') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Angel of Jubilation': {
        const { perm, play, kill, available } = start();

        const host = perm(),
          black = perm('Black Knight'),
          sac = perm('Diligent Farmhand'),
          s = await play();
        assert.equal(host.power, 3);
        assert.equal(black.power, 2);
        assert.ok(!available(sac));
        if (!positive) await kill(s);
        assert.equal(available(sac), !positive);
        assert.equal(host.power, 2 + positive);
        break;
      }
      case "Aurelia's Vindicator": {
        const { a, put, zone, choices, allowed, activate, kill, creature } = start();

        const foe = creature(),
          grave = put('Savannah Lions', 'graveyard'),
          s = put(name);
        await allowed(s, a, row => !!row.alt?.faceDownCast);
        assert.ok(s.faceDown);
        choices({ x: positive ? 2 : 1, aim: [positive ? [foe, grave] : foe] });
        await activate(s, r => r.turnFaceUp);
        assert.ok(!s.faceDown && s.kw('lifelink'));
        zone(foe, 'exile');
        zone(grave, positive ? 'exile' : 'graveyard');
        await kill(s);
        zone(foe, 'hand');
        zone(grave, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Balduvian Fallen': {
        const { a, perm, zone, fire, yes, counter } = start();

        const s = perm(name);
        for (const k of Object.keys(a.pool)) a.pool[k] = k === 'B' ? 10 : 0;
        const before = s.power;
        yes(positive);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          assert.equal(s.power, before + 1);
          assert.equal(a.pool.B, 9);
          assert.equal(counter(s, 'age'), 1);
        }
        break;
      }
      case 'Bamboozling Beeble': {
        const { g, b, perm, targets, choices, settle, activate } = start();

        const s = perm(name);
        targets(b);
        await activate(s);
        let n = 0;
        g.rnd = () => (n++ ? 0.99 : 0);
        choices({ options: [positive ? '0' : '1'] });
        const [die] = await g.rollDice(b, 6, 1);
        await settle();
        assert.equal(die, positive ? 6 : 1);
        assert.equal(n, 2);
        const [next] = await g.rollDice(b, 6, 1);
        assert.equal(next, 6);
        assert.equal(n, 3);
        break;
      }
      case 'Bladegraft Aspirant': {
        const { a, perm, put, play, targets, activate } = start();

        const s = perm(name),
          other = perm(),
          equipment = put('Swiftfoot Boots'),
          before = total(a);
        await play(equipment);
        assert.equal(total(a), before - 1);
        targets(positive ? s : other);
        await activate(equipment, r => r.equip);
        assert.equal(equipment.attachedTo, (positive ? s : other).iid);
        assert.equal(total(a), before - (positive ? 1 : 2));
        break;
      }
      case 'Bomb Squad': {
        const { g, b, perm, zone, targets, settle, fire, activate, life, creature, counter } = start();

        const s = perm(name),
          foe = creature();
        targets(foe);
        await activate(s);
        assert.equal(counter(foe, 'fuse'), 1);
        for (let i = 0; i < (positive ? 3 : 2); i++) {
          await fire('upkeep');
          await g.checkSBA();
          await settle();
        }
        zone(foe, positive ? 'graveyard' : 'battlefield');
        assert.equal(b.life, life - (positive ? 4 : 0));
        break;
      }
      case 'Cherished Hatchling': {
        const { g, b, perm, put, zone, offer, allowed, kill } = start();

        const s = perm(name),
          dino = put('Colossal Dreadmaw'),
          bear = put('Grizzly Bears');
        g.turnPlayer = b;
        if (positive) await kill(s);
        assert.equal(!!offer(dino), positive);
        assert.ok(!offer(bear));
        if (positive) {
          await allowed(dino);
          zone(dino, 'battlefield');
        }
        break;
      }
      case 'Cultivator Drone':
      case 'Imperiosaur':
      case 'Myr Superion':
      case 'Security Rhox': {
        const { g, a, perm, put, zone, settle, offer, count } = start();

        for (const k of Object.keys(a.pool)) a.pool[k] = 0;
        let spell = put(name);
        const rhox = name === 'Security Rhox';
        if (name === 'Cultivator Drone') {
          const s = perm(name);
          assert.equal(s.colors.length, 0);
          perm('Forest');
          spell = put(positive ? 'Mind Stone' : 'Grizzly Bears');
        } else if (rhox) {
          if (positive) await g.makeTokens('treasure', a, { n: 2 });
          else {
            perm('Forest');
            perm('Mountain');
          }
        } else if (name === 'Myr Superion') {
          for (let i = 0; i < 2; i++) perm(positive ? 'Llanowar Elves' : 'Forest');
        } else for (let i = 0; i < 4; i++) perm(positive ? 'Forest' : 'Llanowar Elves');
        const row = offer(spell, a, r => !rhox || r.alt?.oracleTreasureManaV88);
        assert.equal(!!row, positive);
        if (row) {
          assert.ok(await g.castSpell(a, spell, { from: row.from, alt: row.alt }));
          await settle();
          zone(spell, 'battlefield');
          if (rhox) assert.equal(count('Treasure'), 0);
        }
        break;
      }
      case 'Diamond Lion': {
        const { a, perm, put, zone, choices, activate } = start();

        const s = perm(name),
          cards = [put('Swamp'), put('Grizzly Bears')],
          color = positive ? 'U' : 'R',
          before = a.pool[color];
        choices({ options: [color] });
        await activate(s);
        zone(s, 'graveyard');
        for (const c of cards) zone(c, 'graveyard');
        assert.equal(a.pool[color], before + 3);
        break;
      }
      case 'Diligent Farmhand':
      case 'Pardic Firecat': {
        const { b, perm, put, play, zone, targets, choices, top, activate, kill, life } = start();

        if (name === 'Diligent Farmhand') {
          const s = perm(name),
            card = top('Plains');
          choices({ cards: [positive ? card : []], may: positive });
          await activate(s);
          zone(s, 'graveyard');
          zone(card, positive ? 'battlefield' : 'library');
          if (positive) assert.ok(card.tapped);
          const host = perm();
          targets(host);
          await play(put('Muscle Burst'));
          assert.equal(host.power, 6);
        } else {
          const s = perm(name);
          if (positive) await kill(s);
          targets(b);
          await play(put('Flame Burst'));
          assert.equal(b.life, life - 2 - positive);
        }
        break;
      }
      case 'Foul Emissary': {
        const { a, play, choices, top } = start();

        const host = top('Serra Angel');
        choices({ cards: [positive ? host : []] });
        await play();
        assert.equal(a.hand.includes(host), positive);
        assert.ok(!positive || a.library.length === 20);
        break;
      }
      case 'Harvest Mage':
      case 'Quarum Trench Gnomes': {
        const { g, a, perm, put, zone, choices, settle, activate } = start();

        const s = perm(name),
          land = perm('Plains'),
          discard = put('Grizzly Bears'),
          mage = name === 'Harvest Mage';
        if (positive) {
          choices({ aim: [land], cards: [discard] });
          await activate(s);
          if (mage) zone(discard, 'graveyard');
        }
        const color = positive ? (mage ? 'U' : 'C') : 'W',
          before = a.pool[color];
        choices({ options: [color] });
        const row = g.manaSources(a).find(r => r.card === land);
        assert.ok(await g.activateManaSource(a, row, row.produce.find(r => r[color]) || row.produce[0], null, []));
        await settle();
        assert.equal(a.pool[color], before + 1);
        break;
      }
      case 'Martyr of Bones': {
        const { b, perm, put, zone, choices, activate } = start();

        const s = perm(name),
          first = put('Grizzly Bears', 'graveyard', b),
          other = put('Island', 'graveyard', b);
        const cards = [put('Dark Ritual'), put('Black Knight')];
        choices({ aim: [positive ? [first, other] : first], cards: [positive ? cards : cards[0]] });
        await activate(s);
        zone(s, 'graveyard');
        zone(first, 'exile');
        zone(other, positive ? 'exile' : 'graveyard');
        for (const c of cards) zone(c, 'hand');
        break;
      }
      case 'Master of the Wild Hunt': {
        const { g, perm, zone, targets, fire, activate, creature, tokens } = start();

        const s = perm(name),
          target = creature();
        await fire('upkeep');
        const [wolf] = tokens('Wolf');
        assert.ok(wolf);
        if (!positive) g.tap(wolf);
        targets(target);
        await activate(s);
        zone(target, positive ? 'graveyard' : 'battlefield');
        zone(wolf, positive ? 'ceased' : 'battlefield');
        break;
      }
      case 'Old-Growth Troll': {
        const { perm, play, zone, activate, kill, tokens } = start();

        const land = positive ? perm('Forest') : perm('Island'),
          s = await play();
        await kill(s);
        zone(s, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          assert.equal(s.attachedTo, land.iid);
          assert.ok(s.hasSub('Aura') && !s.is('Creature'));
          await activate(land);
          zone(land, 'graveyard');
          zone(s, 'graveyard');
          assert.ok(s.is('Creature'));
          const [t] = tokens('Troll');
          assert.ok(t.tapped && t.kw('trample'));
        }
        break;
      }
      case 'Orzhov Pontiff': {
        const { perm, play, zone, targets, choices, kill, creature } = start();

        const one = perm(),
          other = creature();
        choices({ mode: positive ? 0 : 1 });
        const s = await play();
        assert.equal(one.power, 2 + positive);
        assert.equal(other.power, 1 + positive);
        targets(other);
        await kill(s);
        zone(s, 'exile');
        choices({ mode: 0 });
        await kill(other);
        assert.equal(one.power, 3 + positive);
        break;
      }
      case "Painter's Servant": {
        const { b, perm, put, play, choices, kill } = start();

        const host = perm(),
          other = put('Opt', 'graveyard', b),
          card = put('Sol Ring'),
          color = positive ? 'B' : 'R';
        choices({ options: [color] });
        const s = await play();
        for (const x of [host, other, card]) assert.ok(x.colors.includes(color));
        assert.ok(host.colors.includes('G'));
        await kill(s);
        for (const x of [host, other, card]) assert.ok(!x.colors.includes(color));
        break;
      }
      case 'Portent Tracker': {
        const { g, a, b, perm, dummy, targets, activate, counter } = start();

        const s = perm(name),
          land = perm('Forest');
        g.tap(land);
        const battle = perm(dummy('Siege', ['Battle'], { defense: '4', subtypes: ['Siege'] }));
        battle.meta.battleDefender = positive ? b : a;
        g.addCounters(battle, 'defense', 4, false, a);
        targets(land);
        await activate(s, r => r.idx === 0);
        assert.ok(!land.tapped);
        g.untap(s);
        targets(battle);
        await activate(s, r => r.idx === 1);
        assert.equal(counter(battle, 'defense'), positive ? 3 : 5);
        break;
      }
      case 'Roving Actuator': {
        const { perm, put, play, zone, choices, kill } = start();

        const card = put('Dark Ritual', 'graveyard'),
          host = perm();
        if (positive) await kill(host);
        choices({ aim: [card], may: true });
        await play();
        zone(card, positive ? 'exile' : 'graveyard');
        break;
      }
      case 'Seasoned Tactician': {
        const { g, a, perm, choices, activate, own, creature } = start();

        const s = perm(name),
          foe = creature(),
          n = a.library.length;
        choices({ cards: [foe] });
        await activate(s);
        assert.equal(a.library.length, n - 4);
        assert.equal(a.exile.length, 4);
        await g.damageBatch([{ src: positive ? foe : creature(), target: a, n: 2 }]);
        assert.equal(a.life, positive ? own : own - 2);
        break;
      }
      case 'Steamflogger Boss': {
        const { g, a, b, perm, dummy, play, kill } = start();

        const rigger = perm(dummy('Test rigger', ['Creature'], { subtypes: ['Rigger'] }), positive ? a : b);
        const s = await play();
        assert.equal(rigger.power, 2 + positive);
        assert.equal(rigger.kw('haste'), positive);
        assert.equal(M.oracleContraptionAssemblyCountV88(g, rigger.ctrl, rigger, 2), positive ? 4 : 2);
        await kill(s);
        assert.equal(M.oracleContraptionAssemblyCountV88(g, rigger.ctrl, rigger, 2), 2);
        break;
      }
      case 'Strict Proctor': {
        const { a, perm, put, play, zone, yes } = start();

        const s = perm(name),
          card = put('Elvish Visionary'),
          n = a.library.length,
          before = total(a);
        yes(positive);
        await play(card);
        assert.equal(a.library.length, n - positive);
        assert.equal(total(a), before - (positive ? 4 : 2));
        zone(s, 'battlefield');
        break;
      }
      case 'Taster of Wares': {
        const { b, put, play, zone, targets, offer, kill } = start();

        const card = put(positive ? 'Dark Ritual' : 'Grizzly Bears', 'hand', b);
        targets(b);
        const s = await play();
        zone(card, 'exile');
        assert.equal(!!offer(card), positive);
        await kill(s);
        assert.ok(!offer(card));
        break;
      }
      case 'Timeline Culler': {
        const { a, put, zone, fire, offer, allowed, own } = start();

        const s = put(name, positive ? 'graveyard' : 'hand');
        await allowed(s, a, r => r.alt?.warp);
        zone(s, 'battlefield');
        assert.ok(s.kw('haste'));
        assert.equal(a.life, own - 2);
        await fire('endStep');
        zone(s, 'exile');
        assert.ok(!offer(s));
        break;
      }
      case 'Traveling Chocobo': {
        const { g, a, play, zone, offer, allowed, top, kill } = start();

        const s = await play(),
          bird = top(positive ? 'Birds of Paradise' : 'Grizzly Bears');
        assert.equal(!!offer(bird), positive);
        if (positive) {
          await allowed(bird);
          zone(bird, 'battlefield');
        }
        const land = top('Island');
        assert.ok(g.playableLands(a).some(x => (x.card || x) === land));
        await kill(s);
        assert.ok(!g.playableLands(a).some(x => (x.card || x) === land));
        break;
      }
      case 'Vizier of Remedies': {
        const { g, a, b, perm, play, settle, counter } = start();

        const host = perm('Serra Angel', positive ? a : b);
        await play();
        await g.putCountersV91(host, '-1/-1', 2, { by: b });
        await settle();
        assert.equal(counter(host, '-1/-1'), 2 - positive);
        break;
      }
      case 'Xenosquirrels': {
        const { g, a, play, choices, counter } = start();

        const s = await play();
        assert.equal(counter(s), 2);
        g.rnd = () => 0.5;
        choices({ options: [positive ? 'up' : 'down'] });
        const [die] = await g.rollDice(a, 6, 1);
        assert.equal(die, positive ? 5 : 3);
        assert.equal(counter(s), 1);
        break;
      }
      case 'Yixlid Jailer': {
        const { put, play, zone, offer, kill } = start();

        const c = await play(put('Think Twice'));
        zone(c, 'graveyard');
        assert.ok(offer(c));
        const s = await play();
        assert.ok(!offer(c));
        if (positive) await kill(s);
        assert.equal(!!offer(c), positive);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
