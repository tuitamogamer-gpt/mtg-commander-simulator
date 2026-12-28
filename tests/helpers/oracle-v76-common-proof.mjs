import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV76(M, entry, op, role, h) {
  if (op.kind !== 'creature-source-v76') return null;
  for (const positive of [true, false]) {
    const {
      name,
      a,
      b,
      g,
      perm,
      put,
      play,
      announce,
      settle,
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
    const creature = () => put('Grizzly Bears', 'hand', b);
    const take = (card, p = a) => drive(q => (q.type === 'chooseCards' ? force(q, ...(card ? [card] : [])) : q), p);
    const instant = dummy('Restoration', ['Instant'], {
      cost: '{2}',
      resolve: async ctx => ctx.g.gainLife(ctx.you, 2, ctx.src),
    });
    switch (name) {
      case 'Academy Loremaster': {
        await play();
        yes(positive, b);
        g.turnPlayer = b;
        await fire('drawStep', { player: b });
        assert.equal(b.hand.length, positive ? 1 : 0);
        const mana = total(b);
        await play(creature(), {}, b);
        assert.equal(mana - total(b), positive ? 4 : 2);
        assert.equal(g.spellCost(a, put('Grizzly Bears')).generic, 1);
        break;
      }
      case 'Ancient Brass Dragon': {
        const mine = put(dummy('Relic', ['Creature'], { cost: '{0}' }), 'graveyard');
        const other = put(dummy('Familiar'), 'graveyard', b),
          src = await play();
        targets(positive ? [other, mine] : []);
        await hit(src);
        for (const c of [mine, other]) {
          zone(c, positive ? 'battlefield' : 'graveyard');
          if (positive) assert.ok(c.ctrl === a);
        }
        break;
      }
      case "Archmage's Newt": {
        const spell = put(instant, 'graveyard'),
          src = await play(),
          life = a.life;
        if (positive) {
          const rider = perm(dummy('Rider', ['Creature'], { power: '3' }));
          take(rider);
          await activate(src);
          assert.ok(rider.tapped && M.oracleIsSaddledV10(g, src));
        }
        targets(spell);
        await hit(src);
        const mana = total(a);
        await allowed(spell);
        assert.equal(mana - total(a), positive ? 0 : 2);
        zone(spell, 'exile');
        assert.equal(a.life, life + 2);
        break;
      }
      case 'Aven Interrupter': {
        const card = creature();
        g.turnPlayer = b;
        const so = await announce(card, {}, b);
        targets(so);
        const src = await play();
        zone(card, 'exile');
        assert.ok(card.meta.plotted);
        assert.ok(!offer(card, b));
        if (!positive) await kill(src);
        g.turnNo++;
        const mana = total(b);
        await allowed(card, b, r => r.alt?.plotPlay);
        zone(card, 'battlefield');
        assert.equal(mana - total(b), positive ? 2 : 0);
        break;
      }
      case 'Basalt Golem': {
        const src = await play(),
          blocker = perm('Grizzly Bears', b);
        await fire('becomesBlockedByCreature', { attacker: src, blocker });
        if (!positive) {
          await g.move(blocker, 'exile');
          await g.putPermanentOntoBattlefield(blocker, b);
        }
        await fire('endCombat');
        zone(blocker, positive ? 'graveyard' : 'battlefield');
        assert.equal(
          g
            .bf()
            .filter(
              c =>
                c.ctrl === b &&
                c.isToken &&
                c.is('Artifact') &&
                c.hasSub('Wall') &&
                c.kw('defender') &&
                c.power === 0 &&
                c.toughness === 2
            ).length,
          positive ? 1 : 0
        );
        break;
      }
      case 'Centaur of Attention':
      case 'Celebr-8000': {
        const roll = g.rollDice,
          results = [];
        g.rollDice = async function (p, sides, n, ...args) {
          const values = await roll.call(this, p, sides, n, ...args);
          results.push([...values]);
          return values;
        };
        const src = await play();
        if (name === 'Celebr-8000') {
          await fire('beginCombat', { player: positive ? a : b });
          assert.equal(results.length, positive ? 1 : 0);
          const values = results[0] || [],
            gain = values.filter(x => x === 1).length;
          assert.equal(src.power, +entry.raw.power + gain);
          assert.equal(src.toughness, +entry.raw.toughness + gain);
          for (const [i, ability] of ['menace', 'vigilance', 'lifelink', 'flying', 'indestructible'].entries())
            assert.equal(src.kw(ability), values.includes(i + 2));
          assert.equal(src.kw('double strike'), positive && values[0] === values[1]);
        } else {
          assert.equal(results[0].length, 5);
          drive(q =>
            q.type === 'chooseOption' ? force(q, positive && q.options.some(o => o.key === '0') ? '0' : 'done') : q
          );
          await fire('beginCombat');
          assert.equal(results.length, positive ? 2 : 1);
          const dice = results[0].slice();
          if (positive) dice[0] = results[1][0];
          assert.deepEqual([...src.meta.v76Rolls.rolls], dice);
          const bonus = Math.max(...dice.map(n => dice.filter(x => x === n).length));
          assert.equal(src.power, +entry.raw.power + bonus);
          assert.equal(src.toughness, +entry.raw.toughness + bonus);
        }
        break;
      }
      case 'Deputy of Detention': {
        const first = perm('Grizzly Bears', b),
          second = perm('Grizzly Bears', b),
          own = perm(),
          land = perm('Swamp', b);
        targets(first);
        const src = put(name);
        await announce(src);
        await g.resolveTop();
        await g.flushTriggers();
        if (!positive) await g.move(src, 'hand');
        await settle();
        for (const card of [first, second]) zone(card, positive ? 'exile' : 'battlefield');
        for (const card of [own, land]) zone(card, 'battlefield');
        if (positive) await kill(src);
        for (const card of [first, second]) {
          zone(card, 'battlefield');
          assert.ok(card.ctrl === b);
        }
        break;
      }
      case 'Elite Spellbinder':
      case 'Lightstall Inquisitor': {
        const light = name === 'Lightstall Inquisitor';
        const card = light && !positive ? put('Swamp', 'hand', b) : creature();
        take(positive || light ? card : null, light ? b : a);
        await play();
        g.turnPlayer = b;
        zone(card, positive || light ? 'exile' : 'hand');
        const mana = total(b);
        if (card.is('Land')) {
          await play(card, {}, b);
          assert.ok(card.tapped);
        } else {
          await allowed(card, b);
          assert.equal(mana - total(b), positive ? (light ? 3 : 4) : 2);
        }
        zone(card, 'battlefield');
        assert.ok(card.ctrl === b);
        break;
      }
      case 'Evershrike': {
        const src = put(name, 'graveyard'),
          aura = put('Rancor');
        drive(q =>
          q.type === 'chooseX' ? force(q, positive ? 1 : 0) : q.type === 'chooseCards' ? force(q, aura) : q
        );
        const mana = total(a);
        await activate(src, r => r.gyAbility);
        assert.equal(mana - total(a), positive ? 3 : 2);
        zone(src, positive ? 'battlefield' : 'exile');
        zone(aura, positive ? 'battlefield' : 'hand');
        if (positive) {
          assert.equal(aura.attachedTo, src.iid);
          assert.equal(src.power, 6);
          assert.equal(src.toughness, 4);
        }
        break;
      }
      case 'Flameskull': {
        const src = await play(),
          land = top('Island');
        await kill(src);
        zone(src, 'exile');
        zone(land, 'exile');
        assert.ok(offer(src) && g.playableLands(a).includes(land));
        if (positive) {
          await allowed(src);
          assert.ok(!g.playableLands(a).includes(land));
        } else {
          await play(land);
          assert.ok(!offer(src));
        }
        break;
      }
      case 'Grinning Ignus': {
        const src = await play(),
          mana = total(a),
          colorless = a.pool.C;
        if (positive) {
          await activate(src, r => r.manaAbility);
          zone(src, 'hand');
          assert.equal(total(a), mana + 2);
          assert.equal(a.pool.C, colorless + 2);
        } else {
          g.turnPlayer = b;
          assert.ok(!g.activatableList(a).some(r => r.card === src));
          zone(src, 'battlefield');
          assert.equal(total(a), mana);
        }
        break;
      }
      case 'Hollow Specter': {
        const src = await play(),
          mana = total(a),
          discard = creature(),
          keep = put('Swamp', 'hand', b);
        drive(q =>
          q.type === 'chooseOption'
            ? force(q, positive ? 'yes' : 'no')
            : q.type === 'chooseX'
              ? force(q, 2)
              : q.type === 'chooseCards'
                ? force(q, discard)
                : q
        );
        await hit(src);
        assert.equal(mana - total(a), positive ? 2 : 0);
        zone(discard, positive ? 'graveyard' : 'hand');
        zone(keep, 'hand');
        break;
      }
      case 'Intellect Devourer': {
        const card = creature(),
          src = await play();
        zone(card, 'exile');
        assert.ok(offer(card));
        if (positive) {
          a.pool.G = 0;
          await allowed(card);
          zone(card, 'battlefield');
          assert.ok(card.ctrl === a);
        }
        await kill(src);
        zone(card, positive ? 'battlefield' : 'hand');
        assert.ok(!offer(card));
        break;
      }
      case 'Keldon Flamesage': {
        const src = await play(),
          life = a.life,
          mana = total(a),
          rest = top('Island'),
          card = top(instant);
        take(positive ? card : null);
        await attack(src);
        assert.equal(a.life, life + (positive ? 2 : 0));
        assert.equal(total(a), mana);
        zone(card, positive ? 'graveyard' : 'library');
        assert.ok(a.library.slice(0, 2).includes(rest));
        if (!positive) assert.ok(a.library.slice(0, 2).includes(card));
        break;
      }
      case "Krenko's Buzzcrusher": {
        const nonbasic = dummy('Outpost', ['Land']);
        const mine = perm(nonbasic),
          theirs = perm(nonbasic, b),
          basic = perm('Swamp', b);
        for (const p of [a, b])
          drive(
            q =>
              q.type === 'chooseOption'
                ? force(q, positive ? 'yes' : 'no')
                : q.type === 'chooseCards'
                  ? force(q, q.from[0])
                  : q,
            p
          );
        await play();
        zone(mine, 'graveyard');
        zone(theirs, 'graveyard');
        zone(basic, 'battlefield');
        for (const p of [a, b]) {
          assert.equal(g.lands(p).filter(l => l.tapped && l.name === 'Forest').length, positive ? 1 : 0);
          assert.equal(p.library.length, positive ? 19 : 20);
        }
        break;
      }
      case 'Labyrinth Raptor': {
        const src = await play(),
          other = perm(),
          attacker = positive ? src : other;
        const blockers = [perm('Grizzly Bears', b), perm('Grizzly Bears', b)];
        await activate(src);
        assert.equal(src.power, 3);
        assert.equal(other.power, 2);
        attacker.attacking = b;
        for (const blocker of blockers) blocker.blocking = attacker;
        await fire('becomesBlocked', { attacker, blockers });
        assert.equal(blockers.filter(c => c.zone === 'graveyard').length, positive ? 1 : 0);
        break;
      }
      case 'Liege of the Tangle': {
        const src = await play(),
          lands = [perm('Forest'), perm('Island')];
        targets(positive ? lands : []);
        await hit(src);
        for (const land of lands) {
          assert.ok(land.is('Land'));
          assert.equal(land.is('Creature'), positive);
          if (!positive) continue;
          assert.equal(land.counters.awakening, 1);
          assert.ok(land.hasSub('Elemental') && land.colors.includes('G'));
          assert.equal(land.power, 8);
          assert.equal(land.toughness, 8);
          g.removeCounters(land, 'awakening', 1);
          g.recalc();
          assert.ok(!land.is('Creature'));
        }
        break;
      }
      case 'Long River Lurker': {
        const frog = perm(dummy('Scout', ['Creature'], { subtypes: ['Frog'] })),
          v = frog.zoneVersion;
        targets(frog);
        await play();
        assert.ok(frog.cur.unblockable);
        yes(positive);
        await hit(frog);
        zone(frog, 'battlefield');
        assert.equal(frog.zoneVersion, v + (positive ? 2 : 0));
        assert.equal(!!frog.cur.unblockable, !positive);
        break;
      }
      default:
        assert.fail('Missing creature case ' + name);
    }
  }
  return 2;
}
