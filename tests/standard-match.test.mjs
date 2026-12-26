import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEngine} from './helpers/load-engine.mjs';

const U = loadEngine();
await U.ensureFullCatalog();
U.installStandardCards();
const {StandardMatch: M, StandardDecks: D} = U;
const [human, opponent] = D.presets;
const duel = (bestOf = 3, toss = 0.1) => M.create({human,opponent,bestOf,difficulty:'hard'}, () => toss);

test('a best-of-three match counts games once, keeps draws and lets the previous loser choose', () => {
  const series = duel();
  assert.equal(M.record(series),null);
  assert.equal(M.begin(series,false),1);
  assert.throws(()=>M.begin(series));
  assert.ok(M.finish(series,null,50));
  assert.equal(series.chooser,0);
  assert.equal(M.finish(series,1,50),false);
  assert.equal(M.record(series),null);
  for (const [winner,first] of [[0,0],[1,1],[0,0]]) {
    M.board(series,series.decks[0]);
    assert.equal(M.begin(series),first);
    assert.ok(M.finish(series,winner,12));
  }
  assert.equal(series.phase,'complete');
  assert.equal(series.games.length,4);
  assert.equal(series.scores.join('-'),'2-1');
  assert.throws(()=>M.board(series,human));
  const result = M.record(series);
  assert.equal(result.result,'win');
  assert.equal(result.draws,1);
  assert.equal(result.difficulty,'hard');
  assert.equal(JSON.stringify(result).includes('sideboard'),false);
});

test('between games only the registered pool can move and the original lists survive a rematch', () => {
  const series = duel(3,0.8);
  assert.equal(M.begin(series),1);
  M.finish(series,1,10);
  const original = D.exportText(series.original[0]);
  const bad = structuredClone(human);
  bad.cards.push({name:'Island',n:1});
  assert.throws(()=>M.board(series,bad),/original/);
  assert.throws(()=>M.board(series,{...human,cards:[]}),/60/);
  assert.equal(series.phase,'sideboard');
  const swapped = structuredClone(human);
  swapped.cards[0].n--;
  swapped.sideboard.push({name:swapped.cards[0].name,n:1});
  swapped.sideboard[0].n--;
  swapped.cards.push({name:swapped.sideboard[0].name,n:1});
  M.board(series,swapped);
  assert.ok(D.samePool(series.original[0],series.decks[0]));
  assert.notEqual(D.exportText(series.decks[0]),original);
  assert.equal(D.exportText(series.original[0]),original);
  assert.equal(D.exportText(human),original);
});

test('single games close immediately and statistics distinguish matches, games and difficulty', () => {
  const history = [0,1,1,null].map((winner,i)=>{
    const match = duel(1);
    if (i===0) match.difficulty = 'easy';
    M.begin(match);
    M.finish(match,winner,10);
    assert.equal(match.phase,'complete');
    return M.record(match);
  });
  const [group] = M.stats(history,human.id);
  assert.equal(group.matches,4);
  assert.equal(group.win,1);
  assert.equal(group.gamesLost,2);
  assert.equal(group.draw,1);
  assert.equal(M.stats(history,human.id,1,'hard')[0].matches,3);
  assert.equal(M.stats(history,human.id,3).length,0);
  assert.equal(M.stats(history,opponent.id).length,0);
});

test('Standard newGame validates both seats, keeps mirrored decks separate, and never starts Live', () => {
  const base = {format:'standard', standardDecks:[human,human], startingPlayerIndex:1, seed:6, paced:false, difficulty:'normal'};
  const game = U.newGame({...base, diplomacyEnabled:true});
  assert.equal(game.players[0].deckName,game.players[1].deckName);
  assert.notEqual(game.players[0].deck,game.players[1].deck);
  assert.equal(game.startingPlayerIndex,1);
  assert.equal(game.players[0].life,20);
  assert.equal(game.players[1].command.length,0);
  assert.equal(!!game.diplomacy?.enabled,false);
  assert.throws(()=>U.newGame({...base,remoteHumans:[{}]}),/Solo/);
  assert.throws(()=>U.newGame({...base,standardDecks:[human]}),/two/);
  assert.throws(()=>U.newGame({...base,standardDecks:[human,{cards:[]}]}),/60/);
});
