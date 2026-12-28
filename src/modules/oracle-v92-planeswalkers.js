// Printed planeswalker rules share the native loyalty and stack transactions.
(function(M){
 'use strict';
 const G=M.Game.prototype,R=M.OracleV92;
 const {H,active,same,flat,first,lock,current,T,token,pick,option,yes,count,draw,exile,bottom,inspect,search,follow,pump,grant,copyCards}=R;
 const creaturePlayer=T('any','any',{v20:{kind:'v92-creature-player'}});
 const costCauses=new Set(['phyrexian','Channel','mana','altcost','Marshland Bloodcaster','cost','ward','Oracle payment','Reflexive ability cost','Optional cost','Oracle resolution payment','Sivriss payment','Plunge into Darkness life payment']);
 const cause=g=>!g._sbaRunning&&!g.zkAnnouncing?g.c1516Resolving?.ctrl:null;
 const tamiyo=(g,p)=>g.bf().some(c=>active(c)&&c.ctrl===p&&c.def.v92Tamiyo);
 M.installPlaneswalkerV92=function(name,line,A){
  const {script,h,tr,self,own,loyalty,st}=A;
  switch(name){
   case 'Karn, Living Legacy':
    if(line.startsWith('−1:'))loyalty(-1,async ctx=>{const mana={generic:0,x:1,pips:[]},max=ctx.g.maxAffordableX(ctx.you,mana,ctx.src,{forSpell:{card:ctx.src,isAbility:true}}),n=Number(await ctx.you.controller.decide(ctx.g,{type:'chooseX',min:0,max,prompt:'Pay any amount of mana',aiHint:{kind:'chooseX'}}));if(!Number.isInteger(n)||n<0||n>max)throw Error('Invalid Karn mana payment');if(!await ctx.g.payMana(ctx.you,{generic:n,x:0,pips:[]},{card:ctx.src,isAbility:true}))return;const cards=n?ctx.you.library.slice(-n).reverse():[],rows=cards.map(lock);if(cards.length)await ctx.g.revealToHuman({cards,ctrl:ctx.you,kind:'look',includeLands:true});const [c]=await pick(ctx,cards,Math.min(1,cards.length),1);if(c)await ctx.g.move(c,'hand');await bottom(ctx,rows.filter(current).map(r=>r.card));});
    else loyalty(-7,ctx=>{const emblem=new M.CardInst({name:'Karn, Living Legacy emblem',cost:'',types:[],subtypes:[],super:[],oracle:'Tap an untapped artifact you control: This emblem deals 1 damage to any target.'},ctx.you);emblem.zone='command';emblem.v92KarnEmblem=true;ctx.you.emblems.push(emblem);ctx.g.recalc();});
    return true;
   case "Kaya, Spirits' Justice":
    if(line.startsWith('Whenever'))tr('v92CardExiled',(g,s,d)=>d.snap.types.includes('Creature')&&(d.from==='battlefield'&&d.snap.ctrl===s.ctrl||d.from==='graveyard'&&d.card.owner===s.ctrl),async ctx=>{const events=ctx.data.v92ExileEvents||[ctx.data],cards=events.filter(d=>!d.card.isToken&&d.card.is('Creature')&&(d.from==='battlefield'&&d.snap.ctrl===ctx.you||d.from==='graveyard'&&d.card.owner===ctx.you)).map(d=>d.card),[c]=await pick(ctx,cards);const target=first(ctx);if(c&&target){const def=M.OracleV8Faces.copyTokenDefinition(c);M.OracleV8Copies.applyCopy(ctx.g,target,{...def,kws:[...new Set([...(def.kws||[]),'flying'])]},{duration:'eot'});}},[T('permanent','you',{token:true})],{oncePerBatch:true});
    else loyalty(2,async ctx=>{await M.E.surveil(ctx.g,ctx.you,2);const [c]=await pick(ctx,ctx.g.players.flatMap(p=>p.graveyard),Math.min(1,ctx.g.players.flatMap(p=>p.graveyard).length),1);if(c)await exile(ctx,[c]);});
    return true;
   case 'Karn Liberated':script.v92Karn=true;loyalty(-14,async ctx=>{const cards=(ctx.sourceMeta?.v92KarnExiles||ctx.src.battlefieldLKI?.get(ctx.sourceZoneVersion)?.sourceMeta?.v92KarnExiles||ctx.src.meta.v92KarnExiles||[]).filter(current).map(r=>r.card).filter(c=>!c.hasSub('Aura')&&['Artifact','Battle','Creature','Enchantment','Land','Planeswalker'].some(t=>c.is(t)));ctx.g.v92RestartPending={player:ctx.you,cards};ctx.g.v92RestartSignal||={restart:true};throw ctx.g.v92RestartSignal;});return true;
   case 'Kaito, Dancing Shadow':tr('combatDamageGroupToPlayer',(g,s,d)=>(d.cards||[]).some(c=>c.ctrl===s.ctrl),async ctx=>{const cards=[...new Set((ctx.data.cards||[]).filter(c=>c.ctrl===ctx.you&&c.is('Creature')&&c.zone==='battlefield'))],[c]=await pick(ctx,cards);if(c){const v=c.zoneVersion;await ctx.g.move(c,'hand');if(c.zone==='hand'&&c.zoneVersion===v+1&&same(ctx))ctx.src.meta.v92KaitoTwice=ctx.g.turnNo;}},[],{oncePerBatch:true});return true;
   case 'Vivien, Arkbow Ranger':loyalty(-5,async ctx=>{const [c]=await pick(ctx,(ctx.you.outsideGameV87||[]).filter(c=>c.owner===ctx.you&&c.is('Creature')));if(c){await ctx.g.revealToHuman({cards:[c],ctrl:ctx.you,kind:'reveal'});await ctx.g.move(c,'hand');}});return true;
   case 'Sivitri, Dragon Master':loyalty(1,ctx=>{ctx.g.untilEffects.push({kind:'v92Sivitri',player:ctx.you,source:ctx.src,expires:'untilTurnOf',whoTurn:ctx.you});});return true;
   case 'Ashiok, Wicked Manipulator':
    if(line.startsWith('If you'))script.v92Ashiok=true;
    else loyalty(-2,ctx=>ctx.g.makeTokens(token('Nightmare',1,1,['Nightmare'],['B'],[],{triggers:[{on:'beginCombat',filter:(g,s,d)=>d.player===s.ctrl&&g.v92ExiledTurn===g.turnNo,run:next=>same(next)&&count(next,next.src,'+1/+1')}]}),ctx.you,{n:2}));return true;
   case 'Chandra, Pyromaster':
    if(line.startsWith('+1:'))loyalty(1,async ctx=>{const [p,c]=flat(ctx),packets=[];if(p)packets.push({src:H.oracleDamageSource(ctx),target:p,n:1});if(c)packets.push({src:H.oracleDamageSource(ctx),target:c,n:1});await ctx.g.damageBatch(packets);if(c){const row=lock(c);ctx.g.untilEffects.push({expires:'eot',apply:()=>{if(current(row))c.cur.cantBlock=true;}});ctx.g.recalc();}},[T('any','any',{v20:{kind:'v92-player-walker'}}),T('creature','any',{min:0,max:1,v20:{kind:'v92-chandra-creature'}})]);
    else loyalty(-7,async ctx=>{const cards=await exile(ctx,ctx.you.library.slice(-10).reverse()),[c]=await pick(ctx,cards.filter(c=>c.is('Instant')||c.is('Sorcery')),Math.min(1,cards.filter(c=>c.is('Instant')||c.is('Sorcery')).length),1);if(c)await copyCards(ctx,[c],3);});return true;
   case 'Tamiyo, Collector of Tales':
    if(line.startsWith('Spells'))script.v92Tamiyo=true;
    else loyalty(1,async ctx=>{const name=await M.OracleV22Permanents.chooseName(ctx.g,ctx.src,ctx.you,'nonland');const cards=ctx.you.library.slice(-4).reverse(),rows=cards.map(lock);if(cards.length)await ctx.g.revealToHuman({cards,ctrl:ctx.you,kind:'reveal',includeLands:true});for(const r of rows)if(current(r))await ctx.g.move(r.card,M.OracleV8NameGroups.names(r.card).includes(name)?'hand':'graveyard');});return true;
   case 'Tasha, the Witch Queen':
    if(line.startsWith('Whenever'))tr('cast',(g,s,d)=>d.player===s.ctrl&&d.card.owner!==s.ctrl,ctx=>ctx.g.makeTokens(token('Demon',3,3,['Demon'],['B']),ctx.you));
    else if(line.startsWith('+1:'))loyalty(1,async ctx=>{await draw(ctx);for(const c of flat(ctx)){const cards=await exile(ctx,[c]);if(cards.length)await count(ctx,c,'page');}},[T('card','opponent',{zone:'graveyard',min:0,onePerPlayerV20:'opponents',v20:{kind:'v92-instant-sorcery'}})]);
    else loyalty(-3,ctx=>M.OracleV8PlayPermissions.castOne(ctx,ctx.g.players.flatMap(p=>p.exile).filter(c=>!c.faceDown&&(c.counters.page||0)>0),{free:true},H));return true;
   case 'Ob Nixilis, the Adversary':script.casualty='X';script.v92ObCasualty=true;return true;
   case 'Jace, Reality Sculptor':
    if(line.startsWith('+1:'))loyalty(1,ctx=>H.runGenericEffect(ctx,{action:'empower-jace-v45',n:ctx.g.lands(ctx.you).filter(c=>c.hasSub('Island')).length}));
    else loyalty(0,async ctx=>{for(const p of ctx.you.opponents(ctx.g))await exile(ctx,p.library.slice(1));},[],{cond:(g,s,p)=>g.bf().filter(c=>c.ctrl===p&&c.hasSub('Jace')).reduce((n,c)=>n+(c.counters.loyalty||0),0)>=25});return true;
   case 'Space Beleren':
    if(line==='Space sculptor')script.v92Space=true;
    else if(line.startsWith('+1:'))loyalty(1,ctx=>{ctx.g.untilEffects.push({kind:'v92SectorBlocks',expires:'eot'});});
    else loyalty(line.startsWith('−1:')?-1:-5,async ctx=>{const sector=await option(ctx,['alpha','beta','gamma'].map(key=>({key,label:key})),ctx.you,'Choose a sector'),cards=ctx.g.creatures().filter(c=>c.meta.v92Sector?.version===c.zoneVersion&&c.meta.v92Sector.name===sector);if(line.startsWith('−1:'))for(const c of cards)await count(ctx,c,'+1/+1');else await ctx.g.destroyMany(cards);});return true;
   case 'Comet, Stellar Pup':loyalty(0,async ctx=>{const [n]=await ctx.g.rollDice(ctx.you,6,1,{source:ctx.src});if(n<=2){if(same(ctx))await count(ctx,ctx.src,'loyalty',2);const cards=await ctx.g.makeTokens(token('Squirrel',1,1,['Squirrel'],['G']),ctx.you,{n:2});for(const c of cards)pump(ctx,c,0,0,['haste']);}else if(n===3){if(same(ctx))ctx.g.removeCounters(ctx.src,'loyalty',1);const pool=ctx.you.graveyard.filter(c=>c.mv<=2),[c]=await pick(ctx,pool,Math.min(1,pool.length),1);if(c)await ctx.g.move(c,'hand');}else if(n<=5){const choices=[...ctx.g.alivePlayers(),...ctx.g.creatures()].map(c=>({key:c instanceof M.Player?'p:'+c.idx:'c:'+c.iid,label:c.name,...(c instanceof M.CardInst?{card:c}:{}),recipient:c}));const key=await option(ctx,choices);const c=choices.find(r=>r.key===key)?.recipient;if(c)await ctx.g.damageAny(H.oracleDamageSource(ctx),c,same(ctx)?ctx.src.counters.loyalty||0:ctx.src.battlefieldLKI?.get(ctx.sourceZoneVersion)?.counters.loyalty||0);if(same(ctx))ctx.g.removeCounters(ctx.src,'loyalty',2);}else{if(same(ctx)){await count(ctx,ctx.src,'loyalty');const prior=ctx.src.meta.v92Comet;ctx.src.meta.v92Comet={turn:ctx.g.turnNo,n:(prior?.turn===ctx.g.turnNo?prior.n:0)+2};}}});return true;
  }
  return false;
 };
 M.OracleV20.handlers.unshift({target(g,c,p,s,n,evidence){
  if(n.kind==='v92-creature-player')return c instanceof M.Player||c.is('Creature');
  if(n.kind==='v92-player-walker')return c instanceof M.Player||c.is('Planeswalker');
  if(n.kind==='v92-instant-sorcery')return c.is('Instant')||c.is('Sorcery');
  if(n.kind==='v92-chandra-creature'){const target=(evidence?.oracleContext?.targets||evidence?.selectedTargets||[])[0],first=Array.isArray(target)?target[0]:target;return !first||c.ctrl===(first instanceof M.Player?first:first.ctrl);}
 }});
 const move=G.move;G.move=async function(c,to,opts={}){const from=c.zone,version=c.zoneVersion,snap=this.snapshot(c,false),resolving=this.c1516Resolving,source=resolving?.srcCard||resolving?.src||resolving?.card;const result=await move.call(this,c,to,opts);if(to==='exile'&&c.zone==='exile'&&c.zoneVersion===version+1){if(!c.isToken)this.v92ExiledTurn=this.turnNo;if(source?.def.v92Karn){const meta=resolving?.ctx?.sourceMeta||source.battlefieldLKI?.get(resolving?.ctx?.sourceZoneVersion)?.sourceMeta||source.meta;(meta.v92KarnExiles||=[]).push(lock(c));}const oracleBatch=this._simultaneousLeaveSources||this._graveyardLeaveBatch;let events=[];if(oracleBatch){const batches=this.v92ExileBatches||=new WeakMap();events=batches.get(oracleBatch)||[];batches.set(oracleBatch,events);}const event={card:c,from,snap,player:c.owner,oracleBatch,v92ExileEvents:events};events.push(event);await this.emit('v92CardExiled',event);}return result;};
 const ashioks=(g,p)=>g.bf().filter(c=>active(c)&&c.ctrl===p&&c.def.v92Ashiok);
 // Ashiok replaces a payment only after its legality is established. The
 // normal canPayLife and maxLifePaymentV92 still cap it at current life.
 // Simulate the actual order of mana activations, including milling and a
 // provider sacrificed to an earlier activation. Reserved costs are paid last.
 M.oracleManaLifePaymentAllowedV92=function(g,p,steps,options={},resources){
  let life=p.life,library=p.library.length;const providers=new Set(ashioks(g,p));
  const pay=n=>{
   if(!n)return true;
   if(!Number.isSafeInteger(n)||n<0||n>life||!g.canPayLife(p,n))return false;
   if(providers.size&&library>=n)library-=n;
   else life-=n;
   return true;
  };
  for(const step of steps){const cost=step.src?.extraCost||{},n=step.phyrexianLife||step.src?.virtual==='channel'&&Math.max(0,Number(step.chosen?.C)||0)||cost.life||0;if(!pay(n))return false;const mill=cost.mill||0;if(library<mill)return false;library-=mill;for(const c of resources?.assignments.get(step)||[])providers.delete(c);if(cost.sacSelf||cost.exileSelf)providers.delete(step.src.card);}
  for(const row of options.reservedLifePlansV92||(options.reservedLifeEventsV92||[options.reservedLife||0]).map(life=>({life}))){for(const c of row.remove||[])providers.delete(c);if(!pay(row.life||0))return false;}
  return library>=(options.reservedMill||0);
 };
 M.oracleAdditionalLifePaymentAllowedV92=(g,p,plans)=>M.oracleManaLifePaymentAllowedV92(g,p,[],{reservedLifePlansV92:plans.map(plan=>({life:plan.life||0,remove:[...(plan.sacrifices||[]),...(plan.returns||[])]}))});
 const loseLife=G.loseLife;
 G.payLifeV92=async function(p,n,scope={}){if(!Number.isSafeInteger(n)||n<0||!this.canPayLife(p,n)||n>0&&M.oracleLifeCostAllowedV67?.(this,p,scope)===false)return null;const src=ashioks(this,p)[0];if(n&&src&&p.library.length>=n){const cards=p.library.slice(-n).reverse();await exile({g:this,you:p,src},cards);return{paid:n,lifePaid:0,exiled:cards.length};}const actual=await loseLife.call(this,p,n,{...scope,paying:true});return{paid:n,lifePaid:actual,exiled:0};};
 // Earlier descriptors with explicitly tagged payments share the same API;
 // ordinary life-loss events continue through their existing replacement chain.
 G.loseLife=async function(p,n,why,...args){if(why?.paying===true||costCauses.has(why)||typeof why==='string'&&/ (?:entry|additional) cost$/.test(why)){const receipt=await this.payLifeV92(p,n,typeof why==='object'?why:{reason:why});return receipt?.lifePaid||0;}return loseLife.call(this,p,n,why,...args);};
 const discard=G.discard;G.discard=function(p,cards,opts={}){const controller=cause(this);return controller&&controller!==p&&tamiyo(this,p)?Promise.resolve([]):discard.call(this,p,cards,opts);};
 const sacrifice=G.sacrifice;G.sacrifice=function(p,c,...args){const controller=cause(this);return controller&&controller!==p&&tamiyo(this,p)?Promise.resolve(false):sacrifice.call(this,p,c,...args);};
 const sacrificeMany=G.sacrificeMany;G.sacrificeMany=function(p,cards,...args){const controller=cause(this);return sacrificeMany.call(this,p,controller?cards.filter(c=>controller===c.ctrl||!tamiyo(this,c.ctrl)):cards,...args);};
 const canBlock=G.canBlock;G.canBlock=function(b,a,...args){if(this.untilEffects.some(e=>e.kind==='v92SectorBlocks')&&b.meta.v92Sector?.name!==a.meta.v92Sector?.name)return false;return canBlock.call(this,b,a,...args);};
 const loyaltyLimit=G.canActivateLoyalty;G.canActivateLoyalty=function(c){if(loyaltyLimit.call(this,c))return true;if(c.cur?.abilitiesDisabled||M.oracleCanActivateLoyaltyV69?.(this,c)===false||this.bf().some(s=>active(s)&&s.def.oracleRulesV18?.includes('loyalty')))return false;const used=c.meta.lcLoyaltyTurn===this.turnNo?c.meta.lcLoyaltyCount||0:c.meta._loyUsed===this.turnNo?1:0,base=(c.meta.v92KaitoTwice===this.turnNo||c.ctrl.turnState.oracleLoyaltyTwiceV24Turn===this.turnNo||c.is('Planeswalker')&&this.bf().some(s=>active(s)&&s.ctrl===c.ctrl&&s.def.lcOathTeferi))?2:1,extra=c.meta.v92Comet?.turn===this.turnNo?c.meta.v92Comet.n:0,veil=c.ctrl.turnState.lcVeilTurn===this.turnNo?c.ctrl.turnState.lcVeil||0:0;return used<base+extra+veil;};
 const emit=G.emit;G.emit=async function(event,d,...args){if(event==='etb'&&d.card.is('Creature')||event==='state'){const sculptors=this.bf().filter(c=>active(c)&&c.def.v92Space);if(sculptors.length){const controller=sculptors[0].ctrl;for(const p of [...controller.opponents(this),controller])for(const c of this.creatures(p))if(c.meta.v92Sector?.version!==c.zoneVersion){const name=await option({g:this,you:p,src:sculptors[0]},['alpha','beta','gamma'].map(key=>({key,label:key})),p,c.name+': assign a sector');c.meta.v92Sector={version:c.zoneVersion,name};}}}return emit.call(this,event,d,...args);};
 const sba=G.performPermanentStateBasedActions;G.performPermanentStateBasedActions=async function(...args){if(this.bf().some(c=>active(c)&&c.def.v92Space))await this.emit('state',{});return sba.apply(this,args);};
 const emblemAllowed=(g,p,entry)=>!g.hasSplitSecond()&&!p.lost&&p.emblems.includes(entry.card)&&entry.card.v92KarnEmblem&&(M.OracleV20.handlers||[]).every(h=>h.canActivateAbility?.(g,p,entry)!==false);
 const list=G.activatableList;G.activatableList=function(p,instantOnly){const entries=list.call(this,p,instantOnly);if(this.bf().some(c=>c.ctrl===p&&c.is('Artifact')&&!c.tapped))for(const c of p.emblems.filter(c=>c.v92KarnEmblem)){const entry={card:c,v92KarnEmblem:true,label:'Tap an artifact: deal 1 damage',ability:{label:'Deal 1 damage',cost:{}}};if(emblemAllowed(this,p,entry))entries.push(entry);}return entries;};
 const activate=G.activateAbility;G.activateAbility=async function(p,entry,uiTargets){if(!entry.v92KarnEmblem)return activate.call(this,p,entry,uiTargets);if(!emblemAllowed(this,p,entry))return false;const s=entry.card,ctx={g:this,src:s,you:p,targets:[],sourceZoneVersion:s.zoneVersion,isActivatedAbility:true,ability:entry.ability},specs=H.genericTargetSpecs([T('any')],[]);if(uiTargets){ctx.targets=uiTargets;ctx.wardTargets=this.captureWardTargets(ctx.targets,p);if(ctx.targets.length!==specs.length||!this.targetsStillOk(ctx.targets,specs,s,p))return false;}else if(!await this.pickTargets(ctx,specs,s,p))return false;const [c]=await pick(ctx,this.bf().filter(c=>c.ctrl===p&&c.is('Artifact')&&!c.tapped),1,1);if(!c||!emblemAllowed(this,p,entry)||c.ctrl!==p||c.zone!=='battlefield'||c.tapped||!this.targetsStillOk(ctx.targets,specs,s,p))return false;this.tap(c);this.markAbilityActivated(p,s,false,{targets:ctx.targets});const so={kind:'ability',ctrl:p,srcCard:s,ctx,targets:ctx.targets,targetSpecs:specs,targetIdentities:this.captureTargetIdentities(ctx.targets),name:s.name,run:next=>first(next)&&next.g.damageAny(s,first(next),1)};ctx.so=so;this.stack.push(so);this.note('stack',{});this.queueWardTriggers(so,ctx);await this.emit('abilityActivated',{player:p,card:s,ability:entry.ability,isMana:false,targets:ctx.targets,stackObject:so});await this.flushTriggers();await this.priorityRound(p);return true;};
 const tax=(g,c,t)=>g.untilEffects.filter(e=>e.kind==='v92Sivitri'&&(t===e.player||t?.is?.('Planeswalker')&&t.ctrl===e.player)).length*2;
 const attackFree=G.attackTargetIsFree;G.attackTargetIsFree=function(c,t){return tax(this,c,t)===0&&attackFree.call(this,c,t);};
 const paidAttack=M.OracleV83.payAttackCosts;M.OracleV83.payAttackCosts=async function(g,p,attackers){await paidAttack(g,p,attackers);for(const c of attackers.slice()){const n=tax(g,c,c.attacking);if(!n)continue;if(g.canPayLife(p,n)&&M.oracleLifeCostAllowedV67?.(g,p,{isAbility:false,isSpell:false,isMana:false})!==false&&await yes({g,you:p,src:c},'Pay '+n+' life for '+c.name+' to attack?'))await g.payLifeV92(p,n,{source:c,isAbility:false,isSpell:false,isMana:false});else{c.attacking=null;attackers.splice(attackers.indexOf(c),1);}}};
})(globalThis.MTG||={});
