const MAX_TRIALS = 20_000;

function asInteger(value, label, minimum, maximum) {
  const parsed = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${label}에 ${minimum}~${maximum} 사이 정수를 입력하세요.`);
  }
  return parsed;
}

function optionalInteger(value, label, minimum, maximum) {
  return value == null || value === '' ? null : asInteger(value, label, minimum, maximum);
}

function normalizeInput(input, rules) {
  if (!input || !rules) throw new Error('실험 상태와 규칙을 입력하세요.');
  const maxLevel = asInteger(rules.maxLevel ?? 10, '최대 레벨', 1, 20);
  const level = asInteger(input.level, '현재 레벨', 1, maxLevel);
  const tier = asInteger(input.tier, '기물 등급', 1, 5);
  const targetLeft = asInteger(input.targetLeft, '목표 기물 사본', 0, 1000);
  const shopSlots = asInteger(rules.shopSlots, '상점 칸 수', 1, 20);
  const seed = String(input.seed ?? 'tft-economy');
  return {
    level, tier, targetLeft, shopSlots, maxLevel, seed,
    xp: asInteger(input.xp ?? 0, '현재 레벨에서 확보한 경험치', 0, 1000),
    gold: asInteger(input.gold, '현재 골드', 0, 1000),
    unitCost: asInteger(input.unitCost ?? tier, '목표 기물 가격', 1, 100),
    otherLeft: asInteger(input.otherLeft, '같은 등급의 다른 사본', 0, 10000),
    needed: asInteger(input.needed, '필요한 추가 사본', 1, 100),
    reserveGold: asInteger(input.reserveGold ?? 0, '유지할 골드', 0, 1000),
    trials: asInteger(input.trials ?? 2000, '시뮬레이션 횟수', 1, MAX_TRIALS),
    waitRounds: asInteger(input.waitRounds ?? 1, '대기 라운드', 0, 15),
    baseGold: optionalInteger(input.baseGold ?? rules.defaultIncome, '라운드당 골드 수입', 0, 100),
    startingOffers: asInteger(input.startingOffers ?? 0, '현재 상점의 목표 기물', 0, Math.min(targetLeft, shopSlots)),
    goalLevel: asInteger(input.goalLevel ?? Math.min(maxLevel, level + 1), '레벨업 목표', 1, maxLevel),
    rerollCost: asInteger(rules.rerollCost, '리롤 비용', 1, 100),
    interestStep: optionalInteger(rules.interestStep, '이자 간격', 1, 100),
    interestCap: optionalInteger(rules.interestCap, '이자 상한', 0, 100),
    passiveXp: optionalInteger(rules.passiveXp, '라운드당 경험치', 0, 100),
    xpPerBuy: optionalInteger(rules.xpPerBuy, '경험치 구매 단위', 1, 100),
    xpBuyCost: optionalInteger(rules.xpBuyCost, '경험치 구매 비용', 1, 100),
    oddsByLevel: rules.oddsByLevel,
    xpToNext: rules.xpToNext,
  };
}

function tierOdds(config, level) {
  const row = config.oddsByLevel?.[level];
  const value = Array.isArray(row) ? row[config.tier - 1] : row?.[config.tier];
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

function xpThreshold(config, level) {
  const value = config.xpToNext?.[level];
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function progress(config, level, xp) {
  while (level < config.maxLevel && xp > 0) {
    const next = xpThreshold(config, level);
    if (next == null) return null;
    if (xp < next) break;
    xp -= next;
    level += 1;
  }
  return { level, xp: level >= config.maxLevel ? 0 : xp };
}

function purchase(config, state, offers) {
  const affordable = Math.max(0, Math.floor((state.gold - config.reserveGold) / config.unitCost));
  const count = Math.min(offers, affordable, state.targetLeft, config.needed - state.purchased);
  state.targetLeft -= count;
  state.purchased += count;
  state.gold -= count * config.unitCost;
  state.spent += count * config.unitCost;
}

function startingState(config) {
  const state = {
    level: config.level, xp: config.xp, gold: config.gold, targetLeft: config.targetLeft,
    purchased: 0, spent: 0, rerolls: 0, freeShops: 0,
  };
  purchase(config, state, config.startingOffers);
  return state;
}

function makePlans(config, opening) {
  const immediate = { id: 'reroll-now', label: '즉시 리롤', steps: [] };
  const levelUp = { id: 'level-then-reroll', label: '레벨업 후 리롤', targetLevel: config.goalLevel, steps: [] };
  const wait = { id: 'wait-then-reroll', label: `${config.waitRounds}라운드 대기 후 리롤`, waitRounds: config.waitRounds, steps: [] };
  const plans = [immediate, levelUp, wait];
  if (opening.purchased >= config.needed || opening.targetLeft === 0) return plans;

  if (config.goalLevel <= config.level) {
    levelUp.reason = '현재 레벨보다 높은 목표 레벨을 선택하세요.';
  } else if (config.xpPerBuy == null || config.xpBuyCost == null) {
    levelUp.reason = '경험치 구매 단위나 비용이 미입력 상태입니다.';
  } else {
    let neededXp = -opening.xp;
    for (let level = config.level; level < config.goalLevel; level += 1) {
      const next = xpThreshold(config, level);
      if (next == null) {
        levelUp.reason = `레벨 ${level}에서 다음 레벨까지의 경험치가 미입력 상태입니다.`;
        break;
      }
      neededXp += next;
    }
    if (!levelUp.reason) {
      const bundles = Math.ceil(Math.max(0, neededXp) / config.xpPerBuy);
      const cost = bundles * config.xpBuyCost;
      const after = progress(config, opening.level, opening.xp + bundles * config.xpPerBuy);
      levelUp.xpCost = cost;
      if (opening.gold - cost < config.reserveGold) levelUp.reason = '보유 골드로 목표 레벨과 유지 골드를 함께 충족할 수 없습니다.';
      else if (!after) levelUp.reason = '레벨업 후 남은 경험치를 처리할 기준이 미입력 상태입니다.';
      else levelUp.steps.push({ type: 'level', ...after, cost });
    }
  }

  if (config.waitRounds > 0) {
    if (config.baseGold == null || config.interestStep == null || config.interestCap == null ||
        (config.passiveXp == null && opening.level < config.maxLevel)) {
      wait.reason = '대기 정책에 필요한 수입, 이자 또는 라운드 경험치가 미입력 상태입니다.';
    } else {
      let current = { level: opening.level, xp: opening.xp };
      for (let round = 0; round < config.waitRounds; round += 1) {
        current = progress(config, current.level, current.xp + (config.passiveXp ?? 0));
        if (!current) {
          wait.reason = '대기 중 경험치를 반영할 레벨 기준이 미입력 상태입니다.';
          break;
        }
        wait.steps.push({ type: 'wait', ...current });
      }
    }
  }

  for (const plan of plans) {
    if (plan.reason) continue;
    const levels = plan.steps.length ? plan.steps.map(step => step.level) : [opening.level];
    const unknown = levels.find(level => tierOdds(config, level) == null);
    if (unknown != null) plan.reason = `레벨 ${unknown}의 ${config.tier}등급 상점 확률이 미입력 상태입니다.`;
  }
  return plans;
}

function seedHash(seed) {
  let hash = 2166136261;
  for (const character of seed) hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  return hash >>> 0;
}

function rng(start) {
  let state = start;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// A shop temporarily reserves every offer. Purchases keep the copy out of the
// pool. The other offers return implicitly because the slot counters are local.
function drawOffers(config, state, random) {
  let target = state.targetLeft;
  let other = config.otherLeft;
  const chance = tierOdds(config, state.level) / 100;
  for (let slot = 0; slot < config.shopSlots; slot += 1) {
    const tierRoll = random();
    const copyRoll = random();
    if (tierRoll >= chance || target + other === 0) continue;
    if (copyRoll * (target + other) < target) target -= 1;
    else other -= 1;
  }
  return state.targetLeft - target;
}

function simulate(config, opening, plan, trialSeed) {
  const state = { ...opening };
  const random = rng(trialSeed);
  for (const step of plan.steps) {
    state.level = step.level;
    state.xp = step.xp;
    if (step.type === 'level') {
      state.gold -= step.cost;
      state.spent += step.cost;
    } else {
      state.gold += config.baseGold + Math.min(config.interestCap, Math.floor(state.gold / config.interestStep));
      state.freeShops += 1;
      if (state.purchased < config.needed && state.targetLeft > 0) purchase(config, state, drawOffers(config, state, random));
    }
  }
  while (state.purchased < config.needed && state.targetLeft > 0 && tierOdds(config, state.level) > 0 &&
         state.gold >= config.reserveGold + config.rerollCost + config.unitCost) {
    state.gold -= config.rerollCost;
    state.spent += config.rerollCost;
    state.rerolls += 1;
    purchase(config, state, drawOffers(config, state, random));
  }
  return state;
}

function summarize(config, opening, plan, baseSeed) {
  const { id, label, reason, targetLevel, xpCost, waitRounds } = plan;
  const summary = { id, label, available: !reason, targetLevel, xpCost, waitRounds };
  if (reason) return { ...summary, reason, trials: 0 };

  let successes = 0;
  let purchased = 0;
  let rerolls = 0;
  let spent = 0;
  let levels = 0;
  let freeShops = 0;
  let totalGold = 0;
  let successGold = 0;
  const gold = [];
  const counts = Array(config.needed + 1).fill(0);
  for (let trial = 0; trial < config.trials; trial += 1) {
    const state = simulate(config, opening, plan, (baseSeed + Math.imul(trial, 0x9e3779b9)) >>> 0);
    if (state.purchased === config.needed) {
      successes += 1;
      successGold += state.gold;
    }
    counts[state.purchased] += 1;
    purchased += state.purchased;
    rerolls += state.rerolls;
    spent += state.spent;
    levels += state.level;
    freeShops += state.freeShops;
    totalGold += state.gold;
    gold.push(state.gold);
  }
  const trials = config.trials;
  gold.sort((left, right) => left - right);
  const percentile = share => gold[Math.floor((trials - 1) * share)];
  return {
    ...summary,
    trials,
    successes,
    successRate: successes / trials,
    meanPurchased: purchased / trials,
    meanRerolls: rerolls / trials,
    meanGoldSpent: spent / trials,
    meanEndLevel: levels / trials,
    meanFreeShops: freeShops / trials,
    meanRemainingGold: totalGold / trials,
    meanGoldOnSuccess: successes ? successGold / successes : null,
    completionDistribution: counts.map((count, purchased) => ({ purchased, count, probability: count / trials })),
    goldPercentiles: { p10: percentile(0.1), p50: percentile(0.5), p90: percentile(0.9) },
  };
}

export function runEconomyComparison(input, rules) {
  const config = normalizeInput(input, rules);
  const currentThreshold = xpThreshold(config, config.level);
  if ((config.level >= config.maxLevel && config.xp > 0) ||
      (currentThreshold != null && config.xp >= currentThreshold)) {
    throw new Error('현재 레벨에서 확보한 경험치가 해당 레벨의 유효 범위를 벗어났습니다.');
  }
  const opening = startingState(config);
  const baseSeed = seedHash(config.seed);
  return {
    seed: config.seed,
    trials: config.trials,
    startingTierOdds: tierOdds(config, config.level),
    startingPurchases: opening.purchased,
    policies: makePlans(config, opening).map(plan => summarize(config, opening, plan, baseSeed)),
  };
}
