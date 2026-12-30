// Pure functions shared by the static guides, trainer and in-browser worker.
// Tags flag text visible in this build. They are intentionally conservative.
const colors = 'WUBRG';
const sum = list => list.reduce((n, x) => n + x, 0);
const caps = xs => [...new Set(xs)].join('');
const clamp = (lo, hi, x) => Math.max(lo, Math.min(hi, x));
const pips = cost => [...String(cost || '').matchAll(/\{([WUBRGC])\}/g)].map(m => m[1]);

export function drawOdds(size, hits, draws, minimum = 1) {
  if (![size, hits, draws, minimum].every(Number.isSafeInteger) || size < 1 || size > 1000 || hits < 0
    || hits > size || draws < 0 || draws > size || minimum < 0) throw new RangeError('Check library size, hits, draws and target.');
  if (!minimum) return 1;
  if (minimum > Math.min(hits, draws)) return 0;
  // Probability of 0 ... minimum successes. The last bucket includes all
  // larger counts. This avoids factorial overflow and subtractive cancellation.
  const p = Array(minimum + 1).fill(0);
  p[0] = 1;
  for (let i = 0; i < draws; i++) {
    for (let n = Math.min(i, minimum - 1); n >= 0; n--) {
      const won = p[n] * Math.max(0, hits - n) / (size - i);
      p[n] -= won;
      p[n + 1] += won;
    }
  }
  return clamp(0, 1, p[minimum]);
}
export function landWindow(size, lands, draws = 7) {
  const two = drawOdds(size, lands, draws, 2), five = drawOdds(size, lands, draws, 5);
  return [1 - two, clamp(0, 1, two - five), five];
}
export function minimumSources(size, draws, count, goal) {
  if (!Number.isFinite(goal) || goal <= 0 || goal > 1) throw new RangeError('Use a probability above 0 and at most 100%.');
  if (count > draws) return null;
  let lo = 0, hi = size;
  while (lo < hi) {
    const n = Math.floor((lo + hi) / 2);
    if (drawOdds(size, n, draws, count) + 1e-12 >= goal) hi = n;
    else lo = n + 1;
  }
  return lo;
}

export function summarizeCard(U, name) {
  const c = U.DEFS[name];
  if (!c) throw new Error('Unknown card in this build: ' + name);
  const land = c.types.includes('Land');
  const oracle = c.oracle || '';
  const mv = land ? null : U.mv(c.cost || '');
  const flags = [];
  const permanent = c.types.some(t => ['Artifact','Enchantment','Creature'].includes(t));
  if (!land && ((permanent && (c.mana?.produce || /\badd (?:\{|one mana|two mana|an amount)/i.test(oracle)))
    || /search your library for [^.]*land [^.]*put [^.]*onto the battlefield|you may play an additional land/i.test(oracle))) flags.push('ramp');
  if (!land && /\bdraw (?:a|an|one|two|three|four|five|x|that many|cards)\b/i.test(oracle)) flags.push('draw');
  if (!land && /\b(?:exile|destroy) (?:up to [\w ]+ )?(?:target|all|each)|counter target (?:spell|noncreature|creature|activated|artifact|instant|enchantment)|deals? [^.]{1,45}damage to (?:any target|target creature|each creature)|return target (?:nonland permanent|creature)/i.test(oracle)) flags.push('answers');
  if (c.types.includes('Creature')) flags.push('creature');
  let sources = [];
  if (land) {
    sources = [...(c.producesColors || []), ...Object.keys(c.mana?.produce?.[0] || {})];
    if (/add (?:one mana|two mana|a mana) of any color/i.test(oracle)) sources.push(...colors);
    for (const m of oracle.matchAll(/\badd (\{[WUBRGC]\}(?:(?:, | or |, or )\{[WUBRGC]\})*)/gi)) sources.push(...pips(m[1]));
    if (/enters (?:the battlefield )?tapped\b/i.test(oracle)) flags.push('tapped');
  }
  const image = U.cardImageURL(name);
  return { name, mv, cost:c.cost || '', flags, sources:caps(sources.filter(c => 'WUBRGC'.includes(c))),
    image:image.startsWith('./assets/cards/') ? image.slice(1) : '' };
}

export function describeList(U, name, commanders, map = new Map()) {
  const pending = [...commanders];
  const all = [], library = [];
  for (const { name: card, n } of U.DECKS[name].cards) {
    if (!map.has(card)) map.set(card, summarizeCard(U, card));
    const info = map.get(card);
    for (let i = 0; i < n; i++) {
      all.push(info);
      const leader = pending.indexOf(card);
      if (leader === -1) library.push(info);
      else pending.splice(leader, 1);
    }
  }
  if (all.length !== 100 || pending.length || !commanders.length) throw new Error('Expected a complete Commander list for ' + name);
  const identity = [...colors].filter(color => commanders.some(c => U.cardColorIdentity(U.DEFS[c]).includes(color))).join('') || 'C';
  return { name, leaders:commanders, identity, all, library };
}

export function examine({ all, library, identity }) {
  const spells = all.filter(c => c.mv !== null);
  const lands = library.filter(c => c.mv === null);
  const byRole = key => library.filter(c => c.flags.includes(key));
  const counts = Object.fromEntries(['ramp','draw','answers','creature','tapped'].map(key => [key, byRole(key).length]));
  const curve = Array(8).fill(0);
  for (const spell of spells) curve[clamp(0, 7, Math.floor(spell.mv))]++;
  const early = library.filter(c => c.mv !== null && c.mv <= 2 && c.cost && !c.cost.includes('{X}')).length;
  const cheapRamp = byRole('ramp').filter(c => c.mv <= 2).length;
  const sourceCounts = [...identity].map(color => ({
    color, sources:lands.filter(c => c.sources.includes(color)).length,
    pips:sum(spells.map(c => pips(c.cost).filter(c => c === color).length)),
  }));
  const avg = sum(spells.map(c => c.mv)) / Math.max(1, spells.length);
  const odds = landWindow(library.length, lands.length);
  // Each test earns a point. Keep 10 as the maximum and 1 as the floor.
  const checks = [
    ['Opening hands', 'At least 70% with two to four lands', odds[1] >= .70],
    ['Land depth', 'At least 75% to see three lands in ten cards', drawOdds(library.length, lands.length, 10, 3) >= .75],
    ['Early plays', 'At least 14 non-X spells at mana value two or less in the library', early >= 14],
    ['Curve', 'Average spell mana value at most 3.5', avg <= 3.5],
    ['Acceleration', 'At least eight ramp signals', counts.ramp >= 8],
    ['Early ramp', 'At least four ramp signals at mana value two or less', cheapRamp >= 4],
    ['Card access', 'At least seven draw signals', counts.draw >= 7],
    ['Interaction', 'At least eight answer signals', counts.answers >= 8],
    ['Cheap interaction', 'At least three answers at mana value two or less', byRole('answers').filter(c => c.mv <= 2).length >= 3],
  ];
  const score = 1 + checks.filter(c => c[2]).length;
  const ideas = [];
  const add = (title, text) => ideas.push({ title, text });
  const high = library.filter(c => c.mv >= 5 && !c.flags.includes('ramp')).sort((a,b) => b.mv-a.mv)[0];
  const cut = high ? ' Check how often ' + high.name + ' stays stranded before choosing a cut.' : '';
  if (lands.length < 35) add('Protect the third land drop', 'Try ' + (35 - lands.length) + ' more land slots as a first test. Recheck the chance of three lands in ten cards.' + cut);
  if (lands.length > 40) add('Test one fewer land', 'If the list has no land payoff, compare a cycling land or a cheap draw effect against a basic land. Keep your color sources in view.');
  if (counts.tapped >= 10) add('Check the first two turns', counts.tapped + ' lands mention entering tapped, including conditional lands. Test replacing one that most often delays your first spell with an on-color basic.');
  const light = sourceCounts.filter(s => s.pips > 4 && s.sources < 12).sort((a,b) => a.sources-b.sources)[0];
  if (light) add('Check ' + light.color + ' sources', 'The list shows ' + light.pips + ' fixed ' + light.color + ' symbols but only ' + light.sources + ' indicated land sources. Count fetches and conditional sources before changing a land.');
  if (counts.ramp < 8 || cheapRamp < 4) add('Test earlier mana', 'Found ' + counts.ramp + ' ramp signals, including ' + cheapRamp + ' at two mana or less. Try one more two-mana source and track your commander’s first turn in play.' + cut);
  if (counts.draw < 7) add('Keep a second wave', 'Only ' + counts.draw + ' cards signal a draw effect. Try a repeatable draw engine, then check the size of your hand after the first board wipe.');
  if (counts.answers < 8) add('Reserve a response', 'Found ' + counts.answers + ' potential answers. Test one cheap instant that handles a threat your creatures cannot block. Leave the mana for it open once.');
  if (early < 14 || avg > 3.5) add('Lower the first play', 'You have ' + early + ' low-cost, non-X spells outside the command zone. Compare a two-mana play with a five-mana option.' + cut);
  if (!ideas.length) add('Test a slow hand', 'Keep a two-land hand in the trainer. Check which color or cheap play you need before turn three and repeat after one swap.');
  return { lands:lands.length, spells:spells.length, size:library.length, counts, curve, avg, early, cheapRamp, sourceCounts, odds, score, checks, ideas };
}

// Check printed colored symbols against distinct land cards. A flexible land
// cannot supply two colors at once. Special payments and timing need review.
function covered(spell, lands) {
  const need = pips(spell.cost);
  const assign = (i, cards) => i === need.length || cards.some((c,j) =>
    c.sources.includes(need[i]) && assign(i+1, cards.filter((_,k) => k !== j)));
  return spell.mv <= lands.length && assign(0, lands);
}
export function studyHand(hand, library) {
  const lands = hand.filter(c => c.mv === null);
  const early = hand.filter(c => c.mv !== null && c.mv <= 3 && c.cost && !c.cost.includes('{X}')).sort((a,b) => a.mv-b.mv);
  const matches = early.filter(c => covered(c, lands));
  const untapped = lands.filter(c => !c.flags.includes('tapped'));
  const left = library.filter(c => c.mv === null).length - lands.length;
  const unknown = library.length - hand.length;
  const odds = drawOdds(unknown, left, 3, 1);
  const reasons = [];
  const n = lands.length, first = matches[0];
  const advice = n < 2 || n > 5 || n === 2 && !first ? 'Mulligan' : n >= 3 && n <= 4 && first ? 'Keep' : 'Close call';
  reasons.push(n + (n === 1 ? ' land' : ' lands') + ' in the opener. ' + Math.round(odds * 100) + '% to draw at least one land in the next three cards if you keep.');
  if (first) reasons.push(first.name + ' fits the printed mana value and fixed color symbols of the lands shown. Check timing and any additional costs.');
  else if (early.length) reasons.push('Check the colors and cost of ' + early[0].name + '. The lands shown alone do not cover an early spell in this estimate.');
  else reasons.push('There is no fixed-cost spell at three mana or less. Look for a way to develop before turn four.');
  if (n && untapped.length < n) reasons.push('Read the entry condition on ' + lands.find(c => c.flags.includes('tapped')).name + ' before planning the first land drop.');
  if (n > 4) reasons.push('With few spells, decide how you will refill your hand.');
  return { advice, reasons, odds, left, unknown, lands:n, plays:matches.map(c => c.name) };
}

export function exclusionReason(row) {
  if (row.skipped) return 'Skipped';
  if (row.error) return 'Engine error';
  if (row.limited || !Number.isInteger(row.turns) || row.turns <= 0 || row.turns >= 200) return 'Incomplete';
  if (row.fallback) return 'Bot fallback';
  return row.winner ? null : 'Draw';
}

export function statsForBatch(rows, deck) {
  const complete = rows.filter(row => !exclusionReason(row));
  const wins = complete.filter(row => row.winner === deck).length;
  const n = complete.length;
  const p = n ? wins / n : 0, z = 1.96, k = n ? z*z/n : 0;
  const center = (p + k/2) / (1+k);
  const margin = n ? z * Math.sqrt((p*(1-p) + k/4) / n) / (1+k) : 0;
  return { n, wins, excluded:rows.length - n, rate:n ? p : null, interval:n ? [clamp(0,1,center-margin),clamp(0,1,center+margin)] : null,
    turns: n ? sum(complete.map(r => r.turns)) / n : null };
}
