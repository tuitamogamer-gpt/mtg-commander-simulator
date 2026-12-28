// Exhaust every possible blocking arrangement in each teaching position.
// We start after attackers have been declared, with no spells or pending
// triggers. No rules engine or live game is needed in the public practice UI.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadStartupEngine} from '../tests/helpers/load-engine.mjs';

const positions = [
  {
    title:'Open skies', life:3,
    attackers:['Tower Gargoyle','Burnished Hart','Sun Titan'],
    guards:['Wall of Omens','Jaspera Sentinel'],
    hint:'Only one of your blockers can reach the sky.',
    lesson:'Jaspera Sentinel can block the flyer. The wall stops all six from Sun Titan, even though it dies. Two damage gets through.',
  },
  {
    title:'Heavy footsteps', life:5,
    attackers:['Wood Elves','Carnage Tyrant','Thragtusk'],
    guards:['Wall of Blossoms','Wood Elves'],
    hint:'Save the higher toughness for trample.',
    lesson:'The wall absorbs four of the Tyrant’s seven damage. One Elf can stop all five from Thragtusk. The other Elf gets through for one.',
  },
  {
    title:'Strength in numbers', life:4,
    attackers:['Tower Gargoyle','Locthwain Lancer','Burnished Hart'],
    guards:['Wood Elves','Segovian Angel','Wall of Blossoms'],
    hint:'A creature with menace needs at least two blockers or none.',
    lesson:'The Angel takes the flying Gargoyle. Pair the wall and the Elves against the Lancer’s menace. The Hart gets through for two.',
  },
  {
    title:'Before the second hit', life:2,
    attackers:['Sun Titan','Gisela, the Broken Blade','Knight of the White Orchid'],
    guards:['Jaspera Sentinel','Wurmcoil Engine'],
    hint:'You have to reach regular damage before lifelink can help.',
    lesson:'The Sentinel blocks Gisela. Wurmcoil Engine survives the Knight’s first strike, then gains six life at the same time Sun Titan deals six.',
  },
  {
    title:'One drop of venom', life:4, poison:9,
    attackers:['Ichor Rats','Thragtusk','Plague Stinger'],
    guards:['Tower Gargoyle','Leyline Prowler'],
    hint:'One more poison counter ends the game. Both infect creatures must be stopped.',
    lesson:'The Gargoyle catches Plague Stinger. The Prowler blocks Ichor Rats and gains two life in the same damage step as Thragtusk’s five.',
  },
  {
    title:'A second clock', life:5, commander:2, damage:17,
    attackers:['Solemn Recruit','Sun Titan','Gisela, the Broken Blade'],
    guards:['Silklash Spider','Wall of Omens'],
    hint:'One attacker can eliminate you while you still have life.',
    lesson:'The Spider keeps Gisela from dealing her 21st point of commander damage. The wall stops Sun Titan, leaving only the Recruit’s two hits of two.',
  },
  {
    title:'No margin', life:1,
    attackers:['Tower Gargoyle','Sun Titan','Shadowmage Infiltrator'],
    guards:['Wall of Omens','Burnished Hart','Jaspera Sentinel'],
    hint:'Only a black or artifact creature can block fear. Burnished Hart is an artifact.',
    lesson:'The artifact Hart answers fear, the Sentinel answers flying and the wall stops Sun Titan. Every point of damage is blocked.',
  },
  {
    title:'A wall of wings', life:4, commander:0, damage:17,
    attackers:['Zetalpa, Primal Dawn','Rampaging Baloths','Thragtusk'],
    guards:['Jaspera Sentinel','Wall of Omens','Silklash Spider'],
    hint:'Zetalpa has flying, trample and double strike. Marked damage remains between hits.',
    lesson:'The Spider takes four, then three more from Zetalpa. One damage tramples over. The wall absorbs four from the Baloths and the Sentinel stops Thragtusk.',
  },
];

function battlefield(M, position) {
  const g = new M.Game({seed:90526,paced:false});
  g.pace=async()=>{};
  const controller = {decide:async (_g,q)=>{
    if (q.type==='chooseCards') return q.from.slice(0,q.min||0);
    if (q.type==='chooseTargets') return q.candidates.slice(0,q.min||0);
    if (q.type==='chooseOption') return q.options[0]?.key;
    if (q.type==='orderTriggers') return q.triggers;
    return null;
  }};
  const enemy=g.addPlayer('Rival',{name:'Attack'},controller,false);
  const you=g.addPlayer('You',{name:'Defense'},controller,false);
  g.turnPlayer=enemy;g.turnNo=7;g.phase='combat';g.step='blockers';
  const put = (name,owner)=>{
    assert.ok(M.DEFS[name],'Missing card '+name);
    const card=new M.CardInst(M.DEFS[name],owner);
    card.zone='battlefield';card.sick=false;g.battlefield.push(card);
    return card;
  };
  const attackers=position.attackers.map(name=>put(name,enemy));
  const guards=position.guards.map(name=>put(name,you));
  you.life=position.life;you.poison=position.poison||0;
  const leader=attackers[position.commander];
  if (leader) {
    assert.ok(leader.def.super.includes('Legendary'));
    leader.commander=true;enemy.commanders=[leader];you.commanderDamage[leader.iid]=position.damage;
  }
  for (const card of attackers) {
    card.attacking=you;card.blockedBy=[];card.wasBlocked=false;
  }
  g.combat={attackers};g.recalc();
  for (const card of attackers) card.tapped=!card.kw('vigilance');
  return {g,you,enemy,attackers,guards,leader};
}

function describe(M, card) {
  const path=M.CARD_IMAGE_PATHS[card.name];
  assert.ok(/^\.\/assets\/cards\/[a-z0-9-]+\.webp$/.test(path) && existsSync(new URL('../'+path,import.meta.url)),card.name);
  const keywords=['flying','reach','menace','fear','first strike','double strike','trample','infect','lifelink','deathtouch','indestructible'];
  const tags=keywords.filter(k=>card.kw(k));
  if (card.is('Artifact')) tags.push('artifact');
  return {name:card.name,image:path,stats:card.power+'/'+card.toughness,tags};
}

export async function generateFormations(M) {
  const puzzles=[];
  for (const spec of positions) {
    const template=battlefield(M,spec);
    const {g,attackers,guards}=template;
    const legal=guards.map(b=>attackers.map(a=>g.canBlock(b,a)));
    const minimum=attackers.map(a=>g.blockerBounds(a).min);
    const first=attackers.concat(guards).some(c=>c.kw('first strike')||c.kw('double strike'));
    const results={};
    let solutions=0;
    // Each digit names the target of one blocker. 0 stays back, 1–3 are
    // attackers from left to right. Menace is checked on the entire group.
    for (let n=0;n<4**guards.length;n++) {
      const key=n.toString(4).padStart(guards.length,'0');
      const plan=[...key].map(Number);
      const rows=plan.flatMap((target,i)=>target?[{blocker:guards[i],attacker:attackers[target-1]}]:[]);
      const allowed=plan.every((target,i)=>!target||legal[i][target-1]) &&
        minimum.every((min,i)=>!plan.includes(i+1)||plan.filter(x=>x===i+1).length>=min);
      assert.equal(allowed,g.blockDeclarationLegal(attackers,rows),spec.title+' '+key);
      if (!allowed) continue;
      const f=battlefield(M,spec);
      plan.forEach((target,i)=>{
        if (!target) return;
        const b=f.guards[i], a=f.attackers[target-1];
        b.blocking=a.iid;a.wasBlocked=true;a.blockedBy.push(b);
      });
      const steps=[];
      for (const kind of first?['first','normal']:['normal']) {
        f.g.step=kind==='first'?'firstStrike':'damage';
        await f.g.combatDamage(f.enemy,kind);
        steps.push([f.you.life, f.you.poison||0, f.leader ? f.you.commanderDamage[f.leader.iid]||0 : 0]);
        if (f.g.gameOver || f.you.lost) break;
      }
      const survived=!f.you.lost;
      const [life,poison,damage]=steps.at(-1);
      assert.equal(survived,life>0 && poison<10 && damage<21,spec.title+' '+key);
      if (survived) solutions++;
      results[key]=steps;
    }
    const puzzle={...spec,attackers:attackers.map(c=>describe(M,c)),guards:guards.map(c=>describe(M,c)),
      first,legal,minimum,results};
    puzzles.push(puzzle);
    if (process.argv.includes('--report')) console.log(spec.title,'legal',Object.keys(results).length,'surviving',solutions,
      Object.entries(results).filter(([,s])=>{const [l,p,d]=s.at(-1);return l>0&&p<10&&d<21;}));
    assert.equal(solutions,1,spec.title+' must have exactly one surviving formation');
  }
  return {version:1,puzzles};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {MTG}=loadStartupEngine();
  const data=await generateFormations(MTG);
  const text=JSON.stringify(data)+'\n';
  const file=new URL('../assets/menu/formations.json',import.meta.url);
  if (process.argv.includes('--check')) assert.equal(readFileSync(file,'utf8').replaceAll('\r\n','\n'),text);
  else writeFileSync(file,text);
  const counts=data.puzzles.reduce((v,p)=>[v[0]+4**p.guards.length,v[1]+Object.keys(p.results).length],[0,0]);
  console.log(data.puzzles.length+' positions · '+counts[0]+' arrangements · '+counts[1]+' legal · '+Buffer.byteLength(text)+' bytes');
}
