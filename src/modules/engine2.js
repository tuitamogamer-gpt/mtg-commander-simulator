// ===== engine2.js =====
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
// Engine part 2: mana, casting, activation, priority, turn loop, combat
(function () {
  const U = MTG;
  const G = MTG.Game.prototype;
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  G.payLifeV92=async function(player,n,scope={}){if(n<0||!Number.isSafeInteger(n)||this.canPayLife&&!this.canPayLife(player,n))return null;return{paid:n,lifePaid:await this.loseLife(player,n,{...scope,paying:true}),exiled:0};};
  G.maxLifePaymentV92=function(player){return this.canPayLife&&!this.canPayLife(player,1)?0:Math.max(0,player.life);};
  function manaLifePaymentAllowedV92(game,player,steps,options={},resources){
    if(steps.some(step=>!step.phyrexianLife&&(step.src?.extraCost?.life||step.src?.virtual==='channel'&&step.chosen?.C)&&MTG.oracleLifeCostAllowedV67?.(game,player,{isMana:true,isAbility:true,isSpell:false})===false))return false;
    if(MTG.oracleManaLifePaymentAllowedV92)return MTG.oracleManaLifePaymentAllowedV92(game,player,steps,options,resources);
    const n=steps.reduce((total,step)=>total+(step.phyrexianLife||step.src?.virtual==='channel'&&Math.max(0,Number(step.chosen?.C)||0)||step.src?.extraCost?.life||0),0)+(options.reservedLife||0);
    return game.canPayLife?game.canPayLife(player,n):n===0||player.life>=n;
  }
  G.canSacrificeCost=function(card,player=card?.ctrl,scope={isAbility:true}){return this.canSacrifice(card)&&MTG.oracleSacrificeCostAllowedV91?.(this,player,card,scope)!==false;};
  const mainPhaseEnteredV65=new WeakSet();
  async function enteredMainPhaseV65(game,player){mainPhaseEnteredV65.add(game);try{await game.mainPhase(player);}finally{mainPhaseEnteredV65.delete(game);}}
  MTG.oracleManaActivationControllerV66=(game,player,source)=>{
    if(source.fromV20)return source.card.owner===player;
    if(!source.m?.activationControllerV66)return source.card.ctrl===player;
    const own=source.card.cur?.abilitiesDisabled?[]:[].concat(source.card.def.mana||[]),granted=source.card.cur?.extraMana||[];
    return own.concat(granted).includes(source.m)&&source.m.activationControllerV66(game,source.card,player)===true;
  };
  MTG.oracleManaAbilityAllowedV66=(game,player,source)=>!source?.card||source.m?.viaConvoke||
    (MTG.OracleV20?.handlers||[]).every(handler=>handler.canActivateManaAbility?.(game,player,source.card,source.m,source)!==false);
  G.oracleEntryStaticGrantsV66=function(card){
    if(card.cur?.extraStaticAbilitiesV66)return card.cur.extraStaticAbilitiesV66.slice();
    const snapshot=this._battlefieldEntryReplacementSnapshot,previous=card.cur;
    if(!Array.isArray(snapshot)||snapshot.includes(card))return [];
    this._battlefieldEntryReplacementSnapshot=snapshot.concat(card);
    try{this.recalc();return (card.cur?.extraStaticAbilitiesV66||[]).map(row=>({...row}));}
    finally{this._battlefieldEntryReplacementSnapshot=snapshot;this.recalc();card.cur=previous;}
  };

  // Equip cijena za konkretan cilj: karte tipa "Equip Elf {2} / Equip {5}"
  // imaju jeftiniju alternativu koja vrijedi samo za ciljeve koji prolaze filter.
  function equipCostFor(eq, target) {
    // Granted equip abilities (Puresteel Paladin's equip {0}) are additional
    // legal equip costs and must remain available even when the printed card
    // also has a target-specific alternative such as Equip legendary {3}.
    if (eq.cur.equipCost !== undefined) return eq.cur.equipCost;
    const alt = eq.def.equipAlt;
    if (alt && target && alt.filter(target)) return alt.cost;
    return eq.def.equip;
  }

  function equipTargetSpec() {
    return {
      what: 'creature', prompt: 'Stvorenje koje kontrolišeš',
      filter: (g, target, controller) => target.zone === 'battlefield' && target.ctrl === controller && target.is('Creature'),
    };
  }

  function equipAlternativeCosts(game,player,equipment,ability) {
    return (MTG.OracleV20?.handlers||[]).flatMap(handler=>handler.equipAlternativeCosts?.(game,player,equipment,ability)||[])
      .filter(row=>typeof row.key==='string'&&typeof row.label==='string'&&row.mana==='{0}'&&
        row.source?.zone==='battlefield'&&!row.source.phasedOut&&!row.source.cur?.abilitiesDisabled)
      .map(row=>({...row,sourceVersion:row.source.zoneVersion}));
  }
  function currentEquipAlternative(game,player,equipment,ability,row) {
    return equipAlternativeCosts(game,player,equipment,ability).some(current=>current.key===row.key&&
      current.mana===row.mana&&current.source===row.source&&current.sourceVersion===row.sourceVersion);
  }
  function lifeCostAllowed(game,player,n,context){
    return !(n>0)||MTG.oracleLifeCostAllowedV67?.(game,player,context)!==false;
  }
  function phyrexianLifeAllowed(game,player,steps,payment){
    return lifeCostAllowed(game,player,steps.reduce((n,step)=>n+(step.phyrexianLife||0),0),{
      isMana:!!payment?.isMana||!!payment?.manaAbility||!!payment?.ability?.manaAbilityOnly,isAbility:!!payment?.isAbility,isSpell:!!payment?.card&&!payment.isAbility&&!payment.isSpecialAction&&!payment.foretellAction&&!payment.turnFaceUp,
    });
  }
  const manaProductionKeyV66=production=>JSON.stringify(Object.entries(production||{}).sort(([a],[b])=>a.localeCompare(b)));
  const spellManaFloorV67=game=>game.bf().some(c=>c.def.oracleTrinisphereV67&&!c.tapped&&!c.cur?.abilitiesDisabled)?3:0;
  const plotCastAllowed=(game,player,card,options)=>!options.plotPlay||card.zone==='exile'&&card.owner===player&&player.exile.includes(card)&&
    card.meta?.plotted===true&&card.meta.plottedTurn<game.turnNo&&(options.from||card.zone)==='exile'&&options.free===true&&options.speed==='sorcery'&&
    game.turnPlayer===player&&!game.stack.length&&['main1','main2'].includes(game.phase);
  MTG.oracleAdditionalCastBaseV65=(game,player,card,options)=>{
    if(!options.oracleAdditionalCastChoiceV65)return options;
    const base=options.oracleAdditionalCastBaseV65;
    if(!base||base.oracleAdditionalCastChoiceV65||base.oracleAdditionalCastBaseV65||base.from!==(options.from||card.zone))return null;
    const equal=(a,b)=>a===b||Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i]))||
      a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
    const clean={...options};delete clean.oracleAdditionalCastChoiceV65;delete clean.oracleAdditionalCastBaseV65;
    for(const handler of MTG.OracleV20?.handlers||[])for(const choice of handler.additionalCastOptions?.(game,player,card,base.from,base)||[]){
      const expected={...base,...choice};
      if(Number.isInteger(clean.xVal)&&clean.xVal>=0&&expected.xVal===undefined)expected.xVal=clean.xVal;
      if(equal(clean,expected)&&!(MTG.OracleV20?.handlers||[]).some(h=>h.validateCastChoices?.(game,player,card,options)===false))return {...base,...(clean.xVal!==undefined?{xVal:clean.xVal}:{})};
    }
    return null;
  };
  MTG.independentExileCastAllowed=(game,player,card,options={})=>{
    if(card.zone!=='exile'||(options.from||card.zone)!=='exile')return false;
    const base=MTG.oracleAdditionalCastBaseV65(game,player,card,options);
    return !!(base?.starterPermission&&!base.consumeExilePermission&&MTG.StarterCasting?.allowed(game,player,card,base));
  };
  function paidExileConditionAllowed(game,player,card,castOpts){
    if((castOpts.from||card.zone)!=='exile'||castOpts.free||castOpts.madness||castOpts.foretell||castOpts.oracleImmediateCast!==undefined||!card.meta?.playableCondition)return true;
    if(MTG.independentExileCastAllowed(game,player,card,castOpts))return true;
    const view=card.oracleFaces&&castOpts.oracleFace!==undefined?MTG.OracleV8Faces.view(card,castOpts.oracleFace):card;
    return !!card.meta.playableCondition(game,player,view);
  }
  function selfGravePermissionAllowed(game,player,card,castOpts){
    if((castOpts.from||card.zone)!=='graveyard')return true;
    if(castOpts.free||castOpts.oracleImmediateCast!==undefined||castOpts.starterPermission)return true;
    if(castOpts.oracleAlternativeCost)return !!oracleAlternativeZonePermission(game,player,card,castOpts);
    const current=game.castableList(player).filter(row=>row.card===card&&row.from==='graveyard');
    const same=(a,b)=>a===b||Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((item,index)=>same(item,b[index]));
    const incidental=['from','xVal','name','label','cond'];
    return current.some(row=>game.canCastTiming(player,card,castOpts)&&Object.entries(row.alt||{}).every(([key,value])=>incidental.includes(key)||['cost','speed'].includes(key)&&castOpts[key]===undefined||same(castOpts[key],value))&&
      Object.entries(castOpts).every(([key,value])=>incidental.includes(key)||same(row.alt?.[key],value)));
  }
  function boastUse(game,player,card,ability,index){
    if(!ability.boast)return null;
    const abilities=(card.cur?.abilitiesDisabled?[]:card.def.abilities||[]).concat(card.cur?.extraAbilities||[]),actual=abilities.indexOf(ability);
    if(actual<0)return {allowed:false};
    const key='_oracleBoastV69_'+(ability.c1719UseKey??actual),record=card.meta[key];
    const count=record?.turn===game.turnNo&&record.version===card.zoneVersion?record.n:
      card.meta['_ab_'+(ability.c1719UseKey||actual)]===game.turnNo?1:0;
    const limit=MTG.oracleBoastLimitV69?.(game,player,card,ability)===2?2:1;
    return {key,count,allowed:count<limit};
  }
  async function chooseEquipMana(game,player,equipment,ability,printed,targets,{counterFallback=false}={}) {
    const alternatives=equipAlternativeCosts(game,player,equipment,ability);
    if(!alternatives.length)return {mana:printed};
    const options=[{key:'printed',label:'Pay printed equip cost',mana:printed},...alternatives.map((row,index)=>({...row,key:'alternative-'+index,alternative:row}))]
      .filter(row=>game.canPayMana(player,game.abilityManaCost(player,equipment,row.mana,{ability,targets,kind:'equip'}),
        {card:equipment,isAbility:true,ability},{artifactAbilityAlreadyUsed:equipment.is('Artifact')}));
    if(!options.length)return counterFallback?{mana:printed}:null;
    const chosen=await player.controller.decide(game,{type:'chooseOption',prompt:equipment.name+': choose equip cost',
      options:options.map(row=>({key:row.key,label:row.label})),aiHint:{kind:'oracleEquipChoiceV20',card:equipment}});
    const row=options.find(option=>option.key===chosen);
    if(!row||row.alternative&&!currentEquipAlternative(game,player,equipment,ability,row.alternative))return null;
    return row;
  }

  function equipCandidates(game, equipment, player) {
    const spec = equipTargetSpec();
    return game.legalTargets(spec, equipment, player).filter(target =>
      target.iid !== equipment.attachedTo &&
      // Probe with the same spending context as the actual equip payment, so
      // restricted mana is judged identically when targets are offered.
      ([equipCostFor(equipment,target),...equipAlternativeCosts(game,player,equipment,{equip:true}).map(row=>row.mana)].some(raw=>game.canPayMana(player, game.abilityManaCost(player, equipment, raw, {
        kind: 'equip', targets: [target], ability: { equip: true },
      }), { card: equipment, isAbility: true },
        { artifactAbilityAlreadyUsed: equipment.is('Artifact') })) ||
        equipment.def.equipRemoveCounter && Object.values(equipment.counters).some(n => n > 0)));
  }

  function abilityCostContexts(game, player, source, ability) {
    if (!ability.targets || !ability.targets.length) return [{ ability, targets: [] }];
    const candidates = ability.targets.flatMap(spec => game.legalTargets(spec, source, player));
    const contexts = candidates.map(target => ({ ability, targets: [target] }));
    if (ability.targets.every(spec => spec.upTo || spec.min === 0)) contexts.push({ ability, targets: [] });
    return contexts.length ? contexts : [{ ability, targets: [] }];
  }

  function manaCostKey(cost) {
    return `${Math.max(0, Number(cost && cost.generic) || 0)}|${Math.max(0, Number(cost && cost.x) || 0)}|` +
      (cost && cost.pips || []).map(pip => pip.join('/')).join(',');
  }
  function handAbilityMana(game,card,ability){const cost=typeof ability.cost==='function'?ability.cost(game,card):ability.cost;return cost&&Object.hasOwn(cost,'mana')?cost.mana:cost;}

  function canMatchPermanentCostGroups(game, player, source, groups, used = new Set(), index = 0) {
    if (index >= groups.length) return true;
    const group = groups[index];
    return game.bf().some(card => card.ctrl === player && !used.has(card) && game.canSacrificeCost(card) &&
      (!group.filter || group.filter(game, card, source, player)) &&
      canMatchPermanentCostGroups(game, player, source, groups, new Set([...used, card]), index + 1));
  }

  function controlsCommander(game, player) {
    return game.bf().some(card => card.ctrl === player && card.commander);
  }

  function locksOpponentsOnControllersTurn(game, source, player) {
    const lock = source.def.oppCantCastYourTurn;
    if (!lock || source.ctrl === player || game.turnPlayer !== source.ctrl) return false;
    return typeof lock === 'function' ? !!lock(game, source, player) : true;
  }

  function modePickFor(game, player, card, castOpts) {
    const definition = game.castDefinition(card, castOpts);
    const configured = definition.modes && definition.modes.pick;
    const pick = typeof configured === 'function'
      ? configured(game, player, card, castOpts || {})
      : (configured || 1);
    return card.def.castCondBoth && controlsCommander(game, player) ? 2 : pick;
  }

  function modeTargetsFor(game, entry, card, castOpts) {
    if (!entry || !entry.targets) return [];
    return typeof entry.targets === 'function'
      ? entry.targets(game, card, castOpts || {}) || []
      : entry.targets;
  }

  function manaOptionLabel(option) {
    if (option.ANY) return `${option.n || 1} mana of any color`;
    return Object.entries(option)
      .filter(([key]) => key !== 'n')
      .map(([color, amount]) => `${amount}×${color}`)
      .join(' + ');
  }

  function manaOptionAmount(option) {
    if (!option || typeof option !== 'object') return 0;
    if (option.ANY) return Math.max(0, Number(option.n) || 0);
    return Object.entries(option).filter(([color]) => COLORS.includes(color) || color === 'C')
      .reduce((sum, [, amount]) => sum + Math.max(0, Number(amount) || 0), 0);
  }

  function manualManaLabel(source) {
    const cost = source.extraCost || {};
    const costParts = [];
    if (cost.mana) costParts.push(typeof cost.mana === 'string' ? cost.mana : 'pay mana');
    if (cost.tap) costParts.push('tap');
    if (cost.exertSelf) costParts.push('exert');
    if (cost.sacSelf) costParts.push('sacrifice this card');
    if (cost.exileSelf) costParts.push('exile this card');
    if (cost.sac) costParts.push(`sacrifice ${cost.sacN || 1} permanent${(cost.sacN || 1) === 1 ? '' : 's'}`);
    if (cost.life) costParts.push(`pay ${cost.life} life`);
    if (cost.energy) costParts.push(`pay ${cost.energy} energy`);
    if (cost.mill) costParts.push(`mill ${cost.mill}`);
    if (cost.removeManaCounters) costParts.push(`remove chosen ${cost.removeManaCounters.kind} counters`);
    const produces = source.produce.map(manaOptionLabel).join(' or ');
    const grantedBy = source.grantedBy ? ` — granted by ${source.grantedBy.name}` : '';
    const oracle = (source.grantedBy || source.card).def.oracle || '';
    const restrictionLabel = source.m.restrictLabel || (source.m.restrict
      ? oracle.match(/(?:Spend this mana only|This mana (?:can't|can’t) be spent)[^.\n]*/i)?.[0] : '');
    const restriction = restrictionLabel ? ` · ${restrictionLabel}` : '';
    return `Mana: ${costParts.length ? costParts.join(' + ') + ' → ' : ''}${produces}${restriction}${grantedBy}`;
  }

  function manualManaKey(source, restrictionIds) {
    const cost = source.extraCost || {};
    if (source.m.restrict && !restrictionIds.has(source.m.restrict)) {
      restrictionIds.set(source.m.restrict, restrictionIds.size + 1);
    }
    return JSON.stringify({
      card: source.card.iid,
      restriction: restrictionIds.get(source.m.restrict) || 0,
      restrictAbilities: !!source.m.restrictAbilities,
      coloredOnly: !!source.m.coloredOnly,
      grantedBy: source.grantedBy?.iid || null,
      tap: !!cost.tap,
      exertSelf: !!cost.exertSelf,
      sacSelf: !!cost.sacSelf,
      exileSelf: !!cost.exileSelf,
      sacType: cost.sacType || null,
      sac: !!cost.sac,
      sacN: cost.sacN || 0,
      life: cost.life || 0,
      energy: cost.energy || 0,
      mill: cost.mill || 0,
      removeManaCounters: cost.removeManaCounters ? [cost.removeManaCounters.kind,cost.removeManaCounters.baseV18||0] : null,
      mana: typeof cost.mana === 'string' ? cost.mana : !!cost.mana,
      produce: source.produce,
    });
  }

  // A mana plan may contain several individually legal sources whose activation
  // costs compete for the same game object (two Millikins and one library card,
  // two Geese and one Food, or two abilities removing the same counter). Keep
  // those resources distinct while solving so canPayMana and payMana agree.
  function orderManaActivationSteps(game, player, steps, assignments) {
    const indexOf = new Map(steps.map((step, index) => [step, index]));
    const edges = new Map(steps.map(step => [step, new Set()]));
    const indegree = new Map(steps.map(step => [step, 0]));
    const addEdge = (before, after) => {
      if (!before || !after || before === after || edges.get(before).has(after)) return;
      edges.get(before).add(after);
      indegree.set(after, indegree.get(after) + 1);
    };
    const plain = steps.filter(step => step.src && !step.consume);
    const converters = steps.filter(step => step.src && step.consume);
    // Only producers that precede a converter in the solved plan must run
    // before it. Moving a later Sol Ring ahead of a zero-cost Signet can spend
    // Tezzeret's first-artifact-ability discount on the wrong activation.
    for (const converter of converters) {
      for (const producer of plain) {
        if (indexOf.get(producer) < indexOf.get(converter)) addEdge(producer, converter);
      }
    }
    // The solver's converter order records which converter output funds the
    // next one; preserve it during execution.
    for (let index = 1; index < converters.length; index++) addEdge(converters[index - 1], converters[index]);
    if (game.artifactAbilityDiscountAmount(player) > 0) {
      const artifactSteps = steps.filter(step => step.src && step.src.card &&
        step.src.card.is && step.src.card.is('Artifact') && !(step.src.m && step.src.m.viaConvoke));
      for (let index = 1; index < artifactSteps.length; index++) {
        addEdge(artifactSteps[index - 1], artifactSteps[index]);
      }
    }

    const sourceSteps = new Map();
    for (const step of steps) {
      const card = step.src && step.src.card;
      if (!card) continue;
      const list = sourceSteps.get(card) || [];
      list.push(step);
      sourceSteps.set(card, list);
    }
    for (const [sacrificingStep, targets] of assignments) {
      for (const target of targets) {
        for (const producingStep of sourceSteps.get(target) || []) addEdge(producingStep, sacrificingStep);
      }
    }

    const ready = steps.filter(step => indegree.get(step) === 0)
      .sort((left, right) => indexOf.get(left) - indexOf.get(right));
    const ordered = [];
    while (ready.length) {
      const step = ready.shift();
      ordered.push(step);
      for (const next of edges.get(step)) {
        indegree.set(next, indegree.get(next) - 1);
        if (indegree.get(next) === 0) {
          ready.push(next);
          ready.sort((left, right) => indexOf.get(left) - indexOf.get(right));
        }
      }
    }
    return ordered.length === steps.length ? ordered : null;
  }

  function manaActivationResourcePlan(game, player, steps, fixedAssignments, protectedSacrifices = [], excludedTaps = [], reservedCounters = [], reservedMill = 0, lifeOptions = {}, sacrificeCheck = card => game.canSacrificeCost(card)) {
    const protectedCards = new Set(protectedSacrifices);
    const reserved = new Set(protectedSacrifices);
    const tapped = new Set();
    const tapGroups = [];
    const oncePerTurn = new Set();
    const removedCounters = new Map();
    for(const row of reservedCounters){
      if(!row.card||!Number.isInteger(row.n)||row.n<1||row.zoneVersion!==undefined&&row.card.zoneVersion!==row.zoneVersion)return null;
      let kinds=removedCounters.get(row.card);if(!kinds){kinds=new Map();removedCounters.set(row.card,kinds);}
      const n=(kinds.get(row.kind)||0)+row.n;if(n>(row.card.counters[row.kind]||0))return null;kinds.set(row.kind,n);
    }
    const sacrificeGroups = [];
    let milled = Math.max(0,Number(reservedMill)||0),pomExilesNeeded=0;
    if(milled>player.library.length)return null;

    for (const step of steps) {
      const source = step.src;
      if (!source || source.virtual) continue;
      const card = source.card;
      const cost = source.extraCost || {};
      if (cost.tap) {
        if (tapped.has(card)) return null;
        tapped.add(card);
      }
      if (cost.sacSelf || cost.exileSelf) {
        if (reserved.has(card) || cost.sacSelf && !sacrificeCheck(card) ||
            cost.exileSelf && (card.zone !== 'battlefield' || card.ctrl !== player)) return null;
        reserved.add(card);
      }
      if(cost.pomExileGY){pomExilesNeeded+=cost.pomExileGY;if(pomExilesNeeded>player.graveyard.filter(c=>!reserved.has(c)).length)return null;}
      if (cost.mill) {
        milled += Math.max(0, Number(cost.mill) || 0);
        if (milled > player.library.length) return null;
      }
      if (cost.rmCounter) {
        const kind = cost.rmCounter.kind || cost.rmCounter;
        const amount = Math.max(1, Number(cost.rmCounter.n) || 1);
        let byKind = removedCounters.get(card);
        if (!byKind) {
          byKind = new Map();
          removedCounters.set(card, byKind);
        }
        const total = (byKind.get(kind) || 0) + amount;
        if (total > (card.counters[kind] || 0)) return null;
        byKind.set(kind, total);
      }
      if (cost.removeManaCounters) {
        const kind = cost.removeManaCounters.kind;
        const amount = manaOptionAmount(step.chosen)-(cost.removeManaCounters.baseV18||0);
        if(!Number.isInteger(amount)||amount<0)return null;
        let byKind = removedCounters.get(card);
        if (!byKind) {
          byKind = new Map();
          removedCounters.set(card, byKind);
        }
        const total = (byKind.get(kind) || 0) + amount;
        if (total > (card.counters[kind] || 0)) return null;
        byKind.set(kind, total);
      }
      if (source.m && source.m.oncePerTurn) {
        const key = `${card.iid}:${source.m.key || 0}`;
        if (oncePerTurn.has(key)) return null;
        oncePerTurn.add(key);
      }
      if (cost.sacType) {
        sacrificeGroups.push({
          step,
          filter: candidate => candidate !== card && candidate.hasSub(cost.sacType),
        });
      }
      if (cost.sac) {
        const amount = Math.max(1, Number(cost.sacN) || 1);
        for (let index = 0; index < amount; index++) {
          sacrificeGroups.push({
            step,
            filter: candidate => (!cost.sacOther || candidate !== card) && cost.sac(game, candidate, card, player),
          });
        }
      }
      // Tapping permanents is an additional cost like sacrificing one:
      // every step needs its own untapped permanents, and no permanent can pay
      // for two steps or be tapped by one step while another taps it itself.
      if (cost.tapPermanents) {
        const amount = Math.max(1, Number(cost.tapPermanents.n) || 1);
        for (let index = 0; index < amount; index++) {
          tapGroups.push({
            step, tap: true,
            filter: candidate => (!cost.tap || candidate !== card) && cost.tapPermanents.filter(game, candidate, card, player),
          });
        }
      }
    }

    if (fixedAssignments) {
      for (const step of steps) {
        const cost = step.src && step.src.extraCost || {};
        const expected = (cost.sac ? Math.max(1, Number(cost.sacN) || 1) : 0) + (cost.sacType ? 1 : 0);
        const selected = fixedAssignments.get(step) || [];
        if (selected.length !== expected || new Set(selected).size !== selected.length) return null;
      }
    }

    const excluded = new Set(excludedTaps);
    const groups = sacrificeGroups.map(group => ({
      ...group,
      candidates: game.bf().filter(candidate => candidate.ctrl === player && !reserved.has(candidate) &&
        sacrificeCheck(candidate) && group.filter(candidate) &&
        (!fixedAssignments || (fixedAssignments.get(group.step) || []).includes(candidate))),
    })).concat(tapGroups.map(group => ({
      ...group,
      // A source this plan already taps for its own cost cannot also be tapped
      // as somebody else's cost, and neither can a permanent the caller has
      // reserved for a cost outside this payment.
      candidates: game.bf().filter(candidate => candidate.ctrl === player && !candidate.tapped &&
        !tapped.has(candidate) && !excluded.has(candidate) && group.filter(candidate)),
    }))).sort((left, right) => left.candidates.length - right.candidates.length);
    if (groups.some(group => !group.candidates.length)) return null;
    if (lifeOptions.botTapRank) for (const group of groups) if (group.tap) {
      group.candidates.sort((a, b) => (lifeOptions.botTapRank.get(a) ?? Infinity) -
        (lifeOptions.botTapRank.get(b) ?? Infinity));
    }

    const assignments = new Map();
    const tapAssignments = new Map();
    const assigned = new Set();
    let orderedSteps = null;
    const match = index => {
      if (index >= groups.length) {
        orderedSteps = orderManaActivationSteps(game, player, steps, assignments);
        return !!orderedSteps&&manaLifePaymentAllowedV92(game,player,orderedSteps,{...lifeOptions,reservedMill},{assignments});
      }
      const group = groups[index];
      const target = group.tap ? tapAssignments : assignments;
      for (const candidate of group.candidates) {
        const alreadyReserved = reserved.has(candidate);
        // A later return/sacrifice cost may reserve this permanent without
        // requiring it to stay untapped. It can pay one mana-ability tap cost,
        // while excludeCards still protects separate costs that need a tap.
        if (alreadyReserved && !(group.tap && protectedCards.has(candidate) && !assigned.has(candidate))) continue;
        reserved.add(candidate);
        assigned.add(candidate);
        const list = target.get(group.step) || [];
        list.push(candidate);
        target.set(group.step, list);
        if (match(index + 1)) return true;
        list.pop();
        if (!list.length) target.delete(group.step);
        assigned.delete(candidate);
        if (!alreadyReserved) reserved.delete(candidate);
      }
      return false;
    };
    if(!match(0))return null;
    const v20ManaAssignments=MTG.OracleV20Costs?.plan(game,player,steps,[...reserved]);
    if(MTG.OracleV20Costs&&!v20ManaAssignments)return null;
    return { assignments, tapAssignments, orderedSteps, v20ManaAssignments };
  }

  async function chooseManaActivationResources(game, player, steps, suggestedPlan, protectedSacrifices = [], excludedTaps = [], reservedCounters = [], reservedMill = 0, lifeOptions = {}) {
    const assignments = new Map(),pomExileAssignments=new Map();
    const reserved = new Set(steps.filter(step => step.src && step.src.extraCost &&
      (step.src.extraCost.sacSelf || step.src.extraCost.exileSelf))
      .map(step => step.src.card).concat(protectedSacrifices));
    const choose = async (step, amount, filter, label) => {
      if (!amount) return true;
      const source = step.src.card;
      const pool = game.bf().filter(candidate => candidate.ctrl === player &&
        !reserved.has(candidate) && game.canSacrificeCost(candidate) && filter(candidate));
      if (pool.length < amount) return false;
      const suggested = (suggestedPlan.assignments.get(step) || []).filter(card => pool.includes(card)).slice(0, amount);
      let selected = suggested.length === amount ? suggested : pool.slice(0, amount);
      if (player.controller) {
        const answer = await player.controller.decide(game, {
          type: 'chooseCards', from: pool, min: amount, max: amount,
          prompt: `${source.name}: sacrifice ${amount} ${label} for mana`,
          aiHint: { kind: 'sacCost', src: source },
        });
        selected = Array.isArray(answer) ? answer : [];
      }
      if (selected.length !== amount || new Set(selected).size !== selected.length ||
        selected.some(card => !pool.includes(card))) return false;
      const current = assignments.get(step) || [];
      current.push(...selected);
      assignments.set(step, current);
      for (const card of selected) reserved.add(card);
      return true;
    };

    for (const step of steps) {
      if (!step.src || step.src.virtual) continue;
      const cost = step.src.extraCost || {};
      if(cost.pomExileGY){const n=cost.pomExileGY,pool=player.graveyard.filter(c=>!reserved.has(c));if(pool.length<n)return null;const versions=new Map(pool.map(c=>[c,c.zoneVersion]));const cs=await MTG.POM.choose(game,player,pool,n,n,'Sunken Palace: exile seven cards','delve');if(cs.length!==n||cs.some(c=>c.zone!=='graveyard'||c.zoneVersion!==versions.get(c)))return null;for(const c of cs)reserved.add(c);pomExileAssignments.set(step,cs.map(MTG.POM.row));}
      if (cost.sac && !await choose(step, Math.max(1, Number(cost.sacN) || 1),
        candidate => (!cost.sacOther || candidate !== step.src.card) &&
          cost.sac(game, candidate, step.src.card, player), 'permanent')) return null;
      if (cost.sacType && !await choose(step, 1,
        candidate => candidate !== step.src.card && candidate.hasSub(cost.sacType), cost.sacType)) return null;
    }
    if (player.isAI && MTG.botManaTapOrder && steps.some(step => step.src?.extraCost?.tapPermanents)) {
      const fixed = steps.filter(step => step.src?.extraCost?.tap).map(step => step.src.card).concat(excludedTaps);
      const pool = game.bf().filter(card => card.ctrl === player && !card.tapped && !fixed.includes(card));
      const ordered = MTG.botManaTapOrder(game, player, pool, fixed);
      lifeOptions = { ...lifeOptions, botTapRank: new Map(ordered.map((card, index) => [card, index])) };
    }
    const result=manaActivationResourcePlan(game, player, steps, assignments, protectedSacrifices, excludedTaps, reservedCounters, reservedMill, lifeOptions);
    if(result){
      result.pomExileAssignments=pomExileAssignments;
      if(MTG.OracleV20Costs){result.v20ManaAssignments=await MTG.OracleV20Costs.choose(game,player,steps,[...reserved]);if(!result.v20ManaAssignments)return null;}
      result.manaReplacementPlansV66=new Map();
      result.manaBonusSourcesV66=new Map();
      const departed=new Set();
      for(const step of result.orderedSteps){
        if(!step.src||step.src.virtual)continue;
        const source=step.src,cost=source.extraCost||{},sacrifices=result.assignments.get(step)||[];
        for(const card of sacrifices)departed.add(card);
        if(cost.sacSelf||cost.exileSelf)departed.add(source.card);
        if(source.c1719ManaBonuses?.length){
          const kept=source.c1719ManaBonuses.filter(provider=>!departed.has(provider));
          result.manaBonusSourcesV66.set(step,kept);
          if(kept.length!==source.c1719ManaBonuses.length)result.changedManaProductionV66=true;
        }
        const retained=source.oracleManaPreparedPlanV66;
        const plan=retained&&manaProductionKeyV66(retained.production)===manaProductionKeyV66(step.chosen)?retained:
          await MTG.oraclePrepareManaReplacementV66?.(game,player,source,step.chosen,{
          sacrificeTargets:sacrifices,tapTargets:result.tapAssignments?.get(step)||[],excludedReplacementCards:[...departed],
        });
        if(plan===false)return null;
        if(plan!==undefined)result.manaReplacementPlansV66.set(step,plan);
        if(plan?.production&&manaProductionKeyV66(plan.production)!==manaProductionKeyV66(step.chosen))result.changedManaProductionV66=true;
      }
    }
    return result;
  }

  function manaRestrictionAllows(game, entry, forSpell) {
    if(MTG.oracleManaOriginAllowedV88?.(game,entry,forSpell)===false)return false;
    if (!entry.restrict) return true;
    // A restriction such as Somberwald Sage's applies to casting spells only:
    // its mana cannot pay abilities or special actions merely because their
    // source is a creature. Broader restrictions explicitly opt in and their
    // predicate checks the permitted action (for example foretelling a card).
    if (forSpell && (forSpell.isAbility || forSpell.isSpecialAction || forSpell.foretellAction || forSpell.turnFaceUp)
      && !entry.restrictAbilities) return false;
    return !!entry.restrict(game, forSpell, entry.source);
  }

  function restrictedPoolSnapshot(game, player, forSpell) {
    const pool = Object.assign({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, player.pool || {});
    const coloredOnlyPool = Object.assign(
      { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, player.coloredOnlyPool || {});
    const meta = [];
    for (const entry of player.poolMeta || []) {
      const n = Math.max(0, Number(entry.n) || 0);
      if (!n) continue;
      if (manaRestrictionAllows(game, entry, forSpell)) {
        meta.push(Object.assign({}, entry, { n }));
      } else {
        pool[entry.color] = Math.max(0, (pool[entry.color] || 0) - n);
        if (entry.coloredOnly) {
          coloredOnlyPool[entry.color] = Math.max(0, (coloredOnlyPool[entry.color] || 0) - n);
        }
      }
    }
    return { pool, coloredOnlyPool, meta };
  }

  function recordManaSpent(game, player, payment, unit) {
    MTG.oracleRecordManaSpentV86?.(game, payment, unit);
    if (unit.caveManaV83 && payment?.card && !payment.isAbility) payment.caveManaV83 = (payment.caveManaV83 || 0) + 1;
    MTG.C21Rules?.spent(game, player, payment, unit);
    MTG.CDK?.spent(game, player, payment, unit);
    MTG.POM?.spent(game, player, payment, unit);
    MTG.OracleV20Costs?.spent(game,player,payment,unit);
    if (unit.opalPalace && payment?.card?.commander && !payment.isAbility) {
      payment.opalPalaceMana = (payment.opalPalaceMana || 0) + 1;
    }
  }

  function spendPoolUnit(game, player, color, forSpell, generic) {
    const entries = (player.poolMeta || []).filter(entry =>
      entry.color === color && (Number(entry.n) || 0) > 0);
    // Ograničenu manu troši prije neograničene kad je legalna za ovu cijenu;
    // tako Troyanova G/U ne ostaje u poolu dok se nepotrebno troši obična mana.
    const tracked = entries.filter(entry => manaRestrictionAllows(game, entry, forSpell) &&
      (!generic || !entry.coloredOnly))
      .sort((a, b) => generic ? 0 : Number(!!b.coloredOnly) - Number(!!a.coloredOnly))[0];
    const trackedTotal = entries.reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
    const trackedColoredOnly = entries.filter(entry => entry.coloredOnly)
      .reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
    const untracked = Math.max(0, (player.pool[color] || 0) - trackedTotal);
    const untrackedColoredOnly = Math.min(untracked, Math.max(0,
      (player.coloredOnlyPool && player.coloredOnlyPool[color] || 0) - trackedColoredOnly));
    // Final pip allocation reserves colored-only mana before generic-capable
    // mana, including when the colored-only unit has no restriction metadata
    // (Jegantha) and another unit does (Flamebraider). Keep execution aligned
    // with that allocation instead of spending the tracked generic unit first.
    if (!generic && untrackedColoredOnly > 0 && !tracked?.coloredOnly) {
      player.pool[color]--;
      player.coloredOnlyPool[color]--;
      return true;
    }
    if (tracked) {
      recordManaSpent(game, player, forSpell, tracked);
      tracked.n--;
      player.pool[color]--;
      if (tracked.coloredOnly && player.coloredOnlyPool) player.coloredOnlyPool[color]--;
      player.poolMeta = player.poolMeta.filter(entry => (Number(entry.n) || 0) > 0);
      return true;
    }
    if (untracked - (generic ? untrackedColoredOnly : 0) <= 0) return false;
    player.pool[color]--;
    if (!generic && untrackedColoredOnly > 0 && player.coloredOnlyPool) player.coloredOnlyPool[color]--;
    return true;
  }

  function spendTracedPoolUnit(game, player, unit, forSpell) {
    const color = unit.color;
    const generic = !!unit.generic;
    const entries = (player.poolMeta || []).filter(entry =>
      entry.color === color && (Number(entry.n) || 0) > 0);
    if (unit.tracked) {
      const tracked = entries.find(entry => entry.source === unit.source &&
        (entry.restrict || null) === (unit.restrict || null) && !!entry.coloredOnly === !!unit.coloredOnly &&
        !!entry.restrictAbilities === !!unit.restrictAbilities &&
        !!entry.c13Snow === !!unit.c13Snow &&
        !!entry.oracleConvokeV80 === !!unit.oracleConvokeV80 &&
        !!entry.caveManaV83 === !!unit.caveManaV83 &&
        manaRestrictionAllows(game, entry, forSpell) && (!generic || !entry.coloredOnly));
      if (!tracked) return false;
      recordManaSpent(game, player, forSpell, tracked);
      tracked.n--;
      player.pool[color]--;
      if (tracked.coloredOnly && player.coloredOnlyPool) player.coloredOnlyPool[color]--;
      player.poolMeta = player.poolMeta.filter(entry => (Number(entry.n) || 0) > 0);
      return true;
    }

    const trackedTotal = entries.reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
    const trackedColoredOnly = entries.filter(entry => entry.coloredOnly)
      .reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
    const untracked = Math.max(0, (player.pool[color] || 0) - trackedTotal);
    const untrackedColoredOnly = Math.min(untracked, Math.max(0,
      (player.coloredOnlyPool && player.coloredOnlyPool[color] || 0) - trackedColoredOnly));
    const required = unit.coloredOnly ? untrackedColoredOnly : untracked - untrackedColoredOnly;
    if (required <= 0 || generic && unit.coloredOnly) return false;
    player.pool[color]--;
    if (unit.coloredOnly && player.coloredOnlyPool) player.coloredOnlyPool[color]--;
    return true;
  }

  // ============================================================
  // Mana sources & payment
  // ============================================================
  // A mana source descriptor: {card, options:[{W:1},{G:1}], cost:{tap,sac,mana,life}, restrict, multi:{C:2}}
  G.manaSources = function (p, forSpell, opts = {}) {
    const out = [];
    for (const c of this.bf()) {
      if (c.cur?.activationDisabled) continue;
      const printed = !c.cur?.abilitiesDisabled && c.def.mana;
      const extra = c.cur?.extraMana;
      const hasExtra = Array.isArray(extra) ? extra.length > 0 : !!extra;
      if (!printed && !hasExtra) continue;
      const ownMana = printed ? (Array.isArray(printed) ? printed : [printed]) : [];
      const list = hasExtra ? ownMana.concat(extra) : ownMana;
      for (const m of list) {
        if(m.activationControllerV66?m.activationControllerV66(this,c,p)!==true:c.ctrl!==p)continue;
        if(m.cond&&!m.cond(this,c,p))continue;
        if(!lifeCostAllowed(this,p,m.cost?.life||0,{isMana:true,isAbility:true,isSpell:false}))continue;
        if(m.cost?.energy&&(p.counters?.energy||0)<m.cost.energy)continue;
        if (m.needsUntap !== false && c.tapped && m.cost && m.cost.tap) continue;
        if (m.cost && m.cost.tap && c.tapped) continue;
        if (m.cost && m.cost.tap && c.is('Creature') && c.sick && !c.kw('haste') && !MTG.C21Rules?.abilityHaste(this,c) && !m.creatureOK) continue;
        if (m.oncePerTurn && c.meta['_mana_' + (m.key || 0)] === this.turnNo) continue;
        if (m.cost && m.cost.sacSelf && !this.canSacrificeCost(c)) continue;
        if (m.cost && m.cost.sacType && !this.bf().some(x => x.ctrl === p && x !== c &&
          x.hasSub(m.cost.sacType) && this.canSacrificeCost(x))) continue;
        if (m.cost && m.cost.sac) {
          const need = m.cost.sacN || 1;
          const available = this.bf().filter(x => x.ctrl === p && m.cost.sac(this, x, c, p) && this.canSacrificeCost(x));
          if (available.length < need) continue;
        }
        if (m.cost && m.cost.mill && p.library.length < m.cost.mill) continue;
        if (m.cost && m.cost.rmCounter) {
          const kind = m.cost.rmCounter.kind || m.cost.rmCounter;
          if ((c.counters[kind] || 0) < (m.cost.rmCounter.n || 1)) continue;
        }
        // Tapping other permanents is an ordinary additional cost of a mana
        // ability (Survivors' Encampment and the Jaspera Sentinel family).
        if (m.cost && m.cost.tapPermanents && this.bf().filter(x => x.ctrl === p && !x.tapped &&
          (!m.cost.tap || x !== c) && m.cost.tapPermanents.filter(this, x, c, p)).length < m.cost.tapPermanents.n) continue;
        // 3. argument je kartica-izvor: treba kartama tipa Secluded Courtyard
        // kojima ograničenje zavisi od izbora zapamćenog na samoj karti.
        // Kod plaćanja SPOSOBNOSTI primjenjuju se samo restrikcije koje se
        // izričito prijave (restrictAbilities), da postojeće spell-only
        // restrikcije ostanu netaknute.
        if (!opts.includeRestricted && forSpell && !manaRestrictionAllows(this, {
          restrict: m.restrict, viaConvoke:!!m.viaConvoke,
          restrictAbilities: !!m.restrictAbilities,
          source: c,
        }, forSpell)) continue;
        let produce = m.produce;
        if (typeof produce === 'function') produce = produce(this, c, p);
        if (!produce || !produce.length) continue;
        const source={ card: c, m, produce, extraCost: m.cost || { tap: true }, oracleExtraManaV67:!ownMana.includes(m) };
        const orderedReplacement=MTG.oracleManaReplacementPlanV66?.(this,p,c,produce,{source});
        const replacement=orderedReplacement??this.oracleManaProductionV59?.(p,c,produce,{phase:'plan',source});
        if(replacement){source.produce=replacement.produce;if(orderedReplacement)source.oracleManaPlanV66=orderedReplacement;else source.v59ManaProduction=replacement;}
        out.push(source);
      }
    }
    // granted mana abilities (Brightcap Badger: Fungus/Saproling tap for G)
    // Dodijeljena sposobnost mora nositi SVOJU cijenu i restrikciju: npr. Ninja
    // Pizza daje Foodovima "{T}, Sacrifice this artifact: Add any color" — bez
    // sacSelf bi Food bio vječni mana rock umjesto jednokratnog.
    for (const granter of this.bfWithDef('grantMana')) {
      const gm = granter.def.grantMana;
      if (!gm || granter.ctrl !== p || granter.cur?.abilitiesDisabled) continue;
      if (!opts.includeRestricted && forSpell && !manaRestrictionAllows(this, {
        restrict: gm.restrict,
        restrictAbilities: !!gm.restrictAbilities,
        source: granter,
      }, forSpell)) continue;
      const gcost = gm.cost || { tap: true };
      for (const x of this.bf()) {
        if (x.ctrl !== p) continue;
        if(x.cur?.activationDisabled||x.cur?.oracleAbilityLossTimestamp>granter.timestamp)continue;
        if (gcost.tap && x.tapped) continue;
        if (!gm.filter(this, x, granter)) continue;
        if (gcost.sacSelf && !this.canSacrificeCost(x)) continue;
        if (gcost.tap && x.is('Creature') && x.sick && !x.kw('haste') && !MTG.C21Rules?.abilityHaste(this,x) && !gm.ignoreSickness) continue;
        const source={
          card: x,
          m: {
            cost: gcost,
            restrict: gm.restrict,
            restrictAbilities: !!gm.restrictAbilities,
            restrictLabel: gm.restrictLabel,
            manual: gm.manual,
            ignoreSickness: !!gm.ignoreSickness,
          },
          produce: gm.produce,
          extraCost: gcost,
          grantedBy: granter,
        };
        const orderedReplacement=MTG.oracleManaReplacementPlanV66?.(this,p,x,source.produce,{source});
        const replacement=orderedReplacement??this.oracleManaProductionV59?.(p,x,source.produce,{phase:'plan',source});
        if(replacement){source.produce=replacement.produce;if(orderedReplacement)source.oracleManaPlanV66=orderedReplacement;else source.v59ManaProduction=replacement;}
        out.push(source);
      }
    }
    if(forSpell?.waterbendV10>0)for(const card of this.bf()){
      if(card.ctrl!==p||card.tapped||(forSpell.ability?.oracleCreatureConvokeV67?!card.is('Creature'):!card.is('Artifact')&&!card.is('Creature')))continue;
      out.push({card,m:{cost:{tap:true},viaConvoke:true,viaWaterbendV10:true},produce:[{C:1}],extraCost:{tap:true}});
    }
    // convoke / improvise: tapanje stvorenja/artefakata plaća spell
    if (forSpell && forSpell.card && !forSpell.isAbility) {
      const fd = forSpell.card.def;
      const hasImpStat = fd.improvise || MTG.oracleSpellHasImproviseV67?.(this,p,forSpell) || this.bfWithDef('grantsImprovise','oracleGrantsImproviseV19').some(c => c.ctrl === p && !c.cur?.abilitiesDisabled && (c.def.grantsImprovise && !forSpell.card.is('Artifact') || c.def.oracleGrantsImproviseV19?.(this,c,forSpell.card,forSpell.castOpts)));
      const grantedConvoke = !fd.convoke && forSpell.card.def.types.includes('Creature') &&
        (forSpell.card.def.super || []).includes('Legendary') &&
        this.bfWithDef('grantsConvokeLegendary').some(cc => cc.ctrl === p);
      if (fd.convoke || grantedConvoke || MTG.CDK?.convoke?.(this,p,forSpell.card,forSpell.castOpts||{}) || MTG.oracleConvokeV92?.(this,p,forSpell)) {
        for (const x of this.bf()) {
          if (x.ctrl !== p || x.tapped || !x.is('Creature')) continue;
          // Convoke nije aktivirana {T} sposobnost stvorenja; summoning
          // sickness zato ne sprječava da ga tapujemo za plaćanje spella.
          const opts2 = [{ C: 1 }].concat(x.colors.map(col => ({ [col]: 1 })));
          out.push({ card: x, m: { cost: { tap: true }, viaConvoke: true }, produce: opts2, extraCost: { tap: true } });
        }
      }
      if (hasImpStat) {
        for (const x of this.bf()) {
          if (x.ctrl !== p || x.tapped || !x.is('Artifact')) continue;
          out.push({ card: x, m: { cost: { tap: true }, viaConvoke: true }, produce: [{ C: 1 }], extraCost: { tap: true } });
        }
      }
    }
    // Channel creates a player-scoped, repeatable permission that can be used
    // while paying a spell just like mana abilities. A single virtual source
    // offers every legal life amount; activation pays exactly the chosen
    // amount instead of forcing the player to pre-convert life on resolution.
    if(p.channelUntilTurn===this.turnNo&&this.maxLifePaymentV92(p)>0&&lifeCostAllowed(this,p,1,{isMana:true,isAbility:true,isSpell:false})){
      out.push({
        card: null, virtual: 'channel',
        m: { channel: true },
        produce: Array.from({ length: this.maxLifePaymentV92(p) }, (_, index) => ({ C: index + 1 })),
        extraCost: {},
      });
    }
    return out.filter(source=>MTG.oracleManaAbilityAllowedV66(this,p,source));
  };

  // Compute total castable check: can p pay cost (greedy+backtrack over sources)?
  G.manaSolve = function (p, cost, forSpell, opts = {}) {
    // cost: parsed {generic, x, pips} with x already multiplied in via opts.xVal
    // A human may explicitly announce the side of each hybrid symbol and the
    // mana-vs-life mode of each Phyrexian symbol. Constrain those pips before
    // solving so a later greedy deduction cannot silently change the choice.
    if (!opts._pipChoicesApplied &&
      ((opts.hybridChoices && opts.hybridChoices.length) || (opts.phyrexianChoices && opts.phyrexianChoices.length))) {
      let hybridIndex = 0;
      let phyrexianIndex = 0;
      let changed = false;
      const selectedPips = cost.pips.map(pip => {
        if (pip.includes('PHY')) {
          const choice = opts.phyrexianChoices && opts.phyrexianChoices[phyrexianIndex++];
          if (choice === 'life') { changed = true; return ['PHY']; }
          if (COLORS.includes(choice) && pip.includes(choice)) { changed = true; return [choice]; }
          return pip.slice();
        }
        if (pip.length > 1 && pip.every(symbol => COLORS.includes(symbol))) {
          const choice = opts.hybridChoices && opts.hybridChoices[hybridIndex++];
          if (COLORS.includes(choice) && pip.includes(choice)) { changed = true; return [choice]; }
        }
        return pip.slice();
      });
      if (changed) {
        const effectiveCost = Object.assign({}, cost, { pips: selectedPips });
        const solved = this.manaSolve(p, effectiveCost, forSpell,
          Object.assign({}, opts, { _pipChoicesApplied: true }));
        if (solved && !solved.effectiveCost) solved.effectiveCost = effectiveCost;
        return solved;
      }
    }
    // A two-brid symbol ({2/W}, etc.) is paid either as one colored pip or as
    // two generic mana. Expand the small choice set up front, then let the
    // regular solver prove an exact payment plan for each legal alternative.
    if (!opts._twoBridgeExpanded && cost.pips.some(pip => pip.includes('TWO'))) {
      const positions = cost.pips.reduce((out, pip, index) => {
        if (pip.includes('TWO')) out.push(index);
        return out;
      }, []);
      const choices = 2 ** positions.length;
      for (let mask = 0; mask < choices; mask++) {
        let generic = cost.generic;
        let choiceIndex = 0;
        const pips = [];
        let allowed = true;
        for (const pip of cost.pips) {
          if (!pip.includes('TWO')) {
            pips.push(pip.slice());
            continue;
          }
          const payGeneric = !!(mask & (1 << choiceIndex++));
          const requested = opts.twoBridgeChoices && opts.twoBridgeChoices[choiceIndex - 1];
          if ((requested === 'generic' && !payGeneric) || (requested === 'color' && payGeneric)) allowed = false;
          if (payGeneric) generic += 2;
          else pips.push(pip.filter(symbol => symbol !== 'TWO'));
        }
        if (!allowed) continue;
        const effectiveCost = Object.assign({}, cost, { generic, pips });
        const solved = this.manaSolve(p, effectiveCost, forSpell,
          Object.assign({}, opts, { _twoBridgeExpanded: true }));
        if (solved) {
          if(!solved.effectiveCost)solved.effectiveCost = effectiveCost;
          return solved;
        }
      }
      return null;
    }
    const floor=cost.oracleSpellCostFloorV67||0;
    if(floor&&!opts._floorPhyExpandedV67&&cost.pips.some(pip=>pip.includes('PHY'))){
      // The floor is determined after mana-or-life choices. Group identical
      // symbols so a repeated additional cost needs counts, not 2^N subsets.
      const groups=[];for(const pip of cost.pips.filter(pip=>pip.includes('PHY'))){const key=pip.join('/');let group=groups.find(row=>row.key===key);if(!group){group={key,pip,n:0};groups.push(group);}group.n++;}
      const attempt=(index,selections)=>{
        if(index<groups.length){const group=groups[index],fixedLife=group.pip.length===1;for(let n=fixedLife?group.n:0;n<=group.n;n++){const result=attempt(index+1,selections.concat(n));if(result)return result;}return null;}
        const pips=cost.pips.filter(pip=>!pip.includes('PHY')).map(pip=>pip.slice());
        groups.forEach((group,i)=>{for(let n=0;n<group.n;n++)pips.push(n<selections[i]?['PHY']:group.pip.filter(symbol=>symbol!=='PHY'));});
        const effectiveCost={...cost,pips};const solved=this.manaSolve(p,effectiveCost,forSpell,{...opts,_floorPhyExpandedV67:true});
        if(solved&&!solved.effectiveCost)solved.effectiveCost=effectiveCost;return solved;
      };
      return attempt(0,[]);
    }
    if(floor&&!opts._floorAppliedV67){
      const delve=cost.oracleDelveReductionV67||0;
      const genericBeforeDelve=Math.max(0,cost.generic+(opts.xVal||0)*(cost.x||0)-(cost.xReduction||0)+delve);
      const manaSymbols=cost.pips.filter(pip=>!pip.includes('PHY')).length;
      const extra=Math.max(0,floor-genericBeforeDelve-manaSymbols);
      const effectiveCost={...cost,generic:genericBeforeDelve+extra,x:0,xReduction:delve};
      const solved=this.manaSolve(p,effectiveCost,forSpell,{...opts,_floorAppliedV67:true});
      if(solved&&!solved.effectiveCost)solved.effectiveCost=effectiveCost;return solved;
    }
    const pips = cost.pips.map(pip => pip.slice());
    const initialGeneric = Math.max(0, cost.generic + (opts.xVal || 0) * (cost.x || 0) - (cost.xReduction || 0));
    // With one repeated hybrid symbol (e.g. Zethi) all copies draw on
    // the same colors. Reserve the mandatory pips first. Then any order of
    // spending that hybrid's colors is valid. Different hybrids may overlap
    // and still need the branching solver.
    const hybrid = pips.find(pip => pip.length > 1);
    let floatingShortfall = false;
    // A cost already covered by legal floating mana needs no search.
    // Receipts still matter (e.g. a spell requiring basic lands). Check them
    // against the same context as final payment, without trying every subset
    // of otherwise interchangeable lands. Leave flexible snow and colored-only
    // allocations, as well as reserved resources, to the full solver.
    if (!opts.onlyCards && !opts.reservedCounters?.length && !opts.reservedMill &&
        !Object.values(p.coloredOnlyPool || {}).some(amount => amount > 0) &&
        pips.every(pip => pip.length === 1 ? COLORS.includes(pip[0]) || pip[0] === 'C'
          : pip.length > 1 && pip.length === hybrid.length &&
            pip.every((color,i) => COLORS.includes(color) && hybrid[i] === color)) &&
        !(p.poolMeta || []).some(entry => entry.n > 0 && (entry.coloredOnly || entry.c13Snow))) {
      const remaining = p.poolMeta?.length ? restrictedPoolSnapshot(this,p,forSpell).pool
        : Object.assign({W: 0, U: 0, B: 0, R: 0, G: 0, C: 0}, p.pool);
      const usedPool = {W: 0, U: 0, B: 0, R: 0, G: 0, C: 0};
      let funded = true;
      let flexible = 0;
      for (const pip of pips) {
        if (pip.length > 1) { flexible++; continue; }
        const color=pip[0];
        if (remaining[color] < 1) { funded = false; break; }
        remaining[color]--; usedPool[color]++;
      }
      if (funded && flexible) {
        for (const color of hybrid) {
          const spend = Math.min(flexible, remaining[color]);
          usedPool[color] += spend; remaining[color] -= spend; flexible -= spend;
        }
        funded = flexible === 0;
      }
      if (funded) {
        let generic = initialGeneric;
        for (const color of ['C', 'W', 'U', 'B', 'R', 'G']) {
          const spend = Math.min(generic, remaining[color]);
          usedPool[color] += spend; generic -= spend;
        }
        if (!generic) return {plan: [], usedPool};
      }
      floatingShortfall = true;
    }
    // First use floating mana, but keep every materially different pip
    // allocation. A greedy first-match pass rejects legal costs such as
    // {W/U}{W} with U+W floating (it spends W on the hybrid symbol) and
    // {B/P}{B} with B floating (it spends B before considering two life).
    // The state set is deduplicated after each pip, so normal costs remain a
    // tiny fast path while overlapping hybrid/Phyrexian choices backtrack.
    // Keep every floating unit plus its restriction provenance. Mana that
    // cannot pay the spell directly may still legally activate a converter,
    // whose output can then pay the spell.
    const legalFloating = {
      pool: Object.assign({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, p.pool || {}),
      coloredOnlyPool: Object.assign(
        { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, p.coloredOnlyPool || {}),
      meta: (p.poolMeta || []).filter(entry => (Number(entry.n) || 0) > 0)
        .map(entry => Object.assign({}, entry, { n: Math.max(0, Number(entry.n) || 0) })),
    };
    const emptyUsed = () => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
    const objectIds = new WeakMap();
    let nextObjectId = 1;
    const objectId = value => {
      if (!value || typeof value !== 'object' && typeof value !== 'function') return 0;
      if (!objectIds.has(value)) objectIds.set(value, nextObjectId++);
      return objectIds.get(value);
    };
    const metaKey = meta => (meta || []).map(entry =>
      `${objectId(entry.source)}:${objectId(entry.restrict)}:${entry.color}:` +
      `${entry.restrictAbilities ? 1 : 0}:${entry.coloredOnly ? 1 : 0}:${entry.c13Snow ? 1 : 0}:` +
      `${Math.max(0, Number(entry.n) || 0)}`
    ).sort().join(';');
    const stateKey = state => [state.remaining.map(pip => pip.join('/')).join(','),
      ['W', 'U', 'B', 'R', 'G', 'C'].map(color => state.pool[color] || 0).join(','),
      ['W', 'U', 'B', 'R', 'G', 'C'].map(color => state.coloredOnly[color] || 0).join(','),
      ['W', 'U', 'B', 'R', 'G', 'C'].map(color => state.used[color] || 0).join(','),
      metaKey(state.meta),(state.distinctColorsV89||[]).slice().sort().join(',')].join('|');
    // Each branch owns its arrays. Requirements and receipts are immutable
    // once inserted. Spending a unit replaces just the affected receipt.
    const clonePoolState = (state, overrides = {}) => Object.assign({
      pool: Object.assign({}, state.pool),
      coloredOnly: Object.assign({}, state.coloredOnly),
      used: Object.assign({}, state.used),
      remaining: (state.remaining || []).slice(),
      meta: state.meta.slice(),
      spendTrace: state.spendTrace ? state.spendTrace.slice() : undefined,
      distinctColorsV89: (state.distinctColorsV89||[]).slice(),
    }, overrides);
    const spendStateUnitBranches = (state, color, context, generic, snow = false) => {
      const entries = (state.meta || []).filter(entry =>
        entry.color === color && (Number(entry.n) || 0) > 0);
      const branches = [];
      for (let index = 0; index < (state.meta || []).length; index++) {
        const entry = state.meta[index];
        const flexibleSnowV89 = !generic && !snow && COLORS.includes(color) && entry.c13Snow && MTG.OracleV89?.snowFlexibleCast(this,p,context);
        if (entry.color !== color && !flexibleSnowV89 || (Number(entry.n) || 0) <= 0 ||
          !manaRestrictionAllows(this, entry, context) || generic && entry.coloredOnly || snow && !entry.c13Snow) continue;
        const branch = clonePoolState(state);
        const tracked = branch.meta[index];
        if (tracked.n > 1) branch.meta[index] = { ...tracked, n: tracked.n - 1 };
        else branch.meta.splice(index, 1);
        branch.pool[tracked.color]--;
        branch.used[tracked.color]++;
        if (tracked.coloredOnly) branch.coloredOnly[tracked.color]--;
        if (branch.spendTrace) branch.spendTrace.push({
          color: tracked.color, generic: !!generic, tracked: true,
          source: tracked.source || null, restrict: tracked.restrict || null,
          restrictAbilities: !!tracked.restrictAbilities,
          coloredOnly: !!tracked.coloredOnly,
          c13Snow: !!tracked.c13Snow,
          caveManaV83: !!tracked.caveManaV83,
          oracleConvokeV80: !!tracked.oracleConvokeV80,
        });
        branches.push(branch);
      }
      const trackedTotal = entries.reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
      const trackedColoredOnly = entries.filter(entry => entry.coloredOnly)
        .reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
      const untracked = Math.max(0, (state.pool[color] || 0) - trackedTotal);
      const untrackedColoredOnly = Math.min(untracked,
        Math.max(0, (state.coloredOnly[color] || 0) - trackedColoredOnly));
      const addUntracked = coloredOnly => {
        const branch = clonePoolState(state);
        branch.pool[color]--;
        branch.used[color]++;
        if (coloredOnly) branch.coloredOnly[color]--;
        if (branch.spendTrace) branch.spendTrace.push({
          color, generic: !!generic, tracked: false, coloredOnly,
        });
        branches.push(branch);
      };
      if (!snow && !generic && untrackedColoredOnly > 0) addUntracked(true);
      if (!snow && untracked - untrackedColoredOnly > 0) addUntracked(false);
      const unique = new Map();
      for (const branch of branches) {
        const key = stateKey(branch);
        if (!unique.has(key)) unique.set(key, branch);
      }
      return [...unique.values()];
    };
    const pipBranches = (start, requirements, context = forSpell) => {
      let states = [start];
      for (const pip of requirements) {
        const next = new Map();
        for (const state of states) {
          const matching = pip.includes('S') ? COLORS.concat('C') : [...new Set(pip.filter(color => COLORS.includes(color) || color === 'C'))];
          for (const color of matching) {
            if(pip.includes('DISTINCT_COLOR_V89')&&(state.distinctColorsV89||[]).includes(color))continue;
            for (const branch of spendStateUnitBranches(state, color, context, pip.includes('GENERIC_V20'), pip.includes('S'))) {
              if(pip.includes('DISTINCT_COLOR_V89')){
                branch.distinctColorsV89.push(color);
                branch.remaining=branch.remaining.map(other=>other.includes('DISTINCT_COLOR_V89')?other.filter(value=>value!==color):other);
              }
              next.set(stateKey(branch), branch);
            }
          }
          const skipped = clonePoolState(state, { remaining: state.remaining.concat([pip.includes('DISTINCT_COLOR_V89')?pip.filter(color=>!(state.distinctColorsV89||[]).includes(color)):pip]) });
          next.set(stateKey(skipped), skipped);
        }
        states = [...next.values()];
        if (states.length > 512) {
          states.sort((a, b) => a.remaining.length - b.remaining.length || stateKey(a).localeCompare(stateKey(b)));
          states = states.slice(0, 512);
        }
      }
      return states;
    };
    const capStates = states => {
      const unique = new Map();
      for (const state of states) {
        const key = `${stateKey(state)}|${state.generic}`;
        if (!unique.has(key)) unique.set(key, state);
      }
      const out = [...unique.values()];
      if (out.length > 512) {
        out.sort((left, right) => (left.generic || 0) - (right.generic || 0) ||
          stateKey(left).localeCompare(stateKey(right)));
        return out.slice(0, 512);
      }
      return out;
    };
    const spendGeneric = (state, amount, context = forSpell) => {
      let states = [clonePoolState(state, { generic: amount })];
      for (const color of ['C', 'W', 'U', 'B', 'R', 'G']) {
        let active = states;
        const done = [];
        while (active.length) {
          const next = [];
          for (const current of active) {
            if (current.generic <= 0) {
              done.push(current);
              continue;
            }
            const branches = spendStateUnitBranches(current, color, context, true);
            if (!branches.length) {
              done.push(current);
              continue;
            }
            for (const branch of branches) {
              branch.generic = current.generic - 1;
              next.push(branch);
            }
          }
          active = capStates(next);
        }
        states = capStates(done);
      }
      return states;
    };
    const spendGenericReserveBranches = (state, amount) => {
      let states = [clonePoolState(state, { generic: amount })];
      const colors = ['C', 'W', 'U', 'B', 'R', 'G'];
      for (const color of colors) {
        const next = [];
        for (const current of states) {
          const entries = (current.meta || []).filter(entry => entry.color === color &&
            (Number(entry.n) || 0) > 0);
          const tracked = entries.filter(entry => manaRestrictionAllows(this, entry, forSpell) && !entry.coloredOnly)
            .reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
          const trackedTotal = entries.reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
          const trackedColoredOnly = entries.filter(entry => entry.coloredOnly)
            .reduce((sum, entry) => sum + (Number(entry.n) || 0), 0);
          const untracked = Math.max(0, (current.pool[color] || 0) - trackedTotal);
          const untrackedColoredOnly = Math.min(untracked,
            Math.max(0, (current.coloredOnly[color] || 0) - trackedColoredOnly));
          const usable = tracked + Math.max(0, untracked - untrackedColoredOnly);
          const maxSpend = Math.min(usable, current.generic);
          // Extend the previous spending depth once. Rebuilding every prefix
          // for 0, 1, …, N units repeatedly cloned the same converter reserves.
          let branches = [current];
          next.push(current);
          for (let spend = 1; spend <= maxSpend && branches.length; spend++) {
            branches = capStates(branches.flatMap(branch =>
              spendStateUnitBranches(branch, color, forSpell, true)));
            for (const branch of branches) {
              branch.generic = current.generic - spend;
              next.push(branch);
            }
          }
        }
        states = capStates(next);
      }
      // Keep the fully reserved branch too. A converter chain may need one
      // floating unit to start even when the spell's still-unpaid generic
      // amount is larger than the sum of converter activation costs.
      return states;
    };
    const initialState = {
      pool: Object.assign({}, legalFloating.pool),
      coloredOnly: Object.assign({}, legalFloating.coloredOnlyPool),
      used: emptyUsed(),
      remaining: [],
      meta: legalFloating.meta,
    };
    // then sources
    const onlyCards = opts.onlyCards ? new Set(opts.onlyCards) : null;
    const sources = (opts.manaSourcesV66||this.manaSources(p, forSpell, { includeRestricted: true })).filter(s =>
      (!opts.excludeCards || !opts.excludeCards.includes(s.card)) &&
      (!onlyCards || onlyCards.has(s.card)));
    // Keep creatures available for combat, including animated lands/artifacts
    // and creatures with a granted mana ability. A land that taps another
    // permanent also belongs in the final group: its payment can use a body.
    const sourcePriority = source => {
      if (!source.card) return 3;
      if (source.card.is('Creature') || source.extraCost.tapPermanents) return 2;
      return source.card.is('Land') ? 0 : 1;
    };
    // Converter-first orders are efficient when their activation can use
    // mana that was already floating. Ordinary-first orders are also required:
    // a Plains may fund an Azorius Signet during the same payment, and the
    // exact produced mana must exist in the simulated pool before the solver
    // records what the Signet consumes.
    const flex = s => {
      let f = s.produce.length * 10;
      if (s.rawConsume) f -= 1000;
      if (s.produce.some(o => o.ANY)) f += 100;
      if (s.extraCost.sacSelf) f += 200;
      if (s.extraCost.life) f += 50;
      if (s.m.amountFlex) f += 150;
      return f;
    };
    for (const s of sources) {
      const cm = s.extraCost && s.extraCost.mana ? this.abilityManaCost(p,s.card,typeof s.extraCost.mana === 'function' ? s.extraCost.mana(this,s.card) : s.extraCost.mana,{isMana:true,skipArtifactDiscountV20:true}) : null;
      if (cm && (cm.generic || cm.pips.length)) s.rawConsume = MTG.OracleV20Costs?.flexibleManaCost(this,p,cm,{card:s.card,isAbility:true,ability:s.m})||cm;
    }
    // Restricted mana that can pay neither this cost nor any available
    // converter's activation can never be part of a payment. Backtracking over
    // such sources only proves the same failure again: a dozen Vibranium tokens
    // facing an equip cost made each affordability probe exhaust the search.
    if (!onlyCards) {
      const converterContexts = sources.filter(source => source.rawConsume)
        .map(source => ({ source, context: { card: source.card, isAbility: true, ability: source.m } }));
      for (let index = sources.length - 1; index >= 0; index--) {
        const source = sources[index];
        if (!source.m || typeof source.m.restrict !== 'function' || (source.c1719ManaBonuses || []).length) continue;
        const entry = { restrict: source.m.restrict, restrictAbilities: !!source.m.restrictAbilities, source: source.card };
        if (manaRestrictionAllows(this, entry, forSpell)) continue;
        if (converterContexts.some(row => row.source !== source && manaRestrictionAllows(this, entry, row.context))) continue;
        sources.splice(index, 1);
      }
    }
    const artifactDiscount = this.artifactAbilityDiscountAmount(p);
    // A converter whose activation needs more mana than every other source
    // could supply can never be activated (Cascading Cataracts' {5} beside four
    // lands). Its any-combination output otherwise multiplied every search
    // node while the solver proved exactly that, taking seconds per probe.
    if (!onlyCards) {
      const outputOf = source => source.produce.reduce((best, option) => Math.max(best, option.ANY
        ? Math.max(1, Number(option.n) || 1)
        : COLORS.concat('C').reduce((sum, color) => sum + Math.max(0, Number(option[color]) || 0), 0)), 0) +
        (source.c1719ManaBonuses || []).reduce((sum, card) => {
          const rule = card.def.c1719LandMana || {};
          return sum + (rule.any || rule.fixed && Object.values(rule.fixed).reduce((a, b) => a + b, 0) || 1);
        }, 0);
      const activationOf = source => {
        if (!source.rawConsume) return 0;
        const raw = Math.max(0, source.rawConsume.generic) + source.rawConsume.pips.filter(pip => !pip.includes('PHY')).length;
        const discounted = !opts.artifactAbilityAlreadyUsed && source.card?.zone === 'battlefield' && source.card.is &&
          source.card.is('Artifact') && !(source.m && source.m.viaConvoke);
        return Math.max(0, raw - (discounted ? artifactDiscount : 0));
      };
      const floatingTotal = COLORS.concat('C')
        .reduce((total, color) => total + Math.max(0, Number(legalFloating.pool[color]) || 0), 0);
      for (let changed = true; changed;) {
        changed = false;
        for (let index = sources.length - 1; index >= 0; index--) {
          const converter = sources[index];
          if (!converter.rawConsume || converter.rawConsume.x) continue;
          const need = activationOf(converter);
          if (!need) continue;
          const tappedCards = new Map();
          let available = floatingTotal;
          for (const other of sources) {
            if (other === converter) continue;
            const sharesTap = other.card && other.card === converter.card &&
              other.extraCost && other.extraCost.tap && converter.extraCost && converter.extraCost.tap;
            if (sharesTap) continue;
            const net = Math.max(0, outputOf(other) - activationOf(other));
            if (other.card && other.extraCost && other.extraCost.tap) {
              tappedCards.set(other.card, Math.max(tappedCards.get(other.card) || 0, net));
            } else available += net;
          }
          available += [...tappedCards.values()].reduce((total, amount) => total + amount, 0);
          if (available < need) { sources.splice(index, 1); changed = true; }
        }
      }
    }
    // Reject an impossible total before entering source-subset backtracking.
    // This is deliberately an optimistic bound: restricted/colored-only mana
    // and converter activation costs are all counted as usable, so it can only
    // prove impossibility, never reject a legal payment. Multiple {T} abilities
    // on one permanent share the best output because that card can tap once.
    const minimumManaNeeded = initialGeneric + pips.filter(pip => !pip.includes('PHY')).length;
    const floatingManaUpperBound = COLORS.concat('C')
      .reduce((total, color) => total + Math.max(0, Number(legalFloating.pool[color]) || 0), 0);
    const tappedCardOutput = new Map();
    let independentSourceOutput = 0;
    for (const source of sources) {
      const maximumOutput = source.produce.reduce((best, option) => {
        const amount = option.ANY
          ? Math.max(1, Number(option.n) || 1)
          : COLORS.concat('C').reduce((sum, color) =>
            sum + Math.max(0, Number(option[color]) || 0), 0);
        return Math.max(best, amount);
      }, 0) + (source.c1719ManaBonuses||[]).reduce((n,c)=>{const r=c.def.c1719LandMana||{};return n+(r.any||r.fixed&&Object.values(r.fixed).reduce((a,b)=>a+b,0)||1);},0);
      const rawActivationMana = source.rawConsume
        ? Math.max(0, source.rawConsume.generic) +
          source.rawConsume.pips.filter(pip => !pip.includes('PHY')).length
        : 0;
      // A pure, non-tapping mana filter can be activated repeatedly while its
      // input is available. Keeping only non-positive net output here makes
      // the search finite without assuming that taps, counters or per-turn
      // conditions can be paid again.
      source.repeatableFilter = rawActivationMana > 0 && rawActivationMana >= maximumOutput &&
        !source.rawConsume.pips.some(pip => pip.includes('PHY')) &&
        !source.m.oncePerTurn && !source.m.cond && !source.m.afterProduce &&
        Object.keys(source.extraCost).every(key => key === 'mana');
      const canUseArtifactDiscount = !opts.artifactAbilityAlreadyUsed && source.card?.zone === 'battlefield' &&
        source.card.is && source.card.is('Artifact') && !(source.m && source.m.viaConvoke);
      const activationMana = Math.max(0, rawActivationMana -
        (canUseArtifactDiscount ? artifactDiscount : 0));
      const optimisticNetOutput = Math.max(0, maximumOutput - activationMana);
      source.optimisticManaOutput=maximumOutput;
      source.optimisticNetManaOutput = optimisticNetOutput;
      if (source.card && source.extraCost && source.extraCost.tap) {
        tappedCardOutput.set(source.card,
          Math.max(tappedCardOutput.get(source.card) || 0, optimisticNetOutput));
      } else {
        independentSourceOutput += optimisticNetOutput;
      }
    }
    const sourceManaUpperBound = independentSourceOutput +
      [...tappedCardOutput.values()].reduce((total, amount) => total + amount, 0);
    if (floatingManaUpperBound + sourceManaUpperBound < minimumManaNeeded) return null;
    if (floatingShortfall && !sources.length) return null;
    // Plenty of total mana cannot pay an impossible number of fixed colored
    // pips. Replicate probes can contain hundreds of those pips; reject them
    // before trying every interchangeable source assignment. Ignore payment
    // restrictions/activation costs here and overcount flexible mana so this
    // bound can only rule out impossible payments.
    for (const color of COLORS.concat('C')) {
      const required = pips.filter(pip => pip.length === 1 && pip[0] === color).length;
      if (!required) continue;
      let possible = Math.max(0, Number(legalFloating.pool[color]) || 0);
      const tapped = new Map();
      for (const source of sources) {
        const bonus = (source.c1719ManaBonuses || []).reduce((sum, card) => {
          const rule = card.def.c1719LandMana || {};
          return sum + (rule.any || rule.fixed && Object.values(rule.fixed).reduce((a, b) => a + b, 0) || 1);
        }, 0);
        const amount = Math.max(0, ...source.produce.map(option => option.ANY && color !== 'C'
          ? Math.max(1, Number(option.n) || 1) : Math.max(0, Number(option[color]) || 0))) + bonus;
        if (amount && source.repeatableFilter) { possible = Infinity; break; }
        if (source.card && source.extraCost.tap) tapped.set(source.card, Math.max(tapped.get(source.card) || 0, amount));
        else possible += amount;
      }
      possible += [...tapped.values()].reduce((sum, amount) => sum + amount, 0);
      if (possible < required) return null;
    }
    // Preserve the useful blockers among otherwise interchangeable mana
    // creatures. Boolean affordability checks must stay cheap and unbiased.
    const botTapOrder = !opts._manaFeasibilityOnly && p.isAI && MTG.botManaTapOrder
      ? MTG.botManaTapOrder(this, p, [...new Set(sources.filter(source => source.extraCost.tap &&
        source.card?.is('Creature')).map(source => source.card))], opts.excludeCards || []) : [];
    const botTapRank = new Map(botTapOrder.map((card, index) => [card, index]));
    sources.sort((a, b) => sourcePriority(a) - sourcePriority(b) ||
      (botTapRank.get(a.card) || 0) - (botTapRank.get(b.card) || 0) || flex(a) - flex(b));
    // Search in payment order. Most probes finish on the first branch.
    // Don't enumerate every way of reserving floating mana for a converter
    // unless the earlier direct payments actually failed or spent resources.
    function* poolAllocations() {
      const afterPips = pipBranches(initialState, pips);
      for (const branch of afterPips) yield* spendGeneric(branch, initialGeneric);
      if (!initialGeneric) return;
      // Generic-first matters when a later source can only pay a colored pip.
      function* genericFirst(states) {
        for (const state of states) {
          for (const branch of pipBranches(clonePoolState(state), pips)) {
            branch.generic = state.generic;
            yield branch;
          }
        }
      }
      if (pips.length) yield* genericFirst(spendGeneric(initialState, initialGeneric));
      if (!sources.some(s => s.rawConsume && (s.rawConsume.generic > 0 || s.rawConsume.pips.length))) return;
      for (const branch of afterPips) yield* spendGenericReserveBranches(branch, initialGeneric);
      if (pips.length) yield* genericFirst(spendGenericReserveBranches(initialState, initialGeneric));
    }
    // Priority retries replay the same prefix, then resume the shared iterator.
    // Manual next() keeps it open when a search returns at the first witness.
    // With no floating mana, every pip and generic unit is still due.
    const unpaid = !floatingManaUpperBound && !initialState.meta.length
      ? [{...initialState, remaining:pips, generic:initialGeneric}] : null;
    const pendingAllocations = unpaid ? null : poolAllocations();
    const triedAllocations = unpaid ? null : new Map();
    function* poolBranches() {
      yield* triedAllocations.values();
      for (let item = pendingAllocations.next(); !item.done; item = pendingAllocations.next()) {
        const branch = item.value;
        const key = `${stateKey(branch)}|${branch.generic}`;
        if (triedAllocations.has(key)) continue;
        triedAllocations.set(key, branch);
        yield branch;
      }
    }
    let converterSources = sources.filter(source => source.rawConsume);
    let ordinarySources = sources.filter(source => !source.rawConsume);
    let nodes = 0;
    let totalNodes = 0;
    let branchNodeFloor = 0;
    // The per-order guard protects ordinary backtracking. Converter order
    // variants share a second budget so several individually bounded misses
    // cannot add up to a multi-second main-thread stall.
    const totalNodeBudget = converterSources.length ? 24000 : Infinity;
    // Searching for a cheaper plan after a legal one is found is optional, so
    // it runs on a fraction of the budget (see the minimization loop below).
    let budgetScale = 1;

    const initiallyUsedArtifactAbility = !!opts.artifactAbilityAlreadyUsed || artifactDiscount === 0;
    const planLifeCost = steps => steps.reduce((total, step) => {
      if (step.phyrexianLife) return total + step.phyrexianLife;
      if (step.src && step.src.virtual === 'channel') return total + Math.max(0, Number(step.chosen && step.chosen.C) || 0);
      return total + Math.max(0, Number(step.src && step.src.extraCost && step.src.extraCost.life) || 0);
    }, 0);
    const planResourceScore = steps => {
      const tappedCards = new Set();
      let destructive = 0;
      for (const step of steps) {
        const source = step.src;
        const cost = source && source.extraCost || {};
        if (cost.tap && source.card) tappedCards.add(source.card);
        if (cost.sacSelf || cost.exileSelf) destructive++;
        if (cost.sac) destructive += Math.max(1, Number(cost.sacN) || 1);
        if (cost.sacType) destructive++;
        if (cost.mill) destructive += Math.max(0, Number(cost.mill) || 0);
        if (cost.rmCounter) destructive += Math.max(1, Number(cost.rmCounter.n) || 1);
        if (cost.removeManaCounters) destructive += manaOptionAmount(step.chosen)-(cost.removeManaCounters.baseV18||0);
      }
      const life = planLifeCost(steps);
      return { life, destructive, tapped: tappedCards.size, scarce: life > 0 || destructive > 0 };
    };
    const preferCheaperResult = (left, right) => {
      if (!left) return right;
      if (!right) return left;
      const a = planResourceScore(left.plan);
      const b = planResourceScore(right.plan);
      for (const key of ['life', 'destructive', 'tapped']) {
        if (a[key] !== b[key]) return a[key] < b[key] ? left : right;
      }
      return left.plan.length <= right.plan.length ? left : right;
    };
    const sourcePaymentBranches = (needPips, needGen, option, coloredOnly, allowUnused, directAllowed, snow = false, genericOnly = false) => {
      const any = !!option.ANY;
      const anyGroup = option.anyColorGroupV59 ?? 1;
      if (option.anyColorGroupV59 !== undefined && (option.ANY !== true ||
          !Number.isSafeInteger(anyGroup) || anyGroup < 1 ||
          !Number.isSafeInteger(option.n) || option.n < 1 || option.n % anyGroup)) return [];
      const units = any
        ? Array(Math.max(1, Number(option.n) || 1)).fill(null)
        : Object.entries(option).filter(([color]) => COLORS.includes(color) || color === 'C')
          .flatMap(([color, amount]) => Array(Math.max(0, Number(amount) || 0)).fill(color));
      let states = [{
        pips: needPips.map(pip => pip.slice()), generic: needGen,
        anyColors: [], anyGroupColor: null, excess: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, used: false,
      }];
      const key = state => `${state.pips.map(pip => pip.join('/')).join(',')}|${state.generic}|` +
        // Units from an "any combination of colors" source are fungible.
        // Canonicalize their multiset so W,U and U,W are one solver state;
        // otherwise an X-mana source grows factorially and can exhaust the
        // heap during a single AI affordability probe.
        `${state.anyColors.slice().sort().join(',')}|${COLORS.concat('C').map(color => state.excess[color] || 0).join(',')}|` +
        `${state.used ? 1 : 0}|${state.anyGroupColor || ''}`;
      for (let unitIndex = 0; unitIndex < units.length; unitIndex++) {
        const next = new Map();
        for (const state of states) {
          // A replacement repeats each original choice; it does not turn one
          // chosen color into several independently chosen colors.
          const fixedColor = any ? state.anyGroupColor : units[unitIndex];
          const flexibleColor = any && !fixedColor;
          const nextGroupColor = color => any && (unitIndex + 1) % anyGroup ? color : null;
          const candidates = [];
          for (let index = 0; directAllowed && !genericOnly && index < state.pips.length; index++) {
            if(coloredOnly&&state.pips[index].includes('GENERIC_V20'))continue;
            const colors = state.pips[index].includes('S') ? snow ? flexibleColor ? COLORS : [fixedColor] : [] : flexibleColor
              ? state.pips[index].filter(color => COLORS.includes(color))
              : state.pips[index].includes(fixedColor) || snow && MTG.OracleV89?.snowFlexibleCast(this,p,forSpell) && state.pips[index].some(color=>COLORS.includes(color)) ? [fixedColor] : [];
            for (const color of [...new Set(colors)]) candidates.push({ index, color });
          }
          // Preserve scarce sources for fixed pips before spending them on a
          // hybrid/Phyrexian alternative. The remaining branches still prove
          // every other legal allocation when the constrained route fails.
          candidates.sort((a, b) => state.pips[a.index].length - state.pips[b.index].length || a.index - b.index);
          for (const candidate of candidates) {
            const pips = state.pips.map(pip => pip.slice());
            const distinctColorV89=state.pips[candidate.index].includes('DISTINCT_COLOR_V89');
            pips.splice(candidate.index, 1);
            if(distinctColorV89)for(const pip of pips)if(pip.includes('DISTINCT_COLOR_V89')){const index=pip.indexOf(candidate.color);if(index>=0)pip.splice(index,1);}
            const branch = {
              pips,
              generic: state.generic,
              anyColors: any ? state.anyColors.concat([candidate.color]) : state.anyColors.slice(),
              anyGroupColor: nextGroupColor(candidate.color),
              excess: Object.assign({}, state.excess),
              used: true,
            };
            next.set(key(branch), branch);
          }
          const canPayGeneric = directAllowed && !coloredOnly && state.generic > 0;
          if (canPayGeneric) {
            const color = flexibleColor
              ? COLORS.find(candidate => !state.pips.some(pip => pip.includes(candidate))) || COLORS[0]
              : fixedColor;
            const branch = {
              pips: state.pips.map(pip => pip.slice()),
              generic: state.generic - 1,
              anyColors: any ? state.anyColors.concat([color]) : state.anyColors.slice(),
              anyGroupColor: nextGroupColor(color),
              excess: Object.assign({}, state.excess),
              used: true,
            };
            next.set(key(branch), branch);
          }
          // A multi-mana source may legally produce an unused extra unit. A
          // one-mana source normally uses the cheaper source-skip branch, but
          // it must be bankable when a later converter needs activation mana.
          // Other sources can pay the remaining colors. Producing an extra
          // {R} from Izzet Boilerworks must not prevent its {U} from paying
          // part of {U}{B} before a later Swamp supplies the black mana.
          // Without a later converter, spending a useful unit dominates
          // leaving it unused. Only keep surplus that cannot pay this cost;
          // otherwise large any-color sources enumerate needless subsets.
          if (!genericOnly && (units.length > 1 || allowUnused) &&
              (allowUnused || !candidates.length && !canPayGeneric)) {
            // When no converter remains, the exact color of surplus mana is
            // irrelevant to this payment. Keep one deterministic surplus
            // branch instead of enumerating every color distribution. If a
            // converter remains, retain all colors because its activation may
            // require a particular one.
            const unusedColors = flexibleColor ? (allowUnused ? COLORS : [COLORS[0]]) : [fixedColor];
            for (const color of unusedColors) {
              const unused = {
                pips: state.pips.map(pip => pip.slice()),
                generic: state.generic,
                anyColors: any ? state.anyColors.concat([color]) : state.anyColors.slice(),
                anyGroupColor: nextGroupColor(color),
                excess: Object.assign({}, state.excess),
                used: true,
              };
              unused.excess[color] = (unused.excess[color] || 0) + 1;
              next.set(key(unused), unused);
            }
          }
        }
        states = [...next.values()];
      }
      const usedStates = states.filter(state => state.used && (allowUnused ||
        state.pips.length < needPips.length || state.generic < needGen));
      if (allowUnused && units.length === 1) {
        usedStates.sort((left, right) => {
          const leftBanked = COLORS.concat('C').reduce((sum, color) => sum + (left.excess[color] || 0), 0);
          const rightBanked = COLORS.concat('C').reduce((sum, color) => sum + (right.excess[color] || 0), 0);
          return rightBanked - leftBanked;
        });
      }
      return usedStates;
    };
    const poolCostBranches = (available, addedPips, addedGeneric, context) => {
      if (!addedPips.length && addedGeneric <= 0) {
        return [clonePoolState(available, { remaining: [], generic: 0 })];
      }
      const start = clonePoolState(available, { remaining: [], spendTrace: [] });
      const pipFirst = pipBranches(start, addedPips, context)
        .flatMap(state => spendGeneric(state, addedGeneric, context));
      const genericFirstStart = spendGeneric(start, addedGeneric, context);
      const genericFirst = genericFirstStart.flatMap(genericState =>
        pipBranches(clonePoolState(genericState, { generic: undefined }), addedPips, context)
          .map(state => Object.assign(state, { generic: genericState.generic })));
      const unique = new Map();
      for (const branch of pipFirst.concat(genericFirst)) {
        const branchKey = `${stateKey(branch)}|${branch.generic}`;
        if (!unique.has(branchKey)) unique.set(branchKey, branch);
      }
      return [...unique.values()];
    };
    let seen = new Map();
    const priorityLimits = new Map();
    const priorityUsage = (plan, priority) => new Set(plan.filter(step =>
      step.src && sourcePriority(step.src) >= priority).map(step => step.src.card || step.src)).size;
    const hasResourceSensitiveSources = sources.some(source => {
      const extra = source.extraCost || {};
      return extra.life || source.virtual==='channel' || extra.discard || extra.exileFromGY || extra.exileHandV20 || extra.exileHandSelfV20 || extra.untapSelf || extra.pomExileGY || extra.energy || extra.mill || extra.sacType || extra.sac || extra.sacSelf || extra.exileSelf || extra.rmCounter || extra.removeManaCounters ||
        extra.tapPermanents || source.m && source.m.oncePerTurn;
    });
    const useMemo = !hasResourceSensitiveSources && (pips.some(pip => pip.length > 1) || sources.some(source =>
      source.rawConsume || source.produce.some(option => option.ANY) || source.m.coloredOnly ||
      source.produce.some(option => Object.entries(option).filter(([color]) => COLORS.includes(color) || color === 'C')
        .reduce((sum, [, amount]) => sum + Math.max(0, Number(amount) || 0), 0) > 1)));
    // Each branch has different reservations but the actual board stays
    // fixed throughout this synchronous search. Do not carry answers into
    // a payment, another search, or across any controller decision.
    let sacrificeChecks;
    const maySacrifice = card => {
      sacrificeChecks ||= new Map();
      if (!sacrificeChecks.has(card)) sacrificeChecks.set(card, this.canSacrificeCost(card));
      return sacrificeChecks.get(card);
    };
    const resourcesFor = steps => manaActivationResourcePlan(this, p, steps, undefined, opts.protectedSacrifices,
      opts.excludeCards, opts.reservedCounters, opts.reservedMill, opts, maySacrifice);
    const tryCover = (ordinaryIdx, converterMask, needPips, needGen, planAcc,
      artifactAbilityUsed = initiallyUsedArtifactAbility, availablePool = initialState) => {
      for (const [priority, limit] of priorityLimits) {
        if (priorityUsage(planAcc, priority) > limit) return null;
      }
      const lifeCost = planLifeCost(planAcc);
      if(planAcc.some(step=>step.src?.extraCost?.energy)&&planAcc.reduce((sum,step)=>sum+(step.src?.extraCost?.energy||0),0)>(p.counters?.energy||0)-(opts.reservedEnergy||0))return null;
      if (useMemo) {
        const usedTapCards = planAcc.filter(step => step.src && step.src.extraCost && step.src.extraCost.tap)
          .map(step => step.src.card && step.src.card.iid || 0).sort((a, b) => a - b).join(',');
        const memoKey = [ordinaryIdx, converterMask.toString(36), needGen,
          needPips.map(pip => pip.join('/')).sort().join(','),
          artifactAbilityUsed ? 1 : 0, usedTapCards, planAcc.filter(step=>step.src?.m.viaWaterbendV10).length,
          [...priorityLimits.keys()].map(priority => priorityUsage(planAcc, priority)).join(','),
          ['W', 'U', 'B', 'R', 'G', 'C'].map(color => availablePool.pool[color] || 0).join(','),
          ['W', 'U', 'B', 'R', 'G', 'C'].map(color => availablePool.coloredOnly[color] || 0).join(','),
          metaKey(availablePool.meta)].join('|');
        const priorLife = seen.get(memoKey);
        if (priorLife !== undefined && priorLife <= lifeCost) return null;
        seen.set(memoKey, lifeCost);
      }
      if (++nodes > 6000 * budgetScale || ++totalNodes > Math.max(totalNodeBudget * budgetScale, branchNodeFloor)) return null;
      if (!needPips.length && needGen <= 0) {
        return resourcesFor(planAcc)&&phyrexianLifeAllowed(this,p,planAcc,forSpell)?{plan:planAcc,pool:availablePool}:null;
      }
      const attemptSource = (s, nextOrdinaryIdx, nextConverterMask, reusableBit = 0n) => {
        if(s.m.viaWaterbendV10&&planAcc.filter(step=>step.src?.m.viaWaterbendV10).length>=forSpell.waterbendV10)return null;
        // Jedna karta = jedno tapanje. Pain i filter landovi imaju po dvije
        // {T} sposobnosti kao zasebne unose, ali karta se smije tapnuti jednom.
        if (s.extraCost && s.extraCost.tap &&
          planAcc.some(step => step.src && step.src.card === s.card &&
            step.src.extraCost && step.src.extraCost.tap)) return null;
        let otherManaUpperBound=Infinity;
        const bonusUpperBound=(s.c1719ManaBonuses||[]).reduce((n,c)=>{const r=c.def.c1719LandMana||{};return n+(r.any||r.fixed&&Object.values(r.fixed).reduce((a,b)=>a+b,0)||1);},0);
        if(bonusUpperBound){
          const future=ordinarySources.slice(nextOrdinaryIdx).concat(converterSources.filter((_,i)=>nextConverterMask&(1n<<BigInt(i))));
          const tapped=new Set(planAcc.filter(step=>step.src?.extraCost?.tap).map(step=>step.src.card));if(s.extraCost.tap)tapped.add(s.card);
          const amounts=new Map();let independent=0;
          for(const source of future){if(source.extraCost?.tap){if(!tapped.has(source.card))amounts.set(source.card,Math.max(amounts.get(source.card)||0,source.optimisticManaOutput||0));}else independent+=source.optimisticManaOutput||0;}
          otherManaUpperBound=Object.values(availablePool.pool).reduce((a,b)=>a+b,0)+independent+[...amounts.values()].reduce((a,b)=>a+b,0);
        }
        for (const optn of s.produce) {
          if(bonusUpperBound&&manaOptionAmount(optn)+bonusUpperBound+otherManaUpperBound<needGen+needPips.filter(p=>!p.includes('PHY')).length)continue;
          const isArtifactAbility = s.card?.zone === 'battlefield' && s.card.is && s.card.is('Artifact') && !(s.m && s.m.viaConvoke);
          const consume = s.rawConsume ? {
            generic: Math.max(0, s.rawConsume.generic -
              (isArtifactAbility && !artifactAbilityUsed ? artifactDiscount : 0)),
            x: s.rawConsume.x || 0,
            pips: s.rawConsume.pips.map(pip => pip.slice()),
          } : null;
          const usedAfter = artifactAbilityUsed || isArtifactAbility;
          const consPips = consume ? consume.pips.map(pip => pip.slice()) : [];
          const consGen = consume ? consume.generic : 0;
          const hasLaterConverter = (nextConverterMask & ~reusableBit) !== 0n;
          const directAllowed = manaRestrictionAllows(this,
            {
              restrict: s.m.restrict, viaConvoke:!!s.m.viaConvoke,
              restrictAbilities: !!s.m.restrictAbilities,
              source: s.card,
            }, forSpell);
          let baseAllocations = sourcePaymentBranches(
            needPips, needGen, optn, !!s.m.coloredOnly, hasLaterConverter||!!s.c1719ManaBonuses?.length, directAllowed, !s.m.viaConvoke&&!!s.card?.cur?.super?.includes('Snow'),!!s.m.viaWaterbendV10);
          if(bonusUpperBound)baseAllocations=baseAllocations.filter(a=>a.generic+a.pips.filter(p=>!p.includes('PHY')).length<=bonusUpperBound+otherManaUpperBound);
          const allocations=MTG.C1719Mana?.allocations(this,s,optn,baseAllocations,sourcePaymentBranches)||baseAllocations;
          for (const allocation of allocations) {
            const baseStep = { src: allocation.c1719BonusChoices?{...s,c1719BonusPlan:allocation.c1719BonusChoices}:s, chosen: optn, consume };
            if (optn.ANY) baseStep.anyColors = allocation.anyColors;
            const consumeContext = { card: s.card, isAbility: true, isMana:true, ability:s.m };
            const paymentBranches = poolCostBranches(availablePool, consPips, consGen, consumeContext);
            for (const payment of paymentBranches) {
              if (payment.remaining.length || payment.generic > 0) continue;
              const step = Object.assign({}, baseStep, { consumePayment: payment.spendTrace || [] });
              const nextPlan = planAcc.concat([step]);
              if (hasResourceSensitiveSources && !resourcesFor(nextPlan)) continue;
              const nextPool = clonePoolState(payment);
              nextPool.meta.push(...(allocation.c1719BonusMeta || []));
              for (const color of COLORS.concat('C')) {
                const excess = allocation.excess[color] || 0;
                nextPool.pool[color] = (nextPool.pool[color] || 0) + excess + (allocation.c1719BonusExcess?.[color]||0);
                if (s.m.coloredOnly && excess) {
                  nextPool.coloredOnly[color] = (nextPool.coloredOnly[color] || 0) + excess;
                }
                // Production retains source receipts for ordinary mana too.
                // Keep converter spending traces consistent with that pool.
                if ((s.m.restrict || !s.m.viaConvoke&&s.card?.cur?.super?.includes('Snow') ||
                  !s.m.viaConvoke&&MTG.oracleRecordManaSpentV86) && excess) {
                  nextPool.meta.push({
                    color, n: excess, restrict: s.m.restrict, viaConvoke:!!s.m.viaConvoke, source: s.card,
                    restrictAbilities: !!s.m.restrictAbilities,
                    coloredOnly: !!s.m.coloredOnly,
                    c13Snow: !s.m.viaConvoke&&!!s.card?.cur?.super?.includes('Snow'),
                    caveManaV83: !s.m.viaConvoke&&!!s.card?.hasSub('Cave'),
                  });
                }
              }
              const result = tryCover(nextOrdinaryIdx, nextConverterMask,
                allocation.pips, allocation.generic, nextPlan, usedAfter, nextPool);
              if (result) return result;
            }
          }
        }
        return null;
      };

      // Converter sources are selected dynamically from the currently payable
      // set. The remaining-mask memo explores arbitrary dependency orders in
      // O(2^n) states without materializing n! source permutations.
      for (let index = 0; index < converterSources.length; index++) {
        const bit = 1n << BigInt(index);
        if (!(converterMask & bit)) continue;
        const source = converterSources[index];
        const result = attemptSource(source, ordinaryIdx,
          source.repeatableFilter ? converterMask : converterMask & ~bit,
          source.repeatableFilter ? bit : 0n);
        if (result) return result;
      }

      if (ordinaryIdx >= ordinarySources.length) {
        const allPhy = needPips.every(pip => pip.includes('PHY'));
        const phyrexianSteps = needPips.map(pip => ({ phyrexianLife: 2, phyrexianPip: pip.slice() }));
        if (allPhy && needGen <= 0 && resourcesFor(planAcc.concat(phyrexianSteps)) && phyrexianLifeAllowed(this,p,planAcc.concat(phyrexianSteps),forSpell)) {
          return { plan: planAcc.concat(phyrexianSteps), pool: availablePool };
        }
        return null;
      }

      // Ordinary sources remain use-first for large-X performance. When a
      // converter remains, one-mana banking branches are ordered first, so a
      // Signet uses one land and preserves other legal direct sources.
      const ordinaryResult = attemptSource(
        ordinarySources[ordinaryIdx], ordinaryIdx + 1, converterMask);
      if (ordinaryResult) return ordinaryResult;
      return tryCover(ordinaryIdx + 1, converterMask, needPips, needGen,
        planAcc, artifactAbilityUsed, availablePool);
    };
    // Prove a complete legal payment with lands first, then add noncreature
    // sources (including Treasure), and only then creatures. Sorting alone is
    // insufficient: a color allocation or a converter can otherwise reach a
    // creature before backtracking to a valid land/artifact payment. Exact
    // manual selections and boolean affordability probes need only one pass.
    const priorities = onlyCards || opts._manaFeasibilityOnly
      ? [Infinity] : [...new Set(sources.map(sourcePriority))];
    if (!priorities.length) priorities.push(0);
    let bestScarcePayment = null;
    for (const priority of priorities) {
      priorityLimits.clear();
      const eligible = sources.filter(source => sourcePriority(source) <= priority);
      const tappedOutput = new Map();
      let independentOutput = 0;
      for (const source of eligible) {
        if (source.extraCost.tap) tappedOutput.set(source.card,
          Math.max(tappedOutput.get(source.card) || 0, source.optimisticManaOutput));
        else independentOutput += source.optimisticManaOutput;
      }
      if (floatingManaUpperBound + independentOutput + [...tappedOutput.values()].reduce((a, b) => a + b, 0) < minimumManaNeeded) continue;
      converterSources = eligible.filter(source => source.rawConsume);
      ordinarySources = eligible.filter(source => !source.rawConsume);
      const fullConverterMask = (1n << BigInt(converterSources.length)) - 1n;
      const findPayment = () => {
        let bestScarceResult = null;
        // One converter budget covers every pool branch and both passes at
        // this priority level. Resetting it per pass let an impossible probe
        // repeat the full 6000-node search dozens of times (multi-second
        // stalls on large mana boards).
        totalNodes = 0;
        for (const branch of unpaid || poolBranches()) {
          // Each branch keeps a small allowance of its own, so a payment that
          // exists only in a late (converter reserve) branch is not starved by
          // misses in the earlier branches.
          branchNodeFloor = totalNodes + 2000 * budgetScale;
          // Prove the ordinary path first; retain the complete converter
          // search for payments needing a filter or a cheaper resource cost.
          let ordinaryOnly = null;
          if (converterSources.length && !onlyCards) {
            nodes = 0;
            seen = new Map();
            ordinaryOnly = tryCover(0, 0n, branch.remaining, branch.generic,
              [], initiallyUsedArtifactAbility, branch);
            // An affordability probe only needs a legal witness; choosing the
            // least destructive payment is reserved for the actual payment.
            if (ordinaryOnly && (opts._manaFeasibilityOnly || !planResourceScore(ordinaryOnly.plan).scarce)) {
              return { plan: ordinaryOnly.plan, usedPool: ordinaryOnly.pool.used };
            }
          }
          nodes = 0;
          seen = new Map();
          const res = tryCover(0, fullConverterMask, branch.remaining, branch.generic,
            [], initiallyUsedArtifactAbility, branch);
          const preferred = preferCheaperResult(res, ordinaryOnly);
          if (!preferred) continue;
          if (opts._manaFeasibilityOnly || !planResourceScore(preferred.plan).scarce) {
            return { plan: preferred.plan, usedPool: preferred.pool.used };
          }
          bestScarceResult = preferCheaperResult(bestScarceResult, preferred);
        }
        return bestScarceResult ? { plan: bestScarceResult.plan, usedPool: bestScarceResult.pool.used } : null;
      };
      let solution = findPayment();
      if (!solution) continue;
      if (!onlyCards && !opts._manaFeasibilityOnly) {
        // Needing one creature for a missing color does not justify tapping
        // extra creatures for generic mana. Limit usage of later source groups
        // and retry alternate color/converter allocations, preserving
        // the last proven legal plan if the bounded search finds no improvement.
        // A legal plan exists, so each improvement attempt is optional: skip a
        // limit whose optimistic total cannot reach the cost, and give the rest
        // a fifth of the budget. Proving a tight payment impossible with the
        // full budget took seconds per attempt on large rock and filter boards.
        const limitedUpperBound = (rank, limit) => {
          const early = new Map(), late = new Map();
          for (const source of eligible) {
            const net = Math.max(0, Number(source.optimisticNetManaOutput) || 0);
            // A card taps once (a Chromatic Lantern land offers two {T}
            // abilities); its other mana abilities may add up.
            const group = sourcePriority(source) < rank ? early : late, key = source.card || source;
            const row = group.get(key) || { tap: 0, other: 0 };
            if (source.extraCost && source.extraCost.tap) row.tap = Math.max(row.tap, net);
            else row.other += net;
            group.set(key, row);
          }
          const amounts = group => [...group.values()].map(row => row.tap + row.other);
          const sum = list => list.reduce((total, amount) => total + amount, 0);
          return floatingManaUpperBound + sum(amounts(early)) + sum(amounts(late).sort((a, b) => b - a).slice(0, limit));
        };
        for (let rank = priority; rank > 0; rank--) {
          if (!eligible.some(source => sourcePriority(source) < rank)) continue;
          let count = priorityUsage(solution.plan, rank);
          while (count > (rank === priority ? 1 : 0)) {
            if (limitedUpperBound(rank, count - 1) < minimumManaNeeded) break;
            priorityLimits.set(rank, count - 1);
            budgetScale = 0.2;
            let better;
            try { better = findPayment(); } finally { budgetScale = 1; }
            if (!better) break;
            solution = better;
            count = priorityUsage(solution.plan, rank);
          }
          priorityLimits.set(rank, count);
        }
      }
      const resources = planResourceScore(solution.plan);
      solution.manaSourcesV66=sources;
      if (onlyCards || opts._manaFeasibilityOnly || !resources.scarce) return solution;
      // Preserving artifacts/creatures is useful, but not at the expense of
      // life or sacrificed resources when a later source group pays for free.
      // Retain the earlier group on equal costs so the normal tap preference
      // still applies when every legal payment consumes scarce resources.
      const prior = bestScarcePayment && planResourceScore(bestScarcePayment.plan);
      if (!prior || resources.life < prior.life ||
          resources.life === prior.life && resources.destructive < prior.destructive) bestScarcePayment = solution;
    }
    return bestScarcePayment;
  };

  G.canPayMana = function (p, cost, forSpell, opts) {
    return !!this.manaSolve(p, cost, forSpell, { ...opts, _manaFeasibilityOnly: true });
  };

  G.manualManaSelectionSolution = function (p, cost, forSpell, cards, opts = {}) {
    const selected = [...new Set((cards || []).filter(Boolean))];
    const available = new Set(this.manaSources(p, forSpell, { includeRestricted: true })
      .filter(source => !opts.excludeCards || !opts.excludeCards.includes(source.card))
      .map(source => source.card));
    if (selected.some(card => !available.has(card))) return null;
    const sol = this.manaSolve(p, cost, forSpell, Object.assign({}, opts, { onlyCards: selected }));
    if (!sol) return null;
    const used = new Set(sol.plan.filter(step => step.src).map(step => step.src.card));
    if (used.size !== selected.length || selected.some(card => !used.has(card))) return null;
    return sol;
  };

  G.payMana = async function (p, cost, forSpell, opts = {}) {
    const solveOpts = Object.assign({}, opts);
    const announced = { hybrid: [], phyrexian: [], twoBridge: [] };
    if (!p.isAI && p.controller && cost && cost.pips && cost.pips.length) {
      let hybridIndex = 0;
      let phyrexianIndex = 0;
      let twoBridgeIndex = 0;
      const decideMode = async (kind, index, pip, candidates, labels) => {
        const legal = candidates.filter(candidate => {
          const trial = Object.assign({}, solveOpts, {
            hybridChoices: announced.hybrid.slice(),
            phyrexianChoices: announced.phyrexian.slice(),
            twoBridgeChoices: announced.twoBridge.slice(),
          });
          if (kind === 'hybrid') trial.hybridChoices[index] = candidate;
          else if (kind === 'phyrexian') trial.phyrexianChoices[index] = candidate;
          else trial.twoBridgeChoices[index] = candidate;
          return !!this.manaSolve(p, cost, forSpell, trial);
        });
        if (!legal.length) return null;
        if (legal.length === 1) return legal[0];
        const color = pip.find(part => COLORS.includes(part));
        const symbol = kind === 'phyrexian'
          ? `{${pip.filter(part=>COLORS.includes(part)).join('/')}/P}`
          : kind === 'twoBridge'
            ? `{2/${color}}`
            : `{${pip.join('/')}}`;
        const selected = await p.controller.decide(this, {
          type: 'chooseOption',
          player: p,
          prompt: `${forSpell && forSpell.card ? forSpell.card.name : 'Payment'}: choose how to pay ${symbol}`,
          options: legal.map(candidate => ({
            key: candidate,
            label: labels[candidate] || candidate,
          })),
          aiHint: { kind: 'alternativeManaPayment', symbol, paymentKind: kind },
        });
        return legal.includes(selected) ? selected : legal[0];
      };
      for (const pip of cost.pips) {
        if (pip.includes('TWO')) {
          const color = pip.find(symbol => COLORS.includes(symbol));
          const choice = await decideMode('twoBridge', twoBridgeIndex, pip, ['color', 'generic'], {
            color: `Pay {${color}}`, generic: 'Pay {2}',
          });
          if (choice) announced.twoBridge[twoBridgeIndex] = choice;
          twoBridgeIndex++;
        } else if (pip.includes('PHY')) {
          const colors = pip.filter(symbol => COLORS.includes(symbol));
          const choice = await decideMode('phyrexian', phyrexianIndex, pip, colors.concat('life'), {
            ...Object.fromEntries(colors.map(color=>[color,`Pay {${color}}`])), life: 'Pay 2 life',
          });
          if (choice) announced.phyrexian[phyrexianIndex] = choice;
          phyrexianIndex++;
        } else if (pip.length > 1 && pip.every(symbol => COLORS.includes(symbol))) {
          const labels = Object.fromEntries(pip.map(color => [color, `Pay {${color}}`]));
          const choice = await decideMode('hybrid', hybridIndex, pip, pip.slice(), labels);
          if (choice) announced.hybrid[hybridIndex] = choice;
          hybridIndex++;
        }
      }
      solveOpts.hybridChoices = announced.hybrid;
      solveOpts.phyrexianChoices = announced.phyrexian;
      solveOpts.twoBridgeChoices = announced.twoBridge;
    }
    let sol = this.manaSolve(p, cost, forSpell, solveOpts);
    if (!sol) return false;
    // Human manual mode applies to every mana payment, including abilities
    // and source activation fees. Existing pool mana is spent first; zero
    // costs and payments funded entirely from the pool need no source picker.
    if ((p.manualMana || opts.manualMana) && !p.isAI && sol.plan.some(step => step.src)) {
      const allSources = this.manaSources(p, forSpell, { includeRestricted: true })
        .filter(source => !opts.excludeCards || !opts.excludeCards.includes(source.card));
      const candidates = [...new Set(allSources.map(source => source.card))];
      const suggested = [...new Set(sol.plan.filter(step => step.src).map(step => step.src.card))];
      const choice = await p.controller.decide(this, {
        type: 'chooseManaSources', player: p, cost, forSpell, opts: solveOpts,
        candidates, sources: allSources, suggested,
        prompt: `${forSpell && forSpell.card ? forSpell.card.name : 'Payment'}: choose mana sources`,
      });
      if (!(choice && choice.auto)) {
        const cards = Array.isArray(choice) ? choice : choice && choice.cards;
        const manual = this.manualManaSelectionSolution(p, cost, forSpell, cards, solveOpts);
        if (!manual) {
          this.lg(`${forSpell && forSpell.card ? forSpell.card.name : 'Spell'}: the selected mana sources cannot pay the cost.`);
          return false;
        }
        sol = manual;
      }
    }
    const paidCost = sol.effectiveCost || cost;
    // activate sources: plain producers first, converters (which consume mana) last.
    // Sva produkcija ulazi u pool; na kraju se CIJELA cijena skida iz poola.
    const plannedSteps = sol.plan.slice();
    // Validate all shared activation resources before tapping, milling,
    // sacrificing, spending life, or changing the pool. This keeps a failed
    // payment observationally atomic and gives each source a distinct sacrifice.
    const suggestedResources = manaActivationResourcePlan(this, p, plannedSteps, undefined, opts.protectedSacrifices, opts.excludeCards, opts.reservedCounters, opts.reservedMill, opts);
    if (!suggestedResources) return false;
    const activationResources = await chooseManaActivationResources(this, p, plannedSteps, suggestedResources, opts.protectedSacrifices, opts.excludeCards, opts.reservedCounters, opts.reservedMill, opts);
    if (!activationResources) return false;
    if(activationResources.changedManaProductionV66){
      if((opts.manaReplacementRetriesV66||0)>=(sol.manaSourcesV66?.length||0)+1)return false;
      const plansBySource=activationResources.orderedSteps.filter(step=>step.src&&!step.src.virtual);
      const manaSources=(sol.manaSourcesV66||[]).map(source=>{
        const step=plansBySource.find(row=>row.src.card===source.card&&row.src.m===source.m&&row.src.grantedBy===source.grantedBy&&row.src.fromV20===source.fromV20);
        if(!step)return source;
        const plan=activationResources.manaReplacementPlansV66.get(step),donors=activationResources.assignments.get(step)||[],taps=activationResources.tapAssignments?.get(step)||[];
        const extraCost={...source.extraCost};
        if(donors.length&&(extraCost.sac||extraCost.sacType)){
          extraCost.sac=(game,card)=>donors.includes(card);extraCost.sacN=donors.length;delete extraCost.sacType;
        }
        if(extraCost.tapPermanents&&taps.length)extraCost.tapPermanents={...extraCost.tapPermanents,filter:(game,card)=>taps.includes(card)};
        return {...source,extraCost,produce:plan?.production?[plan.production]:source.produce,oracleManaPreparedPlanV66:plan,
          ...(activationResources.manaBonusSourcesV66.has(step)?{c1719ManaBonuses:activationResources.manaBonusSourcesV66.get(step)}:{})};
      });
      return this.payMana(p,cost,forSpell,{...opts,manaSourcesV66:manaSources,manaReplacementRetriesV66:(opts.manaReplacementRetriesV66||0)+1});
    }
    const steps = activationResources.orderedSteps;
    if(!manaLifePaymentAllowedV92(this,p,steps,opts,activationResources))return false;
    if(!phyrexianLifeAllowed(this,p,steps,forSpell))return false;
    if(steps.reduce((sum,step)=>sum+(step.src?.extraCost?.energy||0),0)>(p.counters?.energy||0)-(opts.reservedEnergy||0))return false;
    const genTotal0 = Math.max(0, paidCost.generic + (opts.xVal || 0) * (paidCost.x || 0) - (paidCost.xReduction || 0));
    const payPips = paidCost.pips.map(pip => pip.slice());
    const samePip = (left, right) => left.length === right.length && left.every((part, index) => part === right[index]);
    for (const step of steps.filter(candidate => candidate.phyrexianLife)) {
      const index = payPips.findIndex(pip => samePip(pip, step.phyrexianPip || []));
      // A solver result must identify the exact printed/effective Phyrexian
      // symbol paid with life. Failing closed here prevents a partial payment
      // from tapping sources or losing life against the wrong remaining pip.
      if (index < 0) return false;
      payPips.splice(index, 1);
    }
    const needColors = payPips.map(pp => pp.find(c => COLORS.includes(c))).filter(Boolean);
    const commitPaymentV20 = async () => {
      if(opts.validateExtraV20&&!opts.validateExtraV20())return false;
      if(steps.some(step=>step.src&&!MTG.oracleManaAbilityAllowedV66(this,p,step.src)))return false;
      if([...activationResources.manaReplacementPlansV66.values()].some(plan=>plan?.valid&&!plan.valid()))return false;
    let phyPaidWithLife = 0,phyLifePaymentChoicesV92=0;
    for (const step of steps) {
      if(step.phyrexianLife){const receipt=await this.payLifeV92(p,step.phyrexianLife,{source:forSpell?.card,isMana:!!forSpell?.isMana,isAbility:!!forSpell?.isAbility,isSpell:!!forSpell?.card&&!forSpell?.isAbility,reason:'phyrexian'});if(!receipt)return false;phyLifePaymentChoicesV92++;if(receipt.lifePaid>0)phyPaidWithLife++;continue;}
      if (step.consume) {
        const consumeContext = { card: step.src.card, isAbility: true, isMana:true, ability:step.src.m };
        const exact = step.consumePayment || [];
        for (const unit of exact) {
          if (!spendTracedPoolUnit(this, p, unit, consumeContext)) return false;
        }
      }
      const plannedColors = step.anyColors && step.anyColors.length ? step.anyColors.slice() : needColors;
      const preparedCost = { v20ManaRows:activationResources.v20ManaAssignments?.get(step), pomExiles:activationResources.pomExileAssignments?.get(step), sacrificeTargets: activationResources.assignments.get(step) || [],
        tapTargets: (activationResources.tapAssignments || new Map()).get(step) || [],manaReplacementPreparedV66:true,
        manaReplacementPlanV66:activationResources.manaReplacementPlansV66.get(step) };
      if (await this.activateManaSource(p, step.src, step.chosen, forSpell, plannedColors, false, preparedCost) === false) return false;
    }
    // deduct the full cost from pool (pre-existing pool + fresh production)
    const genTotal = genTotal0;
    this._payColors = new Set(); // sunburst/converge praćenje boja
    this._payColorCounts = {};
    if (this.deductPool(p, { generic: genTotal, pips: payPips }, forSpell) === false) return false;
    if (forSpell && forSpell.card) forSpell.card.meta._payColors = [...this._payColors];
    if(forSpell)forSpell.paymentColorCounts={...this._payColorCounts};
    if (forSpell) forSpell.phyrexianLifePaid = phyPaidWithLife;
    if (forSpell) forSpell.alternativeManaChoices = announced;
    // spent tracking for expend
    // Convoke and Phyrexian life pay a portion of the total cost without
    // spending mana.  Effects such as Kurbis and expend care about the mana
    // actually spent, not the spell's final total cost.
    const convoked = forSpell && forSpell.convokedCards ? forSpell.convokedCards.length : 0;
    const total = Math.max(0, genTotal + paidCost.pips.length - phyLifePaymentChoicesV92 - convoked);
    if (forSpell) forSpell.manaSpent = total;
    if (opts.isSpell) await this.trackSpentOnSpell(p, total);
    this.note('mana', { p });
    return true;
    };
    if(opts.prepareOnlyV20){
      const cards=[...new Set(steps.flatMap(step=>[step.src?.card,...(activationResources.assignments.get(step)||[]),...(activationResources.tapAssignments?.get(step)||[]),...(activationResources.v20ManaAssignments?.get(step)||[]).map(row=>row.card)]).filter(Boolean))];
      const snapshot=cards.map(card=>({card,version:card.zoneVersion,zone:card.zone,tapped:card.tapped,ctrl:card.ctrl,counters:JSON.stringify(card.counters)})),pool=JSON.stringify(p.pool),life=p.life,libraryV92=p.library.map(c=>c.iid+':'+c.zoneVersion).join('|');
      const valid=()=>pool===JSON.stringify(p.pool)&&life===p.life&&libraryV92===p.library.map(c=>c.iid+':'+c.zoneVersion).join('|')&&manaLifePaymentAllowedV92(this,p,steps,opts,activationResources)&&snapshot.every(r=>r.card.zoneVersion===r.version&&r.card.zone===r.zone&&r.card.tapped===r.tapped&&r.card.ctrl===r.ctrl&&JSON.stringify(r.card.counters)===r.counters);
      return {valid,hasManaActivationsV67:steps.some(step=>step.src&&!step.src.virtual),commit:()=>valid()?commitPaymentV20():Promise.resolve(false)};
    }
    return commitPaymentV20();
  };

  G.activateManaSource = async function (p, s, chosen, forSpell, needColors, skipMark, preparedCost) {
    const plannedAnyGroup = chosen?.anyColorGroupV59 ?? 1;
    if (chosen?.anyColorGroupV59 !== undefined && (chosen.ANY !== true ||
        !Number.isSafeInteger(plannedAnyGroup) || plannedAnyGroup < 1 ||
        !Number.isSafeInteger(chosen.n) || chosen.n < 0 || chosen.n % plannedAnyGroup)) return false;
    if (s.virtual === 'channel') {
      const amount = Math.max(0, Number(chosen && chosen.C) || 0);
      if(!amount||p.channelUntilTurn!==this.turnNo||!this.canPayLife(p,amount))return false;
      if(!await this.payLifeV92(p,amount,{source:p.channelSource,isMana:true,isAbility:true,reason:'Channel'}))return false;
      p.pool.C = (p.pool.C || 0) + amount;
      this.note('mana', { p });
      return true;
    }
    const c = s.card;
    // A grant with discrete options (e.g. two mana of one color) must
    // match a printed choice. Check again against the current grant before
    // committing costs. Flexible ANY choices use the color prompt below.
    const validGrant = row => row.produce.some(option => option.ANY || option === chosen ||
      (!chosen?.ANY && ['W','U','B','R','G','C'].every(color => (option[color] ?? 0) === (chosen?.[color] ?? 0))));
    if (s.grantedBy && !validGrant(s)) return false;
    const sourceZoneVersion=c.zoneVersion,sourceZone=c.zone,granterVersion=s.grantedBy?.zoneVersion;
    const originalExtraMana=!s.grantedBy&&!s.fromV20&&(s.oracleExtraManaV67===true||(c.cur?.extraMana||[]).includes(s.m));
    const sameManaDescriptor=(left,right)=>{
      if(left===right)return true;
      if(!left||!right||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right))return false;
      if(!Array.isArray(left)&&(Object.getPrototypeOf(left)!==Object.prototype&&Object.getPrototypeOf(left)!==null||
        Object.getPrototypeOf(right)!==Object.prototype&&Object.getPrototypeOf(right)!==null))return false;
      const keys=Object.keys(left),other=Object.keys(right);
      return keys.length===other.length&&keys.every(key=>Object.hasOwn(right,key)&&sameManaDescriptor(left[key],right[key]));
    };
    const preparedSacrificeVersions=new Map((preparedCost?.sacrificeTargets||[]).map(card=>[card,card.zoneVersion]));
    const preparedTapVersions=new Map((preparedCost?.tapTargets||[]).map(card=>[card,card.zoneVersion]));
    if(!MTG.oracleManaActivationControllerV66(this,p,s))return false;
    if(!MTG.oracleManaAbilityAllowedV66(this,p,s))return false;
    if(s.m.handRevealV20&&(!preparedCost?.handPlanV20||!MTG.OracleV20Costs.validateHandMana(this,p,s,preparedCost.handPlanV20)))return false;
    if(s.m.activationPaymentV20&&(!preparedCost?.activationCtxV20||!MTG.OracleV20Costs.validateActivation(preparedCost.activationCtxV20,s.extraCost)))return false;
    const cost = s.extraCost;
    const v20ManaRows=MTG.OracleV20Costs?await MTG.OracleV20Costs.prepare(this,p,s,preparedCost?.v20ManaRows):[];
    if(!v20ManaRows)return false;
    // Recalculation can regenerate a granted descriptor. Refresh its printed
    // cost decoration before comparing it with the previously selected one.
    if(originalExtraMana)this.manaSources(p,forSpell,{includeRestricted:true});
    if(c.cur?.activationDisabled&&!s.m?.viaConvoke||c.cur?.abilitiesDisabled&&!s.m?.viaConvoke&&!s.grantedBy&&
      !(c.cur.extraMana||[]).some(m=>m===s.m||originalExtraMana&&sameManaDescriptor(m,s.m)))return false;
    if(s.grantedBy&&(s.grantedBy.cur?.abilitiesDisabled||c.cur?.oracleAbilityLossTimestamp>s.grantedBy.timestamp))return false;
    const pomManaRows=MTG.POM?await MTG.POM.prepareMana(this,p,s,preparedCost):[];if(!pomManaRows)return false;
    const removeManaCount=cost.removeManaCounters?manaOptionAmount(chosen)-(cost.removeManaCounters.baseV18||0):0;
    if(cost.removeManaCounters&&(!Number.isInteger(removeManaCount)||removeManaCount<0||
      removeManaCount>(c.counters[cost.removeManaCounters.kind]||0)))return false;
    if(cost.counter&&!this.canPutCountersV18(c,cost.counter))return false;
    if (cost.mill && p.library.length < cost.mill) return false;
    if(cost.topHandV56&&p.hand.length<cost.topHandV56)return false;
    if(cost.energy&&(p.counters?.energy||0)<cost.energy)return false;
    let sacrificeTargets = preparedCost && Array.isArray(preparedCost.sacrificeTargets)
      ? preparedCost.sacrificeTargets.slice() : [];
    const sacrificeVersions=preparedSacrificeVersions;
    if ((!preparedCost || preparedCost.v20Only) && cost.sac) {
      const need = cost.sacN || 1;
      const pool = this.bf().filter(x => x.ctrl === p && cost.sac(this, x, c, p) && this.canSacrificeCost(x));
      if (pool.length < need) return false;
      for(const card of pool)if(!sacrificeVersions.has(card))sacrificeVersions.set(card,card.zoneVersion);
      sacrificeTargets = await p.controller.decide(this, {
        type: 'chooseCards', from: pool, min: need, max: need,
        prompt: `${c.name}: žrtvuj ${need} permanent${need === 1 ? '' : 'a'} za manu`,
        aiHint: { kind: 'sacCost', src: c },
      });
      if (!Array.isArray(sacrificeTargets) || sacrificeTargets.length !== need ||
        sacrificeTargets.some(card => !pool.includes(card))) return false;
    }
    if ((!preparedCost || preparedCost.v20Only) && cost.sacType) {
      const pool = this.bf().filter(x => x.ctrl === p && x !== c && x.hasSub(cost.sacType) && this.canSacrificeCost(x));
      if (!pool.length) return false;
      for(const card of pool)if(!sacrificeVersions.has(card))sacrificeVersions.set(card,card.zoneVersion);
      let selected = [pool[0]];
      if (p.controller) {
        const answer = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: 1, max: 1,
          prompt: `${c.name}: sacrifice a ${cost.sacType} for mana`,
          aiHint: { kind: 'sacCost', src: c },
        });
        selected = Array.isArray(answer) ? answer : [];
      }
      if (selected.length !== 1 || !pool.includes(selected[0])) return false;
      sacrificeTargets.push(selected[0]);
    }
    const expectedSacrifices = (cost.sac ? Math.max(1, Number(cost.sacN) || 1) : 0) + (cost.sacType ? 1 : 0);
    if (preparedCost && !preparedCost.v20Only && (sacrificeTargets.length !== expectedSacrifices ||
      new Set(sacrificeTargets).size !== sacrificeTargets.length ||
      sacrificeTargets.some(card => card.zone !== 'battlefield' || card.ctrl !== p || !this.canSacrificeCost(card)))) return false;
    // A source that is already tapped can no longer pay its own tap cost: the
    // payment fails instead of producing mana for free.
    if (cost.tap && c.tapped) return false;
    let tapCostTargets = [];
    const tapVersions=preparedTapVersions;
    if (cost.tapPermanents) {
      const need = Math.max(1, Number(cost.tapPermanents.n) || 1);
      const pool = this.bf().filter(x => x.ctrl === p && !x.tapped && (!cost.tap || x !== c) &&
        cost.tapPermanents.filter(this, x, c, p));
      // Inside a mana payment the targets were reserved with the rest of the
      // plan; a standalone activation still asks for them.
      const planned = (preparedCost && preparedCost.tapTargets || []).filter(card => pool.includes(card));
      if (planned.length === need) tapCostTargets = planned.slice();
      else {
        if (preparedCost && preparedCost.tapTargets) return false;
        if (pool.length < need) return false;
        for(const card of pool)tapVersions.set(card,card.zoneVersion);
        const answer = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: need, max: need,
          prompt: `${c.name}: tap ${need} ${U.plural(need, 'permanent', 'permanenta')} for mana`,
          aiHint: { kind: 'tapCost', src: c },
        });
        tapCostTargets = Array.isArray(answer) ? answer : [];
      }
      if (tapCostTargets.length !== need || new Set(tapCostTargets).size !== tapCostTargets.length ||
        tapCostTargets.some(card => !pool.includes(card))) return false;
    }
    const manaReplacementPlan=preparedCost?.manaReplacementPreparedV66?preparedCost.manaReplacementPlanV66:
      await MTG.oraclePrepareManaReplacementV66?.(this,p,s,chosen,{sacrificeTargets,tapTargets:tapCostTargets,
        excludedReplacementCards:sacrificeTargets.concat(cost.sacSelf||cost.exileSelf?[c]:[])});
    if(manaReplacementPlan===false||manaReplacementPlan?.valid&&!manaReplacementPlan.valid())return false;
    // Announce each original ANY color before any activation cost is paid.
    // Replacement multipliers may change after sacrifice costs; the selected
    // base colors still apply to the eventual groups of produced mana.
    const originalAnyColors=chosen.ANY&&plannedAnyGroup>1&&needColors
      ?needColors.filter((_,index)=>index%plannedAnyGroup===0):[...(needColors||[])];
    const announcedAnyColors=[],predictedProduction=manaReplacementPlan?.production||chosen;
    const announcementProduction=!predictedProduction.ANY&&manaReplacementPlan?.raw?.ANY&&
      preparedCost?.manualManaFeeV67?.hasManaActivationsV67?manaReplacementPlan.raw:predictedProduction;
    if(announcementProduction.ANY){
      const n=announcementProduction.n??1,group=announcementProduction.anyColorGroupV59??1;
      if(!Number.isSafeInteger(group)||group<1||!Number.isSafeInteger(n)||n<0||n%group)return false;
      for(let i=0;i<n;i+=group){
        let col=originalAnyColors.shift();
        if(!col)col=await p.controller.decide(this,{
          type:'chooseOption',prompt:`${c.name}: koja boja mane?`,
          options:COLORS.map(x=>({key:x,label:x})),aiHint:{kind:'manaColor',forSpell},
        });
        if(!COLORS.includes(col))return false;
        announcedAnyColors.push(col);
      }
    }
    const activationStillLegal=()=>{
      if(c.zoneVersion!==sourceZoneVersion||c.zone!==sourceZone||c.phasedOut||
        !MTG.oracleManaActivationControllerV66(this,p,s)||!MTG.oracleManaAbilityAllowedV66(this,p,s))return false;
      if(s.grantedBy&&(s.grantedBy.zoneVersion!==granterVersion||s.grantedBy.zone!=='battlefield'||
        s.grantedBy.phasedOut||s.grantedBy.cur?.abilitiesDisabled))return false;
      // Fresh native descriptors establish that the printed/granted ability
      // still belongs to this object and its condition and tap costs are legal.
      if(!this.manaSources(p,forSpell,{includeRestricted:true}).some(row=>row.card===c&&row.grantedBy===s.grantedBy&&
        row.fromV20===s.fromV20&&(s.m?.viaConvoke?row.m?.viaConvoke&&!!row.m.viaWaterbendV10===!!s.m.viaWaterbendV10:
          s.grantedBy?validGrant(row):row.m===s.m||originalExtraMana&&sameManaDescriptor(row.m,s.m))))return false;
      if(MTG.OracleV20Costs&&!MTG.OracleV20Costs.valid(this,p,s,v20ManaRows))return false;
      if(s.m.handRevealV20&&!MTG.OracleV20Costs.validateHandMana(this,p,s,preparedCost.handPlanV20))return false;
      if(s.m.activationPaymentV20&&!MTG.OracleV20Costs.validateActivation(preparedCost.activationCtxV20,cost))return false;
      if(pomManaRows.some(row=>!MTG.POM.current(row)||row.card.owner!==p||row.card.zone!=='graveyard'))return false;
      if(cost.tap&&c.tapped||cost.sacSelf&&!this.canSacrificeCost(c)||cost.rmCounter&&
        (c.counters[cost.rmCounter.kind||cost.rmCounter]||0)<(cost.rmCounter.n||1))return false;
      if(!manaLifePaymentAllowedV92(this,p,[{src:s,chosen}])||cost.mill&&p.library.length<cost.mill||cost.topHandV56&&p.hand.length<cost.topHandV56||
        cost.energy&&(p.counters?.energy||0)<cost.energy||cost.counter&&!this.canPutCountersV18(c,cost.counter)||
        cost.removeManaCounters&&(c.counters[cost.removeManaCounters.kind]||0)<removeManaCount)return false;
      if(sacrificeTargets.length!==expectedSacrifices||new Set(sacrificeTargets).size!==sacrificeTargets.length||
        sacrificeTargets.some((card,index)=>card.zone!=='battlefield'||card.phasedOut||card.ctrl!==p||
          card.zoneVersion!==sacrificeVersions.get(card)||!this.canSacrificeCost(card)||
          (index<(cost.sac?Math.max(1,Number(cost.sacN)||1):0)?!cost.sac(this,card,c,p):card===c||!card.hasSub(cost.sacType))))return false;
      if(tapCostTargets.some(card=>card.zone!=='battlefield'||card.phasedOut||card.ctrl!==p||card.tapped||
        card.zoneVersion!==tapVersions.get(card)||cost.tap&&card===c||!cost.tapPermanents.filter(this,card,c,p)))return false;
      return !manaReplacementPlan?.valid||manaReplacementPlan.valid();
    };
    if(!activationStillLegal())return false;
    const activationSourceSnapshotV44=!s.m?.viaConvoke?this.snapshot(c):null;
    const sourceWasArtifact = c.is('Artifact');
    const snowSource=!s.m?.viaConvoke&&!!c.cur?.super?.includes('Snow');
    const sourceCreatureV20=!s.m?.viaConvoke&&c.is('Creature');
    const producedRestrictionV20=s.m.freezeRestrictV20?.(this,c)||s.m.restrict;
    const c1719ManaHooks=c&&cost.tap&&!s.m?.viaConvoke?MTG.C1719Mana?.hooks(this,c,p)||[]:[];
    const manualManaFee=preparedCost?.manualManaFeeV67;
    if(manualManaFee&&(!manualManaFee.valid()||!await manualManaFee.commit()))return false;
    if(MTG.OracleV20Costs&&(v20ManaRows.length||cost.untapSelf)&&!await MTG.OracleV20Costs.commit(this,p,s,v20ManaRows))return false;
    if(s.m.activationPaymentV20&&!await MTG.OracleV20Costs.commitActivation(preparedCost.activationCtxV20,cost))return false;
    if(cost.energy&&!MTG.OracleV8Energy.spend(this,p,cost.energy,c))return false;
    if (!skipMark) this.markAbilityActivated(p, c, s.m && s.m.viaConvoke, {sourceZone, sourceWasArtifact});
    for (const card of tapCostTargets) this.tap(card);
    if (cost.tap) this.tap(c);
    if (cost.exertSelf) {
      if (!cost.tap || c.zone !== 'battlefield') return false;
      if(!await MTG.OracleV8Exert.exert(this,p,c))return false;
    }
    if(cost.life&&!await this.payLifeV92(p,cost.life,{source:c,isMana:true,isAbility:true,reason:'mana'}))return false;
    if (cost.mill) await this.mill(p, cost.mill);
    if (cost.sacSelf) await this.sacrifice(p, c);
    if (cost.exileSelf) await this.move(c,'exile',{noCmdReplace:true});
    if (sacrificeTargets.length) await this.sacrificeMany(p, sacrificeTargets);
    if (cost.sacSelf && c.hasSub('Treasure') && forSpell) forSpell.treasureUsed = true;
    if (c.is('Artifact') && forSpell && !s.m.viaConvoke) {
      const amount = chosen.ANY ? (chosen.n ?? 1) : Object.entries(chosen)
        .filter(([key]) => key !== 'n').reduce((sum, [, value]) => sum + (Number(value) || 0), 0);
      forSpell.artifactManaSpent = (forSpell.artifactManaSpent || 0) + amount;
    }
    if (s.m.viaConvoke && forSpell) {
      forSpell.convokedCards = forSpell.convokedCards || [];
      if (!forSpell.convokedCards.includes(c)) forSpell.convokedCards.push(c);
    }
    if (cost.counter === '-1/-1') await this.addM1(c, 1, p, true, {effect:false});
    else if (cost.counter) {if(this.putCountersV91)await this.putCountersV91(c,cost.counter,1,{by:p,effect:false,silent:true});else this.addCounters(c,cost.counter,1,true,p);}
    if (cost.rmCounter) this.removeCounters(c, cost.rmCounter.kind || cost.rmCounter, cost.rmCounter.n || 1);
    if (cost.removeManaCounters && removeManaCount) this.removeCounters(c, cost.removeManaCounters.kind, removeManaCount);
    if (s.m.oncePerTurn) c.meta['_mana_' + (s.m.key || 0)] = this.turnNo;
    if(!s.m?.viaConvoke)await this.emit('abilityActivated',{player:p,card:c,isMana:true,ability:{...s.m,cost},sourceZoneVersionV44:sourceZoneVersion,sourceSnapshotV44:activationSourceSnapshotV44});
    if(s.m.c21Donation&&!forSpell){await MTG.C21Rules.donateMana(this,c,p,s.m.c21Donation);return true;}
    if(preparedCost?.handPlanV20?.rows.length)await this.revealToHuman({cards:preparedCost.handPlanV20.rows.map(r=>r.card),ctrl:p,source:c,kind:'reveal',includeLands:true});
    if (s.m.onProduce) await s.m.onProduce(this, c, p, chosen, forSpell);
    const orderedProduction=await MTG.oracleProduceManaReplacementV66?.(this,p,c,chosen,{source:s,sourceSnapshot:activationSourceSnapshotV44,plan:manaReplacementPlan});
    if(orderedProduction!==undefined)chosen=orderedProduction;
    else{const productionReplacement=this.oracleManaProductionV59?.(p,c,[chosen],{phase:'produce',source:s,sourceSnapshot:activationSourceSnapshotV44});
      if(productionReplacement)chosen=productionReplacement.produce[0];}
    const actualProduced = {};
    if (chosen.ANY) {
      const n = chosen.n ?? 1;
      const group = chosen.anyColorGroupV59 ?? 1;
      if (!Number.isSafeInteger(group) || group < 1 || !Number.isSafeInteger(n) || n < 0 || n % group) return false;
      for (let i = 0; i < n; i += group) {
        const col = announcedAnyColors.shift();
        if (!COLORS.includes(col)) return false;
        p.pool[col] = (p.pool[col] || 0) + group;
        if (s.m.coloredOnly) p.coloredOnlyPool[col] = (p.coloredOnlyPool[col] || 0) + group;
        actualProduced[col] = (actualProduced[col] || 0) + group;
      }
    } else {
      for (const col of Object.keys(chosen)) {
        if (col === 'n') continue;
        p.pool[col] = (p.pool[col] || 0) + chosen[col];
        if (s.m.coloredOnly) p.coloredOnlyPool[col] = (p.coloredOnlyPool[col] || 0) + chosen[col];
        actualProduced[col] = (actualProduced[col] || 0) + chosen[col];
      }
    }
    if (s.m.restrict||s.m.retainManaV11||s.m.pomCopyMana||s.m.cslHasteMana||s.m.spentRiderV20||sourceCreatureV20||snowSource||c.hasSub('Desert')||c.hasSub('Treasure')||!s.m.viaConvoke&&c.hasSub('Cave')||s.m.viaConvoke&&forSpell?.card?.def.oracleManaXColorsV20||!s.m.viaConvoke&&MTG.oracleRecordManaSpentV86) {
      p.poolMeta = p.poolMeta || [];
      for (const [color, n] of Object.entries(actualProduced)) {
        if (!(Number(n) > 0)) continue;
        p.poolMeta.push({
          color, n, restrict: producedRestrictionV20, source: c, viaConvoke:!!s.m.viaConvoke, c21Goggles:!!s.m.c21Goggles, cdkBiophagus:!!s.m.cdkBiophagus, pomCopyMana:!!s.m.pomCopyMana,cslHasteMana:s.m.cslHasteMana||false,pomDesertMana:c.hasSub('Desert'),pomTreasureMana:c.hasSub('Treasure'),
          c13Snow: snowSource,oracleManaRiderV20:s.m.spentRiderV20,oracleManaRiderVersionV20:sourceZoneVersion,oracleManaCreatureV20:sourceCreatureV20,
          caveManaV83: !s.m.viaConvoke && !!activationSourceSnapshotV44?.subtypes?.includes('Cave'),
          ...(!s.m.viaConvoke ? {oracleManaOriginV86:{iid:c.iid,version:sourceZoneVersion,name:activationSourceSnapshotV44?.name||c.name,controller:p.idx,snapshot:activationSourceSnapshotV44}} : {}),
          ...(s.m.viaConvoke&&forSpell?.card?.def.oracleManaXColorsV20?{oracleConvokeV80:true}:{}),
          opalPalace: !!s.m.opalPalace,
          restrictAbilities: !!s.m.restrictAbilities,
          coloredOnly: !!s.m.coloredOnly, persist: s.m.retainManaV11 || !!s.m.persist,
        });
      }
    }
    if(!s.m?.viaConvoke)await this.emit('manaProducedV91',{card:c,player:p,produced:actualProduced,sourceZoneVersion,isMana:true,viaConvoke:false});
    if(pomManaRows.length)await this.moveGraveyardBatch(pomManaRows.map(r=>r.card),'exile');
    if(s.m.afterProduce)await s.m.afterProduce(this,c,p,sourceZoneVersion);
    if(c1719ManaHooks.length)await MTG.C1719Mana.add(this,c,p,actualProduced,s,c1719ManaHooks.filter(provider=>provider.kind==='oracleTemporaryManaBonusV36'?this.untilEffects.includes(provider):provider.zone==='battlefield'&&!provider.phasedOut&&!provider.cur?.abilitiesDisabled));
    if (c.is('Land')&&cost.tap&&!s.m.viaConvoke) {
      // aura hooks (Wolfwillow Haven)
      for (const aid of c.attachments) {
        const a = this.byIid(aid);
        if (a && a.def.extraManaOnTap) p.pool[a.def.extraManaOnTap] = (p.pool[a.def.extraManaOnTap] || 0) + 1;
      }
      // battlefield hooks (Barbflare Gremlin)
      for (const b of this.bf()) {
        if (b.def.landTapHook&&!b.def.c14Sun&&!b.def.c14Ghast) await b.def.landTapHook(this, b, c, p, actualProduced);
      }
      await this.emit('tappedForMana', { card: c, player: p });
    }
    return true;
  };

  G.deductPool = function (p, cost, forSpell) {
    const spent = this._payColors = this._payColors || new Set();
    // Snow depends on the source. A color-restricted generic cost remains
    // generic for colored-only mana. Both need a provenance-aware complete
    // payment before any unit is spent, including mixed-cost backtracking.
    const flexibleSnowV89 = MTG.OracleV89?.snowFlexibleCast(this,p,forSpell);
    if (flexibleSnowV89 || cost.pips.some(pip => pip.includes('S')||pip.includes('GENERIC_V20'))) {
      const groups = [], remaining = {...p.pool};
      for (const entry of p.poolMeta || []) {
        const n = Math.min(Math.max(0, Number(entry.n) || 0), remaining[entry.color] || 0);
        remaining[entry.color] = (remaining[entry.color] || 0) - n;
        if (n && manaRestrictionAllows(this, entry, forSpell)) groups.push({...entry, n, tracked: true, c13Snow: !!entry.c13Snow});
      }
      for (const color of COLORS.concat('C')) {
        const tracked = (p.poolMeta || []).filter(row => row.color === color && row.coloredOnly)
          .reduce((n, row) => n + (Number(row.n) || 0), 0);
        const coloredOnly = Math.min(remaining[color] || 0, Math.max(0, (p.coloredOnlyPool?.[color] || 0) - tracked));
        if (coloredOnly) groups.push({color, n: coloredOnly, coloredOnly: true, tracked: false, c13Snow: false});
        if ((remaining[color] || 0) > coloredOnly) groups.push({color, n: remaining[color] - coloredOnly, coloredOnly: false, tracked: false, c13Snow: false});
      }
      const allowed = (group, pip) => pip === null ? !group.coloredOnly : (!pip.includes('GENERIC_V20')||!group.coloredOnly)&&(pip.includes('S') ? group.c13Snow : pip.includes(group.color)||flexibleSnowV89&&group.c13Snow&&pip.some(color=>COLORS.includes(color)));
      const requirements = cost.pips.slice().sort((a, b) =>
        groups.filter(row => allowed(row, a)).reduce((n, row) => n + row.n, 0) -
        groups.filter(row => allowed(row, b)).reduce((n, row) => n + row.n, 0));
      const total = requirements.length + Math.max(0, Number(cost.generic) || 0);
      if (groups.reduce((n, row) => n + row.n, 0) < total) return false;
      requirements.push(...Array(Math.max(0, Number(cost.generic) || 0)).fill(null));
      const failed = new Set();
      const allocate = (index,distinctColorsV89=[]) => {
        if (index === requirements.length) return [];
        const key = index + '|' + groups.map(row => row.n).join(',')+'|'+distinctColorsV89.slice().sort().join(',');
        if (failed.has(key)) return null;
        for (const group of groups) {
          const distinctV89=requirements[index]?.includes('DISTINCT_COLOR_V89');
          if (group.n <= 0 || !allowed(group, requirements[index]) || distinctV89&&distinctColorsV89.includes(group.color)) continue;
          group.n--; const rest = allocate(index + 1,distinctV89?distinctColorsV89.concat([group.color]):distinctColorsV89); group.n++;
          if (rest) return [{...group, generic: requirements[index] === null||requirements[index].includes('GENERIC_V20'), restrictedXV80:!!requirements[index]?.includes('GENERIC_V20')}, ...rest];
        }
        failed.add(key); return null;
      };
      const payment = allocate(0);
      if (!payment) return false;
      for (const unit of payment) {
        if (!spendTracedPoolUnit(this, p, unit, forSpell)) return false;
        if (forSpell && unit.restrictedXV80 && !unit.oracleConvokeV80) {
          forSpell.oracleRestrictedXColorsV80 ||= {};
          forSpell.oracleRestrictedXColorsV80[unit.color] = (forSpell.oracleRestrictedXColorsV80[unit.color] || 0) + 1;
        }
        if (this._payColorCounts) this._payColorCounts[unit.color] = (this._payColorCounts[unit.color] || 0) + 1;
        if (unit.color !== 'C') spent.add(unit.color);
      }
      return true;
    }
    const legal = restrictedPoolSnapshot(this, p, forSpell);
    const allocate = (index, pool, coloredOnly, pipColors) => {
      if (index >= cost.pips.length) {
        let generic = Math.max(0, Number(cost.generic) || 0);
        const genericColors = [];
        const remaining = Object.assign({}, pool);
        for (const color of ['C', 'W', 'U', 'B', 'R', 'G']) {
          let available = Math.max(0, (remaining[color] || 0) - (coloredOnly[color] || 0));
          while (generic > 0 && available > 0) {
            remaining[color]--;
            available--;
            generic--;
            genericColors.push(color);
          }
        }
        return generic === 0 ? { pipColors, genericColors } : null;
      }
      const choices = [...new Set(cost.pips[index].filter(color =>
        (COLORS.includes(color) || color === 'C') && (pool[color] || 0) > 0))];
      for (const color of choices) {
        const nextPool = Object.assign({}, pool);
        const nextColoredOnly = Object.assign({}, coloredOnly);
        nextPool[color]--;
        if ((nextColoredOnly[color] || 0) > 0) nextColoredOnly[color]--;
        const result = allocate(index + 1, nextPool, nextColoredOnly, pipColors.concat([color]));
        if (result) return result;
      }
      return null;
    };
    const payment = allocate(0, legal.pool, legal.coloredOnlyPool, []);
    if (!payment) return false;
    for (const color of payment.pipColors) {
      if (!spendPoolUnit(this, p, color, forSpell, false)) return false;
      if(this._payColorCounts)this._payColorCounts[color]=(this._payColorCounts[color]||0)+1;
      if (color !== 'C') spent.add(color);
    }
    for (const color of payment.genericColors) {
      if (!spendPoolUnit(this, p, color, forSpell, true)) return false;
      if(this._payColorCounts)this._payColorCounts[color]=(this._payColorCounts[color]||0)+1;
      if (color !== 'C') spent.add(color);
    }
    return true;
  };

  G.trackSpentOnSpell = async function (p, n) {
    const before = p.turnState.manaSpentOnSpells;
    p.turnState.manaSpentOnSpells += n;
    for (const th of [4, 6, 8]) {
      if (before < th && p.turnState.manaSpentOnSpells >= th && !p.turnState.expendFired[th]) {
        p.turnState.expendFired[th] = true;
        await this.emit('expend' + th, { player: p });
      }
    }
  };

  G.emptyPool = function () {
    for (const p of this.players) {
      const rules=this.bf().filter(card=>!card.cur?.abilitiesDisabled&&card.def.oracleRulesV18?.length);
      if(rules.some(card=>card.def.oracleRulesV18.includes('mana-all')))continue;
      const colorless=rules.some(card=>card.ctrl===p&&card.def.oracleRulesV18.includes('mana-colorless'));
      const retainedColorsV22=new Set(this.bf().filter(card=>card.ctrl===p&&!card.cur?.abilitiesDisabled).flatMap(card=>card.def.oracleManaRetentionV22||[]).concat((p.turnState.oracleKeepManaColorsV64||[]).filter(color=>['W','U','B','R','G','C'].includes(color))));
      const priorPool={...p.pool},priorColored={...p.coloredOnlyPool},priorMeta=p.poolMeta||[],retained=new Map();
      for (const col of Object.keys(p.pool)) {
        const retainedMana=(p.poolMeta||[]).filter(entry=>(entry.persist==='eot'||this.combat&&entry.persist==='combat')&&entry.color===col).reduce((sum,entry)=>sum+Math.max(0,Number(entry.n)||0),0);
        const keep = ((p.persistMana && p.persistMana[col]) || 0)+retainedMana;
        p.pool[col] = retainedColorsV22.has(col)?p.pool[col]:Math.min(p.pool[col], keep);
        if (p.coloredOnlyPool) p.coloredOnlyPool[col] = Math.min(p.coloredOnlyPool[col] || 0, p.pool[col]);
      }
      // Ograničenje pripada konkretnim jedinicama mane i nestaje zajedno s
      // njima. `persist` ostavlja putanju za buduću restricted-persistent manu.
      const kept = [];
      const keptByColor = {};
      for (const entry of p.poolMeta || []) {
        if (!retainedColorsV22.has(entry.color)&&(!entry.persist||entry.persist==='combat'&&!this.combat)) continue;
        const available = Math.max(0, (p.pool[entry.color] || 0) - (keptByColor[entry.color] || 0));
        const n = Math.min(available, Math.max(0, Number(entry.n) || 0));
        if (!n) continue;
        kept.push(Object.assign({}, entry, { n }));
        retained.set(entry,n);
        keptByColor[entry.color] = (keptByColor[entry.color] || 0) + n;
      }
      p.poolMeta = kept;
      if(colorless){
        const lost=Object.keys(priorPool).reduce((sum,color)=>sum+Math.max(0,priorPool[color]-(p.pool[color]||0)),0);
        const coloredLost=Object.keys(priorColored).reduce((sum,color)=>sum+Math.max(0,priorColored[color]-(p.coloredOnlyPool?.[color]||0)),0);
        p.pool.C=(p.pool.C||0)+lost;if(p.coloredOnlyPool)p.coloredOnlyPool.C=(p.coloredOnlyPool.C||0)+coloredLost;
        for(const entry of priorMeta){const n=Math.max(0,(entry.n||0)-(retained.get(entry)||0));if(n)p.poolMeta.push({...entry,color:'C',n});}
      }
    }
  };

  G.expirePersistentMana = function () {
    for (const player of this.players) {player.persistMana = {};player.poolMeta=(player.poolMeta||[]).map(entry=>entry.persist==='eot'?{...entry,persist:false}:entry);}
  };

  G.artifactAbilityDiscountAmount = function (p) {
    if ((p.turnState.artifactAbilitiesActivated || 0) !== 0) return 0;
    return 2 * this.bfWithDef('firstArtifactAbilityDiscount').filter(card => card.ctrl === p && !card.cur?.abilitiesDisabled).length;
  };

  G.hasArtifactAbilityDiscount = function (p) {
    return this.artifactAbilityDiscountAmount(p) > 0;
  };

  G.abilityManaCost = function (p, source, rawCost, context = {}) {
    if(context.ability?.oracleEquip)context={...context,kind:'equip'};
    const parsed = typeof rawCost === 'string' ? U.parseCost(rawCost || '') : {
      generic: rawCost && rawCost.generic || 0,
      x: rawCost && rawCost.x || 0,
      pips: rawCost && rawCost.pips ? rawCost.pips.map(pip => pip.slice()) : [],
    };
    const reductionContext = Object.assign({ player: p, source, targets: [] }, context);
    const v18Adjustments=this.bfWithDef('oracleAbilityCostV18').map(reducer=>reducer.cur?.abilitiesDisabled?0:reducer.def.oracleAbilityCostV18?.(this,reducer,reductionContext)||0);
    parsed.generic+=v18Adjustments.reduce((sum,n)=>sum+Math.max(0,n),0);
    if(context.ability?.oracleEquip&&context.ability.cost?.oracleEquipPowerReduction){
      const power=Number(context.targets?.flat(Infinity)[0]?.power)||0;parsed.generic=Math.max(0,parsed.generic-Math.max(0,power));
    }
    if(context.ability?.oracleEquip&&context.ability.cost?.oracleEquipTargetReductionV60){
      const target=context.targets?.flat(Infinity)[0],field=context.ability.cost.oracleEquipTargetReductionV60;
      const amount=field==='colors'?(target?.colors?.length||0):field==='counters'?(Number(target?.counters?.['+1/+1'])||0):0;
      parsed.generic=Math.max(0,parsed.generic-Math.max(0,amount));
    }
    if (source?.zone === 'battlefield' && source.is && source.is('Artifact')&&!context.skipArtifactDiscountV20) {
      parsed.generic = Math.max(0, parsed.generic - this.artifactAbilityDiscountAmount(p));
    }
    // CR 702.193: only a permanent that entered this turn subtracts its
    // printed mana cost. Matching colored/colorless symbols are removed first;
    // unmatched symbols reduce generic mana, never a different colored pip.
    if(context.ability?.powerUp&&source?.meta._enteredTurn===this.turnNo){
      const discount=U.parseCost(source.def.cost||'');let generic=discount.generic;
      if(context.ability.powerUpV20)parsed.oraclePowerUpReductionV20={pips:discount.pips};
      for(const pip of context.ability.powerUpV20?[]:discount.pips){
        const index=parsed.pips.findIndex(other=>other.length===1&&other[0]===pip[0]);
        if(index>=0)parsed.pips.splice(index,1);else generic++;
      }
      parsed.generic=Math.max(0,parsed.generic-generic);
    }
    for (const reducer of this.bfWithDef('abilityCostReduction')) {
      if (reducer.ctrl !== p || typeof reducer.def.abilityCostReduction !== 'function') continue;
      const amount = Math.max(0, Number(reducer.def.abilityCostReduction(this, reducer, reductionContext)) || 0);
      parsed.generic = Math.max(0, parsed.generic - amount);
    }
    parsed.generic=Math.max(0,parsed.generic+v18Adjustments.reduce((sum,n)=>sum+Math.min(0,n),0));
    return parsed;
  };

  G.markAbilityActivated = function (p, source, viaConvoke, context = {}) {
    const sourceZone = context.sourceZone ?? source?.zone;
    if(sourceZone === 'graveyard')p.turnState.starterGraveActivity = true;
    if (!viaConvoke && sourceZone === 'battlefield' &&
        (context.sourceWasArtifact ?? source?.is?.('Artifact'))) {
      p.turnState.artifactAbilitiesActivated = (p.turnState.artifactAbilitiesActivated || 0) + 1;
    }
    if ((context.targets || []).flat().filter(Boolean).length) {
      p.turnState.targetedAbilitiesActivated = (p.turnState.targetedAbilitiesActivated || 0) + 1;
    }
  };

  G.isModifiedCreature = function (card) {
    if (!card || card.zone !== 'battlefield' || !card.is('Creature')) return false;
    if (Object.values(card.counters || {}).some(n => n > 0)) return true;
    return (card.attachments || []).some(iid => {
      const attachment = this.byIid(iid);
      if (!attachment || attachment.zone !== 'battlefield' || attachment.phasedOut || attachment.attachedTo !== card.iid) return false;
      if (attachment.hasSub('Equipment')) return true;
      return attachment.hasSub('Aura') && attachment.ctrl === card.ctrl;
    });
  };

  // A modal/alternative face can have a different spell type and mana cost
  // from the physical card that represents it. Adventure is the important
  // case here: Brazen Borrower is a Creature card everywhere except while
  // Petty Theft is being cast/on the stack, where it is an Instant spell.
  G.castDefinition = function (card, castOpts = {}) {
    if(castOpts?.oraclePrototypeV10&&card.def.oraclePrototypeV10)return MTG.oraclePrototypeDefinitionV10(card.def);
    return MTG.OracleV8Faces?.definition(card, castOpts) || card.def;
  };

  G.castSubtypesV16 = function(card,opts={}){
    if(opts.faceDownCast)return MTG.oracleFaceDownSpellSubtypesV28?.(card)||[];
    if(opts.adventure)return ['Adventure'];
    if(opts.bestow)return ['Aura'];
    const definition=this.castDefinition(card,opts);
    if(definition.oracleSplit&&(opts.splitHalf||opts.splitFuse))return [...new Set(definition.oracleSplit.faces.filter(face=>opts.splitFuse||face.key===opts.splitHalf).flatMap(face=>face.subtypes||[]))];
    return (definition.subtypes||[]).slice();
  };
  G.castChangelingV16 = function(card,opts={}){return !opts.faceDownCast&&!opts.adventure&&!opts.bestow&&!!this.castDefinition(card,opts).changeling;};

  G.castHasType = function (card, castOpts = {}, type) {
    if (!card) return false;
    if (castOpts && castOpts.faceDownCast) return type === 'Creature';
    if (castOpts && castOpts.bestow) return type === 'Enchantment';
    if (card.oracleFaces && castOpts.oracleFace !== undefined) return !!MTG.OracleV8Faces.definition(card, castOpts)?.types.includes(type);
    if (card.def.oracleSplit && (castOpts.splitHalf || castOpts.splitFuse)) {
      return card.def.oracleSplit.faces.some(face => (castOpts.splitFuse || face.key === castOpts.splitHalf) && face.types.includes(type));
    }
    if (castOpts && castOpts.adventure) {
      const adventure = card.def && card.def.adventure;
      const rawTypes = castOpts.types !== undefined ? castOpts.types : adventure && adventure.types;
      const types = Array.isArray(rawTypes) ? rawTypes : String(rawTypes || '').split(/\s+/).filter(Boolean);
      return types.includes(type);
    }
    return !!(card.is && card.is(type));
  };

  G.isInstantSorceryCast = function (card, castOpts = {}) {
    return this.castHasType(card, castOpts, 'Instant') || this.castHasType(card, castOpts, 'Sorcery');
  };

  G.isInstantSorcerySpell = function (so) {
    return !!(so && so.kind === 'spell' && this.isInstantSorceryCast(so.card, so.castOpts || {}));
  };

  G.isCreatureSpell = function (so) {
    return !!(so && so.kind === 'spell' && this.castHasType(so.card, so.castOpts || {}, 'Creature'));
  };

  G.stackSpellManaValue = function (so) {
    if (!so || !so.card) return 0;
    const castOpts = so.castOpts || {};
    if (castOpts.faceDownCast) return 0;
    let manaCost = this.castDefinition(so.card, castOpts)?.cost || '';
    if (castOpts.adventure && so.card.def && so.card.def.adventure) {
      manaCost = so.card.def.adventure.cost || so.card.def.adventure.altCostStr || '';
    } else if (so.card.def.oracleSplit && (castOpts.splitHalf || castOpts.splitFuse)) {
      manaCost = this.oracleSplitPrintedCost(so.card, castOpts);
    } else if ((castOpts.splitHalf || castOpts.splitFuse) && castOpts.altCostStr !== undefined) {
      manaCost = castOpts.altCostStr;
    }
    return U.mv(manaCost || '', so.x || 0);
  };

  G.oracleSplitPrintedCost = function (card, alt) {
    return card.def.oracleSplit.faces.filter(face => alt.splitFuse || face.key === alt.splitHalf).map(face => face.cost).join('');
  };

  G.oracleSplitCastingOptions = function (card, from, base = {}) {
    const split = card.def.oracleSplit;
    const alternatives = split.faces.filter(face => !face.aftermath || from === 'graveyard').map(face => ({
      ...base, name: face.name, label: `${face.name} ${face.cost}`, splitHalf: face.key,
      altCostStr: base.altCostStr === undefined ? face.cost : base.altCostStr,
      types: face.types, speed: base.speed || (face.types.includes('Instant') ? 'instant' : 'sorcery'),
      ...(face.aftermath ? {flashback: true, isAftermath: true} : {}),
    }));
    if (split.fuse && from === 'hand') {
      const types = [...new Set(split.faces.flatMap(face => face.types))];
      alternatives.push({...base, name: card.name, label: `Fuse — ${card.name}`, splitFuse: 'right', types,
        altCostStr: base.altCostStr === undefined ? card.def.cost : base.altCostStr,
        speed: base.speed || (types.includes('Instant') ? 'instant' : 'sorcery')});
    }
    return alternatives;
  };

  // ============================================================
  // Cost computation (spells)
  // ============================================================
  function applyOracleColoredReduction(cost,colors) {
    const remaining=[];
    for(const color of colors||[]) {
      const index=cost.pips.findIndex(pip=>pip.length===1&&pip[0]===color);
      if(index>=0)cost.pips.splice(index,1);else remaining.push(color);
    }
    return remaining;
  }
  function oracleAdditionalManaPreview(combined,base) {
    if(base.oracleSpellCostFloorV67)combined={...combined,oracleSpellCostFloorV67:base.oracleSpellCostFloorV67};
    if(base.oracleColoredReductionV20?.length)combined={...combined,oracleColoredReductionV20:base.oracleColoredReductionV20.slice()};
    if(!base.oracleColoredReductionRemaining?.length)return combined;
    const preview={...combined,pips:combined.pips.map(pip=>pip.slice())};
    applyOracleColoredReduction(preview,base.oracleColoredReductionRemaining);
    return preview;
  }
  G.spellCost = function (p, card, castOpts = {}) {
    // Adventure options may carry the printed target-spec generator. Cost
    // adjustments consume selected target objects, never that definition.
    if (typeof castOpts.targets === 'function') {
      const {targets, ...options} = castOpts;
      castOpts = options;
    }
    const definition = this.castDefinition(card, castOpts);
    // returns parsed cost with reductions applied
    // "Without paying its mana cost" replaces only the printed/alternative
    // mana cost. Start from an empty base, then keep using the normal total-
    // cost layer for commander tax, increases and reductions. In particular,
    // a residual generic reduction must be able to reduce a later kicker,
    // tier, squad, offspring, or Strive payment.
    let str = castOpts.free ? ''
      : (castOpts.altCostStr !== undefined ? castOpts.altCostStr
        : castOpts.adventure && card.def.adventure
          ? (castOpts.cost !== undefined ? castOpts.cost : card.def.adventure.cost)
          : definition.cost);
    const cost = U.parseCost(str || '');
    // Fixed optional additional mana belongs to the total cost before any
    // increases or reductions, including when the printed cost is free.
    if(castOpts.oracleOptionalCostV14&&definition.oracleOptionalCostV14?.kind==='mana'){
      const additional=U.parseCost(definition.oracleOptionalCostV14.mana);
      cost.generic+=additional.generic;cost.pips.push(...additional.pips);
    }
    let generic = cost.generic;
    const coloredReductionV20=[];
    // commander tax
    if (this.format !== 'standard' && card.commander && card.zone === 'command' && !castOpts.noTax) generic += 2 * (card.cmdCasts || 0);
    // cost modifiers from battlefield
    for (const c of this.bf()) {
      const mods = c.def.costMods;
      if (!mods || c.cur?.abilitiesDisabled) continue;
      for (const m of mods) {
        const delta = m(this, c, { player: p, card, castOpts });
        if (delta && typeof delta==='object'){
          generic+=delta.generic||0;
          if(delta.pips)cost.pips.push(...delta.pips.map(pip=>pip.slice()));
          if(delta.coloredReductionV20)coloredReductionV20.push(...delta.coloredReductionV20);
        }else if (delta) generic += delta;
      }
    }
    // card's own cost adjust (Ghalta, Octavia, Eris, Blasphemous...)
    if (definition.selfCostAdjust) {
      generic += definition.selfCostAdjust(this, card, p, castOpts);
    }
    if(definition.selfColoredCostIncrease)cost.pips.push(...definition.selfColoredCostIncrease(this,card,p).map(color=>[color]));
    if(definition.selfColoredCostReduction)cost.oracleColoredReductionRemaining=applyOracleColoredReduction(cost,definition.selfColoredCostReduction(this,card,p));
    if(coloredReductionV20.length)cost.oracleColoredReductionV20=coloredReductionV20;
    if(definition.selfTargetCostAdjust){
      cost.targetCostAdjustment=definition.selfTargetCostAdjust(this,card,p,castOpts);
      generic+=typeof cost.targetCostAdjustment==='object'?(cost.targetCostAdjustment?.generic||0):(cost.targetCostAdjustment||0);
      if(cost.targetCostAdjustment?.coloredReductionV20?.length){
        cost.targetColoredReduction=cost.targetCostAdjustment.coloredReductionV20.slice();
        (cost.oracleColoredReductionV20||=[]).push(...cost.targetColoredReduction);
      }
    }
    // one-shot reductions (Kaza)
    cost.starterTargetTax = this.starterTargetTax?.(p, card, castOpts) || 0;
    generic += cost.starterTargetTax;
    const globalTargetAdjustment=MTG.oracleSpellTargetAdjustmentV65?.(this,p,card,castOpts);
    if (p.tempReductions) {
      for (const r of p.tempReductions) {
        if (r.filter(this, card, castOpts)) generic += r.delta;
      }
    }
    // A generic reduction larger than the printed generic component may also
    // reduce X.  Preserve that residual instead of discarding it at zero.
    cost.generic = Math.max(0, generic);
    cost.xReduction = Math.max(0, -generic);
    // "Spend mana as though it were mana of any color" mijenja samo način
    // plaćanja obojenih pipova; mana value i generički dio ostaju isti.
    if (castOpts.asThoughAnyColor) {
      cost.pips = cost.pips.map(pip => {
        if (!pip.some(symbol => COLORS.includes(symbol))) return pip;
        const special = pip.filter(symbol => symbol === 'PHY' || symbol === 'TWO');
        return ['C', ...COLORS, ...special];
      });
    }
    // life component of alternative costs (Deep Analysis flashback)
    if (castOpts.lifeCost) cost.lifeCost = castOpts.lifeCost;
    for(const handler of MTG.OracleV20?.handlers||[]){
      const additionalLife=handler.additionalSpellLife?.(this,p,card,castOpts)||0;
      if(!Number.isSafeInteger(additionalLife)||additionalLife<0)throw new Error('Invalid additional spell life cost');
      if(additionalLife)cost.lifeCost=(cost.lifeCost||0)+additionalLife;
    }
    if(globalTargetAdjustment){
      const options=Array.isArray(globalTargetAdjustment)?globalTargetAdjustment:[globalTargetAdjustment];
      const adjusted=row=>{const net=cost.generic-(cost.xReduction||0)+(row.generic||0);return {...cost,generic:Math.max(0,net),xReduction:Math.max(0,-net),lifeCost:(cost.lifeCost||0)+(row.life||0),globalTargetAdjustmentV65:row};};
      const ordered=options.slice().sort((a,b)=>(a.generic||0)-(b.generic||0)||(a.life||0)-(b.life||0));
      const chosen=ordered.find(row=>{const preview=adjusted(row);return (!this.canPayLife||this.canPayLife(p,preview.lifeCost))&&this.canPayMana(p,preview,{card,castOpts,xVal:castOpts.xVal||0},{xVal:castOpts.xVal||0,reservedLife:preview.lifeCost});})||ordered[0];
      if(chosen)Object.assign(cost,adjusted(chosen));
    }
    const floor=spellManaFloorV67(this);if(floor)cost.oracleSpellCostFloorV67=floor;
    return cost;
  };

  // ============================================================
  // What can a player do right now?
  // ============================================================
  G.hasSplitSecond = function () {
    return this.stack.some(so => so.kind === 'spell' && so.card?.def.splitSecond && !so.castOpts?.faceDownCast);
  };
  function foretellAvailable(game,player,card) {
    return card.owner===player&&card.zone==='exile'&&player.exile.includes(card)&&card.faceDown===true&&
      card.meta?.foretold===true&&card.meta.foretoldTurn<game.turnNo&&
      card.meta.foretoldZoneVersion===card.zoneVersion&&game.foretellChoices(card).length>0;
  }
  function foretellCastAllowed(game,player,card,option) {
    const printed=game.foretellDefinition(card,option);
    return !!printed&&foretellAvailable(game,player,card)&&option.foretoldZoneVersion===card.zoneVersion&&
      (option.from||card.zone)==='exile'&&option.altCostStr===printed.cost&&!option.free&&
      option.speed===printed.speed&&game.canCastTiming(player,card,{speed:printed.speed});
  }
  G.canCastTiming = function (p, card, alt) {
    if (this.hasSplitSecond()) return false;
    if (MTG.OracleV8CastingLimits && !MTG.OracleV8CastingLimits.allowed(this,p,card,alt)) return false;
    if(alt?.oracleSneakCost&&(!alt.oracleAlternativeCost||
      !this.castDefinition(card,alt).altCosts?.some(option=>option.oracleSneakCost&&option.oracleAlternativeId===alt.oracleAlternativeId)||
      this.turnPlayer!==p||this.phase!=='combat'||this.step!=='blockers'||!this.combat))return false;
    if (p.cantCastUntilTurnStart && p.turnsStarted < p.cantCastUntilTurnStart) return false;
    if (p.turnState && p.turnState.cantCastAdditional) return false;
    // Adventure polovina ima SVOJ tip: Instant adventure na stvorenju bez flasha
    // se ipak baca u tuđem potezu (npr. Mesmeric Glare na Hypnotic Sprite).
    const advSpeed = alt && alt.adventure && alt.types
      ? (String(alt.types).includes('Instant') ? 'instant' : 'sorcery') : null;
    const definition = this.castDefinition(card, alt);
    if(definition.oracleCastRestriction&&!definition.oracleCastRestriction(this,card,p))return false;
    const faceView = alt?.bestow ? MTG.OracleV8Permanents.bestowCastView(card)
      : card.oracleFaces && alt?.oracleFace ? MTG.OracleV8Faces.view(card, alt.oracleFace) : card;
    const flashGranted = !!p.turnState.afcAvalanches || !!MTG.oracleFlashGranted?.(this,p,faceView,alt||{}) || this.bf().some(source => source.ctrl === p && source.def.grantsFlash &&
      source.def.grantsFlash(this, source, faceView, p)) ||
      (p.tempFlashFilters || []).some(grant => grant.turn === this.turnNo && grant.filter(this, faceView, p));
    const speed = alt?.plotPlay ? 'sorcery'
      : flashGranted || !alt?.adventure&&!alt?.faceDownCast&&definition.kws?.includes('flash') ? 'instant'
        : (alt && alt.speed) || advSpeed || (this.castHasType(card, alt || {}, 'Instant') ? 'instant' : 'sorcery');
    if (speed === 'instant') {
      // Dromoka lock
      for (const c of this.bf()) if (locksOpponentsOnControllersTurn(this, c, p)) return false;
      return true;
    }
    // sorcery speed: your turn, main phase, empty stack
    if (this.turnPlayer !== p) return false;
    if (this.phase !== 'main1' && this.phase !== 'main2') return false;
    if (this.stack.length) return false;
    for (const c of this.bf()) if (locksOpponentsOnControllersTurn(this, c, p)) return false;
    return true;
  };

  // Dozvole tipa "do kraja tvog sljedećeg poteza" ne smiju koristiti
  // globalni turnNo: u Commander podu između dva moja poteza prolaze još tri
  // protivnička poteza. playableUntilOwnTurn broji samo poteze igrača koji je
  // dobio dozvolu, a cleanup tog igrača je eksplicitno gasi.
  G.hasExilePlayPermission = function (p, card) {
    if(card.meta?.playableCondition&&!card.meta.playableCondition(this,p,card))return false;
    if(card?.zone==='exile'&&card.owner===p&&!card.faceDown&&card.def.oracleCastSelfExileV17)return true;
    const m = card && card.meta;
    if (!m || (m.playableBy && m.playableBy !== p)) return false;
    if(m.warped&&card.owner===p&&m.warpedVersion===card.zoneVersion&&this.turnNo>m.warpedTurn)return true;
    if(m.adventureExiled&&card.owner===p)return true;
    if (m.theaterSource) {
      const theater = this.byIid(m.theaterSource);
      if (!theater || theater.zone !== 'battlefield' || theater.ctrl !== p) return false;
    }
    if (m.playableUntilOwnTurn !== undefined) return p.turnsStarted <= m.playableUntilOwnTurn;
    return m.playableUntil !== undefined && m.playableUntil >= this.turnNo;
  };
  G.oracleAirbendAvailable = function(p,card){
    return card?.zone==='exile'&&card.owner===p&&p.exile.includes(card)&&card.meta?.oracleAirbendV10===card.zoneVersion;
  };

  G.expireOwnTurnExilePermissions = function (p) {
    for (const owner of this.players) for (const card of owner.exile) {
      const m = card.meta;
      if (!m || m.playableBy !== p || m.playableUntilOwnTurn === undefined) continue;
      if (p.turnsStarted < m.playableUntilOwnTurn) continue;
      delete m.playableUntilOwnTurn;
      delete m.playableBy;
      delete m.playableCondition;
      // A compiled grant also intercepts casting. Once expired, its record
      // and payment flags cannot constrain a card's independent permission.
      if (m.oracleExilePermissionV22) for (const key of ['oracleExilePermissionV22', 'playableUntil', 'freePlay', 'anyColor', 'spellsOnly']) delete m[key];
    }
  };

  // A printed alternative changes payment; it never grants permission to
  // cast an object from a different zone or combine two alternative costs.
  function oracleAlternativeZonePermission(game,player,card,options={}) {
    const from=options.from||card.zone;
    if(from!==card.zone)return null;
    for (const handler of MTG.OracleV20?.handlers || []) {
      const permission = handler.alternativeZonePermission?.(game,player,card,options);
      if (permission !== undefined) return permission;
    }
    if(card.meta?.playableCondition&&!card.meta.playableCondition(game,player,card))return null;
    if(from==='hand')return player.hand.includes(card)?{from}:null;
    if(from==='command')return player.command.includes(card)?{from}:null;
    if(from==='exile') {
      if(!game.players.some(owner=>owner.exile.includes(card))||!game.hasExilePlayPermission(player,card)||card.meta.freePlay)return null;
      if(card.meta.needsOppLost&&!game.players.some(other=>other!==player&&other.turnState.lifeLost>0))return null;
      return {from,consumeExilePermission:true,...(card.meta.anyColor?{asThoughAnyColor:true}:{}),...(card.meta.exileAfterPlay?{exileAfter:true}:{})};
    }
    if(from==='library')return player.library[player.library.length-1]===card&&game.bf().some(source=>
      source.ctrl===player&&source.def.playTop&&source.def.playTop(game,source,card,player))?{from,fromTop:true}:null;
    if(from==='graveyard'&&player.graveyard.includes(card)) {
      if(options.starterPermission==='ninja-v83'&&MTG.StarterCasting?.allowed(game,player,card,options))return {from,starterPermission:'ninja-v83',starterCardVersion:card.zoneVersion,...(options.oracleBargainV10?{oracleBargainV10:true}:{}),...(options.oracleOptionalCostV14?{oracleOptionalCostV14:true}:{})};
      if(options.oracleKeywordPayment==='flashback'&&options.flashback&&card.def.flashback?.oracleAlternativeId===options.oracleAlternativeId)return {from,flashback:true};
      if(card.meta.emryCastTurn===game.turnNo)return {from,emry:true};
      const used=player.turnState.gravePermanentTypesUsed||[];
      const types=['Artifact','Creature','Enchantment','Planeswalker','Battle'].filter(type=>card.is(type)&&!used.includes(type));
      if(types.length&&game.bf().some(source=>source.ctrl===player&&source.def.grantsGraveyardPermanentTypes))return {from,muldrotha:true,muldrothaTypes:types};
      if((card.def.retrace||MTG.oracleRetraceAvailableV69?.(game,player,card))&&player.hand.some(candidate=>candidate.is('Land')))return {from,retrace:true};
    }
    return null;
  }

  // Generate the same native cost choices for normal casts and granted-zone
  // permission validation, without recursing through timing or mana checks.
  G.oracleDerivedCastOptionsV97 = function (p, card, from, alt) {
    const out = [];
    if(card.def.oracleOptionalCostV14&&!alt?.oracleOptionalCostV14&&!alt?.faceDownCast&&!alt?.adventure)out.push({...alt,oracleOptionalCostV14:true,label:card.def.oracleOptionalCostV14.kind==='mana'?'Pay additional '+card.def.oracleOptionalCostV14.mana:({teamwork:'Teamwork',blight:'Blight',behold:'Behold',evidence:'Collect evidence'})[card.def.oracleOptionalCostV14.kind]+(card.def.oracleOptionalCostV14.n?' '+card.def.oracleOptionalCostV14.n:'')});
    if(card.def.oracleBargainV10&&!alt?.oracleBargainV10&&!alt?.faceDownCast&&MTG.oracleBargainPaymentV10.castCond(this,p,card))out.push({...alt,oracleBargainV10:true,label:'Bargain'});
    if(card.def.oraclePrototypeV10&&!alt?.oraclePrototypeV10&&!alt?.faceDownCast)out.push({...alt,oraclePrototypeV10:true,label:'Prototype '+card.def.oraclePrototypeV10.cost});
    if(from==='exile'&&!alt?.free&&!alt?.cdkTlincalli&&this.castHasType(card,alt||{},'Creature'))for(const source of MTG.CDK?.hunters?.(this,p)||[])out.push({...alt,free:true,cdkTlincalli:source.iid,cdkTlincalliVersion:source.zoneVersion});
    if(!['hand','command'].includes(from)&&!alt?.free&&alt?.altCostStr===undefined&&!alt?.oracleAlternativeCost&&MTG.VN?.henzie(this,p,card,alt||{}))out.push({...alt,blitz:true,vnBlitz:true,altCostStr:this.castDefinition(card,alt||{}).cost,label:'Henzie: blitz'});
    if(!alt?.free&&alt?.altCostStr===undefined&&!alt?.oracleAlternativeCost&&MTG.AFC?.rooftopLive(this,p,card,alt||{}))out.push({...alt,afcRooftop:true,altCostStr:'{0}'});
    if(!['hand','command'].includes(from)&&!alt?.free&&alt?.altCostStr===undefined&&!alt?.oracleAlternativeCost&&MTG.C1719?.fistLive(this,p))out.push({...alt,c1719Fist:true,altCostStr:'{W}{U}{B}{R}{G}'});
    if(!alt?.oracleAlternativeCost&&!['hand','command'].includes(from)&&!alt?.free&&alt?.altCostStr===undefined) {
      for(const option of card.def.altCosts||[])if((option.oracleAlternativeCost||option.oracleCleaveV10)&&(!option.cond||option.cond(this,p,card)))out.push({...alt,...option});
    }
    return out;
  };

  G.castableList = function (p) {
    // returns [{card, from, alt}] of spells p could cast now (mana-feasible)
    // Prepared kopiju može castati trenutni kontrolor prepared permanenta,
    // čak i kada se kontrola promijenila nakon pripreme.
    for (const owner of this.players) for (const card of owner.exile) {
      if (!card.meta || !card.meta.preparedBy) continue;
      const preparer = this.byIid(card.meta.preparedBy);
      if (preparer && preparer.zone === 'battlefield' && preparer.meta.prepared) card.meta.playableBy = preparer.ctrl;
    }
    const out = [];
    const bestowAlternative = (card, base = {}) => card.def.bestowCost ? {
      ...base, bestow: true, altCostStr: card.def.bestowCost,
      label: 'Bestow ' + card.def.bestowCost,
    } : null;
    // An alternative cost can grant its own timing permission (Aluren).
    // Only expand off-turn candidates while a source of that permission exists.
    let alternativeTiming;
    const consider = (card, from, alt) => {
      for(const option of this.oracleDerivedCastOptionsV97(p,card,from,alt))consider(card,from,option);
      if(alt?.oracleAlternativeCost&&!oracleAlternativeZonePermission(this,p,card,{...alt,from}))return;
      if(alt?.oracleKeywordPayment&&alt.cond&&!alt.cond(this,p,card))return;
      if (card.def.oracleSplit && !alt?.splitHalf && !alt?.splitFuse) {
        for (const option of this.oracleSplitCastingOptions(card, from, alt || {})) consider(card, from, option);
        return;
      }
      if (alt?.foretell && alt.zkForetellGranted) {const permission = this.foretellDefinition(card, alt); if (!permission) return; alt = {...alt, altCostStr: permission.cost};}
      const definition = this.castDefinition(card, alt || {});
      const faceView = alt?.oraclePrototypeV10?Object.assign(Object.create(card),{def:definition}):alt?.bestow ? MTG.OracleV8Permanents.bestowCastView(card)
        : card.oracleFaces && alt?.oracleFace ? MTG.OracleV8Faces.view(card, alt.oracleFace) : card;
      if (this.castHasType(card, alt || {}, 'Land')) return;
      if (card.meta && card.meta.playableCondition && !MTG.independentExileCastAllowed(this,p,card,{...alt,from}) && !card.meta.playableCondition(this, p, faceView)) return;
      const timingAllowed = this.canCastTiming(p, card, alt);
      if (!timingAllowed) {
        if (alt?.oracleAdditionalCastChoiceV65) return;
        alternativeTiming ??= (MTG.OracleV20?.handlers || []).some(h => h.offersInstantCast?.(this,p));
        if (!alternativeTiming) return;
      }
      if (definition.castCond && !definition.castCond(this, p, faceView, alt || {})) return;
      if(alt?.adventure&&definition.adventure?.castCond&&!definition.adventure.castCond(this,p,card,alt))return;
      const castOpts = alt ? Object.assign({}, alt) : {};
      castOpts.from = from;
      if(!castOpts.oracleAdditionalCastChoiceV65)for(const handler of MTG.OracleV20?.handlers||[])for(const choice of handler.additionalCastOptions?.(this,p,card,from,castOpts)||[])
        consider(card,from,{...castOpts,...choice,oracleAdditionalCastChoiceV65:true,oracleAdditionalCastBaseV65:{...castOpts}});
      if (!timingAllowed) return;
      if((MTG.OracleV20?.handlers||[]).some(handler=>handler.validateCastChoices?.(this,p,card,castOpts)===false))return;
      if (castOpts.gravecrawler && !MTG.gravecrawlerCastAllowed(this,p,card,castOpts)) return;
      if (castOpts.broodship && !MTG.broodshipCastAllowed(this,p,card,castOpts)) return;
      if (!definition.cost && !castOpts.free && castOpts.altCostStr === undefined) return;
      const cost = this.spellCost(p, card, castOpts);
      if(cost.lifeCost&&this.canPayLife&&!this.canPayLife(p,cost.lifeCost))return;
      if(!lifeCostAllowed(this,p,cost.lifeCost,{isMana:false,isAbility:false,isSpell:true}))return;
      MTG.OracleV24Spells?.previewDiscount?.(this,p,card,castOpts,cost);
      if(castOpts.oracleOptionalCostV14&&(!definition.oracleOptionalCostV14||!MTG.OracleV14CastingCosts.canPay({g:this,you:p,src:card,so:{x:0},manaCost:cost,castOpts},definition.oracleOptionalCostV14)))return;
      if(definition.afcGorex&&!castOpts.faceDownCast&&!castOpts.adventure)cost.generic=Math.max(0,cost.generic-2*p.graveyard.filter(c=>c!==card&&c.is('Creature')).length);
      if(definition.oracleCastingChoice&&!castOpts.faceDownCast&&!castOpts.adventure&&
        !MTG.OracleV8CastingChoices.canPay({g:this,you:p,src:card,so:{x:0},manaCost:cost,castOpts},definition.oracleCastingChoice))return;
      if (castOpts.jumpstart && !p.hand.some(candidate => candidate !== card)) return;
      const xVal = cost.x ? (castOpts.xFixed !== undefined ? castOpts.xFixed : 0) : 0;
      let targetPreviewX = xVal;
      const spellContext = { card, castOpts, xVal };
      let additionalManaPreview = cost;
      if (castOpts.broodship && !MTG.broodshipSacrificeOptions(this,p,card,castOpts,xVal,cost).length) return;
      if (cost.x && typeof definition.xValues === 'function') {
        const maxX = this.maxAffordableX(p, cost, card, { castOpts });
        const legalValues = this.legalXValues(p, card, castOpts, maxX);
        if (!legalValues.length) return;
        targetPreviewX = legalValues[legalValues.length - 1];
      } else if (cost.x) {
        targetPreviewX = this.maxAffordableX(p, cost, card, { castOpts });
      }
      if (cost.x && typeof definition.xMax === 'function') {
        targetPreviewX = Math.min(targetPreviewX, Math.max(0, Number(definition.xMax(this, card, p, castOpts)) || 0));
      }
      if (alt?.oracleEmergeCost) {
        const available=MTG.oracleEmergeCandidates(this,p,card,alt);
        if(!available.some(candidate=>this.canPayMana(p,{...cost,xReduction:(cost.xReduction||0)+Math.max(0,Number(candidate.mv)||0)},spellContext,
          {xVal,protectedSacrifices:[candidate]})))return;
      } else if (canUseDelve(this, card, castOpts,p)) {
        const avail = Math.max(0, p.graveyard.filter(candidate => candidate !== card).length - (castOpts.kotis ? 3 : 0));
        const c2 = { ...cost, xReduction: (cost.xReduction || 0) + avail,oracleDelveReductionV67:avail };
        additionalManaPreview = c2;
        if (!this.canPayMana(p, c2, spellContext, { xVal })) return;
      } else if (alt && alt.harmonize) {
        const reduction = Math.max(0, ...this.creatures(p).filter(creature => !creature.tapped)
          .map(creature => Math.max(0, creature.power)));
        const c2 = Object.assign({}, cost, { xReduction: (cost.xReduction || 0) + reduction });
        additionalManaPreview = c2;
        if (!this.canPayMana(p, c2, spellContext, { xVal })) return;
      } else {
        if (!this.canPayMana(p, cost, spellContext, { xVal, reservedLife:cost.lifeCost||0 })) return;
      }
      // additional cost feasibility (sac/discard)
      if (!castOpts.adventure && !castOpts.faceDownCast && definition.oracleAdditionalManaFeasibleV4 &&
          !definition.oracleAdditionalManaFeasibleV4({g: this, you: p, src: card,
            manaCost: additionalManaPreview, castOpts, x: xVal, so: {x: xVal}})) return;
      const ac = definition.addlCost;
      if (ac && !(alt && (alt.adventure || alt.faceDownCast))) {
        if (ac.sacCreature || ac.sacArtifactOrCreature) {
          const candidates = this.bf().filter(c => c.ctrl === p &&
            (ac.sacCreature ? c.is('Creature') : c.is('Artifact') || c.is('Creature')) &&
            (!ac.sacCreatureFilter || ac.sacCreatureFilter(this, c, p, card)) && this.canSacrificeCost(c));
          if (!candidates.some(c => this.canPayMana(p, additionalManaPreview, spellContext,
              {xVal, protectedSacrifices: [c], reservedLife: cost.lifeCost || 0}))) return;
        }
        if (ac.discard && p.hand.filter(c => c !== card).length < ac.discard) return;
        if(ac.discardOrLife&&!p.hand.some(c=>c!==card)&&!this.canPayLife(p,ac.discardOrLife))return;
      }
      if(definition.oracleTapCostV20&&!MTG.OracleV20Costs.tapCostFeasible(this,p,card,cost,{...castOpts,xVal}))return;
      // An offer needs one affordable, legal X, not necessarily the largest
      // one. Exactly-X target counts and value filters can reject the maximum
      // while a smaller announcement is legal (e.g. Disorder in the Court).
      const targetsAvailableAt = x => {
        const specs = this.spellTargetSpecs(card, cost.x ? {...castOpts, xVal: x} : castOpts, p);
        if (this.canChooseTargets(specs, card, p, {x, so: {x, castOpts}})) return true;
        if (!definition.oracleKickerTargetsV21 || !definition.kicker || castOpts.faceDownCast || castOpts.adventure || castOpts._kicked) return false;
        const extra = U.parseCost(definition.kicker.cost);
        if (extra.x) return false;
        const combined = {generic: cost.generic + extra.generic, x: cost.x, xReduction: cost.xReduction || 0, pips: cost.pips.concat(extra.pips)};
        if (definition.oracleKeywordPayments?.kicker && !MTG.OracleV8KeywordPayments.canPay(this, p, card, 'kicker')) return false;
        const options = {...castOpts, xVal: x, _kicked: true};
        return this.canPayMana(p, oracleAdditionalManaPreview(combined, cost), {card, castOpts: options}, {xVal: x}) &&
          this.canChooseTargets(definition.oracleKickerTargetsV21(this, p, card, options), card, p, {x, so: {x, castOpts: options}});
      };
      if (!targetsAvailableAt(targetPreviewX)) {
        if (!cost.x || castOpts.xFixed !== undefined) return;
        // Printed exact-value choices and Oracle target thresholds provide a
        // finite set of relevant values. Never scan the mana pool one unit at
        // a time: even a static Heat Ray target would otherwise do O(mana)
        // work on an empty battlefield. Zero also covers native exactly-X
        // target counts when every positive choice is unavailable.
        const values = this.legalXValues(p, card, castOpts, targetPreviewX) ||
          this.oraclePreferredTargetXValues(p, card, this.spellTargetSpecs(card, castOpts, p), targetPreviewX) || [0];
        if (!values.some(targetsAvailableAt)) return;
      }
      // CR 601.2b: modove smiješ birati samo ako za njih postoje legalne mete.
      // Bez ove provjere je bot nudio npr. "Choose two" karte sa samo jednim
      // igrivim modom, pa bi bacanje puklo tek nasred procesa.
      const md = definition.modes;
      if (md && !castOpts.overloaded) {
        const effectivePick = modePickFor(this, p, card, castOpts);
        const need = effectivePick === 'any' ? (md.min ?? 1) : effectivePick;
        let playable = 0;
        for (const m of md.list) {
          const targets = modeTargetsFor(this, m, card, Object.assign({}, castOpts, { xVal }));
          let ok = this.canChooseTargets(targets, card, p, {x: xVal, so: {x: xVal, castOpts}});
          if (ok && m.tierCost) {
            const tier = U.parseCost(m.tierCost);
            const withTier = {
              generic: cost.generic + tier.generic,
              x: cost.x,
              xReduction: cost.xReduction || 0,
              pips: cost.pips.concat(tier.pips),
            };
            ok = this.canPayMana(p, withTier, spellContext, { xVal });
          }
          if (ok) playable += md.repeats ? need : 1;
        }
        if (playable < need) return;
      }
      out.push({ card, from, alt: alt || null });
    };
    for(const entry of MTG.OracleV8PlayPermissions?.offers(this,p)||[])consider(entry.card,entry.from,entry.alt);
    for(const entry of MTG.StarterCasting?.offers(this,p)||[])consider(entry.card,entry.from,entry.alt);
    for (const card of p.hand) {
      if (card.oracleFaces) continue;
      consider(card, 'hand');
      if (card.def.zkTimely) consider(card, 'hand', {zkCommanderWard: true, label: 'Timely Ward: flash targeting a commander'});
      // Marshland Bloodcaster daje OPCIONI alternativni trošak. Normalna
      // ponuda ostaje dostupna, a druga eksplicitno kaže da se plaća životom.
      if (p.bloodcasterAlternative && p.bloodcasterAlternative.turn === this.turnNo && this.canPayLife(p,card.mv)) {
        consider(card, 'hand', {
          free: true, bloodcaster: true, lifeCost: card.mv,
          label: `Plati ${card.mv} života umjesto mana cijene`,
        });
      }
      const d = card.def;
      if (d.morph) consider(card, 'hand', {
        faceDownCast: 'morph', altCostStr: '{3}', speed: 'sorcery', types: ['Creature'],
        label: 'Cast face down as a 2/2 creature for {3}',
      });
      if (d.disguise) consider(card, 'hand', {
        faceDownCast: 'disguise', altCostStr: '{3}', speed: 'sorcery', types: ['Creature'],
        label: 'Cast face down as a 2/2 creature with ward {2} for {3}',
      });
      if (d.adventure) consider(card, 'hand', Object.assign({ adventure: true }, d.adventure));
      if (d.roomHalves) {
        for (const half of d.roomHalves) consider(card, 'hand', { room: half });
      }
      if (d.altCosts) for (const a of d.altCosts) {
        if (a.cond && !a.cond(this, p, card)) continue;
        consider(card, 'hand', a);
      }
    }
    for (const card of p.command) {
      if (card.oracleFaces) continue;
      consider(card, 'command');
      for (const alternative of card.def.altCosts || []) {
        if (!alternative.cond || alternative.cond(this, p, card)) consider(card, 'command', alternative);
      }
      if (p.bloodcasterAlternative && p.bloodcasterAlternative.turn === this.turnNo && this.canPayLife(p,card.mv)) {
        consider(card, 'command', {
          free: true, bloodcaster: true, lifeCost: card.mv,
          label: `Plati ${card.mv} života umjesto mana cijene`,
        });
      }
    }
    for (const card of p.graveyard) {
      if (card.oracleFaces) continue;
      const d = card.def;
      if (d.oracleSplit) for (const option of this.oracleSplitCastingOptions(card, 'graveyard')) {
        if (option.isAftermath) consider(card, 'graveyard', option);
      }
      if (d.adventure && (card.meta.adventureFromGraveUntilOwnTurn !== undefined &&
        p.turnsStarted <= card.meta.adventureFromGraveUntilOwnTurn || MTG.oracleAdventureFromGraveyardV69?.(this,p,card)===true)) {
        consider(card, 'graveyard', Object.assign({ adventure: true }, d.adventure));
      }
      if (d.oracleGraveWarpV88) for (const option of d.altCosts || []) {
        if (option.warp) consider(card, 'graveyard', option);
      }
      if (d.flashback && !d.c1920Strands && !card.meta._fbUsed) consider(card, 'graveyard', Object.assign({ flashback: true }, d.flashback));
      const grantedFlashback = (card.is('Instant') || card.is('Sorcery')) && !!card.def.cost &&
        (card.meta.flashbackUntil === this.turnNo || this.bf().some(source => source.ctrl === p && source.def.grantsFlashback));
      if (grantedFlashback) consider(card, 'graveyard', {
        flashback: true, altCostStr: card.def.cost, label: `Flashback ${card.def.cost}`,
      });
      if (d.jumpstart) consider(card, 'graveyard', Object.assign({ jumpstart: true }, d.jumpstart));
      if ((d.retrace||MTG.oracleRetraceAvailableV69?.(this,p,card)) && p.hand.some(c => c.is('Land'))) consider(card, 'graveyard', Object.assign({ retrace: true }, typeof d.retrace==='object'?d.retrace:{}));
      if (d.harmonize) {
        const harmonize = typeof d.harmonize === 'string' ? { cost: d.harmonize } : d.harmonize;
        consider(card, 'graveyard', {
          harmonize: true, altCostStr: harmonize.cost, exileAfter: true,
          label: `Harmonize ${harmonize.cost}`,
        });
      }
      if (d.escape) {
        if (p.graveyard.filter(c => c !== card).length >= (d.escape.exileN || 0))
          consider(card, 'graveyard', Object.assign({ escape: true }, d.escape));
      }
      if (card.meta.emryCastTurn === this.turnNo) consider(card, 'graveyard', { emry: true });
      const muldrothaSource = this.bf().find(source => source.ctrl === p && source.def.grantsGraveyardPermanentTypes);
      if (muldrothaSource && !card.is('Land')) {
        const used = p.turnState.gravePermanentTypesUsed || [];
        const available = ['Artifact', 'Creature', 'Enchantment', 'Planeswalker', 'Battle']
          .filter(type => card.is(type) && !used.includes(type));
        const permission = {
          muldrotha: true, muldrothaTypes: available,
          label: `Cast from graveyard as ${available.join('/')}`,
        };
        if (available.length) consider(card, 'graveyard', permission);
        if (!used.includes('Enchantment') && card.def.bestowCost) consider(card, 'graveyard', bestowAlternative(card, {
          muldrotha: true, muldrothaTypes: ['Enchantment'],
          label: `Bestow ${card.def.bestowCost} from graveyard as Enchantment`,
        }));
      }
      // Mayhem: only the exact object actually discarded by its owner this turn.
      if(MTG.OracleV8Mayhem?.available(this,p,card,d))consider(card,'graveyard',MTG.OracleV8Mayhem.alternative(d));
      else if(!MTG.OracleV8Mayhem&&d.mayhem&&card.meta._discardedTurn===this.turnNo)
        consider(card,'graveyard',Object.assign({mayhem:true,altCostStr:d.mayhem.cost},d.mayhem));
    }
    // exile zone plays (plot, Light Up the Stage, Theater, hideaway executed via effects granting)
    for (const card of p.exile) {
      if (card.oracleFaces) continue;
      if(this.oracleAirbendAvailable(p,card))consider(card,'exile',{oracleAirbendV10:true,altCostStr:'{2}',label:'Airbend {2}'});
      if (card.meta && card.meta.plotted && card.meta.plottedTurn<this.turnNo) consider(card, 'exile', { free: true, plotPlay: true, speed: 'sorcery' });
      if (foretellAvailable(this,p,card)) {
        for (const foretell of this.foretellChoices(card)) consider(card, 'exile', {
          ...(foretell.zkForetellGranted ? {zkForetellGranted: true} : {}),
          foretell: true,
          foretoldZoneVersion:card.zoneVersion,
          altCostStr: foretell.cost,
          speed: foretell.speed,
          label: `Foretell ${foretell.cost}`,
        });
      }
      if (this.hasExilePlayPermission(p, card)) {
        if (card.meta.needsOppLost && !this.players.some(q => q !== p && q.turnState.lifeLost > 0)) continue;
        const permission=Object.assign(
          card.meta.freePlay ? { free: true } : {},
          card.meta.anyColor ? { asThoughAnyColor: true } : {},
          card.meta.exileAfterPlay ? { exileAfter: true } : {},
          { consumeExilePermission: true });
        consider(card, 'exile', permission);
        if(!card.meta.freePlay&&card.def.bestowCost)consider(card,'exile',bestowAlternative(card,permission));
        if (!card.meta.freePlay && p.bloodcasterAlternative && p.bloodcasterAlternative.turn === this.turnNo && this.canPayLife(p,card.mv)) {
          consider(card, 'exile', {
            free: true, bloodcaster: true, lifeCost: card.mv,
            consumeExilePermission: true,
            exileAfter: !!card.meta.exileAfterPlay,
            asThoughAnyColor: !!card.meta.anyColor,
            label: `Plati ${card.mv} života umjesto mana cijene`,
          });
        }
      }
    }
    // ukradene karte: leže u TUĐEM egzilu ali ih smijem igrati JA (Klaw, Extract Power…)
    for (const q of this.players) {
      if (q === p) continue;
      for (const card of q.exile) {
        if (card.oracleFaces) continue;
        const m = card.meta;
        if (!m || m.playableBy !== p || !this.hasExilePlayPermission(p, card)) continue;
        const permission=Object.assign(
          m.freePlay ? { free: true } : {},
          m.anyColor ? { asThoughAnyColor: true } : {},
          m.exileAfterPlay ? { exileAfter: true } : {},
          { consumeExilePermission: true });
        consider(card, 'exile', permission);
        if(!m.freePlay&&card.def.bestowCost)consider(card,'exile',bestowAlternative(card,permission));
        if (!m.freePlay && p.bloodcasterAlternative && p.bloodcasterAlternative.turn === this.turnNo && this.canPayLife(p,card.mv)) {
          consider(card, 'exile', {
            free: true, bloodcaster: true, lifeCost: card.mv,
            asThoughAnyColor: !!m.anyColor,
            consumeExilePermission: true,
            exileAfter: !!m.exileAfterPlay,
            label: `Plati ${card.mv} života umjesto mana cijene`,
          });
        }
      }
    }
    const top = p.library[p.library.length - 1];
    const topSources=top&&!top.oracleFaces?this.bf().filter(source=>source.ctrl===p&&source.def.playTop):[];
    if (top && !top.oracleFaces && topSources.some(source=>source.def.playTop(this,source,top,p))) {
      consider(top, 'library', { fromTop: true });
      const bestowed=bestowAlternative(top,{fromTop:true});
      if(bestowed&&topSources.some(source=>source.def.playTop(this,source,MTG.OracleV8Permanents.bestowCastView(top),p)))consider(top,'library',bestowed);
      if (p.bloodcasterAlternative && p.bloodcasterAlternative.turn === this.turnNo && p.life > top.mv) {
        consider(top, 'library', {
          fromTop: true, free: true, bloodcaster: true, lifeCost: top.mv,
          label: `Plati ${top.mv} života umjesto mana cijene`,
        });
      }
    }
    for (const card of MTG.OracleV8Faces?.candidates(this, p) || []) {
      for (const option of MTG.OracleV8Faces.castCandidates(this, p, card)) consider(card, card.zone, option);
    }
    return out;
  };

  G.landPlayLimit = function (p) {
    return p.maxLands + this.bf().reduce((sum, source) => {
      if (source.ctrl !== p || source.cur.abilitiesDisabled || !source.def.additionalLandPlays) return sum;
      const extra = typeof source.def.additionalLandPlays === 'function'
        ? source.def.additionalLandPlays(this, source, p)
        : source.def.additionalLandPlays;
      return sum + Math.max(0, Number(extra) || 0);
    }, 0);
  };

  G.playableLands = function (p) {
    if (p.landsPlayed >= this.landPlayLimit(p)) return [];
    const out = p.hand.filter(card => !card.oracleFaces && card.is('Land'));
    if (this.bf().some(source => source.ctrl === p && !source.cur.abilitiesDisabled && (typeof source.def.playLandsFromGraveyard==='function'?source.def.playLandsFromGraveyard(this,source,p):source.def.playLandsFromGraveyard))) {
      out.push(...p.graveyard.filter(card => !card.oracleFaces && card.is('Land')));
    }
    if (!(p.turnState.gravePermanentTypesUsed || []).includes('Land') &&
      this.bf().some(source => source.ctrl === p && source.def.grantsGraveyardPermanentTypes)) {
      out.push(...p.graveyard.filter(card => !card.oracleFaces && card.is('Land')));
    }
    for (const owner of this.players) for (const card of owner.exile) {
      if(card.owner===p&&card.meta?.adventureExiled&&card.def.adventure&&!card.def.adventure.omen&&!card.oracleFaces&&card.is('Land')){out.push(card);continue;}
      if (card.meta?.c21SpellsOnly || card.oracleFaces || !card.is('Land') || !card.meta || card.meta.playableBy !== p || !this.hasExilePlayPermission(p, card)) continue;
      if (card.meta.spellsOnly) continue;
      if (card.meta.playableCondition && !card.meta.playableCondition(this, p, card)) continue;
      out.push(card);
    }
    const top = p.library[p.library.length - 1];
    if (top && !top.oracleFaces && top.is('Land') && this.bf().some(source =>
      source.ctrl === p && source.def.playTop && source.def.playTop(this, source, top, p))) out.push(top);
    for (const card of MTG.OracleV8Faces?.candidates(this, p) || []) if (!card.meta?.c21SpellsOnly && MTG.OracleV8Faces.landFaces(this, p, card).length) out.push(card);
    return [...new Set(out)].filter(card=>card.oracleFaces?MTG.OracleV8Faces.landFaces(this,p,card).some(face=>!(MTG.OracleV20?.handlers||[]).some(handler=>handler.canPlayLand?.(this,p,card,{oracleFace:face.key,definition:face.def,opts:{oracleFace:face.key}})===false)):!(MTG.OracleV20?.handlers||[]).some(handler=>handler.canPlayLand?.(this,p,card,{definition:card.def,opts:{}})===false));
  };

  // ponude koje NISU iz ruke (groblje/egzil) — UI ih mora eksplicitno prikazati
  MTG.offZoneCasts = function (casts) {
    return (casts || []).filter(e => e.card.zone !== 'hand' && e.from !== 'command');
  };

  G.spellTargetSpecs = function (card, castOpts, caster = card.owner) {
    const d = this.castDefinition(card, castOpts);
    if (castOpts && castOpts.faceDownCast) return null;
    if (castOpts && castOpts.splitHalf && d.splitHalves && d.splitHalves[castOpts.splitHalf]) {
      // A half may declare its targets as a function of the cast (Finish).
      const targets = d.splitHalves[castOpts.splitHalf].targets;
      return typeof targets === 'function' ? targets(this, card, castOpts, caster) : (targets || null);
    }
    if (castOpts && castOpts.splitFuse && d.splitHalves) {
      const right = d.splitHalves[castOpts.splitFuse];
      const resolved = targets => typeof targets === 'function' ? targets(this, card, castOpts, caster) || [] : targets || [];
      return [...resolved(d.targets), ...resolved(right && right.targets)];
    }
    if (castOpts && castOpts.adventure) {
      const targets = d.adventure.targets;
      return typeof targets === 'function' ? targets(this, card, castOpts, caster) : (targets || null);
    }
    if (castOpts && castOpts.room) return castOpts.room.targets || null;
    if (castOpts && castOpts.bestow) return d.bestowTarget || null;
    if (castOpts && castOpts.overloaded) return null;
    if (d.subtypes && d.subtypes.includes('Aura') && d.auraTarget) return d.auraTarget;
    if (typeof d.targets === 'function') return d.targets(this, card, castOpts, caster);
    return d.targets || null;
  };

  // Keep spell targeting distinguishable from activated and triggered abilities
  // during preview, target binding, copies and resolution revalidation.
  const spellTargetSpecsV59 = G.spellTargetSpecs;
  G.spellTargetSpecs = function (...args) {
    const colors = MTG.C1920?.castColors(this, args[0], args[1] || {});
    const mark = spec => {
      const marked = {...spec, oracleTargetActionV20: 'spell', ...(colors ? {oracleTargetColorsV20: colors} : {})};
      if (spec.oracleAlternativesV18) marked.oracleAlternativesV18 = spec.oracleAlternativesV18.map(mark);
      if (spec.bindOracleContext) marked.bindOracleContext = ctx => mark(spec.bindOracleContext(ctx));
      return marked;
    };
    return spellTargetSpecsV59.apply(this, args)?.map(mark) || null;
  };

  G.applyDemonstrate = async function (p, so, card) {
    const yes = await p.controller.decide(this, {
      type: 'chooseOption', prompt: `Demonstrate: copy ${card.name}? (the chosen opponent also gets a copy)`,
      options: [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }],
      aiHint: { kind: 'demonstrate', card },
    });
    if (yes !== 'yes') return false;
    const opponent = await MTG.E.chooseOpponent(this, p, {
      prompt: `Demonstrate — who also copies ${card.name}?`, goal: 'gift',
    });
    await this.copySpell(so, p, { mayNewTargets: true });
    if (opponent) {
      this.lg(`Demonstrate: ${opponent.name} takođe kopira ${card.name}.`);
      await this.copySpell(so, opponent, { mayNewTargets: true });
    }
    return true;
  };

  // CR 707.10: a spell copy keeps choices made while casting (modes, X,
  // additional-cost choices, divisions, and card-specific locked choices),
  // but it is not cast and did not itself spend mana, tap/convoked creatures,
  // use Treasures, or acquire later stack state such as countered/ward data.
  const COPIABLE_SPELL_CHOICE_KEYS = [
    'bdfGiftPlayer', 'quality', 'lifestreamX', 'c1516RevealMV', 'oracleRevealedCardV20', 'cwwRevealed',
    'striveTargets', 'counterDistribution', 'damageDivision',
    'pomSquad','pomKickerGreen','pomKickerBlue','pomHellkiteCounters','squadN', 'sacdN', 'sacdSnaps', 'additionalTapped', 'harmonizeCreature', 'discardedCards',
    'additionalLifePaid', 'additionalBlightPaid', 'additionalCostChoice',
    'oracleV4AdditionalCost', 'oracleSpliceV11', 'oracleV89DiscardMV',
  ];

  function cloneCopiableSpellChoice(value, seen = new Map()) {
    if (!value || typeof value !== 'object') return value;
    if (value instanceof MTG.CardInst || value instanceof MTG.Player) return value;
    if (seen.has(value)) return seen.get(value);
    if (Array.isArray(value)) {
      const out = [];
      seen.set(value, out);
      for (const entry of value) out.push(cloneCopiableSpellChoice(entry, seen));
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    const out = {};
    seen.set(value, out);
    for (const [key, entry] of Object.entries(value)) out[key] = cloneCopiableSpellChoice(entry, seen);
    return out;
  }

  function spellCopyChoices(so, extraKeys = []) {
    const choices = {};
    const stored = so.copiableChoices;
    if (stored) {
      for (const [key, value] of Object.entries(stored)) choices[key] = cloneCopiableSpellChoice(value);
      return choices;
    }
    for (const key of new Set(COPIABLE_SPELL_CHOICE_KEYS.concat(extraKeys))) {
      if (Object.prototype.hasOwnProperty.call(so, key)) choices[key] = cloneCopiableSpellChoice(so[key]);
    }
    return choices;
  }

  function rememberCopiableSpellChoices(so, extraKeys = []) {
    so.copiableChoices = spellCopyChoices(so, extraKeys);
  }

  // ============================================================
  // Casting
  // ============================================================
  async function proposeSpliceV11(game, player, card, definition, castOpts, cost, x) {
    if(castOpts.faceDownCast||!game.castHasType(card,castOpts,'Instant')&&!game.castHasType(card,castOpts,'Sorcery'))return [];
    const plans=[];
    while(true){
      const offered=player.hand.filter(candidate=>candidate!==card&&!plans.some(plan=>plan.card===candidate)).flatMap(candidate=>{
        const splice=candidate.def.oracleSpliceV11;
        if(!splice||splice.onto==='Arcane'&&!definition.subtypes?.includes('Arcane'))return [];
        const extra=U.parseCost(splice.cost),combined={...cost,pips:cost.pips.concat(extra.pips),generic:cost.generic+extra.generic};
        const specs=candidate.def.targets||[];
        if(typeof specs==='function'||candidate.def.modes||!candidate.def.resolve||
          !game.canPayMana(player,oracleAdditionalManaPreview(combined,cost),{card,castOpts},{xVal:x})||
          splice.paymentV23&&!MTG.OracleV23Spells.spliceFeasible(game,player,card,candidate,castOpts,combined,x,plans)||
          !game.canChooseTargets(specs,card,player,{x,so:{x,castOpts}}))return [];
        return [{card:candidate,version:candidate.zoneVersion,extra,specs}];
      });
      if(!offered.length)return plans;
      const answer=await player.controller.decide(game,{type:'chooseOption',
        prompt:card.name+' — Splice: choose the next card in resolution order',
        options:[...offered.map((plan,index)=>({key:String(index),label:plan.card.name+' — '+plan.card.def.oracleSpliceV11.cost,card:plan.card})),{key:'done',label:'Finish splicing'}],
        aiHint:{kind:'splice-v11',card}});
      if(answer==='done')return plans;
      if(!/^\d+$/.test(String(answer))||!offered[Number(answer)])return null;
      const plan=offered[Number(answer)];plans.push(plan);
      cost.generic+=plan.extra.generic;cost.pips=cost.pips.concat(plan.extra.pips);
    }
  }

  async function resolveSplicesV11(ctx, refs) {
    for(const part of ctx.so.oracleSpliceV11?.parts||[]){
      const targets=refs.slice(part.offset,part.offset+part.count).map(row=>{
        const current=item=>item.card instanceof MTG.CardInst&&item.card.zoneVersion!==item.version?null:item.card;
        return Array.isArray(row)?row.map(current).filter(Boolean):current(row);
      });
      await MTG.DEFS[part.name].resolve({...ctx,targets,oracleTargetOffset:part.offset});
    }
  }

  // The cost preview already prices starter, self and Oracle target
  // adjustments at their cheapest legal choice. Pursued Whale's tax ("spells
  // your opponents cast that target it cost {3} more") is added only once the
  // targets are locked in, so a bot aimed removal at a whale it could not pay
  // for, failed, and repeated the same pick in every later window. Its prompt
  // now leaves out taxed targets it cannot afford. Humans keep every legal
  // target; the payment step still decides for them.
  function aiAffordableTargetFilter(game, p, card, castOpts, cost, xVal, ctx) {
    if (!p.isAI || !MTG.CDK) return null;
    return (candidate, index) => {
      let extra;
      try { extra = MTG.CDK.whaleCost(game, p, [...ctx.targets.slice(0, index), candidate]); } catch { return true; }
      if (!(extra > 0)) return true;
      const net = cost.generic - (cost.xReduction || 0) + extra;
      const taxed = {...cost, generic: Math.max(0, net), xReduction: Math.max(0, -net)};
      return game.canPayMana(p, taxed, {card, castOpts, xVal}, {xVal, reservedLife: cost.lifeCost || 0});
    };
  }

  G.castSpell = async function (p, card, opts = {}) {
    // opts: {alt, from, xVal, aiChosen..., quickTargets}
    if (this.hasSplitSecond()) return false;
    if (MTG.OracleV8CastingLimits && !MTG.OracleV8CastingLimits.allowed(this,p,card,opts.alt||opts)) return false;
    if (p.turnState && p.turnState.cantCastAdditional && !opts.ignoreAdditionalCastLock) return false;
    const alt = opts.alt || null;
    if((opts.alt||opts).oracleBargainV10&&(!card.def.oracleBargainV10||(opts.alt||opts).faceDownCast))return false;
    if((opts.alt||opts).oracleOptionalCostV14&&(!card.def.oracleOptionalCostV14||(opts.alt||opts).faceDownCast||(opts.alt||opts).adventure))return false;
    if((alt||opts).oraclePrototypeV10&&(!card.def.oraclePrototypeV10||(alt||opts).faceDownCast))return false;
    if((alt||opts).oracleCleaveV10&&(!alt||!card.def.oracleCleaveCostV10||alt.altCostStr!==card.def.oracleCleaveCostV10||['free','bestow','faceDownCast','overloaded','flashback','jumpstart','retrace','escape','mayhem','foretell','plotPlay','harmonize','warp','evoke','blitz','dash','bloodcaster','oracleAlternativeCost'].some(key=>alt[key])))return false;
    if(alt?.oracleAirbendV10&&(!this.oracleAirbendAvailable(p,card)||(opts.from||card.zone)!=='exile'||alt.altCostStr!=='{2}'||['free','bestow','faceDownCast','overloaded','flashback','jumpstart','retrace','escape','mayhem','foretell','plotPlay','harmonize','warp','evoke','blitz','dash','bloodcaster','oracleAlternativeCost'].some(key=>alt[key])))return false;
    if(alt?.oracleAirbendV10&&!this.canCastTiming(p,card,{oracleFace:alt.oracleFace,adventure:alt.adventure,splitHalf:alt.splitHalf}))return false;
    if(alt?.warp&&card.zone!=='hand'&&!(card.zone==='graveyard'&&card.owner===p&&card.def.oracleGraveWarpV88))return false;
    if(alt?.madness){
      const permission=this._madnessCasting;
      if(!permission||permission.card!==card||permission.player!==p||permission.version!==card.zoneVersion||
        card.zone!=='exile'||!permission.cost||alt.altCostStr!==permission.cost||!this.canCastTiming(p,card,{speed:'instant'}))return false;
    }
    // Pitch-cost wrappers have already paid their costs before this entry.
    // These new alternatives instead require a live turn-history condition.
    if((alt?.surge||alt?.spectacle||alt?.oracleConditional)&&alt.cond&&!alt.cond(this,p,card))return false;
    const castOpts = alt ? Object.assign({}, alt) : {};
    if (opts.from !== undefined && castOpts.from === undefined) castOpts.from = opts.from;
    if(card.zone==='exile'&&card.faceDown&&card.meta?.foretold&&!castOpts.foretell)return false;
    // Interni card-scriptovi istorijski koriste i kraći top-level oblik
    // (`{free:true, exileAfter:true}`), dok UI legalne liste nose isto pod
    // `alt`. Normalizuj oba oblika u jednu autoritativnu cast putanju.
    for (const key of ['free', 'exileAfter', 'asThoughAnyColor', 'consumeExilePermission', 'speed', 'flash', 'miracle', 'oracleFace']) {
      if (opts[key] !== undefined && castOpts[key] === undefined) castOpts[key] = opts[key];
    }
    if(!plotCastAllowed(this,p,card,castOpts))return false;
    if((castOpts.from||card.zone)==='exile'&&!castOpts.free&&!castOpts.madness&&!castOpts.foretell&&
      castOpts.oracleImmediateCast===undefined&&!castOpts.starterPermission&&!castOpts.oracleAlternativeCost&&
      !this.hasExilePlayPermission(p,card)&&!this.castableList(p).some(row=>row.card===card&&row.from==='exile'))return false;
    if (castOpts.consumeExilePermission && !this.hasExilePlayPermission(p, card)) return false;
    if(castOpts.oracleImmediateCast!==undefined&&(!MTG.OracleV8PlayPermissions?.allowed(this,p,card,castOpts)||!this.canCastTiming(p,card,castOpts)))return false;
    if(castOpts.miracle&&!MTG.OracleV8Miracle.allowed(this,p,card,castOpts))return false;
    if (card.oracleFaces && !castOpts.faceDownCast) {
      const from = castOpts.from || card.zone;
      if (castOpts.oracleFace === undefined) {
        const choices = MTG.OracleV8Faces.castCandidates(this, p, card, from).map(option => ({...option, ...castOpts, oracleFace: option.oracleFace, name: option.name})).filter(option => {
          const definition = this.castDefinition(card, option);
          if (!this.canCastTiming(p, card, option) || definition.castCond && !definition.castCond(this, p, MTG.OracleV8Faces.view(card, option.oracleFace), option)) return false;
          const specs = this.spellTargetSpecs(card, option, p) || [];
          return specs.every(spec => spec.upTo || this.legalTargets(spec, card, p).length >= (spec.min ?? spec.count ?? 1)) && this.canPayMana(p, this.spellCost(p, card, option), {card, castOpts: option, xVal: 0});
        });
        if (!choices.length) return false;
        const chosen = choices.length === 1 ? '0' : await p.controller.decide(this, {
          type: 'chooseOption', prompt: `${card.oracleFaces.canonicalName}: choose a spell face`,
          options: choices.map((option, index) => ({key: String(index), label: option.label, face: option.oracleFace})),
          aiHint: {kind: 'oracleSpellFace', card},
        });
        const index = Number(chosen);
        if (!Number.isInteger(index) || !choices[index]) return false;
        return this.castSpell(p, card, {...opts, alt: choices[index]});
      }
      if (!MTG.OracleV8Faces.castChoiceAllowed(this, p, card, castOpts) || !this.canCastTiming(p, card, castOpts)) return false;
      const selected = this.castDefinition(card, castOpts);
      if (selected.castCond && !selected.castCond(this, p, MTG.OracleV8Faces.view(card, castOpts.oracleFace), castOpts)) return false;
      castOpts.name = selected.name;
    }
    const d = this.castDefinition(card, castOpts);
    if(castOpts.retrace&&(card.zone!=='graveyard'||card.owner!==p||!p.graveyard.includes(card)||
      (!d.retrace&&!MTG.oracleRetraceAvailableV69?.(this,p,card)&&
        !(castOpts.starterPermission&&MTG.StarterCasting?.allowed(this,p,card,castOpts)))||!p.hand.some(candidate=>candidate.is('Land'))))return false;
    if(d.oracleAdventureGraveV69&&castOpts.adventure&&card.zone==='graveyard'&&!castOpts.free&&
      castOpts.oracleImmediateCast===undefined&&!castOpts.flashback&&MTG.oracleAdventureFromGraveyardV69?.(this,p,card)!==true)return false;
    if(castOpts.vnBlitz&&(!MTG.VN.henzie(this,p,card,castOpts)||castOpts.blitz!==true||castOpts.free||castOpts.altCostStr!==d.cost||!this.castableList(p).some(e=>e.card===card&&e.from===(castOpts.from||card.zone)&&e.alt?.vnBlitz&&Object.keys(castOpts).every(k=>k==='from'||k==='xVal'||castOpts[k]===e.alt[k]))))return false;
    if(castOpts.afcRooftop&&(!MTG.AFC.rooftopLive(this,p,card,castOpts)||castOpts.altCostStr!=='{0}'||castOpts.free||!this.castableList(p).some(e=>e.card===card&&e.from===(castOpts.from||card.zone)&&e.alt?.afcRooftop&&Object.keys(castOpts).every(k=>k==='from'||k==='xVal'||castOpts[k]===e.alt[k]))))return false;
    if(castOpts.c1719Fist&&(!MTG.C1719?.fistLive(this,p)||castOpts.altCostStr!=='{W}{U}{B}{R}{G}'||castOpts.free||!this.castableList(p).some(e=>e.card===card&&e.from===(castOpts.from||card.zone)&&e.alt?.c1719Fist&&Object.keys(castOpts).every(k=>k==='from'||k==='xVal'||castOpts[k]===e.alt[k]))))return false;
    if(castOpts.starterPermission && !MTG.StarterCasting?.allowed(this,p,card,castOpts))return false;
    if(d.c21EndStepCast&&card.zone==='graveyard'&&castOpts.oracleImmediateCast===undefined){
      const offer=this.castableList(p).find(entry=>entry.card===card&&entry.from==='graveyard'&&Object.keys(castOpts).every(key=>key==='from'||key==='xVal'||castOpts[key]===entry.alt?.[key]));
      if(!offer||!this.canCastTiming(p,card,offer.alt||{}))return false;
    }
    // Recheck ordinary paid casts after the UI/AI offer was produced. In
    // particular, conditional flash can disappear before the action executes.
    // Legacy effect-driven free casts and explicit alternative permissions
    // keep their own timing routes (suspend, madness and immediate casts).
    // No printed mana cost is unpayable; effects can still provide a real
    // alternative or allow casting without paying the mana cost.
    if (!d.cost && !castOpts.free && castOpts.altCostStr === undefined) return false;
    if (['hand','command'].includes(castOpts.from || card.zone) && !castOpts.free && !castOpts.madness &&
      !this.canCastTiming(p, card, castOpts)) return false;
    const castView = card.oracleFaces && castOpts.oracleFace
      ? MTG.OracleV8Faces.view(card, castOpts.oracleFace) : card;
    if(!paidExileConditionAllowed(this,p,card,castOpts))return false;
    if(!selfGravePermissionAllowed(this,p,card,castOpts))return false;
    // Later announcements can add intrinsic Delve, kicker and buyback flags.
    // Revalidate the selected zone permission, rather than those cost choices.
    const paidGravePermissionOptions={...castOpts};
    if (d.castCond && !d.castCond(this, p, castView, castOpts)) return false;
    if(castOpts.adventure&&d.adventure?.castCond&&!d.adventure.castCond(this,p,card,castOpts))return false;
    let oracleAlternative=null,oracleAlternativeSourceVersion;
    const oracleCastingChoiceSourceVersion=d.oracleCastingChoice?card.zoneVersion:null;
    if(castOpts.foretell&&!foretellCastAllowed(this,p,card,castOpts))return false;
    if(d.oracleCastRestriction&&!d.oracleCastRestriction(this,card,p))return false;
    if(castOpts.oracleAlternativeCost||castOpts.oracleAlternativeId!==undefined) {
      oracleAlternative=(d.altCosts||[]).find(option=>option.oracleAlternativeCost&&option.oracleAlternativeId===castOpts.oracleAlternativeId);
      const permission=oracleAlternativeZonePermission(this,p,card,castOpts);
      if(!oracleAlternative||!permission||castOpts.oracleAlternativeCost!==true||castOpts.free||
        castOpts.altCostStr!==oracleAlternative.altCostStr||!this.canCastTiming(p,card,{...oracleAlternative,...permission})||
        oracleAlternative.cond&&!oracleAlternative.cond(this,p,card))return false;
      // UI/AI can carry a copied option. Its executable fields are never an
      // authority: reconstruct them from the registered card definition.
      const allowed=new Set([...Object.keys(oracleAlternative),...Object.keys(permission)]);
      if(Object.keys(castOpts).some(key=>!allowed.has(key)))return false;
      for(const key of Object.keys(castOpts))delete castOpts[key];
      Object.assign(castOpts,oracleAlternative,permission);
      oracleAlternativeSourceVersion=card.zoneVersion;
    } else if(d.altCosts?.some(option=>option.oracleAlternativeCost)&&castOpts.altCostStr!==undefined) {
      // Supplying only the reduced mana string must not skip the nonmana
      // payment. Other casting mechanics remain available only through an
      // actual current option, not a caller inventing a legacy flag.
      const other=this.castableList(p).find(entry=>entry.card===card&&entry.from===(castOpts.from||card.zone)&&
        entry.alt&&!entry.alt.oracleAlternativeCost&&entry.alt.altCostStr===castOpts.altCostStr&&
        Object.keys(castOpts).every(key=>['from','label','cond'].includes(key)||castOpts[key]===entry.alt[key]));
      if(!other)return false;
    }
    if(d.oracleMiracle&&castOpts.altCostStr!==undefined&&!MTG.OracleV8Miracle.allowed(this,p,card,castOpts)&&!oracleAlternative){
      const current=this.castableList(p).some(entry=>entry.card===card&&entry.alt&&!entry.alt.miracle&&entry.from===(castOpts.from||card.zone)&&Object.keys(castOpts).every(key=>key==='from'||castOpts[key]===entry.alt[key]));
      if(!current)return false;
    }
    if(castOpts.oracleAwaken&&!oracleAlternative?.oracleAwaken)return false;
    if(d.oracleKeywordPayments&&(castOpts.buybackPaid||castOpts._kicked||castOpts.flashback&&d.oracleKeywordPayments.flashback&&!oracleAlternative&&castOpts.altCostStr===undefined))return false;
    if(castOpts.mayhem&&!MTG.OracleV8Mayhem?.castAllowed(this,p,card,castOpts,d))return false;
    // `entwined` is an announced choice made inside this cast path. It is not
    // a public alternative-cost option and cannot be forged by a stale UI or
    // direct caller to bypass the mode/cost checks below.
    if(castOpts.entwined||castOpts.entwine)return false;
    if (castOpts.bestow && (castOpts.free || castOpts.altCostStr !== d.bestowCost || !d.bestowTarget?.length ||
      ['adventure','faceDownCast','overloaded','flashback','jumpstart','retrace','escape','mayhem','foretell','plotPlay','harmonize','warp','evoke','blitz','dash','bloodcaster'].some(key=>castOpts[key]))) return false;
    if (castOpts.jumpstart && ((castOpts.from || card.zone) !== 'graveyard' || card.zone !== 'graveyard' || !p.hand.some(candidate => candidate !== card))) return false;
    if(castOpts.overloaded&&(castOpts.free||!d.altCosts?.some(option=>option.overloaded&&option.altCostStr===castOpts.altCostStr)))return false;
    if (d.oracleSplit) {
      const from = castOpts.from || card.zone;
      if (!castOpts.splitHalf && !castOpts.splitFuse) {
        const choices = this.oracleSplitCastingOptions(card, from, castOpts).filter(option => {
          if (from === 'graveyard' && !option.isAftermath && !option.flashback && !option.free && !option.retrace && !option.jumpstart && option.oracleImmediateCast === undefined &&
              !(option.starterPermission && MTG.StarterCasting?.allowed(this,p,card,option))) return false;
          const specs = this.spellTargetSpecs(card, option, p) || [];
          return specs.every(spec => spec.upTo || this.legalTargets(spec, card, p).length >= (spec.min ?? spec.count ?? 1)) &&
            this.canPayMana(p, this.spellCost(p, card, option), {card, castOpts: option, xVal: 0});
        });
        if (!choices.length) return false;
        const key = choices.length === 1 ? '0' : await p.controller.decide(this, {
          type: 'chooseOption', prompt: `${card.name}: choose a split spell`,
          options: choices.map((option, i) => ({key: String(i), label: option.label})),
          aiHint: {kind: 'splitSpell', card},
        });
        if (!choices[Number(key)]) return false;
        return this.castSpell(p, card, {...opts, alt: choices[Number(key)]});
      }
      const face = d.oracleSplit.faces.find(entry => entry.key === castOpts.splitHalf);
      if (castOpts.splitHalf && (!face || castOpts.splitFuse || face.aftermath && from !== 'graveyard')) return false;
      if (castOpts.splitFuse && (!d.oracleSplit.fuse || castOpts.splitFuse !== 'right' || from !== 'hand')) return false;
      if (from === 'graveyard' && !face?.aftermath && !castOpts.flashback && !castOpts.free && !castOpts.retrace && !castOpts.jumpstart && !castOpts.escape && castOpts.oracleImmediateCast === undefined &&
          !(castOpts.starterPermission && MTG.StarterCasting?.allowed(this,p,card,castOpts))) return false;
      if (face?.aftermath) {castOpts.flashback = true; castOpts.isAftermath = true;}
      if (castOpts.altCostStr === undefined) castOpts.altCostStr = this.oracleSplitPrintedCost(card, castOpts);
    }
    if (castOpts.kotis) {
      const grant = card.meta._kotisGrant, source = grant && this.byIid(grant.sourceIid);
      if ((castOpts.from || card.zone) !== 'graveyard' || card.zone !== 'graveyard' ||
          !d.flashback?.kotis || !source || source.zone !== 'battlefield' || source.phasedOut ||
          source.ctrl !== p || source.cur?.abilitiesDisabled || this.turnPlayer !== p ||
          source.meta._kotisCastTurn === this.turnNo) return false;
    }
    if (castOpts.gravecrawler && !MTG.gravecrawlerCastAllowed(this,p,card,castOpts)) return false;
    if (castOpts.broodship && !MTG.broodshipCastAllowed(this,p,card,castOpts)) return false;
    const faceDownCast = !!castOpts.faceDownCast;
    // Delve is a way to pay the final generic cost, including X, taxes and
    // additional costs. It also works when another casting cost was chosen.
    if (castOpts.delve && !canUseDelve(this, card, castOpts,p)) return false;
    if (canUseDelve(this, card, castOpts,p)) castOpts.delve = true;
    if((MTG.OracleV20?.handlers||[]).some(handler=>handler.validateCastChoices?.(this,p,card,castOpts)===false))return false;
    const cost = this.spellCost(p, card, castOpts);
    if(await MTG.OracleV24Spells?.prepareDiscount?.(this,p,card,castOpts,cost)===false)return false;
    let muldrothaType = null;
    if (castOpts.muldrotha) {
      const used = p.turnState.gravePermanentTypesUsed || [];
      const available = (castOpts.muldrothaTypes || ['Artifact', 'Creature', 'Enchantment', 'Planeswalker', 'Battle'])
        .filter(type => this.castHasType(card, castOpts, type) && !used.includes(type));
      if (!available.length || !this.bf().some(source => source.ctrl === p && source.def.grantsGraveyardPermanentTypes)) return false;
      muldrothaType = available.length === 1 ? available[0] : await p.controller.decide(this, {
        type: 'chooseOption', prompt: `${card.name}: which Muldrotha permanent type permission?`,
        options: available.map(type => ({ key: type, label: type })),
        aiHint: { kind: 'muldrothaType', card, used },
      });
      if (!available.includes(muldrothaType)) return false;
    }

    // Harmonize can tap at most one creature as part of paying the spell.
    // Choose it before X so its power is included in the legal X range, but
    // do not tap it until every target/choice is legal and mana is paid.
    let harmonizeCreature = null;
    if (castOpts.harmonize && !castOpts.free) {
      const candidates = this.creatures(p).filter(creature => !creature.tapped);
      if (candidates.length) {
        const picked = await p.controller.decide(this, {
          type: 'chooseCards', from: candidates, min: 0, max: 1,
          prompt: `${card.name} — Harmonize: tap a creature to reduce the generic cost by its power?`,
          aiHint: { kind: 'harmonize', card },
        });
        if (picked && picked.length && candidates.includes(picked[0])) {
          harmonizeCreature = picked[0];
          cost.xReduction = (cost.xReduction || 0) + Math.max(0, harmonizeCreature.power);
        }
      }
    }

    // Optional kicker is announced before the total cost is paid. Preview its
    // conditional reductions on a separate cost, preserving the base cost if
    // the player declines and reserving the actual finalization for payment.
    const kickedManaPreview = (combined, base = cost) => {
      const preview = oracleAdditionalManaPreview({ ...combined,
        pips: combined.pips.map(pip => pip.slice()),
      }, base);
      const announcement = { kind: 'spell', card, ctrl: p, x: castOpts.xVal || 0,
        kicked: true, castOpts: { ...castOpts, _kicked: true } };
      for (const handler of MTG.OracleV20?.handlers || [])
        handler.finalizeSpellCost?.(this, p, card, announcement, preview);
      return preview;
    };
    const maximumSpellXWithKicker = () => {
      let maximum = this.maxAffordableX(p, cost, card, { castOpts });
      if (faceDownCast || castOpts.free) return maximum;
      const candidates = [];
      if (d.kicker && (!d.c1719VampireKicker || this.bf().some(c =>
          c.ctrl === p && !c.tapped && c.hasSub('Vampire'))) &&
          (!d.oracleKeywordPayments?.kicker || MTG.OracleV8KeywordPayments.canPay(this,p,card,'kicker')))
        candidates.push({ extra: U.parseCost(d.kicker.cost), minimumX: d.kicker.minX || 0 });
      for (const extra of d.oracleDualKickerV24 || [])
        candidates.push({ extra: U.parseCost(extra), minimumX: 0 });
      if (!d.squad && d.multikicker)
        candidates.push({ extra: U.parseCost(d.multikicker), minimumX: 0 });
      for (const { extra, minimumX } of candidates) {
        const combined = { ...cost, generic: cost.generic + extra.generic + (extra.x || 0) * minimumX,
          pips: cost.pips.concat(extra.pips) };
        const baseline = oracleAdditionalManaPreview(combined, cost);
        const preview = kickedManaPreview(combined);
        // Ordinary optional payments must not change the advertised X range
        // unless a conditional final-cost rule actually reduces this candidate.
        if (preview.generic - (preview.xReduction || 0) < baseline.generic - (baseline.xReduction || 0))
          maximum = Math.max(maximum, this.maxAffordableX(p, preview, card,
            { castOpts: { ...castOpts, _kicked: true } }));
      }
      return maximum;
    };

    // X
    let xVal = 0;
    if (cost.x && !castOpts.free || d.additionalCostX || d.lcSummons&&castOpts.flashback || castOpts.oracleFlashbackXV23) {
      let maxX = castOpts.oracleFlashbackXV23 ? MTG.OracleV23Spells.flashbackMaximum(this,p,card,castOpts,cost) : d.lcSummons&&castOpts.flashback ? p.graveyard.filter(c=>c!==card).length : d.additionalCostX ? Math.max(0,typeof d.additionalCostXMax==='function'?d.additionalCostXMax(this,card,p):p.life) : maximumSpellXWithKicker();
      if (typeof d.xMax === 'function') maxX = Math.min(maxX, Math.max(0, Number(d.xMax(this, card, p, castOpts)) || 0));
      let legalValues = this.legalXValues(p, card, castOpts, maxX);
      // Mana-value casting limits (Void Winnower: no even mana values) depend
      // on X. Offer only the values that keep the spell castable; otherwise a
      // bot announces the largest X and the cast fails silently afterwards.
      if (!legalValues && maxX <= 100) {
        const castable = [];
        for (let x = 0; x <= maxX; x++) if (this.canCastTiming(p, card, {...castOpts, xVal: x})) castable.push(x);
        if (castable.length && castable.length <= maxX) legalValues = castable;
      }
      if (legalValues && !legalValues.length) return false;
      const minX = legalValues ? legalValues[0] : 0;
      const maxChoice = legalValues ? legalValues[legalValues.length - 1] : maxX;
      const preferredXValues=this.oraclePreferredTargetXValues(p,card,this.spellTargetSpecs(card,castOpts,p),maxChoice);
      const oracleXDamage = (d.oracleImplementation || []).find(operation =>
        operation.kind === 'spell-damage' && operation.n === 'X');
      const oracleXDebuff = (d.oracleImplementation || []).find(operation =>
        operation.kind === 'spell-pump' && operation.power === '-X');
      xVal = opts.xVal !== undefined ? Number(opts.xVal) : await p.controller.decide(this, {
        type: 'chooseX', min: minX, max: maxChoice, values: legalValues || undefined, preferredXValues:preferredXValues||undefined,
        card, prompt: `X for ${card.name}?`,
        cost: cost.x ? { ...cost, pips: cost.pips.map(pip => pip.slice()) } : undefined,
        reason: d.xCostHint,
        aiHint: oracleXDamage
          ? { kind: 'oracleXDamage', card, operation: oracleXDamage }
          : oracleXDebuff
            ? { kind: 'oracleXDebuff', card, operation: oracleXDebuff }
          : { kind: 'chooseX', card },
      });
      xVal = Number(xVal);
      if((d.oracleVariableAdditionalXV19||castOpts.oracleFlashbackXV23)&&(!Number.isSafeInteger(xVal)||xVal<0||xVal>maxX))return false;
      if (legalValues) {
        if (!legalValues.includes(xVal)) {
          this.lg(`${card.name}: X=${Number.isFinite(xVal) ? xVal : '?'} nema legalnu metu.`);
          return false;
        }
      } else xVal = Math.max(0, Math.min(Number.isFinite(xVal) ? xVal : 0, maxX));
    }
    // CR 107.3b fixes X in a waived mana cost at zero. An independently
    // chosen X in an additional life payment (such as Hatred) still applies.
    if (castOpts.free && !d.additionalCostX) xVal = 0;
    // X mora biti vidljiv filterima meta (npr. "target creature with mana value X")
    castOpts.xVal = xVal;

    // kicker
    const dualKicks=MTG.OracleV24Spells?.chooseDualKicker?await MTG.OracleV24Spells.chooseDualKicker(this,p,card,castOpts,cost,xVal,
      (combined,base,announcement)=>announcement?.kicked?kickedManaPreview(combined,base):oracleAdditionalManaPreview(combined,base)):[];
    if(dualKicks===null)return false;
    let kicked = dualKicks.length>0;if(kicked)castOpts._kicked=true;
    let kickerPaymentsV17=dualKicks.length;
    // Casting without paying the mana cost replaces only that mana cost. The
    // player may still choose and must actually pay optional additional costs.
    if (d.kicker && !faceDownCast && (!d.c1719VampireKicker || this.bf().some(c=>c.ctrl===p&&!c.tapped&&c.hasSub('Vampire')))) {
      const kCost = U.parseCost(d.kicker.cost);
      const combined = { generic: cost.generic + kCost.generic, x: cost.x, xReduction: cost.xReduction || 0, pips: cost.pips.concat(kCost.pips) };
      if ((!d.oracleKeywordPayments?.kicker||MTG.OracleV8KeywordPayments.canPay(this,p,card,'kicker'))&&this.canPayMana(p, kickedManaPreview(combined), { card, castOpts: { ...castOpts, _kicked: true } }, { xVal })) {
        const yes = await p.controller.decide(this, {
          type: 'chooseOption', prompt: `${d.oracleKeywordPayments?.kicker?.label||'Kicker '+d.kicker.cost} for ${card.name}?`,
          options: [{ key: 'yes', label: 'Yes (kicked)' }, { key: 'no', label: 'No' }],
          aiHint: { kind: 'kicker', card },
        });
        if (yes === 'yes') {
          let kickerX=0;
          if(kCost.x){
            const preview={...combined,generic:combined.generic+(cost.x||0)*xVal,x:kCost.x};
            const min=d.kicker.minX||0,max=this.maxAffordableX(p,kickedManaPreview(preview),card,{forSpell:{card,castOpts:{...castOpts,_kicked:true}}});
            if(max<min)return false;
            const preferredXValues=d.wlmSkydiver?[...new Set(this.bf().filter(c=>c.is('Artifact')).map(c=>Math.max(min,c.mv)))].filter(n=>n<=max):undefined;
            kickerX=await p.controller.decide(this,{type:'chooseX',min,max,preferredXValues,card,prompt:'Choose X for kicker — '+card.name,aiHint:{kind:'chooseX',card}});
            if(!Number.isSafeInteger(kickerX)||kickerX<min||kickerX>max)return false;
            castOpts._kickerX=kickerX;
          }
          kicked = true; kickerPaymentsV17++; castOpts._kicked = true; cost.generic += kCost.generic+(kCost.x||0)*kickerX; cost.pips = cost.pips.concat(kCost.pips);
        }
      }
    }
    if (d.buyback && !faceDownCast) {
      const extra = U.parseCost(d.buyback);
      extra.generic=Math.max(0,extra.generic-this.bf().reduce((n,source)=>n+(source.cur?.abilitiesDisabled?0:source.def.oracleBuybackReductionV19||0),0));
      const combined = {...cost, generic: cost.generic + extra.generic, pips: cost.pips.concat(extra.pips)};
      if ((!d.oracleKeywordPayments?.buyback||MTG.OracleV8KeywordPayments.canPay(this,p,card,'buyback'))&&this.canPayMana(p, oracleAdditionalManaPreview(combined,cost), {card, castOpts}, {xVal})) {
        const answer = await p.controller.decide(this, {type:'chooseOption', prompt:`${d.oracleKeywordPayments?.buyback?.label||'Buyback '+d.buyback} for ${card.name}?`,
          options:[{key:'yes',label:'Pay buyback'},{key:'no',label:'Do not pay'}], aiHint:{kind:'kicker',card}});
        if (answer === 'yes') {castOpts.buybackPaid = true; cost.generic = combined.generic; cost.pips = combined.pips;}
      }
    }
    // squad / multikicker: plati N puta dodatnu cijenu
    let paidTimes = dualKicks.length;
    const repCostStr = faceDownCast ? null : (d.squad || d.multikicker || d.replicate);
    if (repCostStr) {
      const rCost = U.parseCost(repCostStr);
      const isMultikicker = !d.squad && !!d.multikicker;
      let maxN = 0;
      const boundCost={...cost,generic:cost.generic+(cost.x||0)*xVal,x:1};
      const bound=this.maxAffordableX(p,isMultikicker?kickedManaPreview(boundCost):boundCost,card,{castOpts})+(cost.oracleColoredReductionRemaining?.length||0);
      let low=0,high=bound+1;
      while(low+1<high){
        const k=low+Math.floor((high-low)/2);
        const comb={generic:cost.generic+rCost.generic*k,x:cost.x,xReduction:cost.xReduction||0,pips:cost.pips.concat(Array(k).fill(rCost.pips).flat())};
        if(this.canPayMana(p,isMultikicker?kickedManaPreview(comb):oracleAdditionalManaPreview(comb,cost),{card,castOpts:isMultikicker?{...castOpts,_kicked:true}:castOpts},{xVal}))low=k;else high=k;
      }
      maxN=low;
      if(d.multikickerMax)maxN=Math.min(maxN,Math.max(0,d.multikickerMax(this,card,p)));
      if (maxN > 0) {
        paidTimes = await p.controller.decide(this, {
          type: 'chooseX', min: 0, max: maxN, card,
          prompt: `${d.squad ? 'Squad' : d.replicate ? 'Replicate' : 'Multikicker'} ${repCostStr} — how many times?`,
          aiHint: { kind: 'squad', card },
        });
        paidTimes = Math.max(0, Math.min(paidTimes, maxN));
        if (paidTimes > 0) {
          if(isMultikicker){kicked=true;kickerPaymentsV17+=paidTimes;castOpts._kicked=true;}
          cost.generic += rCost.generic * paidTimes;
          for (let k = 0; k < paidTimes; k++) cost.pips = cost.pips.concat(rCost.pips);
        }
      }
    }
    const ordinaryKickerPaidV89=kicked;
    const stickerKickerV89=MTG.OracleV89?.chooseStickerKicker
      ?await MTG.OracleV89.chooseStickerKicker(this,p,card,castOpts,cost,xVal,kickedManaPreview):null;
    if(stickerKickerV89?.count){kicked=true;kickerPaymentsV17+=stickerKickerV89.count;castOpts._kicked=true;}
    const pomCastPlan=MTG.POM?await MTG.POM.prepareCast(this,p,card,castOpts,cost,xVal):{};
    if(!pomCastPlan)return false;
    const c1920ReplicatePlans=await MTG.C1920.replicatePayments(this,p,card,castOpts,cost,xVal);
    if(c1920ReplicatePlans===null)return false;
    // offspring (vlastiti ili od Zinnie)
    let offspring = false;
    let offspringCost = d.offspring;
    if (!faceDownCast && !offspringCost && this.castHasType(card, castOpts, 'Creature') && !castOpts.adventure) {
      for (const c of this.bf()) {
        if (c.ctrl === p && c.def.grantsOffspring) { offspringCost = c.def.grantsOffspring; break; }
      }
    }
    if (offspringCost && !faceDownCast) {
      const oCost = U.parseCost(offspringCost);
      const combined = { generic: cost.generic + oCost.generic, x: cost.x, xReduction: cost.xReduction || 0, pips: cost.pips.concat(oCost.pips) };
      if (this.canPayMana(p, oracleAdditionalManaPreview(combined,cost), { card }, { xVal })) {
        const yes = await p.controller.decide(this, {
          type: 'chooseOption', prompt: `Offspring ${offspringCost} for ${card.name} (1/1 copy)?`,
          options: [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }],
          aiHint: { kind: 'offspring', card },
        });
        if (yes === 'yes') { offspring = true; cost.generic += oCost.generic; cost.pips = cost.pips.concat(oCost.pips); }
      }
    }

    // modes
    let mode = null;
    if (d.modes && !faceDownCast && !(castOpts.overloaded)) {
      const pickN = modePickFor(this, p, card, Object.assign({}, castOpts, { _kicked: kicked }));
      const opts2 = d.modes.list.map((m, i) => ({ mode: m, index: i }))
        .filter(({ mode: candidateMode }) => {
          const candidateTargets = modeTargetsFor(this, candidateMode, card, Object.assign({}, castOpts, { xVal }));
          if (!this.canChooseTargets(candidateTargets, card, p, {x: xVal, so: {x: xVal, castOpts}})) return false;
          if (candidateMode.tierCost) {
            const tier = U.parseCost(candidateMode.tierCost);
            return this.canPayMana(p, oracleAdditionalManaPreview({
              generic: cost.generic + tier.generic,
              x: cost.x,
              xReduction: cost.xReduction || 0,
              pips: cost.pips.concat(tier.pips),
            },cost), { card }, { xVal });
          }
          return true;
        })
        .map(({ mode: candidateMode, index }) => Object.assign(
          { key: String(index), label: candidateMode.label }, candidateMode.aiMeta || {}));
      if (!opts2.length) return false;
      if (pickN !== 'any' && !d.modes.repeats && opts2.length < pickN) return false;
      const entwine=d.entwine,allModeKeys=d.modes.list.map((unused,index)=>String(index));
      const validEntwine=!!entwine&&!d.modes.repeats&&entwine.modeCount===d.modes.list.length&&
        Number.isInteger(entwine.printedChoice?.min)&&Number.isInteger(entwine.printedChoice?.max)&&
        entwine.printedChoice.min===(pickN==='any'?(d.modes.min??1):pickN)&&
        entwine.printedChoice.max===(pickN==='any'?d.modes.list.length:pickN)&&
        entwine.printedChoice.max<entwine.modeCount&&
        (entwine.cost?.kind==='mana'&&typeof entwine.cost.mana==='string'||
          entwine.cost?.kind==='sacrifice'&&entwine.cost.type==='Land'&&Number.isInteger(entwine.cost.n)&&entwine.cost.n>0);
      let canEntwine=validEntwine&&opts2.length===d.modes.list.length;
      if(canEntwine){
        const combined={generic:cost.generic,x:cost.x,xReduction:cost.xReduction||0,pips:cost.pips.slice()};
        if(entwine.cost.kind==='mana'){
          const extra=U.parseCost(entwine.cost.mana);combined.generic+=extra.generic;combined.pips=combined.pips.concat(extra.pips);
        }
        if(d.spreeCost)combined.generic+=d.spreeCost*d.modes.list.length;
        for(const printedMode of d.modes.list)if(printedMode.tierCost){const tier=U.parseCost(printedMode.tierCost);combined.generic+=tier.generic;combined.pips=combined.pips.concat(tier.pips);}
        canEntwine=this.canPayMana(p,oracleAdditionalManaPreview(combined,cost),{card,castOpts},{xVal});
        if(canEntwine&&entwine.cost.kind==='sacrifice')canEntwine=this.bf().filter(permanent=>permanent.ctrl===p&&permanent.is('Land')&&this.canSacrificeCost(permanent)).length>=entwine.cost.n;
      }
      let modeKeys;
      if(canEntwine){
        const costLabel=entwine.cost.kind==='mana'?entwine.cost.mana:`sacrifice ${entwine.cost.n} lands`;
        const answer=await p.controller.decide(this,{type:'chooseOption',prompt:`Entwine ${card.name} for ${costLabel}?`,
          options:[{key:'yes',label:`Choose all modes — ${costLabel}`},{key:'no',label:'Use the printed mode choice'}],
          aiHint:{kind:'entwine',card,cost:entwine.cost,modeCount:entwine.modeCount,printedMax:entwine.printedChoice.max}});
        if(answer==='yes'){castOpts.entwined=true;modeKeys=allModeKeys;}
      }
      const modeMinimum=castOpts.entwined?d.modes.list.length:pickN==='any'?(d.modes.min??1):pickN;
      const modeMaximum=castOpts.entwined?d.modes.list.length:pickN==='any'?d.modes.list.length:pickN;
      if(!modeKeys&&pickN === 1) {
        const k = await p.controller.decide(this, {
          type: 'chooseOption', prompt: `${card.name}: izaberi mod`, options: opts2,
          aiHint: Object.assign({ kind: 'mode', card, x: xVal }, d.modes.aiHint || {}),
        });
        modeKeys = [String(k)];
      } else if(!modeKeys) {
        const ks = await p.controller.decide(this, {
          type: 'chooseMulti', prompt: `${card.name}: izaberi ${pickN === 'any' ? 'bilo koji broj' : pickN} modova`,
          options: opts2, min: modeMinimum, max: modeMaximum,
          repeats: d.modes.repeats, aiHint: Object.assign({ kind: 'modes', card, x: xVal }, d.modes.aiHint || {}),
        });
        if (!Array.isArray(ks)) return false;
        modeKeys = ks.map(String);
      }
      // Announcement must contain only offered modes and obey the printed
      // count/repetition rules before mana or any additional cost is paid.
      if (modeKeys.length < modeMinimum || modeKeys.length > modeMaximum ||
          modeKeys.some(key => !opts2.some(option => option.key === key)) ||
          (!d.modes.repeats && new Set(modeKeys).size !== modeKeys.length)) return false;
      // Resolve in printed order, independently of the order of UI clicks.
      mode = modeKeys.map(Number).sort((a, b) => a - b);
      if(castOpts.entwined&&entwine.cost.kind==='mana'){
        const extra=U.parseCost(entwine.cost.mana);cost.generic+=extra.generic;cost.pips=cost.pips.concat(extra.pips);
      }
      // Spree modovi su dodatni troškovi, ne tekst koji se obračunava tek na
      // rezoluciji. Svaki izabrani mod povećava generički dio cijene.
      if (d.spreeCost) cost.generic += d.spreeCost * mode.length;
      if(d.oracleEscalateV10){
        const extra=U.parseCost(d.oracleEscalateV10);
        for(let i=1;i<mode.length;i++){cost.generic+=extra.generic;cost.pips=cost.pips.concat(extra.pips);}
      }
      for (const mi of mode) {
        const tierCost = d.modes.list[mi].tierCost;
        if (!tierCost) continue;
        const tier = U.parseCost(tierCost);
        cost.generic += tier.generic;
        cost.pips = cost.pips.concat(tier.pips);
      }
    }

    const splicePlans=await proposeSpliceV11(this,p,card,d,castOpts,cost,xVal);
    if(!splicePlans)return false;

    // build stack object early for target ctx
    const so = {
      kind: 'spell', card, ctrl: p,
      oracleDefinition: card.oracleFaces && !faceDownCast ? (MTG.OracleV88?.unpaintCastDefinition(d) || d) : null,
      name: faceDownCast
        ? 'Face-down creature spell'
        : (castOpts.adventure || castOpts.splitHalf || castOpts.splitFuse || castOpts.oracleFace) && castOpts.name ? castOpts.name : card.name,
      targets: [], x: xVal, mode,
      castOpts, kicked, kickerPaymentsV17, offspring, stickerKickerV89, from: opts.from || card.zone, copyOf: null,
      oracleFlashCleanupV10:!!d.oracleFlashCleanupV10&&!faceDownCast&&(this.turnPlayer!==p||!['main1','main2'].includes(this.phase)||this.stack.length>0||this.oracleResolutionDepthV10>0),
    };

    // targets
    // Keep internal target-count announcements out of validated casting permissions.
    let specs = this.spellTargetSpecs(card, {...castOpts,c1516X:xVal,c1516Kicks:paidTimes}, p);
    if(mode&&d.modes)specs=mode.flatMap(mi=>modeTargetsFor(this,d.modes.list[mi],card,{...castOpts,xVal}));
    if(splicePlans.length){
      specs=(specs||[]).slice();
      so.oracleSpliceV11={baseTargets:specs.length,parts:[]};
      for(const plan of splicePlans){
        so.oracleSpliceV11.parts.push({name:plan.card.name,offset:specs.length,count:plan.specs.length});
        specs.push(...plan.specs);
      }
    }
    if (specs) {
      so.targetSpecs = specs;
      // Target selection is still part of proposing the spell. No mana or
      // additional cost has been paid and the card has not moved yet, so the
      // human may safely abort here without rewinding game information.
      const ctx = {
        g: this, src: card, you: p, so, cancelable: !castOpts.suspend,
        quickTargets: Array.isArray(opts.quickTargets) ? opts.quickTargets.slice() : [],
      };
      const affordable = aiAffordableTargetFilter(this, p, card, castOpts, cost, xVal, ctx);
      if (affordable) ctx.targetChoiceFilter = affordable;
      const ok = await this.pickTargets(ctx, specs, card, p);
      if (!ok) {
        this.lg(ctx.cancelled ? `${card.name}: casting cancelled.` : `${card.name}: nema legalnih meta.`);
        return false;
      }
      so.targets = ctx.targets;
      so.targetIdentities = ctx.targetIdentities;
      so.targetSpecs = ctx.boundTargetSpecs || specs;
      so.wardTargets = ctx.wardTargets;
    } else if (mode && d.modes) {
      const specs2 = [];
      for (const mi of mode) specs2.push(...modeTargetsFor(this, d.modes.list[mi], card, {...castOpts,xVal}));
      if (specs2.length) {
        so.targetSpecs = specs2;
        const ctx = {
          g: this, src: card, you: p, so, cancelable: !castOpts.suspend,
          quickTargets: Array.isArray(opts.quickTargets) ? opts.quickTargets.slice() : [],
        };
        const affordable = aiAffordableTargetFilter(this, p, card, castOpts, cost, xVal, ctx);
        if (affordable) ctx.targetChoiceFilter = affordable;
        const ok = await this.pickTargets(ctx, specs2, card, p);
        if (!ok) {
          this.lg(ctx.cancelled ? `${card.name}: casting cancelled.` : `${card.name}: nema legalnih meta.`);
          return false;
        }
        so.targets = ctx.targets;
        so.targetIdentities = ctx.targetIdentities;
        so.targetSpecs = ctx.boundTargetSpecs || specs2;
        so.wardTargets = ctx.wardTargets;
      }
    }
    // A physical CardInst is reused after zone changes. Lock the identity of
    // each target at proposal time so blink/leave-and-return cannot turn the
    // newly created object into the original spell's target.
    so.targetIdentities ||= this.captureTargetIdentities(so.targets);
    if(this.starterTargetTax){
      const confirmed=this.starterTargetTax(p,card,{...castOpts,targets:so.targets});
      const net=cost.generic-(cost.xReduction||0)+confirmed-(cost.starterTargetTax||0);
      cost.generic=Math.max(0,net);cost.xReduction=Math.max(0,-net);cost.starterTargetTax=confirmed;
    }
    if(MTG.CDK)cost.generic+=MTG.CDK.whaleCost(this,p,so.targets);
    MTG.POM?.auraDiscount(this,p,card,so,cost);
    if(d.selfTargetCostAdjust){
      // Availability may use any legal qualifying target. Payment must use
      // only the targets actually chosen, after optional costs were proposed.
      const confirmed=d.selfTargetCostAdjust(this,card,p,{...castOpts,targets:so.targets,targetIdentities:so.targetIdentities});
      const confirmedGeneric=typeof confirmed==='object'?(confirmed?.generic||0):(confirmed||0);
      const proposedGeneric=typeof cost.targetCostAdjustment==='object'?(cost.targetCostAdjustment?.generic||0):(cost.targetCostAdjustment||0);
      const net=cost.generic-(cost.xReduction||0)+confirmedGeneric-proposedGeneric;
      cost.generic=Math.max(0,net);cost.xReduction=Math.max(0,-net);cost.targetCostAdjustment=confirmed;
      if(cost.targetColoredReduction?.length)cost.oracleColoredReductionV20=cost.oracleColoredReductionV20.filter(row=>!cost.targetColoredReduction.includes(row));
      cost.targetColoredReduction=confirmed?.coloredReductionV20?.slice()||[];
      if(cost.targetColoredReduction.length)(cost.oracleColoredReductionV20||=[]).push(...cost.targetColoredReduction);
    }
    if(MTG.oracleSpellTargetAdjustmentV65){
      const confirmed=MTG.oracleSpellTargetAdjustmentV65(this,p,card,{...castOpts,targets:so.targets,targetIdentities:so.targetIdentities})||{};
      const proposed=cost.globalTargetAdjustmentV65||{};
      const net=cost.generic-(cost.xReduction||0)+(confirmed.generic||0)-(proposed.generic||0);
      cost.generic=Math.max(0,net);cost.xReduction=Math.max(0,-net);
      cost.lifeCost=(cost.lifeCost||0)+(confirmed.life||0)-(proposed.life||0);cost.globalTargetAdjustmentV65=confirmed;
    }

    // Some spells lock in a division or another target-dependent choice while
    // they are being cast (for example Biogenic Upgrade).  Keep that choice on
    // the stack object so responses cannot retroactively change it.
    if(MTG.OracleV24Spells?.attachDiscount?.({g:this,you:p,src:card,so,castOpts})===false)return false;
    const prepareTargets = faceDownCast ? null
      : (castOpts.adventure && d.adventure && d.adventure.prepareTargets || d.prepareTargets);
    const preparedChoiceKeys = [];
    if (typeof prepareTargets === 'function') {
      const keysBeforePrepare = new Set(Object.keys(so));
      const prepared = await prepareTargets({ g: this, src: card, you: p, so, targets: so.oracleSpliceV11?so.targets.slice(0,so.oracleSpliceV11.baseTargets):so.targets, manaCost: cost });
      if (prepared === false) return false;
      for (const key of Object.keys(so)) if (!keysBeforePrepare.has(key)) preparedChoiceKeys.push(key);
    }
    for(const keyword of ['kicker','buyback'])if(d.oracleKeywordPayments?.[keyword]&&(keyword==='kicker'?ordinaryKickerPaidV89:castOpts.buybackPaid)){
      const keysBeforePrepare=new Set(Object.keys(so));
      if(!await MTG.OracleV8KeywordPayments.prepare({g:this,src:card,you:p,so,targets:so.targets,castOpts},keyword))return false;
      for(const key of Object.keys(so))if(!keysBeforePrepare.has(key))preparedChoiceKeys.push(key);
    }
    if(castOpts.oracleBargainV10&&!await MTG.oracleBargainPaymentV10.prepareTargets({g:this,src:card,you:p,so,targets:so.targets,strictCostChoices:true}))return false;
    if(castOpts.oracleOptionalCostV14&&!await MTG.OracleV14CastingCosts.prepare({g:this,src:card,you:p,so,targets:so.targets,manaCost:cost,castOpts}))return false;
    if(oracleAlternative) {
      const keysBeforePrepare=new Set(Object.keys(so));
      const oldPlanCount=(so.oracleCostPlans||[]).length;
      if(await oracleAlternative.oraclePrepareCosts({g:this,src:card,you:p,so,targets:so.targets,
        ...(oracleAlternative.oracleEmergeCost?{oracleEmergeManaCost:cost}:{}),castOpts})===false)return false;
      if(oracleAlternative.oracleEmergeCost){
        const plans=(so.oracleCostPlans||[]).slice(oldPlanCount),selections=plans.flatMap(plan=>plan.selections||[]);
        if(plans.length!==1||selections.length!==1||selections[0].cost.kind!=='sacrifice'||selections[0].cards.length!==1)return false;
        const sacrifice=selections[0].cards[0];
        const reduction=Math.max(0,Number(sacrifice.card.mv)||0);
        so.oracleEmergePayment={iid:sacrifice.card.iid,zoneVersion:sacrifice.zoneVersion,manaValue:reduction};
        cost.xReduction=(cost.xReduction||0)+reduction;
      }
      if(oracleAlternative.oracleSneakCost){
        const plans=(so.oracleCostPlans||[]).slice(oldPlanCount),returned=plans.flatMap(plan=>plan.returns||[]);
        if(returned.length!==1||!returned[0].attacking)return false;
        const defender=returned[0].attacking;
        so.oracleSneakPayment={returnedIid:returned[0].iid,defender:defender instanceof MTG.Player?
          {kind:'player',idx:defender.idx}:{kind:'permanent',iid:defender.iid,zoneVersion:defender.zoneVersion}};
      }
      for(const key of Object.keys(so))if(!keysBeforePrepare.has(key))preparedChoiceKeys.push(key);
    }

    // Strive je dodatna cijena određena nakon izbora meta: prva meta je u
    // osnovnoj cijeni, a svaka sljedeća dodaje odštampani strive trošak.
    if (d.strive) {
      const chosenTargets = (so.targets || []).flat().filter(Boolean).length;
      const extraTargets = Math.max(0, chosenTargets - 1);
      if (extraTargets > 0) {
        const striveCost = U.parseCost(d.strive);
        cost.generic += striveCost.generic * extraTargets;
        for (let i = 0; i < extraTargets; i++) cost.pips = cost.pips.concat(striveCost.pips);
      }
      so.striveTargets = chosenTargets;
    }

    if(d.oracleCastingChoice&&!faceDownCast&&!castOpts.adventure){
      if(card.zoneVersion!==oracleCastingChoiceSourceVersion)return false;
      if(!await MTG.OracleV8CastingChoices.prepare({g:this,you:p,src:card,so,manaCost:cost,castOpts},d.oracleCastingChoice))return false;
      preparedChoiceKeys.push('oracleCastingChoicePaid');
    }

    // additional costs
    const baseAdditionalCost=castOpts.adventure||faceDownCast?null:d.addlCost;
    const ac=castOpts.entwined&&d.entwine?.cost?.kind==='sacrifice'
      ? {...(baseAdditionalCost||{}),sacLand:(baseAdditionalCost?.sacLand||0)+d.entwine.cost.n,aiKind:'entwine'}
      : baseAdditionalCost;
    Object.assign(so,pomCastPlan);
    const paidAddl = { sacd: [], tapped: [], discarded: (pomCastPlan.pomDiscard||[]).map(r=>r.card), life: 0, blightCard: null, blightN: 0, choice: null };
    if(d.c1719TapVampire||d.c1719VampireKicker&&kicked){const pool=this.bf().filter(c=>c.ctrl===p&&!c.tapped&&c.hasSub('Vampire'));const [v]=await MTG.C1719.choose(this,p,pool,1,1,card.name+': tap an untapped Vampire');if(!v)return false;so.c1719KickerVampire=MTG.C1719.row(v);paidAddl.tapped.push(v);}
    if(MTG.CDK&&!await MTG.CDK.prepareCosts(this,p,card,so,paidAddl))return false;
    if(d.oracleTapCostV20&&!await MTG.OracleV20Costs.prepareTapCost({g:this,you:p,src:card,so},paidAddl))return false;
    if(castOpts.starterPermission && !await MTG.StarterCasting.prepare({g:this,src:card,you:p,so},paidAddl))return false;
    if (ac) {
      if (ac.sacCreature || ac.sacArtifactOrCreature || ac.sacAnyCreatures || ac.sacCreaturesEqualTargets || ac.sacLand) {
        const pool = this.bf().filter(c => c.ctrl === p &&
          (ac.sacLand ? c.is('Land') : ac.sacCreature ? c.is('Creature') : ac.sacArtifactOrCreature ? (c.is('Artifact') || c.is('Creature')) : c.is('Creature')) &&
          (!ac.sacCreatureFilter || ac.sacCreatureFilter(this, c, p, card)) &&
          this.canSacrificeCost(c));
        const targetCount = ac.sacCreaturesEqualTargets
          ? (so.targets || []).flat().filter(Boolean).length
          : null;
        const fixedSacrifice = ac.sacLand ? Math.max(1, Number(ac.sacLand) || 1) : 1;
        const min = targetCount !== null ? targetCount : (ac.sacAnyCreatures ? 0 : fixedSacrifice);
        const max = targetCount !== null ? targetCount : (ac.sacAnyCreatures ? pool.length : fixedSacrifice);
        if (pool.length < min) return false;
        const picked = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min, max, prompt: `${card.name}: žrtvuj (${min}-${max})`,
          aiHint: { kind: ac.aiKind || 'addlSac', card, required: min },
        });
        if (picked.length < min) return false;
        paidAddl.sacd = picked;
      }
      if (ac.tapCreaturesForExtraModes) {
        const required = Math.max(0, typeof ac.tapCreaturesForExtraModes === 'function'
          ? Number(ac.tapCreaturesForExtraModes(this, p, card, so)) || 0
          : Math.max(0, (so.mode || []).length - 1));
        const pool = this.creatures(p).filter(creature => !creature.tapped);
        if (pool.length < required) return false;
        if (required > 0) {
          const picked = await p.controller.decide(this, {
            type: 'chooseCards', from: pool, min: required, max: required,
            prompt: `${card.name}: tap ${required} untapped creature${required === 1 ? '' : 's'} for escalate`,
            aiHint: { kind: 'addlTap', card, required },
          });
          if (picked.length !== required || picked.some(creature => !pool.includes(creature))) return false;
          paidAddl.tapped = picked;
        }
      }
      if (ac.discard || ac.discardX) {
        const pool = p.hand.filter(c => c !== card);
        const n = ac.discardX ? xVal : ac.discard;
        if (pool.length < n) return false;
        const picked = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: n, max: n, prompt: `${card.name}: odbaci ${n}`,
          aiHint: { kind: 'addlDiscard', card },
        });
        if (!Array.isArray(picked) || picked.length !== n || new Set(picked).size !== n || picked.some(c => !pool.includes(c))) return false;
        paidAddl.discarded = picked;
      }
      if (ac.discardOrLife) {
        const discardPool = p.hand.filter(c => c !== card);
        const options = [];
        if (discardPool.length) options.push({ key: 'discard', label: 'Odbaci kartu' });
        if (this.canPayLife(p,ac.discardOrLife)) options.push({ key: 'life', label: `Plati ${ac.discardOrLife} života` });
        if (!options.length) return false;
        const choice = options.length === 1 ? options[0].key : await p.controller.decide(this, {
          type: 'chooseOption', prompt: `${card.name}: dodatna cijena`, options,
          aiHint: { kind: ac.choiceKind || 'discardOrLife', card, life: ac.discardOrLife },
        });
        paidAddl.choice = options.some(option => option.key === choice) ? choice : options[0].key;
        if (paidAddl.choice === 'discard') {
          const picked = await p.controller.decide(this, {
            type: 'chooseCards', from: discardPool, min: 1, max: 1,
            prompt: `${card.name}: odbaci kartu`, aiHint: { kind: 'addlDiscard', card },
          });
          if (!picked.length) return false;
          paidAddl.discarded.push(picked[0]);
        } else paidAddl.life += ac.discardOrLife;
      }
      if (ac.lifeX) {
        const targeted = (so.targets || []).flat().filter(Boolean).length;
        const minLife = ac.divideAmongTargets ? targeted : 0;
        const maxLife=ac.divideAmongTargets&&targeted===0?0:this.maxLifePaymentV92(p);
        const thresholds = [...new Set(this.bf().filter(c => c.is('Creature'))
          .map(c => Math.max(0, c.toughness)).filter(n=>n<=maxLife))].sort((a, b) => a - b);
        const chosen = await p.controller.decide(this, {
          type: 'chooseX', min: minLife, max: maxLife, thresholds, src: card,
          prompt: `${card.name}: plati X života`,
          aiHint: { kind: ac.aiKind || 'lifeX', card, targets: (so.targets || []).flat().filter(Boolean) },
        });
        if(!Number.isSafeInteger(chosen)||chosen<minLife||chosen>maxLife)return false;paidAddl.life=chosen;
      }
      if (ac.optionalBlight) {
        const pool = this.creatures(p);
        if (pool.length) {
          const choice = await p.controller.decide(this, {
            type: 'chooseOption', prompt: `${card.name}: plati dodatni Blight ${ac.optionalBlight}?`,
            options: [{ key: 'yes', label: `Yes — Blight ${ac.optionalBlight}` }, { key: 'no', label: 'No' }],
            aiHint: { kind: 'burningCuriosity', card, n: ac.optionalBlight },
          });
          if (choice === 'yes') {
            const picked = await p.controller.decide(this, {
              type: 'chooseCards', from: pool, min: 1, max: 1,
              prompt: `Blight ${ac.optionalBlight}: izaberi svoje stvorenje`,
              aiHint: { kind: 'blight', n: ac.optionalBlight, source: card },
            });
            if (!picked.length) return false;
            paidAddl.blightCard = picked[0];
            paidAddl.blightN = ac.optionalBlight;
          }
        }
      }
    }
    // Casualty and conspire are optional additional costs paid as the spell is
    // cast. Paying one queues a reflexive trigger that copies that same spell.
    let casualtyPaid = [], conspirePaid = [];
    const casualtyInstances=[...(!faceDownCast&&!castOpts.adventure&&(Number.isInteger(d.casualty)||d.v92ObCasualty)?[{n:d.v92ObCasualty?'X':d.casualty,variableV92:!!d.v92ObCasualty}]:[]),...(!faceDownCast?this.vnCasualties?.(p,card,castOpts)||[]:[])];
    for (const casualty of casualtyInstances) {
      const pool = this.creatures(p).filter(c => c !== card && c.power >= (casualty.variableV92?0:casualty.n) &&
        !paidAddl.sacd.includes(c) && this.canSacrificeCost(c));
      if (pool.length) {
        const answer = await p.controller.decide(this, { type: 'chooseOption',
          prompt: `Casualty ${casualty.n} for ${card.name} — sacrifice a creature to copy it?`,
          options: [{ key: 'yes', label: 'Pay casualty' }, { key: 'no', label: 'Do not pay' }],
          aiHint: { kind: 'kicker', card } });
        if (answer === 'yes') {
          const picked = await p.controller.decide(this, { type: 'chooseCards', from: pool, min: 1, max: 1,
            prompt: `Casualty ${casualty.n}: sacrifice which creature?`,
            aiHint: { kind: 'addlSac', card, required: 1 } });
          const victim = Array.isArray(picked) ? picked[0] : picked;
          if (victim && pool.includes(victim)) { paidAddl.sacd = paidAddl.sacd.concat([victim]); casualtyPaid.push({...casualty,...(casualty.variableV92?{powerV92:Math.max(0,victim.power)}:{})}); }
        }
      }
    }
    const conspireSources=[...(!faceDownCast&&!castOpts.adventure&&d.conspire?[null]:[]),...MTG.C1920.conspireSources(this,p,card,castOpts)];
    for (const conspireSource of conspireSources) {
      const spellColors = new Set(MTG.C1920.castColors(this,card,castOpts));
      const pool = this.creatures(p).filter(c => !c.tapped && !paidAddl.tapped.includes(c) &&
        (c.colors || []).some(color => spellColors.has(color)));
      if (pool.length >= 2) {
        const answer = await p.controller.decide(this, { type: 'chooseOption',
          prompt: `Conspire ${card.name} — tap two creatures that share a color with it to copy it?`,
          options: [{ key: 'yes', label: 'Pay conspire' }, { key: 'no', label: 'Do not pay' }],
          aiHint: { kind: 'kicker', card } });
        if (answer === 'yes') {
          const picked = await p.controller.decide(this, { type: 'chooseCards', from: pool, min: 2, max: 2,
            prompt: 'Conspire: tap which two creatures?', aiHint: { kind: 'addlTap', card, required: 2 } });
          if (Array.isArray(picked) && picked.length === 2 && new Set(picked).size === 2 &&
            picked.every(creature => pool.includes(creature))) {
            paidAddl.tapped = paidAddl.tapped.concat(picked);
            conspirePaid.push(conspireSource);
          } else return false;
        }
      }
    }
    if (ac && ac.lifeX && ac.divideAmongTargets && paidAddl.life > 0) {
      const targets = (so.targets || []).flat().filter(Boolean);
      const division = await MTG.E.divideDamage(this, p, card, targets, paidAddl.life, {
        aiKind: 'fireCovenantDamage',
      });
      if (!division) return false;
      so.damageDivision = division;
    }
    if (castOpts.jumpstart) {
      const pool = p.hand;
      if (!pool.length) return false;
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: pool, min: 1, max: 1, prompt: `Jump-start: odbaci kartu`,
        aiHint: { kind: 'addlDiscard', card },
      });
      if (!picked.length) return false;
      paidAddl.discarded = picked;
    }
    let retracePayment=null;
    if (castOpts.retrace) {
      const pool = p.hand.filter(c => c.is('Land'));
      if (!pool.length) return false;
      const versions=new Map(pool.map(candidate=>[candidate,candidate.zoneVersion]));
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: pool, min: 1, max: 1, prompt: `Retrace: odbaci land`,
        aiHint: { kind: 'addlDiscard', card },
      });
      if(!Array.isArray(picked)||picked.length!==1||!pool.includes(picked[0])||picked[0].zone!=='hand'||
        picked[0].zoneVersion!==versions.get(picked[0])||!p.hand.includes(picked[0])||!picked[0].is('Land'))return false;
      paidAddl.discarded = picked;
      retracePayment={card:picked[0],version:versions.get(picked[0])};
    }
    const kotisExiled = castOpts.kotis ? MTG.kotisCastPaymentCards(this, p, card, so) : [];
    if (!kotisExiled) return false;
    const broodshipLand = castOpts.broodship ? MTG.broodshipCastPaymentLand(this,p,card,so) : null;
    if (castOpts.broodship && (!broodshipLand || paidAddl.sacd.includes(broodshipLand))) return false;
    if(MTG.OracleV23Spells&&!await MTG.OracleV23Spells.prepareSplice({g:this,you:p,src:card,so,castOpts},splicePlans,paidAddl,cost))return false;
    for(const handler of MTG.OracleV20?.handlers||[])handler.finalizeSpellCost?.(this,p,card,so,cost);
    cost.oracleSpellCostFloorV67=spellManaFloorV67(this);
    if((MTG.OracleV20?.handlers||[]).some(handler=>handler.validateCastChoices?.(this,p,card,castOpts)===false))return false;
    const manaPaymentOptions = {
      reservedEnergy:(castOpts.pomEnergyCost||0)+(castOpts.oracleReplicateEnergyV23||0),
      validateExtraV20:()=> plotCastAllowed(this,p,card,castOpts)&&paidExileConditionAllowed(this,p,card,castOpts)&&selfGravePermissionAllowed(this,p,card,paidGravePermissionOptions)&&
        (!castOpts.starterPermission||MTG.StarterCasting.validate({g:this,src:card,you:p,so}))&&
        (!MTG.OracleV89||MTG.OracleV89.validateCast(this,p,card,so))&&
        (castOpts.oracleImmediateCast===undefined||MTG.OracleV8PlayPermissions?.allowed(this,p,card,castOpts)&&this.canCastTiming(p,card,castOpts))&&
        (!delveExiled.length||canUseDelve(this,card,castOpts,p))&&
        !(MTG.OracleV20?.handlers||[]).some(handler=>handler.validateCastChoices?.(this,p,card,castOpts)===false)&&(!MTG.OracleV23Spells||MTG.OracleV23Spells.validateSplice({g:this,you:p,src:card,so,castOpts}))&&(!d.oracleTapCostV20||MTG.OracleV20Costs.validateTapCost(this,p,card,so))&&(!d.oracleRevealCostV20||MTG.C1516.current(so.c1516Reveal)&&p.hand.includes(so.c1516Reveal.card)),
      xVal, isSpell: true,
      manualMana: !!d.manualManaPayment,
      excludeCards: paidAddl.tapped.concat(harmonizeCreature ? [harmonizeCreature] : [], so.oracleCastingChoicePlan?.kind === 'tapPermanent' ? [so.oracleCastingChoicePlan.card] : [], d.oracleOptionalCostV14?.kind==='teamwork'?(so.oracleOptionalPlanV14?.cards||[]).map(row=>row.card):[]),
      protectedSacrifices: paidAddl.sacd.concat(paidAddl.discarded,d.c1516RevealCreature?[so.c1516Reveal.card]:[],(so.pomExile||[]).map(r=>r.card),kotisExiled, broodshipLand ? [broodshipLand] : [], (so.oracleCostPlans || []).flatMap(plan => [...plan.sacrifices, ...(plan.discards || []), ...(plan.exiles || []), ...(plan.returns || []), ...(plan.handExiles || [])]), so.oracleCastingChoicePlan?.card ? [so.oracleCastingChoicePlan.card] : [], (so.oracleOptionalPlanV14?.cards||[]).map(row=>row.card), MTG.OracleV23Spells?.protectedChoices?.({g:this,you:p,src:card,so,castOpts})||[],MTG.OracleV89?.reservedCards(so)||[],(so.counterCostV90?.rows||[]).map(row=>row.card)),
      reservedCounters:[...(so.cdkPlan?.counters||[]),...(MTG.OracleV89?.reservedCounters(so)||[]),...(so.counterCostV90?MTG.OracleV8CounterCosts.reservations(so.counterCostV90.rows):[])],
      reservedLife: (cost.lifeCost||0)+paidAddl.life + (so.oracleCostPlans || []).reduce((sum, plan) => sum + plan.life, 0),
      reservedLifePlansV92:[{life:cost.lifeCost||0},...(so.oracleCostPlans||[]).map(plan=>({life:plan.life||0,remove:[...(plan.sacrifices||[]),...(plan.returns||[])]})),{life:paidAddl.life,remove:paidAddl.sacd}],
    };
    // Lock the selected graveyard objects before paying any resources.
    const graveyardVersions = new Map(p.graveyard.map(candidate => [candidate, candidate.zoneVersion]));
    const validExileSelection = (picked, available, min, max) => Array.isArray(picked) &&
      picked.length >= min && picked.length <= max && new Set(picked).size === picked.length &&
      picked.every(candidate => available.includes(candidate) && candidate.zone === 'graveyard' &&
        p.graveyard.includes(candidate) && candidate.zoneVersion === graveyardVersions.get(candidate));
    let additionalExiled=(pomCastPlan.pomExile||[]).map(r=>r.card);
    if((d.additionalExileGraveyardX||d.lcSummons&&castOpts.flashback)&&!faceDownCast){
      const available=p.graveyard.filter(c=>c!==card&&!kotisExiled.includes(c));
      additionalExiled=await MTG.C14.choose(this,p,available,xVal,xVal,card.name+': exile '+xVal+' graveyard cards as a cost','delve');
      if(!validExileSelection(additionalExiled,available,xVal,xVal))return false;
    }
    let delveExiled = [];
    if (castOpts.delve) {
      const avail = p.graveyard.filter(c => c !== card && !kotisExiled.includes(c));
      const generic = Math.max(0, cost.generic + (cost.x || 0) * xVal - (cost.xReduction || 0),
        (cost.oracleSpellCostFloorV67||0)-cost.pips.filter(pip=>!pip.includes('PHY')).length);
      const maxDelve = Math.min(generic, avail.length);
      const canPayAfter = count => this.canPayMana(p,
        { ...cost, xReduction: (cost.xReduction || 0) + count,oracleDelveReductionV67:count }, { card, castOpts, xVal }, manaPaymentOptions);
      if (!canPayAfter(maxDelve)) return false;
      let minDelve = 0, upper = maxDelve;
      while (minDelve < upper) {
        const mid = Math.floor((minDelve + upper) / 2);
        if (canPayAfter(mid)) upper = mid; else minDelve = mid + 1;
      }
      if (maxDelve) {
        const picked = await p.controller.decide(this, {
          type: 'chooseCards', from: avail, min: minDelve, max: maxDelve,
          prompt: `Delve: exile from the graveyard (${minDelve}–${maxDelve} cards; each pays for {1})`,
          aiHint: { kind: 'delve', card, keepTargets: (so.targets || []).flat(Infinity),
            canPayRemaining: picked => validExileSelection(picked, avail, minDelve, maxDelve) && canPayAfter(picked.length) },
        });
        if (!validExileSelection(picked, avail, minDelve, maxDelve)) return false;
        delveExiled = picked;
        cost.xReduction = (cost.xReduction || 0) + picked.length;
        cost.oracleDelveReductionV67=picked.length;
      }
    }
    // escape exile cost — SAMO se bira ovdje. Stvarni egzil ide tek nakon što je
    // mana plaćena (CR 601.2h: ako plaćanje ne uspije, cijelo bacanje se poništava).
    let escapeExiled = [];
    if (castOpts.escape) {
      const avail = p.graveyard.filter(c => c !== card && !delveExiled.includes(c) && !kotisExiled.includes(c));
      const need = castOpts.exileN || 0;
      if (avail.length < need) return false;
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: avail, min: need, max: need, prompt: `Escape: exile ${need} cards`,
        aiHint: { kind: 'delve', card },
      });
      if (!validExileSelection(picked, avail, need, need)) return false;
      escapeExiled = picked;
    }

    if(MTG.CDK&&!MTG.CDK.validateCosts(this,p,card,so))return false;
    if(d.oracleTapCostV20&&!MTG.OracleV20Costs.validateTapCost(this,p,card,so))return false;
    if(MTG.POM&&!MTG.POM.validateCast(this,p,card,so))return false;
    // Recheck planned Oracle costs before any mana or cards are consumed.
    if(so.c1719KickerVampire&&(!MTG.C1719.current(so.c1719KickerVampire)||so.c1719KickerVampire.card.ctrl!==p||so.c1719KickerVampire.card.tapped||!so.c1719KickerVampire.card.hasSub('Vampire')))return false;
    if(castOpts.c1719Fist&&!MTG.C1719.fistLive(this,p))return false;
    if(castOpts.vnBlitz&&!MTG.VN.henzie(this,p,card,castOpts))return false;
    if(castOpts.afcRooftop&&!MTG.AFC.rooftopLive(this,p,card,castOpts))return false;
    if(so.afcGorexRows?.some(r=>!MTG.AFC.current(r)||r.card.owner!==p||!r.card.is('Creature')||[...additionalExiled,...delveExiled,...escapeExiled,...kotisExiled].includes(r.card)))return false;
    if(castOpts.starterPermission && !MTG.StarterCasting.validate({g:this,src:card,you:p,so}))return false;
    if(!paidExileConditionAllowed(this,p,card,castOpts))return false;
    if(!selfGravePermissionAllowed(this,p,card,paidGravePermissionOptions))return false;
    if(!plotCastAllowed(this,p,card,castOpts))return false;
    if(delveExiled.length&&!canUseDelve(this,card,castOpts,p))return false;
    if (!validExileSelection([...kotisExiled, ...delveExiled, ...escapeExiled, ...additionalExiled], p.graveyard,
      kotisExiled.length + delveExiled.length + escapeExiled.length + additionalExiled.length, kotisExiled.length + delveExiled.length + escapeExiled.length + additionalExiled.length)) return false;
    if (castOpts.kotis && !MTG.kotisCastPaymentCards(this, p, card, so)) return false;
    if (castOpts.broodship && MTG.broodshipCastPaymentLand(this,p,card,so) !== broodshipLand) return false;
    if (MTG.OracleV8CastingLimits && !MTG.OracleV8CastingLimits.allowed(this,p,card,castOpts)) return false;
    if(so.oracleCastingChoicePlan&&!MTG.OracleV8CastingChoices.validate({g:this,you:p,src:card,so},d.oracleCastingChoice))return false;
    if(castOpts.oracleOptionalCostV14&&!MTG.OracleV14CastingCosts.validate({g:this,you:p,src:card,so}))return false;
    if(castOpts.foretell&&!foretellCastAllowed(this,p,card,castOpts))return false;
    if(castOpts.oracleImmediateCast!==undefined&&(!MTG.OracleV8PlayPermissions?.allowed(this,p,card,castOpts)||!this.canCastTiming(p,card,castOpts)))return false;
    if(castOpts.retrace&&!d.retrace&&!MTG.oracleRetraceAvailableV69?.(this,p,card)&&
      !(castOpts.starterPermission&&MTG.StarterCasting?.validate({g:this,src:card,you:p,so})))return false;
    if(d.oracleAdventureGraveV69&&castOpts.adventure&&card.zone==='graveyard'&&!castOpts.free&&
      castOpts.oracleImmediateCast===undefined&&!castOpts.flashback&&MTG.oracleAdventureFromGraveyardV69?.(this,p,card)!==true)return false;
    if(retracePayment&&(retracePayment.card.zone!=='hand'||retracePayment.card.zoneVersion!==retracePayment.version||
      !p.hand.includes(retracePayment.card)||!retracePayment.card.is('Land')))return false;
    if(castOpts.miracle&&!MTG.OracleV8Miracle.allowed(this,p,card,castOpts))return false;
    if(d.oracleCastRestriction&&!d.oracleCastRestriction(this,card,p))return false;
    if(cost.oracleColoredReductionRemaining?.length)cost.oracleColoredReductionRemaining=applyOracleColoredReduction(cost,cost.oracleColoredReductionRemaining);
    if(oracleAlternative&&(card.zoneVersion!==oracleAlternativeSourceVersion||
      !oracleAlternativeZonePermission(this,p,card,castOpts)||!this.canCastTiming(p,card,castOpts)||
      oracleAlternative.cond&&!oracleAlternative.cond(this,p,card)))return false;
    if (so.oracleCostPlans && MTG.validateOracleAdditionalCostPlans &&
        !MTG.validateOracleAdditionalCostPlans({g:this,src:card,you:p,so,
          reservedCards:[...paidAddl.sacd,...paidAddl.discarded,...kotisExiled,...delveExiled,...escapeExiled,...additionalExiled,...(broodshipLand?[broodshipLand]:[])]})) return false;
    if(d.c1516RevealCreature&&(!MTG.C1516.current(so.c1516Reveal)||!p.hand.includes(so.c1516Reveal.card)||paidAddl.discarded.includes(so.c1516Reveal.card)))return false;
    if(castOpts.madness&&d.vnMadnessLife)paidAddl.life+=d.vnMadnessLife;
    if(!manaLifePaymentAllowedV92(this,p,[],manaPaymentOptions))return false;
    if(!lifeCostAllowed(this,p,paidAddl.life+(cost.lifeCost||0)+(so.oracleCostPlans||[]).reduce((n,plan)=>n+plan.life,0),{isMana:false,isAbility:false,isSpell:true}))return false;
    if(splicePlans.some(plan=>plan.card.zone!=='hand'||plan.card.zoneVersion!==plan.version||!p.hand.includes(plan.card)))return false;
    if(MTG.OracleV23Spells&&!MTG.OracleV23Spells.validateSplice({g:this,you:p,src:card,so,castOpts}))return false;
    // pay mana
    const paySpell = { card, castOpts, xVal };
    const hasAdditionalManaCost = cost.generic > 0 || cost.x > 0 || (cost.pips || []).length > 0||cost.oracleSpellCostFloorV67>0;
    if (!castOpts.free || hasAdditionalManaCost) {
      const ok = await this.payMana(p, cost, paySpell, manaPaymentOptions);
      if (!ok) { this.lg(`${card.name}: mana nije plaćena.`); return false; }

    } else {
      await this.trackSpentOnSpell(p, 0);
    }
    await MTG.OracleV23Spells?.commitSplice({g:this,you:p,src:card,so,castOpts});
    if(castOpts.pomEnergyCost&&!MTG.OracleV8Energy.spend(this,p,castOpts.pomEnergyCost,card))return false;
    if(cost.lifeCost&&!castOpts.bloodcaster&&!await this.payLifeV92(p,cost.lifeCost,{source:card,isSpell:true,reason:'altcost'}))return false;
    // A "next spell costs less" permission is consumed by that cast even if
    // a free base plus no generic additions leaves zero mana to physically
    // pay. Keep this after successful payment so failed casts consume nothing.
    if (p.tempReductions && p.tempReductions.length) {
      p.tempReductions = p.tempReductions.filter(r => !(r.once && r.filter(this, card, castOpts)));
    }
    if (castOpts.bloodcaster) {
      const grant = p.bloodcasterAlternative;
      const manaValue = MTG.mv(d.cost || '', xVal);
      if(!grant||grant.turn!==this.turnNo||!this.canPayLife(p,manaValue))return false;
      if(!await this.payLifeV92(p,manaValue,{source:card,isSpell:true,reason:'Marshland Bloodcaster'}))return false;
      p.bloodcasterAlternative = null;
    }
    so.treasureUsed = !!paySpell.treasureUsed;
    so.treasureManaV48=paySpell.pomTreasureMana||0;
    so.caveManaV83=paySpell.caveManaV83||0;
    so.artifactManaSpent = paySpell.artifactManaSpent || 0;
    so.foundrySource = paySpell.foundrySource || null;
    so.convokedCards = (paySpell.convokedCards || []).slice();
    so.phyrexianLifePaid = paySpell.phyrexianLifePaid || 0;
    so.alternativeManaChoices = paySpell.alternativeManaChoices || { hybrid: [], phyrexian: [], twoBridge: [] };
    so.pomDesertMana=paySpell.pomDesertMana||0;so.pomCopyMana=paySpell.pomCopyMana||0;so.cslHasteMana=paySpell.cslHasteMana||0;
    so.manaSpent = paySpell.manaSpent || 0;
    so.oracleManaRidersV20=paySpell.oracleManaRidersV20||[];so.oracleCreatureManaV20=paySpell.oracleCreatureManaV20||0;
    so.paymentColorCounts={...(paySpell.paymentColorCounts||{})};
    so.oracleManaSourcesV86=(paySpell.oracleManaSourcesV86||[]).map(row=>({...row}));
    so.oracleRestrictedXColorsV80={...(paySpell.oracleRestrictedXColorsV80||{})};
    so.snowSpent = paySpell.c13SnowSpent || 0;
    so.snowColorsV65={...(paySpell.c13SnowColors||{})};
    so.grantedSunburstColors = 0;
    if (p.sunburstGrant && p.sunburstGrant.turn === this.turnNo) {
      if (this.castHasType(card, castOpts, 'Artifact')) so.grantedSunburstColors = (card.meta._payColors || []).length;
      p.sunburstGrant = null;
    }

    // Revealing is paid only after every choice and mana payment succeeds.
    if(MTG.OracleV89&&!await MTG.OracleV89.commitCast(this,p,card,so))return false;
    if(splicePlans.length)await this.revealToHuman({cards:splicePlans.map(plan=>plan.card),ctrl:p,source:card,kind:'splice'});
    if(d.c1516RevealCreature)await this.revealToHuman({cards:[so.c1516Reveal.card],ctrl:p,source:card,kind:'additionalCost'});
    // pay additional
    if(MTG.CDK)await MTG.CDK.commitCosts(this,p,card,so);
    so.sacdN = paidAddl.sacd.length;
    so.sacdSnaps = paidAddl.sacd.map(c => this.snapshot(c));
    so.additionalTapped = paidAddl.tapped.slice();
    if(so.oracleCastingChoicePlan)await MTG.OracleV8CastingChoices.commit({g:this,src:card,you:p,so},d.oracleCastingChoice);
    if(castOpts.oracleOptionalCostV14)await MTG.OracleV14CastingCosts.commit({g:this,src:card,you:p,so});
    if (so.oracleCostPlans) await MTG.commitOracleAdditionalCosts({g:this,src:card,you:p,so,targets:so.targets});
    so.harmonizeCreature = harmonizeCreature;
    so.discardedCards = paidAddl.discarded.slice();
    if (paidAddl.sacd.length) await this.sacrificeMany(p, paidAddl.sacd);
    for (const c of paidAddl.tapped) if (c.zone === 'battlefield' && c.ctrl === p && !c.tapped) this.tap(c);
    if (harmonizeCreature && harmonizeCreature.zone === 'battlefield' && harmonizeCreature.ctrl === p && !harmonizeCreature.tapped) {
      this.tap(harmonizeCreature);
    }
    for (const c of paidAddl.discarded) await this.discard(p, [c], { noReplacement: true });
    let additionalLifeReceiptV92;if(paidAddl.life){additionalLifeReceiptV92=await this.payLifeV92(p,paidAddl.life,{source:card,isSpell:true});if(!additionalLifeReceiptV92)return false;}
    if (paidAddl.blightCard) await this.addM1(paidAddl.blightCard, paidAddl.blightN, p, true, {effect:false});
    so.additionalLifePaid=additionalLifeReceiptV92?.lifePaid||0;so.additionalLifePaymentV92=additionalLifeReceiptV92||null;
    so.additionalBlightPaid = paidAddl.blightN;
    so.additionalCostChoice = paidAddl.choice;
    if (castOpts.kotis) {
      await MTG.commitKotisCastPayment({g:this,src:card,you:p,so}, kotisExiled);
      // Kotis uses the graveyard Flashback offer path only as a permission
      // adapter. Its paid spell has no Flashback exile replacement when it
      // resolves, is countered, or is returned from the Stack.
      delete castOpts.flashback;
    }
    if (castOpts.broodship) {
      await MTG.commitBroodshipCastPayment({g:this,src:card,you:p,so},broodshipLand);
      delete castOpts.flashback;
    }
    if (castOpts.gravecrawler) delete castOpts.flashback;
    if(castOpts.starterPermission)await MTG.StarterCasting.commit({g:this,src:card,you:p,so});
    await this.moveGraveyardBatch((so.afcGorexRows||[]).map(r=>r.card),'exile');
    so.afcGorexExiled=(so.afcGorexRows||[]).filter(r=>r.card.zone==='exile'&&r.card.zoneVersion===r.version+1).map(r=>({iid:r.card.iid,version:r.card.zoneVersion}));
    await this.moveGraveyardBatch(additionalExiled, 'exile');
    await this.moveGraveyardBatch(delveExiled, 'exile');
    const c1920Delve=delveExiled.filter(c=>c.zone==='exile').map(c=>({iid:c.iid,version:c.zoneVersion,creature:c.is('Creature'),keywords:MTG.C1920.intrinsicKeywords(c.def)}));
    await this.moveGraveyardBatch(escapeExiled, 'exile');

    // move card to stack
    this.remove(card);
    const fromZone = card.zone;
    so.zkWasForetold = fromZone==='exile' && card.meta?.foretold===true && card.meta.foretoldZoneVersion===card.zoneVersion;
    if(fromZone==='exile'&&card.meta)for(const key of ['zkForetell','foretold','foretoldTurn','foretoldZoneVersion'])delete card.meta[key];
    if (castOpts.consumeExilePermission && card.meta) {
      for (const key of ['playableBy', 'playableUntil', 'playableUntilOwnTurn', 'freePlay', 'anyColor', 'exileAfterPlay', 'spellsOnly']) {
        delete card.meta[key];
      }
    }
    const graveyardLeaveSnapshot=fromZone==='graveyard'?this.snapshot(card):null;
    if(castOpts.oraclePrototypeV10){card.def=d;card.oraclePrototypeV10=true;}
    if (faceDownCast) {
      const originalDef = card.def;
      card.def = this.faceDownCreatureDef(castOpts.faceDownCast);
      card.meta = card.meta || {};
      card.meta.faceDownDef = originalDef;
      card.meta.faceDownKind = castOpts.faceDownCast;
      card.faceDown = true;
    } else {
      card.faceDown = false;
      if (card.meta) delete card.meta.revealedTo;
    }
    if (fromZone === 'exile' && card.meta &&
        Object.prototype.hasOwnProperty.call(card.meta, 'suspended')) {
      delete card.meta.suspended;
    }
    card.zone = 'stack';
    card.ctrl = p;
    if((castOpts.oracleImmediateCast!==undefined||['jaya','c1719','c1920','wlm','bosium-v67'].includes(castOpts.starterPermission))&&castOpts.oracleExileOnGraveyard)card.meta.exileIfStackLeaves=true;
    if(castOpts.oracleImmediateCast!==undefined&&castOpts.oracleBottomOnGraveyardV67===true)card.meta.bottomIfStackGraveyardV67=true;
    if (card.oracleFaces && !faceDownCast) MTG.OracleV8Faces.setFace(card, castOpts.oracleFace);
    if (fromZone === 'graveyard') {
      p.turnState.starterGraveActivity = true;
      await this.emit('cardLeftGraveyard', { card, to: 'stack', snap:graveyardLeaveSnapshot });
      if (this._graveyardLeaveBatch) this._graveyardLeaveBatch.push({ card, to: 'stack',snap:graveyardLeaveSnapshot });
      else await this.emit('cardsLeftGraveyard', { cards: [card], snapshots:[graveyardLeaveSnapshot], destinations: ['stack'], to: 'stack' });
    }
    if (muldrothaType) {
      p.turnState.gravePermanentTypesUsed = p.turnState.gravePermanentTypesUsed || [];
      p.turnState.gravePermanentTypesUsed.push(muldrothaType);
    }
    const colorDefinition = MTG.OracleV88?.unpaintCastDefinition(d) || d;
    card.castMeta = {
      oracleCreatureManaV20:so.oracleCreatureManaV20,wasCast:true, castBy:p.idx, convokedCount:so.convokedCards.length, convokedCardsV65:so.convokedCards.map(card=>({iid:card.iid,zoneVersion:card.zoneVersion})), cdkExiled:so.cdkExiled,cdkBiophagus:paySpell.cdkBiophagus||0,
      opalPalaceMana: paySpell.opalPalaceMana || 0,
      afcGorexExiled:so.afcGorexExiled,
      vnEscapeExiled:d.vnSkyway?escapeExiled.map(c=>({iid:c.iid,version:c.zoneVersion})):undefined,
      zkWasForetold:!!so.zkWasForetold,
      c1920Delve,
      c1719DragonRevealed:!!d.c1719Orator&&so.oracleCastingChoicePaid?.kind==='revealHand',
      c1719ControlledDragon:!!d.c1719Orator&&this.bf().some(c=>c.ctrl===p&&c.hasSub('Dragon')),
      x: xVal, alt: castOpts, from: so.from, kicked, offspring,
      spellColors: faceDownCast
        ? []
        : castOpts.adventure && colorDefinition.adventure
          ? U.colorsOfCost(colorDefinition.adventure.cost || colorDefinition.adventure.altCostStr || '')
          : colorDefinition.oracleSplit && (castOpts.splitHalf || castOpts.splitFuse)
            ? U.colorsOfCost(this.oracleSplitPrintedCost(card, castOpts))
          : (castOpts.splitHalf || castOpts.splitFuse) && castOpts.altCostStr !== undefined
            ? U.colorsOfCost(castOpts.altCostStr)
            : colorDefinition.colorsOverride ? colorDefinition.colorsOverride.slice() : U.colorsOfCost(colorDefinition.cost || ''),
      paidTimes, squadN: paidTimes, pomSquad:so.pomSquad||0,
      manaSpent: so.manaSpent,treasureManaV48:so.treasureManaV48||0,caveManaV83:so.caveManaV83||0,
      castPhase: this.phase,
      artifactManaSpent: so.artifactManaSpent,
      grantedSunburstColors: so.grantedSunburstColors,
      phyrexianLifePaid: so.phyrexianLifePaid,
      alternativeManaChoices: so.alternativeManaChoices || { hybrid: [], phyrexian: [], twoBridge: [] },
      paymentColors: [...(card.meta._payColors || [])],
      paymentColorCounts:{...so.paymentColorCounts},
      oracleManaSourcesV86:(so.oracleManaSourcesV86||[]).map(row=>({...row})),
      snowColorsV65:{...so.snowColorsV65},
    };
    const baseSpellColors = card.castMeta.spellColors;
    const actualSpellColors = Array.from(card.colors);
    card.castMeta.spellColors = actualSpellColors;
    MTG.OracleV88?.rememberCastColors(card.castMeta, actualSpellColors, baseSpellColors);
    if (paidTimes) { card.meta.paidTimes = paidTimes; so.squadN = paidTimes; }
    rememberCopiableSpellChoices(so, preparedChoiceKeys);
    if (card.commander && so.from === 'command') {card.cmdCasts = (card.cmdCasts || 0) + 1;MTG.oracleV8PermanentCountChanged?.(this,'commander-casts');}
    if (card.meta && card.meta.preparedBy) {
      const preparer = this.byIid(card.meta.preparedBy);
      if (preparer) {
        preparer.meta.prepared = false;
        delete preparer.meta.preparedCopy;
      }
      delete card.meta.playableUntil;
      delete card.meta.playableBy;
    }

    this.stack.push(so);
    if (this.diplomacyRecordRemovalAttempt) this.diplomacyRecordRemovalAttempt(p, card, so.targets);
    this.note('cardPlayed', { card, player: p, kind: 'spell', name: so.name,
      spellTypes: ['Instant', 'Sorcery'].filter(type => this.castHasType(card, castOpts, type)) });
    this.note('stack', {});
    this.lg(`${U.playerVerb(p, 'cast', 'casts')} ${card.name}${xVal ? ` (X=${xVal})` : ''}${castOpts.free ? ' (free)' : ''}${so.from === 'command' ? ' from the command zone' : ''}.`, 'cast');
    await this.pace(p.isAI ? 1000 : 150);

    // cast tracking + triggers
    p.turnState.spellsCast++;
    p.spellsCastThisGameV64=(p.spellsCastThisGameV64||0)+1;
    if (p.tempFlashFilters) {
      const used = p.tempFlashFilters.find(grant => grant.turn === this.turnNo && grant.filter(this, card, p));
      if (used && used.once) p.tempFlashFilters.splice(p.tempFlashFilters.indexOf(used), 1);
    }
    // Alternative costs normally do not change mana value. Adventure and
    // split faces are exceptions because their selected face has its own mana
    // cost while it is on the Stack.
    const stackMV = this.stackSpellManaValue(so);
    const isInstantSorcery = this.isInstantSorcerySpell(so);
    const isCreatureSpell = this.isCreatureSpell(so);
    const spellTypes=['Artifact','Creature','Enchantment','Instant','Sorcery','Planeswalker','Battle','Kindred'].filter(type=>this.castHasType(card,so.castOpts||{},type));
    const historic = !faceDownCast && (spellTypes.includes('Artifact') || !castOpts.adventure &&
      ((card.def.super||[]).includes('Legendary') || card.hasSub('Saga')));
    p.turnState.spellsCastList.push({
      name: so.name, mv: stackMV, card, so,
      castOpts: so.castOpts || {}, isInstantSorcery, isCreature: isCreatureSpell,
      types:spellTypes, colors:card.colors.slice(), historic,
      supertypes:(this.castDefinition(card,so.castOpts||{}).super||[]).slice(),
      subtypes:this.castSubtypesV16(card,so.castOpts||{}),changeling:this.castChangelingV16(card,so.castOpts||{}),
      keywords:[...(this.castDefinition(card,so.castOpts||{}).kws||[])],
    });
    const castData = {
      player: p, card, so, mv: stackMV,
      isInstantSorcery,
      isCreature: isCreatureSpell,
      types:spellTypes, historic,
      fromHand: so.from === 'hand', nthThisTurn: p.turnState.spellsCast,
    };
    if (!castData.isCreature) p.turnState.nonCreatureSpells++;
    castData.nthNonCreature = p.turnState.nonCreatureSpells;
    // crime (Outlaws): ciljao si protivnika ili njegove permanente
    {
      const vics = new Set();
      for (const t of (so.targets || []).flat()) {
        if (!t) continue;
        if (t instanceof MTG.Player) { if (t !== p) vics.add(t); }
        else if (t.ctrl && t.ctrl !== p && t.zone) vics.add(t.ctrl);
      }
      if (vics.size) await this.emit('crime', { player: p, victims: [...vics] });
    }
    // PRIJETNJA: bot je uperio spell u mene → pauza + prikaz karte
    if (p.isAI) {
      const mine = this.humanTargets(so.targets);
      if (mine.length) {
        const spellFace = MTG.spellAlertFace(d,so);
        const kind = MTG.threatKind(spellFace || d, so.targets);
        const names = MTG.threatTargetNames(mine, this.human());
        this.lg(`${kind.icon} ${U.playerVerb(p, 'target', 'targets')} ${names.join(', ')} with ${spellFace?.name || so.name || card.name} (${kind.label})`, 'spot');
        await this.alertHuman({
          card, by: p, targets: mine, allTargets: (so.targets || []).flat().filter(Boolean),
          stackObject: so, kind, names, ...(spellFace && {spellFace}), source: 'spell', ms: 1600,
        });
      }
    }
    MTG.C21Rules?.copyTriggers(this,p,so,paySpell);
    // storm
    for (const [paid, label] of [...casualtyPaid.map(row=>[row,'Casualty']), ...conspirePaid.filter(r=>MTG.C1920.copyGrantActive(this,r)).map(()=>[true,'Conspire'])]) if (paid) this.queueTrigger({
      src: card, ctrl: p, name: label, data: { so },
      run: async ctx => { const original=ctx.data.so,definition=original.oracleDefinition||ctx.g.castDefinition(original.card,original.castOpts);await ctx.g.copySpell(original,ctx.you,{mayNewTargets:true,...(paid.variableV92?{oracleDefinition:{...definition,super:(definition.super||[]).filter(t=>t!=='Legendary'),loyalty:String(paid.powerV92)}}:{})}); },
    });
    if(!faceDownCast&&d.replicate&&paidTimes>0)this.queueTrigger({
      src:card,ctrl:p,name:'Replicate',data:{so,count:paidTimes},run:async ctx=>{
        await ctx.g.copySpells(ctx.data.so,ctx.you,ctx.data.count,{mayNewTargets:true});
      },
    });
    for(const plan of c1920ReplicatePlans)if(MTG.C1920.copyGrantActive(this,plan.source))this.queueTrigger({src:card,ctrl:p,name:'Replicate',data:{so,count:plan.count},run:ctx=>ctx.g.copySpells(ctx.data.so,ctx.you,ctx.data.count,{mayNewTargets:true})});
    let hasStorm = !faceDownCast && !!d.storm;
    if (p.stormNext && castData.isInstantSorcery) { hasStorm = true; p.stormNext = false; }
    if (hasStorm) {
      const stormN = this.totalSpellsThisTurn() - 1;
      this.lg(`Storm ×${stormN}!`, 'cast');
      // Storm is a cast trigger even when this was the first spell and it will
      // make zero copies. The original spell must be visible on the Stack by
      // itself while cast events finish, and opponents must be able to respond
      // to (or counter) Storm before any copies exist.
      this.queueTrigger({
        src: card, ctrl: p, name: 'Storm', data: { so, count: stormN },
        run: async triggerCtx => {
          const original = triggerCtx.data.so;
          await triggerCtx.g.copySpells(original, triggerCtx.you, triggerCtx.data.count, { mayNewTargets: true });
        },
      });
    }
    // "Copy this spell for each creature sacrificed this way" (Plumb the Forbidden)
    if (d.copyPerSacrifice && so.sacdN) {
      this.lg(`${card.name}: copy ×${so.sacdN}.`, 'cast');
      await this.copySpells(so, p, so.sacdN, { mayNewTargets: false });
    }
    // gravestorm (Follow the Bodies)
    if (d.gravestorm) {
      const gn = this.diedThisTurn.length;
      if (gn > 0) {
        this.lg(`Gravestorm ×${gn}!`, 'cast');
        await this.copySpells(so, p, gn, { mayNewTargets: false });
      }
    }
    // Demonstrate je stvarni cast trigger: ide na stack i kopira original tek
    // kada se rezolvira, pa protivnici mogu odgovoriti prije nastanka kopija.
    if (!faceDownCast && (d.demonstrate || MTG.WLM?.demonstrate(this,p,so)) && (!so.isCopy||so.bomCastCopy)) {
      this.queueTrigger({
        src: card, ctrl: p, name: 'Demonstrate', data: { so },
        run: async triggerCtx => {
          const original = triggerCtx.data.so;
          if (triggerCtx.g.stack.includes(original)) {
            await triggerCtx.g.applyDemonstrate(triggerCtx.you, original, original.card);
          }
        },
      });
    }
    // cascade (own keyword, granted next-spell effects, battlefield grants like Wildsear/Rain of Riches)
    let cascades = 0;
    if(so.from==='hand')cascades+=p.turnState.c1516Cascades||0;
    if (!faceDownCast && d.cascade) cascades += d.cascade === true ? 1 : Math.max(0, Number(d.cascade) || 0);
    if (p.nextCascade && p.nextCascade.length) {
      const matching=p.nextCascade.filter(f=>f(this,card,castData));
      cascades+=matching.length;p.nextCascade=p.nextCascade.filter(f=>!matching.includes(f));
    }
    for (const c of this.bf()) {
      if (c.def.grantsCascade && c.ctrl === p && c.def.grantsCascade(this, c, card, castData, so)) cascades++;
      if(c.def.cwwDoubleCascade&&c.ctrl===p&&!c.cur?.abilitiesDisabled&&so.from==='hand'&&castData.mv>=7&&!MTG.CWW.castColors(this,card,so.castOpts).length)cascades+=2;
    }
    // Cascade is a cast trigger, not an inline continuation of casting the
    // outer spell. Put every instance on the Stack so the cast events finish
    // while the original spell is still present and the table can respond
    // before cards are exiled or the hit is cast.
    so.cdkHasCascade=cascades>0;
    for (let i = 0; i < cascades; i++) {
      this.queueTrigger({
        src: card, ctrl: p,
        name: cascades > 1 ? `Cascade ${i + 1}` : 'Cascade',
        data: { fromCard: card },
        run: async triggerCtx => {
          await triggerCtx.g.doCascade(triggerCtx.you, triggerCtx.data.fromCard);
        },
      });
    }

    for(const record of this.untilEffects.slice())if(record.kind==='nextUncounterableV10'&&record.who===p&&(record.quality==='all'||record.quality==='creature'&&this.isCreatureSpell(so)||record.quality==='instant-sorcery'&&this.isInstantSorcerySpell(so))){so.oracleCantCounterV10=true;this.untilEffects.splice(this.untilEffects.indexOf(record),1);}
    await this.emit('cast', castData);
    if (castData.isInstantSorcery) await this.emit('castIS', castData);
    if (!castData.isInstantSorcery || castOpts.adventure) { }
    if (!card.is('Creature') || castOpts.adventure) await this.emit('castNonCreature', castData);
    if (castData.isCreature) await this.emit('castCreature', castData);
    if (castData.nthThisTurn === 1) await this.emit('castFirst', castData);
    if (castData.nthThisTurn === 2) await this.emit('castSecond', castData);

    this.queueWardTriggers(so, { wardTargets: so.wardTargets || [] });
    await this.flushTriggers();
    // A spell cast by a resolving effect waits for that effect to finish.
    // No player receives priority between its remaining instructions (CR 117.2e).
    if (!this._stackResolutionDepth) await this.priorityRound(p);
    return true;
  };

  G.totalSpellsThisTurn = function () {
    let n = 0; for (const p of this.players) n += p.turnState.spellsCast; return n;
  };
  G.othersSpellsThisTurn = function (p) {
    let n = 0; for (const q of this.players) if (q !== p) n += q.turnState.spellsCast; return n;
  };

  G.legalXValues = function (p, card, castOpts, maxX) {
    const definition = card && this.castDefinition(card, castOpts);
    if (!definition || typeof definition.xValues !== 'function') return null;
    const raw = definition.xValues(this, card, p, castOpts) || [];
    return [...new Set(raw.map(Number)
      .filter(value => Number.isInteger(value) && value >= 0 && value <= maxX))]
      .sort((a, b) => a - b);
  };

  // Public target thresholds guide the bot's finite search. This is not a
  // legality restriction: humans may still announce any affordable integer X.
  G.oraclePreferredTargetXValues = function (player, source, specs, maxX) {
    if(!Array.isArray(specs)||!specs.some(spec=>typeof spec.bindOracleContext==='function'))return null;
    const values=new Set([0,maxX]);
    for(const spec of specs)if(typeof spec.bindOracleContext==='function'){
      for(const candidate of this.legalTargets(spec,source,player)){
        const card=candidate?.kind==='spell'?candidate.card:candidate;
        const mv=candidate?.kind==='spell'?this.stackSpellManaValue(candidate):card?.mv;
        for(const value of [mv,card?.power,card?.toughness])if(Number.isInteger(value)){
          for(const boundary of [value-1,value,value+1])if(boundary>=0&&boundary<=maxX)values.add(boundary);
        }
      }
    }
    return [...values].filter(x=>Number.isInteger(x)&&x>=0&&x<=maxX&&specs.every(spec=>{
      const bound=typeof spec.bindOracleContext==='function'?spec.bindOracleContext({g:this,src:source,you:player,x}):spec;
      const min=bound.upTo?0:bound.min??bound.count??1;
      return this.legalTargets(bound,source,player).length>=min;
    })).sort((a,b)=>a-b);
  };

  function canUseDelve(game, card, castOpts = {},player) {
    return !!card && ((!castOpts.faceDownCast && !castOpts.adventure &&
      !!game.castDefinition(card, castOpts).altCosts?.some(option => option.delve))||
      !!player&&(MTG.OracleV20?.handlers||[]).some(handler=>handler.grantsDelve?.(game,player,card,castOpts)===true));
  }

  G.maxAffordableX = function (p, cost, card, opts = {}) {
    if (!cost || !(cost.x > 0)) return 0;
    const manaOpts = Object.assign({}, opts);
    delete manaOpts.castOpts;
    delete manaOpts.forSpell;
    const forSpell = opts.forSpell || { card, castOpts: opts.castOpts || {}, xVal: 0 };
    const delve = !forSpell.isAbility && (opts.castOpts || opts.forSpell?.castOpts) && canUseDelve(this, card, forSpell.castOpts || {},p)
      ? Math.max(0, p.graveyard.filter(candidate => candidate !== card).length - (forSpell.castOpts?.kotis ? 3 : 0)) : 0;
    const previewCost = delve ? { ...cost, xReduction: (cost.xReduction || 0) + delve,oracleDelveReductionV67:delve } : cost;
    const canPay = x => forSpell.castOpts?.broodship
      ? MTG.broodshipSacrificeOptions(this,p,card,forSpell.castOpts,x,cost,manaOpts).length > 0
      : this.canPayMana(p, previewCost, Object.assign({}, forSpell, { xVal: x }),
        Object.assign({}, manaOpts, { xVal: x }));
    if (!canPay(0)) return 0;

    // Affordability is monotonic in X. Exponential search removes the old,
    // rules-incorrect X≤20 ceiling, then binary search finds the exact maximum
    // without linearly probing every possible value.
    let low = 0;
    let high = 1;
    while (high < Number.MAX_SAFE_INTEGER && canPay(high)) {
      low = high;
      high = Math.min(Number.MAX_SAFE_INTEGER, high * 2);
    }
    if (high === Number.MAX_SAFE_INTEGER && canPay(high)) return high;
    while (low + 1 < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (canPay(mid)) low = mid;
      else high = mid;
    }
    return low;
  };

  G.doCascade = async function (p, fromCard) {
    const mv = U.mv(fromCard.def.cost || '');
    const exiled = [];
    let hit = null;
    while (p.library.length) {
      const c = p.library[p.library.length - 1];
      await this.move(c, 'exile', {revealFromLibrary: true, revealSource: fromCard, revealController: p});
      exiled.push(c);
      if (!c.is('Land') && U.mv(c.def.cost || '') < mv) { hit = c; break; }
    }
    this.lg(`Cascade (${fromCard.name}): otkriva ${exiled.map(card => card.name).join(', ') || 'no cards'}` +
      `${hit ? `; pogodak: ${hit.name}` : ''}.`);
    if (exiled.length) {
      await this.revealToHuman({ cards: exiled.slice(), ctrl: p, kind: 'reveal', includeLands: true });
    }
    if (hit) {
      const yes = await p.controller.decide(this, {
        type: 'chooseOption', prompt: `Cascade: cast ${hit.name} for free?`,
        options: [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }],
        aiHint: { kind: 'freeCast', card: hit },
      });
      if (yes === 'yes') {
        // Cascade casts the revealed card from exile. Keeping the true source
        // zone prevents false from-hand triggers and lets non-hand payoffs see
        // the cast. A failed proposal (for example, no legal target) leaves it
        // in the public exiled group so it is bottomed with the other cards.
        const cast = await this.castSpell(p, hit, { alt: { free: true }, from: 'exile' });
        if (cast) exiled.splice(exiled.indexOf(hit), 1);
      }
    }
    // rest to bottom random
    U.shuffle(exiled, this.rnd);
    for (const c of exiled) {
      this.remove(c);
      c.zone = 'library';
      p.library.unshift(c);
    }
  };

  G.copySpell = async function (so, ctrl, opts = {}) {
    const copyRoot = so.copyRoot || so.copyOf || so;
    copyRoot._copySerial = (copyRoot._copySerial || 0) + 1;
    const copiableChoices = spellCopyChoices(so);
    // A spell copy is owned by its creator even if its controller later changes.
    const copy = {
      kind: 'spell', card: so.card, ctrl, owner: ctrl, name: so.name + ' (kopija)', targets: so.targets.slice(),
      oracleDefinition: MTG.OracleV88?.unpaintCastDefinition(opts.oracleDefinition || so.oracleDefinition) || opts.oracleDefinition || so.oracleDefinition || null,
      x: so.x, mode: Array.isArray(so.mode) ? so.mode.slice() : so.mode,
      castOpts: Object.assign({}, so.castOpts || {}), kicked: so.kicked, offspring: so.offspring,
      copyOf: so, isCopy: true, copiableChoices,
      copyRoot, copyIndex: copyRoot._copySerial, copySource: opts.copySource || null,
      targetMode: opts.forceTarget ? 'forced' : 'same',
      targetSpecs: so.castOpts?.mutate?[MTG.Mutate.targetSpec(ctrl)]:so.targetSpecs || null,
      targetIdentities: this.cloneTargetIdentities(
        so.targetIdentities || this.captureTargetIdentities(so.targets)),
      counterDistribution: so.counterDistribution ? so.counterDistribution.map(entry => Object.assign({}, entry)) : null,
      damageDivision: so.damageDivision ? so.damageDivision.map(entry => Object.assign({}, entry)) : null,
    };
    for (const [key, value] of Object.entries(copiableChoices)) copy[key] = cloneCopiableSpellChoice(value);
    copy.spellColors = (copy.oracleDefinition?.colorsOverride || so.spellColors || MTG.OracleV88?.baseSpellColors(so.card.castMeta) || so.card.castMeta?.spellColors || MTG.C1920.castColors(this, so.card, copy.castOpts)).slice();
    // A copy may have different characteristics from the physical original
    // (Fork makes only its copy red). Keep its source view and casting colors
    // separate before choosing new targets, without changing the shared card.
    const sourceDefinition = copy.oracleDefinition || this.castDefinition(so.card, copy.castOpts);
    const copySource = Object.assign(MTG.OracleV8Faces.spellSource(so.card, MTG.OracleV88?.unpaintCastDefinition(sourceDefinition) || sourceDefinition, ctrl), {
        oracleStackObject: copy, owner: copy.owner,
        castMeta: {...(so.card.castMeta || {}), alt: copy.castOpts, x: copy.x,
          spellColors: copy.spellColors},
      });
    // forceTarget: kopija ide na tačno određenu metu (Mirrorwing Dragon)
    if (opts.forceTarget) {
      copy.targets = so.targets.map(t => (Array.isArray(t) ? [opts.forceTarget] : opts.forceTarget));
      copy.targetIdentities = this.captureTargetIdentities(copy.targets);
      opts = Object.assign({}, opts, { mayNewTargets: false });
    }
    let wardTargets = this.captureWardTargets(copy.targets || [], ctrl);
    let targetsWereRepicked = false;
    // new targets?
    if (opts.mayNewTargets && so.targets.length) {
      const specs = copy.targetSpecs || this.spellTargetSpecs(so.card, so.castOpts || {}, ctrl);
      if (specs) {
        const spreadKinds = new Set([
          'spell-bounce', 'spell-destroy', 'spell-exile', 'spell-graveyard-return',
          'spell-tap', 'spell-untap',
        ]);
        const operations = so.card && so.card.def && so.card.def.oracleImplementation || [];
        const relatedObjects = [copyRoot, ...this.stack.filter(item => item && item.copyRoot === copyRoot)];
        const allUsedTargetIids = [...new Set(relatedObjects
          .flatMap(item => item && item.targets ? item.targets.flat().filter(Boolean) : [])
          .filter(target => target instanceof MTG.CardInst)
          .map(target => target.iid))];
        const damageOperation = operations.find(operation => operation.kind === 'spell-damage' &&
          operation.n !== 'X' && Number(operation.n) > 0 && operation.what !== 'each opponent');
        // Handwritten cards such as Pongify have target hints, but no imported
        // Oracle operations. Their removal copies still need separate victims.
        const spreadGoals = new Set(['removal', 'destroy', 'exile', 'bounce', 'recur', 'reanimate', 'bestGyCast', 'tap', 'untap']);
        const spreadsSpec = spec => spreadGoals.has(spec.aiHint?.goal) &&
          !spec.aiHint?.dmg && !spec.aiHint?.amount && !spec.aiHint?.n;
        let copyTargetPolicy = operations.some(operation => spreadKinds.has(operation.kind)) || specs.some(spreadsSpec)
          ? 'spread' : 'focus';
        let copyUsedTargetIids = allUsedTargetIids;
        if (damageOperation) {
          const amount = Number(damageOperation.n);
          const assigned = new Map();
          for (const target of relatedObjects.flatMap(item => item && item.targets ? item.targets.flat().filter(Boolean) : [])) {
            if (!(target instanceof MTG.CardInst)) continue;
            assigned.set(target.iid, (assigned.get(target.iid) || 0) + amount);
          }
          copyUsedTargetIids = [...assigned].filter(([iid, assignedDamage]) => {
            const target = this.byIid(iid);
            if (!target || target.zone !== 'battlefield') return true;
            const remaining = target.is('Planeswalker')
              ? Math.max(1, Number(target.counters && target.counters.loyalty) || 0)
              : target.is('Creature')
                ? Math.max(1, Number(target.toughness || 0) - Number(target.damage || 0))
                : Infinity;
            return assignedDamage >= remaining;
          }).map(([iid]) => iid);
          copyTargetPolicy = copyUsedTargetIids.length ? 'spread' : 'focus';
        }
        const copyTargetHints = specs.map(spec => Object.assign({}, spec.aiHint || {},
          copyTargetPolicy === 'spread' && (spreadsSpec(spec) || damageOperation || !spec.aiHint?.goal)
            ? { copyTargetPolicy, copyUsedTargetIids } : {}));
        const hasUnusedTarget = copyTargetPolicy === 'spread' && specs.some((spec, index) =>
          copyTargetHints[index].copyTargetPolicy === 'spread' &&
          this.legalTargets(spec, copySource, ctrl).some(target =>
            target instanceof MTG.CardInst && !copyUsedTargetIids.includes(target.iid)));
        const redo = await ctrl.controller.decide(this, {
          type: 'chooseOption', prompt: `Kopija ${so.name}: nove mete?`,
          options: [{ key: 'no', label: 'Iste mete' }, { key: 'yes', label: 'Nove mete' }],
          aiHint: { kind: 'newTargets', so, copyTargetPolicy, copyUsedTargetIids, copyTargetHints, hasUnusedTarget },
        });
        if (redo === 'yes') {
          // Kopija zadržava broj targeta iz originalnog spella. "May choose new
          // targets" ne dopušta ponovni izbor koliko meta spell ima.
          const copyTargetSpecs = specs.map((spec, index) => {
            const current = so.targets[index];
            const count = Array.isArray(current) ? current.filter(Boolean).length : (current ? 1 : 0);
            const aiHint = copyTargetHints[index];
            return Object.assign({}, spec, { count, min: count, upTo: false, aiHint });
          });
          const ctx = { g: this, src: copySource, you: ctrl, so: copy };
          const ok = await this.pickTargets(ctx, copyTargetSpecs, copySource, ctrl);
          if (ok) {
            copy.targets = ctx.targets;
            copy.targetIdentities = ctx.targetIdentities||this.captureTargetIdentities(copy.targets);
            copy.wardTargets = ctx.wardTargets;
            copy.targetMode = 'new';
            copy.retargeted = true;
            wardTargets = ctx.wardTargets;
            targetsWereRepicked = true;
          }
        }
      }
    }
    if (copy.counterDistribution) {
      const amounts = copy.counterDistribution.map(entry => entry.n);
      copy.counterDistribution = (copy.targets || []).flat().filter(Boolean)
        .slice(0, amounts.length).map((target, index) => ({ iid: target.iid, n: amounts[index] }));
    }
    if (copy.damageDivision) {
      const originalDivision = copy.damageDivision;
      const damageTargets = Array.isArray(copy.targets[0]) ? copy.targets[0] : (copy.targets || []).flat().filter(Boolean);
      copy.damageDivision = originalDivision.flatMap((entry, index) => {
        const target = entry.targetSlot !== undefined
          ? [copy.targets[entry.targetSlot]].flat().filter(Boolean)[entry.targetOrdinal]
          : damageTargets[index];
        return target ? [{...entry,iid:target.iid,playerIdx:target instanceof MTG.Player ? target.idx : null}] : [];
      });
    }
    // Zadržana ili forceTarget meta postaje metom nove spell-kopije jednako kao
    // i ručno retargetovana meta. pickTargets je event već emitovao samo kada je
    // retargetovanje stvarno uspjelo.
    if (!targetsWereRepicked) {
      const seen = new Set();
      const isInstantSorcery = this.isInstantSorcerySpell(so);
      for (const target of (copy.targets || []).flat().filter(Boolean)) {
        if (!(target instanceof MTG.CardInst || target instanceof MTG.Player || target.kind === 'spell' && target.card instanceof MTG.CardInst) || seen.has(target)) continue;
        seen.add(target);
        await this.emit('targeted', {
          card: target, byPlayer: ctrl, src: copySource, isSpell: true, isInstantSorcery, so: copy,
        });
      }
    }
    this.stack.push(copy);
    this.queueWardTriggers(copy, { wardTargets });
    this.note('stack', {});
    const targetCount = (copy.targets || []).flat().filter(Boolean).length;
    const sourceText = copy.copySource ? ` via ${copy.copySource.name}` : '';
    const targetText = copy.targetMode === 'new' ? ' with new targets' : copy.targetMode === 'forced' ? ' with a forced target' : ' with the same targets';
    this.notifyEffect(
      `📋 ${ctrl.name} creates copy #${copy.copyIndex} of ${so.card && so.card.name || so.name}${sourceText}${targetCount ? targetText : ''}.`,
      { kind: 'spellCopy', spell: copy, original: copyRoot, player: ctrl, targets: (copy.targets || []).flat().filter(Boolean) },
    );
    const copiedIS = this.isInstantSorcerySpell(so);
    await this.emit('spellCopied', { so: copy, ctrl, isInstantSorcery: copiedIS });
    return copy;
  };

  G.copyStackAbility = async function (so, ctrl, opts = {}) {
    if(so?.ctx?.ability?.cantBeCopied||so?.ability?.cantBeCopied||so?.cantBeCopied)return false;
    if (!so || (so.kind !== 'trigger' && so.kind !== 'ability')) return null;
    const copyCtx = Object.assign({}, so.ctx, {
      targets: (so.ctx.targets || []).slice(), you: ctrl,
      targetIdentities: this.cloneTargetIdentities(
        so.targetIdentities || so.ctx.targetIdentities || this.captureTargetIdentities(so.ctx.targets)),
      counterDistribution: so.ctx.counterDistribution
        ? so.ctx.counterDistribution.map(entry => Object.assign({}, entry)) : null,
      damageDivision: so.ctx.damageDivision
        ? so.ctx.damageDivision.map(entry => Object.assign({}, entry)) : null,
    });
    const copy = {
      kind: so.kind, name: `${so.name} (kopija)`, ctrl, ctx: copyCtx, run: so.run,
      targets: copyCtx.targets, srcCard: so.srcCard, targetSpecs: so.targetSpecs || null,
      targetIdentities: copyCtx.targetIdentities,
      damageDivision: copyCtx.damageDivision,
    };
    copyCtx.so = copy;
    let targetsWereRepicked = false;
    let wardTargets = this.captureWardTargets(copy.targets || [], ctrl);
    if(opts.forceTarget){
      if((copy.targets||[]).flat().filter(Boolean).length!==1)return null;
      copy.targets=copy.targets.map(t=>Array.isArray(t)?t.map(()=>opts.forceTarget):t?opts.forceTarget:t);
      if(!this.targetsStillOk(copy.targets,copy.targetSpecs,so.srcCard,ctrl))return null;
      copyCtx.targets=copy.targets;copyCtx.targetIdentities=this.captureTargetIdentities(copy.targets);copy.targetIdentities=copyCtx.targetIdentities;wardTargets=this.captureWardTargets(copy.targets,ctrl);
    }
    if (opts.mayNewTargets && copy.targetSpecs && copy.targets.length) {
      const choice = await ctrl.controller.decide(this, {
        type: 'chooseOption', prompt: `Kopija ${so.name}: nove mete?`,
        options: [{ key: 'no', label: 'Iste mete' }, { key: 'yes', label: 'Nove mete' }],
        aiHint: { kind: 'newTargets', so },
      });
      if (choice === 'yes') {
        const copyTargetSpecs = copy.targetSpecs.map((spec, index) => {
          const current = so.ctx.targets[index];
          const count = Array.isArray(current) ? current.filter(Boolean).length : (current ? 1 : 0);
          return Object.assign({}, spec, { count, min: count, upTo: false });
        });
        const ok = await this.pickTargets(copyCtx, copyTargetSpecs, so.srcCard, ctrl);
        if (ok) {
          copy.targets = copyCtx.targets;
          copy.targetSpecs = copyCtx.boundTargetSpecs || copyTargetSpecs;
          copyCtx.targetIdentities ||= this.captureTargetIdentities(copy.targets);
          copy.targetIdentities = copyCtx.targetIdentities;
          wardTargets = copyCtx.wardTargets;
          targetsWereRepicked = true;
        }
      }
    }
    if (copyCtx.damageDivision) {
      const originalDivision = copyCtx.damageDivision;
      const damageTargets = Array.isArray(copy.targets[0]) ? copy.targets[0] : (copy.targets || []).flat().filter(Boolean);
      copyCtx.damageDivision = originalDivision.flatMap((entry, index) => {
        const target = entry.targetSlot !== undefined
          ? [copy.targets[entry.targetSlot]].flat().filter(Boolean)[entry.targetOrdinal]
          : damageTargets[index];
        return target ? [{...entry,iid:target.iid,playerIdx:target instanceof MTG.Player ? target.idx : null}] : [];
      });
      copy.damageDivision = copyCtx.damageDivision;
    }
    if (copyCtx.counterDistribution) {
      const amounts = copyCtx.counterDistribution.map(entry => entry.n);
      copyCtx.counterDistribution = (copy.targets || []).flat().filter(Boolean)
        .slice(0, amounts.length).map((target, index) => ({ iid: target.iid, n: amounts[index] }));
    }
    if (!targetsWereRepicked) {
      const seen = new Set();
      for (const target of (copy.targets || []).flat().filter(Boolean)) {
        if (!(target instanceof MTG.CardInst || target instanceof MTG.Player || target.kind === 'spell' && target.card instanceof MTG.CardInst) || seen.has(target)) continue;
        seen.add(target);
        await this.emit('targeted', {
          card: target, byPlayer: ctrl, src: so.srcCard, isSpell: false, isInstantSorcery: false,
          isActivatedAbility: so.kind === 'ability', isTriggeredAbility: so.kind === 'trigger',
          ability: copyCtx.ability || null, so: copy,
        });
      }
    }
    if(copyCtx.src instanceof MTG.CardInst&&copyCtx.sourceTransformIid===copyCtx.src.iid&&!copyCtx.sourceTransformDelayed)copyCtx.sourceTransformCount=copyCtx.src.oracleTransformCount||0;
    this.stack.push(copy);
    this.queueWardTriggers(copy, { wardTargets });
    this.note('stack', {});
    this.notifyEffect(`📋 ${ctrl.name} kopira ${so.kind === 'trigger' ? 'trigger' : 'sposobnost'} ${so.name}.`, {
      kind: 'abilityCopy', ability: copy, player: ctrl,
    });
    return copy;
  };

  // ============================================================
  // Resolution
  // ============================================================
  G.counterStackObject = async function (so, opts = {}) {
    const index = this.stack.indexOf(so);
    if (index < 0) return false;
    if (so.kind === 'spell' && !opts.ignoreUncounterable && MTG.isUncounterable && MTG.isUncounterable(this, so)) {
      this.lg(`${so.name} can't be countered.`);
      return false;
    }
    const resolving=this.c1516Resolving;
    const counterController=opts.controller||(resolving&&(resolving.card===opts.source||resolving.srcCard===opts.source||!opts.source)?resolving.ctrl:opts.source?.ctrl);
    const wasCast=so.kind==='spell'&&(!so.isCopy||!!so.bomCastCopy);
    // Capture only public spell facts while X and the chosen face are still
    // available on the stack. The destination may reset those characteristics.
    const counteredSpellManaValue = so.kind === 'spell' && !so.card?.faceDown && !so.castOpts?.faceDownCast
      ? this.stackSpellManaValue(so) : null;
    this.stack.splice(index, 1);
    const leavesStackExiled = so.kind === 'spell' && so.castOpts &&
      (so.castOpts.flashback || so.castOpts.jumpstart);
    const destination = leavesStackExiled ? 'exile' : (opts.toZone || 'graveyard');
    if (!so.isCopy && so.card && so.card.zone === 'stack') {
      if (destination === 'battlefield' && opts.battlefieldController) {
        await this.putPermanentOntoBattlefield(so.card, opts.battlefieldController);
        if (so.card.zone === 'stack') await this.move(so.card, 'graveyard');
      } else await this.move(so.card, destination);
    }
    this.lg(opts.message || `${so.name} is countered${so.isCopy ? ' and the copy ceases to exist' : ''}.`, 'counter');
    this.note('gameEffect', {
      kind: 'counterspell', stackObject: so, card: so.card || null,
      source: opts.source || null, destination,
      audioFacts: Number.isFinite(counteredSpellManaValue) ? {counteredSpellManaValue} : {},
    });
    this.note('stack', {});
    if(so.kind==='spell')await this.emit('oracleSpellCounteredV13',{card:so.card,player:so.ctrl,byPlayer:counterController||null,wasCast,so,source:opts.source||resolving?.card||resolving?.srcCard||null});
    MTG.StateTriggers?.settle(this);
    return true;
  };

  // Stack order is the reverse of placement order. This only describes a
  // position in the original series: counters, targets and extra responses
  // can change what actually resolves. Never combine rules work or priority.
  MTG.triggerSeries = function (so) {
    const batch = so?.kind === 'trigger' && so.ctx?.triggerBatch;
    if (!batch || !Number.isSafeInteger(batch.total) || batch.total < 6 ||
        !Number.isSafeInteger(batch.index) || batch.index < 0 || batch.index >= batch.total) return null;
    return { position: batch.total - batch.index, total: batch.total };
  };
  MTG.triggerPaceMs = function (so) {
    const ordinary = so.ctrl?.isAI ? 620 : 150;
    const series = MTG.triggerSeries(so);
    if (!series || series.position === 1 || series.position === series.total) return ordinary;
    // Give large groups at most eight short beats between the bookends.
    return (series.position - 1) % Math.ceil((series.total - 2) / 8) ? 0 : 60;
  };

  const resolveTopInstructions = async function () {
    const so = this.stack.pop();
    if (!so) return;
    this.note('stack', {});
    if (so.kind === 'trigger') {
      if(so.oracleStateTrigger)(this._resolvingStateTriggers||(this._resolvingStateTriggers=[])).push(so);
      if(so.sagaChapter)(this._resolvingSagaChapters||(this._resolvingSagaChapters=[])).push(so);
      try {
      this.lg(`Resolving: ${so.name}.`, 'resolve');
      await this.pace(MTG.triggerPaceMs(so));
      // re-check targets
      const checked = this.revalidateTargets(so.ctx.targets || [], so.targetSpecs, so.srcCard, so.ctrl,
        so.targetIdentities || so.ctx.targetIdentities);
      so.ctx.targets = checked.targets;
      so.targets = checked.targets;
      if (checked.anyChosen && !checked.anyLegal && !so.ctx.resolveIllegalV89) {
        this.lg(`${so.name}: all targets are illegal — trigger fizzles.`);
        return;
      }
      if (so.ctx.oracleTriggerCondition && !so.ctx.oracleTriggerCondition(so.ctx)) return;
      const useKey = so.ctx.oncePerTurnOnUse;
      const useMeta = so.ctx.sourceMeta || so.ctx.src?.meta;
      const previousUse = useKey && useMeta[useKey];
      if (useKey && MTG.triggerActionUsed(previousUse, this.turnNo, so.ctx.you || so.ctrl, so.ctx.sourceZoneVersion)) return;
      if(so.ctx.optionalTrigger){
        const choice=so.ctx.optionalTrigger;
        const yes=await so.ctrl.controller.decide(this,{
          type:'chooseOption',prompt:`${so.ctx.src?so.ctx.src.name:''}: ${choice.name} — use it?`,
          options:[{key:'yes',label:'Yes'},{key:'no',label:'No'}],
          aiHint:Object.assign({kind:'optTrigger',src:so.ctx.src,name:choice.name,targets:so.ctx.targets},choice.aiHint||{}),data:so.ctx.data,
        });
        if(yes!=='yes')return;
      }
      // "Do this only once" is consumed by accepting the action, not by
      // triggering, declining, or countering the ability. Copies share the
      // original source object's record for that controller, including after
      // it leaves the field.
      if (useKey) useMeta[useKey] = MTG.recordTriggerAction(previousUse, this.turnNo, so.ctx.you || so.ctrl, so.ctx.sourceZoneVersion);
      const result = so.run ? await so.run(so.ctx) : false;
      // Card scripts return false when an optional action could not be taken
      // (for example, the player could not cast the offered graveyard spell).
      if (useKey && result === false) {
        if (previousUse === undefined) delete useMeta[useKey];
        else useMeta[useKey] = previousUse;
      }
      if(so.sagaChapter)await this.emit('cwwSagaResolved',{card:so.srcCard,player:so.ctrl,chapter:so.ctx.data.chapter,final:so.ctx.data.chapter===(so.srcCard.def.saga||[]).length});
      MTG.StateTriggers?.afterResolve(this,so);
      } finally {
        if(so.sagaChapter)this._resolvingSagaChapters=this._resolvingSagaChapters.filter(item=>item!==so);
        if(so.oracleStateTrigger)this._resolvingStateTriggers=this._resolvingStateTriggers.filter(item=>item!==so);
        await this.checkSBA();
        await this.flushTriggers();
      }
      return;
    }
    if (so.kind === 'ability') {
      this.lg(`Resolving: ${so.name}.`, 'resolve');
      await this.pace(so.ctrl && so.ctrl.isAI ? 620 : 150);
      const checked = this.revalidateTargets(so.targets || [], so.targetSpecs, so.srcCard, so.ctrl,
        so.targetIdentities || so.ctx && so.ctx.targetIdentities);
      so.targets = checked.targets;
      if (so.ctx) so.ctx.targets = checked.targets;
      if (checked.anyChosen && !checked.anyLegal) {
        this.lg(`${so.name}: all targets are illegal — ability fizzles.`);
        return;
      }
      if (so.run) await so.run(so.ctx);
      await this.checkSBA();
      await this.flushTriggers();
      return;
    }
    // spell
    const card = so.card, p = so.ctrl, d = so.oracleDefinition || card.def;
    const copiedSourceDefinition = so.isCopy ? so.oracleDefinition || this.castDefinition(card, so.castOpts || {}) : null;
    const spellSource = so.isCopy
      ? Object.assign(MTG.OracleV8Faces.spellSource(card, MTG.OracleV88?.unpaintCastDefinition(copiedSourceDefinition) || copiedSourceDefinition, p), {
        oracleStackObject: so, owner: so.owner || p,
        castMeta: {...(card.castMeta || {}), alt: so.castOpts, x: so.x,
          spellColors: so.oracleDefinition?.colorsOverride || so.spellColors || card.castMeta?.spellColors || MTG.C1920.castColors(this, card, so.castOpts || {})},
      }) : card;
    if (so.countered) {
      const counteredSpellManaValue = !card.faceDown && !so.castOpts?.faceDownCast
        ? this.stackSpellManaValue(so) : null;
      const destination = so.castOpts && (so.castOpts.flashback || so.castOpts.jumpstart)
        ? 'exile' : 'graveyard';
      this.note('gameEffect', {
        kind: 'counterspell', stackObject: so, card: so.card || null,
        source: so.counterSource || null, destination,
        audioFacts: Number.isFinite(counteredSpellManaValue) ? {counteredSpellManaValue} : {},
      });
      if (!so.isCopy) await this.move(card, destination);
      return;
    }
    const checked = this.revalidateTargets(so.targets || [], so.targetSpecs, spellSource, p, so.targetIdentities);
    so.targets = checked.targets;
    const bestowTargetFailed = !!so.castOpts?.bestow && checked.anyChosen && !checked.anyLegal;
    if (checked.anyChosen && !checked.anyLegal && !bestowTargetFailed && !so.castOpts?.mutate) {
      this.lg(`${card.name}: all targets are illegal — spell fizzles.`, 'resolve');
      const destination = so.castOpts && (so.castOpts.flashback || so.castOpts.jumpstart)
        ? 'exile' : 'graveyard';
      if (!so.isCopy) await this.move(card, destination);
      return;
    }
    so.oracleInstructionResolvedV89=true;
    this.lg(`Resolving: ${so.name}.`, 'resolve');
    await this.pace(p.isAI ? 750 : 200);
    const ctx = {
      g: this, src: spellSource, you: p, targets: so.targets, x: so.x, mode: so.mode, so,
      kicked: so.kicked,
    };
    const spliceRefs=so.oracleSpliceV11&&so.targets.map(target=>{
      const ref=card=>({card,version:card?.zoneVersion});return Array.isArray(target)?target.map(ref):ref(target);
    });
    if(so.oracleSpliceV11)ctx.targets=so.targets.slice(0,so.oracleSpliceV11.baseTargets);
    const co = so.castOpts || {};
    const oracleReturnToHand = so.oracleReturnHandResolveV65 === true &&
      !(co.flashback || co.jumpstart || co.exileAfter || d.exileOnResolve || co.escape && d.escapeExiles || co.mayhem && d.mayhemExiles);
    const chooseOracleReturnToHand = async competing => {
      if (!oracleReturnToHand) return false;
      if (!competing) return true;
      const choice = await p.controller.decide(this, {type:'chooseOption',prompt:'Choose the resolving spell destination',
        options:[{key:'return-hand',label:'Return to hand'},{key:'other',label:'Apply the other replacement'}], aiHint:{kind:'optTrigger',src:card}});
      return choice === 'return-hand';
    };
    const bestowHost = co.bestow && so.targets[0] instanceof MTG.CardInst && so.targets[0].zone === 'battlefield'
      ? so.targets[0] : null;
    const resolvingBestowed = !!bestowHost;
    const queueOracleCastDelayed = permanent => {
      if(so.oracleFlashCleanupV10&&!so.isCopy&&permanent.zone==='battlefield'){
        const iid=permanent.iid,version=permanent.zoneVersion;
        this.delayed.push({on:'cleanupStep',once:true,src:permanent,ctrl:permanent.ctrl,name:permanent.name+' — sacrifice at cleanup',run:async later=>{const current=later.g.byIid(iid);if(current?.zone==='battlefield'&&current.zoneVersion===version)await later.g.sacrifice(current.ctrl,current);}});
      }
      const kind=co.warp&&(d.oracleWarp||co.v91Kind==='warp')?'warp':co.blitz&&(d.oracleBlitz||co.vnBlitz)?'blitz':null;
      if(!kind||permanent.zone!=='battlefield')return;
      const iid=permanent.iid,version=permanent.zoneVersion;
      this.delayed.push({on:'endStep',once:true,src:permanent,ctrl:p,name:kind==='warp'?'Warp exile':'Blitz sacrifice',run:async later=>{
        const current=later.g.byIid(iid);
        if(!current||current.zone!=='battlefield'||current.zoneVersion!==version)return;
        if(kind==='blitz'){if(current.ctrl===later.you)await later.g.sacrifice(later.you,current);return;}
        await later.g.move(current,'exile');
        if(current.zone==='exile'){current.meta.warped=true;current.meta.warpedTurn=later.g.turnNo;current.meta.warpedVersion=current.zoneVersion;}
      }});
    };
    const queueEvokeSacrifice = permanent => {
      if (!co.evoke || !permanent || permanent.zone !== 'battlefield') return;
      const enteredVersion = permanent.zoneVersion;
      // Evoke is a triggered ability of the permanent that entered. A copy of
      // an evoked permanent spell enters as a token, but it still has the
      // copied spell's paid alternative cost and therefore creates this same
      // respondable sacrifice trigger after entering.
      this.queueTrigger({
        src: permanent,
        ctrl: permanent.ctrl,
        name: `${permanent.name} — Evoke sacrifice`,
        onlyIf: () => permanent.zone === 'battlefield' && permanent.zoneVersion === enteredVersion,
        run: async triggerCtx => {
          if (permanent.zone === 'battlefield' && permanent.zoneVersion === enteredVersion && permanent.ctrl === triggerCtx.you) {
            await triggerCtx.g.sacrifice(triggerCtx.you, permanent);
          }
        },
      });
    };
    if (co.splitHalf && d.splitHalves && d.splitHalves[co.splitHalf]) {
      await d.splitHalves[co.splitHalf].resolve(ctx);
      await resolveSplicesV11(ctx,spliceRefs);
      if (!so.isCopy && card.zone === 'stack') await this.move(card, await chooseOracleReturnToHand(false) ? 'hand' : co.flashback || co.jumpstart || co.exileAfter ? 'exile' : 'graveyard');
      await this.checkSBA(); await this.flushTriggers();
      return;
    }
    if (co.splitFuse && d.splitHalves && d.splitHalves[co.splitFuse]) {
      const leftCount = (d.targets || []).length;
      await d.resolve(Object.assign({}, ctx, { targets: ctx.targets.slice(0, leftCount) }));
      const rightTargets = this.revalidateTargets(ctx.targets.slice(leftCount), (so.targetSpecs || []).slice(leftCount), card, p, (so.targetIdentities || []).slice(leftCount)).targets;
      await d.splitHalves[co.splitFuse].resolve(Object.assign({}, ctx, { targets: rightTargets, oracleTargetOffset:leftCount }));
      await resolveSplicesV11(ctx,spliceRefs);
      if (!so.isCopy && card.zone === 'stack') await this.move(card, await chooseOracleReturnToHand(false) ? 'hand' : co.flashback || co.jumpstart || co.exileAfter ? 'exile' : 'graveyard');
      await this.checkSBA(); await this.flushTriggers();
      return;
    }
    if (co.adventure) {
      // Adventure exiles the card for the permanent half. Omen uses the same
      // split frame/cast machinery, but shuffles the whole card into its
      // owner's library after the spell half resolves.
      await d.adventure.resolve(ctx);
      await resolveSplicesV11(ctx,spliceRefs);
      if (!so.isCopy) {
        if (await chooseOracleReturnToHand(true)) {
          await this.move(card, 'hand');
        } else if (co.omen) {
          await this.move(card, 'library');
          U.shuffle(card.owner.library, this.rnd);
        } else {
          await this.move(card, 'exile');
          card.meta = card.meta || {}; card.meta.adventureExiled = true;
        }
      }
      await this.checkSBA(); await this.flushTriggers();
      return;
    }
    if (co.room) {
      // permanent enters with chosen door unlocked
      if (!so.isCopy) {
        card.meta = {}; // reset
        await this.move(card, 'battlefield', { ctrl: p });
        card.meta.unlocked = [co.room.key];
        await this.emit('unlockDoor', { card, key: co.room.key, ctrl: p });
      }
      await this.checkSBA(); await this.flushTriggers();
      return;
    }
    if (this.isInstantSorcerySpell(so)) {
      if (co.flashback && co.isAftermath && d.aftermathResolve) await d.aftermathResolve(ctx);
      else if (d.resolve) await d.resolve(ctx);
      else if (d.imported && !p.isAI) {
        // neskriptovan spell iz importovanog decka — igrač ga rješava ručno
        this.lg(`⚒️ ${card.name}: efekat rješavaš ručno (sudija-panel).`);
        await p.controller.decide(this, { type: 'manualResolve', card, player: p });
      } else if (d.imported) {
        this.lg(`⚠️ ${card.name}: bez automatike (AI preskače efekat).`);
      }
      if (MTG.OracleTurnEndV80?.pending(this)) return;
      await resolveSplicesV11(ctx,spliceRefs);
      if (!so.isCopy) {
        if (card.isCopySpell) {
          card.zone = 'ceased';
        } else if (card.zone === 'stack' && !await MTG.AFC.absorbSpell(this,so,d)) {
          const hasRebound=d.rebound||so.c1719Rebound||(MTG.OracleV20?.handlers||[]).some(handler=>handler.spellHasRebound?.(this,p,card,so)===true);
          let useBuyback = !!co.buybackPaid || oracleReturnToHand;
          const returnKey = co.buybackPaid ? 'buyback' : 'return-hand';
          if (useBuyback && (hasRebound && so.from === 'hand' || so.foundrySource)) {
            const choice = await p.controller.decide(this, {type:'chooseOption',prompt:'Choose the resolving spell destination',
              options:[{key:returnKey,label:co.buybackPaid?'Return to hand with buyback':'Return to hand'},{key:'other',label:'Apply the other replacement'}], aiHint:{kind:'optTrigger',src:card}});
            useBuyback = choice === returnKey;
          }
          if (useBuyback && !(co.flashback || co.jumpstart || co.exileAfter || d.exileOnResolve || co.escape && d.escapeExiles || co.mayhem && d.mayhemExiles)) {
            await this.move(card, 'hand');
          } else if (hasRebound && so.from === 'hand' && !co.flashback && !co.mayhem) {
            // rebound: egzil + sljedeći upkeep besplatno
            await this.move(card, 'exile');
            const reboundZoneVersion = card.zoneVersion;
            this.lg(`${card.name}: rebound — vraća se sljedećeg upkeepa.`);
            const owner = p;
            this.delayed.push({
              on: 'upkeep', name: `Rebound: ${card.name}`, ctrl: owner,
              sourceZoneVersion: reboundZoneVersion,
              filter: (g2, dd) => dd.player === owner,
              run: async c2 => {
                // Rebound may cast only the exact card object exiled by this
                // resolution. A later exile object with the same CardInst is
                // unrelated after any intervening zone change (CR 400.7).
                if (card.zone !== 'exile' || card.zoneVersion !== reboundZoneVersion) return;
                const yes = await owner.controller.decide(c2.g, {
                  type: 'chooseOption', prompt: `Rebound: cast ${card.name} for free?`,
                  options: [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }],
                  aiHint: { kind: 'freeCast', card },
                });
                if (yes !== 'yes') return;
                owner.exile.splice(owner.exile.indexOf(card), 1);
                card.zone = 'nowhere';
                const ok = await c2.g.castSpell(owner, card, { free: true, from: 'exile' });
                if (!ok) { card.zone = 'exile'; owner.exile.push(card); }
              },
            });
          } else if (co.flashback || co.jumpstart || co.exileAfter || d.exileOnResolve || co.escape && d.escapeExiles || co.mayhem && d.mayhemExiles) {
            await this.move(card, 'exile');
          } else if (so.foundrySource) {
            const source = this.byIid(so.foundrySource);
            const store = await p.controller.decide(this, {
              type: 'chooseOption', prompt: `Forger's Foundry: exile ${card.name} instead of the graveyard?`,
              options: [{ key: 'yes', label: 'Yes, store it in the Foundry' }, { key: 'no', label: 'No, put it in the graveyard' }],
              aiHint: { kind: 'freeCast', card },
            });
            if (store === 'yes') {
              await this.move(card, 'exile');
              card.meta.foundrySource = so.foundrySource;
              if (source) {
                source.meta.foundryCards = source.meta.foundryCards || [];
                if (!source.meta.foundryCards.includes(card.iid)) source.meta.foundryCards.push(card.iid);
              }
              this.lg(`Forger's Foundry pohranjuje ${card.name}.`);
            } else await this.move(card, 'graveyard');
          } else {
            await this.move(card, 'graveyard');
          }
        }
      }
      await this.checkSBA(); await this.flushTriggers();
      return;
    }
    // permanent spell
    if(co.mutate&&await MTG.Mutate.resolve(this,so,so.targets[0])){await this.checkSBA();await this.flushTriggers();return;}
    const sneakEntry=()=>{
      if(!co.oracleSneakCost)return {};
      const recorded=so.oracleSneakPayment?.defender;
      const target=recorded?.kind==='player'?this.players.find(player=>player.idx===recorded.idx):recorded?.kind==='permanent'?this.byIid(recorded.iid):null;
      const valid=target instanceof MTG.Player?!target.lost&&target!==p:
        target?.zone==='battlefield'&&target.zoneVersion===recorded.zoneVersion&&
        (target.is('Planeswalker')||target.is('Battle'))&&MTG.defendingPlayerV92(target)!==p;
      return {tapped:true,...(valid&&this.combat&&this.turnPlayer===p?{attacking:target}:{})};
    };
    if (so.isCopy) {
      // becomes token copy
      const copiedAuraHost = !resolvingBestowed && d.subtypes?.includes('Aura') ? so.targets[0] : null;
      const copyEntryMeta = {
        ...(so.squadN ? {paidTimes: so.squadN} : {}),
        ...(resolvingBestowed ? MTG.OracleV8Permanents.bestowEntryMeta(d) : {}),
        ...(copiedAuraHost instanceof MTG.Player ? {cursedPlayer: copiedAuraHost} : {}),
      };
      const made = await this.copyPermanentToken(spellSource, p, {
        ...sneakEntry(),
        fromSpellCopy: true,
        owner: so.owner || p,
        // Copiable cast choices come from the stack object. An actually cast
        // copy also retains its own paid mana receipt.
        castMeta: {
          wasCast:!!so.bomCastCopy, bdfSpellCopy:true, bdfGiftPlayer:so.bdfGiftPlayer,
          ...(so.bomCastCopy?{oracleManaEntryRidersV20:(so.oracleManaEntryRidersV20||[]).map(row=>({...row}))}:{}),
          c1719DragonRevealed:!!d.c1719Orator&&so.oracleCastingChoicePaid?.kind==='revealHand',
          x: so.x,
          alt: Object.assign({}, so.castOpts || {}),
          from: so.from,
          kicked: !!so.kicked,
          dralnuDiscardMV89: so.oracleV89DiscardMV,
          ...(Array.isArray(so.castOpts?.oracleDualKickerV24)?{paidTimes:so.castOpts.oracleDualKickerV24.length}:{}),
          offspring: !!so.offspring,
          pomSquad: so.pomSquad || 0,
        },
        entryMeta: Object.keys(copyEntryMeta).length ? copyEntryMeta : null,
        ...(resolvingBestowed ? {attachTo: bestowHost} : copiedAuraHost instanceof MTG.CardInst ? {attachTo: copiedAuraHost} : {}),
      });
      if (!resolvingBestowed && d.subtypes && d.subtypes.includes('Aura')) {
        const host = so.targets[0];
        for (const aura of made) {
          if (host instanceof MTG.Player && !host.lost) aura.meta.cursedPlayer = host;
          else if (host instanceof MTG.CardInst && host.zone === 'battlefield') {
            if (aura.attachedTo !== host.iid) await this.attach(aura, host);
          }
          else await this.move(aura, 'graveyard');
        }
      }
      // Offspring checks whether its additional cost was paid for the copied
      // permanent spell. The copy is not cast and does not pay again, but it
      // retains that copiable decision and therefore creates its own 1/1.
      if (so.offspring && d.offspringToken !== false) {
        await this.copyPermanentToken(spellSource, p, { modPT: [1, 1] });
      }
      for (const permanent of made){queueEvokeSacrifice(permanent);queueOracleCastDelayed(permanent);}
      await this.checkSBA(); await this.flushTriggers();
      return;
    }
    const faceDownOriginalDef = co.faceDownCast && card.meta && card.meta.faceDownDef;
    const enterOpts = {
      ctrl: p,
      ...sneakEntry(),
      // `move` establishes a fresh battlefield object and resets script
      // scratch metadata. Reinstall only the Squad paid-count cast choice so
      // the permanent's own ETB keyword sees it; derived tokens get no count.
      entryMeta: {
        ...(so.squadN ? {paidTimes: so.squadN} : {}),
        ...(resolvingBestowed ? MTG.OracleV8Permanents.bestowEntryMeta(d) : {}),
      },
    };
    if (faceDownOriginalDef) {
      enterOpts.faceDownDef = faceDownOriginalDef;
      enterOpts.faceDownKind = co.faceDownCast;
    }
    if (resolvingBestowed) {
      await this.move(card, 'battlefield', Object.assign({}, enterOpts, {attachTo: bestowHost}));
      queueOracleCastDelayed(card);
      await this.checkSBA(); await this.flushTriggers();
      return;
    }
    if (d.subtypes && d.subtypes.includes('Aura')) {
      const host = so.targets[0];
      // The resolved target is authoritative. Requiring every individual
      // Enchant player definition to repeat an isPlayerAura marker made a
      // legal player target fall through to the CardInst-only branch and put
      // the Aura into the graveyard. Establish the enchanted player as part
      // of the zone move so ETB/static processing sees the correct host.
      if (host instanceof MTG.Player) {
        await this.move(card, 'battlefield', Object.assign({}, enterOpts, { cursedPlayer: host }));
        this.lg(`${card.name} follows ${host.name}.`);
        await this.checkSBA(); await this.flushTriggers();
        return;
      }
      if (!host || !(host instanceof MTG.CardInst) || (host.zone !== 'battlefield' && !(d.wlmAnimate && host.zone === 'graveyard'))) {
        this.lg(`${card.name}: its enchanted target is gone — it goes to the graveyard.`);
        await this.move(card, 'graveyard');
        await this.checkSBA(); await this.flushTriggers();
        return;
      }
      // A resolving Aura enters already attached (CR 303.4a), so its ETB
      // trigger captures the real enchanted object at the event itself.
      await this.move(card, 'battlefield', {...enterOpts, attachTo: host});
      queueOracleCastDelayed(card);
      await this.checkSBA(); await this.flushTriggers();
      return;
    }
    await this.move(card, 'battlefield', enterOpts);
    queueOracleCastDelayed(card);
    if (so.offspring && d.offspringToken !== false) {
      await this.copyPermanentToken(card, p, { modPT: [1, 1] });
    }
    if (co.escape && d.escapeCounters) this.addCounters(card, '+1/+1', d.escapeCounters);
    if (co.blitz&&!d.oracleBlitz) { card.meta.blitzed = true; card.meta.tempHaste = true; this.recalc(); }
    if (co.dash) {
      card.meta.tempHaste = true;this.recalc();
      const zoneVersion=card.zoneVersion;
      this.delayed.push({on:'endStep',once:true,src:card,ctrl:p,sourceZoneVersion:zoneVersion,name:'Dash: return to hand',run:async ctx=>{
        if(ctx.src.zone==='battlefield'&&ctx.src.zoneVersion===ctx.sourceZoneVersion)await ctx.g.move(ctx.src,'hand');
      }});
    }
    queueEvokeSacrifice(card);
    await this.checkSBA(); await this.flushTriggers();
  };

  G.resolveTop = async function () {
    if (!this.stack.length) return;
    this._stackResolutionDepth = (this._stackResolutionDepth || 0) + 1;
    try { return await resolveTopInstructions.call(this); }
    finally {
      this._stackResolutionDepth--;
      if (!this._stackResolutionDepth) {
        await this.checkSBA();
        await this.flushTriggers();
      }
    }
  };

  G.targetStillOk = function (target, spec, src, ctrl, previousTargets = [], identity = null, previousIdentities = [], legalityOptions = {}) {
    if (!target) return false;
    if (spec?.oracleControllerAtSelectionV20 && identity?.kind === 'card' && target.ctrl?.idx !== identity.controllerIdx) return false;
    if (identity && identity.kind === 'card' &&
        (!(target instanceof MTG.CardInst) || target.iid !== identity.iid ||
          target.zoneVersion !== identity.zoneVersion)) return false;
    // Sa sačuvanim target-specom ponavljamo kompletnu legality provjeru na
    // rezoluciji: zona/filter, protection, shroud i protivnički hexproof.
    if (spec) {
      if (!this.legalTargets(spec, src, ctrl, legalityOptions).includes(target)) return false;
      return typeof spec.dependentFilter !== 'function' || spec.dependentFilter(this, target, previousTargets, ctrl, src, previousIdentities);
    }
    // Legacy stack objekti bez speca ipak moraju izgubiti metu koja je napustila
    // odgovarajuću zonu ili phased out.
    if (target instanceof MTG.Player) return !target.lost;
    if (target && target.kind === 'spell') return this.stack.includes(target);
    if (target instanceof MTG.CardInst) {
      return (target.zone !== 'battlefield' || !target.phasedOut) &&
        (target.zone === 'battlefield' || target.zone === 'graveyard' ||
          target.zone === 'stack' || target.zone === 'hand');
    }
    return false;
  };

  G.revalidateTargets = function (targets, specs, src, ctrl, targetIdentities = null) {
    let chosen = 0;
    let legal = 0;
    const checked = (targets || []).map((target, index) => {
      const spec = specs && specs[index] || null;
      const identity = targetIdentities && targetIdentities[index] || null;
      const previousTargets = (targets || []).slice(0, index);
      const previousIdentities = (targetIdentities || []).slice(0, index);
      if (Array.isArray(target)) {
        const survivors = target.filter((item, itemIndex) => {
          chosen++;
          const itemIdentity = Array.isArray(identity) ? identity[itemIndex] : null;
          if (!this.targetStillOk(item, spec, src, ctrl, previousTargets, itemIdentity, previousIdentities)) return false;
          legal++;
          return true;
        });
        if(!spec?.oracleGroupRevalidateV22)return survivors;
        const group = spec.oracleGroupRevalidateV22(this,target,survivors,Array.isArray(identity)?identity:[],ctrl,src);
        legal -= survivors.length-group.length;
        return group;
      }
      if (target === null || target === undefined) return target;
      chosen++;
      if (this.targetStillOk(target, spec, src, ctrl, previousTargets, identity, previousIdentities)) {
        legal++;
        return target;
      }
      return null;
    });
    return { targets: checked, anyChosen: chosen > 0, anyLegal: legal > 0 };
  };

  G.targetsStillOk = function (targets, specs, src, ctrl, targetIdentities = null) {
    const checked = this.revalidateTargets(targets, specs, src, ctrl, targetIdentities);
    return !checked.anyChosen || checked.anyLegal;
  };

  // ============================================================
  // Activated abilities
  // ============================================================
  function forecastAvailable(game,player,card){
    const used=card.meta?.oracleForecast;
    return card.zone==='hand'&&card.owner===player&&game.turnPlayer===player&&game.phase==='upkeep'&&
      !(used&&used.turn===game.turnNo&&used.zoneVersion===card.zoneVersion);
  }
  function forecastTapPool(game,player,card,ability){
    const tap=ability.oracleForecastTap;
    return tap?game.bf().filter(candidate=>candidate.ctrl===player&&!candidate.tapped&&tap.filter(game,candidate,card,player)):[];
  }
  G.revealedHandCardsV17=function(player=null){
    const sources=this.bf().filter(card=>!card.cur?.abilitiesDisabled&&card.def.oracleHandVisibilityV17);
    return (player?[player]:this.alivePlayers()).flatMap(owner=>sources.some(source=>source.def.oracleHandVisibilityV17==='all'||(source.ctrl===owner)===(source.def.oracleHandVisibilityV17==='you'))?owner.hand.slice():[]);
  };
  G.forecastRevealedCards=function(player=null){
    if(this.phase!=='upkeep')return [];
    return (player?[player]:this.players).flatMap(owner=>owner.hand.filter(card=>{
      const reveal=card.meta?.oracleForecast;
      return owner===this.turnPlayer&&card.zone==='hand'&&reveal?.turn===this.turnNo&&reveal.zoneVersion===card.zoneVersion;
    }));
  };

  G.ninjutsuAttackers = function (p, card, rawCost) {
    if (this.phase !== 'combat' || this.turnPlayer !== p || !this.combat ||
        !['blockers', 'firstStrike', 'damage', 'endCombat'].includes(this.step)) return [];
    const inHand = card.zone === 'hand' && card.owner === p && p.hand.includes(card);
    const inCommand = card.def.c1719CommanderNinjutsu && card.zone === 'command' &&
      card.owner === p && p.command.includes(card);
    if (!inHand && !inCommand) return [];
    const attackers = this.combat.attackers.filter(attacker => attacker.ctrl === p &&
      attacker.zone === 'battlefield' && !attacker.phasedOut && attacker.is('Creature') &&
      attacker.attacking && !attacker.wasBlocked && !attacker.blockedBy.length);
    if (rawCost === undefined) return attackers;
    const cost = this.abilityManaCost(p, card, rawCost, {ability: {ninjutsu: true}});
    return attackers.filter(attacker => this.canPayMana(p, cost, {card, isAbility: true}, {
      // Mana abilities may tap an unblocked attacker, but cannot consume the
      // card that must remain available for the separate return-to-hand cost.
      protectedSacrifices: [card, attacker],
    }));
  };

  // Evaluate dynamic costs on a private copy. Two permanents with the same
  // printed ability can have different counters and different controllers.
  function currentActivationCost(ability, player, source) {
    const cost = {...ability.cost};
    if (ability.dynamicManaCostV66) cost.mana = (game, card) => ability.dynamicManaCostV66(game,card,player);
    if (cost.lifeHalfV56) cost.life = Math.max(0,Math.ceil(player.life/2));
    if (cost.lifePerHandV67) cost.life = player.hand.length;
    if (cost.paperVelocityV96) cost.life = 3 * (source.counters.velocity || 0);
    return cost;
  }

  G.activatableList = function (p, instantOnly) {
    const out = [];
    const canPayWithSacrifices = (source, cost, manaCost, ability) => {
      if(cost.craftV20)return MTG.OracleV20Costs.craftFeasible(this,p,source,cost.craftV20,manaCost,ability);
      if(cost.discardAlternativeV20&&p.hand.length>=cost.discardAlternativeV20&&this.canPayMana(p,this.abilityManaCost(p,source,'{0}',{ability}),{card:source,isAbility:true,ability}))return true;
      // "X can't be 0" (Lair of the Hydra): offer the ability only when the
      // smallest legal X is affordable, not merely X=0.
      const options = {excludeCards: cost.tap || cost.rmCounter ? [source] : [],
        artifactAbilityAlreadyUsed: source.is('Artifact'), reservedMill: cost.mill || 0, reservedEnergy: cost.energy || 0, reservedLife: cost.life || 0,
        xVal: manaCost.x ? Math.max(0, Number(ability?.minX) || 0) : 0};
      const fixed = cost.sacSelf ? [source] : [];
      const payable = picks => this.canPayMana(p, manaCost, {card: source, isAbility: true, ability, cdkCostHasX:!!manaCost.x,waterbendV10:cost.waterbendV10},
        {...options, protectedSacrifices: fixed.concat(picks)});
      if (!cost.sacCreature && !cost.sac) return payable([]);
      const pool = this.bf().filter(card => card.ctrl === p &&
        (!(cost.sacOther || cost.sacSelf) || card !== source) && this.canSacrificeCost(card) &&
        (cost.sacCreature ? card.is('Creature') : cost.sac(this, card, source)));
      const need = cost.c1516TargetSacrifice ? 0 : cost.sacN === 'X' ? (cost.afcZeroX?0:1) : cost.sacN || 1;
      const visit = (start, picks) => {
        // Reserving additional sacrifices cannot restore lost mana options.
        // Prune impossible partial sets before exploring their combinations.
        if (!payable(picks)) return false;
        if (picks.length === need) return true;
        for (let i = start; i <= pool.length - (need - picks.length); i++)
          if (visit(i + 1, picks.concat(pool[i]))) return true;
        return false;
      };
      return visit(0, []);
    };
    const offerAbility=(c,a,ai,flags={})=>{
        const loyaltyCostV74=typeof a.loyalty==='number'?a.loyalty+(this.oracleLoyaltyAdjustmentV74?.(p,c,a)||0):a.loyalty;
        if(a.activationControllerV66&&a.activationControllerV66(this,c,p)!==true)return;
        if (a.manaAbilityOnly) return;
        if (a.sorcery && !this.c14LoyaltyInstant?.(p,c,a) && (this.turnPlayer !== p || this.stack.length || (this.phase !== 'main1' && this.phase !== 'main2'))) return;
        if (a.cond && !a.cond(this, c, p)) return;
        if (a.boast ? !boastUse(this,p,c,a,ai)?.allowed : a.oncePerTurn && c.meta['_ab_' + (a.c1719UseKey||ai)] === this.turnNo) return;
        if(a.maxEachTurnV10){const use=c.meta['_oracleAbLimitV10_'+(a.oracleUseKeyV20||ai)];if(use?.turn===this.turnNo&&use.version===c.zoneVersion&&use.n>=a.maxEachTurnV10)return;}
        if (a.oncePerObject && c.meta['_abo_' + (a.oracleUseKeyV20||ai)] === c.zoneVersion) return;
        // loyalty se troši jednom po potezu — iskorišteni planeswalker se ne nudi ponovo
        if (a.loyalty !== undefined && !this.canActivateLoyalty(c)) return;
        // Minus sposobnost se ne smije nuditi ako planeswalker nema dovoljno
        // loyalty countera da plati trošak (CR 606.5a).
        if (loyaltyCostV74 < 0 && (c.counters.loyalty || 0) < -loyaltyCostV74) return;
        const cost = currentActivationCost(a,p,c);
        if(!lifeCostAllowed(this,p,cost.life,{isMana:false,isAbility:true,isSpell:false}))return;
        if(!cost.mana&&!cost.manaFromTarget&&(MTG.CWW?.abilityTax(this,p)||this.abilityManaCost(p,c,'{0}',{ability:a}).generic>0))cost.mana='{0}';
        if (cost.counter&&!this.canPutCountersV18(c,cost.counter)) return;
        if(loyaltyCostV74>0&&!this.canPutCountersV18(c,'loyalty'))return;
        if (cost.mill && p.library.length < cost.mill) return;
        if (cost.energy && (MTG.OracleV8Energy?.count(p) ?? (Number(p.counters?.energy) || 0)) < cost.energy) return;
        if(cost.topHandV56&&p.hand.length<cost.topHandV56)return;
        if (cost.tap && (c.tapped)) return;
        if(cost.untapSelf&&(!c.tapped||c.is('Creature')&&c.sick&&!c.kw('haste')&&!MTG.C21Rules?.abilityHaste(this,c)))return;
        if (cost.tap && c.is('Creature') && c.sick && !c.kw('haste') && !MTG.C21Rules?.abilityHaste(this,c)) return;
        if (cost.tapHost) {
          const host = c.attachedTo ? this.byIid(c.attachedTo) : null;
          if (!host || host.tapped) return;
        }
        if (cost.tapArtifacts && this.bf().filter(x => x.ctrl === p && x.is('Artifact') && !x.tapped && x !== c).length < cost.tapArtifacts) return;
        if (cost.tapLand && !this.bf().some(x => x.ctrl === p && x.is('Land') && !x.tapped)) return;
        if (cost.mana) {
          const rawMana = typeof cost.mana === 'function' ? cost.mana(this, c) : cost.mana;
          const checkedCosts = new Set();
          const payable = abilityCostContexts(this, p, c, a).some(context => {
            const alternatives=a.oracleEquip?equipAlternativeCosts(this,p,c,a).map(row=>row.mana):[];
            return [rawMana,...alternatives].some(raw=>{
            const manaCost = this.abilityManaCost(p, c, raw, context);
            const key = manaCostKey(manaCost);
            if (checkedCosts.has(key)) return false;
            checkedCosts.add(key);
            if(cost.oracleCounterPayment)return MTG.OracleV8CounterCosts.canPay({g:this,you:p,src:c,manaCost,tap:cost.tap},cost.oracleCounterPayment);
            return canPayWithSacrifices(c, cost, manaCost, a);
            });
          });
          if (!payable) return;
        }
        if(cost.oracleCounterPayment&&!cost.mana&&!MTG.OracleV8CounterCosts.canPay({g:this,you:p,src:c,tap:cost.tap},cost.oracleCounterPayment))return;
        if (cost.manaFromTarget && a.targets) {
          const possible = this.legalTargets(a.targets[0], c, p).some(target =>
            canPayWithSacrifices(c, cost, this.abilityManaCost(p, c, { generic: target.mv, x: 0, pips: [] }, {
              ability: a, targets: [target],
            }), a));
          if (!possible) return;
        }
        if (cost.sacSelf && !this.canSacrificeCost(c)) return;
        if (cost.exileSelf && c.zone !== 'battlefield') return;
        // sacN: cijena može tražiti VIŠE žrtava (Olivia: "Sacrifice two
        // Treasures"). Sa jednim dostupnim permanentom ability ne smije ni
        // biti ponuđen — inače igrač upadne u chooseCards prozor bez izlaza.
        const sacNeed = cost.c1516TargetSacrifice ? 0 : cost.sacN === 'X' ? (cost.afcZeroX?0:1) : (cost.sacN || 1);
        if (cost.sacCreature && this.creatures(p).filter(x => (!(cost.sacOther||cost.sacSelf) || x !== c) && this.canSacrificeCost(x)).length < sacNeed) return;
        if (cost.sac && this.bf().filter(x => x.ctrl === p && (!(cost.sacOther||cost.sacSelf) || x !== c) && cost.sac(this, x, c) && this.canSacrificeCost(x)).length < sacNeed) return;
        if (cost.life && (!this.canPayLife(p,cost.life))) return;
        if (cost.discard) {
          const discardN = cost.discard === 'all' ? p.hand.length : typeof cost.discard === 'object' ? (cost.discard.n || 1) : cost.discard;
          const discardFilter = typeof cost.discard === 'object' ? cost.discard.filter : null;
          if (p.hand.filter(card => !discardFilter || discardFilter(this, card, c, p)).length < discardN) return;
        }
        if (cost.exileHandV20) {const info=cost.exileHandV20,n=typeof info==='object'?info.n:info;if(p.hand.filter(card=>!info.filter||info.filter(this,card,c,p)).length<n)return;}
        if (cost.discardRandom && p.hand.length < cost.discardRandom) return;
        if (cost.returnPermanents) {
          const info = cost.returnPermanents;
          if (this.bf().filter(card => card.ctrl === p && (!info.filter || info.filter(this, card, c, p))).length < info.n) return;
        }
        if (cost.exileFromGY) {
          const configured = typeof cost.exileFromGY === 'object' ? cost.exileFromGY.n : cost.exileFromGY;
          const exileN = configured === 'X'
            ? (typeof cost.exileFromGY === 'object' ? (cost.exileFromGY.min ?? 0) : 0)
            : (configured || 1);
          const exileFilter = typeof cost.exileFromGY === 'object' ? cost.exileFromGY.filter : null;
          if (p.graveyard.filter(card => !exileFilter || exileFilter(this, card, c, p)).length < exileN) return;
        }
        if (cost.rmCounter) {
          const kind = cost.rmCounter.kind || cost.rmCounter;
          const nn = cost.rmCounter.n || 1;
          if ((c.counters[kind] || 0) < nn) return;
        }
        if (cost.removeCountersFromOthers) {
          const allowed = this.bf().filter(x => x.ctrl === p && x !== c &&
            (x.is('Artifact') || x.is('Creature') || x.is('Planeswalker')));
          const total = allowed.reduce((sum, x) => sum + Object.values(x.counters)
            .reduce((a, b) => a + Math.max(0, b), 0), 0);
          if (total < cost.removeCountersFromOthers) return;
        }
        if (cost.removeAnyCounters) {
          const filter = cost.removeAnyCounters.filter;
          if (!this.bf().some(x => x.ctrl === p && (!filter || filter(this, x, c)) &&
            Object.values(x.counters).some(n => n > 0))) return;
        }
        if (cost.removeCounterFromCreature && !this.creatures(p).some(x =>
          Object.values(x.counters).some(n => n > 0))) return;
        if (cost.tapCreature && !this.creatures(p).some(x => x !== c && !x.tapped)) return;
        if (cost.tapPermanents && this.bf().filter(x => x.ctrl === p && !x.tapped &&
          (!cost.tap || x !== c) && cost.tapPermanents.filter(this,x,c,p)).length < cost.tapPermanents.n) return;
        if (a.targets && !this.canChooseTargets(a.targets, c, p, {bindTargets:false})) return;
        if (a.modes?.list && !a.modes.list.some(mode => (mode.targets || []).every(spec =>
          spec.upTo || this.legalTargets(spec, c, p).length >= (spec.min ?? spec.count ?? 1)))) return;
        out.push({ card: c, ability: a, idx: ai, ...flags });

    };
    for (const c of this.bf()) {
      if (c.ctrl !== p) continue;
      if (c.faceDown && c.meta && c.meta.faceDownDef) {
        for (const faceUp of this.faceUpCosts(c)) {
          if(faceUp.kind==='morph'&&c.meta.faceDownDef.oracleMorphPayment&&!MTG.OracleV8MorphCosts.canPay(this,p,c,c.meta.faceDownDef.oracleMorphPayment))continue;
          if (!this.canPayMana(p, U.parseCost(faceUp.cost), { card: c, isAbility: true, turnFaceUp: true, faceUpKind: faceUp.kind })) continue;
          out.push({
            card: c, turnFaceUp: true, faceUpCost: faceUp.cost, faceUpKind: faceUp.kind, faceUpDef: c.meta.faceDownDef,
            label: `Okreni licem gore: ${c.meta.faceDownDef.name} (${faceUp.kind}: ${faceUp.label||faceUp.cost})`,
          });
        }
      }
      if (c.cur && (c.cur.activationDisabled||c.cur.nonmanaDisabledV14)) continue;
      // NE preskačemo karte bez `abilities` — equip i crew blokovi ispod
      // vrijede i za Equipmente/Vehicle koji nemaju nijednu aktiviranu sposobnost.
      const abs = (c.cur.abilitiesDisabled?[]:c.def.abilities || []).concat(c.cur.extraAbilities || []);
      if (c.meta._gunslinger === this.turnNo && c.is('Creature')) {
        abs.push({
          label: 'Tap: nanesi štetu jednaku snazi stvorenju', cost: { tap: true },
          targets: [{
            what: 'creature', prompt: 'Creature to deal damage to',
            filter: (g, target) => target.zone === 'battlefield' && target.is('Creature'),
            aiHint: { goal: 'removal' },
          }],
          run: async ctx => { if (ctx.targets[0]) await ctx.g.damageCreature(ctx.src, ctx.targets[0], ctx.src.power); },
          aiScore: (g, src) => g.creatures().some(x => x.ctrl !== src.ctrl && x.toughness <= src.power) ? 5 : 0.2,
        });
      }
      abs.forEach((a,ai)=>offerAbility(c,a,ai));
      if(c.cur.abilitiesDisabled)continue;
      // equip
      if (c.hasSub('Equipment') && (c.def.equip !== undefined || c.cur.equipCost !== undefined)) {
        if (this.c1719EquipTiming?.(p) ?? (this.turnPlayer === p && !this.stack.length && (this.phase === 'main1' || this.phase === 'main2'))) {
          // Equip je ciljana sposobnost: shroud/protection moraju ukloniti metu,
          // dok vlastiti hexproof ostaje legalan. Alternativna cijena se i dalje
          // obračunava po konkretnom preostalom cilju.
          if (equipCandidates(this, c, p).length) out.push({ card: c, equip: true });
        }
      }
      // crew
      if (c.hasSub('Vehicle') && this.vehicleCrewCost(c) !== undefined) {
        const crewPow = this.creatures(p).filter(x => x !== c && !x.tapped&&!x.cur?.cantCrewV14)
          .reduce((s, x) => s + Math.max(0,this.vehicleCrewPower(x)), 0);
        const loyaltyCrew=!!c.def.oracleCrewLoyaltyAlternativeV67&&this.bf().some(x=>x.ctrl===p&&x.is('Planeswalker')&&(x.counters.loyalty||0)>0);
        if ((crewPow >= this.vehicleCrewCost(c)||loyaltyCrew)&&this.canPayMana(p,this.abilityManaCost(p,c,'{0}',{ability:{crew:true}}),{card:c,isAbility:true})) out.push({ card: c, crew: true });
      }
    }
    // Public printed abilities use the same payment and target feasibility
    // checks as abilities on permanents the player controls.
    for(const c of this.bf()) {
      if(c.ctrl===p||c.cur?.activationDisabled)continue;
      const abilities=(c.cur?.abilitiesDisabled?[]:c.def.abilities||[]).concat(c.cur?.extraAbilities||[]);
      abilities.forEach((ability,index)=>{if(ability.oracleAnyPlayer||ability.activationControllerV66)offerAbility(c,ability,index,{anyPlayerAbility:true});});
    }
    // Creature mana and restricted sources must be available from the card
    // sheet even without a per-card `manual` flag (Somberwald Sage). Include
    // every mana mode on those cards, preserving the choice of unrestricted
    // or granted mana. Ordinary mana-only lands/rocks still use the payment
    // picker unless explicitly manual; utility permanents retain both actions.
    // poolMeta preserves spending restrictions after manual activation.
    const manualManaSeen = new Set();
    const restrictionIds = new Map();
    const availableMana = this.manaSources(p, null);
    const restrictedCards = new Set(availableMana.filter(source => source.m.restrict).map(source => source.card));
    for (const source of availableMana) {
      const c = source.card;
      if (!c) continue;
      const cost = source.extraCost || {};
      const rawManaCost = typeof cost.mana === 'function' ? cost.mana(this, c) : cost.mana;
      const printedManaCost = typeof rawManaCost === 'string' ? U.parseCost(rawManaCost) : rawManaCost;
      const hasManaFee = !!printedManaCost && (printedManaCost.generic > 0 ||
        printedManaCost.x > 0 || printedManaCost.pips?.length > 0);
      // In Standard, allow a player to activate a mana token from its own
      // card sheet as well as selecting it while paying for a spell.
      const tokenMana = this.format === 'standard' && c.isToken && !c.isCopyOf;
      const utility = tokenMana || (c.def.abilities || []).concat(c.cur && c.cur.extraAbilities || [])
        .some(ability => !ability.manaAbilityOnly) || source.m.manual || c.is('Creature') || restrictedCards.has(c) || hasManaFee;
      if (!utility) continue;
      if (cost.life && (!this.canPayLife(p,cost.life))) continue;
      if (cost.mana) {
        const manaCost = this.abilityManaCost(p, c, rawManaCost, {isMana:true});
        if (!this.canPayMana(p, manaCost, { card: c, isAbility: true, ability:source.m }, {
          excludeCards: cost.tap ? [c] : [],
          reservedMill: cost.mill || 0, reservedEnergy: cost.energy || 0, reservedLife: cost.life || 0,
          artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
        })) continue;
      }
      const key = manualManaKey(source, restrictionIds);
      if (manualManaSeen.has(key)) continue;
      manualManaSeen.add(key);
      out.push({ card: c, manaAbility: true, manaSource: source, label: manualManaLabel(source) });
    }
    // Neke sposobnosti po pravilima aktiviraju isključivo protivnici vlasnika
    // permanenta (Oft-Nabbed Goat). One zato ne pripadaju u gornji owner pass.
    for (const c of this.bf()) {
      if (c.ctrl === p || c.cur && (c.cur.abilitiesDisabled || c.cur.activationDisabled)) continue;
      const abs = c.def.opponentAbilities || [];
      abs.forEach((a, ai) => {
        if (a.sorcery && !this.c14LoyaltyInstant?.(p,c,a) && (this.turnPlayer !== p || this.stack.length || (this.phase !== 'main1' && this.phase !== 'main2'))) return;
        if (a.cond && !a.cond(this, c, p)) return;
        const cost = a.cost || {};
        if (cost.mana && !this.canPayMana(p, this.abilityManaCost(p, c, typeof cost.mana === 'function' ? cost.mana(this, c) : cost.mana, { ability: a }),
          { card: c, isAbility: true, ability: a })) return;
        if (cost.life && (!this.canPayLife(p,cost.life))) return;
        if (a.targets && a.targets.some(spec => !spec.upTo && this.legalTargets(spec, c, p).length < (spec.min ?? spec.count ?? 1))) return;
        out.push({ card: c, ability: a, idx: `opp_${ai}`, opponentAbility: true });
      });
    }
    // hand: cycling etc.
    for (const c of p.hand) {
      const d = c.def;
      for (const [handIndex,a] of (d.oracleHandAbilitiesV74||[d.handAbility]).entries()) {
        if(!a)continue;
        const handTimingLegal = !a.sorcery || this.turnPlayer === p && !this.stack.length && ['main1','main2'].includes(this.phase);
        const mc = this.abilityManaCost(p, c, handAbilityMana(this,c,a),{ability:a});
        const handReturn=a.cost?.returnPermanents;
        if(handReturn&&this.bf().filter(card=>card.ctrl===p&&(!handReturn.filter||handReturn.filter(this,card,c,p))).length<handReturn.n)continue;
        if(Array.isArray(a.targets)&&!this.canChooseTargets(a.targets,c,p,{bindTargets:false}))continue;
        const forecastLegal=!a.oracleForecast||forecastAvailable(this,p,c)&&
          (!a.oracleForecastTap||forecastTapPool(this,p,c,a).length>=a.oracleForecastTap.n)&&
          (a.targets||[]).every(spec=>spec.upTo||this.legalTargets(spec,c,p).length>=(spec.min??spec.count??1));
        if (handTimingLegal && forecastLegal && (!a.cond || a.cond(this, c, p)) && this.canPayMana(p, mc, { card: c, isAbility: true, ability:a, cdkCostHasX:!!mc.x },
          { artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact') })) out.push({ card: c, handAbility: true,...(d.oracleHandAbilitiesV74?{handAbilityOverride:a,idx:'hand'+handIndex,label:a.label}: {}) });
      }
      for (const option of this.cyclingOptions(p,c)) {
        const cost = this.cyclingManaCost(p,c,option),cycling=option.definition;
        if(MTG.OracleV8ZoneKeywordCosts.available(this)&&(!cycling.oraclePayment||cycling.oraclePayment.canPayContext({g:this,you:p,src:c,so:{x:0}}))&&this.canPayMana(p,cost,{card:c,isAbility:true,ability:cycling,cdkCostHasX:!!cost.x||!!cycling.xCycling}))out.push({card:c,cycling:true,cyclingId:option.cyclingId,label:option.label||cycling.label||'Cycling'});
      }
      if (d.plot && this.turnPlayer === p && !this.stack.length && (this.phase === 'main1' || this.phase === 'main2')) {
        if (this.canPayMana(p, MTG.POM?MTG.POM.plotCost(this,p,c):U.parseCost(d.plot))) out.push({ card: c, plot: true });
      }
      // Suspend is a special action available whenever this card could begin
      // to be cast from hand. This includes an instant during another
      // player's turn and while another object is already on the stack.
      if (d.suspend && this.canCastTiming(p, c, {})) {
        if (this.canPayMana(p, U.parseCost(d.suspend.cost), {card:c,isSpecialAction:true,suspendAction:true}, {xVal:d.c1516SuspendX?1:0})) out.push({ card: c, suspend: true });
      }
      // Foretell is a special action during any priority window on your turn.
      // `instantOnly` is supplied by askPriorityAction; the second branch is
      // the normal empty-stack main-phase action window.
      const hasOwnTurnPriority = (this.turnPlayer === p || MTG.oracleForetellAnyTurnV81?.(this,p)) && (instantOnly ||
        (!this.stack.length && (this.phase === 'main1' || this.phase === 'main2')));
      if (d.foretell && hasOwnTurnPriority) {
        if (this.canPayMana(p, U.parseCost(this.foretellActionCost(p)), {card: c, foretellAction: true, isAbility: true})) out.push({ card: c, foretell: true, foretellCost: this.foretellActionCost(p) });
      }
      if (d.ninjutsu) {
        const ninjutsu = typeof d.ninjutsu === 'string' ? { cost: d.ninjutsu } : d.ninjutsu;
        const attackers = this.ninjutsuAttackers(p, c, ninjutsu.cost);
        if (attackers.length) {
          out.push({ card: c, ninjutsu: true, ninjutsuCost: ninjutsu.cost, ninjutsuAttackers: attackers });
        }
      }
    }
    // graveyard: encore i sl.
    for (const c of p.graveyard.concat(p.exile.filter(card=>!card.faceDown&&card.def.oracleExileAbilityV20))) {
      let a = c.zone==='exile'?c.def.oracleExileAbilityV20:c.def.gyAbility;
      let grantSource = null;
      if (!a && c.def.eternalize) {
        const eternalize = typeof c.def.eternalize === 'string' ? { cost: c.def.eternalize } : c.def.eternalize;
        a = {
          label: `Eternalize ${eternalize.cost}`,
          cost: eternalize.cost,
          sorcery: true,
          run: async ctx => {
            const base = ctx.src.isCopyOf || ctx.src.def;
            const tokenDef = Object.assign({}, base, {
              cost: '',
              colorsOverride: ['B'],
              power: '4',
              toughness: '4',
              subtypes: [...new Set([...(base.subtypes || []), 'Zombie'])],
            });
            await ctx.g.makeTokens(tokenDef, ctx.you, { copyOf: tokenDef });
          },
        };
      }
      if (!a) {
        grantSource = this.bf().find(source => source.ctrl === p && source.def.grantsGraveyardAbility &&
          source.def.grantsGraveyardAbility.filter(this, source, c, p));
        if (grantSource) a = grantSource.def.grantsGraveyardAbility.make(this, grantSource, c, p);
      }
      if (!a) continue;
      if (a.sorcery && !this.c14LoyaltyInstant?.(p,c,a) && (this.turnPlayer !== p || this.stack.length || (this.phase !== 'main1' && this.phase !== 'main2'))) continue;
      if (a.cond && !a.cond(this, c, p)) continue;
      if (a.sacArtifacts && this.bf().filter(x => x.ctrl === p && x.is('Artifact')).length < a.sacArtifacts) continue;
      const gyTargets=typeof a.targets==='function'?a.targets(this,c,{player:p}):a.targets;
      if(gyTargets?.some(spec=>this.legalTargets(spec,c,p).length<(spec.min??(spec.upTo?0:spec.count??1))))continue;
      const gyExtra = a.extraCost || {};
      if(gyExtra.mill&&p.library.length<gyExtra.mill)continue;
      if(gyExtra.tapPermanents&&this.bf().filter(card=>card.ctrl===p&&!card.tapped&&gyExtra.tapPermanents.filter(this,card,c,p)).length<gyExtra.tapPermanents.n)continue;
      if(gyExtra.discard){const info=gyExtra.discard,n=typeof info==='object'?info.n:info;if(p.hand.filter(card=>!info.filter||info.filter(this,card,c,p)).length<n)continue;}
      if(gyExtra.exileFromGY){const info=gyExtra.exileFromGY,n=typeof info==='object'?info.n:info;if(p.graveyard.filter(card=>!info.filter||info.filter(this,card,c,p)).length<n)continue;}
      if(gyExtra.energy&&(p.counters.energy||0)<gyExtra.energy)continue;
      if (gyExtra.sac) {
        const need = gyExtra.sacN || 1;
        if (this.bf().filter(card => card.ctrl === p && gyExtra.sac(this, card, c, p) && this.canSacrificeCost(card)).length < need) continue;
      }
      if (gyExtra.return) {
        const need = gyExtra.returnN || 1;
        if (this.bf().filter(card => card.ctrl === p && gyExtra.return(this, card, c, p)).length < need) continue;
      }
      if (gyExtra.sacGroups && !canMatchPermanentCostGroups(this, p, c, gyExtra.sacGroups)) continue;
      const mc = this.abilityManaCost(p, c, typeof a.cost === 'function' ? a.cost(this, c) : a.cost);
      if (!this.canPayMana(p, mc, { card: c, isAbility: true, ability: a }, { artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),reservedMill:gyExtra.mill||0 })) continue;
      out.push({ card: c, gyAbility: true, gyAbilityOverride: a, grantSource });
    }
    if (p.channelUntilTurn===this.turnNo&&this.canPayLife(p,1)&&lifeCostAllowed(this,p,1,{isMana:true,isAbility:true,isSpell:false})&&p.channelSource) {
      out.push({
        card: p.channelSource, channelMana: true, manaAbility: true,
        label: 'Channel: plati 1 život → dodaj {C}',
      });
    }
    out.push(...(MTG.OracleV23Permanents?.graveyardEntries?.(this,p)||[]));
    const permitted=out.filter(entry=>(MTG.OracleV20?.handlers||[]).every(handler=>handler.canActivateAbility?.(this,p,entry)!==false));
    return this.hasSplitSecond() ? permitted.filter(entry => entry.manaAbility || entry.turnFaceUp || entry.oracleLicidEndV24 || entry.foretell) : permitted;
  };

  G.activateAbility = async function (p, entry, uiTargets) {
    if((MTG.OracleV20?.handlers||[]).some(handler=>handler.canActivateAbility?.(this,p,entry)===false))return false;
    if (this.hasSplitSecond() && !(entry.manaAbility || entry.turnFaceUp || entry.oracleLicidEndV24 || entry.foretell)) return false;
    const c = entry.card;
    if (entry.channelMana) {
      if(p.channelUntilTurn!==this.turnNo||!this.canPayLife(p,1))return false;
      if(!await this.payLifeV92(p,1,{source:c,isMana:true,isAbility:true,reason:'Channel'}))return false;
      p.pool.C = (p.pool.C || 0) + 1;
      this.lg(`${p.name}: Channel — plati 1 život, dodaj {C}.`, 'mana');
      this.note('mana', { p });
      return true;
    }
    // A retained UI/AI entry can outlive its source's phase-out. Phased
    // permanents cannot activate any kind of battlefield ability (702.26b).
    if (c.zone === 'battlefield' && c.phasedOut) return false;
    if (entry.turnFaceUp) return this.turnFaceUp(p, c, entry.faceUpCost, entry.faceUpKind);
    if(c.zone==='battlefield'&&c.cur?.nonmanaDisabledV14&&!entry.manaAbility)return false;
    if (c.zone === 'battlefield' && c.cur && c.cur.activationDisabled) return false;
    // Loyalty je trošak. Provjeri ga prije biranja meta i plaćanja drugih
    // troškova, a oznaku korištenja postavi tek kada je aktivacija legalna.
    const loyaltyAbility = entry.ability && entry.ability.loyalty !== undefined ? entry.ability : null;
    const loyaltyCostV74=typeof loyaltyAbility?.loyalty==='number'?loyaltyAbility.loyalty+(this.oracleLoyaltyAdjustmentV74?.(p,c,loyaltyAbility)||0):loyaltyAbility?.loyalty;
    if (loyaltyAbility && (!this.canActivateLoyalty(c) || loyaltyCostV74>0&&!this.canPutCountersV18(c,'loyalty') ||
      (loyaltyCostV74 < 0 && (c.counters.loyalty || 0) < -loyaltyCostV74))) return false;
    if (entry.manaAbility) {
      const source = entry.manaSource;
      const cost = source?.extraCost || {};
      const manaSourceZoneV67=c.zone,manaSourceVersionV67=c.zoneVersion;
      if(cost.energy&&(MTG.OracleV8Energy?.count(p)||0)<cost.energy)return false;
      if (!source || (source.fromV20 ? c.zone!==source.fromV20||c.owner!==p : c.zone !== 'battlefield' || !MTG.oracleManaActivationControllerV66(this,p,source)) || c.cur && (c.cur.abilitiesDisabled && !c.cur.extraMana?.includes(source.m) || c.cur.activationDisabled)) return false;
      if (cost.tap && c.tapped) return false;
      if (cost.tap && c.is('Creature') && c.sick && !c.kw('haste') && !MTG.C21Rules?.abilityHaste(this,c) &&
        !source.m.creatureOK && !source.m.ignoreSickness) return false;
      if (cost.life && (!this.canPayLife(p,cost.life))) return false;
      const handPlanV20=source.m.handRevealV20?await MTG.OracleV20Costs.prepareHandMana(this,p,source):null;
      if(source.m.handRevealV20&&!handPlanV20)return false;
      const activationCtxV20=source.m.activationPaymentV20?{g:this,src:c,you:p,sourceZoneVersion:c.zoneVersion}:null;
      if(activationCtxV20&&!await MTG.OracleV20Costs.prepareActivation(activationCtxV20,cost))return false;
      const v20ManaRows=MTG.OracleV20Costs?await MTG.OracleV20Costs.prepare(this,p,source):[];
      if(!v20ManaRows)return false;
      let chosen = handPlanV20?.produce||source.produce[0];
      if (!handPlanV20&&source.produce.length > 1) {
        const choice = await p.controller.decide(this, {
          type: 'chooseOption',
          prompt: `${c.name}: koju manu proizvodiš?`,
          options: source.produce.map((option, index) => ({ key: String(index), label: manaOptionLabel(option), n: manaOptionAmount(option), mana: { ...option } })),
          aiHint: cost.removeManaCounters
            ? { kind: 'storageManaAmount', card: c, counterKind: cost.removeManaCounters.kind }
            : { kind: 'manaColor' },
        });
        if(!source.produce.some((_,index)=>String(index)===choice))return false;
        chosen = source.produce[Number(choice)];
      }
      if(cost.removeManaCounters&&(manaOptionAmount(chosen)-(cost.removeManaCounters.baseV18||0)<0||manaOptionAmount(chosen)-(cost.removeManaCounters.baseV18||0)>(c.counters[cost.removeManaCounters.kind]||0)))return false;
      const validManualManaActivationV67=()=>c.zone===manaSourceZoneV67&&c.zoneVersion===manaSourceVersionV67&&!c.phasedOut&&
        (source.fromV20?c.owner===p:MTG.oracleManaActivationControllerV66(this,p,source))&&
        !(c.cur?.abilitiesDisabled&&!c.cur.extraMana?.includes(source.m)||c.cur?.activationDisabled)&&MTG.oracleManaAbilityAllowedV66(this,p,source)&&
        (!cost.tap||!c.tapped)&&(!cost.tap||!c.is('Creature')||!c.sick||c.kw('haste')||MTG.C21Rules?.abilityHaste(this,c)||source.m.creatureOK||source.m.ignoreSickness)&&
        (!handPlanV20||MTG.OracleV20Costs.validateHandMana(this,p,source,handPlanV20))&&
        (!activationCtxV20||MTG.OracleV20Costs.validateActivation(activationCtxV20,cost));
      if(!validManualManaActivationV67())return false;
      const manualManaCost = cost.mana ?
        this.abilityManaCost(p, c, typeof cost.mana === 'function' ? cost.mana(this, c) : cost.mana, {isMana:true}) : null;
      let manualManaFeeV67;
      if (manualManaCost) {
        manualManaFeeV67 = await this.payMana(p, manualManaCost, { card: c, isAbility: true, ability:source.m }, {
          excludeCards: cost.tap || cost.untapSelf ? [c] : [],
          protectedSacrifices:v20ManaRows.map(row=>row.card).concat((handPlanV20?.rows||[]).map(r=>r.card),(activationCtxV20?.oracleActivationPlanV20?.rows||[]).map(r=>r.card),
            cost.tap||cost.untapSelf||cost.exertSelf||cost.sacSelf||cost.exileSelf||cost.rmCounter||
              cost.removeManaCounters&&manaOptionAmount(chosen)-(cost.removeManaCounters.baseV18||0)>0||cost.counter?[c]:[]),
          reservedCounters:[...(cost.rmCounter?[{card:c,kind:cost.rmCounter.kind||cost.rmCounter,n:cost.rmCounter.n||1,zoneVersion:c.zoneVersion}]:[]),
            ...(cost.removeManaCounters&&manaOptionAmount(chosen)-(cost.removeManaCounters.baseV18||0)>0?
              [{card:c,kind:cost.removeManaCounters.kind,n:manaOptionAmount(chosen)-(cost.removeManaCounters.baseV18||0),zoneVersion:c.zoneVersion}]:[])],
          prepareOnlyV20:true,
          validateExtraV20:validManualManaActivationV67,
          reservedMill: cost.mill || 0, reservedEnergy: cost.energy || 0, reservedLife: cost.life || 0,
          artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
        });
        if (!manualManaFeeV67) return false;
      }
      const preparedManaCostV67=source.m.costsV20||handPlanV20||activationCtxV20||manualManaFeeV67?
        {v20ManaRows,v20Only:true,handPlanV20,activationCtxV20,manualManaFeeV67}:undefined;
      const manaActivationTypesV67=c.cur?.types?.slice()||c.def.types.slice();
      if (await this.activateManaSource(p, source, chosen, null, [], true, preparedManaCostV67) === false) return false;
      // A sacrificed source still counts its actual battlefield activation.
      this.markAbilityActivated(p,{zone:manaSourceZoneV67,is:type=>manaActivationTypesV67.includes(type)});
      this.lg(`${U.playerVerb(p, 'activate', 'activates')}: ${c.name} — ${entry.label}.`, 'mana');
      this.note('mana', { p });
      return true;
    }
    if (entry.handAbility) {
      const a = entry.handAbilityOverride||c.def.handAbility;
      if(entry.handAbilityOverride&&!c.def.oracleHandAbilitiesV74?.includes(a))return false;
      if (!a || c.zone !== 'hand' || c.owner !== p || a.oracleForecast&&!forecastAvailable(this,p,c) || a.cond && !a.cond(this,c,p) ||
        a.sorcery && (this.turnPlayer !== p || this.stack.length || !['main1','main2'].includes(this.phase))) return false;
      const handVersion=c.zoneVersion;
      const sameHandSource=()=>c.zone==='hand'&&c.owner===p&&p.hand.includes(c)&&c.zoneVersion===handVersion;
      let mc = this.abilityManaCost(p, c, handAbilityMana(this,c,a),{ability:a});
      let handX = 0;
      if (a.xCost || mc.x > 0) {
        let maxX = this.maxAffordableX(p, mc, c, {
          forSpell: { card: c, isAbility: true, ability:a, cdkCostHasX:!!mc.x },
          artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
        });
        if (typeof a.maxX === 'function') {
          maxX = Math.min(maxX, Math.max(0, Number(a.maxX(this, c, p)) || 0));
        } else if (Number.isFinite(a.maxX)) {
          maxX = Math.min(maxX, Math.max(0, Number(a.maxX)));
        }
        handX = await p.controller.decide(this, {
          type: 'chooseX', min: a.minX ?? 0, max: maxX, card: c,
          prompt: `X for ${c.name} — ${a.label || 'ability'}?`, aiHint: { kind: 'chooseX', card: c },
        });
        if(!(typeof handX==='number'||typeof handX==='string'&&/^\d+$/.test(handX))||!Number.isInteger(Number(handX))||Number(handX)<(a.minX??0)||Number(handX)>maxX)return false;
        handX=Number(handX);
      }
      let targetSpecs = typeof a.targets === 'function'
        ? (a.targets(this, c, { xVal: handX, player: p }) || [])
        : (a.targets || []);
      const ctx = {
        g: this, src: c, you: p, targets: [], x: handX, sourceZoneVersion:handVersion,
        isActivatedAbility: true, ability: a,
      };
      targetSpecs=targetSpecs.map(spec=>typeof spec.bindOracleContext==='function'?spec.bindOracleContext(ctx):spec);
      ctx.boundTargetSpecs=targetSpecs;
      if (targetSpecs.length) {
        if (uiTargets) ctx.targets = uiTargets;
        else if (!await this.pickTargets(ctx, targetSpecs, c, p)) return false;
      }
      if(ctx.targets.length!==targetSpecs.length||targetSpecs.some((spec,index)=>{
        const slot=ctx.targets[index],chosen=Array.isArray(slot)?slot:slot==null?[]:[slot];
        return chosen.length<(spec.upTo?0:spec.min??spec.count??1)||chosen.length>(spec.max??spec.count??1)||
          new Set(chosen).size!==chosen.length||chosen.some(card=>!this.targetStillOk(card,spec,c,p,ctx.targets.slice(0,index)));
      }))return false;
      ctx.targetIdentities ||= this.captureTargetIdentities(ctx.targets);
      const returnInfo=a.cost?.returnPermanents;
      let handReturns=[];
      if(returnInfo){
        if(!Number.isSafeInteger(returnInfo.n)||returnInfo.n<1)return false;
        const pool=this.bf().filter(card=>card.ctrl===p&&(!returnInfo.filter||returnInfo.filter(this,card,c,p))),versions=new Map(pool.map(card=>[card,card.zoneVersion]));
        if(pool.length<returnInfo.n)return false;
        const selected=await p.controller.decide(this,{type:'chooseCards',from:pool,min:returnInfo.n,max:returnInfo.n,prompt:c.name+': return permanents to hand as a cost',aiHint:{kind:'bounceCost',card:c}});
        if(!Array.isArray(selected)||selected.length!==returnInfo.n||new Set(selected).size!==selected.length||selected.some(card=>!pool.includes(card)))return false;
        handReturns=selected.map(card=>({card,version:versions.get(card)}));
      }
      const validHandReturns=()=>sameHandSource()&&handReturns.every(({card,version})=>card.zone==='battlefield'&&card.zoneVersion===version&&card.ctrl===p&&!card.phasedOut&&(!returnInfo.filter||returnInfo.filter(this,card,c,p)));
      let forecastTaps=[];
      if(a.oracleForecastTap){
        const pool=forecastTapPool(this,p,c,a),n=a.oracleForecastTap.n;
        if(pool.length<n)return false;
        const versions=new Map(pool.map(card=>[card,card.zoneVersion]));
        const chosen=await p.controller.decide(this,{type:'chooseCards',from:pool,min:n,max:n,
          prompt:`${c.name} — Forecast: tap ${n} creatures`,aiHint:{kind:'tapCost',src:c}});
        if(!Array.isArray(chosen)||chosen.length!==n||new Set(chosen).size!==n||chosen.some(card=>!pool.includes(card)||card.zoneVersion!==versions.get(card)))return false;
        forecastTaps=chosen;
      }
      if(!sameHandSource())return false;
      if(a.oracleForecast&&(!forecastAvailable(this,p,c)||c.zoneVersion!==handVersion||
        forecastTaps.some(card=>!forecastTapPool(this,p,c,a).includes(card))))return false;
      mc=this.abilityManaCost(p,c,handAbilityMana(this,c,a),{ability:a,targets:ctx.targets});
      const handPayment = { card: c, isAbility: true,ability:a, cdkCostHasX:!!mc.x };
      const ok = await this.payMana(p, mc, handPayment, {
        xVal: handX,
        artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
        ...(a.oracleForecast?{excludeCards:forecastTaps}:{}),
        ...(returnInfo?{excludeCards:forecastTaps.concat(handReturns.map(row=>row.card)),protectedSacrifices:handReturns.map(row=>row.card),prepareOnlyV20:true,validateExtraV20:validHandReturns}:{}),
      });
      if (!ok || !sameHandSource()) return false;
      if(returnInfo){if(!ok.valid()||!validHandReturns()||!await ok.commit())return false;for(const row of handReturns){ctx.returnedPermanentAttacking||=row.card.attacking;await this.move(row.card,'hand');}ctx.returnedCost=handReturns.map(row=>({card:row.card,zone:row.card.zone,version:row.card.zoneVersion}));}
      ctx.pomCopyMana = handPayment.pomCopyMana || 0;
      this.markAbilityActivated(p, c, false, { targets: ctx.targets });
      if(a.oracleForecast){
        for(const card of forecastTaps)this.tap(card);
        c.meta.oracleForecast={turn:this.turnNo,zoneVersion:c.zoneVersion};
        await this.revealToHuman({title:`${c.name} — Forecast`,cards:[c],ctrl:p,kind:'forecast',sub:'Revealed until this upkeep ends or this card leaves your hand.'});
      }else if(a.revealSelf)await this.revealToHuman({cards:[c],ctrl:p,kind:'reveal',source:c});
      else if(a.exileSelf)await this.move(c, 'exile');
      else if(!a.pomPutFromHand)await this.discard(p, [c], { noReplacement: true });
      const so = {
        kind: 'ability', name: `${c.name} — ${a.label || 'from hand'}`, ctrl: p,
        ctx, run: a.run, targets: ctx.targets, srcCard: c, targetSpecs,
        targetIdentities: ctx.targetIdentities,
      };
      this.stack.push(so);
      this.lg(`${U.playerVerb(p, 'activate', 'activates')}: ${c.name} — ${a.label || 'from hand'}.`, 'activate');
      this.note('stack', {});
      await this.emit('abilityActivated', {
        player: p, card: c, isMana: false, ability: a, targets: ctx.targets, stackObject: so,
      });
      await this.flushTriggers();
      await this.priorityRound(p);
      return true;
    }
    if (entry.cycling) {
      const d = this.cyclingDefinition(p,c,entry);
      if(!d||c.zone!=='hand'||!p.hand.includes(c)||!MTG.OracleV8ZoneKeywordCosts.available(this))return false;
      const cycleVersion=c.zoneVersion,cost=this.cyclingManaCost(p,c,entry);
      const cycleCostHasX=!!cost.x||!!d.xCycling;
      let cycleX = 0;
      if (d.xCycling || cost.x>0) {
        const xSymbols=Math.max(1,cost.x||0),maxX = this.maxAffordableX(p, Object.assign({}, cost, { x: xSymbols }), c,
          {forSpell:{card:c,isAbility:true,ability:d,cdkCostHasX:cycleCostHasX}});
        cycleX = await p.controller.decide(this, {
          type: 'chooseX', min: 0, max: maxX, card: c, prompt: `X for cycling ${c.name}?`, aiHint: { kind: 'chooseX', card: c },
        });
        if(!Number.isInteger(cycleX)||cycleX<0||cycleX>maxX)return false;
        cost.generic += Math.max(0,cycleX*xSymbols-(cost.xReduction||0));cost.xReduction=0;cost.x=0;
      }
      const cycleCtx = { g: this, src: c, you: p, targets: [], cycleX,so:{x:cycleX},strictCostChoices:true };
      const cycleTargetSpecs = d.noDraw
        ? (typeof d.targets === 'function' ? (d.targets(this, c, { cycleX, player: p }) || []) : (d.targets || []))
        : [];
      // Typecycling and similar no-draw variants put their search/effect in
      // the activated ability itself, so their targets (when present) are
      // chosen before costs are committed.
      if (cycleTargetSpecs.length && !await this.pickTargets(cycleCtx, cycleTargetSpecs, c, p)) return false;
      cycleCtx.targetIdentities ||= this.captureTargetIdentities(cycleCtx.targets);
      if(d.oraclePayment&&await d.oraclePayment.prepareTargets(cycleCtx)===false)return false;
      if(c.zone!=='hand'||c.zoneVersion!==cycleVersion||!this.cyclingDefinition(p,c,entry)||!MTG.OracleV8ZoneKeywordCosts.available(this)||!MTG.validateOracleAdditionalCostPlans(cycleCtx))return false;
      const reservedLife=(cycleCtx.so.oracleCostPlans||[]).reduce((sum,plan)=>sum+plan.life,0);
      const protectedSacrifices=(cycleCtx.so.oracleCostPlans||[]).flatMap(plan=>plan.sacrifices);
      const cyclePayment = { card: c, isAbility: true, ability:d, cdkCostHasX:cycleCostHasX };
      const ok = await this.payMana(p, cost,cyclePayment,{reservedLife,protectedSacrifices});
      if (!ok) return false;
      cycleCtx.pomCopyMana = cyclePayment.pomCopyMana || 0;
      if(d.oraclePayment)await MTG.commitOracleAdditionalCosts(cycleCtx);
      const cyclingSnapshotV66=this.snapshot(c);
      await this.discard(p, [c], { noReplacement: true, cycling:true });
      this.lg(`${U.playerVerb(p, 'cycle', 'cycles')} ${c.name}.`);

      const cycleAbility = {
        ...cycleCtx.so, kind: 'ability', name: `${c.name} — Cycling`, ctrl: p,
        ctx: cycleCtx, targets: cycleCtx.targets, srcCard: c,
        targetSpecs: cycleTargetSpecs.length ? cycleTargetSpecs : null,
        targetIdentities: cycleCtx.targetIdentities,
        run: d.noDraw
          ? async abilityCtx => { if (d.effect) await d.effect(abilityCtx); }
          : async abilityCtx => { await abilityCtx.g.draw(abilityCtx.you, 1, abilityCtx.src,
              {oracleCyclingDrawV66:{card:c,snapshot:cyclingSnapshotV66}}); },
      };
      this.stack.push(cycleAbility);
      this.note('stack', {});
      this.markAbilityActivated(p, c, false, { targets: cycleCtx.targets });
      await this.emit('abilityActivated', {
        player: p, card: c, isMana: false, ability: d,
        targets: cycleCtx.targets, stackObject: cycleAbility,
      });

      // Scripted effects on ordinary Cycling cards model "when you cycle"
      // triggers (Shark Typhoon, Decree of Pain, and similar cards). They sit
      // above the draw ability and resolve independently. Typecycling instead
      // uses d.noDraw and executes its search as the base activated ability.
      if (d.effect && !d.noDraw) {
        this.queueTrigger({
          src: c, ctrl: p, name: 'cycle', data: { cycleX }, targets: d.targets,
          run: async triggerCtx => {
            triggerCtx.cycleX = triggerCtx.data.cycleX;
            await d.effect(triggerCtx);
          },
        });
      }
      await this.emit('cycled', { player: p, card: c, x:cycleX });
      await this.flushTriggers();
      await this.priorityRound(p);
      return true;
    }
    if (entry.plot) {
      if(c.zone!=='hand'||this.turnPlayer!==p||this.stack.length||!['main1','main2'].includes(this.phase))return false;
      const ok = await this.payMana(p, MTG.POM?MTG.POM.plotCost(this,p,c):U.parseCost(c.def.plot));
      if (!ok) return false;
      await this.move(c,'exile');
      c.meta = { plotted: true,plottedTurn:this.turnNo };
      await this.emit('oraclePlottedV13',{card:c,player:p});
      this.lg(`${U.playerVerb(p, 'plot', 'plots')} ${c.name}.`);
      return true;
    }
    if (entry.foretell) {
      const hasMainAction = this.turnPlayer === p && !this.stack.length &&
        (this.phase === 'main1' || this.phase === 'main2');
      const hasActionWindow = this.priorityState ? this.priorityState.holder === p : hasMainAction;
      if (c.zone !== 'hand' || c.owner!==p || !c.def.foretell || this.turnPlayer !== p && !MTG.oracleForetellAnyTurnV81?.(this,p) || !hasActionWindow) return false;
      const sourceVersion=c.zoneVersion;
      if (!await this.payMana(p, U.parseCost(this.foretellActionCost(p)), {card:c, foretellAction:true, isAbility:true})) return false;
      if(c.zone!=='hand'||c.zoneVersion!==sourceVersion||!p.hand.includes(c))return false;
      if (!await this.zkForetellFromHand(p,c)) return false;
      this.lg(`${U.playerVerb(p, 'foretell', 'foretells')} a card.`);
      return true;
    }
    if (entry.ninjutsu) {
      const commanderNinjutsu = !!c.def.c1719CommanderNinjutsu;
      const rawCost = entry.ninjutsuCost || (typeof c.def.ninjutsu === 'string' ? c.def.ninjutsu : c.def.ninjutsu?.cost);
      if (!rawCost) return false;
      const sourceZoneVersion = c.zoneVersion, sourceZone = c.zone, combat = this.combat;
      const attackers = this.ninjutsuAttackers(p, c, rawCost);
      if (!attackers.length) return false;
      const attackerVersions = new Map(attackers.map(attacker => [attacker, attacker.zoneVersion]));
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: attackers, min: 1, max: 1,
        prompt: `${c.name} — Ninjutsu: return an unblocked attacker`,
        aiHint: { kind: 'ninjutsuReturn', card: c },
      });
      if (!Array.isArray(picked) || picked.length !== 1 || !attackers.includes(picked[0])) return false;
      const returned = picked[0];
      const valid = () => this.combat === combat && c.zone === sourceZone && c.zoneVersion === sourceZoneVersion &&
        returned.zoneVersion === attackerVersions.get(returned) && this.ninjutsuAttackers(p, c).includes(returned);
      if (!valid()) return false;
      const cost = this.abilityManaCost(p, c, rawCost, {ability: {ninjutsu: true}});
      const ninjutsuPayment = { card: c, isAbility: true };
      const payment = await this.payMana(p, cost, ninjutsuPayment, {
        protectedSacrifices: [c, returned], prepareOnlyV20: true, validateExtraV20: valid,
      });
      if (!payment || !payment.valid() || !valid()) return false;
      await this.revealToHuman({cards:[c],ctrl:p,kind:'additionalCost'});
      if (!payment.valid() || !valid() || !await payment.commit() || !valid()) return false;
      const attacked = returned.attacking;
      const attackedZoneVersion = attacked instanceof MTG.CardInst ? attacked.zoneVersion : undefined;
      await this.move(returned, 'hand');
      this.lg(`${p.name}: ${c.name} — Ninjutsu (${returned.name} returned).`, 'activate');
      const ctx = { g: this, src: c, you: p, targets: [], attacked, attackedZoneVersion, sourceZoneVersion, isActivatedAbility: true, pomCopyMana: ninjutsuPayment.pomCopyMana || 0 };
      const so = {
        kind: 'ability', name: `${c.name} — Ninjutsu`, ctrl: p, ctx, targets: [], srcCard: c,
        run: async abilityCtx => {
          // AI snapshots share this function but clone its context. Resolve
          // their source card without moving the live game's physical card.
          const source = abilityCtx.src;
          if (source.zone !== sourceZone || source.zoneVersion !== abilityCtx.sourceZoneVersion || !abilityCtx.g.combat) return;
          if (!commanderNinjutsu && !abilityCtx.you.hand.includes(source)) return;
          await abilityCtx.g.move(source, 'battlefield', { ctrl: abilityCtx.you, tapped: true, attacking: abilityCtx.attacked, attackingZoneVersion: abilityCtx.attackedZoneVersion });
        },
      };
      this.stack.push(so);
      await this.emit('abilityActivated', { player: p, card: c, isMana: false, ability: { ninjutsu: true }, targets: [], stackObject: so });
      this.note('stack', {});
      await this.flushTriggers();
      await this.priorityRound(p);
      return true;
    }
    if (entry.suspend) {
      const hasMainAction = this.turnPlayer === p && !this.stack.length &&
        (this.phase === 'main1' || this.phase === 'main2');
      const hasActionWindow = this.priorityState ? this.priorityState.holder === p : hasMainAction;
      if (c.zone !== 'hand' || !hasActionWindow || !this.canCastTiming(p, c, {})) return false;
      const suspendCost=U.parseCost(c.def.suspend.cost),version=c.zoneVersion;
      const n=c.def.c1516SuspendX?await p.controller.decide(this,{type:'chooseX',min:1,max:this.maxAffordableX(p,suspendCost,c,{forSpell:{card:c,isSpecialAction:true,suspendAction:true}}),prompt:c.name+': choose positive X for suspend',aiHint:{kind:'chooseX',card:c}}):c.def.suspend.n;
      if(!Number.isInteger(n)||n<1||c.zone!=='hand'||c.zoneVersion!==version)return false;
      const ok = await this.payMana(p, suspendCost, {card:c,isSpecialAction:true,suspendAction:true,xVal:n}, {xVal:n});
      if (!ok) return false;
      await this.move(c,'exile');
      c.meta.suspended=n;
      c.counters.time=n;
      this.lg(`${U.playerVerb(p, 'suspend', 'suspends')} ${c.name} (${n}).`);
      return true;
    }
    if (entry.equip) {
      if (c.zone!=='battlefield'||c.ctrl!==p||c.cur?.abilitiesDisabled||!c.hasSub('Equipment')||!(this.c1719EquipTiming?.(p)??(this.turnPlayer===p&&!this.stack.length&&['main1','main2'].includes(this.phase)))) return false;
      const spec = equipTargetSpec();
      // Nudimo samo legalne ciljane mete čiju equip cijenu igrač može platiti.
      const cands = equipCandidates(this, c, p);
      if (!cands.length) return false;
      const tgt = uiTargets && uiTargets[0] || (await p.controller.decide(this, {
        type: 'chooseTargets', candidates: cands, min: 1, max: 1, prompt: `Equip ${c.name} to:`,
        aiHint: { kind: 'equipTarget', card: c },
      }))[0];
      if (!tgt || !cands.includes(tgt)) return false;
      const equipChoice=await chooseEquipMana(this,p,c,{equip:true},equipCostFor(c,tgt),[tgt],{
        counterFallback:!!c.def.equipRemoveCounter&&Object.values(c.counters).some(n=>n>0),
      });
      if(!equipChoice||c.zone!=='battlefield'||c.ctrl!==p||c.cur?.abilitiesDisabled||!this.targetsStillOk([tgt],[spec],c,p))return false;
      const equipManaCost = this.abilityManaCost(p, c, equipChoice.mana, {
        kind: 'equip', targets: [tgt], ability: { equip: true },
      });
      const canMana = this.canPayMana(p, equipManaCost, { card: c, isAbility: true }, {
        artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
      });
      const counterKinds = Object.keys(c.counters).filter(kind => (c.counters[kind] || 0) > 0);
      const canCounter = !!c.def.equipRemoveCounter && counterKinds.length > 0;
      let payment = canMana ? 'mana' : 'counter';
      const equipPayment = { card: c, isAbility: true };
      if (canMana && canCounter) payment = await p.controller.decide(this, {
        type: 'chooseOption', prompt: `${c.name} — Equip cijena`,
        options: [{ key: 'mana', label: 'Plati {3}' }, { key: 'counter', label: 'Ukloni counter' }],
        aiHint: { kind: 'equipPayment', card: c },
      });
      if (payment === 'counter' && canCounter) {
        let counterKind = counterKinds[0];
        if (counterKinds.length > 1) counterKind = await p.controller.decide(this, {
          type: 'chooseOption', prompt: `${c.name}: koji counter uklanjaš?`,
          options: counterKinds.map(kind => ({ key: kind, label: kind })),
          aiHint: { kind: 'counterCostKind', card: c },
        });
        if (!counterKinds.includes(counterKind)) return false;
        this.removeCounters(c, counterKind, 1);
      } else {
        if (!canMana) return false;
        const ok = await this.payMana(p, equipManaCost, equipPayment, {
          artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
          ...(equipChoice.alternative?{prepareOnlyV20:true,validateExtraV20:()=>currentEquipAlternative(this,p,c,{equip:true},equipChoice.alternative)}:{}),
        });
        if (!ok) return false;
        if(equipChoice.alternative&&(!ok.valid()||!currentEquipAlternative(this,p,c,{equip:true},equipChoice.alternative)||!await ok.commit()))return false;
      }
      this.markAbilityActivated(p, c, false, { targets: [tgt] });
      const ctx = {
        g: this, src: c, you: p, targets: [tgt],
        pomCopyMana: equipPayment.pomCopyMana || 0,
        c1719TextChanges:(c.meta.c1719TextChanges||[]).map(r=>({...r})),
      sourceZoneVersion: c.zoneVersion, sourceUntapEpoch:c.meta.oracleUntapEpoch||0, sourcePhaseEpoch:c.meta.oraclePhaseEpoch||0, sourceDurationControlEpoch:c.meta.oracleDurationControl?.epoch||0, sourceCopyEpoch: c.copyEpoch||0, sourceCopying:!!c.isCopyOf,
        targetIdentities: this.captureTargetIdentities([tgt]),
      };
      const so = {
        kind: 'ability', name: `${c.name} — Equip`, ctrl: p, ctx,
        targets: ctx.targets, srcCard: c, targetSpecs: [spec],
        targetIdentities: ctx.targetIdentities,
        run: async equipCtx => {
          const equipment = equipCtx.src;
          const host = equipCtx.targets[0];
          if (!host || equipment.zone !== 'battlefield' || equipment.zoneVersion !== equipCtx.sourceZoneVersion) return;
          if (await equipCtx.g.attach(equipment, host)) equipCtx.g.lg(`${equipment.name} → ${host.name}.`);
        },
      };
      await this.emit('targeted', {
        card: tgt, byPlayer: p, src: c, isSpell: false, isInstantSorcery: false,
        isActivatedAbility: true, isTriggeredAbility: false, ability: { equip: true }, so,
      });
      this.lg(`${U.playerVerb(p, 'activate', 'activates')}: ${c.name} — Equip.`, 'activate');
      await this.emit('abilityActivated', {
        player: p, card: c, isMana: false, ability: { equip: true }, targets: [tgt], stackObject: so,
      });
      this.stack.push(so);
      this.note('stack', {});
      await this.flushTriggers();
      await this.priorityRound(p);
      return true;
    }
    if (entry.gyAbility) {
      const a = entry.gyAbilityOverride || c.def.gyAbility;
      if((c.def.oracleEncore||c.def.oracleEternalize)&&a!==c.def.gyAbility&&!MTG.OracleV23Permanents?.grantedAbilityAllowed(this,p,c,a,entry))return false;
      const abilityZoneV20=a?.oracleFromZoneV20==='exile'?'exile':'graveyard';
      if(abilityZoneV20==='exile'&&(c.faceDown||a!==c.def.oracleExileAbilityV20))return false;
      if(c.zone!==abilityZoneV20||c.owner!==p||!p[abilityZoneV20].includes(c))return false;
      if(entry.grantSource&&(!this.bf().includes(entry.grantSource)||entry.grantSource.cur.abilitiesDisabled||entry.grantSource.ctrl!==p||!entry.grantSource.def.grantsGraveyardAbility?.filter(this,entry.grantSource,c,p)))return false;
      if(a.sorcery&&(this.turnPlayer!==p||this.stack.length||!['main1','main2'].includes(this.phase)))return false;
      if(a.cond&&!a.cond(this,c,p))return false;
      const targetSpecs=typeof a.targets==='function'?(a.targets(this,c,{player:p})||[]):(a.targets||[]);
      const gctx={g:this,src:c,you:p,targets:[],sourceZone:abilityZoneV20,sourceZoneVersion:c.zoneVersion,isActivatedAbility:true,ability:a};
      if(a.oracleEncore)gctx.oracleEncoreSourceDefinition=c.def;
      if(a.oracleEternalize)gctx.oracleEternalizeSourceDefinition=c.def;
      const graveyardManaLabel=typeof a.cost==='function'?a.cost(this,c):a.cost;
      const graveyardBaseMana=this.abilityManaCost(p,c,graveyardManaLabel,{ability:a,targets:[]});
      if(graveyardBaseMana.x||a.oracleTargetX){
        const maximum=this.maxAffordableX(p,graveyardBaseMana,c,{forSpell:{card:c,isAbility:true,ability:a,cdkCostHasX:!!graveyardBaseMana.x},artifactAbilityAlreadyUsed:c.zone==='battlefield'&&c.is('Artifact'),excludeCards:[c]});
        const preferredXValues=this.oraclePreferredTargetXValues(p,c,targetSpecs,maximum);
        const selected=await p.controller.decide(this,{type:'chooseX',min:0,max:maximum,preferredXValues:preferredXValues||undefined,card:c,prompt:`X for ${c.name} — ${a.label||'graveyard ability'}?`,aiHint:{kind:'chooseX',card:c,ability:a}});
        if(!Number.isInteger(Number(selected))||Number(selected)<0||Number(selected)>maximum)return false;
        gctx.x=Number(selected);
      }
      if(targetSpecs.length&&!await this.pickTargets(gctx,targetSpecs,c,p))return false;
      gctx.targetIdentities||=this.captureTargetIdentities(gctx.targets);
      gctx.graveyardSourcePower=c.power;
      const graveyardTargetMana=this.abilityManaCost(p,c,graveyardManaLabel,{ability:a,targets:gctx.targets});
      const mc={...graveyardTargetMana,pips:graveyardTargetMana.pips.map(pip=>pip.slice()),generic:graveyardTargetMana.generic+(gctx.x??0)*(graveyardTargetMana.x||0),x:0};
      let pickedArtifacts = [];
      let pickedSacrifices = [];
      let pickedReturns = [];
      const extra = a.extraCost || {};
      if(extra.mill&&p.library.length<extra.mill)return false;
      if(extra.additionalCostV20&&!await MTG.OracleV20Costs.prepareActivation(gctx,extra))return false;
      if(extra.energy&&(p.counters.energy||0)<extra.energy)return false;
      const selections={};
      for(const [key,zone,kind]of [['tapPermanents','battlefield','tapCost'],['discard','hand','addlDiscard'],['exileFromGY','graveyard','delve'],['exileHandV20','hand','delve']])if(extra[key]){
        const info=extra[key],n=typeof info==='object'?info.n:info,pool=(zone==='battlefield'?this.bf().filter(card=>card.ctrl===p&&!card.tapped):p[zone]).filter(card=>!info.filter||info.filter(this,card,c,p));
        if(pool.length<n)return false;
        const picked=await p.controller.decide(this,{type:'chooseCards',from:pool,min:n,max:n,prompt:`${c.name}: ${kind} (${n})`,aiHint:{kind}});
        if(!Array.isArray(picked)||picked.length!==n||new Set(picked).size!==n||picked.some(card=>!pool.includes(card)))return false;
        selections[key]=picked;
      }
      if (a.sacArtifacts) {
        const pool = this.bf().filter(x => x.ctrl === p && x.is('Artifact'));
        pickedArtifacts = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: a.sacArtifacts, max: a.sacArtifacts,
          prompt: `Žrtvuj ${a.sacArtifacts} artefakta`, aiHint: { kind: 'sacCost', src: c },
        });
        if (pickedArtifacts.length < a.sacArtifacts) return false;
      }
      if (extra.sac) {
        const need = extra.sacN || 1;
        const pool = this.bf().filter(card => card.ctrl === p && extra.sac(this, card, c, p) && this.canSacrificeCost(card));
        pickedSacrifices = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: need, max: need,
          prompt: `${c.name}: žrtvuj ${need}`, aiHint: { kind: 'sacCost', src: c },
        });
        if (!Array.isArray(pickedSacrifices) || pickedSacrifices.length !== need ||
          pickedSacrifices.some(card => !pool.includes(card))) return false;
      }
      if (extra.return) {
        const need = extra.returnN || 1;
        const pool = this.bf().filter(card => card.ctrl === p && extra.return(this, card, c, p));
        pickedReturns = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: need, max: need,
          prompt: `${c.name}: return ${need} permanents to hand`, aiHint: { kind: 'bounceCost', card: c },
        });
        if (!Array.isArray(pickedReturns) || pickedReturns.length !== need ||
          pickedReturns.some(card => !pool.includes(card))) return false;
      }
      if (extra.sacGroups) {
        if (!canMatchPermanentCostGroups(this, p, c, extra.sacGroups)) return false;
        for (const group of extra.sacGroups) {
          const pool = this.bf().filter(card => card.ctrl === p && !pickedSacrifices.includes(card) &&
            this.canSacrificeCost(card) && (!group.filter || group.filter(this, card, c, p)));
          const picked = await p.controller.decide(this, {
            type: 'chooseCards', from: pool, min: 1, max: 1,
            prompt: `${c.name}: žrtvuj ${group.label || 'odgovarajući permanent'}`,
            aiHint: { kind: 'sacCost', src: c, group: group.label || '' },
          });
          if (!picked || !pool.includes(picked[0])) return false;
          pickedSacrifices.push(picked[0]);
        }
      }
      const reserved = pickedArtifacts.concat(pickedSacrifices, pickedReturns,selections.tapPermanents||[],selections.discard||[]);
      const graveyardPayment = { card: c, isAbility: true, ability:a, cdkCostHasX:!!graveyardTargetMana.x };
      const ok = await this.payMana(p, mc, graveyardPayment, {
        artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
        excludeCards: extra.allowMana ? [] : reserved,
        reservedMill:extra.mill||0,reservedEnergy:extra.energy||0,
        protectedSacrifices: [c, ...(selections.exileFromGY || []),...(selections.exileHandV20||[]),...(selections.discard||[]),...(gctx.oracleActivationPlanV20?.rows||[]).map(r=>r.card)],
        ...(extra.additionalCostV20?{prepareOnlyV20:true,validateExtraV20:()=>MTG.OracleV20Costs.validateActivation(gctx,extra)}:{}),
        ...(abilityZoneV20==='exile'?{prepareOnlyV20:true,validateExtraV20:()=>!c.faceDown&&c.zone==='exile'&&c.zoneVersion===gctx.sourceZoneVersion&&c.owner===p&&p.exile.includes(c)&&a===c.def.oracleExileAbilityV20}:{}),
      });
      if (!ok) return false;
      if(abilityZoneV20==='exile'&&(!ok.valid()||!await ok.commit()))return false;
      if(extra.additionalCostV20&&(!ok.valid()||!MTG.OracleV20Costs.validateActivation(gctx,extra)||!await ok.commit()||!await MTG.OracleV20Costs.commitActivation(gctx,extra)))return false;
      gctx.pomCopyMana = graveyardPayment.pomCopyMana || 0;
      if(extra.mill)await this.mill(p,extra.mill);
      if(extra.energy&&!MTG.OracleV8Energy.spend(this,p,extra.energy,c))return false;
      for(const card of selections.tapPermanents||[])this.tap(card);
      if(selections.discard)await this.discard(p,selections.discard,{noReplacement:true});
      if(selections.exileFromGY)await this.moveGraveyardBatch(selections.exileFromGY,'exile');
      for(const handCard of selections.exileHandV20||[])await this.move(handCard,'exile');
      for (const artifact of pickedArtifacts) await this.sacrifice(p, artifact);
      if (pickedSacrifices.length) {
        if (pickedSacrifices.some(card => !this.canSacrificeCost(card))) return false;
        await this.sacrificeMany(p, pickedSacrifices);
      }
      for (const permanent of pickedReturns) {
        if (permanent.zone !== 'battlefield' || permanent.ctrl !== p) return false;
        await this.move(permanent, 'hand');
      }
      this.markAbilityActivated(p, c);
      if (a.exileSelf !== false) await this.move(c, 'exile');
      this.lg(`${p.name}: ${c.name} — ${a.label || 'iz groblja'}.`, 'activate');
      gctx.sourceZoneVersion=c.zoneVersion;
      const so = { kind: 'ability', name: `${c.name} — ${a.label || 'GY'}`, ctrl: p, ctx: gctx, run: a.run, targets:gctx.targets,srcCard:c,targetSpecs:gctx.boundTargetSpecs||targetSpecs,targetIdentities:gctx.targetIdentities };
      this.stack.push(so);
      await this.emit('abilityActivated', { player: p, card: c, isMana: false, ability: a, targets:gctx.targets, stackObject: so });
      this.note('stack', {});
      await this.flushTriggers();
      await this.priorityRound(p);
      return true;
    }
    if (entry.crew) {
      const need = this.vehicleCrewCost(c);
      const sourceVersion=c.zoneVersion;
      const crewLive=()=>c.zone==='battlefield'&&c.zoneVersion===sourceVersion&&c.ctrl===p&&!c.phasedOut&&!c.cur?.activationDisabled&&
        !c.cur?.nonmanaDisabledV14&&this.vehicleCrewCost(c)===need&&!(MTG.OracleV20?.handlers||[]).some(h=>h.canActivateAbility?.(this,p,entry)===false);
      if (need === undefined||!crewLive()) return false;
      const cands = this.creatures(p).filter(x => x !== c && !x.tapped&&!x.cur?.cantCrewV14);
      const versions=new Map(cands.map(card=>[card,card.zoneVersion]));
      const walkers=c.def.oracleCrewLoyaltyAlternativeV67&&!c.cur?.abilitiesDisabled?this.bf().filter(x=>x.ctrl===p&&x.is('Planeswalker')&&(x.counters.loyalty||0)>0):[];
      const normal=cands.reduce((sum,x)=>sum+Math.max(0,this.vehicleCrewPower(x)),0)>=need;
      let loyalty=false,loyaltyDonor=null,donorVersion;
      if(walkers.length){
        const options=[...(normal?[{key:'crew',label:'Tap creatures to pay crew'}]:[]),{key:'loyalty',label:'Remove one loyalty counter from a planeswalker you control'}];
        const choice=options.length===1?options[0].key:await p.controller.decide(this,{type:'chooseOption',prompt:c.name+': choose crew payment',options,aiHint:{kind:'oracleCrewLoyaltyV67',card:c}});
        if(!options.some(row=>row.key===choice))return false;
        loyalty=choice==='loyalty';
        if(loyalty){
          const versions=new Map(walkers.map(card=>[card,card.zoneVersion]));
          const rows=await p.controller.decide(this,{type:'chooseCards',from:walkers,min:1,max:1,prompt:c.name+': remove one loyalty counter',aiHint:{kind:'oracleCrewLoyaltyV67',card:c}});
          if(!Array.isArray(rows)||rows.length!==1||!walkers.includes(rows[0]))return false;
          loyaltyDonor=rows[0];donorVersion=versions.get(loyaltyDonor);
        }
      }else if(!normal)return false;
      const picked = loyalty?[]:await p.controller.decide(this, {
        type: 'chooseCards', from: cands, min: 1, max: cands.length, prompt: `Crew ${c.name} (${need}): tapuj stvorenja`,
        aiHint: { kind: 'crew', card: c, need },
      });
      const chosen = Array.isArray(picked) ? [...new Set(picked)] : [];
      const valid=()=>crewLive()&&(loyalty?!!c.def.oracleCrewLoyaltyAlternativeV67&&!c.cur?.abilitiesDisabled&&loyaltyDonor.zone==='battlefield'&&
        loyaltyDonor.zoneVersion===donorVersion&&!loyaltyDonor.phasedOut&&loyaltyDonor.ctrl===p&&loyaltyDonor.is('Planeswalker')&&(loyaltyDonor.counters.loyalty||0)>0:
        chosen.reduce((sum,x)=>sum+this.vehicleCrewPower(x),0)>=need&&chosen.every(x=>cands.includes(x)&&x.zone==='battlefield'&&x.zoneVersion===versions.get(x)&&x.ctrl===p&&!x.tapped&&!x.phasedOut&&!x.cur?.cantCrewV14));
      if(!valid())return false;
      if(!await this.payMana(p,this.abilityManaCost(p,c,'{0}',{ability:{crew:true}}),{card:c,isAbility:true},{excludeCards:chosen,
        protectedSacrifices:[c,...chosen,...(loyaltyDonor?[loyaltyDonor]:[])],reservedCounters:loyaltyDonor?[{card:loyaltyDonor,kind:'loyalty',n:1,zoneVersion:donorVersion}]:[],validateExtraV20:valid}))return false;
      if(loyaltyDonor)this.removeCounters(loyaltyDonor,'loyalty',1);
      for (const x of chosen) this.tap(x);
      this.markAbilityActivated(p, c);
      const ctx = {
        g: this, src: c, you: p, targets: [], isActivatedAbility: true,
        c1719TextChanges:(c.meta.c1719TextChanges||[]).map(r=>({...r})),
      sourceZoneVersion: c.zoneVersion, sourceUntapEpoch:c.meta.oracleUntapEpoch||0, sourcePhaseEpoch:c.meta.oraclePhaseEpoch||0, sourceDurationControlEpoch:c.meta.oracleDurationControl?.epoch||0, sourceCopyEpoch: c.copyEpoch||0, sourceCopying:!!c.isCopyOf,
      };
      const so = {
        kind: 'ability', name: `${c.name} — Crew ${need}`, ctrl: p, ctx, targets: [], srcCard: c,
        run: async crewCtx => {
          if (crewCtx.src.zone !== 'battlefield' ||
              crewCtx.src.zoneVersion !== crewCtx.sourceZoneVersion) return;
          crewCtx.src.meta.crewedTurn = crewCtx.g.turnNo;
          crewCtx.g.recalc();
          crewCtx.g.lg(`${crewCtx.src.name} je crewovan.`);
          await crewCtx.g.emit('vnCrewed', {card: crewCtx.src, player: crewCtx.you});
        },
      };
      this.stack.push(so);
      for(const helper of chosen)await this.emit('oracleCrewedByV20',{card:c,crew:helper,player:p,vehicleVersion:c.zoneVersion});
      await this.emit('abilityActivated', { player: p, card: c, isMana: false, ability: { crew: true }, targets: [], stackObject: so });
      this.note('stack', {});
      await this.flushTriggers();
      await this.priorityRound(p);
      return true;
    }
    const a = entry.ability;
    // A queued UI/AI action can outlive the window in which it was offered.
    // Recheck restrictions before selecting targets or paying any costs.
    const publicActivation=!!(a?.oracleAnyPlayer||a?.activationControllerV66)&&entry.anyPlayerAbility===true;
    if(a?.activationControllerV66&&a.activationControllerV66(this,c,p)!==true)return false;
    if (!a || c.cur?.activationDisabled || (publicActivation&&!this.bf().includes(c)) || (!entry.opponentAbility && (c.zone !== 'battlefield' || !publicActivation&&c.ctrl !== p ||
        !(c.cur?.abilitiesDisabled?[]:c.def.abilities || []).concat(c.cur?.extraAbilities || []).includes(a))) ||
        (entry.opponentAbility && (c.zone !== 'battlefield' || c.ctrl === p || !(c.def.opponentAbilities || []).includes(a))) ||
        (a.sorcery && !this.c14LoyaltyInstant?.(p,c,a) && (this.turnPlayer !== p || this.stack.length ||
        !['main1', 'main2'].includes(this.phase))) ||
        (a.cond && !a.cond(this, c, p)) ||
        (a.boast ? !boastUse(this,p,c,a,entry.idx)?.allowed : a.oncePerTurn && c.meta['_ab_' + (a.c1719UseKey||entry.idx)] === this.turnNo) ||
        (a.oncePerObject && c.meta['_abo_' + (a.oracleUseKeyV20||entry.idx)] === c.zoneVersion)) return false;
    if(a.maxEachTurnV10){const use=c.meta['_oracleAbLimitV10_'+(a.oracleUseKeyV20||entry.idx)];if(use?.turn===this.turnNo&&use.version===c.zoneVersion&&use.n>=a.maxEachTurnV10)return false;}
    const cost = currentActivationCost(a,p,c);
    if(!lifeCostAllowed(this,p,cost.life,{isMana:false,isAbility:true,isSpell:false}))return false;
    if(!cost.mana&&!cost.manaFromTarget&&(MTG.CWW?.abilityTax(this,p)||this.abilityManaCost(p,c,'{0}',{ability:a}).generic>0))cost.mana='{0}';
    if(cost.untapSelf&&(!c.tapped||c.is('Creature')&&c.sick&&!c.kw('haste')&&!MTG.C21Rules?.abilityHaste(this,c)))return false;
    if(cost.counter&&!this.canPutCountersV18(c,cost.counter))return false;
    if (cost.mill && p.library.length < cost.mill) return false;
    if(cost.topHandV56&&p.hand.length<cost.topHandV56)return false;
    if(cost.energy&&(p.counters?.energy||0)<cost.energy)return false;
    if (cost.discardRandom && p.hand.length < cost.discardRandom) return false;
    if (cost.sacSelf && !this.canSacrificeCost(c)) return false;
    if (cost.rmCounter && (c.counters[cost.rmCounter.kind || cost.rmCounter] || 0) < (cost.rmCounter.n || 1)) return false;
    const ctx = {
      g: this, src: c, you: p, targets: [], isActivatedAbility: true, ability: a, sourceZone:c.zone, sourceWasArtifact:c.is('Artifact'),
      oracleLoyaltyAdjustmentV74:a.loyalty!==undefined?(this.oracleLoyaltyAdjustmentV74?.(p,c,a)||0):0,
      c1719TextChanges:(c.meta.c1719TextChanges||[]).map(r=>({...r})),
      sourceZoneVersion: c.zoneVersion, sourceUntapEpoch:c.meta.oracleUntapEpoch||0, sourcePhaseEpoch:c.meta.oraclePhaseEpoch||0, sourceDurationControlEpoch:c.meta.oracleDurationControl?.epoch||0, sourceCopyEpoch: c.copyEpoch||0, sourceCopying:!!c.isCopyOf,
    };
    let announcedTargets = typeof a.targets==='function'?a.targets(this,c,{player:p}):a.targets;
    if (a.modes?.list) {
      const options = a.modes.list.map((mode, index) => ({ mode, index })).filter(({ mode,index }) =>
        (!a.pomUniqueModes||!c.meta.pomModes?.includes(index))&&(mode.targets || []).every(spec => spec.upTo || this.legalTargets(spec, c, p).length >= (spec.min ?? spec.count ?? 1)))
        .map(({ mode, index }) => ({ key: String(index), label: mode.label }));
      if (!options.length) return false;
      const chosen = await p.controller.decide(this, { type: 'chooseOption', prompt: `${c.name}: izaberi mod`,
        options, cancelable: true, aiHint: { kind: 'mode', src: c } });
      const selected = options.find(option => option.key === chosen);
      if (!selected) return false;
      ctx.mode = Number(selected.key);
      announcedTargets = a.modes.list[ctx.mode].targets || [];
    }
    if(MTG.OracleV8VariableCounterCosts?.variable(cost.oracleCounterPayment)){
      const paymentCtx={...ctx,manaCost:cost.mana?this.abilityManaCost(p,c,cost.mana,{ability:a,targets:[]}):null,tap:cost.tap};
      if(!await MTG.OracleV8VariableCounterCosts.announce(paymentCtx,cost.oracleCounterPayment,a.targets))return false;
      ctx.x=paymentCtx.x;ctx.oracleVariableCounterSelection=paymentCtx.oracleVariableCounterSelection;
    }
    if(a.cdkTapX){const pool=this.bf().filter(x=>x.ctrl===p&&!x.tapped&&(!cost.tap||x!==c)&&cost.tapPermanents.filter(this,x,c,p));const manaX=cost.mana?this.abilityManaCost(p,c,cost.mana,{ability:a}):null,max=manaX?.x?Math.min(pool.length,this.maxAffordableX(p,manaX,c,{excludeCards:[c],forSpell:{card:c,isAbility:true,ability:a,cdkCostHasX:true}})):pool.length;ctx.x=await p.controller.decide(this,{type:'chooseX',min:0,max,card:c,prompt:c.name+': choose X permanents to tap',aiHint:{kind:'chooseX',card:c}});if(!Number.isInteger(ctx.x)||ctx.x<0||ctx.x>max)return false;}
    if(a.loyalty==='-X'){
      const max=Math.max(0,(c.counters.loyalty||0)+ctx.oracleLoyaltyAdjustmentV74),min=this.canPutCountersV18(c,'loyalty')?0:ctx.oracleLoyaltyAdjustmentV74;
      const chosen=await p.controller.decide(this,{type:'chooseX',min,max,card:c,prompt:`Loyalty X for ${c.name}?`,aiHint:{kind:'chooseX',card:c}});
      if(!Number.isInteger(chosen)||chosen<min||chosen>max)return false;
      ctx.x=chosen;
    }
    if(a.oracleTargetX&&ctx.x===undefined){
      const baseMana=this.abilityManaCost(p,c,cost.mana,{ability:a,targets:[]});
      const maxX=this.maxAffordableX(p,baseMana,c,{forSpell:{card:c,isAbility:true,ability:a,cdkCostHasX:!!baseMana.x,waterbendV10:cost.waterbendV10},artifactAbilityAlreadyUsed:c.zone==='battlefield'&&c.is('Artifact'),excludeCards:cost.tap||cost.sacSelf?[c]:[]});
      const minX=a.minX??0;if(!Number.isSafeInteger(minX)||minX<0||maxX<minX)return false;
      const preferredXValues=this.oraclePreferredTargetXValues(p,c,a.targets,maxX);
      const chosen=await p.controller.decide(this,{type:'chooseX',min:minX,max:maxX,preferredXValues:preferredXValues||undefined,card:c,prompt:`X for ${c.name} — ${a.label||'ability'}?`,aiHint:{kind:'chooseX',card:c,ability:a}});
      if(!Number.isInteger(Number(chosen))||Number(chosen)<minX||Number(chosen)>maxX)return false;
      ctx.x=Number(chosen);
    }
    // Target-dependent payment is an announcement choice, not a target
    // legality restriction on resolution. Keep this filter out of the bound
    // target specification, which is checked again after the mana is spent.
    if (cost.manaFromTarget) ctx.targetChoiceFilter = (target, index) => index !== 0 || this.canPayMana(p,
      this.abilityManaCost(p, c, {generic: target.mv, x: 0, pips: []}, {ability: a, targets: [target]}),
      {card: c, isAbility: true}, {excludeCards: cost.tap ? [c] : [], artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact')});
    // targets first
    if (announcedTargets) {
      if (uiTargets) {
        ctx.targets = uiTargets;
        if(a.modes){
          if(ctx.targets.length!==announcedTargets.length||!this.targetsStillOk(ctx.targets,announcedTargets,c,p))return false;
          ctx.boundTargetSpecs=announcedTargets;
        }
        if(announcedTargets?.some(spec=>typeof spec.bindOracleContext==='function')){
          ctx.boundTargetSpecs=announcedTargets.map(spec=>typeof spec.bindOracleContext==='function'?spec.bindOracleContext(ctx):spec);
          if(!this.targetsStillOk(ctx.targets,ctx.boundTargetSpecs,c,p))return false;
        }
      }
      else {
        const ok = await this.pickTargets(ctx, announcedTargets, c, p);
        if (!ok) return false;
      }
    }
    if(uiTargets){
      const specs=ctx.boundTargetSpecs||announcedTargets||[];
      ctx.targets=ctx.targets.map((slot,index)=>(specs[index]?.max??specs[index]?.count??1)===1&&Array.isArray(slot)&&slot.length<=1?slot[0]:slot);
    }
    ctx.targetIdentities ||= this.captureTargetIdentities(ctx.targets);
    const announcedTargetsValid = () => {
      const specs=ctx.boundTargetSpecs||announcedTargets||[];
      return ctx.targets.length===specs.length&&specs.every((spec,index)=>{
        const slot=ctx.targets[index],chosen=Array.isArray(slot)?slot:slot==null?[]:[slot];
        const identities=Array.isArray(slot)?ctx.targetIdentities[index]||[]:[ctx.targetIdentities[index]];
        if(spec.differentFromPrevious&&index&&chosen.some(target=>[ctx.targets[index-1]].flat(Infinity).includes(target)))return false;
        if(spec.differentFromAllPrevious&&chosen.some(target=>ctx.targets.slice(0,index).flat(Infinity).includes(target)))return false;
        if(spec.distinctCtrl&&new Set(chosen.filter(target=>target?.ctrl).map(target=>target.ctrl)).size!==chosen.filter(target=>target?.ctrl).length)return false;
        if(spec.sameGraveyard&&new Set(chosen.map(target=>target.owner)).size>1)return false;
        if(spec.oracleGroupFilterV22&&!spec.oracleGroupFilterV22(this,chosen,p,c))return false;
        return chosen.length>=(spec.upTo?0:spec.min??spec.count??1)&&chosen.length<=(spec.max??spec.count??1)&&
          new Set(chosen).size===chosen.length&&chosen.every((target,targetIndex)=>this.targetStillOk(target,spec,c,p,
            ctx.targets.slice(0,index),identities[targetIndex],ctx.targetIdentities.slice(0,index)));
      });
    };
    if(!announcedTargetsValid())return false;
    let equipAlternative=null;
    if(a.oracleEquip){
      const choice=await chooseEquipMana(this,p,c,a,cost.mana||'{0}',ctx.targets);
      if(!choice)return false;
      cost.mana=choice.mana;equipAlternative=choice.alternative||null;
    }
    let tapPermanents=[];
    if (a.prepareTargets && await a.prepareTargets(ctx) === false) return false;
    if(a.oracleOperation?.fixedXCostV20&&Number.isSafeInteger(ctx.x)){const fixed=U.parseCost(cost.mana);cost.mana={...fixed,generic:fixed.generic+fixed.x*ctx.x,x:0};}
    if(cost.discardAlternativeV20){const options=[];for(const [key,mana]of [['mana',cost.mana],['discard','{0}']])if((key!=='discard'||p.hand.length>=cost.discardAlternativeV20)&&this.canPayMana(p,this.abilityManaCost(p,c,mana,{ability:a,targets:ctx.targets}),{card:c,isAbility:true,ability:a}))options.push({key,label:key==='mana'?'Pay '+mana:'Discard a card'});if(!options.length)return false;const choice=await p.controller.decide(this,{type:'chooseOption',options,prompt:c.name+': choose equip cost',aiHint:{kind:'oracleEquipChoiceV20',card:c}});if(!options.some(o=>o.key===choice))return false;if(choice==='discard'){cost.mana='{0}';cost.discard=cost.discardAlternativeV20;}}

    if(cost.additionalCostV20&&!await MTG.OracleV20Costs.prepareActivation(ctx,cost))return false;
    if(MTG.POM&&!await MTG.POM.prepareAbility(ctx,cost))return false;
    if(cost.lcReturnLinked&&!await MTG.LC.prepareLinkedCost(ctx))return false;
    if(cost.c1516TargetSacrifice){cost.sacN=ctx.targets.flat(Infinity).filter(Boolean).length;ctx.x=cost.sacN;}
    if(cost.c1516Unattach&&!c.attachedTo)return false;
    let returnPermanents=[];
    const costVersions=new Map();
    const rememberCostPool=pool=>{for(const card of pool)if(!costVersions.has(card))costVersions.set(card,{zone:card.zone,version:card.zoneVersion});};
    const currentCostObject=card=>{const old=costVersions.get(card);return !!old&&card.zone===old.zone&&card.zoneVersion===old.version;};
    if(cost.returnPermanents){
      const info=cost.returnPermanents,pool=this.bf().filter(card=>card.ctrl===p&&(!info.filter||info.filter(this,card,c,p)));
      if(pool.length<info.n)return false;
      rememberCostPool(pool);
      const chosen=await p.controller.decide(this,{type:'chooseCards',from:pool,min:info.n,max:info.n,prompt:`${c.name}: return ${info.n} permanent${info.n===1?'':'s'} to hand`,aiHint:{kind:'bounceCost',card:c}});
      if(!Array.isArray(chosen)||chosen.length!==info.n||new Set(chosen).size!==info.n||chosen.some(card=>!pool.includes(card)))return false;
      returnPermanents=chosen;
    }
    if(cost.tapPermanents){
      const pool=this.bf().filter(x=>x.ctrl===p&&!x.tapped&&(!cost.tap||x!==c)&&(!(cost.tapPermanents.totalPower!==undefined&&!cost.tapPermanents.saddleV10&&!cost.tapPermanents.printedPowerV82)||!x.cur?.cantCrewV14)&&cost.tapPermanents.filter(this,x,c,p)),n=cost.tapPermanents.n==='X'?ctx.x:cost.tapPermanents.n;
      if(pool.length<n)return false;
      rememberCostPool(pool);
      const crewPower=cost.tapPermanents.totalPower,saddle=!!cost.tapPermanents.saddleV10;
      const chosen=await p.controller.decide(this,{type:'chooseCards',from:pool,min:crewPower===undefined?n:crewPower===0?0:Math.min(1,pool.length),max:crewPower===undefined?n:pool.length,prompt:crewPower===undefined?`${c.name}: tap ${n} permanents as a cost`:cost.tapPermanents.printedPowerV82?`${c.name}: tap creatures with total power ${crewPower} or greater`:`${saddle?'Saddle':'Crew'} ${c.name} (${crewPower}): tap creatures`,aiHint:crewPower===undefined?{kind:'tapCost'}:{kind:'crew',card:c,need:crewPower,saddleV10:saddle,teamworkV14:!!cost.tapPermanents.printedPowerV82}});
      if(!Array.isArray(chosen)||new Set(chosen).size!==chosen.length||chosen.some(x=>!pool.includes(x))||(crewPower===undefined?chosen.length!==n:chosen.reduce((n,x)=>n+(cost.tapPermanents.printedPowerV82?(Number(x.power)||0):saddle?MTG.oracleSaddlePowerV10(x):this.vehicleCrewPower(x)),0)<crewPower))return false;
      tapPermanents=chosen;
    }
    // Some activated costs choose X independently of mana (Necropolis Fiend:
    // "Exile X cards from your graveyard"). Choose it before paying any
    // irreversible costs, and retain the value on the stack context.
    if (cost.exileFromGY) {
      const configured = typeof cost.exileFromGY === 'object' ? cost.exileFromGY.n : cost.exileFromGY;
      if (configured === 'X') {
        const exileFilter = typeof cost.exileFromGY === 'object' ? cost.exileFromGY.filter : null;
        const exilePool = p.graveyard.filter(card => !exileFilter || exileFilter(this, card, c, p));
        const minX = typeof cost.exileFromGY === 'object' ? (cost.exileFromGY.min ?? 0) : 0;
        const configuredMax = typeof cost.exileFromGY === 'object' && typeof cost.exileFromGY.max === 'function'
          ? cost.exileFromGY.max(this, c, p)
          : (typeof cost.exileFromGY === 'object' ? cost.exileFromGY.max : null);
        const maxX = Math.min(exilePool.length,
          Number.isFinite(configuredMax) ? Math.max(0, Number(configuredMax)) : exilePool.length);
        if (maxX < minX) return false;
        ctx.x = await p.controller.decide(this, {
          type: 'chooseX', min: minX, max: maxX, card: c,
          prompt: `X for ${c.name} — ${a.label || 'ability'}?`, aiHint: { kind: 'chooseX', card: c },
        });
        ctx.x = Math.max(minX, Math.min(Number(ctx.x) || 0, maxX));
      }
    }
    // Fixed hand/graveyard payments are selected before any cost is spent.
    // An invalid controller selection must not leave a paid mana cost behind.
    let plannedDiscard=null,plannedExile=null,plannedHandExile=null,plannedHandTop=null;
    for(const [key,zone,kind]of [['discard','hand','addlDiscard'],['exileFromGY','graveyard','delve'],['exileHandV20','hand','delve'],['topHandV56','hand','bestCard']])if(cost[key]){
      const info=cost[key],configured=typeof info==='object'?info.n:info;
      if(configured==='X')continue;
      const n=configured==='all'?p[zone].length:configured||1,filter=typeof info==='object'?info.filter:null;
      if(!Number.isInteger(n)||n<0||n===0&&configured!=='all')return false;
      const pool=p[zone].filter(card=>!filter||filter(this,card,c,p));
      if(pool.length<n)return false;
      rememberCostPool(pool);
      const picked=configured==='all'?pool.slice():await p.controller.decide(this,{type:'chooseCards',from:pool,min:n,max:n,
        prompt:key==='discard'?'Odbaci:':key==='topHandV56'?'Put a card from your hand on top of your library:':'Exile from graveyard:',aiHint:{kind,card:c,keepTargets:(ctx.targets||[]).flat(Infinity)}});
      if(!Array.isArray(picked)||picked.length!==n||new Set(picked).size!==n||picked.some(card=>!pool.includes(card)||!currentCostObject(card)))return false;
      if(key==='discard')plannedDiscard=picked;else if(key==='exileFromGY')plannedExile=picked;else if(key==='topHandV56')plannedHandTop=picked;else plannedHandExile=picked;
    }
    const resolvedManaCost = cost.mana ?
      this.abilityManaCost(p, c, typeof cost.mana === 'function' ? cost.mana(this, c) : cost.mana, {
        ability: a, targets: ctx.targets,
      }) :
      cost.manaFromTarget && ctx.targets[0] ? this.abilityManaCost(p, c, { generic: ctx.targets[0].mv, x: 0, pips: [] }, {
        ability: a, targets: ctx.targets,
      }) : null;
    const counterPaymentContext={...ctx,manaCost:resolvedManaCost,tap:cost.tap};
    const plannedCounters=cost.oracleCounterPayment?await MTG.OracleV8CounterCosts.prepare(counterPaymentContext,cost.oracleCounterPayment):null;
    if(cost.oracleCounterPayment&&!plannedCounters)return false;
    // pay costs
    if (cost.tapHost) {
      const host = c.attachedTo ? this.byIid(c.attachedTo) : null;
      if (!host || host.tapped) return false;
      this.tap(host);
    }
    if (cost.tapLand) {
      const pool = this.lands(p).filter(l => !l.tapped);
      if (!pool.length) return false;
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: pool, min: 1, max: 1, prompt: 'Tapuj land (cijena)', aiHint: { kind: 'crew' },
      });
      if (!picked.length) return false;
      this.tap(picked[0]);
    }
    if (cost.tapArtifacts) {
      const pool = this.bf().filter(x => x.ctrl === p && x.is('Artifact') && !x.tapped && x !== c);
      if (pool.length < cost.tapArtifacts) return false;
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: pool, min: cost.tapArtifacts, max: cost.tapArtifacts, prompt: `Tapuj ${cost.tapArtifacts} artefakta`, aiHint: { kind: 'crew' },
      });
      if (picked.length < cost.tapArtifacts) return false;
      for (const x of picked) this.tap(x);
    }
    if (cost.tapCreature) {
      const pool = this.creatures(p).filter(x => x !== c && !x.tapped);
      if (!pool.length) return false;
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: pool, min: 1, max: 1, prompt: `Tapuj stvorenje (cijena — npr. station)`, aiHint: { kind: 'stationTap', src: c },
      });
      if (!picked.length) return false;
      this.tap(picked[0]);
      ctx.tappedCre = picked[0];
      ctx.stationPower = Math.max(0, picked[0].cur.stationByToughnessV89?picked[0].toughness:picked[0].power);
      ctx.stationZoneVersion = picked[0].zoneVersion;
    }
    if (cost.rmCounter) {
      const kind = cost.rmCounter.kind || cost.rmCounter;
      const nn = cost.rmCounter.n || 1;
      if ((c.counters[kind] || 0) < nn) return false;
    }
    if (cost.removeCountersFromOthers) {
      ctx.removedCounterCosts = [];
      for (let left = cost.removeCountersFromOthers; left > 0; left--) {
        const pool = this.bf().filter(x => x.ctrl === p && x !== c &&
          (x.is('Artifact') || x.is('Creature') || x.is('Planeswalker')) &&
          Object.values(x.counters).some(n => n > 0));
        if (!pool.length) return false;
        const picked = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: 1, max: 1,
          prompt: `Ukloni counter (${left} preostalo)`, aiHint: { kind: 'counterCost', src: c },
        });
        const source = picked[0];
        if (!source || !pool.includes(source)) return false;
        const kinds = Object.keys(source.counters).filter(kind => (source.counters[kind] || 0) > 0);
        let kind = kinds[0];
        if (kinds.length > 1) kind = await p.controller.decide(this, {
          type: 'chooseOption', prompt: `${source.name}: koji counter?`,
          options: kinds.map(key => ({ key, label: key })),
          aiHint: { kind: 'counterCostKind', card: source },
        });
        if (!kinds.includes(kind)) return false;
        this.removeCounters(source, kind, 1);
        ctx.removedCounterCosts.push({ card: source, kind });
      }
    }
    if (cost.removeAnyCounters) {
      const filter = cost.removeAnyCounters.filter;
      const pool = this.bf().filter(x => x.ctrl === p && (!filter || filter(this, x, c)) &&
        Object.values(x.counters).some(n => n > 0));
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: pool, min: 1, max: 1,
        prompt: 'Remove counters from:', aiHint: { kind: 'counterCost', src: c },
      });
      const source = picked[0];
      if (!source || !pool.includes(source)) return false;
      ctx.counterSource = source;
      ctx.x = 0;
      const kinds = Object.keys(source.counters).filter(key => (source.counters[key] || 0) > 0);
      for (const [index, kind] of kinds.entries()) {
        const available = source.counters[kind] || 0;
        // This cost requires one or more counters in total. Earlier kinds
        // may contribute zero, but the final kind must complete the payment.
        const min = ctx.x === 0 && index === kinds.length - 1 ? 1 : 0;
        const amount = await p.controller.decide(this, {
          type: 'chooseX', min, max: available, card: source,
          prompt: `How many ${kind} counters do you remove?`,
          aiHint: { kind: 'moveCounters', source, counterKind: kind },
        });
        if (!Number.isFinite(Number(amount)) || Number(amount) < min) return false;
        const n = Math.max(0, Math.min(available, Number(amount) || 0));
        if (n > 0) { this.removeCounters(source, kind, n); ctx.x += n; }
      }
      if (ctx.x <= 0) return false;
    }
    if (cost.removeCounterFromCreature) {
      const pool = this.creatures(p).filter(x => Object.values(x.counters).some(n => n > 0));
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: pool, min: 1, max: 1,
        prompt: 'Ukloni counter sa stvorenja (cijena)', aiHint: { kind: 'fainCounterCost', src: c },
      });
      const source = picked[0];
      if (!source || !pool.includes(source)) return false;
      const kinds = Object.keys(source.counters).filter(kind => (source.counters[kind] || 0) > 0);
      let kind = kinds[0];
      if (kinds.length > 1) kind = await p.controller.decide(this, {
        type: 'chooseOption', prompt: `${source.name}: koji counter uklanjaš?`,
        options: kinds.map(key => ({ key, label: key })),
        aiHint: { kind: 'counterCostKind', card: source },
      });
      if (!kinds.includes(kind)) return false;
      this.removeCounters(source, kind, 1);
      ctx.removedCounterCost = { card: source, kind };
    }
    // Žrtve za sacrifice cijenu se biraju PRIJE plaćanja mane i izuzimaju se
    // iz mana izvora. Inače je payMana znao pojesti baš te permanente
    // (Treasure za Olivijin "{3}, Sacrifice two Treasures"), pa je izbor
    // žrtava ostajao bez dovoljno kandidata i prozor se zaglavio.
    let sacPicked = null;
    if (cost.sacCreature || cost.sac) {
      const pool = this.bf().filter(x => x.ctrl === p &&
        (cost.sacCreature ? x.is('Creature') : cost.sac(this, x, c)) &&
        (!(cost.sacOther||cost.sacSelf) || x !== c) && !returnPermanents.includes(x) && this.canSacrificeCost(x));
      rememberCostPool(pool);
      const nsac = cost.c1516TargetSacrifice ? cost.sacN : cost.sacN === 'X' ? null : (cost.sacN || 1);
      const canPayRemaining = picks => !resolvedManaCost || this.canPayMana(p, resolvedManaCost,
        {card: c, isAbility: true}, {xVal: nsac === null ? picks.length : ctx.x || 0,
          reservedMill: cost.mill || 0, reservedEnergy: cost.energy || 0, reservedLife: cost.life || 0, artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
          excludeCards: (cost.tap || cost.rmCounter ? [c] : []).concat(tapPermanents),
          protectedSacrifices: returnPermanents.concat(picks, cost.sacSelf ? [c] : [], (plannedCounters || []).map(row => row.card)),
          reservedCounters: plannedCounters ? MTG.OracleV8CounterCosts.reservations(plannedCounters) : []});
      if (nsac === null) {
        const sacrificeMaximum=cost.sacMaxV68===undefined?pool.length:Math.min(pool.length,cost.sacMaxV68);
        if(!Number.isSafeInteger(sacrificeMaximum)||sacrificeMaximum<0||cost.sacMaxV68!==undefined&&(!Number.isSafeInteger(cost.sacMaxV68)||cost.sacMaxV68<0))return false;
        sacPicked = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: cost.afcZeroX?0:1, max: sacrificeMaximum, prompt: `Žrtvuj (X):`, aiHint: { kind: 'sacX', src: c, canPayRemaining },
        });
        if (!Array.isArray(sacPicked)||sacPicked.length>sacrificeMaximum||!cost.afcZeroX&&!sacPicked.length||new Set(sacPicked).size!==sacPicked.length||sacPicked.some(card=>!pool.includes(card))) return false;
        ctx.x = sacPicked.length;
      } else {
        if (pool.length < nsac) return false;
        sacPicked = await p.controller.decide(this, {
          type: 'chooseCards', from: pool, min: nsac, max: nsac, prompt: `Žrtvuj:`, aiHint: { kind: 'sacCost', src: c, ability: a, sacrificeKind: a.aiSacrificeKind, canPayRemaining, keepTargets: ctx.targets.flat().concat(a.oracleAttachedHostEffect?[this.byIid(c.attachedTo)]:[]).filter(Boolean) },
        });
        if (!Array.isArray(sacPicked)||sacPicked.length!==nsac||new Set(sacPicked).size!==nsac||sacPicked.some(x => !pool.includes(x))) return false;
      }
    }
    if(c.zone!=='battlefield'||c.zoneVersion!==ctx.sourceZoneVersion||(!entry.opponentAbility&&!publicActivation&&c.ctrl!==p)||!announcedTargetsValid())return false;
    if(a.activationControllerV66&&a.activationControllerV66(this,c,p)!==true)return false;
    if(a.boast&&!boastUse(this,p,c,a,entry.idx)?.allowed)return false;
    if(publicActivation&&(!this.bf().includes(c)||c.cur?.activationDisabled||!(c.cur?.abilitiesDisabled?[]:c.def.abilities||[]).concat(c.cur?.extraAbilities||[]).includes(a)))return false;
    if(cost.tap&&(c.tapped||c.is('Creature')&&c.sick&&!c.kw('haste')&&!MTG.C21Rules?.abilityHaste(this,c)))return false;
    if(cost.c1516Unattach&&!c.attachedTo)return false;
    if(cost.sacSelf&&!this.canSacrificeCost(c))return false;
    if(MTG.POM&&!MTG.POM.validateAbility(ctx))return false;
    const activationDestructive=ctx.oracleActivationPlanV20?.destructiveRowsV87??(ctx.oracleActivationPlanV20?.kind==='blight'||String(ctx.oracleActivationPlanV20?.kind).startsWith('counter-')?[]:ctx.oracleActivationPlanV20?.rows||[]);
    const destructive=[...(ctx.pomCostRows||[]).map(r=>r.card),...activationDestructive.map(r=>r.card),...(cost.sacSelf?[c]:[]),...(sacPicked||[]),...returnPermanents,...(plannedDiscard||[]),...(plannedExile||[]),...(plannedHandExile||[]),...(plannedHandTop||[])];
    if(new Set(destructive).size!==destructive.length)return false;
    if(returnPermanents.some(card=>!currentCostObject(card)||card.ctrl!==p||!this.bf().includes(card)||cost.returnPermanents.filter&&!cost.returnPermanents.filter(this,card,c,p)))return false;
    if(tapPermanents.some(card=>!currentCostObject(card)||card.ctrl!==p||card.tapped||!this.bf().includes(card)||!cost.tapPermanents.filter(this,card,c,p)))return false;
    if(cost.tapPermanents?.saddleV10&&tapPermanents.reduce((sum,card)=>sum+MTG.oracleSaddlePowerV10(card),0)<cost.tapPermanents.totalPower)return false;
    if(cost.tapPermanents?.printedPowerV82&&tapPermanents.reduce((sum,card)=>sum+(Number(card.power)||0),0)<cost.tapPermanents.totalPower)return false;
    if((sacPicked||[]).some(card=>!currentCostObject(card)||card.ctrl!==p||!this.canSacrificeCost(card)||(cost.sacCreature?!card.is('Creature'):!cost.sac(this,card,c))))return false;
    for(const [key,zone,picked]of [['discard','hand',plannedDiscard],['exileFromGY','graveyard',plannedExile],['exileHandV20','hand',plannedHandExile],['topHandV56','hand',plannedHandTop]])if(picked){
      const filter=typeof cost[key]==='object'?cost[key].filter:null;
      if(picked.some(card=>!currentCostObject(card)||!p[zone].includes(card)||filter&&!filter(this,card,c,p)))return false;
    }
    if(ctx.lcLinkedCost&&(!MTG.LC.current(ctx.lcLinkedCost)||!MTG.LC.linked(MTG.LC.linkState(c,cost.lcReturnLinked)).some(r=>r.card===ctx.lcLinkedCost.card)))return false;
    if(a.c1719MistCost&&(!MTG.C1719.current(ctx.c1719MistCost)||ctx.c1719MistCost.card.ctrl!==p||!ctx.c1719MistCost.card.faceDown))return false;
    if(cost.energy&&(p.counters?.energy||0)<cost.energy)return false;
    if(cost.craftV20&&!MTG.OracleV20Costs.validateCraft(ctx,cost.craftV20))return false;
    if(cost.additionalCostV20&&!MTG.OracleV20Costs.validateActivation(ctx,cost))return false;
    if(equipAlternative&&!currentEquipAlternative(this,p,c,a,equipAlternative))return false;
    if (resolvedManaCost) {
      const mc = resolvedManaCost;
      if(plannedCounters&&!MTG.OracleV8CounterCosts.validate(counterPaymentContext,cost.oracleCounterPayment,plannedCounters))return false;
      const manaExclude = (cost.tap || cost.untapSelf || cost.rmCounter ? [c] : []).concat(tapPermanents);
      if ((a.xCost || mc.x > 0) && ctx.x === undefined) {
        const maxX = this.maxAffordableX(p, mc, c, {
          forSpell:{card:c,isAbility:true,ability:a,cdkCostHasX:!!mc.x,waterbendV10:cost.waterbendV10},
          artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'), excludeCards: manaExclude,
        });
        ctx.x = await p.controller.decide(this, {
          type: 'chooseX', min: a.minX||0, max: maxX, card: c,
          prompt: `X for ${c.name} — ${a.label || 'ability'}?`, aiHint: { kind: 'chooseX', card: c, ability: a },
        });
        if(!Number.isSafeInteger(ctx.x)||ctx.x<(a.minX||0)||ctx.x>maxX)return false;
      }
      // izvor sposobnosti se prosljeđuje da restrikcije mane mogu odlučiti
      // (Secluded Courtyard: „ili aktiviraj sposobnost stvorenja tog tipa")
      const abilityPayment={card:c,isAbility:true,ability:a,cdkCostHasX:!!mc.x,waterbendV10:cost.waterbendV10};
      const ok = await this.payMana(p, mc, abilityPayment, {
        xVal: ctx.x || 0,
        reservedMill:cost.mill||0,reservedEnergy:cost.energy||0,reservedLife:cost.life||0,
        artifactAbilityAlreadyUsed: c.zone === 'battlefield' && c.is('Artifact'),
        excludeCards: manaExclude,
        protectedSacrifices: returnPermanents.concat((ctx.pomCostRows||[]).map(r=>r.card),sacPicked||[],cost.sacSelf?[c]:[],(plannedCounters||[]).map(row=>row.card),plannedDiscard||[],plannedExile||[],plannedHandExile||[],plannedHandTop||[],cost.additionalCostV20?ctx.oracleActivationPlanV20.rows.map(r=>r.card):[],cost.craftV20?[c,...ctx.oracleCraftPlanV20.map(r=>r.card)]:[]),
        reservedCounters:plannedCounters?MTG.OracleV8CounterCosts.reservations(plannedCounters):[],
        ...(equipAlternative?{prepareOnlyV20:true,validateExtraV20:()=>currentEquipAlternative(this,p,c,a,equipAlternative)}:{}),
        ...(cost.additionalCostV20?{prepareOnlyV20:true,validateExtraV20:()=>MTG.OracleV20Costs.validateActivation(ctx,cost)}:{}),
        ...(cost.craftV20?{prepareOnlyV20:true,validateExtraV20:()=>MTG.OracleV20Costs.validateCraft(ctx,cost.craftV20)}:{}),
        validateExtraV20:()=>announcedTargetsValid()&&
          (!equipAlternative||currentEquipAlternative(this,p,c,a,equipAlternative))&&
          (!cost.additionalCostV20||MTG.OracleV20Costs.validateActivation(ctx,cost))&&
          (!cost.craftV20||MTG.OracleV20Costs.validateCraft(ctx,cost.craftV20)),
      });
      if (!ok) { if (cost.tap) c.tapped = false; return false; }
      if((equipAlternative||cost.craftV20||cost.additionalCostV20)&&
        (!ok.valid()||equipAlternative&&!currentEquipAlternative(this,p,c,a,equipAlternative)||
          cost.craftV20&&!MTG.OracleV20Costs.validateCraft(ctx,cost.craftV20)||
          cost.additionalCostV20&&!MTG.OracleV20Costs.validateActivation(ctx,cost)||!await ok.commit()))return false;
      ctx.pomTreasureMana=abilityPayment.pomTreasureMana||0;ctx.pomCopyMana=abilityPayment.pomCopyMana||0;
      ctx.paymentColorCounts = {...abilityPayment.paymentColorCounts};
      ctx.c13SnowColors = {...abilityPayment.c13SnowColors};
      ctx.cdkPhyLife=2*(abilityPayment.phyrexianLifePaid||0);
      if(cost.waterbendV10!==undefined){ctx.waterbendV10={amount:cost.waterbendV10,tapped:(abilityPayment.convokedCards||[]).map(card=>({iid:card.iid,zoneVersion:card.zoneVersion}))};await this.emit('waterbend',{player:p,card:c,n:cost.waterbendV10});}
    }
    if(cost.energy&&!MTG.OracleV8Energy.spend(this,p,cost.energy,c))return false;
    if(cost.additionalCostV20&&!await MTG.OracleV20Costs.commitActivation(ctx,cost))return false;
    if(cost.craftV20&&!await MTG.OracleV20Costs.commitCraft(ctx,cost.craftV20))return false;
    if(MTG.POM)await MTG.POM.commitAbility(ctx);
    if(ctx.lcLinkedCost)await this.move(ctx.lcLinkedCost.card,'graveyard');
    if(a.c1719MistCost){await this.move(ctx.c1719MistCost.card,'exile');ctx.c1719MistCost.card.faceDown=false;ctx.c1719MistExile=MTG.C1719.row(ctx.c1719MistCost.card);}
    if(a.c1719RevealOpponent){c.meta.c1719RevealedOpponent=ctx.c1719SecretOpponent;this.lg(c.name+': the secretly chosen player was '+this.players[ctx.c1719SecretOpponent].name+'.');}
    if(cost.tap)this.tap(c);
    if(plannedCounters){
      if(!MTG.OracleV8CounterCosts.commit(counterPaymentContext,cost.oracleCounterPayment,plannedCounters))return false;
      ctx.oracleCounterPayment=counterPaymentContext.oracleCounterPayment;
    }
    if(cost.untapSelf)this.untap(c);
    if(cost.rmCounter)this.removeCounters(c,cost.rmCounter.kind||cost.rmCounter,cost.rmCounter.n||1);
    if(cost.exertSelf){
      if(!cost.tap||c.zone!=='battlefield')return false;
      if(!await MTG.OracleV8Exert.exert(this,p,c))return false;
    }
    for(const permanent of tapPermanents)this.tap(permanent);
    if(cost.tapPermanents?.saddleV10)await this.emit('oracleSaddledByV48',{card:c,cards:tapPermanents.slice(),player:p});
    if(returnPermanents.length){
      if(returnPermanents.some(card=>card.zone!=='battlefield'||card.ctrl!==p))return false;
      ctx.pomReturnedNonbasic=returnPermanents.some(c=>(MTG.POM?.nonbasicLandTypes||[]).some(t=>c.hasSub(t)));
      await this.bounceMany(returnPermanents);
    }
    if(cost.life){const receipt=await this.payLifeV92(p,cost.life,{source:c,isAbility:true,reason:'cost'});if(!receipt)return false;ctx.actualLifePaidV92=receipt.lifePaid;}
    if (cost.mill) {
      ctx.milledCostSnapshots = p.library.slice(-cost.mill).reverse().map(card => this.snapshot(card));
      await this.mill(p, cost.mill);
    }
    if(cost.c1516Unattach)MTG.C1516.detach(this,c);
    if(cost.wlmBottomSelf)await this.move(c,'library',{toBottom:true});
    if (cost.returnSelf) {
      if (c.zone !== 'battlefield' || c.ctrl !== p) return false;
      await this.move(c, 'hand');
    }
    if (cost.exileSelf) {
      if (c.zone !== 'battlefield' || c.ctrl !== p) return false;
      ctx.exiledSelf = this.snapshot(c);
      await this.move(c, 'exile', { noCmdReplace: true });
    }
    if (cost.sacSelf) {
      if (!this.canSacrificeCost(c)) return false;
      ctx.sacdSelf = this.snapshot(c);
      await this.sacrifice(p, c);
    }
    if (sacPicked) {
      ctx.sacd = sacPicked.map(x => this.snapshot(x));
      for (const x of sacPicked) if (this.canSacrificeCost(x)) await this.sacrifice(p, x);
      // An ability that returns what it sacrificed (The Guardian of Forever)
      // tells a sacrificed commander's owner before the command-zone choice,
      // which comes while the ability is still on the Stack.
      if (entry.ability?.returnsSacrificed) for (const x of sacPicked) this.notePendingCommanderReturn(x, c.name, this.nextEndStepPhrase());
    }
    if(plannedHandTop)for(const card of plannedHandTop)await this.move(card,'library');
    if (plannedDiscard) {
      ctx.discardedCards=plannedDiscard.slice();
      ctx.discardedSnapshots=plannedDiscard.map(card=>this.snapshot(card));
      await this.discard(p,plannedDiscard,{noReplacement:true});
    } else if (cost.discard) {
      const discardN = cost.discard === 'all' ? p.hand.length : typeof cost.discard === 'object' ? (cost.discard.n || 1) : cost.discard;
      const discardFilter = typeof cost.discard === 'object' ? cost.discard.filter : null;
      const discardPool = p.hand.filter(card => !discardFilter || discardFilter(this, card, c, p));
      if (discardPool.length < discardN) return false;
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: discardPool, min: discardN, max: discardN, prompt: 'Odbaci:', aiHint: { kind: 'addlDiscard', card:c, keepTargets:(ctx.targets||[]).flat(Infinity) },
      });
      if (!Array.isArray(picked) || picked.length !== discardN || picked.some(card => !discardPool.includes(card))) return false;
      await this.discard(p, picked, { noReplacement: true });
    }
    if (cost.discardRandom) {
      if (p.hand.length < cost.discardRandom) return false;
      const picked = U.shuffle(p.hand.slice(), this.rnd).slice(0, cost.discardRandom);
      await this.discard(p, picked);
    }
    if (cost.discardX) {
      ctx.x = await p.controller.decide(this, {
        type: 'chooseX', min: 0, max: p.hand.length, card: c,
        prompt: `How many cards do you discard for ${c.name}?`, aiHint: { kind: 'chooseX', card: c },
      });
      ctx.x = Math.max(0, Math.min(Number(ctx.x) || 0, p.hand.length));
      if (ctx.x > 0) {
        const picked = await p.controller.decide(this, {
          type: 'chooseCards', from: p.hand, min: ctx.x, max: ctx.x,
          prompt: `Odbaci ${ctx.x}:`, aiHint: { kind: 'addlDiscard' },
        });
        if (picked.length < ctx.x) return false;
        await this.discard(p, picked, { noReplacement: true });
      }
    }
    for(const handCard of plannedHandExile||[])await this.move(handCard,'exile');
    if(plannedHandExile)ctx.exiledHandCostV20=plannedHandExile
      .filter(card=>card.zone==='exile'&&card.zoneVersion===costVersions.get(card)?.version+1)
      .map(card=>({card,zone:'exile',version:card.zoneVersion}));
    if (plannedExile) {
      await this.moveGraveyardBatch(plannedExile,'exile');
      ctx.exiledCost=plannedExile.filter(c=>c.zone==='exile').map(c=>({card:c,zone:c.zone,version:c.zoneVersion}));
    } else if (cost.exileFromGY) {
      const configured = typeof cost.exileFromGY === 'object' ? cost.exileFromGY.n : cost.exileFromGY;
      const exileN = configured === 'X' ? (ctx.x || 0) : (configured || 1);
      const exileFilter = typeof cost.exileFromGY === 'object' ? cost.exileFromGY.filter : null;
      const exilePool = p.graveyard.filter(card => !exileFilter || exileFilter(this, card, c, p));
      const picked = await p.controller.decide(this, {
        type: 'chooseCards', from: exilePool, min: exileN, max: exileN, prompt: 'Exile from graveyard:', aiHint: { kind: 'delve', card:c, keepTargets:(ctx.targets||[]).flat(Infinity) },
      });
      if (!Array.isArray(picked) || picked.length !== exileN || picked.some(card => !exilePool.includes(card))) return false;
      await this.moveGraveyardBatch(picked, 'exile');
      ctx.exiledCost=picked.filter(c=>c.zone==='exile').map(c=>({card:c,zone:c.zone,version:c.zoneVersion}));
    }
    if (cost.counter === '-1/-1') await this.addM1(c, 1, p, true, {effect:false});
    else if (cost.counter) {if(this.putCountersV91)await this.putCountersV91(c,cost.counter,1,{by:p,effect:false,silent:true});else this.addCounters(c,cost.counter,1,true,p);}
    if(a.boast){const use=boastUse(this,p,c,a,entry.idx);c.meta[use.key]={turn:this.turnNo,version:ctx.sourceZoneVersion,n:use.count+1};}
    else if (a.oncePerTurn) c.meta['_ab_' + (a.c1719UseKey||entry.idx)] = this.turnNo;
    if(a.maxEachTurnV10){const key='_oracleAbLimitV10_'+(a.oracleUseKeyV20||entry.idx),use=c.meta[key];c.meta[key]={turn:this.turnNo,version:c.zoneVersion,n:(use?.turn===this.turnNo&&use.version===c.zoneVersion?use.n:0)+1};}
    if (a.oncePerObject) c.meta['_abo_' + (a.oracleUseKeyV20||entry.idx)] = c.zoneVersion;
    if(a.c21Reveal||a.revealChosenPlayer){ctx.c21Revealed=c.meta[a.revealChosenPlayer||'c21Secret'];this.lg(c.name+' reveals '+this.players.find(p=>p.idx===ctx.c21Revealed)?.name+'.');}
    // loyalty
    if (a.loyalty !== undefined) {
      if (!this.canActivateLoyalty(c)) return false;
      const loyaltyPaymentV74=typeof a.loyalty==='number'?a.loyalty+ctx.oracleLoyaltyAdjustmentV74:a.loyalty;
      if (loyaltyPaymentV74 > 0) {if(!this.canPutCountersV18(c,'loyalty'))return false;if(this.putCountersV91)await this.putCountersV91(c,'loyalty',loyaltyPaymentV74,{by:p,effect:false,silent:true});else this.addCounters(c, 'loyalty', loyaltyPaymentV74, true);}
      else if (a.loyalty === '-X') {
        const delta=ctx.oracleLoyaltyAdjustmentV74-ctx.x;
        if(!Number.isInteger(ctx.x)||ctx.x<0||(c.counters.loyalty||0)<-delta||delta>0&&!this.canPutCountersV18(c,'loyalty'))return false;
        if(delta>0){if(this.putCountersV91)await this.putCountersV91(c,'loyalty',delta,{by:p,effect:false,silent:true});else this.addCounters(c,'loyalty',delta,true);}else if(delta<0)this.removeCounters(c,'loyalty',-delta);
      }
      else if (loyaltyPaymentV74 < 0) {
        if ((c.counters['loyalty'] || 0) < -loyaltyPaymentV74) return false;
        this.removeCounters(c, 'loyalty', -loyaltyPaymentV74);
      }
      this.recordLoyaltyActivation(c);
      c.meta._loyUsed = this.turnNo;
    }
    if(a.afcDiceCost)ctx.afcDiceCost=(await this.rollDice(p,a.afcDiceCost,1,{source:c}))[0];
    // Costs may sacrifice the source or remove an effect making it an
    // artifact. Count the announced battlefield ability using that identity.
    this.markAbilityActivated(p, c, false, { targets: ctx.targets, sourceZone: ctx.sourceZone, sourceWasArtifact: ctx.sourceWasArtifact });
    const so = {
      kind: 'ability', name: `${c.name}${a.label ? ' — ' + a.label : ''}`, ctrl: p,
      ctx, run: a.run || a.modes?.list[ctx.mode]?.run, targets: ctx.targets, srcCard: c, targetSpecs: ctx.boundTargetSpecs || announcedTargets || null,
      ...(a.modes?{mode:ctx.mode}:{}),
      targetIdentities: ctx.targetIdentities,
    };
    MTG.C14?.targetStackObjects.set(ctx,so);
    this.lg(`${U.playerVerb(p, 'activate', 'activates')}: ${c.name}${a.label ? ' — ' + a.label : ''}.`, 'activate');
    await this.pace(p.isAI ? 800 : 0);
    await this.emit('abilityActivated', {
      player: p, card: c, isMana: false, ability: a, targets: ctx.targets, stackObject: so, cdkLifePaid:(ctx.actualLifePaidV92||0)+(ctx.cdkPhyLife||0),
    });
    // crime: ciljanje protivnika/njihovih stvari kroz ability
    {
      const vics = new Set();
      for (const t of (ctx.targets || []).flat()) {
        if (!t) continue;
        if (t instanceof MTG.Player) { if (t !== p) vics.add(t); }
        else if (t.ctrl && t.ctrl !== p && t.zone) vics.add(t.ctrl);
      }
      if (vics.size) await this.emit('crime', { player: p, victims: [...vics] });
    }
    if (p.isAI) {
      const mine = this.humanTargets(ctx.targets);
      if (mine.length) {
        const kind = MTG.threatKind({ oracle: (a.label || '') + '\n' + (c.def.oracle || '') }, ctx.targets);
        const names = MTG.threatTargetNames(mine, this.human());
        this.lg(`${kind.icon} ${U.playerVerb(p, 'target', 'targets')} ${names.join(', ')} with ${c.name}${a.label ? ' (' + a.label + ')' : ''} (${kind.label})`, 'spot');
        await this.alertHuman({
          card: c, by: p, targets: mine, allTargets: (ctx.targets || []).flat().filter(Boolean), kind, names, source: 'ability',
          abilityLabel: a.label || '', ms: 1400,
        });
      }
    }
    ctx.sourceTransformIid=c.iid;ctx.sourceTransformCount=c.oracleTransformCount||0;
    this.stack.push(so);
    this.queueWardTriggers(so, ctx);
    this.note('stack', {});
    await this.flushTriggers();
    await this.priorityRound(p);
    return true;
  };

  G.putPermanentOntoBattlefield = async function(card,ctrl,opts={}) {
    let explicitAuraHostV64=null,explicitAuraVersionV64=null;
    if((card.def.subtypes||[]).includes('Aura')){
      const spec=card.def.auraTarget?.[0];
      if(!spec)return false;
      const playerAura=['player','opponent'].includes(spec.what);
      const candidates=(playerAura?this.alivePlayers():(this._battlefieldEntryReplacementSnapshot||this.bf())).filter(candidate=>
        candidate!==card&&(playerAura||candidate.zone==='battlefield')&&(!playerAura||spec.what!=='opponent'||candidate!==ctrl)&&
        (!spec.filter||spec.filter(this,candidate,ctrl,card))&&
        this.canAttachOracle(card,candidate,ctrl)&&
        (playerAura||!this.isProtectedFrom(candidate,card)));
      if(!candidates.length)return false;
      const explicit=Object.hasOwn(opts,'attachTo');
      if(explicit&&(!candidates.includes(opts.attachTo)||!playerAura&&!this.legalEntryAttachment(card,opts.attachTo,ctrl)))return false;
      const choice=explicit?[opts.attachTo]:await ctrl.controller.decide(this,{type:'chooseCards',from:candidates,min:1,max:1,prompt:card.name+': choose what the Aura enchants',aiHint:{kind:'auraHost',card}});
      if(!Array.isArray(choice)||choice.length!==1||!candidates.includes(choice[0]))return false;
      if(playerAura&&explicit){opts={...opts};delete opts.attachTo;}
      if(!playerAura&&explicit){explicitAuraHostV64=choice[0];explicitAuraVersionV64=choice[0].zoneVersion;}
      opts={...opts,...(playerAura?{cursedPlayer:choice[0]}:{attachTo:choice[0]})};
    }
    if(typeof opts.chooseAttacking==='function')opts={...opts,attacking:await opts.chooseAttacking(this,card)};
    if(explicitAuraHostV64&&(explicitAuraHostV64.zoneVersion!==explicitAuraVersionV64||!this.legalEntryAttachment(card,explicitAuraHostV64,ctrl)))return false;
    await this.move(card,'battlefield',{...opts,ctrl});
    return card.zone==='battlefield';
  };

  G.attach = async function (att, host) {
    if (host instanceof MTG.Player) {
      const spec = att?.def.auraTarget?.[0];
      if (!this.alivePlayers().includes(host) || att?.zone !== 'battlefield' || att.phasedOut ||
          !att.hasSub('Aura') || !['player', 'opponent'].includes(spec?.what) ||
          (spec.what === 'opponent' && host === att.ctrl) ||
          (spec.filter && !spec.filter(this, host, att.ctrl, att)) || !this.canAttachOracle(att, host, att.ctrl)) return false;
      if (att.meta.cursedPlayer === host) return true;
      this.refreshOracleTimestamp(att);
      att.meta.cursedPlayer = host;
      this.recalc();
      await this.emit('attached', { att, host });
      return true;
    }
    if (!att || !host || att.zone !== 'battlefield' || host.zone !== 'battlefield' || att.phasedOut || host.phasedOut) return false;
    if (!this.canAttachOracle(att, host, att.ctrl)) return false;
    if(att.hasSub('Equipment')&&att.def.oracleAttachmentLegendaryOnlyV60&&!att.cur?.abilitiesDisabled&&(!host.is('Creature')||!host.cur.super.includes('Legendary')))return false;
    if(att.attachedTo!==host.iid&&att.def.asAttach&&!att.cur?.abilitiesDisabled)await att.def.asAttach(this,att,host);
    if(att.attachedTo!==host.iid)this.refreshOracleTimestamp(att);
    if (att.attachedTo) {
      const old = this.byIid(att.attachedTo);
      if(old!==host)MTG.BOM?.unattached(this,att,old);
      if (old) old.attachments = old.attachments.filter(i => i !== att.iid);
    }
    att.attachedTo = host.iid;
    if (!host.attachments.includes(att.iid)) host.attachments.push(att.iid);
    if (att.def.onAttach) att.def.onAttach(this, att, host);
    this.recalc();
    await this.emit('attached', { att, host });
    return true;
  };

  // ============================================================
  // Priority
  // ============================================================
  // A bot action the engine rejected (a cost that could not be paid after
  // all) is not offered to that bot again while nothing it could depend on
  // has changed. Without this, every later priority window of the turn asks
  // again and the bot repeats the same failed attempt.
  const rejectedActionKey = (kind, entry) => kind === 'activate'
    ? `activate|${entry.card?.iid}|${entry.card?.zoneVersion}|${entry.idx ?? ''}|${entry.ability?.label || entry.label || ''}`
    : `cast|${entry.card?.iid}|${entry.card?.zoneVersion}|${entry.from || ''}|${(entry.alt && (entry.alt.name || entry.alt.label)) || ''}`;
  const rejectionStamp = (game, p) => [game.turnNo, game.battlefield.length, p.hand.length, p.life,
    Number(p.counters?.energy) || 0, Object.values(p.pool || {}).join(','),
    game.battlefield.filter(card => card.ctrl === p && !card.tapped).map(card => card.iid).join(',')].join('|');
  G.rememberRejectedAIAction = function (p, act) {
    const entry = act?.kind === 'activate' ? act.entry : act?.kind === 'cast' ? act : null;
    if (!p?.isAI || !entry?.card) return;
    const rejected = this._rejectedAIActions || (this._rejectedAIActions = new Map());
    if (!rejected.has(p)) rejected.set(p, new Map());
    const own = rejected.get(p), stamp = rejectionStamp(this, p), turn = `${this.turnNo}|`;
    for (const [key, old] of own) if (!old.startsWith(turn)) own.delete(key);
    own.set(rejectedActionKey(act.kind, entry), stamp);
  };
  G.withoutRejectedAIActions = function (p, kind, entries) {
    const rejected = p?.isAI && this._rejectedAIActions?.get(p);
    if (!rejected?.size) return entries;
    const stamp = rejectionStamp(this, p);
    return entries.filter(entry => rejected.get(rejectedActionKey(kind, entry)) !== stamp);
  };

  // Koliko uzastopnih priority pitanja smije proći BEZ ijedne rezolucije ili
  // odigrane akcije prije nego zaključimo da je petlja zaglavljena.
  const PRIORITY_STALL_LIMIT = 400;
  // Posljednja brana: i uz stalni napredak jedna partija ne može opravdano
  // imati ovoliko priority pitanja u jednom krugu.
  const PRIORITY_ABSOLUTE_LIMIT = 200000;

  G.priorityRound = async function (afterPlayer) {
    if (this.gameOver || this._stackResolutionDepth) return;
    const combatAtStart=this.combat;
    // Cast/activation helperi istorijski sami pozivaju priorityRound. Ako se to
    // desi dok je krug već aktivan, ne otvaraj rekurzivni krug: vanjski state
    // machine nastavlja od igrača koji je upravo djelovao.
    if (this._prioritySessionActive) {
      if (afterPlayer && !afterPlayer.lost) this._priorityRestart = afterPlayer;
      return;
    }
    this._prioritySessionActive = true;
    this._prioritySessionId = (this._prioritySessionId || 0) + 1;
    let holder = afterPlayer && !afterPlayer.lost
      ? afterPlayer
      : (this.turnPlayer && !this.turnPlayer.lost ? this.turnPlayer : this.alivePlayers()[0]);
    let consecutivePasses = 0;
    // Ovaj ventil postoji zbog BESKONAČNE petlje, a ne zbog velikog posla.
    // Brojanje samih priority pitanja je rušilo kasnu partiju: 300 rezolucija
    // na četveroigračkom stolu je 1.200 pitanja, a roj okidača ih zna imati i
    // više. Zato se broji NAPREDAK: svaka rezolucija sa stacka i svaka odigrana
    // akcija resetuju brojač, pa prekid nastupa samo kad se zaista ništa ne
    // dešava. Apsolutna gornja granica ostaje kao posljednja brana.
    let sinceProgress = 0;
    let guard = 0;
    try {
      while (!this.gameOver && holder && guard++ < PRIORITY_ABSOLUTE_LIMIT && sinceProgress < PRIORITY_STALL_LIMIT) {
        if (MTG.OracleTurnEndV80?.pending(this)) return;
        if(combatAtStart&&this.combat!==combatAtStart)return;
        // Long runs of automatic passes can otherwise fill the browser's
        // microtask queue for seconds, even when animation waits are off.
        // Yield only at a priority boundary, before asking who responds.
        if (this.uiHooks?.priorityFrame && !this._simulation) {
          try {
            const frame = this.uiHooks.priorityFrame(this);
            if (frame) await frame;
          } catch { /* Rendering cannot decide or abort a rules window. */ }
          if (this.gameOver || MTG.OracleTurnEndV80?.pending(this) || (combatAtStart && this.combat !== combatAtStart)) return;
        }
        await this.flushTriggers();
        if (this.gameOver) return;
        if (holder.lost) holder = this.nextPlayer(holder);
        this.priorityState = {
          holder, consecutivePasses,
          neededPasses: this.alivePlayers().length,
        };
        this.note('priority', this.priorityState);
        const act = await this.askPriorityAction(holder);
        if (act && act.kind !== 'pass') {
          consecutivePasses = 0;
          sinceProgress = 0;
          this._priorityRestart = null;
          if (await this.performAction(holder, act) === false) this.rememberRejectedAIAction(holder, act);
          holder = this._priorityRestart && !this._priorityRestart.lost ? this._priorityRestart : holder;
          this._priorityRestart = null;
          continue; // igrač koji je djelovao zadržava priority (CR 117.3c)
        }

        consecutivePasses++;
        if (consecutivePasses >= this.alivePlayers().length) {
          if (!this.stack.length) break;
          await this.resolveTop();
          sinceProgress = 0;
          if (this.gameOver) return;
          // Nakon rezolucije aktivni igrač dobija priority (CR 117.3b).
          holder = this.turnPlayer && !this.turnPlayer.lost ? this.turnPlayer : this.alivePlayers()[0];
          consecutivePasses = 0;
          this._priorityRestart = null;
          continue;
        }
        holder = this.nextPlayer(holder);
        sinceProgress++;
      }
      // Zaglavljena petlja se prekida i objašnjava igraču umjesto da mu sruši
      // partiju fatalnim overlayem usred poteza.
      if (sinceProgress >= PRIORITY_STALL_LIMIT || guard >= PRIORITY_ABSOLUTE_LIMIT) {
        this.lg('⚠️ The priority loop could not make progress and was released; the stack was left as it is.', 'warn');
      }
    } finally {
      this.priorityState = null;
      this._priorityRestart = null;
      this._prioritySessionActive = false;
      this.note('priority', { holder: null, consecutivePasses: 0, neededPasses: 0 });
    }
  };

  // ============================================================
  // Auto-pass politika (koristi je UI; ovdje je da bude testabilna headless)
  // mode: 'fast' | 'smart' | 'full'
  //  fast  — pita samo kad nešto stoji na stacku
  //  smart — + ključni prozori (napadači, blokeri, first-strike, kraj tuđeg poteza)
  //  full  — pita na svakom prioritetu
  // vraća true = auto-pass (ne pitaj igrača)
  // ============================================================
  // Je li ovo end step igrača koji je NEPOSREDNO prije mene u redu poteza?
  // (tj. čim ovaj potez završi, na redu sam ja)
  MTG.isLastEndStepBeforeMyTurn = function (g, me) {
    if (!me || g.phase !== 'end' || g.turnPlayer === me || me.lost) return false;
    if (g.extraTurns && g.extraTurns.length) return false;   // neko ubacuje ekstra potez
    return g.nextPlayer(g.turnPlayer) === me;
  };

  // Da li ovaj priority prozor nudi nešto što cilja objekat na stacku?
  // activatableList/castableList već provjeravaju da meta postoji, pa je ovo
  // istinito samo kad zaista ima šta da se odigra.
  // Meta na stacku ne živi ni jedan prozor duže. Zato svaka karta ili
  // sposobnost koja je cilja mora dobiti pravi priority prozor, inače je taj
  // potez u praksi nepostojeći (Stella Lee, Cryptic Command, Sublime Epiphany,
  // Mister Fantastic…). Specifikacije mete žive na više mjesta i sve se moraju
  // pregledati — ne samo `def.targets`.
  const STACK_SPEC = spec => !!spec && (spec.zone === 'stack' || spec.what === 'spell' || spec.what === 'ability' || spec.oracleAlternativesV18?.some(STACK_SPEC));
  // Counter mod nad VLASTITIM spellom nije stvarna odluka: counterspell u ruci
  // ne smije zaustavljati svaki tvoj cast. Kopiranje i preusmjeravanje jesu.
  const COUNTER_GOALS = new Set(['counter', 'counterspell']);

  MTG.stackTargetSpecsOf = function (entry) {
    const out = [];
    const push = list => { if (Array.isArray(list)) for (const spec of list) if (STACK_SPEC(spec)) out.push(spec); };
    if (!entry) return out;
    // Aktivirana sposobnost (tabla, ruka, groblje) nosi svoje mete direktno.
    if (entry.ability) push(entry.ability.targets);
    const def = entry.card && entry.card.def;
    if (!def) return out;
    // Zone abilities carry a boolean action marker, with their actual
    // definition in the override/printed field. Their spell face is not the
    // action offered in this window (Geistblast can copy our own spell).
    if (entry.gyAbility) { push((entry.gyAbilityOverride || def.gyAbility)?.targets); return out; }
    if (entry.handAbility) { push((entry.handAbilityOverride || def.handAbility)?.targets); return out; }
    push(def.targets);
    // Modalne karte drže mete po modu: 23 karte u katalogu (Cryptic Command,
    // Mystic Confluence, svi Charmovi, Pyroblast…) uopšte ne bi bile vidljive
    // ovoj provjeri bez ovoga.
    if (def.modes && Array.isArray(def.modes.list)) for (const mode of def.modes.list) push(mode.targets);
    // Adventure/alternativna lica nose svoje mete zasebno.
    for (const key of ['adventure', 'plotFace', 'backFace']) {
      const face = def[key];
      if (face) push(face.targets);
    }
    if (Array.isArray(def.faces)) for (const face of def.faces) push(face.targets);
    return out;
  };

  MTG.priorityRespondsToStack = function (q, game, me) {
    const stack = (game && game.stack) || [];
    if (!stack.length || !me) return false;
    for (const entry of [...(q.acts || []), ...(q.casts || [])]) {
      const specs = MTG.stackTargetSpecsOf(entry);
      if (!specs.length) continue;
      for (const spec of specs) {
        const counterGoal = COUNTER_GOALS.has(spec.aiHint && spec.aiHint.goal);
        for (const object of stack) {
          // Tuđi objekat na stacku je uvijek stvarna odluka; vlastiti samo za
          // efekte koji ga ne counteruju.
          if (object.ctrl === me && counterGoal) continue;
          let ok;
          try { ok = typeof spec.filter !== 'function' || !!spec.filter(game, object, me, entry.card); }
          catch (error) { ok = object.ctrl !== me; }
          if (ok) return true;
        }
      }
    }
    return false;
  };

  // Neke sposobnosti su legalne SAMO u prozoru u kojem se trenutno nalazimo
  // ("Activate only during your upkeep" i sl.). Automatski pass ih čini
  // nepostojećima u igri: 13 karata u katalogu (Eternal Dragon, Necrosavant,
  // Undead Gladiator, Dwarven Weaponsmith…) nije imalo nijedan trenutak u
  // kojem ih igrač može aktivirati. Provjera pita rules engine šta bi bilo
  // dostupno u običnoj main fazi i staje samo ako ovaj prozor nudi više.
  const activationKey = entry => [entry.card && entry.card.iid,
    (entry.ability && entry.ability.label) || entry.label || '', entry.idx ?? '',
    entry.equip !== undefined ? 'equip' : '', entry.crew ? 'crew' : '', entry.cycling ? 'cycling' : '',
    entry.plot ? 'plot' : '', entry.foretell ? 'foretell' : '', entry.ninjutsu ? 'ninjutsu' : '',
    entry.suspend ? 'suspend' : '', entry.handAbility ? 'hand' : '', entry.gyAbility ? 'gy' : '',
    entry.turnFaceUp ? 'faceup' : '', entry.manaAbility ? 'mana' : ''].join('|');
  const castEntryKey = entry => [entry.card && entry.card.iid, entry.from || '',
    (entry.alt && (entry.alt.name || entry.alt.label || entry.alt.altCostStr)) || ''].join('|');

  MTG.priorityHasWindowOnlyPlay = function (q, g, me) {
    const acts = q.acts || [], casts = q.casts || [];
    if (!acts.length && !casts.length) return false;
    const phase = g.phase, step = g.step, turnPlayer = g.turnPlayer;
    let mainActs, mainCasts;
    try {
      g.phase = 'main1'; g.step = ''; g.turnPlayer = me;
      mainActs = new Set(g.activatableList(me).map(activationKey));
      mainCasts = new Set(g.castableList(me).map(castEntryKey));
    } catch (error) {
      return false;
    } finally {
      g.phase = phase; g.step = step; g.turnPlayer = turnPlayer;
    }
    if (acts.some(entry => !mainActs.has(activationKey(entry)))) return true;
    return casts.some(entry => !mainCasts.has(castEntryKey(entry)));
  };

  // Da li nešto na stacku, što nije moje, cilja mene ili moj permanent?
  // Threat alert takav potez POKAŽE, ali bez priority prozora igrač na njega
  // ne može odgovoriti — a protivnikova aktivirana/okinuta sposobnost je do
  // sada uvijek prolazila bez prilike za odgovor.
  MTG.stackThreatensPlayer = function (game, me) {
    for (const object of (game && game.stack) || []) {
      if (!object || object.ctrl === me) continue;
      for (const target of (object.targets || []).flat()) {
        if (!target) continue;
        if (target === me) return true;
        if (target.ctrl === me) return true;
        if (target.owner === me && target.zone && target.zone !== 'battlefield') return true;
      }
    }
    return false;
  };

  function sacrificeHasPriorityPayoff(g, entry, me) {
    const cost = entry.ability?.cost || {};
    if (!(cost.sacSelf || cost.sacCreature || cost.sac)) return false;
    const sacrifices = g.bf().filter(card => card.ctrl === me && g.canSacrificeCost(card) &&
      (cost.sacSelf && card === entry.card || (!(cost.sacOther || cost.sacSelf) || card !== entry.card) &&
        (cost.sacCreature && card.is('Creature') || cost.sac && cost.sac(g, card, entry.card))));
    return sacrifices.some(card => {
      const data = {player: me, card, snap: g.snapshot(card)};
      // The engine's dies event also carries noncreatures entering a graveyard
      // (for example Spellbombs); each trigger applies its own type filter.
      const events = ['sacrificed', 'lto', 'dies'];
      // A death/sacrifice payoff can make an otherwise empty buff useful.
      // Inspect public triggers without paying costs or emitting any event.
      return events.some(event => g.collectTriggers(event, data).some(trigger =>
        (trigger.ctrlOverride || trigger.card.ctrl) === me));
    });
  }

  MTG.autoPassPolicy = function (mode, g, q, me) {
    if (!q || q.type !== 'priority') return false;
    // Relevance controls automatic pauses only. Keep every legal activation
    // in the original question for HOLD, Full control and manual responses.
    const casts = q.casts || [], acts = (q.acts || []).filter(entry =>
      !entry.ability?.priorityRelevant || entry.ability.priorityRelevant(g, entry.card, me) ||
      sacrificeHasPriorityPayoff(g, entry, me));
    const relevantQuestion = { ...q, acts };
    const canAct = casts.length > 0 || acts.length > 0;
    // Timing-limited plays must remain reachable even in ACTIONS and while
    // our own triggers are waiting to resolve (for example upkeep Forecast).
    if (acts.some(entry => entry.ninjutsu) || MTG.priorityHasWindowOnlyPlay(relevantQuestion, g, me)) return false;
    const top = g.stack[g.stack.length - 1];
    if (top) {
      // SVAKA protivnikova odigrana karta staje — i kad nemam čime da odgovorim.
      // Stack se vidi na sredini, a igra ide dalje tek na tvoj klik.
      // (Landovi ne koriste stack, pa oni nikad ne zaustavljaju igru.)
      if (top.ctrl !== me && top.kind === 'spell') return false;
      // Sposobnost koja cilja objekat NA STACKU (Stella Lee kopira vlastiti
      // instant, Fork efekti, counter sa table) postoji samo dok taj objekat
      // stoji. Automatski pass ju je činio nedostupnom: igrač je bacio spell,
      // a on bi se razriješio prije nego dobije priliku da reaguje.
      if (MTG.priorityRespondsToStack(relevantQuestion, g, me)) return false;
      if (mode === 'full') return false;
      if (mode === 'off') return true;
      // Protivnikova sposobnost uperena u mene ili moj permanent: ako uopšte
      // imam čime da odgovorim, dobijam pravi prozor. Bez ovoga se na
      // aktivirane i okinute sposobnosti nikad nije moglo odgovoriti.
      if (canAct && MTG.stackThreatensPlayer(g, me)) return false;
      if (mode === 'end') return true;
      if (!canAct) return true;                              // trigeri/sposobnosti bez odgovora → pusti
      // moj vlastiti spell/trigger na vrhu, a nemam nikakav odgovor iz ruke → pusti
      if (top.ctrl === me && !casts.length) return true;
      return false;                                          // nešto je na stacku → PITAJ
    }
    if (mode === 'full') return false;
    if (mode === 'off') return true;
    if (!canAct) return true;                                // nema šta da se odigra
    // POSLJEDNJI end step prije mog poteza: zadnja prilika da nešto odigram u
    // tuđem potezu (instanti, flash, aktivacije). Uvijek stani — igrač sam
    // odlučuje kad nastavlja, dugmetom "Nastavi na moj potez".
    if (MTG.isLastEndStepBeforeMyTurn(g, me)) return false;
    // U combatu legalan instant-speed potez nikad ne smije tiho proci u
    // podrazumijevanom profilu: buff, removal ili aktivacija dobijaju pravi
    // reaction prozor. Profil "off" je vec eksplicitno obradjen iznad.
    if (g.phase === 'combat' && canAct) return false;
    if (mode === 'fast' || mode === 'auto' || mode === 'end') return true;
    // smart: ključni prozori sa praznim stackom
    const myTurn = g.turnPlayer === me;
    const inCombat = g.phase === 'combat';
    const juicy =
      (inCombat && (g.step === 'attackers' || g.step === 'blockers' || g.step === 'firstStrike')) ||
      (g.phase === 'end' && !myTurn);
    if (!juicy) return true;
    // u svom potezu prije proglašenja blokera nema šta da se čeka
    if (myTurn && g.step === 'attackers') return true;
    return false;                                            // PITAJ
  };
  // Cosmetic pacing only. Each 20% lower playback rate means 1 / 0.8 times
  // the previous delays (twice so far: Normal 1 → 1.25 → 1.5625). Required
  // reviews and priority decisions stay untimed.
  MTG.SPEEDS = {
    normal: ['▶️', 1.5625, 'Normal — steady pace, every action visible'],
    slow: ['🐢', 4.0625, 'Slow — for careful tracking'],
    fast: ['⏩', 0.9375, 'Fast — for skipping ahead'],
    turbo: ['»', 0.390625, 'Turbo — quarter-length waits between actions'],
  };
  MTG.DEFAULT_PRIO_MODE = 'end';
  MTG.PRIO_MODES = [
    { key: 'end', icon: '🌙', short: 'END', label: 'Combat responses + before my turn', desc: 'Default: stops when you have a legal response during combat or the end step immediately before your turn. Opposing nonland cards are always shown.' },
    { key: 'full', icon: '🎛️', short: 'FULL', label: 'Full control', desc: 'Stops at every priority window, even when you have no legal response.' },
    { key: 'combat', icon: '⚔️', short: 'COMBAT', label: 'Combat + end step', desc: 'Stops after attackers, blockers, first-strike damage, and during the end step before your turn.' },
    { key: 'off', icon: '▶', short: 'ACTIONS', label: 'Required actions only', desc: 'No empty priority stops. Every opposing nonland card is still shown and waits for Proceed.' },
  ];

  G.askPriorityAction = async function (p) {
    // castableList already applies canCastTiming to each prospective face and
    // alternative. Repeating a printed-keyword gate here hides spells made
    // legal by continuous or temporary timing permissions from both players.
    const casts = this.withoutRejectedAIActions(p, 'cast', this.castableList(p));
    const acts = this.withoutRejectedAIActions(p, 'activate', this.activatableList(p, true).filter(e => {
      if (this.stack.length || this.turnPlayer !== p || (this.phase !== 'main1' && this.phase !== 'main2')) {
        // Foretell/Suspend already perform their exact timing checks inside
        // activatableList. Do not discard otherwise-legal special actions
        // merely because this is not an empty-stack main phase.
        return !(e.ability?.sorcery && !this.c14LoyaltyInstant?.(p,e.card,e.ability)) &&
          (!e.equip || this.c1719EquipTiming?.(p)) && !e.plot;
      }
      return true;
    }));
    // Human controllers apply HOLD and Full control before their automatic
    // pass policy. Even an empty-action window must reach that policy.
    if (p.isAI && !casts.length && !acts.length) return { kind: 'pass' };
    return p.controller.decide(this, {
      type: 'priority', player: p, casts, acts,
      stack: this.stack, phase: this.phase,
    });
  };

  G.performAction = async function (p, act) {
    if (act.kind === 'cast') {
      return await this.castSpell(p, act.card, {
        alt: act.alt, from: act.from, xVal: act.xVal,
        quickTargets: act.quickTarget ? [act.quickTarget] : act.quickTargets,
      });
    } else if (act.kind === 'activate') {
      return await this.activateAbility(p, act.entry, act.targets);
    } else if (act.kind === 'land') {
      return await this.playLand(p, act.card, {oracleFace: act.oracleFace});
    }
  };

  // ============================================================
  // Turn structure
  // ============================================================
  G.emitMainPhase=async function(player,{precombat=false,additional=false}={}){
    player.turnState.mainPhaseCount=(player.turnState.mainPhaseCount||0)+1;
    await this.emit(precombat?'precombatMain':'postcombatMain',{player,ordinal:player.turnState.mainPhaseCount,...(additional?{additional:true}:{})});
  };

  G.scheduleExtraTurn = function(player,options){
    if(!this.players.includes(player)||player.lost)return;
    (this.extraTurns||(this.extraTurns=[])).unshift(options?{player,options}:player);
  };

  G.advanceTurnPlayer = function(finished){
    while(this.extraTurns?.length){
      const queued=this.extraTurns.shift(),player=queued?.player||queued;
      if(!player||!this.players.includes(player))continue;
      if(player.lost){this.departedPlayerTurnWouldBegin(player);continue;}
      if (this.bf().some(card => card.ctrl !== player && card.def.preventsOpponentExtraTurns && !card.cur.abilitiesDisabled)) {
        this.lg(`${player.name} skips the extra turn (Trouble in Pairs).`);
        continue;
      }
      this._pendingExtraTurnV48=queued?.options?{player,options:queued.options}:null;
      this._extraTurnAnchor=this._extraTurnAnchor||finished;
      this.extraTurnDepth=(this.extraTurnDepth||0)+1;
      this.turnPlayer=player;this.lg(`⏰ ${player.name} takes an EXTRA turn!`);return;
    }
    const anchor=this._extraTurnAnchor||finished;
    // Advance the actual turn queue, including nominal departed seats. The
    // general nextPlayer() helper also serves priority and must stay read-only.
    for(let n=1;n<=this.players.length;n++){
      const player=this.players[(this.players.indexOf(anchor)+n*(this.c1719TurnDirection||1)+this.players.length*this.players.length)%this.players.length];
      if(player.lost){this.departedPlayerTurnWouldBegin(player);continue;}
      this.turnPlayer=player;break;
    }
    this._extraTurnAnchor=null;this.extraTurnDepth=0;
  };

  G.scheduleAdditionalPhases = function (kinds) {
    const phases = (kinds || []).map(kind => ({ kind, additional: true }))
      .filter(entry => entry.kind === 'combat' || entry.kind === 'main' || entry.kind === 'beginning');
    if (!phases.length) return;
    if (!Array.isArray(this._additionalPhases)) this._additionalPhases = [];
    // A phase created "after this phase" happens before phases that were
    // already waiting after it.  Inserting at the front also keeps a compound
    // combat → main instruction together and in its printed order.
    this._additionalPhases.unshift(...phases);
    this._extraCombats = (this._extraCombats || 0) + phases.filter(entry => entry.kind === 'combat').length;
  };

  G.scheduleAdditionalCombat = function (opts = {}) {
    this.scheduleAdditionalPhases(opts.followedByMain ? ['combat', 'main'] : ['combat']);
  };

  G.runAdditionalPhases = async function (p) {
    while (this._additionalPhases.length) {
      const next = this._additionalPhases.shift();
      if(next.kind==='beginning'){await this.runBeginningPhase(p,{additional:true});if(this.gameOver)return;continue;}
      if (next.kind === 'combat') {
        this.wlmNextCombat = next.wlmOnlyAttackers || null;
        this._extraCombats = Math.max(0, (this._extraCombats || 0) - 1);
        this.lg('⚔️ ADDITIONAL combat phase!', 'attack');
        const previousAdditionalPhaseV80 = this._oracleCurrentAdditionalPhaseV80;
        this._oracleCurrentAdditionalPhaseV80 = next;
        try { if (!p.lost) await this.combatPhase(p); }
        finally { this._oracleCurrentAdditionalPhaseV80 = previousAdditionalPhaseV80; }
        if (this.gameOver) return;
        this.emptyPool();
        continue;
      }

      if(this.oracleShouldSkipV10?.(p,'main'))continue;
      this.phase = 'main2';
      this.step = 'additional';
      this.lg('◆ ADDITIONAL main phase.', 'turn');
      this.note('phase', { additional: true });
      await this.pace(p.isAI ? 330 : 0);
      await this.emitMainPhase(p,{additional:true});
      await this.flushTriggers();
      if (!p.lost) await enteredMainPhaseV65(this,p);
      if (this.gameOver) return;
    }
  };

  G.playLand = async function (p, card, opts = {}) {
    if (p.landsPlayed >= this.landPlayLimit(p)) return false;
    const immediate=opts.oracleImmediateLand!==undefined&&MTG.OracleV8PlayPermissions.landAllowed(this,p,card,opts);
    if(opts.oracleImmediateLand!==undefined&&!immediate)return false;
    if (this.turnPlayer !== p || !immediate&&(this.stack.length || (this.phase !== 'main1' && this.phase !== 'main2'))) return false;
    // The UI and both AI controllers normally submit only playableLands(), but
    // the rules engine remains authoritative for stale/custom actions too. A
    // direct call must not turn an arbitrary library, opponent-hand, or
    // unpermitted exile card into the player's normal land drop.
    if (!this.playableLands(p).includes(card)) return false;
    let oracleFace;
    if (card.oracleFaces) {
      const faces = MTG.OracleV8Faces.landFaces(this, p, card);
      if (opts.oracleFace !== undefined) oracleFace = opts.oracleFace;
      else if (faces.length === 1) oracleFace = faces[0].key;
      else oracleFace = await p.controller.decide(this, {
        type: 'chooseOption', prompt: `${card.oracleFaces.canonicalName}: choose a land face`,
        options: faces.map(face => ({key: face.key, label: face.def.name})), aiHint: {kind: 'oracleLandFace', card},
      });
      if (!faces.some(face => face.key === oracleFace)) return false;
      if (!MTG.OracleV8Faces.landFaces(this, p, card).some(face => face.key === oracleFace) ||
          p.landsPlayed >= this.landPlayLimit(p) || this.turnPlayer !== p || this.stack.length ||
          !['main1', 'main2'].includes(this.phase)) return false;
    }
    const definition=oracleFace?MTG.OracleV8Faces.faceDefinition(card.oracleFaces,oracleFace):card.def;
    if((MTG.OracleV20?.handlers||[]).some(handler=>handler.canPlayLand?.(this,p,card,{oracleFace,definition,opts})===false))return false;
    const fromZone = card.zone;
    if (fromZone === 'graveyard') {
      const hasOpenTypePermission = !(p.turnState.gravePermanentTypesUsed || []).includes('Land') &&
        this.bf().some(source => source.ctrl === p && source.def.grantsGraveyardPermanentTypes);
      const hasGeneralPermission = MTG.POM?.landSources(this,p,card).length>0 || p.c1516MagusTurn===this.turnNo || MTG.oracleGravePlayV60?.(this,p,card) || this.bf().some(source => source.ctrl === p && !source.cur.abilitiesDisabled && (typeof source.def.playLandsFromGraveyard==='function'?source.def.playLandsFromGraveyard(this,source,p):source.def.playLandsFromGraveyard));
      if (!hasOpenTypePermission && !hasGeneralPermission) return false;
      if (hasOpenTypePermission && !hasGeneralPermission) p.turnState.gravePermanentTypesUsed.push('Land');
    }
    p.landsPlayed++;
    if(fromZone==='exile'&&card.meta)delete card.meta.adventureExiled;
    const landName = oracleFace ? MTG.OracleV8Faces.faceDefinition(card.oracleFaces, oracleFace).name : card.name;
    this.lg(`${U.playerVerb(p, 'play', 'plays')} a land: ${landName}.`, 'land');
    await this.pace(p.isAI ? 700 : 0);
    await this.move(card, 'battlefield', { ctrl: p, ...(oracleFace ? {oracleFace} : {}) });
    this.note('cardPlayed', { card, player: p, kind: 'land' });
    await this.emit('landPlayed', { player: p, card, from: fromZone });
    await this.flushTriggers();
    return true;
  };

  G.runGame = async function () {
    while (!this.gameOver && this.turnNo < this.maxTurns) {
      // Between two turns the board is pure data: nothing is on the stack and
      // no lasting effect is waiting. That is where a real save can be written.
      if (typeof this.onTurnCheckpoint === 'function') {
        try { this.onTurnCheckpoint(this); } catch (error) { console.error(error); }
      }
      try{await this.runTurn();}catch(error){if(error!==this.v92RestartSignal||!this.v92RestartPending)throw error;await this.performRestartV92();}
    }
    if (!this.gameOver) {
      this.lg('Turn limit reached — the game ends.');
      this.gameOver = true;
      const alive = this.alivePlayers().slice().sort((a, b) => b.life - a.life);
      this.winner = this.format === 'standard' ? null : alive[0] || null;
      this.note('gameover', { winner: this.winner });
    }
  };

  G.queueSuspendCast = function(c,p,version=c.zoneVersion){
          this.queueTrigger({
            src: c,
            ctrl: p,
            name: `${c.name} — Suspend: cast`,
            // Adding a new time counter in response does not undo the fact
            // that the last counter was removed; the cast trigger only cares
            // that this card is still in exile when it resolves.
            onlyIf: (game, source) => source.zone === 'exile' && source.zoneVersion === version,
            run: async castCtx => {
              const card = castCtx.src, player = castCtx.you;
              if (card.zone !== 'exile' || card.zoneVersion !== version) return;
              // Suspend ignores normal timing, but it does not bypass effects
              // that prohibit this player from casting spells. castSpell then
              // remains authoritative for targets, modes and other legal
              // choices; if it returns false, the card simply stays exiled.
              const castProhibited =
                (player.cantCastUntilTurnStart && player.turnsStarted < player.cantCastUntilTurnStart) ||
                (player.turnState && player.turnState.cantCastAdditional) ||
                castCtx.g.bf().some(source => locksOpponentsOnControllersTurn(castCtx.g, source, player));
              if(card.def.oracleSuspendOptionalV20){const choice=await player.controller.decide(castCtx.g,{type:'chooseOption',options:[{key:'yes',label:'Cast '+card.name},{key:'no',label:'Leave it in exile'}],prompt:'Suspend: cast '+card.name+' without paying its mana cost?',aiHint:{kind:'freeCast',card}});if(choice!=='yes'||card.zone!=='exile'||card.zoneVersion!==version)return;}
              const cast = !castProhibited && await castCtx.g.castSpell(player, card, {
                alt: { free: true, suspend: true }, from: 'exile',
              });
              if (!cast) castCtx.g.lg(`${player.name} cannot cast ${card.name}; it remains in exile with no time counters.`);
            },
          });
  };

  G.runUpkeepStepV90 = async function(p) {
    if(this.oracleShouldSkipV10?.(p,'upkeep'))return;
    this.phase='upkeep';this.step='';this.note('phase',{});
    await this.pace(p.isAI?330:0);
    await this.emit('upkeep', { player: p });
    // Each suspended card creates a normal beginning-of-upkeep trigger. The
    // counter is removed only when that trigger resolves. Removing the last
    // counter then creates a second trigger, so players receive priority both
    // before the counter removal and before the mandatory free-cast attempt.
    for (const c of p.exile.slice()) {
      if (!c.meta || !(Number(c.meta.suspended) > 0)) continue;
      const suspendedZoneVersion = c.zoneVersion;
      this.queueTrigger({
        src: c,
        ctrl: p,
        name: `${c.name} — Suspend: remove a time counter`,
        onlyIf: (game, source) => source.zone === 'exile' && source.zoneVersion === suspendedZoneVersion &&
          source.meta && source.meta.suspended > 0,
        run: async removeCtx => {
          const card = removeCtx.src;
          if (card.zone !== 'exile' || card.zoneVersion !== suspendedZoneVersion ||
              !card.meta || card.meta.suspended <= 0) return;
          MTG.CWW?.syncTime(card);
          removeCtx.g.removeCounters(card,'time',1);
        },
      });
    }
    await this.flushTriggers();
    await this.priorityRound(p);
    this.emptyPool();          // CR 500.4
    if (this.gameOver) return;
  };

  G.runBeginningPhase = async function(p,{additional=false}={}) {
    if(!additional)await this.bomUpdateDayNight?.();
    // UNTAP
    this.phase = 'untap'; this.step = '';
    if(!additional)this.untilEffects = this.untilEffects.filter(e => !(e.expires === 'untilTurnOf' && e.whoTurn === p) && !(e.expires === 'yourNext' && e.ctrl === p));
    this.recalc();
    const untapped=[];
    if(p.c14SkipUntaps>0){p.c14SkipUntaps--;p.skipUntapOnce=true;}
    if (!p.skipUntapOnce&&!this.oracleShouldSkipV10?.(p,'untap')) {
      this.phaseDuringUntap(p);
      await MTG.oracleUntapActionsV60?.(this,p);
      const keepTapped=new Set();
      // Eligibility is simultaneous too: removing one stun counter may
      // recalculate the board, but cannot change another object's eligibility.
      const stepCards=this.bf().slice();
      const eligible=stepCards.filter(card=>card.ctrl===p&&!card.meta.noUntapOnce&&!card.def.doesntUntap&&!card.cur?.cantUntap&&!MTG.OracleV8Exert.preventsUntap(card,p)&&!MTG.oracleNextUntapV12?.(this,card,p));
      const seedbornControllers=new Set(stepCards.filter(card=>card.ctrl!==p&&card.def.untapAllOthersTurns&&!card.cur?.abilitiesDisabled).map(card=>card.ctrl));
      const clockControllers=new Set(stepCards.filter(card=>card.ctrl!==p&&card.def.c1719UntapArtifacts&&!card.cur?.abilitiesDisabled).map(card=>card.ctrl));
      const otherEligible=stepCards.filter(card=>(seedbornControllers.has(card.ctrl)||clockControllers.has(card.ctrl)&&card.is('Artifact')||MTG.ZK.otherUntap(this,card,p,stepCards)||card.ctrl!==p&&(card.cur.oracleOtherUntapV10||card.def.c21UntapOthers&&!card.cur?.abilitiesDisabled))&&!MTG.OracleV8Exert.preventsUntap(card,p));
      // Make all optional choices before changing the simultaneous untap event.
      for(const card of eligible)if(card.tapped&&card.cur?.optionalUntap){
        if(MTG.oracleV8ShouldUntap&&!await MTG.oracleV8ShouldUntap(this,p,card))keepTapped.add(card);
      }
      const limitBlocked=await MTG.OracleV8Untap.limitChoicesV17(this,p,[...eligible,...otherEligible].filter(card=>!keepTapped.has(card)),stepCards);
      for(const card of limitBlocked)keepTapped.add(card);
      for(const card of stepCards)if(card.ctrl===p&&card.meta.noUntapOnce)card.meta.noUntapOnce=false;
      MTG.OracleV8Exert.expire(this,p);
      this.untilEffects=this.untilEffects.filter(effect=>effect.kind!=='oracleNextUntapV12'||effect.player!==p);
      for(const card of [...eligible,...otherEligible])if(!keepTapped.has(card)){
        if(this.untap(card,{deferEvent:true}))untapped.push(card);
      }
    } else p.skipUntapOnce = false;
    if(!additional)for (const c of this.bf()) if (c.ctrl === p) { c.sick = false; c.meta.tempHaste = c.meta.tempHaste; }
    this.recalc();
    // Observe the completed simultaneous turn action. These triggers wait
    // until upkeep for the first priority window of the turn.
    for(const card of untapped)await this.emit('becameUntapped',{card,player:card.ctrl});
    await MTG.oracleUntapBatchV67?.(this,p,untapped);

    // UPKEEP
    let queuedUpkeeps=1+(p.turnState.cwwExtraUpkeeps||0);p.turnState.cwwExtraUpkeeps=0;
    for(let upkeep=0;upkeep<queuedUpkeeps;upkeep++){
      await this.runUpkeepStepV90(p);
      if(this.gameOver)return;
      queuedUpkeeps+=p.turnState.cwwExtraUpkeeps||0;p.turnState.cwwExtraUpkeeps=0;
    }
    // DRAW
    const skipsFirstDraw = !additional && this.players.length === 2 && this.turnNo === 1 && this.openingOrder()[0] === p;
    let drawStepSkipped=this.bf().some(c=>c.ctrl===p&&c.def.c1719SkipDraw&&!c.cur?.abilitiesDisabled)||!!this.oracleShouldSkipV10?.(p,'draw')||skipsFirstDraw;
    if(!drawStepSkipped&&!p.lost)for(const handler of MTG.OracleV20?.handlers||[]){
      if(await handler.replaceDrawStep?.(this,p)===true){drawStepSkipped=true;break;}
    }
    if(skipsFirstDraw)this.lg(`${U.playerVerb(p, 'skip', 'skips')} the first turn's draw step (duel — CR 103.8).`);
    if(!drawStepSkipped){
    this.phase = 'draw';
    p.turnState.c1920DrawStepN=0;
    this.note('phase', {});
    await this.pace(p.isAI ? 330 : 0);
    // CR 103.8: prvi igrač preskače prvo vučenje SAMO u partiji sa dva igrača.
    // U višeigračkoj partiji (pod od 3-4) niko ne preskače.
    if (p.lost) { /* CR 800.4e: potez se nastavlja, ali bez aktivnog igrača */ }
    else {
      await this.draw(p, 1);
    }
    await this.emit('drawStep', { player: p });
    await this.flushTriggers();
    await this.priorityRound(p);
    this.emptyPool();
    }          // CR 500.4
    if (this.gameOver) return;

  };

  G.runEndStepV90 = async function(p) {
    this.phase = 'end';
    this.note('phase', {});
    await this.pace(p.isAI ? 330 : 0);
    if (this.monarch === p && !p.lost) {
      // CR 725.2: the monarch's end-step ability uses the Stack, and its
      // controller stays fixed even if another player takes the crown.
      this.queueTrigger({ctrl:p,name:'Monarch — draw a card',run:async ctx=>{
        ctx.g.lg(`👑 Monarch benefit — ${U.playerVerb(ctx.you, 'draw', 'draws')} a card at the end step.`, 'monarch');
        await ctx.g.draw(ctx.you,1);
      }});
    }
    await this.emit('endStep', { player: p });
    await this.flushTriggers();
    await this.priorityRound(p);
    this.emptyPool();          // CR 500.4
    if (this.gameOver) return;

  };

  G.runTurn = async function () {
    const p = this.turnPlayer;
    if(this.oracleShouldSkipV10?.(p,'turn')){this._pendingExtraTurnV48=null;this.advanceTurnPlayer(p);return;}
    if (this.diplomacyRefresh) this.diplomacyRefresh();
    this.turnNo++;
    p.turnsStarted++;
    const extraV48=this._pendingExtraTurnV48;this._pendingExtraTurnV48=null;
    if(extraV48?.player===p){const options=extraV48.options;if(options.skipUntap)p.skipUntapOnce=true;if(options.lose){const turn=this.turnNo;this.delayed.push({on:'endStep',once:true,src:options.src,ctrl:p,name:options.src.name+' — lose the game',filter:(g,d)=>g.turnNo===turn&&d.player===p,run:ctx=>ctx.g.playerLoses(p,'Extra turn delayed trigger')});}}
    this.bomMonarchAtTurnStart=this.monarch?.idx??null;
    this.diedThisTurn = [];
    this._trigsThisTurn = 0;
    this._extraCombats = 0;
    this._additionalPhases = [];
    // Day/night style checks read the turn that just ended, so its per-player
    // spell counts are carried forward before the fresh turn state replaces it.
    for (const q of this.players) {
      q.lastTurnSpellsCast = q.turnState.spellsCast || 0;
      q.oracleLastTurnV12={lifeGained:q.turnState.lifeGained||0,lifeLost:q.turnState.lifeLost||0,creatureEntries:(q.turnState.permanentEntries||[]).filter(entry=>entry.creature).map(entry=>({iid:entry.iid,zoneVersion:entry.zoneVersion}))};
      q.turnState = q.freshTurnState();
      q.turnState.lifeAtTurnStartV68=q.life;
    }
    p.landsPlayed = 0; p.maxLands = 1;
    // Ko me napao u SVOM prošlom potezu (Weathered Sentinels i sl.). Set se ne
    // smije brisati na početku mog poteza — tada se baš i čita — nego se prebaci
    // u prevAttackers, a novi se puni tokom ovog kruga.
    p.prevAttackers = p.lastAttackers || new Set();
    p.lastAttackers = new Set();
    this.lg(`——— Turn ${this.turnNo}: ${p.name} ———`, 'turn');
    this.note('turn', { p });
    await this.pace(p.isAI ? 1000 : 500);

    try {
    await this.runBeginningPhase(p);
    if(this.gameOver)return;

    await this.runAdditionalPhases(p);
    if(this.gameOver)return;

    // MAIN 1
    if(!this.oracleShouldSkipV10?.(p,'main')){
    this.phase = 'main1'; this.step = '';
    if(!p.lost)await this.advanceSagas(p);
    this.note('phase', {});
    await this.pace(p.isAI ? 330 : 0);
    await this.emitMainPhase(p,{precombat:true});
    await this.flushTriggers();
    // Diplomatski botovi pregovaraju samo na neutralnom checkpointu, nikad
    // usred targetiranja, rezolucije ili borbe. Sistem sam provjerava da li su
    // završene prve tri pune runde i da li postoji stvarna vodeća prijetnja.
    // A visible politics offer is a hard table pause. Awaiting the checkpoint
    // prevents the active bot, timers, and later phases from advancing until
    // the human accepts/declines an incoming offer or acknowledges it with
    // Proceed.
    if (this.processDiplomacyCheckpoint) await this.processDiplomacyCheckpoint(p);
    if (!p.lost) await enteredMainPhaseV65(this,p);
    }
    if (this.gameOver) return;
    await this.runAdditionalPhases(p);
    if (this.gameOver) return;

    // NORMAL COMBAT. Any phase created during it is inserted immediately
    // afterwards, before the normal postcombat main phase.
    if (!p.lost) await this.combatPhase(p);
    if (this.gameOver) return;
    this.emptyPool();          // CR 500.4 — mana iz combata ne curi u main 2
    await this.runAdditionalPhases(p);
    if (this.gameOver) return;

    // MAIN 2
    if(!this.oracleShouldSkipV10?.(p,'main')){
    this.phase = 'main2'; this.step = '';
    this.note('phase', {});
    await this.pace(p.isAI ? 330 : 0);
    await this.emitMainPhase(p);
    await this.flushTriggers();
    if (!p.lost) await enteredMainPhaseV65(this,p);
    }
    if (this.gameOver) return;
    await this.runAdditionalPhases(p);
    if (this.gameOver) return;

    // END STEP
    await this.runEndStepV90(p);
    if(this.gameOver)return;

    } catch (error) {
      // Ending a turn unwinds the current priority/phase only. Keep the
      // enclosing turn-control and turn-history wrappers active for cleanup.
      if (!this._oracleTurnFrameV80 || error !== this._oracleTurnFrameV80) throw error;
    }
    if (this.gameOver) return;
    await this.runCleanupPhaseV80(p);
    if (this.gameOver) return;
    if (this.diplomacyEndTurn) this.diplomacyEndTurn(p);

    await this.runAdditionalPhases(p);
    if(this.gameOver)return;
    this.advanceTurnPlayer(p);
  };

  // Shared normal and forced cleanup; all native discard, duration and SBA
  // processing stays in one path when an effect ends the turn.
  G.runCleanupPhaseV80 = async function (p, {forced = false} = {}) {
    // CLEANUP
    this.phase = 'cleanup';
    await this.emit('cleanupStep', {player:p});
    if (!forced) {
      await this.flushTriggers();
      if(this.stack.length)await this.priorityRound(p);
    }
    // CR 514.3a: abilities that trigger during cleanup (discarding to hand
    // size, a control or duration effect ending, a state-based death) go on
    // the stack, players get priority, and then another cleanup step begins.
    // Without the repeat they stayed queued and resolved during the next
    // player's turn. The pass limit only guards against a self-renewing loop.
    for (let cleanupPass = 0; ; cleanupPass++) {
      if (cleanupPass) {
        // The repeated step is a new cleanup step: "at the beginning of the
        // next cleanup step" abilities created in the last window trigger now.
        await this.emit('cleanupStep', {player:p});
        await this.flushTriggers();
        if (this.gameOver) return;
        if (this.stack.length) await this.priorityRound(p);
        if (this.gameOver) return;
        this.phase = 'cleanup';
      }
      // discard to hand size
      const maxHand = this.maximumHandSize(p);
      if (p.hand.length > maxHand) {
        const n = p.hand.length - maxHand;
        const picked = await p.controller.decide(this, {
          type: 'chooseCards', from: p.hand, min: n, max: n, prompt: `Discard down to ${maxHand} cards in hand (${n})`,
          aiHint: { kind: 'cleanupDiscard' },
        });
        await this.discard(p, picked, { noReplacement: true });
      }
      // CR 514.2 explicitly removes marked damage from phased-out permanents
      // too. Cleanup also expires regeneration shields without phasing them in.
      for (const c of this.battlefield.filter(card => card.zone === 'battlefield')) {
        if(!c.def.keepDamageDuringCleanupV88||c.cur?.abilitiesDisabled||c.faceDown){c.damage=0;c.deathtouched=false;}
        c.regenShield=0;
        // CR 702.26f: previously granted this-turn permissions expire while
        // phased, just like the untilEffects records removed below.
        c.meta.tempHaste = false;
        delete c.meta.togetherForeverTurn;
        if (c.meta.canAttackDefender) c.meta.canAttackDefender = false;
        // "…dealt combat damage by this creature THIS TURN" — bez čišćenja je
        // Steel Hellkite zauvijek pamtio svakog koga je ikad pogodio.
        if (c.meta && c.meta._hitThisTurn) c.meta._hitThisTurn = {};
      }
      // Efekti promjene kontrole prestaju u cleanup koraku, ne na početku end
      // stepa. Obrnuti redoslijed vraća slojevite privremene kontrole do stvarnog
      // kontrolora koji je postojao prije svih efekata ovog poteza.
      for (let i = this.untilEffects.length - 1; i >= 0; i--) {
        const effect = this.untilEffects[i];
        if (effect.expires !== 'eot' || effect.kind !== 'temporaryControl' || effect.layeredControl) continue;
        const card = this.byIid(effect.iid);
        if (card && card.zone === 'battlefield' && (effect.zoneVersion===undefined||card.zoneVersion===effect.zoneVersion) && card.ctrl === effect.to && (effect.controlEpoch===undefined||card.meta.oracleControlEpoch===effect.controlEpoch)) {card.ctrl = effect.from;card.sick=true;if(effect.controlEpoch!==undefined)card.meta.oracleControlEpoch=effect.fromEpoch;}
      }
      this.untilEffects = this.untilEffects.filter(e => e.expires !== 'eot' &&
        !(e.expires === 'throughTurnOf' && e.whoTurn === p &&
          (e.afterTurnsStarted === undefined || p.turnsStarted >= e.afterTurnsStarted)));
      for (const c of this.bf()) {
        if (c.meta.cursedMirrorOriginal && c.meta.cursedMirrorTurn === this.turnNo) {
          c.def = c.meta.cursedMirrorOriginal;
          c.isCopyOf = null;
          delete c.meta.cursedMirrorOriginal;
          delete c.meta.cursedMirrorTurn;
        }
        if (c.meta.temporaryCopyTurn === this.turnNo && c.meta.characteristicOriginalDef) {
          c.def = c.meta.characteristicOriginalDef;
          c.isCopyOf = null;
          delete c.meta.characteristicOriginalDef;
          delete c.meta.temporaryCopyTurn;
        }
      }
      this.delayed = this.delayed.filter(d => d.expires !== 'eot');
      this.expireOwnTurnExilePermissions(p);
      // blitz / dash sacrifice already via delayed triggers at end step
      // "Until end of turn, you don't lose this mana" ends during cleanup.
      // Drop the retention allowance before the final pool-emptying event.
      this.expirePersistentMana();
      this.emptyPool();
      for (const q of this.players) q.tempReductions = [];
      this.recalc();
      await this.checkSBA();
      if (this.gameOver) return;
      MTG.StateTriggers?.settle(this);
      if (!this.pendingTriggers.length) break;
      if (cleanupPass >= 4) {
        this.lg('⚠️ Cleanup repeated five times; the remaining triggered abilities wait for the next turn.', 'warn');
        break;
      }
      await this.flushTriggers();
      if (this.gameOver) return;
      if (this.stack.length) await this.priorityRound(p);
      if (this.gameOver) return;
      this.phase = 'cleanup';
    }
  };

  G.mainPhase = async function (p) {
    if(!mainPhaseEnteredV65.has(this)&&this.oracleShouldSkipV10?.(p,'main'))return;
    let guard = 0;
    // Bacanje koje pukne (nema mete koju bot hoće, mana ne prođe) NE troši akciju,
    // pa bi ga bot pokušavao iznova do isteka guarda i pojeo si ostatak faze.
    // Zato ga pamtimo i ne nudimo ponovo u istoj fazi.
    const failed = new Set();
    const keyOf = e => e.card.iid + '|' + ((e.alt && (e.alt.name || e.alt.label)) || '');
    const actKeyOf = e => e.card.iid + '|act|' + ((e.ability && e.ability.label) ||
      (e.crew ? 'crew' : e.equip !== undefined ? 'equip' : e.cycling ? 'cycling' : ''));
    while (!this.gameOver && guard++ < 200) {
      await this.flushTriggers();
      await this.checkSBA();
      if (this.gameOver) return;
      // Trigger koji je na stack stigao mimo cast/activate putanje (npr. ETB
      // odigranog landa) mora dobiti pravi priority krug ODMAH. Bez ovoga je
      // visio na stacku, main prozor je izgledao "zaglavljeno" i rezolvirao se
      // tek klikom na Next phase — što je kršilo i pravila i UX.
      if (this.stack.length) {
        await this.priorityRound(p);
        if (this.gameOver) return;
        continue;
      }
      const casts = this.withoutRejectedAIActions(p, 'cast', this.castableList(p).filter(e => !failed.has(keyOf(e))));
      const acts = this.withoutRejectedAIActions(p, 'activate', this.activatableList(p).filter(e => !failed.has(actKeyOf(e))));
      const lands = this.playableLands(p);
      const act = await p.controller.decide(this, {
        type: 'main', player: p, casts, acts, lands, phase: this.phase,
      });
      if (!act || act.kind === 'done') break;
      const ok = await this.performAction(p, act);
      if (ok === false) this.rememberRejectedAIAction(p, act);
      if (p.isAI && ok === false && act.kind === 'cast') failed.add(keyOf(act));
      // Aktivacija koja tiho pukne (npr. loyalty već potrošen) isto ne smije
      // vrtiti guard petlju do isteka — ne nudi se ponovo u istoj fazi.
      if (p.isAI && ok === false && act.kind === 'activate' && act.entry) failed.add(actKeyOf(act.entry));
      // after each action, give others a priority window via stack (castSpell already does)
      if (this.gameOver) return;
    }
    // end-of-phase: others may act at "end of main"? skip — combat gives windows
    this.emptyPool();
  };

  // ============================================================
  // Combat
  // ============================================================
  G.chooseAttackingDestination = async function (ctrl, restrictedDefender, token, sourceLabel, {allowBattles = true} = {}) {
    // A returned creature still belongs to its old zone while choosing.
    // Only a creature already attacking (e.g. Windshaper Planetar) can
    // have a battlefield controller different from the decision maker.
    const attackingController = token?.zone === 'battlefield' ? token.ctrl : ctrl;
    const defenders = restrictedDefender
      ? [restrictedDefender]
      : this.players.filter(player => player !== attackingController && !player.lost);
    let candidates = [];
    for (const defender of defenders) {
      if (!defender || defender.lost || defender === attackingController) continue;
      candidates.push(defender);
      candidates.push(...this.bf().filter(card => card.is('Planeswalker') && card.ctrl === defender ||
        allowBattles && card.is('Battle') && card.protector === defender));
    }
    // Ovi tokeni nisu proglašeni kao napadači (CR 508.4), pa declaration-only
    // zabrane i porezi ne ograničavaju odredište koje njihov efekat dopušta.
    if (!candidates.length) return restrictedDefender || null;
    if (candidates.length === 1) return candidates[0];
    const options = candidates.map((target, index) => ({
      key: String(index),
      label: target instanceof MTG.Player ? target.name : `${target.name} (${target.ctrl.name})`,
      target,
    }));
    const key = await ctrl.controller.decide(this, {
      type: 'chooseOption',
      prompt: `${sourceLabel || token && token.name || 'Token'}: who does this creature attack?`,
      options,
      aiHint: { kind: 'attackDestination', token, restrictedDefender },
    });
    const chosen = options.find(option => option.key === String(key));
    return chosen ? chosen.target : candidates[0];
  };

  // Keyword myriad participates in the same attack-trigger collection as
  // printed abilities, including APNAP ordering and trigger doublers. Token
  // copies enter only when this independently counterable ability resolves.
  const keywordMyriadTrigger = {
    on: 'attacks', desc: 'Myriad',
    times: (game, source) => source.cur.kw.myriadInstances || 1,
    run: async ctx => {
      const g = ctx.g, p = ctx.you, source = ctx.src;
      const defendingPlayer = ctx.data.myriadDefendingPlayer;
      const definition = MTG.C1719.snapshotCopy(source, ctx.sourceZoneVersion);
      const hit = [];
      // Every copy from one myriad trigger enters simultaneously, so each
      // token observes its co-entrants' enters-the-battlefield triggers.
      await g.withBattlefieldEntryBatch(async () => {
        for (const opponent of p.opponents(g).filter(player => player !== defendingPlayer)) {
          const go = (await p.controller.decide(g, {
            type: 'chooseOption', prompt: `Myriad (${definition.name}): create a copy for ${opponent.name}?`,
            options: [{key: 'yes', label: 'Yes'}, {key: 'no', label: 'No'}],
            aiHint: {kind: 'myriadCopy', src: source, opponent},
          })) === 'yes';
          if (!go) continue;
          const made = await g.makeTokens(definition, p, {
            copyOf: definition, tapped: true, attacking: opponent,
            chooseAttacking: (game, token) => game.chooseAttackingDestination(p, opponent, token,
              `Myriad — ${definition.name}`, {allowBattles: false}),
          });
          for (const token of made) token.meta.exileEndCombat = true;
          if (made.length) hit.push(opponent.name);
        }
      });
      if (hit.length) g.lg(`${definition.name}: myriad — copies attack ${hit.join(', ')}.`, 'attack');
    },
  };
  const collectMyriadTriggers = G.collectTriggers;
  G.collectTriggers = function (name, data) {
    const triggers = collectMyriadTriggers.call(this, name, data);
    if (name === 'attacks' && data.card?.zone === 'battlefield' && data.card.kw('myriad')) {
      data.myriadDefendingPlayer = MTG.defendingPlayerV92(data.defender || data.card.attacking);
      triggers.push({card: data.card, t: keywordMyriadTrigger});
    }
    return triggers;
  };

  // Event history belongs to a permanent's current battlefield incarnation,
  // including events that happened while it had lost its triggered ability.
  G.recordCombatObjectEvent = function (card, event) {
    const prior = card.meta.oracleCombatEventHistory;
    const history = prior?.turn === this.turnNo && prior.version === card.zoneVersion ? prior
      : (card.meta.oracleCombatEventHistory = {turn: this.turnNo, version: card.zoneVersion});
    history[event] = (history[event] || 0) + 1;
    if(event==='attacks'&&history[event]===1&&this.turnPlayer){
      const state=this.turnPlayer.turnState;
      if(state.oracleAttackersV10?.turn!==this.turnNo)state.oracleAttackersV10={turn:this.turnNo,count:0};
      state.oracleAttackersV10.count++;
    }
    return history[event];
  };

  G.combatPhase = async function (p) {
    if(this.oracleShouldSkipV10?.(p,'combat'))return;
    p.turnState.combatPhaseCount=(p.turnState.combatPhaseCount||0)+1;
    this.phase = 'combat'; this.step = 'begin';
    this.note('phase', {});
    await this.pace(p.isAI ? 330 : 0);
    this.combat = { attackers: [], defenders: new Map(), declaredAttackTargets: [], blockersDeclared: false, hadAttackers: false };
    await this.emit('beginCombat', { player: p });
    await this.flushTriggers();
    await this.priorityRound(p);
    if (this.gameOver || !this.combat) { this.combat = null; return; }

    // eligible attackers
    this.recalc();
    const elig = this.creatures(p).filter(c =>
      !c.tapped && (!c.sick || c.kw('haste') || MTG.OracleV89?.saddleEligible(this,c)) && !c.cur.cantAttack && this.canAttackAtAll(c));
    const oppList = p.opponents(this);
    // CR 506.7: this deadline applies even with no eligible attackers and
    // remains passed during any extra combat phases later in this turn.
    p.turnState.reachedDeclareAttackers = true;
    this.step = 'attackers';
    this.note('phase', {});
    await this.pace(p.isAI ? 330 : 0);
    // forced attackers
    const forced = elig.filter(c => this.isForcedToAttack(c));
    const attackTargets = oppList.concat(this.bf().filter(card => (card.is('Planeswalker')&&card.ctrl!==p||card.is('Battle')&&card.protector!==p)&&!card.cur.oracleCannotBeAttackedV67));
    const declared = elig.length && oppList.length ? await p.controller.decide(this, {
      type: 'attackers', eligible: elig, opponents: oppList, attackTargets, forced,
    }) : [];
    const decl = Array.isArray(declared) ? declared : [];
    // decl: [{card, target(Player or planeswalker CardInst)}]
    const declarationTargets = c => this.legalDeclarationAttackTargets(c);
    const cantAttackTarget = (c, tgt) => !declarationTargets(c).includes(tgt);
    const attackers = [];
    for (const a of decl) {
      const c = a.card;
      if (!elig.includes(c) || attackers.includes(c)) continue;
      let tgt = a.target;
      if (this.diplomacyAttackBlocked && this.diplomacyAttackBlocked(p, tgt)) {
        const alternatives = declarationTargets(c).filter(target => !this.diplomacyAttackBlocked(p, target));
        if (alternatives.length) {
          this.lg(`${c.name} honors a diplomacy agreement and attacks ${alternatives[0].name} instead.`, 'diplomacy');
          tgt = alternatives[0];
        } else if (forced.includes(c)) {
          this.diplomacyVoidAttackPromise(p, tgt, 'a forced attack had no compliant defender');
        } else {
          this.lg(`${c.name} does not attack ${tgt.name} because of an active agreement.`, 'diplomacy');
          continue;
        }
      }
      if (cantAttackTarget(c, tgt)) {
        const others = declarationTargets(c).filter(o => o !== tgt);
        if (others.length) { this.lg(`${c.name} cannot attack ${tgt.name} — redirected.`); tgt = others[0]; }
        else { this.lg(`${c.name} cannot attack (restriction).`); continue; }
      }
      c.attacking = tgt;
      attackers.push(c);
    }
    // "Pressure the leader" is a conditional one-combat promise, not an
    // unconditional must-attack effect. A legal but tactically losing attack
    // (especially a certain free block) makes the clause void without blame.
    if (this.diplomacyRequiredAttackTarget) {
      const pressureTarget = this.diplomacyRequiredAttackTarget(p);
      const alreadyPressuring = pressureTarget && attackers.some(card =>
        (MTG.defendingPlayerV92(card.attacking)) === pressureTarget);
      if (pressureTarget && !alreadyPressuring) {
        const safe = this.diplomacyPressureAttackOpportunity
          ? this.diplomacyPressureAttackOpportunity(p, pressureTarget).attackers
          : elig.filter(card => this.canAttackTarget(card, pressureTarget));
        const candidates = safe.filter(card => elig.includes(card) &&
          !(this.diplomacyAttackBlocked && this.diplomacyAttackBlocked(p, pressureTarget)));
        const chosen = candidates[0];
        if (chosen) {
          chosen.attacking = pressureTarget;
          if (!attackers.includes(chosen)) attackers.push(chosen);
          this.lg(`🤝 ${chosen.name} attacks ${pressureTarget.name} to fulfill a diplomacy agreement.`, 'diplomacy');
        } else this.diplomacyVoidAttackPromise(p, pressureTarget, 'no tactically sound attack remained; a certain free block did not count as able');
      }
    }
    // CR 508.1d: a requirement never forces its controller to pay an attack
    // cost. Complete omitted required attacks only against a free defender.
    for (const c of forced) {
      if (!attackers.includes(c) && !c.tapped) {
        const magicLegal = declarationTargets(c).filter(target => this.attackTargetIsFree(c, target));
        let legalOpps = this.diplomacyAttackBlocked
          ? magicLegal.filter(target => !this.diplomacyAttackBlocked(p, target))
          : magicLegal;
        if (!legalOpps.length && magicLegal.length) legalOpps = magicLegal;
        if (!legalOpps.length) continue;
        let tgt = legalOpps[Math.floor(this.rnd() * legalOpps.length)];
        if (this.diplomacyAttackBlocked && this.diplomacyAttackBlocked(p, tgt))
          this.diplomacyVoidAttackPromise(p, tgt, 'a forced attack had no compliant defender');
        c.attacking = tgt;
        attackers.push(c);
        this.lg(`${c.name} must attack (${tgt.name}).`);
      }
    }
    if(MTG.CDK?.requireSeekerAttack)await MTG.CDK.requireSeekerAttack(this,p,attackers,elig,forced);
    for(let roundV88=0;roundV88<elig.length;roundV88++){
      const requiredV88=MTG.oracleAttackGroupRequirementsV88?.(this,p,attackers,elig)||[];
      let addedV88=false;
      for(const card of requiredV88)if(elig.includes(card)&&!attackers.includes(card)){
        const legal=declarationTargets(card).filter(target=>this.attackTargetIsFree(card,target));
        if(!legal.length)continue;
        card.attacking=legal.find(target=>!this.diplomacyAttackBlocked?.(p,target))||legal[0];
        attackers.push(card);if(!forced.includes(card))forced.push(card);addedV88=true;
      }
      if(!addedV88)break;
    }
    // Companion restrictions concern the complete declaration (CR 508.1c).
    // Forced attackers may need another otherwise optional creature; adding
    // companions fulfils the attack requirement without forcing an attack tax.
    this.completeAttackCompanions(attackers, elig, forced);
    this.pruneAttackCompanions(attackers);
    // Check the complete cost before any tap triggers or mana payments. A
    // rejected declaration never briefly taps an illegal lone attacker.
    MTG.OracleV74Static?.pruneAttackers(this,attackers);
    const attackTax = c => this.v83PaidAttackers?.has(c)?0:this.c21AttackTax(c,c.attacking);
    const annexTax = c => this.v83PaidAttackers?.has(c)?0:this.bomAnnexTax?.(c,c.attacking)||0;
    const reserved = () => attackers.filter(card => !card.kw('vigilance'));
    const totalTax = () => ({generic:attackers.reduce((sum,card)=>sum+attackTax(card),0),x:0,pips:attackers.flatMap(card=>Array.from({length:annexTax(card)},()=>['W','PHY']))});
    while ((totalTax().generic||totalTax().pips.length) && !this.canPayMana(p, totalTax(), null, {excludeCards: reserved()})) {
      const taxed = attackers.filter(card => attackTax(card)+annexTax(card) > 0).sort((a, b) => Number(forced.includes(a)) - Number(forced.includes(b)) || attackTax(b) - attackTax(a))[0];
      if (!taxed) break;
      const freeTargets = forced.includes(taxed) ? declarationTargets(taxed).filter(target => this.attackTargetIsFree(taxed, target)) : [];
      const freeDefender = freeTargets.find(target => !this.diplomacyAttackBlocked?.(p, target)) || freeTargets[0];
      if (freeDefender) {
        if (this.diplomacyAttackBlocked?.(p, freeDefender))
          this.diplomacyVoidAttackPromise(p, freeDefender, 'a forced attack had no compliant defender');
        this.lg(`${taxed.name} cannot pay the attack cost for ${taxed.attacking.name} and attacks ${freeDefender.name} instead.`);
        taxed.attacking = freeDefender;
      } else {
        this.lg(`${taxed.name} does not attack ${taxed.attacking.name} — the attack cost (${U.costStr({generic:attackTax(taxed),x:0,pips:Array.from({length:annexTax(taxed)},()=>['W','PHY'])})}) cannot be paid.`);
        taxed.attacking = null; attackers.splice(attackers.indexOf(taxed), 1);
      }
      this.pruneAttackCompanions(attackers);
    }
    if (MTG.OracleV83?.payAttackCosts) await MTG.OracleV83.payAttackCosts(this,p,attackers);
    // Tap only after the whole declaration and its cost have been validated.
    for (const card of attackers) if (!card.kw('vigilance')) this.tap(card, {attackerDeclaration:true});
    // CR 508.1g: choose optional exertion costs during the declaration,
    // before any player receives priority or an attack trigger resolves.
    const exertCosts=await MTG.OracleV8Exert.chooseAttackCosts(this,p,attackers);
    // Keep receipts from successful payments for the paused combat review.
    const attackTaxPayments = [];
    // attack taxes (Propaganda)
    for (const c of attackers.slice()) {
      // "can't attack you unless..." štiti igrača, ne njegov planeswalker.
      const tax = attackTax(c);
      if (tax > 0 || annexTax(c)>0) {
        const cost = { generic: tax, x: 0, pips: Array.from({length:annexTax(c)},()=>['W','PHY']) };
        const sources = this.bf().filter(source => !source.cur?.abilitiesDisabled &&
          source.ctrl === (MTG.defendingPlayerV92(c.attacking)) &&
          (c.attacking instanceof MTG.Player && source.def.attackTax > 0 || source.def.bomAnnex)).map(source => source.name);
        const paid = this.canPayMana(p, cost, null, {excludeCards: reserved()}) && await this.payMana(p, cost, null, {excludeCards: reserved()});
        if (!paid) {
          this.lg(`${c.name} does not attack — the tax (${tax}) was not paid.`);
          c.attacking = null; c.tapped = c.kw('vigilance') ? c.tapped : false;
          attackers.splice(attackers.indexOf(c), 1);
        } else {
          attackTaxPayments.push({card:c, target:c.attacking, cost, sources});
          this.lg(`${U.playerVerb(p, 'pay', 'pays')} ${U.costStr(cost)} in attack costs for ${c.name}${sources.length ? ` (${sources.join(' + ')})` : ''}.`);
        }
      }
    }
    await MTG.OracleV8Exert.payAttackCosts(this,p,attackers,exertCosts);
    delete this.v83PaidAttackers;
    await MTG.OracleBandingV89?.declare(this,p,attackers);
    // Remember the actual declaration before attack triggers can remove or
    // redirect a creature. Entering already attacking does not attack a player.
    this.combat.declaredAttackTargets = [...new Set(attackers.map(card=>card.attacking))];
    this.combat.hadAttackers ||= attackers.length>0;
    this.combat.attackers = [...new Set([...this.combat.attackers,...attackers])];
    for (const attacker of attackers) this.recordCombatDestination(attacker);
    // statici uslovljeni napadom (Berserkers' Onslaught: "attacking creatures you
    // control have double strike") moraju biti aktivni PRIJE anyFS provjere i
    // prije nanošenja štete — inače se čita zastarjeli keyword set.
    this.recalc();
    for (const c of attackers) {
      const tname = c.attacking instanceof MTG.Player ? c.attacking.name : (c.attacking && c.attacking.name);
      this.lg(`⚔️ ${c.name} attacks → ${tname}.`, 'attack');
      const dp = MTG.defendingPlayerV92(c.attacking);
      if (dp) { dp.lastAttackers = dp.lastAttackers || new Set(); dp.lastAttackers.add(p); }
    }
    const attackAudioKeywords = new Set();
    for (const card of attackers) if (!card.faceDown) {
      for (const keyword of ['flying', 'vigilance', 'menace']) if (card.kw(keyword)) attackAudioKeywords.add(keyword);
      if (card.sick && card.kw('haste')) attackAudioKeywords.add('haste');
    }
    this.note('combat', { kind: 'attackersDeclared', count: attackers.length, player: p,
      attacks: attackers.map(card => ({ card, target: card.attacking })),
      audioFacts: {keywords: [...attackAudioKeywords]} });
    await this.pace(p.isAI ? 1200 : 250);
    await this.reviewCombatWithHuman({ attackingPlayer: p, attackers: attackers.slice(), attackTaxPayments });
    if (this.gameOver || !this.combat) { this.combat = null; return; }
    // REFLEKTOR: bot napada baš tebe
    {
      const hu = this.human();
      if (p.isAI && hu) {
        const mine = attackers.filter(c => MTG.defendingPlayerV92(c.attacking) === hu);
        if (mine.length) {
          const pw = mine.reduce((s, c) => s + (c.cur ? c.cur.power : 0), 0);
          await this.spotlight(
            `⚔️ ${p.name} attacks YOU OR YOUR PLANESWALKER — ${mine.length} ${mine.length === 1 ? 'creature' : 'creatures'} (${pw} damage): ${mine.map(c => c.name).slice(0, 4).join(', ')}`,
            { kind: 'danger', ms: 1800 });
        }
      }
    }
    // attack triggers
    for (const c of attackers) {
      c.meta._attackedTurn = this.turnNo;
      await this.emit('attacks', { card: c, player: p, defender: c.attacking, firstThisTurn: this.recordCombatObjectEvent(c, 'attacks') === 1 });
      c.ctrl.turnState.attacked = true;
      c.ctrl.turnState.attackedCount = (c.ctrl.turnState.attackedCount || 0) + 1;
      if (c.attacking instanceof MTG.Player) {
        c.attacking.turnState.attackedMe.push(p);
        // trajna "grudge" memorija — ko me je napadao (za AI persone i threat)
        c.attacking.grudges = c.attacking.grudges || {};
        c.attacking.grudges[p.idx] = (c.attacking.grudges[p.idx] || 0) + 1;
      }
    }
    for (const defender of [...new Set(attackers.map(card => card.attacking)
      .filter(target => target instanceof MTG.Player))]) {
      await this.emit('attackedPlayer', {
        player: p, defender,
        attackers: attackers.filter(card => card.attacking === defender),
      });
    }
    if (attackers.some(card => card.commander)) p.turnState.attackedWithCommander = true;
    if (attackers.length) await this.emit('attackersDeclared', { player: p, attackers });
    // Beginning-of-step delayed triggers exist even when no attacker was declared.
    await this.emit('declareAttackersStepV82', { player: p, attackers });
    await this.flushTriggers();
    await this.priorityRound(p);
    if (this.gameOver || !this.combat) { this.combat = null; return; }

    // CR 508.2/508.8: even an empty declaration gets priority. Only the
    // blockers and damage steps are skipped, after that priority window.
    if (!this.combat.hadAttackers) { await this.endCombatStep(p); return; }
    // blockers per defending player
    this.step = 'blockers';
    this.combat.blockersDeclared = true;
    this.note('phase', {});
    await this.pace(p.isAI ? 330 : 0);
    const byDefender = new Map();
    for (const c of this.combat.attackers) {
      const dp = this.combat.defenders.get(c)?.defendingPlayer || MTG.defendingPlayerV92(c.attacking);
      if (!dp) continue;
      if (!byDefender.has(dp)) byDefender.set(dp, []);
      byDefender.get(dp).push(c);
    }
    for (const [dp, atks] of byDefender) {
      if (dp.lost) continue;
      const potential = this.creatures(dp).filter(b => !b.is('Battle') && (!b.tapped || b.cur.tappedCanBlockV43) && !b.cur.cantBlock);
      if (!potential.length) continue;
      // Odric: napadač bira blokove umjesto branioca. Čovjek dobije izbor;
      // AI bira "bez blokova", što je za napadača praktično uvijek ispravno.
      const replacementChooserV73 = MTG.oracleBlockingChooserV73?.(this);
      const chooser = this.untilEffects.find(e => e.kind === 'chooseBlocksFor' && e.who !== dp) ||
        (replacementChooserV73 ? {who: replacementChooserV73} : null);
      let blocks;
      const specialBlocksV88 = await MTG.oracleChooseBlocksV88?.(this,dp,atks,potential,chooser?.who);
      if (Array.isArray(specialBlocksV88)) {
        blocks = specialBlocksV88;
      } else if (chooser) {
        this.lg(`${chooser.who.name} chooses blockers for ${dp.name} (Odric).`);
        blocks = chooser.who.isAI ? [] : await chooser.who.controller.decide(this, {
          type: 'blockers', attackers: atks, potential, player: dp, chosenByAttacker: true,
        });
      } else {
        blocks = await dp.controller.decide(this, {
          type: 'blockers', attackers: atks, potential, player: dp,
        });
      }
      // blocks: [{blocker, attacker}]
      for (const b of Array.isArray(blocks) ? blocks : []) {
        if (!potential.includes(b.blocker) || !atks.includes(b.attacker) || b.attacker.blockedBy.includes(b.blocker) || atks.filter(attacker => attacker.blockedBy.includes(b.blocker)).length >= this.blockerCapacity(b.blocker) || !this.canBlock(b.blocker, b.attacker) || b.attacker.blockedBy.length >= this.blockerBounds(b.attacker).max) continue;
        b.blocker.blocking ||= b.attacker.iid;
        b.attacker.blockedBy.push(b.blocker);
      }
      // Printed blocking requirements (CR 509.1c): the declaration must fulfil
      // the maximum possible number of them, so any the defending player left
      // unfulfilled are completed here. A blocker that is already fulfilling
      // another requirement is never taken away to fulfil this one, and a
      // requirement that could only be met by breaking a restriction (menace
      // with a single available blocker) is not met at all.
      const requiredAttacker = attacker => !!(attacker && attacker.cur && (attacker.cur.lure || attacker.cur.mustBeBlocked));
      for (const attacker of atks) {
        if (!requiredAttacker(attacker)) continue;
        const free = potential.filter(blocker => !attacker.blockedBy.includes(blocker) &&
          (atks.filter(other => other.blockedBy.includes(blocker)).length < this.blockerCapacity(blocker) || !requiredAttacker(atks.find(other => other.iid === blocker.blocking))) &&
          this.canBlock(blocker, attacker));
        const {min: minimum, max: maximum} = this.blockerBounds(attacker);
        const wanted = attacker.cur.lure ? free
          : free.slice(0, Math.max(0, minimum - attacker.blockedBy.length));
        wanted.splice(Math.max(0, maximum - attacker.blockedBy.length));
        if (attacker.blockedBy.length + wanted.length < minimum) continue;
        for (const blocker of wanted) {
          if (blocker.blocking && atks.filter(other => other.blockedBy.includes(blocker)).length >= this.blockerCapacity(blocker)) {
            const previous = atks.find(other => other.iid === blocker.blocking);
            if (previous) previous.blockedBy = previous.blockedBy.filter(other => other !== blocker);
          }
          blocker.blocking ||= attacker.iid;
          attacker.blockedBy.push(blocker);
          this.lg(`${blocker.name} must block ${attacker.name}.`);
        }
      }
      this.pruneBlockDeclaration(atks);
      this.completeRequiredBlocks(atks, potential);
      if (MTG.OracleV83?.payBlockCosts) await MTG.OracleV83.payBlockCosts(this,atks,dp);
      if (MTG.OracleV20Permanents?.payBlockTaxes) await MTG.OracleV20Permanents.payBlockTaxes(this, atks, dp);
      else if (this.c13PayBlockTaxes) await this.c13PayBlockTaxes(atks, dp);
      this.pruneBlockDeclaration(atks);
      MTG.OracleBandingV89?.expandBlocks(this,atks);
      // CR 509.1h: jednom blokiran — uvijek blokiran. Ostaje blokiran i ako mu
      // svi blokeri kasnije nestanu (ubijeni first strikeom, bounceovani…),
      // pa u tom slučaju ne nanosi štetu igraču (osim ako ima trample).
      for (const a of atks) if (a.blockedBy.length) a.wasBlocked = true;
    }
    for (const a of this.combat.attackers) {
      if (a.blockedBy.length) this.lg(`🛡️ ${a.name} blocked by: ${a.blockedBy.map(b => b.name).join(', ')}.`, 'block');
    }
    const reachBlockedFlying = this.combat.attackers.some(attacker => !attacker.faceDown && attacker.kw('flying') &&
      attacker.blockedBy.some(blocker => !blocker.faceDown && blocker.kw('reach')));
    this.note('combat', {kind: 'blockersDeclared',
      blocks: this.combat.attackers.flatMap(attacker => attacker.blockedBy.map(blocker => ({card: blocker, target: attacker}))),
      audioFacts: {keywords: reachBlockedFlying ? ['reach'] : []}});
    if (this.combat.attackers.some(a => a.blockedBy.length)) await this.pace(900);
    // REFLEKTOR: bot je blokirao TVOJE napadače
    {
      const hu = this.human();
      if (hu) {
        const mine = this.combat.attackers.filter(a => a.ctrl === hu && a.blockedBy.length);
        if (mine.length) {
          await this.spotlight(
            `🛡️ Botovi blokiraju tvoj napad: ${mine.map(a => `${a.name} ← ${a.blockedBy.map(b => b.name).join(' + ')}`).slice(0, 3).join(' · ')}`,
            { kind: 'warn', ms: 1700 });
        }
      }
    }
    const oracleBlockedBatchV69={};
    for (const a of this.combat.attackers) {
      for (const b of a.blockedBy) {
        await this.emit('blocks', { blocker: b, attacker: a });
        await this.emit('becomesBlockedByCreature', { attacker: a, blocker: b, blockers: a.blockedBy });
      }
      if (a.blockedBy.length) await this.emit('becomesBlocked', { attacker: a, blockers: a.blockedBy,oracleBatch:oracleBlockedBatchV69 });
    }
    await this.emit('blockersDeclared', { player: p, attackers: this.combat.attackers });
    await this.flushTriggers();
    await this.priorityRound(p);
    if (this.gameOver || !this.combat) { this.combat = null; return; }

    // damage: first strike round then normal
    const anyFS = this.combat.attackers.some(c => c.kw('first strike') || c.kw('double strike')) ||
      this.combat.attackers.some(a => a.blockedBy.some(b => b.kw('first strike') || b.kw('double strike')));
    if (anyFS) {
      await this.combatDamage(p, 'first');
      await this.checkSBA();
      await this.flushTriggers();
      await this.priorityRound(p);
      if (this.gameOver || !this.combat) { this.combat = null; return; }
    }
    await this.combatDamage(p, 'normal');
    await this.checkSBA();
    await this.flushTriggers();
    await this.priorityRound(p);

    // end of combat
    if(this.combat)await this.endCombatStep(p);
  };

  // CR 511: end of combat korak. Poziva se i kad borbe nije ni bilo, jer
  // "at end of combat" odgođeni efekti moraju okinuti u svakom slučaju.
  G.endCombatStep = async function (p) {
    p.turnState.reachedCombatDamageDeadline = true;
    this.step = 'endCombat';
    await this.emit('endCombat', { player: p });
    // myriad tokens exile
    for (const c of this.bf()) {
      if (c.meta && c.meta.exileEndCombat && !MTG.WLM?.protectedToken(this,c,c.owner)) await this.exileCard(c);
    }
    await this.flushTriggers();
    if (!this.gameOver) await this.priorityRound(p);   // CR 511.3
    this.delayed = this.delayed.filter(effect => effect.expires !== 'combat');
    this.untilEffects=this.untilEffects.filter(effect=>effect.expires!=='combat');
    this.recalc();await this.checkSBA();await this.flushTriggers();
    if(this.stack.length&&!this.gameOver)await this.priorityRound(p);
    for (const c of this.bf()) { c.attacking = null; c.blocking = null; c.blockedBy = []; c.wasBlocked = false; c.meta._dealtFirstStrike = false; }
    this.combat = null;
    this.recalc();
    this.step = '';
    if (this.diplomacyAfterCombat) this.diplomacyAfterCombat(p);
  };

  G.canAttackAtAll = function (c) {
    if(c.is('Battle')||c.cur.cantAttack)return false;
    if (c.kw('defender')) {
      if (c.meta.canAttackDefender || c.cur.defenderCanAttack) return true;
      if (c.def.canAttackRevenge && !c.cur.abilitiesDisabled &&
        c.ctrl.opponents(this).some(player => (player.c1719PreviousTurnAttacks || []).includes(c.ctrl.idx))) return true;
      return false;
    }
    return true;
  };

  // Zajednički rules validator za UI, live combat i AI generator. AI ne
  // duplira Ghostly Prison/Queen Mother/card-specific zabrane.
  G.canAttackTarget = function (c, target) {
    const legalWithoutSpecificAttack = candidate => {
      if (!c || !candidate || c.ctrl === candidate || candidate.lost) return false;
      const defender = MTG.defendingPlayerV92(candidate);
      if (!defender || defender === c.ctrl || defender.lost) return false;
      if (!(candidate instanceof MTG.Player) && !(candidate instanceof MTG.CardInst && (candidate.is('Planeswalker')||candidate.is('Battle')) && candidate.zone === 'battlefield' && !candidate.phasedOut)) return false;
      if(candidate instanceof MTG.CardInst&&candidate.cur.oracleCannotBeAttackedV67)return false;
      // Weathered Sentinels ignores defender only when attacking one of the
      // actual players that attacked its controller during their last turn.
      if (c.kw('defender') && !c.meta.canAttackDefender && !c.cur.defenderCanAttack &&
          !c.cur?.abilitiesDisabled && c.def.canAttackRevenge &&
          (!(candidate instanceof MTG.Player) ||
           !(candidate.c1719PreviousTurnAttacks || []).includes(c.ctrl.idx))) return false;
      if (!c.cur?.abilitiesDisabled && c.def.attackTargetRestriction && !c.def.attackTargetRestriction(this, c, candidate)) return false;
      if(c.cur.attackRestrictions?.some(rule=>!rule(this,candidate)))return false;
      for (const e of this.untilEffects) {
        if (candidate instanceof MTG.Player && e.kind === 'cantAttackPlayer' && e.who === c.ctrl && e.notPlayer === defender) return false;
        if (candidate instanceof MTG.Player && e.kind === 'cantAttackPlayerCard' && e.iid === c.iid && e.notPlayer === defender &&
          (e.timestamp === undefined || e.timestamp === c.timestamp) &&
          (!e.grantedAbility || !c.cur.abilitiesDisabled ||
            (e.oracleLayerTimestamp ?? -Infinity) >= (c.cur.oracleAbilityLossTimestamp ?? Infinity)) &&
          (!e.whileCounter || (c.counters[e.whileCounter] || 0) > 0)) return false;
      }
      if (candidate instanceof MTG.Player) for (const permanent of this.bf()) {
        if (!permanent.cur?.abilitiesDisabled && permanent.ctrl === defender && permanent.def.protectsController && permanent.def.protectsController(this, permanent, c, defender)) return false;
      }
      return true;
    };
    if (!legalWithoutSpecificAttack(target)) return false;
    const forcedPlayers = [c.meta && c.meta.mustAttackPlayer,
      ...this.untilEffects.filter(e => e.kind === 'mustAttackPlayerCard' && e.iid === c.iid &&
        (e.combat === undefined || e.combat === this.afcCombatId) &&
        (e.timestamp === undefined || e.timestamp === c.timestamp) &&
        (e.zoneVersion === undefined || e.zoneVersion === c.zoneVersion)).map(e => e.targetPlayer)]
      .filter(player => player && !player.lost && legalWithoutSpecificAttack(player));
    if (forcedPlayers.length) {
      const counts = new Map();
      for (const player of forcedPlayers) counts.set(player, (counts.get(player) || 0) + 1);
      if ((counts.get(target) || 0) < Math.max(...counts.values())) return false;
    }
    return true;
  };

  G.legalAttackTargets = function (c) {
    const players = c.ctrl.opponents(this);
    const planeswalkers = this.bf().filter(card => card.is('Planeswalker')&&card.ctrl!==c.ctrl||card.is('Battle')&&card.protector!==c.ctrl);
    return players.concat(planeswalkers).filter(target => this.canAttackTarget(c, target));
  };

  G.attackTargetIsFree = function (card, target) {
    return this.c21AttackTax(card, target) === 0 && !(this.bomAnnexTax?.(card, target) || 0);
  };

  // Goad zahtijeva napad na drugog IGRAČA ako je to moguće; planeswalker
  // goadera nije prečica za ispunjavanje tog zahtjeva.
  G.legalDeclarationAttackTargets = function (c) {
    const targets = this.legalAttackTargets(c);
    const starter=MTG.StarterCombat?.targets(this,c,targets);if(starter)return starter;
    const encore=MTG.OracleV8Encore?.declarationTargets(this,c,targets);if(encore)return encore;
    if (!this.isForcedAttackOther(c)) return targets;
    const goaders = new Set(this.goadersOf(c).filter(player => player !== c.ctrl && !player.lost));
    for (const effect of this.untilEffects) {
      if (!effect.notPlayer || effect.notPlayer.lost) continue;
      if (effect.kind === 'mustAttack' && effect.who === c.ctrl ||
        effect.kind === 'goadCard' && effect.iid === c.iid &&
        (effect.zoneVersion === undefined || effect.zoneVersion === c.zoneVersion)) goaders.add(effect.notPlayer);
    }
    // Declining a tax may leave only the goader as a free defender. Compare
    // every goad requirement against what can be fulfilled without paying,
    // retaining tied defenders and voluntary paid attacks that do at least as well.
    const score = target => target instanceof MTG.Player ? [...goaders].filter(player => target !== player).length : 0;
    const free = targets.filter(target => this.attackTargetIsFree(c, target));
    const maximumFree = Math.max(0, ...free.map(score));
    return targets.filter(target => score(target) >= maximumFree);
  };

  // Goad se u ovom kodu bilježi na tri načina: untilEffects (E.goad), trajni
  // meta.goadedBy (jednokratni efekti) i cur.goadedBy koji statik opreme obnavlja
  // svakim recalcom (pa nestane čim se oprema skine). Svi se čitaju kroz ovo.
  G.goadersOf = function (c) {
    const out = [];
    if (c.meta && c.meta.goadedBy) out.push(...c.meta.goadedBy);
    if (c.cur && c.cur.goadedBy) out.push(...c.cur.goadedBy);
    return out.filter(Boolean);
  };

  G.isForcedToAttack = function (c) {
    return this.hasAttackRequirement(c) &&
      this.legalDeclarationAttackTargets(c).some(target => this.attackTargetIsFree(c, target));
  };
  G.hasAttackRequirement = function (c) {
    if(MTG.StarterCombat?.forced(this,c))return true;
    if(MTG.OracleV8Encore?.forced(this,c))return true;
    if (c.cur && c.cur.mustAttack) return true;
    if (c.def.mustAttack && !(c.cur && c.cur.abilitiesDisabled)) return true;
    if (c.meta && c.meta.mustAttackTurn === this.turnNo) return true;
    if (c.meta && c.meta.mustAttackPlayer && this.canAttackTarget(c, c.meta.mustAttackPlayer)) return true;
    if (this.goadersOf(c).length) return true;
    for (const e of this.untilEffects) {
      if (e.kind === 'mustAttack' && e.who === c.ctrl) return true;
      if (e.kind === 'mustAttackPlayerCard' && e.iid === c.iid &&
        (e.combat === undefined || e.combat === this.afcCombatId) &&
        (e.timestamp === undefined || e.timestamp === c.timestamp) && (e.zoneVersion === undefined || e.zoneVersion === c.zoneVersion) && e.targetPlayer &&
        this.canAttackTarget(c, e.targetPlayer)) return true;
      if (e.kind === 'goadCard' && e.iid === c.iid && (e.zoneVersion===undefined||e.zoneVersion===c.zoneVersion)) return true;
    }
    return false;
  };
  G.isGoaded = function (c) {
    if (this.goadersOf(c).length) return true;
    return this.untilEffects.some(e => e.kind === 'goadCard' && e.iid === c.iid && (e.zoneVersion===undefined||e.zoneVersion===c.zoneVersion));
  };
  G.isForcedAttackOther = function (c) {
    for (const e of this.untilEffects) {
      if (e.kind === 'mustAttack' && e.who === c.ctrl && e.notPlayer) return true;
      if (e.kind === 'goadCard' && e.iid === c.iid && (e.zoneVersion===undefined||e.zoneVersion===c.zoneVersion) && e.notPlayer) return true;
    }
    // Bez ovoga su Impetus/Redemption Arc/Bloodthirsty Blade tjerali na napad,
    // ali NE i "napadni nekog drugog" — pa je goadano stvorenje često udaralo
    // baš onoga ko ga je nahuškao.
    if (this.goadersOf(c).some(x => x !== c.ctrl)) return true;
    return false;
  };
  G.forcedVictimException = function (c) {
    for (const e of this.untilEffects) {
      if (e.kind === 'mustAttack' && e.who === c.ctrl && e.notPlayer) return e.notPlayer;
      if (e.kind === 'goadCard' && e.iid === c.iid && (e.zoneVersion===undefined||e.zoneVersion===c.zoneVersion) && e.notPlayer) return e.notPlayer;
    }
    const g = this.goadersOf(c).find(x => x !== c.ctrl && !x.lost);
    return g || null;
  };

  G.canBlock = function (blocker, attacker) {
    if (blocker.is('Battle')) return false;
    const bounds = this.blockerBounds(attacker);
    if (bounds.min > bounds.max) return false;
    if (blocker.tapped && !blocker.cur.tappedCanBlockV43 || blocker.cur.cantBlock) return false;
    if(blocker.cur.cantBlockCreature?.(this,attacker))return false;
    if (blocker.cur.blockOnlyFlying && !attacker.kw('flying')) return false;
    if (this.isProtectedFrom(attacker, blocker)) return false;
    if (attacker.kw('flying') && !(blocker.kw('flying') || blocker.kw('reach') || blocker.cur.oracleBlockingPermissionV19==='dragon-reach'&&attacker.hasSub('Dragon'))) return false;
    if (attacker.kw('shadow') !== blocker.kw('shadow') && !(attacker.kw('shadow')&&blocker.cur.oracleBlockingPermissionV19==='shadow')) return false;
    if (attacker.kw('horsemanship') && !blocker.kw('horsemanship')) return false;
    if (attacker.kw('fear') && !(blocker.is('Artifact') || blocker.colors.includes('B'))) return false;
    if (attacker.kw('intimidate') && !(blocker.is('Artifact') || blocker.colors.some(color => attacker.colors.includes(color)))) return false;
    if (attacker.kw('skulk') && blocker.power > attacker.power) return false;
    if (attacker.cur.unblockable) return false;
    for (const landType of ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']) {
      const keyword=landType.toLowerCase()+'walk';
      if ((MTG.oracleLandwalkActiveV15?MTG.oracleLandwalkActiveV15(attacker,blocker,keyword):attacker.kw(keyword)) && this.lands(blocker.ctrl).some(land => land.hasSub(landType))) return false;
    }
    // Only these sources modify other creatures' blocking permissions.
    // Keep control, power and ability loss live for each pair.
    for (const c of this.bfWithDef('sidarKondo', 'blockRestriction')) {
      if (c.cur?.abilitiesDisabled) continue;
      if (c.def.sidarKondo && c.ctrl === attacker.ctrl && attacker.power <= 2 &&
        !(blocker.kw('flying') || blocker.kw('reach'))) return false;
      if (c.def.blockRestriction && !c.def.blockRestriction(this, blocker, attacker, c)) return false;
    }
    if (attacker.cur.cantBeBlockedBy && attacker.cur.cantBeBlockedBy(this, blocker)) return false;
    return true;
  };

  G.blockerCapacity = function (blocker) {
    return blocker.cur.blockAnyNumber ? Infinity : 1 + (blocker.cur.additionalBlocks || 0);
  };
  G.assignBlockerDamage = function (blocker, attackers, amount, stats = card => ({toughness: this.lethalDamageThreshold(card), damage: card.damage})) {
    const ordered = [...new Set(attackers)].sort((a, b) => stats(a).toughness - stats(a).damage - stats(b).toughness + stats(b).damage || a.iid - b.iid);
    const assigned = []; let remaining = Math.max(0, amount);
    for (const [index, attacker] of ordered.entries()) {
      const lethal = Math.max(0, stats(attacker).toughness - stats(attacker).damage), needed = blocker.kw('deathtouch') ? Math.min(1, lethal) : lethal;
      const n = index === ordered.length - 1 ? remaining : Math.min(remaining, needed);
      if (n > 0) assigned.push({attacker, n}); remaining -= n; if (!remaining) break;
    }
    return assigned;
  };
  G.blockerBounds = function (attacker) {
    return {min: Math.max(attacker.kw('menace') ? 2 : 1, attacker.cur.minBlockers || 1), max: attacker.cur.maxBlockers ?? Infinity};
  };
  G.attackGroupLegal = function (cards) {
    return cards.every(card => (card.cur.attackGroupRestrictions || []).every(test => test(cards)));
  };
  G.pruneAttackCompanions = function (cards) {
    let invalid;
    while ((invalid = cards.find(card => !(card.cur.attackGroupRestrictions || []).every(test => test(cards))))) {
      invalid.attacking = null; cards.splice(cards.indexOf(invalid), 1);
    }
    return cards;
  };
  G.completeAttackCompanions = function (cards, eligible, forced) {
    if (!cards.some(card => card.cur.attackGroupRestrictions?.length)) return;
    const free = eligible.filter(card => this.legalDeclarationAttackTargets(card).some(target => this.c21AttackTax(card,target)===0&&!(this.bomAnnexTax?.(card,target)||0)));
    // Pruning a maximal candidate set reaches the greatest legal fixed point:
    // every supported companion predicate is monotone under adding creatures.
    const viable = free.slice();
    let changed;
    do {changed = false; for (let i = viable.length - 1; i >= 0; i--) if (!(viable[i].cur.attackGroupRestrictions || []).every(test => test(viable))) {viable.splice(i, 1); changed = true;}} while (changed);
    const required = cards.filter(card => forced.includes(card));
    if (!required.length || required.every(card => (card.cur.attackGroupRestrictions || []).every(test => test(cards)))) return;
    const additions = viable.filter(card => !cards.includes(card));
    const proposal = cards.concat(additions);
    if (!this.attackGroupLegal(proposal)) return;
    // Remove unnecessary companions without losing any fulfilled requirement.
    for (const card of additions.slice().reverse()) {
      const reduced = proposal.filter(other => other !== card);
      if (this.attackGroupLegal(reduced)) proposal.splice(proposal.indexOf(card), 1);
    }
    for (const card of proposal) if (!cards.includes(card)) {
      card.attacking = this.legalDeclarationAttackTargets(card).find(target => this.c21AttackTax(card,target)===0&&!(this.bomAnnexTax?.(card,target)||0));
      cards.push(card);
    }
  };
  G.blockDeclarationLegal = function (attackers, assignments) {
    const blockers = assignments.map(pair => pair.blocker);
    if (new Set(assignments.map(pair => pair.blocker.iid + ':' + pair.attacker.iid)).size !== assignments.length) return false;
    if (blockers.some(blocker => blockers.filter(card => card === blocker).length > this.blockerCapacity(blocker))) return false;
    if (assignments.some(pair => !attackers.includes(pair.attacker) || !this.canBlock(pair.blocker, pair.attacker))) return false;
    if (blockers.some(card => !(card.cur.blockGroupRestrictions || []).every(test => test(blockers)))) return false;
    return attackers.every(attacker => {const n = assignments.filter(pair => pair.attacker === attacker).length, bounds = this.blockerBounds(attacker); return !n || n >= bounds.min && n <= bounds.max;});
  };
  G.pruneBlockDeclaration = function (attackers) {
    const original = new Set(attackers.flatMap(card => card.blockedBy));
    let changed;
    do {
      changed = false;
      for (const attacker of attackers) {
        const {min, max} = this.blockerBounds(attacker), blockers = attackers.flatMap(card => card.blockedBy);
        const invalid = attacker.blockedBy.filter(card => !(card.cur.blockGroupRestrictions || []).every(test => test(blockers)));
        for (const card of invalid) {card.blocking = null; attacker.blockedBy = attacker.blockedBy.filter(other => other !== card); changed = true;}
        if (attacker.blockedBy.length && (attacker.blockedBy.length < min || attacker.blockedBy.length > max)) {
          if (attacker.kw('menace') && attacker.blockedBy.length === 1) this.lg(`${attacker.name} has menace — one blocker is not enough.`);
          else this.lg(`${attacker.name}: the chosen number of blockers is not legal.`);
          for (const card of attacker.blockedBy) card.blocking = null;
          attacker.blockedBy = []; changed = true;
        }
      }
    } while (changed);
    for (const blocker of original) blocker.blocking = attackers.find(attacker => attacker.blockedBy.includes(blocker))?.iid || null;
  };
  G.completeRequiredBlocks = function (attackers, potential) {
    // The ordinary path remains cheap. Only declarations with the new group
    // restrictions and an actual blocking requirement need this exact search.
    const extra = MTG.OracleV8CombatRestrictions;
    const extraRequirements = potential.some(card => extra?.hasRequirements(card));
    const blockingSubtype=attacker=>attacker.cur.oracleRequireBlockingSubtypeV67|| (attacker.cur.wlmDalekBlock?'Dalek':null);
    const dalekRequirements=attackers.filter(card=>blockingSubtype(card));
    if (!dalekRequirements.length && !extraRequirements && (!attackers.some(card => card.cur.lure || card.cur.mustBeBlocked) ||
        !attackers.some(card => card.cur.minBlockers || card.cur.maxBlockers) && !potential.some(card => card.cur.blockGroupRestrictions?.length || this.blockerCapacity(card) > 1))) return;
    const candidates = potential.filter(blocker => attackers.some(attacker => this.canBlock(blocker, attacker)));
    const legal = new Map(candidates.map(blocker => [blocker, attackers.filter(attacker => this.canBlock(blocker, attacker))]));
    const extraScore = assignments => extraRequirements ? extra.score(potential, assignments) : 0;
    const extraUpper = blockers => extraRequirements ? blockers.reduce((n, blocker) => n + extra.upper(blocker, legal.get(blocker), this.blockerCapacity(blocker)), 0) : 0;
    const dalekScore=assignments=>dalekRequirements.filter(attacker=>assignments.some(pair=>pair.attacker===attacker&&pair.blocker.hasSub(blockingSubtype(attacker)))).length;
    const dalekUpper=dalekRequirements.filter(attacker=>candidates.some(blocker=>blocker.hasSub(blockingSubtype(attacker))&&legal.get(blocker).includes(attacker))).length;
    const score = assignments => assignments.filter(pair => pair.attacker.cur.lure).length + attackers.filter(attacker => attacker.cur.mustBeBlocked && assignments.some(pair => pair.attacker === attacker)).length + extraScore(assignments) + dalekScore(assignments);
    let best = attackers.flatMap(attacker => attacker.blockedBy.map(blocker => ({blocker, attacker}))), bestScore = score(best);
    const lureCapacity = blocker => Math.min(this.blockerCapacity(blocker), legal.get(blocker).filter(attacker => attacker.cur.lure).length);
    const upper = candidates.reduce((sum, blocker) => sum + lureCapacity(blocker), 0) + attackers.filter(attacker => attacker.cur.mustBeBlocked && candidates.filter(blocker => legal.get(blocker).includes(attacker)).length >= this.blockerBounds(attacker).min).length + extraUpper(candidates) + dalekUpper;
    if (bestScore >= upper) return;
    // Each candidate has its current number of blocking slots. A bound on the
    // remaining requirements prunes branches as soon as they cannot improve
    // the best legal declaration. Ties retain the controller's chosen blocks.
    candidates.sort((a, b) => Number(legal.get(b).some(card => card.cur.lure)) - Number(legal.get(a).some(card => card.cur.lure)) || a.iid - b.iid);
    const chosen = [], counts = new Map();
    const visit = index => {
      if (bestScore >= upper) return;
      const remaining = candidates.slice(index);
      const bound = chosen.filter(pair => pair.attacker.cur.lure).length + remaining.reduce((sum, blocker) => sum + lureCapacity(blocker), 0) + attackers.filter(attacker => attacker.cur.mustBeBlocked && ((counts.get(attacker) || 0) + remaining.filter(blocker => legal.get(blocker).includes(attacker)).length >= this.blockerBounds(attacker).min)).length + extraScore(chosen) + extraUpper(remaining) + dalekUpper;
      if (bound <= bestScore) return;
      if (index === candidates.length) {
        if (!this.blockDeclarationLegal(attackers, chosen)) return;
        const value = score(chosen); if (value > bestScore) {best = chosen.slice(); bestScore = value;}
        return;
      }
      const blocker = candidates[index], preferred = best.find(pair => pair.blocker === blocker)?.attacker;
      const choices = legal.get(blocker).slice().sort((a, b) => Number(b === preferred) - Number(a === preferred) || Number(!!b.cur.lure) - Number(!!a.cur.lure));
      const choose = (position, used) => {
        if (bestScore >= upper) return;
        if (position === choices.length || used === this.blockerCapacity(blocker)) {visit(index + 1); return;}
        const attacker = choices[position], n = counts.get(attacker) || 0;
        if (n < this.blockerBounds(attacker).max) {
          counts.set(attacker, n + 1); chosen.push({blocker, attacker}); choose(position + 1, used + 1); chosen.pop(); counts.set(attacker, n);
        }
        choose(position + 1, used);
      };
      choose(0, 0);
    };
    visit(0);
    for (const blocker of potential) blocker.blocking = null;
    for (const attacker of attackers) attacker.blockedBy = [];
    for (const {blocker, attacker} of best) {blocker.blocking ||= attacker.iid; attacker.blockedBy.push(blocker);}
  };

  G.dmgAmount = function (c, step) {
    if(this.untilEffects.some(effect=>effect.kind==='oracleNoCombatAssignmentV19'&&effect.iid===c.iid&&effect.zoneVersion===c.zoneVersion))return 0;
    const ds = c.kw('double strike');
    const fs = c.kw('first strike');
    if (step === 'first' && !(fs || ds)) return 0;
    // CR 510.4: normal damage includes creatures without first/double strike
    // when the first step began, plus creatures that currently have double
    // strike. Gaining first strike after that step does not lose normal damage.
    if (step === 'normal' && !ds && c.meta._dealtFirstStrike) return 0;
    let byT = c.cur.assignByToughness || MTG.OracleV8CombatRestrictions?.usesToughness(c);
    // "during your turn" toughness assignment (Baldin, Felothar own-ctrl)
    const sources = this._toughnessCombatSources || this.bf();
    for (const b of sources) {
      if (b.zone !== 'battlefield' || b.phasedOut || b.cur?.abilitiesDisabled) continue;
      if (b.def.toughnessCombatAll && this.turnPlayer === b.ctrl) byT = true;
      if (b.def.toughnessCombatYours && b.ctrl === c.ctrl) byT = true;
    }
    return Math.max(0, byT ? c.cur.toughness : c.cur.power);
  };

  G.combatDamage = async function (p, stepKind) {
    p.turnState.reachedCombatDamageDeadline = true;
    this.step = stepKind === 'first' ? 'firstStrike' : 'damage';
    const cmb = this.combat;
    if (!cmb) return;
    // CR 510.4: eligibility in the first step, including zero-power creatures
    // and creatures forbidden to assign damage, determines the second step.
    // The compatibility flag therefore records participation, not positive
    // damage. A later pump cannot give a first striker another damage step.
    if (stepKind === 'first') {
      const participants = [...new Set(cmb.attackers.flatMap(attacker =>
        attacker.zone === 'battlefield' && attacker.attacking !== null
          ? [attacker, ...attacker.blockedBy.filter(blocker => blocker.zone === 'battlefield')]
          : []))];
      for (const card of participants) if (card.kw('first strike') || card.kw('double strike')) card.meta._dealtFirstStrike = true;
    }
    // CR 510.1/510.2: prvo se SVA borbena šteta rasporedi (dok su svi učesnici
    // još na stolu), pa se tek onda nanese ODJEDNOM. Bez toga bloker koji pogine
    // od napadača nikad ne uzvrati — blokiranje nikad ne bi bilo trade.
    const plan = [];   // {src, target, n, toPlayer}
    const playerHits = new Map();
    const dealt = [];  // ko je stvarno rasporedio štetu u ovom koraku (CR 510.5)
    const blockedAttackers = new Map();
    // Illusionary Mask turns the creature up as it assigns damage. Looking up
    // potential damage for a table view or an AI decision leaves it face down.
    const damageToAssign = card => {
      const amount = this.dmgAmount(card, stepKind);
      if (amount > 0 && MTG.C13?.maskReveal?.(this, card)) return this.dmgAmount(card, stepKind);
      return amount;
    };
    for (const a of cmb.attackers.slice()) {
      if (a.zone !== 'battlefield' || a.attacking === null) continue;
      const amt = damageToAssign(a);
      if (amt > 0) dealt.push(a);
      const blockers = [...new Set(a.blockedBy.filter(b => b.zone === 'battlefield'))];
      for (const blocker of blockers) {if (!blockedAttackers.has(blocker)) blockedAttackers.set(blocker, []); blockedAttackers.get(blocker).push(a);}
      // A printed optional assignment changes only the attacker's damage:
      // blockers still assign their own simultaneous combat damage normally.
      const asUnblocked = await MTG.OracleV8CombatRestrictions?.assignUnblocked(this, a, blockers, amt);
      const specialAssignmentV89 = await MTG.OracleBandingV89?.specialAttackAssignment(this,a,blockers,amt);
      if (specialAssignmentV89) { plan.push(...specialAssignmentV89); continue; }
      // nikad blokiran → udara branioca/planeswalkera
      if (asUnblocked || !blockers.length && !a.wasBlocked) {
        if (amt > 0) {
          if(MTG.OracleBandingV89)plan.push(...MTG.OracleBandingV89.destinationAssignment(this,a,amt));
          else if (a.attacking instanceof MTG.Player) plan.push({ src: a, target: a.attacking, n: amt, toPlayer: true });
          else if (a.attacking && a.attacking.zone === 'battlefield') plan.push({ src: a, target: a.attacking, n: amt });
        }
        continue;
      }
      const bandAssignmentV89 = await MTG.OracleBandingV89?.damageAssignment(this,a,blockers,amt,{attacker:true});
      if (bandAssignmentV89) { plan.push(...bandAssignmentV89); continue; }
      const defensiveAssignment = await MTG.OracleV83?.defensiveAssignment?.(this,a,blockers,amt);
      if (defensiveAssignment) { plan.push(...defensiveAssignment); continue; }
      // CR 509.1h + 702.19c: blokiran je, ali su blokeri nestali. Bez tramplea
      // ne nanosi ništa; sa trampleom sve ide branioc.
      let rem = amt;
      if (blockers.length) {
        const ordered = blockers.slice().sort((x, y) => (this.lethalDamageThreshold(x) - x.damage) - (this.lethalDamageThreshold(y) - y.damage));
        for (let i = 0; i < ordered.length; i++) {
          const b = ordered[i];
          // CR 510.1c: lethal damage counts damage already marked this turn, so
          // a blocker that is already lethally damaged absorbs nothing more.
          const remainingLethal = Math.max(0, this.lethalDamageThreshold(b) - b.damage);
          const lethal = a.kw('deathtouch') ? Math.min(1, remainingLethal) : remainingLethal;
          let assign = (i === ordered.length - 1 && !a.kw('trample')) ? rem : Math.min(rem, lethal);
          if (a.kw('trample')) assign = Math.min(rem, lethal);
          if (assign > 0) plan.push({ src: a, target: b, n: assign });
          rem -= assign;
          if (rem <= 0) break;
        }
      }
      if (rem > 0 && a.kw('trample')) {
        const overflow = MTG.OracleBandingV89 ? MTG.OracleBandingV89.destinationAssignment(this,a,rem)
          : a.attacking instanceof MTG.Player ? [{ src: a, target: a.attacking, n: rem, toPlayer: true }]
          : a.attacking && a.attacking.zone === 'battlefield' ? [{ src: a, target: a.attacking, n: rem }] : [];
        // Carry the assigned recipient through redirection. The damage event
        // reports trample only if positive damage actually reaches this target.
        for (const hit of overflow) plan.push({...hit, audioTrampleTarget: hit.target});
      }
    }
    // CR 510.1d: a creature blocking several attackers assigns its power once,
    // divided among them. All assignments precede all damage and SBAs.
    for (const [blocker, attacking] of blockedAttackers) {
      const amount = damageToAssign(blocker);
      if (amount <= 0) continue;
      dealt.push(blocker);
      const bandAssignmentV89 = await MTG.OracleBandingV89?.damageAssignment(this,blocker,attacking,amount);
      if (bandAssignmentV89) { plan.push(...bandAssignmentV89); continue; }
      for (const {attacker, n} of this.assignBlockerDamage(blocker, attacking, amount)) plan.push({src: blocker, target: attacker, n});
    }
    const striking = [...new Set(dealt)];
    if (striking.length) {
      if (stepKind === 'first') this.note('gameEffect', {
        kind: 'combatStrike', mode: 'firstStrike', cards: striking,
        doubleCards: striking.filter(card => card.kw('double strike')),
      });
      else {
        const doubleCards = striking.filter(card => card.kw('double strike') && card.meta._dealtFirstStrike);
        if (doubleCards.length) this.note('gameEffect', { kind: 'combatStrike', mode: 'doubleStrike', cards: doubleCards });
      }
    }
    // CR 510.2/120.4: source traits, lifelink and life loss belong to one
    // simultaneous event. Merely delaying SBAs would still let an earlier
    // loss change a later hit (Unlife) or hide simultaneous gains (Worship).
    const damageHits = plan.map((d, combatIndex) => {
      const audioKeywords = [];
      if (!d.src.faceDown) {
        if (d.src.kw('double strike') && (stepKind === 'first' || d.src.meta._dealtFirstStrike)) audioKeywords.push('double-strike');
        else if (stepKind === 'first' && d.src.kw('first strike')) audioKeywords.push('first-strike');
      }
      return {...d, opts: {
        combat: true, combatStep: stepKind, combatIndex, damageResults: [],
        audioKeywords, audioTrampleTarget: d.audioTrampleTarget,
      }};
    });
    // Presentation pacing only (paced games): show who fights whom before the
    // simultaneous damage, then keep the marked hits on screen before
    // state-based actions remove the dead. Assignment above is already fixed.
    if (plan.length) {
      this.note('gameEffect', {kind: 'combatClash', combatStep: stepKind, count: plan.length,
        // Only assigned strikes move. Preserve the complete pairings separately
        // for the recorded combat, including creatures that sat this step out.
        swings: plan.filter(hit => hit.n > 0).map(({src, target}) => ({card: src, target})),
        pairs: cmb.attackers.filter(a => a.zone === 'battlefield' && a.attacking !== null)
          .map(a => ({card: a, targets: a.blockedBy.filter(b => b.zone === 'battlefield'), target: a.attacking}))});
      await this.combatPace(700);
    }
    await this.damageBatch(damageHits, { combat: true, deferSBA: true, combatStep: stepKind });
    if (plan.length) await this.combatPace(450 + Math.min(plan.length, 6) * 110);
    // Redirection may send damage assigned to a creature to a player, or
    // divide one assignment. Combat triggers use the actual recipients.
    for (const d of damageHits) for (const result of d.opts.damageResults) {
      if (!(result.target instanceof MTG.Player) || !(result.amount > 0)) continue;
      const hits = playerHits.get(result.target) || [];
      const hit = hits.find(hit => hit.card === d.src);
      if (hit) hit.n += result.amount;
      else hits.push({ card: d.src, n: result.amount });
      playerHits.set(result.target, hits);
    }
    for (const [player, hits] of playerHits) {
      for (const hit of hits) {
        if(hit.card.commander||hit.card.hasSub('Assassin'))hit.card.ctrl.turnState.freerunningV9=this.turnNo;
        await this.emit('combatDamageToPlayer', { card: hit.card, player, n: hit.n, step: stepKind, firstThisTurn: this.recordCombatObjectEvent(hit.card, 'combatDamageToPlayer') === 1 });
      }
      await this.emit('combatDamageGroupToPlayer', {
        player, hits, cards: hits.map(hit => hit.card), step: stepKind,
      });
    }
    await this.checkSBA();
    await this.emit('combatDamageDone', { player: p, step: stepKind });
    await this.combatPace(600);
  };
  // Presentation pauses of a damage step on the table. The first one is the
  // time live combat (action-effects.js) has to charge before damage lands.
  G.combatPace = function (ms) { return this.pace(ms); };
})();
