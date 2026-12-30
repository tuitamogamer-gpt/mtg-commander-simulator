import { layout, lesson, href, action, mini, links, escape as e, origin, previewFile } from './field-layout.mjs';
import { terms } from './field-terms.mjs';
import { method } from './field-study.mjs';

const key = word => word.toLowerCase().replaceAll(' ','-');
const beginners = '/learn/best-commander-precons-for-beginners/';
const test = '/learn/playtest-commander-deck-online/';
const timing = '/learn/when-to-cast-removal/';
const bots = '/learn/commander-simulator-with-ai-opponents/';
const glossary = '/learn/glossary/';
const side = rows => rows.map(row=>mini(...row)).join('\n');
const section = (heading,body)=>'<section><h2>'+e(heading)+'</h2>'+body+'</section>';
function article(add,path,title,tag,intro,html,rows,foot) {
  const url=origin+path;
  add(layout({path,title,description:intro,crumb:tag,
    pageData:{mainEntity:{'@id':url+'#article'}},
    extra:[{'@type':'Article','@id':url+'#article',headline:title,description:intro,mainEntityOfPage:url,
      image:origin+previewFile(path),author:{'@type':'Organization',name:'MTG Pod',url:origin+'/'}}],
    body:lesson({title,tag,intro,html,aside:side(rows),foot:links(foot)})}));
}
export function learnPages(add,{decks,sample}) {
  const find = slug=>decks.find(x=>x.slug===slug);
  const dragons=find('draconic-destruction'), tokens=find('token-triumph'), flight=find('first-flight');
  const topics = [
    [beginners,'Best Commander precons for beginners','Choose between Dragons, tokens and flying creatures. Play the opening seven for each.',dragons.art],
    ['/guides/how-to-play/','Play your first turn','Try the exact land and artifact sequence from the video.','/guides/images/how-to-play-tile.jpg'],
    [glossary,'MTG rules glossary','From commander tax to double strike, with examples you can use at the table.',tokens.art],
    [test,'How to playtest your Commander deck online','Diagnose a slow start, change one card and retest the same list.','/guides/images/import-deck-tile.jpg'],
    [timing,'When to cast removal','Three windows to consider before you spend your only answer.',flight.art],
    [bots,'Commander simulator with AI opponents','Set up a repeatable four-seat experiment and interpret small samples.','/guides/images/commander-vs-ai-tile.jpg'],
  ];
  if (sample) topics.push(['/learn/commander-game-length/','How long is a Commander game against AI?','Explore the turn counts from 900 games and find your deck’s group.',decks[3].art]);
  add(layout({path:'/learn/',title:'Learn Commander – From Your First Turn to Playtesting',kind:'CollectionPage',crumb:'Learn',
    description:'Start with a Commander precon, practice a single turn or fine-tune a deck. Learn the rules with playable examples, short videos and a glossary.',
    body:`<header class="intro"><span class="eyebrow">The practice room</span><h1>One decision <em>at a time</em></h1>
    <p class="lead">Pick something you want to do better. Each lesson gives you a decision you can try at the table.</p></header>
    <div class="split"><div>${side(topics.slice(0,3))}</div><div>${side(topics.slice(3))}</div></div>
    ${links([['/guides/','All player guides'],['/videos/','Video lessons'],['/challenges/','Daily challenges'],['/tools/','Deck Doctor']])}`}));
  const defUrl=word=>origin+glossary+'#'+key(word);
  add(layout({path:glossary,title:'MTG Rules Glossary for Commander Players',crumb:'Rules glossary',
    description:'Look up 24 common Magic terms with Commander examples. Check double strike, priority, commander damage, mulligans, color identity, mana rocks and more.',
    pageData:{mainEntity:{'@id':origin+glossary+'#terms'}},
    extra:[{'@type':'DefinedTermSet','@id':origin+glossary+'#terms',name:'MTG rules glossary',hasDefinedTerm:terms.map(([name,description])=>({
      '@type':'DefinedTerm',name,description,url:defUrl(name),
    }))}],
    body:lesson({tag:'Quick reference',title:'MTG rules glossary',intro:'Twenty-four table terms in plain English. Use the short links to share a definition with your pod.',
      html:`<nav class="gloss-nav" aria-label="Jump to a term">${terms.map(([word])=>href('#'+key(word),word)).join('')}</nav>
      <dl class="gloss">${terms.map(([word,detail])=>`<dt id="${key(word)}">${href('#'+key(word),word)}</dt><dd>${e(detail)}</dd>`).join('\n')}</dl>
      <p class="note">These examples simplify edge cases. Check the ${href('https://magic.wizards.com/en/formats/commander','official Commander overview')} and ${href('https://magic.wizards.com/en/rules','Magic rules')} for current wording. Individual cards can change how a rule works.</p>`,
      aside:side([['/guides/priority-and-stack/','See the stack in action','Practice the order of responses.'],['/videos/one-block/','Watch one block','Compare the two boards after combat.'],['/tools/mulligan-trainer/','Practice a mulligan','Deal seven cards and check the mana.']])})}));
  const picks = [
    [dragons,'I like big attacks','Start with a basic land and Sol Ring. Use the Ring for Arcane Signet. Now ask which land you can afford to have enter tapped next turn.','How soon can you cast a Dragon and still have mana for an answer?'],
    [tokens,'I want something to do early','Blossoming Sands enters tapped, so try it first. Command Tower and Forest then leave both colors available on turn two. Emmara rewards tapping, even when the tap pays for convoke.','Count how many attackers you can lose and still keep pressure on a second player.'],
    [flight,'I like choosing when to attack','Island and Plains set up Talisman of Progress. Empyrean Eagle rewards your other flying creatures. Watch for opponents who spend their last flying blocker on an attack.','Pick one opponent you can attack while keeping a blocker for someone else.'],
  ];
  article(add,beginners,'Best Commander Precons for Beginners','First deck',
    'Choose a starter deck by the decisions you enjoy. Compare Draconic Destruction, Token Triumph and First Flight, then play a specific opening hand with each.',
    `<p>My first pick is Draconic Destruction if you want a clear goal. For more practice managing a crowded battlefield, start with Token Triumph. For patient attacks, try First Flight. All three use two colors and have straightforward ways to win through combat.</p>
    ${picks.map(([d,choice,detail,goal])=>section(choice+' · '+d.name,`<p><b>${e(d.leaders[0])}</b> leads a list with ${d.stats.lands} lands. ${e(detail)}</p>
    <p class="callout"><b>First game goal</b> ${e(goal)}</p><div class="actions">${action(d.play,'Try the opening') + href(d.url,'Read the deck guide')}</div>`)).join('')}
    ${section('How to choose after one game','<p>Ignore the winner for now. Try one more hand. Can you explain which two spells you want to play first, and which one you are saving for later? Pick the deck where that answer comes most naturally.</p>')}`,
    picks.map(([d])=>[d.url,d.name,d.leaders.join(' + '),d.art]),
    [['/compare/','Compare the lists'],['/tools/mulligan-trainer/','Deal another seven'],['/guides/how-to-play/','Play the first turn']]);
  article(add,test,'How to Playtest Your Commander Deck Online','Playtesting',
    'Run a ten-hand test, identify a bottleneck, then change one card. Use this repeatable exercise to check your Commander deck before the next game night.',
    `<p>Start with a question you can answer before anyone wins. For example, can your deck cast a useful spell by the end of your own second turn?</p>
    ${section('1. Check the list',`<p>Export the deck as text with separate Commander and Deck sections. Paste it into ${href('/tools/','Deck Doctor')}. Fix missing names and counts before testing. Keep a copy of your original export so you can restore it later.</p>
    <p>Check the two-mana spells individually. A removal spell with no target may be worth holding. Mark it separately from a creature or a mana rock you would cast immediately.</p>`)}
    ${section('2. Deal ten opening hands',`<p>Use the ${href('/tools/mulligan-trainer/','Mulligan Trainer')}. For each deal, write down the land you play first and the mana it leaves available. Decide before you reveal the next cards.</p>
    <p class="callout"><b>Sample entry</b> Two lands. One enters tapped. My only early spell needs two white mana. I would take the free mulligan.</p>
    <p>Count missed starts in three separate groups. Did you lack lands, lack a specific color, or have nothing cheap to cast? Ten hands can flag a problem worth investigating. They give only a rough frequency.</p>`)}
    ${section('3. Make one change',`<p>If you often have enough lands but lack a color, try replacing one land with a legal source of that color. If you are flooding out, check how many of your late draws can find more spells. Change one slot and label the new list B.</p>
    <p>For a numerical check, compare the odds of drawing two or more sources in nine cards with 18 sources and then 19. Use a library of 99 for one commander. The calculator treats each source as equally usable, so check tapped lands separately.</p>${action('/tools/draw-probability/','Try the calculation')}`)}
    ${section('4. Put the change under pressure',`<p>Play both versions against the same opponents. Record the turn of your first meaningful spell, your first missed land drop and the first turn you had to choose between advancing and answering a threat. Keep the version that better solves your original problem.</p>
    <p>For full games, ${href('/guides/import-deck/','import a separate copy')} and choose Play without saving to protect your ongoing game. For repeated AI games, paste the variants into Deck Benchmark one at a time.</p>`)}`,
    [['/videos/import-deck/','From text to a legal list','Watch the import workflow.'],[bots,'Read a benchmark','Repeat the same table and interpret the result.'],['/tools/mana-base-calculator/','Check your sources','See how often you hit the third land.']],
    [['/tools/benchmark/','Run the test'],['/tools/commander-power-level/','Check consistency']]);

  article(add,timing,'When to Cast Removal in Commander','Advanced play',
    'Practice timing your only removal spell against Atarka, World Render. Compare the consequences of acting before combat, after attackers and after blocks.',
    `<p>Atarka and another Dragon have been under an opponent’s control since their last turn. Both can attack. You have one instant that can destroy either Dragon. Assume no protection, replacement effects or other combat abilities.</p>
    ${section('Before attackers',`<p>If you want to prevent both double strike triggers, use your removal on Atarka in the beginning of combat step before attackers are declared. You lose the chance to see who the Dragons were headed for.</p>
    <p>There is no priority window halfway through declaring attackers. When you get priority after attackers are declared, the attack triggers are already on the stack.</p>`)}
    ${section('After attackers',`<p>Both Dragons attack you. Atarka triggers for each. Destroying Atarka now takes one attacker away. The other Dragon can still gain double strike from the trigger already on the stack.</p>
    <details><summary>What if only the other Dragon attacked you?</summary><p>If that hit would be lethal, removing your attacker can save you. Removing Atarka would leave the relevant trigger and attacker in place.</p></details>`)}
    ${section('After blocks',`<p>If you need to see which blockers survive an opposing trick, you can wait until after blocks. Do act before first strike damage if the first hit could kill you. Once damage is dealt, destroying a creature cannot undo that hit.</p>
    <p class="callout"><b>Try this at the table</b> Before you pass, finish the sentence “If I wait, I learn ___, but I give up ___.” If the second blank is the only way to survive, act now.</p>
    <p>See the ${href('https://magic.wizards.com/en/rules','official rules')} for priority, triggered abilities and combat steps. The simulator may simplify some interactions.</p>`)}`,
    [[dragons.url,'Study the attacker','Atarka, World Render and the Dragon deck.',dragons.art],['/guides/priority-and-stack/','Practice holding priority','See a stack resolve one object at a time.'],['/guides/combat/','Plan a block','Compare life totals and surviving creatures.']],
    [[glossary+'#double-strike','Double strike'],['/videos/one-block/','Watch one block'],[dragons.play,'Play the Dragon deck']]);

  article(add,bots,'Commander Simulator With AI Opponents','Four-seat testing',
    'Run a four-player AI match with a repeatable seed, read the win-rate interval and test a different pod. Then take a seat and try the opening yourself.',
    `<p>You have two ways to practice. Take the first seat in ${href('/guides/commander-vs-ai/','Solo')} to practice choices, or let four bots play in Deck Benchmark to compare outcomes across several games.</p>
    ${section('Reproduce one match',`<ol><li>Open Deck Benchmark and choose <b>Draconic Destruction</b>.</li><li>Seat First Flight, Grave Danger and Token Triumph in that order.</li><li>Set Games to 1 and First seed to <b>1509</b>. Start the simulation.</li></ol>
    ${action('/tools/benchmark/?deck=draconic-destruction&rival=first-flight&second=grave-danger&third=token-triumph&games=1&seed=1509','Set up the table')}
    <details><summary>Check the reference result</summary><p>In the tested build, Draconic Destruction won on table turn 40. That count advances each time a player takes a turn. A rules or AI update may change the result.</p></details>`)}
    ${method(sample,decks)}
    ${section('What can you infer?',`<p>A win in one game says the list can win this matchup. It tells you very little about how often. Set Games to 10 and look at the range next to the win rate. If the interval is wide, plausible outcomes still vary a lot.</p>
    <p>Run the same first seed to reproduce a result. Use a new seed outside the last range when adding games to a sample. Repeating the same ten seeds with the same setup gives you the same evidence twice.</p>`)}
    ${section('Test a specific weakness',`<p>Replace one opposing deck with a token strategy such as ${href('/decks/quantum-quandrix/','Quantum Quandrix')}. Keep the other seats and seed range fixed. See whether games end sooner or a different opponent wins. Swapping a deck changes the sequence of decisions, so the games can diverge early.</p>
    <p>Finally, play a hand yourself. A human can negotiate with friends, hold an answer or take a risk that a balanced bot rarely takes. Bring those observations to the next pod.</p>${action(dragons.play,'Take the first seat')}`)}`,
    [['/tools/benchmark/','AI vs AI','Run a fresh sample in your browser.'],['/compare/','Compare the curves','Look at the cost of early plays.'],[test,'Test a deck change','Compare two versions of a list.']],
    [['/guides/commander-vs-ai/','Solo difficulty and styles'],['/decks/','Pick a different deck']]);
}
