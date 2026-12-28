// ===== oracle-catalog.js =====
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});

// Oracle batches are generated from Scryfall's Oracle Cards bulk feed.  The
// registry keeps three concerns together without confusing them:
//   1. exact Oracle/raw data used by the rules engine,
//   2. an explicit, auditable engine implementation marker, and
//   3. searchable metadata that can later power the deckbuilder.
(function () {
  const batches = MTG.ORACLE_BATCHES = MTG.ORACLE_BATCHES || [];
  const registeredNames = new Map();
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  const v20 = MTG.OracleV20 = MTG.OracleV20 || {handlers:[]};
  const subtypeBindingV16=source=>source?source.zoneVersion+':'+(source.meta?.oracleCopyState?.applied||0)+':'+source.def?.name:'';
  const chosenSubtypeV16=source=>source?.meta?.oracleChosenSubtypeBindingV16===subtypeBindingV16(source)?source.meta.oracleChosenSubtypeV16:null;
  const subtypeChoiceV16=(capture,source)=>capture&&Object.hasOwn(capture,'chosenSubtypeV16')?capture.chosenSubtypeV16:chosenSubtypeV16(source);
  MTG.oracleChosenSubtypeV16=chosenSubtypeV16;
  const bindChosenSubtypeV16=(node,choice)=>node?.kind==='chosen-subtype-v16'?(choice||'__no_chosen_type__'):Array.isArray(node)?node.map(child=>bindChosenSubtypeV16(child,choice)):node&&typeof node==='object'?Object.fromEntries(Object.entries(node).map(([key,value])=>[key,bindChosenSubtypeV16(value,choice)])):node;

  function sameBattlefieldSource(ctx) {
    return !!(ctx && ctx.src && ctx.g && ctx.src.zone === 'battlefield' &&
      ctx.g.bf().includes(ctx.src) &&
      (ctx.sourceZoneVersion === undefined || ctx.sourceZoneVersion === null ||
        ctx.src.zoneVersion === ctx.sourceZoneVersion));
  }

  function permanentSpec(what, prompt, aiGoal, constraints) {
    constraints = constraints || {};
    const kinds = what === 'creature or planeswalker' ? ['Creature', 'Planeswalker']
      : what === 'artifact or creature or planeswalker' ? ['Artifact','Creature','Planeswalker']
      : what === 'artifact or enchantment' ? ['Artifact', 'Enchantment']
        : what === 'artifact or creature' ? ['Artifact', 'Creature']
        : what === 'nonland permanent' ? ['nonland']
          : what === 'permanent' ? ['permanent']
            : [what.charAt(0).toUpperCase() + what.slice(1)];
    const spec = {
      what: 'permanent',
      prompt,
      filter: (game, card, controller) => card && card.zone === 'battlefield' && kinds.some(kind =>
        kind === 'permanent' ? true : kind === 'nonland' ? !card.is('Land') : card.is(kind)) &&
        (!constraints.controller || constraints.controller === 'any' ||
          constraints.controller === 'you' && card.ctrl === controller ||
          constraints.controller === 'opponent' && card.ctrl !== controller) &&
        (!constraints.attacking || !!card.attacking) &&
        (!constraints.blocking || !!card.blocking) &&
        (!constraints.attackingOrBlocking || !!card.attacking || !!card.blocking) &&
        (!constraints.tapped || !!card.tapped) &&
        (!constraints.stat || (constraints.comparison === 'less'
          ? Number(card[constraints.stat]) <= constraints.threshold
          : Number(card[constraints.stat]) >= constraints.threshold)),
    };
    if (aiGoal) spec.aiHint = { goal: aiGoal };
    return spec;
  }

  function damageSpec(what, amount) {
    const withAmount = spec => {
      spec.aiHint = Object.assign({}, spec.aiHint, { amount });
      return spec;
    };
    if (what === 'any target') return withAmount({ what: 'any', prompt: 'Damage target', aiHint: { goal: 'damage' } });
    if (what === 'target creature') return withAmount(permanentSpec('creature', 'Damage creature', 'damage'));
    if (what === 'target creature or planeswalker') return withAmount(permanentSpec('creature or planeswalker', 'Damage creature or planeswalker', 'damage'));
    if (what === 'target opponent') return withAmount({ what: 'opponent', prompt: 'Damage opponent', aiHint: { goal: 'damage' } });
    if (what === 'target player') return withAmount({ what: 'player', prompt: 'Damage player', aiHint: { goal: 'damage' } });
    if (what === 'target player or planeswalker') {
      return withAmount({
        what: 'any',
        prompt: 'Damage player or planeswalker',
        aiHint: { goal: 'damage' },
        filter: (game, target) => target instanceof MTG.Player || target && target.is && target.is('Planeswalker'),
      });
    }
    throw new Error('Unknown Oracle damage target class: ' + what);
  }

  function genericAmount(value, ctx, preserveNegative = false) {
    if(/-v(?:20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50|51|52|53|54|55|56|57|58|59|60|61|62|63|64|65|66|67|68|69|70|71|72|73|74|75|76|77|78|79|80|81|82|83|84|85|86|87|88|89|90|91|92|93|94|95|96|97)/.test(value?.kind||''))for(const handler of v20.handlers){const result=handler.amount?.(value,ctx,v20.helpers);if(result!==undefined)return result;}
    if(value?.kind==='product-v16')return genericAmount(value.left,ctx,preserveNegative)*genericAmount(value.right,ctx,preserveNegative);
    if(JSON.stringify(value)?.includes('"kind":"chosen-subtype-v16"'))return genericAmount(bindChosenSubtypeV16(value,subtypeChoiceV16(ctx.oracleSourceCapture,ctx.src)),ctx,preserveNegative);
    if(value?.kind==='result-count-v16')return Math.max(0,Number(ctx.oracleResultCountV16)||0);
    if(value?.kind==='result-stat-v18')return Math.max(0,Number(ctx.oracleResultRowV16?.view[value.stat])||0);
    if(value?.kind==='discarded-card-mv')return ctx._oracleDiscardedManaValue||0;
    if(value?.kind==='lowest-life-v14')return Math.min(...ctx.g.alivePlayers().map(player=>player.life));
    if(value?.kind==='cast-x-v14')return Math.max(0,Number(ctx.x)||0);
    if(value?.kind==='event-spell-mv-v10')return Math.max(0,Number(ctx.oracleSourceCapture?.eventSpellMvV10)||0);
    if(value?.kind==='event-mana-spent-v10')return Math.max(0,Number(ctx.oracleSourceCapture?.eventManaSpentV10)||0);
    if(value?.kind==='cast-mana-spent-v10')return Math.max(0,Number(ctx.oracleSourceCapture?.manaSpent??ctx.src?.castMeta?.manaSpent)||0);
    if(value?.kind==='difference-v10')return Math.max(0,genericAmount(value.left,ctx)-genericAmount(value.right,ctx));
    if(value?.kind==='source-devoured-v9')return ctx.oracleSourceCapture?.devouredV9??ctx.src?.meta?.oracleDevoured??0;
    if(value?.kind==='fraction-v9')return (value.round==='up'?Math.ceil:Math.floor)(genericAmount(value.value,ctx,preserveNegative)/value.denominator);
    if(value?.kind==='batch-amount-v9'){
      const capture=ctx.oracleSourceCapture,filter=capture?.batchFilterV9;
      if(!filter)return 0;
      if(filter.kind==='created-batch-v8')return (capture.batchTokensV9||[]).filter(row=>!filter.creature||row.snap.types.includes('Creature')).length;
      return (capture.batchEventsV9||[]).filter(row=>{
        if(row.event!==capture.batchEventV9||filter.another&&row.card===ctx.src)return false;
        if(filter.kind==='batch-discard-v8'&&filter.controller!=='any'&&(row.player===ctx.you)!==(filter.controller==='you'))return false;
        if(filter.kind==='filtered-sacrifice'&&row.player!==ctx.you)return false;
        const snap=row.snap,object={...snap,zone:filter.kind==='batch-discard-v8'?'graveyard':'battlefield',cur:{super:snap.def.super},is:type=>snap.types.includes(type),hasSub:type=>snap.subtypes.includes(type)||snap.def.changeling&&!snap.abilitiesDisabled,kw:keyword=>snap.kw.includes(keyword)};
        return genericTargetSpec(filter.target,[],0).filter(ctx.g,object,ctx.you,ctx.src);
      }).length;
    }
    // CR 107.1b: comparisons and effects setting a specific P/T use signed
    // values. Quantities such as damage, mana and ordinary +X/+X retain the
    // existing zero floor. The caller supplies that rules context explicitly.
    const statNumber=value=>preserveNegative?(Number(value)||0):Math.max(0,Number(value)||0);
    if(value?.kind==='counter-payment-v8')return MTG.OracleV8VariableCounterCosts.amount(ctx,value);
    if(value?.kind==='combat-attacked-opponents-v8')return MTG.OracleV8CombatRestrictions.attackedOpponents(ctx,value);
    if(value?.kind==='combat-blocker-count-v8')return MTG.OracleV8CombatRestrictions.blockerCount(ctx,value);
    if(value?.kind==='v8-target-permanent-count'){
      const saved=ctx._oracleTargetControllers?.[value.target]?.[0],card=saved?.subject||genericEffectSubjects(ctx,value.target)[0];
      const object=value.target==='self'&&!sameBattlefieldSource(ctx)?ctx.src?.battlefieldLKI?.get(ctx.sourceZoneVersion):saved&&card?.zoneVersion!==saved.zoneVersion?(card?.battlefieldLKI?.get(saved.zoneVersion)||saved.stats):card;
      return MTG.oracleV8PermanentCount(ctx.g,object,ctx.you,value.count)*(value.multiply??1);
    }

    if(value?.kind==='v8-permanent-count'){
      const source=sameBattlefieldSource(ctx)?ctx.src:ctx.data?.card===ctx.src&&ctx.data.snap?ctx.data.snap:ctx.src?.battlefieldLKI?.get(ctx.sourceZoneVersion);
      return MTG.oracleV8PermanentCount(ctx.g,source,ctx.you,value)*(value.multiply??1);
    }
    if(value?.kind==='payment-stat')return statNumber(ctx.oraclePaymentCapture?.cards?.[0]?.before?.[value.stat])*(value.multiply??1);
    if(value?.kind==='payment-count')return Math.max(0,Number(ctx.oraclePaymentCapture?.count)||0)*(value.multiply??1);
    if(value?.kind==='damage-dealt')return Math.max(0,Number(ctx._oracleDamageDealt)||0)*(value.multiply??1);
    if(value?.kind==='life-lost')return Math.max(0,Number(ctx._oracleLifeLost)||0)*(value.multiply??1);
    if(value?.kind==='destroyed-count')return Math.max(0,Number(ctx._oracleDestroyedCount)||0)*(value.multiply??1);
    if(value?.kind==='sacrificed-stat'){const snap=ctx.sacd?.[0]||ctx.sacdSelf||ctx.so?.oracleV4AdditionalCost?.sacrifices?.[0]?.snapshot||ctx.so?.sacdSnaps?.[0];return statNumber(snap?.[value.stat]);}
    if(value?.kind==='grave-source-power')return statNumber(ctx.graveyardSourcePower);
    if(value?.kind==='paid-colors'){
      if(ctx.so?.kind==='spell'&&ctx.so.isCopy)return 0;
      const paid=ctx.oracleSourceCapture?.paymentColorCounts||ctx.so?.paymentColorCounts||ctx.src.castMeta?.paymentColorCounts;
      return (paid?COLORS.filter(color=>(paid[color]||0)>0).length:new Set((ctx.src.castMeta?.paymentColors||[]).filter(color=>COLORS.includes(color))).size)*(value.multiply??1);
    }
    if(value?.kind==='source-counters'){
      const source=sameBattlefieldSource(ctx)?ctx.src:ctx.data?.card===ctx.src&&ctx.data.snap?ctx.data.snap:ctx.src?.battlefieldLKI?.get(ctx.sourceZoneVersion);
      return (source?.counters?.[value.counter]||0)*(value.multiply??1);
    }
    if(value?.kind==='target-stat'){
      const saved=ctx._oracleTargetControllers?.[value.target]?.[0],card=saved?.subject||genericEffectSubjects(ctx,value.target)[0];
      if(card?.kind==='spell'&&value.stat==='mv')return statNumber(saved?.stats.mv??ctx.g.stackSpellManaValue(card));
      const object=saved&&card?.zoneVersion!==saved.zoneVersion?(card?.battlefieldLKI?.get(saved.zoneVersion)||saved.stats):card;
      return statNumber(object?.[value.stat]);
    }
    if(value?.kind==='target-count'){
      const player=genericEffectSubjects(ctx,value.target)[0];
      return player instanceof MTG.Player?genericCount(ctx.g,ctx.src,player,value.count)*(value.multiply??1):0;
    }
    if(value?.kind==='signed')return value.sign*genericAmount(value.value,ctx,preserveNegative);
    if(value?.kind==='life-total')return ctx.you.life;
    if(value?.kind==='starting-life-v9')return value.half?Math.ceil((ctx.you.startingLife??40)/2):(ctx.you.startingLife??40);
    if(value?.kind==='coin-wins-v8')return (ctx.oracleCoinWins||0)*(value.multiply??1);
    if(['max-stat','died-count','devotion','party','turn-count','attacked-creature-count-v10','source-attachments','opponent-poison-total','opponent-count','creature-total-power','casting-live-count-v8','casting-turn-count-v8'].includes(value?.kind))return genericCount(ctx.g,ctx.src,ctx.you,value,preserveNegative)*(value.multiply??1);
    if(value?.kind==='paid-times')return Math.max(0,Number(ctx.oracleSourceCapture?.paidTimes??ctx.src.castMeta?.paidTimes)||0);
    if(value?.kind==='sum')return value.values.reduce((sum,item)=>sum+genericAmount(item,ctx,preserveNegative),0)*(value.multiply??1);
    if (['event-card-stat','event-card-counters'].includes(value?.kind)) {
      const card = ctx.oracleSourceCapture?.eventCard || ctx.data?.card;
      const source = ctx.oracleSourceCapture?.eventSnap || (ctx.data?.card===card?ctx.data?.snap:null) || (card?.zone === 'battlefield' && card.zoneVersion === ctx.eventCardZoneVersion
        ? card : card?.battlefieldLKI?.get(ctx.eventCardZoneVersion));
      return statNumber(value.kind==='event-card-counters'?source?.counters?.[value.counter]:source?.[value.stat])*(value.multiply??1);
    }
    if(['source-stat','explicit-source-stat'].includes(value?.kind)) {
      const version=ctx.sourceZoneVersion??ctx.src?.zoneVersion;
      // Delayed filters preserve their original controller with a facade.
      // Read current characteristics only from the captured incarnation;
      // a returned card must not replace that source's last-known power.
      const current=sameBattlefieldSource(ctx)?ctx.src:ctx.g?.bf().find(card=>card.iid===ctx.src?.iid&&card.zoneVersion===version);
      const source=current||(ctx.data?.card===ctx.src&&ctx.data.snap?ctx.data.snap:ctx.src?.battlefieldLKI?.get(version));
      return statNumber(source?.[value.stat]);
    }
    if(value?.kind==='event-amount')return Math.max(0,Number(ctx.oracleSourceCapture?.eventAmount??ctx.data?.n)||0);
    if (value && typeof value === 'object' && value.kind === 'count') {
      return genericCount(ctx.g,ctx.src,ctx.you,value) * (value.multiply ?? 1);
    }
    if (value !== 'X') return statNumber(value);
    const chosen = ctx && ctx.x !== undefined
      ? ctx.x
      : ctx && ctx.src && ctx.src.castMeta && ctx.src.castMeta.x;
    return Math.max(0, Number(chosen) || 0);
  }

  function genericTypeMatches(card, what, zone = card && card.zone) {
    if (!card || !card.is) return false;
    const normalized = String(what || 'card').toLowerCase()
      .replace(/^target\s+/, '').replace(/\s+card$/, '');
    if (normalized === 'card') return true;
    const isPermanentCard = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Land', 'Planeswalker']
      .some(type => card.is(type));
    if (normalized === 'permanent') return zone === 'battlefield'
      ? card.zone === 'battlefield' : isPermanentCard;
    if (normalized === 'nonland permanent') return zone === 'battlefield'
      ? card.zone === 'battlefield' && !card.is('Land')
      : isPermanentCard && !card.is('Land');
    if (normalized === 'artifact or enchantment') return card.is('Artifact') || card.is('Enchantment');
    if (normalized === 'artifact or creature') return card.is('Artifact') || card.is('Creature');
    if (normalized === 'artifact or land') return card.is('Artifact') || card.is('Land');
    if (normalized === 'creature or artifact') return card.is('Creature') || card.is('Artifact');
    if (normalized === 'enchantment or land') return card.is('Enchantment') || card.is('Land');
    if (normalized === 'creature or enchantment') return card.is('Creature') || card.is('Enchantment');
    if (normalized === 'creature or land') return card.is('Creature') || card.is('Land');
    if (normalized === 'basic land') return card.is('Land') && (card.def.super || []).includes('Basic');
    if (normalized === 'creature or planeswalker') return card.is('Creature') || card.is('Planeswalker');
    if (normalized === 'artifact or creature or planeswalker') return card.is('Artifact') || card.is('Creature') || card.is('Planeswalker');
    if (normalized === 'instant or sorcery') return card.is('Instant') || card.is('Sorcery');
    return card.is(normalized.charAt(0).toUpperCase() + normalized.slice(1));
  }

  function genericTargetHint(target, effects, index) {
    const flatten=rows=>rows.flatMap(row=>[row,...(row.hits||[]).map(hit=>({...hit,action:'damage'})),...flatten(row.effects||[]),...flatten(row.elseEffects||[])]);
    const onlyYou=spec=>spec.controller==='you'||!!spec.alternatives?.length&&spec.alternatives.every(onlyYou);
    if(flatten(effects||[]).some(effect=>effect.action==='delayed-objects-v8'&&effect.operation==='return'&&effect.capture.kind==='subjects'&&effect.capture.target===index))return {goal:onlyYou(target)?'protect':'bounce'};
    const matching = flatten(effects || []).filter(candidate => candidate.target === index || candidate.otherTarget === index || candidate.who === index || candidate.sourceTarget === index || candidate.redirectTarget === index || candidate.controllerPlayerV17?.target === index);
    if(matching.some(effect=>effect.action==='damage')&&matching.some(effect=>effect.action==='tap'))return {goal:'tap'};
    // A color clause is neutral by itself. In a Wisp, the actual pump/tap/
    // untap instruction determines whether the shared target is helped.
    const effect = matching.find(candidate => candidate.action === 'counter' && candidate.counter === 'stun') || matching.find(candidate => !['change-characteristics-v8', 'characteristics-v8', 'reveal-hand'].includes(candidate.action)) || matching[0];
    if (!effect) return null;
    if (effect.action === 'grant-protection' && effect.choose === 'color' && effect.chooser === 'you')
      return {goal: 'buff', untilEOT: true, protectionColor: true};
    for (const handler of v20.handlers) {
      const hint = handler.targetHint?.(effect, target, index);
      if (hint) return hint;
    }
    if(effect.action==='per-player-targets-v20')return genericTargetHint(target,effect.effects.map(child=>({...child,target:child.target==='per-player-subject-v20'?effect.target:child.target})),index);
    if(effect.action==='exchange-life-v18')return {goal:'exchange-life-v18',withYou:!!effect.withYou,drawLost:!!effect.drawLost,maximumDifference:effect.maximumDifference};
    if(effect.action==='give-control-v9')return {goal:effect.who===index?'donate-player-v9':'donate-card-v9'};
    if(effect.action==='exchange-control-v9')return {goal:effect.group?'exchange-control-v9':onlyYou(target)?'donate-card-v9':'steal'};
    if(effect.action==='next-draw-replacement-v8'&&effect.mode==='redirect')return {goal:'damage',oracleEffect:'draw-replacement'};
    if(effect.action==='role-token-v8')return {goal:effect.role==='Cursed'?'debuff':'buff'};
    if(effect.action==='same-name-group-v8')return {...genericTargetHint(target,[{...effect.effect,target:effect.target}],index),oracleNameGroup:effect};
    if(effect.action==='battlefield-group'&&typeof effect.target==='number'){
      const benefit=effect.operation==='untap'||effect.operation==='regenerate'||effect.operation==='pump'&&Number(effect.power||0)>=0&&Number(effect.toughness||0)>=0||effect.operation==='counter'&&!['-1/-1','stun'].includes(effect.counter);
      return {goal:benefit?'benefit':'damage',amount:effect.operation==='damage'?effect.n:0,oracleEffect:'player-scoped-group'};
    }
    if(effect.action==='prevent-all')return {goal:effect.direction==='by'?'debuff':'protect'};
    if(effect.action==='zone-select'&&typeof effect.who==='number')return {goal:effect.destination==='exile'?'damage':'benefit',amount:0,oracleEffect:'player-scoped-zone'};
    if(effect.action==='gain-control')return{goal:effect.controllerPlayerV17?'damage':'steal',...(effect.controllerPlayerV17?{amount:0}:{})};
    if(effect.action==='copy-counters-v8')return {goal:'buff'};
    if(effect.action==='move-counters-v8')return {goal:effect.target===index?'counterTransferRecipient':'counterTransferDonor',counterKind:effect.counter,counterN:effect.n,counterSourceTarget:effect.sourceTarget,counterRecipientSelf:effect.target==='self'};
    if(effect.action==='damage-rule-v20')return {goal:effect.redirectTarget===index?'damage':effect.sourceTarget===index?(effect.mode==='modify'?'buff':'debuff'):'buff'};
    if(effect.sourceTarget===index&&effect.target!==index)return {goal:'buff'};
    if(['copy-token','copy-token-v8'].includes(effect.action))return {goal:'copy'};
    if(effect.action==='become-copy-v8')return {goal:effect.otherTarget===index?'copy':'buff'};
    if (['grant-operation','choose-keyword','backup','earthbend-v10','explore'].includes(effect.action)) return {goal:'buff'};
    if (['animate','base-pt'].includes(effect.action)) return {goal:'oracleBasePT',oracleBasePTEffect:effect};
    if (effect.action === 'goad'||effect.action==='suspect') return {goal:effect.action};
    if(effect.action==='same-name-search-v8')return {goal:effect.prior==='counter'?'counter':effect.owner==='target-player'?'damage':effect.destination==='exile'?'removal':'recur',...(effect.owner==='target-player'?{amount:0}:effect.destination==='exile'?{removalKind:'exile'}:{})};
    if (effect.action === 'counter-spell') return {goal:'counter'};
    if (effect.action === 'fight') return {goal: effect.target===index?'buff':'removal'};
    if (effect.action === 'bite') return {goal: effect.target===index&&effect.otherTarget!==index?'buff':'damage'};
    if (effect.action === 'blink') return {goal: target.controller==='you'||effect.controller==='you'?'protect':'bounce'};
    if (effect.action === 'phase-out-v8') return {goal: target.controller === 'you' ? 'protect' : 'removal'};
    if (effect.action === 'move-to-library') return {goal: target.zone==='graveyard'?'recur':'bounce'};
    if (effect.action === 'linked-exile' || effect.action === 'linked-exile-until') return {goal:target.controller==='you'?'protect':'removal',removalKind:'exile'};
    if(effect.action==='airbend-v10')return {goal:target.controller==='you'?'protect':'removal',removalKind:'exile'};
    if (effect.action === 'destroy' || effect.action === 'exile') {
      return { goal: 'removal', removalKind: effect.action };
    }
    if (effect.action === 'damage' || effect.action === 'divided-damage-v8' || effect.action === 'lose-life') {
      return { goal: 'damage', amount: effect.n, n: effect.n };
    }
    if (effect.action === 'bounce') return { goal: target.controller === 'you' ? 'protect' : 'bounce' };
    if (effect.action === 'tap' || effect.action === 'untap') return { goal: effect.action };
    // Neither local-AI target scorer has a dedicated mill goal. Damage is the
    // closest hostile-player policy and, unlike the generic fallback, never
    // chooses the bot itself merely because its board has the highest threat.
    if (effect.action === 'mill') return { goal: 'damage', amount: 0, n: 0, oracleEffect: 'mill' };
    if (effect.action === 'discard' || effect.action==='reveal-hand-discard' || effect.action==='discard-filtered-v17') return { goal: 'discard', amount: effect.n };
    if (effect.action === 'move-to-hand') return { goal: 'recur' };
    if (effect.action === 'reanimate') return { goal: 'recur' };
    if (['regenerate', 'prevent-next', 'unblockable-until-eot', 'attach-source'].includes(effect.action)) return { goal: 'buff' };
    if(effect.action==='player-counter'&&effect.counter==='poison')return {goal:'damage',amount:effect.n};
    if(effect.action==='set-basic-land-types-v8')return {goal:effect.retain?'buff':'debuff'};
    if (effect.action === 'counter') {
      const harmful = effect.counter === '-1/-1' || effect.counter === 'stun';
      return { goal: harmful ? 'removal' : 'buff' };
    }
    if (effect.action === 'remove-counters-v8')return {goal:['-1/-1','stun'].includes(effect.counter)?'buff':'debuff'};
    if (effect.action === 'cant-block-until-eot') return { goal: 'debuff' };
    if (effect.action === 'pump') {
      const power = effect.power?.kind==='signed'?effect.power.sign*2:Number(effect.power||0);
      const toughness = effect.toughness?.kind==='signed'?effect.toughness.sign*2:Number(effect.toughness||0);
      const mixed = power > 0 && toughness < 0;
      const beneficial = power >= 0 && toughness >= 0;
      return {
        goal: mixed ? 'mixedPump' : beneficial ? 'buff' : 'debuff',
        power, toughness, keywords: (effect.keywords || []).slice(), untilEOT: !effect.duration?.startsWith('source-controlled'),
      };
    }
    return null;
  }

  function genericTargetSpec(target, effects = [], index, eventData) {
    if(target.groupV22){
      const {groupV22:rule,...plain}=target;
      const wrap=spec=>({...spec,oracleGroupRuleV22:rule,
        oracleGroupFilterV22:(game,cards)=>MTG.OracleV22Spells.groupFilter(rule,game,cards),
        oracleGroupRevalidateV22:(game,original,legal,identities)=>MTG.OracleV22Spells.groupRevalidate(rule,game,original,legal,identities),
        oracleGroupRetargetV22:(game,picks,identities,changed)=>MTG.OracleV22Spells.groupRetarget(rule,game,picks,identities,changed),
        oracleGroupPickV22:(game,ranked,min,max)=>MTG.OracleV22Spells.pickGroup(rule,game,ranked,min,max),
        ...(spec.bindOracleContext?{bindOracleContext:ctx=>wrap(spec.bindOracleContext(ctx))}:{})});
      return wrap(genericTargetSpec(plain,effects,index,eventData));
    }
    if(target.onePerPlayerV20){
      const {onePerPlayerV20,...plain}=target;
      const wrap=spec=>({...spec,min:0,count:Infinity,distinctCtrl:true,oracleControllerAtSelectionV20:true,
        ...(spec.bindOracleContext?{bindOracleContext:ctx=>wrap(spec.bindOracleContext(ctx))}:{})});
      return wrap(genericTargetSpec({...plain,controller:onePerPlayerV20==='opponents'?'opponent':'any'},effects,index,eventData));
    }
    if(target.lessEqualTargetV56){
      const {lessEqualTargetV56:rule,...plain}=target,spec=genericTargetSpec(plain,effects,index,eventData),prior=spec.dependentFilter;
      const bound=(g,c,previous,p,s)=>!!previous[rule.index]&&c[rule.stat]<=previous[rule.index][rule.stat]&&(!prior||prior(g,c,previous,p,s));
      spec.dependentFilter=bound;const bind=spec.bindOracleContext;if(bind)spec.bindOracleContext=ctx=>({...bind(ctx),dependentFilter:bound});return spec;
    }
    if(Number.isInteger(target.controlledByTargetV51)){
      const {controlledByTargetV51:previousIndex,...plain}=target,spec=genericTargetSpec(plain,effects,index,eventData),prior=spec.dependentFilter;
      const bound=(g,c,previous,y,s)=>c.ctrl===previous[previousIndex]&&(!prior||prior(g,c,previous,y,s));
      spec.dependentFilter=bound;const bind=spec.bindOracleContext;if(bind)spec.bindOracleContext=ctx=>({...bind(ctx),dependentFilter:bound});return spec;
    }
    if(Number.isInteger(target.attachedToTargetV57)){
      const {attachedToTargetV57:previousIndex,...plain}=target,spec=genericTargetSpec(plain,effects,index,eventData),prior=spec.dependentFilter;
      const bound=(g,c,previous,y,s,identities=[])=>{
        const host=previous[previousIndex],identity=identities[previousIndex];
        return !!host&&(!identity||identity.kind!=='card'||host.iid===identity.iid&&host.zoneVersion===identity.zoneVersion)&&c.attachedTo===host.iid&&(!prior||prior(g,c,previous,y,s,identities));
      };
      spec.dependentFilter=bound;const bind=spec.bindOracleContext;if(bind)spec.bindOracleContext=ctx=>({...bind(ctx),dependentFilter:bound});return spec;
    }
    if(Number.isInteger(target.sameControllerAsV20)){
      const {sameControllerAsV20:previousIndex,...plain}=target,spec=genericTargetSpec(plain,effects,index,eventData),prior=spec.dependentFilter;
      spec.dependentFilter=(game,candidate,previous,controller,source)=>candidate.ctrl===previous[previousIndex]?.ctrl&&(!prior||prior(game,candidate,previous,controller,source));
      const bind=spec.bindOracleContext;
      if(bind)spec.bindOracleContext=ctx=>{const bound=bind(ctx),old=bound.dependentFilter;return {...bound,dependentFilter:(g,c,p,y,s)=>c.ctrl===p[previousIndex]?.ctrl&&(!old||old(g,c,p,y,s))};};
      return spec;
    }
    if(target.v20){
      const {v20:predicate,...plain}=target,base=genericTargetSpec(plain,effects,index,eventData);
      const wrap=(spec,evidence)=>{
        const check=spec.filter;
        return {...spec,filter:(game,candidate,controller,source)=>{
          if(check&&!check(game,candidate,controller,source))return false;
          for(const handler of v20.handlers){const result=handler.target?.(game,candidate,controller,source,predicate,evidence,v20.helpers);if(result!==undefined)return result;}
          throw new Error('Unknown Oracle v20 target predicate: '+predicate.kind);
        },bindOracleContext:ctx=>wrap(spec.bindOracleContext?.(ctx)||spec,{...evidence,oracleSourceCapture:ctx.oracleSourceCapture,oracleContext:ctx})};
      };
      return wrap(base,eventData);
    }
    if(target.sourceDamagedPlayerV18){
      const {sourceDamagedPlayerV18,...base}=target,spec=genericTargetSpec(base,effects,index,eventData),check=spec.filter;
      spec.filter=(game,candidate,controller,source)=>{const record=eventData?.damageRecordV18||source?.meta?.dealtDamageV9;return (!check||check(game,candidate,controller,source))&&record?.turn===game.turnNo&&record.players.includes(candidate.idx);};
      spec.bindOracleContext=ctx=>genericTargetSpec(target,effects,index,{...eventData,damageRecordV18:ctx.src.meta.dealtDamageV9?{...ctx.src.meta.dealtDamageV9,players:[...ctx.src.meta.dealtDamageV9.players]}:{turn:-1,players:[]}});
      return spec;
    }
    if(target.zone==='mixed-v18'){
      const alternatives=target.alternatives.map(branch=>genericTargetSpec(branch,effects,index,eventData));
      return {what:'mixed-v18',zone:'mixed-v18',min:target.min??1,count:target.max??1,oracleAlternativesV18:alternatives,prompt:'Choose a spell or permanent',aiHint:genericTargetHint(target,effects,index),filter:(game,object,controller,source)=>alternatives.some(branch=>game.legalTargets(branch,source,controller).includes(object))};
    }
    if(JSON.stringify(target).includes('"kind":"chosen-subtype-v16"')){
      const initial=genericTargetSpec(bindChosenSubtypeV16(target,null),effects,index,eventData);
      initial.filter=(game,candidate,controller,source)=>genericTargetSpec(bindChosenSubtypeV16(target,subtypeChoiceV16(eventData?.oracleSourceCapture,source)),effects,index,eventData).filter(game,candidate,controller,source);
      initial.bindOracleContext=ctx=>genericTargetSpec(bindChosenSubtypeV16(target,subtypeChoiceV16(ctx.oracleSourceCapture,ctx.src)),effects,index,eventData);
      return initial;
    }
    if(JSON.stringify(target).includes('"chosenColorV10":true')){
      const bind=(node,color)=>Array.isArray(node)?node.map(part=>bind(part,color)):node&&typeof node==='object'?Object.fromEntries(Object.entries(node).map(([key,value])=>key==='chosenColorV10'?['colorsAny',COLORS.includes(color)?[color]:[]]:[key,bind(value,color)])):node;
      const initial=genericTargetSpec(bind(target,null),effects,index,eventData);
      initial.filter=(game,candidate,controller,source)=>genericTargetSpec(bind(target,eventData?.oracleSourceCapture?.chosenColorV10??(source?.zone==='battlefield'?source.meta?.oracleChosenColor:null)),effects,index,eventData).filter(game,candidate,controller,source);
      initial.bindOracleContext=ctx=>genericTargetSpec(bind(target,ctx.oracleSourceCapture?.chosenColorV10??ctx.src?.meta?.oracleChosenColor),effects,index,eventData);
      return initial;
    }
    if(target.ownerPlayerV17){const {ownerPlayerV17,...base}=target;return {...genericTargetSpec(base,effects,index,eventData),dependentFilter:(game,candidate,previous)=>candidate.owner===previous[ownerPlayerV17.target]};}
    if(target.sameGraveyardV9){const {sameGraveyardV9,...base}=target;return {...genericTargetSpec(base,effects,index,eventData),sameGraveyard:true};}
    // The legacy union grammar stores a shared trailing control qualifier on
    // its last alternative ("creature or planeswalker you don't control").
    // Apply it to the whole union when every earlier term is unqualified;
    // explicitly mixed controller alternatives retain their separate scopes.
    if(target.alternatives?.length>1&&target.controller==='any'){
      const last=target.alternatives.at(-1);
      if(['you','opponent'].includes(last.controller)&&target.alternatives.slice(0,-1).every(part=>part.controller==='any'))target={...target,controller:last.controller};
    }
    if (target.dividedAmount !== undefined) {
      const {dividedAmount, unbounded, ...base} = target;
      const initial = genericTargetSpec({...base,min:0,max:0}, effects, index, eventData);
      initial.bindOracleContext = ctx => {
        const capture = ctx.oracleSourceCapture || eventData?.oracleSourceCapture;
        const amount = genericAmount(dividedAmount, {...ctx,
          x:ctx.so?.x ?? ctx.x ?? eventData?.oracleX,
          oracleSourceCapture:capture, sourceZoneVersion:capture?.zoneVersion ?? ctx.sourceZoneVersion});
        const maximum = Math.min(amount, unbounded ? amount : base.max ?? 1);
        return genericTargetSpec({...base,max:maximum}, effects, index, eventData);
      };
      return initial;
    }
    if(target.targetCountX){
      const {targetCountX,upToXV38,targetCountMultiplierV57=1,...base}=target;
      if(!Number.isSafeInteger(targetCountMultiplierV57)||targetCountMultiplierV57<1)throw new Error('Invalid target count multiplier');
      const bind=ctx=>{const x=ctx.so?.x??ctx.x??0,count=x*targetCountMultiplierV57;if(!Number.isSafeInteger(x)||x<0||!Number.isSafeInteger(count))throw new Error('Invalid target count X');return genericTargetSpec({...base,min:upToXV38?0:count,max:count},effects,index,{...eventData,oracleX:x});};
      return {...genericTargetSpec({...base,min:0,max:0},effects,index,eventData),bindOracleContext:bind};
    }
    if(target.singleTargetV10||target.targetsSourceV10||target.controllerConditionV10){
      const {singleTargetV10,targetsSourceV10,controllerConditionV10,...base}=target,spec=genericTargetSpec(base,effects,index,eventData),filter=spec.filter;
      return {...spec,filter:(game,object,controller,source)=>filter(game,object,controller,source)&&
        (!singleTargetV10||(object.targets||[]).flat().filter(Boolean).length===1)&&
        (!targetsSourceV10||(object.targets||[]).flat().some((card,i)=>card===source&&(!object.targetIdentities?.flat()[i]||object.targetIdentities.flat()[i].zoneVersion===source.zoneVersion)))&&
        (!controllerConditionV10||genericCondition(game,source,controllerConditionV10,object.ctrl))};
    }
    const stackCopySpec=MTG.OracleV8StackCopy?.targetSpec(target,effects,index,{target:genericTargetSpec});if(stackCopySpec)return stackCopySpec;
    // Revalidate using the incarnation that paid the cost. A source sacrificed
    // on activation keeps its last known counter count for this ability.
    if((target.threshold?.kind==='source-counters'||JSON.stringify(target).includes('"explicit-source-stat"'))&&!eventData?.oracleSourceCapture&&!eventData?.oracleSourcePreflight){
      const spec=genericTargetSpec(target,effects,index,{...eventData,oracleSourcePreflight:true});
      spec.bindOracleContext=ctx=>genericTargetSpec(target,effects,index,{...eventData,oracleX:ctx.so?.x??ctx.x??eventData?.oracleX,oracleSourceCapture:ctx.oracleSourceCapture||{zoneVersion:ctx.sourceZoneVersion??ctx.src.zoneVersion}});
      return spec;
    }
    if(JSON.stringify(target).includes('"threshold":"X"')&&eventData?.oracleX===undefined){
      // Preflight can check the other qualifications before X is announced.
      // A fresh binding is made for this Stack object before target selection.
      const spec=genericTargetSpec(target,effects,index,{...eventData,oracleX:null});
      spec.bindOracleContext=ctx=>genericTargetSpec(target,effects,index,{...eventData,oracleX:ctx.so?.x??ctx.x??NaN});
      return spec;
    }
    const thresholdValue=(game,source,controller)=>target.threshold==='X'?eventData?.oracleX:typeof target.threshold==='object'?genericAmount(target.threshold,{g:game,src:source,you:controller,data:eventData,sourceZoneVersion:eventData?.oracleSourceCapture?.zoneVersion,oracleSourceCapture:eventData?.oracleSourceCapture,eventCardZoneVersion:eventData?.oracleSourceCapture?.eventCardZoneVersion},true):target.threshold;
    if(target.zone==='stack'&&target.what==='spell')return {
      what:'spell',zone:'stack',min:target.min??1,count:target.unbounded?Infinity:target.max??1,...(target.min===0?{upTo:true}:{}),prompt:'Choose a spell',aiHint:{goal:effects.some(effect=>(effect.action==='copy-stack-v8'||effect.action==='spell-cohort-v36'&&effect.mode==='copy-nonlegendary')&&effect.target===index)?'copy-stack':'counter'},
      filter:(game,object,controller,source)=>{
        if(object?.kind!=='spell'||!object.card)return false;
        if(target.alternatives?.every(alternative=>alternative.zone==='stack')&&!target.alternatives.some(alternative=>genericTargetSpec(alternative,effects,index,eventData).filter(game,object,controller,source)))return false;
        if(target.castFrom&&object.from!==target.castFrom)return false;
        if(target.targetsObject){
          // CR 115.9b: use the target's current characteristics and identity,
          // but do not require it to remain legal for the original spell.
          const refs=(object.targets||[]).flat(),identities=(object.targetIdentities||[]).flat();
          const referenceSpec=genericTargetSpec(target.targetsObject,[],0,eventData);
          if(!refs.some((subject,i)=>{
            if(subject instanceof MTG.Player)return !subject.lost&&referenceSpec.filter(game,subject,controller,source);
            const identity=identities[i];
            return subject?.zone==='battlefield'&&!subject.phasedOut&&(!identity||identity.iid===subject.iid&&identity.zoneVersion===subject.zoneVersion)&&referenceSpec.filter(game,subject,controller,source);
          }))return false;
        }
        if(target.controller==='opponent'&&object.ctrl===controller||target.controller==='you'&&object.ctrl!==controller)return false;
        const card=object.card,castOpts=object.castOpts||{},adventure=castOpts.adventure&&card.def.adventure;
        const copyDef=object.oracleDefinition;
        let colorSource=card;
        if(object.isCopy){
          const definition=copyDef||game.castDefinition(card,castOpts);
          colorSource=Object.assign(MTG.OracleV8Faces.spellSource(card,MTG.OracleV88?.unpaintCastDefinition(definition)||definition,object.ctrl),{
            oracleStackObject:object,owner:object.owner||object.ctrl,
            castMeta:{...(card.castMeta||{}),alt:castOpts,x:object.x,
              spellColors:copyDef?.colorsOverride||object.spellColors||MTG.OracleV88?.baseSpellColors(card.castMeta)||card.castMeta?.spellColors||MTG.C1920.castColors(game,card,castOpts)},
          });
        }
        const spellColors=colorSource.colors;
        if(target.colorsAny&&!target.colorsAny.some(color=>spellColors.includes(color)))return false;
        const targetColors={white:'W',blue:'U',black:'B',red:'R',green:'G'};
        if(target.color&&(targetColors[target.color]&&!spellColors.includes(targetColors[target.color])||target.color==='colorless'&&spellColors.length!==0||target.color==='multicolored'&&spellColors.length<2||target.color==='monocolored'&&spellColors.length!==1))return false;
        if(target.notColor&&(targetColors[target.notColor]?spellColors.includes(targetColors[target.notColor]):spellColors.length===0))return false;
        const effective=Object.defineProperties(Object.create(card),{
          mv:{value:game.stackSpellManaValue(object)},colors:{value:spellColors},
          is:{value:type=>copyDef?copyDef.types.includes(type):game.castHasType(card,castOpts,type)},
          hasSub:{value:subtype=>copyDef?!!(copyDef.changeling||copyDef.subtypes?.includes(subtype)):adventure?subtype===(castOpts.omen?'Omen':'Adventure'):card.hasSub(subtype)},
          ...(copyDef?{def:{value:copyDef}}:{}),
          ...(adventure?{def:{value:{...card.def,super:[],types:adventure.types.split(' '),subtypes:[castOpts.omen?'Omen':'Adventure'],cost:adventure.cost}}}:{}),
        });
        if(target.subtype&&!effective.hasSub(target.subtype))return false;
        if(MTG.OracleV20Rules&&!MTG.OracleV20Rules.targetMatches(game,effective,target,controller,source))return false;
        if(target.legendary&&!(effective.def.super||[]).includes('Legendary'))return false;
        if(target.stat&&!(target.threshold==='X'&&eventData?.oracleX===null)){const value=Number(effective[target.stat]),threshold=thresholdValue(game,source,controller);if(!Number.isFinite(threshold)||(target.comparison==='equal'?value!==threshold:target.comparison==='less'?value>threshold:value<threshold))return false;}
        if(target.spellFilter)return genericTargetSpec(target.spellFilter,[],0,eventData).filter(game,effective,controller,source);
        const q=target.spellQuality,colors={white:'W',blue:'U',black:'B',red:'R',green:'G'};
        if(!q||q==='any')return true;
        if(colors[q])return spellColors.includes(colors[q]);
        if(q.startsWith('non')&&colors[q.slice(3)])return !spellColors.includes(colors[q.slice(3)]);
        if(q==='colorless')return spellColors.length===0;
        if(q==='multicolored')return spellColors.length>1;
        if(q==='noncreature')return !effective.is('Creature');
        return effective.is(q[0].toUpperCase()+q.slice(1));
      },
    };
    const rawWhat = String(target.what || 'card').toLowerCase();
    const playerOrPlaneswalker = rawWhat === 'target player or planeswalker' || rawWhat === 'player or planeswalker';
    const anyTarget = rawWhat === 'any' || rawWhat === 'any target';
    const playerTarget = rawWhat === 'player' || rawWhat === 'opponent';
    const zone = ['graveyard','stack','hand','library','exile'].includes(target.zone) ? target.zone : 'battlefield';
    const permanentUnion = anyTarget && target.alternatives?.length && target.alternatives.every(branch =>
      branch.zone === 'battlefield' && !['any','any target','player','opponent','player or planeswalker','target player or planeswalker'].includes(String(branch.what).toLowerCase()));
    const spec = {
      oracleTargetDescriptorV89:target,
      what: playerTarget ? rawWhat : (permanentUnion ? 'permanent' : anyTarget || playerOrPlaneswalker ? 'any' : 'permanent'),
      zone,
      prompt: target.prompt || 'Choose target',
      min: target.min === undefined ? 1 : target.min,
      count: target.unbounded ? Infinity : target.max === undefined ? 1 : target.max,
    };
    if (spec.min === 0) spec.upTo = true;
    if(target.differentFromPrevious)spec.differentFromPrevious=true;
    if(target.differentFromAllPrevious)spec.differentFromAllPrevious=true;
    if (zone === 'graveyard' && target.controller !== 'you') spec.anyGraveyard = true;
    const defendingPlayer = eventData && eventData.defender
      ? (eventData.defender instanceof MTG.Player ? eventData.defender : eventData.defender.ctrl)
      : null;
    spec.filter = (game, candidate, controller, source) => {
      if(MTG.OracleV20Rules&&!MTG.OracleV20Rules.targetMatches(game,candidate,target,controller,source))return false;
      if(target.enchantedControllerV17&&(!source?.meta?.cursedPlayer||candidate.ctrl!==source.meta.cursedPlayer))return false;
      if(target.alternatives&&!target.alternatives.some(alternative=>genericTargetSpec(alternative,effects,index,eventData).filter(game,candidate,controller,source)))return false;
      if(target.excludedFiltersV10?.some(filter=>genericTargetSpec(filter,effects,index,eventData).filter(game,candidate,controller,source)))return false;
      if(target.excludeYou&&candidate===controller)return false;
      if (target.excludeSelf && candidate === source) return false;
      if(target.name&&candidate.name!==target.name)return false;
      if(target.owner==='you'&&candidate.owner!==controller)return false;
      if(target.commander&&!candidate.commander)return false;
      if(target.anyCounter&&!Object.values(candidate.counters||{}).some(n=>n>0))return false;
      if(target.noCounters&&Object.values(candidate.counters||{}).some(n=>n>0))return false;
      if(target.hasMechanicV17&&!candidate.def?.[target.hasMechanicV17])return false;
      if(target.notAllColors&&['W','U','B','R','G'].every(color=>candidate.colors?.includes(color)))return false;
      if(target.notAttachedHostV10&&candidate.iid===source.attachedTo)return false;
      if(target.attachedHost){const host=game.byIid(candidate.attachedTo);if(host?.zone!=='battlefield'||!genericTargetSpec(target.attachedHost,[],0,eventData).filter(game,host,controller,source))return false;}
      if(target.damagedThisTurn&&(candidate instanceof MTG.Player?!(candidate.turnState.damageTaken>0):candidate.meta?._lastDamageVisual?.turn!==game.turnNo))return false;
      if(target.cyclingV16&&!candidate.def?.cycling&&!(candidate.zone==='hand'&&game.cyclingOptions(candidate.owner,candidate).length))return false;
      if(target.lostLifeThisTurnV10&&!(candidate.turnState?.lifeLost>0))return false;
      if(target.enteredThisTurn&&(candidate.enteredTurn??candidate.meta?._enteredTurn)!==game.turnNo)return false;
      if(target.attackedThisTurn&&(candidate.attackedTurn??candidate.meta?._attackedTurn)!==game.turnNo)return false;
      if(target.unblockedV10&&(!candidate.attacking||candidate.wasBlocked||!game.combat?.blockersDeclared))return false;
      if(target.blockedV12&&(!candidate.attacking||!candidate.wasBlocked))return false;
      if(target.combatPartnerV12){
        const departed=eventData?.oracleSourceCapture?.departureSnapshotV10;
        if(departed?.iid===source?.iid&&departed.combatPartnersV12){
          if(!departed.combatPartnersV12.some(partner=>partner.iid===candidate.iid&&partner.zoneVersion===candidate.zoneVersion))return false;
        }else if(candidate.blocking!==source?.iid&&source?.blocking!==candidate.iid)return false;
      }
      if(target.hasToxicV10!==undefined&&(MTG.oracleToxicValueV10(candidate)>0)!==target.hasToxicV10)return false;
      if (playerTarget) {
        if (!(candidate instanceof MTG.Player)) return false;
        if(rawWhat==='opponent'&&candidate===controller)return false;
      } else if (playerOrPlaneswalker) {
        if (!(candidate instanceof MTG.Player) && !(candidate && candidate.is && candidate.is('Planeswalker'))) return false;
      } else if (!anyTarget && !genericTypeMatches(candidate, rawWhat, zone)) return false;

      if (target.attacking && !candidate.attacking) return false;
      if(target.notAttackingV9&&candidate.attacking)return false;
      if(target.dealtDamageV9&&(candidate.meta?.dealtDamageV9?.turn!==game.turnNo||target.dealtDamageV9==='you'&&!candidate.meta.dealtDamageV9.players.includes(controller.idx)))return false;
      if(target.graveyardTopV9){const pool=candidate.owner.graveyard.filter(card=>target.graveyardTopV9!=='creature'||card.is('Creature'));if(candidate!==pool.at(-1))return false;}
      if(target.blockingSourceV9&&candidate.blocking!==source?.iid)return false;
      if(target.blockedBySourceV19&&!candidate.blockedBy?.includes(source))return false;
      if(target.blockHistoryV19){const history=candidate.meta?.oracleBlockHistoryV19,rows=history?.turn===game.turnNo?(target.blockHistoryV19==='blocks'?history.blocks:[...history.blocks,...history.blockedBy]):[];if(!rows.some(row=>!target.blockPartnerV19||target.blockPartnerV19==='Zombie'?(target.blockPartnerV19!=='Zombie'||row.changeling||row.subtypes.includes('Zombie')):row.super.includes('Legendary')))return false;}
      if(target.faceDownV9&&!candidate.faceDown)return false;
      if(target.faceUpV9&&candidate.faceDown)return false;
      if(target.modifiedV9){
        const view=candidate.zone==='battlefield'?candidate:{...candidate,zone:'battlefield'};
        const modified=Object.values(candidate.counters||{}).some(n=>n>0)||(candidate.attachedSources||[]).some(row=>row.snap.types.includes('Artifact')&&row.snap.subtypes.includes('Equipment')||row.snap.subtypes.includes('Aura')&&row.snap.ctrl===candidate.ctrl)||game.isModifiedCreature(view);
        if(!modified)return false;
      }
      if(target.equalStatsV9&&candidate.power!==candidate.toughness)return false;
      if(target.exactStatsV9&&['power','toughness'].some(stat=>candidate[stat]!==target.exactStatsV9[stat]))return false;
      if(target.totalStatsV9){const total=candidate.power+candidate.toughness;if(target.totalStatsV9.comparison==='less'?total>target.totalStatsV9.n:total<target.totalStatsV9.n)return false;}
      if (target.commanderV9&&!candidate.commander)return false;
      if (target.ownerV9&&(candidate.owner===controller)!==(target.ownerV9==='you'))return false;
      if (target.attackingYouV9 && candidate.attacking!==controller) return false;
      if (target.blocking && (candidate.blocking === null || candidate.blocking === undefined || candidate.blocking === false)) return false;
      if (target.attackingOrBlocking && !candidate.attacking &&
          (candidate.blocking === null || candidate.blocking === undefined || candidate.blocking === false)) return false;
      if (target.tapped && !candidate.tapped) return false;
      if (target.untapped && candidate.tapped) return false;
      if (target.nonblack && candidate.colors.includes('B')) return false;
      if (target.nonartifact && candidate.is('Artifact')) return false;
      if (target.nonlegendary && (candidate.def.super || []).includes('Legendary')) return false;
      if (target.nontoken && candidate.isToken) return false;
      if (target.hasCounter && !(candidate.counters?.[target.hasCounter]>0)) return false;
      if (target.withoutCounter && candidate.counters?.[target.withoutCounter]>0) return false;
      if (target.notType && candidate.is(target.notType)) return false;
      if (target.excludedTypes?.some(type=>candidate.is(type))) return false;
      if (target.alsoType && !candidate.is(target.alsoType)) return false;
      if (target.colorsAny && !target.colorsAny.some(color=>candidate.colors.includes(color))) return false;
      if (target.token && !candidate.isToken) return false;
      if (target.subtype && !candidate.hasSub(target.subtype)) return false;
      if (target.notSubtype && candidate.hasSub(target.notSubtype)) return false;
      if (target.excludedSubtypesV9?.some(subtype=>candidate.hasSub(subtype)))return false;
      const supertypes = candidate.zone === 'battlefield' ? candidate.cur?.super || candidate.def?.super || [] : candidate.def?.super || [];
      if (target.snow && !supertypes.includes('Snow')) return false;
      if (target.nonsnow && supertypes.includes('Snow')) return false;
      if (target.nonbasic && supertypes.includes('Basic')) return false;
      if (target.basic && !supertypes.includes('Basic')) return false;
      if (target.legendary && !supertypes.includes('Legendary')) return false;
      if (target.enchanted || target.equipped) {
        const subtype = target.enchanted ? 'Aura' : 'Equipment';
        if (!(candidate._oracleLKI?(target.enchanted?candidate.enchanted:candidate.equipped):(candidate.attachments || []).some(id => {
          const attachment = game.byIid(id);
          return attachment?.zone === 'battlefield' && !attachment.phasedOut && attachment.attachedTo === candidate.iid && attachment.hasSub(subtype);
        }))) return false;
      }
      if(target.color) {
        const colors={white:'W',blue:'U',black:'B',red:'R',green:'G'};
        if(colors[target.color]&&!candidate.colors.includes(colors[target.color]))return false;
        if(target.color==='colorless'&&candidate.colors.length!==0)return false;
        if(target.color==='multicolored'&&candidate.colors.length<2)return false;
        if(target.color==='monocolored'&&candidate.colors.length!==1)return false;
      }
      if (target.notColor) {
        const color={white:'W',blue:'U',black:'B',red:'R',green:'G'}[target.notColor];
        if (color ? candidate.colors.includes(color) : candidate.colors.length === 0) return false;
      }
      if (target.withKeyword && !candidate.kw(target.withKeyword)) return false;
      if (target.withoutKeyword && candidate.kw(target.withoutKeyword)) return false;
      if (target.stat&&!(target.threshold==='X'&&eventData?.oracleX===null)) {
        const value = Number(candidate[target.stat]);
        const threshold=thresholdValue(game,source,controller);
        if (!Number.isFinite(threshold)||(target.comparison === 'equal' ? value !== threshold : target.comparison === 'less' ? value > threshold : value < threshold)) return false;
      }

      if(target.controller==='event-player'){const eventPlayer=eventData?.oracleEventPlayer;if(!eventPlayer)return false;const ctrl=candidate instanceof MTG.Player?candidate:candidate.zone==='battlefield'?candidate.ctrl:candidate.owner;if(ctrl!==eventPlayer)return false;}
      if (target.controller === 'you') {
        const subjectController = candidate instanceof MTG.Player ? candidate :
          (candidate.zone === 'battlefield' ? candidate.ctrl : candidate.owner);
        if (subjectController !== controller) return false;
      } else if (target.controller === 'opponent') {
        const subjectController = candidate instanceof MTG.Player ? candidate :
          (candidate.zone === 'battlefield' ? candidate.ctrl : candidate.owner);
        if (subjectController === controller) return false;
      } else if (target.controller === 'defending-player') {
        const defender=defendingPlayer||(source?.attacking instanceof MTG.Player?source.attacking:source?.attacking?.ctrl);
        if (!defender || candidate instanceof MTG.Player || (candidate.zone==='battlefield'?candidate.ctrl:candidate.owner) !== defender) return false;
      }
      return true;
    };
    const hint = genericTargetHint(target, effects, index);
    if (hint) {
      spec.aiHint = hint;
      if(hint.goal==='oracleBasePT') {
        const effect=hint.oracleBasePTEffect;
        spec.aiHint={goal:hint.goal,basePT:(game,subject,player,source)=>{
          const targets=[];targets[index]=subject;
          const ctx={g:game,src:source,you:player,targets,data:eventData,sourceZoneVersion:eventData?.oracleSourceCapture?.zoneVersion,oracleSourceCapture:eventData?.oracleSourceCapture,eventCardZoneVersion:eventData?.oracleSourceCapture?.eventCardZoneVersion};
          return {...(effect.power!==undefined?{power:genericAmount(effect.power,ctx,true)}:{}),...(effect.toughness!==undefined?{toughness:genericAmount(effect.toughness,ctx,true)}:{}),keywords:effect.keywords||[],becomesCreature:effect.action==='animate',temporary:effect.temporary!==false};
        }};
      }
    }
    const condition=(effects||[]).find(effect=>effect.conditionTarget===index)?.condition;
    if(condition?.kind==='source-status'&&['tapped','untapped'].includes(condition.status))spec.aiHint={...spec.aiHint,oracleTargetTapped:condition.status==='tapped'};
    return spec;
  }

  function genericTargetSpecs(targets, effects, eventData) {
    return (targets || []).map((target, index) => genericTargetSpec(target, effects, index, eventData));
  }
  function genericResolutionTargetSpec(ctx,target,effects,index,data){
    // Resolution filters can depend on costs already paid or the source's
    // last battlefield incarnation. Preserve that complete resolving context.
    const bind=node=>Array.isArray(node)?node.map(bind):node&&typeof node==='object'?Object.fromEntries(Object.entries(node).map(([key,value])=>[key,key==='threshold'&&value&&typeof value==='object'?genericAmount(value,ctx,true):bind(value)])):node;
    target=bind(target);
    return genericTargetSpec(target,effects,index,{...(data||ctx.data),oracleX:ctx.x??ctx.so?.x,
      oracleSourceCapture:ctx.oracleSourceCapture,oracleEventPlayer:ctx.oracleSourceCapture?.eventPlayer||ctx.data?.player,
      defender:ctx.oracleSourceCapture?.defender||ctx.data?.defender||ctx.data?.attacker?.attacking});
  }

  function genericTriggerFilter(event, eventFilter) {
    if(eventFilter?.kind==='attached-source-v17')return (game,self,data)=>data.att===self&&data.host?.is('Creature');
    if(eventFilter?.kind==='grave-exit-v12')return (game,self,data)=>{
      if(!data.card||!data.snap||eventFilter.owner!=='any'&&(data.card.owner===self.ctrl)!==(eventFilter.owner==='you'))return false;
      const snap=data.snap,view={...snap,zone:'graveyard',owner:data.card.owner,cur:{super:snap.def.super},is:type=>snap.types.includes(type),hasSub:type=>snap.subtypes.includes(type)||snap.def.changeling&&MTG.CREATURE_SUBTYPES.has(type),kw:keyword=>snap.kw.includes(keyword)};
      return genericTargetSpec({...eventFilter.target,controller:'any'},[],0).filter(game,view,self.ctrl,self);
    };
    if(eventFilter?.kind==='transformed-quality-v12')return (game,self,data)=>!!data.card&&[eventFilter.target,eventFilter.quality].every(target=>genericTargetSpec(target,[],0).filter(game,data.card,self.ctrl,self));
    if(eventFilter?.kind==='transform-self-v20')return (game,self,data)=>data.card===self&&self.name===eventFilter.name;
    if(eventFilter?.kind==='not-died-v12'){const base=genericTriggerFilter(event,eventFilter.base);return (game,self,data)=>!(data.card?.zone==='graveyard'&&data.snap?.types?.includes('Creature'))&&base(game,self,data);}
    if(eventFilter?.kind==='attack-battle-v12'){const base=genericTriggerFilter(event,eventFilter.base);return (game,self,data)=>!!data.defender?.is?.('Battle')&&base(game,self,data);}
    if(eventFilter?.kind==='damage-minimum-v12'){const base=genericTriggerFilter(event,eventFilter.base);return (game,self,data)=>data.n>=eventFilter.n&&base(game,self,data);}
    if(eventFilter?.kind==='during-combat-v12'){const base=genericTriggerFilter(event,eventFilter.base);return (game,self,data)=>game.phase==='combat'&&base(game,self,data);}
    if(eventFilter?.kind==='draw-ordinal-v12')return (game,self,data)=>(eventFilter.who==='any'||data.player===self.ctrl)&&eventFilter.ordinals.includes(data.nth)&&(!eventFilter.ownTurn||game.turnPlayer===data.player);
    if(eventFilter?.kind==='attack-player-v12'){const base=genericTriggerFilter(event,eventFilter.base);return (game,self,data)=>data.defender instanceof MTG.Player&&base(game,self,data);}
    if(eventFilter?.kind==='saddled-v10'){const base=genericTriggerFilter(event,eventFilter.base);return (game,self,data)=>MTG.oracleIsSaddledV10(game,self)&&base(game,self,data);}
    if(eventFilter?.kind==='object-event-v13')return (game,self,data)=>!eventFilter.self||data.card===self;
    if(eventFilter?.kind==='countered-v13')return (game,self,data)=>eventFilter.byYou?data.byPlayer===self.ctrl:data.wasCast&&data.player===self.ctrl;
    if(eventFilter?.kind==='observation-v9')return (game,self,data)=>{
      const filter=eventFilter,card=data.card;
      if(filter.fullyUnlockedV10)return card?.ctrl===self.ctrl&&(card.meta.bdfUnlocked||card.meta.unlocked||[]).length===2;
      if(filter.diedOrExiledV10&&!(card?.zone==='exile'||card?.zone==='graveyard'&&data.snap?.types?.includes('Creature')))return false;
      if(filter.nonmana&&data.isMana!==false)return false;
      if(filter.abilityKeywordV18&&!data.ability?.[filter.abilityKeywordV18==='exhaust'?'exhaustV18':filter.abilityKeywordV18])return false;
      if(filter.auraAttachedSelf)return data.host===self&&data.att?.hasSub('Aura');

      if(filter.controller&&filter.controller!=='any'&&(data.player===self.ctrl)!==(filter.controller==='you'))return false;
      if(filter.attachedController&&game.byIid(self.attachedTo)?.ctrl!==data.player)return false;
      if(filter.self&&card!==self)return false;
      if(filter.destination&&card?.zone!==filter.destination)return false;
      if(filter.graveOwner&&filter.graveOwner!=='any'&&(card?.owner===self.ctrl)!==(filter.graveOwner==='you'))return false;
      if(filter.target){
        const version=data.sourceZoneVersionV44??data.stackObject?.ctx?.sourceZoneVersion;
        const snap=event==='abilityActivated'&&card?.zoneVersion!==version?card?.battlefieldLKI?.get(version):null;
        return genericTriggerFilter(event==='lto'||snap?'lto':'etb',{kind:'filtered-object',target:filter.target})(game,self,snap?{...data,snap}:data);
      }
      return true;
    };
    const energyFilter=event==='energyGained'&&MTG.OracleV8Energy?.triggerFilter(eventFilter);if(energyFilter)return energyFilter;
    if(eventFilter?.kind==='clash-v8')return (game,self,data)=>data.player===self.ctrl&&(!eventFilter.wonOnly||data.won);
    if(eventFilter?.kind==='coin-flip-v8')return (game,self,data)=>data.won===eventFilter.won&&(eventFilter.who==='any'||(data.player===self.ctrl)===(eventFilter.who==='you'));
    const damageFilter=MTG.OracleV8DamageEvents?.triggerFilter(eventFilter,{target:genericTargetSpec});if(damageFilter)return damageFilter;
    if(eventFilter?.kind==='observed-player-v8')return (game,self,data)=>data.player===self.ctrl&&(!eventFilter.first||(event==='lifeLost'?data.events===1:data.first===true))&&(!eventFilter.yourTurn||game.turnPlayer===self.ctrl)&&(!eventFilter.mainOrdinal||data.ordinal===eventFilter.mainOrdinal);
    if(eventFilter?.kind==='observed-explore-v8')return (game,self,data)=>data.player===self.ctrl&&!!data.snap?.types?.includes('Creature')&&(eventFilter.land===undefined||!!data.exploredCard&&data.exploredLand===eventFilter.land);
    if(eventFilter?.kind==='created-batch-v8')return (game,self,data)=>data.ctrl===self.ctrl&&data.tokens?.some(card=>!eventFilter.creature||card.is('Creature'));
    if(eventFilter?.kind==='batch-discard-v8')return (game,self,data)=>(eventFilter.controller==='any'||(data.player===self.ctrl)===(eventFilter.controller==='you'))&&!!data.card&&genericTargetSpec({...eventFilter.target,controller:'any'},[],0).filter(game,data.card,self.ctrl,self);
    const copyFilter=MTG.OracleV8StackCopy?.triggerFilter(event,eventFilter,{target:genericTargetSpec});if(copyFilter)return copyFilter;
    const castFilter=event==='cast'&&MTG.OracleV8CastEvents?.triggerFilter(eventFilter,{target:genericTargetSpec});if(castFilter)return castFilter;
    const v8Filter=MTG.oracleV8TriggerFilter?.(event,eventFilter,genericTargetSpec,genericCondition);if(v8Filter)return v8Filter;
    if(eventFilter?.kind==='source-damage-player')return (game,self,data)=>{
      const source=event==='combatDamageToPlayer'?data.card:data.src;
      // Delayed abilities retain a controller/zone-version facade. Match the
      // captured incarnation, including after control changes, never a blink.
      return !!source&&source.iid===self.iid&&source.zoneVersion===self.zoneVersion&&data.n>0&&(!eventFilter.opponent||data.player!==self.ctrl);
    };
    if(eventFilter==='self-unblocked')return (game,self,data)=>!!self.attacking&&!self.wasBlocked&&data.attackers?.includes(self);
    if(eventFilter?.kind==='self-creature-combat')return (game,self,data)=>{
      const source=event==='blocks'?data.blocker:data.attacker,other=event==='blocks'?data.attacker:data.blocker;
      return !!source&&source.iid===self.iid&&source.zoneVersion===self.zoneVersion&&!!other&&genericTargetSpec(eventFilter.otherFilter,[],0).filter(game,other,self.ctrl,self);
    };
    if(eventFilter?.kind==='either'){
      const filters=eventFilter.clauses.filter(clause=>clause.event===event).map(clause=>genericTriggerFilter(event,clause.eventFilter));
      return (game,self,data)=>filters.some(filter=>filter(game,self,data));
    }
    if(eventFilter?.kind==='qualified-cast')return (game,self,data)=>data.player===self.ctrl&&!!data.so&&(!eventFilter.from||(eventFilter.from==='not-hand'
      ? data.so.from!=='hand'||data.so.card?.owner!==data.player
      : data.so.from===eventFilter.from&&(eventFilter.from!=='graveyard'||data.so.card?.owner===data.player)))&&genericTargetSpec(eventFilter.target,[],0).filter(game,data.so,self.ctrl,self);
    if(eventFilter?.kind==='graveyard-batch')return (game,self,data)=>data.cards?.some((card,index)=>{
      const snap=event==='cardsLeftGraveyard'?data.snapshots?.[index]:null;
      const object=snap?{...snap,zone:'graveyard',cur:{super:snap.def.super},is:type=>snap.types.includes(type),hasSub:type=>snap.subtypes.includes(type)||snap.def.changeling&&MTG.CREATURE_SUBTYPES.has(type),kw:keyword=>snap.kw.includes(keyword)}:card;
      return card.owner===self.ctrl&&(!eventFilter.from||(data.froms?.[index]||data.from)===eventFilter.from)&&genericTargetSpec({...eventFilter.target,controller:'any'},[],0).filter(game,object,self.ctrl,self);
    });
    if(eventFilter?.kind==='attackers-batch')return (game,self,data)=>data.player===self.ctrl&&data.attackers?.some(card=>eventFilter.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,card,self.ctrl,self)));
    if(eventFilter?.kind==='combat-damage-batch')return (game,self,data)=>data.hits?.some(hit=>eventFilter.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,hit.card,self.ctrl,self)));
    if(eventFilter==='your-attackers')return (game,self,data)=>data.player===self.ctrl&&data.attackers?.length>0;
    if(eventFilter?.kind==='your-numbered-cast')return (game,self,data)=>{
      if(data.player!==self.ctrl||eventFilter.opponentsTurn&&game.turnPlayer===self.ctrl)return false;
      const matches=entry=>eventFilter.what==='card'||eventFilter.what==='instant or sorcery'&&entry.isInstantSorcery||eventFilter.what==='noncreature'&&!entry.isCreature||entry.types?.includes(eventFilter.what[0].toUpperCase()+eventFilter.what.slice(1));
      return matches(data)&&(self.ctrl.turnState.spellsCastList||[]).filter(matches).length===eventFilter.n;
    };
    if(eventFilter?.kind==='exerted-creature-v8')return (game,self,data)=>MTG.OracleV8Exert.eventMatches(game,self,data,eventFilter);
    if(['exploited-self-v8','exploited-controller-v8'].includes(eventFilter?.kind))return (game,self,data)=>MTG.OracleV8Exploit.matches(game,self,data,eventFilter);
    if(eventFilter==='your-player')return (game,self,data)=>data.player===self.ctrl;
    if(eventFilter?.kind==='filtered-sacrifice')return (game,self,data)=>{
      const controller=(data.card===self?data.snap?.ctrl:(game._simultaneousLeaveSources||[]).find(row=>row.card===self)?.ctrl)||self.ctrl;
      if(data.player!==controller||eventFilter.another&&data.card===self)return false;
      const snap=data.snap;if(!snap)return false;
      const object={...snap,zone:'battlefield',cur:{super:snap.def.super},is:type=>snap.types.includes(type),hasSub:type=>snap.subtypes.includes(type),kw:keyword=>snap.kw.includes(keyword),mv:snap.mv,colors:snap.colors};
      return genericTargetSpec(eventFilter.target,[],0).filter(game,object,controller,self);
    };
    if(eventFilter?.kind==='targeted-object')return (game,self,data)=>!!data.card&&(eventFilter.self?data.card===self:data.card instanceof MTG.CardInst&&data.card.zone==='battlefield'&&data.card.is('Creature')&&data.card.ctrl===self.ctrl)&&(!eventFilter.opponent||data.byPlayer&&data.byPlayer!==self.ctrl);
    if(eventFilter==='self-block-combat')return (game,self,data)=>(event==='blocks'?data.blocker:data.attacker)===self;
    if(eventFilter?.kind==='attached-object')return (game,self,data)=>{
      const card=event==='blocks'?data.blocker:data.card;
      const snap=(game._simultaneousLeaveSources||[]).find(entry=>entry.card===self)?.snap||(data.snap?.attachedSources||[]).find(entry=>entry.card===self)?.snap;
      return !!card&&card.iid===(snap?.attachedTo??self.attachedTo);
    };
    if(eventFilter?.kind==='filtered-object')return (game,self,data)=>{
      const card=event==='blocks'?data.blocker:data.card;
      if(!card||eventFilter.another&&card===self)return false;
      if(eventFilter.includeSelf&&card===self)return true;
      const snap=['dies','lto'].includes(event)?data.snap:null;
      const controller=snap?((data.card===self?data.snap?.ctrl:(game._simultaneousLeaveSources||[]).find(row=>row.card===self)?.ctrl)||(data.snap?.attachedSources||[]).find(row=>row.card===self)?.ctrl||self.ctrl):self.ctrl;
      const object=snap?{...snap,_oracleLKI:true,zone:'battlefield',cur:{super:snap.def.super},is:type=>snap.types.includes(type),hasSub:type=>snap.subtypes.includes(type)||snap.def.changeling&&!snap.abilitiesDisabled&&MTG.CREATURE_SUBTYPES.has(type),kw:keyword=>snap.kw.includes(keyword),mv:snap.mv,colors:snap.colors}:card;
      return genericTargetSpec(eventFilter.target,[],0).filter(game,object,controller,self);
    };
    if(eventFilter==='self-combat')return (game,self,data)=>(event==='attacks'?data.card:data.blocker)===self;
    if(eventFilter==='self-damaged')return (game,self,data)=>data.target===self;
    if(eventFilter==='opponent-player')return (game,self,data)=>data.player!==self.ctrl;
    if(eventFilter==='any-player')return ()=>true;
    if(eventFilter?.kind==='source-counters')return (game,self,data)=>data.card===self&&data.kind===eventFilter.counter&&data.n>0;
    if(eventFilter?.kind==='magecraft')return (game,self,data)=>{
      if(event==='spellCopied')return data.ctrl===self.ctrl&&game.isInstantSorcerySpell(data.so);
      return data.player===self.ctrl&&game.isInstantSorceryCast(data.card,data.so?.castOpts||{});
    };
    if(eventFilter==='self-source')return (game,self,data)=>data.src===self;
    if(eventFilter?.kind==='your-filtered-cast')return (game,self,data)=>{
      if(!data.card || (eventFilter.controller==='opponent'?data.player===self.ctrl:eventFilter.controller==='any'?false:data.player!==self.ctrl))return false;
      if(eventFilter.chosenColorV10&&!(data.so?.oracleDefinition?.colorsOverride||data.card.castMeta?.spellColors||data.card.colors||[]).includes(self.meta?.oracleChosenColor))return false;
      const colors={white:'W',blue:'U',black:'B',red:'R',green:'G'},what=bindChosenSubtypeV16(eventFilter.what,chosenSubtypeV16(self));
      if(what==='historic')return !!data.historic;
      if(colors[what])return data.card.colors.includes(colors[what]);
      if(what==='multicolored')return data.card.colors.length>1;
      if(what==='colorless')return data.card.colors.length===0;
      if(what==='noncreature')return !game.castHasType(data.card,data.so?.castOpts||{},'Creature');
      if(what==='instant or sorcery')return game.isInstantSorceryCast(data.card,data.so?.castOpts||{});
      return genericSearchMatches(data.card,what);
    };
    if(eventFilter?.kind==='your-subtype-cast') return (game,self,data)=>data.player===self.ctrl&&eventFilter.subtypes.some(type=>data.card?.hasSub(type));
    if(eventFilter?.kind==='your-subtype') return (game,self,data)=>{
      if(!data.card||eventFilter.another&&data.card===self)return false;
      const controller=event==='dies'?data.snap?.ctrl:data.card.ctrl;
      const subtype=event==='dies'?(data.snap?.subtypes||[]).includes(eventFilter.subtype)||
        (!!data.snap?.def?.changeling && !data.snap?.abilitiesDisabled):data.card.hasSub(eventFilter.subtype);
      return controller===self.ctrl&&subtype;
    };
    if (eventFilter === 'each-upkeep' || eventFilter === 'each-end-step') return () => true;
    if (eventFilter === 'your-spell-targets-self') return (game, self, data) =>
      !!(data && data.player === self.ctrl && data.so && (data.so.targets || []).flat().includes(self));
    if (eventFilter === 'your-second-draw') return (game, self, data) =>
      !!(data && data.player === self.ctrl && data.nth === 2);
    if (eventFilter === 'your-life-gain') return (game, self, data) => !!(data && data.player === self.ctrl);
    if (eventFilter === 'your-landfall') return (game, self, data) => !!(data && data.card && data.card.ctrl === self.ctrl);
    if (['any-creature','another-creature','your-creature'].includes(eventFilter)) return (game,self,data) => {
      if (!data || !data.card || eventFilter === 'another-creature' && data.card === self) return false;
      const isCreature = event === 'dies' ? data.snap && data.snap.types.includes('Creature') : data.card.is('Creature');
      const controller = event === 'dies' ? data.snap && data.snap.ctrl : data.card.ctrl;
      return !!isCreature && (eventFilter !== 'your-creature' || controller === self.ctrl);
    };
    if (eventFilter === 'self') return (game, self, data) => data && data.card === self;
    if (eventFilter === 'self-attacker') return (game, self, data) => data && data.attacker === self;
    if (eventFilter === 'self-blocker') return (game, self, data) => data && data.blocker === self;
    if (eventFilter === 'self-card') return (game, self, data) => data && data.card === self;
    if (eventFilter === 'your-upkeep' || eventFilter === 'your-end-step' || eventFilter === 'your-combat' || eventFilter === 'your-draw-step') {
      return (game, self, data) => data && data.player === self.ctrl;
    }
    if (eventFilter === 'another-your-creature') {
      return (game, self, data) => {
        if (!data || !data.card || data.card === self) return false;
        if (event === 'dies') {
          return !!(data.snap && data.snap.ctrl === self.ctrl && data.snap.types.includes('Creature'));
        }
        return data.card.ctrl === self.ctrl && data.card.is('Creature');
      };
    }
    if (eventFilter === 'another-your-artifact') {
      return (game, self, data) => {
        if (!data || !data.card || data.card === self) return false;
        if (event === 'dies') {
          return !!(data.snap && data.snap.ctrl === self.ctrl && data.snap.types.includes('Artifact'));
        }
        return data.card.ctrl === self.ctrl && data.card.is('Artifact');
      };
    }
    if (eventFilter === 'your-cast' || eventFilter === 'your-draw') {
      return (game, self, data) => data && data.player === self.ctrl;
    }
    if (eventFilter) throw new Error('Unknown generic Oracle event filter: ' + eventFilter);
    if (event === 'etb' || event === 'dies' || event === 'attacks' || event === 'combatDamageToPlayer') {
      return (game, self, data) => data && data.card === self;
    }
    if (event === 'damageToPlayer') return (game, self, data) => data && data.src === self;
    if (event === 'landfall') return (game, self, data) => data && data.card && data.card.ctrl === self.ctrl;
    if (event === 'lifeGain') return (game, self, data) => data && data.player === self.ctrl;
    return null;
  }

  function captureAttachedHost(ctx) {
    const sourceVersion = ctx.sourceZoneVersion ?? ctx.oracleSourceCapture?.zoneVersion;
    const live = sameBattlefieldSource(ctx), sourceHistory = !live&&ctx.data?.card===ctx.src&&ctx.data.snap?.attachedTo
      ? ctx.data.snap : ctx.src.battlefieldLKI?.get(sourceVersion);
    const iid = live ? ctx.src.attachedTo : sourceHistory?.attachedTo || ctx.sourceMeta?._lastAttachedTo || ctx.sourceAttachedTo;
    const subject = ctx.g.byIid(iid);
    if (!subject) return null;
    let zoneVersion = live ? subject.zoneVersion : sourceHistory?.attachedTo ? sourceHistory.attachedHostVersion : null;
    if (zoneVersion === null || zoneVersion === undefined) {
      // A departing host detaches its Aura before moving that Aura. Its own
      // departure snapshot retains the actual attachment and both identities.
      const history = [...(subject.battlefieldLKI?.values() || [])].reverse().find(snapshot =>
        snapshot.attachedSources?.some(entry => entry.card === ctx.src && entry.snap.zoneVersion === sourceVersion));
      zoneVersion = history?.zoneVersion ?? ctx.sourceAttachedToZoneVersion;
    }
    const current = subject.zone === 'battlefield' && subject.zoneVersion === zoneVersion;
    const controller = current ? subject.ctrl : subject.battlefieldLKI?.get(zoneVersion)?.ctrl;
    return controller ? {subject, zoneVersion, controller} : null;
  }

  function genericEffectSubjects(ctx, reference) {
    if(reference==='event-defender-v18'){const capture=ctx.oracleSourceCapture,defender=capture?.eventDefenderV18;return defender instanceof MTG.Player?!defender.lost?[defender]:[]:defender?.zone==='battlefield'&&!defender.phasedOut&&defender.zoneVersion===capture.eventDefenderVersionV18&&defender.is('Planeswalker')?[defender]:[];}
    if(reference==='attachment-event-host-v17')reference='event-card';
    if(reference==='sequence-player-v15')return ctx.oracleSequencePlayerV15?[ctx.oracleSequencePlayerV15]:[];
    if(reference?.kind==='selected-union-v15')return [...new Set(reference.indices.flatMap(index=>genericEffectSubjects(ctx,index)))];
    if(reference==='manifested-v15')return (ctx.oracleManifestedV15||[]).filter(row=>row.card.zone==='battlefield'&&row.card.zoneVersion===row.version).map(row=>row.card);
    if(reference==='self'&&ctx.oracleReturnedSourceV9){const {card,version}=ctx.oracleReturnedSourceV9;return card.zone==='battlefield'&&card.zoneVersion===version?[card]:[];}
    if(reference==='combat-defender-v9')return ctx.oracleSourceCapture?.defendingPlayer?[ctx.oracleSourceCapture.defendingPlayer]:[];
    if(reference==='attached-host-controller'){
      const captured=ctx._oracleAttachedHost;
      if(!captured)return [];
      const {subject,zoneVersion,controller}=captured;
      return [subject.zone==='battlefield'&&subject.zoneVersion===zoneVersion?subject.ctrl:subject.battlefieldLKI?.get(zoneVersion)?.ctrl||controller];
    }
    if(reference==='unless-player')return ctx.oracleUnlessPlayer?[ctx.oracleUnlessPlayer]:[];
    if(reference==='attached-host'){
      const live=sameBattlefieldSource(ctx),version=ctx.sourceZoneVersion??ctx.oracleSourceCapture?.zoneVersion;
      const view=live?ctx.src:ctx.data?.card===ctx.src&&ctx.data.snap?.attachedTo?ctx.data.snap:ctx.src.battlefieldLKI?.get(version);
      const host=view&&ctx.g.byIid(view.attachedTo);return host?.zone==='battlefield'&&(live||host.zoneVersion===view.attachedHostVersion)?[host]:[];
    }
    if(reference?.kind==='locked-player')return genericEffectSubjects(ctx,reference.index).filter(subject=>subject instanceof MTG.Player);
    if(reference?.kind==='target-controller')return [...new Set((ctx._oracleTargetControllers?.[reference.index]||[]).map(row=>row.subject?.zoneVersion===row.zoneVersion?row.subject.ctrl:row.controller).filter(Boolean))];
    if(reference?.kind==='target-owner')return [...new Set((ctx._oracleTargetControllers?.[reference.index]||[]).map(row=>row.subject?.card?.owner||row.subject?.owner).filter(Boolean))];
    if(reference==='result-controller-v16')return ctx.oracleResultRowV16?[ctx.oracleResultRowV16.view.ctrl]:[];
    if(reference==='event-player')return ctx.oracleSourceCapture?.eventPlayer?[ctx.oracleSourceCapture.eventPlayer]:[];
    if(reference==='event-card-controller')return ctx.oracleSourceCapture?.eventController?[ctx.oracleSourceCapture.eventController]:[];
    if(reference==='event-card-owner'){const owner=(ctx.oracleSourceCapture?.eventCard||ctx.data?.card)?.owner;return owner?[owner]:[];}
    if(reference==='event-stack-v10'){const capture=ctx.oracleSourceCapture,object=capture?.eventStackV10||ctx.g.stack.find(row=>row.ctx&&row.ctx===capture?.eventTargetContextV13);return object&&ctx.g.stack.includes(object)?[object]:[];}
    if(reference==='event-card'){
      if(ctx.oracleReturnedEventV9){const {card,version}=ctx.oracleReturnedEventV9;return card.zone==='battlefield'&&card.zoneVersion===version?[card]:[];}
      const card=ctx.oracleSourceCapture?.eventCard||ctx.data?.card;return card&&card.zoneVersion===ctx.eventCardZoneVersion?[card]:[];
    }
    if (reference === 'you') return [ctx.you];
    if (reference === 'self') return sameBattlefieldSource(ctx) ? [ctx.src] : [];
    if (reference === 'created-tokens') {
      return (ctx._oracleCreatedTokens || []).filter(entry =>
        entry.card.zone === 'battlefield' && entry.card.zoneVersion === entry.zoneVersion)
        .map(entry => entry.card);
    }
    if (typeof reference === 'number') {
      const selected = ctx.targets && ctx.targets[reference];
      return (Array.isArray(selected) ? selected : [selected]).filter(Boolean);
    }
    return [];
  }

  MTG.oracleFlashGranted = (game,player,card,castOpts={}) => {
    // A spell's own conditional flash applies where it can be cast, not just
    // while that card is on the battlefield (CR 113.6e and 702.8).
    const definition=game.castDefinition(card,castOpts),adventure=castOpts.adventure&&definition.adventure;
    if(!castOpts.faceDownCast&&!adventure&&definition.oracleOptionalFlashV14&&definition.oracleOptionalCostV14&&castOpts.oracleOptionalCostV14)return true;
    if(!castOpts.faceDownCast&&!adventure&&!castOpts.splitHalf&&!castOpts.splitFuse&&
      definition.oracleSelfFlashConditions?.some(condition=>!condition||genericCondition(game,card,condition,player)))return true;
    const sources=game.bf().filter(source=>!source.faceDown&&!source.cur?.abilitiesDisabled&&
      source.def.oracleFlashPermissions?.some(permission=>permission.scope==='all'||source.ctrl===player));
    const temporary=(player.turnState.oracleFlashUntilTurn||[]).filter(permission=>permission.turn===game.turnNo);
    if(!sources.length&&!temporary.length)return false;
    // Preflight must inspect the spell being announced, before castMeta has
    // been replaced (and independently of any earlier cast of this object).
    const colors=castOpts.faceDownCast?[]:adventure?MTG.colorsOfCost(adventure.cost||''):
      definition.oracleSplit&&(castOpts.splitHalf||castOpts.splitFuse)?MTG.colorsOfCost(game.oracleSplitPrintedCost(card,castOpts)):
      definition.colorsOverride||MTG.colorsOfCost(definition.cost||'');
    const view=Object.defineProperties(Object.create(card),{
      zone:{value:'stack'},
      castMeta:{value:{spellColors:colors}},
      ...(castOpts.faceDownCast||adventure?{
        def:{value:{...definition,super:[],subtypes:adventure?['Adventure']:[]}},
        hasSub:{value:subtype=>!!adventure&&subtype==='Adventure'},
      }:{}),
    });
    const matches=(filter,source)=>genericTargetSpec({what:'spell',zone:'stack',spellFilter:filter},[],0)
      .filter(game,{kind:'spell',card:view,ctrl:player,castOpts},player,source);
    return sources.some(source=>
      (source.def.oracleFlashPermissions||[]).some(permission=>
        (permission.scope==='all'||source.ctrl===player)&&matches(permission.filter,source)))||
      temporary.some(permission=>matches(permission.filter,card));
  };

  async function genericDiscard(ctx, player, n, random = false) {
    if (!player || player.lost) return 0;
    n = Math.min(genericAmount(n, ctx), player.hand.length);
    if (!n) return 0;
    if (random) {
      await ctx.g.discard(player, MTG.shuffle(player.hand.slice(), ctx.g.rnd).slice(0, n));
      return;
    }
    const cards = await player.controller.decide(ctx.g, {
      type: 'chooseCards', from: player.hand, min: n, max: n,
      prompt: 'Discard ' + n + (n === 1 ? ' card' : ' cards'),
      aiHint: { kind: 'addlDiscard' },
    });
    const chosen = Array.isArray(cards) ? [...new Set(cards)].filter(card => player.hand.includes(card)).slice(0, n) : [];
    if (chosen.length !== n) return 0;
    const manaValue = Math.max(0, Number(chosen[0]?.mv) || 0);
    await ctx.g.discard(player, chosen);
    return manaValue;
  }

  function genericInlineToken(token) {
    const predefined=MTG.OracleV8PredefinedTokens?.inlineDefinition(token);
    if(predefined)return predefined;
    // Three historical v5 manifests stored the type word after the creature
    // subtypes. Preserve those manifests while correcting their runtime type.
    const extra=(token.subtypes||[]).filter(type=>['artifact','enchantment'].includes(type));
    if(extra.length)token={...token,name:token.name.replace(/ (?:artifact|enchantment)(?= |$)/g,''),types:[...new Set([...(token.types||['Creature']),...extra.map(type=>type[0].toUpperCase()+type.slice(1))])],subtypes:token.subtypes.filter(type=>!extra.includes(type))};
    // Batch 191 folded the color and keyword clauses into this token's name.
    // Keep its compiled ETB trigger so damage comes from the Dragon itself.
    if (token.name === "Reliquary Dragon that's all colors with flying, lifelink") {
      token={...token,name:'Reliquary Dragon',colors:['W','U','B','R','G'],keywords:['flying','lifelink'],
        oracle:'Flying, lifelink\n'+token.oracle};
    }
    // The Soul Tether half of Woodwork Prodigy omitted the artifact subtype.
    if (token.name==='Heartwood' && !token.subtypes?.length && token.types?.includes('Artifact')
        && token.oracle==='{T}: Add {R} or {G}.') token={...token,subtypes:['Heartwood']};
    const raw={
      name: token.name, cost: null, super: (token.super || []).slice(),
      types: (token.types || ['Creature']).slice(), subtypes: (token.subtypes || []).slice(),
      power: token.power===undefined?undefined:String(token.power), toughness: token.toughness===undefined?undefined:String(token.toughness), oracle: token.oracle||'',
      kws: (token.keywords || []).slice(), colorsOverride: (token.colors || []).slice(), isTokenDef: true,
    };
    if(token.operations?.length)Object.assign(raw,compileOracleScript({id:'oracle-token'},{raw,oracleId:'oracle-token',semanticClass:'creature-template',implementation:token.operations,implementedKeywords:token.keywords,oracleContracts:token.operations.map(op=>op.contract)}));
    // Inline tokens bypass buildDefs, where normal card activations get names.
    // Use the printed nonmana ability only if it is unambiguous.
    const ability=raw.abilities?.length===1 && raw.abilities[0];
    if (ability?.oracleCompiled && ability.label==='Oracle ability') {
      const lines=raw.oracle.split('\n').filter(line=>line.includes(': ')&&!line.includes(': Add '));
      if (lines.length===1) ability.label=lines[0].split(': ').slice(1).join(': ').replace(/\. Activate only as a sorcery\.$|\.$/,'');
    }
    return raw;
  }

  async function genericExplore(ctx, subject, version) {
    if(!subject)return;
    const current=()=>subject.zone==='battlefield'&&subject.zoneVersion===version;
    const snap=current()?ctx.g.snapshot(subject):subject.battlefieldLKI?.get(version);
    const explorer=snap?.ctrl;
    if(!explorer||explorer.lost)return;
    await MTG.oracleBeforeExploreV86?.(ctx,subject,version);
    const top=explorer.library.at(-1),topVersion=top?.zoneVersion;
    if(top){
      ctx.g.lg(`Explore: revealed ${top.name}.`);
      await ctx.g.revealToHuman({cards:[top],ctrl:explorer,kind:'reveal'});
    }
    if(top?.is('Land')){
      if(top.zone==='library'&&top.zoneVersion===topVersion)await ctx.g.move(top,'hand');
    }else{
      // CR 701.44: an empty library still takes the nonland branch. A source
      // that left can explore using LKI, but its new incarnation gets no counter.
      if(current())ctx.g.addCounters(subject,'+1/+1',1,false,explorer);
      if(top){
        const choice=await explorer.controller.decide(ctx.g,{
          type:'chooseOption',prompt:`${top.name}: leave it on top or put it into your graveyard?`,
          options:[{key:'top',label:'Top'},{key:'gy',label:'Graveyard'}],aiHint:{kind:'explore',card:top},
        });
        if(choice==='gy'&&top.zone==='library'&&top.zoneVersion===topVersion&&explorer.library.includes(top))await ctx.g.move(top,'graveyard');
      }
    }
    await ctx.g.emit('explored',{card:subject,player:explorer,snap,zoneVersion:version,exploredCard:top||null,exploredLand:!!top?.is('Land')});
  }

  function genericSearchMatches(card,what) {
    if(/^(?:Plains|Island|Swamp|Mountain|Forest)(?: or (?:Plains|Island|Swamp|Mountain|Forest))+$/.test(what)) return what.split(' or ').some(type=>card.hasSub(type));
    const type=what.replace(/ permanent$/i,'');
    return genericTypeMatches(card,what,card.zone) ||
      (card.hasSub(type) && (!/ permanent$/i.test(what) || genericTypeMatches(card,'permanent',card.zone)));
  }

  function genericCount(game,source,player,node,preserveNegative=false) {
    if(/-v(?:20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50|51|52|53|54|55|56|57|58|59|60|61|62|63|64|65|66|67|68|69|70|71|72|73|74|75|76|77|78|79|80|81|82|83|84|85|86|87|88|89|90|91|92|93|94|95|96|97)/.test(node?.kind||''))for(const handler of v20.handlers){const result=handler.count?.(game,source,player,node,v20.helpers);if(result!==undefined)return result;}
    if(node?.kind==='sacrificed-count-v19')return game.players.reduce((n,p)=>n+(p.turnState.oracleSacrificedV19||0),0);
    if(node?.kind==='transformed-permanents-v19')return game.bf().filter(card=>card.ctrl===player&&card.oracleFaces?.layout==='transform'&&card.oracleFace==='back').length;
    if(node.kind==='attacked-creature-count-v10'){const history=(node.youV18?player:game.turnPlayer)?.turnState?.oracleAttackersV10;return history?.turn===game.turnNo?history.count:0;}
    if(node.kind==='paid-colors')return genericAmount(node,{g:game,src:source,you:player});
    if(node.kind==='source-devoured-v9')return source?.meta?.oracleDevoured||0;
    if(typeof node==='number')return node;
    if(node.kind==='cast-mana-spent-v10')return Math.max(0,Number(source?.castMeta?.manaSpent)||0);
    if(node.kind==='difference-v10')return Math.max(0,genericCount(game,source,player,node.left,preserveNegative)-genericCount(game,source,player,node.right,preserveNegative));
    if(node.kind==='v8-permanent-count')return MTG.oracleV8PermanentCount(game,source,player,node);
    if(['casting-turn-count-v8','casting-live-count-v8'].includes(node.kind))return MTG.OracleV8CastingRules.count(game,source,player,node);
    if(node.kind==='source-attachments')return game.bf().filter(card=>card.attachedTo===source.iid&&(node.what==='permanent'||card.hasSub(node.what))).length;
    if(node.kind==='opponent-poison-total')return game.alivePlayers().filter(other=>other!==player).reduce((n,other)=>n+(other.poison||0),0);
    if(node.kind==='opponent-count')return game.alivePlayers().filter(other=>other!==player).length;
    if(node.kind==='creature-total-power')return game.creatures(player).reduce((total,card)=>total+card.power,0);
    if(node.kind==='devotion')return game.devotion(player,node.colors);
    if(node.kind==='turn-count')return player.turnState[node.field]||0;
    if(node.kind==='party'){
      const creatures=game.creatures(player),types=['Cleric','Rogue','Warrior','Wizard'];
      const assigned=new Map();
      const assign=(type,seen)=>{for(const card of creatures){if(seen.has(card)||!card.hasSub(type))continue;seen.add(card);if(!assigned.has(card)||assign(assigned.get(card),seen)){assigned.set(card,type);return true;}}return false;};
      return types.filter(type=>assign(type,new Set())).length;
    }
    if(node.kind==='source-counters')return source.counters[node.counter]||0;
    if(node.kind==='died-count')return game.diedThisTurn.filter(row=>row.types.includes('Creature')&&(!node.subtypeV16||row.subtypes?.includes(node.subtypeV16)||row.changeling)).length;
    if(node.kind==='max-stat'){const values=game.bf().filter(card=>node.filters.some(target=>genericTargetSpec(target,[],0).filter(game,card,player,source))).map(card=>card[node.stat]);return values.length?Math.max(...values,...(preserveNegative?[]:[0])):0;}
    if(node.kind==='sum')return node.values.reduce((sum,item)=>sum+genericCount(game,source,player,item,preserveNegative),0);
    if(node.kind==='life-total')return player.life;
    if(!['battlefield','graveyard','hand','library','exile'].includes(node.zone))throw new Error('Unknown Oracle count zone: '+node.zone);
    const owners=game.players.filter(p=>node.controller==='all'||(node.controller==='opponents'?p!==player:p===player));
    const cards=node.zone==='battlefield'?game.bf().filter(card=>owners.includes(card.ctrl)):owners.flatMap(p=>p[node.zone]||[]);
    if(!Array.isArray(cards)) throw new Error('Unknown Oracle count zone: '+node.zone);
    // Firecat and Farmhand count for their respective Burst only while
    // that spell computes its effect. Other name checks see the printed card.
    const burst=node.zone==='graveyard'&&node.name&&source?.name===node.name;
    const filtered=cards.filter(card=>(!node.other || card!==source) &&
      (!node.name||card.name===node.name||(burst&&card.def?.oracleBurstAliasV88===node.name)) && genericSearchMatches(card,node.what)&&(!node.filters||node.filters.some(target=>genericTargetSpec(target,[],0).filter(game,card,player,source)))).filter(card=>{
      if(!node.color)return true;
      const colors={white:'W',blue:'U',black:'B',red:'R',green:'G'};
      if(colors[node.color])return card.colors.includes(colors[node.color]);
      if(node.color==='colorless')return card.colors.length===0;
      if(node.color==='multicolored')return card.colors.length>1;
      if(node.color==='nonbasic')return !(card.def.super||[]).includes('Basic');
      throw new Error('Unknown Oracle count color '+node.color);
    });
    if(node.counterTotalV10)return filtered.reduce((sum,card)=>sum+(card.counters[node.counterTotalV10]||0),0);
    if(node.chromaV10)return filtered.reduce((sum,card)=>sum+[...String(card.def.cost||'').matchAll(/\{([^}]+)\}/g)].filter(match=>match[1].split('/').includes(node.chromaV10)).length,0);
    if(node.maxV10)return Math.max(0,...filtered.flatMap(card=>(node.maxV10==='pt'?['power','toughness']:[node.maxV10]).map(stat=>Number(card[stat])||0)));
    if(node.aggregate)return filtered.reduce((sum,card)=>sum+(Number(card[node.aggregate])||0),0);
    if(node.unique==='types')return new Set(filtered.flatMap(card=>card.def.types.map(type=>type==='Tribal'?'Kindred':type))).size;
    if(node.unique==='mana-values')return new Set(filtered.map(card=>card.mv)).size;
    if(node.unique==='power'||node.unique==='toughness')return new Set(filtered.map(card=>card[node.unique])).size;
    if(node.unique==='colors')return new Set(filtered.flatMap(card=>card.colors)).size;
    if(node.unique==='basic-land-types')return ['Plains','Island','Swamp','Mountain','Forest'].filter(type=>filtered.some(card=>card.hasSub(type))).length;
    return filtered.length;
  }

  async function genericOrder(ctx,cards,placement,random=false) {
    let order=cards.slice();
    if(random) MTG.shuffle(order,ctx.g.rnd);
    else if(order.length>1) {
      const chosen=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:order,min:order.length,max:order.length,
        prompt:'Order cards '+(placement==='top'?'top first':'for the bottom'),aiHint:{kind:'orderBottom'}});
      if(Array.isArray(chosen) && chosen.length===order.length && new Set(chosen).size===order.length && chosen.every(card=>order.includes(card))) order=chosen;
    }
    const present=order.filter(card=>ctx.you.library.includes(card));
    for(const card of present) ctx.you.library.splice(ctx.you.library.indexOf(card),1);
    if(placement==='top') ctx.you.library.push(...present.reverse());
    else ctx.you.library.unshift(...present.reverse());
  }

  function genericPreventionMatches(game,source,player,effect,data,locked) {
    if(effect.combat==='combat'&&!data.combat||effect.combat==='noncombat'&&data.combat)return false;
    if(effect.yourTurnOnly&&game.turnPlayer!==player)return false;
    if(effect.recipientPlayers&&!(data.target instanceof MTG.Player))return false;
    if(effect.sourceUnblocked&&(!data.src?.attacking||data.src.wasBlocked||data.src.blockedBy?.length))return false;
    const sourceView=data.src instanceof MTG.CardInst?Object.defineProperty(Object.create(data.src),'zone',{value:'battlefield'}):null;
    if(effect.sourceFilters&&!effect.sourceFilters.some(filter=>sourceView&&genericTargetSpec(filter,[],0).filter(game,sourceView,player,source)))return false;
    if(effect.recipientFilters&&!effect.recipientFilters.some(filter=>data.target instanceof MTG.CardInst&&genericTargetSpec(filter,[],0).filter(game,data.target,player,source)))return false;
    const matches=subject=>{
      if(!subject)return false;
      if(locked?.some(row=>subject.iid===row.iid&&subject.zoneVersion===row.version))return true;
      if(effect.target==='self'&&!locked&&subject===source)return true;
      if(effect.target==='attached-host'&&!locked&&subject.zone==='battlefield'&&subject.iid===source?.attachedTo)return true;
      if(effect.player==='you'&&subject===player)return true;
      return !!effect.filters?.some(filter=>subject instanceof MTG.CardInst&&genericTargetSpec(filter,[],0).filter(game,subject,player,source));
    };
    return effect.direction==='all'||effect.direction==='by'&&matches(data.src)||effect.direction==='to'&&matches(data.target)||effect.direction==='to and dealt by'&&(matches(data.src)||matches(data.target));
  }

  function protectionMatches(game,source,bearer,quality){
    if(!source)return false;
    if(quality.kind==='color')return source.colors?.includes(quality.value);
    if(quality.kind==='colorless')return source.colors?.length===0;
    if(quality.kind==='colored')return source.colors?.length>0;
    if(quality.kind==='monocolored')return source.colors?.length===1;
    if(quality.kind==='multicolored')return source.colors?.length>1;
    if(quality.kind==='type')return !!source.is?.(quality.value);
    if(quality.kind==='subtype')return !!source.hasSub?.(quality.value);
    if(quality.kind==='filters'){const view=Object.assign(Object.create(source),{zone:'battlefield'});return quality.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,view,bearer.ctrl,bearer));}
    return false;
  }

  MTG.Game.prototype.oracleDiscoverV9=async function(ctx,n){return MTG.WLM.discover(ctx,n);};

  async function runGenericEffect(ctx, effect) {
    if(effect.huatliNoBlockV62||/-v(?:20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50|51|52|53|54|55|56|57|58|59|60|61|62|63|64|65|66|67|68|69|70|71|72|73|74|75|76|77|78|79|80|81|82|83|84|85|86|87|88|89|90|91|92|93|94|95|96|97)/.test(effect.action||''))for(const handler of v20.handlers)if(await handler.effect?.(ctx,effect,v20.helpers))return;
    if(effect.action==='zone-exchange-v19'){
      const [first,second]=effect.zones;
      if(!['hand','graveyard','library'].includes(first)||!['hand','graveyard','library'].includes(second)||first===second)throw Error('Invalid zone exchange');
      const rows=[...ctx.you[first].map(card=>({card,from:first,to:second,version:card.zoneVersion})),...ctx.you[second].map(card=>({card,from:second,to:first,version:card.zoneVersion}))];
      await ctx.g.withGraveyardEntryBatch(async()=>{for(const row of rows)if(row.card.zone===row.from&&row.card.zoneVersion===row.version)await ctx.g.move(row.card,row.to);});
      return;
    }
    if(effect.action==='graveyard-edge-v19'){
      for(const player of genericEffectSubjects(ctx,effect.target))if(player instanceof MTG.Player){const card=player.graveyard[0];if(card)await ctx.g.move(card,'exile');}return;
    }
    if(effect.action==='random-destroy-v19'){
      const candidates=effect.allExceptOne?ctx.g.bf().filter(card=>card.is('Creature')):genericEffectSubjects(ctx,effect.target).filter(card=>card.zone==='battlefield');
      if(!candidates.length)return;
      const chosen=candidates[Math.floor(ctx.g.rnd()*candidates.length)],cards=effect.allExceptOne?candidates.filter(card=>card!==chosen):[chosen];
      await ctx.g.destroyMany(cards,{source:ctx.src});return;
    }
    if(effect.action==='sacrifice-except-v19'){
      const chosen=[];
      for(const player of ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you)){
        const pool=ctx.g.bf().filter(card=>card.ctrl===player),n=Math.min(effect.keep,pool.length);
        const answer=await player.controller.decide(ctx.g,{type:'chooseCards',from:pool,min:n,max:n,prompt:'Choose '+n+' permanents to keep',aiHint:{kind:'keep'}});
        const keep=[...new Set((answer||[]).filter(card=>pool.includes(card)))].slice(0,n);for(const card of pool)if(keep.length<n&&!keep.includes(card))keep.push(card);
        chosen.push(...pool.filter(card=>!keep.includes(card)).map(card=>({card,player,version:card.zoneVersion,snap:ctx.g.snapshot(card)})));
      }
      await ctx.g.sacrificeMany(null,chosen.filter(row=>row.card.zone==='battlefield'&&row.card.zoneVersion===row.version).map(row=>row.card));return;
    }
    if(effect.action==='unsuspect-v19'){for(const card of ctx.g.bf())if(card.is('Creature'))card.meta.suspected=false;ctx.g.recalc();return;}
    if(effect.action==='color-v18'){
      let colors=effect.colors;
      if(typeof colors==='string'){
        const choices=colors==='choose'?COLORS.map(c=>[c]):Array.from({length:31},(_,i)=>COLORS.filter((_c,j)=>((i+1)&(1<<j))!==0));
        const key=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Choose '+(colors==='choose'?'a color':'one or more colors'),options:choices.map((row,index)=>({key:String(index),label:row.join(', ')})),aiHint:{kind:'manaColor'}});
        colors=choices[Number(key)];if(!colors)throw Error('Invalid color choice');
      }
      for(const subject of genericEffectSubjects(ctx,effect.target)){
        const card=subject.kind==='spell'?subject.card:subject;
        if(!card||!['stack','battlefield'].includes(card.zone))continue;
        ctx.g.addOracleAnimation(card,{types:[],retainTypes:true,retainAllSubtypes:true,colors:colors.slice(),temporary:effect.temporary,stackColorV18:card.zone==='stack'});
      }return;
    }
    if(effect.action==='exchange-life-v18'){
      const players=[...(effect.withYou?[ctx.you]:[]),...genericEffectSubjects(ctx,effect.target)].filter(p=>p instanceof MTG.Player&&!p.lost);
      if(new Set(players).size!==2||players.length!==2)return;
      const [a,b]=players,[oldA,oldB]=players.map(p=>p.life),difference=Math.abs(oldA-oldB),oldYou=ctx.you.life;
      if(effect.maximumDifference!==undefined&&difference>effect.maximumDifference)return;
      const gainer=oldA<oldB?a:b;
      if(!difference||ctx.g.canGainLife(gainer)){
        if(oldA>oldB){await ctx.g.loseLife(a,difference,ctx.src.name);await ctx.g.gainLife(b,difference,ctx.src);}
        else if(oldB>oldA){await ctx.g.loseLife(b,difference,ctx.src.name);await ctx.g.gainLife(a,difference,ctx.src);}
      }
      if(effect.drawLost)await ctx.g.draw(ctx.you,Math.max(0,oldYou-ctx.you.life),ctx.src);
      if(effect.tokenDifference){const n=Math.abs(a.life-b.life);await ctx.g.makeTokens({name:'Horror',types:['Artifact','Creature'],subtypes:['Horror'],cost:'',colorsOverride:[],power:String(n),toughness:String(n),kws:[]},ctx.you);}
      return;
    }
    if(effect.action==='reverse-tap-v18'){const cards=ctx.g.bf().filter(c=>c.is('Creature')).map(card=>({card,tapped:card.tapped}));for(const {card,tapped}of cards)if(tapped)ctx.g.untap(card);else ctx.g.tap(card);return;}
    if(effect.action==='player-hexproof-v18'){ctx.g.untilEffects.push({kind:'playerHexproof',who:ctx.you,expires:effect.duration,whoTurn:ctx.you});return;}
    if(effect.action==='entry-tapped-v18'){ctx.g.untilEffects.push({kind:'entryTappedV18',expires:'eot',timestamp:ctx.g.nextOracleTimestamp()});return;}
    if(effect.action==='empty-mana-v18'){for(const p of genericEffectSubjects(ctx,effect.target)){const lost=Object.values(p.pool).reduce((n,x)=>n+x,0);p.pool={W:0,U:0,B:0,R:0,G:0,C:0};p.poolMeta=[];p.persistMana={};ctx.g.note('mana',{p});await MTG.OracleV74Static?.unspentMana(ctx.g,p,lost);}return;}
    if(JSON.stringify(effect).includes('"kind":"chosen-subtype-v16"'))effect=bindChosenSubtypeV16(effect,subtypeChoiceV16(ctx.oracleSourceCapture,ctx.src));
    if(effect.action==='reveal-top-v16'){
      for(const player of genericEffectSubjects(ctx,effect.who))if(player instanceof MTG.Player){const cards=player.library.slice(-genericAmount(effect.n,ctx)).reverse();if(cards.length)await ctx.g.revealToHuman({cards,ctrl:player,kind:'reveal',includeLands:true});}return;
    }
    if(effect.action==='discard-except-v14'){
      for(const player of genericEffectSubjects(ctx,effect.who))if(player instanceof MTG.Player&&!player.lost){
        const hand=player.hand.slice(),locks=hand.map(card=>({card,version:card.zoneVersion})),n=Math.min(hand.length,genericAmount(effect.n,ctx));
        let chosen=n?await player.controller.decide(ctx.g,{type:'chooseCards',prompt:'Choose cards to keep in hand',from:hand,min:n,max:n,aiHint:{kind:'keepCards'}}):[];
        if(locks.some(row=>row.card.zone!=='hand'||row.card.zoneVersion!==row.version||!player.hand.includes(row.card)))continue;
        chosen=[...new Set([chosen].flat().filter(card=>hand.includes(card)))];
        if(chosen.length!==n)chosen=hand.slice(0,n);
        await ctx.g.discard(player,hand.filter(card=>!chosen.includes(card)));
      }return;
    }
    if(effect.action==='repeat-v14'){const n=genericAmount(effect.n,ctx);for(let i=0;i<n;i++)await runGenericEffects(ctx,effect.effects);return;}
    if(effect.action==='unless-cost-v14'){
      const group=['each-player','each-opponent'].includes(effect.who),any=effect.who==='any-player-v14';
      const players=group||any?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(player=>effect.who!=='each-opponent'||player!==ctx.you):genericEffectSubjects(ctx,effect.who);
      const bind=value=>Array.isArray(value)?value.map(bind):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,['who','target'].includes(key)&&item===effect.who&&group?'unless-player':key==='operation'?item:bind(item)])):value;
      const unpaidEffects=group?bind(effect.effects):effect.effects;
      for(const player of players)if(player instanceof MTG.Player&&!player.lost){
        const child={...ctx,you:player},paidEffects=[],declinedEffects=[];let paid=false;
        const payment={action:'resolution-cost',payment:effect.payment,optional:true,effects:paidEffects,elseEffects:declinedEffects,unlessV14:true};
        await MTG.OracleV8Effects.run(child,payment,{subjects:genericEffectSubjects,amount:(value,context)=>genericAmount(value,{...context,you:ctx.you}),target:(...args)=>{const spec=genericResolutionTargetSpec(child,...args),index=args[0]?.excludeTargetV14;if(index===undefined)return spec;const filter=spec.filter;return {...spec,filter:(game,card,you,source)=>!genericEffectSubjects(ctx,index).includes(card)&&filter(game,card,you,source)};},sameSource:sameBattlefieldSource,
          damage:async(after,n)=>runGenericEffect({...ctx,oracleUnlessPlayer:player},{action:'damage',target:'unless-player',n}),effects:async(after,branch)=>{paid=branch===paidEffects;}});
        if(any){if(paid)return;}
        else if(!paid)await runGenericEffects({...ctx,oracleUnlessPlayer:player},unpaidEffects);
        else if(effect.paidEffectsV14)await runGenericEffects(ctx,effect.paidEffectsV14);
      }
      if(any)await runGenericEffects(ctx,unpaidEffects);
      return;
    }
    if(effect.durationV14==='next-turn'){
      const prior=new Set(ctx.g.untilEffects),inner={...effect};delete inner.durationV14;
      await runGenericEffect(ctx,inner);
      for(const record of ctx.g.untilEffects)if(!prior.has(record)&&record.expires==='eot')Object.assign(record,{expires:'untilTurnOf',whoTurn:ctx.you});
      return;
    }
    if(effect.action==='zone-random-v14'){
      for(const player of genericEffectSubjects(ctx,effect.who))if(player instanceof MTG.Player){
        const candidates=effect.filterV15?player[effect.zone].filter(card=>genericResolutionTargetSpec(ctx,effect.filterV15,[],0).filter(ctx.g,card,player,ctx.src)):player[effect.zone].slice();
        const rows=MTG.shuffle(candidates,ctx.g.rnd).slice(0,genericAmount(effect.n,ctx)).map(card=>({card,version:card.zoneVersion}));
        for(const {card,version}of rows)if(card.zone===effect.zone&&card.zoneVersion===version)await ctx.g.move(card,effect.destination);
      }return;
    }
    if(effect.action==='no-prevention-v10'){ctx.g.untilEffects.push({kind:'noDamagePrevention',expires:'eot'});return;}
    if(effect.action==='uncounterable-spell-v10'){for(const object of genericEffectSubjects(ctx,effect.target))if(ctx.g.stack.includes(object))object.oracleCantCounterV10=true;return;}
    if(effect.action==='next-uncounterable-v10'){ctx.g.untilEffects.push({kind:'nextUncounterableV10',who:ctx.you,quality:effect.quality,expires:'eot'});return;}
    if(effect.action==='retarget-single-v10'){for(const object of genericEffectSubjects(ctx,effect.target))await ctx.g.oracleRetargetSingleV10(object,ctx.you);return;}
    if(effect.action==='no-combat-assignment-v19'){if(ctx.src.zone==='battlefield'&&ctx.src.zoneVersion===(ctx.sourceZoneVersion??ctx.oracleSourceCapture?.zoneVersion))ctx.g.untilEffects.push({kind:'oracleNoCombatAssignmentV19',iid:ctx.src.iid,zoneVersion:ctx.src.zoneVersion,expires:'eot'});return;}
    if(effect.action==='return-dead-source-v10'){
      if(ctx.data?.card===ctx.src&&ctx.src.zone==='graveyard'&&ctx.src.zoneVersion===ctx.eventCardZoneVersion)await ctx.g.move(ctx.src,effect.destination,{ctrl:ctx.src.owner});return;
    }
    if(effect.action==='additional-land-v10'){ctx.g.untilEffects.push({kind:'oracleAdditionalLandV10',player:ctx.you,n:effect.n,expires:'eot'});return;}
    if(effect.action==='skip-v10'){for(const player of genericEffectSubjects(ctx,effect.who))if(player instanceof MTG.Player)ctx.g.untilEffects.push({kind:'oracleSkipV10',player,phase:effect.phase,n:effect.n,expires:effect.thisTurn?'eot':'never'});return;}
    if(effect.action==='prepare-v10'){for(const card of genericEffectSubjects(ctx,effect.target))MTG.oraclePrepareV10(ctx.g,card);return;}
    if(effect.action==='player-rule-v10'){
      const players=effect.who==='each-player'?ctx.g.alivePlayers():effect.who==='each-opponent'?ctx.you.opponents(ctx.g):genericEffectSubjects(ctx,effect.who);
      ctx.g.untilEffects.push({kind:'oraclePlayerRuleV10',rule:effect.rule,players,expires:'eot'});return;
    }
    if(effect.action==='hand-library-v10'){
      const from=ctx.you.hand.slice(),n=Math.min(effect.n,from.length);
      const picked=n?await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from,min:n,max:n,player:ctx.you,prompt:'Choose cards from your hand for your library',aiHint:{kind:'addlDiscard'}}):[];
      if(!Array.isArray(picked)||picked.length!==n||new Set(picked).size!==n||picked.some(card=>!from.includes(card)||card.zone!=='hand'))throw new Error('Invalid hand-to-library choice');
      for(const card of picked)await ctx.g.move(card,'library');
      if(effect.placement==='shuffle')MTG.shuffle(ctx.you.library,ctx.g.rnd);
      else await genericOrder(ctx,picked,effect.placement);
      return;
    }
    if(effect.action==='lose-game-v10'){await ctx.g.playerLoses(ctx.you,'Oracle instruction');return;}
    if(effect.action==='delay-v10'){
      ctx.g.delayed.push({on:effect.on,once:true,src:ctx.src,ctrl:ctx.you,name:ctx.src.name+' — delayed instruction',oracleDelayV10:effect,
        filter:(game,data)=>!effect.your||data.player===ctx.you,
        run:async later=>runGenericEffects({...later,targets:[]},effect.effects)});return;
    }
    if(effect.action==='with-x-v10'){
      const n=genericAmount(effect.value,ctx,true);
      const bind=node=>node?.kind==='bound-x-v10'?n:Array.isArray(node)?node.map(bind):node&&typeof node==='object'?Object.fromEntries(Object.entries(node).map(([key,child])=>[key,bind(child)])):node;
      for(const child of bind(effect.effects))await runGenericEffect(ctx,child);
      return;
    }
    if(effect.action==='kinship-v10'){
      const top=ctx.you.library.at(-1);if(!top)return;
      const yes=async prompt=>(await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt,options:[{key:'yes',label:'Yes'},{key:'no',label:'No'}],aiHint:{kind:'optTrigger',src:ctx.src}}))==='yes';
      if(!await yes('Kinship: look at the top card?'))return;
      await ctx.g.revealToHuman({cards:[top],ctrl:ctx.you,kind:'look',includeLands:true});
      const live=sameBattlefieldSource(ctx),history=ctx.src.battlefieldLKI?.get(ctx.sourceZoneVersion);
      const shared=[...MTG.CREATURE_SUBTYPES].some(type=>top.hasSub(type)&&(live?ctx.src.hasSub(type):history?.changeling||history?.subtypes.includes(type)));
      if(!shared||!await yes('Kinship: reveal '+top.name+'?'))return;
      await ctx.g.revealToHuman({cards:[top],ctrl:ctx.you,kind:'reveal',includeLands:true});
      await runGenericEffects(ctx,effect.effects,true);return;
    }
    if(effect.action==='radiance-v10'){
      const target=genericEffectSubjects(ctx,effect.target)[0];if(target?.zone!=='battlefield')return;
      const colors=target.colors.slice(),type=effect.what[0].toUpperCase()+effect.what.slice(1);
      const affected=[target,...ctx.g.bf().filter(card=>card!==target&&card.is(type)&&card.colors.some(color=>colors.includes(color)))];
      const version=new Map(affected.map(card=>[card,card.zoneVersion]));
      for(const child of effect.effects)await runGenericEffects({...ctx,targets:[affected.filter(card=>card.zoneVersion===version.get(card)&&card.zone==='battlefield')],_oracleTargetControllers:undefined},[child],true);
      return;
    }
    if(typeof effect.who==='number'&&Array.isArray(ctx.targets?.[effect.who])&&['gain-life','lose-life','draw','mill','discard'].includes(effect.action)){
      for(const player of genericEffectSubjects(ctx,effect.who)){const targets=ctx.targets.slice();targets[effect.who]=player;await runGenericEffect({...ctx,targets},effect);}return;
    }
    if(effect.action==='graveyard-v9'){for(const card of genericEffectSubjects(ctx,effect.target))await ctx.g.move(card,'graveyard');return;}
    if(effect.action==='no-damage-prevention-v9'){ctx.g.untilEffects.push({kind:'noDamagePrevention',expires:'eot'});return;}
    if(effect.action==='no-life-gain-v9'){ctx.g.untilEffects.push({kind:'lifeGainProhibitionV9',players:ctx.g.alivePlayers().filter(p=>effect.who==='all'||p!==ctx.you),expires:'eot'});return;}
    if(effect.action==='give-control-v9'){
      const player=genericEffectSubjects(ctx,effect.who)[0];
      for(const card of genericEffectSubjects(ctx,effect.target))if(card?.zone==='battlefield'&&player instanceof MTG.Player&&!player.lost)MTG.OracleV8Control.gain(ctx.g,card,player);
      ctx.g.recalc();return;
    }
    if(effect.action==='exchange-control-v9'){
      const subjects=effect.group?genericEffectSubjects(ctx,effect.target):[genericEffectSubjects(ctx,effect.target)[0],genericEffectSubjects(ctx,effect.otherTarget)[0]], [first,second]=subjects;
      if(subjects.length!==2||first===second||subjects.some(card=>!card||card.zone!=='battlefield'||card.phasedOut||card.ctrl.lost)||first.ctrl===second.ctrl)return;
      MTG.OracleV8Control.exchange(ctx.g,first,second);ctx.g.recalc();return;
    }
    if(effect.action==='player-shroud-v9'){ctx.g.untilEffects.push({kind:'playerShroudV9',who:ctx.you,expires:'eot'});return;}
    if(effect.action==='recruit-v9'){
      await ctx.g.draw(ctx.you,1,ctx.src);if(!ctx.you.hand.length)return;
      const pool=ctx.you.hand.slice(),picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:pool,min:1,max:1,prompt:'Recruit: discard a card',aiHint:{kind:'addlDiscard'}});
      if(!Array.isArray(picked)||picked.length!==1||!pool.includes(picked[0]))throw new Error('Invalid Recruit discard');
      const nonland=!picked[0].is('Land');await ctx.g.discard(ctx.you,picked);
      if(nonland)await ctx.g.makeTokens({name:'Human Soldier',cost:null,super:[],types:['Creature'],subtypes:['Human','Soldier'],power:'1',toughness:'1',colorsOverride:['W'],kws:[],oracle:'',isTokenDef:true},ctx.you,{n:1});
      return;
    }
    if(effect.action==='endure-v9'){
      const card=genericEffectSubjects(ctx,effect.target)[0],player=card?.ctrl||ctx.oracleSourceCapture?.controller||ctx.you,n=genericAmount(effect.n,ctx);
      let choice='spirit';
      if(card?.zone==='battlefield')choice=await player.controller.decide(ctx.g,{type:'chooseOption',prompt:'Endure: counters or a Spirit?',options:[{key:'counters',label:'Put '+n+' +1/+1 counters on '+card.name},{key:'spirit',label:'Create a '+n+'/'+n+' Spirit'}],aiHint:{kind:'oracleEndure',source:card,n}});
      if(!['counters','spirit'].includes(choice))throw new Error('Invalid Endure choice');
      if(choice==='counters')ctx.g.addCounters(card,'+1/+1',n,false,player);
      else await ctx.g.makeTokens({name:'Spirit',cost:null,super:[],types:['Creature'],subtypes:['Spirit'],power:String(n),toughness:String(n),colorsOverride:['W'],kws:[],oracle:'',isTokenDef:true},player,{n:1});
      return;
    }
    if(effect.action==='win-game-v9'){await MTG.WLM.win(ctx);return;}

    if(effect.action==='attach-v9'){
      const attachment=genericEffectSubjects(ctx,effect.attachment)[0],host=genericEffectSubjects(ctx,effect.target)[0];
      if(attachment?.zone!=='battlefield'||host?.zone!=='battlefield'||attachment===host||ctx.g.isProtectedFrom(host,attachment))return;
      if(attachment.hasSub('Equipment')&&(attachment.is('Creature')||!host.is('Creature')))return;
      const spec=attachment.hasSub('Aura')&&attachment.def.auraTarget?.[0];
      if(attachment.hasSub('Aura')&&(!spec||spec.filter&&!spec.filter(ctx.g,host,attachment.ctrl,attachment)))return;
      await ctx.g.attach(attachment,host);
      return;
    }
    // A separate "Choose target ..." sentence declares the spell/ability's
    // target group; later instructions use the same locked group. Target
    // announcement and resolution legality are handled by the generic route.
    if(effect.action==='target-declaration-v9')return;
    if(effect.action==='shuffle-source-v9'){
      if(ctx.so?.kind!=='spell')return;
      const owner=ctx.src.owner;
      if(!ctx.so.isCopy&&ctx.src.zone==='stack')await ctx.g.move(ctx.src,'library');
      MTG.shuffle(owner.library,ctx.g.rnd);
      return;
    }
    if(effect.action==='remove-keywords-v9'){
      const subjects=effect.filters?ctx.g.bf().filter(c=>effect.filters.some(f=>genericResolutionTargetSpec(ctx,f,[],0).filter(ctx.g,c,ctx.you,ctx.src))):genericEffectSubjects(ctx,effect.target);
      for(const card of subjects)if(card.zone==='battlefield')ctx.g.addOracleAnimation(card,{types:[],subtypes:[],keywords:[],colors:null,removeKeywords:effect.keywords,retainTypes:true,retainAllSubtypes:true,temporary:true});
      return;
    }
    if(effect.action==='choose-group-v9'){
      const subtype=effect.choice==='creature-type',values=subtype?[...MTG.CREATURE_SUBTYPES].sort():['W','U','B','R','G'];
      const harmful=effect.effects.some(e=>['destroy','exile','bounce','tap'].includes(e.operation)||e.power<0||e.toughness<0);
      const counts=Object.fromEntries(values.map(value=>[value,ctx.g.bf().filter(c=>subtype?c.hasSub(value):c.colors.includes(value)).reduce((n,c)=>n+((c.ctrl===ctx.you)!==harmful?1:-1),0)]));
      const selected=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:ctx.src.name+': choose '+(subtype?'a creature type':'a color'),options:values.map(key=>({key,label:key})),aiHint:subtype?{kind:'chooseType',counts}:{kind:'oracleColorChange',scores:counts}});
      if(!values.includes(selected))throw new Error('Invalid group characteristic choice');
      const effects=effect.effects.map(e=>({...e,filters:e.filters.map(({chosenGroupV9,...f})=>chosenGroupV9?{...f,...(subtype?{subtype:selected}:{color:{W:'white',U:'blue',B:'black',R:'red',G:'green'}[selected]})}:f)}));
      await runGenericEffects(ctx,effects);return;
    }
    if(effect.action==='choose-subtype-v10'){
      const values=[...MTG.CREATURE_SUBTYPES].filter(type=>!effect.exclude.includes(type)).sort();
      const nodes=value=>value.flatMap(node=>[node,...nodes(node.effects||[]),...nodes(node.elseEffects||[])]),all=nodes(effect.effects);
      const harmful=all.some(node=>node.action==='battlefield-group'&&(['destroy','exile','bounce','tap'].includes(node.operation)||node.operation==='pump'&&(node.power<0||node.toughness<0)));
      const grave=all.some(node=>node.action==='zone-select'&&node.zone==='graveyard');
      const counts=Object.fromEntries(values.map(type=>[type,(grave?ctx.you.graveyard:ctx.g.bf()).filter(card=>card.hasSub(type)).reduce((sum,card)=>sum+((card.ctrl===ctx.you)!==harmful?1:-1),0)]));
      const selected=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:ctx.src.name+': choose a creature type',options:values.map(key=>({key,label:key})),aiHint:{kind:'chooseType',counts}});
      if(!values.includes(selected))throw new Error('Invalid creature type choice');
      const bind=value=>value?.kind==='chosen-subtype-v10'?selected:Array.isArray(value)?value.map(bind):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,child])=>[key,bind(child)])):value;
      await runGenericEffects(ctx,bind(effect.effects));return;
    }
    if(effect.action==='player-choice-v9'){
      const players=effect.who==='each-player'?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you):effect.who==='each-opponent'?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(p=>p!==ctx.you):genericEffectSubjects(ctx,effect.who);
      for(const player of players){
        const choice=await player.controller.decide(ctx.g,{type:'chooseOption',prompt:'Use the optional effect of '+ctx.src.name+'?',options:[{key:'yes',label:'Yes'},{key:'no',label:'No'}],aiHint:{kind:'optTrigger',src:ctx.src}});
        if(choice==='yes')await runGenericEffects({...ctx,you:player},effect.effects);
      }return;
    }
    if(effect.action==='blight-v9'){
      const players=effect.who==='each-player'?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you):effect.who==='each-opponent'?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(p=>p!==ctx.you):genericEffectSubjects(ctx,effect.who);
      for(const player of players){
        if(!ctx.g.creatures(player).length)continue;
        if(effect.optional){const choice=await player.controller.decide(ctx.g,{type:'chooseOption',prompt:'Blight '+effect.n+'?',options:[{key:'yes',label:'Blight '+effect.n},{key:'no',label:'Decline'}],aiHint:{kind:'burningCuriosity',n:effect.n,src:ctx.src}});if(choice!=='yes')continue;}
        if(await MTG.E7.blight(ctx.g,player,effect.n,ctx.src))await runGenericEffects(ctx,effect.effects||[]);
      }return;
    }
    if(effect.action==='no-cast-v9'){
      const players=effect.who==='each-player'?ctx.g.alivePlayers():effect.who==='each-opponent'?ctx.g.alivePlayers().filter(p=>p!==ctx.you):genericEffectSubjects(ctx,effect.who);
      ctx.g.untilEffects.push({kind:'oracleNoCastV9',expires:effect.duration==='next-turn'?'untilTurnOf':effect.duration==='combat'?'combat':'eot',...(effect.duration==='next-turn'?{whoTurn:ctx.you}:{}),players,quality:effect.quality});return;
    }
    if(effect.action==='set-life-v9'){
      const fixed=effect.n?.kind==='lowest-life-v14'?genericAmount(effect.n,ctx,true):undefined;
      for(const player of effect.who==='each-player'?ctx.g.alivePlayers():genericEffectSubjects(ctx,effect.who)){
        const delta=(effect.double?player.life*2:fixed??genericAmount(effect.n,ctx,true))-player.life;
        if(delta>0)await ctx.g.gainLife(player,delta,ctx.src);else if(delta<0)await ctx.g.loseLife(player,-delta,ctx.src.name);
      }return;
    }
    if(effect.action==='player-sequence-v9'){
      const players=effect.who==='each-player'?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you):effect.who==='each-opponent'?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(player=>player!==ctx.you):genericEffectSubjects(ctx,effect.who);
      for(const player of players)await runGenericEffects({...ctx,targets:[player],oracleSequencePlayerV15:player},effect.effects);
      return;
    }
    if(effect.action==='initiative-v9')return ctx.g.takeInitiative(ctx.you,ctx.src);
    if(effect.action==='venture-v9')return ctx.g.venture(ctx.you,ctx.src);
    if(effect.action==='discover-v9')return ctx.g.oracleDiscoverV9(ctx,genericAmount(effect.n,ctx));
    if(effect.action==='turn-face-v17'){
      for(const card of genericEffectSubjects(ctx,effect.target)){
        if(card.zone!=='battlefield'||card.phasedOut)continue;
        if(effect.face==='down'){MTG.C14.faceDown(ctx.g,card);ctx.g.recalc();continue;}
        if(!card.faceDown||!card.meta.faceDownDef)continue;
        await MTG.CWW.forceFaceUp(ctx,card);
      }return;
    }
    if(effect.action==='discard-filtered-v17'){
      for(const player of genericEffectSubjects(ctx,effect.who))if(player instanceof MTG.Player){const cards=player.hand.filter(card=>genericResolutionTargetSpec(ctx,effect.filter,[],0).filter(ctx.g,card,player,ctx.src));await ctx.g.discard(player,cards);}return;
    }
    if(effect.action==='shuffle-targets-v17'){
      const player=genericEffectSubjects(ctx,effect.who)[0];if(!(player instanceof MTG.Player)||player.lost)return;
      for(const card of genericEffectSubjects(ctx,effect.target))if(card.zone==='graveyard'&&card.owner===player)await ctx.g.move(card,'library');
      MTG.shuffle(player.library,ctx.g.rnd);return;
    }
    if(effect.action==='shuffle-library-v9'){
      for(const player of genericEffectSubjects(ctx,effect.who))MTG.shuffle(player.library,ctx.g.rnd);
      return;
    }
    if(MTG.OracleV8NamedCounts.actions.has(effect.action))return MTG.OracleV8NamedCounts.run(ctx,effect,{subjects:genericEffectSubjects,effect:runGenericEffect});
    if(['source-controlled','source-controlled-tapped','source-tapped-v9','source-battlefield-v9'].includes(effect.duration)){
      const duration=MTG.OracleV8Untap.capture(ctx,{'source-controlled-tapped':'controlled-tapped','source-controlled':'controlled','source-tapped-v9':'tapped','source-battlefield-v9':'battlefield'}[effect.duration]);
      if(!MTG.OracleV8Untap.sourceValid(ctx.g,duration))return;
      const prior=new Set(ctx.g.untilEffects);
      if(effect.action==='pump'||effect.action==='pump-group'||effect.action==='battlefield-group'&&effect.operation==='pump'){
        const scopedPlayers=effect.action==='battlefield-group'&&typeof effect.target==='number'?genericEffectSubjects(ctx,effect.target):null;
        const cards=effect.filters?ctx.g.bf().filter(card=>(!scopedPlayers||scopedPlayers.includes(card.ctrl))&&effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0,ctx.data).filter(ctx.g,card,ctx.you,ctx.src))):genericEffectSubjects(ctx,effect.target);
        const multiplier=effect.multiplier?genericAmount(effect.multiplier,ctx):1,power=genericAmount(effect.power,ctx,true)*multiplier,toughness=genericAmount(effect.toughness,ctx,true)*multiplier;
        for(const card of cards)if(card.zone==='battlefield')ctx.g.untilEffects.push({kind:'oracleSourcePump',expires:'object',iid:card.iid,zoneVersion:card.zoneVersion,timestamp:ctx.g.nextOracleTimestamp(),power,toughness,keywords:effect.keywords||[]});
      }
      else await runGenericEffect(ctx,{...effect,duration:effect.action==='combat-restriction'?'eot':null});
      for(const record of ctx.g.untilEffects)if(!prior.has(record)&&['eot','object'].includes(record.expires))Object.assign(record,{sourceDuration:duration,expires:'sourceDuration'});
      ctx.g.recalc();return;
    }
    if(effect.action==='same-name-search-v8')return MTG.OracleV8NameSearch.run(ctx,effect,{subjects:genericEffectSubjects});
    if(effect.action==='same-name-group-v8')return MTG.OracleV8NameGroups.run(ctx,effect,{subjects:genericEffectSubjects,effect:runGenericEffect});
    if(effect.action==='no-hand-limit-v8'){ctx.g.grantNoMaximumHandSizeV74(ctx.you);return;}
    if(MTG.OracleV8Energy?.actions.has(effect.action))return MTG.OracleV8Energy.run(ctx,effect,{amount:genericAmount,run:runGenericEffects});
    if(MTG.OracleV8LandTypes?.actions.has(effect.action))return MTG.OracleV8LandTypes.run(ctx,effect,{subjects:genericEffectSubjects});
    if(MTG.OracleV8CounterTransfers?.actions.has(effect.action))return MTG.OracleV8CounterTransfers.run(ctx,effect,{subjects:genericEffectSubjects});
    if(MTG.OracleV8CounterEffects?.actions.has(effect.action))return MTG.OracleV8CounterEffects.run(ctx,effect,{subjects:genericEffectSubjects,filter:(filter,card)=>genericResolutionTargetSpec(ctx,filter,[],0,ctx.data).filter(ctx.g,card,ctx.you,ctx.src)});
    if(MTG.OracleV8Phasing?.actions.has(effect.action))return MTG.OracleV8Phasing.run(ctx,effect,{subjects:genericEffectSubjects,target:genericTargetSpec});
    if(MTG.OracleV8Characteristics?.actions.has(effect.action))return MTG.OracleV8Characteristics.run(ctx,effect,{subjects:genericEffectSubjects});
    if(effect.action==='reveal-card-v8')return MTG.OracleV8Revealed.run(ctx,effect,{run:runGenericEffects,target:genericTargetSpec});
    if(effect.action==='monstrosity-v8')return MTG.OracleV8CreatureUpgrades.run(ctx,effect,{amount:genericAmount});
    if(effect.action==='exploit-v8')return MTG.OracleV8Exploit.run(ctx,effect);
    if(effect.action==='role-token-v8')return MTG.OracleV8PredefinedTokens.run(ctx,effect,{subjects:genericEffectSubjects,inline:genericInlineToken,filter:(filter,card)=>genericResolutionTargetSpec(ctx,filter,[],0,ctx.data).filter(ctx.g,card,ctx.you,ctx.src)});
    if(effect.action==='next-draw-replacement-v8')return MTG.OracleV8DrawReplacements.run(ctx,effect,{subjects:genericEffectSubjects});
    if(effect.action==='choose-damage-source-v8')return MTG.OracleV8SourcePrevention.run(ctx,effect,{subjects:genericEffectSubjects});
    if(effect.action==='clash-v8')return MTG.OracleV8Clash.run(ctx,effect,{effect:runGenericEffect});
    if(effect.action==='coin-flip-v8')return MTG.OracleV8Coins.run(ctx,effect,{subjects:genericEffectSubjects,run:runGenericEffects});
    if(MTG.OracleV8DelayedObjects?.actions.has(effect.action))return MTG.OracleV8DelayedObjects.run(ctx,effect,{subjects:genericEffectSubjects,run:runGenericEffects,effect:runGenericEffect,filter:(filter,card)=>genericResolutionTargetSpec(ctx,filter,[],0,ctx.data).filter(ctx.g,card,ctx.you,ctx.src)});
    if(MTG.OracleV8TokenForms?.actions.has(effect.action))return MTG.OracleV8TokenForms.run(ctx,effect,{run:runGenericEffects,effect:runGenericEffect});
    if(effect.action==='install-trigger-v8')return MTG.OracleV8DelayedTriggers.install(ctx,effect,compileGenericTrigger);
    if(effect.action==='linked-untap-v8')return MTG.OracleV8Untap.run(ctx,effect,genericEffectSubjects);
    if(effect.action==='extra-turn-v8'){for(const player of genericEffectSubjects(ctx,effect.target))if(player instanceof MTG.Player&&!player.lost)for(let index=0;index<(effect.n??1);index++)ctx.g.scheduleExtraTurn(player);return;}
    if(effect.action==='extra-phase-v8'){
      const phase=ctx.g.phase;
      if(effect.after==='main'&&!['main1','main2'].includes(phase)||effect.after==='combat'&&phase!=='combat')return;
      ctx.g.scheduleAdditionalPhases(effect.phases);return;
    }
    if(ctx.oracleResolutionResults&&!ctx.oracleResultCaptureInner&&MTG.OracleV8Results.family(effect))return MTG.OracleV8Results.capture(ctx,effect,()=>runGenericEffect({...ctx,oracleResultCaptureInner:true},effect),{subjects:genericEffectSubjects,amount:genericAmount,target:(...args)=>genericResolutionTargetSpec(ctx,...args)});
    if(effect.action==='with-card-results-v8')return MTG.OracleV8Results.run(ctx,effect,{run:runGenericEffects,target:genericTargetSpec});
    if(MTG.OracleV8PlayPermissions?.actions.has(effect.action))return MTG.OracleV8PlayPermissions.run(ctx,effect,{subjects:genericEffectSubjects,amount:genericAmount,target:(...args)=>genericResolutionTargetSpec(ctx,...args)});
    if(MTG.OracleV8StackCopy?.actions.has(effect.action))return MTG.OracleV8StackCopy.run(ctx,effect,{subjects:genericEffectSubjects,amount:genericAmount,target:genericTargetSpec});
    if(effect.action==='grant-flash-turn-v8'){
      (ctx.you.turnState.oracleFlashUntilTurn||(ctx.you.turnState.oracleFlashUntilTurn=[])).push({turn:ctx.g.turnNo,filter:effect.filter});
      ctx.g.lg(`${ctx.you.name} may cast the permitted spells as though they had flash this turn.`,'effect');
      return;
    }
    if(MTG.OracleV8Library?.actions.has(effect.action))return MTG.OracleV8Library.run(ctx,effect,{amount:genericAmount,target:(...args)=>genericResolutionTargetSpec(ctx,...args),subjects:genericEffectSubjects});
    if(MTG.OracleV8MultizoneSearch?.actions.has(effect.action))return MTG.OracleV8MultizoneSearch.run(ctx,effect,{target:(...args)=>genericResolutionTargetSpec(ctx,...args),amount:genericAmount});
    if(MTG.OracleV8Linked?.actions.has(effect.action))return MTG.OracleV8Linked.run(ctx,effect,{subjects:genericEffectSubjects,amount:genericAmount,target:(...args)=>genericResolutionTargetSpec(ctx,...args),effects:runGenericEffects,sameSource:sameBattlefieldSource});
    if(MTG.OracleV8Effects?.actions.has(effect.action))return MTG.OracleV8Effects.run(ctx,effect,{subjects:genericEffectSubjects,amount:genericAmount,target:(...args)=>genericResolutionTargetSpec(ctx,...args),effects:runGenericEffects,sameSource:sameBattlefieldSource});
    if(MTG.OracleV8Copies?.actions.has(effect.action))return MTG.OracleV8Copies.run(ctx,effect,{subjects:genericEffectSubjects,amount:genericAmount,target:(...args)=>genericResolutionTargetSpec(ctx,...args),sameSource:sameBattlefieldSource,compile:operations=>compileOracleScript({id:'oracle-v8-copy-runtime'},{raw:{},implementation:operations})});
    if(effect.action==='damage-batch'){
      const hits=[],sourceCache=new Map();
      for(const hit of effect.hits){
        const cards=hit.filters?ctx.g.bf().filter(card=>(!hit.controllerPlayerV17||genericEffectSubjects(ctx,hit.controllerPlayerV17.target).includes(card.ctrl))&&hit.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0,ctx.data).filter(ctx.g,card,ctx.you,ctx.src))):hit.target==='each-opponent'?ctx.g.alivePlayers().filter(player=>player!==ctx.you):hit.target==='each-player'?ctx.g.alivePlayers():genericEffectSubjects(ctx,hit.target);
        if(hit.players)cards.push(...ctx.g.alivePlayers().filter(player=>hit.players==='each-player'||player!==ctx.you));
        if(!sourceCache.has(hit.source))sourceCache.set(hit.source,oracleDamageSource(ctx,hit.source));
        const n=genericAmount(hit.n,ctx),source=hit.sourceTarget!==undefined?genericEffectSubjects(ctx,hit.sourceTarget)[0]:sourceCache.get(hit.source);
        if(!source)continue;
        if(hit.sourceTarget!==undefined&&(source.zone!=='battlefield'||!source.is('Creature')))continue;
        for(const target of new Set(cards))hits.push({src:hit.selfDamageStat?target:source,target,n:hit.selfDamageStat?Math.max(0,target[hit.selfDamageStat]):n,opts:hit.exileDamagedThisTurn?{_oracleDamageRecipients:[]}:undefined});
      }
      ctx._oracleDamageDealt=await ctx.g.damageBatch(hits,{deferSBA:true});
      const recipients=hits.flatMap(hit=>hit.opts?._oracleDamageRecipients||[]);
      if(recipients.length)ctx.g.untilEffects.push({kind:'oracleDeathExile',expires:'eot',locked:recipients});
      return;
    }
    if(effect.n?.kind==='affected-player-count'){
      if(!['draw','gain-life','lose-life','mill','discard'].includes(effect.action))throw new Error('Unsupported player-scoped count action');
      const players=effect.who==='each-player'?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you):effect.who==='each-opponent'?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(player=>player!==ctx.you):genericEffectSubjects(ctx,effect.who);
      const fraction=effect.n.divide!==undefined;
      if(fraction&&(![2,3].includes(effect.n.divide)||!['up','down'].includes(effect.n.round)))throw new Error('Unsupported player-scoped fraction');
      const amounts=players.map(player=>{
        const amount=genericCount(ctx.g,ctx.src,player,effect.n.count)*(effect.n.multiply??1);
        return fraction?Math[effect.n.round==='up'?'ceil':'floor'](Math.max(0,amount)/effect.n.divide):amount;
      });
      let lost=0;
      for(const [index,player]of players.entries()){
        const child={...ctx,targets:[player]};
        await runGenericEffect(child,{...effect,who:0,n:amounts[index]});
        if(effect.action==='lose-life')lost+=child._oracleLifeLost||0;
      }
      if(effect.action==='lose-life')ctx._oracleLifeLost=lost;
      return;
    }
    if(effect.action==='counter-spells'){
      const objects=ctx.g.stack.filter(object=>genericResolutionTargetSpec(ctx,effect.filter,[],0).filter(ctx.g,object,ctx.you,ctx.src));
      let n=0;for(const object of objects)if(await ctx.g.counterStackObject(object))n++;
      if(effect.drawCounteredV18)await ctx.g.draw(ctx.you,n,ctx.src);return;
    }
    if(effect.action==='combat-mana'){
      const n=genericAmount(effect.n,ctx);if(n>0){ctx.you.pool.R=(ctx.you.pool.R||0)+n;(ctx.you.poolMeta||=[]).push({color:'R',n,persist:'combat',source:ctx.src,oracleManaOriginV86:{iid:ctx.src.iid,version:ctx.sourceZoneVersion??ctx.src.zoneVersion,name:ctx.src.name,controller:ctx.you.idx,snapshot:ctx.src.battlefieldLKI?.get(ctx.sourceZoneVersion)||ctx.g.snapshot(ctx.src,false)}});}await ctx.g.emit('firebend',{player:ctx.you,card:ctx.src,n});return;
    }
    if(effect.action==='look-face-v17'){
      for(const card of genericEffectSubjects(ctx,effect.target))if(card.zone==='battlefield'&&card.faceDown&&card.meta.faceDownDef){
        const visible=Object.assign(Object.create(card),{def:card.meta.mutateFaceUpDefinition||card.meta.faceDownDef,faceDown:false});
        await ctx.g.revealToHuman({cards:[visible],ctrl:ctx.you,kind:'look',includeLands:true});
      }return;
    }
    if(effect.action==='destroy-player-auras-v17'){
      const players=genericEffectSubjects(ctx,effect.who);await ctx.g.destroyMany(ctx.g.bf().filter(card=>card.hasSub(effect.subtype)&&players.includes(card.meta.cursedPlayer)));return;
    }
    if(effect.action==='exile-top'){
      const players=effect.who==='you'?[ctx.you]:effect.who==='each-player'?ctx.g.apnapFrom(ctx.g.turnPlayer):effect.who==='each-opponent'?ctx.g.apnapFrom(ctx.g.turnPlayer).filter(player=>player!==ctx.you):genericEffectSubjects(ctx,effect.who),n=genericAmount(effect.n,ctx);
      for(const player of players)for(const card of n>0?player.library.slice(-n).reverse():[]){
        await ctx.g.move(card,'exile',{revealFromLibrary:true,revealSource:ctx.src,revealController:ctx.you});if(card.zone!=='exile'||!effect.permission)continue;
        card.meta.playableBy=ctx.you;card.meta.spellsOnly=!!effect.permission.spellsOnly;card.meta.anyColor=!!effect.permission.anyColor;
        if(effect.permission.nextOwnTurn)card.meta.playableUntilOwnTurn=ctx.you.turnsStarted+1;else card.meta.playableUntil=ctx.g.turnNo;
      }return;
    }
    if(effect.action==='owner-library-choice'){
      for(const card of genericEffectSubjects(ctx,effect.target))if(card.zone===(effect.fromV14||'battlefield')){
        const player=effect.chooserV14==='you'?ctx.you:card.owner,zone=card.zone,version=card.zoneVersion;
        const choice=await player.controller.decide(ctx.g,{type:'chooseOption',prompt:'Put '+card.name+' on top or bottom?',options:[{key:'top',label:'Top'},{key:'bottom',label:'Bottom'}],aiHint:{kind:'oracleLibraryChoice',card}});
        if(card.zone===zone&&card.zoneVersion===version)await ctx.g.move(card,'library',{toBottom:choice==='bottom'});
      }return;
    }
    if(effect.action==='inspect-top'){
      const player=effect.who==='you'?ctx.you:genericEffectSubjects(ctx,effect.who)[0];if(!player)return;
      const cards=player.library.slice(-effect.n).reverse();if(!cards.length)return;
      if(effect.reveal)await ctx.g.revealToHuman({cards,ctrl:ctx.you,kind:'reveal',includeLands:true});
      if(!effect.reveal&&!ctx.you.isAI)await ctx.you.controller.decide(ctx.g,{type:'cardReveal',player:ctx.you,cards,kind:'look',private:true});
      const card=cards[0],mv=card.mv;let moved=false;
      if(effect.destination&&(!effect.filter||genericResolutionTargetSpec(ctx,effect.filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))){
        const selected=!effect.optionalMove||await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Move the inspected card?',options:[{key:'yes',label:'Move card'},{key:'no',label:'Leave card'}],aiHint:{kind:'optTrigger',src:ctx.src}})==='yes';
        if(selected){if(effect.revealSelected)await ctx.g.revealToHuman({cards:[card],ctrl:ctx.you,kind:'reveal',includeLands:true});if(effect.destination==='battlefield')await ctx.g.putPermanentOntoBattlefield(card,ctx.you,{tapped:effect.tapped});else await ctx.g.move(card,effect.destination);moved=true;}
      }
      if(!moved&&effect.otherwise&&card.zone==='library'){
        const selected=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Move the inspected card to '+effect.otherwise+'?',options:[{key:'yes',label:'Move card'},{key:'no',label:'Leave card'}],aiHint:{kind:'optTrigger',src:ctx.src}});
        if(selected==='yes')await ctx.g.move(card,effect.otherwise==='bottom'?'library':effect.otherwise,{toBottom:effect.otherwise==='bottom'});
      }
      if(effect.loseLife==='mana-value')await ctx.g.loseLife(ctx.you,mv,'Revealed card');return;
    }
    if(effect.action==='combat-restriction'){
      const cards=effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))):genericEffectSubjects(ctx,effect.target);
      const restriction=MTG.OracleV8CombatRestrictions?.bind(ctx,effect.restriction)||effect.restriction;
      for(const card of cards)if(card.zone==='battlefield')ctx.g.untilEffects.push({kind:'oracleCombatRestriction',expires:effect.duration==='next-turn'?'untilTurnOf':effect.duration,...(effect.duration==='next-turn'?{whoTurn:ctx.you}:{}),iid:card.iid,zoneVersion:card.zoneVersion,controller:ctx.you.idx,restriction});
      ctx.g.recalc();return;
    }
    if(effect.action==='grant-protection'){
      const cards=effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))):genericEffectSubjects(ctx,effect.target);
      const options=effect.choose==='color'?COLORS.map(color=>({key:color,label:color,quality:{kind:'color',value:color}})):['Artifact','Battle','Creature','Enchantment','Instant','Kindred','Land','Planeswalker','Sorcery'].map(type=>({key:type,label:type,quality:{kind:'type',value:type}}));
      for(const [i,quality]of (effect.alternatives||[]).entries())options.push({key:'extra-'+i,label:quality.value||quality.kind,quality});
      let shared;
      if(effect.choose&&effect.chooser==='you'){const choice=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Choose protection quality',options,aiHint:{kind:'oracleProtection',cards}});shared=options.find(option=>option.key===choice)?.quality||options[0].quality;}
      for(const card of cards)if(card.zone==='battlefield'){
        let quality=shared;
        if(effect.choose&&effect.chooser==='controller'){const choice=await card.ctrl.controller.decide(ctx.g,{type:'chooseOption',prompt:'Choose protection quality',options,aiHint:{kind:'oracleProtection',cards:[card]}});quality=options.find(option=>option.key===choice)?.quality||options[0].quality;}
        const qualities=effect.choose?[quality]:effect.qualities,iid=card.iid,version=card.zoneVersion;
        ctx.g.untilEffects.push({kind:'oracleProtection',expires:'eot',iid,zoneVersion:version,qualities,apply:(game,bf)=>{const current=bf.find(row=>row.iid===iid&&row.zoneVersion===version);if(current)for(const q of qualities)current.cur.protectionFrom.push((g,source,bearer)=>protectionMatches(g,source,bearer,q));}});
      }
      ctx.g.recalc();return;
    }
    if(effect.action==='death-exile'){
      const cards=effect.scope?[]:genericEffectSubjects(ctx,effect.target).filter(card=>card.zone==='battlefield');
      ctx.g.untilEffects.push({kind:'oracleDeathExile',expires:'eot',scope:effect.scope,controller:ctx.you.idx,locked:cards.map(card=>({iid:card.iid,version:card.zoneVersion}))});return;
    }
    if(effect.action==='exile-source'){
      const died=ctx.oracleSourceCapture?.zone==='graveyard'&&ctx.data?.card===ctx.src&&ctx.data.snap&&ctx.src.zone==='graveyard'&&ctx.src.zoneVersion===ctx.sourceZoneVersion;
      if(sameBattlefieldSource(ctx)||died)await ctx.g.move(ctx.src,'exile');return;
    }
    if(effect.action==='unless-cost'){
      const group=['each-player','each-opponent'].includes(effect.who);
      const players=group?ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(player=>effect.who==='each-player'||player!==ctx.you):effect.who==='you'?[ctx.you]:genericEffectSubjects(ctx,effect.who);
      for(const player of players){
        const choices=effect.payment.kind==='alternatives'?effect.payment.choices:[effect.payment];
        const plans=choices.map((cost,index)=>{
          const candidates=cost.zone?(cost.zone==='battlefield'?ctx.g.bf():player[cost.zone]).filter(card=>(cost.zone!=='battlefield'||card.ctrl===player)&&genericResolutionTargetSpec(ctx,cost.filter,[],0).filter(ctx.g,card,player,ctx.src)&&(cost.kind!=='sacrifice'||ctx.g.canSacrifice(card))):[];
          const payable=cost.kind==='mana'?ctx.g.canPayMana(player,MTG.parseCost(cost.mana)):cost.kind==='life'?ctx.g.canPayLife(player,cost.n):candidates.length>=cost.n;
          return {cost,candidates,payable,index};
        }).filter(plan=>plan.payable);
        let paid=false;
        if(plans.length){
          const multiple=choices.length>1;
          const options=plans.map(plan=>({key:multiple?'pay-'+plan.index:'yes',label:'Pay: '+(plan.cost.mana||plan.cost.kind+' '+plan.cost.n),payment:plan.cost}));options.push({key:'no',label:'Do not pay'});
          const choice=await player.controller.decide(ctx.g,{type:'chooseOption',player,prompt:'Pay to avoid the Oracle effect?',options,aiHint:{kind:'oracleUnlessPayment',cost:plans[0].cost.mana||null}});
          const plan=plans.find(plan=>choice===(multiple?'pay-'+plan.index:'yes'));
          if(plan){const {cost,candidates}=plan;
            if(cost.kind==='mana')paid=await ctx.g.payMana(player,MTG.parseCost(cost.mana));
            else if(cost.kind==='life')paid=!!await ctx.g.payLifeV92(player,cost.n,{source:ctx.src,reason:'Oracle payment'});
            else {
              let chosen;
              if(cost.random){chosen=candidates.slice();MTG.shuffle(chosen,ctx.g.rnd);chosen=chosen.slice(0,cost.n);}
              else chosen=await player.controller.decide(ctx.g,{type:'chooseCards',player,from:candidates,min:cost.n,max:cost.n,prompt:'Choose cards for Oracle payment',aiHint:{kind:cost.kind==='discard'?'addlDiscard':cost.kind==='sacrifice'?'sacCost':cost.kind==='tap'?'tapCost':'bounceCost',src:ctx.src}});
              if(Array.isArray(chosen)&&chosen.length===cost.n&&new Set(chosen).size===cost.n&&chosen.every(card=>candidates.includes(card))){
                if(cost.kind==='discard')await ctx.g.discard(player,chosen);
                else for(const card of chosen)if(cost.kind==='sacrifice')await ctx.g.sacrifice(player,card);else if(cost.kind==='return')await ctx.g.move(card,'hand');else ctx.g.tap(card);
                paid=true;
              }
            }
          }
        }
        if(!paid){
          const bind=value=>Array.isArray(value)?value.map(bind):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,['target','who'].includes(key)&&item===effect.who&&group?'unless-player':bind(item)])):value;
          await runGenericEffects({...ctx,oracleUnlessPlayer:player},group?effect.effects.map(bind):effect.effects);
        }
      }
      return;
    }
    if(['scale-pt','switch-pt','double-counters'].includes(effect.action)){
      if(effect.exponentV14!==undefined)effect={...effect,factor:Math.pow(2,genericAmount(effect.exponentV14,ctx))};
      const cards=effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))):genericEffectSubjects(ctx,effect.target);
      const rows=cards.filter(card=>card.zone==='battlefield').map(card=>({iid:card.iid,version:card.zoneVersion,power:card.power,toughness:card.toughness,counters:{...card.counters}}));
      for(const row of rows){
        if(effect.action==='double-counters'){const card=ctx.g.byIid(row.iid);for(const [kind,n]of Object.entries(row.counters))if(effect.counter==='all'||effect.counter===kind)ctx.g.addCounters(card,kind,n,false,ctx.you);continue;}
        ctx.g.untilEffects.push({kind:effect.action==='switch-pt'?'oraclePTSwitch':'oraclePTScale',expires:'eot',iid:row.iid,zoneVersion:row.version,...(effect.action==='scale-pt'?{apply:(game,bf)=>{const card=bf.find(card=>card.iid===row.iid&&card.zoneVersion===row.version);if(card){card.cur.power+=(effect.power?row.power:0)*(effect.factor-1);card.cur.toughness+=(effect.toughness?row.toughness:0)*(effect.factor-1);}}}:{})});
      }
      ctx.g.recalc();return;
    }
    if(effect.action==='prevent-all'){
      const locked=effect.target===undefined?null:genericEffectSubjects(ctx,effect.target).map(card=>({iid:card.iid,version:card.zoneVersion})),seat=ctx.you.idx,sourceId=ctx.src.iid;
      ctx.g.untilEffects.push({kind:'oracleDamagePrevention',expires:'eot',run:(game,data)=>genericPreventionMatches(game,game.byIid(sourceId),game.players[seat],effect,data,locked)?0:data.n});
      return;
    }
    if(effect.action==='goad'||effect.action==='suspect'){
      const cards=effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))):genericEffectSubjects(ctx,effect.target);
      for(const card of cards)if(card.zone==='battlefield'){
        if(effect.action==='suspect')card.meta.suspected=true;
        else {
          const version=card.zoneVersion,iid=card.iid,seat=ctx.you.idx;
          ctx.g.untilEffects.push({kind:'oracleGoad',expires:'untilTurnOf',whoTurn:ctx.you,apply:game=>{const current=game.bf().find(row=>row.iid===iid&&row.zoneVersion===version);if(current)(current.cur.goadedBy||(current.cur.goadedBy=[])).push(game.players[seat]);}});
        }
      }
      ctx.g.recalc();return;
    }
    if(effect.action==='reflexive-cost'){
      const cost=effect.cost,player=ctx.you;
      let candidates=[];
      if(cost.zone){
        const filter=genericResolutionTargetSpec(ctx,{...cost.filter,zone:cost.zone,controller:'you',excludeSelf:!!cost.filter.excludeSelf&&sameBattlefieldSource(ctx)},[],0).filter;
        candidates=(cost.zone==='battlefield'?ctx.g.bf().filter(card=>card.ctrl===player):player[cost.zone]).filter(card=>filter(ctx.g,card,player,ctx.src)&&(cost.action!=='sacrifice'||ctx.g.canSacrifice(card)));
        if(candidates.length<cost.n)return;
      }
      if(cost.life&&!ctx.g.canPayLife(player,cost.life)||cost.mana&&!ctx.g.canPayMana(player,MTG.parseCost(cost.mana),null,{reservedLife:cost.life||0})||cost.energy&&MTG.OracleV8Energy.count(player)<cost.energy)return;
      const answer=await player.controller.decide(ctx.g,{type:'chooseOption',prompt:'Pay the reflexive ability cost?',options:[{key:'yes',label:'Pay'},{key:'no',label:'Decline'}],aiHint:{kind:'optTrigger',src:ctx.src,
        effects:effect.reflexiveBody.effects,payment:cost,costCandidates:candidates,
        targetSpecs:(effect.reflexiveBody.targets||[]).map((target,index)=>genericResolutionTargetSpec(ctx,target,effect.reflexiveBody.effects,index))}});
      if(answer!=='yes')return;
      if(cost.energy&&!MTG.OracleV8Energy.spend(ctx.g,player,cost.energy,ctx.src))return;
      if(cost.mana&&!await ctx.g.payMana(player,MTG.parseCost(cost.mana),null,{reservedLife:cost.life||0}))return;
      if(cost.life&&!await ctx.g.payLifeV92(player,cost.life,{source:ctx.src,reason:'Reflexive ability cost'}))return;
      if(cost.zone){
        const keepTargets=candidates.filter(card=>effect.reflexiveBody.targets.some(target=>target.zone===cost.zone&&genericResolutionTargetSpec(ctx,target,[],0).filter(ctx.g,card,player,ctx.src)));
        const locks=new Map(candidates.map(card=>[card,card.zoneVersion]));
        const picked=await player.controller.decide(ctx.g,{type:'chooseCards',from:candidates,min:cost.n,max:cost.n,prompt:'Choose cards for the reflexive ability cost',aiHint:{kind:'reflexiveCost',keepTargets,src:ctx.src}});
        if(!Array.isArray(picked)||new Set(picked).size!==cost.n||picked.length!==cost.n||picked.some(card=>!candidates.includes(card)||card.zoneVersion!==locks.get(card)||card.zone!==cost.zone||cost.zone==='battlefield'&&card.ctrl!==player))return;
        if(cost.action==='sacrifice'){ctx.sacd=picked.map(card=>ctx.g.snapshot(card));await ctx.g.sacrificeMany(player,picked);}
        else if(cost.action==='blight-v14')await ctx.g.addM1(picked[0],cost.countersV14,player,true);
        else if(cost.action==='discard')await ctx.g.discard(player,picked);
        else if(cost.action==='reveal')await ctx.g.revealToHuman({cards:picked,ctrl:player,kind:'reveal'});
        else await ctx.g.moveGraveyardBatch(picked,'exile');
      }
      const body=effect.reflexiveBody;
      // CR 603.12: choose these targets only when the new trigger is put
      // on the Stack. Preserve its controller and original source identity.
      ctx.g.queueTrigger({src:ctx.src,ctrl:player,data:ctx.data,name:'When you do',oracleReflexive:effect,
        targets:(body.targets||[]).map((target,index)=>genericResolutionTargetSpec(ctx,target,body.effects,index)),
        prepareTargets:async child=>{for(const key of ['sourceIid','sourceTimestamp','sourceZoneVersion','oracleSourceCapture','eventCardZoneVersion','x','sacd'])if(ctx[key]!==undefined)child[key]=ctx[key];return true;},
        run:async child=>{
          if(body.optional){const use=await child.you.controller.decide(child.g,{type:'chooseOption',prompt:'Use the reflexive effect?',options:[{key:'yes',label:'Yes'},{key:'no',label:'No'}],aiHint:{kind:'optTrigger',src:child.src}});if(use!=='yes')return;}
          await runGenericEffects(child,body.effects);
        }});
      return;
    }
    if(effect.action==='zone-select'){
      const players=effect.who==='each-player'?ctx.g.alivePlayers():effect.who==='each-opponent'?ctx.g.alivePlayers().filter(p=>p!==ctx.you):effect.who==='you'?[ctx.you]:genericEffectSubjects(ctx,effect.who);
      const groups=[];
      for(const player of players){
        const from=player[effect.zone].filter(card=>genericResolutionTargetSpec(ctx,effect.filter,[],0).filter(ctx.g,card,player,ctx.src));
        let cards=from;
        if(effect.n!=='all'||effect.upTo){
          const max=effect.n==='all'?from.length:Math.min(genericAmount(effect.n,ctx),from.length),min=effect.upTo?0:max;
          if(!max)continue;
          const answer=await player.controller.decide(ctx.g,{type:'chooseCards',from,min,max,prompt:'Choose cards from your '+effect.zone,aiHint:{kind:effect.destination==='exile'?'exileGY':effect.zone==='hand'?'bestCard':'recur'}});
          if(!Array.isArray(answer)||new Set(answer).size!==answer.length||answer.length<min||answer.length>max||answer.some(card=>!from.includes(card)))throw new Error('Invalid Oracle zone choice');
          cards=answer;
        }
        groups.push({player,cards:cards.map(card=>({card,zoneVersion:card.zoneVersion}))});
      }
      const move=async()=>{
        for(const {player,cards}of groups)for(const {card,zoneVersion}of cards){
          if(card.zone!==effect.zone||card.zoneVersion!==zoneVersion)continue;
          if(effect.destination==='battlefield')await ctx.g.putPermanentOntoBattlefield(card,player,{tapped:!!effect.tapped,...(effect.attacking?{chooseAttacking:(game,entrant)=>game.combat&&game.phase==='combat'&&game.turnPlayer===player?game.chooseAttackingDestination(player,null,entrant,ctx.src.name):null}:{})});
          else await ctx.g.move(card,effect.destination);
        }
      };
      if(effect.destination==='battlefield')await ctx.g.withBattlefieldEntryBatch(move);else await move();
      return;
    }
    if(effect.action==='exile-resolving-spell'){
      if(ctx.so?.kind==='spell'&&!ctx.so.isCopy&&ctx.so.card===ctx.src&&ctx.src.zone==='stack')await ctx.g.move(ctx.src,'exile');return;
    }
    if(effect.action==='library-resolving-spell-v15'){
      if(ctx.so?.kind==='spell'&&!ctx.so.isCopy&&ctx.so.card===ctx.src&&ctx.src.zone==='stack')await ctx.g.move(ctx.src,'library',{toBottom:effect.position==='bottom'});return;
    }
    if(effect.action==='return-grave-source'){
      if(ctx.src.zone==='graveyard'&&ctx.src.zoneVersion===ctx.sourceZoneVersion){
        await ctx.g.move(ctx.src,effect.destination,{ctrl:ctx.you,tapped:effect.tapped,additionalCounters:effect.additionalCounters});
        if(effect.keywordsUntilEOTV21&&ctx.src.zone==='battlefield')MTG.E.pumpUntilEOT(ctx.g,ctx.src,0,0,effect.keywordsUntilEOTV21);
      }
      return;
    }
    if(effect.duration==='next-turn'||effect.duration==='combat'){
      const prior=new Set(ctx.g.untilEffects);await runGenericEffect(ctx,{...effect,duration:null});
      for(const record of ctx.g.untilEffects)if(!prior.has(record)&&record.expires==='eot'){record.expires=effect.duration==='combat'?'combat':'untilTurnOf';record.whoTurn=ctx.you;}return;
    }
    const n = genericAmount(effect.n, ctx);
    const subjects = genericEffectSubjects(ctx, effect.target);
    if(effect.action==='airbend-v10'){
      const cards=subjects.filter(card=>card.zone==='battlefield').map(card=>({card,version:card.zoneVersion}));
      await ctx.g.exileMany(cards.map(row=>row.card));
      if(cards.length)await ctx.g.emit('airbend',{player:ctx.you,card:ctx.src,cards:cards.map(r=>r.card)});
      for(const {card,version}of cards)if(!card.isToken&&card.zone==='exile'&&card.zoneVersion===version+1)card.meta.oracleAirbendV10=card.zoneVersion;
      return;
    }
    if(effect.action==='earthbend-v10'){
      if(subjects.some(c=>c.zone==='battlefield'))await ctx.g.emit('earthbend',{player:ctx.you,card:ctx.src,cards:subjects});
      // Fix X before animation can change the characteristics being counted.
      for(const card of subjects)if(card.zone==='battlefield'){
        ctx.g.addOracleAnimation(card,{types:['Creature'],subtypes:[],retainTypes:true,retainAllSubtypes:true,keywords:['haste'],power:0,toughness:0,temporary:false});
        ctx.g.addCounters(card,'+1/+1',n,false,ctx.you);
        await runGenericEffect({...ctx,targets:[card]},{action:'grant-operation',target:0,duration:'object-v10',operation:{kind:'generic-trigger',event:'lto',eventFilter:{kind:'observation-v9',self:true,diedOrExiledV10:true},effects:[{action:'reanimate',target:'event-card',controller:'owner',tapped:true,followReturnedV9:true,fromExileV10:true}],targets:[],optional:false,contract:'generic-trigger-effect'}});
      }return;
    }
    if(effect.action==='ability-loss-v8'){
      const cards=effect.controlledCreatures?subjects.flatMap(player=>ctx.g.creatures(player)):effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))):subjects;
      MTG.OracleV8AbilityLoss.add(ctx.g,cards,effect);return;
    }
    if(effect.action==='choose-keyword'){
      const answer=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Choose a keyword',options:effect.choices.map(key=>({key,label:key})),aiHint:{kind:'oracleKeyword',cards:subjects}}),keyword=effect.choices.includes(answer)?answer:effect.choices[0];
      for(const card of subjects)if(card.zone==='battlefield')MTG.E.pumpUntilEOT(ctx.g,card,effect.power,effect.toughness,[keyword]);return;
    }
    if(effect.action==='backup'){
      for(const card of subjects)if(card.zone==='battlefield'){
        ctx.g.addCounters(card,'+1/+1',n,false,ctx.you);
        if(card.iid===ctx.src.iid&&card.zoneVersion===ctx.sourceZoneVersion)continue;
        MTG.E.pumpUntilEOT(ctx.g,card,0,0,effect.keywords||[]);
        for(const operation of effect.operations)await runGenericEffect({...ctx,targets:[card]},{action:'grant-operation',target:0,operation});
      }return;
    }
    if(effect.action==='grant-operation'){
      const child=effect.operation.kind==='mana-source'&&manaUsesStack(effect.operation)?stackManaOperation(effect.operation):effect.operation;
      const mechanic=child.kind.startsWith('mechanic-')?compileGrantedMechanicV9(child):null;
      if(child.kind==='zone-replacement-v8'&&(child.scope!=='self'||child.from!=='battlefield'))throw new Error('Unsupported granted zone replacement');
      const grants=mechanic?mechanic.triggers.map(trigger=>({...trigger})):child.kind==='generic-trigger'?[].concat(child.event).map(event=>compileGenericTrigger({...child,event})):[child.kind==='zone-replacement-v8'?MTG.OracleV8ZoneReplacements.compile(child):child.kind==='mana-source'?compileGenericMana(child):compileGenericAbility(child)];
      const affected=(effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))):subjects).map(card=>({card,version:card.zoneVersion}));
      for(const {card,version}of affected)ctx.g.untilEffects.push({kind:'oracleGrantedOperation',expires:effect.duration==='object-v10'?'object':'eot',iid:card.iid,zoneVersion:version,field:mechanic||child.kind==='generic-trigger'?'extraTriggers':child.kind==='zone-replacement-v8'?'extraZoneReplacements':child.kind==='mana-source'?'extraMana':'extraAbilities',grants,keywords:[...(effect.keywords||[]),...(mechanic?.kws||[])],...(effect.grantConditionV64?{grantConditionV64:effect.grantConditionV64}:{})});
      ctx.g.recalc();return;
    }
    if(effect.action==='animate'){const cards=effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))):subjects;const animation={...effect,...(effect.power!==undefined?{power:genericAmount(effect.power,ctx,true)}:{}),...(effect.toughness!==undefined?{toughness:genericAmount(effect.toughness,ctx,true)}:{})};for(const card of cards)if(card.zone==='battlefield')ctx.g.addOracleAnimation(card,animation);return;}
    if(effect.action==='optional-sacrifice'){
      const from=ctx.g.bf().filter(card=>card.ctrl===ctx.you&&ctx.g.canSacrifice(card)&&genericResolutionTargetSpec(ctx,effect.filter,[],0).filter(ctx.g,card,ctx.you,ctx.src));
      if(!from.length)return;
      const picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from,min:0,max:1,prompt:'You may sacrifice a permanent',aiHint:{kind:'sacCost',src:ctx.src,optional:true}});
      if(Array.isArray(picked)&&picked.length===1&&from.includes(picked[0])){const sacd=[ctx.g.snapshot(picked[0])];await ctx.g.sacrifice(ctx.you,picked[0]);await runGenericEffects({...ctx,sacd},effect.effects);}return;
    }
    if(effect.action==='exile-until-source-leaves'){
      if(!sameBattlefieldSource(ctx))return;
      const duration={source:ctx.src,sourceZoneVersion:ctx.src.zoneVersion,cards:subjects.filter(card=>card.zone==='battlefield').map(card=>({card,zoneVersion:card.zoneVersion+1}))};
      (ctx.g.oracleExileDurations||(ctx.g.oracleExileDurations=[])).push(duration);
      await ctx.g.exileMany(duration.cards.map(entry=>entry.card));return;
    }
    if(effect.action==='tap-or-untap'){
      for(const card of subjects)if(card.zone==='battlefield'){
        const options=[{key:'tap',label:'Tap'},{key:'untap',label:'Untap'},...(effect.may?[{key:'none',label:'Leave unchanged'}]:[])];
        const choice=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Tap or untap '+card.name+'?',options,aiHint:{kind:'tapUntap',target:card}});
        if(choice==='tap')ctx.g.tap(card);else if(choice==='untap')ctx.g.untap(card);
      }return;
    }
    if(effect.action==='transform-self'){
      // A transforming permanent keeps its physical identity and swaps to its
      // other printed face. Leaving the battlefield resets it to the front.
      if(!sameBattlefieldSource(ctx))return;
      if(ctx.sourceTransformIid===ctx.src.iid&&ctx.sourceTransformCount!==undefined&&ctx.sourceTransformCount!==(ctx.src.oracleTransformCount||0))return;
      if(ctx.src.def.bomDaybound||ctx.src.def.bomNightbound)return;
      if(ctx.src.mutateState){await MTG.Mutate.transform(ctx.g,ctx.src);return;}
      const faces=MTG.OracleV8Faces?.physical(ctx.src);
      if(!faces||faces.faces.length!==2)return;
      const next=ctx.src.oracleFace==='back'?'front':'back';
      if(MTG.OracleV8Faces.faceDefinition(faces,next)?.types.some(type=>['Instant','Sorcery'].includes(type)))return;
      if(await MTG.oracleBeforeTransformV86?.(ctx.g,ctx.src,next)===false)return;
      if(MTG.OracleV8Faces.setFace(ctx.src,next)){
        ctx.src.oracleTransformCount=(ctx.src.oracleTransformCount||0)+1;
        ctx.g.recalc();
        ctx.g.lg(`${ctx.src.name} transforms.`,'effect');
        await ctx.g.emit('transformed',{card:ctx.src,face:next});
      }
      return;
    }
    if(effect.action==='gain-control'){
      const controlled=effect.filters?ctx.g.bf().filter(c=>(!effect.controllerPlayerV17||genericEffectSubjects(ctx,effect.controllerPlayerV17.target).includes(c.ctrl))&&effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,c,ctx.you,ctx.src))):subjects;
      for(const card of controlled)if(card.zone==='battlefield')MTG.OracleV8Control.gain(ctx.g,card,ctx.you,{temporary:!!effect.temporary});
      ctx.g.recalc();return;
    }
    if(effect.action==='unattach-equipment-v9'){
      for(const host of genericEffectSubjects(ctx,effect.target))for(const id of [...host.attachments]){const card=ctx.g.byIid(id);if(card?.hasSub('Equipment'))MTG.C1516.detach(ctx.g,card);}
      ctx.g.recalc();return;
    }
    if(effect.action==='base-pt'){
      const cards=effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(ctx.g,card,ctx.you,ctx.src))):subjects;
      const power=effect.power===undefined?undefined:genericAmount(effect.power,ctx,true),toughness=effect.toughness===undefined?undefined:genericAmount(effect.toughness,ctx,true);
      for(const card of cards)if(card.zone==='battlefield')ctx.g.addOracleBasePT(card,{power,toughness,keywords:effect.keywords||[],temporary:effect.temporary!==false});
      ctx.g.recalc();return;
    }
    if(effect.action==='sacrifice-unless-pay'){
      const choice=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Pay '+effect.cost+'?',options:[{key:'no',label:'Do not pay'},{key:'yes',label:'Pay '+effect.cost}],aiHint:{kind:'pay',cost:effect.cost}});
      if(choice!=='yes'||!await ctx.g.payMana(ctx.you,MTG.parseCost(effect.cost),{card:ctx.src}))if(sameBattlefieldSource(ctx)&&ctx.src.ctrl===ctx.you)await ctx.g.sacrifice(ctx.you,ctx.src);
      return;
    }
    const who = effect.who === 'you' ? ctx.you
      : typeof effect.who === 'number' || ['locked-player','target-controller','target-owner'].includes(effect.who?.kind) || ['event-player','event-card-controller','event-card-owner','unless-player','combat-defender-v9','sequence-player-v15','result-controller-v16'].includes(effect.who) ? genericEffectSubjects(ctx, effect.who)[0]
        : null;

    if (['draw', 'gain-life', 'mill', 'discard', 'discard-hand','token-inline','token-key'].includes(effect.action) &&
        ['each-player', 'each-opponent'].includes(effect.who)) {
      for (const player of ctx.g.alivePlayers().slice()) {
        if (effect.who === 'each-opponent' && player === ctx.you) continue;
        await runGenericEffect({...ctx, targets: [player]}, {...effect, who: 0});
      }
      return;
    }
    if (effect.action === 'discard-hand') {
      if (who) await ctx.g.discard(who, who.hand.slice());
      return;
    }
    if(effect.action==='draw-followup-v15'){
      const rows=[];await ctx.g.draw(ctx.you,n,ctx.src,{deferSBA:true,oracleUnreplacedDrawsV15:rows});
      const cards=rows.filter(row=>row.player===ctx.you&&row.card.zone==='hand'&&row.card.zoneVersion===row.version).map(row=>row.card);
      if(effect.reveal&&cards.length)await ctx.g.revealToHuman({cards,ctrl:ctx.you,kind:'reveal',includeLands:true});
      if(effect.discardNonland){await ctx.g.discard(ctx.you,cards.filter(card=>!card.is('Land')));return;}
      const count=Math.min(effect.discardN,cards.length);if(!count)return;
      const picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:cards,min:count,max:count,prompt:'Discard from the cards just drawn',aiHint:{kind:'cleanupDiscard'}});
      if(!Array.isArray(picked)||picked.length!==count||new Set(picked).size!==count||picked.some(card=>!cards.includes(card)))throw new Error('Invalid drawn-card discard');
      await ctx.g.discard(ctx.you,picked);return;
    }
    if(effect.action==='choose-permanents'){
      const players=ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(player=>effect.who==='each-player'||effect.who==='each-opponent'?effect.who==='each-player'||player!==ctx.you:player===who);
      const groups=[];
      for(const player of players){
        let candidates=ctx.g.bf().filter(card=>(effect.anyController||card.ctrl===player)&&genericResolutionTargetSpec(ctx,effect.filter,[],0).filter(ctx.g,card,player,ctx.src)&&(effect.operation!=='sacrifice'||effect.greatestPowerV64||ctx.g.canSacrifice(card)));
        if(effect.greatestManaValueV10){const greatest=Math.max(...candidates.map(card=>card.mv));candidates=candidates.filter(card=>card.mv===greatest);}
        if(effect.greatestPowerV64){const greatest=Math.max(...candidates.map(card=>card.power));candidates=candidates.filter(card=>card.power===greatest&&(effect.operation!=='sacrifice'||ctx.g.canSacrifice(card)));}
        const count=effect.n==='all'?candidates.length:Math.min(n,candidates.length);if(!count)continue;
        const minimum=effect.upTo?0:count;
        const picked=await player.controller.decide(ctx.g,{type:'chooseCards',from:candidates,min:minimum,max:count,prompt:'Choose permanents to '+effect.operation,aiHint:{kind:effect.operation==='counter-v10'?'counterTarget':['tap','untap'].includes(effect.operation)?'oraclePermanentChoice':effect.operation==='sacrifice'?'sacCost':'bounceCost',operation:effect.operation,src:ctx.src}});
        if(!Array.isArray(picked)||picked.length<minimum||picked.length>count||new Set(picked).size!==picked.length||picked.some(card=>!candidates.includes(card)))throw new Error('Invalid permanent choice');
        groups.push({player,cards:picked});
      }
      if(effect.operation==='counter-v10'){
        for(const card of groups.flatMap(group=>group.cards))ctx.g.addCounters(card,effect.counter,genericAmount(effect.counterN,ctx),false,ctx.you);
        return;
      }
      if(['tap','untap'].includes(effect.operation)){
        const changed=[];
        for(const card of groups.flatMap(group=>group.cards)){
          if(effect.operation==='untap'){if(ctx.g.untap(card,{deferEvent:true}))changed.push({card,player:card.ctrl});}
          else {const firstThisTurn=card.meta._firstTappedTurn!==ctx.g.turnNo;if(ctx.g.tap(card,{deferEvent:true}))changed.push({card,player:card.ctrl,firstThisTurn});}
        }
        ctx.g.recalc();for(const data of changed)await ctx.g.emit(effect.operation==='untap'?'becameUntapped':'becameTapped',data);
        return;
      }
      const previous=ctx.g._simultaneousLeaveSources,history=groups.flatMap(group=>group.cards.map(card=>({card,ctrl:card.ctrl,snap:ctx.g.snapshot(card)})));
      ctx.g._simultaneousLeaveSources=previous?previous.concat(history):history;
      try{for(const group of groups)if(effect.operation==='sacrifice')await ctx.g.sacrificeMany(group.player,group.cards);else if(effect.operation==='destroy')await ctx.g.destroyMany(group.cards);else if(effect.operation==='exile')await ctx.g.exileMany(group.cards);else if(['library-top-v15','library-bottom-v15'].includes(effect.operation)){for(const card of group.cards)await ctx.g.move(card,'library',{toBottom:effect.operation==='library-bottom-v15'});}else await ctx.g.bounceMany(group.cards);}
      finally{ctx.g._simultaneousLeaveSources=previous;await ctx.g.returnOracleExiles();}
      return;
    }
    if(effect.action==='copy-token'){
      const copies=effect.target==='self'?[(sameBattlefieldSource(ctx)?ctx.src:{def:ctx.oracleSourceCapture?.copiableDef||ctx.data?.snap?.def||ctx.src?.battlefieldLKI?.get(ctx.sourceZoneVersion)?.def})]:subjects;
      const made=[];
      for(const card of copies)if(card.def)made.push(...await ctx.g.copyPermanentToken(card,ctx.you,{n,nonlegendary:!!effect.nonlegendary,modPT:effect.modPT,copyKeywords:effect.copyKeywords,entryMeta:effect.haste?{oracleHaste:true}:undefined}));
      if(effect.delayed&&made.length){
        const captured=made.map(card=>({card,version:card.zoneVersion}));
        ctx.g.delayed.push({on:'endStep',src:ctx.src,ctrl:ctx.you,name:'Created token — '+effect.delayed,
          run:async delayedCtx=>{const cards=captured.filter(({card,version})=>card.zone==='battlefield'&&card.zoneVersion===version).map(row=>row.card);if(effect.delayed==='sacrifice')await delayedCtx.g.sacrificeMany(delayedCtx.you,cards.filter(card=>card.ctrl===delayedCtx.you));else await delayedCtx.g.exileMany(cards);}});
      }
      return;
    }
    if(effect.action==='face-down'){
      const made=[],players=genericEffectSubjects(ctx,effect.who??'you');
      for(const player of players){
        if(effect.kind==='manifest-dread'){for(let i=0;i<n;i++)made.push(await ctx.g.manifestDread(player));}
        else await ctx.g.withBattlefieldEntryBatch(async()=>{for(let i=0;i<n;i++)made.push(await (effect.kind==='cloak'?ctx.g.cloakTop(player):ctx.g.manifestTop(player)));});
      }
      if(effect.attachSourceV10&&sameBattlefieldSource(ctx))for(const card of made)if(card?.zone==='battlefield')await ctx.g.attach(ctx.src,card);
      if(effect.captureMadeV15)ctx.oracleManifestedV15=made.filter(card=>card?.zone==='battlefield').map(card=>({card,version:card.zoneVersion}));
      return;
    }
    if(effect.action==='bolster'){
      const creatures=ctx.g.creatures(ctx.you),minimum=Math.min(...creatures.map(card=>card.toughness)),from=creatures.filter(card=>card.toughness===minimum);
      if(!from.length)return;
      const picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from,min:1,max:1,prompt:'Bolster: choose a creature with the least toughness',aiHint:{kind:'counterTarget'}});
      if(!Array.isArray(picked)||picked.length!==1||!from.includes(picked[0]))throw new Error('Invalid mandatory bolster choice');
      ctx.g.addCounters(picked[0],'+1/+1',n,false,ctx.you);return;
    }
    if(effect.action==='populate'){
      for(let i=0;i<n;i++){
        const from=ctx.g.creatures(ctx.you).filter(card=>card.isToken);if(!from.length)break;
        const picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from,min:1,max:1,prompt:'Populate: choose a creature token',aiHint:{kind:'copyToken'}});
        if(!Array.isArray(picked)||picked.length!==1||!from.includes(picked[0]))throw new Error('Invalid mandatory populate choice');
        await ctx.g.copyPermanentToken(picked[0],ctx.you);
      }return;
    }
    if (effect.action === 'shuffle-library') {
      MTG.shuffle(ctx.you.library, ctx.g.rnd);
      return;
    }
    if (effect.action === 'create-emblem-v11') {
      const emblem=new MTG.CardInst({name:ctx.src.name+' emblem',cost:null,types:[],subtypes:[],super:[],kws:[],oracle:effect.text},ctx.you);
      emblem.zone='command';emblem.timestamp=ctx.g.nextOracleTimestamp();emblem.oracleEmblemV11=effect.operations;
      emblem.triggers=effect.operations.filter(operation=>operation.kind==='generic-trigger').flatMap(operation=>[].concat(operation.event).map(event=>compileGenericTrigger({...operation,event})));
      const statics=effect.operations.filter(operation=>operation.kind==='generic-static').map(compileGenericStatic);
      if(statics.length)emblem.apply=function(game,player,battlefield){for(const effect of statics)effect.apply(game,this,battlefield);};
      ctx.you.emblems.push(emblem);ctx.g.recalc();return;
    }
    if (effect.action === 'add-mana') {
      const manaPlayer=effect.who?genericEffectSubjects(ctx,effect.who)[0]:ctx.you;if(!(manaPlayer instanceof MTG.Player))return;
      const beforePool = {...manaPlayer.pool};
      const multiplier=effect.multiplier?genericAmount(effect.multiplier,ctx):1;
      let produce=effect.produce;
      if(effect.choices){const answer=await manaPlayer.controller.decide(ctx.g,{type:'chooseOption',prompt:'Choose mana',options:effect.choices.map((option,index)=>({key:String(index),label:Object.entries(option).map(([color,n])=>'{'+color+'}'.repeat(n)).join('')})),aiHint:{kind:'manaColor'}});produce=effect.choices[Number(answer)]||effect.choices[0];}
      if(produce.ANY){for(let i=0;i<(produce.n||1)*multiplier;i++){const answer=await manaPlayer.controller.decide(ctx.g,{type:'chooseOption',prompt:'Choose a mana color',options:COLORS.map(color=>({key:color,label:'{'+color+'}'})),aiHint:{kind:'manaColor'}});manaPlayer.pool[COLORS.includes(answer)?answer:COLORS[0]]++;}}
      else for (const [color, amount] of Object.entries(produce)) if([...COLORS,'C'].includes(color))manaPlayer.pool[color] += amount*multiplier;
      if (effect.restriction || effect.retainManaV11 || MTG.oracleRecordManaSpentV86) {
        const descriptor = compileGenericMana({produce: [{}], restriction: effect.restriction});
        const source = Object.assign(Object.create(ctx.src || null), {ctrl: manaPlayer});
        manaPlayer.poolMeta ||= [];
        for (const color of [...COLORS, 'C']) {
          const n = (manaPlayer.pool[color] || 0) - (beforePool[color] || 0);
          if (n > 0) manaPlayer.poolMeta.push({color,n,source,oracleManaOriginV86:{iid:ctx.src?.iid,version:ctx.sourceZoneVersion??ctx.src?.zoneVersion,name:ctx.src?.name,controller:manaPlayer.idx,snapshot:ctx.src?.battlefieldLKI?.get(ctx.sourceZoneVersion)||ctx.g.snapshot(ctx.src,false)},restrict: descriptor.restrict, restrictAbilities: descriptor.restrictAbilities, ...(effect.retainManaV11?{persist:effect.retainManaV11}:{})});
        }
      }
      ctx.g.note('mana', {p: manaPlayer});
      return;
    }
    if (effect.action === 'remove-counter') {
      for (const subject of subjects) if (subject.zone === 'battlefield') {
        ctx.g.removeCounters(subject, effect.counter, n);
      }
      ctx.g.recalc();
      return;
    }
    if (effect.action === 'battlefield-group') {
      const filters=effect.filters.map(target=>genericResolutionTargetSpec(ctx,target,[],0,ctx.data).filter);
      const scopedPlayers=effect.target!==undefined&&!effect.attachedToV12?genericEffectSubjects(ctx,effect.target).filter(player=>player instanceof MTG.Player):null;
      const attachedHosts=effect.attachedToV12?genericEffectSubjects(ctx,effect.target):null;
      const preserved=[...(effect.excludeCreatedV10?genericEffectSubjects(ctx,'created-tokens'):[]),...(effect.excludeTargetsV11||[]).flatMap(target=>genericEffectSubjects(ctx,target))];
      const affected=ctx.g.bf().filter(card=>(!effect.ownerPlayerV18||genericEffectSubjects(ctx,effect.ownerPlayerV18.target).includes(card.owner))&&!preserved.includes(card)&&(!scopedPlayers||scopedPlayers.includes(card.ctrl))&&(effect.includeHostV14&&attachedHosts?.includes(card)||(!attachedHosts||attachedHosts.some(host=>host.iid===card.attachedTo))&&filters.some(filter=>filter(ctx.g,card,ctx.you,ctx.src))));
      if(effect.includeHostV14||effect.filters.some(filter=>filter.attachedHost))affected.sort((a,b)=>Number(!!b.attachedTo)-Number(!!a.attachedTo));
      if(effect.operation==='destroy')ctx._oracleDestroyedCount=await ctx.g.destroyMany(affected,{source:ctx.src,noRegen:!!effect.noRegen});
      else if(effect.operation==='land-types-v15')await MTG.OracleV8LandTypes.run(ctx,{action:'set-basic-land-types-v8',target:0,types:effect.types,retain:effect.retain,...(effect.choose?{choose:true}:{}),duration:'eot'},{subjects:()=>affected});
      else if(effect.operation==='exile')await ctx.g.exileMany(affected);
      else if(effect.operation==='bounce')await ctx.g.bounceMany(affected);
      else if(effect.operation==='tap')for(const card of affected)ctx.g.tap(card);
      else if(effect.operation==='untap')for(const card of affected)ctx.g.untap(card);
      else if(effect.operation==='regenerate')for(const card of affected)card.regenShield=(card.regenShield||0)+1;
      else if(effect.operation==='pump'){
        // Count once as the effect resolves. Applying the first bonus can
        // change a power-based count, but must not change later recipients.
        const multiplier=effect.multiplier?genericAmount(effect.multiplier,ctx):1;
        const power=(typeof effect.power==='object'?genericAmount(effect.power,ctx):Number(effect.power||0))*multiplier;
        const toughness=(typeof effect.toughness==='object'?genericAmount(effect.toughness,ctx):Number(effect.toughness||0))*multiplier;
        for(const card of affected)MTG.E.pumpUntilEOT(ctx.g,card,power,toughness,effect.keywords||[]);
        if(effect.removeKeywordsV18)for(const card of affected)ctx.g.addOracleAnimation(card,{types:[],retainTypes:true,retainAllSubtypes:true,removeKeywords:effect.removeKeywordsV18,temporary:true});
        if(effect.toxicV10)MTG.oracleGrantToxicV10(ctx.g,affected,effect.toxicV10);
      }
      else if(effect.operation==='counter')for(const card of affected)ctx.g.addCounters(card,effect.counter,n,false,ctx.you);
      else if(effect.operation==='damage') {
        const recipients=[],source=oracleDamageSource(ctx);
        ctx._oracleDamageDealt=await ctx.g.damageBatch([...new Set([...affected,...(effect.players?ctx.g.alivePlayers():[])])].map(target=>({src:source,target,n})),{deferSBA:true,...(effect.exileDamagedThisTurn||effect.noRegenDamagedV15?{_oracleDamageRecipients:recipients}:{})});
        if(effect.exileDamagedThisTurn&&recipients.length)ctx.g.untilEffects.push({kind:'oracleDeathExile',expires:'eot',locked:recipients});
        if(effect.noRegenDamagedV15)for(const row of recipients){const card=ctx.g.byIid(row.iid);if(card?.zoneVersion===row.version)MTG.oracleForbidRegenerationV15(ctx.g,card);}
      }else throw new Error('Unknown Oracle group operation: '+effect.operation);
      return;
    }
    if(effect.action==='fight') {
      const implicitSource=effect.otherTarget===undefined;
      const a=implicitSource?(sameBattlefieldSource(ctx)?ctx.src:null):subjects[0];
      const b=implicitSource?subjects[0]:genericEffectSubjects(ctx,effect.otherTarget)[0];
      if(!a?.is('Creature')||a.zone!=='battlefield'||!b?.is('Creature')||b.zone!=='battlefield')return;
      ctx._oracleDamageDealt=await ctx.g.fight(a,b,{deferSBA:true});
      return;
    }
    if(effect.action==='bite') {
      const source=subjects[0],recipient=genericEffectSubjects(ctx,effect.otherTarget)[0];
      if(!source?.is('Creature')||source.zone!=='battlefield'||!recipient)return;
      const amount=Math.max(0,source[effect.stat])*(effect.multiplier||1);
      await ctx.g.damageAny(source,recipient,amount,{deferSBA:true});
      return;
    }
    if(effect.action==='move-to-library') {
      const died=effect.target==='self'&&ctx.oracleSourceCapture?.zone==='graveyard'&&ctx.data?.card===ctx.src&&ctx.data.snap&&ctx.src.zone==='graveyard'&&ctx.src.zoneVersion===ctx.sourceZoneVersion;
      const graveSource=effect.fromGraveV19&&effect.target==='self'&&ctx.src.zone==='graveyard'&&ctx.src.zoneVersion===ctx.sourceZoneVersion;
      const movedSubjects=effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0,ctx.data).filter(ctx.g,card,ctx.you,ctx.src))):died||graveSource?[ctx.src]:subjects;
      const simultaneous=effect.filters||movedSubjects.length>1;
      const previous=ctx.g._simultaneousLeaveSources;
      const batch=simultaneous?movedSubjects.filter(card=>card.zone==='battlefield').map(card=>({card,ctrl:card.ctrl,snap:ctx.g.snapshot(card)})):[];
      if(batch.length)ctx.g._simultaneousLeaveSources=previous?previous.concat(batch):batch;
      // Attached Auras included in the same event leave before their hosts.
      const ordered=simultaneous?movedSubjects.slice().sort((a,b)=>Number(!!b.attachedTo)-Number(!!a.attachedTo)):movedSubjects;
      try{for(const card of ordered)await ctx.g.move(card,'library',{toBottom:!!effect.bottom,...(batch.some(row=>row.card===card)?{battlefieldSnapshot:batch.find(row=>row.card===card).snap}:{})});}
      finally{if(batch.length){ctx.g._simultaneousLeaveSources=previous;MTG.StateTriggers?.settle(ctx.g);await ctx.g.returnOracleExiles();}}
      if(effect.depthV9!==undefined)for(const card of movedSubjects)if(card.zone==='library'){
        const library=card.owner.library,index=library.indexOf(card);if(index<0)continue;
        library.splice(index,1);library.splice(Math.max(0,library.length-effect.depthV9),0,card);
      }
      if(effect.shuffleAfter)for(const owner of new Set([...movedSubjects.map(card=>card.owner),...(effect.shuffleControllerV9?[ctx.you]:[])]))MTG.shuffle(owner.library,ctx.g.rnd);
      if(effect.ownerOrders)for(const owner of ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you)){
        const moved=movedSubjects.filter(card=>card.owner===owner&&card.zone==='library');
        if(moved.length>1)await genericOrder({...ctx,you:owner},moved,effect.bottom?'bottom':'top');
      }
      return;
    }
    if(effect.action==='counter-spell') {
      for(const object of subjects)if(ctx.g.stack.includes(object)&&(object.kind!=='spell'||!MTG.isUncounterable(ctx.g,object))){
        const payment=effect.unlessGeneric!==undefined?'{'+genericAmount(effect.unlessGeneric,ctx)+'}':effect.unlessPay;
        if(payment){const player=object.ctrl;const choice=await player.controller.decide(ctx.g,{type:'chooseOption',prompt:'Pay '+payment+' to prevent counter?',options:[{key:'no',label:'Do not pay'},{key:'yes',label:'Pay '+payment}],aiHint:{kind:'pay',cost:payment}});if(choice==='yes'&&await ctx.g.payMana(player,MTG.parseCost(payment),{card:object.card}))continue;}
        await ctx.g.counterStackObject(object,{source:ctx.src,toZone:effect.toZone||'graveyard'});
      }
      return;
    }

    if(effect.action==='conditional') {
      if(effect.condition?.kind==='player-condition-v15'||effect.condition?.kind==='relative-player-condition-v9'&&['locked-player','target-controller','target-owner'].includes(effect.condition.who?.kind)){
        const player=genericEffectSubjects(ctx,effect.condition.who)[0];if(!player)return;
        const matched=genericCondition(ctx.g,ctx.src,effect.condition.condition,player,ctx.oracleSourceCapture);
        await runGenericEffects(ctx,matched?effect.effects:effect.elseEffects||[],true);return;
      }
      const eventSubject=effect.conditionTarget==='event-card';
      const subject=effect.conditionTarget===undefined?ctx.src:eventSubject?(ctx.oracleSourceCapture?.eventCard||ctx.data?.card):genericEffectSubjects(ctx,effect.conditionTarget)[0];
      const returned=eventSubject&&ctx.oracleReturnedEventV9?.card===subject&&subject?.zone==='battlefield'&&subject.zoneVersion===ctx.oracleReturnedEventV9.version?ctx.oracleReturnedEventV9:null;
      const evidence=effect.conditionTarget===undefined?(ctx.oracleSourceCapture||(ctx.so?.kind==='spell'?{zoneVersion:ctx.src.zoneVersion,stats:{power:ctx.src.power,toughness:ctx.src.toughness,mv:ctx.g.stackSpellManaValue(ctx.so)},castFrom:ctx.so.from,castX:ctx.so.x,wasCast:!ctx.so.isCopy,castPhase:ctx.so.isCopy?null:ctx.src.castMeta?.castPhase,manaSpent:ctx.so.isCopy?0:ctx.so.manaSpent,paymentColorCounts:ctx.so.isCopy?{}:ctx.so.paymentColorCounts,kicked:ctx.so.kicked,castFlagsV10:ctx.so.castOpts,prowlPaidV20:!!ctx.so.castOpts?.c1920Prowl}:undefined)):eventSubject?{zoneVersion:ctx.eventCardZoneVersion}:undefined;
      if(returned&&evidence)evidence.zoneVersion=returned.version;
      if(eventSubject&&effect.targetSnapshotV10&&evidence){const snapshot=ctx.oracleSourceCapture?.eventSnap||ctx.data?.snap;if(snapshot)evidence.targetSnapshotV10=snapshot;}
      const saved=typeof effect.conditionTarget==='number'?ctx._oracleTargetControllers?.[effect.conditionTarget]?.[0]:null;
      const passed=!!subject&&genericCondition(ctx.g,subject,effect.condition,ctx.you,saved?{zoneVersion:saved.zoneVersion,stats:saved.stats,...(effect.targetSnapshotV10?{targetSnapshotV10:saved.snapshotV10,controller:saved.controller}:{})}:evidence);
      await runGenericEffects(ctx,passed?effect.effects:effect.elseEffects||[],true);
      return;
    }
    if(effect.action==='optional-payment') {
      const cost=effect.payment;
      if(cost.sacSelf && (!sameBattlefieldSource(ctx)||ctx.src.ctrl!==ctx.you)) return;
      if(cost.life&&!ctx.g.canPayLife(ctx.you,cost.life)|| cost.discard && !ctx.you.hand.length) return;
      if(cost.mana&&!ctx.g.canPayMana(ctx.you,MTG.parseCost(cost.mana),null,{reservedLife:cost.life||0}))return;
      const answer=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Pay the optional cost?',
        options:[{key:'yes',label:'Pay'},{key:'no',label:'Decline'}],aiHint:{kind:'optTrigger',src:ctx.src,
          effects:effect.effects,payment:cost,targets:ctx.targets}});
      if(answer!=='yes') return;
      if(cost.mana&&!await ctx.g.payMana(ctx.you,MTG.parseCost(cost.mana),null,{reservedLife:cost.life||0}))return;
      if(cost.life&&!await ctx.g.payLifeV92(ctx.you,cost.life,{source:ctx.src,reason:'Optional cost'}))return;
      if(cost.sacSelf) await ctx.g.sacrifice(ctx.you,ctx.src);
      if(cost.discard) {
        const cards=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:ctx.you.hand,min:1,max:1,prompt:'Discard a card',aiHint:{kind:'addlDiscard'}});
        if(!Array.isArray(cards)||cards.length!==1||!ctx.you.hand.includes(cards[0])) return;
        await ctx.g.discard(ctx.you,cards);
      }
      await runGenericEffects(ctx,effect.effects);
      return;
    }
    if(effect.action==='impulse') {
      const cards=ctx.you.library.slice(-n).reverse();
      for(const card of cards) {
        await ctx.g.move(card,'exile');if(card.zone!=='exile')continue;
        card.meta.playableBy=ctx.you;card.meta.spellsOnly=!!effect.spellsOnly;
        if(effect.nextOwnTurn)card.meta.playableUntilOwnTurn=ctx.you.turnsStarted+1;
        else card.meta.playableUntil=ctx.g.turnNo;
      }return;
    }
    if(effect.action==='reveal-hand'||effect.action==='reveal-random-card') {
      for(const player of genericEffectSubjects(ctx,effect.who)){
        if(!player||!Array.isArray(player.hand))continue;
        const cards=effect.action==='reveal-random-card'
          ? (player.hand.length?[player.hand[Math.floor(ctx.g.rnd()*player.hand.length)]]:[])
          : player.hand.slice();
        if(!cards.length){ctx.g.lg(`${player.name} has no cards in hand.`);continue;}
        await ctx.g.revealToHuman({cards,ctrl:effect.look?ctx.you:player,kind:effect.look?'look':'reveal',includeLands:true});
        ctx.g.lg(effect.action==='reveal-random-card'
          ? `${player.name} reveals ${cards[0].name} at random from their hand.`
          : effect.look?`${ctx.you.name} looks at ${player.name}'s hand (${cards.length}).`
            :`${player.name} reveals their hand (${cards.length}).`,'reveal');
      }return;
    }
    if(effect.action==='reveal-hand-discard') {
      for(const player of subjects) {
        await ctx.g.revealToHuman({cards:player.hand.slice(),ctrl:effect.lookV17?ctx.you:player,kind:effect.lookV17?'look':'reveal'});
        const candidates=player.hand.filter(card=>effect.filter?genericResolutionTargetSpec(ctx,effect.filter,[],0).filter(ctx.g,card,player,ctx.src):effect.what==='nonland'?!card.is('Land'):effect.what==='noncreature'?!card.is('Creature'):effect.what.includes(',')?!card.is('Creature')&&!card.is('Land'):genericSearchMatches(card,effect.what));
        if(!candidates.length)continue;
        const maximum=Math.min(candidates.length,effect.n===undefined?1:n),minimum=effect.upToV17?0:maximum;
        const picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:candidates,min:minimum,max:maximum,prompt:'Choose cards to discard',aiHint:{kind:'bestCard'}});
        if(Array.isArray(picked)&&picked.length>=minimum&&picked.length<=maximum&&new Set(picked).size===picked.length&&picked.every(card=>candidates.includes(card))){
          if(!effect.destination||effect.destination==='graveyard')await ctx.g.discard(player,picked);
          else {await ctx.g.move(picked[0],effect.destination);if(effect.destination==='library')MTG.shuffle(player.library,ctx.g.rnd);}
        }
      }return;
    }
    if(effect.action==='discard-redraw-v12'){
      if(effect.simultaneousV15){
        const players=ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(player=>effect.who==='each-player'||player!==ctx.you),selections=[];
        for(const player of players){
          const available=player.hand.slice(),versions=new Map(available.map(card=>[card,card.zoneVersion]));
          const answer=available.length?await player.controller.decide(ctx.g,{type:'chooseCards',player,from:available,min:0,max:available.length,prompt:'Discard cards, then draw that many',aiHint:{kind:'optionalLoot',redraw:true,src:ctx.src}}):[];
          const chosen=Array.isArray(answer)&&new Set(answer).size===answer.length&&answer.every(card=>available.includes(card))?answer:[];
          selections.push({player,chosen,versions,before:player.turnState.discardedN||0});
        }
        for(const row of selections)await ctx.g.discard(row.player,row.chosen.filter(card=>card.zone==='hand'&&card.zoneVersion===row.versions.get(card)&&row.player.hand.includes(card)));
        for(const row of selections)await ctx.g.draw(row.player,(row.player.turnState.discardedN||0)-row.before,ctx.src);
        return;
      }
      const player=genericEffectSubjects(ctx,effect.who)[0];if(!player||player.lost)return;
      const available=player.hand.slice(),maximum=Math.min(available.length,effect.max==='all'?available.length:effect.max);
      const minimum=Math.min(maximum,effect.minV15||0),answer=maximum?await player.controller.decide(ctx.g,{type:'chooseCards',player,from:available,min:minimum,max:maximum,prompt:'Discard cards, then draw that many',aiHint:{kind:minimum?'addlDiscard':'optionalLoot',redraw:true,src:ctx.src}}):[];
      const chosen=Array.isArray(answer)&&answer.length>=minimum&&answer.length<=maximum&&new Set(answer).size===answer.length&&answer.every(card=>available.includes(card)&&card.zone==='hand'&&player.hand.includes(card))?answer:available.slice(0,minimum);
      const before=player.turnState.discardedN||0;await ctx.g.discard(player,chosen);
      await ctx.g.draw(player,(player.turnState.discardedN||0)-before+effect.bonus,ctx.src);return;
    }
    if(effect.action==='discard-hand-draw'){
      const discarded=[],players=ctx.g.apnapFrom(ctx.g.turnPlayer||ctx.you).filter(player=>effect.who==='each-player'||effect.who==='each-opponent'?effect.who==='each-player'||player!==ctx.you:player===who);
      for(const player of players){const before=player.turnState.discardedN||0;await ctx.g.discard(player,player.hand.slice());discarded.push({player,n:(player.turnState.discardedN||0)-before});}
      for(const row of discarded)await ctx.g.draw(row.player,Math.max(0,(effect.n==='discarded'?row.n:n)+(effect.adjustV15||0)),ctx.src);
      return;
    }
    if(effect.action==='blink') {
      const departing=subjects.filter(card=>card.zone==='battlefield').flatMap(card=>(MTG.Mutate?.follow(card)||[{card,zoneVersion:card.zoneVersion+1}]).map(r=>({iid:r.card.iid,version:r.zoneVersion,owner:r.card.owner.idx})));
      await ctx.g.exileMany(subjects,{noCmdReplace:!effect.delayed});
      const captured=departing.filter(row=>{const card=ctx.g.byIid(row.iid);return card?.zone==='exile'&&card.zoneVersion===row.version&&!card.isToken;});
      if(!captured.length)return;
      // Resolve through the current game, including AI simulation clones.
      // All permanents leave together, then all surviving cards enter together.
      const restore=async next=>next.g.withBattlefieldEntryBatch(async()=>{
        for(const row of captured){const card=next.g.byIid(row.iid);if(card?.zone==='exile'&&card.zoneVersion===row.version)await next.g.putPermanentOntoBattlefield(card,effect.controller==='you'?next.you:next.g.players[row.owner],{tapped:!!effect.tapped,additionalCounters:effect.additionalCounters});}
      });
      if(effect.delayed)ctx.g.delayed.push({on:'endStep',once:true,ctrl:ctx.you,src:ctx.src,name:'Return exiled card',run:restore});
      else await restore(ctx);
      return;
    }
    if(effect.action==='order-top' || effect.action==='look-select') {
      const top=n>0?ctx.you.library.slice(-n).reverse():[];
      if(effect.action==='order-top') {await genericOrder(ctx,top,'top');return;}
      if(effect.revealAll) await ctx.g.revealToHuman({cards:top,ctrl:ctx.you,kind:'reveal'});
      const candidates=top.filter(card=>genericSearchMatches(card,effect.what)&&(!effect.filter||genericResolutionTargetSpec(ctx,effect.filter,[],0).filter(ctx.g,card,ctx.you,ctx.src)));
      const max=effect.max==='all'?candidates.length:effect.max||1;
      const picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:candidates,min:effect.required?Math.min(max,candidates.length):0,max,prompt:'Choose a card from the top of your library',aiHint:{kind:'bestCard'}});
      const selected=Array.isArray(picked)?[...new Set(picked)].filter(card=>candidates.includes(card)).slice(0,max):[];
      if(effect.reveal && selected.length) await ctx.g.revealToHuman({cards:selected,ctrl:ctx.you,kind:'reveal'});
      if(effect.destination==='battlefield')await ctx.g.withBattlefieldEntryBatch(async()=>{for(const card of selected)await ctx.g.putPermanentOntoBattlefield(card,ctx.you,{tapped:!!effect.tapped});});else for(const card of selected) await ctx.g.move(card,'hand');
      const rest=top.filter(card=>ctx.you.library.includes(card));
      if(effect.rest==='graveyard')await ctx.g.withGraveyardEntryBatch(async()=>{for(const card of rest)await ctx.g.move(card,'graveyard');});
      else if(effect.rest==='hand')for(const card of rest)await ctx.g.move(card,'hand');
      else await genericOrder(ctx,rest,'bottom',effect.random);
      return;
    }
    if(effect.action==='amass') {await MTG.E.amass(ctx.g,ctx.you,n,effect.subtype);return;}
    if(effect.action==='ring-tempts') {await MTG.E7.ringTempts(ctx.g,ctx.you);return;}
    if(effect.action==='learn') {
      if(MTG.OracleV89?.learn)return MTG.OracleV89.learn(ctx);
      if(!ctx.you.hand.length) return;
      const answer=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Learn: discard a card to draw a card?',options:[{key:'yes',label:'Discard and draw'},{key:'no',label:'Decline'}],aiHint:{kind:'optTrigger',src:ctx.src}});
      if(answer!=='yes') return;
      const chosen=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:ctx.you.hand,min:1,max:1,prompt:'Learn: discard a card',aiHint:{kind:'addlDiscard'}});
      if(!Array.isArray(chosen)||chosen.length!==1||!ctx.you.hand.includes(chosen[0])) return;
      await ctx.g.discard(ctx.you,chosen);await ctx.g.draw(ctx.you,1,ctx.src);return;
    }

    if (effect.action === 'draw') {
      if (who) {
        const selected=effect.upToV17?await who.controller.decide(ctx.g,{type:'chooseX',min:0,max:n,prompt:'Choose how many cards to draw',aiHint:{kind:'oracleResolutionX',drawMultiplier:1,max:n}}):n;
        if(Number.isInteger(selected)&&selected>=0&&selected<=n)await ctx.g.draw(who,selected,ctx.src);
      }
      return;
    }
    if (effect.action === 'gain-life') {
      if (who) await ctx.g.gainLife(who, n, ctx.src);
      return;
    }
    if (effect.action === 'lose-life') {
      ctx._oracleLifeLost=0;
      if (effect.who === 'each-opponent') ctx._oracleLifeLost=await ctx.g.loseLifeOpponents(ctx.src, ctx.you, n, 'Oracle effect');
      else if (effect.who === 'each-player') {
        for (const player of ctx.g.alivePlayers().slice()) ctx._oracleLifeLost+=await ctx.g.loseLife(player, n, 'Oracle effect');
      }
      else if (who) ctx._oracleLifeLost=await ctx.g.loseLife(who, n, 'Oracle effect');
      return;
    }
    if (effect.action === 'divided-damage-v8'||effect.action==='divided-counters-v16') {
      const source = oracleDamageSource(ctx, effect.source);
      const slot = (ctx.oracleTargetOffset || 0) + effect.target;
      const division = (ctx.so || ctx).damageDivision || [];
      const hits = subjects.flatMap(target => {
        const assignment = division.find(row => row.targetSlot === slot &&
          (target instanceof MTG.Player ? row.playerIdx === target.idx : row.iid === target.iid));
        return assignment ? [{src:source,target,n:assignment.n}] : [];
      });
      if(effect.action==='divided-counters-v16'){
        for(const hit of hits)if(hit.target.zone==='battlefield')ctx.g.addCounters(hit.target,effect.counter,hit.n,false,ctx.you);
        ctx.g.recalc();
      }else ctx._oracleDamageDealt = await ctx.g.damageBatch(hits, {deferSBA:true});
      return;
    }
    if (effect.action === 'damage') {
      const source=oracleDamageSource(ctx,effect.source);
      if (effect.target === 'each-opponent')ctx._oracleDamageDealt=await ctx.g.damageOpponents(source,ctx.you,n,{deferSBA:true,cantBePrevented:!!effect.cantBePreventedV10});
      else {
        const recipients=[];
        ctx._oracleDamageDealt=await ctx.g.damageBatch(subjects.map(target=>({src:source,target,n})),{deferSBA:true,cantBePrevented:!!effect.cantBePreventedV10,...(effect.exileDamagedThisTurn||effect.noRegenDamagedV15?{_oracleDamageRecipients:recipients}:{})});
        if(effect.exileDamagedThisTurn&&recipients.length)ctx.g.untilEffects.push({kind:'oracleDeathExile',expires:'eot',locked:recipients});
        if(effect.noRegenDamagedV15)for(const row of recipients){const card=ctx.g.byIid(row.iid);if(card?.zoneVersion===row.version)MTG.oracleForbidRegenerationV15(ctx.g,card);}
      }
      return;
    }
    if(effect.action==='forbid-regeneration-v15'){for(const card of subjects)MTG.oracleForbidRegenerationV15(ctx.g,card);return;}
    if (effect.action === 'pump') {
      const multiplier = effect.multiplier ? genericAmount(effect.multiplier, ctx) : 1;
      const affected=effect.filters?ctx.g.bf().filter(card=>effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0,ctx.data).filter(ctx.g,card,ctx.you,ctx.src))):subjects;
      for (const subject of affected) if (subject.zone === 'battlefield') {
        MTG.E.pumpUntilEOT(ctx.g, subject, (typeof effect.power==='object'?genericAmount(effect.power,ctx):Number(effect.power||0))*multiplier, (typeof effect.toughness==='object'?genericAmount(effect.toughness,ctx):Number(effect.toughness||0))*multiplier, effect.keywords || []);
      }
      if(effect.toxicV10)MTG.oracleGrantToxicV10(ctx.g,affected,effect.toxicV10);
      return;
    }
    if (effect.action === 'pump-group') {
      const allowed = new Set(['your-creatures', 'your-other-creatures', 'your-attacking-creatures', 'opponent-creatures', 'all-creatures', 'all-other-creatures']);
      if (!allowed.has(effect.who)) throw new Error('Unknown generic Oracle pump group: ' + effect.who);
      const matches=(game, card) =>
        (!effect.filters||effect.filters.some(filter=>genericResolutionTargetSpec(ctx,filter,[],0).filter(game,card,ctx.you,ctx.src))) &&
        (effect.who.startsWith('all-') || (effect.who === 'opponent-creatures' ? card.ctrl !== ctx.you : card.ctrl === ctx.you)) &&
        (!['your-other-creatures','all-other-creatures'].includes(effect.who) || card !== ctx.src || card.zoneVersion !== ctx.sourceZoneVersion) &&
        (effect.who !== 'your-attacking-creatures' || !!card.attacking);
      const power=genericAmount(effect.power,ctx,true),toughness=genericAmount(effect.toughness,ctx,true);
      if(effect.multiplier){
        const recipientRelative=effect.who==='your-attacking-creatures'&&effect.multiplier.kind==='count'&&effect.multiplier.other&&effect.multiplier.filters?.some(filter=>filter.attacking);
        const rows=ctx.g.bf().filter(card=>card.is('Creature')&&matches(ctx.g,card)).map(card=>({card,multiplier:genericAmount(effect.multiplier,recipientRelative?{...ctx,src:card,sourceZoneVersion:card.zoneVersion}:ctx)}));
        for(const row of rows)MTG.E.pumpUntilEOT(ctx.g,row.card,power*row.multiplier,toughness*row.multiplier,effect.keywords||[]);
      }else MTG.E.pumpAllUntilEOT(ctx.g,matches,power,toughness,effect.keywords||[]);
      return;
    }
    if (effect.action === 'counter') {
      for (const subject of subjects) if (subject.zone === 'battlefield') {
        if (effect.counter === '-1/-1') await ctx.g.addM1(subject, n, ctx.you, true);
        else ctx.g.addCounters(subject, effect.counter, n, false, ctx.you);
      }
      return;
    }
    if (effect.action === 'counter-group') {
      const allowed = new Set(['your-creatures', 'your-other-creatures']);
      if (!allowed.has(effect.who)) throw new Error('Unknown generic Oracle counter group: ' + effect.who);
      const affected = ctx.g.creatures(ctx.you).filter(card =>
        effect.who !== 'your-other-creatures' || card !== ctx.src || card.zoneVersion !== ctx.sourceZoneVersion);
      for (const subject of affected) {
        if (effect.counter === '-1/-1') await ctx.g.addM1(subject, n, ctx.you, true);
        else ctx.g.addCounters(subject, effect.counter, n, false, ctx.you);
      }
      return;
    }
    if (effect.action === 'destroy') {
      ctx._oracleDestroyedCount=await ctx.g.destroyMany(subjects,{source:ctx.src,noRegen:!!effect.noRegen});
      return;
    }
    if (effect.action === 'exile') {
      if(effect.simultaneousV15){await ctx.g.exileMany(subjects);return;}
      await ctx.g.withZKExileBatch(async () => {for (const subject of subjects) await ctx.g.exileCard(subject);});
      return;
    }
    if (effect.action === 'bounce' || effect.action === 'move-to-hand') {
      if(effect.simultaneousV15){await ctx.g.bounceMany(subjects);return;}
      for (const subject of subjects) {
        if(subject.kind==='spell'){
          const index=ctx.g.stack.indexOf(subject);if(index<0)continue;
          ctx.g.stack.splice(index,1);
          if(!subject.isCopy&&subject.card?.zone==='stack')await ctx.g.move(subject.card,'hand');
          ctx.g.note('stack',{});
        }else await ctx.g.move(subject, 'hand');
      }
      return;
    }
    if (effect.action === 'reanimate') {
      await ctx.g.withBattlefieldEntryBatch(async () => {
      for (const subject of subjects) if (subject.zone === 'graveyard'||effect.fromExileV10&&subject.zone==='exile') {
        const controller=effect.controller==='you'?ctx.you:subject.owner;
        await ctx.g.putPermanentOntoBattlefield(subject,controller,{tapped:!!effect.tapped,...(effect.additionalCountersV9?{additionalCounters:effect.additionalCountersV9}:{}),...(effect.entryAnimationV10?{entryAnimation:effect.entryAnimationV10}:{}),...(effect.attacking?{chooseAttacking:(game,entrant)=>game.combat&&game.phase==='combat'&&game.turnPlayer===controller?game.chooseAttackingDestination(controller,null,entrant,ctx.src.name):null}:{})});
        if(effect.followReturnedV9&&subject===ctx.src&&subject.zone==='battlefield')ctx.oracleReturnedSourceV9={card:subject,version:subject.zoneVersion};
        if(effect.followReturnedV9&&subject===(ctx.oracleSourceCapture?.eventCard||ctx.data?.card)&&subject.zone==='battlefield')ctx.oracleReturnedEventV9={card:subject,version:subject.zoneVersion};
      }
      });
      return;
    }
    if (effect.action === 'regenerate') {
      for (const subject of subjects) if (subject.zone === 'battlefield') subject.regenShield += 1;
      return;
    }
    if (effect.action === 'unblockable-until-eot') {
      for (const subject of subjects) if (subject.zone === 'battlefield') {
        const version = subject.zoneVersion;
        ctx.g.untilEffects.push({ expires: effect.duration === 'combat' ? 'combat' : 'eot', apply: (game) => {
          if (subject.zone === 'battlefield' && subject.zoneVersion === version) subject.cur.unblockable = true;
        }});
      }
      ctx.g.recalc();
      return;
    }
    if (effect.action === 'attach-source') {
      const eventCard=ctx.oracleSourceCapture?.eventCard||ctx.data?.card;
      const useEvent=!ctx.src.hasSub('Equipment')&&!ctx.src.hasSub('Aura')&&eventCard?.hasSub('Equipment');
      const attachment=useEvent?eventCard:ctx.src;
      const version=ctx.oracleSourceCapture?.eventCardZoneVersion??ctx.eventCardZoneVersion;
      if(useEvent?attachment.zone==='battlefield'&&attachment.zoneVersion===version:sameBattlefieldSource(ctx)){
        let hosts=subjects;
        if(effect.chooseOneV9&&hosts.length>1){const picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:hosts,min:1,max:1,prompt:'Choose the created creature to equip',aiHint:{kind:'attach'}});if(!Array.isArray(picked)||picked.length!==1||!hosts.includes(picked[0]))throw new Error('Invalid created attachment choice');hosts=picked;}
        for(const subject of hosts)await ctx.g.attach(attachment,subject);
      }
      return;
    }
    if (effect.action === 'prevent-next') {
      for (const subject of subjects) ctx.g.untilEffects.push({
        kind: 'oraclePreventNextAmount', target: subject, zoneVersion: subject.zoneVersion, remaining: n, expires: 'eot',
        ...(effect.combat ? {combat:true} : {}), ...(effect.direction==='by' ? {direction:'by'} : {}),
      });
      return;
    }
    if (effect.action === 'draw-next-upkeep') {
      const turn = ctx.g.turnNo;
      ctx.g.delayed.push({on:'upkeep',ctrl:ctx.you,src:ctx.src,once:true,name:'Draw a card',
        filter: game => game.turnNo > turn, run: async delayed => { await delayed.g.draw(delayed.you,n); }});
      return;
    }
    if (effect.action === 'search-library') {
      // Resolve legacy selectors through the common search lifecycle, including
      // search control, replacement of found cards and version-locked placement.
      const type = effect.what.toLowerCase();
      const spec=effect.filter&&genericResolutionTargetSpec(ctx,effect.filter,[],0);
      const filter=(game,card)=>{
        if(effect.name&&card.name!==effect.name)return false;
        if(spec&&!spec.filter(game,card,ctx.you,ctx.src))return false;
        if(effect.maxMv!=null&&card.mv>effect.maxMv)return false;
        if(type==='basic land')return card.is('Land')&&(card.def.super||[]).includes('Basic');
        return genericSearchMatches(card,effect.what);
      };
      // CR 701.23d: a structural card selector adds no stated quality.
      const structural=!effect.filter||effect.filter.what==='card'&&Object.keys(effect.filter).every(key=>['what','zone','controller','min','max'].includes(key));
      const unrestricted=type==='card'&&!effect.name&&effect.maxMv==null&&structural;
      return MTG.OracleV8Library.search(ctx,{
        n,reveal:effect.reveal,
        ...(unrestricted?{unrestricted:true}:{filter:{what:type.includes('land')?'land':type}}),
        placements:[{destination:effect.destination==='library-top'?'top':effect.destination,n:'all',tapped:effect.tapped}],
      },{amount:value=>value,target:()=>({filter})},ctx.you,ctx.you,{promptEmpty:true});
    }
    if (effect.action === 'return-source-to-hand') {
      if (ctx.src && (ctx.src.zone === 'stack'&&ctx.so?.card===ctx.src&&!ctx.so.isCopy||
          ['battlefield','graveyard'].includes(ctx.src.zone)&&ctx.src.zoneVersion === ctx.sourceZoneVersion)) {
        await ctx.g.move(ctx.src, 'hand');
      }
      return;
    }
    if (effect.action === 'sacrifice-source') {
      if (sameBattlefieldSource(ctx) && ctx.src.ctrl === ctx.you) await ctx.g.sacrifice(ctx.you, ctx.src);
      return;
    }
    if (effect.action === 'tap' || effect.action === 'untap') {
      for (const subject of subjects) {
        if (effect.action === 'tap') ctx.g.tap(subject);
        else ctx.g.untap(subject);
      }
      return;
    }
    if(effect.action==='skip-next-untap') {for(const subject of subjects) if(subject.zone==='battlefield') subject.meta.noUntapOnce=true;return;}
    if(effect.action==='skip-untap-group-v12'){
      for(const player of genericEffectSubjects(ctx,effect.who))if(player instanceof MTG.Player)
        ctx.g.untilEffects.push({kind:'oracleNextUntapV12',player,filters:effect.filters,expires:'nextUntapV12'});
      return;
    }
    if(effect.action==='day-night-v12'){
      const next=effect.state,previous=ctx.g.bomDayNight;if(previous===next)return;
      ctx.g.bomDayNight=next;
      for(const card of ctx.g.bf().filter(card=>MTG.BOM.live(card)&&(next==='night'?card.def.bomDaybound:card.def.bomNightbound)))
        await MTG.BOM.transform({g:ctx.g,src:card,you:card.ctrl,sourceZoneVersion:card.zoneVersion,bomDayNight:true});
      ctx.g.lg('It becomes '+next+'.');await ctx.g.emit('dayNightChanged',{dayNight:next,previousDayNight:previous});return;
    }
    if(effect.action==='put-from-hand') {
      const candidates=ctx.you.hand.filter(card=>genericSearchMatches(card,effect.what));
      const picked=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:candidates,min:Math.min(n,candidates.length),max:n,prompt:'Put a card from your hand onto the battlefield',aiHint:{kind:'bestCard'}});
      const selected=Array.isArray(picked)?[...new Set(picked)].filter(card=>candidates.includes(card)).slice(0,n):[];
      for(const card of selected){await ctx.g.putPermanentOntoBattlefield(card,ctx.you,{tapped:!!effect.tapped});if(effect.attachSourceV10&&sameBattlefieldSource(ctx)&&card.zone==='battlefield')await ctx.g.attach(ctx.src,card);}return;
    }
    if (effect.action === 'mill') {
      if (who) await ctx.g.mill(who, n);
      return;
    }
    if (effect.action === 'scry') {
      if (who) await MTG.E.scry(ctx.g, who, n);
      return;
    }
    if (effect.action === 'surveil') {
      if (who) await MTG.E.surveil(ctx.g, who, n);
      return;
    }
    if (effect.action === 'investigate') {
      if (!MTG.E || typeof MTG.E.investigate !== 'function') {
        throw new Error('Generic Oracle investigate needs the investigate runtime helper.');
      }
      if (who) await MTG.E.investigate(ctx.g, who, n);
      return;
    }
    if (effect.action === 'proliferate') {
      if (!MTG.E || typeof MTG.E.proliferate !== 'function') {
        throw new Error('Generic Oracle proliferate needs the proliferate runtime helper.');
      }
      if (who) await MTG.E.proliferate(ctx.g, who);
      return;
    }
    if (effect.action === 'monarch') {
      if (who) await ctx.g.becomeMonarch(who, { source: ctx.src, reason: 'Oracle effect' });
      return;
    }
    if (effect.action === 'token-key' || effect.action === 'token-inline') {
      const spec = effect.action === 'token-key' ? effect.tokenKey : genericInlineToken({...effect.token,
        power:effect.token.power==='X'||typeof effect.token.power==='object'?genericAmount(effect.token.power,ctx):effect.token.power,
        toughness:effect.token.toughness==='X'||typeof effect.token.toughness==='object'?genericAmount(effect.token.toughness,ctx):effect.token.toughness});
      const made = who ? await ctx.g.makeTokens(spec, who, { n, tapped: !!effect.tapped,
        ...(effect.attacking?{chooseAttacking:(game,token)=>game.combat&&who===game.turnPlayer&&token.is('Creature')?game.chooseAttackingDestination(who,null,token,ctx.src.name):null}:{}),
      }) : [];
      ctx._oracleCreatedTokens = made.map(card => ({ card, zoneVersion: card.zoneVersion }));
      return;
    }
    if (effect.action === 'connive') {
      for (const subject of subjects) if (subject.zone === 'battlefield') await ctx.g.connive(subject,effect.n===undefined?1:n);
      return;
    }
    if (effect.action === 'explore') {
      const explorers=(effect.target==='self'?[ctx.src]:subjects).filter(Boolean).map(card=>({card,version:effect.target==='self'?ctx.sourceZoneVersion??card.zoneVersion:card.zoneVersion}));
      for(const entry of explorers)for(let i=0;i<(effect.n===undefined?1:n);i++)await genericExplore(ctx,entry.card,entry.version);
      return;
    }
    if (effect.action === 'remove-counters-v8')return {goal:['-1/-1','stun'].includes(effect.counter)?'buff':'debuff'};
    if (effect.action === 'cant-block-until-eot') {
      for (const subject of subjects) if (subject.zone === 'battlefield') {
        const iid = subject.iid;
        const timestamp = subject.timestamp;
        ctx.g.untilEffects.push({
          expires: 'eot', kind: 'oracleCantBlock',
          apply: (game, battlefield) => {
            const current = battlefield.find(card => card.iid === iid && card.timestamp === timestamp);
            if (current) current.cur.cantBlock = true;
          },
        });
      }
      ctx.g.recalc();
      return;
    }
    if (effect.action === 'discard') {
      if (effect.captureDiscardedManaValue) ctx._oracleDiscardedManaValue = who ? await genericDiscard(ctx, who, n, effect.random === true) : 0;
      else if (who) await genericDiscard(ctx, who, n, effect.random === true);
      return;
    }
    if (effect.action === 'discard-damaged-player') {
      await genericDiscard(ctx, ctx.data && ctx.data.player, n);
      return;
    }
    if (effect.action === 'discard-each-opponent') {
      const opponents = ctx.g.alivePlayers().filter(player => player !== ctx.you);
      await ctx.g.withGraveyardEntryBatch(async () => {
        for (const player of opponents) await genericDiscard(ctx, player, n);
      });
      return;
    }
    throw new Error('Unknown generic Oracle effect: ' + effect.action);
  }

  function oracleDamageSource(ctx,reference){
    const host=reference==='attached-host'?(ctx._oracleAttachedHost||captureAttachedHost(ctx)):null;
    const source=reference==='attached-host'?host?.subject:reference==='event-card'?(ctx.oracleSourceCapture?.eventCard||ctx.data?.card):ctx.src;
    if(!source)return null;
    const version=reference==='attached-host'?host.zoneVersion:reference==='event-card'?ctx.eventCardZoneVersion:ctx.sourceZoneVersion;
    const snap=ctx.data?.card===source&&ctx.data.snap?ctx.data.snap:source.zoneVersion!==version?source.battlefieldLKI?.get(version):null;
    if(!snap)return source;
    return Object.defineProperties(Object.create(source),{
      ctrl:{value:snap.ctrl},def:{value:snap.def||source.def},name:{value:snap.name||source.name},mv:{value:snap.mv},colors:{value:snap.colors},power:{value:snap.power},toughness:{value:snap.toughness},zoneVersion:{value:snap.zoneVersion},
      counters:{value:{...snap.counters}},isToken:{value:!!snap.isToken},tapped:{value:!!snap.tapped},zone:{value:'battlefield'},
      _oracleDamageSnapshot:{value:snap},
      kw:{value:keyword=>snap.kw.includes(keyword)},is:{value:type=>snap.types.includes(type)},hasSub:{value:subtype=>snap.subtypes.includes(subtype)||(snap.changeling||snap.def?.changeling)&&!snap.abilitiesDisabled},
    });
  }
  async function runGenericEffects(ctx, effects, inheritCreated=false) {
    const previous = ctx._oracleCreatedTokens;
    const previousControllers=ctx._oracleTargetControllers;
    const previousAttachedHost=ctx._oracleAttachedHost;
    // Reflexive effects can carry live cards and stack objects. Only inspect
    // the subject fields of this resolution, never serialize the game graph.
    if(effects?.some(e=>e.source==='attached-host'||e.target==='attached-host-controller'||e.who==='attached-host-controller')){
      ctx._oracleAttachedHost=captureAttachedHost(ctx);
    }
    if(!previousControllers)ctx._oracleTargetControllers=(ctx.targets||[]).map(selected=>[selected].flat().filter(Boolean).map(subject=>({subject,controller:subject.ctrl,zoneVersion:subject.zoneVersion,stats:{power:subject.power,toughness:subject.toughness,mv:subject.kind==='spell'?ctx.g.stackSpellManaValue(subject):subject.mv},snapshotV10:subject instanceof MTG.CardInst?ctx.g.snapshot(subject):subject?.kind==='spell'?{...ctx.g.snapshot(subject.card),mv:ctx.g.stackSpellManaValue(subject)}:null})));
    if(!inheritCreated)ctx._oracleCreatedTokens = [];
    try {
      // makeTokens queues ETB events without applying SBA mid-resolution, so
      // a created 0/0 can receive its following counter before SBA is checked.
      for (const effect of effects || []) await runGenericEffect(ctx, effect);
    } finally {
      if(!inheritCreated){if (previous === undefined) delete ctx._oracleCreatedTokens;
      else ctx._oracleCreatedTokens = previous;}
      if(!previousControllers)delete ctx._oracleTargetControllers;
      if(previousAttachedHost===undefined)delete ctx._oracleAttachedHost;
      else ctx._oracleAttachedHost=previousAttachedHost;
    }
  }

  const hasGenericDivision = effects => (effects || []).some(effect =>
    ['divided-damage-v8','divided-counters-v16'].includes(effect.action) || hasGenericDivision(effect.effects) || hasGenericDivision(effect.elseEffects));
  MTG.oraclePayWardV16=async(game,player,source,payment)=>{
    const ctx={g:game,you:player,src:source,sourceZoneVersion:source.zoneVersion,targets:[]},yes=[],no=[];let paid=false;
    await MTG.OracleV8Effects.run(ctx,{action:'resolution-cost',payment,optional:true,effects:yes,elseEffects:no,unlessV14:true},{subjects:genericEffectSubjects,amount:genericAmount,target:(...args)=>genericResolutionTargetSpec(ctx,...args),sameSource:sameBattlefieldSource,effects:async(after,branch)=>{paid=branch===yes;}});
    return paid;
  };
  async function prepareGenericDivisions(ctx, effects, offset = 0) {
    for (const effect of effects || []) {
      if (effect.action === 'conditional' && hasGenericDivision([effect])) {
        const captured = ctx.oracleSourceCapture || {kicked:!!ctx.so?.kicked};
        const branch = genericCondition(ctx.g, ctx.src, effect.condition, ctx.you, captured)
          ? effect.effects : effect.elseEffects;
        if (await prepareGenericDivisions(ctx, branch, offset) === false) return false;
      } else if (['optional-payment','resolution-cost'].includes(effect.action)) {
        if (await prepareGenericDivisions(ctx, effect.effects, offset) === false) return false;
      } else if (['divided-damage-v8','divided-counters-v16'].includes(effect.action)) {
        const targets = [ctx.targets[effect.target]].flat().filter(Boolean);
        const total = genericAmount(effect.n, {...ctx,x:ctx.so?.x ?? ctx.x});
        const division = await MTG.E.divideDamage(ctx.g, ctx.you, ctx.src, targets, total,effect.action==='divided-counters-v16'?{aiKind:'dividedCounters',resource:'counters'}:{});
        if (division === null) return false;
        const holder = ctx.so || ctx;
        holder.damageDivision = (holder.damageDivision || []).concat(division.map((row, targetOrdinal) =>
          ({...row,targetSlot:offset + effect.target,targetOrdinal})));
      }
    }
    return true;
  }

  function compileGenericTrigger(operation) {
    if(operation.eventFilter?.kind==='either'){
      const relevant=operation.eventFilter.clauses.filter(clause=>clause.event===operation.event);
      if(relevant.length===1)operation={...operation,eventFilter:relevant[0].eventFilter};
    }
    // "You may ... Do this only once each turn" is consumed by taking the
    // action (CR 603.2h). Lift a lone untargeted optional effect to the
    // trigger's own "may" so the engine can track that use per turn.
    if (operation.onceEachTurn && !operation.optional && /Do this only once each turn\./.test(operation.onceGroup || '') &&
        !(operation.targets || []).length && (operation.effects || []).length === 1 &&
        operation.effects[0].action === 'optional-effect-v20') {
      operation = {...operation, optional: true, effects: operation.effects[0].effects};
    }
    const v4Body = operation.v4Body && MTG.compileOracleSpellV4(operation.v4Body);
    const modalBody = operation.modalBody;
    if (modalBody && (modalBody.choose?.min !== 1 || modalBody.choose?.max !== 1 ||
        !Array.isArray(modalBody.modes) || modalBody.modes.length < 2 ||
        modalBody.modes.some(mode => !mode.body || mode.body.optional || !Array.isArray(mode.body.targets) ||
          !Array.isArray(mode.body.effects) || !mode.body.effects.length))) throw new Error('Unsupported Oracle trigger modes');
    const dynamicTargets = /"controller":"(?:defending-player|event-player)"|"event-card(?:-stat|-counters)?"|"threshold":"X"|"kind":"event-spell-mv-v10"/.test(JSON.stringify(operation.targets||[]));
    // Cycling's optional effect is chosen when its trigger resolves, after
    // players have had the opportunity to respond to that Stack object.
    const targetedOptional = !!operation.optional && (operation.zone==='cycling-source' || operation.event==='state' || operation.event==='saga-chapter' || (operation.targets || []).length > 0 || operation.v4Body?.targets.length > 0);
    // CardInst is intentionally reused across zones. Remember the exact
    // incarnation while collectTriggers examines the event, rather than when
    // the pending trigger is later flushed onto the Stack. A hidden Symbol
    // preserves the capture through AI simulation clones without exposing it in
    // public event payloads; the Map separates copies of the same definition.
    const sourceCaptures = Symbol('oracleGenericTriggerCapture');
    const rememberSource = (game, source, data) => {
      const v8Bindings=MTG.OracleV8DamageEvents?.bindings(operation.eventFilter,game,source,data,{target:genericTargetSpec})||MTG.oracleV8TriggerBindings?.(operation.event,operation.eventFilter,game,source,data);
      const eventCard=v8Bindings?v8Bindings.eventCard:operation.eventFilter?.kind==='attached-source-v17'?data?.host:operation.eventFilter?.kind==='self-creature-combat'?(operation.event==='blocks'?data?.attacker:data?.blocker):operation.event==='blocks'?data?.blocker:data?.card;
      const simultaneous = (game._simultaneousLeaveSources || []).find(entry => entry.card === source);
      const attached=(data?.snap?.attachedSources||[]).find(entry=>entry.card===source);
      // A host leaving can put its Aura in the graveyard before this event is
      // collected. Capture the source incarnation that actually had the
      // trigger, not the now-empty counters of the reused graveyard object.
      // The source's own dies event still uses its post-move identity for
      // explicitly printed graveyard-return abilities.
      const history=data?.card!==source&&(simultaneous?.snap||attached?.snap);
      const controller = data && data.card === source && data.snap && data.snap.ctrl
        ? data.snap.ctrl
        : (simultaneous && simultaneous.ctrl) || attached?.ctrl || source.ctrl;
      const defendingObject=data?.defender||data?.attacker?.attacking||v8Bindings?.eventCard?.attacking||data?.card?.attacking||source.attacking||null;
      const capture = {
        ...(operation.oncePerBatch?{
          batchFilterV9:operation.eventFilter,batchEventV9:operation.event,
          batchEventsV9:data?.oracleBatchEventsV9||[{event:operation.event,card:eventCard,player:data?.player,snap:data?.snap||(eventCard?game.snapshot(eventCard):null)}],
          batchTokensV9:data?.tokens?.map(card=>({card,snap:game.snapshot(card)})),
        }:{}),
        defendingPlayer:defendingObject instanceof MTG.Player?defendingObject:defendingObject?.ctrl||null,
        eventDefenderV18:defendingObject,eventDefenderVersionV18:defendingObject?.zoneVersion,
        blockHistoryV19:(history||data?.card===source&&data.snap)?.sourceMeta?.oracleBlockHistoryV19||source.meta.oracleBlockHistoryV19,
        dealtDamageV18:source.meta.dealtDamageV9?{...source.meta.dealtDamageV9,players:[...source.meta.dealtDamageV9.players]}:null,
        iid: source instanceof MTG.CardInst ? source.iid : null,
        timestamp: source instanceof MTG.CardInst ? history?.timestamp??source.timestamp : null,
        zoneVersion: source instanceof MTG.CardInst ? history?.zoneVersion??source.zoneVersion : null,
        copyEpoch: history?history.copyEpoch||0:data?.card===source&&data.snap?data.snap.copyEpoch||0:source.copyEpoch||0,
        untapEpoch:source.meta?.oracleUntapEpoch||0,phaseEpoch:source.meta?.oraclePhaseEpoch||0,durationControlEpoch:source.meta?.oracleDurationControl?.epoch||0,
        copying: history?!!history.copying:data?.card===source&&data.snap?!!data.snap.copying:!!source.isCopyOf,
        zone: history?'battlefield':source.zone,
        departureSnapshotV10:data?.card===source&&['dies','leaves'].includes(operation.event)?data.snap:undefined,
        controller,
        stats: Object.fromEntries(['power','toughness','mv'].map(stat=>[stat,history?history[stat]:data?.card===source&&data.snap?data.snap[stat]:source[stat]])),
        castFrom: source.castMeta?.from,castFlagsV10:{oracleDualKickerV24:source.castMeta?.alt?.oracleDualKickerV24?.slice(),escape:!!source.castMeta?.alt?.escape,oracleBargainV10:!!source.castMeta?.alt?.oracleBargainV10,oracleOptionalCostV14:!!source.castMeta?.alt?.oracleOptionalCostV14,spectacle:!!source.castMeta?.alt?.spectacle,surge:!!source.castMeta?.alt?.surge,oracleSneakCost:!!source.castMeta?.alt?.oracleSneakCost,oracleWebSlingingCost:!!source.castMeta?.alt?.oracleWebSlingingCost},
        wasCast:!!source.castMeta?.wasCast,castByV23:source.castMeta?.castBy,
        enteredFromV40:source.meta._enteredFromZone,
        devouredV9:source.meta?.oracleDevoured||0,
        chosenColorV10:source.meta?.oracleChosenColor,
        chosenSubtypeV16:chosenSubtypeV16(source),
        castPhase:source.castMeta?.castPhase,manaSpent:source.castMeta?.manaSpent,treasureManaV48:source.castMeta?.treasureManaV48,paymentColorCounts:{...(source.castMeta?.paymentColorCounts||{})},
        castX: Number(operation.eventFilter?.kind==='qualified-cast-v8'&&operation.eventFilter.manaX?data?.so?.x:['turnedFaceUp','monstrous'].includes(operation.event)||operation.event==='cycled'&&operation.eventFilter==='self'?data?.x:source.castMeta?.x) || 0,
        upgradeStatus: MTG.OracleV8CreatureUpgrades?.capture(source),
        kicked: !!source.castMeta?.kicked,
        prowlPaidV20:!!source.castMeta?.alt?.c1920Prowl,
        kickerXV20:Number(source.castMeta?.alt?._kickerX)||0,
        craftV20:source.meta.oracleCraftV20?.version===source.zoneVersion?source.meta.oracleCraftV20:null,
        paidTimes: Number(source.castMeta?.paidTimes)||0,
        copiableDef: source.isCopyOf||source.def,
        packTactics: operation.condition?.kind==='pack-tactics'?genericCondition(game,source,operation.condition,controller):undefined,
        defender: data?.defender || data?.attacker?.attacking || v8Bindings?.eventCard?.attacking || source.attacking || null,
        eventPlayer:operation.eventFilter?.kind==='observation-v9'&&operation.eventFilter.graveOwner?data?.card?.owner:v8Bindings?v8Bindings.eventPlayer:operation.event==='targeted'&&operation.eventFilter?.kind==='targeted-object'?data?.byPlayer:operation.eventFilter==='self-unblocked'?(source.attacking instanceof MTG.Player?source.attacking:source.attacking?.ctrl):data?.player,
        eventCard,
        eventStackV10:data?.so?.kind==='spell'||operation.event==='targeted'&&['ability','trigger'].includes(data?.so?.kind)?data.so:null,
        eventTargetContextV13:operation.event==='targeted'?data?.targetContext:null,
        eventSpellMvV10:data?.so?.kind==='spell'?game.stackSpellManaValue(data.so):null,
        eventManaSpentV10:data?.so?.kind==='spell'?data.so.manaSpent||0:null,
        eventCreatureManaV20:data?.so?.oracleCreatureManaV20??data?.card?.castMeta?.oracleCreatureManaV20??0,
        castOrdinalV20:source.castMeta?.oracleCastOrdinalV20,castTurnV20:source.castMeta?.oracleCastTurnV20,
        eventWasCastV10: !!eventCard?.castMeta?.wasCast,
        eventCasterV10: eventCard?.castMeta?.castBy,
        eventRulesNames: MTG.OracleV8NameGroups.names(data?.so||eventCard),
        eventController: v8Bindings?v8Bindings.eventController:data?.snap?.ctrl||eventCard?.ctrl,
        eventCardZoneVersion:v8Bindings?.eventVersion??eventCard?.zoneVersion,
        eventAmount:operation.attackersAmountV19?(data.attackers||[]).filter(card=>genericTargetSpec(operation.eventFilter.target,[],0).filter(game,card,controller,source)).length:v8Bindings?.eventAmount,eventSnap:v8Bindings?.eventSnap || (eventCard===data?.card?data?.snap:undefined),
        boundEvent:operation.condition?.kind==='v8-event-condition'?MTG.oracleV8CaptureConditionEvent?.(game,source,operation.event,data):undefined,
      };
      if (data && (typeof data === 'object' || typeof data === 'function')) {
        let bySource = data[sourceCaptures];
        if (!bySource) {
          bySource = new Map();
          Object.defineProperty(data,sourceCaptures,{value:bySource});
        }
        bySource.set(source.iid, capture);
      }
      return capture;
    };
    const capturedSource = (source, data) => {
      const bySource = data && (typeof data === 'object' || typeof data === 'function')
        ? data[sourceCaptures]
        : null;
      return bySource && bySource.get(source.iid) || null;
    };
    const applyCapturedSource = ctx => {
      const capture = capturedSource(ctx.src, ctx.data);
      if (!capture) return;
      ctx.sourceIid = capture.iid;
      ctx.oracleSourceCapture = capture;
      ctx.sourceTimestamp = capture.timestamp;
      ctx.sourceZoneVersion = capture.zoneVersion;
      ctx.sourceCopyEpoch = capture.copyEpoch;
      ctx.sourceCopying = capture.copying;
      ctx.eventCardZoneVersion = capture.eventCardZoneVersion;
      if (['turnedFaceUp','monstrous'].includes(operation.event) || ['etb','cast','cycled'].includes(operation.event) && operation.eventFilter === 'self' || operation.eventFilter?.kind==='qualified-cast-v8'&&operation.eventFilter.manaX) ctx.x = capture.castX;
    };
    const baseFilter = genericTriggerFilter(operation.event, operation.eventFilter);
    const triggerTimes = operation.eventFilter?.kickedV17?(game,source,data)=>MTG.oracleKicksV17(game,data.so):MTG.oracleV8TriggerTimes?.(operation.event, operation.eventFilter, genericTargetSpec);
    // CR 603.2h: later triggers stop once the source's controller performs the
    // optional action. Declining leaves later triggers this turn available.
    const onceOnUse = !!operation.onceEachTurn && !!operation.optional && !targetedOptional &&
      /Do this only once each turn\./.test(operation.onceGroup || '');
    const trigger = {
      on: operation.event,
      ...(triggerTimes ? {times: operation.onceEachTurn && !onceOnUse ? (...args) => Math.min(1, triggerTimes(...args)) : triggerTimes} : {}),
      ...(operation.zone ? {zone:operation.zone} : {}),
      desc: operation.desc || 'Oracle effect',
      aiHint: {effects: operation.effects},
      // A printed "you may" changes what happens on resolution; it does not
      // make choosing targets optional while the ability is put on the Stack.
      // Keep untargeted legacy optionals on the engine's existing path.
      opt: !!operation.optional && !targetedOptional,
      oncePerTurn: !!operation.onceEachTurn && !onceOnUse,
      ...(onceOnUse ? {oncePerTurnOnUse: '_oracleOnceOnUse:' + operation.onceGroup} : {}),
      firstTimeEachTurn: !!operation.onceEachTurn && /for the first time each turn/.test(operation.onceGroup || ''),
      oncePerBatch:!!operation.oncePerBatch,
      onceKey: operation.onceGroup,
      filter: (game, source, data) => {
        if (baseFilter && !baseFilter(game, source, data)) return false;
        if(operation.enchantedPlayerV17&&(!source.meta?.cursedPlayer||source.meta.cursedPlayer!==(operation.event==='combatDamageToPlayer'?data.player||data.to:data.player)))return false;
        const capture=rememberSource(game,source,data);
        if (operation.condition && !genericCondition(game,source,operation.condition,capture.controller,capture)) return false;
        if (operation.opponentOnly && (!data || !data.player || data.player === source.ctrl)) return false;
        return true;
      },
      controller: (game, source, data) =>
        (capturedSource(source, data) || rememberSource(game, source, data)).controller,
      prepareTargets: async ctx => {
        applyCapturedSource(ctx);
        if (operation.condition) ctx.oracleTriggerCondition = context =>
          genericCondition(context.g,context.src,operation.condition,context.you,capturedSource(context.src,context.data));
        return prepareGenericDivisions(ctx, modalBody ? modalBody.modes[ctx.mode]?.body.effects : operation.effects);
      },
      run: async ctx => {
        applyCapturedSource(ctx);
        if (operation.condition && !genericCondition(ctx.g,ctx.src,operation.condition,ctx.you,capturedSource(ctx.src,ctx.data))) return;
        if (targetedOptional) {
          const yes = await ctx.you.controller.decide(ctx.g, {
            type: 'chooseOption',
            prompt: `${ctx.src ? ctx.src.name : ''}: ${operation.desc || 'Oracle effect'} — use it?`,
            options: [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }],
            aiHint: { kind: 'optTrigger', src: ctx.src, name: operation.desc || 'Oracle effect',
              effects: operation.effects, targets: ctx.targets },
            data: ctx.data,
          });
          if (yes !== 'yes') return;
        }
        ctx.oracleOriginTrigger=trigger;
        if(modalBody) {
          if (!Number.isInteger(ctx.mode) || !modalBody.modes[ctx.mode]) return;
          await runGenericEffects(ctx, modalBody.modes[ctx.mode].body.effects);
        }
        else if(v4Body) await v4Body.resolve(v4Body.modes?Object.assign({},ctx,{mode:[ctx.mode]}):ctx);
        else await runGenericEffects(ctx, operation.effects);
      },
    };
    // Earlier sets also have backup. Preserve its identity when compiling
    // the ability so that later cards can observe it targeting a creature.
    if ((operation.effects || []).some(e => e.action === 'backup' ||
      e.action === 'common-effects-v65' && e.mode === 'backup-static')) trigger.backupV82 = true;
    if ((operation.targets || []).length) {
      trigger.targets = dynamicTargets
        ? (game, source, data) => genericTargetSpecs(operation.targets, operation.effects, {...data,defender:capturedSource(source,data)?.defender,oracleEventPlayer:capturedSource(source,data)?.eventPlayer,oracleSourceCapture:capturedSource(source,data),oracleX:capturedSource(source,data)?.castX})
        : genericTargetSpecs(operation.targets, operation.effects);
    }
    if(v4Body?.targets) trigger.targets = (game,source,data) => v4Body.targets(game,source,{},(capturedSource(source,data)||{}).controller||source.ctrl);
    if(v4Body?.modes) trigger.modes={list:v4Body.modes.list.map(mode=>({...mode,targets:(game,source,data)=>mode.targets(game,source,{},(capturedSource(source,data)||{}).controller||source.ctrl)}))};
    if(modalBody) trigger.modes={list:modalBody.modes.map(mode=>({label:mode.label,
      targets:(game,source,data)=>{
        const capture=capturedSource(source,data)||rememberSource(game,source,data);
        return genericTargetSpecs(mode.body.targets,mode.body.effects,{...data,defender:capture.defender,
          oracleEventPlayer:capture.eventPlayer,oracleSourceCapture:capture,oracleX:capture.castX});
      },
    }))};
    return trigger;
  }

  function genericAbilityAiScore(operation, cost) {
    return (game, source, player) => {
      if(MTG.OracleV8VariableCounterCosts?.emptyOutcome(operation,source))return -100;
      // A self-untap with no other effect has no benefit on an untapped
      // source. Basalt Monolith can otherwise fund its own {3} cost and
      // return to the same state forever. Keep the ability legal for humans
      // and continue valuing it when it actually readies a tapped source.
      if (!source.tapped && !cost.tap && operation.effects?.length &&
          operation.effects.every(effect => effect.action === 'untap' && effect.target === 'self')) return -100;
      const specs = genericTargetSpecs(operation.targets, operation.effects);
      for (const spec of specs) {
        const candidates = game.legalTargets(spec, source, player);
        const goal = spec.aiHint && spec.aiHint.goal;
        const useful = candidates.some(target => {
          if (cost.sacSelf && target === source) return false;
          const targetController = target instanceof MTG.Player ? target : target.ctrl || target.owner;
          const hostile = targetController && targetController !== player;
          if (goal === 'tap') return hostile && !target.tapped;
          if (goal === 'untap') return !hostile && !!target.tapped;
          if (goal === 'buff' || goal === 'recur' || goal === 'protect') return !hostile;
          // A destroy has nothing to do to an indestructible permanent.
          if (goal === 'removal' && spec.aiHint.removalKind === 'destroy' && target instanceof MTG.CardInst &&
              target.zone === 'battlefield' && target.kw('indestructible')) return false;
          if (goal === 'removal' || goal === 'damage' || goal === 'bounce' ||
              goal === 'debuff' || goal === 'discard') return hostile;
          return true;
        });
        // Adding loyalty is useful even when an optional target is declined.
        if (!useful && !((spec.upTo || spec.min === 0) && operation.loyalty > 0)) return -8;
      }

      let score = 0;
      for (const effect of operation.effects || []) {
        // Loyalty finishers such as Ajani's Cats and Garruk's Wurms/draw
        // depend on public board quantities; treating their X as one makes
        // the bot hoard loyalty even when the ultimate is far more valuable.
        const publicLoyaltyCount = operation.loyalty !== undefined &&
          (['life-total', 'max-stat'].includes(effect.n?.kind) ||
            effect.n?.kind === 'count' && effect.n.zone === 'battlefield');
        const n = publicLoyaltyCount ? Math.max(0, genericAmount(effect.n,
          {g: game, src: source, you: player, sourceZoneVersion: source.zoneVersion, targets: []}))
          : effect.n === 'X' ? 2 : Math.max(1, Number(effect.n) || 1);
        if (effect.action === 'draw') {
          if (publicLoyaltyCount && effect.who === 'you' && n > player.library.length) return -100;
          score += 2.5 * n;
        }
        else if (effect.action === 'destroy' || effect.action === 'exile') score += 5;
        else if (effect.action === 'damage' || effect.action === 'lose-life') score += 1.4 * n;
        else if (effect.action === 'bounce' || effect.action === 'move-to-hand') score += 3.5;
        else if (effect.action === 'pump' || effect.action === 'counter') score += 2.2;
        else if (effect.action === 'tap' || effect.action === 'untap' || effect.action === 'cant-block-until-eot') score += 1.8;
        else if (effect.action === 'token-key' || effect.action === 'token-inline') score += 2 * n;
        else if (effect.action === 'gain-life') score += 0.45 * n;
        else if (effect.action === 'mill' || effect.action === 'scry' || effect.action === 'surveil') score += 0.5 * n;
        else if (effect.action === 'discover-v9') score += 2 + 0.5 * n;
        else if (effect.action === 'win-game-v9') score += 1000;
        else if (effect.action === 'endure-v9') score += 2 + n;
        else if (effect.action === 'discard' && effect.who === 'you') score -= 1.5 * n;
        else score += 1;
      }
      if (cost.tap) score -= 0.4;
      if (cost.life) score -= Number(cost.life) * 0.25;
      if (cost.discard) score -= (cost.discard==='all'?player.hand.length:typeof cost.discard==='object'?cost.discard.n:Number(cost.discard)) * 1.5;
      if (cost.discardRandom) score -= Number(cost.discardRandom) * 1.5;
      if (cost.exertSelf) score -= 0.8;
      if (cost.sacSelf) score -= Math.max(2, Number(source.mv) || 0);
      if (cost.sacCreature || cost.sac) score -= 2;
      return score;
    };
  }

  function compileGenericMana(operation,key='oracle-granted') {
    const extraV20=MTG.OracleV20Costs?.compileMana?.(operation,key);if(extraV20)return extraV20;
        if(operation.activationCost?.oracleCounterPayment)throw new Error('Counter payment mana abilities are not supported');
        const cost=operation.activationCost?compileGenericAbility({cost:operation.activationCost,targets:[],effects:[]}).cost:Object.assign({tap:true},operation.activationMana?{mana:operation.activationMana}:{});
        const produce=()=>operation.produce.map(option=>Object.assign({},option));
        const storageMana=operation.storageCounterMana;
        const observedColors=operation.produceFromCardsV18?(game,card,player)=>{const filter=operation.produceFromCardsV18,pool=filter.zone==='graveyard'?player.graveyard:game.bf(),matches=genericTargetSpec(filter,[],0).filter,colors=new Set(pool.filter(item=>matches(game,item,player,card)).flatMap(item=>item.colors));return produce().filter(option=>colors.has(Object.keys(option)[0]));}:null;
        return {
          cost,
          possibleProduce:produce(),
          ...(operation.retainManaV11?{retainManaV11:operation.retainManaV11}:{}),
          ...((operation.afterEffects||operation.restriction||storageMana)?{manual:true}:{}),
          ...(storageMana?{amountFlex:true,storageCounterMana:storageMana}:{}),
          produce:observedColors|| (operation.conditionalProduceV14?(game,card,player)=>(genericCondition(game,card,operation.conditionalProduceV14.condition,player)?operation.produce:operation.conditionalProduceV14.otherwise).map(option=>({...option})):operation.produceFromLandsV10?(game,card,player)=>{const available=MTG.BDF.bdfLandColors(game,player,card,null,operation.produceFromLandsV10.basic);return produce().filter(option=>available.includes(Object.keys(option)[0]));}:storageMana?(game,card)=>{
            const available=Math.max(0,Number(card.counters[storageMana.kind])||0);
            // A split storage land pays one counter per mana added, so every
            // division of the removed counters between its two printed colors
            // is a distinct printed choice.
            if(storageMana.colors){
              // Ordered by fewest counters first: the solver banks the first
              // option that covers the payment, and spending more counters
              // than the cost needs would destroy them for nothing.
              const options=[];
              for(let total=1;total<=available;total++)
                for(let first=total;first>=0;first--)
                  options.push({[storageMana.colors[0]]:first,[storageMana.colors[1]]:total-first});
              options.push({[storageMana.colors[0]]:0,[storageMana.colors[1]]:0});
              return options;
            }
            const base=storageMana.baseV18||0;
            return base?Array.from({length:available+1},(_,index)=>({[storageMana.color]:index+base})):[...Array.from({length:available},(_,index)=>({[storageMana.color]:index+1})),{[storageMana.color]:0}];
          }:operation.multiplier?(game,card,player)=>{const n=genericAmount(operation.multiplier,{g:game,src:card,you:player,sourceZoneVersion:card.zoneVersion,targets:[]});return produce().map(option=>Object.fromEntries(Object.entries(option).map(([key,value])=>[key,key==='ANY'?value:value*n])));}:produce()),
          ...(operation.condition?{cond:(game,card,player)=>genericCondition(game,card,operation.condition,player)}:{}),
          ...(operation.onceEachTurn?{oncePerTurn:true,key}:{}),
          ...(operation.restriction?{restrictAbilities:!!operation.restriction.abilities,restrict:(game,action,source)=>{
            if(action?.isAbility)return !!operation.restriction.abilities && (!operation.restriction.abilityKeywordV19||action.ability?.[operation.restriction.abilityKeywordV19]===true) && (!operation.restriction.abilitySource ||
              !!action.card && genericTargetSpec({...operation.restriction.abilitySource,...(operation.restriction.abilitySource.what==='permanent'&&operation.restriction.abilitySource.subtype?{what:'card'}:{})},[],0).filter(game,action.card,source.ctrl,source));
            if(operation.restriction.from && (action?.from || action?.card?.zone) !== operation.restriction.from)return false;
            if(operation.restriction.ownGraveyard && action?.card?.owner !== source.ctrl)return false;
            return !!action?.card&&!!operation.restriction.spell&&genericTargetSpec(operation.restriction.spell,[],0).filter(game,{...action,kind:'spell'},source.ctrl,source);
          }}:{}),
          ...(operation.afterEffects?{afterProduce:(game,source,player,sourceZoneVersion)=>runGenericEffects({g:game,src:source,you:player,sourceZoneVersion,targets:[]},operation.afterEffects)}:{}),
        };
  }

  function manaUsesStack(operation) {
    return !!operation.activationCost?.mill||(operation.afterEffects||[]).some(effect=>['draw','mill','search','look-select','library-select-v8','library-zone-shuffle-v8','library-search-v8','move-to-library','exile-top'].includes(effect.action));
  }
  function stackManaOperation(operation) {
    return {kind:'generic-ability',cost:operation.activationCost||{tap:true},targets:[],stackMana:true,
      effects:[{action:'add-mana',choices:operation.produce,...(operation.multiplier?{multiplier:operation.multiplier}:{}),...(operation.restriction?{restriction:operation.restriction}:{}),...(operation.retainManaV11?{retainManaV11:operation.retainManaV11}:{})},...(operation.afterEffects||[])],
      ...(operation.condition?{activationCondition:operation.condition}:{}),...(operation.onceEachTurn?{onceEachTurn:true}:{}),contract:'generic-activated-effect'};
  }
  MTG.oracleManaUsesStack=manaUsesStack;
  // Pure sacrifice buffs need a surviving recipient before they justify an
  // automatic priority stop. Other effects (draw, counters, Ring temptation,
  // modes, etc.) retain their ordinary windows, even with no buff recipient.
  function genericSacrificePriorityRelevant(operation, cost, targets) {
    if (!(cost.sacSelf || cost.sacCreature || cost.sac) || operation.modalBody || operation.v4Body ||
        !operation.effects?.length) return null;
    const checks = [];
    const redundantKeywords = new Set(['indestructible', 'hexproof', 'shroud', 'deathtouch',
      'first strike', 'double strike', 'flying', 'haste', 'lifelink', 'menace', 'reach', 'trample', 'vigilance']);
    for (const effect of operation.effects) {
      const group = effect.action === 'battlefield-group' && effect.operation === 'pump';
      const keys = group ? ['action', 'operation', 'filters', 'power', 'toughness', 'keywords']
        : ['action', 'target', 'power', 'toughness', 'keywords'];
      if ((!group && effect.action !== 'pump') || Object.keys(effect).some(key => !keys.includes(key)) ||
          !Number.isFinite(effect.power ?? 0) || !Number.isFinite(effect.toughness ?? 0) ||
          (effect.power || 0) < 0 || (effect.toughness || 0) < 0 ||
          (effect.keywords || []).some(keyword => !redundantKeywords.has(keyword))) return null;
      if (!group && effect.target !== 'self' && !targets[effect.target]) return null;
      checks.push((game, source, player) => {
        const ctx = { g: game, src: source, you: player, targets: [] };
        const filters = group && effect.filters.map(filter => genericResolutionTargetSpec(ctx, filter, [], 0).filter);
        const recipients = group ? game.bf().filter(card => filters.some(filter => filter(game, card, player, source)))
          : effect.target === 'self' ? [source] : game.legalTargets(targets[effect.target], source, player);
        return recipients.some(card => card.zone === 'battlefield' && !card.phasedOut &&
          !(cost.sacSelf && card === source) && ((effect.power || 0) !== 0 || (effect.toughness || 0) !== 0 ||
            (effect.keywords || []).some(keyword => !card.kw(keyword))));
      });
    }
    return (game, source, player) => checks.some(check => check(game, source, player));
  }

  function compileGenericAbility(operation) {
    if(operation.from&&operation.cost?.oracleCounterPayment)throw new Error('Counter payment needs a battlefield activation');
    const v4Body = operation.v4Body && MTG.compileOracleSpellV4(operation.v4Body);
    const modalBody = operation.modalBody;
    if (modalBody && (modalBody.choose?.min !== 1 || modalBody.choose?.max !== 1 ||
        !Array.isArray(modalBody.modes) || modalBody.modes.length < 2 ||
        modalBody.modes.some(mode => !mode.body || mode.body.optional || !Array.isArray(mode.body.targets) ||
          !Array.isArray(mode.body.effects) || !mode.body.effects.length))) throw new Error('Unsupported Oracle ability modes');
    const cost = Object.assign({}, operation.cost || {});
    if(cost.oracleCounterPayment){const info=cost.oracleCounterPayment;cost.oracleCounterPayment=MTG.OracleV8CounterCosts.compile(info,info.filter?(game,card,source,player)=>genericTargetSpec(info.filter,[],0).filter(game,card,player,source):null);}
    if(cost.manaAdjustment) {
      const adjustment=cost.manaAdjustment,printed=cost.mana;
      if(typeof printed!=='string'||printed.includes('{X}')||!Number.isSafeInteger(adjustment.amount)||!adjustment.amount||
        Object.keys(adjustment).some(key=>!['amount','count','condition'].includes(key))||
        !!adjustment.count===!!adjustment.condition)throw new Error('Unsupported Oracle activation mana adjustment');
      cost.mana=(game,source)=>{
        const player=source.zone==='battlefield'?source.ctrl:source.owner,base=MTG.parseCost(printed);
        const units=adjustment.count?genericCount(game,source,player,adjustment.count):genericCondition(game,source,adjustment.condition,player)?1:0;
        if(!Number.isFinite(units)||units<0)throw new Error('Invalid Oracle activation cost multiplier');
        return {...base,generic:Math.max(0,base.generic+adjustment.amount*units),pips:base.pips.map(pip=>pip.slice())};
      };
      delete cost.manaAdjustment;
    }
    if(cost.tapFilter){const filter=cost.tapFilter;cost.tapPermanents={n:cost.tapN,filter:(game,card,source,player)=>genericTargetSpec(filter,[],0).filter(game,card,player,source)};delete cost.tapFilter;delete cost.tapN;}
    if(cost.discardFilter){const filter=cost.discardFilter;cost.discard={n:cost.discard,filter:(game,card,source,player)=>genericTargetSpec({...filter,zone:'hand'},[],0).filter(game,card,player,source)};delete cost.discardFilter;}
    if(cost.returnFilter){const filter=cost.returnFilter;cost.returnPermanents={n:cost.returnN,filter:(game,card,source,player)=>genericTargetSpec(filter,[],0).filter(game,card,player,source)};delete cost.returnFilter;delete cost.returnN;}
    if(cost.sacFilter){const filter=cost.sacFilter;cost.sac=(game,card,source)=>(!cost.sacOther||card!==source)&&genericTargetSpec(filter,[],0).filter(game,card,source.ctrl,source);delete cost.sacFilter;}
    if(cost.exileFilter){const filter=cost.exileFilter;cost.exileFromGY={n:cost.exileFromGY,filter:(game,card,source,player)=>genericTargetSpec(filter,[],0).filter(game,card,player,source)};delete cost.exileFilter;}
    if (cost.sacWhat) {
      const type = String(cost.sacWhat);
      cost.sac = (game, candidate, source) => (!cost.sacOther||candidate!==source)&&(type==='token'?!!candidate.isToken:genericSearchMatches(candidate, type));
      delete cost.sacWhat;
    }
    const targets = v4Body ? v4Body.targets(null,null,{},null) : genericTargetSpecs(operation.targets, operation.effects);
    const modes = modalBody && {list:modalBody.modes.map(mode=>({label:mode.label,
      targets:genericTargetSpecs(mode.body.targets,mode.body.effects)}))};
    if (cost.sacSelf && Array.isArray(targets)) for (const spec of targets) {
      spec.aiHint = Object.assign({}, spec.aiHint, { avoidCostSource: true });
    }
    if (cost.sacSelf && modes) for (const mode of modes.list) for (const spec of mode.targets) {
      spec.aiHint = Object.assign({}, spec.aiHint, { avoidCostSource: true });
    }
    const modeScores = modalBody?.modes.map(mode=>genericAbilityAiScore({...operation,...mode.body},cost));
    const priorityRelevant = genericSacrificePriorityRelevant(operation, cost, targets);
    const ordinaryAbilityScore=genericAbilityAiScore(operation,cost);
    const baseAbilityScore=operation.oracleEquip?(game,source,player)=>{
      const useful=(targets||[]).some(spec=>game.legalTargets(spec,source,player).some(target=>target.iid!==source.attachedTo));
      return useful?Math.max(3,ordinaryAbilityScore(game,source,player)):-8;
    }:ordinaryAbilityScore;
    return {
      label: operation.label || 'Oracle ability',
      // Stabilna oznaka da je sposobnost proizvod Oracle prevodioca. Labela je
      // prezentacijska (buildDefs joj daje tekst same karte), pa se na nju ne
      // smije oslanjati nijedna provjera.
      oracleCompiled: true,
      oracleOperation: operation,
      ...(JSON.stringify(operation.effects||[]).includes('attached-host')?{oracleAttachedHostEffect:true}:{}),
      ...(operation.oracleEquip?{oracleEquip:true,equip:true}:{}),
      ...(operation.anyPlayer?{oracleAnyPlayer:true}:{}),
      cost,
      targets,
      ...(priorityRelevant ? {priorityRelevant} : {}),
      ...(modes?{modes}:{}),
      ...(hasGenericDivision(operation.effects) || modalBody?.modes.some(mode => hasGenericDivision(mode.body.effects)) || JSON.stringify(operation).includes('"kind":"chosen-subtype-v16"') || JSON.stringify(operation).includes('"chosenColorV10":true')
        ? {prepareTargets:ctx => {if(JSON.stringify(operation).includes('"kind":"chosen-subtype-v16"'))ctx.oracleSourceCapture={...ctx.oracleSourceCapture,chosenSubtypeV16:chosenSubtypeV16(ctx.src)};if(JSON.stringify(operation).includes('"chosenColorV10":true'))ctx.oracleSourceCapture={...ctx.oracleSourceCapture,chosenColorV10:ctx.src.meta.oracleChosenColor};return prepareGenericDivisions(ctx, modalBody ? modalBody.modes[ctx.mode]?.body.effects : operation.effects);}} : {}),
      sorcery: !!operation.sorceryOnly,
      oncePerTurn: !!operation.onceEachTurn,
      oncePerObject: !!operation.oncePerObject,
      ...(operation.maxEachTurnV10?{maxEachTurnV10:operation.maxEachTurnV10}:{}),
      powerUp: !!operation.powerUp,
      exhaustV18: !!operation.exhaustV18,
      ...(operation.stackMana?{oracleManaUsesStack:true}:{}),
      ...(operation.loyalty!==undefined?{loyalty:operation.loyalty}:{}),
      xCost: typeof cost.mana === 'string' && cost.mana.includes('{X}'),
      ...(/"threshold":"X"|"targetCountX":true/.test(JSON.stringify(operation.targets||[]))?{oracleTargetX:true}:{}),
      cond: cost.energy || operation.beforeAttackersOnly || operation.activationCondition ? (game, source, player) =>
        (!cost.energy||(player.counters?.energy||0)>=cost.energy)&&
        (!operation.activationCondition||genericCondition(game,source,operation.activationCondition,player))&&(!operation.beforeAttackersOnly||game.turnPlayer === player && !player.turnState.reachedDeclareAttackers &&
        (['upkeep', 'draw', 'main1'].includes(game.phase) ||
          (game.phase === 'combat' && game.step === 'begin'))) : undefined,
      aiScore: modes ? (...args)=>Math.max(...modeScores.map(score=>score(...args))) : v4Body ? () => 2 : !operation.anyPlayer?baseAbilityScore:(game,source,player)=>{
        if(operation.anyPlayer){
          for(const effect of operation.effects||[])if(effect.target==='self'){
            const beneficial=effect.action==='scale-pt'&&effect.factor>1||effect.action==='counter'&&effect.n>0||effect.action==='pump'&&((effect.power||0)>0||(effect.toughness||0)>0);
            const harmful=effect.action==='pump'&&((effect.power||0)<0||(effect.toughness||0)<0);
            if(beneficial&&source.ctrl!==player||harmful&&source.ctrl===player)return -8;
          }
        }
        return baseAbilityScore(game,source,player);
      },
      run: async ctx => {
        if(operation.optional) {
          const answer=await ctx.you.controller.decide(ctx.g,{type:'chooseOption',prompt:'Use the optional effect?',options:[{key:'yes',label:'Yes'},{key:'no',label:'No'}],aiHint:{kind:'optTrigger',src:ctx.src}});
          if(answer!=='yes')return;
        }
        if(modalBody){
          if(!Number.isInteger(ctx.mode)||!modalBody.modes[ctx.mode])return;
          await runGenericEffects(ctx,modalBody.modes[ctx.mode].body.effects);
        }
        else if(v4Body) await v4Body.resolve(ctx); else await runGenericEffects(ctx, operation.effects);
      },
    };
  }

  function genericStaticSubjectMatches(game, card, rawDescriptor) {
    if (!rawDescriptor) return true;
    const descriptor = String(rawDescriptor).trim();
    const normalized = descriptor.toLowerCase();
    const colorSymbols = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    if (colorSymbols[normalized]) return card.colors.includes(colorSymbols[normalized]);
    if (normalized === 'multicolored') return card.colors.length > 1;
    if (normalized === 'colorless') return card.colors.length === 0;
    if (normalized === 'artifact') return card.is('Artifact');
    if (normalized === 'legendary') return ((card.cur && card.cur.super) || card.def.super || []).includes('Legendary');
    if (normalized === 'attacking') return card.attacking !== null && card.attacking !== undefined;
    if (normalized === 'blocking') return card.blocking !== null && card.blocking !== undefined && card.blocking !== false;
    if (normalized === 'tapped') return !!card.tapped;
    if (normalized === 'untapped') return !card.tapped;
    if (normalized === 'token') return !!card.isToken;
    if (normalized === 'nontoken' || normalized === 'non-token') return !card.isToken;
    if (normalized === 'enchanted' || normalized === 'equipped') {
      return (card.attachments || []).some(iid => {
        const attachment = game.byIid(iid);
        const subtypes = attachment && ((attachment.cur && attachment.cur.subtypes) || attachment.def.subtypes || []);
        return !!attachment && attachment.zone === 'battlefield' && !attachment.phasedOut && attachment.attachedTo === card.iid &&
          subtypes.includes(normalized === 'enchanted' ? 'Aura' : 'Equipment');
      });
    }
    const excludedSubtype = /^non[- ](.+)$/i.exec(descriptor);
    if (excludedSubtype) return !card.hasSub(excludedSubtype[1]);
    const compoundSubtypes = descriptor.split(/\s+/);
    if (compoundSubtypes.length > 1) {
      return compoundSubtypes.every(subtype => MTG.CREATURE_SUBTYPES && MTG.CREATURE_SUBTYPES.has(subtype)) &&
        compoundSubtypes.every(subtype => card.hasSub(subtype));
    }
    return card.hasSub(descriptor);
  }

  function genericCondition(game,self,condition,p=self.ctrl,evidence) {
    if(/(?:-v(?:[2-8]\d|9[0-7])|^v(?:[2-8]\d|9[0-7])-)/.test(condition?.kind||''))for(const handler of v20.handlers){const result=handler.condition?.(game,self,condition,p,evidence,v20.helpers);if(result!==undefined)return result;}
    if(condition?.kind==='source-blocked-history-v19'){const history=evidence?evidence.blockHistoryV19:self.meta.oracleBlockHistoryV19;return history?.turn===game.turnNo&&history.blockedBy.length>0;}
    if(condition?.kind==='opponent-cast-v19')return game.players.some(player=>player!==p&&(player.turnState.spellsCastList||[]).some(row=>(!condition.color||row.colors?.includes(condition.color))&&(!condition.type||row.types?.includes(condition.type))));
    if(condition?.kind==='extra-turn-v19')return (game.extraTurnDepth||0)>0;
    if(condition.kind==='source-hit-opponent-v18'){const record=evidence&&self.zoneVersion!==evidence.zoneVersion?evidence.dealtDamageV18:self.meta.dealtDamageV9;return record?.turn===game.turnNo&&record.players.some(index=>index!==p.idx);}
    if(condition.kind==='last-turn-v12')return (condition.players==='you'?[p]:game.alivePlayers().filter(player=>player!==p)).some(player=>{
      const history=player.oracleLastTurnV12;if(!history)return false;
      return condition.field==='anotherCreatureEntered'?(history.creatureEntries||[]).some(entry=>entry.iid!==self.iid||entry.zoneVersion!==self.zoneVersion):history[condition.field]>=condition.min;
    });
    if(condition.kind==='defender-max-life-v12'){const defender=evidence?.defendingPlayer;return defender instanceof MTG.Player&&!game.alivePlayers().some(player=>player!==p&&player.life>defender.life);}
    if(condition.kind==='void-v10')return game.players.some(player=>player.turnState.nonlandLeftV10>0||player.turnState.warpCastV10>0);
    if(condition.kind==='value-comparison-v10'){const n=genericAmount(condition.value,{g:game,src:self,you:p,oracleSourceCapture:evidence});return (condition.min===undefined||n>=condition.min)&&(condition.max===undefined||n<=condition.max);}
    if(condition?.kind==='day-night-state-v10')return game.bomDayNight===condition.state;
    if(condition?.kind==='cast-flag-v10')return !!(evidence?.castFlagsV10||self.castMeta?.alt)?.[condition.flag];
    if(condition?.kind==='player-speed-v10')return (p.counters.speed||0)>=condition.min;
    if(condition?.kind==='player-progress-v10')return condition.test==='initiative'?game.initiative===p:(p.afcCompletedDungeons||0)>0;
    if(condition?.kind==='relative-player-condition-v9'){const player=condition.who==='event-player'?evidence?.eventPlayer:evidence?.defendingPlayer;return !!player&&genericCondition(game,self,condition.condition,player,evidence);}
    if(condition?.kind==='cast-ordinal-v9')return (p.turnState.spellsCastList||[]).filter(row=>condition.quality==='all'||condition.quality==='creature'&&row.isCreature||condition.quality==='instant or sorcery'&&row.isInstantSorcery).length===condition.n;
    if(condition?.kind==='cast-history-v9')return (p.turnState.spellsCastList||[]).filter(row=>condition.quality==='all'||(row.types||row.so?.card?.def?.types||[]).includes('Creature')===(condition.quality==='creature')).length>=condition.min;
    if(condition?.kind==='player-poison-v9')return p.poison>=condition.min;
    if(condition?.kind==='event-player-condition-v9')return !!evidence?.eventPlayer&&genericCondition(game,self,condition.condition,evidence.eventPlayer,evidence);
    if(condition?.kind==='no-hand-cast-v9')return !(p.turnState.spellsCastList||[]).some(row=>row.so?.from==='hand');
    if(condition?.kind==='cast-mana-value-v9')return (p.turnState.spellsCastList||[]).some(row=>row.mv>=condition.min);
    if(condition?.kind==='source-turn-v9'){const past=evidence&&self.zoneVersion!==evidence.zoneVersion?self.battlefieldLKI?.get(evidence.zoneVersion):null;const turn=past?past[({_lastDamageVisual:'damagedTurnV9',_attackedTurn:'attackedTurn',_enteredTurn:'enteredTurn'})[condition.field]]:condition.field==='_lastDamageVisual'?self.meta._lastDamageVisual?.turn:self.meta[condition.field];return (turn===game.turnNo)===condition.present;}
    if(condition?.kind==='turn-stat'&&condition.field==='landsPlayedV9')return p.landsPlayed<=condition.max;
    if(MTG.OracleV8NamedCounts.conditions.has(condition?.kind))return MTG.OracleV8NamedCounts.condition(game,self,condition,p,evidence);
    if(['casting-window-v8','casting-spell-history-v8'].includes(condition?.kind))return MTG.OracleV8CastingLimits.condition(game,self,condition,p);
    if(condition?.kind==='creature-upgrade-state-v8')return MTG.OracleV8CreatureUpgrades.condition(game,self,condition,p,evidence);
    if(condition?.kind==='activation-state-v8')return MTG.OracleV8ActivationSuffixes.condition(game,self,condition,p);
    if(condition.kind==='v8-live-condition')return MTG.oracleV8LiveCondition(game,self,condition,p,genericTargetSpec,evidence);
    if(condition.kind==='combat-ordinal-v8')return game.phase==='combat'&&game.turnPlayer?.turnState.combatPhaseCount===condition.n;
    if(condition.kind==='phase-v8')return condition.phase==='main'&&['main1','main2'].includes(game.phase)&&(!condition.yourTurn||game.turnPlayer===p);
    if(['casting-turn-stat-v8','casting-opponent-upkeep-v8'].includes(condition.kind))return MTG.OracleV8CastingRules.condition(game,self,condition,p);
    if(condition.kind==='v8-event-condition')return !!MTG.oracleV8EventCondition?.(game,self,condition,p,evidence?.boundEvent,genericTargetSpec);
    if(condition.kind==='x-range'){const n=Math.max(0,Number(evidence?.castX??self.castMeta?.x)||0);return (condition.min===undefined||n>=condition.min)&&(condition.max===undefined||n<=condition.max);}
    if(condition.kind==='cast-origin'){const from=evidence?.castFrom??self.castMeta?.from;return condition.from==='not-hand'?!!from&&from!=='hand':from===condition.from;}
    if(condition.kind==='mana-total-spent')return Math.max(0,Number(evidence?.manaSpent??self.castMeta?.manaSpent)||0)>=condition.min;
    if(condition.kind==='another-entry-turn')return (p.turnState.permanentEntries||[]).some(row=>(row.iid!==self.iid||row.zoneVersion!==self.zoneVersion)&&(condition.what!=='creature'||row.creature));
    if(condition.kind==='cast-quality-turn')return condition.quality==='instant-or-sorcery'&&(p.turnState.spellsCastList||[]).some(row=>row.isInstantSorcery);
    if(condition.kind==='city-blessing')return !!p.cityBlessing;
    if(condition.kind==='attached-untapped-v17'){
      const source=evidence&&self.zoneVersion!==evidence.zoneVersion?self.battlefieldLKI?.get(evidence.zoneVersion):self;
      const host=source&&game.byIid(source.attachedTo);
      return !!host&&host.zone==='battlefield'&&(!source.attachedHostVersion||source.attachedHostVersion===host.zoneVersion)&&!host.tapped;
    }
    if(condition.kind==='source-controlled')return self.zone==='battlefield'&&(!evidence||self.zoneVersion===evidence.zoneVersion)&&self.ctrl===p;
    if(condition.kind==='starting-life'){const threshold=(p.startingLife??40)+condition.offset;return condition.comparison==='greater'?p.life>=threshold:p.life<=threshold;}
    if(condition.kind==='opponent-count-range')return game.alivePlayers().filter(player=>player!==p).some(player=>genericCount(game,self,player,condition.count)>=condition.min);
    if(condition.kind==='opponent-comparison'){
      const n=genericCount(game,self,p,condition.count),opponents=game.alivePlayers().filter(player=>player!==p),matches=player=>{const other=genericCount(game,self,player,condition.count);return condition.comparison==='greater'?other>n:other<n;};
      return condition.each?opponents.every(matches):opponents.some(matches);
    }
    if(condition.kind==='cast-main-phase')return ['main1','main2'].includes((evidence||self.castMeta)?.castPhase)&&!!(evidence||self.castMeta)?.wasCast;
    if(condition.kind==='no-mana-spent')return !(Number((evidence||self.castMeta)?.manaSpent)||0);
    if(condition.kind==='mana-spent'){const paid=(evidence||self.castMeta)?.paymentColorCounts||{};return condition.colors.every(color=>(paid[color]||0)>=(condition.min||condition.colors.filter(c=>c===color).length));}
    if(condition.kind==='player-zone-count')return game.alivePlayers().filter(player=>condition.players==='all'||player!==p).some(player=>{const n=player[condition.zone].length;return (condition.min===undefined||n>=condition.min)&&(condition.max===undefined||n<=condition.max);});
    if(condition.kind==='source-stat-comparison'){
      const n=Number(evidence&&(condition.past||self.zone!=='battlefield'||self.zoneVersion!==evidence.zoneVersion)?evidence.stats?.[condition.stat]:self[condition.stat])||0;
      return condition.comparison==='greater'?n>=condition.threshold:n<=condition.threshold;
    }
    if(condition?.kind==='your-phase')return game.turnPlayer===p&&(condition.phase==='main'?['main1','main2'].includes(game.phase):game.phase===condition.phase);
    if(condition.kind==='source-was-cast')return evidence?evidence.wasCast:!!self.castMeta?.wasCast;
    if(condition.kind==='control-commander')return game.bf().some(card=>card.ctrl===p&&card.commander);
    if(condition.kind==='monarch')return game.monarch===p;
    if(condition.kind==='source-any-counter')return Object.values((evidence&&self.zoneVersion!==evidence.zoneVersion?self.battlefieldLKI?.get(evidence.zoneVersion)?.counters:self.counters)||{}).some(n=>n>0);
    if(condition.kind==='source-modified')return game.isModifiedCreature(self);
    if(condition.kind==='spells-cast-last-turn'){
      const counts=game.players.map(player=>Number(player.lastTurnSpellsCast)||0);
      if(condition.max!==undefined)return counts.reduce((sum,n)=>sum+n,0)<=condition.max;
      if(condition.playerMin!==undefined)return counts.some(n=>n>=condition.playerMin);
      return false;
    }
    if(condition.kind==='event-cast-v10')return !!evidence?.eventWasCastV10&&evidence.eventCasterV10===p.idx;
    if(condition.kind==='source-quality'){
      const snap=evidence?.targetSnapshotV10||evidence?.departureSnapshotV10||(evidence&&self.zoneVersion!==evidence.zoneVersion?self.battlefieldLKI?.get(evidence.zoneVersion):null);
      const object=snap?{...snap,_oracleLKI:true,zone:'battlefield',def:{super:snap.super},cur:{super:snap.super},is:type=>snap.types.includes(type),hasSub:type=>snap.subtypes.includes(type)||snap.changeling,kw:keyword=>snap.kw.includes(keyword)}:self;
      return genericTargetSpec(condition.filter,[],0).filter(game,object,p,self);
    }
    if(condition.kind==='source-controller-v10')return (evidence?.controller||self.ctrl)===p;
    if(condition.kind==='source-entry-turn')return self.zone==='battlefield'&&self.meta._enteredTurn===game.turnNo;
    if(condition.kind==='source-attacked')return self.meta._attackedTurn===game.turnNo;
    if(condition.kind==='kicked')return evidence?evidence.kicked:!!self.castMeta?.kicked;
    const sameSource = !evidence || (self.zone === 'battlefield' && self.zoneVersion === evidence.zoneVersion);
    if(condition.kind==='not')return !genericCondition(game,self,condition.condition,p,evidence);
    if(condition.kind==='all')return condition.conditions.every(item=>genericCondition(game,self,item,p,evidence));
    if(condition.kind==='any')return condition.conditions.some(item=>genericCondition(game,self,item,p,evidence));
    if(condition.kind==='count-comparison'){const n=condition.count.kind==='target-count'?genericAmount(condition.count,{g:game,src:self,you:p,oracleSourceCapture:evidence}):genericCount(game,self,p,!sameSource&&condition.count.other?{...condition.count,other:false}:condition.count);return (condition.min===undefined||n>=condition.min)&&(condition.max===undefined||n<=condition.max);}
    if(condition.kind==='turn-stat')return p.turnState[condition.field]>=condition.min;
    if(condition.kind==='opponent-life')return game.alivePlayers().some(player=>player!==p&&player.life<=condition.max);
    if(condition.kind==='opponent-poison')return game.alivePlayers().some(player=>player!==p&&player.poison>=condition.min);
    if(condition.kind==='no-other-creatures')return !game.creatures(p).some(card=>!sameSource||card!==self);
    if(condition.kind==='hand-count')return p.hand.length===condition.n;
    if(condition.kind==='filtered-permanent-count')return game.bf().filter(card=>card.ctrl===p&&(!condition.tapped||card.tapped)&&genericSearchMatches(card,condition.what)).length>=condition.min;
    if(condition.kind==='creature-died')return game.diedThisTurn.some(card=>card.types.includes('Creature'));
    if(condition.kind==='coven')return new Set(game.creatures(p).map(card=>card.power)).size>=3;
    if(condition.kind==='formidable')return game.creatures(p).reduce((sum,card)=>sum+card.power,0)>=8;
    if(condition.kind==='pack-tactics')return evidence?.packTactics??(game.combat?.attackers||[]).filter(card=>card.ctrl===p).reduce((sum,card)=>sum+card.power,0)>=6;
    if(condition.kind==='has-permanent'){
      // Older manifests retained the adjective from "a [quality] creature".
      // Keep those descriptors stable while testing the actual creature's
      // current characteristics. Outlaw itself describes any permanent with
      // one of the five creature types (including a noncreature Kindred).
      const colors={white:'W',blue:'U',black:'B',red:'R',green:'G'},what=condition.what;
      const matches=card=>colors[what]?card.is('Creature')&&card.colors.includes(colors[what]):
        what==='colorless'?card.is('Creature')&&card.colors.length===0:
        what==='tapped'?card.is('Creature')&&card.tapped:
        what==='modified'?game.isModifiedCreature(card):
        what==='outlaw'?['Assassin','Mercenary','Pirate','Rogue','Warlock'].some(type=>card.hasSub(type)):
        what==='commander'?!!card.commander:genericSearchMatches(card,what);
      return game.bf().some(card=>card.ctrl===p&&(!condition.other||!sameSource||card!==self)&&matches(card));
    }
    if(condition.kind==='life')return condition.comparison==='less'?p.life<=condition.threshold:p.life>=condition.threshold;
    if(condition.kind==='source-status') {
      if (!sameSource) {
        const lki = self.battlefieldLKI?.get(evidence.zoneVersion);
        return !!lki && (condition.status === 'untapped' ? !lki.tapped : !!lki[condition.status]);
      }
      if(condition.status==='attacking')return !!self.attacking;
      if(condition.status==='blocking')return self.blocking!==null&&self.blocking!==undefined&&self.blocking!==false;
      if(condition.status==='tapped')return self.tapped;
      if(condition.status==='untapped')return !self.tapped;
      return (self.attachments||[]).some(id=>{const card=game.byIid(id);return card?.zone==='battlefield'&&card.attachedTo===self.iid&&card.hasSub(condition.status==='enchanted'?'Aura':'Equipment');});
    }
    if(condition.kind==='cast-from-hand') return (evidence?evidence.castFrom:self.castMeta?.from)==='hand';
    if(condition.kind==='attacked') return !!p.turnState.attacked;
    if(condition.kind==='opponent-lost-life') return game.alivePlayers().some(player=>player!==p && player.turnState.lifeLost>0);
    if(condition.kind==='ferocious') return game.creatures(p).some(card=>card.power>=4);
    if(condition.kind==='your-turn') return game.turnPlayer===p;
    if(condition.kind==='not-your-turn') return game.turnPlayer!==p;
    if(condition.kind==='graveyard-count') return p.graveyard.length>=condition.min;
    if(condition.kind==='graveyard-types') return new Set(p.graveyard.flatMap(card=>card.def.types)).size>=condition.min;
    if(condition.kind==='permanent-count') return game.bf().filter(card=>card.ctrl===p && genericTypeMatches(card,condition.type)).length>=condition.min;
    if(condition.kind==='land-subtype') return game.bf().some(card=>card.ctrl===p && card.is('Land') && card.hasSub(condition.subtype));
    throw new Error('Unknown Oracle static condition: '+condition.kind);
  }

  function applyGenericCombatRestriction(game,card,operation,controller=card.ctrl){
    if(operation.keywordBanV18)(card.cur.keywordBansV18||=[]).push(operation.keywordBanV18);
    if(operation.counterBanV18)(card.cur.counterBansV18||=[]).push(operation.counterBanV18);
    if(operation.targetRestrictionV18)(card.cur.oracleTargetRestrictionsV18||=[]).push((source,caster)=>{const rule=operation.targetRestrictionV18;return !!source&&(!rule.opponentsOnly||caster!==controller)&&(rule.colorsFromSelfV19?source.colors.some(color=>card.colors.includes(color)):source.colors.includes(rule.color)!==rule.negate);});
    if(operation.nonmanaDisabledV14)card.cur.nonmanaDisabledV14=true;
    if(operation.cantCrewV14)card.cur.cantCrewV14=true;
    if(operation.toxicV10)card.cur.oracleNumericKeywordsV10.push({kind:'toxic',n:operation.toxicV10});
    if(operation.hexproofFiltersV10)(card.cur.oracleHexproofV10||=[]).push((g,source)=>{
      if(!source)return false;const view=Object.assign(Object.create(source),{zone:'battlefield'});
      return operation.hexproofFiltersV10.some(filter=>genericTargetSpec(filter,[],0).filter(g,view,controller,card));
    });
    if(operation.combatRule)MTG.oracleV8ApplyCombatRule(game,card,operation.combatRule,controller);
    if(operation.attackRequiresKeywords&&!operation.attackRequiresKeywords.some(keyword=>card.kw(keyword)))card.cur.cantAttack=true;
    for(const field of ['cantAttack','cantBlock','cantUntap','cantSacrifice','optionalUntap','unblockable','blockOnlyFlying','mustAttack','mustBeBlocked','lure','activationDisabled'])if(operation[field])card.cur[field]=true;
    if(operation.blockerFilters||operation.relativeBlockerPower){
      const previous=card.cur.cantBeBlockedBy;
      card.cur.cantBeBlockedBy=(currentGame,blocker)=>{
        const matches=operation.relativeBlockerPower?(operation.relativeBlockerPower==='greater'?blocker.power>card.power:blocker.power<card.power):operation.blockerFilters.some(filter=>genericTargetSpec(filter,[],0).filter(currentGame,blocker,controller,card));
        return !!(previous&&previous(currentGame,blocker))||(operation.blockOnly?!matches:matches);
      };
    }
    if(operation.attackerFilters||operation.relativeAttackerPower){
      const previous=card.cur.cantBlockCreature;
      card.cur.cantBlockCreature=(currentGame,attacker)=>!!(previous&&previous(currentGame,attacker))||(operation.relativeAttackerPower?(operation.relativeAttackerPower==='greater'?attacker.power>card.power:attacker.power<card.power):operation.attackerFilters.some(filter=>genericTargetSpec(filter,[],0).filter(currentGame,attacker,controller,card)));
    }
    if(operation.defenderRule||operation.cantAttackSourceController){
      (card.cur.attackRestrictions||=[]).push((currentGame,candidate)=>{
        const defender=candidate instanceof MTG.Player?candidate:candidate.ctrl;
        if(operation.cantAttackSourceController&&defender===controller&&(candidate instanceof MTG.Player||operation.includePlaneswalkers))return false;
        if(operation.defenderRule){const present=currentGame.bf().some(permanent=>operation.defenderRule.filters.some(filter=>genericTargetSpec(filter,[],0).filter(currentGame,permanent,defender,card)));if(present!==operation.defenderRule.require)return false;}
        return true;
      });
    }
  }
  MTG.applyOracleCombatRestriction=applyGenericCombatRestriction;

  const mechanicGrantCacheV9=new WeakMap();
  function compileGrantedMechanicV9(operation){
    if(mechanicGrantCacheV9.has(operation))return mechanicGrantCacheV9.get(operation);
    const grant={};
    if(!['mechanic-exalted','mechanic-flanking','mechanic-afflict','mechanic-prowess-v10','mechanic-mentor','mechanic-training','mechanic-battle-cry','mechanic-afterlife','mechanic-bushido','mechanic-renown'].includes(operation.kind)||!MTG.applyOracleMechanic(grant,operation)||!grant.triggers?.length)throw new Error('Unsupported granted mechanic');
    mechanicGrantCacheV9.set(operation,grant);return grant;
  }
  function compileGenericStatic(operation) {
    const grantedMechanic=operation.grantedMechanicV9?compileGrantedMechanicV9(operation.grantedMechanicV9):null;
    const afterPower=JSON.stringify(operation.condition||{}).includes('"kind":"source-stat-comparison"');
    const originalGrant=operation.grantedOperation;
    const grant=originalGrant?.kind==='mana-source'&&manaUsesStack(originalGrant)?stackManaOperation(originalGrant):originalGrant;
    const granted=grant?(grant.kind==='generic-trigger'?[].concat(grant.event).map(event=>compileGenericTrigger({...grant,event})):grant.kind==='mana-source'?compileGenericMana(grant):compileGenericAbility(grant)):null;
    const scopes = new Set(['self', 'your-creatures', 'your-other-creatures', 'all-creatures', 'all-other-creatures', 'opponent-creatures', 'filtered-permanents']);
    if (!scopes.has(operation.scope)) throw new Error('Unknown generic Oracle static scope: ' + operation.scope);
    const unsupported = ['additionalBlocks', 'maxBlockers', 'combatAloneRestriction', 'lureSelf']
      .filter(field => operation[field] !== undefined);
    if (unsupported.length) {
      throw new Error('Generic Oracle static needs engine support: ' + unsupported.join(', '));
    }
    return {
      oracleOperation: operation,
      ...(operation.typeChange?{phase:1}:afterPower||operation.attackRequiresKeywords?{phase:5}:{}),
      apply: (game, self, battlefield) => {
        if (operation.yourTurnOnly && game.turnPlayer !== self.ctrl) return;
        if (operation.condition && operation.conditionSubject!=='affected' && !genericCondition(game,self,operation.condition)) return;
        const affected = operation.scope === 'filtered-permanents' ? battlefield.filter(card=>(!operation.excludeSelf||card!==self)&&operation.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,card,self.ctrl,self))) : operation.scope === 'self' ? [self] : battlefield.filter(card =>
          (operation.scope.startsWith('all-')||(operation.scope==='opponent-creatures'?card.ctrl!==self.ctrl:card.ctrl===self.ctrl)) && card.is('Creature') &&
          (!['your-other-creatures','all-other-creatures'].includes(operation.scope) || card !== self) &&
          genericStaticSubjectMatches(game, card, operation.subtype));
        for (const card of affected) {
          if(operation.conditionSubject==='affected'&&!genericCondition(game,card,operation.condition,operation.affectedControllerV11?card.ctrl:self.ctrl))continue;
          if(operation.typeChange)MTG.oracleV8ApplyTypeStatic(card,operation.typeChange);
          if(operation.wardV9)game.grantWard(card,operation.wardV9);
          if(grantedMechanic){card.cur.extraTriggers.push(...grantedMechanic.triggers);for(const keyword of grantedMechanic.kws||[])card.cur.kw.add(keyword);}
          if(granted){if(grant.kind==='generic-trigger')card.cur.extraTriggers.push(...granted);else if(grant.kind==='mana-source')card.cur.extraMana.push(granted);else card.cur.extraAbilities.push(granted);}
          const multiplier=operation.multiplier?genericCount(game,operation.multiplierSubject==='affected'?card:self,operation.affectedControllerV11?card.ctrl:self.ctrl,operation.multiplier):1;
          card.cur.power += Number(operation.power || 0)*multiplier;
          card.cur.toughness += Number(operation.toughness || 0)*multiplier;
          for (const keyword of operation.keywords || []) card.cur.kw.add(keyword);
          for (const keyword of operation.removeKeywords || []) card.cur.kw.delete(keyword);
          applyGenericCombatRestriction(game,card,operation,self.ctrl);
          if(operation.otherUntapV10)card.cur.oracleOtherUntapV10=true;
          if(operation.defenderCanAttack)card.cur.defenderCanAttack=true;
          if(operation.protectionColorsV19)card.cur.protectionFrom.push((g,source)=>!!source&&source.colors.some(color=>(operation.protectionColorsV19==='self'?card.colors:g.bf().filter(c=>c.ctrl===self.ctrl).flatMap(c=>c.colors)).includes(color)));
          for (const quality of operation.protectionQualities || []) card.cur.protectionFrom.push((currentGame,source)=>{
            if(!source)return false;
            if(quality.kind==='everythingV19')return true;
            if(quality.kind==='color')return source.colors?.includes(quality.value);
            if(quality.kind==='colored')return source.colors?.length>0;
            if(quality.kind==='monocolored')return source.colors?.length===1;
            if(quality.kind==='multicolored')return source.colors?.length>1;
            if(quality.kind==='type')return source.is?.(quality.value);
            if(quality.kind==='subtype')return source.hasSub?.(quality.value);
            return false;
          });
        }
        if (operation.evasionMaxBlockerPower !== undefined || operation.evasionMinBlockerPower !== undefined || operation.blockedOnlyByFlying || operation.evasionLessThanOwnPower || operation.excludedBlockers || operation.blockedOnlyByFlyingOrReach) {
          const previous = self.cur.cantBeBlockedBy;
          const excluded=blocker=>operation.excludedBlockers==='walls'?blocker.hasSub('Wall'):operation.excludedBlockers==='artifact creatures'?blocker.is('Artifact'):!!({white:'W',blue:'U',black:'B',red:'R',green:'G'}[operation.excludedBlockers?.split(' ')[0]]&&blocker.colors.includes({white:'W',blue:'U',black:'B',red:'R',green:'G'}[operation.excludedBlockers.split(' ')[0]]));
          self.cur.cantBeBlockedBy = (currentGame, blocker) =>
            !!(previous && previous(currentGame, blocker)) ||
            (operation.evasionMaxBlockerPower !== undefined && blocker.power <= operation.evasionMaxBlockerPower) ||
            (operation.evasionMinBlockerPower !== undefined && blocker.power >= operation.evasionMinBlockerPower) ||
            (!!operation.evasionLessThanOwnPower && blocker.power < self.power) ||
            (!!operation.excludedBlockers && excluded(blocker)) ||
            (!!operation.blockedOnlyByFlyingOrReach && !blocker.kw('flying') && !blocker.kw('reach')) ||
            (!!operation.blockedOnlyByFlying && !blocker.kw('flying'));
        }
      },
    };
  }

  function compileSpell(operation) {
    if(operation.kind==='spell-modal-generic')return {
      modes:{pick:operation.optionalCostModesV14?((g,p,card,options)=>options.oracleOptionalCostV14?2:1):operation.choose.min===operation.choose.max?operation.choose.min:'any',min:operation.choose.min,repeats:false,
        list:operation.modes.map(mode=>({label:mode.label,targets:genericTargetSpecs(mode.body.targets,mode.body.effects),...(mode.tierCostV10?{tierCost:mode.tierCostV10}:{})}))},
      ...(operation.escalateCostV10?{oracleEscalateV10:operation.escalateCostV10}:{}),
      resolve:async ctx=>{
        const selected=[...ctx.mode].sort((a,b)=>a-b);
        const entwined=!!ctx.so?.castOpts?.entwined&&ctx.src?.def?.entwine?.modeCount===operation.modes.length||operation.optionalCostModesV14&&!!ctx.so?.castOpts?.oracleOptionalCostV14;
        const minimum=entwined?operation.modes.length:operation.choose.min,maximum=entwined?operation.modes.length:operation.choose.max;
        if(selected.length<minimum||selected.length>maximum||new Set(selected).size!==selected.length)throw new Error('Invalid Oracle modes');
        const refs=(ctx.targets||[]).map(target=>[target].flat().map(card=>({card,version:card?.zoneVersion})));
        let offset=0;
        for(const index of selected){
          const mode=operation.modes[index];if(!mode)throw new Error('Unknown Oracle mode');
          const targets=refs.slice(offset,offset+mode.body.targets.length).map((rows,i)=>{
            const values=rows.map(row=>row.card?.zoneVersion===row.version?row.card:null);
            return Array.isArray(ctx.targets[offset+i])?values.filter(Boolean):values[0];
          });
          offset+=mode.body.targets.length;
          await runGenericEffects({...ctx,targets},mode.body.effects);
        }
      },
    };
    if (operation.kind === 'spell-generic') return {
      targets: genericTargetSpecs(operation.targets, operation.effects),
      ...(hasGenericDivision(operation.effects) ? {prepareTargets:ctx => prepareGenericDivisions(ctx, operation.effects, ctx.oracleTargetOffset || 0)} : {}),
      run: async (ctx,targets) => { await runGenericEffects(Object.assign({},ctx,{targets}),operation.optionalBodyV14&&ctx.so?.castOpts?.oracleOptionalCostV14?operation.optionalBodyV14.effects:operation.cleaveBodyV10&&ctx.so?.castOpts?.oracleCleaveV10?operation.cleaveBodyV10.effects:operation.overloadedBody&&ctx.so?.castOpts?.overloaded?operation.overloadedBody.effects:operation.effects); },
    };
    if (operation.kind === 'spell-v4') {
      if (typeof MTG.compileOracleSpellV4 !== 'function') {
        throw new Error('Oracle spell v4 runtime is not loaded.');
      }
      return MTG.compileOracleSpellV4(operation);
    }
    const amount = ctx => operation.n === 'X' ? Math.max(0, Number(ctx.x) || 0) : operation.n;
    if (operation.kind === 'spell-draw') {
      return { targets: [], run: async ctx => { await ctx.g.draw(ctx.you, operation.n); } };
    }
    if (operation.kind === 'spell-draw-discard') {
      return {
        targets: [],
        run: async ctx => {
          await ctx.g.draw(ctx.you, operation.draw);
          const n = Math.min(operation.discard, ctx.you.hand.length);
          if (!n) return;
          const cards = await ctx.you.controller.decide(ctx.g, {
            type: 'chooseCards', from: ctx.you.hand, min: n, max: n,
            prompt: 'Discard ' + n + (n === 1 ? ' card' : ' cards'),
            aiHint: { kind: 'cleanupDiscard' },
          });
          await ctx.g.discard(ctx.you, cards);
        },
      };
    }
    if (operation.kind === 'spell-counter') {
      const spellType = operation.spellType || 'spell';
      const spec = {
        zone: 'stack',
        what: 'spell',
        prompt: 'Counter target spell',
        aiHint: { goal: 'counter' },
        filter: (game, stackObject) => stackObject && stackObject.kind === 'spell' &&
          (spellType === 'spell' || stackObject.card && (
            spellType === 'creature spell' && game.castHasType(stackObject.card, stackObject.castOpts || {}, 'Creature') ||
            spellType === 'instant spell' && game.castHasType(stackObject.card, stackObject.castOpts || {}, 'Instant') ||
            spellType === 'sorcery spell' && game.castHasType(stackObject.card, stackObject.castOpts || {}, 'Sorcery'))),
      };
      return {
        targets: [spec],
        run: async (ctx, targets) => {
          const target = targets[0];
          if (target && ctx.g.stack.includes(target) && !MTG.isUncounterable(ctx.g, target)) {
            await ctx.g.counterStackObject(target, { source: ctx.src });
          }
        },
      };
    }
    if (operation.kind === 'spell-destroy' || operation.kind === 'spell-exile') {
      const constraints = {
        attacking: !!operation.attacking,
        blocking: !!operation.blocking,
        attackingOrBlocking: !!operation.attackingOrBlocking,
        tapped: !!operation.tapped,
        stat: operation.stat,
        threshold: operation.threshold,
        comparison: operation.comparison,
      };
      const target = permanentSpec(operation.what,
        operation.kind === 'spell-destroy' ? 'Destroy target' : 'Exile target', 'removal', constraints);
      // Rules legality intentionally still includes indestructible permanents:
      // they are legal destroy targets even though the effect will not remove
      // them. Give only the local AI enough provenance to distinguish a dead
      // destroy choice from exile and other effective removal.
      target.aiHint.removalKind = operation.kind === 'spell-destroy' ? 'destroy' : 'exile';
      return {
        targets: [target],
        run: async (ctx, targets) => {
          const target = targets[0];
          if (!target) return;
          if (operation.kind === 'spell-destroy') await ctx.g.destroy(target, { noRegen: !!operation.noRegen });
          else await ctx.g.exileCard(target);
        },
      };
    }
    if (operation.kind === 'spell-damage') {
      return {
        targets: operation.what === 'each opponent' ? [] : [damageSpec(operation.what, operation.n)],
        run: async (ctx, targets) => {
          const n = amount(ctx);
          // A compound Oracle spell is one resolving object. Defer SBA until
          // every printed instruction finishes; the engine performs the one
          // authoritative check after the spell leaves the Stack.
          if (operation.what === 'each opponent') {
            await ctx.g.damageOpponents(ctx.src, ctx.you, n, { deferSBA: true });
          } else if (targets[0]) await ctx.g.damageAny(ctx.src, targets[0], n, { deferSBA: true });
        },
      };
    }
    if (operation.kind === 'spell-pump') {
      const printedPower = operation.power;
      const variablePowerSign = printedPower === 'X' ? 1 : printedPower === '-X' ? -1 : 0;
      const staticPower = variablePowerSign || Number(printedPower || 0);
      const beneficial = staticPower >= 0 && operation.toughness >= 0;
      const mixed = staticPower > 0 && operation.toughness < 0;
      const debuff = variablePowerSign < 0 && operation.toughness >= 0;
      const spec = permanentSpec('creature', 'Target creature', mixed ? 'mixedPump' : debuff ? 'debuff' : beneficial ? 'buff' : 'removal', {
        controller: operation.controller,
        attacking: !!operation.attacking,
      });
      Object.assign(spec.aiHint, {
        power: staticPower,
        toughness: Number(operation.toughness || 0),
        keywords: (operation.keywords || []).slice(),
        untilEOT: true,
      });
      if (mixed) Object.assign(spec.aiHint, { power: staticPower, toughness: operation.toughness });
      if (debuff) Object.assign(spec.aiHint, { power: printedPower, toughness: operation.toughness });
      return {
        targets: [spec],
        run: async (ctx, targets) => {
          const chosenX = Math.max(0, Number(ctx.x) || 0);
          const power = variablePowerSign ? variablePowerSign * chosenX : Number(printedPower || 0);
          if (targets[0]) MTG.E.pumpUntilEOT(ctx.g, targets[0], power, operation.toughness, operation.keywords || []);
        },
      };
    }
    if (operation.kind === 'spell-team-pump') {
      return {
        targets: [],
        run: async ctx => {
          const controller = operation.controller || (operation.attackingOnly ? 'any' : 'you');
          MTG.E.pumpAllUntilEOT(ctx.g, (game, card) =>
            (controller !== 'you' || card.ctrl === ctx.you) &&
            (!operation.attackingOnly || !!card.attacking),
          operation.power, operation.toughness, operation.keywords || []);
        },
      };
    }
    if (operation.kind === 'spell-global-pump') {
      return {
        targets: [],
        run: async ctx => {
          MTG.E.pumpAllUntilEOT(ctx.g, () => true, operation.power, operation.toughness, []);
        },
      };
    }
    if (operation.kind === 'spell-life-gain') {
      return { targets: [], run: async ctx => { await ctx.g.gainLife(ctx.you, operation.n, ctx.src); } };
    }
    if (operation.kind === 'spell-bounce') {
      return {
        targets: [permanentSpec(operation.what, 'Return target to hand', 'bounce')],
        run: async (ctx, targets) => { if (targets[0]) await ctx.g.move(targets[0], 'hand'); },
      };
    }
    if (operation.kind === 'spell-graveyard-return') {
      const types = operation.what === 'instant or sorcery' ? ['Instant', 'Sorcery']
        : operation.what === 'permanent'
          ? ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Land', 'Planeswalker']
          : [operation.what.charAt(0).toUpperCase() + operation.what.slice(1)];
      return {
        targets: [{
          zone: 'graveyard', what: 'card', prompt: 'Return card from your graveyard',
          aiHint: { goal: 'recur' },
          filter: (game, card, controller) => card && card.zone === 'graveyard' && card.owner === controller &&
            types.some(type => card.is(type)),
        }],
        run: async (ctx, targets) => { if (targets[0]) await ctx.g.move(targets[0], 'hand'); },
      };
    }
    if (operation.kind === 'spell-discard') {
      return {
        targets: [{
          what: operation.what,
          prompt: 'Choose player to discard',
          aiHint: { goal: 'discard', amount: operation.n },
        }],
        run: async (ctx, targets) => {
          const player = targets[0];
          if (!player) return;
          const n = Math.min(operation.n, player.hand.length);
          if (!n) return;
          const cards = await player.controller.decide(ctx.g, {
            type: 'chooseCards', from: player.hand, min: n, max: n,
            prompt: 'Discard ' + n + (n === 1 ? ' card' : ' cards'),
            aiHint: { kind: 'cleanupDiscard' },
          });
          await ctx.g.discard(player, cards);
        },
      };
    }
    if (operation.kind === 'spell-mill') {
      return {
        targets: [{ what: 'player', prompt: 'Choose player to mill', aiHint: { goal: 'mill' } }],
        run: async (ctx, targets) => { if (targets[0]) await ctx.g.mill(targets[0], operation.n); },
      };
    }
      if (operation.kind === 'spell-token') {
        return {
        targets: [],
        run: async ctx => {
          if (operation.tokenKey) await ctx.g.makeTokens(operation.tokenKey, ctx.you, { n: operation.n });
          else {
            const token = operation.token;
            const tokenDef = {
              name: token.name, cost: null, super: (token.super || []).slice(),
              types: (token.types || ['Creature']).slice(), subtypes: (token.subtypes || []).slice(),
              power: String(token.power), toughness: String(token.toughness), oracle: '',
              kws: (token.keywords || []).slice(), colorsOverride: (token.colors || []).slice(), isTokenDef: true,
            };
            await ctx.g.makeTokens(tokenDef, ctx.you, { n: operation.n });
          }
        },
        };
      }
      if (operation.kind === 'spell-token-roll-threshold') {
        return {
          targets: [],
          run: async ctx => {
            const token = operation.token;
            const tokenDef = {
              name: token.name, cost: null, super: (token.super || []).slice(),
              types: (token.types || ['Creature']).slice(), subtypes: (token.subtypes || []).slice(),
              power: String(token.power), toughness: String(token.toughness), oracle: '',
              kws: (token.keywords || []).slice(), colorsOverride: (token.colors || []).slice(), isTokenDef: true,
            };
            await ctx.g.makeTokens(tokenDef, ctx.you, { n: operation.n });
            const sides = Math.max(1, Number(operation.dieSides) || 6);
            const result = 1 + Math.floor(ctx.g.rnd() * sides);
            const threshold = ctx.g.creatures(ctx.you)
              .filter(card => card.hasSub(operation.compareSubtype)).length;
            ctx.g.lg(`${ctx.src.name}: rolled ${result} (needs ${threshold} or less).`);
            if (result <= threshold) await ctx.g.makeTokens(tokenDef, ctx.you, { n: operation.bonusN || 1 });
          },
        };
      }
    if (operation.kind === 'spell-counter-on-creature') {
      return {
        targets: [permanentSpec('creature', 'Put counters on target creature', 'buff', { controller: operation.controller })],
        run: async (ctx, targets) => {
          if (targets[0]) ctx.g.addCounters(targets[0], operation.counter, operation.n, false, ctx.you);
        },
      };
    }
    if (operation.kind === 'spell-fog') {
      return {
        targets: [],
        run: async ctx => {
          if (operation.playersOnly) {
            for (const player of ctx.g.alivePlayers()) {
              ctx.g.untilEffects.push({ kind: 'preventCombatToPlayer', who: player, expires: 'eot' });
            }
          } else ctx.g.untilEffects.push({ kind: 'preventAllCombat', expires: 'eot' });
        },
      };
    }
    if (operation.kind === 'spell-tap' || operation.kind === 'spell-untap') {
      const what = operation.what.includes('land') ? 'land' : operation.what.includes('permanent') ? 'permanent' : 'creature';
      const spec = permanentSpec(what, operation.kind === 'spell-tap' ? 'Tap target' : 'Untap target',
        operation.kind === 'spell-tap' ? 'tap' : 'untap');
      spec.count = operation.count;
      spec.upTo = operation.upTo;
      return {
        targets: [spec],
        run: async (ctx, targets) => {
          const selected = Array.isArray(targets[0]) ? targets[0] : targets;
          for (const target of selected) {
            if (operation.kind === 'spell-tap') ctx.g.tap(target);
            else ctx.g.untap(target);
          }
        },
      };
    }
    if (operation.kind === 'spell-scry' || operation.kind === 'spell-surveil') {
      return {
        targets: [],
        run: async ctx => {
          if (operation.kind === 'spell-scry') await MTG.E.scry(ctx.g, ctx.you, operation.n);
          else await MTG.E.surveil(ctx.g, ctx.you, operation.n, {
            drawReserve: Math.max(0, Number(ctx.oracleMandatoryDrawReserve) || 0),
          });
        },
      };
    }
    if (operation.kind === 'spell-add-mana') {
      return {
        targets: [],
        run: async ctx => {
          let produce = operation.produce;
          if (produce.ANY) {
            const choice = await ctx.you.controller.decide(ctx.g, {
              type: 'chooseOption', prompt: 'Choose a mana color',
              options: COLORS.map(color => ({ key: color, label: color })),
              aiHint: { kind: 'manaColor' },
            });
            produce = { [COLORS.includes(choice) ? choice : 'W']: produce.n || 1 };
          }
          for (const [color, n] of Object.entries(produce)) ctx.you.pool[color] = (ctx.you.pool[color] || 0) + n;
          ctx.g.note('mana', { p: ctx.you });
        },
      };
    }
    if (operation.kind === 'spell-destroy-all') {
      const type = operation.what.charAt(0).toUpperCase() + operation.what.slice(1, -1);
      return {
        targets: [],
        run: async ctx => {
          await ctx.g.destroyMany(ctx.g.bf().filter(card => card.is(type)), {
            noRegen: !!operation.noRegen, source: ctx.src,
          });
        },
      };
    }
    throw new Error('Unknown Oracle spell implementation: ' + operation.kind);
  }

  // Frozen manifests retain their source bytes. Repair only the historical
  // one-word encoding when the printed rules use the single subtype Time Lord
  // and contain no independent Lord reference.
  MTG.normalizeOracleTimeLordEntry = entry => {
    const text = entry.raw?.oracle || '';
    if (!/\bTime Lord\b/.test(text) || /\bLord\b/.test(text.replace(/\bTime Lord\b/g, ''))) return entry;
    const normalize = node => Array.isArray(node) ? node.map(normalize) : node && typeof node === 'object' ?
      Object.fromEntries(Object.entries(node).map(([key, value]) => [key,
        (key === 'subtype' || key === 'notSubtype') && value === 'Lord' ? 'Time Lord' : normalize(value)])) : node;
    return { ...entry, implementation: normalize(entry.implementation) };
  };

  async function encodeCipherV13(ctx){
    if(ctx.so?.isCopy||ctx.src.isCopySpell||ctx.src.zone!=='stack')return;
    const from=ctx.g.creatures(ctx.you),versions=new Map(from.map(card=>[card,card.zoneVersion]));
    if(!from.length)return;
    const answer=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',player:ctx.you,from,min:0,max:1,
      prompt:'You may encode this spell on a creature you control',aiHint:{kind:'recur'}});
    if(!Array.isArray(answer)||answer.length>1||answer.some(card=>!from.includes(card)))throw new Error('Invalid cipher selection');
    const host=answer[0];
    if(!host||host.zone!=='battlefield'||host.zoneVersion!==versions.get(host)||host.ctrl!==ctx.you||!host.is('Creature'))return;
    await ctx.g.move(ctx.src,'exile');
    if(ctx.src.zone==='exile'&&host.zone==='battlefield'&&host.zoneVersion===versions.get(host)){
      ctx.src.meta.oracleCipherV13={hostIid:host.iid,hostVersion:host.zoneVersion,encodedVersion:ctx.src.zoneVersion,timestamp:ctx.g.nextOracleTimestamp()};
      ctx.g.recalc();
    }
  }
  // Primitive links are saved with the exiled card. Resolve every link against
  // the receiving game, so AI clones never retain a live-game object closure.
  MTG.recalculateOracleCipherV13=(game,bf,inAbilityLayer)=>{
    for(const player of game.players)for(const encoded of player.exile){
      const link=encoded.meta?.oracleCipherV13;
      if(!link||encoded.zoneVersion!==link.encodedVersion)continue;
      const host=bf.find(card=>card.iid===link.hostIid&&card.zoneVersion===link.hostVersion);
      if(!host)continue;
      const iid=encoded.iid,version=encoded.zoneVersion;
      const current=g=>{const card=g.byIid(iid);return card?.zone==='exile'&&card.zoneVersion===version?card:null;};
      const trigger={on:'damageToPlayer',opt:true,desc:'Cipher — '+encoded.name,
        filter:(g,self,data)=>data.src===self&&data.combat&&data.player instanceof MTG.Player&&!!current(g),
        run:async next=>{
          const card=current(next.g);if(!card)return;
          const copy=new MTG.CardInst(card.def,next.you);copy.isCopySpell=true;copy.zone='exile';next.you.exile.push(copy);
          try{await MTG.OracleV8PlayPermissions.castOne(next,[copy],{free:true},{});}
          finally{if(copy.zone==='exile'){const index=next.you.exile.indexOf(copy);if(index!==-1)next.you.exile.splice(index,1);copy.zone='ceased';}}
        }};
      inAbilityLayer(link.timestamp,()=>host.cur.extraTriggers.push(trigger));
    }
  };

  function compileOracleScript(batch, entry) {
    entry = MTG.normalizeOracleTimeLordEntry(entry);
    // A frozen trigger can omit its group while retaining the printed
    // action limit. Recover it only when both associations are unambiguous.
    const optionalTurnLimits = (entry.implementation || []).filter(operation =>
      operation.kind === 'generic-trigger' && operation.optional && operation.onceEachTurn);
    const printedActionLimits = (entry.raw?.oracle || '').split('\n').filter(line => /Do this only once each turn\./.test(line));
    if (optionalTurnLimits.length === 1 && !optionalTurnLimits[0].onceGroup && printedActionLimits.length === 1) entry = {
      ...entry, implementation: entry.implementation.map(operation => operation === optionalTurnLimits[0]
        ? {...operation, onceGroup: printedActionLimits[0]} : operation),
    };
    // The frozen Hellhole Rats manifest encoded "that card's mana value" as
    // the ETB event card's stat. Bind the discarded card explicitly without
    // changing the original event capture or the pinned manifest bytes.
    if (entry.oracleId === '7491e0bf-8335-44e4-8e05-b9a737a0f2e7') entry = {
      ...entry, implementation: (entry.implementation || []).map(operation => {
        const [discard, damage] = operation.effects || [];
        if (operation.kind !== 'generic-trigger' || operation.event !== 'etb' || operation.effects?.length !== 2 ||
            discard.action !== 'discard' || discard.n !== 1 || damage.action !== 'damage' ||
            damage.n?.kind !== 'event-card-stat' || damage.n.stat !== 'mv') return operation;
        return {...operation, effects: [
          {...discard, captureDiscardedManaValue: true},
          {...damage, n: {kind: 'discarded-card-mv'}},
        ]};
      }),
    };
    const staged=v20.compileStagedV20?.(batch,entry,part=>compileOracleScript(batch,part));
    if(staged)return staged;
    const faces=entry.implementation?.find(operation=>operation.kind==='double-faced-v8');
    if(faces)return MTG.OracleV8Faces.compile(entry,faces,faceEntry=>compileOracleScript(batch,faceEntry));
    const levels=entry.implementation?.find(operation=>operation.kind==='mechanic-level-up-v8');
    if(levels)return MTG.OracleV8Levels.compile(entry,levels,bandEntry=>compileOracleScript(batch,bandEntry));
    const implementedKeywords = (entry.implementedKeywords || []).slice();
    const script = {
      oracleBatch: batch.id,
      oracleId: entry.oracleId,
      oracleImplemented: true,
      semanticClass: entry.semanticClass,
      implementedKeywords,
      // Oracle rows may combine a simple keyword with an explicitly compiled
      // operation on the same line (for example, "Flying, protection from
      // artifacts"). The generic raw-text loader intentionally accepts only
      // all-keyword lines, so carry the compiler-certified keyword set into
      // the runtime script instead of silently dropping the valid prefix.
      kws: implementedKeywords.filter(keyword => !String(keyword).toLowerCase().startsWith('ward ')),
      oracleContracts: (entry.oracleContracts || []).slice(),
      oracleImplementation: (entry.implementation || []).map(operation => Object.assign({}, operation)),
    };
    const mana = [];
    const triggers = [];
    const statics = [];
    const abilities = [];
    const spellFragments = [];
    let spellV4Fragment = null;
    const attachmentGrants = [];
    const extensionHelpers={...v20.helpers,batch,mana,triggers,statics,abilities,spellFragments,attachmentGrants};
    const declaredAttachmentGrants = (entry.implementation || [])
      .filter(operation => operation.kind === 'attachment-grant');
    for (const operation of (entry.implementation || []).flatMap(operation=>operation.kind==='casting-cost-modifiers-v8'?operation.modifiers:[operation])) {
      if(v20.handlers.some(handler=>handler.compile?.(operation,script,entry,extensionHelpers)===true))continue;
      if(operation.kind==='mechanic-cipher-v13'){script.oracleCipherV13=true;continue;}
      if(operation.kind==='characteristic-color-v14'){
        if(JSON.stringify(operation.colors)!=='["W","U","B","R","G"]')throw new Error('Unsupported characteristic color definition');
        script.colorsOverride=operation.colors.slice();continue;
      }
      if(operation.kind==='mechanic-splice-v11'){
        if(!['Arcane','instant or sorcery'].includes(operation.onto)||! /^(?:\{(?:[0-9]+|[WUBRGC])\})+$/.test(operation.cost))throw new Error('Invalid splice descriptor');
        script.oracleSpliceV11={onto:operation.onto,cost:operation.cost};continue;
      }
      if(operation.kind==='mana-bonus-v10'){if(!operation.filter||![!!operation.same,!!operation.any,!!operation.fixed].filter(Boolean).length)throw new Error('Invalid additional mana instruction');script.c1719LandMana={...(operation.same?{same:true}:operation.any?{any:operation.any}:{fixed:operation.fixed}),attached:operation.attached,allV10:operation.all,filterV10:(game,card,source,player)=>genericTargetSpec(operation.filter,[],0).filter(game,card,player,source)};continue;}
      if(operation.kind==='damage-prevention-rule-v10'){script.damageCantBePrevented=(game,self,data)=>(!operation.self||data.src===self)&&(!operation.combat||data.combat)&&(!operation.yourCreatures||data.src?.is?.('Creature')&&data.src.ctrl===self.ctrl);continue;}
      if(operation.kind==='mechanic-bargain-v10'){script.oracleBargainV10=true;continue;}
      if(operation.kind==='mechanic-prototype-v10'){if(!/^(?:\{(?:\d+|[WUBRGC])\})+$/.test(operation.cost)||![operation.power,operation.toughness].every(value=>/^\d+$/.test(value)))throw new Error('Invalid prototype characteristics');script.oraclePrototypeV10={cost:operation.cost,power:operation.power,toughness:operation.toughness};continue;}
      if(operation.kind==='characteristic-subtypes-v10'){script.subtypes=[...new Set([...(entry.raw.subtypes||[]),...operation.types])];continue;}
      if(operation.kind==='mechanic-champion-v9'){
        const filters=operation.filters;
        triggers.push({on:'etb',desc:'Champion',filter:(g,s,d)=>d.card===s,run:async ctx=>{
          const pool=ctx.g.bf().filter(card=>card!==ctx.src&&card.ctrl===ctx.you&&filters.some(filter=>genericTargetSpec(filter).filter(ctx.g,card,ctx.you,ctx.src)));
          const answer=await ctx.you.controller.decide(ctx.g,{type:'chooseCards',from:pool,min:0,max:1,prompt:'Champion another permanent or sacrifice this creature',aiHint:{kind:'champion-v9',source:ctx.src}});
          const card=Array.isArray(answer)?answer[0]:null;
          if(!pool.includes(card)){if(ctx.src.zone==='battlefield'&&ctx.src.zoneVersion===ctx.sourceZoneVersion)await ctx.g.sacrifice(ctx.you,ctx.src);return;}
          await ctx.g.move(card,'exile');
          if(card.zone==='exile'&&!card.isToken)(ctx.sourceMeta.oracleChampionV9||=[]).push({card,version:card.zoneVersion});
          if(card.zone==='exile')await ctx.g.emit('championedV44',{card:ctx.src,player:ctx.you,championed:card,sourceZoneVersionV44:ctx.sourceZoneVersion});
        }});
        triggers.push({on:'lto',desc:'Return the championed card',filter:(g,s,d)=>d.card===s,run:async ctx=>{
          await ctx.g.withBattlefieldEntryBatch(async()=>{for(const row of ctx.sourceMeta.oracleChampionV9||[])if(row.card.zone==='exile'&&row.card.zoneVersion===row.version)await ctx.g.move(row.card,'battlefield',{ctrl:row.card.owner});});
        }});continue;
      }
      if(operation.kind==='damage-prevention-prohibition-v9'){
        if(operation.contract!=='damage-prevention-prohibition-v9')throw new Error('Invalid damage prevention prohibition');
        script.damageCantBePrevented=true;continue;
      }
      if(operation.kind==='life-gain-prohibition-v9'){
        if(operation.contract!=='life-gain-prohibition-v9'||!['all','opponents'].includes(operation.who))throw new Error('Invalid life gain prohibition');
        script.noLifegain=operation.who==='all'?'all':'opps';continue;
      }
      if(operation.kind==='day-night-v9'){
        if(operation.contract!=='day-night-v9'||!['daybound','nightbound'].includes(operation.face))throw new Error('Invalid day/night descriptor');
        script[operation.face==='daybound'?'bomDaybound':'bomNightbound']=true;continue;
      }
      if(MTG.OracleV8Ripple?.apply(script,operation))continue;
      if(MTG.OracleV8Exert?.apply(script,operation,{trigger:compileGenericTrigger,score:genericAbilityAiScore}))continue;
      MTG.OracleV8Exploit?.apply(script,operation,{score:genericAbilityAiScore,target:genericTargetSpec});
      if(MTG.OracleV8HandSize?.apply(script,operation))continue;
      if(MTG.OracleV8CastingLimits?.apply(script,operation))continue;
      if(MTG.StateTriggers?.apply(script,operation,{trigger:compileGenericTrigger,condition:genericCondition}))continue;
      if(operation.kind==='zone-replacement-v8'){(script.oracleZoneReplacements||=[]).push(MTG.OracleV8ZoneReplacements.compile(operation));continue;}
      if(['soulbond-v8','soulbond-grant-v8'].includes(operation.kind)){const compiled=MTG.OracleV8Soulbond.compile(operation,{static:compileGenericStatic});if(compiled.triggers)triggers.push(...compiled.triggers);if(compiled.static)statics.push(compiled.static);continue;}
      if(operation.kind==='creature-upgrade-entry-v8'){script.oracleCreatureEntryUpgrade=MTG.OracleV8CreatureUpgrades.compile(operation);continue;}
      if(operation.kind==='draw-replacement-v8'){(script.oracleDrawReplacements||=[]).push(MTG.OracleV8DrawReplacements.compile(operation));continue;}
      if(operation.kind==='entry-counters-v8'){(script.oracleEntryCounters||=[]).push(MTG.OracleV8EntryCounters.compile(operation));continue;}
      if(operation.kind==='entry-counter-bonus-v8'){(script.oracleEntryBonuses||=[]).push(MTG.OracleV8EntryCounters.compile(operation));continue;}
      if(operation.kind==='casting-restriction-v8') {
        const previous=script.oracleCastRestriction;
        script.oracleCastRestriction=(game,card,player)=>(!previous||previous(game,card,player))&&genericCondition(game,card,operation.condition,player);
        continue;
      }
      if(operation.kind==='mechanic-alternative-costs-v8'){
        const compiled=MTG.compileOracleAdditionalCosts(operation.costs),alternatives=script.altCosts||(script.altCosts=[]);
        alternatives.push({oracleAlternativeId:'oracle-alt-'+alternatives.length,oracleAlternativeCost:true,
          ...(operation.evoke===true?{evoke:true}:{}),
          ...(operation.emerge===true?{oracleEmergeCost:true}:{}),
          ...(operation.sneak===true?{oracleSneakCost:true,speed:'instant'}:{}),
          ...(operation.webSlinging===true?{oracleWebSlingingCost:true}:{}),
          altCostStr:operation.mana,oracleAdditionalCosts:operation.costs,label:operation.label,
          cond:(game,player,card)=>(!operation.condition||genericCondition(game,card,operation.condition,player))&&compiled.castCond(game,player,card),
          oraclePrepareCosts:compiled.prepareTargets});
        continue;
      }
      if(operation.kind==='cast-self-exile-v17'){script.oracleCastSelfExileV17=true;continue;}
      if(operation.kind==='ability-cost-v18'){
        const prior=script.oracleAbilityCostV18;
        script.oracleAbilityCostV18=(game,self,ctx)=>(prior?.(game,self,ctx)||0)+(!self.cur?.abilitiesDisabled&&ctx.source&&
          (!operation.ability||operation.ability==='nonmana'&&!ctx.isMana||operation.ability==='powerUp'&&ctx.ability?.powerUp||operation.ability==='loyalty'&&ctx.ability?.loyalty!==undefined||operation.ability==='exhaustV18'&&ctx.ability?.exhaustV18||operation.ability==='ninjutsuV19'&&ctx.ability?.ninjutsu)&&(!operation.controllerOnlyV19||ctx.player===self.ctrl)&&
          (!operation.filter||ctx.source.zone===operation.filter.zone&&genericTargetSpec(operation.filter,[],0).filter(game,ctx.source,self.ctrl,self))?operation.amount:0);continue;
      }
      if(operation.kind==='keyword-cost-v19'){
        if(operation.keyword!=='buyback'||operation.amount!==2)throw Error('Unsupported keyword cost');
        script.oracleBuybackReductionV19=(script.oracleBuybackReductionV19||0)+operation.amount;continue;
      }
      if(operation.kind==='entry-prohibition-v19'){
        if(!['creature','permanent','nonland permanent'].includes(operation.quality)||!Array.isArray(operation.zones)||!operation.zones.length||operation.zones.some(zone=>!['graveyard','library'].includes(zone)))throw Error('Invalid entry prohibition');
        (script.oracleEntryProhibitionsV19||=[]).push(operation);continue;
      }
      if(operation.kind==='damage-redirection-v19'){
        if(!(operation.from==='controller'&&['self','host'].includes(operation.to)||operation.from==='host'&&operation.to==='host-controller'))throw Error('Invalid damage redirection');
        (script.oracleDamageRedirectionsV19||=[]).push(operation);continue;
      }
      if(operation.kind==='entry-trigger-suppression-v19'){
        if(!operation.types?.length||operation.types.some(type=>!['Creature','Artifact'].includes(type)))throw Error('Invalid entry trigger suppression');
        script.oracleEntryTriggerSuppressionV19=operation.types;continue;
      }
      if(operation.kind==='filtered-lure-v19'){
        const filter=genericTargetSpec(operation.filter,[],0).filter;
        statics.push({apply:(g,self,bf)=>{for(const card of bf)if(filter(g,card,self.ctrl,self))(card.cur.requiredBlockSources||=[]).push({iid:self.iid,version:self.zoneVersion});}});continue;
      }
      if(operation.kind==='blocking-permission-v19'){
        if(!['dragon-reach','shadow'].includes(operation.mode))throw Error('Invalid blocking permission');
        statics.push({apply:(g,self)=>{self.cur.oracleBlockingPermissionV19=operation.mode;}});continue;
      }
      if(operation.kind==='spell-keyword-grant-v19'){
        const spec=genericTargetSpec(operation.filter,[],0),matches=(g,self,card,opts)=>!self.cur?.abilitiesDisabled&&spec.filter(g,{kind:'spell',card,ctrl:self.ctrl,castOpts:opts||{},x:opts?.x||0},self.ctrl,self);
        if(operation.keyword==='cascade')script.grantsCascade=(g,self,card,data,so)=>!self.cur?.abilitiesDisabled&&spec.filter(g,so,self.ctrl,self);
        else if(operation.keyword==='improvise')script.oracleGrantsImproviseV19=matches;
        else throw Error('Unsupported spell keyword grant');continue;
      }
      if(operation.kind==='rule-static-v18'){
        if(!['legend','loyalty','draw-limit','mana-all','mana-colorless'].includes(operation.rule))throw Error('Unsupported v18 battlefield rule');
        (script.oracleRulesV18||=[]).push(operation.rule);continue;
      }
      if(operation.kind==='hand-visibility-v17'){script.oracleHandVisibilityV17=operation.players;continue;}
      if(operation.kind==='library-visibility-v17'){
        if(operation.scope==='private')script.revealOwnTop=true;
        else if(operation.scope==='public')script.revealAllTop=true;
        else if(operation.scope==='all')script.oracleRevealAllLibrariesV17=true;
        else throw new Error('Invalid library visibility');
        continue;
      }
      if(operation.kind==='mechanic-equip-reduction-v8'){
        if(!Number.isSafeInteger(operation.n)||operation.n<1||!['target-self','all','other-equipment'].includes(operation.scope))throw new Error('Invalid Equip reduction');
        const previous=script.abilityCostReduction;
        script.abilityCostReduction=(game,self,ctx)=>(previous?.(game,self,ctx)||0)+(
          !self.cur?.abilitiesDisabled&&ctx.kind==='equip'&&ctx.player===self.ctrl&&
          (operation.scope!=='target-self'||ctx.targets.flat(Infinity).includes(self))&&
          (operation.scope!=='other-equipment'||ctx.source!==self)?operation.n:0);
        continue;
      }
      if(operation.kind==='mechanic-encore-v8'){MTG.OracleV8Encore.install(script,operation);continue;}
      if(operation.kind==='mechanic-miracle-v8'){MTG.OracleV8Miracle.install(script,operation);continue;}
      if(['mechanic-zone-keyword-cost-v8','mechanic-cycling-rule-v8'].includes(operation.kind)){MTG.OracleV8ZoneKeywordCosts.install(script,operation);continue;}
      if(operation.kind==='mechanic-keyword-payment-v8'){MTG.OracleV8KeywordPayments.install(script,operation);continue;}
      if(operation.kind==='mechanic-upkeep-cost-v8'){MTG.OracleV8UpkeepCosts.install(script,operation);continue;}
      if(operation.kind==='mechanic-morph-cost-v8'){MTG.OracleV8MorphCosts.install(script,operation);continue;}
      if(operation.kind==='mechanic-awaken-v8'){MTG.OracleV8Awaken.install(script,operation);continue;}
      if(operation.kind==='mechanic-casting-choice-v8'){
        if(script.oracleCastingChoice)throw new Error('Duplicate mandatory casting choice');
        script.oracleCastingChoice=MTG.OracleV8CastingChoices.compile(operation);
        continue;
      }
      if(operation.kind==='mechanic-optional-cost-v14'){
        if(script.oracleOptionalCostV14)throw Error('Duplicate optional casting cost');
        script.oracleOptionalCostV14=MTG.OracleV14CastingCosts.compile(operation);continue;
      }
      if(operation.kind==='optional-cost-flash-v14'){script.oracleOptionalFlashV14=true;continue;}
      if(operation.kind==='flash-permission-v8'){
        (script.oracleFlashPermissions||(script.oracleFlashPermissions=[])).push({scope:operation.scope,filter:operation.filter});
        continue;
      }
      if(operation.kind==='mechanic-ward-v8'&&operation.payment?.kind==='resolution-v16'){
        if(script.ward)throw new Error('Conflicting ward costs');
        script.ward={oraclePaymentV16:operation.payment.cost,labelV16:operation.payment.label};continue;
      }
      if(operation.kind==='mechanic-ward-v8'){
        const payment=operation.payment||{},validLife=payment.kind==='life'&&Number.isInteger(payment.n)&&payment.n>0,
          validDiscard=payment.kind==='discard'&&payment.n===1;
        if(script.ward||operation.contract!=='mechanic-ward-v8'||Object.keys(operation).some(key=>!['kind','payment','contract'].includes(key))||
          Object.keys(payment).some(key=>!['kind','n'].includes(key))||!(validLife||validDiscard)||
          (entry.raw.types||[]).some(type=>type==='Instant'||type==='Sorcery'))throw new Error(batch.id+'/'+entry.raw.name+': invalid Ward descriptor');
        script.ward=validLife?{life:payment.n}:{discard:1};
        continue;
      }
      if(operation.kind==='mechanic-mayhem-v8'||operation.kind==='mechanic-mayhem-v9'){
        MTG.OracleV8Mayhem.compile(script,operation,entry);
        continue;
      }
      if(operation.kind==='mechanic-entwine'){
        const cost=operation.cost||{},validMana=cost.kind==='mana'&&typeof cost.mana==='string'&&
          /^(?:\{(?:\d+|X|[WUBRGC]|[WUBRG]\/[WUBRG]|[WUBRG]\/P|2\/[WUBRG])\})+$/.test(cost.mana);
        const validSacrifice=cost.kind==='sacrifice'&&cost.type==='Land'&&Number.isInteger(cost.n)&&cost.n>=1&&cost.n<=4;
        if(script.entwine || operation.contract!=='mechanic-entwine' || !(validMana||validSacrifice) ||
          !Number.isInteger(operation.modeCount)||operation.modeCount<2 ||
          !Number.isInteger(operation.printedChoice?.min)||!Number.isInteger(operation.printedChoice?.max)||
          operation.printedChoice.min<1||operation.printedChoice.max>=operation.modeCount||
          !(entry.raw.types||[]).some(type=>type==='Instant'||type==='Sorcery'))
          throw new Error(batch.id+'/'+entry.raw.name+': invalid entwine descriptor');
        script.entwine={cost:validMana?{kind:'mana',mana:cost.mana}:{kind:'sacrifice',type:'Land',n:cost.n},
          modeCount:operation.modeCount,printedChoice:{min:operation.printedChoice.min,max:operation.printedChoice.max}};
        continue;
      }
      if(operation.kind==='mechanic-bestow'){
        if(script.bestowCost || operation.contract!=='mechanic-bestow' ||
          !/^(?:\{(?:\d+|X|[WUBRGC]|[WUBRG]\/[WUBRG]|[WUBRG]\/P|2\/[WUBRG])\})+$/.test(operation.cost)||
          !(entry.raw.types||[]).includes('Enchantment')||!(entry.raw.types||[]).includes('Creature'))
          throw new Error(batch.id+'/'+entry.raw.name+': invalid bestow descriptor');
        const restrictsHost=declaredAttachmentGrants.some(grant=>grant.skipUntap||grant.cantAttack||grant.cantBlock);
        const negativeStats=declaredAttachmentGrants.some(grant=>Number(grant.power||0)<0||Number(grant.toughness||0)<0);
        const positiveStats=declaredAttachmentGrants.some(grant=>Number(grant.power||0)>0||Number(grant.toughness||0)>0||(grant.keywords||[]).length);
        const goal=!restrictsHost&&!negativeStats?'buff':!restrictsHost&&negativeStats&&positiveStats?'mixedPump':'removal';
        const spec=permanentSpec('creature','Choose a creature for '+entry.raw.name+' bestowed',goal,{controller:'any'});
        spec.oracleBestow=true;Object.assign(spec.aiHint,{bestow:true});
        script.bestowCost=operation.cost;script.bestowTarget=[spec];
        (script.altCosts||(script.altCosts=[])).push({bestow:true,altCostStr:operation.cost,label:'Bestow '+operation.cost});
        continue;
      }
      if(operation.kind==='commander-pairing'){
        const variants=new Set(['partner','named','with','background','doctorsCompanion']);
        if(!variants.has(operation.variant) || operation.variant==='named'&&!operation.label || operation.variant==='with'&&(!operation.partnerName||!operation.search))
          throw new Error(batch.id+'/'+entry.raw.name+': invalid commander pairing descriptor');
        script.oracleCommanderPairing={variant:operation.variant,...(operation.label?{label:operation.label}:{}),...(operation.partnerName?{partnerName:operation.partnerName}:{})};
        if(operation.variant==='with')triggers.push({
          on:'etb',desc:'Partner with '+operation.partnerName,
          filter:(game,self,data)=>data.card===self,
          targets:[MTG.T.player({prompt:'Who may find '+operation.partnerName+'?',aiHint:{goal:'gift'}})],
          run:async ctx=>{
            const player=ctx.targets[0];if(!player)return;
            const card=player.library.find(candidate=>candidate.name===operation.partnerName);
            let use='no';
            if(card)use=await player.controller.decide(ctx.g,{type:'chooseOption',prompt:'Put '+operation.partnerName+' into your hand?',options:[{key:'yes',label:'Yes'},{key:'no',label:'No'}],aiHint:{kind:'partnerSearch',card}});
            if(card&&use==='yes')await ctx.g.move(card,'hand');
            MTG.shuffle(player.library,ctx.g.rnd);
          },
        });
        continue;
      }
      if(operation.kind==='aura-control-v8'){
        script.oracleAuraControl=true;const priorAttach=script.onAttach;
        script.onAttach=async(game,source,host)=>{await priorAttach?.(game,source,host);MTG.OracleV8Control.attached(game,source,host);};continue;
      }
      if(operation.kind==='v8-replacement'){
        const compiled=MTG.oracleV8CompileReplacement(operation,{target:genericTargetSpec,token:genericInlineToken,condition:genericCondition});
        (script.replace||(script.replace=[])).push(...compiled.replace);continue;
      }
      if(operation.kind==='copy-as-enters-v8'){
        script.asEnters=(game,card)=>MTG.OracleV8Copies.asEnters(game,card,operation,{target:genericTargetSpec,compile:operations=>compileOracleScript(batch,{raw:entry.raw,implementation:operations})});
        continue;
      }
      if(operation.kind==='protection-static'){
        statics.push({apply:(game,source,bf)=>{
          if(operation.condition&&!genericCondition(game,source,operation.condition))return;
          const cards=operation.own?[source]:operation.attached?bf.filter(card=>card.iid===source.attachedTo):bf.filter(card=>operation.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,card,source.ctrl,source)));
          for(const card of cards){card.cur.power+=operation.power;card.cur.toughness+=operation.toughness;for(const keyword of operation.keywords)card.cur.kw.add(keyword);for(const quality of operation.qualities){
            const chosen=quality.kind==='chosen-color-v10'?{kind:'color',value:source.meta.oracleChosenColor}:quality;
            const protection=(g,origin,bearer)=>protectionMatches(g,origin,bearer,chosen);
            if(operation.retainSourceAuraV9){protection.auraExceptionSourceV9=source;protection.auraExceptionVersionV9=source.zoneVersion;}
            card.cur.protectionFrom.push(protection);
          }}
        }});continue;
      }
      if(operation.kind==='v8-ability-loss-static'){
        statics.push(...MTG.OracleV8AbilityLoss.compile(operation,{target:filter=>genericTargetSpec(filter,[],0),condition:genericCondition}));continue;
      }
      if(operation.kind==='v8-layered-static'){
        const starts=new WeakMap(),child=operation.operation;
        const ongoing=source=>{const start=starts.get(source);return start?.cur===source.cur?start.chosen:[];};
        statics.push({phase:1,oracleOperation:operation,apply:(game,source,bf)=>{
          const enabled=!operation.condition||operation.conditionSubject==='affected'||genericCondition(game,source,operation.condition);
          const affected=!enabled?[]:operation.own?[source]:operation.attached?bf.filter(card=>card.iid===source.attachedTo):bf.filter(card=>operation.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,card,source.ctrl,source)));
          const chosen=affected.filter(card=>!operation.condition||operation.conditionSubject!=='affected'||genericCondition(game,card,operation.condition,source.ctrl));
          starts.set(source,{cur:source.cur,chosen});
          for(const card of chosen)MTG.oracleV8ApplyStaticCharacteristics(card,operation.change);
        }});
        // Once a single continuous effect starts in layer 4/5, removing its
        // source ability in layer 6 does not discard its remaining parts.
        if(child.kind==='generic-static'||child.kind==='attachment-grant'){
          const normalized={...child,kind:'generic-static',scope:'filtered-permanents',filters:[{what:'permanent',zone:'battlefield',controller:'any',min:1}],excludeSelf:false,condition:undefined};
          const stats=compileGenericStatic({...normalized,keywords:[],grantedOperation:undefined});
          const grant=compileGenericStatic({...normalized,power:0,toughness:0,multiplier:undefined});
          statics.push({...stats,continuesAfterType:true,apply:(game,source)=>{
            stats.apply(game,source,ongoing(source));
            grant.apply(game,source,ongoing(source).filter(card=>!(card.cur.oracleAbilityLossTimestamp>source.timestamp)));
          }});
        }else if(child.kind==='base-pt-static'){
          statics.push({phase:2,continuesAfterType:true,apply:(game,source)=>{for(const card of ongoing(source))if(!(card.cur.oracleAbilityLossTimestamp>source.timestamp))for(const keyword of child.keywords||[])card.cur.kw.add(keyword);}});
          statics.push({phase:7,continuesAfterType:true,apply:(game,source)=>{for(const card of ongoing(source)){if(child.power!==undefined)card.cur.basePower=genericAmount(child.power,{g:game,src:source,you:source.ctrl});if(child.toughness!==undefined)card.cur.baseToughness=genericAmount(child.toughness,{g:game,src:source,you:source.ctrl});}}});
        }else throw new Error('Unsupported layered static child');
        continue;
      }
      if(operation.kind==='landwalk-override-v15'){
        statics.push({oracleOperation:operation,apply:(game,source,bf)=>{
          for(const card of operation.attached?bf.filter(card=>card.iid===source.attachedTo):bf){
            const key=operation.attached?'oracleBlockLandwalkV15':'oracleIgnoredLandwalkV15';
            card.cur[key]=[...new Set([...(card.cur[key]||[]),...operation.keywords])];
            card.cur.power+=operation.power||0;card.cur.toughness+=operation.toughness||0;
          }
        }});continue;
      }
      if(operation.kind==='v8-land-types'){statics.push(MTG.OracleV8LandTypes.compile(operation,{target:genericTargetSpec}));continue;}
      if(operation.kind==='v8-type-static'){
        statics.push({phase:1,oracleOperation:operation,apply:(game,source,bf)=>{
          if(JSON.stringify(operation.change).includes('"kind":"chosen-subtype-v16"')&&!MTG.CREATURE_SUBTYPES.has(chosenSubtypeV16(source)))return;
          if(operation.condition&&operation.conditionSubject!=='affected'&&!genericCondition(game,source,operation.condition))return;
          const affected=operation.own?[source]:operation.attached?bf.filter(card=>card.iid===source.attachedTo):bf.filter(card=>operation.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,card,source.ctrl,source)));
          const change=operation.change.chosenColorV10?{colors:COLORS.includes(source.meta.oracleChosenColor)?[source.meta.oracleChosenColor]:[]}:bindChosenSubtypeV16(operation.change,chosenSubtypeV16(source));
          for(const card of affected)if(!operation.condition||operation.conditionSubject!=='affected'||genericCondition(game,card,operation.condition,source.ctrl))MTG.oracleV8ApplyStaticCharacteristics(card,change);
        }});continue;
      }
      if(operation.kind==='v8-graveyard-static'){
        const child=compileGenericStatic(operation.operation);
        (script.graveyardStatics||(script.graveyardStatics=[])).push({oracleOperation:operation,apply:(game,source,bf,owner)=>{
          if(operation.condition&&!genericCondition(game,source,operation.condition,owner))return;
          child.apply(game,source,bf);
        }});continue;
      }
      if(operation.kind==='base-pt-static'){
        const affected=(game,source,bf)=>operation.condition&&!genericCondition(game,source,operation.condition)?[]:operation.own?[source]:operation.attached?bf.filter(card=>card.iid===source.attachedTo):bf.filter(card=>operation.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,card,source.ctrl,source)));
        if(operation.subtypes.length)statics.push({phase:1,apply:(game,source,bf)=>{for(const card of affected(game,source,bf))card.cur.subtypes=[...new Set([...card.cur.subtypes,...operation.subtypes])];}});
        if(operation.keywords.length)statics.push({phase:2,apply:(game,source,bf)=>{for(const card of affected(game,source,bf))for(const keyword of operation.keywords)card.cur.kw.add(keyword);}});
        statics.push({phase:7,apply:(game,source,bf)=>{for(const card of affected(game,source,bf)){if(operation.power!==undefined)card.cur.basePower=genericAmount(operation.power,{g:game,src:source,you:source.ctrl});if(operation.toughness!==undefined)card.cur.baseToughness=genericAmount(operation.toughness,{g:game,src:source,you:source.ctrl});}}});
        continue;
      }
      if(operation.kind==='copy-as-enters'){
        const extra=operation.modifications.operation?compileOracleScript(batch,{raw:entry.raw,implementation:[operation.modifications.operation]}):{};
        script.asEnters=async(game,card)=>{
          if(operation.condition&&!genericCondition(game,card,operation.condition))return;
          const pool=operation.filter.zone==='graveyard'?game.players.flatMap(player=>player.graveyard):game.bf();
          const filter=genericTargetSpec(operation.filter,[],0).filter;
          const from=pool.filter(candidate=>candidate!==card&&filter(game,candidate,card.ctrl,card));
          if(!from.length)return;
          const selected=await card.ctrl.controller.decide(game,{type:'chooseCards',from,min:0,max:1,source:card,player:card.ctrl,aiHint:{kind:'bestCard'},prompt:'Choose a permanent or card to copy as this enters.'});
          const chosen=selected?.[0];if(!from.includes(chosen))return;
          const def={...(chosen.isCopyOf||chosen.def)},mod=operation.modifications;
          delete def.oracleFaces;delete def.oracleFace;delete def.oracleCanonicalName;
          if(mod.power!==undefined){def.power=String(mod.power);delete def.cdaPower;}
          if(mod.toughness!==undefined){def.toughness=String(mod.toughness);delete def.cdaToughness;}
          def.types=[...new Set([...(def.types||[]),...(mod.types||[])])];
          def.subtypes=[...new Set([...(def.subtypes||[]),...(mod.subtypes||[])])];
          def.kws=[...new Set([...(def.kws||[]),...(mod.keywords||[])])];
          for(const field of ['abilities','triggers'])if(extra[field]?.length)def[field]=[...(def[field]||[]),...extra[field]];
          if(extra.mana)def.mana=[...[].concat(def.mana||[]),...[].concat(extra.mana)];
          card.meta.characteristicOriginalDef ||= card.def;
          MTG.OracleV8Copies.applyCopy(game,card,def);game.recalc();
        };
        continue;
      }
      if(operation.kind==='damage-prevention'){
        (script.replace||(script.replace=[])).push({event:'damage',prevent:true,oraclePrevention:true,applies:(game,data,source)=>data.n>0&&genericPreventionMatches(game,source,source.ctrl,operation,data),run:(game,data,source)=>genericPreventionMatches(game,source,source.ctrl,operation,data)?0:data.n});
        continue;
      }
      if(operation.kind==='saga-chapters'){
        script.saga=operation.chapters.map(chapter=>compileGenericTrigger({kind:'generic-trigger',event:'saga-chapter',eventFilter:'self',...chapter}));
        continue;
      }
      if(operation.kind==='split-faces'){
        script.oracleSplit={faces:operation.faces.map(({key,name,cost,types,aftermath})=>({key,name,cost,types,aftermath})),fuse:operation.fuse};
        script.splitHalves=Object.fromEntries(operation.faces.map(face=>[face.key,{targets:genericTargetSpecs(face.targets,face.effects),resolve:async ctx=>runGenericEffects(ctx,face.effects)}]));
        script.targets=script.splitHalves.left.targets;script.resolve=script.splitHalves.left.resolve;
        if (operation.faces.some(face => hasGenericDivision(face.effects))) {
          const previousPrepare = script.prepareTargets;
          script.prepareTargets = async ctx => {
            if (previousPrepare && await previousPrepare(ctx) === false) return false;
            const choices = ctx.so?.castOpts || {}, selected = operation.faces.filter(face =>
              choices.splitFuse || face.key === (choices.splitHalf || 'left'));
            let offset = 0;
            for (const face of selected) {
              const targets = ctx.targets.slice(offset, offset + face.targets.length);
              if (await prepareGenericDivisions({...ctx,targets}, face.effects, offset) === false) return false;
              offset += face.targets.length;
            }
            return true;
          };
        }
        continue;
      }
      if(operation.kind==='attachment-operation'){
        const child=operation.operation.kind==='mana-source'&&manaUsesStack(operation.operation)?stackManaOperation(operation.operation):operation.operation;
        const condition=operation.condition?{condition:operation.condition,...(operation.conditionSubject?{conditionSubject:operation.conditionSubject}:{})}:{};
        if(operation.grant)attachmentGrants.push({...operation.grant,...condition});
        if(child.kind==='generic-trigger')for(const event of [].concat(child.event))attachmentGrants.push({...condition,grantedOperation:{kind:'trigger',value:compileGenericTrigger({...child,event})}});
        else attachmentGrants.push({...condition,grantedOperation:{kind:child.kind==='mana-source'?'mana':'ability',value:child.kind==='mana-source'?compileGenericMana(child):compileGenericAbility(child)}});
        continue;
      }
      if(operation.kind==='prepare-face-v10'){
        const nested={...entry,raw:operation.raw,implementation:[{...operation,kind:'spell-generic'}],implementedKeywords:[]};
        script.oraclePrepareDefinitionV10={...operation.raw,...compileOracleScript(batch,nested)};
        (MTG.E.preparedSpellDefinitions||={})['oracle-v10:'+entry.oracleId]=script.oraclePrepareDefinitionV10;
        script.oraclePrepareDefinitionKeyV10='oracle-v10:'+entry.oracleId;continue;
      }
      if(operation.kind==='adventure-face'){
        const targets=genericTargetSpecs(operation.targets,operation.effects);
        const additional=operation.additionalCosts?MTG.compileOracleAdditionalCosts(operation.additionalCosts):null;
        // raw.oracle describes only the permanent. Keep the printed spell
        // from this same catalog record for target alerts and stack details.
        const label=operation.name+':';
        const prefixes=[label,(operation.omen?'Omen':'Adventure')+' — '+label];
        const lines=(entry.rulesCore||'').split('\n');
        const faceStart=lines.findIndex(line=>prefixes.some(prefix=>line.startsWith(prefix)));
        const displayOracle=faceStart<0?'':lines.slice(faceStart).join('\n')
          .slice(lines[faceStart].indexOf(label)+label.length).trim();
        script.adventure={name:operation.name,displayOracle,cost:operation.cost,altCostStr:operation.cost,types:operation.types.join(' '),speed:operation.types.includes('Instant')?'instant':'sorcery',xCost:operation.cost.includes('{X}'),targets,...(operation.omen?{omen:true}:{}),
          ...(additional?{castCond:additional.castCond}:{}),
          ...(additional||hasGenericDivision(operation.effects)?{prepareTargets:async ctx=>{if(hasGenericDivision(operation.effects)&&await prepareGenericDivisions(ctx,operation.effects)===false)return false;return additional?additional.prepareTargets({...ctx,strictCostChoices:true}):true;}}:{}),
          resolve:async ctx=>{await runGenericEffects(ctx,operation.effects);}};
        continue;
      }
      if(operation.kind==='uncounterable-spells-v9'){
        const filter=genericTargetSpec(operation.target,[],0).filter,previous=script.uncounterableSpells;
        script.uncounterableSpells=(g,c,so)=>!c.cur?.abilitiesDisabled&&((operation.controller==='any'||c.ctrl===so.ctrl)&&filter(g,so,c.ctrl,c)||typeof previous==='function'&&previous(g,c,so));continue;
      }
      if(operation.kind==='casting-prohibition-v9'){
        const rule={...operation};
        if(operation.filterV12){const filter=genericTargetSpec(operation.filterV12,[],0).filter;rule.matchesV12=(game,source,player,card,options)=>filter(game,{kind:'spell',card,ctrl:player,from:options?.from||card.zone,castOpts:options||{},x:options?.xVal||0},source.ctrl,source);}
        (script.oracleCastingProhibitionsV9||(script.oracleCastingProhibitionsV9=[])).push(rule);continue;
      }
      if(operation.kind==='spell-target-tax-v16'){
        const filter=operation.filter?genericTargetSpec(operation.filter,[],0).filter:null;
        script.oracleTargetTaxV16=(g,source,player,targets)=>source.ctrl!==player&&targets.some(target=>operation.own?target===source:filter(g,target,source.ctrl,source))?operation.n:0;
        continue;
      }
      if(operation.kind==='untap-limit-v17'){
        if(!['all','you','opponents'].includes(operation.players)||!Number.isSafeInteger(operation.n)||operation.n<1||operation.filter?.zone!=='battlefield'||typeof operation.untapped!=='boolean')throw new Error('Invalid untap limit');
        const filter=genericTargetSpec(operation.filter,[],0).filter;
        (script.oracleUntapLimitsV17||=[]).push({...operation,matches:(g,c,source)=>filter(g,c,source.ctrl,source)});continue;
      }
      if(operation.kind==='cost-modifier'){
        const units=(game,source,player,opts)=>operation.condition&&!genericCondition(game,source,operation.condition,player,opts?{castFlagsV10:opts}:undefined)?0:Math.max(0,operation.multiplier?genericCount(game,source,player,operation.multiplier):1);
        const adjustment=(game,source,player,opts)=>{
          const amount=operation.amount*units(game,source,player,opts);
          return operation.reductionCap!==undefined?Math.max(-operation.reductionCap,amount):amount;
        };
        if(operation.self&&operation.coloredReduction){
          const previous=script.selfColoredCostReduction;
          script.selfColoredCostReduction=(game,card,player)=>[...(previous?previous(game,card,player):[]),...Array.from({length:units(game,card,player)},()=>operation.coloredReduction).flat()];
        }
        if(operation.self&&operation.coloredIncrease){
          const previous=script.selfColoredCostIncrease;
          script.selfColoredCostIncrease=(game,card,player)=>[...(previous?previous(game,card,player):[]),...Array.from({length:units(game,card,player)},()=>operation.coloredIncrease).flat()];
        }
        if(operation.targetCondition){
          const filter=genericTargetSpec(operation.targetCondition,[],0).filter;
          if(!script.oracleTargetCostModifiers){script.oracleTargetCostModifiers=[];script.oracleTargetBaseCostAdjust=script.selfTargetCostAdjust;}
          script.oracleTargetCostModifiers.push({amount:operation.amount,filter});
          script.selfTargetCostAdjust=(game,card,player,opts={})=>{
            const total=targets=>(script.oracleTargetBaseCostAdjust?script.oracleTargetBaseCostAdjust(game,card,player,{...opts,targets}):0)+
              script.oracleTargetCostModifiers.reduce((sum,modifier)=>sum+(targets.some(target=>target&&modifier.filter(game,target,player,card))?modifier.amount:0),0);
            if(opts.targets!==undefined)return total(opts.targets.flat());
            const targets=(game.spellTargetSpecs(card,opts,player)||[]).filter(spec=>(spec.count??1)>0).flatMap(spec=>game.legalTargets(spec,card,player));
            // Availability uses a prospective legal target. Actual payment
            // below the target announcement rechecks the chosen objects.
            return targets.length?Math.min(...targets.map(target=>total([target]))):total([]);
          };
        }else if(operation.self){const previous=script.selfCostAdjust;script.selfCostAdjust=(game,card,player,opts={})=>(previous?previous(game,card,player,opts):0)+adjustment(game,card,player,opts);}
        else (script.costMods||(script.costMods=[])).push((game,source,info)=>{
          if(operation.controller==='you'&&source.ctrl!==info.player||operation.controller==='opponents'&&source.ctrl===info.player)return 0;
          if(operation.castTurnV16==='other'&&game.turnPlayer===info.player)return 0;
          const card=info.card,castOpts=info.castOpts||{};
          if(operation.castFlagV19&&!castOpts[operation.castFlagV19])return 0;
          const from=castOpts.from||card.zone;
          if(operation.from&&(operation.from==='not-hand'?from==='hand':from!==operation.from))return 0;
          // Project spell characteristics into the permanent-quality matcher;
          // the real card remains in its casting zone.
          const definition=game.castDefinition(card,castOpts),view=Object.create(card);
          Object.defineProperties(view,{
            zone:{value:'battlefield'},def:{value:definition},cur:{value:null},
            faceDown:{value:!!castOpts.faceDownCast},
            is:{value:type=>game.castHasType(card,castOpts,type)},
            hasSub:{value:type=>!castOpts.faceDownCast&&(castOpts.adventure?type==='Adventure':(definition.subtypes||[]).includes(type)||definition.changeling&&MTG.CREATURE_SUBTYPES?.has(type))},
            colors:{value:castOpts.faceDownCast?[]:castOpts.adventure?MTG.colorsOfCost(definition.adventure?.cost||''):definition.colorsOverride||MTG.colorsOfCost(definition.cost||'')},
            kw:{value:keyword=>!castOpts.faceDownCast&&(definition.kws||[]).includes(keyword)},
            mv:{value:game.stackSpellManaValue({card,castOpts,x:castOpts.x||0})},
          });
          if(!genericTargetSpec(operation.target,[],0).filter(game,view,source.ctrl,source))return 0;
          const generic=adjustment(game,source,operation.multiplierCasterV19?info.player:source.ctrl);
          return operation.coloredIncrease?{generic,pips:Array.from({length:units(game,source,source.ctrl)},()=>operation.coloredIncrease.map(color=>[color])).flat()}:generic;
        });
        continue;
      }
      if(operation.kind==='characteristic-pt') {
        script.oracleCharacteristicPT=true;
        const value=(game,card)=>genericCount(game,card,card.zone==='battlefield'?card.ctrl:card.owner,operation.count)*operation.multiply+operation.offset;
        if(operation.power)script.cdaPower=value;
        if(operation.toughness)script.cdaToughness=(game,card)=>value(game,card)+operation.toughnessOffset;
        continue;
      }
      if (operation.kind === 'generic-trigger') {
        // Batch 0167's frozen descriptor bound "that land's controller" to
        // the ore-counter event's card (the Aura). Correct only this verified
        // printed clause and exact old shape; keep provenance unchanged.
        const mineOracle = "Enchant land\nThis Aura enters with three ore counters on it.\nAt the beginning of your upkeep and whenever enchanted land becomes tapped, remove an ore counter from this Aura.\nWhen the last ore counter is removed from this Aura, destroy enchanted land and this Aura deals 2 damage to that land's controller.";
        const mineTrigger = {kind:'generic-trigger',event:'countersRemoved',eventFilter:{kind:'v8-event',subject:'self',counter:'ore',zeroRemaining:true},effects:[{action:'destroy',target:'attached-host'},{action:'damage',target:'event-card-controller',n:2}],targets:[],optional:false,contract:'generic-trigger-effect'};
        const repaired = entry.oracleId==='a6bfa03e-6317-4550-960b-fbd2a30e521f' && entry.raw.oracle===mineOracle && JSON.stringify(operation)===JSON.stringify(mineTrigger);
        const runtimeOperation = repaired ? {...operation,effects:[operation.effects[0],{...operation.effects[1],target:'attached-host-controller'}]} : operation;
        if(repaired)script.oracleRuntimeRepairs=['orcish-mine-attached-controller'];
        for(const event of Array.isArray(runtimeOperation.event)?runtimeOperation.event:[runtimeOperation.event])triggers.push(compileGenericTrigger({...runtimeOperation,event}));
        continue;
      }
      if (operation.kind === 'generic-ability') {
        const compiled=compileGenericAbility(operation);
        if(operation.from==='hand')script.handAbility={...compiled,cost:compiled.cost.mana||'{0}',...(operation.forecast?{oracleForecast:true,oracleForecastTap:compiled.cost.tapPermanents}:{})};
        else if(operation.from==='graveyard')script.gyAbility={...compiled,cost:operation.cost.mana||'{0}',exileSelf:!operation.retainGraveSource,...(operation.retainGraveSource?{extraCost:compiled.cost}:{})};
        else abilities.push(compiled);
        continue;
      }
      if (operation.kind === 'generic-static') {
        if(operation.counterBanV18){const prior=script.oracleCounterProhibitsV18;script.oracleCounterProhibitsV18=(game,source,card,kind)=>!!prior?.(game,source,card,kind)||(operation.counterBanV18==='all'||operation.counterBanV18===kind)&&(operation.scope==='self'?source===card:operation.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,card,source.ctrl,source)));}
        if(operation.flashCleanupV10)script.oracleFlashCleanupV10=true;
        if(operation.scope==='self'&&operation.keywords?.includes('flash'))
          (script.oracleSelfFlashConditions||(script.oracleSelfFlashConditions=[])).push(operation.condition||null);
        // Frozen early rows expanded modified into counters/enchanted/equipped,
        // losing the Aura-controller restriction. Repair only that exact
        // printed static clause; the stored provenance descriptor stays intact.
        const legacyModified={kind:'any',conditions:[{kind:'source-any-counter'},{kind:'source-status',status:'enchanted'},{kind:'source-status',status:'equipped'}]};
        const modifiedClause=/\bas long as (?:it's|this creature is) modified\b/i.test(entry.raw.oracle||'');
        const runtimeOperation=modifiedClause&&JSON.stringify(operation.condition)===JSON.stringify(legacyModified)?{...operation,condition:{kind:'source-modified'}}:operation;
        const staticLayer=compileGenericStatic(runtimeOperation);
        staticLayer.oracleOperation=operation;
        statics.push(staticLayer);
        continue;
      }
      if (operation.kind === 'enters-with-counters') {
        if(operation.tapped)script.entersTapped=true;
        if(operation.entryKeywordsV19){
          const prior=script.asEnters;
          script.asEnters=async(game,card)=>{
            await prior?.(game,card);
            // An entry replacement grants these abilities to this object.
            // Later copying preserves the grant; blinking creates a new object.
            if(!operation.condition||genericCondition(game,card,operation.condition))game.addOracleBasePT(card,{keywords:operation.entryKeywordsV19.slice()});
          };
        }
        if (script.etbCounters) throw new Error(entry.raw.name + ': multiple enters-with-counters operations need explicit semantics');
        script.etbCounters = {
          kind: operation.counter,
          n: operation.condition || typeof operation.n==='object' ? (game,card)=>(!operation.condition||genericCondition(game,card,operation.condition))?genericAmount(operation.n,{g:game,src:card,you:card.ctrl}):0 : operation.n === 'X'
            ? (game, card) => Math.max(0, Number(card.castMeta && card.castMeta.x) || 0)
            : Number(operation.n) || 0,
        };
        continue;
      }
      if (operation.kind === 'doesnt-untap') {
        statics.push({ apply: (game, self) => { self.cur.cantUntap = true; } });
        continue;
      }
      if (operation.kind === 'mana-source') {
        if(manaUsesStack(operation))abilities.push(compileGenericAbility(stackManaOperation(operation)));
        else mana.push(compileGenericMana(operation,'oracle-'+mana.length));
        continue;
      }
      if (operation.kind === 'enters-tapped') {
        script.entersTapped = true;
        continue;
      }
      if(operation.kind==='chosen-subtype-entry-v16'){
        const prior=script.asEnters;
        script.asEnters=async(game,card)=>{
          await prior?.(game,card);
          const options=Array.from(MTG.CREATURE_SUBTYPES).sort(),choice=await card.ctrl.controller.decide(game,{type:'chooseOption',prompt:card.name+': choose a creature type',options:options.map(type=>({key:type,label:type})),aiHint:{kind:'chooseType',card}});
          if(!options.includes(choice))throw new Error('Invalid creature type entry choice');
          card.meta.oracleChosenSubtypeV16=choice;
          card.meta.oracleChosenSubtypeBindingV16=subtypeBindingV16(card);
        };continue;
      }
      if(operation.kind==='chosen-color-entry-v8'){
        if(!operation.colors?.length||operation.colors.some(color=>!COLORS.includes(color)))throw new Error('Invalid chosen-color entry');
        const prior=script.asEnters;
        script.asEnters=async(game,card)=>{
          await prior?.(game,card);
          const choice=await card.ctrl.controller.decide(game,{type:'chooseOption',prompt:card.name+': choose a color',options:operation.colors.map(color=>({key:color,label:color})),aiHint:{kind:'manaColor',card}});
          card.meta.oracleChosenColor=operation.colors.includes(choice)?choice:operation.colors[0];
        };
        if(operation.tapped)script.entersTapped=true;
        continue;
      }
      if(operation.kind==='chosen-color-mana-v8'){
        if(!Number.isInteger(operation.n)||operation.n<1||operation.n>4)throw new Error('Invalid chosen mana amount');
        mana.push({cost:{tap:true},possibleProduce:COLORS.map(color=>({[color]:operation.n})),produce:(_game,card)=>[
          ...(operation.fixed?[{[operation.fixed]:1}]:[]),
          ...(COLORS.includes(card.meta.oracleChosenColor)?[{[card.meta.oracleChosenColor]:operation.n}]:[])
        ],...(operation.landAbilities?{manual:true,restrictAbilities:true,restrict:(_game,action)=>!!action?.isAbility&&!!action.card?.is('Land')}:{} )});
        continue;
      }
      if (operation.kind === 'conditional-enters-tapped') {
        if (script.entersTapped) {
          throw new Error(entry.raw.name + ': multiple enters-tapped contracts need explicit composition');
        }
        script.entersTapped = async (game, card) => {
          const player = card.ctrl;
          if(operation.condition==='generic')return !genericCondition(game,card,operation.untappedCondition);
          if (operation.condition === 'other-land-count') {
            const count = game.lands(player).filter(land => land !== card).length;
            const untapped = operation.comparison === 'more'
              ? count >= operation.threshold
              : count <= operation.threshold;
            return !untapped;
          }
          if (operation.condition === 'life-at-most') {
            const players = operation.anyPlayer ? game.alivePlayers() : [player];
            return !players.some(candidate => candidate.life <= operation.threshold);
          }
          if (operation.condition === 'opponents-at-least') {
            return player.opponents(game).length < operation.threshold;
          }
          if (operation.condition === 'pay-life') {
            if(!game.canPayLife(player,operation.life))return true;
            const choice = await player.controller.decide(game, {
              type: 'chooseOption',
              prompt: 'Pay ' + operation.life + ' life so ' + card.name + ' enters untapped?',
              options: [{ key: 'pay', label: 'Pay ' + operation.life + ' life' }, { key: 'tapped', label: 'Enter tapped' }],
              aiHint: { kind: 'payLifeForUntappedLand', card, life: operation.life },
            });
            if (choice !== 'pay') return true;
            return !await game.payLifeV92(player,operation.life,{source:card,reason:'entry cost'});
          }
          throw new Error('Unknown conditional Oracle land entry: ' + operation.condition);
        };
        continue;
      }
      if (operation.kind === 'cant-block') {
        statics.push({ apply: (game, self) => { self.cur.cantBlock = true; } });
        continue;
      }
      if (operation.kind === 'must-attack') {
        script.mustAttack = true;
        continue;
      }
      if (operation.kind === 'must-be-blocked') {
        statics.push({ apply: (game, self) => { self.cur.mustBeBlocked = true; } });
        continue;
      }
      if (operation.kind === 'lure') {
        statics.push({ apply: (game, self) => { self.cur.lure = true; } });
        continue;
      }
      if (operation.kind === 'unblockable') {
        statics.push({ apply: (game, self) => { self.cur.unblockable = true; } });
        continue;
      }
      if (operation.kind === 'flying-blocker-only') {
        statics.push({ apply: (game, self) => { self.cur.blockOnlyFlying = true; } });
        continue;
      }
      if (operation.kind === 'protection-from') {
        const color = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[operation.from];
        statics.push({
          apply: (game, self) => {
            self.cur.protectionFrom.push((currentGame, source) => !!source &&
              (operation.from === 'artifacts' ? source.is && source.is('Artifact') : source.colors && source.colors.includes(color)));
          },
        });
        continue;
      }
      if (operation.kind === 'cycling') {
        script.cycling = { cost: operation.cost };
        continue;
      }
      if (operation.kind === 'self-pump-ability') {
        abilities.push({
          label: `${operation.power >= 0 ? '+' : ''}${operation.power}/${operation.toughness >= 0 ? '+' : ''}${operation.toughness}`,
          cost: { mana: operation.cost },
          aiScore: (game, source) => {
            const canAttack = game.turnPlayer === source.ctrl && game.phase === 'main1' &&
              (!source.sick || source.kw('haste')) && !source.tapped && !source.cur.cantAttack;
            const inCombat = !!source.attacking || source.blocking !== null && source.blocking !== undefined && source.blocking !== false;
            const toughnessLeft = Number(source.toughness || 0) - Number(source.damage || 0);
            if (Number(operation.toughness || 0) < 0 && toughnessLeft + Number(operation.toughness) <= 0) return -30;
            return canAttack || inCombat ? 4 : -30;
          },
          run: async ctx => {
            if (!sameBattlefieldSource(ctx)) return;
            MTG.E.pumpUntilEOT(ctx.g, ctx.src, operation.power, operation.toughness);
            await ctx.g.checkSBA();
          },
        });
        continue;
      }
      if (operation.kind === 'self-regenerate-ability') {
        abilities.push({
          label: 'Regenerate', cost: { mana: operation.cost },
          aiScore: (game, source) => {
            if (Number(source.regenShield || 0) > 0) return -30;
            const top = game.stack[game.stack.length - 1];
            const targeted = top && top.ctrl !== source.ctrl && (top.targets || []).flat().includes(source);
            const hostileOracle = String(top && top.card && top.card.def && top.card.def.oracle || '').toLowerCase();
            const globalDanger = top && top.ctrl !== source.ctrl &&
              /destroy all creatures|damage to each creature/.test(hostileOracle);
            const combatDanger = (!!source.attacking || source.blocking !== null && source.blocking !== undefined && source.blocking !== false) &&
              Number(source.damage || 0) > 0;
            return targeted || globalDanger || combatDanger ? 14 : -30;
          },
          run: async ctx => { if (sameBattlefieldSource(ctx)) ctx.src.regenShield += 1; },
        });
        continue;
      }
      if (operation.kind === 'self-keyword-ability') {
        abilities.push({
          label: `Gain ${operation.keyword}`, cost: { mana: operation.cost },
          aiScore: (game, source) => {
            const keyword = String(operation.keyword || '').toLowerCase();
            if (source.kw(keyword)) return -30;
            const top = game.stack[game.stack.length - 1];
            const targeted = top && top.ctrl !== source.ctrl && (top.targets || []).flat().includes(source);
            if (['shroud', 'hexproof', 'indestructible'].includes(keyword)) return targeted ? 14 : -30;
            if (keyword === 'haste') {
              return game.turnPlayer === source.ctrl && game.phase === 'main1' && source.sick && !source.tapped ? 6 : -30;
            }
            const canAttack = game.turnPlayer === source.ctrl && game.phase === 'main1' &&
              (!source.sick || source.kw('haste')) && !source.tapped && !source.cur.cantAttack;
            const inCombat = !!source.attacking || source.blocking !== null && source.blocking !== undefined && source.blocking !== false;
            const canDefend = game.turnPlayer !== source.ctrl && game.phase === 'combat' && !source.tapped;
            return canAttack || inCombat || canDefend ? 4 : -30;
          },
          run: async ctx => {
            if (sameBattlefieldSource(ctx)) MTG.E.grantUntilEOT(ctx.g, ctx.src, [operation.keyword]);
          },
        });
        continue;
      }
      if(operation.kind==='mechanic-ascend'){
        script.oracleAscend=true;
        continue;
      }
      if (operation.kind.startsWith('mechanic-')) {
        if(operation.kind==='mechanic-conditional-alternative'){
          (script.altCosts||(script.altCosts=[])).push({label:'Conditional free cast',free:true,oracleConditional:true,cond:(game,player,card)=>genericCondition(game,card,operation.condition)});continue;
        }
        if (MTG.applyOracleMechanic && MTG.applyOracleMechanic(script, operation)) continue;
        const mechanic = operation.kind.slice('mechanic-'.length);
        if (mechanic === 'flashback') {
          script.flashback = {
            cost: operation.cost,
            altCostStr: operation.cost,
            speed: operation.speed,
          };
        } else if (mechanic === 'suspend') {
          script.suspend = { cost: operation.cost, n: operation.n };
        } else if (mechanic === 'morph' || mechanic === 'disguise') {
          script[mechanic] = operation.cost;
        } else if (mechanic === 'devoid') {
          script.colorsOverride = [];
        } else if (mechanic === 'uncounterable') {
          script.uncounterable = true;
        } else script[mechanic] = true;
        continue;
      }
      if (operation.kind === 'etb-draw') {
        triggers.push({
          on: 'etb',
          desc: 'Draw ' + operation.n,
          filter: (game, self, data) => data.card === self,
          run: async ctx => { await ctx.g.draw(ctx.you, operation.n); },
        });
        continue;
      }
      if (operation.kind === 'etb-life-gain') {
        triggers.push({
          on: 'etb',
          desc: 'Gain ' + operation.n + ' life',
          filter: (game, self, data) => data.card === self,
          run: async ctx => { await ctx.g.gainLife(ctx.you, operation.n, ctx.src); },
        });
        continue;
      }
      if (operation.kind === 'dies-draw') {
        triggers.push({
          on: 'dies',
          desc: 'Draw ' + operation.n,
          filter: (game, self, data) => data.card === self,
          run: async ctx => { await ctx.g.draw(ctx.you, operation.n); },
        });
        continue;
      }
      if (operation.kind === 'etb-loot') {
        triggers.push({
          on: 'etb', desc: operation.order === 'draw-discard' ? 'Draw, then discard' : 'Discard, then draw',
          filter: (game, self, data) => data.card === self,
          run: async ctx => {
            if (operation.order === 'draw-discard') await ctx.g.draw(ctx.you, 1, ctx.src);
            if (!ctx.you.hand.length) return;
            const cards = await ctx.you.controller.decide(ctx.g, {
              type: 'chooseCards', from: ctx.you.hand,
              min: operation.optional ? 0 : 1, max: 1,
              prompt: operation.optional ? 'You may discard a card' : 'Discard a card',
              aiHint: { kind: operation.optional ? 'optionalLoot' : 'cleanupDiscard', card: ctx.src },
            });
            const chosen = Array.isArray(cards) ? cards.filter(card => ctx.you.hand.includes(card)).slice(0, 1) : [];
            if (!chosen.length) return;
            await ctx.g.discard(ctx.you, chosen);
            if (operation.order === 'discard-draw') await ctx.g.draw(ctx.you, 1, ctx.src);
          },
        });
        continue;
      }
      if (operation.kind === 'etb-treasure') {
        triggers.push({
          on: 'etb', desc: 'Create Treasure',
          filter: (game, self, data) => data.card === self,
          run: async ctx => { await ctx.g.makeTokens('treasure', ctx.you, { n: operation.n }); },
        });
        continue;
      }
      if (operation.kind === 'etb-each-opponent-discard') {
        triggers.push({
          on: 'etb', desc: 'Each opponent discards',
          filter: (game, self, data) => data.card === self,
          run: async ctx => {
            const choices = [];
            for (const player of ctx.g.alivePlayers().filter(player => player !== ctx.you && player.hand.length)) {
              const cards = await player.controller.decide(ctx.g, {
                type: 'chooseCards', from: player.hand, min: 1, max: 1,
                prompt: 'Discard a card', aiHint: { kind: 'cleanupDiscard' },
              });
              const chosen = Array.isArray(cards) ? cards.find(card => player.hand.includes(card)) : null;
              if (chosen) choices.push({ player, card: chosen });
            }
            await ctx.g.withGraveyardEntryBatch(async () => {
              for (const choice of choices) await ctx.g.discard(choice.player, [choice.card]);
            });
          },
        });
        continue;
      }
      if (operation.kind === 'dies-life-gain') {
        triggers.push({
          on: 'dies', desc: 'Gain ' + operation.n + ' life',
          filter: (game, self, data) => data.card === self,
          run: async ctx => { await ctx.g.gainLife(ctx.you, operation.n, ctx.src); },
        });
        continue;
      }
      if (operation.kind === 'noncreature-cast-counter-self') {
        triggers.push({
          on: 'castNonCreature', desc: 'Put a counter on this creature',
          filter: (game, self, data) => data.player === self.ctrl,
          run: async ctx => {
            // "This creature" means the exact battlefield object that
            // triggered. CardInst is reused after zone changes, so a source
            // that died or blinked must not receive the counter in its new
            // zone/object state when the old trigger resolves.
            if (ctx.src.zone !== 'battlefield' ||
                ctx.src.zoneVersion !== ctx.sourceZoneVersion ||
                !ctx.g.bf().includes(ctx.src)) return;
            ctx.g.addCounters(ctx.src, operation.counter, operation.n, false, ctx.you);
          },
        });
        continue;
      }
      if (operation.kind === 'etb-scry' || operation.kind === 'etb-surveil') {
        triggers.push({
          on: 'etb',
          desc: (operation.kind === 'etb-scry' ? 'Scry ' : 'Surveil ') + operation.n,
          filter: (game, self, data) => data.card === self,
          run: async ctx => {
            if (operation.kind === 'etb-scry') await MTG.E.scry(ctx.g, ctx.you, operation.n);
            else await MTG.E.surveil(ctx.g, ctx.you, operation.n);
          },
        });
        continue;
      }
      if (operation.kind === 'etb-token') {
        const token = operation.token;
        const tokenDef = {
          name: token.name,
          cost: null,
          super: (token.super || []).slice(),
          types: (token.types || ['Creature']).slice(),
          subtypes: (token.subtypes || []).slice(),
          power: String(token.power),
          toughness: String(token.toughness),
          oracle: '',
          kws: (token.keywords || []).slice(),
          colorsOverride: (token.colors || []).slice(),
          isTokenDef: true,
        };
        triggers.push({
          on: 'etb',
          desc: 'Create ' + operation.n + ' ' + token.name,
          filter: (game, self, data) => data.card === self,
          run: async ctx => { await ctx.g.makeTokens(tokenDef, ctx.you, { n: operation.n }); },
        });
        continue;
      }
      if (operation.kind === 'etb-counter-self') {
        triggers.push({
          on: 'etb', desc: `Put ${operation.counter} counter`,
          filter: (game, self, data) => data.card === self,
          run: async ctx => {
            if (sameBattlefieldSource(ctx)) {
              ctx.g.addCounters(ctx.src, operation.counter, operation.n, false, ctx.you);
            }
          },
        });
        continue;
      }
      if (operation.kind === 'attack-self-pump') {
        triggers.push({
          on: 'attacks', desc: 'Attack pump',
          filter: (game, self, data) => data.card === self,
          run: async ctx => {
            if (!sameBattlefieldSource(ctx)) return;
            MTG.E.pumpUntilEOT(ctx.g, ctx.src, operation.power, operation.toughness);
          },
        });
        continue;
      }
      if (operation.kind === 'combat-damage-draw') {
        triggers.push({
          on: 'combatDamageToPlayer', desc: 'Combat damage draw',
          filter: (game, self, data) => data.card === self,
          run: async ctx => { await ctx.g.draw(ctx.you, operation.n); },
        });
        continue;
      }
      if (operation.kind === 'equipment-equip') {
        script.equip = operation.cost;
        continue;
      }
      if (operation.kind === 'crew') {
        script.crew = operation.n;
        continue;
      }
      if (operation.kind === 'aura-target') {
        const own = operation.what === 'creature you control'||operation.targetV9?.controller==='you';
        const what = own ? 'creature' : operation.what;
        const restrictsHost = declaredAttachmentGrants.some(grant =>
          grant.skipUntap || grant.cantAttack || grant.cantBlock || grant.activationDisabled || grant.nonmanaDisabledV14);
        const negativeStats = declaredAttachmentGrants.some(grant =>
          Number(grant.power || 0) < 0 || Number(grant.toughness || 0) < 0);
        const positiveStats = declaredAttachmentGrants.some(grant =>
          Number(grant.power || 0) > 0 || Number(grant.toughness || 0) > 0 || (grant.keywords || []).length);
        const goal = entry.implementation.some(op=>op.kind==='aura-control-v8')?'control':own || (!restrictsHost && !negativeStats) ? 'buff'
          : !restrictsHost && negativeStats && positiveStats ? 'mixedPump' : 'removal';
        const spec = operation.targetV9?{...genericTargetSpec(operation.targetV9),prompt:'Choose what this Aura enchants',aiHint:{goal}}:permanentSpec(what, 'Choose what this Aura enchants', goal, {
          controller: own ? 'you' : 'any',
        });
        if (goal === 'mixedPump') {
          const grant = declaredAttachmentGrants.find(candidate =>
            Number(candidate.power || 0) !== 0 || Number(candidate.toughness || 0) !== 0) || {};
          Object.assign(spec.aiHint, {
            power: Number(grant.power || 0),
            toughness: Number(grant.toughness || 0),
          });
        }
        script.auraTarget = [spec];
        continue;
      }
      if (operation.kind === 'attachment-grant') {
        attachmentGrants.push(operation);
        continue;
      }
      if (operation.kind === 'aura-etb-tap') {
        triggers.push({
          on: 'etb', desc: 'Tap enchanted creature',
          filter: (game, self, data) => data.card === self,
          run: async ctx => {
            const host = ctx.g.byIid(ctx.sourceAttachedTo);
            if (host && host.zone === 'battlefield' &&
                host.zoneVersion === ctx.sourceAttachedToZoneVersion) ctx.g.tap(host);
          },
        });
        continue;
      }
      if (operation.kind === 'controlled-creature-pump-static' || operation.kind === 'attacking-creature-pump-static') {
        statics.push({
          apply: (game, self, battlefield) => {
            for (const card of battlefield) {
              if (card.ctrl !== self.ctrl || !card.is('Creature')) continue;
              if (operation.kind === 'attacking-creature-pump-static' && !card.attacking) continue;
              card.cur.power += operation.power;
              card.cur.toughness += operation.toughness;
            }
          },
        });
        continue;
      }
      if (operation.kind === 'global-creature-keyword-static') {
        statics.push({
          apply: (game, self, battlefield) => {
            for (const card of battlefield) if (card.is('Creature')) card.cur.kw.add(operation.keyword);
          },
        });
        continue;
      }
      if (operation.kind.startsWith('spell-')) {
        if(operation.cleaveCostV10){script.oracleCleaveCostV10=operation.cleaveCostV10;(script.altCosts||=[]).push({label:'Cleave '+operation.cleaveCostV10,altCostStr:operation.cleaveCostV10,oracleCleaveV10:true});}
        if(operation.overload)(script.altCosts||=[]).push({label:'Overload '+operation.overload,altCostStr:operation.overload,overloaded:true});
        const fragment = compileSpell(operation);
        if (operation.kind === 'spell-v4' || operation.kind === 'spell-modal-generic') {
          if (spellV4Fragment || spellFragments.length) {
            throw new Error(batch.id + '/' + entry.raw.name + ': spell-v4 cannot mix with legacy spell effect fragments');
          }
          spellV4Fragment = fragment;
          continue;
        }
        if (spellV4Fragment) {
          throw new Error(batch.id + '/' + entry.raw.name + ': legacy spell effect cannot follow spell-v4');
        }
        fragment.oracleOperation = operation;
        fragment.targetOffset = spellFragments.reduce((sum, existing) => sum + (existing.targets || []).length, 0);
        spellFragments.push(fragment);
        continue;
      }
      throw new Error(batch.id + '/' + entry.raw.name + ': unknown Oracle implementation ' + operation.kind);
    }
    // CR 305.6: basic land subtypes confer their mana ability even when
    // Scryfall prints it only as reminder text, outside the compiled rules.
    if ((entry.raw.types || []).includes('Land')) {
      for (const [subtype, color] of Object.entries({ Plains:'W', Island:'U', Swamp:'B', Mountain:'R', Forest:'G' })) {
        if (!(entry.raw.subtypes || []).includes(subtype)) continue;
        const alreadyPresent = mana.some(ability => !ability.cond && !ability.restrict && !ability.after &&
          ability.cost?.tap && Object.keys(ability.cost).length === 1 && Array.isArray(ability.produce) &&
          ability.produce.some(option => option[color] === 1 && Object.keys(option).length === 1));
        if (!alreadyPresent) mana.push({ key:'basic-'+subtype, cost:{tap:true}, produce:[{[color]:1}] });
      }
    }
    if (mana.length) {
      script.mana = mana.length === 1 ? mana[0] : mana;
      const colors = new Set();
      for (const source of mana) {
        for (const option of typeof source.produce==='function'?source.possibleProduce:source.produce) {
          if (option.ANY) COLORS.forEach(color => colors.add(color));
          else Object.keys(option).filter(color => COLORS.includes(color)).forEach(color => colors.add(color));
        }
      }
      script.producesColors = [...colors];
    }
    if (triggers.length) script.triggers = [...(script.triggers || []), ...triggers];
    if (statics.length) script.statics = [...(script.statics || []), ...statics];
    if (abilities.length) script.abilities = [...(script.abilities || []), ...abilities];
    if (attachmentGrants.length) {
      script.oracleAttachmentGrants=attachmentGrants;
      // Equipment can grant activated abilities alongside a separate stat bonus.
      const previousGrant=script.attachGrant;
      script.attachGrant = (game, self, host) => {
        previousGrant?.(game,self,host);
        for (const grant of self.def.oracleAttachmentGrants||attachmentGrants) {
          if(grant.condition&&!genericCondition(game,grant.conditionSubject==='affected'?host:self,grant.condition,self.ctrl))continue;
          const multiplier=grant.multiplier?.kind==='host-colors'?host.colors.length:grant.multiplier?genericCount(game,grant.multiplierSubject==='affected'?host:self,self.ctrl,grant.multiplier):1;
          host.cur.power += (grant.power || 0)*multiplier;
          host.cur.toughness += (grant.toughness || 0)*multiplier;
          for (const keyword of grant.keywords || []) host.cur.kw.add(keyword);
          for (const keyword of grant.removeKeywords || []) host.cur.kw.delete(keyword);
          if(grant.wardV9)game.grantWard(host,grant.wardV9);
          if(grant.grantedMechanicV9){const mechanic=compileGrantedMechanicV9(grant.grantedMechanicV9);host.cur.extraTriggers.push(...mechanic.triggers);for(const keyword of mechanic.kws||[])host.cur.kw.add(keyword);}
          if(grant.grantedOperation){const {kind,value}=grant.grantedOperation;host.cur[kind==='trigger'?'extraTriggers':kind==='mana'?'extraMana':'extraAbilities'].push(value);}
          applyGenericCombatRestriction(game,host,grant,self.ctrl);
          if(grant.otherUntapV10&&(!host.cur.abilitiesDisabled||self.timestamp>=(host.cur.oracleAbilityLossTimestamp??Infinity)))host.cur.oracleOtherUntapV10=true;
          if (grant.skipUntap) host.cur.cantUntap = true;
        }
      };
    }
    if (spellFragments.length) {
      script.targets = spellFragments.flatMap(fragment => fragment.targets || []);
      if(spellFragments.some(fragment=>fragment.oracleOperation.optionalBodyV14)){
        if(spellFragments.length!==1||!script.oracleOptionalCostV14)throw Error('Optional alternate text needs one complete body and a printed cost');
        const operation=spellFragments[0].oracleOperation,ordinary=script.targets,paid=genericTargetSpecs(operation.optionalBodyV14.targets,operation.optionalBodyV14.effects);
        if(ordinary.length!==paid.length)throw Error('Unsupported alternate target cardinality');
        script.targets=(game,card,opts)=>opts?.oracleOptionalCostV14?paid:ordinary;
      }
      if(spellFragments.some(fragment=>fragment.oracleOperation.cleaveBodyV10)){
        if(spellFragments.length!==1)throw new Error('Cleave must compile as one complete spell body');
        const fragment=spellFragments[0],ordinary=script.targets,cut=genericTargetSpecs(fragment.oracleOperation.cleaveBodyV10.targets,fragment.oracleOperation.cleaveBodyV10.effects);
        script.targets=(game,card,opts)=>opts?.oracleCleaveV10?cut:ordinary;
      }
      if (spellFragments.some(fragment => fragment.prepareTargets)) {
        const existingPrepare = script.prepareTargets;
        script.prepareTargets = async ctx => {
          if (existingPrepare && await existingPrepare(ctx) === false) return false;
          for (const fragment of spellFragments) {
            const targets = (ctx.targets || []).slice(fragment.targetOffset, fragment.targetOffset + (fragment.targets || []).length);
            if (fragment.prepareTargets && await fragment.prepareTargets({...ctx,targets,oracleTargetOffset:fragment.targetOffset}) === false) return false;
          }
          return true;
        };
      }
      script.resolve = async ctx => {
        try {
          for (let index = 0; index < spellFragments.length; index++) {
            ctx.oracleMandatoryDrawReserve = spellFragments.slice(index + 1).reduce((sum, fragment) => {
              const operation = fragment.oracleOperation || {};
              if (operation.kind === 'spell-draw') return sum + Math.max(0, Number(operation.n) || 0);
              if (operation.kind === 'spell-draw-discard') return sum + Math.max(0, Number(operation.draw) || 0);
              return sum;
            }, 0);
            const fragment = spellFragments[index];
            const localTargets = (ctx.targets || []).slice(fragment.targetOffset,
              fragment.targetOffset + (fragment.targets || []).length);
            await fragment.run(fragment.prepareTargets ? {...ctx,oracleTargetOffset:fragment.targetOffset} : ctx, localTargets);
          }
        } finally {
          delete ctx.oracleMandatoryDrawReserve;
        }
      };
    }
    if (spellV4Fragment) {
      const existingCastCond = script.castCond;
      const existingPrepareTargets = script.prepareTargets;
      Object.assign(script, spellV4Fragment);
      if (existingCastCond && spellV4Fragment.castCond) {
        script.castCond = (...args) => existingCastCond(...args) && spellV4Fragment.castCond(...args);
      }
      if (existingPrepareTargets && spellV4Fragment.prepareTargets) {
        script.prepareTargets = async ctx => {
          if (await existingPrepareTargets(ctx) === false) return false;
          return spellV4Fragment.prepareTargets(ctx);
        };
      }
    }
    MTG.OracleV8Awaken.finish(script);
    if(script.oracleCipherV13){const resolve=script.resolve;script.resolve=async ctx=>{await resolve?.(ctx);await encodeCipherV13(ctx);};}
    if(script.oracleAscend&&entry.raw.types.some(type=>type==='Instant'||type==='Sorcery')){
      const resolve=script.resolve;
      script.resolve=async ctx=>{ctx.g.grantCityBlessing(ctx.you);await resolve?.(ctx);};
    }
    if(script.entwine){
      const modes=script.modes;
      const pick=modes?.pick==='any'?{min:modes.min??1,max:modes.list?.length}: {min:modes?.pick,max:modes?.pick};
      if(!modes||modes.repeats||!Array.isArray(modes.list)||modes.list.length!==script.entwine.modeCount||
        pick.min!==script.entwine.printedChoice.min||pick.max!==script.entwine.printedChoice.max)
        throw new Error(batch.id+'/'+entry.raw.name+': entwine requires its exact compiled modal spell');
    }
    return script;
  }

  MTG.compileOracleTextDefinition=(base,implementation,raw)=>compileOracleScript({id:base.oracleBatch||'text-change'},{raw,implementation,oracleId:base.oracleId,semanticClass:base.semanticClass,implementedKeywords:base.implementedKeywords||[],oracleContracts:base.oracleContracts||[]});

  // A batch can arrive in two parts. The page first registers a startup
  // subset of it: only the cards that built-in decks use, generated into
  // src/oracle-startup/ by scripts/build-startup-catalog.mjs and marked
  // `startupSubset`. The complete batch follows when an imported deck needs
  // the rest of the catalog (MTG.ensureFullCatalog), after every script module
  // has run. Tools and tests load the complete batches in their original
  // places, and never see a subset.
  let catalogComplete = true;
  let completingCatalog = false;
  MTG.oracleCatalogComplete = () => catalogComplete;

  // What a batch compiles to depends on the modules loaded before it: later
  // modules add compile hooks and replace helpers. A batch that completes the
  // catalog must compile as it would have in its original place, or a card
  // would get rules that only newer batches were written for. Each startup
  // part therefore marks its place (beginOracleCompileStage) with the ids of
  // all batches of its run, and the engine remembers the compiler's
  // surroundings there: the members of MTG and of its plain namespaces, and
  // the handler lists in them (MTG.OracleV20.handlers), which later modules
  // extend in place.
  const compileStages = new Map();
  const plainObject = value => !!value && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
  const membersOf = object => new Map(Object.keys(object).map(key => [key, object[key]]));
  const handlerList = value => Array.isArray(value) && value.length > 0 && value.every(item =>
    typeof item === 'function' || plainObject(item) && Object.values(item).some(member => typeof member === 'function'));
  // A module can revise every script registered before it: a new rule for an
  // old mechanic. The batches that stood before that module and arrive later
  // get the same revision when they complete the catalog.
  const scriptRevisions = [];
  MTG.reviseRegisteredScripts = function (revise) {
    for (const script of Object.values(MTG.SCRIPTS)) revise(script);
    scriptRevisions.push({ revise, stagesBefore: compileStageCount });
  };
  let compileStageCount = 0;
  MTG.beginOracleCompileStage = function (batchIds) {
    const stage = { order: ++compileStageCount, root: membersOf(MTG), namespaces: new Map(), lists: new Map() };
    for (const value of stage.root.values()) {
      if (!plainObject(value) || value === MTG.SCRIPTS) continue;
      const members = membersOf(value);
      stage.namespaces.set(value, members);
      for (const member of members.values()) if (handlerList(member)) stage.lists.set(member, member.slice());
    }
    for (const id of batchIds) compileStages.set(id, stage);
  };
  // Runs `compile` with those surroundings put back, then restores today's.
  // What the compile added to a registry is kept: a registry that a later
  // module has replaced since, or that did not exist yet at that place
  // (MTG.E.preparedSpellDefinitions is both), receives its entries on the
  // member the compile saw, and today's member gets them when it comes back.
  const contentsOf = value => plainObject(value) ? new Set(Object.keys(value)) : Array.isArray(value) ? value.length : null;
  const keepAdditions = (today, seen, before) => {
    if (plainObject(today) && plainObject(seen)) {
      for (const key of Object.keys(seen)) {
        if (before instanceof Set && before.has(key)) continue;
        if (!Object.prototype.hasOwnProperty.call(today, key)) today[key] = seen[key];
      }
    } else if (Array.isArray(today) && Array.isArray(seen)) {
      for (const item of seen.slice(typeof before === 'number' ? before : 0)) if (!today.includes(item)) today.push(item);
    }
  };
  function atCompileStage(stage, compile) {
    if (!stage) return compile();
    const undo = [], lists = [];
    const putBack = (object, wanted) => {
      for (const key of Object.keys(object)) {
        if (wanted.has(key) && wanted.get(key) === object[key]) continue;
        undo.push([object, key, true, object[key], contentsOf(wanted.get(key))]);
        if (wanted.has(key)) object[key] = wanted.get(key);
        else delete object[key];
      }
      for (const [key, value] of wanted) {
        if (!Object.prototype.hasOwnProperty.call(object, key)) { undo.push([object, key, false]); object[key] = value; }
      }
    };
    try {
      putBack(MTG, stage.root);
      for (const [object, wanted] of stage.namespaces) putBack(object, wanted);
      for (const [list, wanted] of stage.lists) { lists.push([list, list.slice(), wanted.length]); list.splice(0, list.length, ...wanted); }
      return compile();
    } finally {
      for (const [list, today, shown] of lists) {
        const added = list.slice(shown).filter(item => !today.includes(item));
        list.splice(0, list.length, ...today, ...added);
      }
      for (let index = undo.length - 1; index >= 0; index--) {
        const [object, key, existed, value, before] = undo[index];
        const seen = object[key];
        if (existed) { object[key] = value; if (seen !== value) keepAdditions(value, seen, before); }
        else delete object[key];
      }
    }
  }

  MTG.registerOracleBatch = function (batch) {
    if (!batch || !batch.id || !Array.isArray(batch.cards)) {
      throw new Error('Oracle batch needs an id and cards array.');
    }
    const index = batches.findIndex(existing => existing.id === batch.id);
    const started = index >= 0 ? batches[index] : null;
    if (started && (!started.startupSubset || batch.startupSubset)) {
      throw new Error(`Duplicate Oracle batch id: ${batch.id}`);
    }
    if (batch.startupSubset) catalogComplete = false;
    if (completingCatalog) completionOrder.push(batch.id);
    // The complete batch keeps the entries that its startup subset registered.
    // A compiled script points at the operations of its entry (the attachment
    // layers, the static rules), and a tool that walks the batches finds a
    // card's rules by those same objects.
    if (started) {
      const registered = new Map(started.cards.map(entry => [entry.raw.name, entry]));
      batch.cards = batch.cards.map(entry => registered.get(entry && entry.raw && entry.raw.name) || entry);
    }

    const pending = [];
    for (const entry of batch.cards) {
      const name = entry && entry.raw && entry.raw.name;
      if (!name || !entry.oracleId || !entry.semanticClass) {
        throw new Error(`${batch.id}: every Oracle card needs name, oracleId, and semanticClass.`);
      }
      // Registered with the startup subset of this batch.
      if (started && registeredNames.get(name) === batch.id) continue;
      if (registeredNames.has(name)) {
        throw new Error(`${name} is already registered by ${registeredNames.get(name)}.`);
      }
      if (MTG.SCRIPTS[name]) {
        // In its original place this batch ran before the later script modules,
        // and a manual script assigned there replaced the generated one. A
        // batch that completes the catalog runs after them: keep that script.
        if (!completingCatalog) throw new Error(`${name} already has a manual engine script; Oracle batches never overwrite it.`);
        registeredNames.set(name, batch.id);
        continue;
      }

      registeredNames.set(name, batch.id);
      pending.push(entry);
    }
    const stage = completingCatalog ? compileStages.get(batch.id) : null;
    const compiled = atCompileStage(stage, () => pending.map(entry => {
      try { return compileOracleScript(batch, entry); }
      catch (error) { throw new Error(batch.id + '/' + entry.raw.name + ': ' + error.message, { cause: error }); }
    }));
    pending.forEach((entry, position) => { MTG.SCRIPTS[entry.raw.name] = compiled[position]; });
    // Revisions by the modules that came after this batch's original place.
    if (stage) for (const revision of scriptRevisions) {
      if (revision.stagesBefore >= stage.order) for (const script of compiled) revision.revise(script);
    }

    if (started) batches[index] = batch;
    else batches.push(batch);
  };

  // Completing the catalog: the complete batches are registered between
  // these two calls. The cards that were not in the startup subset then get
  // their raw data, definitions and catalog rows. Definitions that already
  // exist keep their identity: cards in play point at them.
  const completionOrder = [];
  const publish = (destination, ordered) => {
    for (const name of Object.keys(destination)) delete destination[name];
    Object.assign(destination, ordered);
  };
  MTG.beginOracleCatalogCompletion = function () { completingCatalog = true; completionOrder.length = 0; };
  // The web client can yield between slices. Keep the active table's raw
  // cards, definitions and index in sync until the final, synchronous swap.
  function* completeCatalog(incremental) {
    completingCatalog = false;
    const waiting = batches.filter(batch => batch.startupSubset).map(batch => batch.id);
    if (waiting.length) throw new Error(`The complete card catalog is missing ${waiting.length} batch${waiting.length === 1 ? '' : 'es'}: ${waiting.slice(0, 3).join(', ')}.`);
    // The complete batches arrive in the order of src/app.js. The batches,
    // the raw cards and the definitions take that order, so a list made from
    // them (a choice of card names) reads the same however the catalog was
    // loaded.
    const arrival = new Map(completionOrder.map((id, position) => [id, position]));
    batches.sort((a, b) => (arrival.get(a.id) ?? -1) - (arrival.get(b.id) ?? -1));
    const rawDB = MTG.DB;
    if (rawDB && MTG.DEFS) {
      const staged = MTG.applyOracleBatches({ ...rawDB, cards:{...rawDB.cards} });
      const names = Object.keys(staged.cards).filter(name => !staged.cards[name]._oracleBatch);
      for (const batch of batches) {
        for (const entry of batch.cards) if (staged.cards[entry.raw.name]?._oracleBatch === batch.id) names.push(entry.raw.name);
      }
      const cards = {}, defs = {};
      const total = names.length;
      if (incremental) yield ['definitions', 0, total];
      const size = incremental ? 256 : total || 1;
      for (let start = 0; start < total; start += size) {
        const end = Math.min(total, start + size);
        const added = {};
        for (let i = start; i < end; i++) {
          const name = names[i];
          cards[name] = staged.cards[name];
          // Reserve this slot even for a new definition. The order of the
          // dictionaries drives the choices in many interactive card effects.
          defs[name] = MTG.DEFS[name];
          if (!Object.hasOwn(MTG.DEFS, name)) added[name] = cards[name];
        }
        Object.assign(defs, MTG.buildDefs(added, MTG.SCRIPTS, {
          registerTypes:start === 0, registerTokens:end === total
        }));
        if (incremental) yield ['definitions', end, total];
      }
      const catalog = yield* buildCatalogRows(cards, defs, incremental);
      publish(rawDB.cards, cards);
      rawDB.oracleBatches = staged.oracleBatches;
      publish(MTG.DEFS, defs);
      MTG.CARD_CATALOG = catalog;
    }
    catalogComplete = true;
  }
  MTG.finishOracleCatalogCompletion = function () { completeCatalog(false).next(); };

  // All consumers wait for one load. Source modules register on evaluation.
  // A web build imports a manifest and downloads data before registration;
  // only a failure at that earlier, uncommitted stage is safe to retry.
  let catalogCompletion = null;
  const announceCatalog = (event, detail) => {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('mtg:card-catalog-' + event, {detail}));
    }
  };
  const progress = (phase, completed, total) => announceCatalog('progress', {phase, completed, total});
  MTG.ensureFullCatalog = function () {
    if (catalogComplete) return Promise.resolve(false);
    if (catalogCompletion) return catalogCompletion;
    catalogCompletion = Promise.resolve().then(async () => {
      MTG.beginOracleCatalogCompletion();
      announceCatalog('loading');
      try {
        const manifest = await (MTG.loadFullOracleCatalog ? MTG.loadFullOracleCatalog() : import('../oracle-catalog-full.js'));
        if (manifest?.packs) {
          const rows = await MTG.CatalogTransfer.download(manifest, progress);
          await MTG.CatalogTransfer.compile(rows, progress);
          await MTG.CatalogTransfer.finish(completeCatalog(true), progress);
        } else {
          MTG.finishOracleCatalogCompletion();
        }
      } catch (error) {
        if (error.catalogRetry) catalogCompletion = null;
        announceCatalog('error', {retry:!!error.catalogRetry});
        throw error;
      } finally {
        completingCatalog = false;
      }
      announceCatalog('complete');
      return true;
    });
    return catalogCompletion;
  };

  MTG.applyOracleBatches = function (rawDB) {
    if (!rawDB || !rawDB.cards) throw new Error('Oracle batches need MTG raw card data.');
    const applied = new Set(rawDB.oracleBatches || []);
    for (const batch of batches) {
      for (const entry of batch.cards) {
        const raw = entry.raw;
        const existing = rawDB.cards[raw.name];
        if (existing) {
          if (existing._oracleId === entry.oracleId) continue;
          throw new Error(`${batch.id}: ${raw.name} collides with an existing raw definition.`);
        }
        rawDB.cards[raw.name] = Object.assign({}, raw, {
          _oracleBatch: batch.id,
          _oracleId: entry.oracleId,
          _scryfallId: entry.scryfallId,
        });
      }
      applied.add(batch.id);
    }
    rawDB.oracleBatches = [...applied];
    return rawDB;
  };

  function typeLine(raw) {
    const left = [...(raw.super || []), ...(raw.types || [])].join(' ');
    return `${left}${(raw.subtypes || []).length ? ` — ${raw.subtypes.join(' ')}` : ''}`;
  }

  function* buildCatalogRows(cards, defs, incremental) {
    const total = incremental ? Object.keys(cards).length : 0;
    if (incremental) yield ['index', 0, total];
    const imported = new Map();
    for (const batch of batches) {
      for (const entry of batch.cards) imported.set(entry.raw.name, { batch, entry });
    }
    // Legacy raw data also contains cards from decks that are deliberately not
    // exposed by the current client. Those definitions are useful to active
    // deck scripts, but their mere presence is not proof that an arbitrary
    // imported deck can safely use them. Only cards exercised by an active
    // built-in deck, a certified Oracle batch, or an individually reviewed
    // native cohort with executable coverage are importable.
    const activeDeckCards = new Set();
    // All 137 previews in the original Star Trek intake were checked against
    // Scryfall by printing and Oracle ID on 2026-12-20. Keep the October
    // snapshot intact and update only those cards in the released precons.
    const releasedStarTrek = new Set();
    for (const deck of Object.values(MTG.DECKS || {})) {
      for (const row of deck && deck.cards || []) {
        if (row && row.name) activeDeckCards.add(row.name);
        if (row?.name && deck.set === 'TRC' && deck.releaseDate === '2026-11-13') releasedStarTrek.add(row.name);
      }
    }

    const catalog = {};
    let count = 0;
    for (const [name, raw] of Object.entries(cards)) {
      const found = imported.get(name);
      const def = defs && defs[name];
      const reviewed = MTG.REVIEWED_LEGACY_IMPORTS?.[name];
      if (reviewed && (!def || !MTG.SCRIPTS[name] || !reviewed.oracleId || !reviewed.sourceSha256)) {
        throw new Error(name + ': incomplete native import review');
      }
      const metadata = found ? found.entry.catalog || {} : {};
      const formerPreview = raw._commanderLegality === 'not_legal' && raw._releasedAt === '2026-11-13' && releasedStarTrek.has(name);
      catalog[name] = Object.assign({
        name,
        oracleId: raw._oracleId || null,
        scryfallId: raw._scryfallId || null,
        manaCost: raw.cost || '',
        typeLine: metadata.typeLine || typeLine(raw),
        oracleText: raw.oracle || '',
        colorIdentity: metadata.colorIdentity || (MTG.cardColorIdentity && def ? MTG.cardColorIdentity(def) : raw._ci || []),
        keywords: metadata.keywords || [],
        commanderLegality: metadata.commanderLegality || (formerPreview ? 'legal' : raw._commanderLegality) || null,
        set: metadata.set || null,
        setName: metadata.setName || null,
        collectorNumber: metadata.collectorNumber || null,
        rarity: metadata.rarity || null,
        releasedAt: metadata.releasedAt || raw._releasedAt || null,
        engineStatus: found ? 'certified' : 'certified-legacy',
        deckImportEligible: !!found || activeDeckCards.has(name) || !!reviewed,
        legacyImportReview: reviewed?.review || null,
        engineBatch: found ? found.batch.id : null,
        semanticClass: found ? found.entry.semanticClass : 'manual',
        implementedKeywords: found ? (found.entry.implementedKeywords || []).slice() : [],
        oracleContracts: found ? (found.entry.oracleContracts || []).slice() : [],
        implementationKinds: found ? (found.entry.implementation || []).map(operation => operation.kind) : [],
      }, metadata);
      if (incremental && ++count % 1024 === 0) yield ['index', count, total];
    }
    if (incremental) yield ['index', total, total];
    return catalog;
  }
  MTG.buildCardCatalog = function (rawDB, defs) {
    const catalog = buildCatalogRows(rawDB.cards || {}, defs, false).next().value;
    MTG.CARD_CATALOG = catalog;
    return catalog;
  };
  MTG.OracleV8PredefinedTokens?.initialize({inline:genericInlineToken});
  v20.helpers={genericAmount,genericCount,genericCondition,genericTargetSpec,genericTargetSpecs,prepareGenericDivisions,
    genericEffectSubjects,genericInlineToken,runGenericEffect,runGenericEffects,oracleDamageSource,
    compileGenericAbility,compileGenericMana,compileGenericTrigger,compileGenericStatic,
    compileSpell,compileOracleScript,sameBattlefieldSource};
  MTG.oracleNextUntapV12=(game,card,player)=>game.untilEffects.some(effect=>effect.kind==='oracleNextUntapV12'&&effect.player===player&&card.ctrl===player&&effect.filters.some(filter=>genericTargetSpec(filter,[],0).filter(game,card,player,null)));
  const previousCanBlockV12=MTG.Game.prototype.canBlock;
  MTG.oracleCantRegenerateV15=(game,card)=>card.zone==='battlefield'&&card.meta?.oracleNoRegenTurnV15===game.turnNo&&card.meta.oracleNoRegenVersionV15===card.zoneVersion;
  MTG.oracleForbidRegenerationV15=(game,card)=>{if(card?.zone==='battlefield'&&card.is('Creature')){card.meta.oracleNoRegenTurnV15=game.turnNo;card.meta.oracleNoRegenVersionV15=card.zoneVersion;}};
  MTG.oracleLandwalkActiveV15=(attacker,blocker,keyword)=>attacker.kw(keyword)&&![...(attacker.cur?.oracleIgnoredLandwalkV15||[]),...(blocker.cur?.oracleBlockLandwalkV15||[])].some(ignored=>ignored==='all'||ignored===keyword);
  MTG.Game.prototype.canBlock=function(blocker,attacker){
    const player=attacker.attacking instanceof MTG.Player?attacker.attacking:attacker.attacking?.ctrl;
    const walk=keyword=>MTG.oracleLandwalkActiveV15(attacker,blocker,keyword);
    // A pair's landwalk permissions do not depend on which land is checked.
    // Most attackers have none, so avoid scanning the defender's whole board.
    if(player){
      const desert=walk('desertwalk'),artifact=walk('artifact landwalk'),snow=walk('snow landwalk');
      const types=['Plains','Island','Swamp','Mountain','Forest'].filter(type=>walk('snow '+type.toLowerCase()+'walk'));
      if((desert||artifact||snow||types.length)&&this.lands(player).some(land=>
        desert&&land.hasSub('Desert')||artifact&&land.is('Artifact')||
        land.cur?.super?.includes('Snow')&&(snow||types.some(type=>land.hasSub(type)))))return false;
    }
    return previousCanBlockV12.call(this,blocker,attacker);
  };
})();
