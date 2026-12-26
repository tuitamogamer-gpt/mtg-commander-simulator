// Opt-in catalog pass. Exercise every supported draft start with a reproducible
// seed and verify that each finished seat can be saved and restored.
import assert from 'node:assert/strict';
import {loadStartupEngine} from '../tests/helpers/load-engine.mjs';

const runtime = loadStartupEngine();
runtime.complete();
const U = runtime.MTG;
const D = U.soloDraft;
const summary = {full:0, upgrade:0, seats:0, rebuilt:0, retained:0};
const failures = [];
for (const mode of ['full','upgrade']) {
  const options = D.choices(mode);
  assert.ok(options.length > 0);
  for (const [i,{deck,commanders}] of options.entries()) {
    try {
      const seed = 92071+i;
      const table = D.create({source:deck.name,mode,seed});
      while (!table.complete) table.pick(table.recommend());
      const lists = D.review(table);
      assert.equal(lists.validations.length,4);
      for (const seat of lists.validations) {
        assert.equal(seat.ok,true);
        const restored = U.validateImportedDeckRecord(U.createImportedDeckRecord(seat));
        assert.equal(restored.ok,true);
        assert.equal(restored.summary.inputCards,100);
        assert.deepEqual(restored.commanders,seat.commanders);
        summary.seats++;
      }
      if (mode === 'full') {
        const selected = lists.deck.cards.filter(c=>!commanders.includes(c.name)).filter((_,index) => index%3===0);
        const rebuilt = U.deckWorkshop.build({commanders,seed,bracket:5,keep:selected});
        assert.equal(U.deckWorkshop.validate(rebuilt).ok,true);
        for (const card of selected) {
          assert.ok(rebuilt.cards.some(row => row.name===card.name && row.n>=card.n),card.name);
          summary.retained+=card.n;
        }
        summary.rebuilt++;
      }
      summary[mode]++;
    } catch (error) {
      failures.push({mode,source:deck.name,reason:error.message});
    }
  }
  console.log(mode,summary[mode] + '/' + options.length);
}
console.log(JSON.stringify({summary, failures},null,2));
assert.equal(failures.length,0);
