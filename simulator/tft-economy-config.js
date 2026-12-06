import { ECONOMY_CATALOG, TFT_PATCH_DATA } from './tft-economy-catalog.js';
import { runEconomyComparison } from './tft-economy.js';

export const ECONOMY_RULE_REFERENCE = Object.freeze({
  catalog: ECONOMY_CATALOG,
  gamePatch: TFT_PATCH_DATA.gamePatch,
  odds: Object.freeze({
    7: [19, 30, 40, 10, 1],
    8: [15, 20, 32, 30, 3],
    9: [10, 17, 25, 33, 15],
  }),
  xp: Object.freeze({ 7: 60, 8: 64, 9: 64 }),
  sources: {
    patch: 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-19-1/',
    catalog: 'https://developer.riotgames.com/docs/tft#data-dragon',
    shopSeven: 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-17-1/',
    shopEight: 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-16-1/',
    xp: 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-18-2/',
  },
});

export function findEconomyChampion(label) {
  const text = typeof label === 'string' ? label.trim() : '';
  const byId = ECONOMY_CATALOG.find(champion => champion.id === text);
  if (byId) return byId;
  const byName = ECONOMY_CATALOG.filter(champion => champion.name === text);
  return byName.length === 1 ? byName[0] : null;
}

function requireNumber(value, min, max, label, allowDecimal = false) {
  if (!Number.isFinite(value) || (!allowDecimal && !Number.isInteger(value)) || value < min || value > max) {
    throw new Error(`${label}은 ${min}~${max} 범위에서 입력해 주세요.`);
  }
  return value;
}

// Exact probability of at least one copy in a fresh shop under the same
// conditional finite-pool model. The entries track paths with zero hits.
export function freshShopHitRate(targetLeft, otherLeft, tierPercent, shopSlots = 5) {
  const tierChance = tierPercent / 100;
  const miss = [1, ...Array(shopSlots).fill(0)];
  for (let slot = 0; slot < shopSlots; slot++) {
    for (let used = slot; used >= 0; used--) {
      const paths = miss[used];
      if (!paths) continue;
      const availableOthers = otherLeft - used;
      const total = targetLeft + availableOthers;
      if (total === 0) continue;
      miss[used] = paths * (1 - tierChance);
      if (availableOthers > 0) miss[used + 1] += paths * tierChance * availableOthers / total;
    }
  }
  return Math.max(0, Math.min(1, 1 - miss.reduce((sum, value) => sum + value, 0)));
}

export function economyRun(input) {
  const { level, tier } = input;
  requireNumber(level, 1, 10, '레벨');
  requireNumber(tier, 1, 5, '상점 등급');
  requireNumber(input.xp, 0, 999, '보유 경험치');
  if (typeof input.target !== 'string' || !input.target.trim()) throw new Error('목표 기물 이름을 입력해 주세요.');
  const champion = findEconomyChampion(input.target);
  if (champion?.unlockable && input.assumeUnlocked !== true) {
    throw new Error(`${champion.name}의 해금 보장 슬롯과 변동 가중치는 이 모델에 포함되지 않습니다. 해금 완료·일반 가중치 가정을 선택하면 계산할 수 있습니다.`);
  }
  if (champion && (champion.tier !== tier || champion.cost !== input.unitCost)) {
    throw new Error(`${champion.name}의 패치 ${TFT_PATCH_DATA.gamePatch} 상점 등급은 ${champion.tier}, 구매가는 ${champion.cost}골드입니다.`);
  }
  const currentOdds = requireNumber(input.oddsCurrent, 0, 100, '현재 레벨 확률', true);
  const oddsByLevel = { [level]: { [tier]: currentOdds } };
  const xpToNext = { ...ECONOMY_RULE_REFERENCE.xp };
  if (level < 10 && input.oddsNext != null) {
    oddsByLevel[level + 1] = { [tier]: requireNumber(input.oddsNext, 0, 100, '다음 레벨 확률', true) };
  }
  if (level < 10) {
    if (input.xpToNext == null) delete xpToNext[level];
    else xpToNext[level] = requireNumber(input.xpToNext, 1, 999, '다음 레벨 필요 경험치');
  }
  const rules = {
    oddsByLevel,
    xpToNext,
    shopSlots: 5,
    xpPerBuy: input.xpPerBuy,
    xpBuyCost: input.xpBuyCost,
    rerollCost: input.rerollCost,
    interestStep: input.interestStep,
    interestCap: input.interestCap,
    passiveXp: input.passiveXp,
    defaultIncome: input.baseGold,
  };
  const comparison = runEconomyComparison(input, rules);
  return {
    input: { ...input, target: input.target.trim() },
    champion,
    rules,
    freshShopHitRate: freshShopHitRate(Number(input.targetLeft), Number(input.otherLeft), currentOdds, rules.shopSlots),
    ...comparison,
  };
}

export function economyExport(run) {
  return {
    schema: 'tft-economy-comparison/1',
    input: run.input,
    champion: run.champion,
    rules: run.rules,
    sources: ECONOMY_RULE_REFERENCE.sources,
    result: {
      seed: run.seed, trials: run.trials, startingTierOdds: run.startingTierOdds,
      freshShopHitRate: run.freshShopHitRate, policies: run.policies,
    },
  };
}
