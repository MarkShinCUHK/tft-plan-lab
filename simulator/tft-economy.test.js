import test from 'node:test';
import assert from 'node:assert/strict';
import { runEconomyComparison } from './tft-economy.js';
import { economyRun, findEconomyChampion, freshShopHitRate } from './tft-economy-config.js';
import { DEFAULT_ECON_INPUT } from './tft-economy-ui.js';

const simulatedRules = {
  oddsByLevel: { 7: [0, 0, 100, 0, 0], 8: [0, 0, 100, 0, 0] },
  xpToNext: { 7: 12, 8: 24 },
  xpPerBuy: 4,
  xpBuyCost: 4,
  passiveXp: 2,
  rerollCost: 2,
  shopSlots: 5,
  interestStep: 10,
  interestCap: 5,
  defaultIncome: 5,
};

const scenario = {
  level: 7, xp: 8, gold: 20, tier: 3, targetLeft: 3, otherLeft: 0,
  needed: 2, reserveGold: 0, trials: 20, seed: 'fixed-seed', startingOffers: 0,
};

test('fresh-shop probability accounts for within-shop depletion', () => {
  assert.equal(freshShopHitRate(1, 1, 100, 2), 1);
  assert.equal(freshShopHitRate(1, 1, 50, 2), 0.5);
  assert.equal(freshShopHitRate(1, 3, 50, 1), 0.125);
  assert.equal(freshShopHitRate(0, 0, 100), 0);
});

test('19.1 example uses official champion tier and protects unlock approximations', () => {
  assert.deepEqual(findEconomyChampion('진'), {
    id: 'DA_Jhin19', name: '진', tier: 4, cost: 4, unlockable: false,
  });
  assert.equal(findEconomyChampion('스미치').tier, 5);
  assert.equal(findEconomyChampion('스미치').cost, 7);
  const sample = economyRun(DEFAULT_ECON_INPUT);
  assert.equal(sample.rules.xpToNext[7], 60);
  assert.deepEqual(sample.policies.map(policy => policy.successes), [1636, 2801, 2139]);
  assert.throws(() => economyRun({ ...DEFAULT_ECON_INPUT, target: '베인' }), /해금/);
});

function strategies(input = {}, rules = simulatedRules) {
  return runEconomyComparison({ ...scenario, ...input }, rules).policies;
}

test('branches purchase target copies, buying XP or earning a free shop only when specified', () => {
  const [now, levelUp, wait] = strategies();
  assert.equal(now.successRate, 1);
  assert.equal(now.meanRerolls, 1);
  assert.equal(now.meanRemainingGold, 12);
  assert.equal(levelUp.meanRemainingGold, 8);
  assert.equal(levelUp.meanEndLevel, 8);
  assert.equal(levelUp.xpCost, 4);
  assert.equal(wait.meanRemainingGold, 21);
  assert.equal(wait.meanRerolls, 0);
  assert.equal(wait.meanFreeShops, 1);
});

test('finite copy counts and spending floors constrain purchase and reroll outcomes', () => {
  const [limited] = strategies({ gold: 50, targetLeft: 1, needed: 2 });
  assert.equal(limited.successRate, 0);
  assert.equal(limited.meanPurchased, 1);
  assert.equal(limited.meanRerolls, 1);
  assert.equal(limited.meanRemainingGold, 45);
  assert.deepEqual(limited.completionDistribution.map(bucket => bucket.count), [0, 20, 0]);

  const [reserved] = strategies({ reserveGold: 15, needed: 2 });
  assert.equal(reserved.meanRemainingGold, 15);
  assert.equal(reserved.meanPurchased, 1);
  assert.equal(reserved.meanRerolls, 1);

  const [insufficient] = strategies({ gold: 4 });
  assert.equal(insufficient.meanRerolls, 0);
  assert.equal(insufficient.meanRemainingGold, 4);
});

test('known offers are purchased before the strategies branch and from the same pool', () => {
  const done = runEconomyComparison({ ...scenario, startingOffers: 2 }, simulatedRules);
  assert.equal(done.startingPurchases, 2);
  for (const plan of done.policies) {
    assert.equal(plan.meanRemainingGold, 14);
    assert.equal(plan.meanRerolls, 0);
    assert.equal(plan.successRate, 1);
  }
});

test('unknown rules and unaffordable XP disable only dependent policies', () => {
  const [immediate, unsupported] = strategies({}, { ...simulatedRules, oddsByLevel: { 7: [0, 0, 100, 0, 0] } });
  assert.equal(immediate.available, true);
  assert.equal(unsupported.available, false);
  assert.match(unsupported.reason, /레벨 8/);
  const [now, tooExpensive, waiting] = strategies({ reserveGold: 18 });
  assert.equal(now.available, true);
  assert.equal(tooExpensive.available, false);
  assert.match(tooExpensive.reason, /골드/);
  assert.equal(waiting.available, true);
});

test('wait includes capped interest and can level up through passive experience', () => {
  const [, , waiting] = strategies({ gold: 75, xp: 10, waitRounds: 2 }, {
    ...simulatedRules, oddsByLevel: { 7: [0, 0, 100, 0, 0], 8: [0, 0, 0, 0, 0] },
  });
  assert.equal(waiting.meanEndLevel, 8);
  assert.equal(waiting.meanRemainingGold, 95);
  assert.equal(waiting.meanRerolls, 0);
  assert.equal(waiting.successRate, 0);
});

test('same seed is reproducible and zero types cannot appear', () => {
  const input = { ...scenario, targetLeft: 9, otherLeft: 62, trials: 1000 };
  const result = runEconomyComparison(input, simulatedRules);
  assert.deepEqual(result, runEconomyComparison(input, simulatedRules));
  assert.ok(result.policies[0].successRate > 0 && result.policies[0].successRate < 1);
  const [none] = strategies({}, { ...simulatedRules, oddsByLevel: { 7: [100, 0, 0, 0, 0] } });
  assert.equal(none.meanPurchased, 0);
  assert.equal(none.meanRerolls, 0);
});

test('weighted selection for a one-slot, one-reroll trial reflects both tier odds and the pool', () => {
  const [strategy] = strategies({
    needed: 1, targetLeft: 1, otherLeft: 1, gold: 5, trials: 10000,
  }, { ...simulatedRules, shopSlots: 1, oddsByLevel: { 7: [50, 0, 50, 0, 0] } });
  assert.ok(Math.abs(strategy.successRate - 0.25) < 0.025);
});

test('invalid inputs fail clearly', () => {
  assert.throws(() => strategies({ xp: 12 }), /경험치/);
  assert.throws(() => strategies({ startingOffers: 4 }), /현재 상점/);
  assert.throws(() => strategies({ trials: 0 }), /횟수/);
  assert.throws(() => strategies({ gold: -1 }), /현재 골드/);
});
