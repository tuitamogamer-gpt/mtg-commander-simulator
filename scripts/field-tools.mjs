import { escape as e, layout, action, links, mini, href, rule } from './field-layout.mjs';
import { choose } from './field-decks.mjs';

const paths = {
  doctor:'/tools/', trainer:'/tools/mulligan-trainer/', power:'/tools/commander-power-level/',
  benchmark:'/tools/benchmark/', mana:'/tools/mana-base-calculator/', draw:'/tools/draw-probability/',
};
const titles = {doctor:'Deck Doctor',trainer:'Mulligan Trainer',power:'Commander Power Level',benchmark:'Deck Benchmark',mana:'Mana Base Calculator',draw:'Draw Probability'};
const examples = {
  doctor:'Start with a deck or paste your own. Find slow openings, count potential answers and pick one change to test.',
  trainer:'Deal a Commander opening hand, choose Keep or Mulligan, then check your mana and the odds of finding a land.',
  power:'Check nine deck-building signals and see exactly how each contributes to your Commander power estimate.',
  benchmark:'Run four AI pilots in your browser. Compare complete games, win rate and turns against three opponents you choose.',
  mana:'Change your land count and see the chances of a playable opening hand, a third land drop and a specific color on time.',
  draw:'Calculate the chance of drawing a land, one of your answers or a specific card without replacement in a Commander game.',
};
function cardForm(decks, tool) {
  return `<div class="lab-form">
  <p class="lab-loading note" role="status">Loading deck settings… If the controls stay hidden, reload this page.</p>
  <form id="lab" novalidate inert aria-busy="true">
    <div class="filters"><label>Built-in Commander deck<select id="deck" name="deck">${choose(decks,'draconic-destruction')}</select></label>
    ${tool==='benchmark'?'':'<button type="submit" class="action">'+({doctor:'Run Deck Doctor',trainer:'Deal seven',power:'Check power'})[tool]+' →</button>'}</div>
    <details class="paste"><summary>Use my own decklist</summary>
    <p>Paste 100 cards including your commander. Put the commander under a <b>Commander</b> heading and the rest under <b>Deck</b>. Close this section to switch back to the built-in list.</p>
    <label>Decklist<textarea id="custom" rows="7" maxlength="50000" spellcheck="false" autocomplete="off" placeholder="Commander&#10;1 Atarka, World Render&#10;&#10;Deck&#10;1 Sol Ring&#10;1 Arcane Signet&#10;…"></textarea></label>
    <p class="note">The full catalog downloads on first use. Your pasted list stays in this tab. Nothing is added to My Library.</p>
    <div class="actions">${tool==='benchmark'?'':'<button class="action">Use pasted deck</button>'}<button type="button" data-clear>Clear list</button></div></details>
    ${tool==='benchmark'?benchControls(decks):''}
  </form></div>
  <div class="run-status"><p id="lab-note" role="status" aria-live="polite"></p><button id="cancel" hidden>Stop</button></div>
  ${tool==='benchmark' ? `<div class="slow-turn sheet" id="slow-turn" hidden><p id="slow-note" role="status"></p><button type="button" id="wait-longer">Keep running without a time limit</button></div>
  <div class="slow-turn sheet" id="paused-run" hidden>
    <p id="resume-note"></p>
    <div class="actions"><button type="button" id="retry-game" aria-describedby="resume-note"></button>
    <button type="button" id="skip-game" aria-describedby="resume-note">Skip this seed and continue</button></div>
  </div>` : ''}
  <div id="report"></div>`;
}
function benchControls(decks) {
  return `<fieldset class="bench"><legend>Opponents and sample</legend>
    ${['first-flight','grave-danger','token-triumph'].map((n,i)=>'<label>Opponent '+(i+1)+'<select class="rival">'+choose(decks,n)+'</select></label>').join('')}
    <label>Games<select id="games"><option value="1">1 game</option><option value="3" selected>3 games</option><option value="5">5 games</option><option value="10">10 games</option><option value="20">20 games</option></select></label>
    <label>First seed<input id="seed" type="number" min="1" max="99999900" step="1" required value="1509"></label></fieldset>
    <p class="note">Keep this tab open. A complex turn can take minutes or longer. If you stop a series, you can retry the interrupted game or move on to the next seed. Download your results before changing the setup or leaving.</p>
    <div class="actions"><button type="submit" class="action">Start simulation →</button>
    <button type="button" data-table-link>Copy table link</button></div>
    <p role="status" class="note" id="table-link-status"></p>`;
}
const info = {
  doctor:`<h2>Read your diagnosis</h2><p>Start with one problem. If the list is slow, change one expensive card or one tapped land, then compare several opening hands before changing anything else.</p>
    <p>Counts use the actual 100-card list. The role scan reads printed text outside the command zone. Conditional abilities and symmetrical effects may count. Alternative faces, tutors, draw replacements and unusual costs need individual review.</p>`,
  trainer:`<h2>How the redraw works</h2><p>MTG Pod gives the first Commander mulligan free. Each further redraw still shows seven cards, but you put one more on the bottom after keeping. Select the cards in the order you want to draw them if you reach the bottom.</p>
    <p>The trainer uses only this hand and the decklist. The advice checks lands, fixed colored symbols and low-cost spells. It cannot value every combo, modal land, alternate cost or table threat. The next three cards stay hidden until you commit.</p>`,
  power:`<h2>What does the number mean?</h2><p>Start at one and earn one point per check. The nine thresholds describe how consistently the list may develop mana and interact. They are MTG Pod practice targets. This score does not measure combo speed, tutor quality, social agreements or official Commander brackets.</p>
    <p>Two decks with the same number can play very differently. Compare them in a specific pod, inspect the failed checks, then tell your group what the deck actually does.</p>`,
  benchmark:`<h2>What a benchmark measures</h2><p>Four balanced bots play on Normal with shuffled turn order, the default commanders and standard damage tracking. Each game adds one to the starting seed. A table turn means one player’s turn. These games run in a separate worker with no access to your Solo save.</p>
    <p>Win rate uses decisive games only. Skipped games, draws, engine errors, bot fallbacks and games reaching 200 turns are reported separately. Skipping slow games can bias the results. The 95% Wilson interval illustrates uncertainty in a small sample. It cannot account for a bot’s play style or a biased choice of opponents.</p>`,
};
function input(name,label,value,max,min=0) {
  return '<label>'+label+'<input type="number" required id="'+name+'" name="'+name+'" step="1" min="'+min+'" max="'+max+'" value="'+value+'"></label>';
}
function calculator(tool,decks) {
  const mana = tool==='mana';
  return `<div class="split calculators"><form id="calc" class="sheet">
    ${mana?'<label>Start with a deck<select id="deck">'+choose(decks,'draconic-destruction')+'</select></label>':''}
    <div class="fields">${input('size',mana?'Library size':'Unseen cards',mana?99:92,1000,1)}
    ${input('hits',mana?'Land cards':'Cards that count',mana?40:8,1000)}
    ${mana?input('sources','<span id="source-color">Sources of one color</span>',22,1000)+input('symbols','Symbols needed',2,10,1)+input('turn','Target turn',3,90,1)+
      '<label>Draw on turn one<select id="draw-first"><option value="1">Yes</option><option value="0">No</option></select></label>'
      :input('draws','Cards to draw',3,1000)+input('target','At least this many hits',1,1000,1)}
    </div>
    <div class="actions"><button class="action">Calculate</button><button type="reset">Reset</button></div>
    <p class="note">${mana?'Enter only the cards outside your command zone. Count lands that can produce the chosen color.':'Remove known cards first. If your opening seven includes two of ten answers, enter 92 unseen cards and eight remaining answers.'}</p>
    </form>
    <div><div id="math" role="status" aria-live="polite"></div><button id="share-calc" type="button">Copy calculation link</button><p role="status" id="copy-note"></p></div></div>
    <section class="text-block"><h2>How to use the odds</h2>
    <p>${mana?'Two to four lands is a reference range for an opening seven. Seeing enough lands by a turn does not guarantee they enter untapped, produce the right colors together or pay an additional cost. The source count excludes mana rocks.':'Choose a group of cards that all solve the same problem. Count each card once, even if it fits two roles. A card already in your hand cannot be one of the unseen hits.'}</p>
    <p>The calculation samples without replacement using the hypergeometric distribution. It assumes a random library, with no extra draws, searches, mulligans or top-deck manipulation. For example, a single specific card in 99 has a 7 in 99 chance to appear in the first seven, about 7.07%.</p></section>`;
}

export function toolPages(add, {decks}) {
  for (const [tool,path] of Object.entries(paths)) {
    const math = ['mana','draw'].includes(tool);
    const title = ({doctor:'Deck Doctor – MTG Commander Deck Analyzer',trainer:'MTG Commander Mulligan Trainer', power:'Commander Power Level Calculator',
      benchmark:'MTG Deck Benchmark – AI vs AI Commander Games', mana:'MTG Commander Mana Base Calculator', draw:'MTG Draw Probability Calculator'})[tool];
    const deck = decks[31];
    const menu = Object.keys(paths).map(k => '<a href="'+paths[k]+'" data-tool="'+k+'"'+(k===tool?' aria-current="page"':'')+'>'+titles[k]+'</a>').join('');
    add(layout({path, title,description:examples[tool], crumb:titles[tool],script:math?'calculators':'lab',data:{tool},
      body:`<nav class="toolnav" aria-label="Practice tools">${menu}</nav>
      <header class="lab-intro"><span class="eyebrow">Commander tools</span><h1>${titles[tool]}</h1><p class="lead">${examples[tool]}</p></header>
      <noscript><p class="callout">Enable JavaScript to use this tool. You can still read every list and strategy in the <a href="/decks/">deck library</a>.</p></noscript>
      ${math?calculator(tool,decks):cardForm(decks,tool)}
      ${math?'':'<section class="text-block">'+info[tool]+'</section>'}
      ${tool==='doctor'?rule('Next steps','Test your changes')+'<div class="link-grid">'+Object.entries(paths).slice(1).map(([k,url],i)=>mini(url,titles[k],examples[k],decks[[28,29,31,32,30][i]].art)).join('')+'</div>':''}
      ${links([['/decks/','Browse the deck library'],['/learn/playtest-commander-deck-online/','Plan a playtest'],['/guides/import-deck/','Import a list']])}`}));
  }
}
