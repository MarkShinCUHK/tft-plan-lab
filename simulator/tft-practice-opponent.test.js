import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ECONOMY_CATALOG } from './tft-economy-catalog.js';
import { boardRun } from './tft-board-config.js';
import { createPractice } from './tft-practice.js';
import { practiceProfile, toPracticePowerBoard } from './tft-practice-profiles.js';
import { createPracticeOpponent, practiceBoardTraits, toOpponentPowerBoard } from './tft-practice-opponent.js';
import { SET19_CHAMPION_TRAITS, SET19_TRAITS } from './tft-set19-traits.js';

const byId = new Map(ECONOMY_CATALOG.map(champion => [champion.id, champion]));
const selected = opponent => opponent.board.filter(Boolean);
const makeUnit = (championId, id = 'sample') => ({ id, championId, stars: 1, items: [] });

test('verified opening traits cover the Set 19 launch, including both Akali records', () => {
  assert.equal(Object.keys(SET19_TRAITS).length, 28);
  assert.equal(Object.keys(SET19_CHAMPION_TRAITS).length, 94);
  if (byId.size === 94) assert.ok(ECONOMY_CATALOG.every(champion => SET19_CHAMPION_TRAITS[champion.id]));
  assert.ok(SET19_CHAMPION_TRAITS.DA_AkaliKDA19.includes('DA_KDA19'));
  assert.ok(SET19_CHAMPION_TRAITS.DA_Akali_TrueDamage19.includes('DA_TrueDamage19'));
});

test('trait counts distinguish active breakpoints, near misses and repeat copies', () => {
  const units = [makeUnit('DA_Olaf19'), makeUnit('DA_Olaf19', 'second'), makeUnit('DA_Varus19'), makeUnit('DA_Vayne19')];
  const traits = practiceBoardTraits([null, ...units]);
  assert.deepEqual(traits[0], { id: 'DA_DemonVision19', name: '락', count: 3, unique: false, threshold: 3, nextThreshold: 4 });
  const penta = traits.find(trait => trait.id === 'DA_Pentakill19');
  assert.equal(penta.count, 1);
  assert.equal(penta.threshold, null);
  assert.equal(penta.nextThreshold, 3);
});

test('AI is deterministic, changes across rotations and develops its own board', () => {
  const practice = createPractice('상대-테스트');
  const saved = structuredClone(practice);
  const start = createPracticeOpponent(practice);
  assert.deepEqual(start, createPracticeOpponent(practice));
  assert.deepEqual(practice, saved);
  assert.equal(start.board.length, 28);
  assert.equal(selected(start).length, 2);
  assert.ok(selected(start).every(unit => byId.get(unit.championId).tier === 1 && !byId.get(unit.championId).unlockable));
  assert.ok(selected(start).every(unit => unit.stars === 1 && unit.items.length === 0));
  const late = { ...practice, round: 31, level: 2 };
  const opponents = Array.from({ length: 12 }, (_, variant) => createPracticeOpponent(late, {}, variant));
  const fingerprints = opponents.map(opponent => selected(opponent).map(unit => unit.championId).sort().join());
  assert.ok(new Set(fingerprints).size >= 6);
  for (const opponent of opponents) {
    const units = selected(opponent);
    assert.equal(opponent.level, 9);
    assert.equal(units.length + Number(units.some(unit => unit.championId === 'DA_BaronNashor19')), opponent.level);
    assert.equal(new Set(units.map(unit => unit.championId)).size, units.length);
    assert.ok(opponent.traits.some(trait => trait.id === opponent.primaryTrait && trait.threshold && !trait.unique));
  }
});

test('AI placement uses entered role and range and converts to valid comparator input', () => {
  const practice = createPractice('보드-테스트');
  const ordinary = createPracticeOpponent(practice);
  const key = selected(ordinary)[0].championId;
  const { id, saved, ...source } = practiceProfile(key);
  const profile = { [key]: { ...source, role: 'tank', range: 1, hp: 1999 } };
  const opponent = createPracticeOpponent(practice, profile);
  const right = toOpponentPowerBoard(opponent, profile);
  const tank = right.find(unit => unit.championId === key);
  assert.equal(tank.role, 'tank');
  assert.equal(tank.range, 1);
  assert.equal(tank.hp, 1999);
  assert.equal(tank.row, 0);
  assert.equal(tank.profileSource, 'entered');
  const carry = right.find(unit => unit.championId !== key);
  assert.equal(carry.row, 3);
  assert.equal(carry.range, 4);
  assert.equal(carry.profileSource, 'example');
  practice.board[3] = makeUnit(key);
  assert.doesNotThrow(() => boardRun({ left: toPracticePowerBoard(practice), right }));
});
