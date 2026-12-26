import test from 'node:test';
import assert from 'node:assert/strict';
import { assertGameStateInvariants } from './helpers/game-state-invariants.mjs';

function mergedGame() {
  const player = {name: 'Bot', life: 30};
  const host = {name: 'Host', iid: 1, zone: 'battlefield', zoneVersion: 1, owner: player, ctrl: player, power: 5, toughness: 5, damage: 0};
  const commander = {name: 'Commander', iid: 2, zone: 'merged', zoneVersion: 2, owner: player, ctrl: player, damage: 0};
  player.commanders = [commander];
  host.mutateState = {components: [{card: commander}, {card: host}]};
  const game = {players: [player], battlefield: [host], stack: []};
  return { game, host, commander };
}

test('a commander in a merged pile belongs to exactly one zone, regardless of component order', () => {
  const {game, host} = mergedGame();
  assert.equal(assertGameStateInvariants(game).cards, 2);
  host.mutateState.components.reverse();
  assert.equal(assertGameStateInvariants(game).cards, 2);
});

test('a merged commander cannot disappear, be duplicated or have a different zone', () => {
  const {game, host, commander} = mergedGame();
  const parts = host.mutateState.components;
  parts.push({card: commander});
  assert.throws(() => assertGameStateInvariants(game), /duplicate zone membership/);
  parts.pop();
  commander.zone = 'hand';
  assert.throws(() => assertGameStateInvariants(game), /collection and zone agree/);
  commander.zone = 'merged';
  parts.shift();
  assert.throws(() => assertGameStateInvariants(game), /commander in zone merged/);
});
