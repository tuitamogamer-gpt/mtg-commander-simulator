import assert from 'node:assert/strict';
import { scenario, stickerSetup, total } from './oracle-scenario.mjs';

export async function operationProofV87(M, entry, op, role, h) {
  if (op.kind !== 'permanent-rule-v87') return null;
  if (op.lights) return attraction(M, entry, op, role, h);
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
      choices,
      settle,
      fire,
      offer,
      top,
      activate,
      attack,
      kill,
      yes,
    } = scenario(M, entry, role, h);
    const life = b.life;
    const creature = (p = b) => perm('Grizzly Bears', p);
    const tokens = (type, p = a) => g.creatures(p).filter(c => c.isToken && c.hasSub(type));

    const available = (source, p = a) => g.activatableList(p).some(r => r.card === source);
    const counter = (c, k = '+1/+1') => c.counters[k] || 0;
    switch (name) {
      case 'Brutal Suppression': {
        const rebel = perm('Ramosian Sergeant');
        await play();
        assert.ok(!available(rebel));
        const land = perm('Forest');
        assert.ok(available(rebel));
        if (positive) {
          await activate(rebel);
          zone(land, 'graveyard');
          assert.ok(rebel.tapped);
        } else {
          await kill(land);
          assert.ok(!available(rebel));
        }
        break;
      }
      case 'Drought': {
        const s = await play(),
          spell = put('Dark Ritual');
        assert.ok(!offer(spell));
        const swamp = perm('Swamp');
        assert.ok(offer(spell));
        await play(spell);
        zone(swamp, 'graveyard');
        yes(positive);
        const before = total(a);
        await fire('upkeep');
        zone(s, positive ? 'battlefield' : 'graveyard');
        assert.equal(total(a), before - (positive ? 2 : 0));
        break;
      }
      case 'Coalition Flag': {
        const host = perm(),
          other = perm();
        targets(host);
        const s = await play();
        assert.ok(host.hasSub('Flagbearer'));
        if (!positive) {
          await kill(s);
          assert.ok(!host.hasSub('Flagbearer'));
          choices({ aim: [other] }, b);
        }
        g.turnPlayer = b;
        await play(put('Giant Growth', 'hand', b), {}, b);
        assert.equal(host.power, positive ? 5 : 2);
        assert.equal(other.power, positive ? 2 : 5);
        break;
      }
      case 'Construct a Cosmic Cube': {
        const s = await play();
        g.addCounters(s, 'plan', positive ? 6 : 5, false, a);
        await g.draw(a, 1, s);
        await settle();
        assert.equal(tokens('Villain').length, 0);
        targets(b);
        await g.draw(a, 1, s);
        await settle();
        zone(s, positive ? 'graveyard' : 'battlefield');
        if (!positive) assert.equal(counter(s, 'plan'), 6);
        assert.equal(!!g.c1516TurnControls?.some(r => r.subject === b.idx && r.controller === a.idx), positive);
        await g.draw(a, 1, s);
        await settle();
        assert.equal(tokens('Villain').length, 1);
        assert.ok(tokens('Villain')[0].kw('menace'));
        break;
      }
      case 'The Dominion Bracelet': {
        const host = perm(),
          s = await play();
        targets(host);
        await activate(s, r => r.equip);
        assert.equal(host.power, 3);
        assert.ok(available(host));
        if (positive) {
          const before = total(a);
          targets(b);
          await activate(host);
          assert.equal(total(a), before - 12);
          zone(s, 'exile');
        } else await kill(s);
        assert.equal(!!g.c1516TurnControls?.some(r => r.subject === b.idx && r.controller === a.idx), positive);
        assert.equal(host.power, 2);
        assert.ok(!available(host));
        break;
      }
      case 'Exchange of Words': {
        const host = perm(),
          angel = perm('Serra Angel', b);
        targets([host, angel]);
        const s = await play();
        assert.ok(host.kw('flying') && host.kw('vigilance') && !angel.kw('flying'));
        assert.equal(host.power, 2);
        assert.equal(angel.power, 4);
        if (positive) {
          await g.move(angel, 'exile');
          await g.putPermanentOntoBattlefield(angel, b);
          await settle();
          assert.ok(angel.kw('flying') && host.kw('flying'));
        }
        await kill(s);
        assert.ok(angel.kw('flying') && !host.kw('flying'));
        break;
      }
      case 'Equinox': {
        const land = perm('Plains'),
          other = perm('Island', b);
        targets(land);
        const s = await play();
        assert.equal(s.attachedTo, land.iid);
        choices({ aim: [positive ? land : other] }, b);
        const spell = put('Stone Rain', 'hand', b);
        g.turnPlayer = b;
        const so = await announce(spell, {}, b);
        targets(so);
        await activate(land);
        zone(land, 'battlefield');
        zone(other, positive ? 'battlefield' : 'graveyard');
        assert.ok(land.tapped);
        zone(spell, 'graveyard');
        break;
      }
      case 'Spellweaver Volute': {
        const card = put('Dark Ritual', 'graveyard', b),
          next = put('Opt', 'graveyard');
        targets(card);
        const s = await play();
        assert.equal(s.attachedTo, card.iid);
        const before = a.pool.B;
        drive(q => {
          if (q.type === 'chooseCards' && q.from.some(c => c.meta.bomCastCopy))
            return force(q, ...(positive ? [q.from.find(c => c.meta.bomCastCopy)] : []));
          if (q.type === 'chooseOption' && q.options.some(o => o.key === 'yes'))
            return force(q, positive ? 'yes' : 'no');
          return q;
        });
        await play(put('Divination'));
        assert.equal(a.pool.B, before + (positive ? 3 : 0));
        zone(card, positive ? 'exile' : 'graveyard');
        assert.equal(s.attachedTo, (positive ? next : card).iid);
        break;
      }
      case 'Swirl the Mists': {
        const k = perm('White Knight'),
          color = positive ? 'red' : 'blue';
        choices({ options: [color] });
        const s = await play();
        assert.equal(s.meta.swirlColorV87, color);
        assert.ok(k.def.oracle.toLowerCase().includes('protection from ' + color));
        await kill(s);
        assert.ok(k.def.oracle.toLowerCase().includes('protection from black'));
        break;
      }
      case '_____ _____ Rocketship': {
        const key = stickerSetup(M, g, a),
          pilot = perm();
        choices({ options: positive ? [key('Ancestral'), '0', key('Minotaur'), '0'] : ['none'] });
        const s = await play();
        assert.equal(s.meta.stickersV87?.length || 0, positive ? 2 : 0);
        await activate(s, r => r.crew);
        assert.ok(pilot.tapped && s.is('Creature'));
        s.sick = false;
        choices({ options: ['M'] });
        const power = s.power;
        await attack(s);
        assert.equal(s.power, power + positive);
        break;
      }
      case '_____ Balls of Fire':
      case 'Make a _____ Splash': {
        const key = stickerSetup(M, g, a),
          foe = creature(),
          burn = name.includes('Fire');
        choices({ aim: [burn ? b : foe], options: [positive ? key(burn ? 'Hot Dog' : 'Minotaur') : 'none'] });
        const s = await play();
        assert.equal(s.meta.stickersV87?.length || 0, +positive);
        assert.equal(b.life, life - (burn && positive ? 2 : 0));
        assert.equal(!!foe.tapped, !burn && positive);
        assert.ok(Number.isFinite(a.counters.ticket ?? 0));
        break;
      }
      case 'Fight the _____ Fight': {
        const key = stickerSetup(M, g, a),
          host = perm(),
          foe = creature();
        choices({ aim: [host, foe], options: [positive ? key('Ancestral') : 'none'] });
        const s = await play();
        assert.equal(s.attachedTo, host.iid);
        assert.equal(host.toughness, positive ? 4 : 2);
        zone(foe, positive ? 'graveyard' : 'battlefield');
        zone(host, 'battlefield');
        break;
      }
      case 'Last Voyage of the _____': {
        const key = stickerSetup(M, g, a),
          host = put('Grizzly Bears', 'graveyard');
        choices({ cards: [host], options: [positive ? key('Hot Dog') : 'none'] });
        const s = await play();
        assert.equal(s.attachedTo, host.iid);
        zone(host, 'battlefield');
        assert.equal(host.power, positive ? 4 : 2);
        await kill(s);
        zone(host, 'graveyard');
        break;
      }
      case 'Pin Collection': {
        const key = stickerSetup(M, g, a),
          host = perm();
        choices({ x: 3, options: [positive ? key('Flying') : 'none'] });
        const s = await play();
        targets(host);
        await activate(s, r => r.equip);
        assert.equal(s.attachedTo, host.iid);
        assert.equal(host.power, 3);
        assert.equal(host.kw('flying'), positive);
        assert.equal(a.counters.ticket || 0, 0);
        await kill(s);
        assert.ok(!host.kw('flying'));
        break;
      }
      case 'Done for the Day': {
        const key = stickerSetup(M, g, a);
        const host = perm(
          dummy('Cast member', ['Creature'], { subtypes: positive ? ['Employee', 'Robot', 'Performer'] : ['Robot'] })
        );
        await play();
        choices({ cards: [host], options: positive ? ['ticket', key('Ancestral')] : ['treasure'] });
        await fire('endStep');
        assert.equal(a.counters.ticket || 0, +positive);
        assert.equal(g.bf().filter(c => c.isToken && c.hasSub('Treasure')).length, +!positive);
        assert.equal(host.name.includes('Ancestral'), positive);
        break;
      }
      case 'Motion Sickness': {
        g.initializeAuxiliaryV87(a, { attractions: ['Information Booth'] });
        const host = creature(),
          next = perm();
        g.tap(next);
        targets(host);
        const s = await play();
        assert.ok(host.tapped && host.cur.cantUntap);
        const [ride] = await g.openAttractionV87(a);
        await settle();
        choices({ aim: [next], may: positive });
        await g.visitAttractionV87(ride);
        await settle();
        assert.equal(s.attachedTo, (positive ? next : host).iid);
        assert.equal(!!next.cur.cantUntap, positive);
        assert.equal(!!host.cur.cantUntap, !positive);
        break;
      }
      case 'Cathedral of Serra':
      case "Seafarer's Quay":
      case 'Unholy Citadel':
      case 'Mountain Stronghold':
      case "Adventurers' Guildhouse": {
        const color = [
          'Cathedral of Serra',
          "Seafarer's Quay",
          'Unholy Citadel',
          'Mountain Stronghold',
          "Adventurers' Guildhouse",
        ].indexOf(name);
        const legend = perm(
          dummy('Legend', ['Creature'], { super: ['Legendary'], cost: '{' + 'WUBRG'[color] + '}' }),
          positive ? a : b
        );
        const ordinary = perm(dummy('Soldier', ['Creature'], { cost: '{' + 'WUBRG'[color] + '}' })),
          kw = 'bands with other legendary creatures';
        const land = await play();
        assert.equal(legend.kw(kw), positive);
        assert.ok(!ordinary.kw(kw));
        await kill(land);
        assert.ok(!legend.kw(kw));
        break;
      }
      case 'Fortified Area': {
        const wall = perm(dummy('Rampart', ['Creature'], { subtypes: ['Wall'] }), positive ? a : b),
          other = perm();
        const s = await play();
        assert.equal(wall.power, 2 + positive);
        assert.equal(wall.kw('banding'), positive);
        assert.ok(!other.kw('banding'));
        await kill(s);
        assert.equal(wall.power, 2);
        break;
      }
      case 'Baton of Morale':
      case 'Helm of Chatzuk':
      case 'Cooperation': {
        const one = perm(),
          two = creature();
        targets(positive ? one : two);
        const s = await play();
        if (name !== 'Cooperation') await activate(s);
        assert.equal(one.kw('banding'), positive);
        assert.equal(two.kw('banding'), !positive);
        assert.equal(!!s.tapped, name === 'Helm of Chatzuk');
        await kill(s);
        assert.equal((positive ? one : two).kw('banding'), name !== 'Cooperation');
        break;
      }
      case 'Cryptic Spires':
      case 'Paliano, the High City': {
        const card = top(name),
          spires = name === 'Cryptic Spires';
        const colors = positive ? (spires ? ['U', 'R'] : ['U', 'B', 'G']) : spires ? ['B', 'W'] : [];
        g.initializeAuxiliaryV87(a, spires ? { colors: { [name]: colors } } : { draft: { palianoColors: colors } });
        await g.move(card, 'hand');
        await play(card);
        assert.equal(!!card.tapped, spires);
        g.untap(card);
        const row = g.manaSources(a).find(x => x.card === card),
          produces = row?.produce || [];
        assert.deepEqual(Array.from(produces, r => Object.keys(r)[0]).sort(), colors.slice().sort());
        if (colors.length) {
          const before = a.pool[colors[0]];
          assert.ok(await g.activateManaSource(a, row, produces[0], null, []));
          await settle();
          assert.equal(a.pool[colors[0]], before + 1);
        }
        break;
      }
      case 'Doubling Season':
      case 'Loading Zone': {
        const host = creature(positive ? a : b),
          land = perm('Island');
        await play();
        await g.putCountersV91(host, '+1/+1', 2, { by: a, effect: true });
        await g.putCountersV91(land, 'charge', 1, { by: a, effect: true });
        await g.makeTokens('treasure', a);
        await settle();
        const all = name === 'Doubling Season';
        assert.equal(counter(host), positive ? 4 : 2);
        assert.equal(counter(land, 'charge'), all ? 2 : 1);
        assert.equal(g.bf().filter(c => c.isToken && c.hasSub('Treasure')).length, all ? 2 : 1);
        break;
      }
      case 'Solid Ground': {
        const land = perm('Forest'),
          host = creature(positive ? a : b);
        targets(land);
        await play();
        assert.ok(land.kw('haste') && land.is('Creature') && land.is('Land'));
        assert.equal(counter(land), 4);
        await g.putCountersV91(host, '+1/+1', 2, { by: a, effect: true });
        await settle();
        assert.equal(counter(host), positive ? 3 : 2);
        await kill(land);
        zone(land, 'battlefield');
        assert.ok(land.tapped && !land.is('Creature'));
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}

// Use the printed lights with the normal roll, visit and junkyard rules.
async function attraction(M, entry, op, role, h) {
  for (const visit of [true, false]) {
    const { name, g, a, b, put, perm, top, choices, settle, fire, zone, kill, decisions, allowed } = scenario(
      M,
      entry,
      role,
      h
    );
    const key = stickerSetup(M, g, a, [name]);
    const [s] = await g.openAttractionV87(a);
    await settle();
    zone(s, 'battlefield');
    assert.equal(s.name, name);
    const mine = perm(),
      enemy = perm('Grizzly Bears', b),
      large = perm('Serra Angel'),
      rival = perm('Serra Angel', b);
    const dead = put('Savannah Lions', 'graveyard'),
      card = top('Goblin Piker');
    const hand = a.hand.length,
      deck = a.library.length;
    const tokens = k => g.bf().filter(x => x.ctrl === a && x.isToken && x.hasSub(k));
    const target =
      name === 'Haunted House'
        ? dead
        : ['Spinny Ride', 'Drop Tower', 'Ferris Wheel', 'Bumper Cars'].includes(name)
          ? enemy
          : mine;
    choices({
      aim: [target],
      cards: name === 'Costume Shop' ? [mine] : [],
      mode: 0,
      may: true,
      options: name === 'Costume Shop' ? [key('Minotaur')] : name === 'Tunnel of Love' ? [String(b.idx)] : [],
    });
    g.rnd = () => (visit ? 0.99 : 0);
    const roll = await g.rollAttractionsV87(a);
    await settle();
    assert.equal(roll, visit ? 6 : 1);
    assert.equal(op.lights.includes(roll), visit);
    assert.equal(a.turnState.attractionsVisitedV87 || 0, +visit);
    switch (name) {
      case 'Information Booth':
        assert.equal(a.hand.includes(card), visit);
        break;
      case 'Concession Stand':
        assert.equal(tokens('Food').length, +visit);
        break;
      case 'Clown Extruder':
        assert.equal(tokens('Clown').length, +visit);
        if (visit) assert.ok(tokens('Clown')[0].hasSub('Robot') && tokens('Clown')[0].is('Artifact'));
        break;
      case 'Costume Shop':
        assert.equal(mine.name.includes('Minotaur'), visit);
        if (visit) {
          await kill(mine);
          assert.equal(mine.meta.stickersV87.length, 1);
          await g.move(mine, 'hand');
          assert.equal(mine.name, 'Grizzly Bears');
        }
        break;
      case 'Hall of Mirrors':
        assert.equal(large.name, visit ? mine.name : 'Serra Angel');
        assert.equal(large.power, visit ? 2 : 4);
        assert.equal(rival.name, 'Serra Angel');
        break;
      case 'Pick-a-Beeble':
        assert.equal(tokens('Treasure').length, visit ? 3 : 0);
        if (visit) assert.ok(a.junkyardV87.includes(s));
        break;
      case 'Storybook Ride':
        zone(card, visit ? 'exile' : 'library');
        if (visit) {
          await g.visitAttractionV87(s);
          await settle();
          assert.equal(a.exile.length, 3);
          await allowed(card);
          await fire('endStep');
          zone(card, 'battlefield');
          assert.equal(a.library.length, deck - 1);
          assert.equal(a.exile.length, 0);
        }
        break;
      case 'Drop Tower':
        assert.equal(enemy.kw('flying'), visit);
        assert.ok(!mine.kw('flying'));
        g.rnd = () => 0;
        await g.rollDice(b, 6, 1);
        await settle();
        assert.ok(!enemy.kw('flying'));
        break;
      case 'Swinging Ship':
        await fire('beginCombat');
        await fire('endCombat');
        assert.equal(!!g._additionalPhases?.some(r => r.swingingShipV87), visit);
        break;
      case 'Kiddie Coaster':
      case 'Roller Coaster': {
        const bonus = visit ? (name === 'Kiddie Coaster' ? 1 : 2) : 0;
        assert.deepEqual([mine.power, large.power, enemy.power], [2 + bonus, 4 + bonus, 2]);
        break;
      }
      case 'Foam Weapons Kiosk':
        assert.equal(mine.counters['+1/+1'] || 0, +visit);
        assert.equal(mine.kw('vigilance'), visit);
        break;
      case 'Ferris Wheel':
        assert.equal(!!enemy.phasedOut, visit);
        g.rnd = () => 0;
        await g.rollAttractionsV87(a);
        await settle();
        assert.ok(!enemy.phasedOut);
        if (visit) {
          choices({ aim: [mine] });
          await g.visitAttractionV87(s);
          await settle();
          assert.ok(mine.phasedOut && !enemy.phasedOut);
        }
        break;
      case 'Fortune Teller': {
        const asks = decisions.filter(d => d.q.type === 'scry');
        assert.equal(asks.length, +visit);
        if (visit) assert.ok(asks[0].result.top.includes(card) || asks[0].result.bottom.includes(card));
        assert.equal(a.library.length, deck);
        break;
      }
      case 'Balloon Stand':
        assert.equal(tokens('Balloon').length, +visit);
        if (visit) {
          assert.ok(tokens('Balloon')[0].kw('flying'));
          choices({ aim: [mine], mode: 1 });
          await g.visitAttractionV87(s);
          await settle();
          assert.equal(tokens('Balloon').length, 0);
          assert.ok(mine.kw('flying'));
        }
        break;
      case 'Bounce Chamber':
        zone(enemy, visit ? 'hand' : 'battlefield');
        zone(rival, 'battlefield');
        break;
      case 'Spinny Ride':
        assert.equal(!!enemy.tapped, visit);
        assert.ok(!mine.tapped);
        break;
      case 'Tunnel of Love':
        assert.equal(a.exile.length, +visit);
        assert.equal(b.exile.length, +visit);
        await fire('endStep');
        for (const x of [enemy, rival, mine, large]) zone(x, 'battlefield');
        break;
      case 'Trash Bin':
        assert.equal(a.library.length, deck - 2 * visit);
        assert.equal(a.hand.length, hand + visit);
        assert.equal(a.graveyard.length, 1 + visit);
        break;
      case 'Bumper Cars':
        assert.equal(!!enemy.cur.mustBeBlocked, visit);
        assert.ok(!mine.cur.mustBeBlocked);
        break;
      case 'Merry-Go-Round':
        assert.equal(mine.kw('horsemanship'), visit);
        assert.ok(!large.kw('horsemanship') && !enemy.kw('horsemanship'));
        break;
      case 'Haunted House':
        zone(dead, visit ? 'battlefield' : 'graveyard');
        if (visit) {
          assert.ok(dead.kw('haste'));
          await fire('endStep');
          zone(dead, 'exile');
        }
        break;
      default:
        return null;
    }
    if (s.zone === 'battlefield') await kill(s);
    zone(s, 'command');
    assert.ok(a.junkyardV87.includes(s) && !a.attractionDeckV87.includes(s));
  }
  return 2;
}
