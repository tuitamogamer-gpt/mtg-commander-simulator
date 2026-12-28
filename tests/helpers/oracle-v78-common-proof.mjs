import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV78(M, entry, op, role, h) {
  if (op.kind !== 'whole-permanent-v78') return null;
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
      attack,
      allowed,
      offer,
      top,
      yes,
      decisions,
    } = scenario(M, entry, role, h);
    const life = b.life,
      myLife = a.life;
    const enemy = () => perm('Grizzly Bears', b);
    const white = () => perm(dummy('Sentry', ['Creature'], { cost: '{W}' }));
    const chapter = async src => {
      g.addCounters(src, 'lore', 1);
      await settle();
    };
    switch (name) {
      case 'Bludgeon Brawl': {
        const relic = perm(dummy('Chalice', ['Artifact'], { cost: '{3}' }));
        const host = perm(),
          machine = perm(dummy('Robot', ['Artifact', 'Creature']));
        const src = await play();
        assert.ok(relic.hasSub('Equipment') && !machine.hasSub('Equipment'));
        const mana = total(a);
        if (positive) {
          targets(host);
          await activate(relic, r => r.equip);
          assert.equal(mana - total(a), 3);
          assert.equal(host.power, 5);
        }
        await kill(src);
        assert.ok(!relic.hasSub('Equipment'));
        assert.equal(host.power, 2);
        break;
      }
      case "Bolas's Citadel": {
        const src = await play(),
          mana = total(a);
        const card = top('Grizzly Bears'),
          land = top('Plains');
        assert.ok(!offer(card) && g.playableLands(a).includes(land));
        await play(land);
        const row = offer(card);
        assert.ok(row && row.alt.lifeCost === 2);
        if (positive) {
          await allowed(card);
          zone(card, 'battlefield');
          assert.equal(a.life, myLife - 2);
        } else {
          await kill(src);
          assert.equal(await g.castSpell(a, card, { from: row.from, alt: row.alt }), false);
          zone(card, 'library');
          assert.equal(a.life, myLife);
        }
        assert.equal(total(a), mana);
        break;
      }
      case 'Chorale of the Void': {
        const host = perm(),
          card = put('Grizzly Bears', 'graveyard', b);
        targets(host, card);
        const aura = await play();
        g.combat = { attackers: [host], defenders: new Map([[host, b]]) };
        g.phase = 'combat';
        await attack(host);
        zone(card, 'battlefield');
        assert.ok(card.ctrl === a && card.tapped && card.attacking === b);
        if (positive) await kill(card);
        await fire('endStep');
        zone(aura, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Confusion in the Ranks': {
        const other = enemy(),
          own = perm();
        await play();
        const player = positive ? a : b,
          selected = positive ? other : own;
        drive(q => (q.type === 'chooseTargets' ? force(q, selected) : q), player);
        const incoming = put(dummy('Visitor', ['Creature'], { kws: ['flying'] }), 'hand', player);
        g.turnPlayer = player;
        await play(incoming, {}, player);
        assert.ok(selected.ctrl === player && incoming.ctrl === (positive ? b : a));
        assert.ok(decisions.some(d => d.player === player && d.q.type === 'chooseTargets'));
        break;
      }
      case 'Deification': {
        const pw = await play(put('Garruk Wildspeaker')),
          source = enemy();
        drive(q => (q.type === 'chooseOption' ? force(q, 'Garruk') : q));
        await play();
        if (positive) perm();
        assert.ok(pw.kw('hexproof'));
        await g.damageBatch([{ src: source, target: pw, n: 9 }]);
        await g.checkSBA();
        await settle();
        zone(pw, positive ? 'battlefield' : 'graveyard');
        if (positive) assert.equal(pw.counters.loyalty, 1);
        break;
      }
      case 'Grip of Chaos': {
        const first = perm(),
          other = enemy(),
          src = await play();
        targets(first);
        const so = await announce(put('Unsummon'));
        await g.flushTriggers();
        assert.ok(g.stack.some(s => s.srcCard === src));
        const old = g.rnd;
        g.rnd = () => (positive ? 0.99 : 0);
        try {
          await g.resolveTop();
        } finally {
          g.rnd = old;
        }
        assert.ok(so.targets.flat().includes(positive ? other : first));
        await settle();
        zone(first, positive ? 'battlefield' : 'hand');
        zone(other, positive ? 'hand' : 'battlefield');
        break;
      }
      case 'Heart of Bogardan': {
        const src = await play(),
          victim = enemy(),
          mana = total(a);
        if (positive) {
          yes(true);
          await fire('upkeep');
          assert.equal(src.counters.age, 1);
          assert.equal(mana - total(a), 2);
        }
        drive(q => (q.type === 'chooseOption' ? force(q, 'no') : q.type === 'chooseTargets' ? force(q, b) : q));
        await fire('upkeep');
        zone(src, 'graveyard');
        assert.equal(b.life, life - (positive ? 2 : 0));
        zone(victim, positive ? 'graveyard' : 'battlefield');
        break;
      }
      case 'Heroism': {
        const src = await play(),
          donor = white(),
          red = perm(dummy('Raider', ['Creature'], { cost: '{R}' }), b),
          mana = total(b);
        red.attacking = a;
        yes(positive, b);
        await activate(src);
        zone(donor, 'graveyard');
        assert.equal(mana - total(b), positive ? 3 : 0);
        await g.damageBatch([{ src: red, target: a, n: 2 }], { combat: true });
        assert.equal(a.life, myLife - (positive ? 2 : 0));
        await g.damageBatch([{ src: red, target: a, n: 1 }]);
        assert.equal(a.life, myLife - (positive ? 3 : 1));
        break;
      }
      case 'Infinite Authority': {
        const host = perm(),
          blocker = perm(dummy('Guard', ['Creature'], { toughness: positive ? '3' : '4' }), b);
        targets(host);
        await play();
        await fire('blocks', { attacker: host, blocker });
        zone(blocker, 'battlefield');
        await fire('endCombat');
        zone(blocker, positive ? 'graveyard' : 'battlefield');
        assert.ok(!host.counters['+1/+1']);
        await fire('endStep');
        assert.equal(host.counters['+1/+1'] || 0, positive ? 1 : 0);
        break;
      }
      case 'Leyline of Combustion': {
        await play();
        const target = perm(),
          player = positive ? b : a;
        drive(q => (q.type === 'chooseTargets' ? force(q, target) : q), player);
        await play(put('Unsummon', 'hand', player), {}, player);
        zone(target, 'hand');
        assert.equal(b.life, life - (positive ? 2 : 0));
        assert.equal(a.life, myLife);
        break;
      }
      case 'Necrotic Plague': {
        const own = perm(),
          other = enemy(),
          host = positive ? other : own,
          second = positive ? own : other;
        targets(host);
        const aura = await play();
        assert.equal(aura.attachedTo, host.iid);
        drive(q => (q.type === 'chooseTargets' ? force(q, second) : q), host.ctrl);
        await fire('upkeep', { player: host.ctrl });
        zone(host, 'graveyard');
        zone(aura, 'battlefield');
        assert.equal(aura.attachedTo, second.iid);
        assert.ok(decisions.some(d => d.player === host.owner && d.q.candidates?.includes(second)));
        break;
      }
      case 'Raiding Party': {
        const orc = perm(dummy('Raider', ['Creature'], { subtypes: ['Orc'] })),
          guard = white();
        const saved = [perm('Plains'), perm('Plains', b)],
          lost = perm('Plains', b),
          forest = perm('Forest');
        const src = await play();
        drive(q =>
          q.type !== 'chooseCards'
            ? q
            : q.from.includes(orc)
              ? force(q, orc)
              : q.from.includes(guard)
                ? force(q, ...(positive ? [guard] : []))
                : force(q, ...saved)
        );
        await activate(src);
        zone(orc, 'graveyard');
        zone(lost, 'graveyard');
        zone(forest, 'battlefield');
        assert.equal(guard.tapped, positive);
        for (const c of saved) zone(c, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Rewrite History': {
        const src = await play(),
          first = put('Opt', 'graveyard'),
          other = put('Mind Rot', 'graveyard');
        const before = a.library.length;
        targets(positive ? [first, other] : []);
        for (let i = 1; i <= 4; i++) {
          const cards = [perm(), perm()],
            oracleBatch = {};
          for (const card of cards) {
            g.tap(card, { deferEvent: true });
            await g.emit('becameTapped', { card, player: a, oracleBatch });
          }
          await settle();
          if (i < 4) assert.equal(src.counters.plan, i);
          assert.equal(a.library.length, before - i);
        }
        zone(src, 'graveyard');
        zone(first, positive ? 'hand' : 'graveyard');
        zone(other, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Secret Invasion': {
        const host = perm(),
          model = perm(dummy('Messenger', ['Creature'], { power: '5', kws: ['flying'] }), b);
        targets(host, positive ? model : []);
        const aura = await play();
        zone(model, positive ? 'exile' : 'battlefield');
        assert.equal(host.kw('flying'), positive);
        assert.equal(host.cur.wardCost?.mana, '{2}');
        assert.equal(host.power, positive ? 5 : 2);
        await kill(aura);
        zone(model, 'battlefield');
        assert.equal(host.power, 2);
        assert.ok(!host.kw('flying') && !host.cur.wardCost);
        break;
      }
      case 'Sorcerer Class': {
        const donor = perm(),
          draws = a.library.length;
        const src = await play();
        assert.equal(a.library.length, draws - 2);
        assert.equal(a.hand.length, 0);
        assert.equal(a.graveyard.length, 2);
        assert.ok(!g.manaSources(a).some(s => s.card === donor));
        await activate(src);
        assert.equal(M.OracleV20.classLevel(src), 2);
        assert.ok(g.manaSources(a).some(s => s.card === donor));
        if (positive) {
          await activate(src);
          assert.equal(M.OracleV20.classLevel(src), 3);
        }
        for (let i = 0; i < 2; i++) await play(put('Opt'));
        assert.equal(b.life, life - (positive ? 3 : 0));
        break;
      }
      case 'Spy Kit': {
        const host = perm(),
          src = await play();
        targets(host);
        await activate(src, r => r.equip);
        assert.equal(host.power, 3);
        assert.equal(host.toughness, 3);
        assert.ok(host.rulesNames.includes('Grizzly Bears') && host.rulesNames.includes('Llanowar Elves'));
        assert.ok(!host.rulesNames.includes('Isamaru, Hound of Konda'));
        if (positive) await kill(src);
        else await g.move(src, 'hand');
        assert.equal(host.power, 2);
        assert.ok(!host.rulesNames?.includes('Llanowar Elves'));
        break;
      }
      case 'Timesifter': {
        await play();
        const first = top(positive ? 'Grizzly Bears' : 'Forest'),
          second = top(positive ? 'Swamp' : 'Grizzly Bears', b);
        if (positive) {
          top('Island');
          top('Plains', b);
        }
        await fire('upkeep');
        zone(first, 'exile');
        zone(second, 'exile');
        assert.equal(a.exile.length, positive ? 2 : 1);
        assert.equal(b.exile.length, positive ? 2 : 1);
        assert.equal(g.extraTurns.length, 1);
        assert.ok(g.extraTurns[0] === (positive ? a : b));
        break;
      }
      case 'Traveling Plague': {
        const host = enemy(),
          next = perm();
        targets(host);
        const aura = await play();
        await fire('upkeep');
        assert.equal(host.power, 1);
        assert.equal(host.toughness, 1);
        assert.equal(aura.counters.plague, 1);
        if (positive) await fire('upkeep', { player: b });
        else await g.move(host, 'hand');
        await g.checkSBA();
        await settle();
        zone(host, positive ? 'graveyard' : 'hand');
        zone(aura, 'battlefield');
        assert.ok(aura.ctrl === b && aura.attachedTo === next.iid);
        assert.equal(aura.counters.plague || 0, 0);
        break;
      }
      case "Urza's Saga": {
        const chosen = top('Sol Ring'),
          other = top(dummy('Lens', ['Artifact'], { cost: '{2}' }));
        const src = await play();
        assert.equal(src.counters.lore, 1);
        assert.ok(g.manaSources(a).some(s => s.card === src));
        await chapter(src);
        assert.equal(src.counters.lore, 2);
        await activate(src, r => !r.manaAbility);
        const token = g.bf().find(c => c.isToken && c.hasSub('Construct'));
        assert.ok(token && token.power === 1 && token.toughness === 1);
        drive(q =>
          q.type === 'chooseCards' && q.from.includes(chosen) ? force(q, ...(positive ? [chosen] : [])) : q
        );
        await chapter(src);
        zone(chosen, positive ? 'battlefield' : 'library');
        zone(other, 'library');
        zone(src, 'graveyard');
        assert.equal(token.power, positive ? 2 : 1);
        break;
      }
      case 'World War Hulk': {
        const src = await play(),
          first = put('Grizzly Bears'),
          extra = put('Grizzly Bears'),
          mana = total(a);
        assert.ok(offer(first, a, r => r.alt?.free));
        if (positive) await allowed(first, a, r => r.alt?.free);
        else await play(first);
        assert.equal(mana - total(a), positive ? 0 : 2);
        assert.ok(!offer(extra, a, r => r.alt?.free));
        targets(first, first);
        await chapter(src);
        assert.equal(first.counters['+1/+1'], 3);
        assert.equal(first.power, 5);
        await chapter(src);
        zone(src, 'graveyard');
        assert.equal(first.power, 10);
        assert.equal(first.toughness, 10);
        assert.ok(first.kw('trample'));
        break;
      }
      default:
        assert.fail('Missing permanent case ' + name);
    }
  }
  return 2;
}
