import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const U = {};
for (const name of ['match-timeline', 'table-compass']) {
  vm.runInNewContext(readFileSync(new URL('../src/modules/'+name+'.js', import.meta.url),'utf8'), {MTG:U});
}
const plain = x => JSON.parse(JSON.stringify(x));
const secret = () => { throw Error('read a private zone or a concealed name'); };
function fixture() {
  const players = ['A','B','C','D'].map((name, i) => ({
    name, idx:i+9, life:40, poison:0, lost:false, commanderDamage:{},
    commanders:[{iid:100+i,name:'Leader '+name, zone:'command'}],
    get hand(){return secret();}, get library(){return secret();}, get deck(){return secret();},
  }));
  const battlefield = [];
  const game = {players, turnNo:12, turnPlayer:players[1], bf:()=>battlefield, byIid:secret, houseRules:{}};
  const put = (owner, properties = {}) => {
    const card = {iid:battlefield.length+1, zoneVersion:1, ctrl:owner, name:'Bird',
      power:3, toughness:2, is:k=>k==='Creature', kw:k=>k==='flying', ...properties};
    battlefield.push(card);
    return card;
  };
  return {game, put, players, me:players[2]};
}

test('untapped power uses the live characteristics, without treating it as legal combat damage', () => {
  const {game,players,me,put} = fixture();
  const a = put(me, {sick:true});
  put(me, {name:'Big', tapped:true, power:7});
  put(me, {name:'Tree', power:1, is:k=>k==='Land'||k==='Creature', kw:k=>k==='reach'});
  put(me, {name:'Land', tapped:true, is:k=>k==='Land'});
  put(me, {name:'Phased', power:300, phasedOut:true});
  put(players[1], {name:'Other'});
  const result = U.tableCompassSnapshot(game,me);
  assert.equal(result.viewer,2);
  const seat = result.seats[result.viewer];
  assert.deepEqual([seat.name,seat.active,seat.creatures,seat.untapped,seat.power,seat.lands,seat.openLands],
    ['You',false,3,2,4,2,1]);
  assert.deepEqual(plain(seat.army.map(x=>[x.name,x.keywords])),[['Big',['flying']],['Bird',['flying']],['Tree',['reach']]]);
  assert.equal(result.seats[1].active,true);
  assert.equal(result.seats[1].power,3);
  a.ctrl = players[1]; a.name = 'Changed';
  assert.equal(seat.army[1].name,'Bird');
  assert.equal(U.tableCompassSnapshot(game,me).seats[1].creatures,2);
});

test('concealed identities are never queried in Solo or Live and cannot leak into returned text', () => {
  const {game,players,me,put} = fixture();
  for (const secretFlags of [{faceDown:true},{presentation:{hidden:true}}]) {
    const card = put(players[1], {...secretFlags, meta:{faceDownDef:{name:'Secret title'}}});
    Object.defineProperty(card,'name',{get:secret});
  }
  for (const [i,zone] of ['hand','library','unknown'].entries()) {
    players[i].commanders = [{iid:101+i,zone,get name(){return secret();}}];
  }
  game.onlinePresentation = true;
  const result = U.tableCompassSnapshot(game,me);
  assert.ok(result.seats[1].army.every(c=>c.concealed && c.name==='Face-down creature'));
  assert.equal(result.seats[1].power,6);
  assert.doesNotMatch(JSON.stringify(result), /Secret title|faceDownDef|library|hand/);
});

test('separate partners, stolen commanders, damage to their own seat, and unknown sources keep their own totals', () => {
  const {game,players,me} = fixture();
  const [a,b] = players;
  a.commanders.push({iid:120, name:'Partner',ctrl:b});
  me.commanderDamage = {100:11,120:10,101:13,999:2};
  a.commanderDamage = {120:4};
  b.commanderDamage = {100:17};
  const snap = () => U.tableCompassSnapshot(game,me);
  const used = U.tableCompassDamage(snap(),2);
  assert.deepEqual(plain(used.map(x=>[x.other,x.total])),[[1,13],[0,11],[0,10],[-1,2]]);
  const dealt = U.tableCompassDamage(snap(),0,true);
  assert.deepEqual(plain(dealt.map(x=>[x.other,x.total])),[[1,17],[2,11],[2,10],[0,4]]);
  assert.equal(dealt[2].parts[0].name,'Partner');
  game.houseRules.sumPartnerDamage = true;
  const combined = U.tableCompassDamage(snap(),2);
  assert.deepEqual(plain(combined.map(x=>x.total)),[21,13,2]);
  assert.deepEqual(plain(combined[0].parts),[{name:'Leader A', amount:11},{name:'Partner', amount:10}]);
  assert.equal(U.tableCompassDamage(snap(),0,true)[0].total,21);
  assert.equal(me.commanderDamage[100],11);
});

test('Standard does not expose Commander gauges or read any Commander-only fields', () => {
  const {game,me,players} = fixture();
  game.format='standard';
  game.houseRules.sumPartnerDamage=true;
  for (const p of players) for (const key of ['commanders','commanderDamage']) Object.defineProperty(p,key,{get:secret});
  players[1].poison=9;
  players[3].lost=true;
  const snapshot=U.tableCompassSnapshot(game,me);
  assert.equal(snapshot.combined,false);
  assert.equal(snapshot.seats[1].poison,9);
  assert.equal(snapshot.seats[3].out,true);
  assert.deepEqual(plain(U.tableCompassDamage(snapshot,0)),[]);
});

test('life changes require a preceding turn from the same observed session', () => {
  const {game,me} = fixture();
  const observe = () => U.tableCompassSnapshot(game,me,U.tableHistory(game).at(-2)).seats[2];
  assert.equal(observe().change,null);
  game.turnNo++;
  U.trackTableTurn(game,true);
  me.life-=7;
  assert.equal(observe().change,-7);
  me.life+=9;
  assert.equal(observe().change,2);
  game.turnNo+=2;
  assert.equal(observe().change,null);
  game.turnNo=2;
  assert.equal(observe().change,null);
});
