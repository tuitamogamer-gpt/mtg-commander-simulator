import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { loadEngine } from './helpers/load-engine.mjs';
const M = loadEngine();

function position() {
  const events = [];
  const g = new M.Game({seed: 42, paced: false, onEvent:e=>events.push(e)});
  g.pace = async () => {};
  const controller = {decide:async (_g, q) => {
    if (q.type === 'chooseCards') return q.from.slice(0,q.min || 0);
    if (q.type === 'chooseTargets') return q.candidates.slice(0,q.min || 0);
    if (q.type === 'chooseOption') return q.options[0]?.key;
    if (q.type === 'orderTriggers') return q.triggers;
    return null;
  }};
  const enemy = g.addPlayer('Rival', {name:'Attack'},controller,false);
  const you = g.addPlayer('You', {name:'Defense'},controller,false);
  g.turnPlayer = enemy; g.turnNo = 7; g.phase='combat';
  const put = (name,owner) => {
    const c = new M.CardInst(M.DEFS[name],owner);
    c.zone = 'battlefield'; c.sick = false; g.battlefield.push(c);
    return c;
  };
  return {g,enemy,you,put,events};
}
for (const [i, puzzle] of M.combatLessons.entries()) {
  test('Combat Lab ' + (i + 1) + ' — every choice matches the real damage steps', async () => {
    for (const c of [...puzzle.attackers,puzzle.blocker]) {
      assert.ok(existsSync(new URL('../assets/cards/' + c.image + '.webp',import.meta.url)));
      assert.equal(c.stats,M.DEFS[c.name].power+'/'+M.DEFS[c.name].toughness);
    }
    let survivors = 0;
    for (const [block, life] of puzzle.after.entries()) {
      const {g,enemy,you,put} = position();
      you.life = puzzle.life;
      const attackers = puzzle.attackers.map(a => put(a.name,enemy));
      const guard = put(puzzle.blocker.name,you);
      if (puzzle.commander) {
        const leader = attackers[puzzle.commanderIndex];
        leader.commander = true; enemy.commanders = [leader]; you.commanderDamage[leader.iid] = puzzle.commander;
      }
      for (const c of attackers) {c.attacking = you; c.blockedBy = []; c.wasBlocked = false;}
      g.combat = {attackers}; g.recalc();
      assert.ok(g.canBlock(guard,attackers[block]), 'Legal block of ' + attackers[block].name);
      attackers[block].blockedBy = [guard]; attackers[block].wasBlocked = true; guard.blocking = attackers[block].iid;
      if (attackers.some(c=>c.kw('first strike') || c.kw('double strike'))) await g.combatDamage(enemy,'first');
      if (!you.lost && !g.gameOver) await g.combatDamage(enemy,'normal');
      assert.equal(you.life,life,'Life after blocking ' + attackers[block].name);
      const alive = life > 0 && (!puzzle.commander || puzzle.commanderIndex === block);
      assert.equal(!you.lost, alive);
      if (alive) survivors++;
    }
    assert.equal(survivors,1);
  });
}
test('Only creatures assigning damage move. A first-striking guard charges a normal attacker.',async()=>{
  const {g,enemy,you,put,events}=position();
  const normal = put('Sun Titan',enemy), guard = put('Knight of the White Orchid',you);
  const stopped = put('Burnished Hart',enemy), open = put('Wood Elves',enemy);
  const attackers = [normal,stopped,open];
  for (const c of attackers) {c.attacking=you;c.blockedBy=[];c.wasBlocked=c!==open;}
  guard.blocking = normal.iid; normal.blockedBy = [guard]; g.combat = {attackers};g.recalc();
  const flights = () => M.combatFlights(events.filter(e=>e.kind==='combatClash').at(-1));
  await g.combatDamage(enemy,'first');
  assert.equal(flights().length,1);
  assert.equal(flights()[0].card,guard);
  assert.equal(flights()[0].targets[0],normal);
  await g.combatDamage(enemy,'normal');
  assert.deepEqual(Array.from(flights(),r=>r.card.iid),[normal.iid,open.iid]);
  assert.equal(flights()[1].target,you);
});
