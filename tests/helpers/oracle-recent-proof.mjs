import { operationProofV75 } from './oracle-v75-common-proof.mjs';
import { operationProofV76 } from './oracle-v76-common-proof.mjs';
import { operationProofV77 } from './oracle-v77-common-proof.mjs';
import { operationProofV78 } from './oracle-v78-common-proof.mjs';
import { operationProofV79 } from './oracle-v79-legends-proof.mjs';
import { operationProofV80 } from './oracle-v80-common-proof.mjs';
import { operationProofV81 } from './oracle-v81-common-proof.mjs';
import { operationProofV82 } from './oracle-v82-common-proof.mjs';
import { operationProofV83 } from './oracle-v83-common-proof.mjs';
import { operationProofV84 } from './oracle-v84-common-proof.mjs';
import { operationProofV85 } from './oracle-v85-common-proof.mjs';
import { operationProofV86Faces } from './oracle-v86-faces-proof.mjs';
import { operationProofV86Layouts } from './oracle-v86-layouts-proof.mjs';
import { operationProofV86Sagas } from './oracle-v86-sagas-proof.mjs';
import { operationProofV86 } from './oracle-v86-meld-proof.mjs';
import { conditionalInteractionsProof } from './oracle-conditional-interactions-proof.mjs';
import { operationProofV87 } from './oracle-v87-common-proof.mjs';
import { operationProofV88Auxiliary } from './oracle-v88-auxiliary-proof.mjs';
import { operationProofV88Draft } from './oracle-v88-draft-proof.mjs';
import { operationProofV88Spells } from './oracle-v88-spells-proof.mjs';
import { operationProofV88Combat } from './oracle-v88-combat-proof.mjs';
import { operationProofV88Permanents } from './oracle-v88-permanents-proof.mjs';
import { operationProofV89Auxiliary } from './oracle-v89-auxiliary-proof.mjs';
import { operationProofV89Combat } from './oracle-v89-combat-proof.mjs';
import { operationProofV89Permanents } from './oracle-v89-permanents-proof.mjs';
import { operationProofV89Casting } from './oracle-v89-casting-proof.mjs';
import { operationProofV90Legends } from './oracle-v90-legends-proof.mjs';
import { operationProofV90Casting } from './oracle-v90-casting-proof.mjs';
import { operationProofV90Board } from './oracle-v90-board-proof.mjs';
import { operationProofV90Effects } from './oracle-v90-effects-proof.mjs';
import { operationProofV91Legends } from './oracle-v91-legends-proof.mjs';
import { operationProofV91Combat } from './oracle-v91-combat-proof.mjs';
import { operationProofV91Board } from './oracle-v91-board-proof.mjs';
import { operationProofV91Abilities } from './oracle-v91-abilities-proof.mjs';
import { operationProofV91Effects } from './oracle-v91-effects-proof.mjs';
import { operationProofV92Walkers } from './oracle-v92-walkers-proof.mjs';
import { operationProofV92Sieges } from './oracle-v92-sieges-proof.mjs';
import { operationProofV92Fronts } from './oracle-v92-fronts-proof.mjs';
import { operationProofV92Reverse } from './oracle-v92-reverse-proof.mjs';
import { operationProofV93Creatures } from './oracle-v93-creatures-proof.mjs';
import { operationProofV93Combat } from './oracle-v93-combat-proof.mjs';
import { operationProofV94Creatures } from './oracle-v94-creatures-proof.mjs';
import { operationProofV94Combat } from './oracle-v94-combat-proof.mjs';
import { operationProofV95Lands } from './oracle-v95-lands-proof.mjs';
import { operationProofV95Combat } from './oracle-v95-combat-proof.mjs';
import { operationProofV95Upkeep } from './oracle-v95-upkeep-proof.mjs';
import { operationProofV96Global } from './oracle-v96-global-proof.mjs';
import { operationProofV96Auras } from './oracle-v96-auras-proof.mjs';
import { operationProofV96Library } from './oracle-v96-library-proof.mjs';
import { operationProofV96Damage } from './oracle-v96-damage-proof.mjs';
import { operationProofV96Permanents } from './oracle-v96-permanents-proof.mjs';
import { operationProofV96Tokens } from './oracle-v96-tokens-proof.mjs';
import { paperRegressionProof } from './oracle-paper-regression-proof.mjs';
import { operationProofV97Combat } from './oracle-v97-combat-proof.mjs';
import { operationProofV97Board } from './oracle-v97-board-proof.mjs';
import { operationProofV97Casting } from './oracle-v97-casting-proof.mjs';

// Dispatch by operation before constructing any game. The shared handlers
// also check nested effects, alternate costs and face layouts from earlier sets.
const byKind = new Map([
  ['creature-source-v76', [operationProofV76]],
  ['whole-permanent-v78', [operationProofV78]],
  ['whole-creature-v81', [operationProofV81]],
  ['creature-complete-v82', [operationProofV82]],
  ['whole-permanent-v83', [operationProofV83]],
  ['legend-card-v84', [operationProofV84]],
  ['legend-rule-v85', [operationProofV85]],
  ['complete-face-v86', [operationProofV86Faces]],
  ['permanent-rule-v87', [operationProofV87]],
  [
    'printed-card-v88',
    [operationProofV88Draft, operationProofV88Spells, operationProofV88Combat, operationProofV88Permanents],
  ],
  [
    'creature-rule-v89',
    [operationProofV89Auxiliary, operationProofV89Combat, operationProofV89Permanents, operationProofV89Casting],
  ],
  [
    'legend-rule-v90',
    [operationProofV90Legends, operationProofV90Casting, operationProofV90Board, operationProofV90Effects],
  ],
  [
    'legend-card-v91',
    [
      operationProofV91Legends,
      operationProofV91Combat,
      operationProofV91Board,
      operationProofV91Abilities,
      operationProofV91Effects,
    ],
  ],
  ['siege-rules-v92', [operationProofV92Sieges]],
  ['complete-face-v92', [operationProofV92Fronts, operationProofV92Reverse]],
  ['paper-creature-v93', [operationProofV93Creatures, operationProofV93Combat]],
  ['paper-creature-v94', [operationProofV94Creatures, operationProofV94Combat]],
  ['paper-permanent-v95', [operationProofV95Lands, operationProofV95Combat, operationProofV95Upkeep]],
  [
    'paper-permanent-v96',
    [
      operationProofV96Global,
      operationProofV96Auras,
      operationProofV96Library,
      operationProofV96Damage,
      operationProofV96Permanents,
    ],
  ],
  ['paper-spell-v97', [operationProofV97Combat, operationProofV97Board, operationProofV97Casting]],
]);
const shared = [
  paperRegressionProof,
  operationProofV75,
  operationProofV77,
  operationProofV79,
  operationProofV80,
  operationProofV86Sagas,
  operationProofV86Layouts,
  operationProofV86,
  conditionalInteractionsProof,
  operationProofV88Auxiliary,
  operationProofV92Walkers,
  operationProofV96Tokens,
];
export async function recentProof(M, entry, op, role, h) {
  for (const handler of shared) {
    const checks = await handler(M, entry, op, role, h);
    if (checks != null) return checks;
  }
  for (const handler of byKind.get(op.kind) || []) {
    const checks = await handler(M, entry, op, role, h);
    if (checks != null) return checks;
  }
  return null;
}
