// ===== util.js =====
'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});

// Presentation-only English localization. The rules engine deliberately keeps
// its stable internal prompts and logs; every player-facing string passes
// through this layer before it reaches the DOM. Longer phrases come first so
// card-specific prompts remain natural instead of becoming word-for-word text.
const uiWord = word => new RegExp(`(?<![\\p{L}\\p{N}_])${word}(?![\\p{L}\\p{N}_])`, 'gu');

// Complete phrases and missing inflections from card choices, ability labels,
// combat, logs, and AI explanations. These remain presentation-only: internal
// decision prompts and action keys are unchanged.
const UI_ENGLISH_ADDITIONS = [
  ["You proliferira", "You proliferate"],
  ["Istraga", "Investigate"],
  ["Oba", "Both"],
  ["cinka", "snitches"],
  ["Istrage", "Investigate"],
  ["Monarh", "Monarch"],
  ["Izvor", "Source"],
  ["Izbor", "Choice"],
  ["Vojnici", "Soldiers"],
  ["Foodovi", "Food tokens"],
  ["Gnomi", "Gnomes"],
  ["Kazna", "Punishment"],
  ["Akcija", "Action"],
  ["Vjeverice", "Squirrels"],
  ["Vjeverica", "Squirrel"],
  ["Insekti", "Insects"],
  ["Zapamti", "Remember"],
  ["Roboti", "Robots"],
  ["Saprolinzi", "Saprolings"],
  ["Stani", "Stop"],
  ["Reanimacija", "Reanimation"],
  ["Tapovano", "Tapped"],
  ["Impuls", "Impulse"],
  ["izgubljen", "lost"],
  ["Citizeni", "Citizens"],
  ["Poglavlje", "Chapter"],
  ["poglavlje", "chapter"],
  ["pogodak", "hit"],
  ["pohranjuje", "stores"],
  ["neblokabilan", "unblockable"],
  ["Neblokabilan haste", "Unblockable and haste"],
  ["ostalima", "to other creatures"],
  ["tapira", "taps"],
  ["tapuje", "taps"],
  ["nalazi", "finds"],
  ["Tapped Treasurei", "Tapped Treasures"],
  ["opciono", "optional"],
  ["Opciono", "Optional"],
  ["nagrada", "reward"],
  ["2 Treasura", "2 Treasures"],
  ["Dupli", "Double"],
  ["Gubi 1", "Lose 1 life"],
  ["Gubi 2", "Lose 2 life"],
  ["Gubi |P−T|", "Lose life equal to |P−T|"],
  ["lanac", "chain"],
  ["Kazni enchantment", "Punish enchantments"],
  ["3 Devila", "3 Devils"],
  ["landovi untapovani", "lands untapped"],
  ["4 vjeverice", "4 Squirrels"],
  ["targetima", "to targets"],
  ["Baza 8/8", "Base 8/8"],
  ["Cascade grantovi", "Grant cascade"],
  ["Fight koga?", "Which creature to fight?"],
  ["Myriad nelegendarnom", "Give myriad to a nonlegendary creature"],
  ["2 Spirita", "2 Spirits"],
  ["2 Warriora", "2 Warriors"],
  ["Masovna reanimacija", "Mass reanimation"],
  ["Edikt + reanimacija", "Edict + reanimation"],
  ["glasa", "votes"],
  ["spell kopiran", "spell copied"],
  ["legendarno", "legendary"],
  ["Myr + uniformisanje", "Myr + token copies"],
  ["ciljan", "targeted"],
  ["zmaj-iluzija", "Dragon Illusion"],
  ["sklanja", "sets aside"],
  ["Letovi modifikovanima", "Flying for modified creatures"],
  ["modifikovanima", "for modified creatures"],
  ["Deseti prsten", "The Tenth Ring"],
  ["Par heroja", "A pair of heroes"],
  ["Villainima", "to Villains"],
  ["suspendovan", "suspended"],
  ["Plan ispunjen", "Scheme completed"],
  ["Nevidljivi udar", "Invisible strike"],
  ["saveznicima", "to allies"],
  ["4. spell → Constructi", "Fourth spell → Constructs"],
  ["Sac: legende indestructible", "Sacrifice: legendary creatures gain indestructible"],
  ["Daj krunu", "Give the crown"],
  ["Otvori zatvor", "Open the prison"],
  ["Auto-attach opreme", "Auto-attach Equipment"],
  ["Vojnik + attach", "Soldier + attach"],
  ["2 Vibraniuma", "2 Vibranium tokens"],
  ["Haste malom", "Give haste to a small creature"],
  ["Goad istrage", "Investigate for goaded creatures"],
  ["Clue vojska", "Clue army"],
  ["2 istrage", "Investigate twice"],
  ["2 thoptera", "2 Thopters"],
  ["P/T Ime (npr: 4/4 Angel flying)", "P/T Name (e.g. 4/4 Angel flying)"],
  ["Format: 2/2 Ime [flying]", "Format: 2/2 Name [flying]"],
  ["bez izbora", "no choice"],
  ["izabran tip", "chosen type"],
  ["Vjevericu", "Squirrel"],
  ["glasa protiv", "votes against"],
  ["nosi Bloodthirsty Blade", "is equipped with Bloodthirsty Blade"],
  ["untapuj do pet landova", "untap up to five lands"],
  ["2 goblina", "2 Goblins"],
  ["3 goblina", "3 Goblins"],
  ["Poredaj simultane triggere", "Order simultaneous triggers"],
  ["ne može biti žrtvovan", "cannot be sacrificed"],
  ["Postani kopija nontoken artefakta", "Become a copy of a nontoken artifact"],
  ["nije uspio", "failed"],
  ["nije uspjela", "failed"],
  ["nije castovao", "did not cast"],
  ["nije napravljen", "was not created"],
  ["je razriješio", "resolved"],
  ["je razriješen", "has resolved"],
  ["je prestala postojati", "ceased to exist"],
  ["je izabrao", "chose"],
  ["koji želiš proliferirati", "you want to proliferate"],
  ["sa kojih permanenata i koliko countera premještaš na Maraudera", "which permanents to move counters from and how many to move onto Marauder"],
  ["Tapni stvorenje defending igrača", "Tap a creature controlled by the defending player"],
  ["Tapuj stvorenje defending igrača", "Tap a creature controlled by the defending player"],
  ["Svi žrtvuju stvorenje", "Each player sacrifices a creature"],
  ["Svi žrtvuju", "Each player sacrifices"],
  ["Svi odbacuju", "Each player discards"],
  ["Svi vuku", "Each player draws"],
  ["Svi gube 1 i vuku", "Each player loses 1 life and draws"],
  ["Svi vuku i gube 1", "Each player draws and loses 1 life"],
  ["Svi gube trećinu", "Each player loses a third of their life"],
  ["Ne plaćam", "Don't pay"],
  ["Do jednog stvorenja igrača", "Up to one creature controlled by"],
  ["do jednog stvorenja igrača", "up to one creature controlled by"],
  ["Do jedne target creature karte iz svog groblja", "Up to one target creature card from your graveyard"],
  ["do jedne karte iz groblja", "up to one card from the graveyard"],
  ["Do 100 creatures dobija +0/+X", "Up to 100 creatures get +0/+X"],
  ["Do 3 artefakta/stvorenja", "Up to 3 artifacts or creatures"],
  ["Egzilaj do 2 artifact/enchantment permanenta", "Exile up to 2 artifacts or enchantments"],
  ["Izaberi do dva spella za besplatno bacanje", "Choose up to two spells to cast for free"],
  ["Kopija stvorenja", "Copy of a creature"],
  ["Token-kopija tvog stvorenja", "Token copy of your creature"],
  ["Kopija hosta", "Copy of the equipped creature"],
  ["Kopija uz komandera", "Copy with your commander"],
  ["Kopija Villaina", "Copy of a Villain"],
  ["Kopija sebe", "Copy of itself"],
  ["Brudiclad: izaberi token čiju kopiju postaju svi ostali tokeni", "Brudiclad: choose a token for all other tokens to become copies of"],
  ["Esix: tokeni postaju kopije", "Esix: tokens become copies of"],
  ["Rite of Replication (kicked): 5 kopija!", "Rite of Replication (kicked): 5 copies!"],
  ["Stvorenje ili enchantment protivnika", "Opponent's creature or enchantment"],
  ["pretvori egziliranu kartu", "Transform an exiled card"],
  ["Pretvori egziliranu kartu", "Transform an exiled card"],
  ["-2 života, on vuče 2", "Lose 2 life; that player draws 2"],
  ["Fast Forward: svi protivnički goadovani!", "Fast Forward: all opposing creatures goaded!"],
  ["Goad stvorenje tog igrača", "Goad a creature controlled by that player"],
  ["dok je Hot Pursuit na bojnom polju", "while Hot Pursuit is on the battlefield"],
  ["je glasao", "voted"],
  ["The Ring: bloker se žrtvuje", "The Ring: sacrifice the blocker"],
  ["Bident: protivnička stvorenja napadaju ovaj potez ako mogu.", "Bident: opposing creatures attack this turn if able."],
  ["Taunt from the Rampart: svi goadovani i ne mogu blokirati!", "Taunt from the Rampart: all opposing creatures are goaded and cannot block!"],
  ["Ultimate Nullification: sva stvorenja i groblja egzilirana!", "Ultimate Nullification: all creatures and graveyards exiled!"],
  ["The Five Arrive: sve na sto!", "The Five Arrive: everything onto the battlefield!"],
  ["Warrior tokeni prema target playeru", "Warrior tokens based on target player's creature count"],
  ["Vow counter na (ostale žrtvuješ):", "Put a vow counter on (sacrifice the rest):"],
  ["svima protivnika", "to all opposing creatures"],
  ["Stvorenja za uništenje (žrtvuješ isti broj)", "Creatures to destroy (sacrifice the same number)"],
  ["Tri različita stvorenja (redom 1, 2, 3 countera)", "Three different creatures (1, 2, and 3 counters respectively)"],
  ["Stvorenje snage 2 ili manje", "Creature with power 2 or less"],
  ["napadač manje snage", "attacker with lower power"],
  ["Stvorenje base 5/5", "Creature with base power and toughness 5/5"],
  ["stvorenje prema broju countera", "creature based on the number of counters"],
  ["counteri Elrondu", "counters on Elrond"],
  ["+1/+1 Psima", "+1/+1 to Dogs"],
  ["Vrati svoje u ruku:", "Return your permanents to hand:"],
  ["boja mane", "color of mana"],
  ["1 od 2", "1 of 2"],
  ["5 boja", "5 colors"],
  ["Do jedno stvorenje dobija 3 countera", "Up to one creature gets 3 counters"],
  ["Žrtvuj 2 artefakta", "Sacrifice 2 artifacts"],
  ["Tapni 2 artefakta", "Tap 2 artifacts"],
  ["neblokiran", "unblockable"],
  ["triggere", "triggers"],
  ["Servi", "Servos"],
  ["protivnicima", "to opponents"],
  ["Nema akcije", "No action"],
  ["nema akcije", "no action"],
  ["Akcija se ne može mapirati u simulirani snapshot.", "The action cannot be mapped to the simulated snapshot."],
  ["akcija se ne može mapirati u simulirani snapshot.", "the action cannot be mapped to the simulated snapshot."],
  ["AI simulacija je mutirala live GameState.", "The AI simulation mutated the live GameState."],
  ["aI simulacija je mutirala live GameState.", "the AI simulation mutated the live GameState."],
  ["smanjuje najveću prijetnju", "reduces the greatest threat"],
  ["razvija ili čuva resurse", "develops or preserves resources"],
  ["najvrjedniji legalan izbor", "the most valuable legal choice"],
  ["Najveća javna prijetnja je Player", "The greatest public threat is Player"],
  ["najveća javna prijetnja je Player", "the greatest public threat is Player"],
  ["Redoslijed replacement efekata za tokene — koji primjenjuješ sljedeći?", "Order of token replacement effects — which do you apply next?"],
  ["redoslijed replacement efekata za tokene — koji primjenjuješ sljedeći?", "order of token replacement effects — which do you apply next?"],
  ["Poredaj simultane triggere (dno stacka → vrh stacka)", "Order simultaneous triggers (bottom of stack → top of stack)"],
  ["poredaj simultane triggere (dno stacka → vrh stacka)", "order simultaneous triggers (bottom of stack → top of stack)"],
  ["Stvorenje koje kontrolišeš", "Creature you control"],
  ["stvorenje koje kontrolišeš", "creature you control"],
  ["Stvorenje koje ne kontrolišeš", "Creature you do not control"],
  ["stvorenje koje ne kontrolišeš", "creature you do not control"],
  ["Stvorenje koje ti je nanijelo štetu", "Creature that dealt damage to you"],
  ["stvorenje koje ti je nanijelo štetu", "creature that dealt damage to you"],
  ["Stvorenje kojem nanosi štetu", "Creature to deal damage to"],
  ["stvorenje kojem nanosi štetu", "creature to deal damage to"],
  ["koja boja mane?", "which color of mana?"],
  ["nema legalnu metu", "has no legal target"],
  ["nema legalnih meta", "has no legal targets"],
  ["Iste mete", "Same targets"],
  ["iste mete", "same targets"],
  ["Nove mete", "New targets"],
  ["nove mete", "new targets"],
  ["efekat rješavaš ručno (sudija-panel)", "resolve this effect manually (Judge panel)"],
  ["mana nije plaćena", "mana was not paid"],
  ["vraća se sljedećeg upkeepa", "returns at the next upkeep"],
  ["meta aure nestala — ide u groblje", "the Aura's target is gone — it goes to the graveyard"],
  ["koju manu proizvodiš?", "which mana do you produce?"],
  ["koji counter uklanjaš?", "which counter do you remove?"],
  ["koji counter premještaš?", "which counter do you move?"],
  ["Tapuj stvorenje (cijena — npr. station)", "Tap a creature (cost — e.g. station)"],
  ["tapuj stvorenje (cijena — npr. station)", "tap a creature (cost — e.g. station)"],
  ["Ukloni counter sa stvorenja (cijena)", "Remove a counter from a creature (cost)"],
  ["ukloni counter sa stvorenja (cijena)", "remove a counter from a creature (cost)"],
  ["odgovarajući permanent", "eligible permanent"],
  ["Ne može biti blokiran", "Cannot be blocked"],
  ["ne može biti blokiran", "cannot be blocked"],
  ["ne može blokirati", "cannot block"],
  ["ne mogu blokirati", "cannot block"],
  ["ne može aktivirati sposobnosti ovaj potez", "cannot activate abilities this turn"],
  ["Regeneriši glodara", "Regenerate a Rodent"],
  ["regeneriši glodara", "regenerate a Rodent"],
  ["regeneracijski štit", "regeneration shield"],
  ["zelena stvorenja", "green creatures"],
  ["Stvorenje s counterom", "Creature with a counter"],
  ["stvorenje s counterom", "creature with a counter"],
  ["napao sa 3+ stvorenja", "attacked with 3+ creatures"],
  ["Postani kopija", "Become a copy"],
  ["postani kopija", "become a copy"],
  ["Kojeg komandera u ruku?", "Which commander goes to your hand?"],
  ["kojeg komandera u ruku?", "which commander goes to your hand?"],
  ["bez taxe", "without commander tax"],
  ["Nonbasic land protivnika", "Opponent's nonbasic land"],
  ["nonbasic land protivnika", "opponent's nonbasic land"],
  ["izaberi još ili završi", "choose more or finish"],
  ["stvorenje s najmanjim toughnessom", "creature with the lowest toughness"],
  ["izaberi tip stvorenja za protection", "choose a creature type for protection"],
  ["stvorenje različite snage", "creature with a different power"],
  ["Različite snage", "Different powers"],
  ["različite snage", "different powers"],
  ["Može staviti counter na sebe", "May put a counter on itself"],
  ["može staviti counter na sebe", "may put a counter on itself"],
  ["sva šteta ovog poteza je spriječena", "all damage this turn is prevented"],
  ["svaki tvoj combat", "each of your combats"],
  ["Jedno do tri stvorenja", "One to three creatures"],
  ["jedno do tri stvorenja", "one to three creatures"],
  ["Još jedan", "One more"],
  ["još jedan", "one more"],
  ["sačuvaj jedno stvorenje snage", "keep one creature with power"],
  ["Egzil Zombija, vrati Humane", "Exile Zombies, return Humans"],
  ["egzil Zombija, vrati Humane", "exile Zombies, return Humans"],
  ["ovog combata", "this combat"],
  ["je spreman u egzilu", "is ready in exile"],
  ["na drugim stvorenjima", "on other creatures"],
  ["Drugo tvoje stvorenje", "Another creature you control"],
  ["drugo tvoje stvorenje", "another creature you control"],
  ["Drugo svoje stvorenje", "Another creature you control"],
  ["drugo svoje stvorenje", "another creature you control"],
  ["Primaoci countera", "Counter recipients"],
  ["primaoci countera", "counter recipients"],
  ["Tvoje za fight", "Your creature for the fight"],
  ["tvoje za fight", "your creature for the fight"],
  ["Protivničko za fight", "Opponent's creature for the fight"],
  ["protivničko za fight", "opponent's creature for the fight"],
  ["Tvoje za pump/fight", "Your creature to buff and fight"],
  ["tvoje za pump/fight", "your creature to buff and fight"],
  ["Do jedno protivničko", "Up to one opponent's creature"],
  ["do jedno protivničko", "up to one opponent's creature"],
  ["Sa kojeg permanenta?", "From which permanent?"],
  ["sa kojeg permanenta?", "from which permanent?"],
  ["Na koji permanent?", "To which permanent?"],
  ["na koji permanent?", "to which permanent?"],
  ["Permanent za uklanjanje", "Permanent to remove counters from"],
  ["permanent za uklanjanje", "permanent to remove counters from"],
  ["Vrati prazni Bloom", "Return Bloom with no counters"],
  ["vrati prazni Bloom", "return Bloom with no counters"],
  ["Neko izgubio 4+ života → vuci", "Someone lost 4+ life → draw"],
  ["neko izgubio 4+ života → vuci", "someone lost 4+ life → draw"],
  ["Protivnici koji su izgubili život žrtvuju najjače", "Opponents who lost life sacrifice their strongest creature"],
  ["protivnici koji su izgubili život žrtvuju najjače", "opponents who lost life sacrifice their strongest creature"],
  ["stvorenje najveće snage", "creature with the greatest power"],
  ["želiš li vući kartu?", "would you like to draw a card?"],
  ["Vrati stvorenje iste MV", "Return a creature with the same mana value"],
  ["vrati stvorenje iste MV", "return a creature with the same mana value"],
  ["Vrati stvorenje iste mana vrijednosti", "Return a creature with the same mana value"],
  ["vrati stvorenje iste mana vrijednosti", "return a creature with the same mana value"],
  ["Job select: na kojeg Hero tokena zakačiti opremu?", "Job select: which Hero token should the Equipment attach to?"],
  ["job select: na kojeg Hero tokena zakačiti opremu?", "job select: which Hero token should the Equipment attach to?"],
  ["Do jednog instant/sorcery spella iz groblja branioca", "Up to one instant or sorcery spell from the defending player's graveyard"],
  ["do jednog instant/sorcery spella iz groblja branioca", "up to one instant or sorcery spell from the defending player's graveyard"],
  ["Izbaci iz borbe", "Remove from combat"],
  ["izbaci iz borbe", "remove from combat"],
  ["aktiviranu ili trigerovanu sposobnost", "activated or triggered ability"],
  ["Egzilaj dok Auracite ne ode", "Exile until Auracite leaves"],
  ["egzilaj dok Auracite ne ode", "exile until Auracite leaves"],
  ["Vrhnje 4: land u ruku, ostalo u groblje", "Top 4: land to hand, the rest to the graveyard"],
  ["vrhnje 4: land u ruku, ostalo u groblje", "top 4: land to hand, the rest to the graveyard"],
  ["Šteta jednaka snazi", "Damage equal to power"],
  ["šteta jednaka snazi", "damage equal to power"],
  ["Oboje odbacuju ili žrtvuju", "Both players discard or sacrifice"],
  ["oboje odbacuju ili žrtvuju", "both players discard or sacrifice"],
  ["Žrtvuj bilo koliko, vuci toliko", "Sacrifice any number, draw that many"],
  ["žrtvuj bilo koliko, vuci toliko", "sacrifice any number, draw that many"],
  ["bilo koliko", "any number"],
  ["svim tvojim stvorenjima", "all creatures you control"],
  ["Counteri jednaki Szarel snazi", "Counters equal to Szarel's power"],
  ["counteri jednaki Szarel snazi", "counters equal to Szarel's power"],
  ["Pamti koliko je puta napalo", "Track how many times it attacked"],
  ["pamti koliko je puta napalo", "track how many times it attacked"],
  ["Dodatna borba i untap", "Additional combat and untap"],
  ["dodatna borba i untap", "additional combat and untap"],
  ["Žrtvuj Gitroga", "Sacrifice The Gitrog Monster"],
  ["žrtvuj Gitroga", "sacrifice The Gitrog Monster"],
  ["Žrtvuj land ili Gitroga", "Sacrifice a land or The Gitrog Monster"],
  ["žrtvuj land ili Gitroga", "sacrifice a land or The Gitrog Monster"],
  ["loyalty za Garruka", "loyalty for Garruk"],
  ["se bori s Grothamom", "fights Grothama"],
  ["Vrati ukradeno", "Return the stolen permanent"],
  ["vrati ukradeno", "return the stolen permanent"],
  ["Vrati ukradene", "Return stolen permanents"],
  ["vrati ukradene", "return stolen permanents"],
  ["X šteta u:", "X damage to:"],
  ["x šteta u:", "x damage to:"],
  ["Šteta u:", "Damage to:"],
  ["šteta u:", "damage to:"],
  ["štete u:", "damage to:"],
  ["dodatna mana tipa koji je", "additional mana of a type produced by"],
  ["Prebaci štetu", "Redirect damage"],
  ["prebaci štetu", "redirect damage"],
  ["Bori se s:", "Fight:"],
  ["bori se s:", "fight:"],
  ["Izbor protivnika", "Opponent's choice"],
  ["izbor protivnika", "opponent's choice"],
  ["ne tebe", "not you"],
  ["Svako melje 1", "Each player mills 1"],
  ["svako melje 1", "each player mills 1"],
  ["Svako stvorenje 1 štetu kontroloru", "Each creature deals 1 damage to its controller"],
  ["svako stvorenje 1 štetu kontroloru", "each creature deals 1 damage to its controller"],
  ["Lord of Pain: ko prima štetu?", "Lord of Pain: who takes the damage?"],
  ["lord of Pain: ko prima štetu?", "lord of Pain: who takes the damage?"],
  ["Šteta random protivniku", "Damage to a random opponent"],
  ["šteta random protivniku", "damage to a random opponent"],
  ["Protivnički spell ga cilja", "Targeted by an opponent's spell"],
  ["protivnički spell ga cilja", "targeted by an opponent's spell"],
  ["Egzilaj groblje igrača", "Exile a player's graveyard"],
  ["egzilaj groblje igrača", "exile a player's graveyard"],
  ["izaberi stvorenje koje ne kontrolišeš za uništenje", "choose a creature you do not control to destroy"],
  ["Boja mane?", "Color of mana?"],
  ["boja mane?", "color of mana?"],
  ["Token za kopiranje", "Token to copy"],
  ["token za kopiranje", "token to copy"],
  ["Ko pravi Vjevericu?", "Who creates a Squirrel?"],
  ["ko pravi Vjevericu?", "who creates a Squirrel?"],
  ["Pripoji mač", "Attach the sword"],
  ["pripoji mač", "attach the sword"],
  ["Zamijeni život s toughness", "Exchange life total with toughness"],
  ["zamijeni život s toughness", "exchange life total with toughness"],
  ["Zamijeni život sa toughness", "Exchange life total with toughness"],
  ["zamijeni život sa toughness", "exchange life total with toughness"],
  ["Defenderi mogu napasti", "Defenders can attack"],
  ["defenderi mogu napasti", "defenders can attack"],
  ["Defender može napasti", "Defender can attack"],
  ["defender može napasti", "defender can attack"],
  ["Defender: haste + napad po toughness", "Defender: haste + attack using toughness"],
  ["defender: haste + napad po toughness", "defender: haste + attack using toughness"],
  ["Protivnici žrtvuju najjače + gube 3", "Opponents sacrifice their strongest creature and lose 3 life"],
  ["protivnici žrtvuju najjače + gube 3", "opponents sacrifice their strongest creature and lose 3 life"],
  ["Egzilaj u urnu", "Exile into the Urn"],
  ["egzilaj u urnu", "exile into the Urn"],
  ["ne smiješ napadati vlasnika", "you cannot attack its controller"],
  ["Tajni izbor", "Secret choice"],
  ["tajni izbor", "secret choice"],
  ["tajno izaberi protivnika", "secretly choose an opponent"],
  ["izaberi izvor štete", "choose a damage source"],
  ["Glasaj protiv igrača", "Vote against a player"],
  ["glasaj protiv igrača", "vote against a player"],
  ["pod privremenom kontrolom", "under temporary control"],
  ["Egzilaj nosioca", "Exile the bearer"],
  ["egzilaj nosioca", "exile the bearer"],
  ["na bojnom polju", "on the battlefield"],
  ["Vuci (plati živote)", "Draw (pay life)"],
  ["vuci (plati živote)", "draw (pay life)"],
  ["Poredaj vrh (prva izabrana ide na vrh):", "Order the top cards (first chosen goes on top):"],
  ["poredaj vrh (prva izabrana ide na vrh):", "order the top cards (first chosen goes on top):"],
  ["prva karta najdublje", "first card goes lowest"],
  ["Nova ruka od 7", "New hand of 7 cards"],
  ["nova ruka od 7", "new hand of 7 cards"],
  ["izaberi spellove koje bacaš besplatno", "choose spells to cast for free"],
  ["Flying counter-stvorenjima", "Flying for creatures with counters"],
  ["flying counter-stvorenjima", "flying for creatures with counters"],
  ["Do kraja poteza", "Until end of turn"],
  ["do kraja poteza", "until end of turn"],
  ["Pola života", "Half of the life total"],
  ["pola života", "half of the life total"],
  ["stvorenja umrla ovaj potez", "creatures that died this turn"],
  ["Štit: vrati u ruku pri smrti", "Shield: return to hand when it dies"],
  ["štit: vrati u ruku pri smrti", "shield: return to hand when it dies"],
  ["Token ode", "Token leaves"],
  ["token ode", "token leaves"],
  ["Goad njegovo stvorenje", "Goad their creature"],
  ["goad njegovo stvorenje", "goad their creature"],
  ["land nije spell i ne može se igrati ovom \"cast\" dozvolom; ostaje u egzilu", "a land is not a spell and cannot be played with this cast permission; it stays in exile"],
  ["igraj u potezu napada commanderom", "play during a turn when you attacked with a commander"],
  ["Dupli tokeni", "Double tokens"],
  ["dupli tokeni", "double tokens"],
  ["Igrač čija stvorenja brojiš", "Player whose creatures you count"],
  ["igrač čija stvorenja brojiš", "player whose creatures you count"],
  ["Gubitak života", "Life loss"],
  ["gubitak života", "life loss"],
  ["Čija stvorenja brojimo?", "Whose creatures do we count?"],
  ["čija stvorenja brojimo?", "whose creatures do we count?"],
  ["Vuci kartu, preuzmi Kozu i stavi -1/-1 counter", "Draw a card, take control of the Goat, and put a -1/-1 counter on it"],
  ["vuci kartu, preuzmi Kozu i stavi -1/-1 counter", "draw a card, take control of the Goat, and put a -1/-1 counter on it"],
  ["je preuzeo", "took control of"],
  ["Pretvori u Treasure", "Turn into a Treasure"],
  ["pretvori u Treasure", "turn into a Treasure"],
  ["sve druge tipove i sposobnosti", "all other types and abilities"],
  ["Bilo koji broj", "Any number of"],
  ["bilo koji broj", "any number of"],
  ["sa kojih uklanjaš countere", "to remove counters from"],
  ["Širi zarazu", "Spread the infection"],
  ["širi zarazu", "spread the infection"],
  ["Proliferate kad se tapuje", "Proliferate when it becomes tapped"],
  ["proliferate kad se tapuje", "proliferate when it becomes tapped"],
  ["Sljedeća karta iznad nje na dnu", "Next card above it on the bottom"],
  ["sljedeća karta iznad nje na dnu", "next card above it on the bottom"],
  ["Karta na samo dno biblioteke", "Card for the very bottom of the library"],
  ["karta na samo dno biblioteke", "card for the very bottom of the library"],
  ["Koji permanenti koji su proliferirani phases out?", "Which permanents that proliferated should phase out?"],
  ["koji permanenti koji su proliferirani phases out?", "which permanents that proliferated should phase out?"],
  ["Ciljano stvorenje", "Target creature"],
  ["ciljano stvorenje", "target creature"],
  ["Soul-Guide Lantern: groblja protivnika egzilirana.", "Soul-Guide Lantern: opponents' graveyards exiled."],
  ["soul-Guide Lantern: groblja protivnika egzilirana.", "soul-Guide Lantern: opponents' graveyards exiled."],
  ["countere sa:", "counters from:"],
  ["Sljedeći spell plaćaš životom", "Pay life for the next spell"],
  ["sljedeći spell plaćaš životom", "pay life for the next spell"],
  ["Sljedeći spell plaćaš životima", "Pay life for the next spell"],
  ["sljedeći spell plaćaš životima", "pay life for the next spell"],
  ["Ne-outlaw", "Non-Outlaw"],
  ["ne-outlaw", "non-Outlaw"],
  ["Slava (ukradu ti stvorenje)", "Fame (they take your creature)"],
  ["slava (ukradu ti stvorenje)", "fame (they take your creature)"],
  ["Bogatstvo (karta+Treasure protivniku)", "Fortune (opponent draws and creates a Treasure)"],
  ["bogatstvo (karta+Treasure protivniku)", "fortune (opponent draws and creates a Treasure)"],
  ["izaberi šta aura enchanta", "choose what the Aura enchants"],
  ["Progutaj stvorenje", "Swallow a creature"],
  ["progutaj stvorenje", "swallow a creature"],
  ["Kit oslobađa", "Whale releases"],
  ["kit oslobađa", "whale releases"],
  ["kit je otišao", "the Whale has left"],
  ["Daj stvorenje Elrondovom vlasniku", "Give a creature to Elrond's controller"],
  ["daj stvorenje Elrondovom vlasniku", "give a creature to Elrond's controller"],
  ["Nagrada za glasanje", "Reward for voting"],
  ["nagrada za glasanje", "reward for voting"],
  ["ne može napasti svog vlasnika", "cannot attack its owner"],
  ["za iste glasove", "for matching votes"],
  ["da uđe untapped?", "so it enters untapped?"],
  ["Kopije za ostala stvorenja", "Copies for other creatures"],
  ["kopije za ostala stvorenja", "copies for other creatures"],
  ["Plargg and Nassari — izaberi kartu koju kaster ne može baciti", "Plargg and Nassari — choose a card the caster cannot cast"],
  ["plargg and Nassari — izaberi kartu koju kaster ne može baciti", "plargg and Nassari — choose a card the caster cannot cast"],
  ["za besplatno bacanje", "to cast for free"],
  ["do četiri mete za podjelu 4 štete", "choose up to four targets to divide 4 damage"],
  ["jedna ili dvije mete", "one or two targets"],
  ["šteta svakoj meti", "damage to each target"],
  ["Furygale Flocking: elementali za svakog protivnika!", "Furygale Flocking: Elementals for each opponent!"],
  ["furygale Flocking: elementali za svakog protivnika!", "furygale Flocking: Elementals for each opponent!"],
  ["Jocasta se vraća iz groblja u napad!", "Jocasta returns from the graveyard attacking!"],
  ["jocasta se vraća iz groblja u napad!", "jocasta returns from the graveyard attacking!"],
  ["DESET PRSTENOVA", "TEN RINGS"],
  ["dESET PRSTENOVA", "tEN RINGS"],
  ["Zaštiti legendu", "Protect a legendary creature"],
  ["zaštiti legendu", "protect a legendary creature"],
  ["izaberi tip stvorenja", "choose a creature type"],
  ["sva groblja", "all graveyards"],
  ["ga smije pogledati i igrati", "may look at it and play it"],
  ["ga smije igrati besplatno", "may play it for free"],
  ["do tvog sljedećeg poteza", "until your next turn"],
  ["Sljedeći izabrani tip ima flash", "The next spell of the chosen type has flash"],
  ["sljedeći izabrani tip ima flash", "the next spell of the chosen type has flash"],
  ["može kao flash", "can be cast as though it had flash"],
  ["se veže za", "attaches to"],
  ["vrati vlasnicima", "return to their owners"],
  ["za odraz štete", "to reflect damage"],
  ["Odrazi combat štetu", "Reflect combat damage"],
  ["odrazi combat štetu", "reflect combat damage"],
  ["Traži Galactusa", "Search for Galactus"],
  ["traži Galactusa", "search for Galactus"],
  ["Usmjeri napad", "Redirect the attack"],
  ["usmjeri napad", "redirect the attack"],
  ["Ko postaje monarh?", "Who becomes the monarch?"],
  ["ko postaje monarh?", "who becomes the monarch?"],
  ["napadaču na monarha", "to an attacker attacking the monarch"],
  ["Zatvori stvorenje", "Imprison a creature"],
  ["zatvori stvorenje", "imprison a creature"],
  ["je u zatvoru dok protivnik ne postane monarh", "is imprisoned until an opponent becomes the monarch"],
  ["Martial Coup: prevrat! Sva ostala stvorenja uništena.", "Martial Coup: all other creatures destroyed."],
  ["martial Coup: prevrat! Sva ostala stvorenja uništena.", "martial Coup: all other creatures destroyed."],
  ["Nezaustavljeni napad krade Jewel", "An unblocked attack steals the Jewel"],
  ["nezaustavljeni napad krade Jewel", "an unblocked attack steals the Jewel"],
  ["Egzilaj skupe", "Exile high-mana-value permanents"],
  ["egzilaj skupe", "exile high-mana-value permanents"],
  ["BOMBA: uništi sve osim artefakata/landova", "BOMB: destroy everything except artifacts and lands"],
  ["bOMBA: uništi sve osim artefakata/landova", "bOMB: destroy everything except artifacts and lands"],
  ["Stavi u napad:", "Put onto the battlefield attacking:"],
  ["stavi u napad:", "put onto the battlefield attacking:"],
  ["Protivničko ne-commander stvorenje", "Opponent's noncommander creature"],
  ["protivničko ne-commander stvorenje", "opponent's noncommander creature"],
  ["dok ima shield counter", "while it has a shield counter"],
  ["Vrati kontrolu", "Return control"],
  ["vrati kontrolu", "return control"],
  ["se vraća vlasniku", "returns to its owner"],
  ["nisi napao", "you did not attack"],
  ["Esix: tokeni mogu postati kopije kojeg stvorenja?", "Esix: which creature can the tokens become copies of?"],
  ["esix: tokeni mogu postati kopije kojeg stvorenja?", "esix: which creature can the tokens become copies of?"],
  ["vidljivo tebi", "visible to you"],
  ["8 istoimenih artefakata", "8 artifacts with the same name"],
  ["Counter noncreature osim {3}", "Counter a noncreature spell unless its controller pays {3}"],
  ["counter noncreature osim {3}", "counter a noncreature spell unless its controller pays {3}"],
  ["Counter osim {2}", "Counter unless its controller pays {2}"],
  ["counter osim {2}", "counter unless its controller pays {2}"],
  ["se vraća", "returns"],
  ["se regeneriše", "regenerates"],
  ["se miješa u library", "is shuffled into the library"],
  ["se untapuje", "untaps"],
  ["se transformiše", "transforms"],
  ["se može baciti", "may be cast"],
  ["stvorenje koje kontroliše", "a creature controlled by"],
  ["ne može", "cannot"],
  ["ne smije", "cannot attack"],
  ["sve ostale", "all others"],
  ["za ruku", "for your hand"],
  ["na battlefield", "onto the battlefield"],
  ["u library", "into the library"],
  ["u ruke", "to hand"],
  ["umjesto groblja", "instead of going to the graveyard"],
  ["iz groblja igrača", "from the graveyard of"],
  ["u ruku igrača", "to the hand of"],
  ["stvorenje igrača", "creature controlled by"],
  ["stvorenja igrača", "creatures controlled by"],
  ["stvorenje od", "creature controlled by"],
  ["artefakt protivnika", "opponent's artifact"],
  ["Artefakt protivnika", "Opponent's artifact"],
  ["nonland protivnika", "opponent's nonland permanent"],
  ["šteta protivnicima", "damage to opponents"],
  ["štete protivnicima", "damage to opponents"],
  ["Šteta protivnicima", "Damage to opponents"],
  ["Šteta protivniku", "Damage to an opponent"],
  ["šteta protivniku", "damage to an opponent"],
  ["šteta kontroloru", "damage to its controller"],
  ["šteta svima", "damage to everyone"],
  ["šteta bilo čemu", "damage to any target"],
  ["šteta braniocu", "damage to the defending player"],
  ["Šteta braniocu", "Damage to the defending player"],
  ["jedna karta", "one card"],
  ["još ili", "more or"],
  ["Do četiri", "Up to four"],
  ["do četiri", "up to four"],
  ["Do tri", "Up to three"],
  ["do tri", "up to three"],
  ["Do dvije", "Up to two"],
  ["do dvije", "up to two"],
  ["Do dva", "Up to two"],
  ["do dva", "up to two"],
  ["Do jednog", "Up to one"],
  ["do jednog", "up to one"],
  ["Do jedne", "Up to one"],
  ["do jedne", "up to one"],
  ["Do jedan", "Up to one"],
  ["do jedan", "up to one"],
  ["Do X", "Up to X"],
  ["do X", "up to X"],
  ["Tri vojnika", "Three Soldiers"],
  ["tri vojnika", "three Soldiers"],
  ["Tri različita stvorenja", "Three different creatures"],
  ["tri različita stvorenja", "three different creatures"],
  ["smanjuje", "reduces"],
  ["akcije", "actions"],
  ["javna", "public"],
  ["prijetnja", "threat"],
  ["simulacija", "simulation"],
  ["mutirala", "mutated"],
  ["mod", "mode"],
  ["modova", "modes"],
  ["kopira", "copies"],
  ["prati", "follows"],
  ["nanosi", "deals"],
  ["planeswalkeru", "to planeswalker"],
  ["planeswalkera", "planeswalker"],
  ["tapovan", "tapped"],
  ["tapovane", "tapped"],
  ["tapovano", "tapped"],
  ["Tapovani", "Tapped"],
  ["tapovani", "tapped"],
  ["tapirano", "tapped"],
  ["tapnut", "tapped"],
  ["sakrij", "hide"],
  ["sakrivena", "hidden"],
  ["sakrivenu", "hidden"],
  ["sakrivene", "hidden"],
  ["skrivenih", "hidden"],
  ["boju", "color"],
  ["napao", "attacked"],
  ["Postani", "Become"],
  ["postani", "become"],
  ["kontekstualne", "contextual"],
  ["razriješene", "resolved"],
  ["neprijateljski", "enemy"],
  ["proliferirati", "proliferate"],
  ["triggeri", "triggers"],
  ["Maraudera", "Marauder"],
  ["maraudera", "marauder"],
  ["enchantmenta", "enchantments"],
  ["enchantmenti", "enchantments"],
  ["enchantmente", "enchantments"],
  ["artifacta", "artifacts"],
  ["Dobij", "Gain"],
  ["dobij", "gain"],
  ["odbacuju", "discard"],
  ["žrtvuju", "sacrifice"],
  ["uspio", "succeeded"],
  ["uspjela", "succeeded"],
  ["zmajevi", "Dragons"],
  ["zona", "zone"],
  ["castovao", "cast"],
  ["novi", "new"],
  ["izbori", "choices"],
  ["izbora", "choices"],
  ["simultani", "simultaneous"],
  ["napravljen", "created"],
  ["napravljeni", "created"],
  ["klikni", "click"],
  ["playera", "player"],
  ["playeru", "player"],
  ["privremena", "temporary"],
  ["privremene", "temporary"],
  ["privremeno", "temporarily"],
  ["prestala postojati", "ceased to exist"],
  ["SEBE", "YOURSELF"],
  ["sEBE", "yOURSELF"],
  ["pretragu", "search"],
  ["Alphinauda", "Alphinaud"],
  ["alphinauda", "alphinaud"],
  ["pregledaj", "look at"],
  ["odvojeno", "separately"],
  ["nezavisna", "independent"],
  ["izabrao", "chose"],
  ["nepotreban", "unnecessary"],
  ["nazad", "back"],
  ["platiti", "pay"],
  ["egziliranu", "exiled"],
  ["egziliranih", "exiled"],
  ["egzilirana", "exiled"],
  ["egziliran", "exiled"],
  ["egzilu", "exile"],
  ["Zombija", "Zombies"],
  ["zombija", "zombies"],
  ["Humane", "Humans"],
  ["humane", "humans"],
  ["Prvi", "First"],
  ["prvi", "first"],
  ["tog", "that"],
  ["izgubi", "lose"],
  ["Izgubi", "Lose"],
  ["izgubili", "lost"],
  ["izgubio", "lost"],
  ["Birdove", "Birds"],
  ["birdove", "birds"],
  ["necrno", "nonblack"],
  ["necrna", "nonblack"],
  ["Zmajeve", "Dragons"],
  ["zmajeve", "dragons"],
  ["Bijeli", "White"],
  ["bijeli", "white"],
  ["Crni", "Black"],
  ["crni", "black"],
  ["spella", "spell"],
  ["spellova", "spells"],
  ["spellovi", "spells"],
  ["besplatni", "free"],
  ["besplatan", "free"],
  ["gube", "lose"],
  ["ostalo", "the rest"],
  ["landa", "lands"],
  ["landova", "lands"],
  ["Insecti", "Insects"],
  ["insecti", "insects"],
  ["dobijaju", "gain"],
  ["igrati", "play"],
  ["Hamsteri", "Hamsters"],
  ["hamsteri", "hamsters"],
  ["proizveo", "produced"],
  ["kazna", "penalty"],
  ["primi", "take"],
  ["Primi", "Take"],
  ["njihov", "their"],
  ["Dodatna", "Additional"],
  ["dodatna", "additional"],
  ["kopiranje", "copying"],
  ["untapaj", "untap"],
  ["Untapaj", "Untap"],
  ["vjeverica", "Squirrels"],
  ["Foodova", "Foods"],
  ["foodova", "foods"],
  ["Uzmi", "Take"],
  ["uzmi", "take"],
  ["uzima", "takes"],
  ["pravi", "creates"],
  ["Vuk", "Wolf"],
  ["vuk", "wolf"],
  ["defendera", "defender"],
  ["ukupni", "total"],
  ["GOADOVAN", "GOADED"],
  ["gOADOVAN", "gOADED"],
  ["goadovan", "goaded"],
  ["goadovani", "goaded"],
  ["goadovano", "goaded"],
  ["goadovanih", "goaded"],
  ["Obojica", "Both players"],
  ["obojica", "both players"],
  ["Oboje", "Both players"],
  ["oboje", "both players"],
  ["druge", "other"],
  ["porez", "tax"],
  ["Ogra", "Ogre"],
  ["ogra", "ogre"],
  ["vratiti", "return"],
  ["trajno", "permanently"],
  ["Glasaj", "Vote"],
  ["glasaj", "vote"],
  ["protiv", "against"],
  ["combata", "combat"],
  ["uklonjen", "removed"],
  ["potpuna", "full"],
  ["pohranjene", "stored"],
  ["legendu", "legendary creature"],
  ["legenda", "legendary creature"],
  ["glasao", "voted"],
  ["Ring-bearera", "Ring-bearer"],
  ["ring-bearera", "ring-bearer"],
  ["nivo", "level"],
  ["Baxtera", "Baxter"],
  ["baxtera", "baxter"],
  ["Litu", "Lita"],
  ["litu", "lita"],
  ["Pola", "Half"],
  ["pola", "half"],
  ["pri smrti", "when it dies"],
  ["njegovo", "their"],
  ["Myre", "Myr"],
  ["myre", "myr"],
  ["Spiriti", "Spirits"],
  ["spiriti", "spirits"],
  ["dupliraju", "double"],
  ["elementala", "Elementals"],
  ["brojimo", "count"],
  ["Vlasnik", "Owner"],
  ["vlasnik", "owner"],
  ["drvo", "the Tree"],
  ["Jedna", "One"],
  ["jedna", "one"],
  ["Jedan", "One"],
  ["jedan", "one"],
  ["postaju", "become"],
  ["duplirani", "doubled"],
  ["Animiraj", "Animate"],
  ["animiraj", "animate"],
  ["tip", "type"],
  ["Ciljano", "Target"],
  ["ciljano", "target"],
  ["krade", "steals"],
  ["daj", "give"],
  ["slava", "fame"],
  ["bogatstvo", "fortune"],
  ["scryja", "scrying"],
  ["Elrondu", "Elrond"],
  ["elrondu", "elrond"],
  ["prelazi kod", "moves to"],
  ["elfovi", "Elves"],
  ["Tajno", "Secretly"],
  ["tajno", "secretly"],
  ["permanete", "permanents"],
  ["ekstra", "extra"],
  ["branioca", "defending player"],
  ["glasove", "votes"],
  ["ostala", "other"],
  ["egziliraju", "exile"],
  ["crvene", "red"],
  ["originalni", "original"],
  ["Pošta", "Mail"],
  ["pošta", "mail"],
  ["dobijen", "gained"],
  ["monarh", "monarch"],
  ["monarha", "monarch"],
  ["hosta", "the equipped creature"],
  ["Napadači", "Attackers"],
  ["napadači", "attackers"],
  ["preuzima", "takes control of"],
  ["goblina", "Goblin"],
  ["kod", "from"],
  ["pipak", "Tentacle"],
  ["Psima", "Dogs"],
  ["psima", "dogs"],
  ["velika", "great"],
  ["istraga", "investigate"],
  ["ko", "who"],
  ["koje", "that"],
  ["kojem", "which"],
  ["kojih", "which"],
  ["tvojim", "your"],
  ["tipa", "type"],
  ["smije", "may"],
  ["napasti", "attack"],
  ["poredaj", "order"],
  ["Poredaj", "Order"],
  ["ode", "leaves"],
  ["živote", "life"],
  ["upkeepa", "upkeep"],
].map(([source, translation]) => [uiWord(source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), translation]);

const UI_ENGLISH_PRIORITY_RULES = [
  // High-visibility card labels and prompts that otherwise become awkward
  // mixed-language fragments after the generic word pass.
  [/Sačuvaj countere/g, 'Preserve counters'], [/sačuvaj countere/g, 'preserve counters'],
  [/Žrtvuje artefakt/g, 'Sacrifices an artifact'], [/žrtvuje artefakt/g, 'sacrifices an artifact'],
  [/Žrtvuješ/g, 'Sacrifice'], [/žrtvuješ/g, 'sacrifice'],
  [/ne untapuje se/g, 'does not untap'],
  [/Counter \(osim \{3\}\)/g, 'Counter unless its controller pays {3}'],
  [/Permanenti čije countere dupliraš/g, 'Permanents whose counters you double'],
  [/Permanent koji prima countere/g, 'Permanent that receives the counters'],
  [/Permanent sa kojeg pomjeraš countere/g, 'Permanent to move counters from'],
  [/Drugi permanent koji prima countere/g, 'Another permanent that receives the counters'],
  [/Magma Opus: tačno dva permanenta za tapovanje/g, 'Magma Opus: exactly two permanents to tap'],
  [/Žrtvuj drugu Zmiju: tapni permanent i ugasi aktivacije/g,
    'Sacrifice another Serpent: tap a permanent and prevent its activated abilities'],
  [/Tapni i ugasi aktivacije/g, 'Tap and prevent activated abilities'],
  [/Žrtvuj drugu Zmiju/g, 'Sacrifice another Serpent'],
  [/Nekreaturni artefakt/g, 'Noncreature artifact'],
  [/Ciljani igrač/g, 'Target player'], [/ciljani igrač/g, 'target player'],
  [/s vrha/g, 'from the top'], [/S vrha/g, 'From the top'],
  [/smiješ baciti/g, 'you may cast'], [/možeš baciti/g, 'you may cast'],
  [/Do jedno/g, 'Up to one'], [/do jedno/g, 'up to one'],
  [/Do dvije bazne zemlje/g, 'Up to two basic lands'], [/do dvije bazne zemlje/g, 'up to two basic lands'],
  [/Dva Plainsa u ruku/g, 'Two Plains cards to hand'],
  [/dva basica/g, 'two basic lands'], [/Dva basica/g, 'Two basic lands'],
  [/Druga legendarna permanenta/g, 'Another legendary permanent'],
  [/Counter na opremljeno/g, 'Counter on the equipped creature'],
  [/counter na opremljeno/g, 'counter on the equipped creature'],
  [/Counter za Humana/g, 'Counter for a Human'], [/counter za Humana/g, 'counter for a Human'],
  [/Karte za pogođene protivnike/g, 'Cards for opponents dealt damage'],
  [/Treasure za protivnički draw van njegovog poteza/g,
    "Treasure for an opponent's draw outside their turn"],
  [/Counter svakom drugom/g, 'Counter on each other creature'],
  [/Botovi blokiraju tvoj napad/g, 'Bots block your attack'],
  [/Prisilni napadi/g, 'Forced attacks'],
  [/Rasporedi četiri \+1\/\+1 countera/g, 'Distribute four +1/+1 counters'],
  [/Izaberi metu/g, 'Choose target'], [/izaberi metu/g, 'choose target'],
  [/Ne otkrivaj/g, "Don't reveal"], [/ne otkrivaj/g, "don't reveal"],
  [/Do one/g, 'Up to one'], [/do one/g, 'up to one'],
  [/COUNTEROVAN/g, 'COUNTERED'], [/Counterovan/g, 'Countered'], [/counterovan/g, 'countered'],
  [/egzilirano/g, 'exiled'], [/Egzilirano/g, 'Exiled'],
  [/IGRAJ ▶/g, 'PLAY ▶'],
  [/Permanenti indestructible/g, 'Permanents gain indestructible'],
  [/Humani napadaju/g, 'Humans attack'], [/Goblini napadaju/g, 'Goblins attack'],
  [/Ninje napadaju/g, 'Ninjas attack'], [/vojnika napadaju/g, 'Soldiers attack'],
  [/Humani \+1\/\+1/g, 'Humans get +1/+1'],
  [/Counteri svima/g, 'Counters on each creature'],
  [/Karta \+ counteri/g, 'Card + counters'],
  [/Isti counteri/g, 'The same counters'],
  [/Obara letača/g, 'Ground a flyer'],
  [/Karte i Treasuri/g, 'Cards and Treasures'],
  [/Wolf \+ dva Beasta/g, 'Wolf + two Beasts'],
  [/Odbaci do (\d+) u ruci/g, 'Discard down to $1 cards in hand'],
  [/\bDo (?=\d)/g, 'Up to '], [/\bdo (?=\d)/g, 'up to '],
  [uiWord('Žrtvuje'), 'Sacrifices'], [uiWord('žrtvuje'), 'sacrifices'],
  [uiWord('Sačuvaj'), 'Preserve'], [uiWord('sačuvaj'), 'preserve'],
  [uiWord('Dupliraj'), 'Double'], [uiWord('dupliraj'), 'double'],
  [uiWord('Ukradi'), 'Steal'], [uiWord('ukradi'), 'steal'],
  [uiWord('Skini'), 'Remove'], [uiWord('skini'), 'remove'],
  [uiWord('Tapni'), 'Tap'], [uiWord('tapni'), 'tap'],
  [uiWord('Counteri'), 'Counters'], [uiWord('counteri'), 'counters'], [uiWord('countere'), 'counters'], [uiWord('counteru'), 'counter'],
  [uiWord('Artefakata'), 'Artifacts'], [uiWord('artefakata'), 'artifacts'],
  [uiWord('Artefakti'), 'Artifacts'], [uiWord('artefakti'), 'artifacts'],
  [uiWord('Artefakte'), 'Artifacts'], [uiWord('artefakte'), 'artifacts'],
  [uiWord('Artefakta'), 'Artifact'], [uiWord('artefakta'), 'artifact'],
  [uiWord('Artefakt'), 'Artifact'], [uiWord('artefakt'), 'artifact'],
  [uiWord('Permanenti'), 'Permanents'], [uiWord('permanenti'), 'permanents'],
  [uiWord('Karte'), 'Cards'], [uiWord('karte'), 'cards'], [uiWord('Karta'), 'Card'], [uiWord('karta'), 'card'],
  [uiWord('Humani'), 'Humans'], [uiWord('Humana'), 'Human'], [uiWord('Elfovi'), 'Elves'], [uiWord('Ptice'), 'Birds'],
  [uiWord('Goblini'), 'Goblins'], [uiWord('Ninje'), 'Ninjas'], [uiWord('vojnika'), 'Soldiers'],
  [uiWord('napadaju'), 'attack'], [uiWord('baciti'), 'cast'], [uiWord('vrha'), 'top'], [uiWord('vrh'), 'top'],
  [uiWord('Dva'), 'Two'], [uiWord('dva'), 'two'], [uiWord('Dvije'), 'Two'], [uiWord('dvije'), 'two'],
  [uiWord('Tri'), 'Three'], [uiWord('tri'), 'three'], [uiWord('redom'), 'respectively'], [uiWord('tapovanje'), 'tapping'],
  [uiWord('Isti'), 'Same'], [uiWord('isti'), 'same'], [uiWord('Ciljani'), 'Target'], [uiWord('ciljani'), 'target'],
  [uiWord('Zmiju'), 'Serpent'], [/ugasi aktivacije/g, 'prevent activated abilities'],
  [uiWord('prima'), 'receives'], [uiWord('pomjeraš'), 'move'], [uiWord('kao'), 'as'], [uiWord('osim'), 'except'],
  [uiWord('mrtvaca'), 'a creature from a graveyard'], [uiWord('uz'), 'with'],
  [uiWord('opremljeno'), 'the equipped creature'], [uiWord('tapovani'), 'tapped'], [uiWord('letača'), 'flyer'],
  [uiWord('Treasuri'), 'Treasures'], [uiWord('bonusi'), 'bonuses'], [uiWord('legendarna'), 'legendary'],
  [uiWord('permanenta'), 'permanent'], [uiWord('zemlju'), 'land'], [/bazne zemlje/g, 'basic lands'],
  [/van njegovog poteza/g, 'outside their turn'], [/van poteza/g, 'outside the turn'],
  [/pogođene protivnike/g, 'opponents dealt damage'], [/protivnike/g, 'opponents'],
  [uiWord('Povratak'), 'Return'], [uiWord('povratak'), 'return'], [uiWord('primirje'), 'truce'],
  [uiWord('basica'), 'basic lands'], [uiWord('vuka'), 'Wolves'],
  [uiWord('zahtijeva'), 'requires'], [uiWord('rezultat'), 'result'],
  [uiWord('metu'), 'target'], [uiWord('cilja'), 'targets'], [uiWord('ga'), 'it'],
  [uiWord('blokera'), 'blocker'], [uiWord('Rasporedi'), 'Distribute'], [uiWord('četiri'), 'four'],
  [uiWord('otkrivena'), 'revealed'], [uiWord('otkriveno'), 'revealed'], [uiWord('otkrivaj'), 'reveal'],
  [uiWord('proliferira'), 'proliferates'], [uiWord('izabrano'), 'selected'], [uiWord('dodani'), 'added'],
  [uiWord('ukupno'), 'total'], [uiWord('modalni'), 'modal'], [uiWord('targeti'), 'targets'],
  [uiWord('trošak'), 'cost'], [uiWord('potpuno'), 'fully'], [uiWord('Kontriraj'), 'Counter'],
  [uiWord('Preuzmi'), 'Take control of'], [uiWord('preuzmi'), 'take control of'],
  [uiWord('goadovana'), 'goaded'], [uiWord('prema'), 'according to'],
  [uiWord('artefaktu'), 'artifact'], [/štiti od poraza/g, 'protects against losing'],
  [/TVOJ POTEZ/g, 'YOUR TURN'], [/Tvoja tabla je prazna/g, 'Your battlefield is empty'],
  [/Nema komandera na stolu/g, 'No commanders at the table'],
  [/Nema dovoljno mane/g, 'Not enough mana'], [/nema dovoljno mane/g, 'not enough mana'],
  [/nije tvoja main faza/g, 'it is not your main phase'],
  [/do kraja sljedećeg poteza/g, 'until the end of the next turn'],
  [/do kraja ovog poteza/g, 'until the end of this turn'], [/do kraja poteza/g, 'until end of turn'],
  [/na početku sljedećeg end stepa/g, 'at the beginning of the next end step'],
  [/na dno biblioteke/g, 'on the bottom of the library'], [/na vrh biblioteke/g, 'on top of the library'],
  [/iz svog groblja/g, 'from your graveyard'], [/iz tvog groblja/g, 'from your graveyard'],
  [/iz bilo kojeg groblja/g, 'from any graveyard'], [/iz groblja/g, 'from the graveyard'],
  [/u svoje groblje/g, 'into your graveyard'], [/u groblje/g, 'into the graveyard'],
  [/iz svoje biblioteke/g, 'from your library'], [/iz biblioteke/g, 'from the library'],
  [/u svoju biblioteku/g, 'into your library'], [/u biblioteku/g, 'into the library'],
  [/iz svoje ruke/g, 'from your hand'], [/iz ruke/g, 'from hand'], [/u svoju ruku/g, 'to your hand'], [/u ruku/g, 'to hand'],
  [/sa bojnog polja/g, 'from the battlefield'], [/na bojno polje/g, 'onto the battlefield'], [/na tablu/g, 'onto the battlefield'],
  [/bilo koji broj/g, 'any number of'], [/do jednog/g, 'up to one'], [/do jedne/g, 'up to one'],
  [/do dva/g, 'up to two'], [/do dvije/g, 'up to two'], [/do tri/g, 'up to three'],
  [/svaki protivnik/g, 'each opponent'], [/svakom protivniku/g, 'to each opponent'],
  [/svih protivnika/g, 'all opponents'], [/protivničkih/g, "opponents'"],
  [/ciljano stvorenje/g, 'target creature'], [/ciljani permanent/g, 'target permanent'],
  [/ciljanu kartu/g, 'target card'], [/ciljanog igrača/g, 'target player'],
  [/drugo stvorenje/g, 'another creature'], [/drugi permanent/g, 'another permanent'],
  [/bez mete/g, 'no target'], [/bez napada/g, 'no attacks'], [/bez blokova/g, 'no blocks'],
  [/prije mog poteza/g, 'before my turn'], [/prije tvog poteza/g, 'before your turn'],
  [/sljedećem prioritetu/g, 'the next priority window'], [/svakom priority prozoru/g, 'every priority window'],
  [/glavnoj fazi/g, 'main phase'], [/početna ruka/g, 'opening hand'], [/besplatan mulligan/g, 'free mulligan'],
  [/komandnu zonu/g, 'the command zone'], [/command zonu/g, 'the command zone'],
  [/komanderske štete/g, 'commander damage'], [/komander šteta/g, 'commander damage'],
  [/moguće štete/g, 'possible damage'], [/borbene štete/g, 'combat damage'], [/direktna šteta/g, 'direct damage'],
  [/gubitak života/g, 'life loss'], [/gubi život/g, 'loses life'], [/dobija život/g, 'gains life'],
  [/nanesi štetu jednaku snazi stvorenju/g, 'deal damage equal to power to a creature'],
  [/Tvoje target stvorenje za fight/g, 'Your target creature for the fight'],
  [/do četiri mete za podjelu 4 štete/g, 'choose up to four targets to divide 4 damage'],
  [/mora imati/g, 'must have'],
  [/različite snage/g, 'different powers'], [/različiti igrači/g, 'different players'],
  [/nije izabran nijedan/g, 'none selected'], [/najviše dva/g, 'no more than two'],
  [/ne može biti/g, 'cannot be'], [/nisu partneri/g, 'are not partners'], [/nije u ovom deku/g, 'is not in this deck'],
  [/izvan identiteta komandera/g, "outside the commanders' color identity"],
  [/igraš sa dva komandera/gi, 'you are playing two commanders'],
  [/izaberi tačne/g, 'choose the exact'], [/Prvo izaberi/g, 'First choose'], [/prvo izaberi/g, 'first choose'],
  [/Prokletstvo na igrača/g, 'Curse a player'], [/prokletstvo na igrača/g, 'curse a player'],
  [/Prokuni igrača/g, 'Curse a player'], [/prokuni igrača/g, 'curse a player'],
  [/ne može blokirati ovaj potez/g, "can't block this turn"],
];

const UI_ENGLISH_RULES = [
  [/AI Zmaj/g, 'AI Dragon'], [/AI Vuk/g, 'AI Wolf'], [/AI Gavran/g, 'AI Raven'],
  [/Igra počinje\. Redoslijed:/g, 'The game begins. Turn order:'],
  [/Odbaci do (\d+) u ruci/g, 'Discard down to $1 cards in hand'],
  [/Potez (\d+):/g, 'Turn $1:'],
  [/zadržava/g, 'keeps'],
  [/Sljedeći spell plaćaš životima/g, 'Pay life for the next spell'],
  [/Ciljaj/g, 'Target'], [/ciljaj/g, 'target'], [/Enchantaj/g, 'Enchant'], [/enchantaj/g, 'enchant'],
  [/Goaduj/g, 'Goad'], [/goaduj/g, 'goad'], [/Prokuni/g, 'Curse'], [/prokuni/g, 'curse'],
  [/više nisu/g, 'are no longer'],
  [/pokazati/g, 'reveal'], [/Heroja/g, 'Hero'],
  [/protivničkog/g, "opponent's"], [/protivničkom/g, "opponent's"], [/protivničkima/g, 'opponents'],
  [/čijem/g, 'whose'], [/čijoj/g, 'whose'], [/čiju/g, 'whose'], [/čija/g, 'whose'], [/čije/g, 'whose'],
  [/košta/g, 'costs'], [/Bilo koji/g, 'Any'], [/bilo koji/g, 'any'],
  [/Redoslijed replacement efekata/g, 'Order of replacement effects'],
  [/Rezolvira se:/g, 'Resolving:'], [/bez automatike/g, 'no automation'],
  [/umjesto mana cijene/g, 'instead of the mana cost'], [/dodatna cijena/g, 'additional cost'],
  [/nove mete/g, 'new targets'], [/Okreni licem gore/g, 'Turn face up'], [/licem nadolje/g, 'face down'],
  [/Limit poteza dostignut — kraj\./g, 'Turn limit reached — game over.'],
  [/U ruku/g, 'To hand'], [/u ruku/g, 'to hand'], [/na dno/g, 'to the bottom'], [/na vrhu/g, 'on top'],
  [/\bDa\b/g, 'Yes'], [/\bNe\b/g, 'No'], [/\bbesplatno\b/g, 'for free'], [/\bpreostalo\b/g, 'remaining'],
  [/\bRedoslijed\b/g, 'Order'], [/\befekata\b/g, 'effects'], [/\befekti\b/g, 'effects'], [/\befekat\b/g, 'effect'],
  [/\bcijena\b/g, 'cost'], [/\bcijene\b/g, 'cost'], [/\bcijenu\b/g, 'cost'],
  [/\bKopija\b/g, 'Copy'], [/\bkopija\b/g, 'copy'], [/\bkopije\b/g, 'copies'], [/\bkopiju\b/g, 'copy'],
  [/\bboja\b/g, 'color'], [/\bboje\b/g, 'colors'], [/\bmane\b/g, 'mana'],
  [/\botkriva\b/g, 'reveals'], [/\bpokazuje\b/g, 'reveals'], [/\bcrewovan\b/g, 'crewed'],
  [/\bTapuj\b/g, 'Tap'], [/\btapuj\b/g, 'tap'], [/\blandove\b/g, 'lands'], [/\bspellove\b/g, 'spells'],
  [/\bcounteri\b/g, 'counters'], [/\bcounterom\b/g, 'counter'], [/\bartefakta\b/g, 'artifact'], [/\bartefakti\b/g, 'artifacts'],
  [/\bStvorenje\b/g, 'Creature'], [/\bZemlja\b/g, 'Land'], [/\bzemlja\b/g, 'land'],
  [/\bDruga\b/g, 'Another'], [/\bDrugi\b/g, 'Another'], [/\bdruga\b/g, 'another'], [/\bdrugi\b/g, 'another'],
  [/\bnove\b/g, 'new'], [/\boba\b/g, 'both'], [/\bovog\b/g, 'this'], [/\bovaj\b/g, 'this'], [/\bnjega\b/g, 'it'],
  [/\bnjegovog\b/g, 'their'], [/\bnjegov\b/g, 'their'], [/\bkastera\b/g, 'caster'], [/\bsebe\b/g, 'itself'],
  [/\bsvom\b/g, 'your'], [/\bsvojim\b/g, 'your'], [/\bsvojih\b/g, 'your'], [/\bsvoju\b/g, 'your'],
  [/\bprvo\b/g, 'first'], [/\bonda\b/g, 'then'], [/\bzatim\b/g, 'then'], [/\bsamo\b/g, 'only'],
  [/\bmora\b/g, 'must'], [/\bmogu\b/g, 'can'], [/\bako\b/g, 'if'], [/\bdok\b/g, 'until'],
  [/\bostavi\b/g, 'leave'], [/\bostaje\b/g, 'stays'], [/\bide\b/g, 'goes'], [/\bsada\b/g, 'now'],
  [/\bnovu\b/g, 'new'], [/\bnova\b/g, 'new'], [/\bisto\b/g, 'same'], [/\bisti\b/g, 'same'],
  [/\bima\b/g, 'has'], [/\bimaju\b/g, 'have'], [/\bnije\b/g, 'is not'], [/\bnema\b/g, 'has no'],
  [uiWord('je'), 'is'], [uiWord('se'), ''], [uiWord('ne'), 'not'], [uiWord('da'), 'to'], [uiWord('ti'), 'you'],
  [uiWord('u'), 'in'], [uiWord('na'), 'on'], [uiWord('za'), 'for'], [uiWord('sa'), 'with'], [uiWord('od'), 'from'], [uiWord('iz'), 'from'],
  [uiWord('po'), 'per'], [uiWord('su'), 'are'],
  [/exilesno/g, 'exiled'], [/nanotlo/g, 'dealt'], [/nanotti/g, 'deal'], [/counterovan/g, 'countered'],
  [/\bblokiran\b/g, 'blocked'], [/\bspell-a\b/g, 'spell'], [/\bumjesto\b/g, 'instead of'],
  [/\bDA\b/g, 'YES'], [/\bNE\b/g, 'NO'], [/\bTi\b/g, 'You'], [/\bEgzil\b/g, 'Exile'], [/\bBoja\b/g, 'Color'],
  [/\bKopije\b/g, 'Copies'], [/\bStvorenja\b/g, 'Creatures'], [/\bHrpa\b/g, 'Pile'], [/\bVrh\b/g, 'Top'],
  [/\bSVE\b/g, 'ALL'], [/\bbroj\b/g, 'number'], [/\bmanje\b/g, 'less'], [/\bpodjela\b/g, 'division'],
  [/\bredoslijed\b/g, 'order'], [/\bizbor\b/g, 'choice'], [/\bmete\b/g, 'targets'], [/\btabli\b/g, 'battlefield'],
  [/\bruka\b/g, 'hand'], [/\bdnu\b/g, 'bottom'], [/\bprazna\b/g, 'empty'], [/\bpermanente\b/g, 'permanents'],
  [/\bpermanentsma\b/g, 'permanents'], [/\bobje polovine\b/g, 'both halves'], [/\bdrugu\b/g, 'another'],
  [/\blegalne\b/g, 'legal'], [/\bkopiji\b/g, 'copy'], [/\bcastovima\b/g, 'casts'], [/\bnajdublje\b/g, 'deepest'],
  [/\bsto\b/g, 'battlefield'], [/\btipu\b/g, 'type'], [/\bbojama\b/g, 'colors'], [/\btvojih\b/g, 'your'],
  [/\bsvoj\b/g, 'your'], [/\btvog\b/g, 'your'], [/\bkog\b/g, 'which'], [/\bnapad\b/g, 'attack'],
  [/\bnapadati\b/g, 'attack'], [/\bmoraju\b/g, 'must'], [/\bpoweru\b/g, 'power'], [/\bprivremeni\b/g, 'temporary'],
  [/\bdozvoljava\b/g, 'allows'], [/\bigranje\b/g, 'playing'], [uiWord('igra'), 'plays'], [/\bvuku\b/g, 'draw'],
  [/\bneblokabilni\b/g, "can't be blocked"], [/\bpostaje\b/g, 'becomes'], [/\bpa\b/g, 'then'],
  [/\bnisu\b/g, 'are not'], [/\bblokove\b/g, 'blockers'],
  [/možeš/g, 'you may'], [/Možeš/g, 'You may'], [/Igrač/g, 'Player'], [/Traži/g, 'Searches for'],
  [/uništenje/g, 'destruction'], [/naći/g, 'search for'], [/Vijeće/g, 'Council'], [/ciljaš/g, 'target'],
  [/vučenje/g, 'draw'], [/Različite/g, 'Different'], [/Do četiri/g, 'Up to four'],
  [/šuti/g, 'stay silent'], [/cinkaj/g, 'rat out'], [/preživljava/g, 'survives'], [/sačuvaj/g, 'keep'],
  [/Žrtva/g, 'Sacrifice'], [/Štit/g, 'Shield'], [/zajedničkom/g, 'shared'],
  [/najveću/g, 'greatest'], [/čuva/g, 'protects'], [/Najveća/g, 'Greatest'], [/najveća/g, 'greatest'], [/kućno/g, 'house'],
  [/proizvodiš/g, 'produce'], [/razriješio/g, 'resolved'], [/Treća/g, 'Third'], [/treća/g, 'third'],
  [/zamiješan/g, 'shuffled'], [/Otključana/g, 'Unlocked'], [/mač/g, 'sword'], [/OSUMNJIČEN/g, 'SUSPECTED'],
  [/plaćam/g, 'pay'], [/vučete/g, 'draw'], [/dosadašnjih/g, 'previous'], [/transformiše/g, 'transforms'],
  [/bilo čemu/g, 'anything'], [/Bacač/g, 'Fighter'], [/Čija/g, 'Whose'], [/Širi/g, 'Spread'],
  [/tuđi/g, "another player's"], [/zločin/g, 'crime'], [/trećinu/g, 'a third'], [/oslobađa/g, 'releases'],
  [/otišao/g, 'gone'], [/daš/g, 'give'], [/možda/g, 'maybe'], [/niču/g, 'appear'], [/spasiš/g, 'save'],
  [/\bSvako\b/g, 'Each'], [/\bJedno\b/g, 'One'], [/\bTvoje\b/g, 'Your'], [/\btvoje\b/g, 'your'], [/\bDrugo\b/g, 'Another'], [/\bdrugo\b/g, 'another'],
  [/\bdrugog\b/g, 'another'], [/\bbira(?!š)\b/g, 'chooses'], [/\bmelje\b/g, 'mills'], [/\bkontroloru\b/g, 'its controller'],
  [/\bVillaina\b/g, 'Villain'], [/\bconnivea\b/g, 'connives'],
  [/tuđa/g, "another player's"], [/uništeni/g, 'destroyed'], [/uništena/g, 'destroyed'], [/špilu/g, 'deck'],
  [/odbačenom/g, 'discarded'], [/duže/g, 'longer'], [/exileš/g, 'exile'], [/kažnjava/g, 'punishes'], [/veže/g, 'attaches'],
  [/Udvostruči/g, 'Double'], [/letače/g, 'flyers'], [/uskrsnuće/g, 'resurrection'], [/pojačanje/g, 'boost'],
  [/zečevi/g, 'Rabbits'], [/vraćeni/g, 'returned'], [/protivnička/g, "opponent's"], [/stršljena/g, 'Hornets'],
  [/Život/g, 'Life'], [/Zaključaj/g, 'Lock'], [/zaključan/g, 'locked'],
  [/Čiju biblioteku otkrivaš\?/g, 'Whose library do you reveal?'], [/otkrivaš/g, 'reveal'], [/više/g, 'more'],
  [/čistka/g, 'purge'], [/pokaži/g, 'show'], [/počinje/g, 'begins'], [/moguće/g, 'possible'],
  [/koliko karata vučeš\?/g, 'how many cards do you draw?'],
  [/Protivnik čiju biblioteku egziliraš/g, 'Opponent whose library you exile'],
  [/šta biraš\?/g, 'what do you choose?'], [/bilo koji broj/g, 'any number of'],
  [/mora imati/g, 'must have'], [/različitu/g, 'different'],
  [/Napadaču/g, 'Attacker'], [/napadaču/g, 'attacker'], [/napadača/g, 'attacker'], [/napadači/g, 'attackers'],
  [/Akcija se ne može mapirati u simulirani snapshot\./g, 'The action cannot be mapped to the simulated snapshot.'],
  [/Greška u igri:/g, 'Game error:'],
  [/Nevažeći izbor komandera/g, 'Invalid commander selection'],
  [/Previše okidača u jednom potezu — sigurnosni ventil preskače ostatak\./g, 'Too many triggers in one turn — the safety limit skips the rest.'],
  [/mana nije plaćena/g, 'mana was not paid'],
  [/efekat rješavaš ručno \(sudija-panel\)/g, 'resolve this effect manually (Judge panel)'],
  [/Ne može biti blokiran/g, 'Cannot be blocked'], [/ne može biti blokiran/g, 'cannot be blocked'],
  [/vučeš/g, 'draw'], [/vući/g, 'draw'], [/bacaš/g, 'cast'],
  [/odbacuješ/g, 'discard'], [/plaćaš/g, 'pay'], [/egziliraš/g, 'exile'],
  [/stavljaš/g, 'put'], [/žrtvuješ/g, 'sacrifice'], [/napadaš/g, 'attack'],
  [/kontrolišeš/g, 'you control'], [/\bkontroliše\b/g, 'controls'], [/dupliraš/g, 'double'],
  [/Šteta/g, 'Damage'], [/šteta/g, 'damage'], [/štete/g, 'damage'], [/štetu/g, 'damage'],
  [/\bMože\b/g, 'Can'], [/\bmože\b/g, 'can'], [/\bNađi\b/g, 'Search for'], [/\bnađi\b/g, 'search for'],
  [/\btraži\b/g, 'searches for'], [/\bsprječava\b/g, 'prevents'],
  [/\bspriječena\b/g, 'prevented'], [/\bspriječenu\b/g, 'prevented'], [/\bspriječeno\b/g, 'prevented'],
  [/\bzaštita\b/g, 'protection'], [/\bZaštiti\b/g, 'Protect'], [/\bzaštiti\b/g, 'protect'], [/štit/g, 'shield'],
  [/uklanjaš/g, 'remove'], [/premještaš/g, 'move'], [/pomjeraš/g, 'move'],
  [/\bZadrži\b/g, 'Keep'], [/\bzadrži\b/g, 'keep'], [/\bPOBJEĐUJE\b/g, 'WINS'], [/pobjeđuješ/g, 'you win'], [/\bpobjeđuje\b/g, 'wins'],
  [/\bregeneriše\b/g, 'regenerates'], [/\bRegeneriši\b/g, 'Regenerate'], [/\bregeneriši\b/g, 'regenerate'],
  [/\bokidača\b/g, 'triggers'], [/\bpreskače\b/g, 'skips'], [/\bciljaš\b/g, 'target'], [/\btakođe\b/g, 'also'],
  [/Čije/g, 'Whose'], [/čije/g, 'whose'], [/čija/g, 'whose'], [/čiju/g, 'whose'], [/čijoj/g, 'whose'], [/čijem/g, 'whose'],
  [/\bČetiri\b/g, 'Four'], [/\bčetiri\b/g, 'four'], [/Šest/g, 'Six'], [/šest/g, 'six'],
  [/\bVraćen\b/g, 'Returned'], [/\bvraćen\b/g, 'returned'], [/\bvraćena\b/g, 'returned'], [/\bvraćeno\b/g, 'returned'],
  [/\bmiješa\b/g, 'shuffles'], [/\bPromiješaj\b/g, 'Shuffle'], [/\bpromiješaj\b/g, 'shuffle'],
  [/\bodbačeno\b/g, 'discarded'], [/\bodbačena\b/g, 'discarded'], [/\bodbačenu\b/g, 'discarded'],
  [/\bSljedeći\b/g, 'Next'], [/\bSljedeća\b/g, 'Next'], [/\bsljedeću\b/g, 'next'],
  [/\buđe\b/g, 'enters'], [/\buđu\b/g, 'enter'], [/želiš/g, 'want'], [/\bzavrši\b/g, 'finish'],
  [/\bništa\b/g, 'nothing'], [/smiješ/g, 'may'], [/šta/g, 'what'], [/\bTačno\b/g, 'Exactly'],
  [/\bkošta\b/g, 'costs'], [/\bplaćena\b/g, 'paid'], [/\bplaćen\b/g, 'paid'], [/\bproizvodiš\b/g, 'produce'],
  [/rješavaš/g, 'resolve'], [/\bograničenje\b/g, 'restriction'], [/žrtvovan/g, 'sacrificed'], [/primjenjuješ/g, 'apply'],
  [/\bpogođene\b/g, 'damaged'], [/\bzakačiti\b/g, 'attach'], [/\bmačke\b/g, 'Cats'],
  [/\bOtključaj\b/g, 'Unlock'], [/\botključaj\b/g, 'unlock'], [/\botključana\b/g, 'unlocked'],
  [/\bOsumnjiči\b/g, 'Suspect'], [/\bosumnjiči\b/g, 'suspect'], [/\bosumnjičen\b/g, 'suspected'], [/\bosumnjičena\b/g, 'suspected'], [/\bosumnjičenih\b/g, 'suspected'],
  [/\budvostruči\b/g, 'double'], [/ponoć/g, 'midnight'], [/\bvršnu\b/g, 'top'], [/\bhrpu\b/g, 'pile'], [/šalje/g, 'sends'],
  [/\bKo\b/g, 'Who'], [/\bKome\b/g, 'Who takes'], [/\bKoji\b/g, 'Which'], [/\bKoju\b/g, 'Which'], [/\bKojeg\b/g, 'Which'],
  [/\bkoji\b/g, 'which'], [/\bkoju\b/g, 'which'], [/\bkojeg\b/g, 'which'], [/\bkoja\b/g, 'which'],
  [/\bKoliko\b/g, 'How many'], [/\bkoliko\b/g, 'how many'], [/biraš/g, 'choose'],
  [/Napadač/g, 'Attacker'], [/napadač/g, 'attacker'], [/\bbloker\b/g, 'blocker'],
  [/Pobjeđuješ/g, 'You win'], [/pobjeđuješ/g, 'you win'], [/gubiš/g, 'lose'], [/dobijaš/g, 'get'],
  [/životima/g, 'life'], [/životom/g, 'life'], [/\bživotu\b/g, 'life'], [/Životi/g, 'Life'], [/životi/g, 'life'],
  [/Protivničko/g, "Opponent's"], [/protivničko/g, "opponent's"], [/Protivnički/g, "Opponent's"], [/protivnički/g, "opponent's"],
  [/protivničkog/g, "opponent's"], [/protivničkom/g, "opponent's"], [/protivničkima/g, 'opponents'],
  [/\bProtivnik\b/g, 'Opponent'], [/\bProtivnici\b/g, 'Opponents'],
  [/\bnajjače\b/g, 'strongest'], [/\bnajveće\b/g, 'greatest'], [/\bsnage\b/g, 'power'], [/\bsnagu\b/g, 'power'],
  [/\bruci\b/g, 'hand'], [/\bruke\b/g, 'hands'], [/\bvlasnika\b/g, 'owner'], [/\bsvog\b/g, 'your'], [/\bsvoje\b/g, 'your'],
  [/\bsve\b/g, 'all'], [/\bSva\b/g, 'All'], [/\bsva\b/g, 'all'], [/\bostali\b/g, 'other'], [/\bostale\b/g, 'other'],
  [/\btokene\b/g, 'tokens'], [/\btokena\b/g, 'tokens'], [/\btokeni\b/g, 'tokens'], [/\bvrata\b/g, 'door'], [/\bopremu\b/g, 'Equipment'],
  [/\bOtkrij\b/g, 'Reveal'], [/\botkrij\b/g, 'reveal'], [/\bmanu\b/g, 'mana'], [/brojiš/g, 'count'], [/praviš/g, 'create'],
  [/\bgubiš\b/g, 'lose'], [/\bjednu\b/g, 'one'], [/\bjedan\b/g, 'one'], [/\bjedno\b/g, 'one'],
  [/\bsvako\b/g, 'each'], [/\bsvima\b/g, 'everyone'], [/\bmeni\b/g, 'me'], [/\btebi\b/g, 'you'], [/\btuđem\b/g, "another player's"],
  [/\bglobalna\b/g, 'global'], [/\bpotvrđena\b/g, 'confirmed'], [/\bprimijenjena\b/g, 'applied'], [/\brežim\b/g, 'mode'], [/\braspodjela\b/g, 'distribution'],
  [/\btreći\b/g, 'third'], [/\bzavršen\b/g, 'completed'], [/razriješeni/g, 'resolved'], [/\bprovjera\b/g, 'check'],
  [/\bloš\b/g, 'bad'], [/\bodbijen\b/g, 'declined'], [/\bprihvaćen\b/g, 'accepted'], [/\bsmrt\b/g, 'death'], [/\bbroju\b/g, 'number'],
  [/(\s)i(\s)/g, '$1and$2'], [/(\s)ili(\s)/g, '$1or$2'], [/(\s)ali(\s)/g, '$1but$2'],
  [/TVOJ POTEZ/g, 'YOUR TURN'], [/Tvoja tabla je prazna/g, 'Your battlefield is empty'],
  [/Nema komandera na stolu/g, 'No commanders at the table'],
  [/Nema dovoljno mane/g, 'Not enough mana'], [/nema dovoljno mane/g, 'not enough mana'],
  [/nije tvoja main faza/g, 'it is not your main phase'],
  [/do kraja sljedećeg poteza/g, 'until the end of the next turn'],
  [/do kraja ovog poteza/g, 'until the end of this turn'], [/do kraja poteza/g, 'until end of turn'],
  [/na početku sljedećeg end stepa/g, 'at the beginning of the next end step'],
  [/na dno biblioteke/g, 'on the bottom of the library'], [/na vrh biblioteke/g, 'on top of the library'],
  [/iz svog groblja/g, 'from your graveyard'], [/iz tvog groblja/g, 'from your graveyard'],
  [/iz bilo kojeg groblja/g, 'from any graveyard'], [/iz groblja/g, 'from the graveyard'],
  [/u svoje groblje/g, 'into your graveyard'], [/u groblje/g, 'into the graveyard'],
  [/iz svoje biblioteke/g, 'from your library'], [/iz biblioteke/g, 'from the library'],
  [/u svoju biblioteku/g, 'into your library'], [/u biblioteku/g, 'into the library'],
  [/iz svoje ruke/g, 'from your hand'], [/iz ruke/g, 'from hand'], [/u svoju ruku/g, 'to your hand'], [/u ruku/g, 'to hand'],
  [/sa bojnog polja/g, 'from the battlefield'], [/na bojno polje/g, 'onto the battlefield'], [/na tablu/g, 'onto the battlefield'],
  [/bilo koji broj/g, 'any number of'], [/do jednog/g, 'up to one'], [/do jedne/g, 'up to one'], [/do dva/g, 'up to two'], [/do dvije/g, 'up to two'], [/do tri/g, 'up to three'],
  [/svaki protivnik/g, 'each opponent'], [/svakom protivniku/g, 'to each opponent'], [/svih protivnika/g, 'all opponents'], [/protivničkih/g, "opponents'"],
  [/ciljano stvorenje/g, 'target creature'], [/ciljani permanent/g, 'target permanent'], [/ciljanu kartu/g, 'target card'], [/ciljanog igrača/g, 'target player'],
  [/drugo stvorenje/g, 'another creature'], [/drugi permanent/g, 'another permanent'],
  [/bez mete/g, 'no target'], [/bez napada/g, 'no attacks'], [/bez blokova/g, 'no blocks'],
  [/prije mog poteza/g, 'before my turn'], [/prije tvog poteza/g, 'before your turn'],
  [/sljedećem prioritetu/g, 'the next priority window'], [/svakom priority prozoru/g, 'every priority window'],
  [/glavnoj fazi/g, 'main phase'], [/početna ruka/g, 'opening hand'], [/besplatan mulligan/g, 'free mulligan'],
  [/komandnu zonu/g, 'the command zone'], [/command zonu/g, 'the command zone'],
  [/komanderske štete/g, 'commander damage'], [/komander šteta/g, 'commander damage'],
  [/moguće štete/g, 'possible damage'], [/borbene štete/g, 'combat damage'], [/direktna šteta/g, 'direct damage'],
  [/gubitak života/g, 'life loss'], [/gubi život/g, 'loses life'], [/dobija život/g, 'gains life'],
  [/različite snage/g, 'different powers'], [/različiti igrači/g, 'different players'],
  [/nasumične/g, 'random'], [/nasumični/g, 'random'], [/nasumičan/g, 'random'], [/nasumično/g, 'randomly'],
  [/nije izabran nijedan/g, 'none selected'], [/najviše dva/g, 'no more than two'],
  [/ne može biti/g, 'cannot be'], [/nisu partneri/g, 'are not partners'], [/nije u ovom deku/g, 'is not in this deck'],
  [/izvan identiteta komandera/g, "outside the commanders' color identity"],
  [/igraš sa dva komandera/gi, 'you are playing two commanders'],
  [/izaberi tačne/g, 'choose the exact'], [/izabrani/g, 'selected'], [/izabrana/g, 'selected'], [/izabrane/g, 'selected'],
  [/Prvo izaberi/g, 'First choose'], [/prvo izaberi/g, 'first choose'],
  [/Izaberi/g, 'Choose'], [/izaberi/g, 'choose'], [/Odaberi/g, 'Choose'], [/odaberi/g, 'choose'],
  [/Potvrdi/g, 'Confirm'], [/potvrdi/g, 'confirm'], [/Otkaži/g, 'Cancel'], [/otkaži/g, 'cancel'],
  [/Zatvori/g, 'Close'], [/zatvori/g, 'close'], [/Nastavi/g, 'Continue'], [/nastavi/g, 'continue'],
  [/Preskoči/g, 'Skip'], [/preskoči/g, 'skip'], [/Promijeni/g, 'Change'], [/promijeni/g, 'change'],
  [/\bPovuci\b/g, 'Draw'], [/\bpovuci\b/g, 'draw'], [/\bVuci\b/g, 'Draw'], [/\bvuci\b/g, 'draw'], [/\bvuče\b/g, 'draws'],
  [/\bBaci\b/g, 'Cast'], [/\bbaci\b/g, 'cast'], [/\bbaca\b/g, 'casts'], [/odigraj/g, 'play'], [/igra stilom/g, 'plays with style'],
  [/Igraj/g, 'Play'], [/igraj/g, 'play'], [/Vrati/g, 'Return'], [/vrati/g, 'return'], [/vraćaš/g, 'return'], [/vraća/g, 'returns'],
  [/Uništi/g, 'Destroy'], [/uništi/g, 'destroy'], [/uništeno/g, 'destroyed'],
  [/Egzilaj/g, 'Exile'], [/egzilaj/g, 'exile'], [/egzilira/g, 'exiles'], [/egziliran/g, 'exiled'],
  [/Žrtvuj/g, 'Sacrifice'], [/žrtvuj/g, 'sacrifice'], [/žrtvuje/g, 'sacrifices'],
  [/\bOdbaci\b/g, 'Discard'], [/\bodbaci\b/g, 'discard'], [/\bodbacuje\b/g, 'discards'],
  [/\bPlati\b/g, 'Pay'], [/\bplati\b/g, 'pay'], [/\bplaća\b/g, 'pays'], [/\bNapravi\b/g, 'Create'], [/\bnapravi\b/g, 'create'],
  [/\bStavi\b/g, 'Put'], [/\bstavi\b/g, 'put'], [/\bstavlja\b/g, 'puts'], [/\bDodaj\b/g, 'Add'], [/\bdodaj\b/g, 'add'],
  [/Ukloni/g, 'Remove'], [/ukloni/g, 'remove'], [/Premjesti/g, 'Move'], [/premjesti/g, 'move'],
  [/Kopiraj/g, 'Copy'], [/kopiraj/g, 'copy'], [/Prepolovi/g, 'Halve'], [/prepolovi/g, 'halve'],
  [/Spriječi/g, 'Prevent'], [/spriječi/g, 'prevent'], [/Podijeli/g, 'Divide'], [/podijeli/g, 'divide'],
  [/\bNapadni\b/g, 'Attack'], [/\bnapadni\b/g, 'attack'], [/\bnapadači\b/g, 'attackers'], [/\bnapadača\b/g, 'attacker'], [/\bnapadaču\b/g, 'attacker'], [/\bnapadač\b/g, 'attacker'], [/\bnapada\b/g, 'attacks'],
  [/blokirati/g, 'be blocked'], [/blokiraš/g, 'block'], [/\bBlokiraj\b/g, 'Block'], [/\bblokiraj\b/g, 'block'], [/\bblokira\b/g, 'blocks'], [/blokeri/g, 'blockers'], [/blokova/g, 'blocks'],
  [/igraču/g, 'player'], [/igrača/g, 'player'], [/igrači/g, 'players'], [/igrač/g, 'player'],
  [/protivniku/g, 'opponent'], [/protivnika/g, 'opponent'], [/protivnici/g, 'opponents'], [/protivnik/g, 'opponent'],
  [/stvorenjima/g, 'creatures'], [/stvorenja/g, 'creatures'], [/stvorenje/g, 'creature'],
  [/permanenata/g, 'permanents'], [/permanenti/g, 'permanents'],
  [/karata/g, 'cards'], [/karte/g, 'cards'], [/kartu/g, 'card'], [/karta/g, 'card'],
  [/biblioteke/g, 'library'], [/biblioteku/g, 'library'], [/biblioteka/g, 'library'],
  [/groblja/g, 'graveyard'], [/groblje/g, 'graveyard'], [/egzila/g, 'exile'], [/egzil/g, 'exile'],
  [/života/g, 'life'], [/život/g, 'life'], [/štete/g, 'damage'], [/šteta/g, 'damage'],
  [/poteza/g, 'turns'], [/potezu/g, 'turn'], [/potez/g, 'turn'], [/koraka/g, 'steps'], [/korak/g, 'step'],
  [/komandera/g, 'commanders'], [/komanderi/g, 'commanders'], [/komander/g, 'commander'], [/deku/g, 'deck'], [/decku/g, 'deck'],
  [/countera/g, 'counters'], [/izvora/g, 'sources'], [/izvorom/g, 'source'], [/\bMeta\b/g, 'Target'], [/\bmeta\b/g, 'target'],
  [/Svi/g, 'All'], [/svi/g, 'all'], [/Svaki/g, 'Each'], [/svaki/g, 'each'], [/Tvoja/g, 'Your'], [/tvoja/g, 'your'], [/\bTvoj\b/g, 'Your'], [/\btvoj\b/g, 'your'],
  [/Možeš/g, 'You may'], [/možeš/g, 'you may'], [/Nemaš/g, 'You have no'], [/nemaš/g, 'you have no'], [/Imaš/g, 'You have'], [/imaš/g, 'you have'],
  [/Nema/g, 'No'], [/nema/g, 'no'], [/Nije/g, 'Not'], [/nije/g, 'not'], [/Još/g, 'Still'], [/još/g, 'still'],
  [/gubi/g, 'loses'], [/dobija/g, 'gets'], [/dobije/g, 'gets'], [/razriješen/g, 'resolved'], [/razrješava/g, 'resolves'],
  [/sljedeći/g, 'next'], [/sljedeća/g, 'next'], [/sljedećeg/g, 'next'], [/zadnja/g, 'last'], [/kraja/g, 'end'],
  [/sposobnost/g, 'ability'], [/sposobnosti/g, 'abilities'], [/odluke/g, 'decisions'], [/odluka/g, 'decision'],
  [/Prazno/g, 'Empty'], [/prazno/g, 'empty'], [/ručno/g, 'manually'], [/\bautomatsk(?:i|a|o|e|ih)?\b/g, 'automatic'],
  [/tačno/g, 'exactly'], [/različitih/g, 'different'], [/različite/g, 'different'], [/različita/g, 'different'], [/različiti/g, 'different'],
  [/dodatnih/g, 'additional'], [/dodatne/g, 'additional'], [/dodatna/g, 'additional'], [/dodatni/g, 'additional'],
  [/vlastitih/g, 'own'], [/vlastite/g, 'own'], [/vlastita/g, 'own'], [/vlastiti/g, 'own'],
  [/\bTEBE\b/g, 'YOU'], [/\bTVOJ\b/g, 'YOUR'], [/\bTI\b/g, 'YOU'],
];

// Match complete Unicode words, including hyphenated names such as Yuan-Ti,
// so e.g. countera cannot damage uncounterable,
// and singular words cannot consume the beginning of plural/inflected words.
// All full phrases must run before individual words, including legacy rules.
const UI_WORD_TRI = uiWord('Tri').source, UI_WORD_DA = uiWord('da').source;
const UI_WORD_TRI_SENTINEL = uiWord('Tri(?!-Sentinel)').source;
const UI_WORD_DA_NAMES = uiWord('da(?!(?<=Leonardo\\x20da)\\x20Vinci(?![\\p{L}\\p{N}_-]))(?!(?<=Ezio\\x20Auditore\\x20da)\\x20Firenze(?![\\p{L}\\p{N}_-]))').source;
const UI_WORD_BEFORE = '(?<![\\p{L}\\p{N}_])', UI_WORD_AFTER = '(?![\\p{L}\\p{N}_])';

// What a text must contain before a rule can match it. Almost every string
// the table shows is already English, and trying all 1,800 patterns on it
// took about 8 ms for each new string. A rule is tried only when the text
// has its word as a whole token, or its longest plain run of characters.
// Both are necessary for a match, never sufficient: the pattern still decides.
//
// The longest run of plain characters that every match of `source` contains,
// lowercased. Empty when the pattern has an alternative at its top level or
// uses a construct this does not read: such a rule is always tried.
function uiRequiredText(source) {
  let best = '', run = '', depth = 0, plain = false, quantified = false;
  const close = () => { if (run.length > best.length) best = run; run = ''; plain = false; };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const afterQuantifier = quantified;
    quantified = false;
    if (ch === '\\') {
      const next = source[++i];
      if (next === undefined || /[ukc0-9]/.test(next)) return '';
      if (next === 'p' || next === 'P') {
        if (source[i + 1] === '{') { i = source.indexOf('}', i); if (i < 0) return ''; }
        if (!depth) close();
      } else if (next === 'x') {
        const code = source.slice(i + 1, i + 3);
        if (!/^[0-9a-fA-F]{2}$/.test(code)) return '';
        i += 2;
        if (!depth) { run += String.fromCharCode(parseInt(code, 16)); plain = true; }
      } else if (/[dDsSwWbBnrtfv]/.test(next)) {
        if (!depth) close();
      } else if (!depth) { run += next; plain = true; }
      continue;
    }
    if (ch === '[') {
      for (i++; i < source.length && source[i] !== ']'; i++) if (source[i] === '\\') i++;
      if (i >= source.length) return '';
      if (!depth) close();
      continue;
    }
    if (ch === '(') { if (!depth) close(); depth++; continue; }
    if (ch === ')') { if (!depth) return ''; depth--; continue; }
    if (depth) continue;
    if (ch === '|') return '';
    if (ch === '?' || ch === '*' || ch === '{') {
      // The character before an optional quantifier may be absent.
      if (!afterQuantifier && plain) run = run.slice(0, -1);
      close();
      if (ch === '{') { i = source.indexOf('}', i); if (i < 0) return ''; }
      quantified = true;
      continue;
    }
    if (ch === '+') { close(); quantified = true; continue; }
    if (ch === '.' || ch === '^' || ch === '$') { close(); continue; }
    run += ch; plain = true;
  }
  if (depth) return '';
  close();
  return best.toLowerCase();
}
// A rule that is one whole word: it can match only a complete token of the text.
function uiRequiredWord(source) {
  let word = source;
  if (word.startsWith(UI_WORD_BEFORE)) word = word.slice(UI_WORD_BEFORE.length);
  if (word.endsWith(UI_WORD_AFTER)) word = word.slice(0, -UI_WORD_AFTER.length);
  return /^[\p{L}\p{N}_-]+$/u.test(word) ? word.toLowerCase() : '';
}

const UI_ENGLISH_COMPILED_RULES = [
  ...UI_ENGLISH_ADDITIONS, ...UI_ENGLISH_PRIORITY_RULES, ...UI_ENGLISH_RULES,
].map(([pattern, replacement]) => {
  let source = pattern.source.replace(/\\b/g, '');
  if (source === 'Nema') source = 'Nema(?! Siltlurker)';
  if (source === UI_WORD_TRI) source = UI_WORD_TRI_SENTINEL;
  // Escape name spaces to keep this single-word rule after complete phrases.
  if (source === UI_WORD_DA) source = UI_WORD_DA_NAMES;
  const whitespaceRule = source.startsWith('(\\s)');
  // English possessives (including letter names such as "u's") are whole words.
  const rightBoundary = source.includes('(?=\\d)') ? '' : "(?![\\p{L}\\p{N}_-]|['’]s(?![\\p{L}\\p{N}_-]))";
  const bounded = whitespaceRule ? source : `(?<![\\p{L}\\p{N}_-])(?:${source})${rightBoundary}`;
  // A whitespace rule has no word boundary of its own, and a rule that ends
  // before a digit may stop inside a token: neither is a whole-token rule.
  const word = whitespaceRule || !rightBoundary ? '' : uiRequiredWord(source);
  return {
    source: bounded, flags: pattern.flags.includes('u') ? pattern.flags : pattern.flags + 'u', replacement,
    phrase: source.includes(' '), length: source.replace(/\(\?[=!<].*?\)/g, '').length,
    word, text: word ? '' : uiRequiredText(source), pattern: null,
  };
}).sort((a, b) => Number(b.phrase) - Number(a.phrase) || b.length - a.length);
// Patterns are built when a rule is first tried: most never are.
const uiRulePattern = rule => rule.pattern || (rule.pattern = new RegExp(rule.source, rule.flags));
// Letters whose case folding in a pattern differs from toLowerCase(). A text
// with one of them is checked against every rule.
const UI_UNUSUAL_CASE = /[İıſẛẞιKÅﬀ-ﬆ]/;
const UI_TOKEN_BREAK = /[^\p{L}\p{N}_-]+/u;
const UI_NOT_PROSE = /^(?:https?:\/\/|data:|blob:|\.{0,2}\/)/;

// Every rule in order, with no shortcut: the definition of the translation.
MTG.uiTextReference = function (value) {
  let text = String(value ?? '');
  // Asset paths and URLs are identifiers; prose translation must not rewrite them.
  if (UI_NOT_PROSE.test(text)) return text;
  for (const rule of UI_ENGLISH_COMPILED_RULES) text = text.replace(uiRulePattern(rule), rule.replacement);
  return text;
};

const UI_ENGLISH_CACHE = new Map();
const UI_ENGLISH_CACHE_LIMIT = 8192;
MTG.uiText = function (value) {
  const source = String(value ?? '');
  if (UI_NOT_PROSE.test(source)) return source;
  const cached = UI_ENGLISH_CACHE.get(source);
  if (cached !== undefined) return cached;
  let text = source;
  if (UI_UNUSUAL_CASE.test(source)) text = MTG.uiTextReference(source);
  else {
    let lower = text.toLowerCase(), tokens = null;
    for (const rule of UI_ENGLISH_COMPILED_RULES) {
      if (rule.word) {
        if (!tokens) tokens = new Set(lower.split(UI_TOKEN_BREAK));
        if (!tokens.has(rule.word)) continue;
      } else if (rule.text && !lower.includes(rule.text)) continue;
      const next = text.replace(uiRulePattern(rule), rule.replacement);
      if (next !== text) { text = next; lower = text.toLowerCase(); tokens = null; }
    }
  }
  // A full cache drops its oldest quarter instead of everything at once.
  if (UI_ENGLISH_CACHE.size >= UI_ENGLISH_CACHE_LIMIT) {
    let drop = UI_ENGLISH_CACHE_LIMIT >> 2;
    for (const key of UI_ENGLISH_CACHE.keys()) { UI_ENGLISH_CACHE.delete(key); if (--drop <= 0) break; }
  }
  UI_ENGLISH_CACHE.set(source, text);
  return text;
};

MTG.localizeTree = function (root) {
  if (!root || typeof document === 'undefined') return root;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement && !['SCRIPT', 'STYLE'].includes(node.parentElement.tagName)) {
      const translated = MTG.uiText(node.nodeValue);
      if (translated !== node.nodeValue) node.nodeValue = translated;
      // {T}, {2}, {B}: drawn as the table's own symbols (visuals.js).
      MTG.symbolizeTextNode?.(node);
    }
  }
  const elements = root.nodeType === 1 ? [root, ...root.querySelectorAll('*')] : [...root.querySelectorAll('*')];
  for (const element of elements) {
    for (const attr of ['title', 'aria-label', 'placeholder', 'alt']) {
      if (element.hasAttribute(attr)) element.setAttribute(attr, MTG.uiText(element.getAttribute(attr)));
    }
  }
  return root;
};

// ---------- RNG (seeded) ----------
MTG.mulberry32 = function (seed) {
  let a = seed >>> 0;
  const rnd = function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Reading a checkpoint must not advance the stream used by shuffles and AI.
  Object.defineProperty(rnd, 'state', {get: () => a >>> 0});
  return rnd;
};

MTG.shuffle = function (arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

// ---------- Mana ----------
// Cost representation: {generic:N, X:count, pips:[['B'],['G'],['B','R'],...], life:N (phyrexian alt)}
const COLORS = ['W', 'U', 'B', 'R', 'G'];
MTG.COLORS = COLORS;

MTG.parseCost = function (str) {
  // "{2}{B}{G}" / "{X}{R}{R}" / "{BR}{BR}" hybrid / "{UP}" phyrexian
  const cost = { generic: 0, x: 0, pips: [] };
  if (!str) return cost;
  const re = /\{([^}]+)\}/g; let m;
  while ((m = re.exec(str))) {
    const t = m[1];
    if (/^\d+$/.test(t)) cost.generic += parseInt(t, 10);
    else if (t === 'X') cost.x++;
    else if (t.length === 1 && COLORS.includes(t)) cost.pips.push([t]);
    else if (t === 'C') cost.pips.push(['C']);
    else if (t === 'S') cost.pips.push(['S']);
    else if (t.length === 2 && t[1] === 'P') cost.pips.push([t[0], 'PHY']); // phyrexian
    else if (t.length === 2 && COLORS.includes(t[0]) && COLORS.includes(t[1])) cost.pips.push([t[0], t[1]]); // hybrid
    else if (/^2\/[WUBRG]$/.test(t)) cost.pips.push([t[2], 'TWO']);
    else if (/^[WUBRG]\/[WUBRG]\/P$/.test(t)) cost.pips.push(t.split('/').map(part=>part==='P'?'PHY':part));
    else if (t.includes('/')) {
      const parts = t.split('/');
      if (parts.includes('P')) cost.pips.push([parts[0], 'PHY']);
      else cost.pips.push(parts);
    }
  }
  return cost;
};

MTG.mv = function (str, xVal) {
  const c = MTG.parseCost(str);
  return c.generic + c.pips.reduce((total, pip) => total + (pip.includes('TWO') ? 2 : 1), 0) +
    (xVal || 0) * c.x;
};

MTG.costStr = function (cost, xVal) {
  const parts = [];
  const gen = cost.generic + (xVal !== undefined && cost.x ? 0 : 0);
  if (cost.x) parts.push(xVal !== undefined ? `X=${xVal}` : '{X}'.repeat(cost.x));
  if (cost.generic) parts.push('{' + cost.generic + '}');
  for (const p of cost.pips) {
    if (p.includes('PHY')) parts.push('{' + p.map(part=>part==='PHY'?'P':part).join('/') + '}');
    else if (p.includes('TWO')) parts.push('{2/' + p.find(symbol => COLORS.includes(symbol)) + '}');
    else parts.push('{' + p.join('/') + '}');
  }
  if (!parts.length) return '{0}';
  return parts.join('');
};

MTG.colorsOfCost = function (str) {
  const set = new Set();
  const c = MTG.parseCost(str);
  for (const p of c.pips) for (const opt of p) if (COLORS.includes(opt)) set.add(opt);
  return [...set];
};

// count colored pips for devotion: pips whose options intersect given colors
MTG.devotionPips = function (str, colors) {
  if (!str) return 0;
  let n = 0;
  const c = MTG.parseCost(str);
  for (const p of c.pips) if (p.some(o => colors.includes(o))) n++;
  return n;
};

MTG.deepClone = function (o) { return JSON.parse(JSON.stringify(o)); };

// Debug snapshots are designed to be safe to share with a bug report. The
// seed and public table state reproduce the setup; a separate opt-in Solo
// problem report carries the recorded choices. Never export here
// a player's hand, their exile identities, or controller-only face-down data.
MTG.redactDebugState = function (state) {
  const copy = MTG.deepClone(state || {});
  for (const player of (copy.players || [])) {
    delete player.hand;
    delete player.exile;
    delete player.library;
    delete player.visibleLibraryTop;
  }
  if (copy.pending && typeof copy.pending === 'object') {
    copy.pending = { type: copy.pending.type || null };
  }
  if (copy.pendingDecision && typeof copy.pendingDecision === 'object') {
    copy.pendingDecision = { type: copy.pendingDecision.type || null };
  }
  const stripHiddenIdentity = value => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) stripHiddenIdentity(item);
      return;
    }
    delete value.hiddenIdentity;
    if (value.faceDown) {
      const label = value.zone === 'battlefield' ? 'Face-down permanent' : 'Face-down card';
      if (Object.prototype.hasOwnProperty.call(value, 'name')) value.name = label;
      if (Object.prototype.hasOwnProperty.call(value, 'target')) value.target = label;
    }
    for (const child of Object.values(value)) stripHiddenIdentity(child);
  };
  stripHiddenIdentity(copy);
  return copy;
};

MTG.buildDebugBundle = function (game, state, createdAt) {
  if (!game) throw new Error('A running game is required for a debug snapshot.');
  const opts = game.opts || {};
  const players = game.players || [];
  const playersByName = new Map(players.map(player => [player.name, player]));
  const human = playersByName.get('You') || players.find(player => !player.isAI) || null;
  const humans = players.filter(player => !player.isAI);
  const bots = players.filter(player => player.isAI).sort((a, b) => {
    const aSeat = Number.isInteger(a.onlineSeat) ? a.onlineSeat : a.idx;
    const bSeat = Number.isInteger(b.onlineSeat) ? b.onlineSeat : b.idx;
    return (aSeat || 0) - (bSeat || 0);
  });
  const cleanState = MTG.redactDebugState(state || {});
  delete cleanState.aiDecisions;
  delete cleanState.recentLog;
  const publicLog = (game.log || []).slice(-100).map(entry => ({
    turn: entry.t,
    kind: entry.cls || '',
    message: MTG.uiText(entry.msg || ''),
  }));
  const aiTrace = (game.aiDecisionLog || []).slice(-25).map(entry => ({
    turn: entry.turn,
    player: entry.playerName,
    chosen: MTG.uiText(entry.chosen || ''),
    score: entry.score,
    reason: MTG.deepClone(entry.scoreBreakdown || null),
    analyzedNodes: entry.analyzedNodes || 0,
    reachedDepth: entry.reachedDepth || 0,
    tieBreak: !!entry.tieBreak,
    fallback: !!entry.fallback,
  }));
  return {
    schema: 'mtg-commander-debug/v1',
    createdAt: createdAt || new Date().toISOString(),
    privacy: 'Share-safe public snapshot. Hand, exile identities, libraries, and controller-only face-down identities are redacted.',
    reproduction: {
      mode: humans.length > 1 ? 'online' : 'solo',
      seed: opts.seed ?? 42,
      difficulty: opts.difficulty || 'normal',
      humanDeck: opts.humanDeck || human?.deckName || null,
      humanCommanders: (human?.commanders || []).map(card => card.name),
      aiRandomCommanders: !!opts.aiRandomCommanders,
      aiStylePoolVersion: opts.aiStylePoolVersion ?? 2,
      aiCustomSkills: MTG.snapshotAISkills(bots.map(player => player.aiStyle)),
      bots: bots.map(player => ({
        seat: player.name,
        deck: player.deckName,
        style: player.aiStyle || 'balanced',
        requestedStyle: player.requestedAIStyle || player.aiStyle || 'balanced',
        commanders: (player.commanders || []).map(card => card.name),
      })),
      turnOrder: players.map(player => player.name),
      diplomacyEnabled: !!(game.diplomacy && game.diplomacy.enabled),
      houseRules: MTG.deepClone(game.houseRules || {}),
    },
    checkpoint: {
      turn: game.turnNo || 0,
      activePlayer: game.turnPlayer ? game.turnPlayer.name : null,
      phase: game.phase || 'setup',
      step: game.step || '',
    },
    publicState: cleanState,
    publicLog,
    aiTrace,
  };
};

MTG.debugBundleFilename = function (game) {
  const seed = game && game.opts && game.opts.seed !== undefined ? game.opts.seed : 42;
  const turn = game && game.turnNo ? game.turnNo : 0;
  return `commander-debug-seed-${seed}-turn-${turn}.json`;
};

MTG.parseDebugBundle = function (input) {
  const fail = message => { throw new Error(`Debug snapshot: ${message}`); };
  let bundle = input;
  if (typeof input === 'string') {
    try { bundle = JSON.parse(input); }
    catch { fail('the selected file is not valid JSON.'); }
  }
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) fail('the root value must be an object.');
  if (bundle.schema !== 'mtg-commander-debug/v1') fail('only mtg-commander-debug/v1 files can be replayed.');
  const reproduction = bundle.reproduction;
  if (!reproduction || typeof reproduction !== 'object' || Array.isArray(reproduction)) fail('reproduction settings are missing.');
  if (reproduction.mode && reproduction.mode !== 'solo') fail('online-room snapshots cannot yet be replayed as a solo table.');

  const activeDeck = name => typeof name === 'string' && MTG.DECKS && MTG.DECKS[name] && !MTG.DECKS[name].custom;
  const humanDeck = reproduction.humanDeck;
  if (!activeDeck(humanDeck)) fail('the human deck is not available in this build.');

  const seed = Number(reproduction.seed);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) fail('seed must be an integer from 0 to 4294967295.');
  const difficulty = reproduction.difficulty || 'normal';
  if (!['easy', 'normal', 'hard'].includes(difficulty)) fail('difficulty must be easy, normal, or hard.');

  const humanCommanders = Array.isArray(reproduction.humanCommanders) && reproduction.humanCommanders.length
    ? reproduction.humanCommanders.slice() : MTG.defaultCommanders(MTG.DECKS[humanDeck], MTG.DEFS);
  const humanCommanderCheck = MTG.validateCommanders(MTG.DECKS[humanDeck], humanCommanders, MTG.DEFS);
  if (!humanCommanderCheck.ok) fail(`human commander selection is invalid: ${humanCommanderCheck.why}`);

  const bots = reproduction.bots;
  if (!Array.isArray(bots) || bots.length < 1 || bots.length > 3) fail('a solo replay requires one to three AI seats.');
  const aiCustomSkills = MTG.validateAISkillSetup(bots.map(bot => bot && (bot.requestedStyle || bot.style || 'balanced')), reproduction.aiCustomSkills || []);
  const validStyles = new Set(['random', ...MTG.AI_SKILL_FORMAT.bases, ...aiCustomSkills.map(MTG.aiSkillKey)]);
  const seenDecks = new Set([humanDeck]);
  const seenSeats = new Set();
  const normalizedBots = bots.map((bot, index) => {
    if (!bot || typeof bot !== 'object' || Array.isArray(bot)) fail(`AI seat ${index + 1} is invalid.`);
    if (typeof bot.seat !== 'string' || !bot.seat.trim() || seenSeats.has(bot.seat)) fail(`AI seat ${index + 1} has an invalid name.`);
    seenSeats.add(bot.seat);
    if (!activeDeck(bot.deck) || seenDecks.has(bot.deck)) fail(`AI seat ${bot.seat} has an unavailable or duplicate deck.`);
    seenDecks.add(bot.deck);
    const actualStyle = bot.style || 'balanced';
    const requestedStyle = bot.requestedStyle || actualStyle;
    if (!validStyles.has(actualStyle) || !validStyles.has(requestedStyle)) fail(`AI seat ${bot.seat} has an invalid play style.`);
    if (Array.isArray(bot.commanders) && bot.commanders.length) {
      const commanderCheck = MTG.validateCommanders(MTG.DECKS[bot.deck], bot.commanders, MTG.DEFS);
      if (!commanderCheck.ok) fail(`AI seat ${bot.seat} commander selection is invalid: ${commanderCheck.why}`);
    }
    return { seat: bot.seat, deck: bot.deck, style: requestedStyle };
  });

  const canonicalBotSeats = ['AI Dragon', 'AI Wolf', 'AI Raven'].slice(0, normalizedBots.length);
  if (normalizedBots.some((bot, index) => bot.seat !== canonicalBotSeats[index])) {
    fail('AI seat names do not match the supported solo table order.');
  }

  const expectedNames = new Set(['You', ...normalizedBots.map(bot => bot.seat)]);
  const turnOrder = reproduction.turnOrder;
  if (!Array.isArray(turnOrder) || turnOrder.length !== expectedNames.size ||
      new Set(turnOrder).size !== turnOrder.length || turnOrder.some(name => !expectedNames.has(name))) {
    fail('turn order does not describe the same solo table as the replay settings.');
  }

  const checkpoint = bundle.checkpoint || {};
  const capturedTurn = Number(checkpoint.turn || 0);
  if (!Number.isSafeInteger(capturedTurn) || capturedTurn < 0) fail('checkpoint turn is invalid.');
  return {
    schema: bundle.schema,
    createdAt: typeof bundle.createdAt === 'string' ? bundle.createdAt : null,
    deck: humanDeck,
    commanders: humanCommanders,
    ai: normalizedBots.length,
    aiDecks: normalizedBots.map(bot => bot.deck),
    aiStyles: normalizedBots.map(bot => bot.style),
    aiStylePoolVersion: reproduction.aiStylePoolVersion ?? 1,
    aiCustomSkills,
    aiRandomCommanders: !!reproduction.aiRandomCommanders,
    difficulty,
    seed,
    diplomacyEnabled: !!reproduction.diplomacyEnabled,
    sumPartnerDamage: !!(reproduction.houseRules && reproduction.houseRules.sumPartnerDamage),
    expectedTurnOrder: turnOrder.slice(),
    checkpoint: {
      turn: capturedTurn,
      activePlayer: typeof checkpoint.activePlayer === 'string' ? checkpoint.activePlayer : null,
      phase: typeof checkpoint.phase === 'string' ? checkpoint.phase : 'setup',
      step: typeof checkpoint.step === 'string' ? checkpoint.step : '',
    },
  };
};

MTG.plural = function (n, s, p) { return n === 1 ? s : (p || s + 's'); };

// Player seats use the display name "You" for the human. Keep verbs in the
// first person for that seat while preserving third-person grammar for bots.
MTG.playerVerb = function (player, firstPerson, thirdPerson) {
  return `${player.name} ${player.name === 'You' ? firstPerson : thirdPerson}`;
};

MTG.cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };

// 1x1 providna slika — kad Scryfall art ne stigne, ubacimo je da browser
// ne crta ikonu "slomljena slika"; CSS ispod prikaže poleđinu karte.
MTG.BLANK_PX = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
// mana simbol nije stigao → vrati se na stari obojeni pip
MTG.symFail = function (img, col, fg, code) {
  if (!img || img._failed || !img.parentNode) return;
  img._failed = true;
  const s = document.createElement('span');
  s.className = 'pip';
  s.style.background = col; s.style.color = fg;
  s.textContent = code;
  img.parentNode.replaceChild(s, img);
};
MTG.imgFail = function (img, cls) {
  if (!img || img._failed) return;
  const requested = String(img.getAttribute && img.getAttribute('src') || img.src || '');
  const remoteImageBases = MTG.CARD_IMAGE_REMOTE_BASES || [MTG.CARD_IMAGE_API_BASE].filter(Boolean);
  if (!img._apiFallback && remoteImageBases.some(base => requested.startsWith(base))) {
    img._apiFallback = true;
    img.removeAttribute('srcset');
    img.src = MTG.standardFailedImage?.(requested) || MTG.CARD_IMAGE_PLACEHOLDER;
    return;
  }
  img._failed = true;
  img.classList.add(cls || 'imgfail');
  img.removeAttribute('srcset');
  img.src = MTG.BLANK_PX;
};
