# Decks, recorded matches and table controls

## Try a deck before playing

Open **Deck compass** on the home page or in the deck gallery. Choose any combination of colors. **Only these colors** matches that exact set. The colorless control clears the other colors. Use the magnifier on a phone or press `/` to jump to search.

Search for a deck, a printed leader or a theme. Turn on **Mana curve** to compare decks one at a time with the arrows. A single result shows the chart automatically. The bars count nonland cards, including commanders. The last bar groups mana values of seven and above. Each type count is independent, so an artifact creature contributes to both categories.

**Opening seven** shows how often a fresh seven contains each range of land counts. The calculation draws without replacement, excludes commanders and counts cards with the land type in the simulator's printed list. It assumes no mulligan. For example, Quick Draw has 38 lands in a library of 99 cards. It has a 75.5% chance to draw two to four lands. A two-commander list such as Turtle Power starts with a library of 98.

## Explore cards in common

Open **Deck atlas** inside Deck compass. The chart starts with the current deck. Select another portrait or use the **Compare with** menu. Each number counts distinct nonland card names in both libraries. Declared commanders are left out. Cards use their canonical names, so a double-faced card only counts once. The six decks on each page are in descending order of shared cards, clockwise from the top left. When counts tie, a card printed in fewer decks carries more weight.

The card list starts with the least common cards in this collection. Select a name to see the art, select the picture to enlarge it, or choose **Filter map** to keep the decks that share that particular card. For example, Quick Draw and Jeskai Striker share 22 cards. Choosing **Opt** shows three other decks, while **Baral's Expertise** has just one match. **Swap decks** exchanges the two selections. Use the arrow keys with a portrait or a card in focus. **Copy link** includes the two deck names and an optional card filter.

**Review pod** places the center deck in your seat, adds the comparison deck, then fills the last two seats with the closest remaining decks to yours. That last step uses the full collection even when a filter is active. You can change the lineup before playing. Use the counts to compare deck contents. They do not predict a winner.

## Watch a match

**Watch match** opens a game played by four AI players with the selected deck in focus. The viewer chooses a populated turn before the result. Use the slider or arrow buttons to visit any recorded turn. Select the player portraits to change perspective. Choose **Life**, **Power**, **Creatures** or **Lands** to change the chart. Power adds up the current power of untapped creatures. A creature may still be unable to attack or block.

- **Received** and **Dealt** show commander damage. Partners are tracked separately in the recorded matches.
- **Creatures** lists creatures on the battlefield, including tapped creatures.
- **Copy turn link** pauses the replay and copies the current public turn, deck, chart and detail panel. The link contains public identifiers only.
- **Play this deck** opens a new Quick match with the selected deck and the other three lists. You can make changes before starting. The new game begins with an opening hand. Its turn order and decisions can differ from the recording.

Every point represents a public observation at the end of a turn. The last point captures the result if the game ends during the turn. A life change includes both losses and gains during that turn. A flat line can conceal several changes that canceled each other out. Replays omit private hands, library order, decisions and intermediate stack events. They cannot restore a running game.

## Take a seat in a recording

Select **Jump in**, pick a deck and choose which turn to restore. The board is the one at the end of that turn. The next player begins with untap. If the selected player was already out, the picker shows the last available position and explains the change. The 45 deck recordings and the showcase together offer 1,969 positions before the final result. Every seat still in play is available.

Only this step downloads the optional practice file for that game. It contains positions and decisions from a local match between bots. The engine can load 1,347 positions directly. For the other 622 it replays choices from an earlier position to restore ongoing effects. You can cancel a long reconstruction. A failed or interrupted restoration leaves your game and account untouched.

In the game menu, **Retry from turn** gives you the original hand, library order and random state. New choices can change the outcome and the cards you draw. **Back to recording** opens the same view and turn. **Compare runs** in the match timeline shows life, creatures or lands against the recorded total. The original line ends at the last completed turn and never extends beyond the recording.

## Try a one-turn challenge

Open **Turn trials** on the home page. On phones, **Browse trials** opens the filters. Search for a deck or commander, choose a goal type, or display unsolved trials. Each challenge starts at the beginning of your own turn. You can take as much time as you need.

- Select **Goal** at the table to check progress or reveal plays from a successful turn. The list shows public plays and attackers. You still choose costs, targets and the order of your actions.
- The engine scores your board after cleanup. A temporary bonus might have expired by then. For a commander challenge, damage from partners counts separately. Keep your seat in play. Winning the game during the turn also solves the challenge.
- **Retry turn** restores the same position. **Keep playing** lets the next player take their turn. The trial score stays fixed.
- The solved list belongs to this browser. A trial link carries the printed deck name only. Both practice modes are separate from campaign progress, account statistics, rewards and your Solo save.

## Use the controls during a game

When you are choosing blockers in Solo or Live, use **Forecast** to inspect a legal assignment. The estimate uses the visible board. Check the predicted life total, poison, commander damage and creatures lost. Check the row for each attacker to see its blockers. When first strike applies, the forecast separates the damage steps. Effects such as shields and lifelink can change the totals. Later choices, spells and triggers can still change the outcome.

1. Choose **Pin plan** to keep the first assignment for this decision.
2. Change your blocks and open **Compare** to see both estimates.
3. Choose **Use pinned plan** to swap the two drafts, **Replace pin** to save the current draft over the previous one, or **Edit blocks** to keep editing.
4. Confirm your blocks at the table when you are ready. In Live, viewing and swapping drafts leaves the server waiting for your decision.

**Compass** or `V` opens the live board overview. Select a player and a visible creature to inspect its card. If the object changed zones before inspection, the viewer leaves it alone. In a Live game, other players can continue while you inspect the board. Closing the view leaves your pending decision unanswered.

**Menu → Table → Match timeline** keeps up to 400 observed turns in memory. **Board replay** is available when there are at least two recorded boards. To keep token-heavy games bounded, the detailed history has a separate limit of 4,096 creature and commander-damage entries. The graph can therefore reach farther back than the detailed replay. A rollback or reconnect can shorten the visible history. Missing turns are left blank.

At the end of a game, **Key turns** can take you back to large changes in the public board. This viewer has no sharing control. Leaving the game ends the session history. The public match viewer and the optional diagnostics export are separate features.

**See table** moves a review aside. **Full review** restores the centered view. The game still waits for your decision. In Live settings, **Decision waiting** means that an action arrived while the settings were open.

When many identical triggered abilities appear on the stack, the counter shows progress. **View stack** opens the individual objects. **Hold** still stops at the next opportunity for priority. Grouping shortens repeated animations and leaves responses, targets and resolution order intact.

## Take back and redo

In a Solo Commander game, wait for your decision and choose **Take back** or press `Ctrl+Z` (`⌘Z` on Mac). **History** lists moves in reverse order. Selecting a move returns you to the decision just before it. Costs, targets and modes belong to the same play. You can also go back to the opening hand.

Choose **Redo**, press `Ctrl+Shift+Z` (`⌘Shift+Z` on Mac), or use `Ctrl+Y` to return. Jumping back several moves through History takes one Redo. For example, play Forest, cast Sol Ring and cast Arcane Signet in the [first turn walkthrough](https://www.mtgpod.xyz/guides/how-to-play/#try-history). Choose **Play Forest** in History. Redo restores all three plays, including which cards are tapped.

- The last 12 take backs are available in this tab. A new decision, a manual change to the board or a reload clears Redo. You can change your mana and priority preferences without losing the return point.
- The current line updates your Solo save or the named position you resumed. **Play without saving** keeps the whole exercise in this tab. Older saves may need a new turn boundary before you can take back a move.
- History is for Solo Commander games. Live, Standard, recorded practice and Turn trials keep their own controls.

## Find a card during play

Choose **Find** or press `/`, `Ctrl+K` or `⌘K`. Type a card name, a type, a keyword or a command. You can also browse without typing.

- **My hand → Has a play** lists cards with an action at this decision. Select a card to inspect the action and its cost. You still choose whether to play it.
- **Battlefield** filters by controller, tap status or tokens. **Power ↓** puts the strongest creatures first. Try `untapped flying` to check a board before combat. Combat restrictions can still prevent a creature from blocking.
- **Compass → Find cards** starts with the selected player's battlefield. Select **All players** to compare the table.
- **Zones** includes the command zone, graveyards, exile and spells on the stack. **All cards** includes your hand. The results leave out other players' hands and all libraries.

Use the arrows beside the result count to browse more than 40 cards. **Back to results** restores the query, filters and page. **Close** or `Esc` returns to play. During Live games the table can keep changing while you look.

## Practice and customize

**Combat Lab** offers five introductory puzzles and eight multi-creature formations. Click or tap a blocker and then an attacker, or use the left and right arrows to choose a blocker and the number keys to assign it. Resolve the plan, review the outcome and try another assignment.

**Table studio** uses public commander artwork to preview a sleeve and playmat. Flip the card to view the front. On partner decks, select either leader. You can change the playmat brightness, pair a sleeve with its matching playmat or mix them. Closing the preview leaves your existing choices intact. **Apply style** saves the style on this device. High contrast hides the playmat during games.

Choose **Sunspire** for a sunlit stone terrace and a turquoise sleeve. Your opening hand and your seat at a full table share a forest backdrop. Each opponent has a distinct landscape. Life totals appear in crystals that change from purple to amber and red as life falls.

With one opponent in view, a desktop window at least 1080 × 620 shows creatures, support and mana on three illustrated panels. Use **Focus** to get this layout at a larger table. Hover over a card to see it beside the board or click a commander there to inspect it. When a spell has one visible card target, the review shows both cards together. A gold line connects the target to its permanent on the table while both are in view. Multiple targets and face-down cards keep their usual review. Smaller windows, combat and the full table keep their regular layout.

## Local entry points

Append one of these queries to the base address of the running site. They require a web server and the bundled assets.

| Query | Opens |
| --- | --- |
| `?practice=turns` | Turn trials for all 180 printed decks |
| `?practice=turns&trial=Blight+Curse` | A creature goal on turn 15 |
| `?practice=turns&trial=Turtle+Power` | A commander damage goal against Wakanda Forever on turn 20 |
| `?compass=1` | Deck compass |
| `?atlas=Quick+Draw&compare=Jeskai+Striker&shared=Opt` | Shared cards with the map filtered by Opt |
| `?replay=1` | The 58-turn showcase with Draconic Destruction, Elven Council, Quick Draw and Squirreled Away |
| `?replay=1.5.25.17.power.outgoing` | Turn 25 of recording 5 with Turtle Power selected, showing untapped power and damage dealt |
| `?practice=formations` | Combat formations |
| `?studio=harbor&previewDeck=Food%20and%20Fellowship` | Astral Harbor preview with two commanders |
| `?studio=sunspire&previewDeck=Quick+Draw` | Sunspire preview with Stella Lee |

## Loading the full collection

The web build starts with the smaller catalog used by the printed decks. Opening a feature that needs the full collection downloads the extra card definitions in batches. If a request fails, retry the load. The client checks all batches before registering any of the new cards.

Keep the generated `.json.gz` files and their plain `.json` counterparts together when serving the build. Browsers that lack gzip streaming support can use the plain files. The client also handles servers that decompress a compressed file on the way to the browser.

## Maintainer checks

Use the project root and the installed Node dependencies. The first commands verify the small static assets and their decoders.

```sh
node scripts/build-deck-compass.mjs --check
node scripts/build-deck-atlas.mjs --check
node scripts/build-combat-formations.mjs --check
node scripts/build-table-replay.mjs --check
node --test tests/deck-atlas.test.mjs tests/trigger-pacing.test.mjs tests/deck-compass.test.mjs tests/deck-replays.test.mjs tests/table-replay.test.mjs tests/table-compass.test.mjs tests/match-timeline.test.mjs tests/board-replay.test.mjs tests/combat-formations.test.mjs
```

Every four consecutive entries in `DAILY_DECKS` share one recording. The rotation is append-only because existing links depend on its indices. The showcase is version 1. The additional 45 games use version 2, which records the original commander slot for each damage source. To reproduce one game or verify the entire set, run the associated command below. A full rebuild plays every game in a fresh process and can take a long time. Omit `--check` to write generated files.

```sh
node scripts/build-table-replay.mjs --pod=5 --check
node scripts/build-table-replay.mjs --all --check
```

The public recordings remain separate from the optional compressed archives. Each file in `assets/practice` stores card versions once and refers to those versions from individual saves. When updating the engine, regenerate the recordings, then the archives, then the trial index. Keep both public and practice files from the same build.

```sh
node scripts/build-table-replay.mjs --all --practice --check
node scripts/check-practice.mjs
node scripts/build-turn-trials.mjs --check
node --test tests/replay-practice.test.mjs tests/turn-trials.test.mjs tests/departed-commanders.test.mjs tests/jeleva-recovery.test.mjs
```

The first check simulates all 46 games and compares the public data and decompressed archives byte for byte. The second loads the saved states, restores each chain of decisions, and checks the public boards and available seats. The last generator plays a full turn with the local controller in each human seat. It requires the exact goal to be reachable and verifies the visible plays saved as hints. The examples show one route through a particular game.

For visual checks, use Chromium and Playwright. Set `PLAYWRIGHT_MODULE` to the module's file URL if Playwright is installed outside the project. The screenshot fixture stages a single decision using cards from four complete printed lists. Its JPEGs are independent of the recorded games.

```sh
node tests/browser/deck-compass.mjs
node tests/browser/deck-atlas.mjs
node tests/browser/scute-swarm-performance.mjs
node tests/browser/deck-replays.mjs
node tests/browser/table-replay.mjs
node tests/browser/replay-practice.mjs
node tests/browser/turn-trials.mjs
node tests/browser/combat-formations.mjs
node tests/browser/table-studio.mjs
node tests/browser/sunspire.mjs
node tests/browser/table-previews.mjs
node --test tests/defense-forecast.test.mjs tests/catalog-transfer.test.mjs
node tests/browser/battlefield-combat.mjs
node tests/browser/commander-live-parity.mjs
node tests/browser/commander-dock.mjs
node tests/browser/desktop-board-fit.mjs
node tests/browser/board-wipe.mjs
node tests/browser/phone-memory.mjs
node tests/browser/mass-wipe-live.mjs
npm run build:web
node tests/browser/catalog-transfer.mjs
```

For the phone memory check, set `BROWSER_ENGINE=webkit` to repeat the Chromium test with Playwright WebKit. It checks the layers drawn during a wipe and resizes the running game from desktop to portrait and landscape. Test on a physical phone to measure device memory.

Run `npm run ios:bundle` followed by `npm run ios:test` with `REQUIRE_IOS_BUNDLE=1` to verify the offline files, including all 46 practice archives. Run the startup comparison separately from `npm run build:web` because packaging writes the build identity.

### Complete games

Run `npm run test:ai:games` to simulate every built-in deck. To divide a long run, set `HEADLESS_SHARD_COUNT` to the number of groups and run the command with each `HEADLESS_SHARD_INDEX` from zero to one less than the count. Each deck keeps its original seed and opponents. Set `HEADLESS_PROGRESS=1` for the seat order, winner and turn count of each game.

The browser drivers below play through the mobile controls. They record a partial run when the timer expires. Set `REQUIRE_FULL_MATCH=1` for a failing exit status unless there is a natural winner without a fallback or browser error. Set `MATCH_MINUTES=15` to allow the full time for each game.

```sh
node tests/browser/four-hour-native-match.mjs
node tests/browser/second-audit-browser-native-match.mjs
```
