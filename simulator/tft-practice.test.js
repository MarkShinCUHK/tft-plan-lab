import assert from 'node:assert/strict';
import test from 'node:test';
import { ECONOMY_CATALOG } from './tft-economy-catalog.js';
import { applyPractice, createPractice, practiceActions, restorePractice } from './tft-practice.js';

const NAMES = new Map(ECONOMY_CATALOG.map(entry => [entry.id, entry]));
const ids = state => new Set(practiceActions(state).map(action => action.id));

function assertPool(state) {
  const accounted = { ...state.pool };
  for (const champion of state.shop.filter(Boolean)) accounted[champion]++;
  for (const unit of [...state.board, ...state.bench].filter(Boolean)) {
    accounted[unit.championId] += 3 ** (unit.stars - 1);
  }
  for (const { id, tier } of ECONOMY_CATALOG) {
    assert.equal(accounted[id], state.rules.poolCopies[tier - 1], id);
    assert.ok(state.pool[id] >= 0, id);
  }
}

test('empty opening practice draws reproducibly and exposes all 94 champion identities', () => {
  const opened = createPractice('연습-123');
  assert.deepEqual(opened, createPractice('연습-123'));
  assert.equal(opened.level, 2);
  assert.equal(opened.gold, 5);
  assert.equal(opened.board.length, 28);
  assert.equal(opened.bench.length, 8);
  assert.ok([...opened.board, ...opened.bench].every(slot => slot === null));
  assert.equal(opened.shop.length, 5);
  assert.ok(opened.shop.every(id => NAMES.get(id)?.tier === 1));
  assert.equal(practiceActions(opened).filter(action => action.type === 'stage').length, 94);
  assertPool(opened);
});

test('buy, direct placement, cap restriction, swap and sale maintain value and copy counts', () => {
  const opened = createPractice('practice-purchase');
  let state = applyPractice(opened, 'buyTo:0:board:0');
  assert.equal(state.gold, 4);
  assert.equal(opened.gold, 5);
  assert.equal(state.board[0].championId, opened.shop[0]);
  assert.equal(state.shop[0], null);
  state = applyPractice(state, 'buyTo:1:board:1');
  assert.equal(ids(state).has('buyTo:2:board:2'), false);
  state = applyPractice(state, 'buy:2');
  if (state.bench[0]) {
    assert.equal(ids(state).has('move:bench:0:board:2'), false);
    state = applyPractice(state, 'move:bench:0:board:1');
    assert.equal(state.board[1].championId, opened.shop[2]);
  }
  const bought = state.board[0];
  const previousGold = state.gold;
  const previousPool = state.pool[bought.championId];
  const sold = applyPractice(state, 'sell:board:0');
  assert.equal(sold.gold, previousGold + bought.paid);
  assert.equal(sold.pool[bought.championId], previousPool + 3 ** (bought.stars - 1));
  assertPool(sold);
  assert.throws(() => applyPractice(sold, 'sell:board:0'), /사용할 수 없는/);
});

test('paid shop reroll, XP purchase and one-use lock follow practice assumptions', () => {
  const initial = createPractice('연습-재화', { starterGold: 25 });
  const boughtXp = applyPractice(initial, 'buyXp');
  assert.equal(boughtXp.gold, 21);
  assert.equal(boughtXp.level, 3);
  assert.equal(boughtXp.xp, 2);
  const locked = applyPractice(initial, 'toggleLock');
  const held = applyPractice(locked, 'nextRound');
  assert.equal(held.round, 2);
  assert.equal(held.gold, 32);
  assert.equal(held.level, 3);
  assert.deepEqual(held.shop, initial.shop);
  assert.equal(held.locked, false);
  const rerolled = applyPractice(held, 'reroll');
  assert.equal(rerolled.gold, 30);
  assert.notEqual(rerolled.rng, held.rng);
  assertPool(rerolled);
  assert.deepEqual(restorePractice(JSON.parse(JSON.stringify(rerolled))), rerolled);
});

test('staging can combine copies, retain test gear and never award free sale gold', () => {
  let state = createPractice('연습-성급');
  const champion = 'DA_Gnar19';
  const stage = `stage:${champion}`;
  state = applyPractice(state, stage);
  state = applyPractice(state, 'equip:blueBuff:bench:0');
  state = applyPractice(state, stage);
  state = applyPractice(state, 'equip:deathblade:bench:1');
  state = applyPractice(state, stage);
  assert.equal(state.bench.filter(Boolean).length, 1);
  assert.equal(state.bench[0].stars, 2);
  assert.deepEqual(state.bench[0].items, ['blueBuff', 'deathblade']);
  for (let index = 0; index < 6; index++) state = applyPractice(state, stage);
  assert.equal(state.bench.filter(Boolean).length, 1);
  assert.equal(state.bench[0].stars, 3);
  const sold = applyPractice(state, 'sell:bench:0');
  assert.equal(sold.gold, state.gold);
  assert.equal(sold.pool[champion], state.pool[champion] + 9);
  assertPool(sold);
});

test('manual unlocks queue the next rightmost offer even below normal tier odds', () => {
  const unlocks = ECONOMY_CATALOG.filter(entry => entry.unlockable && entry.tier === 5).slice(0, 2);
  const initial = createPractice('연습-해금');
  const [first, second] = unlocks.map(({ id }) => id);
  let state = applyPractice(initial, `unlock:${first}`);
  state = applyPractice(state, `unlock:${second}`);
  assert.deepEqual(state.shop, initial.shop);
  state = applyPractice(applyPractice(state, 'toggleLock'), 'nextRound');
  assert.deepEqual(state.shop, initial.shop);
  state = restorePractice(JSON.parse(JSON.stringify(state)));
  state = applyPractice(state, 'reroll');
  assert.equal(state.shop.at(-1), first);
  assert.deepEqual(state.pendingUnlocks, [second]);
  assertPool(state);
  state = applyPractice(state, 'nextRound');
  assert.equal(state.shop.at(-1), second);
  assert.deepEqual(state.pendingUnlocks, []);
  assertPool(state);
});

test('older practice state restores without saved action history', () => {
  const state = createPractice('이전 저장본');
  delete state.pendingUnlocks;
  state.log = ['이전 행동'];
  const restored = restorePractice(state);
  assert.deepEqual(restored.pendingUnlocks, []);
  assert.equal(restored.log, undefined);
  assertPool(restored);
});

test('a specific gear slot can be filled, replaced and cleared without shifting other slots', () => {
  let state = applyPractice(createPractice('연습-장비'), 'stage:DA_Gnar19');
  state = applyPractice(state, 'equipSlot:bench:0:2:blueBuff');
  state = applyPractice(state, 'equipSlot:bench:0:0:deathblade');
  assert.deepEqual(state.bench[0].items, ['deathblade', null, 'blueBuff']);
  state = applyPractice(state, 'equipSlot:bench:0:2:ionicSpark');
  assert.deepEqual(restorePractice(JSON.parse(JSON.stringify(state))), state);
  state = applyPractice(state, 'equipSlot:bench:0:0:none');
  assert.deepEqual(state.bench[0].items, [null, null, 'ionicSpark']);
  assert.throws(() => applyPractice(state, 'equipSlot:bench:0:3:deathblade'), /사용할 수 없는/);
  assertPool(state);
});
