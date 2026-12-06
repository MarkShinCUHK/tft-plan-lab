import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTftPatchCatalog } from './update-tft-patch.mjs';
import { AUGMENT_CATALOG, CHAMPION_UNLOCKS, ECONOMY_CATALOG, STANDARD_ROUNDS, TFT_PATCH_DATA } from './tft-economy-catalog.js';

const options = { sourceVersion: '16.23.1', gamePatch: '19.1' };

function fixtures() {
  const feed = (data) => ({ version: '16.23.1', data });
  return {
    champions: feed({
      expensive: { id: 'expensive', name: '소나', tier: 5, cost: 7 },
      early: { id: 'early', name: '나르', tier: 1, cost: 1 },
    }),
    unlocks: feed({
      expensive: {
        requiredPlayerLevel: 8,
        requiresPostCombatUnlock: true,
        fieldInCombat: true,
        conditions: [{ name: 'unlockRule', requiredValue: 5, description: 'Display text outside the normalized schema' }],
      },
    }),
    rounds: feed({
      Standard19: { stages: { 1: { rounds: {
        1: { name: 'DA_Round_Encounter' },
        2: { name: 'DA_Round_Intro1' },
      } }, 2: { rounds: {
        1: { name: 'DA_Round_Augment' },
        2: { name: 'DA_Round_Combat' },
        3: { name: 'NewRoundType' },
      } } } },
    }),
    traits: feed({ genre: { id: 'genre', name: '락' } }),
    augments: feed({ augment: { id: 'augment', name: '증강' } }),
  };
}

test('normalizes versioned Riot rows while preserving the distinction between shop tier and price', () => {
  const { champions, metadata, unlocks, rounds } = buildTftPatchCatalog(fixtures(), options);
  assert.deepEqual(metadata, { gamePatch: '19.1', dataDragonVersion: '16.23.1', locale: 'ko_KR', gameMode: 'Standard19' });
  assert.deepEqual(champions, [
    { id: 'early', name: '나르', tier: 1, cost: 1, unlockable: false },
    { id: 'expensive', name: '소나', tier: 5, cost: 7, unlockable: true },
  ]);
  assert.deepEqual(unlocks.expensive.conditions, [{ name: 'unlockRule', requiredValue: 5 }]);
  assert.deepEqual(rounds.map(({ kind }) => kind), ['encounter', 'pve', 'augment', 'pvp', 'unknown']);
});

test('rejects updates with inconsistent champion IDs, versions, or modes', () => {
  const missingChampion = fixtures();
  delete missingChampion.champions.data.expensive;
  assert.throws(() => buildTftPatchCatalog(missingChampion, options), /unknown champion/);
  const mismatchedVersion = fixtures();
  mismatchedVersion.unlocks.version = '16.22.1';
  assert.throws(() => buildTftPatchCatalog(mismatchedVersion, options), /unexpected version/);
  assert.throws(() => buildTftPatchCatalog(fixtures(), { ...options, gameMode: 'OtherMode' }), /Choose --game-mode/);
});

test('generated feeds join cleanly and reproduce the known 19.1 Standard augment markers', () => {
  const matchingIds = ECONOMY_CATALOG.filter(({ unlockable }) => unlockable).map(({ id }) => id);
  assert.deepEqual(new Set(matchingIds), new Set(Object.keys(CHAMPION_UNLOCKS)));
  assert.equal(new Set(AUGMENT_CATALOG.map(({ id }) => id)).size, AUGMENT_CATALOG.length);
  if (TFT_PATCH_DATA.gamePatch !== '19.1') return;
  assert.equal(ECONOMY_CATALOG.length, 94);
  assert.equal(matchingIds.length, 32);
  assert.equal(CHAMPION_UNLOCKS.DA_Vayne19.requiredPlayerLevel, 7);
  assert.deepEqual(STANDARD_ROUNDS.filter(({ kind }) => kind === 'augment').map(({ stage, round }) =>
    [stage, round]), [[2, 1], [3, 2], [4, 2]]);
});
