import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV77(M, entry, op, role, h) {
  const name = entry.raw.name;
  if (
    !op.kind.endsWith('-v77') &&
    !op.effects?.some(e => e.action === 'common-effects-v77') &&
    !(name === 'Vizier of the Anointed' && op.testV77 === 'embalm-eternalize') &&
    !(name === 'Whip Vine' && op.kind === 'generic-ability')
  )
    return null;
  if (op.effects?.some(e => e.mode === 'merchant-search')) return null;
  for (const positive of [true, false]) {
    const {
      g,
      a,
      b,
      perm,
      play,
      put,
      dummy,
      kill,
      targets,
      drive,
      force,
      zone,
      settle,
      fire,
      top,
      allowed,
      yes,
      announce,
      offer,
      activate,
      hit,
      attack,
      decisions,
    } = scenario(M, entry, role, h);
    const enemy = () => perm('Grizzly Bears', b);
    const life = b.life;
    const faceDown = async () => allowed(put('Unyielding Gatekeeper'), a, r => !!r.alt?.faceDownCast);
    const delirium = () => {
      for (const type of ['Land', 'Creature', 'Artifact', 'Enchantment'])
        put(dummy('Lost ' + type, [type]), 'graveyard');
    };
    switch (name) {
      case 'Master of Cruelties': {
        const src = await play(),
          ally = perm();
        assert.ok(g.attackGroupLegal([src]));
        assert.ok(!g.attackGroupLegal([src, ally]));
        src.attacking = b;
        src.wasBlocked = !positive;
        await fire('blockersDeclared', { player: a, attackers: [src] });
        assert.equal(b.life, positive ? 1 : life);
        assert.equal(g.dmgAmount(src, 'first'), positive ? 0 : 1);
        break;
      }
      case 'Master of Predicaments': {
        const src = await play(),
          card = put('Grizzly Bears'),
          mana = total(a);
        drive(q => (q.type === 'chooseOption' ? force(q, positive ? 'greater' : 'lower') : q), b);
        drive(q => (q.type === 'chooseCards' ? force(q, card) : q));
        await hit(src);
        const guess = decisions.find(d => d.player === b && d.q.options?.some(o => o.key === 'greater'));
        assert.ok(guess && !guess.q.cards && !guess.q.card && !guess.q.prompt.includes(card.name));
        zone(card, positive ? 'battlefield' : 'hand');
        assert.equal(total(a), mana);
        break;
      }
      case 'Mizzium Meddler': {
        const victim = perm();
        drive(q => (q.type === 'chooseTargets' ? force(q, victim) : q), b);
        const spell = await announce(put('Unsummon', 'hand', b), {}, b);
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, spell)
            : q.type === 'chooseOption'
              ? force(q, positive ? '0' : 'no')
              : q
        );
        const src = await play();
        zone(victim, positive ? 'battlefield' : 'hand');
        zone(src, positive ? 'hand' : 'battlefield');
        break;
      }
      case 'Oblivious Bookworm': {
        await play();
        if (positive) await faceDown();
        const card = top('Island');
        yes(true);
        await fire('endStep');
        zone(card, positive ? 'hand' : 'graveyard');
        break;
      }
      case 'Omnivorous Flytrap': {
        delirium();
        if (positive) {
          put('Opt', 'graveyard');
          put('Mind Rot', 'graveyard');
        }
        const host = perm(),
          other = perm();
        targets(host, [host, other]);
        const src = await play();
        assert.equal(host.counters['+1/+1'], positive ? 4 : 2);
        await attack(src);
        assert.equal(host.counters['+1/+1'], positive ? 10 : 3);
        assert.equal(other.counters['+1/+1'], positive ? 2 : 1);
        break;
      }
      case 'Osseous Sticktwister': {
        delirium();
        const src = await play(),
          c = enemy(),
          hand = put('Swamp', 'hand', b);
        drive(q => (q.type === 'chooseOption' ? force(q, positive ? 'sacrifice' : 'no') : q), b);
        await fire('endStep');
        zone(c, positive ? 'graveyard' : 'battlefield');
        assert.equal(b.life, positive ? life : life - src.power);
        const after = b.life;
        drive(q => (q.type === 'chooseOption' ? force(q, 'discard') : q), b);
        await fire('endStep');
        zone(hand, 'graveyard');
        assert.equal(b.life, after);
        break;
      }
      case 'Plague Reaver': {
        const src = await play(),
          own = perm(),
          other = enemy();
        if (op.kind === 'generic-trigger') {
          await fire('endStep', { player: positive ? a : b });
          zone(src, 'battlefield');
          zone(own, positive ? 'graveyard' : 'battlefield');
          zone(other, 'battlefield');
        } else {
          const first = put('Swamp'),
            second = put('Island');
          targets(b);
          await activate(src);
          for (const c of [src, first, second]) zone(c, 'graveyard');
          await fire('upkeep');
          zone(src, 'graveyard');
          if (!positive) await g.move(src, 'hand');
          await fire('upkeep', { player: b });
          zone(src, positive ? 'battlefield' : 'hand');
          if (positive) assert.ok(src.ctrl === b);
        }
        break;
      }
      case 'Qarsi Deceiver': {
        const src = perm(name),
          card = put('Unyielding Gatekeeper');
        for (const key of Object.keys(a.pool)) a.pool[key] = 0;
        a.pool.C = 2;
        if (positive) await activate(src, r => r.manaAbility);
        assert.equal(a.pool.C, positive ? 3 : 2);
        assert.equal(src.tapped, positive);
        const ordinary = put(dummy('Automaton', ['Creature'], { cost: '{3}' }));
        assert.ok(!offer(ordinary));
        await allowed(card, a, r => !!r.alt?.faceDownCast);
        assert.ok(card.faceDown && src.tapped);
        assert.equal(total(a), 0);
        break;
      }
      case 'Sanctifier en-Vec': {
        const red = put('Shock', 'graveyard', b),
          black = put('Mind Rot', 'graveyard'),
          green = put('Grizzly Bears', 'graveyard');
        const src = await play();
        zone(red, 'exile');
        zone(black, 'exile');
        zone(green, 'graveyard');
        if (!positive) await g.move(src, 'hand');
        const host = perm(dummy('Imp', ['Creature'], { cost: '{B}' }), b),
          other = enemy();
        await kill(host);
        await kill(other);
        zone(host, positive ? 'exile' : 'graveyard');
        zone(other, 'graveyard');
        const spell = put('Shock', 'hand', b);
        await g.discard(b, [spell]);
        await settle();
        zone(spell, positive ? 'exile' : 'graveyard');
        break;
      }
      case 'Simic Guildmage': {
        const src = await play(),
          old = perm(),
          newHost = perm(),
          other = enemy();
        targets(old);
        const aura = await play(put('Rancor'));
        assert.equal(aura.attachedTo, old.iid);
        drive(q => {
          if (q.type === 'chooseTargets') return force(q, aura);
          if (q.type === 'chooseCards') {
            assert.ok(!q.from.includes(old) && !q.from.includes(other));
            return force(q, positive ? newHost : src);
          }
          return q;
        });
        await activate(src, r => r.ability?.cost?.mana === '{1}{U}');
        assert.equal(aura.attachedTo, (positive ? newHost : src).iid);
        assert.equal(old.power, 2);
        break;
      }
      case 'Tenth District Hero': {
        const src = await play(),
          host = perm();
        if (positive) {
          const first = put('Grizzly Bears', 'graveyard');
          await activate(src, r => r.ability?.cost?.mana === '{1}{W}');
          zone(first, 'exile');
          assert.ok(src.hasSub('Detective') && src.hasSub('Human') && src.kw('vigilance'));
          assert.equal(src.power, 4);
          assert.equal(src.toughness, 4);
        }
        const second = put(dummy('Record', ['Artifact'], { cost: '{4}' }), 'graveyard');
        await activate(src, r => r.ability?.cost?.mana === '{2}{W}');
        zone(second, 'exile');
        assert.equal(host.kw('indestructible'), positive);
        assert.ok(!src.kw('indestructible'));
        if (positive) {
          assert.equal(src.cur.name, 'Mileva, the Stalwart');
          assert.ok(src.cur.super.includes('Legendary'));
          assert.equal(src.power, 5);
          assert.equal(src.toughness, 5);
          await kill(src);
          assert.ok(!host.kw('indestructible'));
        }
        break;
      }
      case "Tishana's Tidebinder": {
        const source = perm(
          dummy('Scout', ['Creature'], {
            kws: ['flying'],
            abilities: [
              { cost: { mana: '{1}' }, label: 'Gain life', run: ctx => ctx.g.gainLife(ctx.you, 3, ctx.src) },
            ],
          }),
          b
        );
        const activation = g.activatableList(b).find(r => r.card === source);
        assert.ok(activation && (await g.activateAbility(b, activation)));
        targets(positive ? g.stack.at(-1) : []);
        const src = await play();
        assert.equal(b.life, life + (positive ? 0 : 3));
        assert.equal(source.kw('flying'), !positive);
        assert.equal(
          g.activatableList(b).some(r => r.card === source),
          !positive
        );
        await kill(src);
        assert.ok(source.kw('flying') && g.activatableList(b).some(r => r.card === source));
        break;
      }
      case "Ulamog's Despoiler": {
        const cards = [put('Island', 'exile', b), put('Forest', 'exile', b)],
          mine = put('Swamp', 'exile');
        drive(q =>
          q.type === 'chooseOption'
            ? force(q, positive ? 'yes' : 'no')
            : q.type === 'chooseCards'
              ? force(q, ...(positive ? cards : []))
              : q
        );
        const src = await play();
        assert.equal(src.counters['+1/+1'] || 0, positive ? 4 : 0);
        for (const card of cards) zone(card, positive ? 'graveyard' : 'exile');
        zone(mine, 'exile');
        break;
      }
      case 'Unyielding Gatekeeper': {
        const host = positive ? perm() : enemy(),
          src = await faceDown();
        targets(host);
        await activate(src, r => r.turnFaceUp);
        assert.ok(!src.faceDown);
        zone(host, positive ? 'battlefield' : 'exile');
        if (positive) assert.ok(host.tapped);
        assert.equal(
          g
            .bf()
            .filter(
              c =>
                c.ctrl === b &&
                c.isToken &&
                c.hasSub('Detective') &&
                c.power === 2 &&
                c.toughness === 2 &&
                c.colors.includes('W') &&
                c.colors.includes('U')
            ).length,
          positive ? 0 : 1
        );
        break;
      }
      case 'Vengeful Archon': {
        const src = await play(),
          enemySource = enemy(),
          start = a.life;
        drive(q => (q.type === 'chooseTargets' ? force(q, b) : q.type === 'chooseX' ? force(q, 3) : q));
        await activate(src);
        await g.damageBatch([{ src: enemySource, target: a, n: positive ? 5 : 1 }]);
        await settle();
        assert.equal(a.life, start - (positive ? 2 : 0));
        assert.equal(b.life, life - (positive ? 3 : 1));
        await g.damageBatch([{ src: enemySource, target: a, n: 3 }]);
        await settle();
        assert.equal(a.life, start - (positive ? 5 : 1));
        assert.equal(b.life, life - 3);
        break;
      }
      case 'Vizier of the Anointed': {
        const card = top('Earthshaker Khenra'),
          other = top('Grizzly Bears');
        drive(q =>
          q.type === 'chooseOption' && q.options.some(o => o.key === 'yes')
            ? force(q, positive ? 'yes' : 'no')
            : q.type === 'chooseCards' && q.from.includes(card)
              ? force(q, ...(positive ? [card] : []))
              : q
        );
        await play();
        zone(other, 'library');
        zone(card, positive ? 'graveyard' : 'library');
        if (!positive) await g.move(card, 'graveyard');
        const before = a.hand.length;
        drive(q => (q.type === 'chooseCards' && q.min === 0 ? force(q) : q));
        await activate(card, r => r.gyAbility);
        assert.equal(a.hand.length, before + 1);
        zone(card, 'exile');
        break;
      }
      case 'Whip Vine': {
        const src = perm(name),
          flyer = perm(dummy('Hawk', ['Creature'], { kws: ['flying'] }), b);
        assert.ok(!g.activatableList(a).some(r => r.card === src));
        src.blocking = flyer.iid;
        flyer.blockedBy = [src];
        flyer.attacking = a;
        targets(flyer);
        await activate(src);
        assert.ok(src.tapped && flyer.tapped);
        if (!positive) g.untap(src);
        g.turnPlayer = b;
        await g.runBeginningPhase(b);
        assert.equal(flyer.tapped, positive);
        break;
      }
      case "Wolf of Devil's Breach": {
        const src = await play(),
          card = put(dummy('Offering', ['Artifact'], { cost: '{4}' })),
          victim = enemy(),
          mana = total(a);
        drive(q =>
          q.type === 'chooseTargets'
            ? force(q, victim)
            : q.type === 'chooseCards'
              ? force(q, ...(positive ? [card] : []))
              : q
        );
        await attack(src);
        zone(card, positive ? 'graveyard' : 'hand');
        zone(victim, positive ? 'graveyard' : 'battlefield');
        assert.equal(mana - total(a), positive ? 2 : 0);
        break;
      }
      default:
        assert.fail('Missing creature case ' + name);
    }
  }
  return 2;
}
