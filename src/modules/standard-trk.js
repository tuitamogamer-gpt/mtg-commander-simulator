import {trkRecords} from './standard-trk-data.js';
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});

// Standard has its own runtime extension. The original Commander inventory,
// raw snapshots and certification flags stay unchanged.
(function (M) {
  const installed = new WeakSet();
  let hooks = false;
  M.installStandardCards = function () {
    if (installed.has(M.DEFS)) return false;
    if (!M.oracleCatalogComplete()) throw Error('Load the complete card catalog before installing Standard.');
    const custom = rules(), raw = {}, scripts = {}, metadata = {};
    for (const row of trkRecords) {
      const r = row.raw, n = Number(r._collectorNumber), name = r.name;
      if (M.DEFS[name]?.deckImportEligible || M.CARD_CATALOG[name]?.deckImportEligible) continue;
      raw[name] = {...r};
      const native = custom[n];
      if (!native && !row.semanticClass) throw Error('Missing Standard rules for ' + name);
      const script = native || M.OracleV20.helpers.compileOracleScript(
        {id: 'standard-trk'}, {...row, oracleId: r._oracleId});
      scripts[name] = {...script, trkNumber: n};
      if (n===72||n===104) scripts[name].auraTarget=script.targets;
      if (n===265) scripts[name].playLandsFromGraveyard=(g,s,p)=>g.turnPlayer===p&&s.meta.trkUsed!==g.turnNo;
      if (!row.semanticClass || native) {
        const keywords = row.keywords.map(k => k.toLowerCase()).filter(k =>
          ['first strike','flying','reach','lifelink','haste','flash','trample','menace','vigilance','deathtouch'].includes(k));
        scripts[name].kws = [...new Set([...(script.kws || []), ...keywords])];
      }
      metadata[name] = {
        name, oracleId: r._oracleId, scryfallId: row.scryfallId, scryfallUri: row.scryfallUri,
        set: 'trk', setName: 'Star Trek', collectorNumber: r._collectorNumber,
        manaCost: r.cost || '', typeLine: [...r.super,...r.types].join(' ') + (r.subtypes.length ? ' — ' + r.subtypes.join(' ') : ''),
        oracleText: r.oracle, colorIdentity: r._ci, rarity: r._rarity, releasedAt: '2026-11-13',
        keywords: row.keywords, standardImportEligible: true, deckImportEligible: false,
        engineStatus: 'standard-beta', semanticClass: native ? 'standard-native' : row.semanticClass,
        implementationKinds: (row.implementation || []).map(op => op.kind),
      };
    }
    const defs = M.buildDefs(raw, scripts, {registerTypes:false});
    Object.assign(M.DEFS, defs);
    Object.assign(M.SCRIPTS, scripts);
    Object.assign(M.CARD_CATALOG, metadata);
    if (!hooks) { installHooks(); hooks = true; }
    installed.add(M.DEFS);
    return true;
  };

  const num = c => c?.def?.trkNumber;
  const allies = (g,p) => g.creatures(p);
  const active = (g,p,n) => g.bf().some(c => c.ctrl===p && num(c)===n && !c.cur.abilitiesDisabled);
  const worlds = (g,p) => new Set(g.lands(p).map(c => c.name)).size;
  const federation = (g,p) => new Set(allies(g,p).filter(c => !c.hasSub('Borg')).flatMap(c =>
    (c.cur.subtypes || []).filter(t => M.CREATURE_SUBTYPES.has(t) || c.def.subtypes.includes(t)))).size;
  const beamPool = (g,p,card) => allies(g,p).filter(c => !c.cur.trkNoBeam && (num(card)!==undefined && card.def.trkBeam || num(c)!==79));
  function installHooks() {
    const G = M.Game.prototype, C = M.FRC;
    // A dilemma belongs to the caster or ability controller when modes are
    // chosen. A multi-mode spell produces one event even if later countered.
    const note = G.note, seen = new WeakSet();
    G.note = function (event, data) {
      const result = note.call(this,event,data);
      if (this.format === 'standard' && event === 'stack') {
        const so = this.stack.at(-1);
        if (so && so.ctrl && !so.isCopy && !seen.has(so) &&
            (Array.isArray(so.mode) ? so.mode.length : Number.isInteger(so.mode))) {
          seen.add(so);
          const state = so.ctrl.turnState;
          state.trkDilemmas = (state.trkDilemmas || 0) + 1;
          this.emit('trkDilemma', {player:so.ctrl, so});
        }
      }
      return result;
    };
    // Use graveyard casting's existing exile replacement. Reserve the creature
    // before paying costs, re-check its zone, then return it during payment.
    const {prepareCosts,validateCosts,commitCosts} = M.CDK;
    M.CDK.prepareCosts = async (g,p,card,so,paid) => {
      if (!await prepareCosts(g,p,card,so,paid)) return false;
      if (g.format !== 'standard' || !so.castOpts?.trkBeam) return true;
      const [chosen] = await C.choose(g,p,beamPool(g,p,card),1,1,'Beam me up — return a creature to hand');
      if (!chosen) return false;
      so.trkReturn = C.row(chosen);
      return true;
    };
    M.CDK.validateCosts = (g,p,card,so) => validateCosts(g,p,card,so) &&
      (g.format !== 'standard' || !so.castOpts?.trkBeam || !!so.trkReturn && C.current(so.trkReturn) && beamPool(g,p,card).includes(so.trkReturn.card));
    M.CDK.commitCosts = async (g,p,card,so) => {
      await commitCosts(g,p,card,so);
      if (g.format === 'standard' && so.trkReturn) await g.move(so.trkReturn.card,'hand');
    };
    // Daniels pays with a graveyard card before the ability goes on the
    // stack. The normal payment planner can cancel before committing mana.
    const costs = M.OracleV20Costs;
    const {activationFeasible,prepareActivation,validateActivation,commitActivation} = costs;
    const recycles = (g,cost) => g.format === 'standard' && cost.additionalCostV20?.kind === 'trk-recycle';
    costs.activationFeasible = (g,p,s,cost,mana,a) => recycles(g,cost)
      ? p.graveyard.length > 0 && (!mana || g.canPayMana(p,mana,{card:s,isAbility:true,ability:a}))
      : activationFeasible.call(costs,g,p,s,cost,mana,a);
    costs.prepareActivation = async (ctx,cost) => {
      if (!recycles(ctx.g,cost)) return prepareActivation.call(costs,ctx,cost);
      const [c] = await C.choose(ctx.g,ctx.you,ctx.you.graveyard,1,1,'Put a graveyard card on the bottom of your library');
      if (!c) return false;
      ctx.trkRecycle = C.row(c);
      ctx.oracleActivationPlanV20 = {kind:'trk-recycle',rows:[ctx.trkRecycle],sourceVersion:ctx.src.zoneVersion,sourceZone:ctx.src.zone};
      return true;
    };
    costs.validateActivation = (ctx,cost) => recycles(ctx.g,cost)
      ? !!ctx.trkRecycle && C.current(ctx.trkRecycle) && ctx.you.graveyard.includes(ctx.trkRecycle.card)
      : validateActivation.call(costs,ctx,cost);
    costs.commitActivation = async (ctx,cost) => {
      if (!recycles(ctx.g,cost)) return commitActivation.call(costs,ctx,cost);
      if (!costs.validateActivation(ctx,cost)) return false;
      await ctx.g.move(ctx.trkRecycle.card,'library',{toBottom:true});
      return true;
    };
    const queue = G.queueTrigger;
    G.queueTrigger = function (tr) {
      if (this.format === 'standard' && tr.src?.zone === 'battlefield') {
        const source=tr.src,ctrl=tr.ctrl || source.ctrl;
        const copies = this.bf().filter(c=>c.ctrl===ctrl&&!c.cur.abilitiesDisabled&&(
          (num(c)===13 && tr.triggerOrigin?.event==='lifeGain' && tr.data?.player===ctrl) ||
          (num(c)===157 && c.tapped && c.meta.trkDouble?.card===source && C.current(c.meta.trkDouble))));
        for(const c of copies)queue.call(this,{...tr});
      }
      return queue.call(this,tr);
    };
    const adjust=(g,c,k,n,p)=>{
      if(g.format!=='standard' || !c?.ctrl || n<=0)return n;
      n+=c.ctrl.turnState.trkBoost || 0;
      if(p===c.ctrl)for(const s of g.bf())if(s.ctrl===p&&!s.cur.abilitiesDisabled){
        if(num(s)===70&&k==='charge'&&c.is('Artifact'))n*=2;
        if(num(s)===196&&c.is('Creature'))n*=2;
      }
      return n;
    };
    const add=G.addCounters,put=G.putCountersV91;
    G.addCounters=function(c,k,n,silent,by){return add.call(this,c,k,adjust(this,c,k,n,by||this.turnPlayer),silent,by);};
    G.putCountersV91=function(c,k,n,opts={}){return put.call(this,c,k,adjust(this,c,k,n,opts.by||this.turnPlayer),opts);};
    const hand=G.maximumHandSize,canAttack=G.canAttackTarget,canSacrifice=G.canSacrifice;
    G.maximumHandSize=function(p){
      if(this.format==='standard'&&p.trkHand!==undefined&&p.trkHand===p.turnsStarted)return Infinity;
      return hand.call(this,p);
    };
    G.canAttackTarget=function(c,t){
      if(this.format==='standard'&&c.ctrl?.turnState.trkPeace===this.turnNo)return false;
      return canAttack.call(this,c,t);
    };
    G.canSacrifice=function(c){
      if(this.format==='standard'&&c?.isToken&&c.hasSub('Treasure')&&active(this,c.ctrl,166))return false;
      return canSacrifice.call(this,c);
    };
    const damage=G.damageBatch,legal=G.legalTargets;
    G.damageBatch=function(hits,opts){
      if(this.format==='standard')hits=hits.filter(h=>!h.target?.turnState?.trkShield);
      return damage.call(this,hits,opts);
    };
    G.legalTargets=function(spec,source,p,...rest){
      const all=legal.call(this,spec,source,p,...rest);
      if(this.format!=='standard')return all;
      return all.filter(c=>!(c?.turnState?.trkShield&&c!==p)&&!(num(c)===214&&c.ctrl!==p&&source?.is?.('Artifact')&&source.zone==='battlefield'));
    };
    const phase=G.phaseInCandidates,emit=G.emit;
    G.phaseInCandidates=function(p){
      if(this.format==='standard'&&this.bf().some(c=>c.def.trkPhaseLock&&!c.cur.abilitiesDisabled))return [];
      return phase.call(this,p);
    };
    G.emit=function(event,d){
      if(this.format==='standard'){
        if(event==='cast'&&num(d.card)===260)this.queueTrigger({src:d.card,ctrl:d.player,name:'Copy Combadge',run:x=>x.g.copySpell(d.so,x.you,{mayNewTargets:false})});
        if(event==='etb'&&d.card?.ctrl&&(d.card.hasSub('Equipment')||d.card.hasSub('Spacecraft')))d.card.ctrl.turnState.trkEquipment=this.turnNo;
        if(event==='landPlayed'&&['graveyard','outside-game'].includes(d.from)){
          const source = replay(this,d.player,d.card);
          if (source) source.meta.trkUsed=this.turnNo;
        }
      }
      return emit.call(this,event,d);
    };
    const move=G.move,destroy=G.destroy;
    G.move=async function(c,zone,opts={}){
      if(this.format!=='standard')return move.call(this,c,zone,opts);
      const from=c.zone,p=opts.ctrl||c.ctrl||c.owner;
      if(zone==='battlefield'&&from!=='battlefield'&&p){
        if(c.is('Land')&&active(this,p,223))opts={...opts,forceUntapped:true,tapped:false};
        const extra={...opts.additionalCounters};
        if(c.hasSub('Spacecraft')&&active(this,p,90))extra.charge=(extra.charge||0)+2;
        if(c.meta?.trkFinality)extra.finality=(extra.finality||0)+1;
        if(Object.keys(extra).length)opts={...opts,additionalCounters:extra};
        if(c.is('Creature')&&!opts.attacking&&active(this,p,242)){
          const attacker=this.creatures(p).find(t=>t.attacking);
          if(attacker)opts={...opts,tapped:true,attacking:attacker.attacking};
        }
      }
      const result=await move.call(this,c,zone,opts);
      if(from==='battlefield'&&c.zone==='hand')this.trkBounced=this.turnNo;
      return result;
    };
    G.destroy=async function(c,opts){
      if(this.format==='standard'&&c?.zone==='battlefield'&&c.is('Creature')&&c.counters['+1/+1']>0&&!c.kw('indestructible')&&
        this.bf().some(s=>s!==c&&s.ctrl===c.ctrl&&num(s)===14&&!s.cur.abilitiesDisabled)){
        this.removeCounters(c,'+1/+1',c.counters['+1/+1']);c.damage=0;this.recalc();return false;
      }
      return destroy.call(this,c,opts);
    };
    const replay=(g,p,c)=>g.turnPlayer===p&&g.bf().find(s=>s.ctrl===p&&!s.cur.abilitiesDisabled&&s.def.trkReplay&&s.meta.trkUsed!==g.turnNo&&
      (num(s)===122?c.zone==='graveyard'&&c.is('Creature')&&c.is('Artifact'):!c.is('Instant')&&!c.is('Sorcery')));
    const lands=G.playableLands;
    G.playableLands=function(p) {
      const choices=lands.call(this,p);
      if (this.format!=='standard'||p.landsPlayed>=this.landPlayLimit(p)||!active(this,p,265))return choices;
      return [...choices,...this.outsideCardsV87(p).filter(c=>c.is('Land')&&replay(this,p,c))];
    };
    const play=G.castSpell;
    G.castSpell=async function(p,c,options={}){
      const which=options.alt?.trkSource;
      if(!which||this.format!=='standard')return play.call(this,p,c,options);
      const source=replay(this,p,c);
      if(!source||source.iid!==which||!p.graveyard.includes(c)&&!this.outsideCardsV87(p).includes(c))return false;
      const turn=source.meta.trkUsed;
      source.meta.trkUsed=this.turnNo;
      if(num(source)===122)c.meta.trkFinality=true;
      const ok=await play.call(this,p,c,options);
      if(!ok){source.meta.trkUsed=turn;delete c.meta.trkFinality;}
      return ok;
    };
    const spells = G.castableList;
    G.castableList = function (p) {
      const entries = spells.call(this,p);
      if (this.format !== 'standard') return entries;
      const out = entries.filter(o => !o.alt?.trkBeam || beamPool(this,p,o.card).length);
      if (this.turnPlayer === p && ['main1','main2'].includes(this.phase) && active(this,p,79)) {
        for (const card of p.graveyard) {
          if (!card.def.cost || !beamPool(this,p,card).length || card.is('Land')) continue;
          const alt = {flashback:true,trkBeam:true,altCostStr:card.def.cost,label:'Beam me up '+card.def.cost};
          if (this.canCastTiming(p,card,alt) && this.canPayMana(p,this.spellCost(p,card,alt),{card,castOpts:alt})) {
            out.push({card,from:'graveyard',alt});
          }
        }
      }
      if(active(this,p,122)||active(this,p,265)){
        for(const c of [...p.graveyard,...this.outsideCardsV87(p)]){
          if(c.is('Land'))continue;
          const s=replay(this,p,c);if(!s)continue;
          const alt={emry:c.zone==='graveyard',trkSource:s.iid,label:'Cast via '+s.name};
          if(this.canCastTiming(p,c,alt)&&this.canPayMana(p,this.spellCost(p,c,alt),{card:c,castOpts:alt})&&
            this.canChooseTargets(this.spellTargetSpecs(c,alt,p)||[],c,p))out.push({card:c,from:c.zone,alt});
        }
      }
      return out;
    };
    const cost = G.spellCost;
    G.spellCost = function (p,card,opts) {
      const value=cost.call(this,p,card,opts);
      if (this.format!=='standard')return value;
      if (card.meta?.trkTax!==undefined&&card.meta.trkTax===card.zoneVersion)value.generic+=2;
      if (num(card)===49) value.generic=Math.max(0,value.generic-worlds(this,p));
      if (num(card)===227) value.generic=Math.max(0,value.generic-allies(this,p).filter(c=>c.is('Artifact')).length);
      return value;
    };
    const canBlock=G.canBlock;
    G.canBlock=function (blocker,attacker) {
      if (num(attacker)===214 && blocker.is('Artifact') && !attacker.cur.abilitiesDisabled) return false;
      return canBlock.call(this,blocker,attacker);
    };
  }

  function rules() {
    const C=M.FRC, T=M.T, E=M.E, S={};
    const officer=M.TOKENS.trcOfficer, klingon=M.StarTrek.klingon;
    const illusion=C.token('Illusion',['Illusion'],3,3,[],[],{types:['Artifact','Creature']});
    const planet={name:'New Planet',explicitTokenName:true,isTokenDef:true,types:['Land'],subtypes:['Planet'],super:[],cost:null,kws:[],
      oracle:'{T} — Produce one mana of any color.',
      mana:{cost:{tap:true},produce:['W','U','B','R','G'].map(k=>({[k]:1}))}};
    const makePlanet=x=>C.make(x,planet,1,{tapped:true});
    const optional={count:1,min:0,upTo:true}, creature=T.creature(), mine=T.yourCreature(), foe=T.oppCreature();
    const opp=T.opponent(), grave=C.grave(), any=T.any({aiHint:{goal:'damage',amount:3}});
    const permanent=c=>!c.is('Instant')&&!c.is('Sorcery');
    const relic=T.permanent((g,c)=>c.is('Artifact')||c.is('Enchantment'),{aiHint:{goal:'destroy'}});
    const basic=c=>c.is('Land')&&c.def.super.includes('Basic');
    const land=c=>basic(c)||c.hasSub('Planet');
    const alliesOf=x=>allies(x.g,x.you);
    const enemy=x=>x.you.opponents(x.g)[0];
    const gain=(x,n)=>x.g.gainLife(x.you,n,x.src);
    const lose=(x,n,p=x.you)=>x.g.loseLife(p,n,x.src.name);
    const drain=async(x,n)=>{if (enemy(x)) {await lose(x,n,enemy(x));await gain(x,n);}};
    const hit=(x,n,t=x.targets[0])=>t && x.g.damageBatch([{src:x.src,target:t,n}],{deferSBA:true});
    const move=(x,to,c=x.targets[0])=>c && x.g.move(c,to);
    const boost=(x,n=1,c=x.src)=>c && (c!==x.src||C.same(x)) && C.add(x,c,'+1/+1',n);
    const team=(x,p,t,k=[])=>{for(const c of alliesOf(x))C.buff(x,c,p,t,k);};
    const ability=(label,cost,run,targets=[],extra={})=>({label,cost,run,targets,...extra});
    const spell=(resolve,...targets)=>({resolve,targets});
    const mode=(label,run,...targets)=>({label,run,targets});
    const modal=(...list)=>C.modalSpell({pick:1,list});
    const tr=(on,desc,run,filter,...targets)=>({on,desc,run,filter,targets});
    const etb=(desc,run,...targets)=>C.enterTrigger(desc,run,{targets});
    const attack=(desc,run,...targets)=>C.attacks(desc,run,{targets});
    const tapped=(desc,run)=>tr('becameTapped',desc,run,(g,s,d)=>s===d.card);
    const dilemma=(desc,run)=>tr('trkDilemma',desc,run,(g,s,d)=>s.ctrl===d.player);
    const landfall=(desc,run)=>tr('etb',desc,run,(g,s,d)=>s.ctrl===d.card.ctrl&&d.card.is('Land'));
    const main=(desc,run)=>tr('precombatMain',desc,run,(g,s,d)=>s.ctrl===d.player&&d.ordinal===1);
    const power8=(desc,run,...targets)=>tr('attackersDeclared',desc,run,(g,s,d)=>d.player===s.ctrl&&d.attackers.length>0&&
      allies(g,s.ctrl).reduce((n,c)=>n+c.power,0)>=8,...targets);
    const lord=apply=>({apply:(g,s,bf)=>{for(const c of bf)if(c.ctrl===s.ctrl&&c.is('Creature'))apply(g,s,c);}});
    const later=(x,run)=>x.g.delayed.push({on:'endStep',once:true,src:x.src,ctrl:x.you,name:x.src.name,run});
    const take=async(x,pool,required=false,player=x.you)=> (await C.choose(x.g,player,pool,required?1:0,1,x.src.name+' — choose a card'))[0];
    const reveal=async(x,n,filter,required=false,discard=false)=>{
      const top=x.you.library.slice(-n).reverse(), chosen=await take(x,top.filter(filter),required);
      if(chosen)await move(x,'hand',chosen);
      const rest=top.filter(c=>c!==chosen);
      if(discard){for(const c of rest)await move(x,'graveyard',c);}
      else await C.randomBottom(x,rest,x.you);
    };
    const mill=async(x,n,filter,required=false)=>{
      const top=x.you.library.slice(-n);await x.g.mill(x.you,n);
      const chosen=await take(x,top.filter(c=>c.zone==='graveyard'&&filter(c)),required);
      if(chosen)await move(x,'hand',chosen);
    };
    const offer=async(x,p,filter)=>{
      const c=await take(x,x.g.bf().filter(c=>c.ctrl===p&&filter(c)&&x.g.canSacrifice(c)),true,p);
      return c && x.g.sacrifice(p,c);
    };
    const stun=x=>{const c=x.targets[0];if(c){x.g.tap(c);C.add(x,c,'stun');}};
    const station=(threshold,script,keywords=['flying'])=>{
      M.applyOracleMechanic(script,{kind:'mechanic-station-v9',threshold});
      (script.statics||=[]).push({apply:(g,c)=>{if(c.counters.charge>=threshold)for(const k of keywords)c.cur.kw.add(k);}});
      return script;
    };
    const beam=(cost,script)=>({...script,trkBeam:cost,flashback:{altCostStr:cost,trkBeam:true,label:'Beam me up '+cost}});
    const recycle=(filter,opts)=>C.grave((g,c,p)=>c.owner===p&&filter(c),opts);
    const recover=async x=>{for(const c of C.flat(x.targets))await move(x,'hand',c);};
    const landCount=x=>worlds(x.g,x.you), types=x=>federation(x.g,x.you);
    const counters=c=>Object.values(c.counters).reduce((a,b)=>a+b,0);
    const blink=async x=>{const c=x.targets[0];if(!c)return;await move(x,'exile');const row=C.row(c);
      later(x,next=>C.current(row)&&c.zone==='exile'&&next.g.putPermanentOntoBattlefield(c,c.owner));};
    const refill=async x=>{await C.draw(x,2);for(const p of x.g.alivePlayers())await lose(x,2,p);};
    const growth=x=>boost(x);
    const draw=x=>C.draw(x);
    const double=x=>C.draw(x,2);
    const additional=x=>C.make(x,officer);
    const destroy=x=>x.targets[0]&&x.g.destroy(x.targets[0],{source:x.src});
    const extraLand={additionalLandPlays:1};
    const handPlay=(x,c)=>{if(c?.zone==='exile')C.playGrant(x,c,{until:x.g.turnNo});};
    const offTop=async (x,p=x.you)=>{
      while(p.library.length) {
        const c=p.library.at(-1);
        await move(x,'exile',c);
        if(c.zone!=='exile')return;
        if(!c.is('Land'))return c;
      }
    };
    const disguiseHand=async(x,use)=>{
      const p=x.targets[0];if(!p)return;
      await x.g.revealToHuman({cards:p.hand.slice(),ctrl:p,kind:'reveal'});
      const c=await take(x,p.hand.filter(c=>!c.is('Land')),use==='discard');
      if(!c)return;
      await move(x,'exile',c);
      if(use==='replace')await C.draw(x,1,p);
      if(use==='tax'){
        C.playGrant({...x,you:p},c,{});
        c.meta.trkTax=c.zoneVersion;
      }
    };
    S[1]=spell(async x=>{
      const c=x.targets[0],p=c.ctrl;
      await move(x,'exile');
      if(await C.yes(x,'Find a basic land?',p))await C.search(x,p,basic,1);
    },T.permanent((g,c)=>c.is('Creature')||c.hasSub('Spacecraft'),{aiHint:{goal:'exile'}}));
    S[5]={triggers:[tapped('Increase counters this turn',x=>{x.you.turnState.trkBoost=(x.you.turnState.trkBoost||0)+1;})]};
    S[6]={triggers:[C.end('Make Officers for dilemmas',x=>x.you.turnState.trkDilemmas&&C.make(x,officer,x.you.turnState.trkDilemmas))],
      abilities:[ability('Exile five and cast for free',{mana:'{2}{W}{U}{B}{R}{G}',tap:true},async x=>{
        const cards=await C.exileTop(x,5);
        await C.immediate(x,cards.filter(c=>!c.is('Land')&&c.mv<=alliesOf(x).filter(t=>t.hasSub('Officer')).length),{free:true});
      })]};
    S[7]={statics:[lord((g,s,c)=>{if(c!==s){c.cur.power++;c.cur.toughness++;}})],
      triggers:[tr('cast','Make an Officer',additional,(g,s,d)=>d.player===s.ctrl&&(d.isCreature||d.card.hasSub('Spacecraft')))],
      abilities:[ability('Tap seven Officers to deploy a Spacecraft',{tapPermanents:{n:7,filter:(g,c,s,p)=>c.ctrl===p&&c.hasSub('Officer')}},
        x=>C.search(x,x.you,c=>c.hasSub('Spacecraft'),1,async cards=>{for(const c of cards)await x.g.putPermanentOntoBattlefield(c,x.you,{additionalCounters:{charge:7}});}))]};
    S[13]={triggers:[C.trigger('lifeGain','Grow after gaining life',growth)]};
    S[14]={triggers:[etb('Grow an ally',x=>boost(x,1,x.targets[0]),T.creature({filter:(g,c,p,s)=>c.ctrl===p&&c!==s}))]};
    S[16]={triggers:[etb('Make Officers',x=>landCount(x)&&C.make(x,officer,landCount(x))),
      tr('dies','Grow an ally',x=>boost(x,1,x.targets[0]),(g,s,d)=>d.snap.ctrl===s.ctrl&&d.snap.types.includes('Creature'),mine)]};
    S[18]=beam('{3}{W}',spell(x=>C.search(x,x.you,c=>['Aura','Equipment','Spacecraft'].some(t=>c.hasSub(t)),1)));
    S[21]={triggers:[power8('Grow a creature',x=>boost(x,1,x.targets[0]),creature)]};
    S[23]={saga:[
      mode('Exile',async x=>{const c=x.targets[0];if(!c)return;await move(x,'exile');if(C.same(x))x.src.meta.trkStored=C.row(c);},
        T.permanent((g,c)=>!c.isToken&&(c.is('Artifact')||c.is('Creature')),optional)),
      mode('Investigate',x=>C.make(x,M.TOKENS.clue)),
      mode('Restore and gain life',async x=>{const r=x.src.meta.trkStored;if(r&&C.current(r)&&r.card.zone==='exile')await x.g.putPermanentOntoBattlefield(r.card,r.card.owner);await gain(x,2);})]};
    S[24]={triggers:[etb('Return an ally',x=>move(x,'hand'),T.permanent((g,c,p,s)=>c!==s&&c.ctrl===p&&(c.is('Creature')||c.is('Artifact')),optional)),
      tr('endStep','Draw after a return',draw,(g,s)=>g.trkBounced===g.turnNo)]};
    S[25]={...spell(x=>{team(x,0,0,['hexproof','indestructible']);x.you.turnState.trkShield=true;}),addlCost:{sacCreature:true},exileOnResolve:true};
    S[27]={triggers:[tr('beginCombat','Draw instead of attacking',async x=>{
      const p=x.data.player;
      if(await C.yes(x,'Draw and skip attacking?',p)){await C.draw(x,1,p);p.turnState.trkPeace=x.g.turnNo;if(C.same(x))C.add(x,x.src,'peace');}
    },()=>true),C.upkeep('Win with twelve peace counters',x=>x.src.counters.peace>=12&&C.win(x))]};
    S[31]=beam('{2}{W}',spell(x=>{const cs=C.flat(x.targets);for(const c of cs)boost(x,cs.length===1?2:1,c);},T.creature({count:2,min:1})));
    S[33]={triggers:[etb('Deal Federation damage',x=>hit(x,types(x)),T.creature({filter:(g,c,p)=>c.ctrl!==p&&(c.attacking||c.blocking)}))]};
    S[34]=modal(mode('Tap and stun',stun,creature),mode('Hit attacker for 3',x=>hit(x,3),T.creature({filter:(g,c)=>c.attacking})));
    S[37]={triggers:[tapped('Draw after Equipment or Spacecraft arrived',x=>x.you.turnState.trkEquipment===x.g.turnNo&&draw(x))]};
    S[38]={triggers:[power8('Grow and untap',x=>{if(C.same(x)){boost(x);x.g.untap(x.src);}})]};
    S[39]=modal(mode('Grow team',x=>{for(const c of alliesOf(x))boost(x,1,c);}),mode('Trade draws',async x=>{await C.draw(x,1,x.targets[0]);await double(x);},opp));
    S[40]=beam('{2}{W}',spell(x=>reveal(x,5,c=>c.hasSub('Plains')||permanent(c)&&!c.is('Land')&&c.mv<=3)));
    S[42]={triggers:[power8('Strengthen an attacker',x=>C.buff(x,x.targets[0],2,0,['first strike']),T.creature({filter:(g,c)=>c.attacking}))]};
    S[47]={triggers:[tr('endStep','Cast an opposing nonland',async x=>{const c=await offTop(x,x.targets[0]);if(c)await C.immediate(x,[c],{free:true});},
      (g,s)=>!!s.ctrl.turnState.trkDilemmas,opp)]};
    S[49]=spell(async x=>{await C.make(x,C.token('Romulan',['Romulan'],2,2,['B']),2);await double(x);await C.discard(x,x.you);});
    S[51]=modal(mode('Counter unless paid',async x=>{const so=x.targets[0];if(!await C.pay({...x,you:so.ctrl},'{3}'))await x.g.counterStackObject(so);},T.spell()),
      mode('Stun and draw',async x=>{stun(x);await draw(x);},T.creature(optional)));
    S[53]=spell(async x=>{await C.draw(x,landCount(x));x.you.trkHand=x.you.turnsStarted;});
    S[54]={asEnters:async(g,c)=>{
      const [copy]=await C.choose(g,c.ctrl,g.bf().filter(t=>t!==c&&(t.is('Creature')||t.is('Artifact'))),0,1,'Choose a permanent to copy');
      if(copy){const d=C.snapshotCopy(copy);M.OracleV8Copies.applyCopy(g,c,{...d,super:d.super.filter(s=>s!=='Legendary')});
        for(const [k,n] of Object.entries(copy.counters))g.addCounters(c,k,n,false,c.ctrl);g.recalc();}
    }};
    S[56]=beam('{3}{U}',spell(x=>move(x,'hand'),foe));
    S[57]={triggers:[etb('Exile and choose a land',async x=>{
      const cards=enemy(x).library.slice(-landCount(x)).reverse();if(!landCount(x))return;
      for(const c of cards)await move(x,'exile',c);
      const c=await take(x,cards.filter(t=>t.zone==='exile'&&t.is('Land')),true);if(c)C.playGrant(x,c,{});
    })]};
    S[61]={triggers:[etb('Create and attach Equipment',async x=>{
      const def={name:'Neuroflux Heirloom',explicitTokenName:true,isTokenDef:true,types:['Artifact'],subtypes:['Equipment'],super:[],cost:null,kws:[],equip:'{2}',
        oracle:'Grants +1/+1 to its wearer. Equip {2}.',
        statics:[{apply:(g,s)=>{const c=g.byIid(s.attachedTo);if(c){c.cur.power++;c.cur.toughness++;}}}]};
      for(const c of await C.make(x,def))if(C.same(x)&&c.hasSub('Equipment'))await x.g.attach(c,x.src);
    })],abilities:[ability('Copy an Equipment',{mana:'{2}'},x=>{
      const copy=C.snapshotCopy(x.targets[0]);
      for(const c of x.g.bf().filter(c=>c.ctrl===x.you&&c.hasSub('Equipment')&&c.isToken))M.OracleV8Copies.applyCopy(x.g,c,copy,{duration:'eot'});
      x.g.recalc();
    },[T.permanent((g,c,p)=>c.ctrl===p&&c.hasSub('Equipment'))])]};
    S[63]=station(8,{triggers:[etb('Find a Whale',x=>C.search(x,x.you,c=>c.hasSub('Whale'),1)),
      tr('damageToPlayer','Draw and check for Whale',async x=>{await draw(x);if(alliesOf(x).some(c=>c.hasSub('Whale'))&&!x.you.trkExtra){x.you.trkExtra=true;x.g.scheduleExtraTurn(x.you,{});}},
        (g,s,d)=>d.src===s&&d.combat&&s.counters.charge>=8)]});
    S[64]={triggers:[etb('Select a card',x=>types(x)&&reveal(x,types(x),()=>true,true))]};
    S[67]={triggers:[tapped('Surveil or draw',x=>x.src.power>=4?draw(x):E.surveil(x.g,x.you,1)),dilemma('Grow',growth)]};
    S[68]={triggers:[C.upkeep('Select an unused mode',async x=>{
      const used=x.src.meta.trkModes ||= [], labels=['Bounce a small creature','Draw two','Create two Officers','Lose'];
      const options=labels.flatMap((label,n)=>used.includes(n)?[]:[{key:String(n),label}]);
      if(!options.length)return;
      const n=Number(await C.option(x,options,'Select a new mode'));used.push(n);
      x.you.turnState.trkDilemmas=(x.you.turnState.trkDilemmas||0)+1;await x.g.emit('trkDilemma',{player:x.you});
      if(n===1)return double(x);if(n===2)return C.make(x,officer,2);if(n===3)return x.g.playerLoses(x.you,x.src.name);
      const c=await take(x,x.g.creatures(enemy(x)).filter(c=>c.mv<=3));if(c)await move(x,'hand',c);
    })]};
    S[70]={trkDoubleCharge:true};
    S[72]={targets:[T.permanent((g,c)=>c.is('Creature')||c.is('Artifact'))],triggers:[etb('Optional tap',async x=>{
      const c=x.g.byIid(x.src.attachedTo);if(c&&await C.pay(x,'{3}'))x.g.tap(c);})],
      statics:[{apply:(g,s)=>{const c=g.byIid(s.attachedTo);if(c){c.cur.trkNoBeam=true;c.cur.cantUntap=true;}}}]};
    S[73]={triggers:[dilemma('Grow',growth)]};
    S[75]={asEnters:async(g,c)=>{c.meta.trkChosen=Number(await C.option({g,src:c,you:c.ctrl},Array.from({length:11},(_,i)=>({key:String(i),label:String(i)})),'Choose mana value'));},
      triggers:[tr('cast','Draw after matching cast',draw,(g,s,d)=>d.player!==s.ctrl&&d.mv===s.meta.trkChosen)]};
    S[76]=beam('{2}{U}',spell(draw));
    S[77]=station(8,{statics:[{apply:(g,s)=>{if(!s.is('Creature'))s.cur.kw.add('hexproof');}}],
      triggers:[C.trigger('castNonCreature','Charge while unstationed',x=>C.same(x)&&!x.src.is('Creature')&&C.add(x,x.src,'charge',2))]});
    S[78]=modal(mode('Take a permanent',async x=>{const c=x.targets[0],p=c.ctrl;M.OracleV8Control.gain(x.g,c,x.you);await C.draw(x,3,p);},
      T.permanent((g,c,p)=>c.ctrl!==p&&!c.is('Land'))),mode('Give away a permanent',async x=>{M.OracleV8Control.gain(x.g,x.targets[1],x.targets[0]);await C.draw(x,3);},opp,T.permanent((g,c,p)=>c.ctrl===p&&!c.is('Land'))));
    S[79]={trkGrantBeam:true};
    S[80]={triggers:[main('Draw and check lands',async x=>{await draw(x);if(landCount(x)<5)await C.discard(x,x.you);})],
      abilities:[ability('Set base power and toughness',{mana:'{6}{U}'},x=>{if(C.same(x)){x.src.meta.trkLarge=x.src.zoneVersion;x.g.recalc();}},[],{cond:(g,c)=>worlds(g,c.ctrl)>=7})],
      statics:[{apply:(g,s)=>{if(s.meta.trkLarge===s.zoneVersion){s.cur.power=7;s.cur.toughness=9;}}}]};
    S[84]={abilities:[ability('Tap a creature',{mana:(g,s)=>'{'+Math.max(0,4-worlds(g,s.ctrl))+'}{U}',tap:true},x=>x.g.tap(x.targets[0]),[creature])]};
    S[85]=modal(mode('Surveil 2 and draw',async x=>{await E.surveil(x.g,x.you,2);await draw(x);}),mode('Blink until end step',blink,mine));
    S[86]={saga:[mode('Draw and discard two',async x=>{await double(x);await C.discard(x,x.you,2);}),
      mode('Recover a card',recover,recycle(c=>c.is('Artifact')||!permanent(c),optional)),
      mode('Shuffle into library',async x=>{for(const c of C.flat(x.targets)){await move(x,'library',c);M.shuffle(c.owner.library,x.g.rnd);}},C.grave(()=>true,{count:2,min:0,upTo:true}))]};
    S[88]=spell(async x=>{for(const [p,q,n] of [[x.you,x.targets[0],1],[x.targets[0],x.you,2]]){
      for(const c of p.library.slice(-n)){await move(x,'exile',c);C.playGrant({...x,you:q},c,{anyColor:true});}
    }},opp);
    S[90]={playTop:(g,s,c,p)=>g.turnPlayer===p&&c.is('Artifact')&&s.meta.trkUsed!==g.turnNo,
      triggers:[tr('cast','Record top cast',x=>{x.src.meta.trkUsed=x.g.turnNo;},(g,s,d)=>d.player===s.ctrl&&d.so?.from==='library'&&d.card.is('Artifact'))]};
    const menu=(desc,...list)=>C.modalTrigger({...etb(desc),modes:{list}});
    const exileLife=async x=>{if(x.targets[0])await move(x,'exile');await gain(x,2);};
    const gyLeave=(desc,run)=>tr('cardLeftGraveyard',desc,x=>{if(x.src.meta.trkGrave!==x.g.turnNo){x.src.meta.trkGrave=x.g.turnNo;return run(x);}},
      (g,s,d)=>d.card.owner===s.ctrl&&s.meta.trkGrave!==g.turnNo);
    S[100]={triggers:[menu('Choose a task',mode('Exile and gain 2',exileLife,C.grave(()=>true,optional)),
      mode('Investigate and lose 2',async x=>{await C.make(x,M.TOKENS.clue);await lose(x,2);}))]};
    S[102]={statics:[lord((g,s,c)=>{if(c.is('Artifact'))c.cur.kw.add('indestructible');})],
      triggers:[C.end('Assimilate',x=>M.StarTrek.assimilate(x,x.targets[0]),{targets:[T.gyCreature()]})]};
    S[103]=spell(async x=>{const n=landCount(x);for(const c of x.g.creatures())C.buff(x,c,-n,-n);if(n>=6)await C.make(x,klingon,2);});
    S[104]={targets:[creature],statics:[{apply:(g,s)=>{const c=g.byIid(s.attachedTo);if(c){c.cur.power-=4;c.cur.cantBlock=true;c.cur.subtypes=['Salamander'];}}}],
      triggers:[tr('upkeep','Exile at threshold',x=>{const c=x.g.byIid(x.src.attachedTo);if(c&&x.you.graveyard.length>=7)return move(x,'exile',c);},
        (g,s)=>s.ctrl.graveyard.length>=7)]};
    S[106]={triggers:[dilemma('Drain two',x=>drain(x,2))]};
    S[108]={triggers:[{...dilemma('Recover this creature',async x=>{if(x.src.zone==='graveyard'&&await C.pay(x,'{B}'))await move(x,'hand',x.src);}),zone:'graveyard',
      filter:(g,s,d)=>s.owner===d.player}]};
    S[109]={abilities:[ability('Grow all Klingons',{mana:'{1}',sacCreature:true},x=>{for(const c of alliesOf(x).filter(c=>c.hasSub('Klingon')))boost(x,1,c);})]};
    S[113]={triggers:[tr('endStep','Drain for life lost',x=>drain(x,enemy(x)?.turnState.lifeLost||0),()=>true)]};
    S[116]=modal(mode('Destroy and replace with Officers',async x=>{const p=x.targets[0].ctrl;await destroy(x);await C.make({...x,you:p},officer,2);},creature),mode('Draw and lose life',refill));
    const named=(g,s,d)=>d.player!==s.ctrl&&d.card?.name===s.meta.trkNamed;
    S[118]={asEnters:async(g,c)=>{const options=M.STANDARD_CATALOG.legal.filter(n=>!M.DEFS[n]?.types.includes('Land'));
      const preferred=c.ctrl.opponents(g).flatMap(p=>[...p.graveyard,...g.creatures(p)]).map(c=>c.name).find(n=>options.includes(n));
      c.meta.trkNamed=c.ctrl.isAI?(preferred||options[0]):await C.option({g,src:c,you:c.ctrl},options.map(n=>({key:n,label:n})),'Name a nonland');},
      triggers:[tr('cast','Lose 3 life',x=>lose(x,3,x.data.player),named),tr('abilityActivated','Lose 3 life',x=>lose(x,3,x.data.player),named)]};
    S[120]={triggers:[dilemma('Drain one',x=>drain(x,1))]};
    S[122]={trkReplay:'artifact'};
    S[123]=beam('{1}{B}',spell(x=>reveal(x,2,()=>true,true,true)));
    S[127]={triggers:[etb('Exchange a nonland',x=>disguiseHand(x,'replace'),opp)]};
    S[130]=modal(mode('Recover up to two',recover,recycle(c=>c.is('Creature')||c.hasSub('Spacecraft'),{count:2,min:1})),
      mode('Exile a nonland',x=>disguiseHand(x,'discard'),opp));
    S[132]={triggers:[etb('Choose whether to give a draw',async x=>{const p=x.targets[0];
      if(await C.yes(x,'Let your opponent draw?',p))await draw(x);else {await lose(x,4,p);await E.surveil(x.g,x.you,1);}},opp),
      dilemma('Return this permanent',async x=>{if(C.same(x)&&await C.yes(x,'Return to hand?'))await move(x,'hand',x.src);})]};
    S[137]={statics:[{apply:(g,s)=>{s.cur.power+=allies(g,s.ctrl).filter(c=>c.isToken&&c.hasSub('Officer')).length;}}],
      triggers:[C.trigger('castNonCreature','Make an Officer',additional)]};
    S[138]={triggers:[tapped('Earn a promotion',async x=>{if(!C.same(x))return;C.add(x,x.src,'promotion');
      if(x.src.counters.promotion>=3){x.src.counters.promotion=0;await hit(x,2,enemy(x));}})]};
    S[139]=beam('{2}{R}',spell(x=>C.make(x,klingon)));
    S[140]=spell(async x=>{const so=x.targets[0];if(await C.yes(x,'Exile your spell?',so.ctrl)){
      await x.g.counterStackObject(so,{exile:true});return;}
      await C.immediate(x,x.you.hand.filter(c=>!c.is('Creature')&&!c.is('Land')),{free:true});
    },T.spell((g,so,p)=>so.ctrl!==p&&!g.isCreatureSpell(so)));
    const kirk={list:[mode('Discard and draw',async x=>{if(x.you.hand.length){await C.discard(x,x.you);await draw(x);}}),mode('Create an Officer',additional),mode('Strengthen team',x=>team(x,1,0))]};
    S[142]={triggers:[C.modalTrigger({...etb('Command'),modes:kirk}),C.modalTrigger({...C.attack('Command'),modes:kirk})]};
    S[143]={triggers:[landfall('Ping and grow',async x=>{await hit(x,1,enemy(x));if(!C.same(x))return;
      if(x.src.meta.trkTurn!==x.g.turnNo){x.src.meta.trkTurn=x.g.turnNo;x.src.meta.trkCount=0;}
      if(++x.src.meta.trkCount===2)boost(x);})]};
    S[147]={
      xMax:(g,c,p)=>g.legalTargets(T.oppCreature(),c,p).length,
      targets:(g,c,opts)=>[T.oppCreature({count:opts.xVal||0,min:opts.xVal||0})],
      resolve:async x=>{
        for(const c of C.flat(x.targets)){
          const def={...C.snapshotCopy(c),changeling:true};
          await C.copy(x,c,{definition:def,haste:true,delayed:'exile'});
        }
      },
    };
    S[148]=modal(mode('Play two through next turn',async x=>{for(const c of await C.exileTop(x,2))C.nextOwnGrant(x,c);}),
      mode('Deal 2 everywhere',x=>C.damageAll(x,[...x.g.creatures(),...x.g.alivePlayers()],2)));
    S[149]={triggers:[tapped('Deploy a land and return one later',async x=>{
      const c=await take(x,x.you.hand.filter(c=>c.is('Land')));if(!c)return;
      await x.g.putPermanentOntoBattlefield(c,x.you);
      later(x,async y=>{const l=await take(y,y.g.lands(y.you),true);if(l)await move(y,'hand',l);});
    })]};
    S[150]={triggers:[landfall('Advance quest and play a nonland',async x=>{if(C.same(x))C.add(x,x.src,'quest');
      handPlay(x,await offTop(x));if(C.same(x)&&x.src.counters.quest>=5)x.you.pool.R+=2;})]};
    S[151]=spell(async x=>{await hit(x,6);if(x.targets[1])await x.g.destroy(x.targets[1],{source:x.src});await makePlanet(x);},
      creature,T.permanent((g,c,p)=>c.ctrl===p&&c.is('Land')));
    S[153]={...spell(async x=>{const card=x.targets[0];await move(x,'exile');const n=types(x);for(let i=0;i<n&&card.zone==='exile';i++)await C.castCardCopy(x,card);},recycle(c=>!permanent(c))),exileOnResolve:true};
    S[156]={triggers:[power8('Prevent blocking',x=>C.effectOn(x,x.targets[0],(g,c)=>{c.cur.cantBlock=true;}),creature)]};
    S[157]={mayNotUntap:true,abilities:[ability('Double triggered abilities',{mana:'{2}',tap:true},x=>{
      if(C.same(x)&&x.src.tapped)x.src.meta.trkDouble=C.row(x.targets[0]);
    },[T.creature({filter:(g,c,p,s)=>c.ctrl===p&&c!==s})])]};
    S[160]={triggers:[C.attack('Strengthen the team',x=>team(x,landCount(x),0))]};
    S[165]={triggers:[etb('Shuffle and exile a nonland',async x=>{M.shuffle(x.you.library,x.g.rnd);const c=await offTop(x);if(c&&C.same(x))x.src.meta.trkCopy=C.row(c);})],
      abilities:[ability('Exile from hand to cast a copy',{},async x=>{const r=x.src.meta.trkCopy;if(!r||!C.current(r))return;const c=await take(x,x.you.hand);
        if(c){await move(x,'exile',c);await C.castCardCopy(x,r.card);}},[],{cond:(g,c)=>g.turnPlayer===c.ctrl&&c.ctrl.hand.length>0&&c.meta.trkCopy&&C.current(c.meta.trkCopy)})]};
    S[166]={triggers:[tr('upkeep','Make a Treasure',x=>C.make(x,M.TOKENS.treasure),()=>true)]};
    S[175]={triggers:[C.attack('Mark attack',x=>{if(C.same(x))x.src.meta.trkAttack=x.g.turnNo;}),
      C.end('Sacrifice a nonland',x=>offer(x,x.you,c=>!c.is('Land')),{filter:(g,s,d)=>d.player===s.ctrl&&s.meta.trkAttack===g.turnNo})]};
    S[176]={triggers:[C.death('Play the top card',async x=>{for(const c of await C.exileTop(x,1))C.nextOwnGrant(x,c);})],
      gyAbility:ability('Make a temporary copy','{2}{R}',x=>C.copy(x,x.src,{delayed:'sacrifice'}),[],{exileSelf:true,sorcery:true})};
    S[177]=modal(mode('Klingon double strike',x=>C.buff(x,x.targets[0],1,1,['double strike']),T.creature({filter:(g,c)=>c.hasSub('Klingon')})),
      mode('Discard and draw two',async x=>{if(x.you.hand.length){await C.discard(x,x.you);await double(x);}}));
    S[178]=beam('{3}{R}{R}{R}',spell(x=>hit(x,3),any));
    S[179]={triggers:[C.combat('Deploy two lands temporarily',async x=>{const {revealed,hits}=await C.revealUntil(x,x.you,c=>c.is('Land'),2);
      for(const c of hits){await x.g.putPermanentOntoBattlefield(c,x.you);if(c.zone==='battlefield')C.delayed(x,c,'sacrifice');}
      await C.randomBottom(x,revealed.filter(c=>c.zone==='library'),x.you);})]};
    const steal=(x,c)=>{if(!c)return;M.OracleV8Control.gain(x.g,c,x.you,{expires:'eot'});x.g.untap(c);
      C.effectOn(x,c,(g,t)=>{t.cur.kw.add('haste');if(!t.hasSub('Warrior'))t.cur.subtypes.push('Warrior');});};
    S[180]={triggers:[etb('Borrow a small creature',x=>steal(x,x.targets[0]),T.creature({...optional,filter:(g,c,p)=>c.ctrl!==p&&c.mv<=3}))]};
    S[181]={saga:[mode('Damage and borrow',async x=>{const c=x.targets[0],r=C.row(c);await hit(x,4);
      x.g.delayed.push({on:'beginCombat',once:true,src:x.src,ctrl:x.you,name:x.src.name,run:y=>C.current(r)&&steal(y,c)});},foe),
      mode('Exchange a card',async x=>{const c=await take(x,x.you.hand);if(c){await move(x,'exile',c);await draw(x);}}),
      mode('Sacrifice a nontoken',x=>offer(x,enemy(x),c=>!c.isToken))]};
    S[182]=beam('{3}{G}',spell(x=>C.make(x,illusion)));
    S[184]={abilities:[ability('Boost by +2/+2',{mana:(g,s)=>'{'+Math.max(0,6-worlds(g,s.ctrl))+'}'},x=>C.same(x)&&C.buff(x,x.src,2,2),[],{oncePerTurn:true})]};
    S[185]=spell(async x=>{const n=landCount(x);if(!n)return;const cards=x.you.library.slice(-n).reverse();
      await x.g.revealToHuman({cards,ctrl:x.you,kind:'reveal'});await x.g.withBattlefieldEntryBatch(async()=>{
        for(const c of cards.filter(permanent))await x.g.putPermanentOntoBattlefield(c,x.you,{tapped:true});
      });await C.randomBottom(x,cards.filter(c=>c.zone==='library'),x.you);});
    S[186]={triggers:[etb('Create a legendary Dog',x=>C.make(x,C.token('Porthos',['Dog'],1,1,['G'],[],{super:['Legendary']})))],
      abilities:[ability('Federation boost',{mana:'{G}',tap:true},x=>C.buff(x,x.targets[0],types(x),types(x)),[mine],{sorcery:true})]};
    S[187]={...extraLand,triggers:[tr('etb','Explore',x=>C.explore(x,x.data.card),(g,s,d)=>d.card.ctrl===s.ctrl&&d.card.is('Creature'))]};
    const landsPower=(g,c)=>worlds(g,c.ctrl);
    S[188]={oracleCharacteristicPT:true,cdaPower:landsPower,cdaToughness:landsPower,playTop:(g,s,c)=>c.is('Land')};
    S[190]=spell(x=>{const t=x.targets[1];if(!t)return;return x.g.damageBatch(C.flat([x.targets[0]]).map(src=>({src,target:t,n:Math.max(0,src.power)})),{deferSBA:true});},
      T.yourCreature({count:2,min:1}),foe);
    S[192]=modal(mode('Boost and trample',x=>C.buff(x,x.targets[0],3,3,['trample']),creature),
      mode('Force sacrifice',x=>offer(x,enemy(x),c=>!c.isToken&&(c.is('Artifact')||c.is('Enchantment')))));
    S[193]={triggers:[etb('Make a Planet',makePlanet)]};
    S[196]={statics:[lord((g,s,c)=>{if(c!==s&&counters(c))c.cur.kw.add('hexproof');})]};
    S[197]={triggers:[menu('Choose treatment',mode('Recover a permanent',recover,recycle(c=>permanent(c)&&!c.hasSub('Doctor'))),
      mode('Revive at end after death',x=>{const t=x.targets[0];if(!t)return;const turn=x.g.turnNo;
        x.g.delayed.push({on:'dies',once:true,src:x.src,ctrl:x.you,name:x.src.name,filter:(g,d)=>g.turnNo===turn&&d.card===t,
          run:y=>{const row=C.row(t);later(y,z=>C.current(row)&&t.zone==='graveyard'&&z.g.putPermanentOntoBattlefield(t,t.owner,{additionalCounters:{'+1/+1':1}}));}});
      },T.creature({...optional,filter:(g,c,p,s)=>c!==s})))]};
    S[198]=beam('{1}{G}',spell(x=>C.search(x,x.you,land,1,'battlefield',true)));
    S[199]=spell(async x=>{await mill(x,4,permanent);if(x.you.spellsCastThisGameV64===1)await gain(x,2);});
    // A permanent spell copy becomes a token without creating one. The
    // native replacement pipeline handles that distinction and ordering.
    S[201]={triggers:[etb('Create an Illusion',x=>C.make(x,illusion))],
      replace:[{event:'createToken',run:(g,defs)=>defs.map(()=>illusion)}]};
    S[202]={triggers:[etb('Return a permanent',recover,recycle(permanent)),gyLeave('Make an Illusion',x=>C.make(x,illusion))]};
    S[203]=spell(x=>{const c=x.targets[0];boost(x,1,c);x.g.untap(c);C.buff(x,c,1,1);C.effectOn(x,c,(g,t)=>{t.cur.subtypes=['Doctor'];});},mine);
    S[204]={triggers:[main('Grow and add green',x=>{if(C.same(x)){boost(x);x.you.pool.G+=counters(x.src);}})],
      handAbility:ability('Transfer two counters','{2}{G}',x=>boost(x,2,x.targets[0]),[creature])};
    S[213]={triggers:[landfall('Temporary +2/+2',x=>C.same(x)&&C.buff(x,x.src,2,2))],abilities:[ability('Make a Planet',{mana:'{6}'},makePlanet,[],{sorcery:true})]};
    S[214]={triggers:[etb('Gain life for land names',x=>gain(x,landCount(x)))]};
    S[215]={triggers:[attack('Make a Planet',makePlanet)]};
    S[216]={triggers:[tr('etb','Advance quest and grow an ally',x=>{if(C.same(x))C.add(x,x.src,'quest');
      if(x.data.card.zone==='battlefield')boost(x,x.src.counters.quest>=5?2:1,x.data.card);},(g,s,d)=>d.card.ctrl===s.ctrl&&d.card.is('Creature'))]};
    S[217]={triggers:[etb('Surveil 2',x=>E.surveil(x.g,x.you,2)),C.combat('Pay and exile to grow a creature',async x=>{
      const c=await take(x,x.you.graveyard);if(c&&await C.pay(x,'{1}')){await move(x,'exile',c);
        const t=await take(x,x.g.creatures(),true);if(t)boost(x,1,t);}
    })]};
    S[219]={triggers:[etb('Mill and retrieve a land',async x=>{await x.g.mill(x.you,3);const c=await take(x,x.you.graveyard.filter(c=>c.is('Land')),true);
      if(c)await move(x,'hand',c);else await C.make(x,M.TOKENS.treasure);})]};
    S[220]=modal(mode('Exile and gain life',exileLife,grave),mode('Destroy a small artifact or enchantment',destroy,
      T.permanent((g,c)=>c.mv<=3&&(c.is('Artifact')||c.is('Enchantment')))));
    S[223]={triggers:[etb('Find a basic or Planet',x=>C.search(x,x.you,land,1))],
      abilities:[ability('Draw two',{mana:(g,s)=>'{'+Math.max(0,7-worlds(g,s.ctrl))+'}{U}{U}',sacSelf:true},double)]};
    const future=mode('Draw two and store one',async x=>{
      await double(x);const c=await take(x,x.you.hand,true);if(!c)return;
      await move(x,'exile',c);if(C.same(x)&&c.zone==='exile')(x.src.meta.trkFuture||=[]).push(C.row(c));
    });
    S[226]={saga:[future,future,future,mode('Gain 10 for a shared type',x=>{
      const cards=(x.src.meta.trkFuture||[]).filter(r=>C.current(r)&&r.card.zone==='exile').map(r=>r.card);
      if(cards[0]?.def.types.some(t=>cards.every(c=>c.is(t))))return gain(x,10);
    })]};
    const cube=async x=>{
      const row=x.src.meta.trkCube;
      if(row&&C.current(row)&&row.card.zone==='exile'&&row.card.is('Creature')){
        await M.StarTrek.assimilate(x,row.card);return;
      }
      const c=x.targets[0];if(!c)return;await move(x,'exile',c);
      if(C.same(x)&&c.zone==='exile')x.src.meta.trkCube=C.row(c);
    };
    const cubeTarget=T.creature({...optional,filter:(g,c,p,s)=>!s?.meta?.trkCube||!C.current(s.meta.trkCube)});
    S[227]=station(12,{triggers:[etb('Capture or assimilate',cube,cubeTarget),C.attack('Capture or assimilate',cube,{targets:[cubeTarget]})],
      statics:[lord((g,s,c)=>{if(s.counters.charge>=12&&c.is('Artifact'))c.cur.kw.add('flying');})]},[]);
    S[228]={saga:[mode('Phase out artifacts and creatures',async x=>{
      x.g.phaseOutMany(x.g.bf().filter(c=>c.is('Artifact')||c.is('Creature')));
      await C.make(x,C.token('Human',['Human'],0,1,['W'],[],{trkPhaseLock:true,oracle:'Prevents permanents from phasing in.'}));
    }),mode('Draw two and lose life',refill),mode('Sacrifice a token for 5 life',async x=>{
      const c=await take(x,alliesOf(x).filter(c=>c.isToken&&x.g.canSacrifice(c)),true);
      if(c&&await x.g.sacrifice(x.you,c))await gain(x,5);
    })]};
    S[232]={triggers:[etb('Recover a creature',recover,recycle(c=>c.is('Creature')))],
      abilities:[ability('Recycle a card for 2 life',{mana:'{2}',additionalCostV20:{kind:'trk-recycle'}},
        x=>gain(x,2),[],{cond:(g,s)=>s.ctrl.graveyard.length>0})]};
    S[233]={triggers:[tr('cast','Draw and reward a Saga',async x=>{await draw(x);
      if(x.data.card.hasSub('Saga'))await hit(x,2,enemy(x));},(g,s,d)=>s.ctrl===d.player&&d.card.is('Enchantment'))],
      abilities:[ability('Add a counter already present',{mana:'{2}'},async x=>{
        const c=x.targets[0],keys=Object.keys(c.counters).filter(k=>c.counters[k]>0);
        if(keys.length)C.add(x,c,await C.option(x,keys.map(k=>({key:k,label:k})),'Choose a counter'));
      },[T.permanent((g,c,p)=>c.ctrl===p&&c.is('Enchantment'))],{sorcery:true})]};
    S[237]={triggers:[tr('dies','Grow after a death',growth,(g,s,d)=>d.card!==s&&d.snap.types.includes('Creature'))],
      abilities:[ability('Sacrifice another creature for trample',{sacCreature:true,sacOther:true},async x=>{
        if(C.same(x))C.buff(x,x.src,0,0,['trample']);
        if(x.sacd?.[0]?.subtypes?.includes('Klingon')){await draw(x);await lose(x,1);}
      })]};
    S[241]={saga:[mode('Return a green or white creature',x=>x.g.putPermanentOntoBattlefield(x.targets[0],x.you),
      recycle(c=>c.is('Creature')&&c.colors.some(k=>k==='W'||k==='G'))),
      mode('Draw on combat damage',x=>{const row=C.row(x.targets[0]);
        x.g.delayed.push({on:'damageToPlayer',src:x.src,ctrl:x.you,name:x.src.name,expires:'eot',once:false,
          filter:(g,d)=>d.combat&&d.src===row.card&&C.current(row),run:y=>C.draw(y,y.data.n)});
      },creature),
      mode('Gain life and a Treasure',async x=>{await gain(x,Math.max(0,...alliesOf(x).map(c=>c.power)));await C.make(x,M.TOKENS.treasure);})]};
    S[242]={triggers:[tr('etb','Strengthen the newcomer',x=>{const c=x.data.card;if(c.zone==='battlefield')C.buff(x,c,1,1);},
      (g,s,d)=>s!==d.card&&d.card.ctrl===s.ctrl&&d.card.is('Creature'))]};
    S[243]={triggers:[power8('Play the top card this turn',async x=>{for(const c of await C.exileTop(x,1))handPlay(x,c);})],
      abilities:[ability('Destroy an artifact or enchantment',{mana:'{2}',sacSelf:true},destroy,[relic])]};
    S[244]={uncounterable:true,...spell(async x=>{await gain(x,Math.max(0,x.you.life));
      await C.draw(x,x.you.hand.length);x.you.trkHand=x.you.turnsStarted;})};
    S[248]={kicker:{cost:'{4}{U}{B}'},oracleKickerBranchesV21:true,oracleKickerTargetsV21:()=>[opp],
      targets:(g,c,o)=>o?._kicked?[opp]:[foe],resolve:async x=>{
        const creatures=x.so.kicked?allies(x.g,x.targets[0]):[x.targets[0]];
        await x.g.withBattlefieldEntryBatch(async()=>{for(const c of creatures){
          const def=C.snapshotCopy(c);await C.copy(x,c,{definition:{...def,kws:[...new Set([...(def.kws||[]),'menace'])]}});
        }});
      }};
    const isOfficer=(g,s)=>!!s.meta.trkOfficer;
    S[249]={additionalLandPlays:(g,s)=>Number(isOfficer(g,s)),playLandsFromGraveyard:isOfficer,
      statics:[{apply:(g,s)=>{if(s.meta.trkScout){s.cur.subtypes=['Ferengi',s.meta.trkOfficer?'Officer':'Scout'];
        s.cur.power+=3-Number(s.def.power);s.cur.toughness+=4-Number(s.def.toughness);}}}],
      triggers:[tr('becameTapped','Surveil 2',x=>E.surveil(x.g,x.you,2),(g,s,d)=>s===d.card&&s.meta.trkScout)],
      abilities:[ability('Promote Rogue to Scout',{mana:'{1}'},x=>{
        if(C.same(x)&&x.src.hasSub('Rogue')){x.src.meta.trkScout=true;x.g.recalc();}
      },[],{cond:(g,s)=>s.hasSub('Rogue')}),ability('Promote Scout to Officer',{mana:'{3}'},x=>{
        if(C.same(x)&&x.src.hasSub('Scout')){x.src.meta.trkOfficer=true;x.g.recalc();}
      },[],{cond:(g,s)=>s.hasSub('Scout')})]};
    S[251]={triggers:[C.combat('Federation draw',async x=>{const n=Math.floor(types(x)/5);if(!n)return;
      await C.draw(x,n);if(n>=3)for(const c of alliesOf(x))boost(x,2,c);})]};
    S[252]={triggers:[dilemma('Draw after a dilemma',draw)]};
    S[254]={oracleCharacteristicPT:true,cdaPower:landsPower};
    S[255]={triggers:[C.upkeep('Surveil one',x=>E.surveil(x.g,x.you,1)),gyLeave('Draw after a card leaves your graveyard',draw)]};
    S[256]={triggers:[power8('Double power',x=>C.same(x)&&C.buff(x,x.src,x.src.power,0))],
      abilities:[ability('Tap two permanents to grow',{tapPermanents:{n:2,filter:(g,c,s,p)=>c.ctrl===p&&(c.is('Artifact')||c.is('Creature'))}},growth,[],{sorcery:true})]};
    S[258]={triggers:[etb('Exile and tax a card',x=>disguiseHand(x,'tax'),opp)]};
    S[260]={equip:'{2}',triggers:[tr('attackersDeclared','Evade blockers',x=>{
      const c=x.g.byIid(x.src.attachedTo);if(c)C.effectOn(x,c,(g,t)=>{t.cur.unblockable=true;});
    },(g,s,d)=>d.attackers.some(c=>c.iid===s.attachedTo)&&allies(g,d.player).some(c=>c.iid!==s.attachedTo&&
      c.attachments.some(id=>g.byIid(id)?.hasSub('Communicator'))))]};
    const stationNine=async x=>{const top=await C.exileTop(x,4);await x.g.withBattlefieldEntryBatch(async()=>{
      for(const c of top.filter(permanent))if(c.zone==='exile')await x.g.putPermanentOntoBattlefield(c,x.you);
    });};
    S[263]=station(9,{triggers:[etb('Deploy permanents from four cards',stationNine),C.upkeep('Deploy permanents from four cards',stationNine)],
      statics:[lord((g,s,c)=>{if(s.counters.charge>=9){c.cur.power+=3;c.cur.toughness+=3;}})]},[]);
    S[265]={trkReplay:'permanent'};
    S[273]=station(7,{triggers:[tr('countersPlaced','Play top card this turn',async x=>{
      if(x.src.meta.trkCharged===x.g.turnNo)return;
      x.src.meta.trkCharged=x.g.turnNo;
      for(const c of await C.exileTop(x,1))handPlay(x,c);
    },(g,s,d)=>d.card===s&&d.kind==='charge'&&d.n>0&&s.meta.trkCharged!==g.turnNo)]},['flying','vigilance']);
    const anomaly=(mana,label,run,targets=[])=>({
      mana:{cost:{tap:true},produce:[{C:1}]}, producesColors:['C'],
      abilities:[ability(label+' and make a Planet',{mana,tap:true,sacSelf:true},async x=>{await run(x);await makePlanet(x);},targets)],
    });
    S[276]=anomaly('{3}{B}','Drain 2',x=>drain(x,2));
    S[284]=anomaly('{5}{U}','Draw two',double);
    S[296]=anomaly('{4}{R}','Deal 2 damage',x=>hit(x,2),[T.creature({aiHint:{goal:'damage',amount:2}})]);
    S[300]=anomaly('{4}{W}','Make two Officers',x=>C.make(x,officer,2));
    S[302]=anomaly('{3}{G}','Mill four and recover a permanent',x=>mill(x,4,permanent));
    S[297]={mana:[
      {cost:{tap:true},produce:[{C:1}]},
      {cost:{tap:true,mana:'{5}'},produce:(g,s,p)=>federation(g,p)>0?['W','U','B','R','G'].map(k=>({[k]:federation(g,p)})):[]},
    ]};
    return S;
  }
})(MTG);
