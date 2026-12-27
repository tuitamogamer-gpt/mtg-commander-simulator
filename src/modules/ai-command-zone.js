// Public deck and card choices behind these local policies are linked in
// docs/ai-archetypes.md. All adjustments rank actions the engine already offers.
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});

(function () {
  const crew = {};
  function add(key, name, label, icon, core, plan, description, settings) {
    const { weights, roles, specialty, reserve = 0, caution, deal } = settings;
    const archetype = { aggressive: 'Aggressive', opportunist: 'Opportunist', passive: 'Defensive', teaser: 'Saboteur', balanced: 'Balanced' }[core];
    const skill = Object.freeze({
      id: key + '-' + plan.toLowerCase().replaceAll('_', '-'), label, archetype,
      reserveMana: reserve, profileMultipliers: Object.freeze(weights),
      modes: Object.freeze(['SETUP', plan, 'RECOVER', 'FINISH']),
      politics: Object.freeze({ caution, deal, honorsContracts: true }),
    });
    crew[key] = Object.freeze({ name, icon, core, plan, description, skill,
      roles: Object.freeze(roles), specialty });
  }

  add('ashlen', 'Ashlen Rose', 'Ashlen — Big Creatures', '🐉', 'balanced', 'HATCH',
    'Builds mana for oversized creatures and looks for ways to put them onto the battlefield early.', {
      weights: { manaDevelopment: 1.35, boardPresence: 1.2, commanderProgress: 1.2 },
      roles: { ramp: 3, finisher: 3, 'token-maker': 1 },
      specialty: (def, text) => def.types.includes('Creature') && MTG.mv(def.cost || '') >= 6 ||
        /put .*creature card .*onto the battlefield/.test(text),
      caution: 0.22, deal: 'no_attack',
    });
  add('beky', 'Beky Bell', 'Beky — Spell Copies', '🦋', 'opportunist', 'MIRROR',
    'Favors Auras and targeted tricks, looks for spell copies and saves mana to protect a key creature.', {
      weights: { synergyProgress: 1.35, interaction: 1.12, commanderProgress: 1.3 },
      roles: { 'combat-trick': 3, protection: 2, 'card-selection': 1 },
      specialty: (def, text) => def.subtypes?.includes('Aura') || /copy (?:it|that spell|target .*spell)/.test(text),
      reserve: 1, caution: 0.24, deal: 'protect_permanent',
    });
  add('craig', 'Craig Blanchette', 'Craig — Poison Pressure', '🦂', 'aggressive', 'INFECT',
    'Prioritizes infect, toxic and proliferate. Sends poison attackers at players who already have poison counters.', {
      weights: { boardPresence: 1.2, lifeSafety: 0.85, synergyProgress: 1.35 },
      roles: { 'combat-trick': 3, protection: 1, creature: 1 },
      specialty: (def, text) => /\binfect\b|\btoxic \d|poison counter|proliferate/.test(text),
      caution: 0.52, deal: 'pressure_player',
    });
  add('diaz', 'Josh Diaz', 'Josh Diaz — Forced Combat', '📣', 'teaser', 'PROVOKE',
    'Pushes opposing creatures into combat with goad and forced attacks, then exploits exposed defenses.', {
      weights: { interaction: 1.22, boardPresence: 1.08, lifeSafety: 1.14 },
      roles: { 'single-target-removal': 2, 'combat-trick': 2, 'board-wipe': -2 },
      specialty: (def, text) => /goad|attacks? each combat|can’t block|can't block|attacks? a player other than you/.test(text),
      caution: 0.06, deal: 'pressure_player',
    });
  add('gaurav', 'Gaurav Gulati', 'Gaurav — Removal & Tokens', '🧟', 'teaser', 'MOBILIZE',
    'Picks off individual threats while building a token army. Prefers to keep that army through combat.', {
      weights: { interaction: 1.32, boardPresence: 1.18, commanderProgress: 1.16 },
      roles: { 'single-target-removal': 4, 'token-maker': 3, 'board-wipe': -3 },
      specialty: (def, text) => /zombie|becomes? the target of/.test(text),
      reserve: 1, caution: 0.14, deal: 'pressure_player',
    });
  add('jake', 'Jake Boss', 'Jake — Legendary Rally', '🎬', 'aggressive', 'RALLY',
    'Deploys legends, supports the commander and makes team-wide buffs count in combat.', {
      weights: { commanderProgress: 1.38, boardPresence: 1.22, synergyProgress: 1.25 },
      roles: { anthem: 4, 'commander-support': 3, creature: 1 },
      specialty: (def, text) => def.super?.includes('Legendary') || /\blegendary\b/.test(text),
      caution: 0.35, deal: 'protect_permanent',
    });
  add('jamie', 'Jamie Block', 'Jamie — Ability Engine', '⚙️', 'balanced', 'REPEAT',
    'Develops repeatable abilities, looks for ways to copy them and keeps mana for interaction.', {
      weights: { comboProgress: 1.4, interaction: 1.16, cardAdvantage: 1.19 },
      roles: { engine: 2, 'combo-piece': 3, 'mana-rock': 2 },
      specialty: (def, text) => /copy .*ability|activated abilit|triggered abilit/.test(text) ||
        def.abilities?.some(ability => !ability.mana && ability.cost),
      reserve: 1, caution: 0.15, deal: 'protect_permanent',
    });
  add('jon', 'Jon Schneider', 'Jon — Token Copies', '🪞', 'teaser', 'DUPLICATE',
    'Builds around tokens and creature copies while keeping answers ready for opposing threats.', {
      weights: { boardPresence: 1.12, synergyProgress: 1.28, interaction: 1.22 },
      roles: { 'token-maker': 3, counterspell: 2, 'single-target-removal': 1 },
      specialty: (def, text) => /cop(?:y|ies) of|copy target .*creature|populate/.test(text),
      reserve: 2, caution: 0.12, deal: 'no_attack',
    });
  add('jordan', 'Jordan Pridgen', 'Jordan — Creature Toolbox', '📚', 'balanced', 'ASSEMBLE',
    'Develops creatures that draw cards or reward creature types, then refills for the next wave.', {
      weights: { cardAdvantage: 1.32, boardPresence: 1.1, synergyProgress: 1.24 },
      roles: { creature: 2, 'card-draw': 3, 'card-selection': 2 },
      specialty: (def, text) => /creature type|creature spell|creature enters/.test(text),
      caution: 0.18, deal: 'no_attack',
    });
  add('karina', 'Karina Cruz', 'Karina — Equipped Assault', '⚔️', 'aggressive', 'EQUIP',
    'Prioritizes Equipment and commander support, then presses attacks with equipped creatures.', {
      weights: { commanderProgress: 1.45, boardPresence: 1.15, synergyProgress: 1.32 },
      roles: { 'commander-support': 3, protection: 2, 'combat-trick': 1 },
      specialty: (def, text) => def.subtypes?.includes('Equipment') || /\bequip(?:ped|ment)\b/.test(text),
      caution: 0.41, deal: 'protect_permanent',
    });
  add('kendra', 'Rachel Kendra', 'Kendra — Spell Burn', '☄️', 'opportunist', 'BURN',
    'Favors noncreature spells, direct damage and life drain to finish wounded opponents.', {
      weights: { cardAdvantage: 1.2, commanderProgress: 1.24, interaction: 1.16 },
      roles: { 'direct-damage': 4, 'card-draw': 2, lifegain: 1 },
      specialty: (def, text) => /each opponent loses|noncreature spell|damage to each opponent/.test(text) ||
        !def.types.includes('Creature') && MTG.mv(def.cost || '') >= 3,
      caution: 0.27, deal: 'no_attack',
    });
  add('ladee', 'Ladee Danger', 'Ladee — Graveyard Value', '🌿', 'balanced', 'RECLAIM',
    'Fills the graveyard and brings creatures back, with a preference for repeatable recursion.', {
      weights: { graveyardValue: 1.5, recoveryPotential: 1.3, commanderProgress: 1.14 },
      roles: { recursion: 4, reanimation: 4, 'graveyard-enabler': 2 },
      specialty: (def, text) => /creature card (?:in|from) (?:your|a) graveyard/.test(text),
      caution: 0.16, deal: 'protect_permanent',
    });
  add('lem', 'Eric Lem', 'Eric Lem — Artifact Counters', '🔩', 'balanced', 'CHARGE',
    'Builds an artifact board, adding counters and proliferating to grow it over time.', {
      weights: { synergyProgress: 1.4, manaDevelopment: 1.12, boardPresence: 1.16 },
      roles: { 'mana-rock': 3, engine: 2, 'token-maker': 1 },
      specialty: (def, text) => def.types.includes('Artifact') || /modular|proliferate|\+1\/\+1 counter/.test(text),
      caution: 0.2, deal: 'protect_permanent',
    });
  add('manson', 'Manson Leung', 'Manson — Sacrifice Loops', '♻️', 'opportunist', 'RECYCLE',
    'Pairs sacrifice outlets with death triggers and small creatures that can come back.', {
      weights: { graveyardValue: 1.3, comboProgress: 1.28, recoveryPotential: 1.22 },
      roles: { 'sacrifice-outlet': 4, 'death-payoff': 4, recursion: 2 },
      specialty: (def, text) => /whenever .* dies|sacrifice another/.test(text) ||
        def.types.includes('Creature') && Number(def.power) <= 1,
      caution: 0.29, deal: 'no_attack',
    });
  add('murph', 'Josh Murphy', 'Murph — Air Assault', '🪽', 'aggressive', 'AIR_RAID',
    'Deploys flyers and team buffs, then sends evasive attackers through open lanes.', {
      weights: { boardPresence: 1.32, synergyProgress: 1.18, lifeSafety: 0.88 },
      roles: { anthem: 3, creature: 2, 'token-maker': 2 },
      specialty: (def, text) => /\bflying\b|can’t be blocked|can't be blocked/.test(text),
      caution: 0.45, deal: 'pressure_player',
    });
  add('reggie', 'Reggie the Arcade', 'Reggie — Lifegain Growth', '💚', 'passive', 'GROW',
    'Uses lifegain and +1/+1 counters to turn a defensive board into a finishing attack.', {
      weights: { lifeSafety: 1.32, synergyProgress: 1.32, boardPresence: 1.15 },
      roles: { lifegain: 4, creature: 1, engine: 2 },
      specialty: (def, text) => /\+1\/\+1 counter|whenever you gain life|lifelink/.test(text),
      caution: 0.04, deal: 'no_attack',
    });
  add('sebastian', 'Sebastian Salazar', 'Sebastian — Resource Denial', '🔒', 'teaser', 'RESTRICT',
    'Searches for key cards and slows opposing engines with restrictions and targeted disruption.', {
      weights: { interaction: 1.35, comboProgress: 1.22, cardAdvantage: 1.16 },
      roles: { tutor: 4, stax: 4, 'single-target-removal': 2 },
      specialty: (def, text) => /can['’]t (?:draw|search|cast)|cost .* more to cast/.test(text),
      reserve: 1, caution: 0.32, deal: 'pressure_player',
    });
  add('wilson', 'Eric Wilson', 'Eric Wilson — Combat Rescue', '🛡️', 'passive', 'GUARD',
    'Keeps mana open to protect the board, prevent damage and stop dangerous spells.', {
      weights: { lifeSafety: 1.4, interaction: 1.36, recoveryPotential: 1.22 },
      roles: { protection: 4, counterspell: 3, 'combat-trick': 2 },
      specialty: (def, text) => /prevent .*damage|\bregenerate\b|phase out/.test(text),
      reserve: 2, caution: 0.02, deal: 'no_attack',
    });
  MTG.COMMAND_ZONE_CREW = Object.freeze(crew);
})();
