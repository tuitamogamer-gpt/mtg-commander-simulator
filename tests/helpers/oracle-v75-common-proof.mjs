import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

const effect = e => e.action === 'spell-effects-v75';
export async function operationProofV75(M, entry, op, role, h) {
  if (
    op.kind !== 'spell-rules-v75' &&
    !op.effects?.some(effect) &&
    !op.modes?.some(mode => mode.body?.effects?.some(effect))
  )
    return null;

  const name = entry.raw.name;
  const cases = name === "Vincent's Limit Break" ? [0, 1, 2] : [true, false];
  for (const positive of cases) {
    const {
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
      decisions,
    } = scenario(M, entry, role, h);
    const life = a.life,
      mana = total(a);
    const top = (n, p = a) => put(n, 'library', p);
    const enemy = () => perm('Grizzly Bears', b);
    const relic = dummy('Bronze mirror', ['Artifact']);
    const take = (...cards) => drive(q => (q.type === 'chooseCards' ? force(q, ...cards) : q));
    switch (name) {
      case "Anzrag's Rampage": {
        const own = perm(relic),
          other = perm(relic, b),
          prior = perm(relic);
        await kill(prior);
        const keep = top('Forest'),
          exiled = top('Plains'),
          creature = top('Grizzly Bears');
        take(...(positive ? [creature] : []));
        await play();
        zone(own, 'battlefield');
        zone(other, 'graveyard');
        zone(keep, 'library');
        zone(exiled, 'exile');
        zone(creature, positive ? 'battlefield' : 'exile');
        if (positive) assert.ok(creature.kw('haste'));
        await fire('endStep');
        zone(creature, positive ? 'hand' : 'exile');
        break;
      }
      case 'Benediction of Moons':
      case 'Cry of Contrition':
      case 'Seize the Soul': {
        const haunt = perm(),
          first = enemy(),
          second = enemy();
        const lifeMode = name.startsWith('Benediction'),
          discard = name.startsWith('Cry');
        if (discard) {
          put('Swamp', 'hand', b);
          put('Island', 'hand', b);
        }
        if (lifeMode) targets(haunt);
        else if (discard) targets(b, haunt, b);
        else targets(first, haunt, second);
        const src = await play();
        zone(src, 'exile');
        assert.equal(src.meta.oracleHauntV20?.hauntedIid, haunt.iid);
        const verify = n => {
          if (lifeMode) assert.equal(a.life, life + 2 * n);
          else if (discard) assert.equal(b.hand.length, 2 - n);
          else {
            zone(first, 'graveyard');
            zone(second, n === 2 ? 'graveyard' : 'battlefield');
            assert.equal(
              g.bf().filter(c => c.ctrl === a && c.isToken && c.hasSub('Spirit') && c.kw('flying') && c.power === 1)
                .length,
              n
            );
          }
        };
        verify(1);
        if (!positive) {
          await g.move(haunt, 'exile');
          await g.putPermanentOntoBattlefield(haunt, a);
        }
        await kill(haunt);
        verify(positive ? 2 : 1);
        break;
      }
      case 'Curse of the Cabal': {
        const lands = Array.from({ length: 5 }, () => perm('Forest', b));
        if (op.kind === 'spell-rules-v75') {
          const card = put(name);
          await activate(card, row => row.suspend);
          zone(card, 'exile');
          assert.equal(card.counters.time, 2);
          drive(q => (q.type === 'chooseCards' ? force(q, ...(positive ? [lands[0]] : [])) : q), b);
          g.turnPlayer = b;
          await fire('upkeep', { player: b });
          zone(lands[0], positive ? 'graveyard' : 'battlefield');
          assert.equal(card.counters.time, positive ? 4 : 2);
        } else {
          if (!positive) perm('Island', b);
          targets(b);
          await play();
          assert.equal(b.graveyard.length, positive ? 2 : 3);
          assert.equal(g.bf().length, 3);
        }
        break;
      }
      case 'Dark Intimations': {
        const other = enemy(),
          discard = put('Swamp', 'hand', b),
          mine = put('Grizzly Bears', 'graveyard'),
          draw = top('Forest');
        const src = await play();
        zone(other, 'graveyard');
        zone(discard, 'graveyard');
        zone(mine, 'hand');
        zone(draw, 'hand');
        zone(src, 'graveyard');
        const pw = await play(
          put(dummy('Walker', ['Planeswalker'], { loyalty: 4, subtypes: [positive ? 'Bolas' : 'Jace'] }))
        );
        zone(pw, 'battlefield');
        assert.equal(pw.counters.loyalty, positive ? 5 : 4);
        zone(src, positive ? 'exile' : 'graveyard');
        break;
      }
      case 'Dimensional Breach': {
        const own = perm(),
          other = enemy(),
          extra = perm('Swamp');
        await play();
        for (const card of [own, other, extra]) zone(card, 'exile');
        if (!positive) await g.move(other, 'hand');
        await fire('upkeep', { player: b });
        zone(other, positive ? 'battlefield' : 'hand');
        zone(own, 'exile');
        zone(extra, 'exile');
        take(own);
        await fire('upkeep');
        zone(own, 'battlefield');
        zone(extra, 'exile');
        take(extra);
        await fire('upkeep');
        zone(extra, 'battlefield');
        break;
      }
      case 'Drain Life':
      case 'End-Blaze Epiphany': {
        const target = enemy(),
          x = positive ? 4 : 1,
          black = a.pool.B;
        const keep = top('Plains'),
          extra = top('Island'),
          chosen = top('Forest');
        drive(q =>
          q.type === 'chooseX'
            ? force(q, x)
            : q.type === 'chooseTargets'
              ? force(q, target)
              : q.type === 'chooseCards'
                ? force(q, chosen)
                : q
        );
        await play();
        zone(target, positive ? 'graveyard' : 'battlefield');
        if (name === 'Drain Life') {
          assert.equal(a.life, life + (positive ? 2 : 1));
          assert.ok(black - a.pool.B >= x + 1);
          assert.equal(mana - total(a), 2 + x);
        } else {
          zone(keep, 'library');
          zone(chosen, positive ? 'exile' : 'library');
          zone(extra, positive ? 'exile' : 'library');
          assert.equal(g.playableLands(a).includes(chosen), positive);
          assert.ok(!g.playableLands(a).includes(extra));
          if (positive) await play(chosen);
        }
        break;
      }
      case 'Evangelize': {
        const first = enemy(),
          second = enemy(),
          own = perm(),
          chosen = positive ? first : second;
        drive(q => (q.type === 'chooseTargets' ? force(q, chosen) : q), b);
        await play();
        assert.ok(chosen.ctrl === a && (positive ? second : first).ctrl === b);
        const decision = decisions.find(d => d.player === b && d.q.type === 'chooseTargets');
        assert.ok(decision && decision.q.candidates.includes(first) && decision.q.candidates.includes(second));
        assert.ok(!decision.q.candidates.includes(own));
        break;
      }
      case 'Glimpse of Tomorrow': {
        const other = enemy();
        const count = positive ? 4 : 1;
        const old = Array.from({ length: count }, () => perm('Forest'));
        const src = await play();
        zone(src, 'graveyard');
        zone(other, 'battlefield');
        assert.equal(g.bf().filter(c => c.ctrl === a && c.is('Land')).length, count);
        assert.equal(a.library.length, 20);
        for (const card of old) assert.ok(card.zoneVersion >= 1);
        break;
      }
      case 'Hew the Entwood': {
        const lands = Array.from({ length: 3 }, () => perm('Forest'));
        const land = top('Swamp'),
          artifact = top(relic),
          rest = top('Grizzly Bears');
        drive(q =>
          q.type === 'chooseCards'
            ? force(q, ...(q.from.includes(land) ? [artifact, land] : positive ? lands : []))
            : q
        );
        await play();
        for (const card of lands) zone(card, positive ? 'graveyard' : 'battlefield');
        zone(land, positive ? 'battlefield' : 'library');
        zone(artifact, positive ? 'battlefield' : 'library');
        zone(rest, 'library');
        if (positive) {
          assert.ok(land.tapped && !artifact.tapped);
          assert.ok(a.library[0] === rest);
        }
        break;
      }
      case 'Kick in the Door': {
        const host = perm(),
          blocker = perm(dummy('Defender', ['Creature'], { subtypes: [positive ? 'Wall' : 'Bear'] }), b);
        targets(host);
        await play();
        assert.equal(host.counters['+1/+1'], 1);
        assert.ok(host.kw('haste'));
        assert.ok(a.afcDungeon);
        assert.equal(host.cur.cantBeBlockedBy(g, blocker), positive);
        break;
      }
      case 'Meeting of the Five': {
        const keep = top('Forest');
        const three = top(dummy('Triad', ['Creature'], { cost: '{U}{B}{R}' })),
          two = top(dummy('Pair', ['Creature'], { cost: '{W}{B}' }));
        for (let i = 0; i < 8; i++) top('Swamp');
        await play();
        zone(keep, 'library');
        zone(three, 'exile');
        zone(two, 'exile');
        assert.equal(a.exile.length, 10);
        assert.equal(total(a), mana - 8 + 10);
        assert.equal(await g.castSpell(a, two, { from: 'exile' }), false);
        if (positive) {
          await play(three);
          zone(three, 'battlefield');
        } else {
          g.turnNo++;
          assert.equal(await g.castSpell(a, three, { from: 'exile' }), false);
        }
        break;
      }
      case 'Pure Intentions': {
        const src = put(name);
        if (op.kind !== 'spell-rules-v75') await play(src);
        const victim = put('Forest'),
          other = op.kind === 'spell-rules-v75' ? src : put('Island');
        const caster = positive ? b : a;
        g.turnPlayer = caster;
        drive(q => (q.type === 'chooseTargets' ? force(q, a) : q), caster);
        await play(put('Mind Rot', 'hand', caster), {}, caster);
        const instant = positive && other !== src;
        zone(victim, instant ? 'hand' : 'graveyard');
        zone(other, instant ? 'hand' : 'graveyard');
        await fire('endStep', { player: caster });
        zone(other, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Reap': {
        const targetsInGrave = [put('Island', 'graveyard'), put('Swamp', 'graveyard')];
        const black = dummy('Shade', ['Creature'], { cost: '{B}' });
        const one = perm(black, b);
        perm(positive ? black : 'Forest', b);
        perm(black);
        targets(b, targetsInGrave.slice(0, positive ? 2 : 1));
        await announce(put(name));
        assert.equal(decisions.find(d => d.q.candidates?.includes(targetsInGrave[0])).q.max, positive ? 2 : 1);
        await g.move(one, 'exile');
        await settle();
        zone(targetsInGrave[0], 'hand');
        zone(targetsInGrave[1], positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Supper for Spiders': {
        const other = enemy(),
          mine = perm(),
          older = put('Grizzly Bears', 'graveyard', b);
        await kill(other);
        await kill(mine);
        if (!positive) g.turnNo++;
        await play();
        zone(older, 'graveyard');
        zone(mine, 'graveyard');
        zone(other, positive ? 'battlefield' : 'graveyard');
        if (positive) {
          assert.ok(
            other.ctrl === a &&
              other.is('Artifact') &&
              other.hasSub('Food') &&
              !other.is('Creature') &&
              !other.hasSub('Bear')
          );
          await activate(other);
          zone(other, 'graveyard');
          assert.equal(a.life, life + 3);
          assert.ok(b.graveyard.includes(other));
        }
        break;
      }
      case 'Talent of the Telepath': {
        let casts = 0;
        const def = dummy('Stolen lesson', ['Instant'], {
          cost: '{6}',
          resolve: async ctx => {
            assert.ok(ctx.you === a);
            casts++;
          },
        });
        if (positive) {
          put(def, 'graveyard');
          put(def, 'graveyard');
        }
        const first = top(def, b),
          second = top(def, b);
        for (let i = 0; i < 5; i++) top('Forest', b);
        drive(q => (q.type === 'chooseTargets' ? force(q, b) : q.type === 'chooseCards' ? force(q, q.from[0]) : q));
        await play();
        assert.equal(casts, positive ? 2 : 1);
        assert.equal(mana - total(a), 4);
        assert.equal(b.graveyard.length, 7);
        zone(first, 'graveyard');
        zone(second, 'graveyard');
        break;
      }
      case "Vincent's Limit Break": {
        const host = perm();
        drive(q =>
          q.type === 'chooseOption'
            ? force(q, q.options[positive].key)
            : q.type === 'chooseTargets'
              ? force(q, host)
              : q
        );
        await play();
        assert.equal(host.power, [3, 5, 7][positive]);
        assert.equal(host.toughness, 2);
        assert.equal(mana - total(a), [2, 3, 5][positive]);
        await kill(host);
        zone(host, 'battlefield');
        assert.ok(host.tapped && host.ctrl === a);
        assert.equal(host.power, 2);
        break;
      }
      case 'Wheel of Potential': {
        await M.OracleV8Energy.gain(g, a, 4);
        const card = put('Island'),
          other = put('Forest', 'hand', b),
          paid = positive ? 7 : 6;
        drive(q => (q.type === 'chooseX' ? force(q, paid) : q.type === 'chooseOption' ? force(q, 'yes') : q));
        drive(q => (q.type === 'chooseOption' ? force(q, 'no') : q), b);
        await play();
        zone(card, 'exile');
        zone(other, 'hand');
        assert.equal(a.hand.length, paid);
        assert.equal(b.hand.length, 1);
        assert.equal(M.OracleV8Energy.count(a), 7 - paid);
        assert.equal(g.playableLands(a).includes(card), positive);
        break;
      }
      default:
        assert.fail('Missing spell case ' + name);
    }
  }
  return cases.length;
}
