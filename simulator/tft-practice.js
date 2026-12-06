import { BOARD_ITEMS } from './tft-board-config.js';
import { ECONOMY_CATALOG } from './tft-economy-catalog.js';
import { ECONOMY_RULE_REFERENCE } from './tft-economy-config.js';

const CATALOG = Object.fromEntries(ECONOMY_CATALOG.map(record => [record.id, record]));
const BOARD_SIZE = 28;
const BENCH_SIZE = 8;
const SHOP_SIZE = 5;
const MAX_LEVEL = 10;
const ZONES = ['board', 'bench'];
const STARS = [1, 2, 3];

export const PRACTICE_RULES = Object.freeze({
  starterLevel: 2,
  starterGold: 5,
  rerollCost: 2,
  xpBuyCost: 4,
  xpPerBuy: 4,
  passiveXp: 2,
  baseIncome: 5,
  interestStep: 10,
  interestCap: 5,
  poolCopies: Object.freeze([30, 25, 18, 10, 9]),
  xpToNext: Object.freeze({ 1: 2, 2: 2, 3: 6, 4: 10, 5: 20, 6: 36, ...ECONOMY_RULE_REFERENCE.xp }),
  oddsByLevel: Object.freeze({
    1: [100, 0, 0, 0, 0],
    2: [100, 0, 0, 0, 0],
    3: [75, 25, 0, 0, 0],
    4: [55, 30, 15, 0, 0],
    5: [45, 33, 20, 2, 0],
    6: [30, 40, 25, 5, 0],
    ...ECONOMY_RULE_REFERENCE.odds,
    10: [5, 10, 20, 40, 25],
  }),
});

function integer(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function readRules(overrides) {
  const rules = {
    ...PRACTICE_RULES,
    ...overrides,
    xpToNext: { ...PRACTICE_RULES.xpToNext, ...overrides?.xpToNext },
    oddsByLevel: { ...PRACTICE_RULES.oddsByLevel, ...overrides?.oddsByLevel },
  };
  const bounds = {
    starterLevel: [1, MAX_LEVEL], starterGold: [0, 1_000],
    rerollCost: [1, 100], xpBuyCost: [1, 100], xpPerBuy: [1, 100],
    passiveXp: [0, 100], baseIncome: [0, 100], interestStep: [1, 100], interestCap: [0, 100],
  };
  for (const [field, [min, max]] of Object.entries(bounds)) {
    if (!integer(rules[field], min, max)) throw new Error('연습 경제 규칙의 입력 범위를 확인하세요.');
  }
  if (!Array.isArray(rules.poolCopies) || rules.poolCopies.length !== 5 ||
    rules.poolCopies.some(value => !integer(value, 1, 500))) {
    throw new Error('상점 등급별 공유 풀 수량 5개를 정수로 입력하세요.');
  }
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const rates = rules.oddsByLevel[level];
    if (!Array.isArray(rates) || rates.length !== 5 || rates.some(rate => !Number.isFinite(rate) || rate < 0) ||
      Math.abs(rates.reduce((sum, rate) => sum + rate, 0) - 100) > 0.0001) {
      throw new Error(`레벨 ${level}의 상점 확률 합계가 100%가 되어야 합니다.`);
    }
    if (level < MAX_LEVEL && !integer(rules.xpToNext[level], 1, 999)) {
      throw new Error(`레벨 ${level}의 다음 레벨 필요 XP를 확인하세요.`);
    }
  }
  return structuredClone(rules);
}

function copiesAt(stars) {
  return 3 ** (stars - 1);
}

function seedNumber(value) {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  return hash >>> 0;
}

function random(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let value = state.rng;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

function tierFor(state) {
  let sample = random(state) * 100;
  const rates = state.rules.oddsByLevel[state.level];
  for (let tier = 1; tier <= rates.length; tier++) {
    sample -= rates[tier - 1];
    if (sample < 0) return tier;
  }
  return rates.length;
}

function availableForShop(state, tier) {
  return ECONOMY_CATALOG.filter(entry =>
    entry.tier === tier && state.pool[entry.id] > 0 &&
    (!entry.unlockable || (state.unlocked.includes(entry.id) && !state.pendingUnlocks.includes(entry.id))));
}

function draw(state) {
  const tier = tierFor(state);
  const choices = availableForShop(state, tier);
  const totalCopies = choices.reduce((sum, entry) => sum + state.pool[entry.id], 0);
  let sample = random(state) * totalCopies;
  for (const entry of choices) {
    sample -= state.pool[entry.id];
    if (sample < 0) {
      state.pool[entry.id]--;
      return entry.id;
    }
  }
  return null;
}

function refreshShop(state) {
  for (const entry of state.shop) if (entry) state.pool[entry]++;
  const pending = state.pendingUnlocks.findIndex(id => state.pool[id] > 0);
  state.shop = Array.from({ length: pending < 0 ? SHOP_SIZE : SHOP_SIZE - 1 }, () => draw(state));
  if (pending >= 0) {
    const [championId] = state.pendingUnlocks.splice(pending, 1);
    state.pool[championId]--;
    state.shop.push(championId);
  }
}

function progress(state, amount) {
  state.xp += amount;
  while (state.level < MAX_LEVEL && state.xp >= state.rules.xpToNext[state.level]) {
    state.xp -= state.rules.xpToNext[state.level];
    state.level++;
  }
  if (state.level === MAX_LEVEL) state.xp = 0;
}

export function practiceRoundLabel(round) {
  return `연습 ${round}라운드`;
}

export function createPractice(seed = '초반-연습', overrides = {}) {
  const rules = readRules(overrides);
  const label = String(seed).trim() || '초반-연습';
  const state = {
    version: 1, seed: label, rng: seedNumber(label), serial: 0, rules,
    round: 1, level: rules.starterLevel, xp: 0, gold: rules.starterGold,
    shop: Array(SHOP_SIZE).fill(null), locked: false,
    board: Array(BOARD_SIZE).fill(null), bench: Array(BENCH_SIZE).fill(null),
    pool: Object.fromEntries(ECONOMY_CATALOG.map(entry => [entry.id, rules.poolCopies[entry.tier - 1]])),
    unlocked: [], pendingUnlocks: [],
  };
  refreshShop(state);
  return state;
}

function availableSlots(state) {
  return ZONES.flatMap(zone => state[zone].flatMap((unit, index) => unit ? [{ zone, index, unit }] : []));
}

function boardCount(state) {
  return state.board.filter(Boolean).length;
}

function mergeCandidates(state, championId, stars, excludeId = null) {
  return availableSlots(state).filter(slot => slot.unit.id !== excludeId &&
    slot.unit.championId === championId && slot.unit.stars === stars);
}

function canReceive(state, championId) {
  return state.bench.includes(null) || mergeCandidates(state, championId, 1).length >= 2;
}

function receive(state, championId, paid, placement = null) {
  const same = mergeCandidates(state, championId, 1);
  const unit = { id: `practice-${++state.serial}`, championId, stars: 1, paid, items: [] };
  if (same.length >= 2) {
    const [keep, take] = same;
    state[take.zone][take.index] = null;
    combine(state, keep, [take.unit, unit]);
    return;
  }
  const destination = placement ?? { zone: 'bench', index: state.bench.indexOf(null) };
  state[destination.zone][destination.index] = unit;
}

function openItemSlot(items) {
  for (let index = 0; index < 3; index++) if (!items[index]) return index;
  return -1;
}

function putItem(items, index, itemId) {
  while (items.length <= index) items.push(null);
  items[index] = itemId;
  while (items.at(-1) === null) items.pop();
}

function combine(state, keep, consumed) {
  const survivor = keep.unit;
  survivor.stars++;
  let overflow = false;
  for (const unit of consumed) {
    survivor.paid += unit.paid;
    for (const item of unit.items.filter(Boolean)) {
      const open = openItemSlot(survivor.items);
      if (open === -1) overflow = true;
      else putItem(survivor.items, open, item);
    }
  }
  state.lastAction = `${CATALOG[survivor.championId].name} ${survivor.stars}성${overflow ? ' · 초과 장비는 장비 목록에서 선택하세요.' : ''}`;
  if (survivor.stars >= 3) return;
  const group = mergeCandidates(state, survivor.championId, survivor.stars);
  if (group.length < 3) return;
  const [nextLocation, ...melted] = group.slice(0, 3);
  for (const { zone, index } of melted) state[zone][index] = null;
  combine(state, nextLocation, melted.map(({ unit }) => unit));
}

function slotLabel(zone, index) {
  if (zone === 'bench') return `대기석 ${index + 1}`;
  return `보드 ${Math.floor(index / 7) + 1}행 ${index % 7 + 1}열`;
}

function action(id, type, label, details = {}) {
  return { id, type, label, ...details };
}

export function practiceActions(state) {
  const choices = [
    action('toggleLock', 'toggleLock', state.locked ? '잠금 해제' : '상점 잠금'),
    action('nextRound', 'nextRound', '다음 연습 라운드'),
  ];
  if (state.gold >= state.rules.rerollCost) choices.push(action('reroll', 'reroll', '상점 리롤'));
  if (state.level < MAX_LEVEL && state.gold >= state.rules.xpBuyCost) choices.push(action('buyXp', 'buyXp', '경험치 구매'));
  const space = boardCount(state) < state.level;
  for (const [index, championId] of state.shop.entries()) {
    if (!championId) continue;
    const champion = CATALOG[championId];
    if (state.gold < champion.cost) continue;
    if (canReceive(state, championId)) choices.push(action(`buy:${index}`, 'buy', `${champion.name} 구매`, { championId, index }));
    for (const zone of ZONES) {
      if (zone === 'board' && !space) continue;
      state[zone].forEach((unit, toIndex) => {
        if (unit) return;
        choices.push(action(`buyTo:${index}:${zone}:${toIndex}`, 'buyTo', `${champion.name} 구매 → ${slotLabel(zone, toIndex)}`,
          { championId, index, zone, toIndex }));
      });
    }
  }
  for (const champion of ECONOMY_CATALOG) {
    if (champion.unlockable && !state.unlocked.includes(champion.id)) {
      choices.push(action(`unlock:${champion.id}`, 'unlock', `${champion.name} 상점에 허용`, { championId: champion.id }));
    }
    if (state.pool[champion.id] > 0 && canReceive(state, champion.id)) {
      choices.push(action(`stage:${champion.id}`, 'stage', `${champion.name} 연습 배치 준비`, { championId: champion.id }));
    }
  }
  for (const { zone, index, unit } of availableSlots(state)) {
    choices.push(action(`sell:${zone}:${index}`, 'sell', `판매 +${unit.paid}G`, { zone, index }));
    for (const toZone of ZONES) {
      state[toZone].forEach((occupant, toIndex) => {
        if ((zone === toZone && index === toIndex) || (zone === 'bench' && toZone === 'board' && !occupant && !space)) return;
        choices.push(action(`move:${zone}:${index}:${toZone}:${toIndex}`, 'move', slotLabel(toZone, toIndex),
          { zone, index, toZone, toIndex }));
      });
    }
    const freeItemIndex = openItemSlot(unit.items);
    if (freeItemIndex !== -1) {
      for (const [itemId, item] of Object.entries(BOARD_ITEMS)) {
        choices.push(action(`equip:${itemId}:${zone}:${index}`, 'equip', `${item.name} 장착`,
          { itemId, zone, index, itemIndex: freeItemIndex }));
      }
    }
    unit.items.forEach((itemId, itemIndex) => {
      if (!itemId) return;
      choices.push(action(`unequip:${zone}:${index}:${itemIndex}`, 'unequip', `${BOARD_ITEMS[itemId].name} 해제`,
        { zone, index, itemIndex }));
    });
    for (let itemIndex = 0; itemIndex < 3; itemIndex++) {
      const current = unit.items[itemIndex] ?? null;
      if (current) choices.push(action(`equipSlot:${zone}:${index}:${itemIndex}:none`, 'equipSlot',
        `${BOARD_ITEMS[current].name} 해제`, { itemId: null, zone, index, itemIndex }));
      for (const [itemId, item] of Object.entries(BOARD_ITEMS)) {
        if (itemId !== current) choices.push(action(`equipSlot:${zone}:${index}:${itemIndex}:${itemId}`, 'equipSlot',
          `${item.name} 장착`, { itemId, zone, index, itemIndex }));
      }
    }
  }
  return choices;
}

export function applyPractice(state, actionOrId) {
  const id = typeof actionOrId === 'string' ? actionOrId : actionOrId?.id;
  const selected = practiceActions(state).find(candidate => candidate.id === id);
  if (!selected) throw new Error('현재 연습 상태에서 사용할 수 없는 행동입니다.');
  const next = structuredClone(state);
  next.lastAction = selected.label;
  const { type, index, championId, zone, toZone, toIndex, itemId, itemIndex } = selected;
  switch (type) {
    case 'buy':
    case 'buyTo': {
      const cost = CATALOG[championId].cost;
      next.gold -= cost;
      next.shop[index] = null;
      receive(next, championId, cost, zone ? { zone, index: toIndex } : null);
      break;
    }
    case 'stage':
      next.pool[championId]--;
      receive(next, championId, 0);
      break;
    case 'sell': {
      const unit = next[zone][index];
      next.gold += unit.paid;
      next.pool[unit.championId] += copiesAt(unit.stars);
      next[zone][index] = null;
      break;
    }
    case 'move':
      [next[zone][index], next[toZone][toIndex]] = [next[toZone][toIndex], next[zone][index]];
      break;
    case 'equip':
    case 'equipSlot':
      putItem(next[zone][index].items, itemIndex, itemId);
      break;
    case 'unequip':
      putItem(next[zone][index].items, itemIndex, null);
      break;
    case 'unlock':
      next.unlocked.push(championId);
      next.pendingUnlocks.push(championId);
      break;
    case 'reroll':
      next.gold -= next.rules.rerollCost;
      next.locked = false;
      refreshShop(next);
      break;
    case 'toggleLock':
      next.locked = !next.locked;
      break;
    case 'buyXp':
      next.gold -= next.rules.xpBuyCost;
      progress(next, next.rules.xpPerBuy);
      break;
    case 'nextRound':
      next.round++;
      next.gold += next.rules.baseIncome + Math.min(next.rules.interestCap, Math.floor(next.gold / next.rules.interestStep));
      progress(next, next.rules.passiveXp);
      if (!next.locked) refreshShop(next);
      next.locked = false;
      break;
    default:
      throw new Error('지원하지 않는 연습 행동입니다.');
  }
  return next;
}

export function restorePractice(value) {
  if (!value || value.version !== 1 || typeof value.seed !== 'string' || !value.seed ||
    !integer(value.rng, 0, 0xFFFFFFFF) || !integer(value.serial, 0, Number.MAX_SAFE_INTEGER) ||
    !integer(value.round, 1, Number.MAX_SAFE_INTEGER) || !integer(value.gold, 0, Number.MAX_SAFE_INTEGER) ||
    !integer(value.level, 1, MAX_LEVEL) || typeof value.locked !== 'boolean' ||
    !Array.isArray(value.shop) || value.shop.length !== SHOP_SIZE ||
    !Array.isArray(value.board) || value.board.length !== BOARD_SIZE ||
    !Array.isArray(value.bench) || value.bench.length !== BENCH_SIZE ||
    !Array.isArray(value.unlocked) || value.unlocked.some(id => !Object.hasOwn(CATALOG, id) || !CATALOG[id].unlockable)) {
    throw new Error('저장된 연습 상태를 읽을 수 없습니다.');
  }
  const rules = readRules(value.rules);
  const pendingUnlocks = value.pendingUnlocks === undefined ? [] : value.pendingUnlocks;
  if (!Array.isArray(pendingUnlocks) || new Set(pendingUnlocks).size !== pendingUnlocks.length ||
    pendingUnlocks.some(id => !value.unlocked.includes(id))) {
    throw new Error('저장한 해금 대기 상태가 유효하지 않습니다.');
  }
  if (!integer(value.xp, 0, value.level === MAX_LEVEL ? 0 : rules.xpToNext[value.level] - 1)) {
    throw new Error('저장된 연습 경험치가 유효하지 않습니다.');
  }
  const pool = Object.fromEntries(ECONOMY_CATALOG.map(entry => [entry.id, rules.poolCopies[entry.tier - 1]]));
  const ids = new Set();
  if ([...value.board, ...value.bench].some(slot => slot !== null && (!slot || typeof slot !== 'object'))) {
    throw new Error('저장된 보드의 빈 칸 표시가 유효하지 않습니다.');
  }
  for (const id of value.shop) {
    if (id === null) continue;
    if (!Object.hasOwn(pool, id)) throw new Error('저장된 상점 기물이 유효하지 않습니다.');
    pool[id]--;
  }
  for (const { unit } of availableSlots(value)) {
    if (!Object.hasOwn(pool, unit.championId) || !STARS.includes(unit.stars) ||
      typeof unit.id !== 'string' || !/^practice-[0-9]+$/.test(unit.id) || ids.has(unit.id) ||
      Number(unit.id.slice(9)) > value.serial || !integer(unit.paid, 0, CATALOG[unit.championId].cost * copiesAt(unit.stars)) ||
      !Array.isArray(unit.items) || unit.items.length > 3 ||
      unit.items.some(itemId => itemId !== null && !Object.hasOwn(BOARD_ITEMS, itemId))) {
      throw new Error('저장된 보드의 기물 또는 장비가 유효하지 않습니다.');
    }
    ids.add(unit.id);
    pool[unit.championId] -= copiesAt(unit.stars);
  }
  if (boardCount(value) > value.level || Object.values(pool).some(count => count < 0)) {
    throw new Error('저장된 배치 상한이나 공유 풀 수량이 유효하지 않습니다.');
  }
  const restored = structuredClone(value);
  delete restored.log;
  return { ...restored, rules, pool, pendingUnlocks: [...pendingUnlocks] };
}
