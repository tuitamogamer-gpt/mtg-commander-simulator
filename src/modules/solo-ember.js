// The Ember Crown uses the same fixed Solo setup builder as the Lantern Coast.
// Conditions describe optional feats at the end of a win.
'use strict';
(() => {
  const U = globalThis.MTG || (globalThis.MTG = {});
  U.emberCampaign = pod => [
    {
      id: 'ember-frost', title: 'Ice on the Bells',
      story: 'A tremor splits the Ember Crown that carries heat from the mountain to every hearth. The harbor freezes overnight. Dive below the ice to trace the missing pieces.',
      setup: pod(830102, 'Deep Clue Sea', 'easy', ['Merciless Rage', 'kendra']),
      bonus: 'Win with at least 3 artifacts and 15 life.', condition: s => s.artifacts >= 3 && s.life >= 15,
      tip: 'Crack a Clue after your draw step to put two counters on Morska, then save spare Clues for the finish.',
      victory: 'A diver surfaces with a length of copper chain. The admiral has hauled the crown’s band aboard her flagship.',
    },
    {
      id: 'ember-seawall', title: 'The Breach', choice: 'Mend the seawall',
      story: 'Ice pushes through a crack in the seawall. The local boatwrights will lend you every skiff they have if you can keep the repair crews safe.',
      setup: pod(830201, 'Lorehold Legacies', 'easy', ['Wade into Battle', 'ashlen']),
      bonus: 'Win with at least 4 artifacts. Artifact tokens count.', condition: s => s.artifacts >= 4,
      tip: 'Use Osgir’s tap ability on a cheap artifact in your graveyard to make two copies.',
      victory: 'The last rivet goes in. A flotilla of shallow skiffs slips through the sheltered water behind the fleet.',
    },
    {
      id: 'ember-blockade', title: 'Red Sails', choice: 'Break the blockade',
      story: 'The admiral has chained the merchant ships to the docks. Board the flagship at low tide and turn its guns on the chain towers.',
      setup: pod(830307, 'Rebellion Rising', 'easy', ['Forged in Stone', 'karina']),
      bonus: 'Win with at least 3 tokens and your commander in play.', condition: s => s.tokens >= 3 && s.commander > 0,
      tip: 'Build a token squad first, then cast Neyali before combat to give the attackers double strike.',
      victory: 'The chains snap. The admiral retreats to her fort with the copper band, leaving you the flagship and a clear channel.',
    },
    {
      id: 'ember-admiral', title: 'Admiral of the Ice',
      story: 'The admiral wants to melt the copper band to thaw the harbor. Take it intact before the foundry fires reach full heat.',
      setup: pod(830403, 'Cavalry Charge', 'normal', ['Ruthless Regiment', 'jimmy'], ['Obscura Operation', 'post']),
      bonus: 'Win with your commander and at least 4 creatures in play.', condition: s => s.commander > 0 && s.creatures >= 4,
      tip: 'Discard a Knight to Sidar Jabari’s attack trigger so he can bring it back when he hits a player.',
      victory: 'Frost melts along the band’s inner rim. An engraving shows a glass heart nestled among the roots of a tree.',
    },
    {
      id: 'ember-canopy', title: 'The Singing Trees',
      story: 'Every trunk in the Glasswood rings as you pass. Wake the abandoned instruments along the path and play back the notes cut into the band.',
      setup: pod(830506, 'Animated Army', 'normal', ['Enhanced Evolution', 'jordan'], ['Adaptive Enchantment', 'beky']),
      bonus: 'Win with your commander in play after casting at least 10 spells.', condition: s => s.commander > 0 && s.spells >= 10,
      tip: 'With Bello in play, cast a non-Aura enchantment worth four or more mana before combat so it can attack immediately.',
      victory: 'A tree opens down the middle. The heart is inside, but the roots have fused around it in a web of molten glass.',
    },
    {
      id: 'ember-springs', title: 'Water Under Glass', choice: 'Restore the springs',
      story: 'The quake buried the headwaters under hot stone. Guide a stream through the forest floor to cool the roots and loosen their grip.',
      setup: pod(830604, "Land's Wrath", 'normal', ['Graveyard Overdrive', 'ladee'], ['Blight Curse', 'manson']),
      bonus: 'Win with at least 8 lands and 3 creatures.', condition: s => s.lands >= 8 && s.creatures >= 3,
      tip: 'Play a land before combat and put the landfall counter on Obuun to make your attacking land larger.',
      victory: 'Cold water threads the roots. As steam lifts off the grove, the first green leaves in years unfold along the stream.',
    },
    {
      id: 'ember-forges', title: 'The Bellows', choice: 'Claim the forges',
      story: 'The old glassworks still draws heat from the roots. Take the bellows from the rival guilds so the smiths can shape a cradle for the heart.',
      setup: pod(830705, 'Built from Scratch', 'normal', ['Tinker Time', 'lem'], ["Mishra's Burnished Banner", 'jamie']),
      bonus: 'Win with at least 5 artifacts and your commander in play.', condition: s => s.artifacts >= 5 && s.commander > 0,
      tip: 'Discard an expensive artifact with Daretti’s +2, then use his −2 on a later turn to trade up from a small artifact.',
      victory: 'The glassworkers draw a thread of fire from the roots. It hardens around the band in a setting strong enough to hold the heart.',
    },
    {
      id: 'ember-heart', title: 'Keeper of the Grove',
      story: 'The guardian demands proof that you can carry the glass heart up the mountain. Gather a herd strong enough to cross her field of splintered glass.',
      setup: pod(830806, 'Primal Genesis', 'normal', ['Coven Counters', 'rachel'], ['Call for Backup', 'wilson'], ['Swell the Host', 'jon']),
      bonus: 'Win with at least 3 tokens and 5 creatures.', condition: s => s.tokens >= 3 && s.creatures >= 5,
      tip: 'Attack with Ghired while you still have a Rhino token so you can populate it into combat.',
      victory: 'The guardian sets the heart in the copper band. Through the glass you see a single ember glowing deep inside the peak.',
    },
    {
      id: 'ember-ascent', title: 'Tracks in the Ash',
      story: 'The last ember burns in the regent’s hall. Follow a wolf pack through the ash while the outer slopes crumble into the sea.',
      setup: pod(830906, 'Exit from Exile', 'normal', ['Planar Portal', 'sebastian'], ['Maestros Massacre', 'kendra'], ['Draconic Dissent', 'diaz']),
      bonus: 'Cast at least 12 spells and win with at least 2 tokens.', condition: s => s.spells >= 12 && s.tokens >= 2,
      tip: 'Activate Faldorn before playing your land so an exiled land can still enter and give you a Wolf.',
      victory: 'The wolves stop at a bronze door. Beyond it, the keepers hammer on one side of a sealed passage as lava rises on the other.',
    },
    {
      id: 'ember-keepers', title: 'The Bronze Door', choice: 'Shield the keepers',
      story: 'The keepers know how to meter the mountain’s heat. Hold the stair against the regent’s guard while they open the old bypass.',
      setup: pod(831002, 'Calling All Angels', 'hard', ['Vampiric Bloodlust', 'gaurav'], ['Heavenly Inferno', 'murph'], ['Eternal Bargain', 'reggie']),
      bonus: 'Win with at least 25 life and 4 creatures.', condition: s => s.life >= 25 && s.creatures >= 4,
      tip: 'Cast smaller Angels before your largest threat so Giada gives it more counters.',
      victory: 'The keepers file through the doorway carrying brass keys. One by one, the old heat gauges begin to move.',
    },
    {
      id: 'ember-seals', title: 'The Pressure Vault', choice: 'Shatter the seals',
      story: 'A ring of stone plugs traps the heat beneath the city. Call the dragons to split the plugs and open a direct route to the hearths.',
      setup: pod(831106, 'Temur Roar', 'hard', ['Growing Threat', 'craig'], ['Silverquill Statement', 'olivia'], ['Party Time', 'jake']),
      bonus: 'Win with at least 9 lands and your commander in play.', condition: s => s.lands >= 9 && s.commander > 0,
      tip: 'Use your early turns to find all three colors, then protect Ureni through combat for another chance at a Dragon.',
      victory: 'The last plug falls into the crater. Heat rises through the reopened channels and the bronze door swings free.',
    },
    {
      id: 'ember-regent', title: 'The Last Ember',
      story: 'The regent cups the ember in iron hands, afraid the broken crown will let it die. Cross the molten hall and reunite all three pieces.',
      setup: pod(831208, 'Breed Lethality', 'hard', ['Eldrazi Unbound', 'josh'], ['Endless Punishment', 'jimmy'], ['Draconic Rage', 'ashlen']),
      bonus: 'Win with your commander, at least 3 creatures and 20 life.', condition: s => s.commander > 0 && s.creatures >= 3 && s.life >= 20,
      tip: 'Spread counters over several creatures before Atraxa’s end step and use her lifelink to recover life in combat.',
      victory: 'The ember catches in the glass heart. Warmth races down the mountain and the bells of the Cinder Port ring clear again.',
    },
  ];
})();
