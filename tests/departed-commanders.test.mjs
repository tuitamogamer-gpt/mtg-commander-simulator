import test from 'node:test';
import assert from 'node:assert/strict';
import {loadStartupEngine} from './helpers/load-engine.mjs';

const {MTG:U}=loadStartupEngine();
const json=data=>JSON.parse(JSON.stringify(data));

async function fixture(sumPartnerDamage) {
  const options={humanDeck:'Turtle Power',aiDecks:['Quick Draw','Jeskai Striker'],aiStyles:['balanced','balanced'],
    seed:5678, sumPartnerDamage, paced:false};
  const game=U.newGame(options), owner=game.players.find(p=>p.deckName==='Turtle Power');
  const victim=game.players.find(p=>p!==owner);
  game.turnPlayer=victim;
  assert.equal(owner.commanders.length,2);
  const [a,b]=owner.commanders;
  victim.commanderDamage[a.iid]=7;victim.commanderDamage[b.iid]=3;
  a.cmdCasts=2;
  await game.playerLoses(owner,'conceded');
  const saved=json(U.captureGameState(game));
  assert.ok(saved);
  return {game,owner,victim,saved,restore:()=>U.restoreGameState(U.newGame(options),json(saved))};
}
for (const combined of [false,true]) {
  test('a saved elimination retains commander damage sources outside all live zones, combine='+combined,async()=>{
    const {game,owner,victim,saved,restore}=await fixture(combined);
    const before=U.tableCompassSnapshot(game,null).seats[victim.idx].incoming;
    const fresh=restore();
    const names=p=>Array.from(p.commanders,c=>[c.iid,c.name,c.cmdCasts]);
    const departed=fresh.players[owner.idx];
    assert.ok(departed.lost);
    assert.deepEqual(names(departed),names(owner));
    assert.equal(departed.command.length,0);
    for (const c of departed.commanders){
      assert.equal(c.zone,'ceased');
      assert.equal(c.owner,departed);
      assert.ok(fresh.byIid(c.iid)==null);
    }
    const after=U.tableCompassSnapshot(fresh,null).seats[victim.idx].incoming;
    assert.equal(after.length,combined?1:2);
    assert.deepEqual(json(after),json(before));
    assert.deepEqual(json(U.captureGameState(fresh)).players[owner.idx].departedCommanders,saved.players[owner.idx].departedCommanders);
    delete saved.players[owner.idx].departedCommanders;
    assert.equal(restore().players[owner.idx].commanders.length,0,'older saves still load');
  });
}
test('a departed commander cannot be attached to a surviving player or reuse a live object id',async()=>{
  const {owner,victim,saved,restore}=await fixture(false);
  const player=saved.players[owner.idx];
  saved.players[victim.idx].departedCommanders=player.departedCommanders;
  assert.throws(restore,/departed commander/);
  delete saved.players[victim.idx].departedCommanders;
  player.commanders[0]=player.departedCommanders[0].iid=saved.cards[0].iid;
  assert.throws(restore,/departed commander/);
});
