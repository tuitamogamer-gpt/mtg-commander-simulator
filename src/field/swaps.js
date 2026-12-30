// A single reversible experiment. The names below are checked against the
// bundled catalog and the production importer in tests/field-tools.test.mjs.
const basic = {W:'Plains',U:'Island',B:'Swamp',R:'Mountain',G:'Forest',C:'Wastes'};
const pool = {
  ramp:[
    ['','Mind Stone','Try a two-mana rock you can cash in for a card later. Track the turn you first cast your commander.'],
    ['','Thought Vessel','See whether a second-turn colorless mana source speeds up your first large spell.'],
    ['','Prismatic Lens','Try an extra mana rock and keep the option to filter a color.'],
    ['','Liquimetal Torque','Test whether one more two-mana rock improves a slow opening.'],
  ],
  answers:[
    ['W','Swords to Plowshares','Trade one white mana for an answer to a creature. Its controller can gain life.'],
    ['U','Reality Shift','Check how often exiling a creature is worth giving its controller a new face-down threat.'],
    ['B','Infernal Grasp','Keep two mana open to remove a creature. Track the cost of losing two life.'],
    ['R','Abrade','Compare having an early answer to an artifact or a small creature with keeping another threat.'],
    ['G','Beast Within','Test a flexible instant against a difficult permanent. Allow for the opposing Beast token.'],
    ['W','Path to Exile','Test cheap removal against the cost of helping an opponent find a land.'],
    ['U','Pongify','Try a one-mana answer and account for the replacement Ape token.'],
    ['B','Go for the Throat','Try an instant against nonartifact creatures and mark any targets it misses.'],
    ['R','Chaos Warp','Try an answer to a wider range of permanents. It can put another threat into play.'],
  ],
  draw:[
    ['B',"Night's Whisper",'Try drawing two cards early. Track whether the two life matter.'],
    ['U','Chart a Course','Try this after attacking to keep both cards. Check whether attacking is realistic for this list.'],
    ['G','Harmonize','Test whether drawing three helps you recover after a board wipe.'],
    ['R','Thrill of Possibility','Try turning a spare land into a fresh look at two cards. Your hand size stays the same.'],
    ['W','Welcoming Vampire','Count how often a small creature enters on a separate turn to enable the draw.'],
    ['','Mazemind Tome','Test a colorless way to draw or filter. Track the mana you give up to do it.'],
    ['','Tome of Legends','Track how often your commander enters or attacks to support the draw engine.'],
    ['','Ichor Wellspring','Test a cheap artifact that replaces itself. Look for a way to get value when it leaves play.'],
  ],
};
export const swapPool = Object.values(pool).flat();
export function printingFix(list) {
  if(list.name==='Upgrades Unleashed' && list.library.filter(c=>c.name==='Mossfire Valley').length===2)
    return {out:'Mossfire Valley',add:'Forest',
      why:'The printed list has an extra Mossfire Valley. Replace one copy with a Forest to meet the singleton rule. The built-in opening uses the original list.'};
  return null;
}
export function proposeSwap(list,s) {
  const correction=printingFix(list);
  if(correction)return correction;
  const {library,all,identity}=list;
  const present=new Set(all.map(c=>c.name));
  const protectedNames=new Set([...(list.leaders||[]),...(list.keys||[])]);
  const largest=library.filter(c=>c.mv>=4 && !protectedNames.has(c.name) && !c.flags.includes('ramp'))
    .sort((a,b)=>b.mv-a.mv || a.flags.length-b.flags.length)[0];
  const needs=s.sourceCounts.filter(c=>c.pips && c.sources<12).sort((a,b)=>b.pips/(1+b.sources)-a.pips/(1+a.sources));
  const weak=needs[0] || s.sourceCounts.slice().sort((a,b)=>b.pips/(1+b.sources)-a.pips/(1+a.sources))[0];
  const land=basic[weak?.color || identity[0]];
  if (land && s.lands<35 && largest)return {out:largest.name,add:land,
    why:'Add one basic to protect your third land drop. Compare the odds with one extra land before committing.'};
  let cut = largest;
  if (s.lands>40) {
    const copies=library.filter(c=>Object.values(basic).includes(c.name));
    const spare=copies.filter(c=>c.name!==land && copies.filter(x=>x.name===c.name).length>=4)[0];
    if (spare)cut=spare;
  }
  if(!cut)return null;
  const priority=[];
  if(s.counts.answers<8 || !s.checks[8][2])priority.push('answers');
  if(s.counts.ramp<8 || s.cheapRamp<4)priority.push('ramp');
  if(s.counts.draw<7)priority.push('draw');
  for (const target of new Set([...priority,'ramp','draw','answers'])) {
    const item=pool[target].find(([color,name])=>identity.includes(color) && !present.has(name));
    if(item)return {out:cut.name, add:item[1], why:item[2]};
  }
  return null;
}
export function variant(list,swap) {
  const cards=list.library.map(c=>c.name), i=cards.indexOf(swap.out);
  if(i===-1 || !swap.add)throw Error('Check the proposed swap.');
  cards[i]=swap.add;
  const counts=new Map();
  for(const name of cards)counts.set(name,(counts.get(name)||0)+1);
  return 'Commander\n'+list.leaders.map(c=>'1 '+c).join('\n')+'\n\nDeck\n'+[...counts].map(([name,n])=>n+' '+name).join('\n');
}
