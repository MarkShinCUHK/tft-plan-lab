import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ECONOMY_CATALOG } from './tft-economy-catalog.js';
import { normalizePracticeProfile, practiceProfile, toPracticePowerBoard } from './tft-practice-profiles.js';

test('all 94 catalog champions get valid, explicitly example-sourced profiles', () => {
  assert.equal(ECONOMY_CATALOG.length, 94);
  for (const champion of ECONOMY_CATALOG) {
    const profile = practiceProfile(champion.id);
    assert.equal(profile.id, champion.id);
    assert.equal(profile.saved, false);
    assert.ok(normalizePracticeProfile(profile).hp > 0);
  }
  assert.equal(practiceProfile('not-a-catalog-id'), null);
});

test('practice formation gives the board evaluator facing coordinates and correct gear slots', () => {
  const board = Array(28).fill(null);
  board[9] = { id: 'practice-1', championId: 'DA_Vayne19', stars: 2, items: [null, 'blueBuff'] };
  const stats = normalizePracticeProfile({ ...practiceProfile('DA_Vayne19'), hp: 500, ad: 60 });
  const [unit] = toPracticePowerBoard({ board }, { DA_Vayne19: stats });
  assert.deepEqual([unit.col, unit.row, unit.hp, unit.ad], [2, 1, 800, 87]);
  assert.deepEqual(unit.items, ['blueBuff']);
  assert.equal(unit.name, '베인');
  assert.equal(unit.profileSource, 'entered');
  assert.equal(toPracticePowerBoard({ board })[0].profileSource, 'example');
});

test('invalid user-entered mana cannot be saved as a valid ability profile', () => {
  assert.throws(() => normalizePracticeProfile({
    ...practiceProfile('DA_Vayne19'), startMana: 90, maxMana: 50,
  }), /시작 마나/);
});

test('patch-wide overrides use existing defaults and give precedence to local settings', () => {
  const patch = { DA_Vayne19: { hp: 777, range: 4 } };
  const profile = practiceProfile('DA_Vayne19', {}, patch);
  assert.equal(profile.source, 'patch');
  assert.equal(profile.hp, 777);
  assert.equal(profile.range, 4);
  assert.ok(profile.ad > 0);
  const saved = normalizePracticeProfile({ ...profile, hp: 888 });
  const local = practiceProfile('DA_Vayne19', { DA_Vayne19: saved }, patch);
  assert.equal(local.source, 'entered');
  assert.equal(local.hp, 888);
});
