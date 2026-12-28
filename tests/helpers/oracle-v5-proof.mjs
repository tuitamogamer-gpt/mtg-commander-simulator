import {stageSpellsConditionV24} from './oracle-v24-spells-proof.mjs';
import {stageCommonCountV22,commonCountValueV22} from './oracle-v22-common-proof.mjs';
import {stageActivationSuffix} from './oracle-v8-activation-suffixes-proof.mjs';
import {stageCommonConditionV21} from './oracle-v21-common-proof.mjs';
import {stageSpellsConditionV21,stageSpellsCountV21,spellCountValueV21} from './oracle-v21-spells-proof.mjs';
import {stagePermanentConditionV20,stagePermanentCountV20,permanentCountValueV20,permanentTargetMatchesV20} from './oracle-v20-permanents-proof.mjs';
import {stageCostsConditionV20,stageCostsCountV20,costsCountValueV20} from './oracle-v20-costs-proof.mjs';
import {enterChosenColorSource} from './oracle-chosen-color-proof.mjs';
import {bindChosenType,wardPaymentProofV16} from './oracle-v16-proof.mjs';
import {combatExtraProof} from './oracle-v8-combat-restrictions-proof.mjs';
import assert from 'node:assert/strict';
import {proveOracleAwaken} from './oracle-v8-awaken-proof.mjs';
import {proveOracleMorphCost} from './oracle-v8-morph-cost-proof.mjs';
import {proveOracleEquipReduction} from './oracle-v8-equip-cost-proof.mjs';
import {proveOracleUpkeepCost} from './oracle-v8-upkeep-cost-proof.mjs';
import {proveOracleKeywordPayment} from './oracle-v8-keyword-payment-proof.mjs';
import {proveOracleEncore} from './oracle-v8-encore-proof.mjs';
import {proveOracleMiracle} from './oracle-v8-miracle-proof.mjs';
import {proveOracleZoneKeywordCost} from './oracle-v8-zone-keyword-cost-proof.mjs';
import {stageLiveCondition} from './oracle-v8-live-condition-proof.mjs';
import {permanentCountValue,stagePermanentCount} from './oracle-v8-permanent-count-proof.mjs';
import {stageEntryCastingRules,stageCastingRuleCondition,stageCastingRuleCount,castingRuleCountValue} from './oracle-v8-casting-rule-proof.mjs';
import { stageOracleCastingCosts, assertOracleCastingCostRecord, proveOracleAlternativeCastingCost, proveOracleCastingChoice } from './oracle-v8-casting-cost-proof.mjs';

export function stageFalseCondition(MTG,ctx,condition,source,helpers){
 if(condition?.kind==='any-grave-size-v20'){for(const player of ctx.game.players)while(player.graveyard.length>=condition.min){const card=player.graveyard.pop();card.zone='exile';player.exile.push(card);}return;}
 if(stageSpellsConditionV24(MTG,ctx,condition,source,helpers,false))return;
 if(stageSpellsConditionV21(MTG,ctx,condition,source,helpers,false))return;
 if(stageCommonConditionV21(MTG,ctx,condition,source,helpers,false))return;
 if(stageCostsConditionV20(MTG,ctx,condition,source,helpers,false))return;
 if(stagePermanentConditionV20(MTG,ctx,condition,source,helpers,false))return;
 if(condition?.kind==='source-blocked-history-v19'){source.meta.oracleBlockHistoryV19={turn:ctx.game.turnNo,blocks:[],blockedBy:[]};return;}
 if(condition?.kind==='extra-turn-v19'){ctx.game.extraTurnDepth=0;return;}
 if(condition?.kind==='opponent-cast-v19'){for(const p of ctx.game.players)p.turnState.spellsCastList=[];return;}
 if(condition?.kind==='count-comparison'&&condition.count.kind==='died-count'){ctx.game.diedThisTurn=[];return;}
 if(condition?.kind==='source-hit-opponent-v18'){if(source)source.meta.dealtDamageV9={turn:ctx.game.turnNo-1,players:[ctx.b.idx]};return;}
 if(condition?.kind==='attached-untapped-v17'){const host=source&&ctx.game.byIid(source.attachedTo);if(host)host.tapped=true;return;}
 if(condition.kind==='last-turn-v12'){for(const p of ctx.game.players)p.oracleLastTurnV12={lifeLost:0,lifeGained:0,creatureEntries:[]};return;}
 if(condition.kind==='defender-max-life-v12'){ctx.b.life=1;return;}
 if(condition.kind==='cast-flag-v10'){if(condition.flag==='oracleBargainV10')ctx.bargainProofV10=false;if(condition.flag==='oracleOptionalCostV14')ctx.optionalCostProofV14=false;if(source)source.castMeta={...(source.castMeta||{}),alt:{...(source.castMeta?.alt||{}),[condition.flag]:false}};return;}
 if(condition.kind==='day-night-state-v10'){ctx.game.bomDayNight=condition.state==='day'?'night':'day';return;}
 if(condition.kind==='void-v10'){for(const player of ctx.game.players){player.turnState.nonlandLeftV10=0;player.turnState.warpCastV10=0;}return;}
 if(condition.kind==='value-comparison-v10'){ctx.eventManaProofV10=condition.min-1;return;}
 if(condition.kind==='player-speed-v10'){ctx.a.counters.speed=condition.min-1;ctx.game.recalc();return;}
 if(condition.kind==='player-progress-v10'){if(condition.test==='initiative')ctx.game.initiative=ctx.b;else ctx.a.afcCompletedDungeons=0;ctx.game.recalc();return;}
 const {game,a}=ctx;
 if(condition.kind==='player-zone-count'){
   const n=condition.min>0?condition.min-1:condition.max!==undefined?condition.max+1:null;
   assert.ok(Number.isSafeInteger(n)&&n>=0,'player zone condition has a realizable false bound');
   for(const player of game.alivePlayers().filter(player=>condition.players==='all'||player!==a)){
     while(player[condition.zone].length>n){const card=player[condition.zone].pop();card.zone=condition.zone==='library'?'hand':'library';player[card.zone].push(card);}
     while(player[condition.zone].length<n)helpers.zoneCard(MTG,player,'Forest',condition.zone);
   }
   return;
 }
 if(condition.kind==='relative-player-condition-v9')return stageFalseCondition(MTG,{...ctx,a:condition.who==='combat-defender-v9'?ctx.b:ctx.conditionPlayerV9||a},condition.condition,source,helpers);
 if(condition.kind==='cast-history-v9'){a.turnState.spellsCastList=[];return;}
 if(condition.kind==='player-poison-v9'){a.poison=0;return;}
 if(condition.kind==='v8-live-condition'&&condition.test==='crime-turn'){a.turnState.oracleCrimes=0;return;}
 if(condition.kind==='event-player-condition-v9')return stageFalseCondition(MTG,{...ctx,a:ctx.conditionPlayerV9||ctx.a,b:game.players.find(p=>p!==(ctx.conditionPlayerV9||ctx.a))},condition.condition,source,helpers);
 if(condition.kind==='no-hand-cast-v9'){a.turnState.spellsCastList.push({so:{from:'hand'},mv:1});return;}
 if(condition.kind==='cast-mana-value-v9'){a.turnState.spellsCastList=[];return;}
 if(condition.kind==='source-turn-v9'){if(source)source.meta[condition.field]=condition.field==='_lastDamageVisual'?{turn:game.turnNo-1}:condition.present?game.turnNo-1:game.turnNo;return;}
 if(condition.kind==='turn-stat'&&condition.field==='landsPlayedV9'){a.landsPlayed=1;return;}
 if(condition.kind==='cast-main-phase'){game.phase='end';ctx.paymentCondition=null;}
 else if(condition.kind==='kicked'){ctx.kickerProof=false;}
 else if(condition.kind==='coven'){
  for(const card of game.creatures(a)){assert.ok(!card.def.oracleImplementation,'Coven false branch preserves printed source characteristics');card.def={...card.def,power:'2'};}
 }
 else if(condition.kind==='count-comparison'&&condition.count.kind==='party'){
  for(const card of game.creatures(a).slice())if(card!==source&&!ctx.proofLockedTargets?.includes(card)&&['Cleric','Rogue','Warrior','Wizard'].some(type=>card.hasSub(type))){game.battlefield.splice(game.battlefield.indexOf(card),1);card.zone='hand';a.hand.push(card);}
 }

 else if(condition.kind==='city-blessing')a.cityBlessing=false;
 else if(condition.kind==='spells-cast-last-turn')for(const player of game.players)player.lastTurnSpellsCast=condition.max!==undefined?(condition.max+1):0;
 else if(condition.kind==='starting-life')a.life=(a.startingLife??40)+condition.offset+(condition.comparison==='greater'?-1:1);
 else if(condition.kind==='source-controlled')source.ctrl=ctx.b;
 else if(condition.kind==='opponent-count-range'){
   for(const card of game.bf().slice())if(card.ctrl!==a&&card!==source&&!ctx.proofLockedTargets?.includes(card)&&matches(card,condition.count.what)&&(!condition.count.filters||condition.count.filters.some(filter=>matchesTarget(card,filter,{...ctx,a:card.ctrl},source)))){
     game.battlefield.splice(game.battlefield.indexOf(card),1);card.zone='hand';card.owner.hand.push(card);
   }
 }
 else if(condition.kind==='opponent-comparison'){
   const reverse={...condition,comparison:condition.comparison==='greater'?'less':'greater',each:true};
   stageCondition(MTG,ctx,reverse,source,helpers);
 }
 else if(condition.kind==='mana-spent'){ctx.paymentCondition=null;}
 else if(condition.kind==='no-mana-spent'){ctx.paymentCondition={kind:'mana-spent',colors:['G']};}
 else if(condition.kind==='not')stageCondition(MTG,ctx,condition.condition,source,helpers);
 else if(condition.kind==='any')for(const child of condition.conditions)stageFalseCondition(MTG,ctx,child,source,helpers);
 else if(condition.kind==='all')stageFalseCondition(MTG,ctx,condition.conditions[0],source,helpers);
 else if(condition.kind==='your-turn')game.turnPlayer=ctx.b;
 else if(condition.kind==='not-your-turn')game.turnPlayer=a;
 else if(condition.kind==='count-comparison'&&condition.count.kind==='v8-permanent-count'&&condition.count.test==='controller-graveyard'){
  const player=source.ctrl,n=Math.max(0,(condition.min||1)-1);while(player.graveyard.length>n){const card=player.graveyard.pop();card.zone='library';player.library.push(card);}
 }
 else if(condition.kind==='count-comparison'&&condition.count.kind==='source-counters'){
  const n=condition.max!==undefined?condition.max+1:condition.min>0?condition.min-1:null;
  assert.ok(Number.isSafeInteger(n)&&n>=0,'source-counter condition has a realizable false bound');
  source.counters=source.counters||{};source.counters[condition.count.counter]=n;
 }
 else if(condition.kind==='count-comparison'&&condition.count.zone==='battlefield'){
  if(condition.min){for(const card of game.bf().slice())if(card!==source&&matches(card,condition.count.what)&&(!condition.count.filters||condition.count.filters.some(f=>matchesTarget(card,f,ctx,source)))){game.battlefield.splice(game.battlefield.indexOf(card),1);card.zone='hand';card.owner.hand.push(card);}}
  else for(let i=0;i<=(condition.max||0);i++)stageCount(MTG,ctx,condition.count,helpers);
 }
 else if(condition.kind==='creature-died')game.diedThisTurn=[];
 else if(condition.kind==='source-status'&&['tapped','untapped'].includes(condition.status)){
   const tapped=condition.status==='untapped';if(source?.def)source.tapped=tapped;else ctx.conditionalSourceTapped=tapped;
 }
 else if(condition.kind==='source-status'&&['attacking','blocking','equipped','enchanted'].includes(condition.status)){
   assert.ok(source?.def,'a target status needs an actual fixture');
   if(condition.status==='attacking')source.attacking=null;
   else if(condition.status==='blocking')source.blocking=null;
   else for(const id of source.attachments.slice()){
     const attachment=game.bf().find(card=>card.iid===id);
     if(attachment?.hasSub(condition.status==='equipped'?'Equipment':'Aura')){attachment.attachedTo=null;source.attachments=source.attachments.filter(value=>value!==id);}
   }
 }
 else if(condition.kind==='attacked')a.turnState.attacked=false;
 else if(condition.kind==='hand-count'&&condition.n===0){if(!a.hand.length)helpers.zoneCard(MTG,a,'Forest','hand');}
 else if(condition.kind==='count-comparison'&&condition.count.zone==='graveyard'&&condition.min>0){
   for(const card of a.graveyard.slice())if(card!==source&&!ctx.proofLockedTargets?.includes(card)&&matches(card,condition.count.what)&&(!condition.count.filters||condition.count.filters.some(filter=>matchesTarget(card,filter,ctx,source)))){
     a.graveyard.splice(a.graveyard.indexOf(card),1);card.zone='library';a.library.push(card);
   }
 }

 else if(condition.kind==='monarch')game.monarch=null;
 else if(condition.kind==='life')a.life=condition.threshold+(condition.comparison==='less'?1:-1);
 else if(condition.kind==='graveyard-count'||condition.kind==='graveyard-types'){
   for(const card of a.graveyard.splice(0)){card.zone='library';a.library.push(card);}
 }else if(condition.kind==='turn-stat')a.turnState[condition.field]=0;
 else if(condition.kind==='x-range')source.castMeta={...(source.castMeta||{}),x:condition.min===undefined?Math.max(0,(condition.max||0)+1):Math.max(0,condition.min-1)};
 else if(condition.kind==='cast-origin'){if(source)source.castMeta={...(source.castMeta||{}),from:condition.from==='not-hand'?'hand':'exile'};}
 else if(condition.kind==='mana-total-spent')source.castMeta={...(source.castMeta||{}),manaSpent:Math.max(0,condition.min-1)};
 else if(condition.kind==='another-entry-turn')a.turnState.permanentEntries=[];
 else if(condition.kind==='cast-quality-turn')a.turnState.spellsCastList=[];
 else if(condition.kind==='permanent-count'||condition.kind==='has-permanent'){
   const what=condition.type||condition.what;
   const colors={white:'W',blue:'U',black:'B',red:'R',green:'G'};
   const qualifies=card=>condition.kind!=='has-permanent'?matches(card,what):colors[what]?card.is('Creature')&&card.colors.includes(colors[what]):what==='colorless'?card.is('Creature')&&!card.colors.length:what==='tapped'?card.is('Creature')&&card.tapped:what==='modified'?game.isModifiedCreature(card):what==='outlaw'?['Assassin','Mercenary','Pirate','Rogue','Warlock'].some(type=>card.hasSub(type)):what==='commander'?card.commander:matches(card,what);
   for(const card of game.battlefield.slice())if(card.ctrl===a&&qualifies(card)){
     // Do not remove the card being tested or a locked test target.
     if(card===source||ctx.proofLockedTargets?.includes(card))continue;
     game.battlefield.splice(game.battlefield.indexOf(card),1);card.zone='hand';a.hand.push(card);
   }
 }else if(condition.kind==='source-quality'&&condition.filter?.hasCounter){
   // Counter absence changes game state, not the printed card definition.
   const kind=condition.filter.hasCounter;game.removeCounters(source,kind,source.counters?.[kind]||0);
 }else if(condition.kind==='source-quality'){
   assert.ok(source?.def&&!source.def.oracleImplementation,'false quality branch uses an independent target fixture');
   const f=condition.filter;
   for(const filter of f.alternatives||[f]){
     source.def={...source.def,types:source.def.types.slice(),subtypes:(source.def.subtypes||[]).slice(),super:(source.def.super||[]).slice()};
     if(filter.color)source.def.colorsOverride=filter.color==='colorless'?['R']:filter.color==='multicolored'?['R']:[filter.color==='red'?'G':'R'];
     else if(filter.colorsAny)source.def.colorsOverride=[];
     else if(filter.subtype)source.def.subtypes=source.def.subtypes.filter(type=>type!==filter.subtype);
     else if(filter.alsoType)source.def.types=source.def.types.filter(type=>type!==filter.alsoType);
     else if(filter.token)source.isToken=false;
     else if(filter.legendary)source.def.super=source.def.super.filter(type=>type!=='Legendary');
     else if(filter.hasToxicV10!==undefined)source.def.toxic=filter.hasToxicV10?0:1;
     else if(filter.enchanted||filter.equipped){for(const id of source.attachments||[]){const attachment=game.bf().find(card=>card.iid===id);if(attachment)attachment.attachedTo=null;}source.attachments=[];}
     else assert.fail('Unimplemented false quality fixture '+JSON.stringify(filter));
   }
 }else assert.fail('Unimplemented false condition fixture '+condition.kind);
 game.recalc();
}

export function stageCondition(MTG,ctx,condition,source,helpers) {
 if(condition?.kind==='any-grave-size-v20'){while(ctx.a.graveyard.length<condition.min)helpers.zoneCard(MTG,ctx.a,'Forest','graveyard');return;}
  if(stageSpellsConditionV24(MTG,ctx,condition,source,helpers,true))return;
  if(stageSpellsConditionV21(MTG,ctx,condition,source,helpers,true))return;
  if(stageCommonConditionV21(MTG,ctx,condition,source,helpers,true))return;
 if(stageCostsConditionV20(MTG,ctx,condition,source,helpers))return;
 if(stagePermanentConditionV20(MTG,ctx,condition,source,helpers))return;
 if(condition?.kind==='not'&&condition.condition?.kind==='source-controlled'){stageFalseCondition(MTG,ctx,condition.condition,source,helpers);return;}
 if(condition?.kind==='extra-turn-v19'){ctx.game.extraTurnDepth=1;return;}
 if(condition?.kind==='opponent-cast-v19'){ctx.b.turnState.spellsCastList.push({colors:condition.color?[condition.color]:[],types:[condition.type||'Instant'],isCreature:condition.type==='Creature'});return;}
 if(condition?.kind==='count-comparison'&&condition.count.kind==='died-count'){while(ctx.game.diedThisTurn.length<(condition.min||0))ctx.game.diedThisTurn.push({types:['Creature'],subtypes:[]});return;}
  if(condition?.kind==='source-hit-opponent-v18'){if(source)source.meta.dealtDamageV9={turn:ctx.game.turnNo,players:[ctx.b.idx]};return;}
  if(condition?.kind==='source-blocked-history-v19'){source.meta.oracleBlockHistoryV19={turn:ctx.game.turnNo,blocks:[],blockedBy:[{iid:-1,version:0,subtypes:[],super:[]}]};return;}
 if(condition?.kind==='attached-untapped-v17'){const host=source&&ctx.game.byIid(source.attachedTo);if(host)host.tapped=false;return;}
 if(condition?.kind==='last-turn-v12'){const p=condition.players==='you'?ctx.a:ctx.b;p.oracleLastTurnV12={lifeLost:1,lifeGained:1,creatureEntries:[{iid:-500,zoneVersion:1}]};return;}
 if(condition?.kind==='defender-max-life-v12'){ctx.b.life=Math.max(...ctx.game.players.map(player=>player.life));return;}
  if(condition?.kind==='not'&&condition.condition?.kind==='value-comparison-v10'){stageFalseCondition(MTG,ctx,condition.condition,source,helpers);return;}
  if(condition?.kind==='day-night-state-v10'){ctx.game.bomDayNight=condition.state;return;}
  if(condition?.kind==='cast-flag-v10'){if(condition.flag==='oracleOptionalCostV14')ctx.optionalCostProofV14=true;if(condition.flag==='oracleBargainV10'){ctx.bargainProofV10=true;if(!ctx.game.bf().some(card=>card.ctrl===ctx.a&&(card.isToken||card.is('Artifact')||card.is('Enchantment'))))helpers.permanent(MTG,ctx.game,ctx.a,'Ornithopter');}source.castMeta={...(source.castMeta||{}),alt:{...(source.castMeta?.alt||{}),[condition.flag]:true}};return;}
  if(condition?.kind==='count-comparison'&&condition.count.kind==='source-devoured-v9'){source.meta.oracleDevoured=condition.min??condition.max;return;}
  if(condition?.kind==='player-speed-v10'){ctx.a.counters.speed=condition.min;ctx.game.recalc();return;}
  if(condition?.kind==='player-progress-v10'){if(condition.test==='initiative')ctx.game.initiative=ctx.a;else ctx.a.afcCompletedDungeons=1;ctx.game.recalc();return;}
  if(condition?.kind==='relative-player-condition-v9')return stageCondition(MTG,{...ctx,a:condition.who==='combat-defender-v9'?ctx.b:ctx.conditionPlayerV9||ctx.a},condition.condition,source,helpers);
  if(condition?.kind==='cast-history-v9'){ctx.a.turnState.spellsCastList.push({types:condition.quality==='noncreature'?['Instant']:['Creature'],mv:1});return;}
  if(condition?.kind==='player-poison-v9'){ctx.a.poison=condition.min;return;}
  if(condition?.kind==='count-comparison'&&condition.count.kind==='life-total'){ctx.a.life=condition.min??condition.max;return;}
  if(condition?.kind==='event-player-condition-v9')return stageCondition(MTG,{...ctx,a:ctx.conditionPlayerV9||ctx.a,b:ctx.game.players.find(p=>p!==(ctx.conditionPlayerV9||ctx.a))},condition.condition,source,helpers);
  if(condition?.kind==='no-hand-cast-v9'){ctx.a.turnState.spellsCastList=(ctx.a.turnState.spellsCastList||[]).filter(row=>row.so?.from!=='hand');return;}
  if(condition?.kind==='cast-mana-value-v9'){ctx.a.turnState.spellsCastList.push({mv:condition.min,so:{from:'hand'}});return;}
  if(condition?.kind==='source-turn-v9'){if(source)source.meta[condition.field]=condition.field==='_lastDamageVisual'?{turn:ctx.game.turnNo}:condition.present?ctx.game.turnNo:ctx.game.turnNo-1;return;}
  if(condition?.kind==='turn-stat'&&condition.field==='landsPlayedV9'){ctx.a.landsPlayed=0;return;}
  if(stageActivationSuffix(MTG,ctx,condition,source))return;
  if(stageLiveCondition(MTG,ctx,condition,source,helpers))return;
  if(stageCastingRuleCondition(MTG,ctx,condition,source,helpers))return;
  if(condition?.kind==='your-phase'){ctx.game.turnPlayer=ctx.a;ctx.game.phase=condition.phase==='main'?'main1':condition.phase;return;}
  if(!condition)return;
  const {game,a,b}=ctx;
  const {permanent,fixtureDefinition,zoneCard}=helpers;
  const add=(what='Creature',extras={})=>permanent(MTG,game,a,fixtureDefinition('V5 condition '+what,[what],{power:'5',toughness:'20',...extras}));
  switch(condition.kind){
    // The event helper stages the actual event card or paid spell after it exists.
    case 'v8-event-condition': case 'event-cast-v10': break;
    case 'combat-ordinal-v8': game.turnPlayer=a;game.phase='combat';a.turnState.combatPhaseCount=condition.n;break;
    case 'phase-v8': game.turnPlayer=a;game.phase='main1';break;
    case 'city-blessing': a.cityBlessing=true;break;
    // Day/night checks read the turn that just ended, so the recorded
    // per-player spell counts are set to satisfy the printed comparison.
    case 'spells-cast-last-turn':
      for(const player of game.players)player.lastTurnSpellsCast=condition.max!==undefined?0:(condition.playerMin||2);
      break;
    case 'source-controlled': case 'source-controller-v10': if(source)source.ctrl=a;break;
    case 'starting-life': a.life=(a.startingLife??40)+condition.offset;break;
    case 'opponent-count-range': {
      const relative={...ctx,a:b,b:a};
      for(let i=0;i<=condition.min&&countValue(relative,source,condition.count)<condition.min;i++)stageCount(MTG,relative,condition.count,helpers);
      break;
    }
    case 'opponent-comparison': {
      const opponents=game.alivePlayers().filter(player=>player!==a),node=condition.count;
      if(node.kind==='life-total')for(const other of opponents)other.life=a.life+(condition.comparison==='greater'?20:-1);
      else if(node.zone==='hand'){
        if(condition.comparison==='less'&&!a.hand.length)zoneCard(MTG,a,'Forest','hand');
        const n=a.hand.length+(condition.comparison==='greater'?5:-1);
        for(const other of opponents){while(other.hand.length>n){const card=other.hand.pop();card.zone='library';other.library.push(card);}while(other.hand.length<n)zoneCard(MTG,other,'Forest','hand');}
      }else if(condition.comparison==='greater'){
        const n=countValue(ctx,source,node);
        for(const other of opponents){const relative={...ctx,a:other,b:a};for(let i=0;i<n+2&&countValue(relative,source,node)<=n;i++)stageCount(MTG,relative,node,helpers);}
      }else{
        const n=Math.max(0,...opponents.map(other=>countValue({...ctx,a:other,b:a},source,node)));
        for(let i=0;i<n+2&&countValue(ctx,source,node)<=n;i++)stageCount(MTG,ctx,node,helpers);
      }
      break;
    }
    case 'cast-ordinal-v9': a.turnState.spellsCastList=Array.from({length:condition.n},()=>({isCreature:true,isInstantSorcery:condition.quality==='instant or sorcery'}));break;
    case 'value-comparison-v10': break; // The cast-event driver pays the printed threshold on a real spell.
    case 'void-v10': a.turnState.nonlandLeftV10=1;break;
    case 'cast-main-phase': ctx.game.phase='main1';ctx.paymentCondition=condition;break;
    case 'mana-spent': ctx.paymentCondition=condition;source.castMeta={...(source.castMeta||{}),paymentColorCounts:Object.fromEntries(condition.colors.map(color=>[color,condition.min||condition.colors.filter(c=>c===color).length])),manaSpent:condition.min||condition.colors.length,wasCast:true};break;
    case 'no-mana-spent': ctx.paymentCondition=condition;source.castMeta={...(source.castMeta||{}),paymentColorCounts:{},manaSpent:0,wasCast:true};break;
    case 'player-zone-count': {const player=b,n=condition.min??condition.max??0;while(player[condition.zone].length>n){const card=player[condition.zone].pop();card.zone=condition.zone==='library'?'hand':'library';player[card.zone].push(card);}while(player[condition.zone].length<n)zoneCard(MTG,player,'Forest',condition.zone);break;}
    case 'source-was-cast': source.castMeta={...(source.castMeta||{}),wasCast:true};break;
    case 'control-commander': add('Creature',{super:['Legendary']}).commander=true;break;
    case 'monarch': game.monarch=a;break;
    case 'source-any-counter': source.counters=source.counters||{};source.counters.charge=1;break;
    case 'source-quality': {
      // Quality-conditioned spell targets are independently generated fixtures.
      // Do not rewrite a catalog source's printed characteristics to pass.
      if(source.def&&!source.def.oracleImplementation){
        const probe=helpers.stageGenericTarget(MTG,ctx,{...condition.filter,controller:'you'},'condition-quality');
        const original=source.def;
        source.def={...original,...probe.def,name:original.name,power:probe.def.power??original.power,toughness:probe.def.toughness??original.toughness,types:[...new Set([...original.types,...probe.def.types])],subtypes:[...new Set([...(original.subtypes||[]),...(probe.def.subtypes||[])])],super:[...new Set([...(original.super||[]),...(probe.def.super||[])])]};source.isToken=probe.isToken;
        for(const id of probe.attachments||[]){const attachment=game.bf().find(card=>card.iid===id);if(attachment){attachment.attachedTo=source.iid;source.attachments.push(id);}}
        if(probe.zone==='battlefield')game.battlefield.splice(game.battlefield.indexOf(probe),1);
      }
      break;
    }
    case 'source-attacked': source.meta._attackedTurn=game.turnNo;break;
    case 'source-entry-turn': source.meta._enteredTurn=game.turnNo;break;
    // Negative payment and source-counter predicates need a concrete false
    // inner state, including counters above a printed maximum.
    case 'not': if(source?.counters&&condition.condition?.kind==='source-quality'&&condition.condition.filter?.hasCounter||condition.condition?.kind==='mana-spent'||condition.condition?.kind==='count-comparison'&&(['source-counters','v8-permanent-count'].includes(condition.condition.count.kind)||condition.condition.count.zone==='battlefield'))stageFalseCondition(MTG,ctx,condition.condition,source,helpers);break;
    case 'all': for(const item of condition.conditions)stageCondition(MTG,ctx,item,source,helpers);break;
    case 'any': stageCondition(MTG,ctx,condition.conditions[0],source,helpers);break;
    case 'count-comparison': if(condition.count.kind==='source-attachments'){
      assert.equal(source.zone,'battlefield','attachment condition is staged on an actual permanent');
      const node=condition.count,desired=condition.min??0;
      for(const attachment of game.bf().slice())if(countValue(ctx,source,node)>desired&&attachment.attachedTo===source.iid&&(node.what==='permanent'||attachment.hasSub(node.what))){
        source.attachments=source.attachments.filter(id=>id!==attachment.iid);attachment.attachedTo=null;
      }
      while(countValue(ctx,source,node)<desired){const attachment=permanent(MTG,game,a,fixtureDefinition('Condition attachment '+source.attachments.length,[node.what==='Aura'?'Enchantment':'Artifact'],{subtypes:[node.what==='permanent'?'Equipment':node.what]}));attachment.attachedTo=source.iid;source.attachments.push(attachment.iid);}
      game.recalc();
    }else if(condition.min===condition.max&&condition.count.zone==='battlefield'){
      const node=condition.count,pending=source.zone==='hand'&&!node.other&&matches(source,node.what)&&(!node.filters||node.filters.some(f=>matchesTarget(source,f,ctx,source)))?1:0,desired=Math.max(0,condition.min-pending);
      for(let i=0;i<desired&&countValue(ctx,source,node)<desired;i++)stageCount(MTG,ctx,node,helpers);
      for(const card of game.bf().slice())if(countValue(ctx,source,node)>desired&&card!==source&&!ctx.proofLockedTargets?.includes(card)&&card.ctrl===a&&matches(card,node.what)&&(!node.filters||node.filters.some(f=>matchesTarget(card,f,ctx,source)))){game.battlefield.splice(game.battlefield.indexOf(card),1);card.zone='hand';a.hand.push(card);}
    }else if(condition.count.kind==='source-counters'){if(source.counters){source.counters[condition.count.counter]=condition.min||0;game.recalc();}}else if(condition.min){for(let i=0;i<condition.min&&countValue(ctx,source,condition.count)<condition.min;i++)stageCount(MTG,{...ctx,countSource:source},condition.count,helpers);}else if(condition.count.zone==='hand'){while(a.hand.length>(condition.max||0)){const card=a.hand.pop();card.zone='library';a.library.push(card);}}else if(condition.max===0&&condition.count.zone==='battlefield'){
      const controls=card=>condition.count.controller==='all'||(condition.count.controller==='opponents'?card.ctrl!==a:card.ctrl===a);
      for(const card of game.bf().slice())if(controls(card)&&(!condition.count.other||card!==source)&&matches(card,condition.count.what)&&(!condition.count.filters||condition.count.filters.some(f=>matchesTarget(card,f,ctx,source)))){game.battlefield.splice(game.battlefield.indexOf(card),1);card.zone='hand';card.owner.hand.push(card);}
    }break;
    case 'turn-stat': a.turnState[condition.field]=condition.min;break;
    case 'x-range': source.castMeta={...(source.castMeta||{}),x:condition.min??condition.max};break;
    case 'cast-origin': source.castMeta={...(source.castMeta||{}),from:condition.from==='not-hand'?'exile':condition.from};break;
    case 'mana-total-spent': source.castMeta={...(source.castMeta||{}),manaSpent:condition.min};break;
    case 'another-entry-turn': a.turnState.permanentEntries=[{iid:-1,zoneVersion:1,creature:condition.what==='creature',nonland:true}];break;
    case 'cast-quality-turn': a.turnState.spellsCastList=[{isInstantSorcery:condition.quality==='instant-or-sorcery'}];break;
    case 'opponent-life': b.life=condition.max;break;
    case 'opponent-poison': b.poison=condition.min;break;
    case 'graveyard-count': while(a.graveyard.length<condition.min)zoneCard(MTG,a,'Forest','graveyard');break;
    case 'graveyard-types': for(const name of ['Forest','Grizzly Bears','Sol Ring','Doom Blade','Rancor'])zoneCard(MTG,a,name,'graveyard');break;
    case 'permanent-count': for(let i=0;i<condition.min;i++)add(condition.type[0].toUpperCase()+condition.type.slice(1));break;
    case 'land-subtype': permanent(MTG,game,a,condition.subtype);break;
    case 'your-turn': game.turnPlayer=a;break;
    case 'not-your-turn': game.turnPlayer=b;break;
    case 'attacked': a.turnState.attacked=true;break;
    case 'opponent-lost-life': b.turnState.lifeLost=1;break;
    case 'creature-died': game.diedThisTurn.push({types:['Creature']});break;
    case 'ferocious': case 'formidable': add('Creature',{power:'8'});break;
    case 'coven': for(const power of ['1','3','5'])add('Creature',{power});break;
    case 'pack-tactics': source.attacking=b;game.combat={...(game.combat||{}),attackers:[source,add('Creature',{power:'8'})]};break;
    case 'cast-from-hand': source.castMeta={...(source.castMeta||{}),from:'hand'};break;
    case 'kicked': source.castMeta={...(source.castMeta||{}),kicked:true};break;
    case 'source-stat-comparison': {
      const delta=condition.threshold-(Number(source[condition.stat])||Number(source.def?.[condition.stat])||0);
      const field=condition.stat;
      game.untilEffects.push({apply:(g,bf)=>{if(bf.includes(source))source.cur[field]+=delta;}});break;
    }
    case 'source-status':
      if(condition.status==='attacking')source.attacking=b;
      else if(condition.status==='blocking')source.blocking=1;
      else if(condition.status==='tapped'||condition.status==='untapped')source.tapped=condition.status==='tapped';
      else {const attachment=add(condition.status==='equipped'?'Artifact':'Enchantment',{subtypes:[condition.status==='equipped'?'Equipment':'Aura']});attachment.attachedTo=source.iid;source.attachments.push(attachment.iid);}break;
    case 'has-permanent': {
      if(condition.what==='commander'){add('Creature',{super:['Legendary']}).commander=true;break;}
      const colors={white:'W',blue:'U',black:'B',red:'R',green:'G'};
      if(colors[condition.what]||condition.what==='colorless'){add('Creature',{colorsOverride:colors[condition.what]?[colors[condition.what]]:[]});break;}
      if(condition.what==='tapped'){add('Creature').tapped=true;break;}
      if(condition.what==='modified'){add('Creature').counters['+1/+1']=1;break;}
      if(condition.what==='outlaw'){add('Creature',{subtypes:['Rogue']});break;}
      const type=['artifact','creature','enchantment'].includes(condition.what.toLowerCase())?condition.what[0].toUpperCase()+condition.what.slice(1).toLowerCase():'Creature';
      add(type,{subtypes:[condition.what]});break;
    }
    case 'life': a.life=condition.threshold;break;
    case 'no-other-creatures': for(const card of game.creatures(a))if(card!==source){game.battlefield.splice(game.battlefield.indexOf(card),1);card.zone='hand';a.hand.push(card);}break;
    case 'hand-count': while(a.hand.length>condition.n){const card=a.hand.pop();card.zone='library';a.library.push(card);}while(a.hand.length<condition.n)zoneCard(MTG,a,'Forest','hand');break;
    case 'filtered-permanent-count': for(let i=0;i<condition.min;i++){const c=add('Creature',{subtypes:[condition.what]});c.tapped=!!condition.tapped;}break;
    default: assert.fail('Missing condition driver '+condition.kind);
  }
  game.recalc();
}

export function countValue(ctx,source,node,snapshot=null){
  const commonV22=commonCountValueV22(ctx,node);if(commonV22!==undefined)return commonV22;
  const spellV21=spellCountValueV21(ctx,source,node);if(spellV21!==undefined)return spellV21;
 const costsV20=costsCountValueV20(ctx,source,node);if(costsV20!==undefined)return costsV20;
 const permanentV20=permanentCountValueV20(ctx,source,node,snapshot);if(permanentV20!==undefined)return permanentV20;
 if(node?.kind==='transformed-permanents-v19')return ctx.game.bf().filter(card=>card.ctrl===ctx.a&&card.oracleFaces?.layout==='transform'&&card.oracleFace==='back').length;
 if(node?.kind==='sacrificed-count-v19')return ctx.game.players.reduce((n,p)=>n+(p.turnState.oracleSacrificedV19||0),0);
  if(node?.kind==='product-v16')return countValue(ctx,source,node.left,snapshot)*countValue(ctx,source,node.right,snapshot);
  if(node?.kind==='result-count-v16')return ctx.oracleResultCountV16||0;
  if(node?.kind==='result-stat-v18')return ctx.oracleResultRowV16?.view[node.stat]||0;
  if(JSON.stringify(node)?.includes('"kind":"chosen-subtype-v16"'))return countValue(ctx,source,bindChosenType(node,source?.meta?.oracleChosenSubtypeV16||ctx.chosenSubtypeV16),snapshot);
  if(node?.kind==='lowest-life-v14')return Math.min(...ctx.game.players.filter(player=>!player.lost).map(player=>snapshot?.players.get(player)?.life??player.life));
  const sourceLki=ctx.sourceLkiEvidenceV10&&ctx.sourceLkiEvidenceV10.source===source?ctx.sourceLkiEvidenceV10.snapshot:null;
  if(node?.kind==='v8-permanent-count')return permanentCountValue(ctx,source,node,snapshot);
 const castingValue=castingRuleCountValue(ctx,source,node);if(castingValue!==undefined)return castingValue;
  if(typeof node==='number')return node;
  if(node.kind==='one-less-v55')return countValue(ctx,source,node.value,snapshot)-1;
  if(node.kind==='event-card-stat')return Number(ctx.eventCardStats?.[node.stat]??ctx.eventCardBefore?.[node.stat]??ctx.eventCard?.[node.stat])||0;
  if(node.kind==='event-amount')return Number(ctx.eventAmount)||0;
  if(node.kind==='signed')return node.sign*countValue(ctx,source,node.value,snapshot);
  if(node.kind==='bound-x-v10')return 0; // Captured by the actual resolving instruction, never fabricated during staging.
  if(node.kind==='cast-mana-spent-v10')return Math.max(0,Number(source?.castMeta?.manaSpent)||0);
  if(node.kind==='paid-colors')return new Set((source?.castMeta?.paymentColors||[]).filter(color=>'WUBRG'.includes(color))).size;
  if(node.kind==='difference-v10')return Math.max(0,countValue(ctx,source,node.left,snapshot)-countValue(ctx,source,node.right,snapshot));
  if(['source-stat','explicit-source-stat'].includes(node.kind))return Math.max(0,Number(sourceLki?.[node.stat]??snapshot?.cards.get(source)?.[node.stat]??source?.[node.stat])||0);
  if(node.kind==='sacrificed-stat')return Math.max(0,Number(ctx.sacrificeEvidence?.at(-1)?.[node.stat])||0);
  const {game,a}=ctx;
  if(node.kind==='target-count'){
    const player=node.target?.kind==='target-controller'?[ctx.oracleProofTargets?.[node.target.index]].flat()[0]?.ctrl:typeof node.target==='number'?ctx.oracleProofTargets?.[node.target]:node.target==='combat-defender-v9'?ctx.defendingPlayer||source?.attacking||ctx.b:node.target==='event-player'?ctx.eventPlayer||ctx.conditionPlayerV9||ctx.b:node.target==='event-card-controller'?ctx.eventController:node.target==='event-card-owner'?ctx.eventCard?.owner:null;
    assert.ok(player,'relative count resolves its captured player');
    return countValue({...ctx,a:player},source,node.count,snapshot);
  }
  if(node.kind==='source-attachments')return (snapshot?.battlefield||game.bf()).filter(card=>card.attachedTo===source.iid&&(node.what==='permanent'||card.hasSub(node.what))).length;
  if(node.kind==='opponent-poison-total')return game.alivePlayers().filter(player=>player!==a).reduce((n,player)=>n+(snapshot?.players.get(player)?.poison??player.poison??0),0);
  if(node.kind==='opponent-count')return game.alivePlayers().filter(player=>player!==a).length;
  if(node.kind==='creature-total-power')return (snapshot?.battlefield||game.bf()).filter(card=>card.ctrl===a&&card.is('Creature')).reduce((n,card)=>n+(snapshot?.cards.get(card)?.power??card.power),0);
  if(node.kind==='devotion')return game.bf().filter(c=>c.ctrl===a).reduce((n,c)=>n+[...String(c.def.cost).matchAll(/\{([^}]+)\}/g)].filter(m=>m[1].split('/').some(color=>node.colors.includes(color))).length,0);
  if(node.kind==='turn-count')return a.turnState[node.field]||0;
  if(node.kind==='attacked-creature-count-v10'){const history=game.turnPlayer?.turnState?.oracleAttackersV10;return history?.turn===game.turnNo?history.count:0;}
  if(node.kind==='party'){
    let masks=new Set([0]);for(const card of game.creatures(a)){const next=new Set(masks);for(const mask of masks)for(const [i,type]of ['Cleric','Rogue','Warrior','Wizard'].entries())if(!(mask&(1<<i))&&card.hasSub(type))next.add(mask|(1<<i));masks=next;}return Math.max(...[...masks].map(mask=>mask.toString(2).replaceAll('0','').length));
  }
  if(node.kind==='source-devoured-v9')return source.meta.oracleDevoured||0;
  if(node.kind==='source-counters')return (sourceLki?.counters||snapshot?.cards.get(source)?.counters||source?.counters||{})[node.counter]||0;
  if(node.kind==='died-count')return game.diedThisTurn.filter(row=>row.types.includes('Creature')&&(!node.subtypeV16||row.subtypes?.includes(node.subtypeV16)||row.changeling)).length;
  if(node.kind==='max-stat')return Math.max(0,...(snapshot?.battlefield||game.bf()).filter(card=>node.filters.some(filter=>matchesTarget(card,filter,ctx,source))).map(card=>snapshot?.cards.get(card)?.[node.stat]??card[node.stat]));
  if(node.kind==='sum')return node.values.reduce((sum,item)=>sum+countValue(ctx,source,item,snapshot),0)*(node.multiply??1);
  if(node.kind==='life-total')return snapshot?.players.get(a)?.life??a.life;
  if(node.kind==='starting-life-v9')return node.half?Math.ceil((a.startingLife??40)/2):(a.startingLife??40);
  const players=node.controller==='all'?game.players:node.controller==='opponents'?game.players.filter(p=>p!==a):[a];
  const cards=node.zone==='battlefield'?(snapshot?.battlefield||game.battlefield).filter(c=>players.includes(c.ctrl)):players.flatMap(p=>snapshot?snapshot.players.get(p)[node.zone+'Cards']:p[node.zone]);
  const rows=cards.filter(card=>(!node.other||card!==source)&&(!node.name||card.name===node.name)&&matches(card,node.what)&&(!node.filters||node.filters.some(filter=>matchesTarget(card,filter,ctx,source)))).filter(card=>{
    if(!node.color)return true;
    if(node.color==='nonbasic')return !card.def.super.includes('Basic');
    if(node.color==='colorless')return card.colors.length===0;
    if(node.color==='multicolored')return card.colors.length>1;
    return card.colors.includes({white:'W',blue:'U',black:'B',red:'R',green:'G'}[node.color]);
  });
  if(node.counterTotalV10)return rows.reduce((sum,card)=>sum+((snapshot?.cards.get(card)?.counters||card.counters)[node.counterTotalV10]||0),0);
  if(node.chromaV10)return rows.reduce((sum,card)=>sum+[...String(card.def.cost||'').matchAll(/\{([^}]+)\}/g)].filter(match=>match[1].split('/').includes(node.chromaV10)).length,0);
  if(node.maxV10)return Math.max(0,...rows.flatMap(card=>(node.maxV10==='pt'?['power','toughness']:[node.maxV10]).map(stat=>Number(snapshot?.cards.get(card)?.[stat]??card[stat])||0)));
  if(node.aggregate)return rows.reduce((sum,c)=>sum+(Number(snapshot?.cards.get(c)?.[node.aggregate]??c[node.aggregate])||0),0);
  if(node.unique==='types')return new Set(rows.flatMap(c=>c.def.types.map(t=>t==='Tribal'?'Kindred':t))).size;
  if(node.unique==='mana-values')return new Set(rows.map(card=>card.mv)).size;
  if(node.unique==='power'||node.unique==='toughness')return new Set(rows.map(card=>snapshot?.cards.get(card)?.[node.unique]??card[node.unique])).size;
  if(node.unique==='colors')return new Set(rows.flatMap(c=>c.colors)).size;
  if(node.unique==='basic-land-types')return ['Plains','Island','Swamp','Mountain','Forest'].filter(t=>rows.some(c=>c.hasSub(t))).length;
  return rows.length;
}
export function matches(card,what){
  if(what==='card')return true;
  if(what==='basic land')return card.is('Land')&&card.def.super.includes('Basic');
  if(what==='nonland permanent')return !card.is('Land')&&!card.is('Instant')&&!card.is('Sorcery');
  if(what==='permanent')return !card.is('Instant')&&!card.is('Sorcery');
  return what.replace(/ permanent$/,'').split(' or ').some(t=>/^(artifact|creature|land|instant|sorcery|enchantment|planeswalker|battle|kindred)$/i.test(t)?card.is(t[0].toUpperCase()+t.slice(1).toLowerCase()):card.hasSub(t));
}
export function matchesTarget(card,f,ctx,source){
 if(permanentTargetMatchesV20(ctx,source,f,card)===false)return false;
  if(JSON.stringify(f).includes('"kind":"chosen-subtype-v16"'))return matchesTarget(card,bindChosenType(f,source?.meta?.oracleChosenSubtypeV16||ctx.chosenSubtypeV16),ctx,source);
  if(f.chosenColorV10&&!(source?.zone==='battlefield'&&card.colors?.includes(source.meta.oracleChosenColor)))return false;
 const {a,game}=ctx;
 if(f.attackingYouV9&&card.attacking!==a)return false;
 if(f.notAttackingV9&&card.attacking)return false;
 if(f.unblockedV10&&(!card.attacking||card.wasBlocked||!game.combat?.blockersDeclared))return false;
 if(f.blockedV12&&(!card.attacking||!card.wasBlocked))return false;
 if(f.combatPartnerV12&&card.blocking!==source?.iid&&source?.blocking!==card.iid)return false;
 if(f.graveyardTopV9&&card!==card.owner.graveyard.filter(c=>f.graveyardTopV9!=='creature'||c.is('Creature')).at(-1))return false;
 if(f.dealtDamageV9&&(card.meta?.dealtDamageV9?.turn!==ctx.game.turnNo||f.dealtDamageV9==='you'&&!card.meta.dealtDamageV9.players.includes(ctx.a.idx)))return false;
 if(f.blockingSourceV9&&card.blocking!==source?.iid)return false;
 if(f.faceDownV9&&!card.faceDown)return false;
 if(f.equalStatsV9&&card.power!==card.toughness)return false;
 if(f.excludedSubtypesV9?.some(subtype=>card.hasSub(subtype)))return false;
 if(f.exactStatsV9&&['power','toughness'].some(stat=>card[stat]!==f.exactStatsV9[stat]))return false;
 if(f.totalStatsV9&&(f.totalStatsV9.comparison==='less'?card.power+card.toughness>f.totalStatsV9.n:card.power+card.toughness<f.totalStatsV9.n))return false;
 if(f.commanderV9&&!card.commander)return false;
 if(f.ownerV9&&(card.owner===a)!==(f.ownerV9==='you'))return false;
 if(f.controller==='event-player'&&card.ctrl!==ctx.eventPlayer)return false;
 if(f.controller==='defending-player'&&card.ctrl!==(ctx.eventDefender||source?.attacking||ctx.b))return false;
 if(f.damagedThisTurn&&(card.turnState?!(card.turnState.damageTaken>0):card.meta?._lastDamageVisual?.turn!==ctx.game.turnNo))return false;
 if(f.cyclingV16&&!card.def?.cycling)return false;
 if(f.hasMechanicV17&&!card.def?.[f.hasMechanicV17])return false;
 if(f.hasToxicV10!==undefined&&((card.toxic??((card.cur?.abilitiesDisabled?0:card.def.toxic||0)+(card.cur?.oracleNumericKeywordsV10||[]).filter(row=>row.kind==='toxic').reduce((sum,row)=>sum+row.n,0)))>0)!==f.hasToxicV10)return false;
 if(f.owner==='you'&&card.owner!==a||f.commander&&!card.commander||f.anyCounter&&!Object.values(card.counters||{}).some(n=>n>0))return false;
 if(f.enteredThisTurn&&card.meta._enteredTurn!==ctx.game.turnNo||f.attackedThisTurn&&card.meta._attackedTurn!==ctx.game.turnNo)return false;
 if(f.alternatives&&!f.alternatives.some(alternative=>matchesTarget(card,alternative,ctx,source)))return false;
 if(!matches(card,f.what)||f.controller==='you'&&card.ctrl!==a||f.controller==='opponent'&&card.ctrl===a||f.excludeSelf&&card===source)return false;
 const sup=card.cur?.super||card.def.super||[];
 if(f.subtype&&!card.hasSub(f.subtype)||f.notSubtype&&card.hasSub(f.notSubtype)||f.alsoType&&!card.is(f.alsoType)||f.notType&&card.is(f.notType))return false;
 if(f.excludedTypes?.some(type=>card.is(type)))return false;
 if(f.basic&&!sup.includes('Basic'))return false;
 if(f.token&&!card.isToken||f.nontoken&&card.isToken||f.tapped&&!card.tapped||f.untapped&&card.tapped)return false;
 if(f.hasCounter&&!(card.counters[f.hasCounter]>0)||f.withKeyword&&!card.kw(f.withKeyword)||f.withoutKeyword&&card.kw(f.withoutKeyword))return false;
 if(f.modifiedV9&&!Object.values(card.counters||{}).some(n=>n>0)&&!ctx.game.isModifiedCreature(card))return false;
 if(f.withoutCounter&&card.counters[f.withoutCounter]>0)return false;
 if(f.snow&&!sup.includes('Snow')||f.nonsnow&&sup.includes('Snow')||f.legendary&&!sup.includes('Legendary')||f.nonlegendary&&sup.includes('Legendary')||f.nonbasic&&sup.includes('Basic'))return false;
 if(f.nonblack&&card.colors.includes('B')||f.nonartifact&&card.is('Artifact'))return false;
 if(f.color){const symbol={white:'W',blue:'U',black:'B',red:'R',green:'G'}[f.color];if(symbol?!card.colors.includes(symbol):f.color==='colorless'?card.colors.length>0:f.color==='multicolored'?card.colors.length<2:card.colors.length!==1)return false;}
 if(f.notColor){const symbol={white:'W',blue:'U',black:'B',red:'R',green:'G'}[f.notColor];if(symbol?card.colors.includes(symbol):!card.colors.length)return false;}
 if(f.colorsAny&&!f.colorsAny.some(c=>card.colors.includes(c)))return false;
 if(f.stat){const threshold=typeof f.threshold==='object'?countValue(ctx,source,f.threshold,ctx.countSnapshot):f.threshold;if(f.comparison==='equal'?card[f.stat]!==threshold:f.comparison==='less'?card[f.stat]>threshold:card[f.stat]<threshold)return false;}
 if(f.attacking&&!card.attacking||f.blocking&&!card.blocking||f.attackingOrBlocking&&!card.attacking&&!card.blocking)return false;
 if(f.enchanted&&!card.attachments.some(id=>ctx.game.byIid(id)?.hasSub('Aura'))||f.equipped&&!card.attachments.some(id=>ctx.game.byIid(id)?.hasSub('Equipment')))return false;
 return true;
}
export function stageCount(MTG,ctx,node,helpers){
  if(stageCommonCountV22(MTG,ctx,node))return;
  if(stageSpellsCountV21(MTG,ctx,node,helpers))return;
 if(stageCostsCountV20(MTG,ctx,node,helpers))return;
 if(stagePermanentCountV20(MTG,ctx,node,helpers))return;
 if(node?.kind==='transformed-permanents-v19'){const def=Object.values(MTG.DEFS).find(def=>def.oracleFaces?.layout==='transform'&&def.oracleFaces.faces.every(face=>face.def.types.includes('Creature')&&Number(face.def.toughness)>0&&!face.def.bomDaybound&&!face.def.bomNightbound));assert.ok(def);for(let i=0;i<3;i++){const card=helpers.permanent(MTG,ctx.game,ctx.a,def);MTG.OracleV8Faces.setFace(card,'back');}ctx.game.recalc();return;}
 if(node?.kind==='sacrificed-count-v19'){ctx.a.turnState.oracleSacrificedV19=3;return;}
 if(['bound-x-v10','event-spell-mv-v10','event-mana-spent-v10','cast-mana-spent-v10'].includes(node?.kind))return;
 if(node?.kind==='difference-v10'){stageCount(MTG,ctx,node.left,helpers);stageCount(MTG,ctx,node.right,helpers);return;}
 if(node?.kind==='one-less-v55'){stageCount(MTG,ctx,node.value,helpers);return;}
 if(stagePermanentCount(MTG,ctx,node,helpers))return;
 if(stageCastingRuleCount(MTG,ctx,node,helpers))return;
  if(typeof node!=='object'||node===null)return;
  if(node.counterTotalV10||node.chromaV10||node.maxV10){
    const prior=new Set([...ctx.game.bf(),...ctx.game.players.flatMap(p=>[...p.graveyard,...p.exile,...p.hand])]);
    const base={...node};delete base.counterTotalV10;delete base.chromaV10;delete base.maxV10;
    stageCount(MTG,ctx,base,helpers);
    const added=[...ctx.game.bf(),...ctx.game.players.flatMap(p=>[...p.graveyard,...p.exile,...p.hand])].filter(card=>!prior.has(card));
    for(const [index,card] of added.entries()){
      if(node.counterTotalV10)card.counters[node.counterTotalV10]=index+1;
      if(node.chromaV10)card.def.cost='{'+node.chromaV10+'}{'+node.chromaV10+'/G}{2}';
      if(node.maxV10){if(node.maxV10==='mv')card.def.cost='{'+(index+1)+'}';else for(const stat of node.maxV10==='pt'?['power','toughness']:[node.maxV10])card.def[stat]=String(index+2+(stat==='toughness'?1:0));}
    }
    ctx.game.recalc();return;
  }
  if(node.kind==='source-attachments'){
    if(ctx.countSource)for(let n=0;n<2;n++){
      const attachment=helpers.permanent(MTG,ctx.game,ctx.a,helpers.fixtureDefinition('Counted attachment '+n,[node.what==='Aura'?'Enchantment':'Artifact'],{subtypes:[node.what==='permanent'?'Equipment':node.what]}));
      ctx.game.attach(attachment,ctx.countSource);
    }
    return;
  }
  if(node.kind==='opponent-poison-total'){ctx.b.poison=3;return;}
  if(node.kind==='opponent-count')return;
  if(node.kind==='creature-total-power'){helpers.permanent(MTG,ctx.game,ctx.a,helpers.fixtureDefinition('Total power counted',['Creature'],{power:'8',toughness:'10'}));return;}
  if(['sacrificed-stat','destroyed-count','damage-dealt','life-lost','event-amount','event-card-counters','event-card-stat','counter-payment-v8'].includes(node.kind))return;
  if(node.kind==='max-stat'){for(const filter of node.filters){const card=helpers.stageGenericTarget(MTG,ctx,filter,'entry-maximum');if(!filter.stat)card.def.power='3';}ctx.game.recalc();return;}
  if(node.kind==='devotion'){helpers.permanent(MTG,ctx.game,ctx.a,helpers.fixtureDefinition('Devotion counted',['Enchantment'],{cost:'{'+node.colors[0]+'}{'+node.colors[0]+'}'}));return;}
  if(node.kind==='party'){for(const type of ['Cleric','Rogue','Warrior','Wizard'])helpers.permanent(MTG,ctx.game,ctx.a,helpers.fixtureDefinition('Party '+type,['Creature'],{subtypes:[type],power:'1',toughness:'20'}));return;}
  if(node.kind==='turn-count'){ctx.a.turnState[node.field]=3;return;}
  if(node.kind==='attacked-creature-count-v10'){
    for(let i=0;i<3;i++){const card=helpers.permanent(MTG,ctx.game,ctx.a,helpers.fixtureDefinition('Counted attacker '+i,['Creature'],{power:'1',toughness:'20'}));ctx.game.recordCombatObjectEvent(card,'attacks');}
    return;
  }
  if(node.kind==='died-count'){ctx.game.diedThisTurn.push({types:['Creature'],subtypes:node.subtypeV16?[node.subtypeV16]:[]},{types:['Creature'],subtypes:node.subtypeV16?[node.subtypeV16]:[]});return;}
  if(['source-stat','explicit-source-stat','target-stat','source-counters','paid-colors','source-devoured-v9'].includes(node.kind))return;
  if(node.kind==='life-total'||node.kind==='lowest-life-v14')return;
  if(node.kind==='starting-life-v9')return;
  if(node.kind==='target-count'){
    const target=node.target?.kind==='target-controller'?[ctx.oracleProofTargets?.[node.target.index]].flat()[0]?.ctrl:typeof node.target==='number'?ctx.oracleProofTargets?.[node.target]:node.target==='event-player'?ctx.eventPlayer||ctx.conditionPlayerV9||ctx.b:ctx.b;
    assert.ok(target instanceof MTG.Player,'a relative count needs its actual targeted or event player');
    stageCount(MTG,{...ctx,a:target,b:target===ctx.a?ctx.b:ctx.a},node.count,helpers);return;
  }
  if(node.kind==='sum'){for(const item of node.values)stageCount(MTG,ctx,item,helpers);return;}
  if(node.unique==='types'){for(const name of ['Forest','Grizzly Bears','Sol Ring','Doom Blade','Rancor','Divination'])helpers.zoneCard(MTG,ctx.a,name,'graveyard');return;}
  if(node.unique==='mana-values'){for(let n=0;n<6;n++)helpers.zoneCard(MTG,ctx.a,helpers.fixtureDefinition('Mana value '+n,['Sorcery'],{cost:'{'+n+'}'}),'graveyard');return;}
  if(node.unique==='basic-land-types'){for(const name of ['Plains','Island','Swamp','Mountain','Forest'])helpers.permanent(MTG,ctx.game,ctx.a,name);return;}
  if(node.filters){for(const target of node.filters)for(let i=0;i<3;i++){const card=helpers.stageGenericTarget(MTG,ctx,{...target,controller:node.controller==='opponents'?'opponent':node.controller==='all'?target.controller:'you',zone:node.zone==='battlefield'?'battlefield':'graveyard'},target.legendary?'legendary-count-'+ctx.game.bf().length+'-'+i:i);if(node.zone&&card.zone!==node.zone){card.owner[card.zone].splice(card.owner[card.zone].indexOf(card),1);card.zone=node.zone;card.owner[node.zone].push(card);}if(node.aggregate&&!target.stat){card.def.power='3';card.def.toughness='4';card.def.cost='{2}';}}ctx.game.recalc();return;}
  const {game,a,b}=ctx;
  const p=node.controller==='opponents'?b:a;
  const types=['Artifact','Creature','Enchantment','Land','Instant','Sorcery'].filter(type=>new RegExp(type,'i').test(node.what));
  const type=types[0]||'Creature';
  for(let i=0;i<3;i++){
    const def=helpers.fixtureDefinition(node.name||'V5 counted '+i,[type],{subtypes:[node.what.replace(/ permanent$/,''),'Forest'],colorsOverride:['G','W'],power:'3',toughness:'20'});
    const card=new MTG.CardInst(def,p);card.zone=node.zone;card.ctrl=p;
    if(node.zone==='battlefield')game.battlefield.push(card);else p[node.zone].push(card);
  }
  game.recalc();
}

export async function characteristicProof(MTG,entry,op,role,h){
  const ctx=h.gameFor(MTG,[h.decision(),h.decision()],{ai:role==='ai'});
  const {game,a}=ctx;h.fund(a);h.fillLibrary(MTG,a,30);
  stageOracleCastingCosts(MTG,ctx,entry,h);
  stageEntryCastingRules(MTG,ctx,entry,h);
  if(op.count.kind!=='life-total')stageCount(MTG,ctx,op.count,h);
  const source=h.zoneCard(MTG,a,entry.raw.name,'hand');
  // A characteristic printed on a transforming card's back face only defines
  // that permanent while it is turned to that face on the battlefield; in every
  // other zone the card shows its front face instead.
  const backFaceOnly=entry.oracleLayout==='transform'&&entry.oracleFace==='back';
  const check=()=>{
    if(backFaceOnly&&source.zone!=='battlefield')return;
    const value=countValue(ctx,source,op.count)*op.multiply+op.offset;
    if(op.power)assert.equal(source.power,value,entry.raw.name+': CDA power in '+source.zone);
    if(op.toughness)assert.equal(source.toughness,value+op.toughnessOffset,entry.raw.name+': CDA toughness in '+source.zone);
  };
  check();await game.move(source,'graveyard');check();await game.move(source,'hand');
  assert.equal(await game.castSpell(a,source,{from:'hand'}),true);await h.resolveAll(game);
  if(source.zone==='battlefield'){
    // Continuous bonuses are separate operation proofs. CDA is evaluated before them.
    const modifiers=(entry.implementation||[]).filter(o=>o.kind==='generic-static');
    if(!modifiers.length)check();
    await game.move(source,'exile');check();
  }else check();
  return 4;
}

export async function combatRestrictionProof(MTG,ctx,card,op,h,label){
 let activationChecks=0;
 if(op.nonmanaDisabledV14){
   const original=card.def,ability={label:'Nonmana prohibition witness',cost:{mana:'{0}'},run:async()=>{}};
   try{card.def={...original,abilities:[ability],mana:[{cost:{tap:true},produce:[{C:1}]}]};card.sick=false;card.tapped=false;ctx.game.recalc();
     assert.equal(card.cur.nonmanaDisabledV14,true);assert.equal(ctx.game.activatableList(card.ctrl).some(entry=>entry.card===card&&!entry.manaAbility&&!entry.turnFaceUp),false);assert.equal(await ctx.game.activateAbility(card.ctrl,{card,ability,idx:0}),false);
     assert.ok(ctx.game.manaSources(card.ctrl).some(entry=>entry.card===card),label+': mana exception remains usable');activationChecks+=4;
   }finally{card.def=original;ctx.game.recalc();}
 }
 if(op.cantCrewV14){assert.equal(card.cur.cantCrewV14,true,label+': explicit crew prohibition');activationChecks++;}
 if(op.lure){
   const {game}=ctx,opponent=game.players.find(player=>player!==card.ctrl);
   const blockers=Array.from({length:2},(_,i)=>h.permanent(MTG,game,opponent,h.fixtureDefinition('Lure blocker '+i,['Creature'],{power:'1',toughness:'20',colorsOverride:[],kws:['flying','reach',...(card.kw('shadow')?['shadow']:[]),'horsemanship']})));
   assert.equal(card.cur.lure,true,label+': all-blockers requirement is active');card.attacking=opponent;card.blockedBy=[];
   // An explicit minimum of one is the ordinary minimum. It exercises the
   // authoritative requirement solver without starting a second combat.
   const old=card.cur.minBlockers;card.cur.minBlockers=old||1;
   for(const blocker of blockers)assert.equal(game.canBlock(blocker,card),true,label+': blocker is eligible');
   game.completeRequiredBlocks([card],blockers);assert.equal(card.blockedBy.length,2,label+': every eligible creature is required to block');
   card.cur.minBlockers=old;card.blockedBy=[];for(const blocker of blockers){blocker.blocking=null;blocker.blockingAlso=[];}activationChecks+=4;
 }
 if(op.toxicV10){
   const {game}=ctx,opponent=game.players.find(player=>player!==card.ctrl),n=MTG.oracleToxicValueV10(card),poison=opponent.poison||0;
   assert.ok(n>=op.toxicV10,label+': numeric toxic grant is active');
   await game.damagePlayer(card,opponent,1,{combat:true});assert.equal(opponent.poison,poison+n,label+': combat damage uses total toxic value');activationChecks+=2;
 }
 if(op.activationDisabled){
   const original=card.def,ability={cost:{},run:async()=>{throw new Error('Prohibited ability ran');}};
   try{
     card.def={...original,kws:[...(original.kws||[]),'vigilance'],abilities:[ability],mana:{cost:{tap:true},produce:[{G:1}]}};
     ctx.game.recalc();
     assert.equal(card.cur.activationDisabled,true,label+': activation prohibition survives recalculation');
     assert.equal(card.kw('vigilance'),true,label+': prohibition preserves keywords');
     assert.equal(ctx.game.activatableList(card.ctrl).some(entry=>entry.card===card&&!entry.turnFaceUp),false,label+': prohibited actions absent from real player and AI action list');
     assert.equal(ctx.game.manaSources(card.ctrl).some(entry=>entry.card===card),false,label+': prohibited mana source unavailable');
     assert.equal(await ctx.game.activateAbility(card.ctrl,{card,ability,idx:0}),false,label+': stale activation rejected');
     activationChecks=5;
   }finally{card.def=original;ctx.game.recalc();}
 }
 const extra = await combatExtraProof(MTG,ctx,card,op.combatRule,h,label); if(extra !== null)return extra;
 if(op.mustAttack){assert.equal(ctx.game.isForcedToAttack(card),true,label+': resolved attack requirement');return 1;}
 if(op.combatRule?.kind==='block-capacity'){
   const rule=op.combatRule,capacity=ctx.game.blockerCapacity(card);
   assert.ok(rule.any?capacity===Infinity:capacity>=1+(rule.additional||0),label+': current blocking capacity includes resolved effect');
   const opponent=card.ctrl===ctx.a?ctx.b:ctx.a;
   const attackers=Array.from({length:Math.min(capacity,3)},(_,index)=>h.permanent(MTG,ctx.game,opponent,h.fixtureDefinition('Capacity proof attacker '+index,['Creature'],{power:'1',toughness:'20'})));
   assert.equal(ctx.game.blockDeclarationLegal(attackers,attackers.map(attacker=>({blocker:card,attacker}))),true,label+': real declaration accepts all capacity slots');
   return 2;
 }
 if(!['cantAttack','cantBlock','unblockable','blockOnlyFlying','attackerFilters','relativeAttackerPower','blockerFilters','defenderRule','cantAttackSourceController'].some(key=>op[key]))return activationChecks;
 const {game,a,b}=ctx;let checks=activationChecks;
 const opponent=card.ctrl===a?b:a;
 const probe=h.permanent(MTG,game,opponent,h.fixtureDefinition('Combat legality probe',['Creature'],{power:'1',toughness:'20',colorsOverride:[],kws:[]}));
 if(op.cantAttack){assert.equal(card.cur.cantAttack,true,label+': attack restriction applied');assert.equal(game.canAttackAtAll(card),false);checks++;}
 if(op.cantBlock){assert.equal(game.canBlock(card,probe),false,label+': block restriction applied');checks++;}
 if(op.unblockable){assert.equal(game.canBlock(probe,card),false,label+': evasion applied');checks++;}
 if(op.blockOnlyFlying){assert.equal(game.canBlock(card,probe),false,label+': ground attacker rejected');assert.equal(card.cur.blockOnlyFlying,true);checks++;}
 if(op.attackerFilters||op.relativeAttackerPower){
   const attackers=[probe];for(const filter of op.attackerFilters||[])attackers.push(h.stageGenericTarget(MTG,ctx,{...filter,controller:card.ctrl===a?'opponent':'you'},'restricted-attacker'));
   for(const power of [card.power-1,card.power,card.power+1])attackers.push(h.permanent(MTG,game,opponent,h.fixtureDefinition('Attacker power probe',['Creature'],{power:String(power),toughness:'20',colorsOverride:[]})));
   let matches=0;for(const attacker of attackers){const match=op.relativeAttackerPower?(op.relativeAttackerPower==='greater'?attacker.power>card.power:attacker.power<card.power):op.attackerFilters.some(filter=>matchesTarget(attacker,filter,ctx,card));if(match){matches++;assert.equal(game.canBlock(card,attacker),false,label+': forbidden attacker rejected');}}
   assert.ok(matches,label+': attacker quality exercised');checks+=matches;
 }
 if(op.blockerFilters){
   const blockers=[probe];for(const filter of op.blockerFilters)blockers.push(h.stageGenericTarget(MTG,ctx,{...filter,controller:card.ctrl===a?'opponent':'you'},'restricted-blocker'));
   for(const power of [0,1,2,3,4,8])blockers.push(h.permanent(MTG,game,opponent,h.fixtureDefinition('Blocker power probe',['Creature'],{power:String(power),toughness:'20',colorsOverride:[]})));
   let rejected=0;for(const blocker of blockers){const match=op.blockerFilters.some(filter=>matchesTarget(blocker,filter,ctx,card));if(op.blockOnly?!match:match){rejected++;assert.equal(game.canBlock(blocker,card),false,label+': forbidden blocker rejected');}}
   assert.ok(rejected,label+': blocker quality exercised');checks+=rejected;
 }
 if(op.defenderRule){
   const filters=op.defenderRule.filters,present=()=>game.bf().some(permanent=>filters.some(filter=>matchesTarget(permanent,filter,{...ctx,a:opponent,b:card.ctrl},card)));
   for(const permanent of game.bf().slice())if(filters.some(filter=>matchesTarget(permanent,filter,{...ctx,a:opponent,b:card.ctrl},card)))await game.move(permanent,'hand');
   assert.equal(present(),false);assert.equal(game.canAttackTarget(card,opponent),!op.defenderRule.require,label+': defender without required permanent');
   for(const filter of filters)h.stageGenericTarget(MTG,ctx,{...filter,controller:card.ctrl===a?'opponent':'you'},'defender-rule');
   assert.equal(present(),true);assert.equal(game.canAttackTarget(card,opponent),op.defenderRule.require,label+': defender with required permanent');checks+=2;
 }
 if(op.cantAttackSourceController){assert.equal(game.canAttackTarget(card,a),false,label+': protected controller cannot be attacked');const walker=h.permanent(MTG,game,a,h.fixtureDefinition('Protected walker',['Planeswalker'],{loyalty:'5'}));assert.equal(game.canAttackTarget(card,walker),!op.includePlaneswalkers,label+': planeswalker restriction boundary');checks+=2;}
 return checks;
}

export async function grantedMechanicProof(MTG,ctx,recipient,mechanic,h){
 const {game,a,b}=ctx,kind=mechanic.kind.slice(9),controller=recipient.ctrl,opponent=controller===a?b:a;
 const grants=[...(recipient.cur.extraTriggers||[]),...(recipient.def.triggers||[])].filter(t=>t.desc?.toLowerCase().startsWith(kind.replace('battle-cry','battle cry')));assert.ok(grants.length,'recipient has its granted '+kind+' trigger');
 const attacker=recipient.is('Creature')?recipient:h.permanent(MTG,game,controller,'Grizzly Bears');attacker.attacking=opponent;attacker.blockedBy=[];attacker.wasBlocked=false;game.combat={attackers:[attacker],defenders:new Map()};
 const power=attacker.power,life=opponent.life,counters=recipient.counters['+1/+1']||0,oldTokens=new Set(game.bf());let blocker,ally;
 if(kind==='exalted')await game.emit('attackersDeclared',{player:controller,attackers:[attacker]});
 else if(kind==='afflict')await game.emit('becomesBlocked',{attacker,blockers:[h.permanent(MTG,game,opponent,'Grizzly Bears')]});
 else if(kind==='flanking'){blocker=h.permanent(MTG,game,opponent,h.fixtureDefinition('Oracle flanking victim',['Creature'],{power:'3',toughness:'20'}));blocker.blocking=attacker.iid;await game.emit('blocks',{attacker,blocker});}
 else if(kind==='prowess-v10'){
   h.fillLibrary(MTG,controller,20);
   const spell=h.zoneCard(MTG,controller,'Opt','hand');h.fund(controller,100);
   assert.equal(await game.castSpell(controller,spell,{from:'hand'}),true,'prowess observes an actual noncreature cast');
 }
 else if(kind==='mentor'||kind==='training'||kind==='battle-cry'){
   ally=h.permanent(MTG,game,controller,h.fixtureDefinition('Granted ability attacker',['Creature'],{power:String(kind==='training'?recipient.power+5:Math.min(recipient.power-1,0)),toughness:'20'}));ally.attacking=opponent;
   if(kind==='mentor'){const decide=controller.controller.decide.bind(controller.controller);controller.controller.decide=(g,q)=>q.type==='chooseTargets'&&q.candidates?.includes(ally)?[ally]:decide(g,q);}
   await game.emit(kind==='training'?'attackersDeclared':'attacks',kind==='training'?{player:controller,attackers:[recipient,ally]}:{card:recipient,player:controller,defender:opponent});
 }
 else if(kind==='bushido')await game.emit('becomesBlocked',{attacker:recipient,blockers:[h.permanent(MTG,game,opponent,'Grizzly Bears')]});
 else if(kind==='afterlife')await game.move(recipient,'graveyard');
 else if(kind==='renown')await game.combatDamage(controller,attacker.kw('first strike')||attacker.kw('double strike')?'first':'normal');
 else assert.fail('Missing granted mechanic proof '+kind);
 await game.flushTriggers();assert.ok(game.stack.some(row=>row.srcCard===recipient&&grants.some(t=>t.run===row.run)),'granted trigger uses recipient as its source');await h.resolveAll(game);
 if(kind==='exalted'||kind==='prowess-v10')assert.ok(attacker.power>=power+1);
 else if(kind==='afflict')assert.equal(opponent.life,life-mechanic.n);
 else if(kind==='flanking')assert.equal(blocker.power,2);
 else if(kind==='mentor')assert.ok((ally.counters['+1/+1']||0)>=1);
 else if(kind==='training')assert.ok((recipient.counters['+1/+1']||0)>=counters+1);
 else if(kind==='battle-cry')assert.equal(ally.power,1);
 else if(kind==='bushido')assert.ok(recipient.power>=power+mechanic.n);
 else if(kind==='afterlife')assert.equal(game.bf().filter(c=>!oldTokens.has(c)&&c.isToken&&c.hasSub('Spirit')&&c.ctrl===controller).length,mechanic.n);
 else if(kind==='renown'){assert.equal(recipient.meta.renowned,true);assert.equal(recipient.counters['+1/+1'],counters+mechanic.n);}
 return 3;
}
export async function staticProof(MTG,entry,op,role,h){
 const printedOperationV16=op;
 const ctx=h.gameFor(MTG,[h.decision(),h.decision()],{ai:role==='ai'}),{game,a,b}=ctx;
 const source=h.permanent(MTG,game,a,entry.raw.name);
 await enterChosenColorSource(MTG,ctx,entry,source,h);
 op=bindChosenType(op,source.meta.oracleChosenSubtypeV16);
 ctx.countSource=source;
 if(op.protectionColorsV19){
  const target=op.scope==='self'?source:h.stageGenericTarget(MTG,ctx,op.filters[0],'color-protection');
  const red=h.fixtureDefinition('Red protection witness',['Creature'],{power:'1',toughness:'20',colorsOverride:['R']});
  if(op.protectionColorsV19==='self')target.def={...target.def,colorsOverride:['R']};else h.permanent(MTG,game,a,red);game.recalc();
  for(const color of ['R','U',null]){const origin=h.permanent(MTG,game,b,h.fixtureDefinition('Color damage '+color,['Creature'],{power:'1',toughness:'20',colorsOverride:color?[color]:[]}));assert.equal(game.isProtectedFrom(target,origin),color==='R'||op.protectionColorsV19==='own-permanents'&&game.bf().some(c=>c.ctrl===a&&c.colors.includes(color)));}
  const origin=h.permanent(MTG,game,b,red);assert.equal(await game.damageCreature(origin,target,1),0);if(target!==source){await game.move(source,'exile');assert.equal(game.isProtectedFrom(target,origin),false);}return 5;
 }
 if(op.keywordBanV18){const target=h.stageGenericTarget(MTG,ctx,op.filters[0],'keyword-ban');target.def={...target.def,kws:[op.keywordBanV18]};game.recalc();assert.equal(target.kw(op.keywordBanV18),false);MTG.E.grantUntilEOT(game,target,[op.keywordBanV18]);assert.equal(target.kw(op.keywordBanV18),false);await game.move(source,'exile');assert.equal(target.kw(op.keywordBanV18),true);return 3;}
 if(op.counterBanV18){const target=op.scope==='self'?source:h.stageGenericTarget(MTG,ctx,op.filters[0],'counter-ban');for(const kind of ['+1/+1','-1/-1','charge']){const old=target.counters[kind]||0;game.addCounters(target,kind,2);assert.equal(target.counters[kind]||0,old+(op.counterBanV18==='all'||op.counterBanV18===kind?0:2));}await game.move(source,'exile');if(target!==source){const old=target.counters['+1/+1']||0;game.addCounters(target,'+1/+1',1);assert.equal(target.counters['+1/+1'],old+1);}return 4;}
 if(op.targetRestrictionV18){
  const target=op.scope==='self'?source:h.stageGenericTarget(MTG,ctx,op.filters[0],'target-protection'),rule=op.targetRestrictionV18;
  for(const color of ['W','U','B','R','G',null])for(const player of [a,b]){
   const origin=h.zoneCard(MTG,player,h.fixtureDefinition('Target quality '+color,['Instant'],{colorsOverride:color?[color]:[]}),'hand');
   const blocked=(!rule.opponentsOnly||player!==a)&&(rule.colorsFromSelfV19?target.colors.includes(color):(color===rule.color)!==rule.negate);
   assert.equal(game.legalTargets(MTG.T.creature(),origin,player).includes(target),!blocked,entry.raw.name+': exact source color and controller restriction');
  }
  const origin=h.permanent(MTG,game,b,'Grizzly Bears');target.damage=0;assert.equal(await game.damageCreature(origin,target,1),1,entry.raw.name+': target restriction does not prevent untargeted damage');
  await game.move(source,'exile');if(target!==source)assert.equal(game.legalTargets(MTG.T.creature(),origin,b).includes(target),true);return 14;
 }
 if(op.flashCleanupV10){
   await game.move(source,'hand');game.turnPlayer=b;game.phase='end';h.fund(a,100);
   const aura=entry.implementation.find(row=>row.kind==='aura-target');if(aura)h.stageGenericTarget(MTG,ctx,h.auraProofTarget(aura,'you'),'flash-cleanup-host');
   assert.equal(game.canCastTiming(a,source,{}),true);assert.equal(await game.castSpell(a,source,{from:'hand'}),true);await h.resolveAll(game);
   assert.equal(source.zone,'battlefield');assert.ok(game.delayed.some(row=>row.src===source&&row.on==='cleanupStep'));
   await game.emit('cleanupStep',{player:b});await h.resolveAll(game);assert.equal(source.zone,'graveyard');return 5;
 }
 if(op.castTimingV10){
   await game.move(source,'hand');game.turnPlayer=b;game.phase='end';h.fund(a,100);
   assert.equal(game.canCastTiming(a,source,{}),false,entry.raw.name+': printed condition required on opponent turn');
   stageCondition(MTG,ctx,op.condition,source,h);game.recalc();
   assert.equal(game.canCastTiming(a,source,{}),true,entry.raw.name+': fulfilled printed condition grants instant timing');
   const other=h.zoneCard(MTG,a,'Grizzly Bears','hand');assert.equal(game.canCastTiming(a,other,{}),false,entry.raw.name+': permission applies only to this spell');
   assert.equal(MTG.oracleFlashGranted(game,a,source,{faceDownCast:true}),false,entry.raw.name+': face-down casting does not inherit printed permission');
   if(op.condition.kind==='count-comparison'&&op.condition.count.zone==='graveyard')for(const card of a.graveyard.slice())await game.move(card,'exile');
   else stageFalseCondition(MTG,ctx,op.condition,source,h);
   game.recalc();assert.equal(game.canCastTiming(a,source,{}),false,entry.raw.name+': timing rechecks the removed condition');
   const pool=Object.values(a.pool).reduce((sum,n)=>sum+n,0);
   assert.equal(await game.castSpell(a,source,{from:'hand'}),false,entry.raw.name+': direct stale cast rejected');
   assert.equal(source.zone,'hand');assert.equal(Object.values(a.pool).reduce((sum,n)=>sum+n,0),pool);return 8;
 }
 if(op.hexproofFiltersV10){
   for(const filter of op.hexproofFiltersV10){const origin=h.stageGenericTarget(MTG,ctx,{...filter,controller:'opponent'},'hexproof-origin');
     const spec=MTG.T.creature();assert.equal(game.legalTargets(spec,origin,b).includes(source),false,'opponent source quality cannot target');
     assert.equal(game.legalTargets(spec,origin,a).includes(source),true,'controller may still target its own hexproof creature');
     source.damage=0;assert.equal(await game.damageCreature(origin,source,1),1,'hexproof does not prevent untargeted damage');
   }return op.hexproofFiltersV10.length*3;
 }
 if(op.conditionSubject!=='affected')stageCondition(MTG,ctx,op.condition,source,h);
 if(op.multiplier)stageCount(MTG,ctx,op.multiplier,h);
 game.recalc();
 if(op.otherUntapV10){
   const target=op.scope==='self'?source:op.filters?h.stageGenericTarget(MTG,ctx,{...op.filters[0],controller:'you'},'other-untap'):h.permanent(MTG,game,a,'Grizzly Bears');
   game.recalc();game.tap(target);game.turnPlayer=b;
   const {phaseEntryV10}=await import('./oracle-v10-turn-proof.mjs');
   await phaseEntryV10(game,b,'untap');assert.equal(target.tapped,false,entry.raw.name+': actual opponent untap step untaps the affected permanent');
   MTG.OracleV8AbilityLoss.add(game,[source],{temporary:true,keywords:[]});game.tap(target);
   await phaseEntryV10(game,b,'untap');assert.equal(target.tapped,true,entry.raw.name+': ability loss removes the extra untap');return 3;
 }
 if(op.grantedMechanicV9){
   const target=op.scope==='self'?source:op.filters?h.stageGenericTarget(MTG,ctx,op.filters[0],'granted-mechanic'):h.permanent(MTG,game,a,h.semanticSubtypeFixture(op));
   if(target.hasSub('Aura')){const host=h.permanent(MTG,game,target.ctrl,'Grizzly Bears');target.attachedTo=host.iid;host.attachments.push(target.iid);}
   game.recalc();return grantedMechanicProof(MTG,ctx,target,op.grantedMechanicV9,h);
 }
 if(op.scope==='self'&&(op.attackerFilters||op.relativeAttackerPower||op.defenderRule||op.blockOnlyFlying))return combatRestrictionProof(MTG,ctx,source,op,h,entry.raw.name);
 if(op.scope==='filtered-permanents'&&op.blockerFilters){
  const target=h.stageGenericTarget(MTG,ctx,{...op.filters[0],what:'creature',controller:'you'},'evasion-recipient');target.attacking=b;
  const blockers=op.blockerFilters.map((filter,index)=>h.stageGenericTarget(MTG,ctx,{...filter,controller:'opponent'},'evasion-blocker-'+index));
  blockers.push(h.permanent(MTG,game,b,'Grizzly Bears'));game.recalc();
  let allowed=0,forbidden=0;
  for(const blocker of blockers){
   const match=op.blockerFilters.some(filter=>matchesTarget(blocker,filter,ctx,target));
   const expected=op.blockOnly?match:!match;
   if(expected)allowed++;else forbidden++;
   assert.equal(game.canBlock(blocker,target),expected,entry.raw.name+': printed blocker restriction');
  }
  assert.ok(allowed&&forbidden,entry.raw.name+': both legal and forbidden blockers are exercised');
  const original=source.def.statics,selected=original.find(layer=>layer.oracleOperation===printedOperationV16),power=target.power;
  assert.ok(selected,entry.raw.name+': continuous blocker descriptor');
  try{source.def.statics=original.filter(layer=>layer!==selected);game.recalc();
   for(const blocker of blockers)assert.equal(game.canBlock(blocker,target),true,entry.raw.name+': removing this layer restores blocking');
   assert.equal(power-target.power,op.power||0,entry.raw.name+': selected layer power contribution');
  }finally{source.def.statics=original;game.recalc();}
  return blockers.length*2+2;
 }
 if(op.blockerFilters||op.relativeBlockerPower){
   const blockers=[];
   for(const filter of op.blockerFilters||[])blockers.push(h.stageGenericTarget(MTG,ctx,{...filter,controller:'opponent'},'block-filter'));
   for(const filter of op.blockerFilters||[])if(filter.notSubtype)blockers.push(h.permanent(MTG,game,b,h.fixtureDefinition('Excluded subtype blocker',['Creature'],{subtypes:[filter.notSubtype],power:'2',toughness:'20'})));
   for(const power of [0,Math.max(0,source.power-1),source.power,source.power+1])for(const keywords of [[],['flying','reach'],['defender']])blockers.push(h.permanent(MTG,game,b,h.fixtureDefinition('V7 blocker',['Creature'],{power:String(power),toughness:'20',kws:keywords,colorsOverride:[]})));
   source.attacking=b;let matches=0,misses=0;
   for(const blocker of blockers){
     const match=op.relativeBlockerPower?(op.relativeBlockerPower==='greater'?blocker.power>source.power:blocker.power<source.power):op.blockerFilters.some(filter=>matchesTarget(blocker,filter,ctx,source));
     if(match)matches++;else misses++;
     const expected=op.blockOnly?!match:match;
     assert.equal(source.cur.cantBeBlockedBy(game,blocker),expected,entry.raw.name+': exact blocker quality restriction');
     if(expected)assert.equal(game.canBlock(blocker,source),false,entry.raw.name+': forbidden blocker rejected by engine');
   }
   assert.ok(matches>0&&misses>0,entry.raw.name+': both blocker quality branches');return blockers.length;
 }
 if(op.unblockable){const blocker=h.permanent(MTG,game,b,'Grizzly Bears');assert.equal(game.canBlock(blocker,source),false,entry.raw.name+': conditional unblockable is effective');return 1;}
 if(op.scope==='filtered-permanents'){
   const targets=op.filters.map((filter,index)=>{
     const branch=filter.alternatives?.[0],controller=filter.controller==='any'?(branch?.controller||'any'):filter.controller;
     const target=h.stageGenericTarget(MTG,ctx,{...filter,controller:controller==='any'?'opponent':controller},index);
     if(filter.combatPartnerV12){target.blocking=source.iid;source.attacking=target.ctrl;source.wasBlocked=true;source.blockedBy=[target];}
     assert.ok(matchesTarget(target,filter,ctx,source),entry.raw.name+': staged permanent satisfies its complete static filter');
     return target;
   });
   ctx.proofLockedTargets=targets;
   if(op.conditionSubject==='affected')for(const target of targets)stageCondition(MTG,op.affectedControllerV11?{...ctx,a:target.ctrl,b:game.players.find(player=>player!==target.ctrl)}:ctx,op.condition,target,h);
   else if(op.condition?.kind==='count-comparison')stageCondition(MTG,ctx,op.condition,source,h);
   for(const target of targets)for(const kw of op.removeKeywords||[])target.def.kws=[...(target.def.kws||[]),kw];
   game.recalc();
   const original=source.def.statics,selected=original.find(layer=>layer.oracleOperation===printedOperationV16);assert.ok(selected);
   const prior=targets.map(card=>({power:card.power,toughness:card.toughness,multiplier:op.multiplier?countValue(op.affectedControllerV11?{...ctx,a:card.ctrl}:ctx,op.multiplierSubject==='affected'?card:source,op.multiplier):1}));
   for(const target of targets){
     for(const kw of op.keywords||[])assert.equal(target.kw(kw),true,entry.raw.name+': filtered keyword');
     for(const kw of op.removeKeywords||[])assert.equal(target.kw(kw),false,entry.raw.name+': filtered removed keyword');
     if(op.cantAttack)assert.equal(target.cur.cantAttack,true);
     if(op.cantBlock)assert.equal(target.cur.cantBlock,true);
     if(op.cantUntap)assert.equal(target.cur.cantUntap,true,entry.raw.name+': matching permanent cannot untap in untap step');
     await combatRestrictionProof(MTG,ctx,target,op,h,entry.raw.name);
   }
   try{source.def.statics=original.filter(layer=>layer!==selected);game.recalc();
     targets.forEach((target,index)=>{assert.equal(prior[index].power-target.power,(op.power||0)*prior[index].multiplier);assert.equal(prior[index].toughness-target.toughness,(op.toughness||0)*prior[index].multiplier);});
   }finally{source.def.statics=original;game.recalc();}
   return Math.max(2,targets.length*2);
 }
 if(op.protectionQualities){
   for(const quality of op.protectionQualities){
     const type=quality.kind==='type'?quality.value:'Creature';
     const colors=quality.kind==='color'?[quality.value]:quality.kind==='multicolored'?['W','U']:quality.kind==='colored'||quality.kind==='monocolored'?['W']:[];
     const hostile=new MTG.CardInst(h.fixtureDefinition('V6 protection source',[type],{subtypes:[quality.kind==='subtype'?quality.value:'Test'],colorsOverride:colors}),b);
     hostile.zone='hand';b.hand.push(hostile);
     assert.equal(game.isProtectedFrom(source,hostile),true,entry.raw.name+': protection recognizes '+JSON.stringify(quality));
     assert.equal(await game.damageCreature(hostile,source,3),0,entry.raw.name+': protection prevents damage');
   }
   for(const kw of op.keywords||[])assert.equal(source.kw(kw),true,entry.raw.name+': accompanying keyword');
   return op.protectionQualities.length*2;
 }
 if(op.evasionMinBlockerPower!==undefined||op.evasionLessThanOwnPower||op.excludedBlockers||op.blockedOnlyByFlyingOrReach){
   const make=extras=>h.permanent(MTG,game,b,h.fixtureDefinition('V5 blocker',['Creature'],{power:'2',toughness:'20',kws:['flying','reach',...(source.kw('shadow')?['shadow']:[]),...(source.kw('horsemanship')?['horsemanship']:[])],colorsOverride:[],...extras}));
   let forbidden,legal;
   if(op.evasionMinBlockerPower!==undefined){forbidden=make({power:String(op.evasionMinBlockerPower)});legal=make({power:String(op.evasionMinBlockerPower-1)});}
   else if(op.evasionLessThanOwnPower){forbidden=make({power:String(source.power-1)});legal=make({power:String(source.power)});}
   else if(op.blockedOnlyByFlyingOrReach){forbidden=make({kws:[]});legal=make({kws:['flying']});}
   else if(op.excludedBlockers==='walls'){forbidden=make({subtypes:['Wall']});legal=make({subtypes:['Bear']});}
   else if(op.excludedBlockers==='artifact creatures'){forbidden=make({types:['Artifact','Creature']});legal=make({types:['Creature']});}
   else {forbidden=make({colorsOverride:[{white:'W',blue:'U',black:'B',red:'R',green:'G'}[op.excludedBlockers.split(' ')[0]]]});legal=make({colorsOverride:[]});}
   game.recalc();assert.equal(game.canBlock(forbidden,source),false,entry.raw.name+': excluded blocker');
   assert.equal(game.canBlock(legal,source),true,entry.raw.name+': legal blocker remains');return 2;
 }
 if(op.scope==='self'){
   if(!op.condition)await combatRestrictionProof(MTG,ctx,source,op,h,entry.raw.name);
   for(const kw of op.keywords||[])assert.equal(source.kw(kw),true,entry.raw.name+': conditional keyword '+kw);
   const original=source.def.statics;
   const generic=(entry.implementation||[]).filter(o=>o.kind==='generic-static');
   const index=generic.indexOf(op);
   // Remove only this continuous layer to measure its contribution, then
   // restore it. Card identity, zones, other abilities, and game state remain.
   const selected=original.find(s=>s.oracleOperation===printedOperationV16);assert.ok(selected,entry.raw.name+': continuous descriptor');
   const before={power:source.power,toughness:source.toughness};
   const multiple=op.multiplier?countValue(ctx,source,op.multiplier):1;
   try {source.def.statics=original.filter(s=>s!==selected);game.recalc();
     if(op.power)assert.equal(before.power-source.power,op.power*multiple,entry.raw.name+': power contribution');
     if(op.toughness)assert.equal(before.toughness-source.toughness,op.toughness*multiple,entry.raw.name+': toughness contribution');
   }finally{source.def.statics=original;game.recalc();}
   return 2;
 }
 const p=op.scope==='opponent-creatures'?b:a;
 const subtypes=op.subtype?[op.subtype]:[];
 const target=h.permanent(MTG,game,p,h.semanticSubtypeFixture(op));
 const opposite=h.permanent(MTG,game,p===a?b:a,h.semanticSubtypeFixture(op));
 if(op.subtype==='tapped'){target.tapped=true;opposite.tapped=true;}
 if(op.subtype==='attacking'){target.attacking=b;opposite.attacking=a;}
 if(op.subtype==='token'){target.isToken=true;opposite.isToken=true;}
 if(['enchanted','equipped'].includes(op.subtype?.toLowerCase()))for(const card of [target,opposite]){const equipped=op.subtype.toLowerCase()==='equipped',attachment=h.permanent(MTG,game,card.ctrl,h.fixtureDefinition('V6 actual attachment',[equipped?'Artifact':'Enchantment'],{subtypes:[equipped?'Equipment':'Aura']}));attachment.attachedTo=card.iid;card.attachments.push(attachment.iid);}
 game.recalc();
 const prior={power:target.power,toughness:target.toughness,opposite:opposite.power,source:source.power};
 const statics=source.def.statics,selected=statics.find(s=>s.oracleOperation===printedOperationV16);assert.ok(selected);
 try{source.def.statics=statics.filter(s=>s!==selected);game.recalc();
   assert.equal(prior.power-target.power,op.power||0,entry.raw.name+': selected controller receives power');
   assert.equal(prior.toughness-target.toughness,op.toughness||0,entry.raw.name+': selected controller receives toughness');
   assert.equal(prior.opposite-opposite.power,['all-creatures','all-other-creatures'].includes(op.scope)?(op.power||0):0,entry.raw.name+': opposite controller scope');
   if(['your-other-creatures','all-other-creatures'].includes(op.scope))assert.equal(source.power,prior.source,entry.raw.name+': source excluded');
 }finally{source.def.statics=statics;game.recalc();}
 for(const keyword of op.keywords||[])assert.equal(target.kw(keyword),true,entry.raw.name+': matching creature receives keyword');
 return 3;
}

export const mechanicKinds=new Set(['mechanic-unearth','mechanic-grave-return-self','mechanic-embalm','mechanic-eternalize','mechanic-soulshift','mechanic-modular','mechanic-fabricate','mechanic-living-weapon','mechanic-for-mirrodin','mechanic-offspring','mechanic-afflict','mechanic-ingest','mechanic-ninjutsu','mechanic-foretell','mechanic-retrace','doesnt-untap']);
for(const kind of ['amplify-v9','champion-v9','reconfigure-v9','recover-v9','mayhem-v9','devour-v9','skip-draw-v9'])mechanicKinds.add('mechanic-'+kind);
for(const kind of ['freerunning-v9','increment-v9','station-v9','leyline-v9'])mechanicKinds.add('mechanic-'+kind);
mechanicKinds.add('mechanic-player-shroud-v9');mechanicKinds.add('uncounterable-spells-v9');
mechanicKinds.add('mechanic-mutate-v10');
mechanicKinds.add('mechanic-start-engines-v10');
mechanicKinds.add('mechanic-deck-limit-v10');
mechanicKinds.add('mechanic-saddle-v10');
mechanicKinds.add('mechanic-saddle-crew-power-v10');
mechanicKinds.add('mechanic-prowess-v10');
mechanicKinds.add('mechanic-player-rule-v10');
mechanicKinds.add('mechanic-enters-prepared-v10');
mechanicKinds.add('mechanic-printed-keywords-v10');
mechanicKinds.add('mechanic-alternative-costs-v8');
mechanicKinds.add('mechanic-casting-choice-v8');
mechanicKinds.add('mechanic-awaken-v8');
mechanicKinds.add('mechanic-morph-cost-v8');
mechanicKinds.add('mechanic-equip-reduction-v8');
mechanicKinds.add('mechanic-upkeep-cost-v8');
mechanicKinds.add('mechanic-keyword-payment-v8');
mechanicKinds.add('mechanic-encore-v8');
mechanicKinds.add('mechanic-miracle-v8');
mechanicKinds.add('mechanic-zone-keyword-cost-v8');mechanicKinds.add('mechanic-cycling-rule-v8');
for(const kind of ['replicate','ravenous','graveyard-lands','conditional-alternative'])mechanicKinds.add('mechanic-'+kind);
for(const kind of ['harmonize-v8','ward-v8','strive-v8','level-up-v8'])mechanicKinds.add('mechanic-'+kind);
for(const kind of ['casualty','conspire','enlist','flash-surcharge','escape-counters'])mechanicKinds.add('mechanic-'+kind);
for(const kind of ['player-hexproof','additional-land','dethrone','rampage','mobilize','squad','blitz','warp','evoke','kicker','multikicker','escape','additional-costs','no-max-hand','echo','dash','dredge','plot','devour','graft','surge','spectacle','madness','buyback','split-second','jump-start','fading','vanishing','cumulative-upkeep'])mechanicKinds.add('mechanic-'+kind);
export async function proveSaddleCrewPowerV10(MTG,ctx,source,op,h){
 const {game,a}=ctx;game.untap(source);game.turnPlayer=a;game.phase='main1';
 const power=source.power,toughness=source.toughness,expected=op.toughness?toughness:power+op.bonus;
 assert.equal(game.vehicleCrewPower(source),expected);assert.equal(MTG.oracleSaddlePowerV10(source),power+(op.saddle?op.bonus:0));
 const vehicle=h.permanent(MTG,game,a,h.fixtureDefinition('Crew contribution witness',['Artifact'],{subtypes:['Vehicle'],power:'1',toughness:'20',crew:Math.max(1,expected)}));
 for(const card of game.creatures(a))if(card!==source)card.tapped=true;
 const action=game.activatableList(a).find(row=>row.card===vehicle&&row.crew);assert.ok(action);
 assert.equal(await game.activateAbility(a,action),true);assert.equal(source.tapped,true);assert.equal(vehicle.is('Creature'),false);await h.resolveAll(game);assert.equal(vehicle.is('Creature'),true);
 if(op.saddle){game.untap(source);const def=h.fixtureDefinition('Saddle contribution witness',['Creature'],{power:'1',toughness:'20'});assert.equal(MTG.applyOracleMechanic(def,{kind:'mechanic-saddle-v10',n:power+op.bonus}),true);const mount=h.permanent(MTG,game,a,def);vehicle.tapped=true;
   const row=game.activatableList(a).find(row=>row.card===mount&&row.ability.oracleSaddleV10);assert.ok(row);assert.equal(await game.activateAbility(a,row),true);assert.equal(source.tapped,true);await h.resolveAll(game);assert.equal(MTG.oracleIsSaddledV10(game,mount),true);
 }
 return op.saddle?12:7;
}
export async function mechanicProof(MTG,entry,op,role,h){
 const controller=h.decision({chooseX:(g,q)=>Math.min(3,q.max??3),chooseCards:(g,q)=>q.from.slice(0,q.max??q.min??1),chooseTargets:(g,q)=>q.candidates.slice(0,q.max??q.min??1),chooseOption:(g,q)=>q.options.find(o=>o.key==='yes')?.key||q.options[0].key});
 const ctx=h.gameFor(MTG,[controller,h.decision()],{ai:role==='ai'}),{game,a,b}=ctx;
 h.fund(a,100);h.fillLibrary(MTG,a,60);h.fillLibrary(MTG,b,60);
 for(let i=0;i<5;i++)h.zoneCard(MTG,a,'Forest','hand');
 const additionalFixtures=stageOracleCastingCosts(MTG,ctx,entry,h);
  stageEntryCastingRules(MTG,ctx,entry,h);
 for(const operation of entry.implementation){
   if(operation.kind==='copy-as-enters')h.stageGenericTarget(MTG,ctx,operation.filter,'copy-model');
    if(operation.kind==='aura-target')operation.targetV9?h.stageGenericTarget(MTG,ctx,h.auraProofTarget(operation),'mechanic-aura-host'):h.permanent(MTG,game,a,'Grizzly Bears');
   if(operation.kind==='spell-graveyard-return')h.zoneCard(MTG,a,'Grizzly Bears','graveyard');
   if(operation.kind==='spell-modal-generic')for(const mode of operation.modes)for(const [i,target]of mode.body.targets.entries())h.stageGenericTarget(MTG,ctx,target,i,mode.body.effects.find(effect=>effect.target===i));
   for(const [i,target] of (operation.targets||[]).entries())target.zone==='stack'?await h.stageGenericStackTarget(MTG,ctx,target,i):h.stageGenericTarget(MTG,ctx,target,i,operation.effects?.find(e=>e.target===i));
   const v4=operation.kind==='spell-v4'?operation:operation.v4Body;
   if(v4)for(const [i,target] of v4.targets.entries())await h.stageSpellV4Target(MTG,ctx,{name:entry.raw.name},target,v4.effects.find(e=>e.targetIds.includes(target.id)),h.spellV4TargetVariants(target)[0],i);
   if(operation.kind==='spell-counter'&&op.kind!=='mechanic-foretell'){
     await h.stageSpellV4Target(MTG,ctx,{name:entry.raw.name},{kind:'spell',zone:'stack',quantity:{min:1,max:1}},{kind:'counterSpell',targetIds:[]},'Instant',0);
   }else if(['spell-pump','spell-damage','spell-destroy','spell-bounce','spell-exile','spell-tap','spell-untap'].includes(operation.kind)){
     const what=(operation.what||'creature').replace(/^target /,'');
     h.stageGenericTarget(MTG,ctx,{...operation,what,controller:'any'},0,{action:operation.kind.slice(6),n:operation.n});
   }
 }
 for(const operation of entry.implementation||[])if(operation.kind==='attachment-grant'&&operation.multiplier)stageCount(MTG,ctx,operation.multiplier,h);
 if(JSON.stringify(entry.implementation).includes('"kind":"sacrificed-stat"')){for(const card of game.creatures(a))if(!card.def.oracleImplementation){card.def.power='3';card.def.toughness='4';}game.recalc();}
 const source=h.zoneCard(MTG,a,entry.raw.name,['mechanic-unearth','mechanic-grave-return-self','mechanic-embalm','mechanic-eternalize','mechanic-retrace','mechanic-escape'].includes(op.kind)?'graveyard':'hand');
 const cast=async()=>{if(source.is('Land'))assert.equal(await game.playLand(a,source),true,entry.raw.name+': mechanic real land play');else assert.equal(await game.castSpell(a,source,{from:'hand',xVal:3}),true,entry.raw.name+': mechanic paid cast');await h.resolveAll(game);};
 if(op.kind==='mechanic-enters-prepared-v10'){
   await cast();const copy=game.byIid(source.meta.preparedCopy);assert.equal(source.meta.prepared,true);assert.ok(copy);assert.equal(copy.zone,'exile');
   assert.equal(MTG.oraclePrepareV10(game,source),null,entry.raw.name+': cannot become prepared twice');
   MTG.OracleV8AbilityLoss.add(game,[source],{temporary:true,keywords:[]});assert.equal(source.meta.prepared,true,'ability loss preserves preparation');assert.equal(copy.zone,'exile');
   await game.move(source,'exile');assert.equal(copy.zone,'ceased');assert.equal(source.meta.prepared,false);return 7;
 }
 if(op.kind==='mechanic-printed-keywords-v10'){
   const victim=game.creatures().find(c=>c.ctrl!==a)||h.permanent(MTG,game,b,h.fixtureDefinition('Wither witness',['Creature'],{power:'10',toughness:'20'}));
   const priorDecide=a.controller.decide.bind(a.controller);a.controller.decide=(g,q)=>q.type==='chooseTargets'&&q.candidates.includes(victim)?[victim]:priorDecide(g,q);
   const old=victim.counters['-1/-1']||0;assert.equal(await game.castSpell(a,source,{from:'hand'}),true);await h.resolveAll(game);
   assert.equal(victim.damage,0);assert.equal(victim.counters['-1/-1'],old+3);return 3;
 }
 if(op.kind==='mechanic-player-rule-v10'){
   await cast();
   if(op.conditionV19)stageCondition(MTG,ctx,op.conditionV19,source,h);
   if(op.rule.startsWith('skip-')){
     const {phaseEntryV10}=await import('./oracle-v10-turn-proof.mjs'),phase=op.rule.slice(5);
     for(const player of [a,b]){
       const affected=op.players==='all'||player===a,land=h.permanent(MTG,game,player,'Forest');game.tap(land);
       const events=await phaseEntryV10(game,player,phase);
       if(phase==='untap')assert.equal(land.tapped,affected);
       else assert.equal(events.some(row=>row.name===({upkeep:'upkeep',draw:'drawStep'})[phase]),!affected);
     }
     await game.move(source,'exile');assert.equal(game.oracleShouldSkipV10(a,phase),false);return 5;
   }
   for(const player of [a,b]){
     const affected=op.players==='all'||(op.players==='you'?player===a:player!==a);
     if(op.rule==='no-land'){const land=h.zoneCard(MTG,player,'Forest','hand');game.turnPlayer=player;game.phase='main1';assert.equal(game.playableLands(player).includes(land),!affected);assert.equal(await game.playLand(player,land),!affected);}
     if(op.rule==='no-search'){assert.equal(game.canSearchLibrary(player),!affected);const found=h.zoneCard(MTG,player,'Forest','library'),spell=h.zoneCard(MTG,player,'Rampant Growth','hand'),lands=game.lands(player).length,library=player.library.length;game.turnPlayer=player;h.fund(player,100);assert.equal(await game.castSpell(player,spell,{from:'hand'}),true);await h.resolveAll(game);assert.equal(game.lands(player).length,lands+(affected?0:1));assert.equal(player.library.length,library-(affected?0:1));if(affected)assert.equal(found.zone,'library');}
     if(op.rule==='no-lose-win'){assert.equal(game.canLoseGame(player),!affected);assert.equal(game.canWinGame(player),player===a);}
   }
   if(op.rule==='no-lose-win'){a.life=0;await game.checkSBA();assert.equal(a.lost,false);await game.playerLoses(a,'Oracle test loss');assert.equal(a.lost,false);a.life=40;}
   await game.move(source,'exile');assert.equal(game.canSearchLibrary(a),true);assert.equal(game.canLoseGame(a),true);assert.equal(game.canWinGame(b),true);return 8;
 }
 if(op.kind==='mechanic-saddle-crew-power-v10'){await cast();return proveSaddleCrewPowerV10(MTG,ctx,source,op,h);}
 if(op.kind==='mechanic-saddle-v10'){
   await cast();game.phase='main1';game.turnPlayer=a;
   const helper=h.permanent(MTG,game,a,h.fixtureDefinition('Saddle payment witness',['Creature'],{power:String(Math.max(1,op.n)),toughness:'20'}));
   for(const card of game.creatures(a))if(card!==helper&&card!==source)card.tapped=true;
   const row=game.activatableList(a).find(row=>row.card===source&&row.ability.oracleSaddleV10);assert.ok(row);
   assert.equal(MTG.oracleIsSaddledV10(game,source),false);assert.equal(await game.activateAbility(a,row),true);assert.equal(helper.tapped,true);
   assert.equal(MTG.oracleIsSaddledV10(game,source),false,'saddle uses the Stack');await h.resolveAll(game);assert.equal(MTG.oracleIsSaddledV10(game,source),true);
   await game.move(source,'exile');await game.move(source,'battlefield',{ctrl:a});assert.equal(MTG.oracleIsSaddledV10(game,source),false,'a new permanent is not saddled');return 6;
 }
 if(op.kind==='mechanic-deck-limit-v10'){
   // A legal 99-card repeatable list needs no filler. A "0 Forest"
   // line is correctly rejected by the deck importer as an invalid count.
   const check=n=>MTG.importCommanderDeck('Commander\n1 Ashling, the Limitless\nDeck\n'+n+' '+entry.raw.name+
     (n<99?'\n'+(99-n)+' Forest':''));
   const allowed=check(op.limit==='all'?99:op.limit);assert.equal(allowed.ok,true,allowed.errors.map(row=>row.message).join('\n'));
   if(op.limit!=='all'){const forbidden=check(op.limit+1);assert.equal(forbidden.ok,false);assert.ok(forbidden.errors.some(row=>row.code==='singleton'));}
   await cast();return op.limit==='all'?2:4;
 }
 if(op.kind==='mechanic-start-engines-v10'){
   await h.resolveAll(game);game.turnPlayer=a;game.phase='main1';
   assert.equal(a.counters.speed,undefined);
   assert.equal(source.is('Land')?await game.playLand(a,source):await game.castSpell(a,source,{from:'hand'}),true);
   while(source.zone==='stack')await game.resolveTop();assert.equal(a.counters.speed,1,'SBA initializes speed before entry triggers resolve');
   await h.resolveAll(game);const initial=a.counters.speed;game.turnNo++;a.turnState.cslSpedUp=false;
   await game.loseLife(b,1);assert.equal(a.counters.speed,initial,'speed waits for the inherent trigger');
   await game.flushTriggers();const triggered=game.stack.find(object=>object.name==='Increase speed');assert.ok(triggered);assert.equal(triggered.card==null,true);
   assert.equal(await game.counterStackObject(triggered),true);await h.resolveAll(game);assert.equal(a.counters.speed,initial);
   await game.loseLife(b,1);await h.resolveAll(game);assert.equal(a.counters.speed,initial,'countering does not reset once per turn');
   await game.move(source,'hand');
   for(let speed=initial+1;speed<=4;speed++){game.turnNo++;a.turnState.cslSpedUp=false;await game.loseLife(b,1);assert.equal(a.counters.speed,speed-1);await h.resolveAll(game);assert.equal(a.counters.speed,speed);}
   game.turnNo++;a.turnState.cslSpedUp=false;await game.loseLife(b,1);await h.resolveAll(game);assert.equal(a.counters.speed,4);
   a.counters.energy=1;await MTG.E.proliferate(game,a);assert.equal(a.counters.speed,4,'speed is not a proliferatable counter');
   return 18;
 }
 if(op.kind==='mechanic-mutate-v10'){
   const host=h.permanent(MTG,game,a,'Grizzly Bears'),foreign=h.permanent(MTG,game,b,'Grizzly Bears'),human=h.permanent(MTG,game,a,'Valiant Rescuer'),artifact=h.permanent(MTG,game,a,'Sol Ring');
   const alternative=source.def.altCosts.find(cost=>cost.mutate&&cost.altCostStr===op.cost);assert.ok(alternative);
   const [spec]=game.spellTargetSpecs(source,alternative,a),legal=game.legalTargets(spec,source,a);
   assert.ok(legal.includes(host));for(const forbidden of [foreign,human,artifact])assert.equal(legal.includes(forbidden),false);
   const mana=Object.values(a.pool).reduce((sum,n)=>sum+n,0);
   assert.equal(await game.castSpell(a,source,{from:'hand',alt:alternative}),true);
   assert.ok(Object.values(a.pool).reduce((sum,n)=>sum+n,0)<mana);
   const chosen=game.stack.at(-1).targets[0],version=chosen.zoneVersion;await h.resolveAll(game);
   assert.equal(source.zone,'merged');assert.equal(chosen.zone,'battlefield');assert.equal(chosen.zoneVersion,version);
   assert.equal(chosen.mutateState.components.length,2);assert.equal(chosen.meta.c1920Mutations,1);
   await game.move(chosen,'hand');assert.equal(source.zone,'hand');assert.equal(chosen.zone,'hand');
   const ordinary=h.zoneCard(MTG,a,entry.raw.name,'hand');h.fund(a,100);assert.equal(await game.castSpell(a,ordinary,{from:'hand'}),true);await h.resolveAll(game);assert.equal(ordinary.zone,'battlefield');assert.equal(ordinary.mutateState,undefined);
   return 15;
 }
 if(op.kind==='mechanic-amplify-v9'){
   const same=h.zoneCard(MTG,a,entry.raw.name,'hand');
   await cast();assert.equal(same.zone,'hand');assert.ok(source.meta.oracleAmplifiedV9>=1);assert.equal(source.counters['+1/+1'],source.meta.oracleAmplifiedV9*op.n);return 3;
 }
 if(op.kind==='mechanic-player-shroud-v9'){
   await cast();const probe=h.zoneCard(MTG,b,'Shock','hand');
   for(const player of [a,b])assert.equal(game.legalTargets({what:'player'},probe,player).includes(a),false);
   await game.move(source,'exile');assert.equal(game.legalTargets({what:'player'},probe,b).includes(a),true);return 3;
 }
 if(op.kind==='uncounterable-spells-v9'){
   await cast();const spell=await h.stageGenericStackTarget(MTG,{...ctx,b:op.controller==='you'?a:b},{...op.target,controller:op.controller==='you'?'you':'opponent'},'uncounterable');
   assert.equal(await game.counterStackObject(spell),false);assert.ok(game.stack.includes(spell));await game.move(source,'exile');assert.equal(await game.counterStackObject(spell),true);await h.resolveAll(game);return 3;
 }
 if(op.kind==='mechanic-leyline-v9'){
   const before=Object.values(a.pool).reduce((sum,n)=>sum+n,0);await MTG.CDK.openingPermanents(game);await h.resolveAll(game);assert.equal(source.zone,'battlefield');assert.equal(Object.values(a.pool).reduce((sum,n)=>sum+n,0),before);return 2;
 }
 if(op.kind==='mechanic-freerunning-v9'){
   const alt=source.def.altCosts.find(row=>row.oracleFreerunningV9);assert.ok(alt);assert.equal(alt.cond(game,a,source),false);
   const attacker=h.permanent(MTG,game,a,h.fixtureDefinition('Oracle Freerunning Assassin',['Creature'],{power:'2',toughness:'20',subtypes:['Assassin']}));attacker.attacking=b;attacker.blockedBy=[];attacker.wasBlocked=false;game.combat={attackers:[attacker],defenders:new Map()};
   await game.combatDamage(a,'normal');await h.resolveAll(game);assert.equal(alt.cond(game,a,source),true);game.combat=null;game.phase='main2';game.step='main';
   assert.equal(await game.castSpell(a,source,{from:'hand',alt}),true);await h.resolveAll(game);assert.equal(source.castMeta.alt.oracleFreerunningV9,true);game.turnNo++;assert.equal(alt.cond(game,a,source),false);return 5;
 }
 if(op.kind==='mechanic-increment-v9'){
   await cast();const n=Math.max(1,Math.min(source.power,source.toughness)+1),other=new MTG.CardInst(h.fixtureDefinition('Oracle Increment Expensive Spell',['Creature'],{power:'1',toughness:'1',cost:'{'+n+'}'}),a);other.zone='hand';a.hand.push(other);const before=source.counters['+1/+1']||0;
   assert.equal(await game.castSpell(a,other,{from:'hand'}),true);await h.resolveAll(game);assert.equal(source.counters['+1/+1'],before+1);return 2;
 }
 if(op.kind==='mechanic-station-v9'){
   await cast();assert.equal(source.is('Creature'),false);const crew=h.permanent(MTG,game,a,h.fixtureDefinition('Oracle Station Crew',['Creature'],{power:String(op.threshold),toughness:'20'}));
   for(const card of game.creatures(a))if(card!==crew)card.tapped=true;
   const action=game.activatableList(a).find(row=>row.card===source&&row.ability?.label==='Station');assert.ok(action);assert.equal(await game.activateAbility(a,action),true);assert.equal(crew.tapped,true);await h.resolveAll(game);assert.equal(source.counters.charge,op.threshold);assert.equal(source.is('Creature'),true);return 5;
 }
 if(op.kind==='mechanic-recover-v9'){
   await game.move(source,'graveyard');const victim=h.permanent(MTG,game,a,'Grizzly Bears');await game.destroy(victim);await h.resolveAll(game);
   assert.equal(source.zone,'hand');
   await game.move(source,'graveyard');for(const color of ['W','U','B','R','G','C'])a.pool[color]=0;
   const next=h.permanent(MTG,game,a,'Grizzly Bears');await game.destroy(next);await h.resolveAll(game);assert.equal(source.zone,'exile');return 2;
 }
 if(op.kind==='mechanic-mayhem-v9'){
   await game.move(source,'graveyard');assert.equal(game.castableList(a).some(row=>row.card===source&&row.alt?.mayhem),false);
   await game.move(source,'hand');await game.discard(a,[source]);
   const offer=game.castableList(a).find(row=>row.card===source&&row.alt?.mayhem);assert.ok(offer);assert.equal(offer.alt.altCostStr,op.cost);
   assert.equal(await game.castSpell(a,source,{from:'graveyard',alt:offer.alt}),true);await h.resolveAll(game);assert.equal(source.zone,'battlefield');
   await game.move(source,'graveyard');assert.equal(game.castableList(a).some(row=>row.card===source&&row.alt?.mayhem),false);return 5;
 }
 if(op.kind==='mechanic-skip-draw-v9'){
   await cast();const library=a.library.length;game.mainPhase=async()=>{};game.combatPhase=async()=>{};
   await game.runTurn();assert.equal(a.library.length,library);return 1;
 }
 if(op.kind==='mechanic-champion-v9'){
   const candidate=h.stageGenericTarget(MTG,ctx,op.filters[0],0);candidate.def.power='0';candidate.def.toughness='1';candidate.def.cost='{0}';game.recalc();await cast();
   const rows=source.meta.oracleChampionV9;assert.ok(rows?.length===1,JSON.stringify({zone:source.zone,log:game.log.slice(-5).map(x=>x.msg),decisions:game.aiDecisionLog?.slice(-2).map(x=>({action:x.action,decision:x.decision}))}));const chosen=rows[0].card;assert.equal(chosen.zone,'exile');
   await game.move(source,'exile');await h.resolveAll(game);assert.equal(chosen.zone,'battlefield');assert.equal(chosen.ctrl,chosen.owner);return 4;
 }
 if(op.kind==='mechanic-reconfigure-v9'){
   const host=h.permanent(MTG,game,a,'Grizzly Bears');await cast();
   const abilities=()=>game.activatableList(a).filter(row=>row.card===source);
   let row=abilities().find(row=>row.ability?.label==='Reconfigure — attach');assert.ok(row);assert.equal(await game.activateAbility(a,row),true);await h.resolveAll(game);
   assert.equal(source.attachedTo,host.iid);assert.equal(source.is('Creature'),false);assert.equal(source.is('Artifact'),true);
   row=abilities().find(row=>row.ability?.label==='Reconfigure — unattach');assert.ok(row);assert.equal(await game.activateAbility(a,row),true);await h.resolveAll(game);game.recalc();assert.equal(source.attachedTo,null);assert.equal(source.is('Creature'),true);return 8;
 }
 if(op.kind==='mechanic-replicate'){
   h.constrainSquadMana(MTG,a,entry);assert.equal(await game.castSpell(a,source,{from:'hand'}),true);const original=game.stack.find(row=>row.card===source),paid=source.castMeta.paidTimes;assert.ok(paid>0,entry.raw.name+': positive replicate payment');const spells=a.turnState.spellsCast;
   await game.flushTriggers();const trigger=game.stack.find(row=>row.kind==='trigger'&&row.name.includes('Replicate'));assert.ok(trigger);assert.equal(game.stack.filter(row=>row.isCopy).length,0);
   await game.counterStackObject(original,{ignoreUncounterable:true});await game.resolveTop();const copies=game.stack.filter(row=>row.isCopy);assert.equal(copies.length,paid);for(const copy of copies)assert.equal(copy.targets.length,original.targets.length);assert.equal(a.turnState.spellsCast,spells);await h.resolveAll(game);return 4;
 }
 if(op.kind==='mechanic-ravenous'){
   assert.equal(await game.castSpell(a,source,{from:'hand',xVal:5}),true);await game.resolveTop();assert.equal(source.counters['+1/+1'],5);await game.flushTriggers();assert.ok(game.stack.some(row=>row.name.includes('Ravenous')));await h.resolveAll(game);return 2;
 }
 if(op.kind==='mechanic-graveyard-lands'){
   await cast();const land=h.zoneCard(MTG,a,'Forest','graveyard');assert.ok(game.playableLands(a).includes(land));assert.equal(await game.playLand(a,land),true);assert.equal(land.zone,'battlefield');await game.move(source,'exile');const other=h.zoneCard(MTG,a,'Island','graveyard');a.landsPlayed=0;assert.equal(game.playableLands(a).includes(other),false);return 3;
 }
 if(op.kind==='mechanic-conditional-alternative'){
   const alt=source.def.altCosts.find(row=>row.oracleConditional);assert.ok(alt);stageCondition(MTG,ctx,op.condition,source,h);assert.equal(alt.cond(game,a,source),true);assert.equal(await game.castSpell(a,source,{from:'hand',alt}),true);assert.equal(source.castMeta.alt.free,true);await h.resolveAll(game);return 2;
 }
 if(op.kind==='mechanic-dethrone'){
   await cast();b.life=Math.max(...game.alivePlayers().map(p=>p.life));const before=source.counters['+1/+1']||0;source.attacking=b;
   await game.emit('attacks',{card:source,player:a,defender:b});await game.flushTriggers();assert.ok(game.stack.some(row=>row.name.includes('Dethrone')));await h.resolveAll(game);
   assert.equal(source.counters['+1/+1'],before+1);return 2;
 }
 if(op.kind==='mechanic-rampage'){
   await cast();const blockers=Array.from({length:3},(_,i)=>h.permanent(MTG,game,b,h.fixtureDefinition('Rampage blocker '+i,['Creature'],{power:'1',toughness:'20'})));
   source.attacking=b;source.blockedBy=blockers;for(const blocker of blockers)blocker.blocking=source.iid;const before=source.power;
   await game.emit('becomesBlocked',{attacker:source,blockers});await game.flushTriggers();assert.ok(game.stack.some(row=>row.name.includes('Rampage')));await game.move(blockers[0],'exile');await h.resolveAll(game);
   assert.equal(source.power,before+op.n,entry.raw.name+': rampage counts current blockers beyond the first');return 2;
 }
 if(op.kind==='mechanic-mobilize'){
   await cast();source.attacking=b;game.combat={attackers:[source],defenders:new Map()};const before=new Set(game.bf());
   await game.emit('attacks',{card:source,player:a,defender:b});await game.flushTriggers();assert.ok(game.stack.some(row=>row.name.includes('Mobilize')));await h.resolveAll(game);
   const tokens=game.bf().filter(card=>!before.has(card)&&card.isToken&&card.name==='Warrior Token');assert.equal(tokens.length,op.n);
   for(const token of tokens){assert.equal(token.tapped,true);assert.equal(token.attacking,b);assert.equal(token.def.power,'1');assert.deepEqual([...token.colors],['R']);}
   await game.emit('endStep',{player:a});await h.resolveAll(game);assert.ok(tokens.every(card=>card.zone!=='battlefield'));return 3;
 }
 if(op.kind==='mechanic-squad'){
   h.constrainSquadMana(MTG,a,entry);
   const created=[];const makeTokens=game.makeTokens;game.makeTokens=async function(...args){const cards=await makeTokens.apply(this,args);created.push(...cards);return cards;};
   assert.equal(await game.castSpell(a,source,{from:'hand'}),true);const paid=source.castMeta.paidTimes;assert.ok(paid>0,entry.raw.name+': positive squad payment');await game.resolveTop();
   assert.ok(game.stack.some(row=>row.name.includes('Squad')),entry.raw.name+': squad has a separate Stack trigger');await h.resolveAll(game);
   const tokens=created.filter(card=>card.name===source.name);assert.equal(tokens.length,paid);assert.ok(tokens.every(card=>!card.meta.paidTimes));return 3;
 }
 if(op.kind==='mechanic-blitz'||op.kind==='mechanic-warp'){
   const kind=op.kind.slice(9),row=game.castableList(a).find(row=>row.card===source&&row.alt?.[kind]);assert.ok(row,entry.raw.name+': alternative offered');const before=Object.values(a.pool).reduce((n,v)=>n+v,0);
   assert.equal(await game.castSpell(a,source,{from:'hand',alt:row.alt}),true);if(op.cost!=='{0}')assert.ok(Object.values(a.pool).reduce((n,v)=>n+v,0)<before);await h.resolveAll(game);
   assert.equal(source.zone,'battlefield');if(kind==='blitz')assert.equal(source.kw('haste'),true);
   const hand=a.hand.length;await game.emit('endStep',{player:a});await h.resolveAll(game);
   if(kind==='blitz'){assert.equal(source.zone,'graveyard');assert.ok(a.hand.length>=hand+1,entry.raw.name+': blitz death draw');}
   else {assert.equal(source.zone,'exile');assert.equal(game.castableList(a).some(row=>row.card===source),false);game.turnNo++;h.fund(a,100);assert.ok(game.castableList(a).some(row=>row.card===source));assert.equal(await game.castSpell(a,source,{from:'exile'}),true);await h.resolveAll(game);assert.equal(source.zone,'battlefield');}
   return 4;
 }
 if(op.kind==='mechanic-fading'||op.kind==='mechanic-vanishing'){
   await cast();const counter=op.kind==='mechanic-fading'?'fade':'time';assert.equal(source.counters[counter]||0,op.n||0);
   if(!op.n&&counter==='time')game.addCounters(source,'time',1);
   const n=source.counters[counter]||0;if(n)game.removeCounters(source,counter,n);
   if(counter==='fade'){await h.resolveAll(game);assert.equal(source.zone,'battlefield');await game.emit('upkeep',{player:a});}
   await h.resolveAll(game);assert.notEqual(source.zone,'battlefield',entry.raw.name+': duration sacrifice resolves');return 3;
 }
 if(op.kind==='mechanic-cumulative-upkeep'){
   await cast();const before=Object.values(a.pool).reduce((sum,n)=>sum+n,0);await game.emit('upkeep',{player:a});await h.resolveAll(game);assert.equal(source.counters.age,1);assert.equal(source.zone,'battlefield');if(op.cost!=='{0}')assert.ok(Object.values(a.pool).reduce((sum,n)=>sum+n,0)<before);
   for(const color of Object.keys(a.pool))a.pool[color]=0;
   if(op.cost==='{0}')a.controller=h.decision({chooseOption:()=> 'no'});
   await game.emit('upkeep',{player:a});await h.resolveAll(game);assert.notEqual(source.zone,'battlefield',entry.raw.name+': unpaid cumulative upkeep sacrifices');return 3;
 }
 if(op.kind==='mechanic-buyback'){
   await cast();assert.equal(source.castMeta.alt.buybackPaid,true,entry.raw.name+': buyback actually paid');assert.equal(source.zone,'hand');return 2;
 }
 if(op.kind==='mechanic-split-second'){
   assert.equal(await game.castSpell(a,source,{from:'hand'}),true);assert.equal(game.hasSplitSecond(),true);const response=h.zoneCard(MTG,b,'Opt','hand');assert.equal(game.canCastTiming(b,response),false);assert.equal(await game.castSpell(b,response,{from:'hand'}),false);await h.resolveAll(game);assert.equal(game.hasSplitSecond(),false);return 3;
 }
 if(op.kind==='mechanic-strive-v8'){
   // Strive is a cost modifier on one printed target group: the extra cost must
   // be paid once for every target beyond the first, and the announced group
   // must survive onto the Stack.
   const generic=entry.implementation.find(operation=>operation.kind==='spell-generic'||operation.kind==='spell-v4');
   assert.ok(generic,entry.raw.name+': strive has a printed body');
   const spec=(generic.targets||[])[0];
   const fixtures=spec&&generic.kind==='spell-generic'
     ?[0,1].map(index=>h.stageGenericTarget(MTG,ctx,{...spec,unbounded:false,min:1,max:1},'strive-'+index,
       (generic.effects||[]).find(effect=>effect.target===0)))
     :[];
   if(role==='human'&&fixtures.length){
     const decide=a.controller.decide.bind(a.controller);
     a.controller.decide=async(g,q)=>q.type==='chooseTargets'?fixtures.filter(card=>q.candidates.includes(card)):decide(g,q);
   }
   const printed=MTG.parseCost(entry.raw.cost||''),extra=MTG.parseCost(op.cost);
   const base=printed.generic+printed.pips.length,step=extra.generic+extra.pips.length;
   assert.equal(await game.castSpell(a,source,{from:'hand'}),true,entry.raw.name+': strive cast is paid');
   const object=game.stack.find(row=>row.card===source);
   assert.ok(object,entry.raw.name+': strive spell uses the Stack');
   const chosen=(object.targets||[]).flat().filter(Boolean).length;
   assert.equal(object.striveTargets,chosen,entry.raw.name+': every announced target is locked');
   if(role==='human'&&fixtures.length)assert.equal(chosen,fixtures.length,entry.raw.name+': the controller announces both printed targets');
   assert.equal(object.manaSpent,base+step*Math.max(0,chosen-1),entry.raw.name+': the printed strive cost is paid for each target beyond the first');
   await h.resolveAll(game);
   return 4;
 }
 if(op.kind==='mechanic-flash-surcharge'){
   // Outside its own main phase the card is castable only for the printed
   // flash alternative, and that alternative costs exactly the printed total.
   game.turnPlayer=b;game.phase='main1';game.step='main';
   h.fund(a,100);
   const offers=game.castableList(a).filter(row=>row.card===source);
   assert.equal(offers.some(row=>!row.alt),false,entry.raw.name+': no ordinary cast on an opponent turn');
   const offer=offers.find(row=>row.alt?.altCostStr===op.cost&&row.alt?.speed==='instant');
   assert.ok(offer,entry.raw.name+': the printed flash alternative is offered');
   const cost=MTG.parseCost(op.cost),total=cost.generic+cost.pips.length;
   const before=Object.values(a.pool).reduce((sum,amount)=>sum+amount,0);
   assert.equal(await game.castSpell(a,source,{from:'hand',alt:offer.alt}),true,entry.raw.name+': the flash alternative is paid');
   assert.equal(Object.values(a.pool).reduce((sum,amount)=>sum+amount,0),before-total,
     entry.raw.name+': exactly the printed alternative cost is paid');
   assert.equal(game.stack.some(row=>row.card===source),true,entry.raw.name+': the spell reaches the Stack on the opponent turn');
   await h.resolveAll(game);
   return 3;
 }
 if(op.kind==='mechanic-enlist'){
   // Enlist is proved on the real attack path: the printed creature attacks,
   // an eligible helper is tapped and exactly its power is added for the turn.
   const attacker=h.permanent(MTG,game,a,entry.raw.name);
   attacker.sick=false;
   const helper=h.permanent(MTG,game,a,h.fixtureDefinition('Enlist helper',['Creature'],{power:'3',toughness:'3'}));
   helper.sick=false;
   const sick=h.permanent(MTG,game,a,h.fixtureDefinition('Enlist sick helper',['Creature'],{power:'9',toughness:'9'}));
   sick.sick=true;
   game.recalc();
   const before=attacker.power;
   game.phase='combat';game.step='attackers';game.turnPlayer=a;
   attacker.attacking=b;game.combat={attackers:[attacker],blockers:[]};
   await game.emit('attacks',{card:attacker,player:a,defender:b});
   await h.resolveAll(game);
   game.recalc();
   assert.equal(helper.tapped,true,entry.raw.name+': the enlisted creature is actually tapped');
   assert.equal(sick.tapped,false,entry.raw.name+': a summoning-sick creature is never enlisted');
   assert.equal(attacker.power,before+3,entry.raw.name+": exactly the enlisted creature's power is added");
   return 3;
 }
 if(op.kind==='mechanic-casualty'||op.kind==='mechanic-conspire'){
   // Both mechanics are optional additional costs paid as the spell is cast.
   // The proof pays the printed cost on the real cast path and shows the copy
   // arrives through its own trigger, not as part of the original spell.
   const casualty=op.kind==='mechanic-casualty';
   const colors=[...new Set(String(entry.raw.cost||'').match(/[WUBRG]/g)||[])];
   const fodder=casualty
     ?[h.permanent(MTG,game,a,h.fixtureDefinition('Casualty fodder',['Creature'],{power:String(op.n),toughness:'3'}))]
     :[0,1].map(index=>h.permanent(MTG,game,a,h.fixtureDefinition('Conspire helper '+index,['Creature'],
       {power:'1',toughness:'1',colorsOverride:colors.slice(0,1)})));
   game.recalc();
   if(!casualty){
     assert.ok(colors.length,entry.raw.name+': a conspire spell has a printed color to share');
     for(const creature of fodder)assert.equal(creature.tapped,false,entry.raw.name+': the conspire creatures start untapped');
   }
   assert.equal(await game.castSpell(a,source,{from:'hand',xVal:3}),true,entry.raw.name+': the printed additional cost is paid on cast');
   if(casualty)assert.equal(fodder[0].zone,'graveyard',entry.raw.name+': the casualty creature is actually sacrificed');
   else for(const creature of fodder)assert.equal(creature.tapped,true,entry.raw.name+': both conspire creatures are actually tapped');
   assert.equal(game.stack.filter(row=>row.isCopy).length,0,entry.raw.name+': no copy exists while the spell is still on the Stack');
   await game.flushTriggers();
   const trigger=game.stack.find(row=>row.kind==='trigger'&&String(row.name).includes(casualty?'Casualty':'Conspire'));
   assert.ok(trigger,entry.raw.name+': the paid cost reaches the Stack as its own trigger');
   await game.resolveTop();
   assert.equal(game.stack.filter(row=>row.isCopy).length,1,entry.raw.name+': the trigger makes exactly one copy');
   await h.resolveAll(game);
   return 4;
 }
 if(op.kind==='mechanic-level-up-v8'){
   // A leveler is proved on the printed activation path: the level-up ability
   // is offered at sorcery speed, each activation adds exactly one counter,
   // and only the band that is live carries its printed characteristics.
   const permanent=h.permanent(MTG,game,a,entry.raw.name);
   permanent.sick=false;game.recalc();
   const creature=(entry.raw.types||[]).includes('Creature');
   const banded=[...new Set(op.bands.flatMap(band=>band.implementedKeywords||[]))];
   const liveBand=n=>[...op.bands].reverse().find(band=>n>=band.min&&(band.max===null||n<=band.max))||null;
   if(creature){
     assert.equal(permanent.power,Number(entry.raw.power),entry.raw.name+': level 0 keeps the printed power');
     assert.equal(permanent.toughness,Number(entry.raw.toughness),entry.raw.name+': level 0 keeps the printed toughness');
   }
   for(const keyword of banded)assert.equal(permanent.cur.kw.has(keyword),false,entry.raw.name+': no band keyword before the band is reached');
   const offered=()=>game.activatableList(a).find(row=>row.card===permanent&&/^Level up /.test(row.ability?.label||''));
   const first=offered();
   assert.ok(first,entry.raw.name+': level up is offered on the battlefield');
   assert.equal(first.ability.sorcery,true,entry.raw.name+': level up only as a sorcery');
   const top=op.bands[op.bands.length-1].min;
   assert.ok(first.ability.aiScore(game,permanent,a)>0,entry.raw.name+': a local AI values levelling while a band is ahead');
   for(let n=1;n<=top;n++){
     const row=offered();
     assert.ok(row,entry.raw.name+': level up stays available at level '+(n-1));
     h.fund(a,100);
     assert.equal(await game.activateAbility(a,row),true,entry.raw.name+': level up is paid at level '+(n-1));
     await h.resolveAll(game);
     assert.equal(permanent.counters.level||0,n,entry.raw.name+': exactly one level counter per activation');
     game.recalc();
     const band=liveBand(n);
     if(band&&band.power!==null){
       assert.equal(permanent.power,band.power,entry.raw.name+': printed power of the live band at level '+n);
       assert.equal(permanent.toughness,band.toughness,entry.raw.name+': printed toughness of the live band at level '+n);
     }
     for(const keyword of banded)assert.equal(permanent.cur.kw.has(keyword),!!band&&(band.implementedKeywords||[]).includes(keyword),
       entry.raw.name+': only the live band grants '+keyword+' at level '+n);
   }
   assert.equal(offered().ability.aiScore(game,permanent,a),0,entry.raw.name+': a local AI stops levelling at the last band');
   // Sorcery speed is a real restriction, not only a printed word.
   const decoy=h.zoneCard(MTG,a,'Grizzly Bears','hand');
   h.fund(a,100);
   assert.equal(await game.castSpell(a,decoy,{from:'hand'}),true,entry.raw.name+': a spell is put on the Stack');
   let offeredWhileBusy=null;
   const decide=a.controller.decide.bind(a.controller);
   a.controller.decide=async(g,q)=>{
     if(q.type==='priority')offeredWhileBusy=(q.acts||[]).some(row=>row.card===permanent&&/^Level up /.test(row.ability?.label||''));
     return decide(g,q);
   };
   await game.askPriorityAction(a);
   a.controller.decide=decide;
   assert.notEqual(offeredWhileBusy,true,entry.raw.name+': level up is not offered while a spell is on the Stack');
   await h.resolveAll(game);
   return 5;
 }
 if(op.kind==='mechanic-ward-v8'){
   if(op.payment.kind==='resolution-v16')return wardPaymentProofV16(MTG,entry,op,role);
   // Ward is proved on the real targeting path: an opponent's printed removal
   // spell locks the target, the ward trigger reaches the Stack above it, and
   // the printed payment either resolves the spell or counters it.
   const warded=h.permanent(MTG,game,b,entry.raw.name);
   game.recalc();
   const cost=warded.cur.wardCost;
   assert.ok(cost,entry.raw.name+': printed ward is live on the battlefield');
   if(op.payment.kind==='life')assert.equal(cost.life,op.payment.n,entry.raw.name+': exact printed life payment');
   else assert.equal(cost.discard,op.payment.n,entry.raw.name+': exact printed discard payment');
   const decide=a.controller.decide.bind(a.controller);
   a.controller.decide=async(g,q)=>q.type==='chooseTargets'&&q.candidates.includes(warded)?[warded]:decide(g,q);
   const attempt=async target=>{
     const removal=h.zoneCard(MTG,a,'Beast Within','hand');
     // Fill only the mana pool: the shared fund helper also restores life,
     // which would erase the deliberately unpayable ward scenario below.
     for(const color of ['W','U','B','R','G','C'])a.pool[color]=20;
     assert.equal(await game.castSpell(a,removal,{from:'hand'}),true,entry.raw.name+': printed removal targets the warded permanent');
     const spell=game.stack.find(row=>row.card===removal);
     assert.ok(spell&&[spell.targets].flat(2).includes(target),entry.raw.name+': the warded permanent is the locked target');
     await game.flushTriggers();
     assert.ok(game.stack.some(row=>row.kind==='trigger'&&row.srcCard===target),entry.raw.name+': ward reaches the Stack above the spell');
     await h.resolveAll(game);
     return removal;
   };
   // 1. the payment is affordable: it is actually paid and the spell resolves.
   const lifeBefore=a.life,handBefore=a.hand.length;
   if(op.payment.kind==='discard')h.zoneCard(MTG,a,'Forest','hand');
   await attempt(warded);
   if(op.payment.kind==='life')assert.equal(a.life,lifeBefore-op.payment.n,entry.raw.name+': the printed life is actually paid');
   else assert.ok(a.graveyard.length>0&&a.hand.length<=handBefore,entry.raw.name+': the printed card is actually discarded');
   assert.notEqual(warded.zone,'battlefield',entry.raw.name+': the paid spell resolves against the warded permanent');
   // 2. the payment is impossible: ward counters the spell instead.
   const second=h.permanent(MTG,game,b,entry.raw.name);
   game.recalc();
   a.controller.decide=async(g,q)=>q.type==='chooseTargets'&&q.candidates.includes(second)?[second]:decide(g,q);
   if(op.payment.kind==='life')a.life=op.payment.n-1;else for(const card of a.hand.slice())await game.move(card,'graveyard');
   const blocked=await attempt(second);
   assert.equal(second.zone,'battlefield',entry.raw.name+': an unpayable ward counters the spell');
   assert.equal(blocked.zone,'graveyard',entry.raw.name+': the countered spell is put into the graveyard');
   return 6;
 }
 if(op.kind==='mechanic-harmonize-v8'){
   // Harmonize casts from the graveyard for its own cost, may tap one creature
   // to reduce it, and exiles the spell instead of returning it.
   const reducer=h.permanent(MTG,game,a,h.fixtureDefinition('Harmonize reducer',['Creature'],{power:'2',toughness:'20'}));
   reducer.sick=false;game.recalc();
   await game.move(source,'graveyard');
   assert.equal(game.castableList(a).some(row=>row.card===source&&!row.alt),false,entry.raw.name+': no ordinary graveyard cast');
   const offer=game.castableList(a).find(row=>row.card===source&&row.alt?.harmonize);
   assert.ok(offer,entry.raw.name+': harmonize offers the graveyard cast');
   assert.equal(await game.castSpell(a,source,{from:'graveyard',alt:offer.alt}),true,entry.raw.name+': harmonize cast is paid');
   const object=game.stack.find(row=>row.card===source);
   assert.ok(object,entry.raw.name+': harmonize spell uses the Stack');
   if(object.harmonizeCreature){
     assert.equal(object.harmonizeCreature.tapped,true,entry.raw.name+': the reducing creature is actually tapped');
     assert.equal(object.harmonizeCreature.ctrl,a,entry.raw.name+': only a controlled creature reduces the cost');
   }
   await h.resolveAll(game);
   assert.equal(source.zone,'exile',entry.raw.name+': harmonize exiles the spell instead of the graveyard');
   return 5;
 }
 if(op.kind==='mechanic-jump-start'){
   await game.move(source,'graveyard');const hand=a.hand.length;const row=game.castableList(a).find(row=>row.card===source&&row.alt?.jumpstart);assert.ok(row);assert.equal(await game.castSpell(a,source,{from:'graveyard',alt:row.alt}),true);assert.equal(a.hand.length,hand-1);
   // A self-targeted proof spell (e.g. Gravitic Punch aimed at its caster) must not eliminate the caster: CR 800.4a would then remove the exiled card from the game before the zone check.
   a.life=Math.max(a.life,1e6);await h.resolveAll(game);assert.equal(source.zone,'exile');assert.equal(source.castMeta.alt.jumpstart,true);return 3;
 }
 if(op.kind==='mechanic-madness'){
   await game.discard(a,[source],{noReplacement:true});assert.equal(source.zone,'exile',entry.raw.name+': madness replaces even a cost discard');
   await game.flushTriggers();const trigger=game.stack.find(row=>row.srcCard===source&&row.kind==='trigger');assert.ok(trigger,entry.raw.name+': madness uses Stack');
   const manaBefore=Object.values(a.pool).reduce((x,y)=>x+y,0);
   await h.resolveAll(game);assert.equal(source.castMeta?.alt?.madness,true,entry.raw.name+': actual alternative cast');assert.equal(source.castMeta.from,'exile');
   assert.notEqual(source.zone,'exile');if(op.cost!=='{0}')assert.ok(Object.values(a.pool).reduce((x,y)=>x+y,0)<manaBefore,entry.raw.name+': madness mana paid');return 4;
 }
 if(op.kind==='mechanic-surge'||op.kind==='mechanic-spectacle'){
   const kind=op.kind.slice(9),definition=source.def.altCosts.find(alt=>alt[kind]);assert.ok(definition);
   assert.equal(await game.castSpell(a,source,{from:'hand',alt:definition}),false,entry.raw.name+': inactive alternate cost rejected');
   if(kind==='surge')a.turnState.spellsCast=1;else await game.loseLife(b,1,'spectacle test');
   const offer=game.castableList(a).find(row=>row.card===source&&row.alt?.[kind]);assert.ok(offer);
   const before=Object.values(a.pool).reduce((x,y)=>x+y,0);assert.equal(await game.castSpell(a,source,{from:'hand',alt:offer.alt}),true);assert.ok(Object.values(a.pool).reduce((x,y)=>x+y,0)<before);await h.resolveAll(game);return 3;
 }
 if(op.kind==='mechanic-dredge'){
   await game.move(source,'graveyard');
   if(role==='human'){const decide=a.controller.decide.bind(a.controller);a.controller.decide=(g,q)=>q.aiHint?.kind==='dredge'?'dredge:'+source.iid:decide(g,q);}
   const n=a.library.length;await game.draw(a,1);assert.equal(source.zone,'hand',entry.raw.name+': dredge returns exact card');assert.equal(a.library.length,n-op.n);return 2;
 }
 if(op.kind==='mechanic-plot'){
   const action=game.activatableList(a).find(row=>row.card===source&&row.plot);assert.ok(action,entry.raw.name+': plot offered');
   assert.equal(await game.activateAbility(a,action),true);assert.equal(source.zone,'exile');
   assert.equal(game.castableList(a).some(row=>row.card===source),false,entry.raw.name+': no plotted cast on same turn');
   game.turnNo++;const offer=game.castableList(a).find(row=>row.card===source&&row.alt?.plotPlay);assert.ok(offer,entry.raw.name+': plotted cast on later turn');
   assert.equal(await game.castSpell(a,source,{from:'exile',alt:offer.alt}),true);await h.resolveAll(game);return 4;
 }
 if(op.kind==='mechanic-dash'){
   const offer=game.castableList(a).find(row=>row.card===source&&row.alt?.dash);assert.ok(offer);
   assert.equal(await game.castSpell(a,source,{from:'hand',alt:offer.alt}),true);await h.resolveAll(game);
   assert.equal(source.kw('haste'),true);await game.emit('endStep',{player:a});await h.resolveAll(game);assert.equal(source.zone,'hand');return 3;
 }
 if(op.kind==='mechanic-echo'){
   await cast();assert.equal(source.meta.oracleEchoPending,true);
   await game.emit('upkeep',{player:a});await h.resolveAll(game);assert.equal(source.meta.oracleEchoPending,false);
   assert.ok(source.zone==='battlefield'||source.zone==='graveyard');
   if(source.zone==='battlefield'){assert.equal(source.counters.echo,undefined);await game.emit('upkeep',{player:a});assert.equal(game.pendingTriggers.some(row=>String(row.name).startsWith('Echo')),false);}
   return 3;
 }
 if(op.kind==='mechanic-devour'||op.kind==='mechanic-devour-v9'){
   const type=op.what?op.what[0].toUpperCase()+op.what.slice(1):'Creature';
   h.permanent(MTG,game,a,h.fixtureDefinition('Devour fodder',[type],{power:'0',toughness:'1'}));
   h.permanent(MTG,game,a,h.fixtureDefinition('Devour fodder 2',[type],{power:'0',toughness:'1'}));
   await cast();assert.ok(source.meta.oracleDevoured>=0);assert.equal(source.counters['+1/+1']||0,source.meta.oracleDevoured*(op.n==='devoured'?source.meta.oracleDevoured:op.n));return 2;
 }
 if(op.kind==='mechanic-graft'){
   await cast();const before=source.counters['+1/+1'];assert.ok(before>=op.n);
   const target=new MTG.CardInst(MTG.DEFS['Grizzly Bears'],a);target.zone='nowhere';await game.move(target,'battlefield',{ctrl:a});await h.resolveAll(game);
   assert.equal(target.counters['+1/+1'],1);assert.equal(source.counters['+1/+1']||0,before-1);return 3;
 }
 if(op.kind==='mechanic-escape-counters'){
   // The card is cast for its own printed escape cost and must arrive on the
   // battlefield carrying exactly the printed number of +1/+1 counters.
   const escape=entry.implementation.find(operation=>operation.kind==='mechanic-escape');
   assert.ok(escape,entry.raw.name+': the printed escape cost is compiled alongside its counters');
   await game.move(source,'graveyard');
   const fodder=Array.from({length:escape.n},()=>h.zoneCard(MTG,a,'Forest','graveyard'));
   const option=game.castableList(a).find(row=>row.card===source&&row.alt?.escape);
   assert.ok(option,entry.raw.name+': escape is offered from the graveyard');
   assert.equal(await game.castSpell(a,source,{from:'graveyard',alt:option.alt,xVal:3}),true,
     entry.raw.name+': the escape cost is paid');
   assert.equal(fodder.filter(card=>card.zone==='exile').length,escape.n,
     entry.raw.name+': the printed cards are exiled for escape');
   await h.resolveAll(game);
   assert.equal(source.zone,'battlefield',entry.raw.name+': the escaped creature resolves onto the battlefield');
   assert.equal(source.counters['+1/+1']||0,op.n,
     entry.raw.name+': it escapes with exactly the printed number of +1/+1 counters');
   return 4;
 }
 if(op.kind==='mechanic-escape'){
   const fodder=Array.from({length:op.n},()=>h.zoneCard(MTG,a,'Forest','graveyard'));
   const option=game.castableList(a).find(row=>row.card===source&&row.alt?.escape);assert.ok(option,entry.raw.name+': escape offered');
   const prior=Object.values(a.pool).reduce((x,y)=>x+y,0);
   assert.equal(await game.castSpell(a,source,{from:'graveyard',alt:option.alt,xVal:3}),true);
   assert.equal(fodder.filter(card=>card.zone==='exile').length,op.n);assert.equal(source.zone,'stack');
   assert.ok(Object.values(a.pool).reduce((x,y)=>x+y,0)<prior);await h.resolveAll(game);return 4;
 }
 if(op.kind==='mechanic-kicker'||op.kind==='mechanic-multikicker'){
   const prior=Object.values(a.pool).reduce((x,y)=>x+y,0);
   assert.equal(await game.castSpell(a,source,{from:'hand',xVal:3}),true);
   const object=game.stack.find(row=>row.card===source);assert.ok(object);
   if(op.kind==='mechanic-kicker')assert.equal(object.kicked,true,entry.raw.name+': kicker paid');
   else assert.ok(source.castMeta.paidTimes>0,entry.raw.name+': multikicker payment count');
   assert.ok(Object.values(a.pool).reduce((x,y)=>x+y,0)<prior);await h.resolveAll(game);return 3;
 }
 if(op.kind==='mechanic-alternative-costs-v8'&&['Bounty of the Hunt','Contagion'].includes(entry.raw.name))h.permanent(MTG,game,b,'Serra Angel');
 if(op.kind==='mechanic-alternative-costs-v8')return proveOracleAlternativeCastingCost(MTG,ctx,entry,op,source,{...h,stageCondition});
 if(op.kind==='mechanic-keyword-payment-v8')return proveOracleKeywordPayment(MTG,ctx,entry,op,source,h);
 if(op.kind==='mechanic-encore-v8')return proveOracleEncore(MTG,ctx,entry,op,source,h);
 if(op.kind==='mechanic-miracle-v8')return proveOracleMiracle(MTG,ctx,entry,op,source,h);
 if(['mechanic-zone-keyword-cost-v8','mechanic-cycling-rule-v8'].includes(op.kind))return proveOracleZoneKeywordCost(MTG,ctx,entry,op,source,h);
 if(op.kind==='mechanic-upkeep-cost-v8')return proveOracleUpkeepCost(MTG,ctx,entry,op,source,h);
 if(op.kind==='mechanic-equip-reduction-v8')return proveOracleEquipReduction(MTG,ctx,entry,op,source,h);
 if(op.kind==='mechanic-morph-cost-v8')return proveOracleMorphCost(MTG,ctx,entry,op,source,h);
 if(op.kind==='mechanic-awaken-v8')return proveOracleAwaken(MTG,ctx,entry,op,source,h);
 if(op.kind==='mechanic-casting-choice-v8')return proveOracleCastingChoice(MTG,ctx,entry,op,source,h);
 if(op.kind==='mechanic-additional-costs'){
   if(entry.raw.name==='Necrologia'){game.phase='end';game.step='endStep';}
   const legalObjects=[...additionalFixtures,...a.hand.filter(card=>card!==source),...a.graveyard,...game.bf()];
   assert.equal(await game.castSpell(a,source,{from:'hand',xVal:3}),true);assert.equal(source.zone,'stack');
   assertOracleCastingCostRecord(source,game.stack.find(object=>object.card===source),entry,legalObjects);
   await h.resolveAll(game);return 3;
 }
 if(op.kind==='mechanic-player-hexproof'){
   await cast();const spell=h.zoneCard(MTG,b,'Doom Blade','hand');assert.equal(game.legalTargets({what:'player',zone:'player'},spell,b).includes(a),false,entry.raw.name+': opponent cannot target player');assert.equal(game.legalTargets({what:'player',zone:'player'},source,a).includes(a),true,entry.raw.name+': own player remains legal');await game.move(source,'exile');assert.equal(game.legalTargets({what:'player',zone:'player'},spell,b).includes(a),true);return 3;
 }
 if(op.kind==='mechanic-additional-land'){
   await cast();assert.equal(game.landPlayLimit(a),1+op.n);const lands=[];for(let i=0;i<op.n+2;i++)lands.push(h.zoneCard(MTG,a,'Forest','hand'));for(let i=0;i<op.n+1;i++){assert.equal(await game.playLand(a,lands[i]),true);await h.resolveAll(game);}assert.equal(await game.playLand(a,lands.at(-1)),false,entry.raw.name+': allowance exhausted');await game.move(source,'exile');assert.equal(game.landPlayLimit(a),1);return op.n+3;
 }
 if(op.kind==='mechanic-no-max-hand'){
   await cast();while(a.hand.length<12)h.zoneCard(MTG,a,'Forest','hand');
   game.mainPhase=async()=>{};game.combatPhase=async()=>{};await game.runTurn();
   assert.ok(a.hand.length>7,entry.raw.name+': cleanup keeps cards beyond seven');return 2;
 }
 if(op.kind==='mechanic-evoke'){
   const option=game.castableList(a).find(row=>row.card===source&&row.alt?.evoke);assert.ok(option,entry.raw.name+': evoke offered');
   const prior=Object.values(a.pool).reduce((x,y)=>x+y,0);
   assert.equal(await game.castSpell(a,source,{from:'hand',alt:option.alt}),true,entry.raw.name+': paid evoke cast');
   assert.ok(Object.values(a.pool).reduce((x,y)=>x+y,0)<prior,entry.raw.name+': evoke mana paid');
   let sacrificed=false;const sacrifice=game.sacrifice;
   game.sacrifice=async function(p,card,...rest){if(card===source)sacrificed=true;return sacrifice.call(this,p,card,...rest);};
   await h.resolveAll(game);assert.equal(sacrificed,true,entry.raw.name+': evoke sacrifice resolved');
   sacrificed=false;await game.move(source,'hand');await cast();assert.equal(sacrificed,false,entry.raw.name+': normal cast does not evoke-sacrifice');
   return 3;
 }
 if(['mechanic-unearth','mechanic-grave-return-self','mechanic-embalm','mechanic-eternalize'].includes(op.kind)){
   const beforeMana=Object.values(a.pool).reduce((x,y)=>x+y,0);
   const action=game.activatableList(a).find(row=>row.card===source&&row.gyAbility);assert.ok(action,entry.raw.name+': graveyard activation available');
   assert.equal(await game.activateAbility(a,action),true,entry.raw.name+': graveyard activation');
   assert.ok(game.stack.some(row=>row.kind==='ability'&&(row.srcCard===source||row.ctx?.src===source)),entry.raw.name+': graveyard ability uses Stack');
   if(op.cost!=='{0}')assert.ok(Object.values(a.pool).reduce((x,y)=>x+y,0)<beforeMana,entry.raw.name+': mana cost paid');
   if(op.kind==='mechanic-unearth'){
     await game.resolveTop();
     assert.equal(source.zone,'battlefield',entry.raw.name+': unearth returns before ETB triggers resolve');
     assert.equal(source.kw('haste'),true,entry.raw.name+': returned object has haste');
     // Independent ETB triggers may sacrifice the returned card. Check its
     // entry now, then check the replacement or end-step exile below.
   }
   await h.resolveAll(game);
   if(op.kind==='mechanic-grave-return-self')assert.equal(source.zone,'hand');
   else if(op.kind==='mechanic-unearth'){
     if(source.zone==='battlefield'){assert.equal(source.kw('haste'),true);await game.emit('endStep',{player:a});await h.resolveAll(game);}
     assert.equal(source.zone,'exile',entry.raw.name+': unearth exile or leave replacement');
   }else{
     assert.equal(source.zone,'exile');const token=game.creatures(a).find(c=>c.isToken&&c.name===source.name);assert.ok(token,entry.raw.name+': token copy');
     assert.equal(token.hasSub('Zombie'),true);assert.deepEqual([...token.colors],op.kind==='mechanic-embalm'?['W']:['B']);assert.equal(token.def.cost,'');
     if(op.kind==='mechanic-eternalize'){assert.equal(token.def.power,'4');assert.equal(token.def.toughness,'4');}
   }return 4;
 }
 if(op.kind==='mechanic-foretell'){
   const action=game.activatableList(a).find(row=>row.card===source&&row.foretell);assert.ok(action,entry.raw.name+': foretell available');assert.equal(await game.activateAbility(a,action),true);
   assert.equal(source.zone,'exile');assert.equal(source.faceDown,true);assert.equal(game.castableList(a).some(row=>row.card===source),false);
   game.turnNo++;
   if(entry.implementation.some(o=>o.kind==='spell-counter'))await h.stageSpellV4Target(MTG,ctx,{name:entry.raw.name},{kind:'spell',zone:'stack',quantity:{min:1,max:1}},{kind:'counterSpell',targetIds:[]},'Instant',0);
   const option=game.castableList(a).find(row=>row.card===source&&row.alt?.foretell);assert.ok(option,entry.raw.name+': later foretell cast');assert.equal(option.alt.altCostStr,op.cost);
   assert.equal(await game.castSpell(a,source,{from:'exile',alt:option.alt,xVal:3}),true);
   assert.ok(game.stack.some(object=>object.card===source),entry.raw.name+': foretell spell reaches the Stack');
   await h.resolveAll(game);assert.equal(source.faceDown,false);
   if(JSON.stringify(entry.implementation).includes('\"action\":\"exile-resolving-spell\"'))assert.equal(source.zone,'exile');else assert.notEqual(source.zone,'exile');
   assert.equal(game.castableList(a).some(row=>row.card===source&&row.alt?.foretell),false,entry.raw.name+': consumed foretell permission is not reusable');return 6;
 }
 if(op.kind==='mechanic-retrace'){
   const lands=a.hand.slice();const option=game.castableList(a).find(row=>row.card===source&&row.alt?.retrace);assert.ok(option,entry.raw.name+': retrace cast offered');
   assert.equal(await game.castSpell(a,source,{from:'graveyard',alt:option.alt,xVal:3}),true);assert.ok(lands.some(c=>c.zone==='graveyard'),entry.raw.name+': land discarded as cost');
   await h.resolveAll(game);assert.equal(source.zone,'graveyard');return 3;
 }
 if(op.kind==='mechanic-ninjutsu'){
   const attacker=h.permanent(MTG,game,a,h.fixtureDefinition('V5 unblocked attacker',['Creature'],{power:'2',toughness:'20'}));attacker.attacking=b;attacker.wasBlocked=false;
   game.combat={attackers:[attacker],defenders:new Map()};game.phase='combat';game.step='blockers';
   const action=game.activatableList(a).find(row=>row.card===source&&row.ninjutsu);assert.ok(action,entry.raw.name+': ninjutsu offered');assert.equal(await game.activateAbility(a,action),true);
   assert.equal(attacker.zone,'hand');await h.resolveAll(game);assert.equal(source.zone,'battlefield');assert.equal(source.tapped,true);assert.equal(source.attacking,b);return 4;
 }
 if(op.kind==='mechanic-soulshift'){
   const def=h.fixtureDefinition('V5 Spirit to return',['Creature'],{cost:'{0}',subtypes:['Spirit'],power:'1',toughness:'1'});const spirit=new MTG.CardInst(def,a);spirit.zone='graveyard';a.graveyard.push(spirit);
   await cast();await game.move(source,'graveyard');await h.resolveAll(game);assert.equal(spirit.zone,'hand',entry.raw.name+': Soulshift legal Spirit returns');return 2;
 }
 if(op.kind==='mechanic-modular'){
   await cast();const count=source.counters['+1/+1']||0;assert.ok(count>=op.n,entry.raw.name+': modular entry counters');
   const receiver=h.permanent(MTG,game,a,h.fixtureDefinition('V5 Modular recipient',['Artifact','Creature'],{power:'10',toughness:'20'}));
   await game.move(source,'graveyard');await h.resolveAll(game);assert.equal(receiver.counters['+1/+1'],count,entry.raw.name+': modular LKI counters');return 2;
 }
 await cast();
 if(op.kind==='mechanic-fabricate')assert.ok((source.counters['+1/+1']||0)>=op.n||game.creatures(a).filter(c=>c.isToken&&c.hasSub('Servo')).length>=op.n,entry.raw.name+': fabricate outcome');
 else if(op.kind==='mechanic-living-weapon'||op.kind==='mechanic-for-mirrodin'){
   const token=game.byIid(source.attachedTo);assert.ok(token?.isToken,entry.raw.name+': equipment attached to token');assert.equal(token.hasSub(op.kind==='mechanic-living-weapon'?'Germ':'Rebel'),true);
 }else if(op.kind==='mechanic-offspring'){
   assert.ok(game.creatures(a).some(c=>c!==source&&c.isToken&&c.name===source.name&&String(c.def.power)==='1'&&String(c.def.toughness)==='1'),entry.raw.name+': offspring 1/1 copy');
 }else if(op.kind==='mechanic-afflict'){
   const life=b.life;source.attacking=b;await game.emit('becomesBlocked',{attacker:source,blockers:[h.permanent(MTG,game,b,'Grizzly Bears')]});await h.resolveAll(game);assert.equal(b.life,life-op.n);
 }else if(op.kind==='mechanic-ingest'){
   const card=b.library.at(-1);await game.damagePlayer(source,b,1,{combat:true});await game.emit('combatDamageToPlayer',{card:source,player:b,n:1,step:'normal'});await h.resolveAll(game);assert.equal(card.zone,'exile');
 }else if(op.kind==='doesnt-untap'){
   source.tapped=true;const stop=Symbol('stop after real untap');const emit=game.emit;
   game.emit=async function(event,...args){if(event==='upkeep')throw stop;return emit.call(this,event,...args);};
   try{await game.runTurn();assert.fail('Expected upkeep boundary');}catch(error){if(error!==stop)throw error;}finally{game.emit=emit;}
   assert.equal(source.tapped,true,entry.raw.name+': normal untap prohibited');
 }else assert.fail('Missing mechanic driver '+op.kind);
 return 2;
}
