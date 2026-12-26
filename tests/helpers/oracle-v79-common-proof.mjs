import assert from 'node:assert/strict';
import {activate, choose, fund, put, source} from './oracle-v30-permanents-proof.mjs';

export async function operationProofV79(M, entry, op, role, h) {
  const name = entry.raw.name;
  const mode = name === 'Iroh, Tea Master' ? 'iroh'
    : name === 'Unlucky Cabbage Merchant' ? 'merchant-search' : null;
  if (!mode || !op.effects?.some(effect => effect.mode === mode)) return null;

  let checks = 0;
  const equal = (actual, expected, detail) => {
    assert.equal(actual, expected, name + ' ' + detail);
    checks++;
  };
  for (const accept of [true, false]) {
    const f = h.gameFor(M, undefined, {ai: role === 'ai'});
    const {game, a, b} = f;
    h.assertControllerRole(M, f, name);
    fund(a);
    const land = put(M, a, 'Forest');
    const card = await source(M, f, name, h.resolveAll);
    const foods = game.bf().filter(c => c.isToken && c.hasSub('Food') && c.ctrl === a);
    equal(foods.length, 1, 'creates exactly one Food');
    const food = foods[0];
    let asked = false;
    choose(a, q => {
      if (q.type === 'chooseTargets') {
        const target = [b, food].find(c => q.candidates.includes(c));
        if (target) return {...q, candidates: [target], min: 1, max: 1};
      }
      if (q.type === 'chooseOption' && q.options.some(o => o.key === 'yes')) {
        asked = true;
        return {...q, options: q.options.filter(o => o.key === (accept ? 'yes' : 'no'))};
      }
      if (q.type === 'chooseCards' && q.from.includes(land)) {
        return {...q, from: [land], min: 1, max: 1};
      }
      return null;
    });
    if (mode === 'iroh') {
      game.phase = 'combat';
      game.step = 'beginCombat';
      await game.emit('beginCombat', {player: a});
      await h.resolveAll(game);
      equal(food.owner === a, true, 'Food ownership');
      equal(food.ctrl === (accept ? b : a), true, 'Food control');
      const allies = game.bf().filter(c => c.isToken && c.hasSub('Ally') && c.ctrl === a);
      equal(allies.length, accept ? 1 : 0, 'Ally creation follows a successful gift');
      if (accept) {
        equal(allies[0].colors.includes('W'), true, 'white Ally');
        equal(allies[0].counters['+1/+1'], 1, 'one counter for the donated permanent');
        equal(allies[0].power, 2, 'Ally power');
        equal(allies[0].toughness, 2, 'Ally toughness');
      }
    } else {
      const life = a.life;
      await activate(f, food, h.resolveAll);
      equal(food.zone, 'ceased', 'Food sacrifice');
      equal(a.life, life + 3, 'Food life gain');
      equal(card.zone, accept ? 'library' : 'battlefield', 'Merchant returns only on search');
      equal(land.zone, accept ? 'battlefield' : 'library', 'basic land after search');
      if (accept) equal(land.tapped, true, 'basic land enters tapped');
    }
    equal(asked, true, 'optional trigger offered');
  }
  return checks;
}
