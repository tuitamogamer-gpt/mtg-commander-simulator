import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV88Draft(M, entry, op, role, h) {
  if (op.kind !== 'printed-card-v88') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Agent of Acquisitions':
      case 'Cogwork Librarian':
      case 'Lore Seeker': {
        const { g, a, play, zone, choices, yes } = start();

        const card = n => new M.CardInst(M.DEFS[n], a);
        const s = card(name),
          one = card('Grizzly Bears'),
          two = card('Grizzly Bears'),
          three = card('Island');
        const pack = [one, two, three],
          bonusPack = [card('Forest'), card('Sol Ring')];
        g.beginDraftV89([pack]);
        yes(positive);
        if (name === 'Lore Seeker') {
          const current = [s, one];
          await assert.rejects(g.draftPickV89(a, current, s, { bonusPack: [one] }));
          assert.equal(current.length, 2);
          await g.draftPickV89(a, current, s, { bonusPack });
          assert.ok((a.draftNextPacksV89[0] === bonusPack) === positive);
          assert.ok(!s.meta.draftV87.faceUp);
          assert.equal(current[0], one);
          if (positive) {
            await g.draftPickV89(a, a.draftNextPacksV89.shift(), bonusPack[0]);
            assert.equal(bonusPack.length, 1);
          }
        } else {
          await g.draftPickV89(a, [s], s);
          assert.ok(s.meta.draftV87.faceUp);
          const all = name === 'Agent of Acquisitions';
          await assert.rejects(g.draftPickV89(a, [one, one], one));
          choices({ may: positive, cards: [two, three] });
          await g.draftPickV89(a, pack, one);
          assert.ok(a.draftPoolV89.includes(one));
          assert.equal(a.draftPoolV89.includes(two), positive);
          assert.equal(s.meta.draftV87.faceUp, !positive);
          if (all) {
            assert.equal(pack.length, positive ? 0 : 2);
            assert.equal(!!(await g.draftPickV89(a, bonusPack, bonusPack[0])), !positive);
            assert.ok(await g.draftPickV89(a, bonusPack, bonusPack[0], { round: 2 }));
          } else {
            assert.equal(pack.includes(s), positive);
            assert.equal(a.draftPoolV89.includes(s), !positive);
            assert.ok(pack.includes(three));
          }
        }
        await g.finishDraftV89();
        assert.ok(a.outsideGameV87.includes(one) || name === 'Lore Seeker');
        const creatureCard = await play();
        zone(creatureCard, 'battlefield');
        break;
      }
      case 'Canal Dredger': {
        const { g, a, b, perm, put, targets, activate } = start();

        const source = new M.CardInst(M.DEFS[name], a),
          last = new M.CardInst(M.DEFS.Forest, b);
        g.beginDraftV89();
        if (positive) await g.draftPickV89(a, [source], source);
        await g.draftPickV89(b, [last], last);
        assert.ok((positive ? a : b).draftPoolV89.includes(last));
        await g.finishDraftV89();
        const s = perm(name),
          c = put(positive ? 'Sol Ring' : 'Swamp', 'graveyard');
        targets(c);
        await activate(s);
        assert.equal(a.library[0], c);
        assert.ok(s.tapped);
        break;
      }
      case 'Aether Searcher':
      case 'Smuggler Captain': {
        const { g, a, put, play, zone, choices, top } = start();

        const searcher = name === 'Aether Searcher',
          c = searcher ? put('Grizzly Bears') : top('Grizzly Bears');
        g.initializeAuxiliaryV87(a, { draft: { [name]: { names: [positive ? c.name : 'Serra Angel'] } } });
        choices({ options: ['hand'], cards: positive ? [c, c] : [], may: true });
        await play();
        zone(c, positive ? (searcher ? 'battlefield' : 'hand') : searcher ? 'hand' : 'library');
        break;
      }
      case 'Noble Banneret':
      case 'Paliano Vanguard':
      case 'Spire Phantasm': {
        const { g, a, perm, play, kill } = start();

        const host = perm(),
          other = perm('Serra Angel');
        g.initializeAuxiliaryV87(a, {
          draft: {
            [name]: { names: positive ? [host.name] : [], types: positive ? ['Bear'] : [], guessedCorrect: positive },
          },
        });
        const n = a.library.length,
          s = await play();
        assert.equal(other.power, 4);
        if (name === 'Spire Phantasm') assert.equal(a.library.length, n - positive);
        else {
          assert.equal(host.power, 2 + positive);
          assert.equal(host.toughness, 2 + positive);
          if (name === 'Noble Banneret') {
            assert.equal(s.kw('lifelink'), positive);
            assert.equal(host.kw('lifelink'), positive);
          }
          await kill(s);
          assert.equal(host.power, 2);
        }
        break;
      }
      case 'Volatile Chimera':
      case 'Caller of the Untamed': {
        const { g, a, perm, zone, activate, tokens, available } = start();

        const ch = name === 'Volatile Chimera',
          names = ['Grizzly Bears'];
        if (ch) names.push('Goblin Piker', 'Serra Angel');
        g.initializeAuxiliaryV87(a, { draft: { [name]: { exiled: positive ? names : [] } } });
        const exiled = a.oracleDraftV87[name].exiled;
        assert.equal(exiled.length, positive ? names.length : 0);
        for (const card of exiled) assert.ok(a.exile.includes(card) && !a.outsideGameV87.includes(card));
        const s = perm(name);
        g.rnd = () => 0;
        if (!ch && !positive) {
          assert.ok(!available(s));
          break;
        }
        const before = total(a);
        await activate(s);
        assert.equal(total(a), before - 2);
        if (ch) {
          assert.equal(s.name, positive ? 'Grizzly Bears' : name);
          assert.ok(available(s));
        } else {
          assert.equal(tokens('Bear').length, 1);
          assert.ok(s.tapped);
        }
        for (const c of exiled) zone(c, 'exile');
        break;
      }
      case 'Cogwork Grinder':
      case 'Pyretic Hunter':
      case 'Custodi Peacekeeper':
      case 'Garbage Fire':
      case 'Regicide': {
        const { g, a, b, perm, put, play, zone, targets, activate, creature, available, counter } = start();

        const noted = positive ? 3 : 1,
          src = put(name),
          foe = creature(),
          other = perm('Serra Angel', b);
        g.initializeAuxiliaryV87(a, {
          draft: {
            [name]: {
              numbers: [1, noted],
              removed: Array.from({ length: noted }, (_, i) => i),
              colors: positive ? ['G'] : ['W'],
            },
          },
        });
        if (name === 'Garbage Fire') {
          targets(foe);
          await play(src);
          zone(foe, positive ? 'graveyard' : 'battlefield');
          if (!positive) assert.equal(foe.damage, 1);
        } else if (name === 'Regicide') {
          targets(positive ? foe : other);
          await play(src);
          zone(positive ? foe : other, 'graveyard');
          zone(positive ? other : foe, 'battlefield');
        } else if (name === 'Custodi Peacekeeper') {
          await play(src);
          src.sick = false;
          assert.equal(available(src), positive);
          if (positive) {
            targets(foe);
            await activate(src);
            assert.ok(foe.tapped && !other.tapped);
          }
        } else {
          await play(src);
          assert.equal(counter(src), noted);
        }
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
