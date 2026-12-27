// A chapter has one active route. Winning the other route changes the next
// finale, while previously seen endings stay in the chronicle.
'use strict';
(() => {
  const U = globalThis.MTG || (globalThis.MTG = {});
  const route = {
    'ember-seawall': {
      approach: 'The boatwrights ferry your riders under the fort’s guns.',
      fate: 'Behind the repaired seawall the boatwrights build a floating market, with a berth for every village.',
    },
    'ember-blockade': {
      approach: 'The captured flagship draws the fort’s fire while you land.',
      fate: 'Free of the admiral’s toll, the red sails return each winter carrying grain from the southern islands.',
    },
    'ember-springs': {
      approach: 'The springs cool a path through the molten roots to the guardian.',
      fate: 'Warm springs wind through the Glasswood. A grove of young trees rings like tiny bells in the rain.',
    },
    'ember-forges': {
      approach: 'The smiths bring a tempered cradle for the heart. The guardian demands proof that it can hold.',
      fate: 'The glassworks opens its doors to apprentices. Every house receives a lantern that burns through the longest night.',
    },
    'ember-keepers': {
      approach: 'With the keepers beside you, the locks on the regent’s hall turn one by one.',
      fate: 'The keepers melt their last bronze key into a bell. From now on any village can call them to open a gate.',
    },
    'ember-seals': {
      approach: 'A jet of steam lifts the iron grate. The regent turns to face you.',
      fate: 'Heat runs freely through the mountain. Every hearth has a small brass wheel, and every family turns its own.',
    },
  };
  const endingTitles = [
    'The Harbor of Bells', 'A Hearth in Every Boat', 'The Lantern Guild', 'A Thousand Little Suns',
    'The Keepers of the Tide', 'The Spring Fleet', 'The Red Sail Compact', 'The Open Crown',
  ];
  U.soloEnding = key => {
    if (typeof key !== 'string') return null;
    const ids = key.split('/');
    const choices = [['ember-seawall','ember-blockade'], ['ember-springs','ember-forges'], ['ember-keepers','ember-seals']];
    if (ids.length !== choices.length || ids.some((id, i) => !choices[i].includes(id))) return null;
    const number = ids.reduce((value, id, i) => value * 2 + choices[i].indexOf(id), 0);
    return { title: endingTitles[number], paths: ids, passages: ids.map(id => route[id].fate) };
  };

  U.soloMissionStory = (steps, stage) => {
    const choice = stage.book === 'ember' && stage.boss && steps.find(s => s.chapter === stage.chapter && s.chosen);
    return choice ? route[choice.id].approach + ' ' + stage.story : stage.story;
  };

  // Try the current route, then change one chapter, two, or all three.
  // Return just the encounters to win, keeping the epilogue a surprise.
  U.soloEndingTrail = ({ ember, endings }) => {
    if (!endings.length || endings.length === endingTitles.length) return [];
    const choices = ember.filter(s => s.choice);
    for (const mask of [0, 1, 2, 4, 3, 5, 6, 7]) {
      const route = choices.filter(s => s.chosen !== Boolean(mask & (1 << (s.chapter - 1))));
      if (!endings.includes(route.map(s => s.id).join('/'))) {
        return [...route.filter(s => !s.chosen), ember.at(-1)];
      }
    }
    return [];
  };

  U.soloNextMission = steps => steps.find(s => !s.locked && !s.cleared && !s.optional)
    || steps.find(s => !s.cleared) || steps.find(s => !s.mastered) || steps[0];
})();
