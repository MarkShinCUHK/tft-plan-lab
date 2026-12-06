import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareActions } from './analysis.js';
import { simulateCombat } from './combat.js';
import { CONFIG, ITEM_BY_ID, UNIT_BY_ID, UNITS } from './data.js';
import { GAME_RULES, advanceAuto, applyAction, boardCapacity, createGame, getActions } from './engine.js';

const playerSlots = (player) => [...player.board, ...player.bench].filter(Boolean);

function planning(seed = 'action-fixture') {
  const game = createGame(seed);
  return applyAction(game, getActions(game).find(({ id }) => id !== 'choose:cache-gold'));
}

test('draft, purchases, fielding, sales, XP, reroll and lock are real state changes', () => {
  const game = createGame('transactions');
  assert.throws(() => applyAction(game, 'buy:0'), /현재 상태/);
  assert.equal(game.phase, 'choice');
  assert.deepEqual(game, createGame('transactions'));
  let next = applyAction(game, getActions(game)[0]);
  const initial = structuredClone(next);
  const buy = getActions(next).find(({ type }) => type === 'buy');
  next = applyAction(next, buy);
  assert.equal(next.players[0].gold, initial.players[0].gold - buy.cost);
  assert.equal(next.shop[buy.index], null);
  assert.equal(playerSlots(next.players[0]).length, playerSlots(initial.players[0]).length + 1);
  assert.equal(initial.shop[buy.index], createGame('transactions').shop[buy.index]);
  const move = getActions(next).find(({ type, toZone }) => type === 'move' && toZone === 'board');
  const moved = applyAction(next, move);
  assert.ok(moved.players[0].board[move.toIndex]);
  const sale = getActions(moved).find(({ type }) => type === 'sell');
  const sold = applyAction(moved, sale);
  assert.equal(sold.players[0].gold, moved.players[0].gold + sale.gain);
  const xp = getActions(sold).find(({ type }) => type === 'buyXp');
  const trained = applyAction(sold, xp);
  assert.equal(trained.players[0].gold, sold.players[0].gold - CONFIG.xpCost);
  assert.ok(trained.players[0].level > sold.players[0].level || trained.players[0].xp > sold.players[0].xp);
  const rerolled = applyAction(trained, 'reroll');
  assert.equal(rerolled.players[0].gold, trained.players[0].gold - CONFIG.rerollCost);
  assert.equal(applyAction(rerolled, 'toggleLock').locked, true);
});

test('direct shop drops buy into a designated empty cell in one transaction', () => {
  const game = planning('direct-purchase');
  const before = structuredClone(game);
  const offer = getActions(game).find(({ type }) => type === 'buy');
  const target = game.players[0].board.findIndex(unit => unit === null);
  const id = 'buyTo:' + offer.index + ':board:' + target;
  const dropped = applyAction(game, id);
  assert.equal(dropped.players[0].board[target].unitId, game.shop[offer.index]);
  assert.equal(dropped.players[0].gold, game.players[0].gold - offer.cost);
  assert.equal(dropped.shop[offer.index], null);
  assert.deepEqual(game, before);
  validatePool(dropped);

  const second = getActions(dropped).find(({ type }) => type === 'buy');
  assert.throws(() => applyAction(dropped, 'buyTo:' + second.index + ':board:' + target), /현재 상태/);
});

test('crafting, equipment, removal and cloning change inventory and board together', () => {
  let game = planning();
  game.players[0].inventory = ['coil', 'plate', 'extractor', 'replicator'];
  const unitAction = getActions(game).find(({ type }) => type === 'sell');
  const { zone, index } = unitAction;
  game = applyAction(game, 'craft:0:1');
  assert.deepEqual(game.players[0].inventory, ['meshguard', 'extractor', 'replicator']);
  game = applyAction(game, ['equip', 0, zone, index].join(':'));
  assert.deepEqual(game.players[0][zone][index].items, ['meshguard']);
  game = applyAction(game, ['equip', 0, zone, index].join(':'));
  assert.deepEqual(game.players[0][zone][index].items, []);
  assert.deepEqual(game.players[0].inventory, ['replicator', 'meshguard']);
  const priorCount = playerSlots(game.players[0]).length;
  game = applyAction(game, ['equip', 0, zone, index].join(':'));
  assert.equal(game.players[0].inventory.includes('replicator'), false);
  assert.equal(playerSlots(game.players[0]).length, priorCount + 1);
});

function validatePool(game) {
  const locations = new Map(UNITS.map(({ id }) => [id, 0]));
  for (const id of game.shop.filter(Boolean)) locations.set(id, locations.get(id) + 1);
  for (const player of game.players) {
    assert.equal(player.board.length, CONFIG.columns * CONFIG.rows);
    assert.equal(player.bench.length, CONFIG.benchSize);
    assert.ok(player.board.filter(Boolean).length <= boardCapacity(player));
    for (const unit of playerSlots(player)) {
      assert.ok(UNIT_BY_ID[unit.unitId]);
      assert.ok(unit.items.length <= 3 && unit.items.every((item) => ITEM_BY_ID[item]));
      locations.set(unit.unitId, locations.get(unit.unitId) + 3 ** (unit.stars - 1));
    }
  }
  for (const unit of UNITS) {
    assert.ok(Number.isInteger(game.pool[unit.id]) && game.pool[unit.id] >= 0);
    assert.equal(game.pool[unit.id] + locations.get(unit.id), GAME_RULES.poolCopiesByCost[unit.cost]);
  }
}

test('32 seeded games complete all round types while conserving the shared pool', () => {
  const phases = new Set();
  const choices = new Set();
  for (let seed = 0; seed < 32; seed += 1) {
    let game = createGame('regression-' + seed);
    for (let step = 0; game.phase !== 'finished' && step < CONFIG.maxRounds * 5; step += 1) {
      validatePool(game);
      phases.add(game.phase);
      if (game.pending) choices.add(game.pending.kind);
      assert.ok(getActions(game, { basic: true }).length > 0);
      game = advanceAuto(game);
    }
    assert.equal(game.phase, 'finished');
    assert.ok(game.round <= CONFIG.maxRounds);
    assert.ok(Number.isInteger(game.result.placement) && game.result.placement >= 1 &&
      game.result.placement <= CONFIG.playerCount);
    assert.equal(getActions(game).length, 0);
    validatePool(game);
  }
  assert.deepEqual(phases, new Set(['choice', 'plan', 'combat']));
  assert.deepEqual(choices, new Set(['draft', 'augment', 'reward']));
});

test('combat replay is deterministic, valid and agrees with fast outcomes', () => {
  const makeSide = (name, id, stars) => ({
    name, augments: [],
    board: [{ id: name + '-0', unitId: id, stars, items: ['arcblade'] },
      ...Array(CONFIG.columns * CONFIG.rows - 1).fill(null)],
  });
  const left = makeSide('left', 'brass', 3);
  const right = makeSide('right', 'brass', 1);
  const replay = simulateCombat(left, right, 'mirror');
  assert.deepEqual(replay, simulateCombat(left, right, 'mirror'));
  assert.equal(replay.winner, 'left');
  assert.ok(replay.frames.length > 1);
  for (const frame of replay.frames) {
    const living = frame.units.filter(({ alive }) => alive);
    const cells = living.map(({ x, y }) => {
      assert.ok(x >= 0 && x < CONFIG.columns && y >= 0 && y < CONFIG.rows * 2);
      return x + ':' + y;
    });
    assert.equal(new Set(cells).size, cells.length);
  }
  const fast = simulateCombat(left, right, 'mirror', { record: false });
  assert.equal(fast.winner, replay.winner);
  assert.deepEqual(fast.survivors, replay.survivors);
  assert.equal(fast.frames.length, 0);
});

test('comparison evaluates selected alternatives on paired seeds without mutating the game', () => {
  const game = planning('paired-comparison');
  const original = structuredClone(game);
  const type = getActions(game).find(({ type }) => type === 'buy');
  const options = { trials: 2, actionIds: ['advance', type.id], objective: 'top4' };
  const result = compareActions(game, options);
  assert.deepEqual(game, original);
  assert.deepEqual(result, compareActions(game, options));
  assert.equal(result.length, 2);
  for (const row of result) {
    assert.equal(row.trials, 2);
    assert.ok(row.avgPlacement >= 1 && row.avgPlacement <= 8);
    assert.ok(row.firstRate >= 0 && row.firstRate <= row.top4Rate && row.top4Rate <= 1);
    assert.ok(row.nextHp >= 0 && row.nextGold >= 0);
  }
});
