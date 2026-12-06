import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardHex, compareBoardItem, evaluateBoardPower, hexDistance } from './tft-board-power.js';

const unit = (id, col = 3, row = 0, changes = {}) => ({
  id, name: id, col, row, role: 'fighter', hp: 800, ad: 50, as: 1, range: 1,
  armor: 0, mr: 0, startMana: 0, maxMana: 0, manaPerAttack: 0, manaPerSecond: 0,
  spellDamage: 0, spellType: 'magic', items: [], ...changes,
});

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `expected ${expected}, measured ${actual}`);
}

test('opposing front rows use mirrored hex coordinates', () => {
  assert.equal(hexDistance(boardHex('left', 3, 0), boardHex('right', 3, 0)), 1);
  assert.equal(hexDistance(boardHex('left', 1, 2), boardHex('right', 4, 1)),
    hexDistance(boardHex('right', 1, 2), boardHex('left', 4, 1)));
});

test('nearest opponent wins first; equal distances favor tank over assassin', () => {
  const attacker = unit('attacker');
  const nearAssassin = unit('assassin', 3, 0, { role: 'assassin' });
  const farTank = unit('far tank', 3, 2, { role: 'tank' });
  const nearTank = unit('near tank', 2, 0, { role: 'tank' });
  const nearest = evaluateBoardPower([attacker], [farTank, nearAssassin], { maxSeconds: 0.1 });
  assert.equal(nearest.left.units[0].initialTarget.id, 'assassin');
  const tied = evaluateBoardPower([attacker], [nearAssassin, nearTank], { maxSeconds: 0.1 });
  assert.equal(tied.left.units[0].initialTarget.id, 'near tank');
});

test('focus fire shifts to a new opponent after a target is defeated', () => {
  const group = [unit('one', 3, 0, { ad: 100, range: 6 }), unit('two', 2, 0, { ad: 100, range: 6 })];
  const opponent = [
    unit('front', 3, 0, { role: 'tank', hp: 100, ad: 0 }),
    unit('behind', 3, 1, { hp: 200, ad: 0 }),
  ];
  const result = evaluateBoardPower(group, opponent);
  assert.equal(result.winner, 'left');
  assert.ok(result.left.units.every(entry => entry.initialTarget.id === 'front'));
  assert.equal(result.right.remainingHealth, 0);
  close(result.left.units.reduce((sum, entry) => sum + entry.damageDone, 0), 300);
});

test('mana creates ranged spell DPS and reducing time to cast is measurable', () => {
  const caster = unit('caster', 3, 0, { as: 2, startMana: 30, maxMana: 50, manaPerAttack: 5, spellDamage: 100 });
  const dummy = unit('target', 3, 0, { ad: 0 });
  const change = compareBoardItem([caster], [dummy], { unitId: 'caster', itemId: 'battery' }, {
    items: { battery: { startMana: 10, manaPerSecond: 5 } },
  });
  assert.equal(change.baseline.left.units[0].firstCastSeconds, 2);
  close(change.equipped.left.units[0].firstCastSeconds, 2 / 3);
  close(change.delta.firstCastSeconds, -4 / 3);
  close(change.delta.totalDps, 10);
  assert.deepEqual(caster.items, []);
  assert.ok(change.equipped.time < change.baseline.time);
});

test('physical, magic and true spell damage use their modeled resistances', () => {
  const defender = unit('target', 3, 0, { ad: 0, armor: 100, mr: 300 });
  const testDamage = spellType => evaluateBoardPower([
    unit('source', 3, 0, { startMana: 20, maxMana: 20, spellDamage: 80, spellType, ad: 40 }),
  ], [defender], { maxSeconds: 0.1 }).left.units[0].damageDone;
  close(testDamage('physical'), 42);
  close(testDamage('magic'), 22);
  close(testDamage('true'), 82);
});

test('AD modifier applies after flat and percentage modifiers, and can replace an item', () => {
  const attacker = unit('source', 3, 0, { items: ['flat'] });
  const options = { items: { flat: { ad: 20 }, blade: { adPct: 0.6, adMultiplier: 1.15 } } };
  const change = compareBoardItem([attacker], [unit('target')], { unitId: 'source', itemId: 'blade' }, options);
  close(change.equipped.left.units[0].baseAttackDps, 128.8);
  const replaced = compareBoardItem([attacker], [unit('target')], { unitId: 'source', itemId: 'blade', replaceIndex: 0 }, options);
  close(replaced.equipped.left.units[0].baseAttackDps, 92);
  assert.deepEqual(attacker.items, ['flat']);
});

test('mirrored units are simultaneous and excess damage never exceeds remaining HP', () => {
  const team = [unit('fighter', 3, 0, { hp: 100, ad: 49 })];
  const result = evaluateBoardPower(team, team);
  assert.equal(result.winner, 'tie');
  close(result.left.units[0].damageDone, 100);
  close(result.right.units[0].damageDone, 100);
  assert.equal(result.left.units[0].casts, 0);
});

test('positions, duplicate IDs, unknown equipment and unanswered fights are checked', () => {
  assert.throws(() => evaluateBoardPower([unit('invalid', 7)], [unit('target')]), /열/);
  assert.throws(() => evaluateBoardPower([unit('one'), unit('two')], [unit('target')]), /같은 보드 칸/);
  assert.throws(() => evaluateBoardPower([unit('one'), unit('one', 2)], [unit('target')]), /ID/);
  assert.throws(() => evaluateBoardPower([unit('one', 3, 0, { items: ['unknown'] })], [unit('target')]), /장비/);
  const result = evaluateBoardPower([unit('one', 3, 0, { ad: 0 })], [unit('target', 3, 0, { ad: 0 })]);
  assert.equal(result.winner, 'uncertain');
  assert.equal(result.time, 30);
  assert.equal(result.left.units[0].firstCastSeconds, null);
});
