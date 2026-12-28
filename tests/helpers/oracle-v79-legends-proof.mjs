import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV79(M, entry, op, role, h) {
  const kratosEnd =
    entry.raw.name === 'Kratos, Stoic Father' && op.kind === 'generic-trigger' && op.event === 'endStep';
  if (!kratosEnd && op.kind !== 'legend-rule-v79' && !op.effects?.some(e => e.action === 'common-effects-v79'))
    return null;
  if (entry.raw.name === 'Iroh, Tea Master') return null;
  for (const positive of [true, false]) {
    const {
      name,
      a,
      b,
      g,
      perm,
      put,
      play,
      activate,
      dummy,
      kill,
      fire,
      zone,
      drive,
      targets,
      force,
      hit,
      attack,
      allowed,
      offer,
      top,
      yes,
    } = scenario(M, entry, role, h);
    const tokens = t => g.bf().filter(c => c.ctrl === a && c.isToken && c.hasSub(t));
    const life = b.life,
      own = a.life;
    const enemy = () => perm('Grizzly Bears', b);
    const instant = dummy('Invocation', ['Instant'], {
      cost: '{2}',
      resolve: async ctx => ctx.g.gainLife(ctx.you, 2, ctx.src),
    });
    const take = (...cards) => drive(q => (q.type === 'chooseCards' ? force(q, ...cards) : q));
    switch (name) {
      case 'Acererak the Archlich': {
        if (positive) await fire('dungeonCompleted', { player: a, key: 'tomb' });
        const src = await play();
        zone(src, positive ? 'battlefield' : 'hand');
        assert.equal(!!a.afcDungeon, !positive);
        if (!positive) {
          await fire('dungeonCompleted', { player: a, key: 'tomb' });
          await play(src);
        }
        const victim = enemy();
        drive(q => (q.type === 'chooseCards' ? force(q, ...(positive ? [victim] : [])) : q), b);
        await attack(src);
        zone(victim, positive ? 'graveyard' : 'battlefield');
        assert.equal(tokens('Zombie').length, positive ? 0 : 1);
        break;
      }
      case 'Black Cat, Cunning Thief': {
        const rest = Array.from({ length: 7 }, () => top('Island', b));
        const land = top('Plains', b),
          spell = top(dummy('Stonework', ['Creature'], { cost: '{C}' }), b);
        drive(q => (q.type === 'chooseTargets' ? force(q, b) : q.type === 'chooseCards' ? force(q, land, spell) : q));
        const src = await play();
        for (const card of [spell, land]) {
          zone(card, 'exile');
          assert.ok(card.faceDown);
        }
        assert.ok(rest.every(c => b.library.slice(0, 7).includes(c)));
        await kill(src);
        if (positive) {
          a.pool.C = 0;
          await allowed(spell);
          zone(spell, 'battlefield');
          assert.ok(spell.ctrl === a);
        } else {
          await play(land);
          zone(land, 'battlefield');
          assert.ok(land.ctrl === a);
        }
        break;
      }
      case 'Black Widow, Super Spy': {
        const src = await play(),
          other = top('Swamp', b),
          spell = top('Grizzly Bears', b),
          land = top('Forest', b);
        yes(positive);
        await hit(src);
        zone(other, 'library');
        zone(spell, 'exile');
        zone(land, 'exile');
        assert.equal(src.counters['+1/+1'] || 0, positive ? 1 : 0);
        assert.equal(!!offer(spell), !positive);
        assert.ok(!g.playableLands(a).includes(land));
        if (!positive) {
          a.pool.G = 0;
          await allowed(spell);
          zone(spell, 'battlefield');
        }
        break;
      }
      case 'Borborygmos and Fblthp': {
        const victim = enemy(),
          first = top('Island');
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, victim)
            : q.type === 'chooseCards'
              ? force(q, ...(positive ? [first] : []))
              : q
        );
        const src = await play();
        zone(victim, positive ? 'graveyard' : 'battlefield');
        zone(first, positive ? 'graveyard' : 'hand');
        const next = top('Swamp');
        drive(q => (q.type === 'chooseCards' ? force(q) : q));
        await attack(src);
        zone(next, 'hand');
        await activate(src);
        zone(src, 'library');
        assert.ok(a.library.at(-3) === src);
        break;
      }
      case 'Darigaaz Reincarnated': {
        const src = await play();
        if (!positive) {
          await g.move(src, 'exile');
          await fire('upkeep');
          zone(src, 'exile');
          assert.ok(!src.counters.egg);
          break;
        }
        await kill(src);
        zone(src, 'exile');
        assert.equal(src.counters.egg, 3);
        await fire('upkeep', { player: b });
        assert.equal(src.counters.egg, 3);
        for (let i = 2; i > 0; i--) {
          await fire('upkeep');
          zone(src, 'exile');
          assert.equal(src.counters.egg, i);
        }
        await fire('upkeep');
        zone(src, 'battlefield');
        assert.ok(!src.counters.egg);
        break;
      }
      case 'Dyadrine, Synthesis Amalgam': {
        drive(q => (q.type === 'chooseX' ? force(q, 2) : q));
        const src = await play(),
          ally = perm();
        g.addCounters(ally, '+1/+1', 1);
        assert.equal(src.counters['+1/+1'], 4);
        yes(positive);
        await fire('attackersDeclared', { player: a, attackers: [src, ally] });
        assert.equal(src.counters['+1/+1'], positive ? 3 : 4);
        assert.equal(ally.counters['+1/+1'] || 0, positive ? 0 : 1);
        assert.equal(tokens('Robot').length, positive ? 1 : 0);
        assert.equal(a.hand.length, positive ? 1 : 0);
        break;
      }
      case 'Emissary Green': {
        const src = await play(),
          ally = perm();
        for (const p of [a, b])
          drive(q => (q.type === 'chooseOption' ? force(q, positive ? 'profit' : 'security') : q), p);
        await attack(src);
        assert.equal(tokens('Treasure').length, positive ? 4 : 0);
        for (const c of [src, ally]) assert.equal(c.counters['+1/+1'] || 0, positive ? 0 : 2);
        break;
      }
      case 'Etrata, the Silencer': {
        const src = await play(),
          other = enemy();
        if (positive) for (let i = 0; i < 2; i++) g.addCounters(put('Forest', 'exile', b), 'hit', 1, false, a);
        targets(other);
        await hit(src);
        assert.equal(!!b.lost, positive);
        if (!positive) {
          zone(other, 'exile');
          assert.equal(other.counters.hit, 1);
        }
        zone(src, 'library');
        break;
      }
      case 'Gonti, Night Minister': {
        await play();
        const host = perm(),
          card = top('Grizzly Bears', b);
        await hit(host);
        zone(card, 'exile');
        assert.ok(card.faceDown);
        if (positive) {
          a.pool.G = 0;
          await allowed(card);
          zone(card, 'battlefield');
          assert.ok(card.ctrl === a);
        } else await play(put('Grizzly Bears'));
        assert.equal(tokens('Treasure').length, positive ? 1 : 0);
        break;
      }
      case 'Hidetsugu and Kairi': {
        const before = a.library.length,
          src = await play();
        assert.equal(a.hand.length, 1);
        assert.equal(a.library.length, before - 1);
        const spell = top(positive ? instant : 'Grizzly Bears'),
          mana = total(a);
        drive(q => (q.type === 'chooseTargets' ? force(q, b) : q.type === 'chooseCards' ? force(q, spell) : q));
        await kill(src);
        assert.equal(b.life, life - 2);
        assert.equal(a.life, own + (positive ? 2 : 0));
        assert.equal(total(a), mana);
        zone(spell, positive ? 'graveyard' : 'exile');
        break;
      }
      case 'Iron Man, Titan of Innovation': {
        const src = await play(),
          relic = top('Sol Ring');
        drive(q =>
          q.type !== 'chooseCards'
            ? q
            : q.from.includes(relic)
              ? force(q, relic)
              : force(q, ...(positive ? [q.from.find(c => c.hasSub('Treasure'))] : []))
        );
        await attack(src);
        zone(relic, positive ? 'battlefield' : 'library');
        if (positive) assert.ok(relic.tapped);
        assert.equal(tokens('Treasure').length, positive ? 0 : 1);
        break;
      }
      case 'Kiora, Sovereign of the Deep': {
        await play();
        const chosen = top('Grizzly Bears'),
          rest = top('Forest'),
          large = top(dummy('Nautilus', ['Creature'], { cost: '{3}' }));
        const mana = total(a);
        take(chosen);
        await play(put(dummy('Mariner', ['Creature'], { cost: '{3}', subtypes: [positive ? 'Kraken' : 'Fish'] })));
        zone(chosen, positive ? 'battlefield' : 'library');
        zone(rest, 'library');
        zone(large, 'library');
        assert.equal(mana - total(a), 3);
        assert.equal(a.library.slice(0, 2).includes(large), positive);
        break;
      }
      case 'Kratos, Stoic Father': {
        await play();
        const card = perm(dummy('Muse', ['Creature'], { subtypes: [positive ? 'God' : 'Bard'] })),
          other = perm();
        await fire('attackersDeclared', { player: a, attackers: [card] });
        assert.equal(a.counters.experience || 0, positive ? 1 : 0);
        await kill(card);
        assert.equal(a.counters.experience || 0, positive ? 2 : 0);
        targets(other);
        await fire('endStep');
        assert.equal(other.counters['+1/+1'] || 0, positive ? 2 : 0);
        break;
      }
      case 'Kylox, Visionary Inventor': {
        const src = await play(),
          other = perm(),
          keep = top('Plains'),
          first = top(instant),
          second = top(instant),
          mana = total(a);
        drive(q =>
          q.type !== 'chooseCards'
            ? q
            : q.from.includes(other)
              ? force(q, ...(positive ? [other] : []))
              : force(q, q.from[0])
        );
        await attack(src);
        zone(other, positive ? 'graveyard' : 'battlefield');
        zone(keep, 'library');
        for (const card of [first, second]) zone(card, positive ? 'graveyard' : 'library');
        assert.equal(a.life, own + (positive ? 4 : 0));
        assert.equal(total(a), mana);
        break;
      }
      case 'Nahiri, Forged in Fury': {
        await play();
        const host = perm(),
          equip = perm('Bonesplitter');
        targets(host);
        await activate(equip, r => r.equip);
        const card = top(positive ? 'Bonesplitter' : 'Grizzly Bears'),
          mana = total(a);
        await attack(host);
        zone(card, 'exile');
        assert.equal(!!offer(card, a, r => r.alt?.free), positive);
        await allowed(card, a, r => !!r.alt?.free === positive);
        zone(card, 'battlefield');
        assert.equal(mana - total(a), positive ? 0 : 2);
        break;
      }
      case 'Niv-Mizzet, Guildpact': {
        const src = await play();
        for (const cost of ['{G}{W}', '{W}{G}', positive ? '{U}{R}' : '{R}{W}{U}'])
          perm(dummy('Sigil', ['Artifact'], { cost }));
        const n = positive ? 2 : 1;
        targets(b, a);
        await hit(src);
        assert.equal(b.life, life - 2 - n);
        assert.equal(a.hand.length, n);
        assert.equal(a.life, own + n);
        break;
      }
      case 'Shilgengar, Sire of Famine': {
        const src = await play(),
          donor = perm(dummy('Herald', ['Creature'], { toughness: '6', subtypes: [positive ? 'Angel' : 'Human'] }));
        const other = put('Grizzly Bears', 'graveyard');
        await activate(src, r => r.ability?.cost?.sacN === 1);
        zone(donor, 'graveyard');
        assert.equal(tokens('Blood').length, positive ? 6 : 1);
        if (positive) {
          await activate(src, r => r.ability?.cost?.sacN === 6);
          assert.equal(tokens('Blood').length, 0);
          for (const c of [donor, other]) {
            zone(c, 'battlefield');
            assert.ok(c.hasSub('Vampire'));
            assert.equal(c.counters.finality, 1);
          }
          await kill(other);
          zone(other, 'exile');
        } else assert.ok(!g.activatableList(a).some(r => r.card === src && r.ability?.cost?.sacN === 6));
        break;
      }
      case 'Toggo, Goblin Weaponsmith': {
        await play();
        const host = perm();
        await play(put('Forest'));
        const rock = tokens('Equipment').find(c => c.name === 'Rock');
        assert.ok(rock);
        targets(host);
        await activate(rock, r => r.equip);
        assert.equal(rock.attachedTo, host.iid);
        if (positive) {
          targets(b);
          await activate(host);
          assert.ok(host.tapped);
          assert.equal(b.life, life - 2);
        } else await kill(rock);
        assert.ok(!g.bf().includes(rock) && !g.activatableList(a).some(r => r.card === host));
        break;
      }
      case 'Yidaro, Wandering Monster': {
        for (let i = 1; i <= (positive ? 4 : 3); i++) {
          const src = put(name);
          await activate(src, r => r.cycling);
          assert.equal(a.yidaroCyclesV79, i);
          if (i < 4) assert.ok(['library', 'hand'].includes(src.zone));
          else zone(src, 'battlefield');
          assert.equal(a.hand.length, i);
        }
        break;
      }
      default:
        assert.fail('Missing legend case ' + name);
    }
  }
  return 2;
}
