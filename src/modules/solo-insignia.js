// A Solo insignia is a local display preference. Neither a card nor a match
// receives the selection, including when the player resumes a saved table.
'use strict';
(() => {
  const U = globalThis.MTG || (globalThis.MTG = {});
  const key = 'mtgSoloInsignia.v1';
  const boss = (chapter, track = 'campaign') => journey =>
    journey[track]?.some(stage => stage.chapter === chapter && stage.boss && stage.cleared);
  const insignias = [
    {
      id: 'wayfinder', name: 'Wayfinder', goal: 'Available from the start', earned: () => true,
      colors: ['#102836', '#225663', '#70ebd7'],
      art: `<circle cx="48" cy="48" r="21" fill="none" stroke="#ffcb7f" stroke-width="2"/>
        <path d="M25 25 48 39 71 25 57 48 71 71 48 57 25 71 39 48Z"/>
        <path fill="#fff5d1" d="M48 13 56 40 80 48 56 56 48 83 40 56 16 48 40 40Z"/>
        <path fill="#c68a42" d="M48 14V48L40 40ZM79 48H48L56 40ZM48 82V48L56 56ZM17 48H48L40 56Z"/>
        <path fill="#102836" d="M48 38 58 48 48 58 38 48Z"/><circle cx="48" cy="48" r="5"/>`,
    },
    {
      id: 'emberwing', name: 'Emberwing', points: 25,
      colors: ['#411729', '#9e3836', '#ff9c56'],
      art: `<path d="M48 81 38 65 33 68 31 55 24 57 22 44 16 36 17 24 41 43 48 52 55 43 79 24 80 36 74 44 72 57 65 55 63 68 58 65Z"/>
        <path fill="#75222a" d="M17 32 40 49 21 41ZM21 44 41 57 25 54ZM79 32 56 49 75 41ZM75 44 55 57 71 54Z"/>
        <path fill="#fff3b2" d="M33 39 45 46 43 33 48 24 50 32 59 37 50 39 52 49 63 39 52 59 48 75 44 59Z"/>
        <path fill="#ffd166" d="M30 29 27 20 35 26ZM66 29 69 20 61 26Z"/>`,
    },
    {
      id: 'mooncaller', name: 'Mooncaller', points: 100,
      colors: ['#1d1945', '#504394', '#c2b4ff'],
      art: `<path d="M49 18A30 30 0 1 0 78 55Q61 70 44 54T49 18Z"/>
        <path fill="#fff6d6" d="M49 18Q20 41 42 61 60 75 78 55Q61 66 47 52T49 18Z"/>
        <path fill="#ffdb88" d="M60 21 64 34 76 38 64 42 60 55 56 42 44 38 56 34Z"/>
        <path fill="#fff" d="M36 52 38 57 43 59 38 61 36 66 34 61 29 59 34 57ZM68 48 71 51 68 54 65 51Z"/>`,
    },
    {
      id: 'grove-keeper', name: 'Grove Keeper', points: 250,
      colors: ['#0c302e', '#256341', '#9aea83'],
      art: `<path d="M48 53Q24 36 48 14 72 36 48 53ZM41 61Q18 62 16 34 37 35 41 61ZM55 61Q78 62 80 34 59 35 55 61Z"/>
        <path fill="#fff2b6" d="M48 24 51 56 72 42 52 64 56 70 67 75 50 73 48 80 46 73 29 75 40 70 44 64 24 42 45 56Z"/>
        <path fill="#ffca62" d="M28 20 30 26 36 28 30 30 28 36 26 30 20 28 26 26ZM68 20 70 26 76 28 70 30 68 36 66 30 60 28 66 26Z"/>`,
    },
    {
      id: 'stormcaller', name: 'Stormcaller', points: 500,
      colors: ['#102447', '#244a91', '#73d9ff'],
      art: `<path d="M47 18Q69 16 69 35C84 39 80 58 66 58H29C10 58 14 31 30 34Q32 21 47 18Z"/>
        <path fill="#fff9db" d="M19 41Q22 31 31 34C32 10 68 11 69 35Q58 19 48 26L35 41Q24 37 19 41Z"/>
        <path fill="#102447" d="M49 29H69L56 44H72L38 76 41 58H27Z"/>
        <path fill="#ffe47a" d="M51 32H63L49 47H65L36 80 46 55H33Z"/>
        <path d="M27 62H33L25 72ZM64 62H70L61 73Z"/>`,
    },
    {
      id: 'sun-sovereign', name: 'Sun Sovereign', points: 900,
      colors: ['#451826', '#892846', '#ffbb44'],
      art: `<path d="M48 12 53 22 65 18 63 28 75 30 67 38 77 44H19L29 38 21 30 33 28 31 18 43 22Z"/>
        <circle cx="48" cy="39" r="15" fill="#ffe499" stroke="#651b36" stroke-width="3"/>
        <path fill="#fff2bd" stroke="#651b36" stroke-width="3" d="M17 36 36 49 48 29 60 49 79 36 68 67H28Z"/>
        <path d="M22 43 37 55 48 39 59 55 74 43 66 64H30ZM30 69H66L63 74H33Z"/>
        <path fill="#911338" d="M48 45 55 54 48 63 41 54ZM32 55 36 59 32 63 28 59ZM64 55 68 59 64 63 60 59Z"/>`,
    },
    {
      id: 'beacon', name: 'Lantern Keeper', goal: 'Defeat the boss of The Lantern Coast', earned: boss(1),
      colors: ['#102a47', '#206481', '#7fefff'],
      art: `<path fill="#ffa956" d="M32 29 13 22 13 43 32 37ZM64 29 83 22 83 43 64 37Z"/>
        <path fill="#fff2ba" d="M48 13 64 25H32ZM35 28H61V38H35ZM31 41H65L61 45H35ZM38 47H58L63 68H33Z"/>
        <path fill="#ce6033" d="M35 60 59 51 61 57 34 67Z"/>
        <path fill="#132944" d="M39 28H43V38H39ZM53 28H57V38H53ZM45 68V61A3 3 0 0 1 51 61V68Z"/>
        <path d="M20 66Q28 60 39 68 48 75 57 68 67 60 76 66L71 72Q67 69 58 74 48 82 38 74 29 69 25 72Z"/>`,
    },
    {
      id: 'archivist', name: 'Deep Archivist', goal: 'Defeat the boss of The Sunken Archive', earned: boss(2),
      colors: ['#0e2547', '#215473', '#6ce7e7'],
      art: `<path d="M15 36 48 46 81 36V68Q61 64 48 77 35 64 15 68Z"/>
        <path fill="#fff2ce" stroke="#162c47" stroke-width="3" d="M21 30Q39 30 48 43 57 30 75 30V62Q59 61 48 71 37 61 21 62ZM48 43V71"/>
        <path fill="none" stroke="#b27744" stroke-width="3" d="M27 41 41 47M27 48 41 54M27 55 41 61M69 41 55 47M69 48 55 54M69 55 55 61"/>
        <path d="M48 12 52 23 63 26 52 29 48 39 44 29 33 26 44 23Z"/>`,
    },
    {
      id: 'star-warden', name: 'Star Warden', goal: 'Defeat the boss of The Starfall Citadel', earned: boss(3),
      colors: ['#27163d', '#723681', '#dfa6ff'],
      art: `<path d="M24 70V44H19L29 27 39 44H35V70ZM61 70V44H57L67 27 77 44H72V70Z"/>
        <path fill="#fff1ce" d="M37 70V40L48 25 59 40V70ZM19 71H77L70 76H26Z"/>
        <path fill="#361f50" d="M43 71V59L48 53 53 59V71ZM46 39H50V48H46ZM28 48H31V57H28ZM65 48H68V57H65Z"/>
        <path fill="#ffdb81" d="M48 10 51 17 60 20 51 23 48 30 45 23 36 20 45 17Z"/>`,
    },
    {
      id: 'duelist', name: 'Duelist', goal: 'Clear a challenge', earned: journey => journey.challenges?.some(item => item.cleared),
      colors: ['#401627', '#93323d', '#ffb194'],
      art: `<g fill="#ffefcd" stroke="#501b2e" stroke-width="2">
          <path d="M20 19 34 22 68 60 60 68 22 34Z"/>
          <path d="M76 19 62 22 28 60 36 68 74 34Z"/>
        </g>
        <path d="M24 23 54 55 60 67 23 33ZM72 23 41 55 36 67 73 33Z"/>
        <path fill="#ffcd76" d="M23 52 44 73 38 75 31 68 24 75 20 71 27 64 20 57ZM73 52 52 73 58 75 65 68 72 75 76 71 69 64 76 57ZM48 15 54 23 48 31 42 23Z"/>`,
    },
    {
      id: 'trialmaster', name: 'Master of Trials', goal: 'Clear every challenge',
      earned: journey => journey.challenges?.length && journey.challenges.every(item => item.cleared),
      colors: ['#2b203c', '#583378', '#ffc55b'],
      art: `<path fill="none" stroke="#ffc55b" stroke-width="6" d="M32 32H17Q17 50 37 51M64 32H79Q79 50 59 51"/>
        <path d="M28 26H68Q68 50 52 58V65L64 70H32L44 65V58Q28 50 28 26Z"/>
        <path fill="#fff0b4" d="M26 21H70V27H26ZM31 72H65V76H31ZM31 30H37L40 48Q33 43 31 30Z"/>
        <path fill="#692a50" d="M48 30 51 37 58 38 53 43 54 50 48 46 42 50 43 43 38 38 45 37Z"/>`,
    },
    {
      id: 'sunrise', name: 'Dawn Watcher', goal: 'Finish Solo matches on three consecutive UTC days',
      earned: journey => journey.bestStreak >= 3,
      colors: ['#3b2151', '#963d68', '#ff9460'],
      art: `<path d="M15 54 22 49 16 39 28 38 26 26 37 30 40 17 48 26 56 17 59 30 70 26 68 38 80 39 74 49 81 54Z"/>
        <path fill="#ffe699" stroke="#853454" stroke-width="3" d="M26 55A22 22 0 0 1 70 55Z"/>
        <path fill="#fff3cc" d="M15 54H81L76 59H20ZM25 63H71L62 68H34ZM38 72H58L48 78Z"/>`,
    },
    {
      id: 'copper-captain', name: 'Copper Captain', goal: 'Defeat the boss of The Cinder Port', earned: boss(1, 'ember'),
      colors: ['#1d2336', '#3d3441', '#ff945b'],
      art: `<circle cx="48" cy="46" r="27" stroke="#ca6e47" stroke-width="4" fill="none"/>
        <path fill="#ffdaa5" d="M44 14H48V59H44ZM40 25V52L19 53Q32 42 40 25Z"/>
        <path d="M48 14 66 20 48 24ZM52 27Q68 34 74 51L52 52Q57 39 52 27Z"/>
        <path fill="#ffefd0" d="M52 27Q65 36 67 50L52 52Q57 39 52 27Z"/>
        <path fill="#e88145" stroke="#261e34" stroke-width="2" d="M15 54 35 57H60L81 52 66 69H28Z"/>
        <path fill="#ffcf97" d="M21 57 44 60 75 56 67 61 43 63 27 61Z"/>
        <path fill="#6ee2df" d="M20 67Q28 62 38 67T58 67 76 67L70 73Q64 70 58 74 48 81 38 74 31 70 26 73Z"/>`,
    },
    {
      id: 'glassheart', name: 'Glassheart', goal: 'Defeat the boss of The Glasswood', earned: boss(2, 'ember'),
      colors: ['#102543', '#17575d', '#91f3d7'],
      art: `<path fill="#659890" d="M48 12 59 32H54L67 55H29L42 32H37ZM25 23 33 42H30L37 59H13L20 42H17ZM71 23 79 42H76L83 59H59L66 42H63Z"/>
        <path stroke="#0c3042" stroke-width="4" d="M48 33 57 25H66L74 34V44L48 70 22 44V34L30 25H39Z"/>
        <path fill="#fff6d6" d="M23 37 31 26H39L47 34 36 32ZM49 34 57 26H65L72 37 61 32Z"/>
        <path fill="#42b6ba" d="M22 40H36L48 67 22 44ZM74 40H60L48 67 74 44Z"/>
        <path fill="#ebffff" d="M36 40 48 34 60 40 48 65Z"/>
        <path fill="#67e5eb" d="M36 40H48V65ZM24 66Q32 60 40 67L45 72Q36 68 30 72ZM72 66Q64 60 56 67L51 72Q60 68 66 72ZM42 75 48 81 54 75Z"/>`,
    },
    {
      id: 'crownsmith', name: 'Crownsmith', goal: 'Defeat the boss of The Hollow Peak', earned: boss(3, 'ember'),
      colors: ['#350d26', '#721c30', '#ff733c'],
      art: `<path d="M48 11Q68 28 55 39 68 37 68 24 80 44 60 50H33Q15 45 25 25 26 38 36 39 31 30 38 22L42 29Q50 21 48 11Z"/>
        <path fill="#fff1a4" d="M48 25Q57 34 48 45 39 38 48 25Z"/>
        <path fill="#231528" d="M12 58 29 45 34 54 48 36 62 54 67 45 84 58 73 73 48 83 23 73Z"/>
        <path fill="#ffb13e" d="M17 37 36 51 48 35 60 51 79 37 67 62 54 59 48 69 42 59 29 62Z"/>
        <path fill="#fff4bb" d="M17 37 35 55 48 35 36 51ZM48 35 61 55 79 37 60 51Z"/>
        <path fill="#9b152d" d="M48 43 55 53 48 62 41 53Z"/>
        <path d="M29 66 40 63 48 74 56 63 67 66 48 80Z"/>`,
    },
    {
      id: 'legend', name: 'Living Legend', goal: 'Complete every bonus objective in one campaign',
      earned: journey => [journey.campaign, journey.ember].some(stages => stages?.length && stages.every(stage => stage.mastered)),
      colors: ['#201938', '#453065', '#ffc664'],
      art: `<path d="M14 32 42 40V65L23 60 20 53 34 56 17 47 15 41 33 47ZM82 32 54 40V65L73 60 76 53 62 56 79 47 81 41 63 47Z"/>
        <path fill="#fff1c8" d="M14 32 37 38 35 44ZM82 32 59 38 61 44ZM48 10 52 18 48 23 44 18ZM32 17 40 22 37 28ZM64 17 56 22 59 28Z"/>
        <path stroke="#321c4f" stroke-width="3" d="M48 21 67 42 48 80 29 42Z"/>
        <path fill="#84daff" d="M48 29 61 43 48 70 35 43Z"/>
        <path fill="#5350ba" d="M35 43H61L48 70Z"/>
        <path fill="#fff8dd" d="M48 31 51 41 60 43 51 46 48 61 45 46 36 43 45 41Z"/>`,
    },
  ];

  // No document-global SVG ids, so a large preview and its thumbnail can
  // share the screen. Only the built-in paths above can enter this markup.
  U.soloInsigniaArt = id => {
    const item = insignias.find(entry => entry.id === id);
    if (!item) return '';
    const [shadow, enamel, light] = item.colors;
    return `<svg class="solo-insignia-art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="72" height="72" aria-hidden="true" focusable="false">
      <path fill="#140e1c" d="M48 0 84 14 96 48 84 82 48 96 12 82 0 48 12 14Z"/>
      <path fill="#c18143" d="M48 2 82 16 94 48 82 80 48 94 14 80 2 48 14 16Z"/>
      <path fill="#ffe6ab" d="M48 2 82 16 48 48 14 80 2 48 14 16ZM48 94 82 80 94 48 48 48Z"/>
      <path fill="${shadow}" d="M48 6 79 18 90 48 79 78 48 90 17 78 6 48 17 18Z"/>
      <path fill="${enamel}" d="M48 10 76 20 86 48 76 76 48 86 20 76 10 48 20 20Z"/>
      <path fill="${shadow}" opacity=".46" d="M48 48 48 10 76 20ZM48 48 86 48 76 76ZM48 48 48 86 20 76ZM48 48 10 48 20 20Z"/>
      <g fill="${light}">${item.art}</g>
    </svg>`;
  };

  let sessionSelection;
  let selectionVersion = 0;
  U.soloInsignias = () => {
    const selection = sessionSelection === undefined ? U.readPreference(key, null) : sessionSelection;
    const journey = U.soloJourney?.() || {};
    return insignias.map(({ id, name, points = 0, earned, goal }) => {
      const unlocked = points ? journey.renown >= points : !!earned(journey);
      return { id, name, goal: goal || `Earn ${points} renown`, points, unlocked, equipped: unlocked && id === selection };
    });
  };
  U.equipSoloInsignia = id => {
    if (id !== null && !U.soloInsignias().some(item => item.id === id && item.unlocked)) return false;
    const saved = U.writePreference(key, id);
    sessionSelection = saved ? undefined : id;
    selectionVersion++;
    return saved;
  };

  U.renderSoloInsignia = (ui, game, root) => {
    if (!ui.soloAdventure || game.format !== 'commander' || game.onlinePresentation || ui.liveSession || ui.standardMatch ||
        ui.diagnosticReplay || ui.accountReplay || !ui.me || ui.me.isAI) return;
    // Only read progress when entering the table or changing the selection.
    if (ui.soloInsignia === undefined || ui.soloInsigniaVersion !== selectionVersion) {
      ui.soloInsignia = U.soloInsignias().find(item => item.equipped) || null;
      ui.soloInsigniaVersion = selectionVersion;
    }
    const badge = ui.soloInsignia;
    if (!badge) return;
    const portrait = root.querySelector('.myboard .ct-player-head > .ct-inspect-commander');
    if (portrait) {
      const mark = document.createElement('span');
      mark.className = 'solo-table-insignia';
      mark.innerHTML = U.soloInsigniaArt(badge.id);
      portrait.title = `${portrait.getAttribute('aria-label')} · ${badge.name}`;
      portrait.append(mark);
    }
    if (ui.playerSheet !== ui.me) return;
    const heading = root.querySelector('.playeroverviewhead > div');
    if (!heading) return;
    const title = document.createElement('p');
    title.className = 'playeroverviewstyle solo-title';
    title.innerHTML = U.soloInsigniaArt(badge.id);
    title.append(badge.name);
    heading.append(title);
  };
})();
