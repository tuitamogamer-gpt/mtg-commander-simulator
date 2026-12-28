import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV86Sagas(M, entry, op, role, h) {
  if (!['double-faced-v8', 'saga-chapters'].includes(op.kind)) return null;
  const title = entry.raw.name.split(' // ')[0];
  const sagas = [
    "Clive, Ifrit's Dominant",
    "Dion, Bahamut's Dominant",
    'Elesh Norn',
    'Jin-Gitaxias',
    'Terra, Magical Adept',
    'Urabrask',
    'The Dragon-Kami Reborn',
    'The Legend of Kyoshi',
    'The Legend of Yangchen',
    'The Rise of Sozin',
    'Welcome to . . .',
    "The Raven's Warning",
    'Summon: Brynhildr',
  ];
  if (!sagas.includes(title)) return null;
  for (const positive of [true, false]) {
    const {
      name,
      a,
      b,
      g,
      play,
      perm,
      put,
      top,
      attack,
      hit,
      activate,
      targets,
      choices,
      zone,
      fire,
      offer,
      allowed,
      settle,
      kill,
    } = scenario(M, entry, role, h);
    const chapter = async () => {
      await g.advanceSagas(a);
      await settle();
    };
    const tokens = t => g.bf().filter(c => c.ctrl === a && c.isToken && c.hasSub(t));
    const foe = () => perm('Grizzly Bears', b);
    const side = (s, back = true) => {
      zone(s, 'battlefield');
      assert.equal(s.oracleFace, back ? 'back' : 'front');
    };
    const outside = () => {
      const c = new M.CardInst(M.DEFS['Sol Ring'], a);
      c.zone = 'outside-game';
      (a.outsideGameV87 ||= []).push(c);
      return c;
    };
    switch (title) {
      case "Clive, Ifrit's Dominant": {
        const card = put('Island');
        choices({ may: positive });
        const s = await play();
        zone(card, positive ? 'graveyard' : 'hand');
        const enemy = foe();
        s.sick = false;
        targets(positive ? [enemy] : []);
        await activate(s);
        side(s);
        zone(enemy, positive ? 'graveyard' : 'battlefield');
        const n = a.pool.R;
        await chapter();
        assert.equal(a.pool.R, n + 4);
        choices({ may: false });
        await chapter();
        side(s, false);
        assert.equal(a.pool.R, n + 8);
        break;
      }
      case "Dion, Bahamut's Dominant": {
        const s = await play(),
          [knight] = tokens('Knight'),
          enemy = foe();
        assert.ok(knight.kw('flying'));
        s.sick = false;
        await activate(s);
        side(s);
        assert.ok(knight.kw('flying'));
        assert.equal(knight.power, 3);
        await chapter();
        assert.equal(knight.power, 4);
        const victim = positive ? enemy : perm('Sol Ring');
        targets(victim);
        await chapter();
        zone(victim, 'graveyard');
        side(s, false);
        assert.equal(tokens('Knight').length, 2);
        break;
      }
      case 'Elesh Norn': {
        const s = perm(name),
          victims = [perm(), perm(), perm()],
          enemy = foe(),
          ring = perm('Sol Ring'),
          life = b.life;
        choices({ may: positive }, b);
        await g.damageBatch([{ src: enemy, target: a, n: 1 }]);
        await settle();
        assert.equal(b.life, positive ? life : life - 2);
        choices({ cards: [victims] });
        await activate(s);
        side(s);
        assert.ok(victims.every(c => c.zone === 'graveyard'));
        const army = g.creatures(a).filter(c => c.isToken && c.is('Artifact'));
        assert.equal(army.length, 5);
        await chapter();
        assert.ok(army.every(t => t.power === 3 && t.kw('double strike')));
        await chapter();
        side(s, false);
        zone(enemy, 'graveyard');
        zone(ring, 'battlefield');
        break;
      }
      case 'Jin-Gitaxias': {
        const s = perm(name),
          enemy = foe(),
          gift = put('Grizzly Bears');
        for (let i = 0; i < 5; i++) put('Island');
        assert.ok(!g.activatableList(a).some(r => r.card === s));
        put('Forest');
        await activate(s);
        side(s);
        assert.equal(a.hand.length, 14);
        assert.equal(g.maximumHandSize(a), Infinity);
        await chapter();
        zone(enemy, 'hand');
        const bank = total(a);
        choices({ cards: positive ? [gift, []] : [[]] });
        await chapter();
        side(s, false);
        zone(gift, positive ? 'battlefield' : 'hand');
        assert.equal(total(a), bank);
        assert.notEqual(g.maximumHandSize(a), Infinity);
        break;
      }
      case 'Terra, Magical Adept': {
        const enchant = top('Glorious Anthem');
        choices({ cards: [positive ? [enchant] : []] });
        const s = await play();
        zone(enchant, positive ? 'hand' : 'graveyard');
        const model = perm('Glorious Anthem');
        s.sick = false;
        targets(model, model, model);
        await activate(s);
        side(s);
        await chapter();
        await chapter();
        const copies = g.bf().filter(c => c.isToken && c.name === model.name);
        assert.equal(copies.length, 3);
        const bank = total(a);
        await chapter();
        side(s, false);
        assert.equal(total(a) - bank, 10);
        await fire('endStep');
        assert.ok(copies.every(c => !g.bf().includes(c)));
        break;
      }
      case 'Urabrask': {
        const s = perm(name),
          enemy = foe();
        for (let i = 0; i < 2; i++) {
          targets(b, b);
          await play(put('Lightning Bolt'));
        }
        assert.ok(!g.activatableList(a).some(r => r.card === s));
        targets(b, b);
        await play(put('Lightning Bolt'));
        const life = b.life;
        targets(b);
        await activate(s);
        side(s);
        zone(enemy, 'graveyard');
        assert.equal(b.life, life - 3);
        await chapter();
        assert.equal(tokens('Treasure').length, 3);
        await chapter();
        side(s, false);
        const spell = put('Lightning Bolt', 'graveyard', positive ? a : b);
        targets(b, b);
        await allowed(spell);
        zone(spell, 'exile');
        break;
      }
      case 'The Dragon-Kami Reborn': {
        const gift = top(positive ? 'Grizzly Bears' : 'Sol Ring'),
          own = a.life;
        choices({ cards: [gift] });
        const s = await play();
        zone(gift, 'exile');
        assert.ok(gift.faceDown && gift.counters.hatching === 1);
        const land = top('Island');
        choices({ cards: [land] });
        await chapter();
        assert.equal(a.life, own + 4);
        await chapter();
        side(s);
        const bank = total(a);
        choices({ cards: [gift], may: true });
        await kill(s);
        zone(gift, positive ? 'battlefield' : 'exile');
        assert.equal(total(a), bank);
        break;
      }
      case 'The Legend of Kyoshi': {
        const land = perm('Forest'),
          ally = perm(positive ? 'Serra Angel' : 'Grizzly Bears');
        const s = await play(),
          n = a.hand.length;
        assert.equal(n, ally.power);
        targets(land);
        await chapter();
        assert.ok(land.hasSub('Island') && land.hasSub('Forest'));
        assert.equal(land.power, n);
        await chapter();
        side(s);
        assert.ok(s.is('Creature'));
        break;
      }
      case 'The Legend of Yangchen': {
        const enemy = perm('Serra Angel', b);
        choices({ cards: [enemy] });
        choices({ cards: [[]] }, b);
        const s = await play();
        zone(enemy, 'exile');
        choices({ aim: [b], may: positive });
        await chapter();
        assert.equal(a.hand.length, positive ? 3 : 0);
        assert.equal(b.hand.length, a.hand.length);
        await chapter();
        side(s);
        break;
      }
      case 'The Rise of Sozin': {
        const ally = perm(),
          enemy = foe(),
          s = await play();
        zone(ally, 'graveyard');
        zone(enemy, 'graveyard');
        targets(b);
        await chapter();
        await chapter();
        side(s);
        assert.ok(s.kw('menace'));
        const n = a.pool.R;
        await attack(s);
        assert.equal(a.pool.R, n + 3);
        choices({ aim: [[enemy]], may: positive, x: 2 });
        await hit(s);
        zone(enemy, positive ? 'battlefield' : 'graveyard');
        break;
      }
      case 'Welcome to . . .': {
        const ring = perm('Sol Ring', b);
        targets(positive ? [ring] : []);
        const s = await play();
        assert.equal(ring.hasSub('Wall'), positive);
        await chapter();
        assert.ok(tokens('Dinosaur')[0].kw('haste'));
        await chapter();
        side(s);
        zone(ring, positive ? 'graveyard' : 'battlefield');
        const card = put('Colossal Dreadmaw', 'graveyard');
        for (let i = 0; i < (positive ? 3 : 2); i++) put('Island', 'graveyard');
        assert.equal(!!offer(card), positive);
        if (positive) {
          await allowed(card);
          zone(card, 'battlefield');
          assert.equal(a.exile.length, 3);
        }
        break;
      }
      case "The Raven's Warning": {
        const gift = outside(),
          own = a.life,
          s = await play(),
          [bird] = tokens('Bird');
        assert.ok(bird.kw('flying'));
        assert.equal(a.life, own + 2);
        await chapter();
        await hit(positive ? bird : perm());
        assert.equal(a.hand.length, Number(positive));
        choices({ cards: [positive ? [gift] : []] });
        await chapter();
        zone(s, 'graveyard');
        zone(gift, positive ? 'library' : 'outside-game');
        if (positive) assert.ok(a.library.at(-1) === gift);
        break;
      }
      case 'Summon: Brynhildr': {
        const gift = top('Grizzly Bears'),
          s = await play();
        zone(gift, 'exile');
        assert.ok(offer(gift));
        g.turnNo++;
        assert.ok(!offer(gift));
        await chapter();
        assert.ok(offer(gift));
        await allowed(gift);
        assert.ok(gift.kw('haste'));
        assert.ok(!(await play(put('Grizzly Bears'))).kw('haste'));
        await chapter();
        zone(s, 'graveyard');
        const another = await play(put('Grizzly Bears'));
        assert.ok(another.kw('haste'));
        if (!positive) {
          await g.move(another, 'exile');
          await g.putPermanentOntoBattlefield(another, a);
          await settle();
          assert.ok(!another.kw('haste'));
        }
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
