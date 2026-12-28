# Landing imagery

The menu offers four original backgrounds. Astral Harbor (`harbor.webp`,
2042 × 770) is a new OpenAI ImageGen illustration of a city on the water,
made for the landing page on 2026-12-27. The matching `compass.svg` is
original vector linework. The dial, colors and selected commander are
separate interface elements.

`observatory.webp` (1983 × 793) is a separate OpenAI ImageGen illustration
created for Turn trials on 2026-12-27. Its brass hourglass and coastal
observatory form the background. The scene is static and the trial has no
time limit. The interface supplies all copy, controls and commander art.

Dragonfall (ImageGen) and the
arcane duelist (OpenArt, Nano Banana 3) are WebP illustrations. The
observatory is a five-second silent H.264 clip (Higgsfield, Muse Video 2.0)
with a WebP still. Reduced motion and data saver use the still. The video
plays once when selected or while the table is loading. The first-turn
walkthrough also seeks through the same video as you scroll. Its 24 fps
encode has a keyframe at least every ten frames for short reverse seeks.
The menu remembers the scene in this browser. These illustrations appear
outside the cards.

The game also uses three original VFX sequences generated with Muse Video
2.0 on Higgsfield. Each was recorded at 720 × 720 over black and encoded
as an eight-column WebP frame sheet. The animation clock in
`src/modules/spell-stage.js` selects individual frames on demand.

| Asset | Cell size | Frames | Cue |
| --- | --- | --- | --- |
| eclipse-burst.webp | 384 px | 56 | Board wipe impact at frame 23 |
| frostbreak.webp | 352 px | 64 | Counterspell fracture at frame 29 |
| star-gate.webp | 384 px | 64 | Summoning portal opens by frame 17 |

The game loads each sheet when the corresponding effect plays. Reduced
motion and data saving skip these downloads. Gameplay audio comes from
the existing local mixer.

The existing `invisible-woman.webp`, `galadriel-elven-queen.webp`, and
`zimone-infinite-analyst.webp` are the original Scryfall card images. Their image
files are unchanged by the Command Table redesign.

On 2026-12-27 we captured three unedited Chromium screenshots of the same
turn on the Astral Harbor playmat. Run `node tests/browser/table-previews.mjs`
to preview all three in `output/table-previews`. Append `--update` to replace
the published screenshots after reviewing them.
The Quick Draw player has seven cards in hand in the first main phase of
turn eight, facing Temur Roar, Squirreled Away and Blood Rites. The table
and focus views (`command-table-preview.jpg` and `command-focus-preview.jpg`)
are 1440 × 1024. The phone view (`command-mobile-preview.jpg`) is 390 × 844.
All three use the game's local card and commander images and were captured
directly at JPEG quality 88.

The JSON files in `pods/`, `harbor-replay.json` and `formations.json` are
generated from the local engine. `atlas.json` indexes only the nonland card
names that connect at least two printed libraries. Open Deck atlas to
load it. See [Table experience](../../docs/table-experience.md)
for the generation and verification commands.

Card and commander illustrations remain original Scryfall imagery. Screenshots
should be recaptured when the interface changes.

The 2026-09-09 landing uses `ember-slate.jpg`, an original environmental background
created with the built-in image-generation tool. It is not card or commander art.
The generated 1916 × 821 image was encoded as JPEG (quality 82, approximately
410 KB). The original remains in the Codex generated_images folder.

Generation prompt: Create an ultrawide cinematic environmental background texture
for a premium fantasy trading card game website hero, aspect ratio 21:9. Fractured
obsidian slate, charcoal blue-black stone, sparse glowing copper-orange fissures
on the right half, subtle ash, dramatic low-key light. Keep the left half dark
and quiet for typography. No text, logos, cards, characters, faces, dragons,
weapons, UI, screens, circles, portals, or fake screenshots. Background only.

The collection uses existing local Scryfall art crops for Galadriel, Elven-Queen;
Prosper, Tome-Bound, Atarka, World Render and Abaddon the Despoiler. Selecting one opens its built-in
deck in Solo setup and preserves that choice through first-game onboarding.
