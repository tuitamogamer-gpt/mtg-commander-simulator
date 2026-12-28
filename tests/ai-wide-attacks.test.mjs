import test from 'node:test';
import assert from 'node:assert/strict';
import {loadStartupEngine} from './helpers/load-engine.mjs';

const {MTG:U,sandbox}=loadStartupEngine();
function board(n=2){
  const game=new U.Game({seed:534327,paced:false});
  const [player,...opponents]=Array.from({length:n},(_,i)=>{
    const p=game.addPlayer('Team '+i,{name:'Deck '+i,cards:[]},null,true);
    p.controller=new U.AIController(p,{difficulty:'normal',style:'balanced'});
    p.life=28;
    return p;
  });
  game.turnNo=34;
  game.phase='main1';
  game.turnPlayer=player;
  const eligible=Array.from({length:28},()=>{
    const card=new U.CardInst({name:'Scout',types:['Creature'],subtypes:[],super:[],
      power:1,toughness:1,cost:'{1}',kws:[],abilities:[],oracle:''},player);
    card.zone='battlefield';
    card.sick=false;
    game.battlefield.push(card);
    return card;
  });
  game.recalc();
  const question={type:'attackers',player,eligible,opponents,forced:[]};
  const plans=()=>U.generateLegalActions(U.createBotPlayerView(game,player.idx,question));
  return {game,player,eligible,opponents,question,plans};
}

test('a wide-board finish has the same forecast when a clock tick takes a second',()=>{
  const {plans}=board();
  const summary=()=>Array.from(plans(),a=>[a.assignments.map(pair=>pair.card.iid).join(','),a._survivalScore]);
  let clock=0;
  try{
    sandbox.Date=class extends Date{static now(){return 0;}};
    const first=summary();
    sandbox.Date=class extends Date{static now(){clock+=1000;return clock;}};
    assert.deepEqual(summary(),first);
    assert.ok(first.some(([cards,score])=>cards.split(',').length===28&&score===1_000_000));
    assert.ok(first.some(([cards])=>!cards));
    assert.ok(first.length<=6);
  }finally{delete sandbox.Date;}
});

test('a crowded pod keeps an all-out plan against each rival and a legal reserve',()=>{
  const {plans,eligible,opponents,question}=board(4);
  const rows=plans();
  assert.ok(rows.length<=6);
  assert.ok(rows.some(r=>!r.assignments.length));
  for(const target of opponents)assert.ok(rows.some(r=>r.assignments.length===eligible.length &&
    r.assignments.every(a=>a.target===target)),target.name);
  question.forced=[eligible[3]];
  eligible[3].cur.attackGroupRestrictions=[cards=>cards.length>1];
  for(const row of plans()){
    assert.ok(row.assignments.some(a=>a.card===eligible[3]));
    assert.ok(row.assignments.length>1);
  }
});
