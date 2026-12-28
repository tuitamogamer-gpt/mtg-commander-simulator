import assert from 'node:assert/strict';
import { scenario, stickerSetup, total } from './oracle-scenario.mjs';

export async function operationProofV90Effects(M, entry, op, role, h) {
  if (op.kind !== 'legend-rule-v90') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Loot, the Anomaly': {
        const { g, perm, put, play, zone, activate, pick, available } = start();

        const s = await play(),
          host = perm(),
          power = s.power;
        for (let i = 0; i < (positive ? 7 : 6); i++) put('Island', 'graveyard');
        assert.equal(available(s), positive);
        if (positive) {
          pick(host);
          await activate(s);
          zone(host, 'graveyard');
          assert.equal(s.power, power - 2);
          assert.equal(g.dmgAmount(s, 'normal'), Math.abs(s.power));
        }
        break;
      }
      case 'Ultima, Origin of Oblivion': {
        const { g, a, perm, play, targets, attack, counter } = start();

        const s = await play(),
          land = perm('Forest');
        targets(land);
        await attack(s);
        assert.equal(counter(land, 'blight'), 1);
        assert.ok(!land.hasSub('Forest'));
        if (!positive) {
          g.removeCounters(land, 'blight', 1);
          g.recalc();
          assert.ok(land.hasSub('Forest'));
        }
        const c = a.pool.C,
          green = a.pool.G,
          row = g.manaSources(a).find(r => r.card === land);
        assert.ok(row && (await g.activateManaSource(a, row, row.produce[0], null, [])));
        assert.equal(a.pool.C, c + 2 * positive);
        assert.equal(a.pool.G, green + !positive);
        break;
      }
      case 'The Most Dangerous Gamer': {
        const { g, a, play, attack, counter } = start();

        g.initializeAuxiliaryV87(a, { attractions: positive ? ['Information Booth', 'Clown Extruder'] : [] });
        const s = await play();
        assert.equal(counter(s), +positive);
        await attack(s);
        assert.equal(counter(s), 2 * positive);
        break;
      }
      case 'Jared Carthalion, True Heir': {
        const { g, a, b, play, targets, creature, counter } = start();

        targets(b);
        const s = await play();
        assert.ok(g.monarch === b);
        await g.setMonarch(a);
        assert.ok(g.monarch === b);
        if (positive) {
          a.turnState = a.freshTurnState();
          g.turnNo++;
          await g.setMonarch(a);
          assert.ok(g.monarch === a);
        }
        await g.damageBatch([{ src: creature(), target: s, n: 2 }]);
        assert.equal(counter(s), 2 * positive);
        assert.equal(s.damage, 2 * !positive);
        break;
      }
      case 'Eriette, the Beguiler': {
        const { g, a, b, perm, put, play, targets, settle } = start();

        await play();
        const foe = perm(positive ? 'Grizzly Bears' : 'Serra Angel', b);
        targets(foe);
        const aura = await play(put('Pacifism'));
        assert.equal(foe.ctrl === a, positive);
        await g.move(aura, 'graveyard');
        await settle();
        assert.ok(foe.ctrl === b);
        break;
      }
      case 'Rith, Liberated Primeval':
      case 'Aegar, the Freezing Flame': {
        const { a, put, play, zone, targets, fire, creature, tokens } = start();

        await play();
        const foe = creature();
        const n = a.library.length;
        targets(foe);
        await play(put(positive ? 'Lightning Bolt' : 'Shock'));
        zone(foe, 'graveyard');
        if (name.startsWith('Rith')) {
          await fire('endStep');
          assert.equal(tokens('Dragon').length, +positive);
          if (positive) assert.ok(tokens('Dragon')[0].kw('flying') && tokens('Dragon')[0].cur.extraWards.length);
        } else assert.equal(a.library.length, n - positive);
        break;
      }
      case 'Superior Spider-Man': {
        const { b, put, play, zone, choices } = start();

        const corpse = put('Serra Angel', 'graveyard', b);
        choices({ cards: [positive ? corpse : []] });
        const s = await play();
        zone(corpse, positive ? 'exile' : 'graveyard');
        assert.equal(s.name, name);
        assert.equal(s.kw('flying') && s.kw('vigilance'), positive);
        assert.equal(s.power, 4);
        break;
      }
      case 'Bullseye, Death Dealer': {
        const { b, perm, put, play, zone, choices, activate, life } = start();

        const cost = positive ? perm('Sol Ring') : put('Grizzly Bears');
        choices({ cards: [cost], aim: [b], options: [positive ? 'sac' : 'discard'] });
        const s = await play();
        zone(cost, 'graveyard');
        assert.equal(b.life, life - 2);
        s.sick = false;
        const rock = perm('Sol Ring');
        choices({ aim: [b], cards: [rock] });
        await activate(s);
        zone(rock, 'graveyard');
        assert.equal(b.life, life - 4);
        break;
      }
      case "Y'shtola Rhul": {
        const { g, a, b, perm, play, zone, targets, fire } = start();

        await play();
        const ally = perm();
        const v = ally.zoneVersion;
        targets(ally);
        await fire('endStep', { player: positive ? a : b });
        assert.equal(ally.zoneVersion, v + 2 * positive);
        zone(ally, 'battlefield');
        assert.equal(g.oracleExtraEndStepsV90 || 0, +positive);
        break;
      }
      case 'The Infamous Cruelclaw': {
        const { a, put, play, zone, choices, hit, top } = start();

        const s = await play(),
          c = top('Grizzly Bears'),
          land = top('Forest'),
          cost = put('Island'),
          pool = total(a);
        choices({ cards: [positive ? c : [], cost] });
        await hit(s);
        zone(land, 'exile');
        zone(c, positive ? 'battlefield' : 'exile');
        zone(cost, positive ? 'graveyard' : 'hand');
        assert.equal(total(a), pool);
        break;
      }
      case 'Asmodeus the Archfiend': {
        const { g, a, play, activate, own } = start();

        const s = await play(),
          n = a.hand.length;
        await activate(s, r => r.idx === 0);
        assert.equal(a.hand.length, n);
        assert.equal(a.exile.length, 7);
        if (!positive) await g.move(a.exile[0], 'graveyard');
        await activate(s, r => r.idx === 1);
        assert.equal(a.hand.length, n + 6 + positive);
        assert.equal(a.life, own - 6 - positive);
        break;
      }
      case 'Mishra, Artificer Prodigy': {
        const { g, put, play, zone, choices, top } = start();

        await play();
        const copy = top('Sol Ring');
        choices({ may: positive, cards: [copy] });
        await play(put('Sol Ring'));
        zone(copy, positive ? 'battlefield' : 'library');
        assert.equal(g.bf().filter(c => c.name === 'Sol Ring').length, 1 + positive);
        break;
      }
      case 'Johan': {
        const { g, perm, play, fire, yes } = start();

        const s = await play(),
          ally = perm();
        yes(positive);
        await fire('beginCombat');
        assert.equal(!!s.cur.cantAttack, positive);
        assert.equal(ally.kw('vigilance'), positive);
        g.tap(s);
        g.recalc();
        assert.ok(!ally.kw('vigilance'));
        break;
      }
      case 'Fblthp, Lost on the Range': {
        const { g, a, play, zone, offer, allowed, top, activate } = start();

        await play();
        const card = top(positive ? 'Grizzly Bears' : 'Forest');
        assert.equal(
          g.activatableList(a).some(r => r.card === card && r.v90Plot),
          positive
        );
        if (positive) {
          const pool = total(a);
          await activate(card, r => r.v90Plot);
          zone(card, 'exile');
          assert.equal(total(a), pool - 2);
          assert.ok(!offer(card));
          g.turnNo++;
          await allowed(card);
          zone(card, 'battlefield');
          assert.equal(total(a), pool - 2);
        }
        break;
      }
      case 'Ob Nixilis, Captive Kingpin': {
        const { g, b, play, zone, settle, offer, top, counter } = start();

        const s = await play(),
          card = top('Grizzly Bears');
        await g.damageBatch([{ src: s, target: b, n: positive ? 1 : 2 }]);
        await settle();
        assert.equal(counter(s), +positive);
        zone(card, positive ? 'exile' : 'library');
        assert.equal(!!offer(card), positive);
        break;
      }
      case 'Averna, the Chaos Bloom': {
        const { g, a, put, play, zone, choices, settle, top } = start();

        await play();
        const card = top('Grizzly Bears');
        const land = top('Island');
        const spell = put('Divination');
        choices({ cards: [positive ? land : [], card] });
        await g.doCascade(a, spell);
        await settle();
        zone(land, positive ? 'battlefield' : 'library');
        if (positive) assert.ok(land.tapped);
        zone(card, 'battlefield');
        break;
      }
      case 'Deadpool, Trading Card': {
        const { a, b, perm, play, zone, choices, fire, activate, own } = start();

        const other = perm('Serra Angel');
        choices({ cards: [positive ? other : []] });
        const s = await play();
        assert.equal(s.kw('flying'), positive);
        assert.equal(other.kw('flying'), !positive);
        assert.equal(s.name, name);
        assert.equal(other.name, 'Serra Angel');
        await fire('upkeep');
        assert.equal(a.life, own - 3);
        const n = b.hand.length,
          source = positive ? other : s;
        await activate(source);
        zone(source, 'graveyard');
        assert.equal(b.hand.length, n + 1);
        break;
      }
      case 'Faceless One': {
        const { g, a, play } = start();

        const color = positive ? 'U' : 'R',
          deck = {
            name: 'Background',
            commander: name,
            cards: [{ name, n: 1 }],
            auxiliaryV87: { colors: { [name]: [color] } },
          };
        g.buildDeck(a, deck, M.DEFS, [name]);
        const s = a.command[0];
        assert.ok(s.commander && s.def.chooseBackground);
        assert.deepEqual([...a.colorIdentity], [color]);
        await play(s);
        assert.deepEqual([...s.colors], [color]);
        break;
      }
      case 'Tusk and Whiskers': {
        const { g, a, perm, choices, activate, counter } = start();

        const key = stickerSetup(M, g, a),
          host = perm(),
          s = perm(name);
        await g.getTicketsV87(a, 2);
        choices({ cards: [host], options: [key(positive ? 'Flying' : 'Ancestral')] });
        await activate(s);
        assert.equal(host.kw('flying'), positive);
        assert.equal(counter(host), +positive);
        break;
      }
      case 'Obeka, Splitter of Seconds': {
        const { g, a, perm, play, hit } = start();

        const s = await play();
        await hit(positive ? s : perm(), 3);
        assert.equal(g.oracleExtraUpkeepsV90?.n || 0, positive ? 3 : 0);
        if (positive) assert.ok(g.oracleExtraUpkeepsV90.player === a);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
