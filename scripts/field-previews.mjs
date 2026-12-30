// Descriptive copy for the local social previews, keyed by canonical path.
// No invites, player names, saved positions or challenge solutions appear.
import {films} from './field-videos.mjs';
import {previewFile} from './field-layout.mjs';
const pages = {
  decks:[31,'Find your next precon','180 deck guides with playable opening hands','Choose a deck'],
  compare:[35,'Compare two precons','Mana curves, shared cards and opening hands','Deck comparison'],
  videos:[32,'Learn from a real turn','12 English videos with captions and transcripts','Watch and play'],
  tools:[33,'Deck Doctor','Check your mana. Try one change. Play the new list.','Deck tools'],
  'tools/mulligan-trainer':[28,'Would you keep this hand?','Practice a mulligan with a precon or your own list.','Mulligan Trainer'],
  'tools/commander-power-level':[30,'How fast is your deck?','See which of nine checks your Commander list passes.','Power level estimate'],
  'tools/benchmark':[34,'Run a four-bot match','Change a single opponent or replay the same seed.','Deck Benchmark'],
  'tools/mana-base-calculator':[35,'Will you hit your colors?','Test land counts and the odds of a second source.','Mana base calculator'],
  'tools/draw-probability':[36,'What are the odds?','Choose the number of outs and the draws left to find them.','Draw probability'],
  learn:[37,'One decision at a time','From your first precon to holding up removal.','Commander lessons'],
  'learn/commander-game-length':[3,'How long is a game?','900 Commander simulations with 180 decks. Explore one lineup at a time.','MTG Pod research'],
  'learn/glossary':[28,'A Commander glossary','Find a rule and see it in play.','Quick reference'],
  'learn/best-commander-precons-for-beginners':[32,'Pick a first precon','Start with a game plan that sounds like fun.','New to Commander'],
  'learn/playtest-commander-deck-online':[33,'How to test a deck','Change one card, keep the matchup and try again.','Deckbuilding'],
  'learn/when-to-cast-removal':[29,'Use removal now or wait?','Decide what you need to stop before you spend a card.','Table decisions'],
  'learn/commander-simulator-with-ai-opponents':[31,'Reproduce an AI match','Four precons, one seed and a result you can check.','Playtesting'],
  challenges:[32,'Can you beat the AI?','One shared opening. Three rivals. A new game every day.','Daily pod'],
  'challenges/what-would-you-play':[31,'What would you play?','Three lands. Two artifacts. Pick a first move.','Opening puzzle'],
  'challenges/can-you-beat-the-ai':[29,'Three games against AI','Try each objective with a different plan.','Commander challenge'],
  news:[34,'What’s new in MTG Pod','Saved positions, deck checks and a challenge for a friend.','Release notes'],
  roadmap:[36,'What comes next?','See what you can play and what is still in testing.','Public roadmap'],
  press:[31,'Record a playable demo','Get a creator kit, five clips and a hand viewers can try.','Press and creators'],
  privacy:[28,'Your games and your data','Control optional counts, public scores and local history.','Player privacy'],
};
export function previewData({decks,pairs}) {
  const item=(path,d,heading,detail,tag,footer) => ({
    slug:'page-'+path.slice(1,-1).replaceAll('/','--'),path,file:previewFile(path),art:d.art,
    heading,detail,tag,footer,
  });
  return [
    ...Object.entries(pages).map(([route,[i,heading,detail,tag]])=>item('/'+route+'/',decks[i],heading,detail,tag,'MTG Pod')),
    ...pairs.map(({url,a,b,question})=>item(url,a,a.name+' vs '+b.name,question,'Head to head','Deck comparison')),
    ...films.map((f,i)=>item(f.path,decks[[31,30,31,33,35,31,32,31,28,32,31,31][i]],f.title,
      f.series || 'Watch the lesson, then try it at the table.','Watch and play',Math.round(f.duration)+' sec · English CC')),
  ];
}
