import { layout, action, href, escape as e, cardTile, lesson, links, mini, rule, photo } from './field-layout.mjs';
import { episodeGallery } from './field-clips.mjs';
import { mission } from './field-decks.mjs';

const block=(title,body)=>'<section><h2>'+e(title)+'</h2>'+body+'</section>';
const learn='/learn/best-commander-precons-for-beginners/';
const daily='/?daily=today';
export function communityPages(add,{decks,cards,sample}) {
  const d=decks.find(x=>x.slug==='draconic-destruction');
  const trial=decks.find(x=>x.slug==='token-triumph');
  const board='/challenges/';
  const question=board+'what-would-you-play/';
  const race=board+'can-you-beat-the-ai/';
  add(layout({path:board,title:'Daily Commander Challenges and Weekly Leaderboard',crumb:'Challenges',
    description:'Play the same Commander opening against three AI opponents. Challenge a friend, share a spoiler-free card and try a different deck each week.',
    script:'challenges',kind:'CollectionPage',
    body:`<header class="deck-hero"><div class="deck-copy"><span class="eyebrow" id="today">Daily pod · Resets at midnight UTC</span>
    <h1>Can you beat <em>the AI?</em></h1>
    <p class="lead">One opening for every player. Take a seat, try to win in fewer turns and invite a friend to try the same deal.</p>
    <div class="actions"><a class="action" id="play-daily" href="${daily}">Play today’s pod →</a><button id="invite">Challenge a friend</button></div>
    <p id="local-result" class="note">Your best saved result stays on this browser unless you choose to post it.</p>
    <p id="copied" role="status"></p></div>
    <div class="hero-art">${photo(d.art,'','',true)}<span>Three AI opponents · Normal</span></div></header>
    <section class="text-block" id="scores">${rule('Community · Self-reported','Daily & weekly scores')}
    <div id="score-info"><p>Post a win from today’s saved Daily pod. The fewest table turns wins the day. The weekly board counts winning days from Monday to Sunday UTC, then favors fewer total turns. Equal scores share a rank. Top 20 entries per board.</p>
    <div class="actions"><button id="refresh">Show scores</button><button class="action" id="publish" hidden>Post today’s win</button><button id="erase" hidden>Remove my scores</button></div>
    <p class="note">Posting adds your best winning turn count and a weekly alias. Use this browser to remove your entries for the current week. Practice scores are on the honor system. ${href('/privacy/#scores','How this works')}</p>
    </div><p id="alias" hidden></p><p id="board-status" role="status"></p>
    <div class="split" id="boards"></div></section>
    <section class="text-block">${rule('Try another','From one turn to a full game')}
    <div class="split"><div>${mini(question,'What Would You Play?','Three lands. Only two let you cast both artifacts.',d.art)}
    ${mini(race,'Can You Beat the AI?','A three-game challenge with different win conditions.',trial.art)}</div><div>
    <span class="eyebrow">Precon of the week</span><div data-week>${mini(d.url,d.name,d.guide.theme,d.art)}</div>
    <p class="note">A new deck every Monday UTC. Try its example hand and compare your opening with a friend’s.</p></div></div></section>
    ${links([['/?practice=turns','All turn trials'],['/tools/mulligan-trainer/','Would you keep this hand?'],['/videos/','Watch a lesson']])}`}));
  add(layout({path:question,title:'What Would You Play? A First-Turn Commander Puzzle',crumb:'What would you play?',
    description:'Look at the seven cards, choose your first land and test the sequence in Commander. Can you get both mana artifacts into play on turn one?',
    script:'puzzle',
    body:`<header class="intro"><span class="eyebrow">What Would You Play? / 01</span>
    <h1>Which land <em>goes first?</em></h1><p class="lead">You’re on the play with Draconic Destruction. Get both artifacts onto the battlefield on your first turn using only these cards.</p></header>
    <div class="hand seven">${d.hand.map(n=>cardTile(cards.get(n))).join('')}</div>
    <div class="actions" role="group" aria-label="Choose a land">${['Mountain','Cinder Glade','Forest'].map(n=>'<button aria-pressed="false" data-pick="'+e(n)+'">'+e(n)+'</button>').join('')}</div><p id="answer" role="status"></p>
    <details class="explain"><summary>Reveal the line</summary><p>Either basic land works. Tap it to cast Sol Ring. Tap the Ring for two colorless mana and spend both on Arcane Signet. Cinder Glade would enter tapped because you do not control two basic lands yet.</p></details>
    <div class="actions">${action(d.play,'Test this exact hand')}${href('/videos/which-land/','Watch the answer')}</div>
    ${links([[d.url,'Read the deck guide'],['/tools/mulligan-trainer/','Deal a new hand'],[race,'Beat the AI']])}`}));
  add(layout({path:race,title:'Can You Beat the AI? Three Commander Challenges',crumb:'Beat the AI',
    description:'Try a one-turn Token Triumph puzzle, practice a Dragon opening and take on today’s Commander pod. Compare the same position with a friend.',
    body:lesson({title:'Can you beat the AI?',tag:'Practice series / 01',intro:'Start with one turn. Add a second decision, then see how you handle a full game. Send a friend the same position before you compare choices.',
      html:block('01 · Beat this board',`<p>Take over ${e(trial.name)} on turn ${trial.trial.turn}. ${e(mission(trial.trial))} Look for the safest attack. Which creatures can still block next turn?</p>${action(trial.challenge,'Take over the turn')}`)
      +block('02 · Make four mana',`<p>Keep the Dragon hand. Your side goal is to have at least four mana available on your second turn. Compare the line with two basics against the line with an early tapped land.</p>${action(d.play,'Play the Dragon hand')} <p>${href(question,'See the opening puzzle for a hint')}</p>`)
      +block('03 · Win today’s pod',`<p>Try the daily game on Normal. If you win, count all table turns. If you lose, find the last turn where a different block or a saved answer could have changed the game.</p>${action(daily,'Play the daily game')}`),
      aside:mini(trial.url,trial.name,trial.leaders[0],trial.art)+mini(d.url,d.name,d.leaders[0],d.art),
      foot:links([[board+'#scores','Check scores'],['/guides/practice/','Practice a turn'],[learn,'Choose a first deck']])})}));
  infoPages(add,d,sample);
}

function infoPages(add,d,sample) {
  const info=(path,title,tag,intro,html,aside,foot,extra={})=>add(layout({
    path,title,crumb:tag,description:intro,body:lesson({title,tag,intro,html,aside,foot:links(foot)}), ...extra,
  }));
  info('/news/','What’s New in MTG Pod','Release notes',
    'See the latest Commander practice features, from 180 deck guides and video chapters to four device saves, Solo Coach and shareable Daily pod results.',
    block('Choose a deck, then play the example',`<p>Every ${href('/decks/','built-in deck')} has an opening you can play, three key cards and a mana curve. Pick two lists to ${href('/compare/','compare them side by side')}, or start with the new ${href(learn,'beginner guide')}.</p>
    <p>Each of the ${href('/videos/','twelve English video lessons')} has timed captions, a transcript and links that jump to the moment you need. The ${href('/learn/glossary/','rules glossary')} explains table terms.</p>`)
    +block('Practice privately',`<p>Use <b>Saved games &amp; stats</b> on the home screen to keep four named positions in this browser. Choose Play without saving when you want to leave your autosave and results alone. Solo Coach now explains selected decisions, including when a land choice leaves a spell stranded.</p>
    <p>Open Match timeline to find Replay Studio. Pick a stretch of up to twelve observed turns and export a highlight with public counters. The offline player also works on browsers without video capture.</p>`)
    +block('Test your own list',`<p>${href('/tools/','Deck Doctor')} checks the mana and suggests a change to test. Try a redraw in the Mulligan Trainer, or let four bots play a ${href('/tools/benchmark/','benchmark')} while you watch the results come in.</p>`)
    +(sample ? block('How long is a game?',`<p>Filter ${href('/learn/commander-game-length/','900 AI simulations')} by deck. Check the turn counts, replay a seed or download the raw results.</p>`) : '')
    +block('Challenge a friend',`<p>Share today’s deal with a spoiler-free card. When available, the ${href('/challenges/#scores','daily and weekly boards')} accept voluntary, self-reported wins. If a Live room cannot connect, you can still try a Solo table.</p>${action(daily,'Try today’s pod')}`),
    mini(d.url,'Start with Dragons','Play an opening with two mana rocks.',d.art)+mini('/videos/first-turn/','Watch your first turn','Follow the exact sequence.'),
    [['/roadmap/','Public roadmap'],['/privacy/','Data choices'],['/press/','Creator resources']]);
  info('/roadmap/','MTG Pod Public Roadmap','Roadmap',
    'Follow the next priorities for MTG Pod. See what you can use today, what needs more testing and what the team is considering for Commander practice.',
    block('Available now',`<p>Pick a ${href('/decks/','playable opening')}, try a ${href('/?practice=turns','turn trial')}, or compare the same two lists with ${href('/tools/benchmark/','AI pilots')}. Solo positions and personal stats are stored on this browser.</p>`)
    +block('Next priority · Reliable Live tables',`<p>Check availability under load, test reconnects and verify account recovery before promoting multiplayer events. When the room service is unavailable, the first screen offers a Solo game and a retry.</p>`)
    +block('Next priority · Better practice feedback',`<p>Review hands where the trainer struggles with flexible costs or two-faced lands. Compare more matchups for each precon, and review the most useful decisions to include in a Solo Coach recap.</p>`)
    +block('Under consideration',`<ul><li>Community-picked turn puzzles with more than one solution.</li><li>Side-by-side comparisons of two versions of your own deck.</li><li>More video lessons built around one combat decision.</li></ul><p>These are ideas. Dates depend on testing and player feedback.</p>`),
    mini('/news/','Release notes','See the latest changes.')+mini('/challenges/','Daily pod','Try today’s hand against three AI players.'),
    [['/guides/','Player guides'],['/learn/','Practice room']]);
  info('/privacy/','Privacy and Data Choices in MTG Pod','Privacy',
    'Choose whether to share anonymous practice counts. See where your decklists, Solo saves, public challenge scores and replay exports are stored.',
    `<section id="counts"><h2>Anonymous practice counts</h2><p>Optional counts start off. If you opt in, this browser can send a short event name such as guide view, video start, Solo start or game completed to MTG Pod. We use those totals to see which lessons help people get to a game.</p>
    <p>No tracking ID is required. This browser stores your choice and two date markers to count at most one visit and one playing browser per UTC day under normal use. Other counts measure actions. They can include repeats. Counts expire after 90 full days following the event day.</p>
    <p>The counters omit page addresses, account identifiers, decklists, moves and room links. Do Not Track and Global Privacy Control keep counts off. You can turn them off here at any time. Past totals contain no individual history to remove.</p>
    <p class="callout" role="status" data-usage-status>Counts are off by default. JavaScript is required to change this setting.</p>
    <div class="actions"><button data-usage-allow>Allow anonymous counts</button><button data-usage-stop>Keep counts off</button></div></section>`
    +block('Solo, decklists and accounts',`<p>This browser stores preferences, device positions, local recovery data and up to 200 completed Solo results per profile. Manage positions and clear local match history in Saved games &amp; stats. Play without saving skips game checkpoints, rewards and personal results.</p>
    <p>Decklists pasted into the practice tools are processed in this tab. Saving decks in My Library or playing with an account can send decks, game saves and results to the account service. A session cookie keeps you signed in. A Live game sends game data to the room service and shares the public table with other seats. Keep invitation links private.</p>
    <p>Clearing browser data can erase unsynced games and the key used to remove your public scores. Withdraw scores before clearing your data.</p>`)
    +`<section id="scores"><h2>Daily results and sharing</h2><p>Daily results stay on the device unless you post a win. A voluntary post sends a date, a turn count and a random key created in this browser. The server uses it to assign a weekly alias. Other players see the alias and scores. No email or account name is shown.</p>
    <p>Use ${href('/challenges/#scores','Remove my scores')} in the same browser during the current UTC week. Each week’s entries expire the following week, fourteen days after the start of the scoring week. Your device key rotates with the week.</p>
    <p>Result cards and replay files are created locally. You choose where to send them. An invitation can reproduce the starting deal. An exported replay shows seat letters and public counters. Anyone with a copy can see that information.</p></section>`
    +block('Service requests','<p>On the public site, looking up a missing card image can send the card name or printing ID to Scryfall. Local Live and the offline reader use bundled text for these cards when available.</p><p>Hosting and storage providers process network requests. The community API uses a temporary, transformed network address to limit requests for one minute. These limits, account features and essential service checks work independently of the optional counts.</p>'),
    mini('/challenges/#scores','Public scores','Review or remove a weekly entry.')+mini('/','Saved games & stats','Manage device positions from the home screen.'),
    [['/news/','What’s new'],['/guides/import-deck/','Import help']]);
  info('/press/','MTG Pod Creator & Press Kit','Press kit',
    'Download the MTG Pod creator kit, pick a playable Commander opening for your audience and find concise English copy, screenshots and a short demonstration.',
    block('In one sentence','<p>MTG Pod is a free, unofficial Commander simulator that lets you play a four-seat game against three AI rivals, try the same hand as a friend or practice a single turn in your browser.</p>')
    +block('A demo you can record',`<ol><li>Open the ${href('/challenges/what-would-you-play/','first-land puzzle')}. Give viewers a moment to vote.</li><li>Choose ${href(d.play,'the shared Dragon opening')} and select Play without saving.</li><li>Keep seven, play a basic land, cast Sol Ring and tap it for Arcane Signet.</li><li>Invite viewers to try the same hand. Link to the puzzle in the description.</li></ol>${action('/videos/which-land/','Watch the short demo')}`)
    +block('Assets and credits',`<p>${href('/press/mtg-pod-creator-kit.zip','Download the creator kit (ZIP)')} · ${href('/assets/menu/pod-mark.svg','MTG Pod mark (SVG)')} · ${href('/assets/menu/mtg-pod.jpg','Site preview (JPG)')} · ${href('/guides/print/player-sheet.pdf','First-turn sheet (PDF)')}</p>
    <p>Use the project name <b>MTG Pod</b> and link to ${href('/','www.mtgpod.xyz')}. Describe it as an unofficial fan project. Card art, names and trademarks belong to their respective owners. The kit does not grant rights to third-party artwork.</p>`)
    +(sample ? block('A story in the data',`<p>Explore ${href('/learn/commander-game-length/','900 simulated games')}. Ask viewers how long a matchup will last. Compare two seeds from the same lineup, then show the distribution. Mention that the sample uses bots and fixed opponents.</p>`) : '')
    +episodeGallery()
    +block('Before you go live','<p>Open the example once on the device you will record. Hide private room links, account details and imported lists. Check Live availability before promising a multiplayer event. Solo demos run in the browser without a room server.</p>'),
    mini('/videos/tour/','Watch the tour','An introduction with captions and transcript.','/guides/images/commander-vs-ai-tile.jpg')+mini(d.url,'The sample deck',d.leaders[0],d.art),
    [['/news/','Release notes'],['/roadmap/','Roadmap'],['/guides/','Player guides']]);
}
