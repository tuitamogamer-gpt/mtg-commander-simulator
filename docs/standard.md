# Standard Solo

Choose **Play Standard** on the home page or open `/?format=standard` on a server running this version. The first visit loads the complete local collection. Standard has one human seat and one local AI opponent. Live tables and Commander saves stay separate.

## Play a match

1. Choose your deck, then the opponent's deck. Selecting a seat above the list changes which seat you are choosing for. A mirror match is allowed. The 22 original starting lists cover aggro, tempo, midrange, control, ramp and combo. Each has 60 main cards and 15 sideboard cards. The lists have gameplay tests, but no tournament rankings.
2. Choose **Best of one** or **Best of three**, then Easy, Normal or Hard. Start the match. The toss winner chooses who plays first. The bot takes the play when it wins.
3. Both players begin at 20 life. The first player skips the first draw step. Each London mulligan costs one card from the hand kept. There is no commander, color identity restriction, commander damage or Politics.
4. In a best of three, choose **Sideboard** after each game. Move cards between the lists until the main deck has at least 60 and the sideboard at most 15. The bot adjusts its list based on your deck's public strategy. The previous loser chooses who starts. After a draw the previous chooser decides again. Two game wins finish the match. **Menu → Concede game** gives the current game to the AI.
5. **Matchups** groups the last 1,000 completed matches by deck pair. Filter by deck, difficulty or match length. The numbers are wins, losses and draws, and the win rate uses all finished matches.

Lists, images and results stay in this browser under the current profile or guest. Leaving an unfinished match discards it. It does not replace a Commander checkpoint. A fresh match starts with the registered lists. Sideboard changes during a match do not modify saved decks.

## Build and import

**Deck builder** searches legal cards by name, rules text, color and type. **Customize** opens a copy of a starting list. The AI strategy selector tells the bot how to pilot a custom list. **Import list** accepts text exported from Arena or Moxfield. Paste a list with a Deck heading and an optional Sideboard section. Inspect a card by selecting its name. Use **Export** to copy the list.

The validator counts copies across both sections, including aliases. Usually the limit is four. Basic lands and printed exceptions use their own limits. The local simulator caps a list at 10,000 main cards to guard against corrupted counts. If a list becomes illegal it stays editable. Invalid presets are hidden until updated.

## Catalog and images

The 26 December 2026 snapshot covers 5,460 legal card identities. The [Standard rules](https://magic.wizards.com/en/formats/standard) and [ban list](https://magic.wizards.com/en/banned-restricted-list) change over time. Check **Standard card pool** for the snapshot date and exclusions.

The Standard extension adds 283 Star Trek (TRK) definitions. The extension is in beta. It uses existing engine operations and additional card scripts with concise rules summaries. Tests play every new land and cast each new spell under prepared conditions. They do not establish every interaction involving copying, replacements or timing. The extension leaves Commander import eligibility unchanged.

**Dinosaur Ramp** and **Angels of Dawn** have local images for every card, including the sideboard. Other decks also use the existing catalog's online printings. If a front image cannot load during play, the card shows its cost, rules and stats.

For the 283 additions, inspect a card in the builder or at the table to open its exact printing on Scryfall. The TRK records contain the Oracle and printing IDs. No TRK illustration pack is included. Cards without an image show a text face.

Open **Card images** to import JPG, PNG, WebP or AVIF files. Use a card name, Oracle ID or TRK collector number as the filename, for example `TRK-001.jpg`. **Missing TRK images** downloads a CSV of the remaining filenames, names, Oracle IDs and Scryfall links. Imported images take priority in Standard and stay in this browser. Removing them restores the usual display.

## Refresh and verify

Run `node scripts/refresh-standard.mjs --check` to compare the current [Scryfall Oracle feed](https://scryfall.com/docs/api/bulk-data) with the snapshot. Run it without `--check` to write changes. Oracle IDs preserve reprint legality. Newly legal cards with no local definition are listed as missing. They cannot enter a deck until implemented. The last change date stays the same when the list is identical.

The GitHub Actions workflow in `.github/workflows/standard-legality.yml` runs daily on the default branch and can also run manually. It needs repository permission to create a pull request. A changed feed updates a review branch and runs the Standard tests. Review the list, address retired presets or missing implementations, then merge and release to update the site. No browser downloads a bulk feed while playing.

Run `node --test --test-concurrency=1 tests/standard-*.test.mjs` with Node 24. Set `MTG_STANDARD_GAMES=1` for the full AI pairings before and after sideboarding. With Playwright installed, run `node tests/browser/standard.mjs` to check the UI. The browser test also accepts a file URL to Playwright's index.mjs in `PLAYWRIGHT_MODULE`.
