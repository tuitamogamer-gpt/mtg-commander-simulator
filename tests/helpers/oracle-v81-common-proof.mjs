import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV81(M, entry, op, role, h) {
  if (op.kind !== 'whole-creature-v81') return null;
  for (const positive of [true, false]) {
    const {
      name,
      g,
      a,
      b,
      perm,
      put,
      dummy,
      announce,
      play,
      zone,
      targets,
      drive,
      force,
      settle,
      fire,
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
    switch (name) {
      case 'Aetherplasm': {
        const src = perm(name),
          attacker = creature(),
          guard = put('Serra Angel');
        g.turnPlayer = b;
        g.phase = 'combat';
        g.step = 'blockers';
        attacker.attacking = a;
        attacker.wasBlocked = true;
        src.blocking = attacker.iid;
        attacker.blockedBy.push(src);
        g.combat = { attackers: [attacker], blockersDeclared: true };
        drive(q =>
          q.type === 'chooseOption'
            ? force(q, positive ? 'yes' : 'no')
            : q.type === 'chooseCards'
              ? force(q, guard)
              : q
        );
        await fire('blocks', { card: src, blocker: src, attacker });
        zone(src, positive ? 'hand' : 'battlefield');
        zone(guard, positive ? 'battlefield' : 'hand');
        assert.equal(attacker.blockedBy.length, 1);
        assert.equal(attacker.blockedBy[0].iid, (positive ? guard : src).iid);
        assert.equal(attacker.blockedBy[0].blocking, attacker.iid);
        break;
      }
      case 'Argentum Masticore': {
        const src = perm(name),
          rock = perm('Sol Ring', b),
          discard = put('Grizzly Bears');
        drive(q =>
          q.type === 'chooseCards'
            ? force(q, ...(positive ? [discard] : []))
            : q.type === 'chooseTargets'
              ? force(q, rock)
              : q
        );
        await fire('upkeep');
        zone(src, positive ? 'battlefield' : 'graveyard');
        zone(rock, positive ? 'graveyard' : 'battlefield');
        zone(discard, positive ? 'graveyard' : 'hand');
        break;
      }
      case 'Ascendant Spirit':
      case 'Figure of Fable': {
        const src = perm(name),
          snow = name === 'Ascendant Spirit',
          gift = top('Island');
        const use = n => activate(src, row => row.ability?.cost?.mana === src.def.abilities[n].cost.mana);
        if (snow) {
          for (const k of Object.keys(a.pool)) a.pool[k] = 0;
          for (let i = 0; i < 9; i++) perm('Snow-Covered Island');
        }
        if (positive) await use(0);
        assert.equal(src.hasSub(snow ? 'Warrior' : 'Scout'), positive);
        await use(1);
        assert.equal(src.hasSub(snow ? 'Angel' : 'Soldier'), positive);
        await use(2);
        assert.equal(src.power, positive ? (snow ? 6 : 7) : 1);
        if (snow) {
          assert.equal(src.kw('flying'), positive);
          await hit(src);
          zone(gift, positive ? 'hand' : 'library');
        } else {
          assert.equal(src.hasSub('Avatar'), positive);
          assert.equal(!!g.isProtectedFrom(src, creature()), positive);
        }
        break;
      }
      case 'Aurora Awakener': {
        perm('Serra Angel');
        const first = top('Island'),
          other = top('Grizzly Bears'),
          spell = top('Lightning Bolt');
        pick(...(positive ? [first, other] : []));
        await play();
        assert.ok(a.library.slice(0, 3).includes(spell));
        for (const c of [first, other]) zone(c, positive ? 'battlefield' : 'library');
        break;
      }
      case 'Azra Bladeseeker': {
        const draw = top('Forest'),
          discard = put('Swamp');
        pick(...(positive ? [discard] : []));
        await play();
        zone(draw, positive ? 'hand' : 'library');
        zone(discard, positive ? 'graveyard' : 'hand');
        break;
      }
      case 'Balor': {
        const src = perm(name),
          artifact = perm('Sol Ring', b);
        put('Island', 'hand', b);
        put('Forest', 'hand', b);
        drive(q =>
          q.type === 'chooseOption' || q.type === 'chooseMulti'
            ? force(q, q.options.find(o => o.label.startsWith(positive ? 'Damage' : 'Sacrifice')).key)
            : q
        );
        if (positive) await attack(src);
        else await kill(src);
        zone(artifact, positive ? 'battlefield' : 'graveyard');
        assert.equal(b.life, positive ? life - 2 : life);
        break;
      }
      case 'Barbarian Guides': {
        const src = perm(name),
          attacker = perm(),
          guard = creature();
        perm(positive ? 'Snow-Covered Island' : 'Island', b);
        drive(q =>
          q.type === 'chooseTargets' ? force(q, attacker) : q.type === 'chooseOption' ? force(q, 'Island') : q
        );
        await activate(src);
        assert.ok(src.tapped && attacker.kw('snow islandwalk'));
        attacker.attacking = b;
        assert.equal(g.canBlock(guard, attacker), !positive);
        await fire('endStep');
        zone(attacker, 'hand');
        break;
      }
      case 'Battlefield Scrounger': {
        const src = perm(name),
          power = src.power;
        const cards = Array.from({ length: 6 }, () => put('Island', 'graveyard'));
        assert.ok(!available(src));
        if (positive) {
          for (let i = 0; i < 4; i++) put('Swamp', 'graveyard');
          pick(...cards.slice(0, 3));
          await activate(src);
          assert.equal(a.graveyard.length, 7);
          assert.ok(cards.slice(0, 3).every(c => a.library.slice(0, 3).includes(c)));
        }
        assert.equal(src.power, power + (positive ? 3 : 0));
        assert.ok(!available(src));
        break;
      }
      case 'Bone Shaman': {
        const src = perm(name),
          target = creature();
        if (positive) await activate(src);
        await g.damageBatch([{ src, target, n: 1 }]);
        if (!positive) await activate(src);
        assert.equal(target.damage, 1);
        assert.ok(M.oracleCantRegenerateV15(g, target));
        g.turnNo++;
        assert.ok(!M.oracleCantRegenerateV15(g, target));
        break;
      }
      case 'Callous Oppressor': {
        const target = perm('Serra Angel', b),
          bear = creature();
        drive(q => (q.type === 'chooseOption' ? force(q, 'Bear') : q), b);
        const src = await play();
        src.sick = false;
        assert.ok(src.cur.optionalUntap);
        drive(q => {
          if (q.type !== 'chooseTargets') return q;
          assert.ok(!q.candidates.includes(bear));
          return force(q, target);
        });
        await activate(src);
        assert.ok(src.tapped && target.ctrl === a && bear.ctrl === b);
        if (positive) g.untap(src);
        else await kill(src);
        g.recalc();
        assert.ok(target.ctrl === b);
        break;
      }
      case 'Case File Auditor': {
        const gift = top('Rhystic Study'),
          land = top('Island');
        pick(...(positive ? [gift] : []));
        await play();
        zone(gift, positive ? 'hand' : 'library');
        assert.ok(a.library.slice(0, 6).includes(land));
        const second = top('Rhystic Study');
        pick(second);
        await fire('oracleCaseSolvedV20');
        zone(second, 'hand');
        break;
      }
      case 'Cemetery Desecrator': {
        const src = put(name),
          cost = put('Grizzly Bears', 'graveyard', b),
          victim = creature();
        g.addCounters(victim, 'charge', 3, false, b);
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, victim)
            : q.type === 'chooseOption' && q.options.some(o => o.label.includes('counters'))
              ? force(q, q.options.find(o => o.label.startsWith(positive ? 'Remove' : 'Give')).key)
              : q
        );
        await play(src);
        zone(cost, 'exile');
        zone(victim, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(counter(victim, 'charge'), 1);
        break;
      }
      case 'Cloudsteel Kirin': {
        const src = perm(name),
          host = perm();
        assert.ok(g.canLoseGame(a) && g.canWinGame(b));
        targets(host);
        await activate(src);
        assert.ok(!src.is('Creature') && host.kw('flying'));
        assert.ok(!g.canLoseGame(a) && !g.canWinGame(b));
        if (positive) await activate(src, row => row.ability.label?.includes('unattach'));
        else await kill(src);
        assert.ok(!host.kw('flying') && g.canLoseGame(a) && g.canWinGame(b));
        break;
      }
      case 'Cosmos Charger': {
        const before = M.mv(g.foretellActionCost(a)),
          src = perm(name);
        if (positive) g.turnPlayer = b;
        assert.equal(M.mv(g.foretellActionCost(a)), before - 1);
        assert.ok(M.oracleForetellAnyTurnV81(g, a) && !M.oracleForetellAnyTurnV81(g, b));
        await kill(src);
        assert.equal(M.mv(g.foretellActionCost(a)), before);
        assert.ok(!M.oracleForetellAnyTurnV81(g, a));
        break;
      }
      case 'Coveted Falcon': {
        const src = perm(name),
          asset = perm('Sol Ring'),
          gift = top('Forest');
        targets(b, positive ? [asset] : []);
        await fire('turnedFaceUp', { card: src, player: a });
        assert.equal(asset.ctrl === b, positive);
        zone(gift, positive ? 'hand' : 'library');
        if (positive) {
          targets(asset);
          await attack(src);
          assert.ok(asset.ctrl === a);
        }
        break;
      }
      case 'Daring Thief': {
        const src = perm(name),
          mine = perm(),
          other = creature();
        const queue = [mine, other];
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, queue.shift())
            : q.type === 'chooseOption'
              ? force(q, positive ? 'yes' : 'no')
              : q
        );
        g.tap(src);
        g.untap(src);
        await settle();
        assert.equal(mine.ctrl === b, positive);
        assert.equal(other.ctrl === a, positive);
        break;
      }
      case 'Death-Mask Duplicant': {
        const src = perm(name),
          angel = put('Serra Angel', 'graveyard');
        targets(angel);
        await activate(src);
        zone(angel, 'exile');
        assert.ok(src.kw('flying') && !src.kw('vigilance'));
        if (positive) await g.move(angel, 'graveyard');
        else await g.move(src, 'hand');
        if (positive) await g.move(angel, 'exile');
        else await play(src);
        g.recalc();
        assert.ok(!src.kw('flying'));
        break;
      }
      case 'Emperor of Bones': {
        const src = perm(name),
          body = put('Grizzly Bears', 'graveyard', b);
        targets(body);
        await fire('beginCombat');
        zone(body, 'exile');
        if (!positive) {
          await g.move(body, 'hand');
          await g.move(body, 'exile');
        }
        await activate(src);
        assert.equal(counter(src), 2);
        zone(body, positive ? 'battlefield' : 'exile');
        if (positive) {
          assert.ok(body.ctrl === a && body.kw('haste'));
          assert.equal(counter(body, 'finality'), 1);
        }
        await fire('endStep');
        zone(body, 'exile');
        break;
      }
      case "Emrakul's Evangel": {
        const src = perm(name),
          sac = perm(),
          other = perm(dummy('Outsider', ['Creature'], { subtypes: ['Eldrazi'] }));
        drive(q =>
          q.type === 'chooseX'
            ? force(q, positive ? 1 : 0)
            : q.type === 'chooseCards'
              ? force(q, ...(positive ? [sac] : []))
              : q
        );
        await activate(src);
        zone(src, 'graveyard');
        zone(other, 'battlefield');
        zone(sac, positive ? 'graveyard' : 'battlefield');
        const made = tokens('Horror');
        assert.equal(made.length, positive ? 2 : 1);
        assert.ok(made.every(c => c.hasSub('Eldrazi') && c.power === 3 && c.toughness === 2));
        break;
      }
      case 'Fire Nation Salvagers': {
        const attacker = perm(),
          other = perm(),
          body = put('Grizzly Bears', 'graveyard', b);
        targets(attacker);
        await play();
        assert.equal(counter(attacker), 1);
        targets(body);
        await hit(positive ? attacker : other);
        zone(body, positive ? 'battlefield' : 'graveyard');
        assert.equal(body.ctrl === a, positive);
        break;
      }
      case 'Frantic Scapegoat': {
        const src = await play(),
          friend = put('Grizzly Bears');
        assert.ok(src.meta.suspected && src.kw('menace'));
        pick(...(positive ? [friend] : []));
        await play(friend);
        assert.equal(!!friend.meta.suspected, positive);
        assert.equal(src.kw('menace'), !positive);
        break;
      }
      case 'Frenzied Gorespawn': {
        const target = creature(),
          attacker = positive ? perm() : target;
        targets(target);
        await play();
        assert.ok(g.goadersOf(target).includes(a));
        attacker.attacking = positive ? b : a;
        await fire('attackedPlayer', { defender: attacker.attacking, attackers: [attacker], player: attacker.ctrl });
        assert.equal(attacker.kw('menace'), positive);
        break;
      }
      case 'Ghostly Dancers': {
        const enchantment = put('Rhystic Study', 'graveyard');
        await play();
        zone(enchantment, 'hand');
        if (positive) await play(enchantment);
        else await play(put('Grizzly Bears'));
        const spirits = tokens('Spirit');
        assert.equal(spirits.length, positive ? 1 : 0);
        if (positive) assert.ok(spirits[0].kw('flying') && spirits[0].power === 3 && spirits[0].toughness === 1);
        break;
      }
      case 'Glittering Lynx':
      case 'Glittering Lion': {
        const src = perm(name),
          foe = creature(),
          p = positive ? a : b,
          before = total(p);
        const damage = () => g.damageBatch([{ src: foe, target: src, n: 1 }]);
        await damage();
        assert.equal(src.damage, 0);
        zone(src, 'battlefield');
        await activate(src, undefined, p);
        assert.equal(before - total(p), name === 'Glittering Lion' ? 3 : 2);
        await damage();
        if (name === 'Glittering Lynx') zone(src, 'graveyard');
        else assert.equal(src.damage, 1);
        break;
      }
      case 'Goblin Artisans': {
        const src = perm(name),
          gift = top('Island'),
          artifact = put('Sol Ring'),
          spell = await announce(artifact);
        drive(q =>
          q.type === 'chooseTargets' ? force(q, spell) : q.aiHint?.kind === 'coinCall' ? force(q, 'heads') : q
        );
        const rnd = g.rnd;
        g.rnd = () => (positive ? 0 : 0.99);
        try {
          await activate(src);
        } finally {
          g.rnd = rnd;
        }
        zone(gift, positive ? 'hand' : 'library');
        zone(artifact, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Goblin Flotilla': {
        const src = perm(name),
          other = creature(),
          bank = total(a);
        yes(positive);
        await fire('beginCombat');
        assert.equal(bank - total(a), Number(positive));
        await fire('blocks', { card: other, blocker: other, attacker: src });
        assert.equal(other.kw('first strike'), !positive);
        break;
      }
      case 'Gurzigost': {
        const src = perm(name),
          cards = ['Island', 'Forest'].map(n => put(n, 'graveyard'));
        yes(positive);
        await fire('upkeep');
        zone(src, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          assert.ok(cards.every(c => a.library.slice(0, 2).includes(c)));
          const cost = put('Plains');
          await activate(src);
          zone(cost, 'graveyard');
          assert.ok(src.cur.mayAssignUnblocked);
        }
        break;
      }
      case 'Hunter Sliver': {
        perm(name);
        const attacker = perm(dummy('Brood', ['Creature'], { subtypes: ['Sliver'] })),
          guard = creature();
        assert.ok(attacker.kw('provoke') && !guard.kw('provoke'));
        g.tap(guard);
        yes(positive);
        await attack(attacker);
        assert.equal(guard.tapped, !positive);
        if (positive) {
          g.completeRequiredBlocks([attacker], [guard]);
          assert.ok(attacker.blockedBy.includes(guard));
        }
        break;
      }
      case 'Iron Mastiff': {
        const src = perm(name);
        g.combat = { attackers: [src] };
        const rnd = g.rnd;
        g.rnd = () => (positive ? 0.99 : 0);
        try {
          await attack(src);
        } finally {
          g.rnd = rnd;
        }
        assert.equal(a.life, positive ? own : own - src.power);
        assert.equal(b.life, positive ? life - src.power : life);
        break;
      }
      case 'Keeper of the Dead': {
        const src = perm(name),
          target = creature();
        put('Grizzly Bears', 'graveyard');
        assert.ok(!available(src));
        put('Grizzly Bears', 'graveyard');
        if (!positive) put('Grizzly Bears', 'graveyard', b);
        assert.equal(available(src), positive);
        if (positive) {
          targets(b, target);
          await activate(src);
          zone(target, 'graveyard');
          assert.ok(src.tapped);
        }
        break;
      }
      case 'Kitesail Larcenist': {
        const mine = perm(),
          target = creature();
        targets(positive ? [mine] : [], target);
        const src = await play();
        assert.equal(mine.hasSub('Treasure'), positive);
        assert.ok(target.hasSub('Treasure') && !target.is('Creature') && target.is('Artifact'));
        const mana = g.manaSources(b).find(r => r.card === target);
        assert.ok(mana && mana.produce.length === 5);
        await kill(src);
        assert.ok(!mine.hasSub('Treasure') && target.is('Creature') && !target.is('Artifact'));
        break;
      }
      case 'Krumar Initiate': {
        const src = perm(name),
          bank = total(a);
        drive(q =>
          q.type === 'chooseX'
            ? force(q, 3)
            : q.type === 'chooseOption'
              ? force(q, positive ? 'counters' : 'spirit')
              : q
        );
        await activate(src);
        assert.equal(a.life, own - 3);
        assert.equal(bank - total(a), 4);
        assert.ok(src.tapped);
        assert.equal(counter(src), positive ? 3 : 0);
        assert.equal(tokens('Spirit').length, positive ? 0 : 1);
        if (!positive) assert.equal(tokens('Spirit')[0].power, 3);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
