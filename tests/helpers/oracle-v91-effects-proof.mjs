import assert from 'node:assert/strict';
import { scenario, total } from './oracle-scenario.mjs';

export async function operationProofV91Effects(M, entry, op, role, h) {
  if (op.kind !== 'legend-card-v91') return null;
  const name = entry.raw.name;
  const start = () => scenario(M, entry, role, h);
  for (const positive of [true, false]) {
    switch (name) {
      case 'Garth One-Eye': {
        const { g, a, perm, drive, force, activate } = start();

        const s = perm(name);
        drive(q =>
          q.type === 'chooseOption' && q.options.some(o => o.key === 'Shivan Dragon')
            ? force(q, 'Shivan Dragon')
            : q.type === 'chooseCards'
              ? force(q, ...(positive ? [q.from[0]] : []))
              : q
        );
        const n = total(a);
        await activate(s);
        assert.equal(total(a), n - 6 * positive);
        assert.equal(g.creatures(a).filter(c => c.name === 'Shivan Dragon').length, +positive);
        g.untap(s);
        drive(q => {
          if (q.type === 'chooseOption' && q.options.some(o => o.key === 'Black Lotus')) {
            assert.ok(!q.options.some(o => o.key === 'Shivan Dragon'));
            return force(q, 'Black Lotus');
          }
          return q.type === 'chooseCards' ? force(q, q.from[0]) : q;
        });
        await activate(s);
        assert.ok(g.bf().some(c => c.name === 'Black Lotus'));
        break;
      }
      case 'Bumi, Unleashed': {
        const { g, perm, play, targets, hit, counter } = start();

        const land = perm('Forest');
        targets(land);
        const s = await play();
        assert.ok(land.is('Creature'));
        assert.equal(counter(land), 4);
        land.tapped = true;
        await hit(positive ? s : land);
        assert.equal(land.tapped, !positive);
        assert.equal(g._additionalPhases.length, +positive);
        if (positive) assert.ok(g._additionalPhases[0].v91LandOnly);
        break;
      }
      case 'Sen Triplets': {
        const { g, a, b, perm, put, play, zone, targets, fire, allowed, available } = start();

        perm(name);
        const card = put(positive ? 'Grizzly Bears' : 'Forest', 'hand', b);
        const elf = perm('Llanowar Elves', b);
        assert.ok(available(elf, b));
        targets(b);
        await fire('upkeep');
        assert.ok(g.revealedHandCardsV17(b).includes(card));
        assert.ok(!available(elf, b));
        if (positive) await allowed(card);
        else await play(card);
        zone(card, 'battlefield');
        assert.ok(card.ctrl === a && card.owner === b && !b.hand.includes(card));
        break;
      }
      case 'Captain Howler, Sea Scourge': {
        const { g, a, perm, put, targets, settle, hit } = start();

        perm(name);
        const ally = perm();
        const cards = [put('Island'), put('Swamp')].slice(0, positive ? 2 : 1);
        targets(ally);
        await g.discard(a, cards);
        await settle();
        assert.equal(ally.power, 2 + 2 * cards.length);
        const n = a.hand.length;
        await hit(ally);
        assert.equal(a.hand.length, n + 1);
        break;
      }
      case 'Lucy MacLean, Positively Armed': {
        const { g, a, b, perm, choices, settle, count } = start();

        perm(name);
        const n = a.hand.length;
        choices({ aim: [positive ? b : a], may: true });
        await g.makeTokens(M.TOKENS.treasure, positive ? a : b);
        await settle();
        assert.equal(count('Treasure'), 1);
        assert.equal(count('Treasure', b), 1);
        assert.equal(a.hand.length, n + positive);
        await g.makeTokens(M.TOKENS.treasure, a);
        await settle();
        assert.equal(count('Treasure', b), 1);
        break;
      }
      case 'Doc Samson, Super Psychiatrist': {
        const { g, a, b, perm, activate, counter } = start();

        const s = perm(name),
          ally = perm();
        await g.putCountersV91(ally, '+1/+1', 2, { by: positive ? a : b });
        assert.equal(counter(ally), 2 + positive);
        const n = total(a),
          power = s.power;
        await activate(s, r => r.manaAbility);
        assert.equal(total(a), n + power);
        assert.equal(Object.values(a.pool).filter(v => v > 80).length, 1);
        break;
      }
      case 'Don & Raph, Hard Science': {
        const { a, perm, put, play, attack } = start();

        const s = perm(name);
        perm('Sol Ring');
        if (positive) perm('Jayemdae Tome');
        await attack(s);
        const n = total(a);
        await play(put('Grizzly Bears'));
        await play(put('Divination'));
        assert.equal(total(a), n - 4 + positive);
        await play(put('Divination'));
        assert.equal(total(a), n - 7 + positive);
        break;
      }
      case 'Firesong and Sunspeaker': {
        const { a, b, perm, put, play, targets, kill, life, own } = start();

        const s = perm(name);
        if (!positive) await kill(s);
        targets(b);
        await play(put('Lightning Bolt'));
        assert.equal(a.life, own + 3 * positive);
        targets(b);
        await play(put('Revitalize'));
        assert.equal(a.life, own + 3 * positive + 3);
        assert.equal(b.life, life - 3 - 3 * positive);
        break;
      }
      case 'Liesa, Shroud of Dusk': {
        const { a, put, play, own } = start();

        const card = put(name, 'command');
        card.commander = true;
        a.commanders.push(card);
        card.cmdCasts = positive ? 2 : 0;
        const n = total(a);
        await play(card);
        assert.equal(total(a), n - 5);
        assert.equal(a.life, own - 4 * positive);
        await play(put('Divination'));
        assert.equal(a.life, own - 4 * positive - 2);
        break;
      }
      case 'Olivia, Crimson Bride': {
        const { g, b, perm, put, zone, targets, attack, kill } = start();

        const s = perm(name),
          c = put('Grizzly Bears', 'graveyard');
        g.phase = 'combat';
        g.combat = { attackers: [s] };
        targets(c);
        await attack(s);
        zone(c, 'battlefield');
        assert.ok(c.tapped && c.attacking === b);
        if (positive) perm('Vito, Thorn of the Dusk Rose');
        await kill(s);
        zone(c, positive ? 'battlefield' : 'exile');
        break;
      }
      case 'Ozai, the Phoenix King': {
        const { g, a, perm } = start();

        const s = perm(name);
        for (const k of Object.keys(a.pool)) a.pool[k] = 0;
        a.pool.G = positive ? 6 : 5;
        g.emptyPool();
        g.recalc();
        assert.equal(a.pool.G, 0);
        assert.equal(a.pool.R, positive ? 6 : 5);
        assert.equal(s.kw('indestructible'), positive);
        assert.equal(s.kw('flying'), positive);
        break;
      }
      case 'Sidisi, Regent of the Mire': {
        const { g, perm, put, zone, choices, activate, available } = start();

        const s = perm(name),
          card = put('Grizzly Bears', 'graveyard'),
          wrong = perm();
        assert.ok(!available(s));
        const elf = perm('Llanowar Elves');
        assert.ok(available(s));
        if (!positive) {
          g.phase = 'combat';
          assert.ok(!available(s));
          g.phase = 'main1';
        }
        choices({ aim: [card], cards: [elf] });
        await activate(s);
        zone(card, 'battlefield');
        zone(elf, 'graveyard');
        zone(wrong, 'battlefield');
        break;
      }
      case 'Spider-Punk': {
        const { g, perm, put, announce, play, zone, choices, settle, counter } = start();

        perm(name);
        choices({ options: [positive ? 'counter' : 'haste'] });
        const spider = await play(put('Giant Spider'));
        assert.equal(counter(spider), +positive);
        assert.equal(spider.kw('haste'), !positive);
        const spell = await announce(put('Divination'));
        assert.equal(await g.counterStackObject(spell), false);
        zone(spell.card, 'stack');
        await settle();
        break;
      }
      case 'Spinnerette, Arachnobat': {
        const { g, a, play, settle } = start();

        g.initializeAuxiliaryV87(a, { attractions: ['Clown Extruder', 'Information Booth', 'Balloon Stand'] });
        const s = await play(),
          power = s.power;
        assert.equal(g.bf().filter(c => c.hasSub('Attraction')).length, 1);
        await g.openAttractionV87(a, positive ? 2 : 1, { source: s });
        await settle();
        assert.equal(s.power, power + 2 * positive);
        assert.equal(s.kw('menace'), positive);
        break;
      }
      case 'The Prismatic Piper': {
        const { g, a, put, play } = start();

        g.initializeAuxiliaryV87(a, { colors: { [name]: ['U'] } });
        const card = put(name, positive ? 'command' : 'hand');
        if (positive) {
          card.commander = true;
          a.commanders.push(card);
        }
        await play(card);
        assert.equal(card.colors.includes('U'), positive);
        assert.equal(card.colors.length, +positive);
        break;
      }
      default:
        return null;
    }
  }
  return 2;
}
