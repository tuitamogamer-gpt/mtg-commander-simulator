// Keep one comparison local to the current declaration. This view never
// answers the question on the player's behalf, including at Live tables.
const pins = new WeakMap();
const sheets = new WeakMap();
const node = (tag, cls, label) => {
  const el = document.createElement(tag);
  el.className = cls;
  if (label !== undefined) el.textContent = label;
  return el;
};
const button = (code, label, run) => {
  const el = node('button', 'df-' + code, label);
  el.type = 'button';
  el.onclick = run;
  return el;
};
const nameOf = card => card.faceDown ? 'Face-down creature' : card.name;
const links = pd => new Map([...pd.assigns].map(([card, list]) => [card, Array.isArray(list) ? list.slice() : list]));
const keyOf = assignments => assignments.map(row => row.blocker.iid + '/' + row.attacker.iid).join(',');
const current = (ui, pd, q) => ui.pending === pd && pd.q === q && q.type === 'blockers';
const loss = plan => !plan.lethal ? '' : plan.life <= 0 ? 'Life total' : plan.poison >= 10 ? 'Poison' : 'Commander damage';

function activePin(pd) {
  const pin = pins.get(pd);
  if (pin && (pin.question !== pd.q || pin.cards.some(({card, version}) =>
    card.zone !== 'battlefield' || version !== card.zoneVersion ||
    !pd.q.attackers.includes(card) && !pd.q.potential.includes(card)))) pins.delete(pd);
  return pins.get(pd);
}

function summary(record, pinned, wide) {
  const plan = record.plan;
  const item = node('section', 'df-summary');
  if (pinned) item.classList.add('is-pinned');
  item.dataset.lethal = String(plan.lethal);
  const label = node('div', 'df-plan-name');
  label.append(node('strong', '', pinned ? 'Pinned plan' : 'Current plan'),
    node('span', '', plan.lethal ? loss(plan) + ' · lethal' : record.count + (record.count === 1 ? ' block' : ' blocks')));
  item.append(label);
  const stats = node('dl', 'df-stats');
  const field = (label, value, warning, before, help) => {
    const stat = node('div', warning ? 'at-risk' : '');
    const n = node('dd','');
    if (before !== undefined && before !== value) n.append(node('small','',before + ' → '));
    n.append(node('b','',value));
    const title = node('dt','',label);
    if (help) {
      title.title = help;
      title.setAttribute('aria-label', help);
    }
    stat.append(title, n);
    stats.append(stat);
  };
  field('Life', plan.life, plan.life <= 0, plan.before.life);
  field('Poison', plan.poison, plan.poison >= 10);
  if (wide) field(plan.partners ? 'Team CMD' : 'Top CMD', plan.commander, plan.commander >= 21, undefined,
    plan.partners ? 'Highest combined partner damage, house rule' : 'Highest damage from a single commander');
  field('Lost', plan.lost.length, false, undefined, 'Blockers lost');
  item.append(stats);
  const notes = node('div','df-sums');
  notes.append(node('span','',plan.damage+' damage'));
  if (plan.gain) notes.append(node('span','', plan.gain+' life gained'));
  notes.append(node('span','', plan.killed.length + (plan.killed.length===1 ? ' attacker lost' : ' attackers lost')));
  item.append(notes);
  return item;
}

function lane(attacker, current, pin, defender, select) {
  const route = node('article','df-lane');
  const art = button('art','', select);
  art.title = 'Change blocks for ' + nameOf(attacker);
  art.setAttribute('aria-label',art.title);
  art.dataset.stats = attacker.power + '/' + attacker.toughness;
  art.innerHTML = globalThis.MTG.cardArtHTML(attacker);
  const body = node('div','df-pair');
  const detail = node('header','df-unit');
  const where = attacker.attacking;
  const defending = where?.iid != null ? nameOf(where) : defender;
  detail.append(node('b','',nameOf(attacker)), node('span','',attacker.power+'/'+attacker.toughness+' → '+defending));
  body.append(detail);
  const assignment = (record, saved) => {
    const row = record.plan.rows[attacker.iid];
    const guards = record.guards.get(attacker) || [];
    const line = node('div','df-assigned' + (saved ? ' is-pinned' : ''));
    if (pin) line.append(node('small','',saved ? 'Pinned' : 'Current'));
    const tasks = node('div','df-guards');
    if (guards.length) for (const guard of guards) {
      const lost = record.plan.lost.includes(guard.iid);
      tasks.append(node('span',lost ? 'is-lost' : '',nameOf(guard) + (lost ? ' · lost' : '')));
    }
    else tasks.append(node('span','is-open','Unblocked'));
    if (record.plan.killed.includes(attacker.iid)) tasks.append(node('span','df-kill','Attacker lost'));
    const output = node('div','df-hit');
    const n = row.first + row.normal;
    const total = node('b',n ? 'has-hit' : '',n+' dmg');
    if (record.plan.steps[0].kind === 'first') {
      output.append(node('small','',row.first+' + '+row.normal+' = '));
    }
    output.append(total);
    if (where?.iid != null && row.player) output.append(node('small','',row.player+' to '+defender));
    line.append(tasks,output);
    body.append(line);
  };
  assignment(current,false);
  if (pin) assignment(pin,true);
  route.append(art,body);
  return route;
}

function recordOf(pd, assignments, plan) {
  const guards = new Map();
  for (const {blocker,attacker} of assignments) {
    if (!guards.has(attacker)) guards.set(attacker, []);
    guards.get(attacker).push(blocker);
  }
  return {plan, count:assignments.length, guards, key:keyOf(assignments), question:pd.q,
    assigns:links(pd), cards:[...pd.q.attackers,...new Set(assignments.map(item=>item.blocker))]
      .map(card => ({card,version:card.zoneVersion}))};
}

function open(ui, game, pd, control, currentPlan) {
  const q = pd.q;
  if (!current(ui,pd,q) || sheets.get(ui)?.dialog.open) return;
  const pin = activePin(pd);
  const same = pin?.key === currentPlan.key;
  const compare = !!pin && !same;
  const plan = currentPlan.plan;
  const defender = plan.defender === ui.me.idx ? 'You' : game.players[plan.defender]?.name || 'Defender';
  const sheet = node('dialog','defense-sheet');
  sheet.setAttribute('aria-labelledby','defense-title');
  sheet.setAttribute('aria-describedby','defense-caveat');
  sheet.dataset.comparing = String(compare);
  const head = node('header','df-head');
  const heading = node('div','');
  const title = node('h2','',compare ? 'Compare blocks' : 'Block forecast');
  title.id = 'defense-title';
  heading.append(node('span','df-eyebrow','TURN '+game.turnNo+'  /  '+defender.toUpperCase()),title);
  const close = button('close','×',()=>sheet.close());
  close.setAttribute('aria-label','Close forecast');
  head.append(heading,close);
  const scroll = node('div','df-scroll');
  scroll.tabIndex = 0;
  const summaries = node('div','df-summaries');
  const cmds = !game.standard && (!!plan.commander || !!pin?.plan.commander || q.attackers.some(a=>a.commander));
  summaries.append(summary(currentPlan,false,cmds));
  if (compare) summaries.append(summary(pin,true,cmds));
  scroll.append(summaries);
  if (compare) {
    const prior = pin.plan;
    const delta = [];
    if (plan.lethal !== prior.lethal) delta.push(plan.lethal ? 'Pinned plan avoids lethal' : 'Current plan avoids lethal');
    const difference = (value, label, smaller = 'less') => {
      if (value) delta.push(Math.abs(value)+' '+(value > 0 ? 'more' : smaller)+' '+label);
    };
    difference(plan.life-prior.life,'life');
    difference(plan.poison-prior.poison,'poison');
    if (cmds) difference(plan.commander-prior.commander,'commander damage');
    const saved = prior.lost.length - plan.lost.length;
    if (saved) delta.push(Math.abs(saved)+' '+(saved > 0 ? 'more' : 'fewer')+' '+(Math.abs(saved)===1 ? 'blocker survives' : 'blockers survive'));
    if (!delta.length) delta.push('Same life, counters and number of surviving blockers');
    scroll.append(node('p','df-delta','Current vs pinned · '+delta.join(' · ')));
  }
  const first = plan.steps[0];
  if (first.kind === 'first') {
    const stages = node('section','df-stages');
    for (const step of plan.steps) {
      const row=node('div','');
      row.append(node('b','',step.kind === 'first' ? 'First strike' : 'Normal damage'),
        node('span','',step.life+' life · '+step.poison+' poison'+(cmds ? ' · '+step.commander+' CMD' : '')));
      stages.append(row);
    }
    if (first === plan.steps.at(-1) && plan.lethal) stages.append(node('div','df-stop','Lethal before normal damage'));
    scroll.append(stages);
  }
  const text = node('p','df-caveat','Estimate from visible cards and current assignments. Spells, triggers, damage prevention and special choices can change the result.');
  text.id='defense-caveat';
  scroll.append(text);
  const legend = node('div','df-legend');
  legend.append(node('h3','','Attackers and blockers'),node('span','',first.kind==='first' ? 'First + normal → target' : 'Damage to target'));
  scroll.append(legend);
  for (const a of q.attackers) scroll.append(lane(a,currentPlan,compare ? pin : null,defender,()=>{
    if (!current(ui,pd,q) || !q.attackers.includes(a)) return sheet.close();
    sheet.close();
    pd.mode = a;
    ui.render();
    const target = document.querySelector(`[data-combat-attacker="${a.iid}"]`);
    target?.scrollIntoView({block:'nearest',inline:'center'});
    target?.focus({preventScroll:true});
  }));

  const footer = node('footer','df-actions');
  const restore = button('restore','Use pinned plan',()=>{
    if (!current(ui,pd,q) || activePin(pd) !== pin) return sheet.close();
    // Swap the two drafts so the player can revisit either one. Undo is
    // handled by the normal combat history, and confirm is still required.
    pins.set(pd,currentPlan);
    pd.assigns = links(pin);
    pd.mode = null;
    pd.blockPending = [];
    sheet.close();
    ui.render();
    document.querySelector('.ct-defense-open')?.focus({preventScroll:true});
  });
  const pinButton = button('pin',same ? 'Unpin plan' : compare ? 'Replace pin' : 'Pin plan',()=>{
    if (!current(ui,pd,q)) return sheet.close();
    if (same) pins.delete(pd);
    else pins.set(pd,currentPlan);
    sheet.close();
    ui.render();
    document.querySelector('.ct-defense-open')?.focus({preventScroll:true});
    ui.toast?.(same ? 'Plan unpinned.' : 'Plan pinned. Change your blocks to compare.');
  });
  const done=button('edit','Edit blocks',()=>sheet.close());
  footer.append(pinButton);
  if (compare) footer.append(restore);
  footer.append(done);
  sheet.append(head,scroll,footer);
  sheet.onkeydown = event => event.stopPropagation();
  sheet.onclose = () => {
    if (sheets.get(ui)?.dialog === sheet) sheets.delete(ui);
    sheet.remove();
    if (control.isConnected) control.focus({preventScroll:true});
  };
  sheets.set(ui,{dialog:sheet,pd,q,key:currentPlan.key});
  document.body.append(sheet);
  sheet.showModal();
  close.focus({preventScroll:true});
}

export function syncDefenseSheet(ui) {
  const sheet=sheets.get(ui);
  if (!sheet) return;
  const {pd,q,key,dialog}=sheet;
  if (!current(ui,pd,q) || keyOf(ui.blockAssignments(pd)) !== key) dialog.close();
}

export function defenseControl(ui, game, pd, legal, assignments) {
  if (!legal || pd.blockPending?.length || !globalThis.MTG.previewDefense) return null;
  const plan = globalThis.MTG.previewDefense(game,pd.q,assignments,ui.me);
  if (!plan?.rows) return null;
  const pin = activePin(pd);
  const compare = pin && pin.key !== keyOf(assignments);
  const name = compare ? 'Compare' : 'Forecast';
  const label = plan.lethal ? 'Lethal' : plan.before.life+' → '+plan.life;
  const control = button('open','',()=>{
    if (ui.pending === pd && control.isConnected) open(ui,game,pd,control,recordOf(pd,assignments,plan));
  });
  control.className = 'ct-defense-open';
  control.dataset.lethal = String(plan.lethal);
  control.dataset.pinned = String(!!pin);
  control.setAttribute('aria-haspopup','dialog');
  control.setAttribute('aria-label',name+' blocks · '+label+' · '+plan.poison+' poison · '+plan.commander+' commander damage');
  const icon=node('span','df-mark');
  icon.setAttribute('aria-hidden','true');
  icon.innerHTML=globalThis.MTG.icon('shield');
  control.append(icon,node('span','',name),node('strong','',label));
  return control;
}
