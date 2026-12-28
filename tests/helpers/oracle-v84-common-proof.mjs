import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV84(M, entry, op, role, h) {
  if (op.kind !== 'legend-card-v84') return null;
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
    const declare = async (card, defender = b) => {
      card.attacking = defender;
      g.combat = { attackers: [card] };
      await fire('attackersDeclared', { player: a, attackers: [card] });
    };
    const clear = () => {
      for (const k of Object.keys(a.pool)) a.pool[k] = 0;
    };
    switch (name) {
      case 'Avacyn, Guardian Angel': {
        const src = perm(name),
          ally = perm(),
          foe = creature(),
          target = positive ? ally : a;
        choices({ aim: [target], options: ['G'] });
        await activate(src, r => r.ability?.cost.mana === (positive ? '{1}{W}' : '{5}{W}{W}'));
        await g.damageBatch([{ src: foe, target, n: 3 }]);
        await settle();
        zone(ally, 'battlefield');
        assert.equal(ally.damage, 0);
        assert.equal(a.life, own);
        await g.damageBatch([{ src: perm('Savannah Lions', b), target, n: 1 }]);
        assert.equal(ally.damage, Number(positive));
        assert.equal(a.life, own - Number(!positive));
        break;
      }
      case 'Breeches, the Blastmaker': {
        perm(name);
        const ring = perm('Sol Ring');
        await play(put('Grizzly Bears'));
        zone(ring, 'battlefield');
        choices({ aim: [b, b], cards: [positive ? [ring] : []], may: false });
        await play(put('Lightning Bolt'));
        zone(ring, positive ? 'graveyard' : 'battlefield');
        assert.ok(positive ? [4, 6].includes(life - b.life) : life - b.life === 3);
        break;
      }
      case 'Calix, Guided by Fate': {
        const aura = perm('Glorious Anthem'),
          ally = perm();
        targets(ally);
        const src = await play();
        assert.equal(counter(ally), 1);
        pick(...(positive ? [aura] : []));
        await hit(src);
        await hit(src);
        assert.equal(g.bf().filter(c => c.isToken && c.name === aura.name).length, Number(positive));
        break;
      }
      case 'Chong and Lily, Nomads': {
        perm(name);
        const bard = perm(dummy('Singer', ['Creature'], { subtypes: ['Bard'] }));
        const saga = perm(dummy('Story', ['Enchantment'], { subtypes: ['Saga'] }));
        g.addCounters(saga, 'lore', 2, false, a);
        choices({ mode: positive ? 1 : 0, aim: [saga] });
        await declare(bard);
        assert.equal(counter(saga, 'lore'), positive ? 2 : 3);
        assert.equal(bard.power, positive ? 4 : 2);
        break;
      }
      case 'Commander Liara Portyr': {
        const src = perm(name),
          gift = top('Grizzly Bears');
        await declare(src, positive ? b : perm('Jace Beleren', b));
        zone(gift, positive ? 'exile' : 'library');
        if (positive) {
          const bank = total(a);
          await allowed(gift);
          assert.equal(bank - total(a), 1);
        } else assert.equal(g.spellCost(a, gift, { from: 'exile' }).generic, 1);
        break;
      }
      case 'Ellie, Brick Master': {
        perm(name);
        const attacker = positive ? a : b;
        g.turnPlayer = attacker;
        g.combat = { attackers: [] };
        await fire('attackedPlayer', { player: attacker, defender: positive ? b : a });
        const made = tokens('Fungus', attacker);
        assert.equal(made.length, Number(positive));
        if (positive) assert.ok(made[0].tapped && made[0].attacking === b);
        break;
      }
      case 'Immard, the Stormcleaver': {
        const src = await play();
        assert.equal(counter(src, 'charge'), 1);
        choices({ options: ['remove'], mode: positive ? 0 : 1, aim: [b] });
        await attack(src);
        assert.equal(counter(src, 'charge'), 0);
        assert.equal(b.life, positive ? life - 4 : life);
        assert.equal(src.kw('indestructible'), !positive);
        break;
      }
      case 'Indominus Rex, Alpha': {
        const angel = put('Serra Angel'),
          other = put('Serra Angel');
        pick(...(positive ? [angel, other] : []));
        const src = await play();
        for (const c of [angel, other]) zone(c, positive ? 'graveyard' : 'hand');
        for (const k of ['flying', 'vigilance']) assert.equal(counter(src, k), Number(positive));
        assert.equal(a.hand.length, 2);
        break;
      }
      case 'Jack of Hearts, Volatile Hero': {
        const src = perm(name),
          foe = perm(dummy('Giant', ['Creature'], { toughness: 20 }), b);
        if (positive) g.addCounters(src, '+1/+1', 2, false, a);
        const n = src.power;
        await kill(src);
        assert.ok(n > 0);
        assert.equal(foe.damage, n);
        break;
      }
      case 'Jodah, the Unifier': {
        const src = perm(name),
          power = src.power,
          gift = top('Isamaru, Hound of Konda'),
          miss = top('Island');
        choices({ cards: [gift], may: true });
        await play(put(positive ? 'Sauron, Dino Devotee' : 'Grizzly Bears'));
        zone(gift, positive ? 'battlefield' : 'library');
        assert.equal(src.power, power + (positive ? 2 : 0));
        if (positive) assert.equal(a.library[0], miss);
        break;
      }
      case 'Judith, Carnage Connoisseur': {
        perm(name);
        const foe = perm('Serra Angel', b);
        choices({ mode: positive ? 0 : 1, aim: [foe] });
        await play(put('Lightning Bolt'));
        assert.equal(tokens('Imp').length, Number(!positive));
        zone(foe, positive ? 'graveyard' : 'battlefield');
        assert.equal(a.life, positive ? own + 3 : own);
        if (!positive) {
          await kill(tokens('Imp')[0]);
          assert.equal(b.life, life - 2);
        }
        break;
      }
      case 'Leatherhead, Swamp Stalker': {
        const src = await play(),
          ring = perm('Sol Ring', b);
        assert.equal(counter(src, 'hexproof'), 1);
        choices({ aim: [ring], may: positive });
        await hit(src);
        zone(ring, positive ? 'graveyard' : 'battlefield');
        assert.equal(counter(src, 'hexproof'), Number(!positive));
        break;
      }
      case "Light-Paws, Emperor's Voice": {
        const src = perm(name),
          ally = perm(),
          aura = top('Rancor');
        choices({ aim: [ally], cards: [aura], may: positive });
        await play(put('Pacifism'));
        zone(aura, positive ? 'battlefield' : 'library');
        if (positive) assert.equal(aura.attachedTo, src.iid);
        break;
      }
      case 'Lilah, Undefeated Slickshot': {
        perm(name);
        const spell = put(positive ? 'Lightning Helix' : 'Lightning Bolt');
        targets(b);
        await play(spell);
        zone(spell, positive ? 'exile' : 'graveyard');
        assert.equal(b.life, life - 3);
        if (positive) {
          assert.ok(spell.meta.plotted && !offer(spell));
          g.turnNo++;
          const bank = total(a);
          targets(b);
          await allowed(spell);
          assert.equal(total(a), bank);
          zone(spell, 'graveyard');
        }
        break;
      }
      case 'Malcolm, Alluring Scoundrel': {
        const src = perm(name),
          gift = top('Grizzly Bears');
        if (positive) g.addCounters(src, 'chorus', 3, false, a);
        choices({ cards: [gift, gift], may: true });
        const bank = total(a);
        await hit(src);
        assert.equal(counter(src, 'chorus'), positive ? 4 : 1);
        assert.equal(bank, total(a));
        zone(gift, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Mikey & Mona, Mutant Sitters': {
        const ally = perm(),
          gift = put('Forest', 'graveyard', b);
        choices({ mode: positive ? 2 : 0, aim: [a, b], cards: [ally] });
        await play();
        assert.equal(counter(ally), 2);
        zone(gift, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Nathan Drake, Treasure Hunter': {
        const src = perm(name),
          mine = top('Island'),
          gift = top('Grizzly Bears', b);
        clear();
        a.pool.R = positive ? 2 : 1;
        choices({ cards: [gift], may: true });
        await attack(src);
        zone(mine, 'exile');
        zone(gift, positive ? 'battlefield' : 'exile');
        if (positive) assert.ok(gift.ctrl === a && gift.owner === b && total(a) === 0);
        break;
      }
      case 'Niko, Light of Hope': {
        const src = await play(),
          ally = perm(),
          shards = g.bf().filter(c => c.hasSub('Shard'));
        assert.equal(shards.length, 2);
        src.sick = false;
        targets(ally);
        await activate(src);
        zone(ally, 'exile');
        assert.ok(shards.every(c => c.is('Creature') && c.name === ally.name));
        if (!positive) await g.move(ally, 'hand');
        await fire('endStep');
        zone(ally, positive ? 'battlefield' : 'hand');
        assert.ok(shards.every(c => c.hasSub('Shard') && !c.is('Creature')));
        break;
      }
      case 'Nita, Forum Conciliator': {
        const src = perm(name),
          ally = perm(),
          spell = put('Lightning Bolt', 'graveyard', b);
        if (!positive) g.turnPlayer = b;
        assert.equal(available(src), positive);
        if (positive) {
          choices({ aim: [spell], cards: [ally] });
          await activate(src);
          zone(ally, 'graveyard');
          zone(spell, 'exile');
          targets(b);
          await allowed(spell);
          assert.equal(counter(src), 1);
          zone(spell, 'exile');
          assert.equal(b.life, life - 3);
        }
        break;
      }
      case 'Omega, Heartless Evolution': {
        const foe = creature();
        perm('Forest');
        if (positive) perm('Command Tower');
        targets(foe);
        await play();
        assert.ok(foe.tapped);
        assert.equal(counter(foe, 'stun'), Number(positive));
        assert.equal(a.life, own + Number(positive));
        break;
      }
      case 'Rakdos, the Muscle': {
        const src = perm(name),
          ally = perm(),
          gift = top('Grizzly Bears', b),
          land = top('Forest', b);
        choices({ cards: [ally], aim: [positive ? b : a] });
        await activate(src);
        assert.ok(src.tapped && src.kw('indestructible') && !available(src));
        zone(ally, 'graveyard');
        zone(gift, positive ? 'exile' : 'library');
        zone(land, positive ? 'exile' : 'library');
        if (positive) {
          clear();
          a.pool.R = 2;
          await allowed(gift);
          assert.ok(gift.ctrl === a);
        }
        break;
      }
      case 'Ratonhnhaké꞉ton': {
        const src = perm(name),
          gear = put('Bonesplitter', positive ? 'graveyard' : 'hand');
        assert.ok(src.kw('hexproof') && src.cur.unblockable);
        targets(gear);
        await hit(src);
        assert.ok(!src.kw('hexproof') && !src.cur.unblockable);
        const [assassin] = tokens('Assassin');
        assert.ok(assassin.kw('menace'));
        zone(gear, positive ? 'battlefield' : 'hand');
        if (positive) assert.equal(gear.attachedTo, assassin.iid);
        break;
      }
      case 'Rinoa, Angel Wing': {
        perm(name);
        const flyer = perm('Serra Angel'),
          ally = perm();
        await fire('beginCombat');
        assert.equal(flyer.power, 5);
        assert.equal(ally.power, 2);
        if (positive) ally.attacking = b;
        pick(ally);
        await kill(ally);
        zone(ally, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.ok(ally.tapped && ally.kw('flying'));
        break;
      }
      case 'Sauron, Dino Devotee': {
        const ally = perm();
        choices({ mode: positive ? 1 : 0, aim: [ally] });
        await play();
        assert.equal(a.life, positive ? own : own + 3);
        assert.equal(ally.hasSub('Dinosaur'), positive);
        assert.equal(ally.power, positive ? 5 : 2);
        assert.equal(counter(ally, 'saurian'), Number(positive));
        break;
      }
      case 'Scarlet Spider, Ben Reilly': {
        const ally = perm(),
          src = put(name);
        ally.tapped = positive;
        const row = offer(src, a, r => r.alt?.oracleWebSlingingCost);
        assert.equal(!!row, positive);
        pick(ally);
        await play(src, row ? { alt: row.alt } : {});
        zone(ally, positive ? 'hand' : 'battlefield');
        assert.equal(counter(src), positive ? 2 : 0);
        break;
      }
      case 'Seifer, Balamb Rival': {
        const src = perm(name),
          foe = creature(),
          other = creature();
        src.attacking = b;
        targets(foe);
        await fire('attackedPlayer', { player: a, defender: b });
        assert.ok(g.goadersOf(foe).length);
        await fire('becomesBlocked', { attacker: src, blockers: positive ? [foe, other] : [foe] });
        assert.equal(src.kw('deathtouch'), positive);
        break;
      }
      case 'Shaun & Rebecca, Agents': {
        const gift = put('The Animus', positive ? 'graveyard' : 'hand');
        choices({ options: ['6'], cards: [gift] });
        const src = await play();
        zone(gift, 'battlefield');
        src.sick = false;
        const n = a.library.length;
        clear();
        assert.ok(await g.payMana(a, M.parseCost('{C}')));
        await settle();
        assert.ok(src.tapped);
        assert.equal(a.library.length, n - 2);
        break;
      }
      case 'Stangg, Echo Warrior': {
        const src = perm(name);
        if (positive) await g.attach(perm('Bonesplitter'), src);
        g.combat = { attackers: [src] };
        await attack(src);
        const twin = tokens('Warrior').find(t => t.name === 'Stangg Twin');
        assert.ok(twin?.tapped && twin.attacking === b);
        const attached = g.bf().filter(c => c.attachedTo === twin.iid);
        assert.equal(attached.length, Number(positive));
        await fire('endStep');
        assert.ok([twin, ...attached].every(c => !g.bf().includes(c)));
        zone(src, 'battlefield');
        break;
      }
      case 'The Kingpin of Crime': {
        perm(name);
        const ally = perm(dummy('Guard')),
          even = perm();
        yes(positive);
        await declare(ally);
        assert.equal(a.life, positive ? own - 2 : own);
        assert.equal(M.OracleV8CombatRestrictions.usesToughness(ally), positive);
        assert.equal(M.OracleV8CombatRestrictions.usesToughness(even), false);
        break;
      }
      case 'The Pride of Hull Clade': {
        const src = put(name),
          before = g.spellCost(a, src).generic,
          ally = perm();
        assert.equal(g.spellCost(a, src).generic, before - 2);
        await play(src);
        const target = positive ? src : ally,
          power = target.power;
        targets(target);
        await activate(src);
        assert.equal(target.power, power + 1);
        const n = a.hand.length;
        await hit(target, 1);
        assert.equal(a.hand.length, n + target.toughness);
        break;
      }
      case 'Thorin, Mountain-king': {
        const gear = perm('Bonesplitter'),
          ally = perm(),
          foe = creature();
        targets(positive ? [gear] : [], ally, foe);
        await play();
        assert.equal(gear.attachedTo === ally.iid, positive);
        zone(foe, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Toph, Earthbending Master': {
        const src = perm(name),
          land = await play(put('Forest'));
        if (positive) await g.putPermanentOntoBattlefield(put('Island'), a);
        await settle();
        const n = positive ? 2 : 1;
        assert.equal(a.counters.experience, n);
        targets(land);
        await declare(src);
        assert.ok(land.is('Creature') && land.kw('haste'));
        assert.equal(counter(land), n);
        await kill(land);
        zone(land, 'battlefield');
        assert.ok(land.tapped && !land.is('Creature'));
        break;
      }
      case 'Zuko, Conflicted': {
        const src = perm(name);
        choices({ mode: positive ? 0 : 1 });
        await fire('precombatMain', { player: a, ordinal: 1 });
        await fire('postcombatMain', { player: a, ordinal: 2 });
        assert.equal(a.life, own - 2);
        assert.equal(counter(src), Number(!positive));
        assert.equal(a.hand.length, Number(positive));
        break;
      }
      case 'Zuko, Firebending Master': {
        const src = perm(name);
        if (positive) g.phase = 'combat';
        targets(b);
        await play(put('Lightning Bolt'));
        assert.equal(a.counters.experience || 0, Number(positive));
        const bank = a.pool.R;
        g.phase = 'combat';
        await attack(src);
        assert.equal(a.pool.R - bank, Number(positive));
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
