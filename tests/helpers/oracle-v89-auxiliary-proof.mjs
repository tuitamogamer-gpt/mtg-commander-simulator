import assert from 'node:assert/strict';
import { scenario, stickerSetup, total } from './oracle-scenario.mjs';

export async function operationProofV89Auxiliary(M, entry, op, role, h) {
  if (op.kind !== 'creature-rule-v89') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Sanguine Sipper':
      case 'Scared Stiff':
      case 'Croakid Amphibonaut':
      case 'Wee Champion': {
        const { g, a, perm, play, choices, settle, kill, counter } = start();

        const key = stickerSetup(M, g, a),
          host = perm(),
          s = await play(),
          before = s.power;
        choices({ options: [key(positive ? 'art' : 'Ancestral')] });
        if (positive || name === 'Wee Champion') await g.placeStickerV87({ g, you: a, src: s }, host);
        await settle();
        if (name === 'Wee Champion') {
          assert.equal(s.power, before + 1);
          assert.equal(counter(s), +positive);
        } else {
          const kw = { 'Sanguine Sipper': 'lifelink', 'Scared Stiff': 'menace', 'Croakid Amphibonaut': 'flying' }[
            name
          ];
          assert.equal(s.kw(kw), positive);
          await kill(host);
          assert.ok(!s.kw(kw));
        }
        break;
      }
      case 'Petting Zookeeper':
      case 'Seasoned Buttoneer':
      case 'Ride Guide':
      case 'Deadbeat Attendant':
      case 'Discourtesy Clerk':
      case 'Squirrel Squatters':
      case 'Line Cutter':
      case 'Complaints Clerk':
      case '"Lifetime" Pass Holder': {
        const { g, a, b, play, zone, settle, fire, attack, kill, yes, own, tokens } = start();

        const rides = ['Information Booth', 'Concession Stand', 'Clown Extruder'];
        const opening = ['Petting Zookeeper', 'Seasoned Buttoneer', 'Ride Guide', 'Deadbeat Attendant'].includes(
          name
        );
        g.initializeAuxiliaryV87(a, { attractions: opening && !positive ? [] : rides });
        const countRides = () => g.bf().filter(c => c.hasSub('Attraction')).length;
        if (name === 'Line Cutter') {
          await g.openAttractionV87(a);
          await settle();
          g.rnd = () => (positive ? 0.99 : 0);
        }
        const s = await play();
        if (opening) assert.equal(countRides(), +positive);
        else if (name === 'Line Cutter') assert.equal(a.turnState.attractionsVisitedV87 || 0, +positive);
        else if (name === '"Lifetime" Pass Holder') {
          assert.ok(s.tapped);
          await kill(s);
          assert.equal(countRides(), 1);
          g.rnd = () => (positive ? 0.99 : 0);
          yes(true);
          await g.rollAttractionsV87(a);
          await settle();
          zone(s, positive ? 'battlefield' : 'graveyard');
        } else {
          assert.equal(countRides(), 1);
          if (name === 'Squirrel Squatters') {
            if (positive) {
              await g.visitAttractionV87(g.bf().find(c => c.hasSub('Attraction')));
              await settle();
            }
            g.combat = { attackers: [s] };
            g.phase = 'combat';
            await attack(s);
            assert.equal(tokens('Squirrel').length, +positive);
            if (positive) assert.ok(tokens('Squirrel')[0].attacking === b && tokens('Squirrel')[0].tapped);
          } else if (name === 'Complaints Clerk') {
            g.rnd = () => (positive ? 0 : 0.99);
            await g.rollDice(a, 6, 2);
            await settle();
            assert.equal(tokens('Clown').length, positive ? 2 : 0);
          } else {
            await g.openAttractionV87(a, positive ? 2 : 1);
            await settle();
            const n = a.hand.length;
            await fire('endStep');
            assert.equal(a.hand.length, n + positive);
            assert.equal(a.life, own - positive);
          }
        }
        break;
      }
      case 'Stiltstrider':
      case 'Aerialephant':
      case 'Bioluminary':
      case 'Park Bleater':
      case 'Prize Wall':
      case 'Sword-Swallowing Seraph':
      case 'Baaallerina':
      case 'Lineprancers': {
        const { g, a, perm, put, play, targets, choices, hit, activate, available, counter } = start();

        const key = stickerSetup(M, g, a),
          host = perm();
        choices({ options: [key(name === 'Lineprancers' ? '1/4' : 'Ancestral')], cards: [positive ? host : []] });
        if (name === 'Park Bleater') {
          const s = perm(name),
            newcomer = await play(put('Grizzly Bears'));
          assert.equal(a.counters.ticket, 1);
          choices({ options: [key('Ancestral')], cards: [positive ? newcomer : []] });
          await activate(s);
          assert.equal(newcomer.name.includes('Ancestral'), positive);
          break;
        }
        const s = await play();
        s.sick = false;
        if (name === 'Bioluminary') await hit(s);
        if (name === 'Prize Wall') {
          await activate(s, r => r.idx === 0);
          assert.equal(a.counters.ticket, 1);
          g.untap(s);
          await activate(s, r => r.idx === 1);
        } else if (name === 'Baaallerina' || name === 'Sword-Swallowing Seraph') {
          assert.equal(available(s), positive);
          if (positive) {
            targets(host);
            await activate(s);
            if (name === 'Baaallerina') assert.ok(host.kw('flying'));
            else assert.equal(counter(host), 1);
          }
        } else if (name === 'Lineprancers') {
          assert.equal(a.counters.ticket, positive ? 0 : 2);
          assert.equal(host.toughness, positive ? 4 : 2);
        } else assert.equal(a.counters.ticket, name === 'Aerialephant' ? 1 : 2);
        assert.equal(host.meta.stickersV87?.length || 0, +positive);
        break;
      }
      case '_____ Goblin':
      case '_____-o-saurus':
      case 'Wolf in _____ Clothing': {
        const { g, a, play, choices, creature, counter } = start();

        const key = stickerSetup(M, g, a),
          foe = creature(),
          before = total(a);
        choices({ options: [positive ? key('Minotaur') : 'none'], aim: [foe] });
        const s = await play();
        assert.equal(s.meta.stickersV87?.length || 0, +positive);
        if (name.includes('Goblin')) assert.equal(total(a), before - s.mv + 4 * positive);
        else if (name.includes('saurus')) assert.equal(counter(s), 4 * positive);
        else assert.equal(foe.power, 2 - positive);
        break;
      }
      case 'Wicker Picker': {
        const { g, a, put, play, choices } = start();

        const key = stickerSetup(M, g, a),
          s = await play();
        const before = total(a);
        choices({ x: +positive, options: [key('Minotaur')] });
        const host = await play(put('Grizzly Bears'));
        assert.equal(total(a), before - 2 - positive);
        assert.equal(a.counters.ticket || 0, +positive);
        assert.equal(host.meta.stickersV87?.length || 0, +positive);
        assert.ok(!s.meta.stickersV87?.length);
        break;
      }
      case 'Vedalken Squirrel-Whacker': {
        const { g, a, play, choices } = start();

        g.rnd = () => 0.2;
        const s = await play();
        assert.equal(s.power, 2);
        assert.equal(s.toughness, 2);
        choices({ options: [positive ? '0:power' : 'none'] });
        g.rnd = () => 0.99;
        const [die] = await g.rollDice(a, 6, 1);
        assert.equal(die, positive ? 2 : 6);
        assert.equal(s.power, positive ? 6 : 2);
        assert.equal(s.toughness, 2);
        break;
      }
      case 'North Wind Avatar': {
        const { g, a, put, play, zone, settle, outside, pick } = start();

        const [card] = outside('Grizzly Bears');
        pick(card);
        const s = put(name);
        if (positive) await play(s);
        else {
          await g.putPermanentOntoBattlefield(s, a);
          await settle();
        }
        zone(card, positive ? 'hand' : 'outside-game');
        break;
      }
      case 'Arcane Savant': {
        const { g, a, play, drive, force, top } = start();

        const s = top(name);
        g.initializeAuxiliaryV87(a, { draft: { [name]: { exiledCards: positive ? ['Divination'] : [] } } });
        await g.initializePregameV89();
        await g.move(s, 'hand');
        drive(q => (q.type === 'chooseCards' ? force(q, q.from[0]) : q));
        const n = a.library.length;
        await play(s);
        assert.equal(a.library.length, n - (positive ? 2 : 0));
        assert.equal(a.exile.filter(c => c.name === 'Divination').length, +positive);
        break;
      }
      case 'Animus of Predation':
      case 'Archdemon of Paliano':
      case "Leovold's Operative":
      case 'Whispergear Sneak':
      case 'Illusionary Informant':
      case 'Cogwork Spy':
      case 'Deal Broker':
      case 'Lurking Automaton':
      case 'Cogwork Tracker': {
        const { g, a, b, play, zone, choices, yes, counter } = start();

        const card = (n, p = a) => new M.CardInst(M.DEFS[n], p),
          s = card(name),
          x = card('Serra Angel'),
          y = card('Grizzly Bears'),
          z = card('Sol Ring');
        const pack = [s, x, y, z],
          looks = [],
          reveal = g.revealToHuman;
        g.revealToHuman = async info => {
          if (info.kind === 'look') looks.push(info);
          return reveal.call(g, info);
        };
        g.beginDraftV89([pack]);
        yes(positive);
        if (name === 'Lurking Automaton' && positive) await g.draftPickV89(a, pack, z);
        await g.draftPickV89(a, pack, s, { passedBy: positive ? b : null });
        const meta = s.meta.draftV87;
        if (name === 'Animus of Predation') {
          await g.draftPickV89(a, pack, x);
          assert.equal(x.zone === 'draft-removed', positive);
          assert.equal(a.draftPoolV89.includes(x), !positive);
        } else if (name === 'Archdemon of Paliano') {
          g.rnd = () => 0.99;
          await g.draftPickV89(a, pack, x);
          assert.equal(a.draftPoolV89[1], z);
          if (positive) {
            await g.draftPickV89(a, pack, x);
            await g.draftPickV89(a, pack, x);
          }
          assert.equal(meta.faceUp, !positive);
          assert.equal(meta.randomPicks, positive ? 3 : 1);
        } else if (name === "Leovold's Operative") {
          choices({ may: positive, cards: [y] });
          await g.draftPickV89(a, pack, x);
          assert.equal(meta.faceUp, !positive);
          assert.equal(a.draftPoolV89.includes(y), positive);
          assert.equal(await g.draftPickV89(a, pack, z), positive ? null : z);
        } else if (name === 'Whispergear Sneak') {
          assert.equal(await g.draftActionV89(a, s, { pack: positive ? pack : [z] }), positive);
          assert.equal(looks.length, +positive);
          assert.equal(meta.faceUp, !positive);
        } else if (name === 'Illusionary Informant' || name === 'Cogwork Spy') {
          if (name === 'Illusionary Informant' && positive) assert.ok(await g.draftActionV89(a, s, { target: b }));
          await g.draftPickV89(b, pack, x);
          await g.draftPickV89(b, pack, y);
          assert.equal(looks.length, +positive);
          if (positive) assert.ok(looks[0].ctrl === a && looks[0].cards[0] === x);
        } else if (name === 'Deal Broker') {
          await g.draftPickV89(a, pack, x);
          await g.draftPickV89(b, pack, y);
          choices({ cards: [x], options: [positive ? '0' : 'none'] });
          choices({ cards: [y] }, b);
        }
        await g.finishDraftV89();
        zone(s, 'outside-game');
        if (name === 'Deal Broker') {
          assert.equal(x.owner.idx, (positive ? b : a).idx);
          assert.equal(y.owner.idx, (positive ? a : b).idx);
        }
        await g.move(s, 'hand');
        await play(s);
        if (name === 'Animus of Predation') {
          assert.equal(s.kw('flying'), positive);
          assert.equal(s.kw('vigilance'), positive);
        }
        if (name === 'Cogwork Tracker') {
          assert.ok(s.cur.mustAttack);
          assert.equal(s.cur.trackerPlayersV89.includes(b), positive);
        }
        if (name === 'Lurking Automaton') assert.equal(counter(s), 1 + positive);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
