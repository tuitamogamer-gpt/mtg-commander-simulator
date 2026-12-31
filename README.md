# MTG Pod · Commander Simulator

**Play Magic: The Gathering Commander in your browser, with local AI opponents or friends at a private table.**

Open **Guides** from the main menu to play through a first turn, import a complete example deck or try a blocking puzzle. The guides include captioned walkthroughs and transcripts. Download the [player handbook](guides/print/handbook.pdf) or the [one-page first-turn sheet](guides/print/player-sheet.pdf) to use at the table.

Choose **Play Standard** for a Solo duel against one local bot. Pick from 22 ready lists or bring your own. Try a **Practice hand**, play a duel or enter the **Gauntlet**. Beat five different AI strategies with one deck before your second match loss. [Standard guide and card coverage](docs/standard.md)

Choose **Solo adventure** for the Commander campaigns, challenges, quests and collection. Use **Play solo** to build a custom table. Both count toward the same device progress.

Choose a ready-to-play precon, [build or draft a Solo deck](#build-or-draft-a-solo-deck), or import a list. Build a pod, pick opponent personalities, and play through casting, priority, the stack, combat, and triggered abilities at your own pace. Solo AI runs on your device and needs no model API key or AI subscription.

**[Play now](https://mtgpod.xyz/)** · [Import a deck](docs/deck-import.md) · [Card catalog](docs/card-catalog.md) · [Report a bug](https://github.com/tuitamogamer-gpt/mtg-commander-simulator/issues)

**Daily pod** gives everyone the same four decks, AI styles and opening deal for a UTC date. Select a recent day, copy a challenge link or try to win in fewer turns. Your best result stays on this browser. Where public scores are enabled, posting a win is a separate choice. A saved challenge uses your current Solo autosave.

## Practice a deck

[Try the first turn](https://www.mtgpod.xyz/guides/how-to-play/#try-history) and take back a spell. In Solo Commander, **Redo** restores the move you just took back, even if you jumped several moves through **History**. Open **Find → My hand → Has a play** to see what you can do now, or **Compass → Find cards** to inspect one player's battlefield. [Table controls and shortcuts](docs/table-experience.md#take-back-and-redo)

Open [Deck guides](https://www.mtgpod.xyz/decks/) for a sample hand, a first-turn goal and a playable table for each of 180 decks. Compare two lists, try a Mulligan Trainer deal or run a local game with four bots in [Practice tools](https://www.mtgpod.xyz/tools/). Results against one lineup describe that particular matchup. [Watch the lessons](https://www.mtgpod.xyz/videos/) with English captions, transcripts and links back to the game.

Use **Saved games & stats** on the home page to keep four named positions and review your recent record in this browser. **Copy autosave to a slot** protects a game before you start another. **Play without saving** leaves your existing checkpoint untouched and skips progress for that game. See [device storage and sharing](docs/data-and-accounts.md) for details.

For a group on the same trusted home network, [Local Live](docs/local-live.md) can host a fresh room from your computer with a temporary table code. Closing the server ends that room.

For operators, the [practice release runbook](docs/practice-release.md) covers room storage, opt-in counters, search verification and the reproducible four-bot experiment.

## Solo adventure

- **The Lost Lights** follows the missing lights of the Lantern Coast through 12 encounters in three illustrated chapters. Win each encounter to open the next. Each chapter ends with a boss.
- **The Ember Crown** starts independently. Each of its three chapters has an opening encounter, two routes and a boss. Win either route to unlock the boss. Nine wins finish the story, with three optional missions left to explore. Your latest winning route in each chapter determines the epilogue. Open **Endings** to see a path to an undiscovered ending. Defeat the regent again to add it to the chronicle. You can keep all eight.
- **Story**, **Classic** and **Veteran** each have their own opening deals and best winning turns. Story uses easy opponents, Classic follows the chapter difficulty and Veteran uses hard opponents. Switch before a match without losing any story progress. **Battle plan** shows deck tips, opponents and your last attempt on that difficulty.
- **Challenges** offers six independent trials with fixed decks, rivals and opening deals. Each requires a win and a specific goal. For example, finish The Shipwright with at least six artifacts in play.
- **Quests** gives you three daily goals at 00:00 UTC and two weekly goals each Monday at 00:00 UTC. Finish a Solo Commander game to bank progress, including on a loss. During play, open **Settings → Table → Solo journal** to check the current board and pending credit. Live games, Standard and diagnostic replays are separate.
- **Collection** lets you equip one of 16 insignias and titles or change your sleeve, playmat and hand foil. Finishes earn 5 renown, wins earn another 5, and quests, first clears and first bonuses add more. First clears and bonuses pay once across all difficulties. Renown and achievements only change your appearance. All decks, cards, AI settings and rules remain available in custom play from the start.

Both campaigns use the normal Solo save slot. **Continue** in the adventure opens a saved encounter. The journal, endings, best turns, streaks and cosmetics stay in this browser, including when signed in. A match ID can earn credit once. A game spanning midnight counts on the UTC date it finishes.

## More ways to play

**Turn trials** gives you one turn with a goal for each of the 180 printed decks. Try Blight Curse to learn how to build a board. Select **Goal** during the turn for a hint. When the turn ends, retry with the same hand or keep playing. The solved list stays on this device.

**Deck compass** opens from the home page or the deck gallery. Select colors on the dial, press `/` to search for a commander or theme, or filter by experience and favorites. **Mana curve** lets you step through the matches one deck at a time. Its opening odds use a fresh seven before mulligans and leave the commanders out of the library.

Open **Deck atlas** from the compass to see how the 180 lists overlap. Compare two decks, enlarge shared cards, follow a card to every other deck that plays it or share the comparison. **Review pod** builds a four-player lineup with your selection in the first seat.

Select **Watch match** for a recorded four-bot game featuring the selected deck. The 45 small, local recordings cover all 180 printed lists. Select a player, switch between life, power, creatures and lands, or jump to a highlight. **Copy turn link** lets another visitor open that public moment. **Play this deck** starts a fresh Quick match with the same four decks and the selected deck in your seat.

Select **Jump in** in a recording to take any surviving seat after a turn. Play on from the recorded board, retry the same position and compare the two games in **Match timeline**. These [practice modes](docs/table-experience.md) leave your Solo save and rewards alone.

**Combat Lab** has five guided puzzles and eight formations. In a formation, select a blocker and then an attacker. Try another plan to see how the damage changes. Keyboard users can select a blocker with the arrow keys and assign it with a number key.

When you defend in Solo or Live, open **Forecast** to see which creatures could die and how much damage could get through. Select **Pin plan**, change your blocks and open **Compare**. You can switch between the plans before confirming your blocks. Spells, triggers and later choices can change the result.

In **Table preview**, open **Table studio** to pair a playmat with a sleeve, flip a commander card and try other decks. You can preview the two commanders of a partner deck separately. Apply the design to save it on this device.

**[Quick match](https://www.mtgpod.xyz/?match=1.1.11081.14.25.15.126)** opens a ready Solo table with one to three AI opponents. Pick a seat to change its deck, draw a random unused deck or swap two seats. The lightning button on a featured deck puts it in your seat and keeps your last difficulty and table size. Copy the matchup link to let a friend try the same precons, difficulty and opening deal. Each person plays independently. Following the link opens a preview. Choose **Start match** for a saved game or **Play without saving** for a test.

On the home page, scroll to fan out the cards or select **How to play** for a sample first turn with Draconic Destruction. Scroll in either direction or select steps 01–03 to see the hand, play Forest and cast Sol Ring. Reduced motion keeps the instructions in a static list.

On your turn or when responding, select the **plays** count or press **P** to see your legal land drops, spells and activated abilities. Select a card to inspect it or use the action beside it. The land totals on each desktop battlefield show untapped lands out of all lands in that lane.

Use **Compare** in the gallery or deck spotlight to check two lists side by side. Compare their mana curves, opening land odds and shared cards, then take either deck into the pod. The gallery keeps your search and page.

During a game, open **Menu → Table → Match timeline** for life, creature and land totals across the turns seen in this session. Select a player to highlight their line. The chart keeps up to 400 turns locally in memory. A reconnect or restored checkpoint starts a new observation window. **Quick-play lands** in the same menu adds a Play button for an unambiguous land drop. It starts off and leaves card details available.

Use **Cards** in deck search to find a list containing a particular card. In **Decklist**, inspect cards, export the list or try a sample hand. During a solo game, **Solo Coach** explains your opening hand and the moves available at your current decision. Its draw estimates use public deck counts and your hand.

![Commander Simulator Command Table showing the battlefield, player seats, hand, and action controls](assets/menu/command-table-preview.jpg)

> **Development focus:** Solo play against local AI. Commander Live with human players is currently in testing.
>
> **Napomena:** Multiplayer mod sa živim igračem je trenutno u testnoj fazi. Molim za strpljenje. Kompletna pažnja je posvećena isključivo borbi protiv AI protivnika.

## Start playing

1. [Open Commander Simulator](https://mtgpod.xyz/) in a current desktop, tablet, or mobile browser. Guest Solo needs no account or installation.
2. Choose **Play solo**, select a deck, and set up one to three AI opponents in **Pod**.
3. Review the settings, keep or mulligan your opening hand, and follow the available actions. Open **Guide** if this is your first visit.

For friends, choose **Play with friends** to open Commander Live and invite them to a private two-to-four-player table. Keep the host's game tab open for the whole match. For your own list, open **My Library** and paste a plain-text deck export under **Import your decklist here**.

**Developers:** jump to [Run locally](#run-locally). **iPhone & iPad:** use the browser or build the [iOS app project](#iphone-and-ipad-app) on a Mac.

## Explore this guide

| For players | For developers and maintainers |
| --- | --- |
| [Modes and card coverage](#what-you-can-play) | [Local setup: Windows, macOS, Linux](#run-locally) |
| [All precons and commander videos](#180-precon-decks-and-commander-video-animations) | [Application architecture](#how-the-application-works) |
| [First game, combat, mobile controls, and audio](#your-first-game) | [Vercel and multiplayer](#vercel-and-multiplayer) |
| [Automatic and manual mana](#automatic-and-manual-mana) · [Deck import](#import-your-deck) | [iPhone and iPad app](#iphone-and-ipad-app) |
| [AI styles and custom skills](#ai-archetypes-and-custom-skills) · [Politics](#diplomacy--politics) | [Tests and release checks](#verification-and-release) |
| [Judge and recovery](#judge-and-last-resort-recovery) · [Saves and troubleshooting](#saves-privacy-and-troubleshooting) | [Contributing](#contributing) · [Documentation index](#documentation-index) |
| [Current limits](#current-limits) | [Import history](#catalog-and-import-history) · [Credits](#ai-tools-used-for-this-project) |

## What you can play

| Mode | How it works |
| --- | --- |
| Solo | Control one seat against one to three local AI opponents. Choose decks, opponent styles, difficulty, and optional Politics rules. No model API or AI subscription is required. |
| Standard Solo | Play 1v1 against AI at 20 life. Play the same deck on both sides, try a new sideboard plan or check your matchup record on this device. |
| Commander Live | Invite friends to a private table of two to four seats; the host can fill empty seats with local AI bots. The host runs the game engine; the room server synchronizes decisions and sends each guest their own view. Keep the host's game tab open. |
| Open tables | On a room server that plays the games itself: a public list, brackets, a time limit, and taking over a bot's seat mid-game. No host tab is needed. See [Tables the server plays](docs/deployment.md#tables-the-server-plays). |
| Imported decks | Paste a Commander decklist, check it against the supported catalog, and save it to My Library. Ready lists can be used by you, Solo opponents, and Live players. |

### Current Commander catalog

Current runtime inventory on **20 December 2026**. All four Star Trek lists match their released versions. Griselbrand and Sylvan Primordial are available for custom imports after the December unbans. The source comparison remains pinned to **9 October 2026**.

| Measure | Available |
| --- | ---: |
| Built-in precon decks | **180**, each with 100 cards |
| Runtime card definitions | **32,275** |
| Definitions eligible for deck import | **32,274** |
| Generic Oracle batches | **266**, containing 28,137 definitions |
| Remaining paper/Commander Oracle IDs in the pinned comparison | **0** of 32,115 |
| Dedicated commander videos | **28**, across the original 27 decks |

These counts describe the implemented catalog, not every Magic card or every possible rules interaction. **Brisela, Voice of Nightmares** is a meld result and cannot be imported as a standalone card. Some original precon lists retain cards regardless of banlist status; acceptance by this simulator is not a current tournament-legality check.

Browse the [supported-card CSV](docs/catalog/imported-cards.csv), [remaining-card CSV](docs/catalog/remaining-cards.csv), and [machine-readable summary](docs/catalog/summary.json). The [catalog guide](docs/card-catalog.md) explains eligibility, source snapshots, and the limits of certification. Paper availability aggregates all paper printings by Oracle ID; names and face aliases are resolved by the deck importer. A complete pinned comparison does not establish correctness for every rules interaction or cover later cards and legality changes.

### Recent additions

- **[Spell showcase](https://www.mtgpod.xyz/?practice=effects)** lets you replay a board wipe, a commander entrance, a large creature, a heavy hit and a counterspell on a disposable table. Press 1–5 to switch scenes, R to replay or Escape to exit. The showcase has its own sound control and respects reduced motion. In a match, spells with mana value six or more break into ice when countered. Imported commanders keep their in-place highlight.

- **Star Trek Commander** includes all four official 100-card precons, 137 new native definitions, local card art and deck guides. [Import report](reports/decks/precon-trc-2026-10-29/README.md)

- **25 December take back, open tables and a clearer board:** five changes to the table. **Take back** (Ctrl+Z) returns a Solo game to before your last choice, and **History** to any earlier one; the game is replayed from its last saved turn, so the shuffle stays the same. Battlefield cards are larger and show their art, name and power, lands sit in one pile per kind, and each seat has its own tint. Several triggers that ask for targets can be split across them in one window. The table says when a player has both halves of a known two-card combo, or one half with the other in sight. On a room server that plays the games itself, **Open tables** lists public games: open one with a [Commander bracket](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026), a time limit and house rules, sit down before it starts, or take over a bot in a running game. A bot covers a player who disconnects and gives the seat back.
- **20 November bots attack before a board wipe, and the wipe's sounds:** a bot with a board wipe in hand cast it in its first main phase and then had nothing left to attack with. It now attacks first with everything the wipe would take anyway, for whatever damage gets through, and casts the wipe in its second main phase; nothing before the wipe may spend the mana it needs. A wipe that spares the bot's creatures (one-sided, or its hardest hitters survive it) still goes first, so they attack into an empty table; a creature that taps for mana pays for the wipe instead of attacking. In thirty-four whole bot games bots cast eight sweeps after attacking first; before the change it was none in ten. A sweep whose cost the table is reducing (Blasphemous Act) waits only when the bot can still pay for it if its attackers die. **The three sounds of a staged wipe** (build-up, impact, each card breaking) are now cut from sound effects generated with Fish Audio, edited the way a sound editor works with raw recordings: layered, sped up and slowed down, filtered and shaped, then held to the pack's loudness and tone. They were measured, not listened to. **The phone's hand** is a row of cards side by side again: the fan of overlapping cards from the day before is gone, the larger cards and the rest of the phone table stay. [Report](reports/releases/2026-11-20-attack-before-wipe.md)

- **19 November phone table:** on a phone the table was a dashboard: a framed panel with a heading, a row of four labelled buttons, lane titles, three small hand cards under their own heading and a prompt of three stacked lines. It is laid out like a card game on a phone now. **The board is the screen:** no frame and no headings; with room for it, your creatures face the table and their support stands behind them, and lands are one line of counts with the mana rocks beside them. **Two front lines:** on a tall phone the creatures of the opponent across the table stand above your board; tap a seat for that opponent's whole board, and your own creatures stand below it. **You are beside your hand:** your portrait (ringed on your turn), your life in large figures and your piles are one bar that stays in view while you look at an opponent's board. **The hand has larger cards:** side by side in a row that scrolls, as before (a fan of overlapping cards was tried and taken out after the first play test); the Hand pile opens the whole hand. **One action:** the instruction and its button share a line, the button at your thumb. **Combat is cards:** your attackers and blockers are a grid of pictures instead of a list, and a chosen card steps forward. The card sheet shows the card larger. The phone also holds less graphics memory than before: 26 MB of layers at rest at an iPhone's pixel ratio instead of 44 MB, and 51 MB instead of 65 MB at the peak of a board wipe. Nothing about the rules or the decisions changed. [Report](reports/releases/2026-11-19-phone-table.md)

- **19 November desktop table, board wipes and Politics:** four things from a desktop play test. **A board wipe is played out.** Fourteen creatures died in what looked like an instant: the engine moved them at once, one second of everything at the same time ran over an empty table, and the result's dialog opened on top of it. Now the game waits, as it does for a charge. A plate says what is happening and who did it (`BOARD WIPE · AI Dragon`, `Wrath of God`, `14 creatures`), a frame closes on every doomed card, the impact lands, and the cards go one after another, board by board, each with the hit of its kind, while the plate counts them and each board shows its loss (`−4`). Then the cards leave together and the result follows. A toughness wipe (Toxic Deluge) and a mass return to hand (Cyclonic Rift) had no wipe at all and are staged the same way. Three new sounds follow the three beats: a rising charge, the impact, and a short break per card. **Your turn is no longer a strip across the screen.** The two words stand in the middle of the table on a glow of their own width. **Politics is redesigned.** The drawer no longer repeats its title above nested boxes: it says whether deals are open, shows what waits for your answer as `You get` / `You give`, then the players with a face, a standing and one `Offer deal` button, then the agreements in force. The offer dialog is a head with both faces, starting points as chips, two fields, the deal in words and one line of what sending means; the review that pauses the game says what happened in its title (`AI Wolf accepted your offer`) and heads each term with the player who promises it. **A desktop board fills its lane.** Cards were drawn at the size at which two rows of a crowded board fit, so four creatures stood small in one corner of an empty panel; each board now takes the largest size at which nothing scrolls (four creatures are about twice as wide on a 1920×1080 screen), a crowded board is drawn as before, and an empty board says so in the middle of its lane. [Report](reports/releases/2026-11-19-desktop-table-wipes-politics.md)

- **17 November phone Combat view and single removals:** the phone no longer stays on the Combat view after a fight. The view opens by itself for a combat decision and for the charge, but it came back to your board only when nothing was waiting at that moment, so after an opponent's combat the phone showed an empty Combat view for the rest of that turn and the next ones. It now returns to the view you had as soon as combat is over. A removal of one card is no longer silent either. A destroyed, sacrificed, bounced or burned permanent only flew to its zone with a small label, while three at once were a board wipe with a table highlight. Now a beam comes from the one who did it, the card is framed and hit where it stands, and a plate says what happened (`DESTROYED · Riders of Gavony · Murder · AI Dragon`). The removal of another player's card then ends in a table highlight for everyone, whether the spell was yours or not. On a phone a card on another view is shown on the plate with its picture. [Details](reports/releases/2026-11-17-combat-view-and-single-removal.md)

- **14 November premium pass:** rules symbols are drawn everywhere instead of printed as code. A card sheet said `{1}{B}, {T}, Discard a card`, an ability's button said `Equip {2}`, and marks such as a gear, crossed swords or a moon came from each platform's emoji font, beside the table's own line icons. Every text that enters the page now shows the mana symbols of the local set, and 45 marks are icons of the table's set. The characters stay in the page, so a screen reader, a copy and a test still read what the card says. On a card sheet, what you can do now is a button in the accent colour, and what you cannot do yet is a quiet line that says so, where it used to be a grey block. Seat chips show a heart and the number, the phase button says where it leads (`Continue to combat`, `End turn`), the threat list has numbered ranks, each commander-damage column is headed by its commander's art, and the phone's Combat view between combats is one composed block. Ten test files that failed before this work pass again, or say why they skip. [Details](reports/releases/2026-11-14-premium-pass.md)

- **12 November destroy and indestructible:** bots no longer spend a destroy on what cannot be destroyed. A player's opponents kept casting destroy effects at a creature that wore Darksteel Plate. The rules were right: in 1,980 probes no destroy removed an indestructible permanent. But a bot knew that an effect destroys only from a hint that the Oracle compiler writes. Hand-written scripts say it in a prompt or a label, or not at all, and for those the bot aimed at the most valuable permanent, which is the one a player protects. The bot now reads the printed text of each target choice. Across the 1,350 cards that destroy a target, at all three difficulties, no destroy is aimed at an indestructible permanent while one that can be destroyed is on offer (98 cards before). A destroy with nothing to destroy is kept, "destroy target … with mana value X" chooses its X for what it can destroy, and damage with no stated amount is not put on an indestructible creature. Tsabo's Assassin no longer destroys the bot's own creature. [Notes](reports/releases/2026-11-12-destroy-and-indestructible.md)

- **12 November table motion and design:** nothing on the table jumps any more. The arena is rebuilt on every change, so a tapped card was simply turned, a played land was simply in its column, and a dialog closed in one frame. Each change is now compared with what the table showed just before it. A card turns as it taps and flies from your hand to its place; a spell goes to where the Stack shows it and on to the battlefield or its owner's graveyard; a drawn card comes out of your library counter and an opponent's card out of their hand counter; a lane closes the gap a creature leaves. A life total rolls over, the current step wipes in, and a closed dialog fades. Your turn is announced across the table in words instead of a small box with an emoji. The opening hand is one dealt row of seven. The card preview stands beside its card instead of following the pointer. A match ends on a screen headed by the winner's commander, at a readable size. The loading dialog, the header's turn tracker and the announcements of arrivals, the Monarch and negotiations were redrawn. Reduced motion keeps the table still, and no motion delays a decision. [Verification](reports/releases/2026-11-12-table-motion-and-design.md)

- **10 November improvement round:** bots think faster late in the game. On a wide board a bot forecast which attacks get through for every action it ranked, and again inside every mana plan; it now does that once per ranking. Four seeded bot games play out line for line as before, with 18% to 53% less bot decision time, and the longest bot turn of the slowest one goes from 65 s to 26 s. A bot no longer activates an {X} ability it can pay only with X=0: with Helix Pinnacle and no mana, one bot did that 2,152 times in a game. The combat charge no longer breaks when a blocker or the defender is out of view. A card flying between zones is no longer called "MILLED" when an opponent's instant resolves, or "DISCARDED" when a land is played and sacrificed, and a hidden seat's flight no longer starts in the screen's corner. The match's last screen now lists who went out, when and why, instead of the last five lines of the log. A result recap no longer counts an exiled commander a third time. On phones, the commander's pedestal ring no longer runs through its name in the full hand, and keyboard shortcuts are no longer offered on a touch screen. In a Live room, guests see "DISCARDED" and "MILLED" from the engine's own marks. [Verification](reports/releases/2026-11-10-improvement-round.md)

- **10 November opening the table:** from the click on **Play solo** to the deck list, the page used to load the whole card collection: 93 MB and 32,273 card definitions, most of them used only by imported decks. It now opens with the cards of the 180 built-in decks and loads the rest when an imported deck needs it: My Library, a saved table with an imported deck, or a Live room. A player who already has saved imported decks still gets the complete collection before the table opens. Translating interface text also stopped trying about 1,800 patterns on every new string. Measured against a local server, the wait went from about 10 s to about 2.6 s on a desktop, and from about 35 s to 6.5 s with the processor slowed four times, as on a phone. A card that arrives later is the same card as when everything loads at once. `?catalog=full` loads everything first, as before. [Verification](reports/releases/2026-11-10-opening-the-table.md)

- **4 November combat animation on phones:** in the Combat view, damage numbers now land on each creature's picture instead of over its text, and the big hit rings are smaller. Rows stay in place while damage is marked, so hits are not left behind when the list moves. The amount is now shown beside power and toughness. A creature that dies leaves as a small picture toward its owner's life total, or sinks in place when that is not shown. It no longer flies a whole enlarged row to the screen's top-left corner. A blocker scrolled out of view no longer shows its hit in the middle of the screen. In a second pass, rows slide up when a creature dies instead of jumping. Its "Graveyard" label leaves with it, and the attacker's row says "blocker died". Your life total in the Combat view flashes and shows what you lost. Several hits on one player spread out instead of stacking, and the Combat view fades in and out. [Verification](reports/releases/2026-11-04-phone-combat-animation.md)

- **4 November phone crash after a board wipe:** iPhone Safari could close the game with "A problem repeatedly occurred" after a mass wipe. At device pixel ratio 3 the table held about 89 MB of graphics layers before any effect, and a wipe added up to about 100 MB more. The biggest costs were a closed drawer that still painted its blur (23 MB, all game long), the wipe's blurred cloud (47 MB) and a full-screen grain blended over the page. On phones those are now gone, or hidden while closed, and the wipe skips its camera shake: a phone table holds about 43 MB at rest, and a wipe peaks at about 50 MB instead of 137 MB. Restoring a saved table no longer draws the effects of every replayed action at once, which could repeat the crash right after it. Bots also stop casting spells that count attacking creatures when nothing is attacking (Galadhrim Ambush, Collective Override), and Galadhrim Ambush is not cast on their own attack of non-Elves. [Verification](reports/releases/2026-11-04-phone-wipe-crash.md)
- **4 November live combat:** combat is animated on the table as it happens, instead of in a replay window afterwards. Just before each damage step, attackers lunge and send a strike to their blockers or the defending player: the damage numbers appear on the cards, the life total drops, and creatures that die leave for the graveyard. Nothing covers or locks the table, and the game does not wait for a window. On a phone the Combat view opens for the step and then gives way to the view you were on. The replay window opens only from **Replay last combat**, where the defending player shows their commander's art and the time per strike follows the game speed. [Verification](reports/releases/2026-11-04-live-combat.md)
- **1 November desktop targets:** while you choose targets on a desktop, the table makes room for the decision panel instead of lying under it. Before, the panel covered the land column of every battlefield in the right half of the table. In a four-player game that meant every land of the two opponents on the right; in a duel, your own lands too. None of them could be clicked as a target. The header above the panel keeps its width, Stack reviews still float over the table, and the table returns to full width when the choice ends. [Verification](reports/releases/2026-11-01-desktop-target-room.md)
- **31 October commander blinks:** a bot thinking ahead during the end step could resolve a delayed return on its copy of the game and move the real card. That is how Chief Kyle's blinked Commander Spock vanished, with no zone, no return and "On battlefield" in the dock. Simulations now act only on their own copies. Every exile-and-return card in the Spock deck was then tested with the commander as the target: Chief Kyle, Balance of Terror, Temporal Tribulation (also with flashback), The Guardian of Forever and S.S. Botany Bay. The command-zone choice now names each pending return, and bots keep a certain return. The target prompt says what a trigger does and warns when "the next end step" is already the next turn's. Bots no longer blink their own permanents once the end step has begun, when the return is a whole turn away. Kyle picks no target, and Temporal Tribulation and The Guardian of Forever wait. All three still save a permanent from removal on the Stack; the Guardian sacrifices the threatened creature to do it. Bots also never blink a token, which would not come back. [Verification](reports/releases/2026-10-31-commander-blink-return.md)
- **31 October phone table:** activity notices and toasts float above the prompt instead of covering your life total, touch screens say "tap", the portrait full hand shows two cards per row under a compact commander row, a routine result is a full-width bottom sheet, the target hint is no longer cut off, and the Pod screen lost a stray dark strip. Cards you may play from exile (or a graveyard) now appear as full cards in the phone hand row instead of names, and choosing a spell on the Stack as a target opens the Stack view. [Verification](reports/releases/2026-10-31-phone-table-polish.md)
- **31 October bots and the commander:** bots with a full hand deploy it before recasting a taxed commander that would take the whole turn, and commander tax no longer makes a recast look better. The commander still comes first when it is cheap enough to cast alongside the hand, when the hand has little to cast, or when it is worth more. [Verification](reports/releases/2026-10-31-bot-commander-development.md)
- **30 October table, combat and deck library:** the deck library opens newest first with release-year dividers and a denser grid; effect results appear beside the card they changed; tapped lands of one name stack; the commander dock has a hover preview; combat shows blocks, a framed clash and hits one after another; bots pace 20% slower and no longer cast X spells for an X that does nothing. Every deck now has its own card back sleeve with its commander and colors. Two freezes were fixed: bots no longer copy an opposing Venser, Fervent Forger with Venser (an endless chain), and paying the largest X on boards with Signets, filter lands and Chromatic Lantern no longer takes seconds. Jean-Luc Picard's Seek out was verified to trigger only on the second draw each turn. [Verification](reports/releases/2026-10-30-table-combat-and-deck-library.md)
- **29 October table readability and bot fixes:** tapped lands turn 60 degrees in the desktop mana column, token stacks and counters no longer cover P/T, and the commander tax badge is readable. Bots play their land drops while holding answers and stop retrying actions they cannot pay for. [Verification](reports/releases/2026-10-29-table-readability-and-bot-fixes.md)
- **28 October attack and instant effects:** directional trails for committed attacks, a short Stack pulse for instants, and bounded effects that preserve clicks and respect reduced motion in Solo and Live. [Verification](reports/releases/2026-10-28-action-effects.md)
- **28 October commander dock:** a separate left panel with original commander art, a 3D tilt and gold aura in the command zone, stable location indicators after casting, and partner/mobile support. [Verification](reports/releases/2026-10-28-commander-dock.md)
- **28 October interaction polish:** reliable clicks through table refreshes, uninterrupted X input, fewer duplicate redraws, and shorter Normal-speed pauses. [Verification](reports/releases/2026-10-28-interaction-polish.md)
- **16 October table and combat fixes:** card art without repeated name labels, stable Proceed panels, explicit Overencumbered payment feedback, and saved player-Aura attachments. [Release checks](reports/releases/2026-10-16-table-and-overencumbered.md)
- **15 October gameplay polish:** stable problem-report editing, confirmed match results with retryable recovery, and less local-save serialization. [Release checks](reports/releases/2026-10-15-gameplay-polish.md)

- **9 October catalog completion:** the latest 1,021 definitions in batches 0264–0266 complete the pinned paper/Commander comparison. [Validation report](reports/oracle-import/validation-0264-0266.md)
- **Engine behavior audit:** actual payment, priority, copied spells, combat, triggers, zone identity and account save/continue are checked beyond catalog inventory. [10 October audit](reports/releases/2026-10-10-extended-engine-audit.md)
- **1,000 additional Oracle cards:** batches 0249–0258, bringing the installed catalog to 29,799 definitions. Complete source records, native rules, and human/local hard-AI execution evidence are retained in the [validation report](reports/oracle-import/validation-0258.md).
- **Previous 1,000-card expansion:** batches 0239–0248, verified against the October pinned source. [Validation report](reports/oracle-import/validation-0248.md)
- **Another 1,000 Oracle cards added:** batches 0229–0238, including complete rules, pinned source records and human/local-AI execution checks. That expansion brought the catalog to 27,799 definitions. [Validation report](reports/oracle-import/validation-0238.md)
- **Seven Commander staples:** Smothering Tithe, Esper Sentinel, Orcish Bowmasters, Necropotence, Underworld Breach, Mana Drain, and Urza, Lord High Artificer, as a manual Oracle batch with explicit rules and human/local-AI tests. All source fields are verified against the SHA-256-pinned Scryfall snapshot, and images use the recorded print IDs. Underworld Breach supports split halves, Room doors, Adventures and nonland modal faces; Necropotence permits paying the last life point. [Provenance](reports/oracle-import/commander-staples-cards.json)
- **1,000 more Oracle cards added:** batches 0219–0228, with complete executable rules, exact source provenance and human/local-AI verification. The previous requested 1,000-card expansion is complete. [Validation report](reports/oracle-import/validation-0228.md)
- **Foundations Commander:** Calling All Angels, Keen Engineering, Wretched Ranks, Reign of Dragons, and Tramplesaurus Rex, with guides, local artwork, AI profiles, and 17 new native definitions. [Import report](reports/decks/precon-fdc-2026-09-26/README.md)
- **Odds and Ends:** the complete Secret Lair list, verified against Wizards, Moxfield and MTGJSON; all 91 card identities reuse existing certified implementations. [Candidate review and import report](reports/decks/precon-candidates-2026-10-27/README.md)
- **Reality Fracture:** Multiverse Reforged, led by Jace, Multiverse Architect, with 26 native definitions, empower Jace and impending support. [Import report](reports/decks/precon-frc-2026-09-24/README.md)
- **1,000 more Oracle cards:** batches 0209–0218, with executable rules, recorded source provenance, and human/local-AI verification. [Validation report](reports/oracle-import/validation-0209-0218.md)
- **Mobile table improvements:** a full-hand grid, compact setup, battlefield combat controls, and clearer target selection. [Mobile report](reports/mobile-refresh-2026-09-25.md) · [Target-selection report](reports/mobile-target-visibility-2026-09-26.md)

Earlier deck and Oracle imports remain available in the [import history](#catalog-and-import-history).

Accounts are optional. Guests can play immediately and retain imported lists in their current browser. Signing in adds a private Solo checkpoint, synced imported decks and favorites, lifetime statistics, and recent match results. Custom AI skills and saved pod presets remain local to the browser.

## 180 precon decks and commander video animations

Browse the library in a responsive grid with complete commander card images, both default partners, and 30 decks per page (five or six a row on desktop). The library opens **newest first**: the latest dated release leads with a **New** badge, release-year dividers mark the order, and within a year the most recent additions come first. Search by deck, either commander, set, or theme; filter by color, strategy, release year, or favorites, and sort by newest release, name, or recent play. Filters cover the entire library, including older and colorless precons. A compact view is available, and the selected deck and your browsing position stay with you while you explore its guide or build the pod.

The built-in library contains **180 precon decks, each with 100 cards**. Choose a deck to open its **Deck Spotlight**: a commander preview, color identity, strategy, pace and complexity, mana curve, card-type breakdown, key cards, opening-hand advice, and a route through the early, middle, and late game. Tap a commander or key card for a large image and readable rules text; on phones, swipe through the key-card gallery or use its arrows. Section shortcuts take you straight to the cards, game plan, or mana curve, and closing a card returns to your place in the guide. You can keep browsing before committing to a pod.

**There are 28 dedicated commander videos across the original 27 decks.** Turtle Power has two default partner commanders, **Leonardo, the Balance** and **Michelangelo, the Heart**, and each has its own clip. The other 153 precons use original commander art; these imports add no commander videos.

- **In Deck Spotlight:** the commander video plays as a muted, looping preview alongside the card art and deck guide.
- **On battlefield entry:** in the Solo arena and Live host view, a supported precon commander receives a short **COMMANDER ENTERS** video announcement. This happens when the commander reaches the battlefield, so putting a spell on the Stack does not by itself trigger the entrance. The announcement has a **Skip** button and closes automatically. Remote Live guests use the synchronized card-based view without these entry clips.
- **Playback:** the MP4 clips are bundled with the game, play muted and inline, and are cosmetic; they do not change mana, priority, card abilities, or the result of a spell. The battlefield announcement uses card art if playback fails or Reduced motion is enabled.
- **Imported decks:** use ordinary commander card art and a battlefield highlight. They do not inherit a precon's cinematic, even when they use the same commander. Video coverage refers to the predefined decks' default commanders, not every alternate commander in the catalog.

<details>
<summary>Explore all 180 precon decks and their default commanders</summary>

| Built-in deck | Default commander(s) |
| --- | --- |
| We Are the Borg | The Borg Queen |
| Federation Fleet | Jean-Luc Picard, Luminary |
| Landing Party | Commander Spock |
| Klingon Fury | Worf, Defiant Commander |
| Multiverse Reforged | Jace, Multiverse Architect |
| Blame Game | Nelly Borca, Impulsive Accuser |
| Evasive Maneuvers | Derevi, Empyrial Tactician |
| Power Hungry | Prossh, Skyraider of Kher |
| Eternal Bargain | Oloro, Ageless Ascetic |
| Mind Seize | Jeleva, Nephalia's Scourge |
| Nature of the Beast | Marath, Will of the Wild |
| Angels: They're Just Like Us but Cooler and with Wings | Gisela, the Broken Blade |
| Enchantress Rubinia | Rubinia Soulsinger |
| Deathdancer Xira | Xira Arien |
| Goblin Storm | Zada, Hedron Grinder |
| Odds and Ends | Yennett, Cryptic Sovereign |
| Hatsune Miku | Trostani, Selesnya's Voice |
| Counterpunch | Ghave, Guru of Spores |
| Mirror Mastery | Riku of Two Reflections |
| Political Puppets | Zedruu the Greathearted |
| Heavenly Inferno | Kaalia of the Vast |
| Devour for Power | The Mimeoplasm |
| Lorehold Spirit | Quintorius, History Chaser |
| Silverquill Influence | Killian, Decisive Mentor |
| Witherbloom Pestilence | Dina, Essence Brewer |
| Peace Offering | Ms. Bumbleflower |
| Miracle Worker | Aminatou, Veil Piercer |
| Jump Scare! | Zimone, Mystery Unraveler |
| Death Toll | Winter, Cynical Opportunist |
| 20 Ways to Win | Go-Shintai of Life's Origin |
| Living Energy | Saheeli, Radiant Creator |
| Eternal Might | Temmet, Naktamun's Will |
| Everyone's Invited! | Morophon, the Boundless |
| Counter Blitz | Tidus, Yuna's Guardian |
| Revival Trance | Terra, Herald of Hope |
| Scrappy Survivors | Dogmeat, Ever Loyal |
| Science! | Dr. Madison Li |
| Mutant Menace | The Wise Mothman |
| Hail, Caesar | Caesar, Legion's Emperor |
| Grand Larceny | Gonti, Canny Acquisitor |
| Desert Bloom | Yuma, Proud Protector |
| Creative Energy | Satya, Aetherflux Genius |
| Graveyard Overdrive | Disa the Restless |
| Tricky Terrain | Omo, Queen of Vesuva |
| Eldrazi Incursion | Ulalek, Fused Atrocity |
| Paradox Power | The Thirteenth Doctor + Yasmin Khan |
| Masters of Evil | Davros, Dalek Creator |
| Blast from the Past | The Fourth Doctor + Sarah Jane Smith |
| Veloci-Ramp-Tor | Pantlaza, Sun-Favored |
| Explorers of the Deep | Hakbal of the Surging Soul |
| Blood Rites | Clavileño, First of the Blessed |
| Ahoy Mateys | Admiral Brass, Unsinkable |
| Raining Cats and Dogs | Rin and Seri, Inseparable |
| Revenant Recon | Mirko, Obsessive Theorist |
| Deadly Disguise | Kaust, Eyes of the Glade |
| Enduring Enchantments | Anikthea, Hand of Erebos |
| Eldrazi Unbound | Zhulodok, Void Gorger |
| Virtue and Valor | Ellivere of the Wild Court |
| Fae Dominion | Tegwyll, Duke of Splendor |
| Timey-Wimey | The Tenth Doctor + Rose Tyler |
| Riders of Rohan | Éowyn, Shieldmaiden |
| The Hosts of Mordor | Sauron, Lord of the Rings |
| Food and Fellowship | Frodo, Adventurous Hobbit + Sam, Loyal Attendant |
| Sliver Swarm | Sliver Gravemother |
| Planeswalker Party | Commodore Guff |
| Mishra's Burnished Banner | Mishra, Eminent One |
| Urza's Iron Alliance | Urza, Chief Artificer |
| Rebellion Rising | Neyali, Suns' Vanguard |
| Corrupting Influence | Ixhel, Scion of Atraxa |
| Tinker Time | Gimbal, Gremlin Prodigy |
| Growing Threat | Brimaz, Blight of Oreskos |
| Divine Convocation | Kasla, the Broken Halo |
| Cavalry Charge | Sidar Jabari of Zhalfir |
| Call for Backup | Bright-Palm, Soul Awakener |
| From Cute to Brute | Esika, God of the Tree |
| Mind Flayarrrs | Captain N'ghathrod |
| Party Time | Nalia de'Arnise |
| Draconic Dissent | Firkraag, Cunning Instigator |
| Exit from Exile | Faldorn, Dread Wolf Herald |
| Painbow | Jared Carthalion |
| Legends' Legacy | Dihada, Binder of Wills |
| Tyranid Swarm | The Swarmlord |
| The Ruinous Powers | Abaddon the Despoiler |
| Necron Dynasties | Szarekh, the Silent King |
| Forces of the Imperium | Inquisitor Greyfax |
| Mystic Intellect | Sevinne, the Chronoclasm |
| Faceless Menace | Kadena, Slinking Sorcerer |
| Timeless Wisdom | Gavi, Nest Warden |
| Enhanced Evolution | Otrimi, the Ever-Playful |
| Ruthless Regiment | Jirina Kudro |
| Arcane Maelstrom | Kalamax, the Stormsire |
| Symbiotic Swarm | Kathril, Aspect Warper |
| Sneak Attack | Anowon, the Ruin Thief |
| Land's Wrath | Obuun, Mul Daya Ancestor |
| Arm for Battle | Wyleth, Soul of Steel |
| Reap the Tides | Aesi, Tyrant of Gyre Strait |
| Phantom Premonition | Ranar the Ever-Watchful |
| Elven Empire | Lathril, Blade of the Elves |
| Planar Portal | Prosper, Tome-Bound |
| Draconic Rage | Vrondiss, Rage of Ancients |
| Aura of Courage | Galea, Kindler of Hope |
| Dungeons of Death | Sefris of the Hidden Ways |
| Undead Unleashed | Wilhelt, the Rotcleaver |
| Vampiric Bloodline | Strefan, Maurer Progenitor |
| Spirit Squadron | Millicent, Restless Revenant |
| Buckle Up | Kotori, Pilot Prodigy |
| Upgrades Unleashed | Chishiro, the Shattered Blade |
| Heads I Win, Tails You Lose | Zndrsplt, Eye of Wisdom + Okaun, Eye of Chaos |
| Riveteers Rampage | Henzie "Toolbox" Torre |
| Obscura Operation | Kamiz, Obscura Oculus |
| Bedecked Brokers | Perrie, the Pulverizer |
| Maestros Massacre | Anhelo, the Painter |
| Cabaretti Cacophony | Kitt Kanto, Mayhem Diva |
| Draconic Domination | The Ur-Dragon |
| Vampiric Bloodlust | Edgar Markov |
| Feline Ferocity | Arahbo, Roar of the World |
| Arcane Wizardry | Inalla, Archmage Ritualist |
| Exquisite Invention | Saheeli, the Gifted |
| Subjective Reality | Aminatou, the Fateshifter |
| Nature's Vengeance | Lord Windgrace |
| Adaptive Enchantment | Estrid, the Masked |
| Merciless Rage | Anje Falkenrath |
| Primal Genesis | Ghired, Conclave Exile |
| Call the Spirits | Daxos the Returned |
| Seize Control | Mizzix of the Izmagnus |
| Plunder the Graves | Meren of Clan Nel Toth |
| Wade into Battle | Kalemne, Disciple of Iroas |
| Swell the Host | Ezuri, Claw of Progress |
| Entropic Uprising | Yidris, Maelstrom Wielder |
| Open Hostility | Saskia the Unyielding |
| Stalwart Unity | Kynaios and Tiro of Meletis |
| Breed Lethality | Atraxa, Praetors' Voice |
| Invent Superiority | Breya, Etherium Shaper |
| Forged in Stone | Nahiri, the Lithomancer |
| Peer Through Time | Teferi, Temporal Archmage |
| Sworn to Darkness | Ob Nixilis of the Black Oath |
| Built from Scratch | Daretti, Scrap Savant |
| Guided by Nature | Freyalise, Llanowar's Fury |
| Lorehold Legacies | Osgir, the Reconstructor |
| Prismari Performance | Zaffai, Thunder Conductor |
| Quantum Quandrix | Adrix and Nev, Twincasters |
| Silverquill Statement | Breena, the Demagogue |
| Witherbloom Witchcraft | Willowdusk, Essence Seer |
| Abzan Armor | Felothar the Steadfast |
| Animated Army | Bello, Bard of the Brambles |
| Avengers Assemble | Captain America, Team Leader |
| Blight Curse | Auntie Ool, Cursewretch |
| Counter Intelligence | Inspirit, Flagship Vessel |
| Deep Clue Sea | Morska, Undersea Sleuth |
| Doom Prevails | Doctor Doom, King of Latveria |
| Elven Council | Galadriel, Elven-Queen |
| Endless Punishment | Valgavoth, Harrower of Souls |
| Family Matters | Zinnia, Valley's Voice |
| Mardu Surge | Zurgo Stormrender |
| Most Wanted | Olivia, Opulent Outlaw |
| Prismari Artistry | Rootha, Mastering the Moment |
| Quick Draw | Stella Lee, Wild Card |
| Squirreled Away | Hazel of the Rootbloom |
| The Fantastic Four | Invisible Woman |
| Turtle Power | Leonardo, the Balance + Michelangelo, the Heart |
| Wakanda Forever | T'Challa, the Black Panther |
| Scions & Spellcraft | Y'shtola, Night's Blessed |
| Coven Counters | Leinore, Autumn Sovereign |
| Quandrix Unlimited | Zimone, Infinite Analyst |
| Dance of the Elements | Ashling, the Limitless |
| World Shaper | Hearthhull, the Worldseed |
| Limit Break | Cloud, Ex-SOLDIER |
| Temur Roar | Ureni of the Unwritten |
| Sultai Arisen | Teval, the Balanced Scale |
| Jeskai Striker | Shiko and Narset, Unified |
| First Flight | Isperia, Supreme Judge |
| Grave Danger | Gisa and Geralf |
| Chaos Incarnate | Kardur, Doomscourge |
| Draconic Destruction | Atarka, World Render |
| Token Triumph | Emmara, Soul of the Accord |
| Calling All Angels | Giada, Font of Hope |
| Keen Engineering | Sai, Master Thopterist |
| Wretched Ranks | Ghoulcaller Gisa |
| Reign of Dragons | Lathliss, Dragon Queen |
| Tramplesaurus Rex | Ghalta, Primal Hunger |

</details>

## Your first game

1. Open the game and choose **Play solo**, or open **Guide** for a walkthrough.
2. Select a built-in deck or a ready list in **My Library**. Its deck overview explains the game plan and card composition.
3. Continue to **Pod**. Choose Duel, Trio or Full pod, then set each opponent's deck and play style. Seat previews show the selected commander, or a card back for random choices. Difficulty is beside the roster on desktop and below it on phones; presets and extra table options expand when needed. Review the table before starting.
4. Keep or mulligan your opening hand. Use the available action buttons to play lands, cast spells, activate abilities, and pass priority.
5. **Combat responses + before my turn** is the default priority profile: it waits when you have a legal response during combat or the end step immediately before your turn. Empty windows pass automatically; opposing nonland cards still wait for **Proceed**. Change the profile under **MENU → Priority stops**; previously selected profiles remain saved. **HOLD** arms a stop at the next priority window. Click controls remain available alongside optional drag controls.

### Decisions and result reviews

**After effects:** routine searches and smaller changes appear in a compact panel **beside the permanent they changed**, which is outlined on the table (or on its controller's board when no changed card is visible); phones keep the corner sheet. Short effect notices about a card on the table, such as counters or a granted ability, appear as a callout beside that card. An opponent's spell or ability waiting for your response stays in the decision panel on the right, which outlines its source card (or the caster's board) on the table; **Details & stack** expands the full explanation. Board wipes, large damage and major shifts receive a central spotlight with prominent artwork and actual impact totals. Both wait for **Proceed**. Reviews show the source, actual damage and life changes, permanents that left or survived, and stack objects still waiting to resolve. Chaos Warp always shows its revealed card and outcome, including lands and nonpermanent cards that stay on top of the library. Library searches show the cards found and their destinations; a tutor that does not reveal its selection keeps the identity private from opponents. These reviews also work with reduced motion and fast playback.

**Manifest / manifest dread:** when a face-down creature can be turned face up, its battlefield card shows **TURN FACE UP** and the main-phase action panel offers a button with the payment cost. Card details explain unavailable payments. A manifested creature card can turn face up for its mana cost whenever you have priority; a noncreature cannot use that payment. This is a special action, so it does not use the Stack or trigger enters-the-battlefield abilities. Local AI evaluates the revealed creature and can use Overgrown Zealot's dedicated mana for this payment.

The arena includes card inspection, searchable zones, a game log, combat assignments, priority settings, and desktop/mobile table views. [Judge and Last Resort](#judge-and-last-resort-recovery) provide manual actions and emergency state corrections when you need to repair a game; [Politics](#diplomacy--politics) adds optional enforced negotiations.

**Selective recaps** explain opponents' less obvious results, such as a fetch land's destination, reanimation, blink, or a change of control. Ordinary casts, small token batches, and small life changes continue without an extra recap. Board wipes and other major outcomes get one highlight with the actual result, up to three key changes, and a collapsible full breakdown. Pending triggers remain visible as pending; **Proceed** resumes play at your pace. Your own routine searches do not interrupt you, and opponents' unrevealed cards stay private.

### Dungeons and target selection

**Dungeons & routes** appears in Deck Spotlight for built-in and imported decks with dungeon or initiative cards. Before playing, browse Lost Mine of Phandelver, Dungeon of the Mad Mage, Tomb of Annihilation, and Undercity, with every room's effect and connected paths. During a venture decision, preview a dungeon or select a highlighted legal next room, then confirm entry. The dungeon button beside a player's life area opens their map, including their current room, visited route, next exits, and completed-dungeon count; **Game menu → Dungeons & routes** is always available. Maps explain initiative and the entry restriction for Undercity. Progress survives Solo saves and is public in Live, including for opponents. Older saves show the current room and record the route from that point onward.

Target choices show the source card, the full current instruction, and progress such as **Target 1 of 2**, with earlier choices listed on the next step. When eligible cards are in a graveyard, exile, or the command zone, the decision panel offers a direct **Open** button. Relevant graveyard/exile controls are marked **CHOOSE**, and legal cards are highlighted inside the zone. Select a card, then confirm it in the decision panel.

### Table views and combat

**Compass** (key `V`) shows public life totals, untapped power, lands, creatures and Commander damage. Select a player to inspect their creatures or damage received and dealt. **See table** moves a supported review out of the center. **Full review** brings it back. Either way, the action waits for your answer.

**Board replay** opens the public turns observed in this session from the match timeline or results. **Key turns** on the results screen jump to large changes. Missed turns leave gaps. Older creature details may leave memory before the 400-turn chart fills up. These local replays have no share link. See [public replays and table controls](docs/table-experience.md) for examples, privacy boundaries and verification commands.

Solo players and all Live players use the **Command Table** interface. **Table** shows the opponents together; **Focus** gives a selected opponent more room. The decision panel keeps the current action visible, and target/combat choices reveal the relevant players. Live hosts and guests share the same gameplay controls, including HOLD, mana selection, card actions, Stack responses, combat and Last Resort. Each player sees their own hand and chooses their own priority and display preferences. The landing-page Table/Focus preview shows screenshots of the interface; it does not start a game.

**Commander dock:** your commander has a separate panel to the left of your hand, with a raised card and gold aura while in the command zone. Hover it to bring the card forward and show the large card preview; click or tap it to open its actions. After it leaves, the panel shows its location and keeps its space; partner commanders each have their own card. The Ring remains beside the hand tools. System and in-game **Reduced motion** turn off the tilt and animated aura.

Confirmed attacks send brief ember trails toward their declared defenders, and declared blocks raise blue guards toward the attackers they meet. Before combat damage, a **Combat damage** banner frames every fight (attackers ember, blockers blue) and marks each clash; the hits then land one after another, and the table pauses on the marked damage before dying creatures leave. Casting an instant adds a cool pulse toward the Stack and shows the chosen spell's name. These effects describe the declaration, cast or damage that the engine already decided. They leave controls usable and follow both reduced-motion preferences.

**Combat animation:** **Combat animation** is on by default. Choose it on the Solo Pod/Review screens or in your Live lobby before starting, or change it under **MENU → Appearance → Combat** during play; the choice is remembered for this browser. Attackers make a short lunge in their lane. A light trail carries each strike to the blocker or defending player. The desktop ticker shows the matchup and how many creatures are blocked. Hits on the same player in one damage step share a total, with infect shown separately. The life counter stays visible. On a phone the Combat view opens for the step. Reduced motion keeps the table still. **Replay last combat** opens a recorded replay of the latest combat, with an attacker facing its blockers or the defending player (shown with their commander's art); damage, prevention, life, poison, counters and deaths come from the engine's recorded outcomes. First strike and regular damage play in order, **Pause**, **Next** and **Skip** control presentation only, and the time per strike follows the game speed. It is in the phone's Combat tab after the phase changes, and in **MENU** on every screen, also when combat animation is off. In Live the same charge plays from the shared table events; how closely it meets the hit depends on how quickly those events arrive. Live guests keep the latest combat for Replay through polling and reconnecting.

**Lands · Mana column:** tapped copies of the same land share one pile with a count (two Swamps tapped for {B}{B} read as one ×2 stack); untapped lands keep their own cells. Every copy in a pile stays individually clickable, and a pile opens up while one of its lands is a legal or chosen target.

**Playmats and deck sleeves** live in **Menu → Appearance**. Astral Harbor, Jade Drake, Cinderbird and Moonray each have a shared playmat and matching sleeve. Select either one, then use the matching button to equip its partner or mix designs. New tables start with Jade Drake when no choice has been saved. High contrast hides the playmat and keeps your preference.

**Card backs** previews every seat's sleeve. Each frame, including the classic Obsidian, Astral and Ember designs, takes the deck's colors and public commander portrait. Two copies of one deck get different frames. Random seats in setup keep the plain design. On desktop, select the pile beside your hand to change sleeves. Drawn cards turn over in flight. Private opposing draws stay hidden.

Enable **Menu → Controls → Arena drag controls** to drag from your hand. The guide becomes solid green over a legal destination. A red dashed guide marks an invalid target. You can still select a card to inspect it.

**Desktop combat on the battlefield:** select your creatures, then click a defender's portrait, planeswalker, or name in the bottom dock. You can also choose the defender first, use **All attack**, or drag creatures directly to a defender. To block, select your creature and then an incoming attacker; attacker-first selection and dragging also work. Gold attack lines and blue block lines show desktop assignments. **Attack**, **Block**, or **No attacks / No blocks** confirms the declaration; selecting cards alone never advances combat. **Clear** resets the draft, and **Details** opens the full combat overview without losing assignments. The ordinary action dock is compact; stack reviews and target selection open a panel when needed.

**Mobile Combat tab:** attacks, blocks and attack reviews open automatically in **Combat**. Choose creatures from the scrollable list and a defender or incoming attacker above it, in either order. Each creature shows its assignment; **Inspect** opens its details without losing the draft. **All attack**, **Clear**, and the confirmation button stay below the list. You can inspect **Mine**, **Table**, or **Stack** and return to **Combat** with every selection intact. During the rest of combat, the tab shows the declared attacks and blocks. Landscape phones place targets beside the creature list.

**Defending creatures** in Combat lets you expand each opponent's public creature list before attacking. It shows current power/toughness, tapped state, combat abilities and marked damage, with direct card inspection. Life totals and planeswalker loyalty stay visible during combat. The untapped count describes the board; individual blocking restrictions still apply.

Attack targets show life or planeswalker loyalty, assigned attackers and their combined power. The attack heading totals the draft; blue selected creatures still need a defender, while gold marks assigned attackers. On phones, swipe the defender row to reach additional players or planeswalkers. These power totals describe the chosen creatures, not predicted damage after blockers and other effects.

### Phones and tablets

On phones and tablets, the focused opponent follows the active player's turn. Tap another opponent to inspect their board until the next turn. Short screens show one battlefield at a time: **Mine** opens your board, and an opponent's seat opens theirs. Your turn brings your battlefield back automatically. Dense mobile battlefields scroll horizontally, with lands and mana sources below; landscape phones place the hand beside the board.

The mobile navigation has **Mine**, **Table**, **Combat**, and **Stack**. **View all** above your cards still opens a scrollable grid of your entire hand. Sort, inspect and play cards through their usual actions while the current decision stays within reach. **Mine** returns to your battlefield. In the phone deck library, **Filters** also opens sorting and the Grid/Compact layout choices.

### Music, sound, and motion

Open **MENU → Music & sound** to choose among three background tracks, adjust music and effects independently, mute playback, or preview an effect. Short cues mark combat, dungeon rooms, counters, and spellcasting; major arrivals, damage, and game endings have their own effects, and a board wipe has three: a rising charge, the impact, and a short break for each card as it goes. Audio preferences stay in the current browser.

**Cards in motion:** nothing on the table jumps. A card that taps turns; a card you play flies from your hand to its place, a spell to where the Stack shows it and on to the battlefield or the graveyard; a drawn card comes out of your library counter and an opponent's card out of their hand counter. When a creature leaves, its lane closes the gap. A life total rolls over to its new value, and your turn is announced in the middle of the table. These motions show what the engine already did and never delay a decision. **A board wipe is the exception that is played out first:** three or more permanents leaving at once are announced on a plate, marked on the table, and go one after another, board by board, while the game waits a few seconds; then they leave together.

Browsers may require a click or tap before audio starts. Reduced motion is available for presentation: it keeps the table still, and commander entrances fall back to card art when it is enabled. Sound and cinematics do not change game decisions or card rules.

## Automatic and manual mana

The arena's **MANA** button switches between automatic payment and choosing your mana sources manually. **Automatic** is the default; the preference is saved in your current browser. The same toggle and source picker are available in Solo and to every Live player. Each Live player's preference is independent; the host validates and applies their selected payment.

| Mode | How payment works |
| --- | --- |
| **Automatic mana** | Choose your spell and its required decisions. The payment solver uses available pool mana, then prioritizes lands, then noncreature artifacts (including Treasure), then creatures. It checks the full payment for colors, restrictions, and activation costs before using a later group. Animated lands and artifacts count as creatures so they can stay available for combat. You do not need to pre-tap each land. |
| **Manual mana** | When your spell needs additional sources, a **Choose mana sources** dialog opens with a suggested selection. Choose the exact lands, mana rocks, Treasure, or eligible convoke/improvise sources you want to commit, then confirm. |

### Choose sources manually

1. Click **MANA** to enable manual mode, then choose the spell you want to cast.
2. Complete any required spell choices, such as X, an alternative payment, or targets.
3. In the mana-source dialog, review the displayed cost and the mana already in your pool. Pool mana is spent before the selected permanents are used for the remainder.
4. Click source rows to select or deselect them. **Tap selected sources ✓** becomes available when that exact selection can pay the cost. The solver still handles valid color allocation and source activation; selecting a permanent does not waive its restrictions or costs.
5. Confirm the selection, or choose **Use automatic mana this time** to let the solver handle this payment without changing your saved manual-mode preference.

For example, to pay **{2}{G}** while keeping an Island available for interaction, select an untapped Forest and Sol Ring when those sources are legal and sufficient. If the selection cannot pay, adjust it or use the one-payment automatic option. A matching total alone is not enough: colored pips, required colorless mana, source restrictions, and activation requirements still apply.

The source picker is for **human spell payments that need additional sources**. It does not open when the pool already covers the cost, and the toggle does not add the same picker to every activated-ability payment. Mana creatures, restricted mana sources and utility permanents also expose **Mana: …** actions in their card details when you have priority and can activate them. For example, Somberwald Sage lets you choose one color and immediately adds three mana that can only pay for creature spells. Summoning sickness, tap costs and spending restrictions still apply in either mana mode. There is no general Undo/Clear-mana button. Floating mana is shown beside the player's information and normally empties when leaving the current step or phase, except where a card preserves it.

**Automatic mana is separate from automatic priority passing.** It pays for an action you chose; it does not choose your spell, dismiss required decisions, or disable **HOLD**. Hybrid, two-brid, and Phyrexian symbols can still ask you how to pay when multiple legal options exist—for example **Pay {W}**, **Pay {2}**, or **Pay 2 life**—in either mana mode. Use **MENU → Priority stops** to configure response windows independently.

### Commander bounce and recasting

When an effect returns a commander to its owner's hand, its owner chooses **Hand** or **Command zone**. This also applies to mass bounce, including **Cyclonic Rift** cast for its overload cost. Solo AI prioritizes **Hand** on Easy, Normal, and Hard so it can cast the commander again without commander tax.

Commander tax adds **{2} for each previous cast from the command zone**, and applies only when casting from that zone. Casting from hand does not pay or increase that tax, and does not reset the count for future command-zone casts. For example, a commander with a printed cost of three mana and three previous command-zone casts costs three mana from hand or nine from the command zone, before other cost adjustments.

## Build or draft a Solo deck

Open **Play solo → Deck builder** or **My Library → Deck builder**. To change a precon, select it and open **Decklist → Edit copy**. The original stays available.

1. Preview a commander or choose a supported pair. Search by name, type, color, mana value or role. Select **Rules** to search for a phrase in a card's rules text.
2. Pin the cards you want to keep. Choose a strategy and bracket, then select **Build 100**. The builder keeps your commanders and pinned cards. On a partial list you can also keep every card and fill just the empty slots. Inspect a recommendation for the reason it was picked. **Swap** compares mana value and roles. **Undo** and **Redo** work within the current editing session.
3. Tap a mana curve bar or a role to filter the main deck. The totals include your commanders. The usual Commander import checks apply. A valid deck unlocks **Sample hand**, **Save locally** and **Build pod**. The sample shows the odds of two to four lands in a fresh seven and recalculates your chance of drawing a land after each draw.
4. Under **Pod → Opponent decks**, choose a bracket limit or use **Match my deck**. Matching keeps compatible selections, prioritizes the same minimum bracket, then compares mana curves and land counts. You can undo the selection before starting. Difficulty and AI style are separate settings.

The editor keeps up to six recent working lists per local profile, including unfinished decks. Reopen them through **Open deck**. Use **Save locally** to keep a finished copy separately. Guests find saved decks in **My Library**. Signed-in players find their device-only lists in **Deck builder → Open deck**.

**Commander Draft** is a local four-player variant with three bots. Choose a supported precon commander and pass packs of spells from the bundled precons. The packs fit all four seats' colors. **Draft from packs** deals six rounds of 12 picks per player. The assistant suggests cuts and adds basic lands to make 100 cards including commanders. **Upgrade a precon** deals one round of eight picks for optional swaps. Review the reserve, swap cards, then save your own deck or build the pod. Saving that pod on **Review** keeps the four lists together.

**Resume draft** restores your current pack, selection, picks and review edits after you leave or reload. Each profile has one active draft on this device and up to 32 swap undos. Building the pod clears the draft. Save the pod on the Review screen to return to that lineup.

During Solo combat, **Spread by count** balances the number of attackers and **Spread by power** tries to balance their current power before blocks. With no selection, either option uses the remaining unassigned attackers. Existing assignments stay in place. Choose planeswalkers and battles manually. Check the counts and power by target, undo the spread or confirm the attack.

Open **Rewards** to preview and compare designs, even before unlocking them. Equip a Sunwheel sleeve after one Solo win, an Aurora playmat after completing a Daily pod, or a Prism foil effect in hand after three Solo wins. Removing an equipped reward restores your previous design. Progress starts with newly completed games and stays in this browser.

## Import your deck

To bring in a list from another deck builder such as Moxfield, copy its **plain-text export**. On the home screen, open **My Library**, paste the list under **Import your decklist here**, and press **Check decklist**. Once validation passes, choose **Save to My Library** and select the saved deck to continue through Deck → Pod → Review.

The list must contain 100 cards including the commander or legal commander pair, and satisfy the engine's commander, color-identity, singleton, and card-support checks. Unknown, ineligible, or unsupported cards are reported before play; importing text does not implement new cards. The player UI accepts decklist text, not a Moxfield URL.

See [the complete import guide](docs/deck-import.md) for accepted formats, paired commanders, library persistence, Live sharing, and error recovery. Maintainer Oracle batch imports are a separate process described in the [catalog guide](docs/card-catalog.md).

## AI archetypes and custom skills

The **Commander AI Engine V2** uses deterministic local heuristics and bounded search. It combines a deck's strategic profile with an opponent style, difficulty, legal actions, and the visible multiplayer threat picture. It receives a restricted player view; it does not consult an external model service.

### How bots plan a turn

At the opening, bots check whether their lands can pay for early spells, including repeated color requirements and the first activation of a mana rock. They account for the free Commander mulligan and compare the cards they can put on the bottom after a paid redraw. During the game they compare legal land drops against the actual costs of plays and answers in hand. They can use a quiet turn for a tapped land or leave two blue sources ready for a counterspell.

Bots look for a winning split across multiple opponents and try to preserve a legal set of blocks against lethal attacks. They can hold removal when another spell already covers the threat, look below an uncounterable spell on the stack and respond to an attack that would end the game. The search is bounded, especially on large token boards. A bot can still miss a line.

The [local decision report](reports/ai/decisions-2026-12-26.html) compares both versions by deck, style and first spell. Open the HTML file locally and select a deck name to see its opening cards. The [paired results](reports/ai/decisions-2026-12-26.json) include the seeds and aggregate measurements.

For local regression checks, run `node scripts/ai-opening-audit.mjs 20 > hands.json` for 20 opening deals per built-in deck. Run `node scripts/ai-decision-league.mjs --workers=3` for a seeded rotation of four-bot games. Results are saved in `output/ai-decision-league`. Use `--resume` to retry failures or finish an interrupted rotation on the same code. Use a different `--out` directory for a different build. The match runner uses unpaced play. The focused decision tests also exercise search explicitly.

To replay only the two large-board cases with turn-by-turn diagnostics, run `node scripts/ai-decision-league.mjs --only=31,38 --workers=2 --trace --out=output/ai-wide`. Each game has a default ten-minute limit, adjustable with `--timeout` in seconds.

### Build a pod with distinct opponents

In **Solo → Pod**, choose one to three opponents and set each seat's **Deck** and **Play style** separately. Bots can pilot a built-in precon or a supported imported list from My Library. The deck supplies the cards and strategic opportunities; the style changes how the bot values those opportunities. **Advanced rules → Difficulty** selects Easy, Normal, or Hard, changing search effort and decision tolerance without granting extra cards, mana, or access to opponents' hidden hands.

For example, you can give the same deck to an Aggressive and a Defensive opponent to compare how they use it, or mix three different decks and personalities. **Random style** assigns a built-in personality revealed during play; your installed custom skills do not enter that random pool.

### Core archetypes

| Style | What to expect at the table |
| --- | --- |
| **Aggressive** | Builds attackers, applies early pressure, and hunts wounded opponents. Prefers keeping its attackers over making defensive trades. |
| **Opportunist** | Looks for exposed or weakened players, preserves a useful attack, and avoids unnecessary confrontation with the strongest seat. |
| **Defensive** | Develops resources, keeps blockers, values protection, and waits for a worthwhile attack. |
| **Saboteur** | Disrupts other players' plans, redirects pressure, and values political or goad effects when its cards actually provide them. |
| **Balanced** | Weighs development, combat, safety, and interaction without one of the stronger core tilts. |

### Command Zone signature styles

The **Command Zone signatures** group offers **23 named opponents**. Open **How this opponent plays** to see the strategy behind a selection. For example, Murph prefers flyers, Karina prioritizes Equipment and Manson looks for ways to reuse small creatures. The [complete roster and play styles](docs/ai-archetypes.md#signature-styles) includes the team, former contributors and guests.

The simulator interprets public decks and card choices as gameplay preferences. The profiles are unofficial and their reactions are original flavor text. The five original profiles also have individual research notes.

| Signature style | Game plan | Political preference |
| --- | --- | --- |
| **[Jimmy — Aggressive Pressure](docs/jimmy-aggro-pressure-research.md)** | Develop the commander and supporting board, attack open lanes, then switch from steady pressure to a race or a decisive all-out attack. Protect a promising winning line. | Accept a temporary reprieve when it creates room to apply pressure; preserve the route to its own win. |
| **[Rachel — Balanced Tablecraft](docs/rachel-balanced-tablecraft-research.md)** | Build flexible value, read threats across the whole table, keep defensive answers, and recover or finish when the position calls for it. | Address shared threats and make room for development; judge an offer in the context of the whole board. |
| **[Post Malone — Opportunist Showstopper](docs/post-malone-opportunist-research.md)** | Accumulate cards while keeping a low profile, use theft/copy opportunities supplied by the deck, take calculated risks, and turn the setup into a strong finish. | Favor survival deals and useful cooperation against a shared threat while keeping future opportunities open. |
| **[Olivia — Saboteur Instigator](docs/olivia-saboteur-instigator-research.md)** | Probe safe attacks, misdirect pressure, disrupt the public leader, and exploit an opening with a calculated ambush. | Favor precise short deals, pressure the shared threat, and look for ways to weaken opposing cooperation. |
| **[Josh — Defensive Value](docs/josh-value-engine-research.md)** | Develop mana and repeatable card advantage, preserve interaction, put shields up under threat, and convert a stronger resource position into a win. | Favor exact, short exchanges and cooperation against a shared threat. |

These preferences rank **legal actions available in the current game**. Survival checks still apply. A theft-focused style needs a suitable card and a political style needs another player to accept an offer. All styles follow the same agreement rules when [Diplomacy & Politics](#diplomacy--politics) is enabled. They can also be used with Politics off. In Commander Live the host can fill empty seats with local AI bots, which always use the balanced style, so the other opponent styles are Solo features.

### Add your own AI skill

1. Open **Solo → Pod → Upload / manage custom AI skills**.
2. Download the JSON template, or copy the creation prompt and describe the opponent you want to an assistant of your choice.
3. Upload or paste the completed JSON and choose **Check skill**.
4. Review the validated settings and choose **Save skill**.
5. Select the saved entry under **Your custom skills** for an opponent, then continue to Review.

Skills use the **`commander-ai-skill/v1`** declarative JSON format. They can build on a core or signature style and tune supported preferences for resources, combat, interaction, and card roles. Uploaded JavaScript and free-form instructions are not executed. Saving a skill does not automatically assign it to a bot; the library holds up to 20 skills in the current browser, and JSON export lets you back them up or share them.

- [Archetypes, signature styles, and deck plans](docs/ai-archetypes.md)
- [Custom skill format, examples, validation, and installation](docs/custom-ai-skills.md)
- [AI architecture and decision pipeline](docs/COMMANDER_AI_ENGINE.md)

## Diplomacy & Politics

**Diplomacy & Politics** adds structured, public agreements to Solo Commander. You can negotiate with bots, receive their offers or counteroffers, and watch bots negotiate with each other. Accepted terms affect the actions a player may voluntarily take, and the table keeps a visible record of proposals and active agreements.

### Enable negotiations and make an offer

1. Build a Solo pod with **at least two AI opponents**: negotiations need three or four active players.
2. In **Pod → Advanced rules**, enable **Diplomacy & Politics** and confirm the setting in Review. It is off by default and is disabled in Commander Live.
3. Ordinary negotiations unlock once every active player has **started their third turn**. Open **Deals**, the mobile **Politics** control, or **Game Menu → Diplomacy & Politics** to see the unlock status, incoming offers, agreements, and recent table negotiations.
4. Choose **Make offer** beside an opponent. Select a concrete request and a concrete promise in return; the composer offers terms that can be measured against the current board.
5. Read the response. A bot can accept, decline, or return a counteroffer. A counteroffer is a new proposal requiring your decision, not an automatic acceptance of revised terms.

The normal offer allowance is **two proposals per table round**, with at most one to the same opponent. Repeating a rejected offer without a meaningful board change is blocked. Ordinary diplomacy ends when only two players remain.

The offer composer provides **Combat truce**, **Hands off**, **Protect a card**, **Let it resolve**, and **Pressure the leader** starters when their terms are available on the current board. Adjust the exact promises below, then read the named participants and expiry in the contract preview. The same rules used when sending check whether the proposal is currently allowed; previewing spends no offer allowance and does not predict the bot's answer. Incoming offers and signed agreements receive short visual cues, with both system and in-game Reduced motion respected.

### What a deal can promise

| Promise | What it actually covers |
| --- | --- |
| **Do not attack** | The promising player's next combat against the named player. It is not an indefinite alliance. |
| **Do not harmfully target a player or their permanents** | Voluntary harmful target choices through the promising player's next turn. It does not grant protection from every effect that can affect the board. |
| **Leave a named permanent alone** | Harmful targeting of that specific permanent through the promising player's next turn. |
| **Let a spell resolve** | The promising player will not counter or harmfully target that specific object on the Stack. Other players can still respond, and the spell still follows its ordinary resolution rules. |
| **Pressure the runaway threat** | Make a tactically sound attack on the identified leader during the next combat, if such an attack remains available. An attack that simply loses an attacker to a free block does not count as a useful opportunity. |

A typical exchange is: **“Do not attack me in your next combat; in return, I will not harmfully target your named engine through my next turn.”** The game evaluates the actual board and the scope of both promises. A harmless-looking promise is not automatically equivalent to a valuable protection clause; a bot can reject an unequal exchange.

### Read every negotiation before play continues

Negotiations **pause the game for human review**, including your outgoing offer's result and bot-to-bot deals. When an offer is addressed to you, choose **Accept offer**, **Accept counteroffer**, or **Decline**. For a completed negotiation or a deal between bots, review the terms and click **Proceed**. There is no response timer, and bots do not advance the game while that review is pending.

The Politics panel is ordered by need: whether negotiations are open, **Needs your answer** (each offer as **You get** and **You give**), **Players** with one **Offer deal** button each, **Agreements** in force, and **Recent at the table**; **How deals work** opens the rules. Follow the named players, target, and expiry on each term rather than assuming a deal protects you for the rest of the match. Successful agreements can improve rapport, but the AI still evaluates its own survival and winning chances.

### Table deals, Last Stand, and public votes

- **Three-player table removal:** with four players still alive, three nonleaders can coordinate an answer to the runaway leader's named nonland permanent. One player announces an available removal spell and target; the other two offer short protection in return. The removal player must still pay for and cast the spell. That promise is fulfilled by casting it at the agreed target, so a later counterspell or changed game state can still prevent the removal from succeeding.
- **Last Stand:** after the ordinary unlock, a player with public danger signals can ask for amnesty through the rescuer's next turn in exchange for a larger commitment: a two-turn pledge not to attack or harmfully target the rescuer or their permanents, or an attack on the runaway threat during each of the next two combats whenever a sound attack exists. Last Stand allows two requests per table round, at most one per opponent, separately from the two ordinary offers. Bots initiate at most one Last Stand across the table per round, approach players with a threatening public board, and check another bot's willingness before presenting the negotiation. Declined deals stay closed until the public board meaningfully changes. A runaway leader cannot use Last Stand. Amnesty restrains future choices; it does not undo attacks already declared or effects already on the stack, and it does not guarantee survival.
- **Public vote bargains:** supported public voting effects can offer a short promise in return for a specific vote. These contextual campaigns can appear **before the ordinary third-round unlock** when Politics is enabled. Accepting commits that public vote; declining leaves it free. The campaign also commits its sponsor's vote and can secure at most one other player's ballot. Each ballot counts normally, and the card's printed rule determines the result of a tie, including on **Galadriel, Elven-Queen**, **Sail into the West**, and **Plea for Power**.

Uncommitted AI ballots favor their tactical choice while giving other legal options a chance, including **Dominion** for Galadriel. The variation follows the game's seed for reproducible decisions. Accepted vote promises remain binding.

### How agreements interact with Magic rules

Ordinary agreements are short and specific. There are no permanent alliances, secret-vote bargains, open-ended favors, or promises to concede. The engine rejects conflicting or one-sided commitments, restricts buying protection for a runaway leader, and limits simultaneous combat-immunity agreements. The displayed **Reciprocity Check** is an estimate of benefit, cost, and promise scope, not a currency or a reward paid to a player.

Accepted terms constrain voluntary attacks and harmful target choices. Mandatory Magic actions can override an impossible promise without blame, and terms expire or become void when their conditions no longer apply. A named-permanent promise ends when that object leaves or changes controller; blinking it creates a new object. Attack pledges end if their target is no longer the runaway threat. A two-combat pledge still covers the second combat if the first has no sound attack.

A no-targeting deal protects the named player and their battlefield permanents. It does not stop a nontargeted board wipe or counterspells aimed at their spells; a **Let a spell resolve** clause covers the named stack object. Helpful targeting, such as untapping a protected creature, remains available. **Politics never grants a sacrifice action:** sacrificing requires an actual spell, ability, cost or game rule. The old free-sacrifice tribute option is retired, and unpaid tribute agreements in old saves are voided for both players without a penalty. **Politics remains an optional house-rule layer for enforced commitments**; printed card mechanics and voting outcomes follow the same rules with it on or off.

## Judge and Last Resort recovery

The game includes tools for **manual card actions and extensive public-board correction** when an effect needs handling or the game reaches the wrong state. Open **MENU → Help & recovery** in the full arena. **Judge** provides manual actions through the rules engine; **Last Resort** pauses the game and lets you set the intended public state directly.

### Judge: perform card actions manually

The **Judge → Manual card actions** menu entry appears for an imported/custom deck or a pending manual card resolution. It is usable during your main decision or that manual resolution. A precon player needing emergency corrections can use **Last Resort** even when the separate Judge entry is absent.

The Judge toolbox lets you draw a card, deal damage, destroy or exile a target, return a card to hand, add +1/+1 counters, apply a temporary power/toughness adjustment, tap or untap, gain or lose life, add mana, return one of your graveyard cards to the battlefield, and create preset or simple custom creature tokens. Choose an action, enter its amount when prompted, then select the player or card it affects.

For a **manual card resolution**, the panel shows the card's instructions. Apply the intended effects, then use **Done** in the resolution controls to continue. Actions such as damage, destruction, life changes, and token creation use the normal engine helpers, so applicable prevention, replacement effects, and triggered abilities can matter. This tool does not make an unsupported decklist pass the import validator.

### Last Resort: repair the board and resume

Use **MENU → Last Resort → Enable & pause game** for a direct correction. The engine pauses at its next safe checkpoint while you use the toolbox. Select **EDIT PLAYER** for player-level changes, then choose a visible card when a correction needs a target.

| Correction | What you can change in the full toolbox |
| --- | --- |
| **Life and mana** | Set a player's exact life total or the exact amount of one mana color in their pool. |
| **Counters and damage** | Set a named counter's amount on a permanent, or set its marked damage separately. Marked damage does not reduce printed toughness. |
| **Tap state and control** | Tap/untap a battlefield card or give control of it to the selected player. |
| **Zones** | Move an accessible card among battlefield, graveyard, exile, command zone, and its owner's hand. Public-zone browsers help you select the card. |
| **Tokens and permanents** | Add preset tokens, a simple custom P/T token with a supported keyword, or a known permanent by exact card name to the selected player's battlefield. |
| **Battlefield order** | Move a card left or right among its controller's battlefield cards. |

For example, if an effect left the wrong life total, a missing token, or a permanent under the wrong controller, pause recovery, set the life total, add the intended token, and correct the controller. **Last Resort edits do not fire normal card triggers**: they repair the resulting state, so adding a missing token does not automatically replay the triggers that would have accompanied its original creation. Each correction is recorded in the public game log.

**Close toolbox · keep paused** hides the controls while preserving the recovery pause. When the board is correct, choose **Finish recovery & resume**. Closing the toolbox alone does not resume the game.

Last Resort is also available in **Commander Live**. Hosts and guests use the same full arena toolbox for public corrections. Guest requests go to the host for validation and synchronization, and the table sees the resulting log. Corrections wait for acknowledgment before another correction is enabled.

Recovery preserves hidden-information boundaries: it does not reveal opponents' hands, libraries, or face-down identities, and it is not a library editor or a rewind to an earlier turn. It changes the listed game state rather than implementing new card abilities or repairing the underlying source code. If you encounter a reproducible problem, also keep a share-safe debug snapshot for the [bug report](https://github.com/tuitamogamer-gpt/mtg-commander-simulator/issues).

## Run locally

Use **Git**, **Node.js 22 or newer**, **npm**, and **Python 3**. Serve the repository over HTTP; opening `index.html` directly as a `file://` URL is not the supported startup path. The frontend uses native browser ES modules. Local play needs no build; production runs `npm run build` to stamp the loaded version into diagnostic reports.

### Windows PowerShell

```powershell
git clone https://github.com/tuitamogamer-gpt/mtg-commander-simulator.git
cd mtg-commander-simulator
npm.cmd ci
python -m http.server 8000 --bind 127.0.0.1
```

Use `npm.cmd` if PowerShell blocks `npm.ps1`. The repository's `npm run serve` invokes `python3`; on Windows, use the working `python` command shown above instead of a Windows Store alias. If your Python installation exposes only the launcher, use `py -3 -m http.server 8000 --bind 127.0.0.1`.

### macOS and Linux

```bash
git clone https://github.com/tuitamogamer-gpt/mtg-commander-simulator.git
cd mtg-commander-simulator
npm ci
npm run serve
```

Open **<http://127.0.0.1:8000/>**. Keep the terminal running; **Ctrl+C** stops this foreground server. Run commands from the repository root and repeat `npm ci` after dependency-lockfile changes.

### Choose the right local environment

| Environment | What works | Additional setup |
| --- | --- | --- |
| Python static preview | Guest Solo, local AI, deck import, and browser-local preferences | No database or API credentials |
| Full web application | Accounts, cloud saves, and Commander Live alongside Solo | Node API routes and a development database |
| iOS bundle | Bundled Solo and a separate online view | [iOS build instructions](docs/ios.md); a Mac for Xcode |

Python serves the static site. For local APIs, see [Development setup](docs/deployment.md#local-development). The production account proxy only matches the two MTG Pod domains.

Built-in deck artwork is bundled locally. Other catalog cards and unresolved alternate prints can use Scryfall image endpoints, with a card-back fallback, so imported decks may need internet access for artwork. `npm run sync:card-images` is an explicit asset-maintenance command, not a prerequisite for ordinary local play.

## How the application works

| Area | Main files | Responsibility |
| --- | --- | --- |
| Public entry | [index.html](index.html), [src/public-entry.js](src/public-entry.js), [src/modules/landing.js](src/modules/landing.js) | Landing page, interface preview, and guide; load the heavy game modules when needed. |
| Rules and table | [src/modules/engine2.js](src/modules/engine2.js), [src/modules/ui.js](src/modules/ui.js), [src/modules/main.js](src/modules/main.js) | Legal decisions, stack resolution, combat, setup, and game presentation. |
| Command Table | [src/modules/command-table.js](src/modules/command-table.js), [src/command-table.css](src/command-table.css), [src/command-landing.css](src/command-landing.css) | Table/Focus presentation, player seats, decision panel, and matching landing design. |
| Card data | [src/data.js](src/data.js), [src/modules/oracle-catalog.js](src/modules/oracle-catalog.js), [src/oracle-batches/](src/oracle-batches/) | Built-in decks, card definitions, Oracle batches, and catalog metadata. |
| Startup catalog | [src/app-startup.js](src/app-startup.js), [src/oracle-startup/](src/oracle-startup/), [src/oracle-catalog-full.js](src/oracle-catalog-full.js), [scripts/build-startup-catalog.mjs](scripts/build-startup-catalog.mjs) | What the page loads to open the table: the cards of built-in decks. The rest of the catalog loads when an imported deck needs it. Generated; run `npm run build:startup` after adding a deck or an Oracle batch. |
| Deck import | [src/modules/deck-import.js](src/modules/deck-import.js) | Parse and validate lists; manage saved deck records. |
| Local AI | `src/modules/ai-*`, [src/modules/ai-skill-ui.js](src/modules/ai-skill-ui.js) | Deck strategy, decisions, and custom skill workshop. |
| Live rooms | [api/ws.js](api/ws.js), [logic.js](logic.js), [src/modules/multiplayer.js](src/modules/multiplayer.js) | WebSocket connections, shared room state, seat/action checks, and guest views. |
| Accounts | [api/account.js](api/account.js) | Sessions, imported libraries, favorites, private Solo saves, and statistics. |

In Solo, the browser owns the complete rules engine. In a private Live room, the host browser runs the game and publishes a separate view for each player through the room service. Choose a trusted host. The server validates room roles and legal responses, but the host controls the game state.

For **Open tables**, the [room server](server/table-host.js) runs each game in its own thread, keeps the shuffle private and saves the game at the start of each turn. A game can continue from its last saved turn after a restart.

```mermaid
flowchart LR
  Solo["Solo browser: rules and local AI"]
  Host["Live host browser: rules and full state"]
  Guest["Live guests: individual player views"]
  Rooms["Hostinger Live API /api/ws"]
  Accounts["Hostinger account service"]
  Database[("Private PostgreSQL")]
  Host <-->|WebSocket| Rooms
  Guest <-->|WebSocket| Rooms
  Tables["Open table players"] <-->|WebSocket| Rooms
  Rooms <--> Workers["Server game workers"]
  Rooms <--> Redis[("Private Redis")]
  Solo -->|Optional saves and library sync| Proxy["Vercel /api/account"]
  Proxy -->|HTTPS| Accounts
  Accounts <--> Database
```

Accounts are optional in all modes; the Solo arrow highlights private checkpoint storage. Live players can also use account libraries and favorites. The [deployment architecture](docs/deployment.md#what-runs-where) describes these boundaries in more detail.

## Vercel and multiplayer

Vercel builds `dist/web` with `npm run build:web`. Production sets `COMMANDER_LIVE_ORIGIN=https://live.srv2181042.hstgr.cloud` so the client uses Hostinger for room connections and table discovery. The `commander-tables` project stores rooms in private Redis and runs up to four server games at once.

Vercel forwards `/api/account` to the [Hostinger account service](docs/deployment.md#production-accounts-on-hostinger). The browser keeps its session cookie on the game domain. The separate `commander-accounts` project uses private PostgreSQL and keeps sign-in and writes paused until the account transfer is verified and activated. Guests can still play.

In a private room, keep the original host tab open. A temporary connection drop preserves pending actions and decisions. During the first 15 seconds of a disconnect pause, the host tab can resume automatically when everyone reconnects. If play stays paused, the host can select **Resume live game** once everyone is back. A lost confirmation does not apply the same action twice.

The separate Vercel `/api/ws` endpoint was unhealthy at cutover. There is no automatic failover or room transfer. Use the [production checks](docs/deployment.md#operational-checks-and-troubleshooting) to verify a two-seat room and a private game against a bot on the configured Live host.

See [Deployment](docs/deployment.md) for exact commands, environment variables, custom domains, room expiry, local integration testing, and production checks. Never commit `.env` files, database credentials, cookies, or private room invitations.

## iPhone and iPad app

The repository includes a **SwiftUI home screen**, a **Capacitor/WKWebView Solo bundle**, and a separate online view for the existing service. The project targets **iOS/iPadOS 17+** and requires **a Mac with Xcode 26+** for native compilation and installation.

```bash
npm ci
npm run ios:sync
npm run ios:test
npm run ios:open
```

Use `npm.cmd` for the package commands on Windows. Bundle preparation and JavaScript checks can run there; Xcode and device signing require a Mac. Run `npm run ios:sync` again after changing game source or assets. `npm run ios:package` prepares `dist/commander-ios-mac.zip`, an Xcode source project with the bundled game, not a signed app installer.

Bundled Solo can run offline; unbundled artwork needs a connection. Offline and online storage are separate, and Safari data is not imported automatically. A guest game is not a durable checkpoint. Keep a Live host active in the foreground because iOS can suspend background apps.

See the [iOS guide](docs/ios.md) for signing, simulator/device verification, exports, and packaging. The [macOS workflow](.github/workflows/ios-build.yml) checks an unsigned simulator build; it does not publish to TestFlight or the App Store.

## Saves, privacy, and troubleshooting

### What is saved

| Data or feature | Guest / local behavior | Signed-in behavior |
| --- | --- | --- |
| Imported decks | Stored in this browser and website origin | Owner-bound library synced through the account; up to 40 decks |
| Favorites | Browser-local preferences | Synced through the account |
| Custom AI skills and pod presets | Browser-local; export skill JSON for backup | Remain browser-local |
| Solo Save & Continue | One recovery checkpoint in this browser | One private cloud checkpoint, plus device recovery while a save is pending |
| Match history and lifetime statistics | No account history | Finished Solo wins award 100 points; losses award 25; retries do not count twice |
| Commander Live | Private rooms require the original host tab. Open tables have server checkpoints. | Signing in leaves the same room and reconnect rules in place. |

Guest and account deck libraries are separate; signing in does not silently merge them. Clearing site data or changing browser, device, or domain can remove access to local records. Keep original decklist text and exported skill JSON as backups. Read [Data and account behavior](docs/data-and-accounts.md) for storage, retention, and current account limits.

### Common problems

| Symptom | What to check |
| --- | --- |
| `npm` is blocked in PowerShell | Use `npm.cmd` for the commands in this guide. |
| `python3` opens the Windows Store or cannot be found | Use `python -m http.server 8000 --bind 127.0.0.1`, or the `py -3` launcher. |
| Local Solo works but sign-in or Live fails | A Python server serves static files only. Configure the API environment in [Deployment](docs/deployment.md). |
| An imported list is rejected | Paste decklist text, then fix the reported size, commander, color-identity, singleton, or unsupported-card errors. A deck-builder URL is not a decklist. |
| Cards show a fallback image | Unbundled artwork needs a network connection. Card-image availability and rules support are separate. |
| Play is waiting | Check the decision panel, Stack review, negotiation, HOLD/priority stop, or recovery pause. Confirm the pending action; use **Finish recovery & resume** after Last Resort. |
| Live loses its connection | Keep the original host tab active and allow reconnection. Use the visible **Resume** control when available; a closed or refreshed host cannot be replaced by another player. At an open table, reopen the same address: a bot keeps your seat until you return. |
| A saved deck seems missing | Check the account, browser, and website origin. Guest and account libraries are separate. |
| A debug import starts at turn one | Public snapshots reproduce setup. Use **Open problem replay** for a report with recorded Solo decisions, or Continue for a saved game. |

### Report a reproducible bug

**Game Menu → Report a problem** captures the current Solo checkpoint, recorded choices, and loaded game version. Add a description and download the report; nothing is sent automatically. **Include Solo replay** attaches all saved cards and choices, including hidden cards. Uncheck it for public diagnostics only. Live reports contain public diagnostics only.

Player Auras such as Curses show **Enchants: player name** on the battlefield card and in its details. This is the player affected by the Aura; the battlefield heading names its controller. If an effect appears to affect the wrong player, include the affected creatures' names in the problem report.

Open a downloaded Solo report under **Setup → Support & Diagnostics → Open problem replay**, then choose **Start diagnostic replay**. It restores the checkpoint and replays recorded decisions without replacing your normal save or updating profile statistics. A different game version can stop replay at a changed decision. A report captures completed decisions; it cannot restore an in-progress JavaScript call or guarantee reproduction of a timing-dependent failure.

The existing **Download debug snapshot** exports the public `mtg-commander-debug/v1` format. **Import debug snapshot** restores its setup and seed from turn one.

[Open an issue](https://github.com/tuitamogamer-gpt/mtg-commander-simulator/issues) with:

- The card/deck names, game mode, browser, and device.
- Steps to reproduce, followed by expected and actual behavior.
- A problem report or screenshot when available; choose whether to include private Solo cards.

Review attachments before posting, especially an opted-in Solo replay. Do not publish room invitations, passwords, session cookies, or server credentials. [Judge and Last Resort](#judge-and-last-resort-recovery) can help you continue a game after a rules issue; a bug report helps fix its cause.

## Verification and release

Start with the syntax and baseline checks after installing dependencies:

```bash
npm run check
npm run test:baseline
```

On Windows PowerShell, substitute `npm.cmd` for `npm` in this section.

To check the Solo editor, draft, combat and rewards together, run the following from the project root. The browser test uses Playwright with Chromium and reads project files directly from disk. Set `PLAYWRIGHT_MODULE` to a module URL if Playwright is installed outside the project.

```bash
node --test tests/deck-workshop.test.mjs tests/solo-workshop.test.mjs tests/solo-draft.test.mjs tests/combat-spread.test.mjs tests/solo-rewards.test.mjs
node tests/browser/solo-workshop.mjs
```

Run `node scripts/check-solo-workshop.mjs` for the longer catalog check. It plays one seeded draft for every available starting list in both formats, checks all four seat records and rebuilds each full draft with selected cards pinned.

| Command | Purpose |
| --- | --- |
| `npm run check` | Parse the JavaScript source and check syntax. |
| `npm run test:baseline` | Check deck sizes, card definitions, commanders, and the built-in deck inventory. |
| `npm run test:focused` | Run bounded regressions for pending UI decisions, AI simulation isolation, accounts, saves, combat, ninjutsu, and Suspend. |
| `npm test` | Run the Node test suite for rules, AI, imports, accounts, and Live. Includes the long all-deck headless simulation. |
| `npm run test:ai` | Run AI V2 checks and the headless deck simulation. |
| `npm run test:ai:unit` | Run AI V2 unit checks without the all-deck simulation. |
| `npm run test:ai:games` | Run the long all-deck headless simulation independently. |
| `npm run test:server` | Run focused Live server, action replay, room lease, and reconnect tests with local test stores. |
| `npm run audit` | Audit source and built-in deck coverage. |
| `npm run certify:strict` | Run strict executable card certification. |
| `npm run benchmark:ai` | Measure the AI workload. |
| `npm run ios:test` | Check iOS web-package integration. |

The full suite can take substantially longer than focused checks. A stopped run is incomplete, even when earlier checks passed. Certification records project coverage; it does not prove every possible card interaction.

Browser acceptance scripts live in [tests/browser](tests/browser/). They require Playwright and its browser binaries separately; Playwright is not a project dependency. `PLAYWRIGHT_MODULE` can point to an installed `playwright/index.mjs`. The [release guide](PUBLIC_RELEASE.md#browser-acceptance) lists the scripts and required gameplay, mobile, privacy, and reconnect scenarios.

`node tests/browser/improvement-round.mjs` checks a paid creature-type choice, keyboard search, and view recovery at phone and desktop widths. Set `BROWSER_EXECUTABLE` to an installed Chromium path when needed, `ROUND_OUTPUT` for screenshots and results, or `GAME_URL=https://www.mtgpod.xyz` to verify production behavior and compare its loaded application sources with the current checkout.

`node tests/browser/decision-callbacks.mjs` checks stale callbacks against a real paid Rolling Thunder split and sequential human choices. It supports the same browser/production variables; use `DECISION_OUTPUT` for receipts and screenshots.

`node tests/browser/priority-actions.mjs` checks paid reaction controls, retained callbacks, and keyboard input while Help is open. It supports the same browser/production variables; use `PRIORITY_OUTPUT` for receipts.

`node tests/browser/table-motion.mjs` checks the table's motion on a desktop and a phone: where cards fly from, that flying copies are click-through pictures, that life totals are true at once, that each way of turning motion off keeps the table still, and that a failure inside motion leaves the render whole. Use `TABLE_MOTION_OUTPUT` for screenshots and results.

`node tests/browser/board-wipe.mjs` checks the staged board wipe on a desktop and a phone, at the game's normal pace: the plate and a frame on every doomed card while the cards are still on the battlefield, the impact, the cards going one after another in board order and never counted before their turn, each board's loss, that the engine moves the cards only after the cascade and no decision opens over it, the other kinds (exile, mass return, a toughness wipe), an instant game, and reduced motion. Use `BOARD_WIPE_OUTPUT` for screenshots.

The focused account concurrency checks use a local `redis-server` when available. Set `REDIS_SERVER_BINARY` to its executable to run the real Redis/Lua checks. The helper uses a private Unix socket with TCP and persistence disabled; unavailable Redis is reported as skipped coverage.

For a public application release, follow [PUBLIC_RELEASE.md](PUBLIC_RELEASE.md), including:

```bash
npm run check
npm test
npm run audit
npm run certify:strict
npm audit --omit=dev --audit-level=high
git diff --check
```

Run the relevant browser flows, commit only intended files, and push the source revision. With the existing Git integration, check the automatic deployment for that exact commit before starting a manual deployment. Verify **READY**, the production alias, and the changed application behavior. An HTTP 200 or an old report does not establish that the current revision passed release checks.

### Portable self-host archive

```bash
npm run package:public
```

This generates and integrity-checks `dist/commander-simulator-public.zip`, including the client, local artwork, source, tests, reports, and API handlers. After extraction, use the [local setup](#run-locally) for guest Solo. For online features use the full repository with the configured APIs and database.

## Contributing

Use [GitHub issues](https://github.com/tuitamogamer-gpt/mtg-commander-simulator/issues) for reproducible bugs or focused feature proposals, and [pull requests](https://github.com/tuitamogamer-gpt/mtg-commander-simulator/pulls) for changes. Describe the problem, the resulting behavior, and the checks you ran.

1. Work on a topic branch and preserve unrelated local changes.
2. Follow the existing module structure; use focused regression coverage for rules, AI, or synchronization changes.
3. Run the checks relevant to the change and document any incomplete validation. Use the release guide when publishing application behavior.
4. Update the appropriate player or developer guide. For card imports, retain source provenance and executable verification, then regenerate the catalog using its pinned source.

### Keeping this README current

Use [package.json](package.json) for runnable commands, [src/data.js](src/data.js) and the baseline checks for the deck inventory, and [docs/catalog/summary.json](docs/catalog/summary.json) for catalog counts. Keep runtime definitions, deck-import eligibility, and distinct Oracle IDs separate. Date inventory claims and link to the report that supports an addition.

Keep quick-start instructions near the top, use repository-relative links, and put large reference tables in expandable sections. Before publishing, preview headings, links, tables, images, and the architecture diagram on GitHub. The format follows [GitHub's README guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) and [collapsed-section documentation](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/organizing-information-with-collapsed-sections).

## Documentation index

| Guide | Contents |
| --- | --- |
| [Deck import](docs/deck-import.md) | Accepted formats, commander pairs, validation, and My Library |
| [Card catalog](docs/card-catalog.md) | Supported/remaining cards, provenance, and inventory regeneration |
| [AI archetypes](docs/ai-archetypes.md) | Core styles, signature personalities, and deck plans |
| [Custom AI skills](docs/custom-ai-skills.md) | JSON schema, examples, validation, and installation |
| [Example custom skill](docs/examples/patient-engine.json) | A concrete skill JSON to inspect and adapt |
| [AI engine architecture](docs/COMMANDER_AI_ENGINE.md) | Decision pipeline, legal actions, evaluation, and search |
| [Deployment](docs/deployment.md) | Local APIs, Vercel routing, Hostinger rooms and accounts, backups and operational checks |
| [Data and accounts](docs/data-and-accounts.md) | Local/cloud storage, sessions, retention, and recovery limits |
| [iOS app](docs/ios.md) | Mac build, signing, offline/online behavior, and device acceptance |
| [Public release](PUBLIC_RELEASE.md) | Validation gates, deployment verification, packaging, and rollback |
| [Reports](reports/) | Dated implementation and validation evidence |

## Catalog and import history

These reports describe their dated imports and checks. Use the [generated catalog](docs/card-catalog.md) for the current inventory; historical counts should not be added together to calculate present coverage.

<details>
<summary>Browse deck imports, Oracle batches, and native-card reviews</summary>

| Report | Recorded scope |
| --- | --- |
| [Star Trek Commander import](reports/decks/precon-trc-2026-10-29/README.md) | Four preview decks; 137 native definitions. |
| [Foundations Commander import](reports/decks/precon-fdc-2026-09-26/README.md) | Five Foundations Commander decks; 17 native definitions. |
| [Reality Fracture import](reports/decks/precon-frc-2026-09-24/README.md) | Multiverse Reforged; 26 native definitions. |
| [Oracle 0219](reports/oracle-import/validation-0219.md) | Oracle batch 0219; 100 cards, partial completion of a 1,000-card request. |
| [Oracle 0220](reports/oracle-import/validation-0220.md) | Oracle batch 0220; 200 of the requested 1,000 cards imported so far. |
| [Oracle 0221](reports/oracle-import/validation-0221.md) | Oracle batch 0221; 300 of the requested 1,000 cards imported so far. |
| [Oracle 0222](reports/oracle-import/validation-0222.md) | Oracle batch 0222; 400 of the requested 1,000 cards imported so far. |
| [Oracle 0223](reports/oracle-import/validation-0223.md) | Oracle batch 0223; 500 of the requested 1,000 cards imported so far. |
| [Oracle 0224](reports/oracle-import/validation-0224.md) | Oracle batch 0224; 600 of the requested 1,000 cards imported so far. |
| [Oracle 0225](reports/oracle-import/validation-0225.md) | Oracle batch 0225; 700 of the requested 1,000 cards imported so far. |
| [Oracle 0226](reports/oracle-import/validation-0226.md) | Oracle batch 0226; 800 of the requested 1,000 cards imported so far. |
| [Oracle 0227](reports/oracle-import/validation-0227.md) | Oracle batch 0227; 900 of the requested 1,000 cards imported so far. |
| [Oracle 0228](reports/oracle-import/validation-0228.md) | Oracle batch 0228; the previous requested 1,000 cards imported and verified. |
| [Oracle 0264–0266](reports/oracle-import/validation-0264-0266.md) | Latest 1,021 definitions; completion of the pinned 9 October paper/Commander comparison. |
| [10 October engine audit](reports/releases/2026-10-10-extended-engine-audit.md) | Native rules, payment, stack, combat and save/continue behavior, with paired previous-version evidence. |
| [10 October follow-up engine audit](reports/releases/2026-10-10-second-engine-audit.md) | Further native combat, transform, trigger, mana and bot scenarios, with exact starting-version comparisons and mobile checks. Includes separately verified [Yuriko/exile highlights](reports/releases/2026-10-10-yuriko-exile-highlights.md). |
| [Oracle 0249–0258](reports/oracle-import/validation-0258.md) | 1,000 additional cards with exact source, human/local hard-AI execution, and browser evidence. |
| [Oracle 0239–0248](reports/oracle-import/validation-0248.md) | Previous complete 1,000-card expansion with source, execution, and browser evidence. |
| [Oracle 0229–0238](reports/oracle-import/validation-0238.md) | Completed expansion: all 1,000 additional cards imported with source, execution and browser evidence. |
| [Oracle 0209–0218](reports/oracle-import/validation-0209-0218.md) | Oracle batches 0209–0218; 1,000 cards. |
| [Oracle 0199–0208](reports/oracle-import/validation-0199-0208.md) | Oracle batches 0199–0208; 1,000 cards. |
| [Oracle 0189–0198](reports/oracle-import/validation-0189-0198.md) | Oracle batches 0189–0198; 1,000 cards. |
| [Oracle 0179–0188](reports/mechanics-import-1000-2026-09-13.md) | Oracle batches 0179–0188; 1,000 cards. |
| [18-card native review](reports/cards/restricted-legacy-2026-09-10/README.md) | Individual native review of 18 formerly restricted cards. |
| [Blame Game restoration](reports/decks/blame-game-2026-09-19/README.md) | Restoration of the original Nelly Borca precon. |
| [Commander 2013, Angels and MTGO import report](reports/decks/precon-c13-td0-sld-2026-09-19/README.md) | Eight distinct decks; 80 new deck cards and the Brisela meld result. |
| [Commander 2011 and Secret Lair import report](reports/decks/precon-cmd-sld-2026-09-19/README.md) | Seven original decks; 79 new native definitions. |
| [Secrets of Strixhaven import report](reports/decks/precon-soc-2026-09-18/README.md) | Lorehold Spirit, Silverquill Influence, and Witherbloom Pestilence. |
| [Bloomburrow / Duskmourn / Secret Lair / Aetherdrift / Final Fantasy import report](reports/decks/precon-blc-dsc-sld-drc-fic-2026-09-12/README.md) | Ten original decks; 156 new native definitions. |
| [Fallout / Thunder Junction / Modern Horizons 3 import report](reports/decks/precon-pip-otc-m3c-2026-09-12/README.md) | Ten original decks; 214 new native definitions. |
| [Doctor Who / Lost Caverns / Secret Lair / Karlov Manor import report](reports/decks/precon-who-lcc-sld-mkc-2026-09-12/README.md) | Ten original decks; 209 new native definitions. |
| [Commander Masters / Wilds of Eldraine / Doctor Who import report](reports/decks/precon-cmm-woc-who-2026-09-10/README.md) | Five original decks; 109 new native definitions. |
| [Lord of the Rings / Commander Masters import report](reports/decks/precon-ltc-cmm-2026-09-10/README.md) | Five original decks; 76 new native definitions. |
| [Brothers’ War, Phyrexia, March of the Machine and Secret Lair import report](reports/decks/precon-brc-onc-moc-sld-2026-09-09/README.md) | Ten original decks; 139 new native definitions. |
| [Baldur's Gate, Dominaria United and Warhammer 40,000 import report](reports/decks/precon-clb-dmc-40k-2026-09-09/README.md) | Ten original decks; 188 new native definitions. |
| [Crimson Vow through New Capenna import report](reports/decks/precon-voc-ncc-2026-09-09/README.md) | Ten original decks; 165 new native definitions. |
| [Forgotten Realms and Midnight Hunt import report](reports/decks/precon-afc-mic-2026-09-09/README.md) | Five original decks; 92 new native definitions. |
| [ZNC, Commander Legends and Kaldheim import report](reports/decks/precon-znc-cmr-khc-2026-09-08/README.md) | Five original decks; 42 new definitions. |
| [Commander 2019–2020 and ZNC import report](reports/decks/precon-c19-c20-znc-2026-09-08/README.md) | Eight original decks; 149 new definitions. |
| [Commander 2017–2019 import report](reports/decks/precon-c17-c19-2026-09-08/README.md) | Ten original decks; 170 new definitions. |
| [Commander 2015/2016 batch](reports/decks/precon-c15-c16-2026-09-08/README.md) | Ten original decks; 142 new definitions. |
| [Commander 2014 batch](reports/decks/precon-c14-2026-09-06/README.md) | Five original decks; 65 new definitions. |
| [Commander 2021 batch](reports/decks/precon-c21-2026-09-06/README.md) | Five original decks; 80 new definitions. |
| [Starter batch](reports/decks/precon-starter-2026-09-06/README.md) | Five original decks; 61 new definitions. |

</details>

## Current limits

- Only cards accepted by the catalog and deck validator can be imported. New sets and unsupported mechanics require implementation and verification.
- A private Live room requires a trusted host whose game tab stays open; it has no host migration or durable midgame restore. Its bots always use the balanced style.
- **Open tables** appears when the configured server advertises table support. Production has four server game slots. Open tables have no account requirement, reporting, bans or chat.
- The bracket check reads the decklist only: Game Changers, extra turns, mass land denial and the two-card combos it knows. It cannot judge how a deck plays.
- Taking back a move works only in Solo.
- Browser-local guest lists, skills, and pod presets do not automatically follow you to another device or domain.
- Account password reset/change, email verification, and self-service account deletion are not implemented. See [account behavior](docs/data-and-accounts.md) for current retention and recovery limits.
- Passing tests covers the documented scenarios; a large imported catalog does not establish exhaustive multiplayer interaction coverage.

## AI tools used for this project

- Claude Fable 5.1
- ChatGPT 5.6 Soul
- ChatGPT 6 Astra

## Fan project notice

Commander Simulator is unofficial Fan Content permitted under the [Wizards Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
