// Keep the current run and its roll of finished runs in one local write.
// A second tab may have advanced or replaced the run since the last view.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
(function (U) {
  const G = U.StandardGauntlet;
  const key = owner => 'mtgStandard.v1.gauntlet:' + owner;
  const changed = 'The Gauntlet changed in another tab. Open Gauntlet again to see your latest run.';
  const full = 'Could not save your Gauntlet. Check browser storage and try again.';

  function read(owner) {
    const data = U.readPreference(key(owner), null);
    const run = G.restore(data?.run);
    const history = Array.isArray(data?.history) ? data.history.filter(r =>
      typeof r?.name === 'string' && ['easy','normal','hard'].includes(r.difficulty) &&
      [1,3].includes(r.bestOf) && Number.isSafeInteger(r.finishedAt) && Number.isFinite(+new Date(r.finishedAt)) &&
      Number.isInteger(r.wins) && Number.isInteger(r.losses) &&
      (r.wins === 5 ? [0,1].includes(r.losses) : r.wins >= 0 && r.wins < 5 && r.losses === 2)
    ).slice(0,20) : [];
    return {run, history, invalid: !!data?.run && !run};
  }

  function save(owner, run, history) {
    if (!U.writePreference(key(owner), {run,history})) throw new Error(full);
  }

  function current(owner, previous) {
    const slot = read(owner);
    const r = slot.run;
    if (r?.id !== previous?.id || r?.wins !== previous?.wins || r?.losses !== previous?.losses ||
        r?.draws !== previous?.draws || r?.checkpoint?.games.length !== previous?.checkpoint?.games.length)
      throw new Error(changed);
    return slot;
  }

  function enter(owner, run) {
    const slot = read(owner);
    if (slot.run?.phase === 'active') throw new Error(changed);
    save(owner, run, slot.history);
  }
  function abandon(owner, run) {
    const slot = current(owner,run);
    save(owner, null, slot.history);
  }
  function record(match) {
    const {run,history} = read(match.owner);
    if (!run || !G.record(run,match)) throw new Error(changed);
    if (run.phase !== 'active') {
      const {wins,losses,difficulty,bestOf,finishedAt} = run;
      history.unshift({name:run.human.name,wins,losses,difficulty,bestOf,finishedAt});
      history.length = Math.min(history.length,20);
    }
    save(match.owner,run,history);
    return run;
  }
  U.StandardGauntletStore = {read, current, enter, abandon, record};
})(MTG);
