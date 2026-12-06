import {
  AUGMENTS, AUGMENT_BY_ID, COMPONENT_IDS, CONFIG, ITEMS, ITEM_BY_ID, RECIPES,
  TRAITS, UNITS, UNIT_BY_ID,
} from './data.js';
import { simulateCombat } from './combat.js';

const BOARD_SIZE = CONFIG.columns * CONFIG.rows;
const XP_THRESHOLDS = [0, 0, 0, 7, 12, 18, 27, 38, 52];
const COPIES = [0, 25, 20, 16, 11, 9];
const ODDS = [
  [], [100], [82, 18], [70, 26, 4], [55, 34, 11], [40, 35, 23, 2],
  [27, 39, 27, 7], [18, 28, 34, 17, 3], [12, 21, 31, 28, 8],
  [8, 15, 27, 34, 16],
];
const AUGMENT_ROUNDS = new Set([4, 12, 21]);
const DRAFT_ROUNDS = new Set([1, 8, 17, 26]);
const BOT_NAMES = ['유리항', '은별', '도깨비불', '푸른못', '서리꽃', '노을탑', '흑조'];
const UNIT_COST = Object.fromEntries(UNITS.map(unit => [unit.id, unit.cost]));

export const GAME_RULES = Object.freeze({
  ...CONFIG,
  xpThresholds: [...XP_THRESHOLDS],
  shopOdds: ODDS.map(row => [...row]),
  augmentRounds: [...AUGMENT_ROUNDS],
  draftRounds: [...DRAFT_ROUNDS],
  poolCopiesByCost: [...COPIES],
});

function seedNumber(seed) {
  let hash = 2166136261;
  for (const char of String(seed)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return hash >>> 0;
}

function random(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let value = state.rng;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

function sample(state, values) {
  return values[Math.floor(random(state) * values.length)];
}

function shuffle(state, values) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random(state) * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function note(state, text) {
  state.log.push(text);
  if (state.log.length > 90) state.log.shift();
}

function augmentValue(player, field) {
  return player.augments.reduce((sum, id) => sum + (AUGMENT_BY_ID[id]?.[field] ?? 0), 0);
}

export function boardCapacity(player) {
  return Math.min(BOARD_SIZE, player.level + augmentValue(player, 'boardSlots'));
}

export function roundInfo(state) {
  const { round } = state;
  const stage = round <= 3 ? 1 : 2 + Math.floor((round - 4) / 5);
  const step = round <= 3 ? round : 1 + ((round - 4) % 5);
  return { stage, step, label: `${stage}-${step}`, kind: stage === 1 || step === 5 ? 'pve' : 'pvp' };
}

export function roundLabel(state) {
  return roundInfo(state).label;
}

function occupied(player) {
  return player.board.filter(Boolean).length;
}

function owned(player) {
  return [...player.board, ...player.bench].filter(Boolean);
}

function slots(player) {
  return ['board', 'bench'].flatMap(zone => player[zone].flatMap((unit, index) =>
    unit ? [{ zone, index, unit }] : []));
}

function grantXp(player, amount) {
  if (player.level >= CONFIG.maxLevel) return;
  player.xp += amount;
  while (player.level < CONFIG.maxLevel && player.xp >= XP_THRESHOLDS[player.level]) {
    player.xp -= XP_THRESHOLDS[player.level];
    player.level += 1;
  }
  if (player.level === CONFIG.maxLevel) player.xp = 0;
}

function take(state, id) {
  if (!id || state.pool[id] < 1) return false;
  state.pool[id] -= 1;
  return true;
}

function release(state, id, count = 1) {
  if (id) state.pool[id] += count;
}

function sampleByCopies(state, eligible) {
  const weight = eligible.reduce((sum, unit) => sum + state.pool[unit.id], 0);
  if (!weight) return null;
  let ticket = random(state) * weight;
  for (const unit of eligible) {
    ticket -= state.pool[unit.id];
    if (ticket < 0) return unit.id;
  }
  return null;
}

function drawUnit(state, level) {
  let ticket = random(state) * 100;
  const weights = ODDS[level];
  const tier = weights.findIndex(weight => (ticket -= weight) < 0) + 1;
  const atTier = UNITS.filter(unit => unit.cost === tier);
  return sampleByCopies(state, atTier) ?? sampleByCopies(state, UNITS.filter(unit => unit.cost <= Math.max(1, tier)));
}

function rollShop(state, player, previous = []) {
  for (const id of previous) release(state, id);
  return Array.from({ length: CONFIG.shopSize }, () => {
    const id = drawUnit(state, player.level);
    return take(state, id) ? id : null;
  });
}

function purchaseCost(player, id) {
  return Math.max(1, UNIT_COST[id] - augmentValue(player, 'shopDiscount'));
}

function willMerge(player, id) {
  return owned(player).filter(unit => unit.unitId === id && unit.stars === 1).length >= 2;
}

function canReceive(player, id) {
  return player.bench.includes(null) ||
    (occupied(player) < boardCapacity(player) && player.board.includes(null)) ||
    willMerge(player, id);
}

function mergeExtraItems(player, destination, source) {
  for (const id of source) {
    if (!canAttach(destination, id)) player.inventory.push(id);
    else attach(destination, id);
  }
}

function receive(state, player, id, target) {
  const benchIndex = player.bench.indexOf(null);
  const incoming = { id: `u${state.nextUnit++}`, unitId: id, stars: 1, items: [] };
  const firstStar = slots(player).filter(slot => slot.unit.unitId === id && slot.unit.stars === 1);
  if (firstStar.length >= 2) {
    const [destination, source] = firstStar;
    destination.unit.stars += 1;
    mergeExtraItems(player, destination.unit, source.unit.items);
    player[source.zone][source.index] = null;
    const secondStar = slots(player).filter(slot => slot.unit.unitId === id && slot.unit.stars === 2);
    if (secondStar.length >= 3) {
      const [keeper, ...merged] = secondStar.slice(0, 3);
      keeper.unit.stars += 1;
      for (const slot of merged) {
        mergeExtraItems(player, keeper.unit, slot.unit.items);
        player[slot.zone][slot.index] = null;
      }
      return 3;
    }
    return 2;
  }
  if (target) player[target.zone][target.index] = incoming;
  else if (benchIndex >= 0) player.bench[benchIndex] = incoming;
  else player.board[player.board.indexOf(null)] = incoming;
  return 1;
}

function canBuy(player, shop, index) {
  const id = shop[index];
  return id && player.gold >= purchaseCost(player, id) && canReceive(player, id);
}

function buy(state, player, shop, index, target) {
  const id = shop[index];
  player.gold -= purchaseCost(player, id);
  shop[index] = null;
  return receive(state, player, id, target);
}

function sellPrice(unit) {
  const cost = UNIT_COST[unit.unitId];
  if (unit.stars === 1) return cost;
  return Math.max(cost, 3 ** (unit.stars - 1) * cost - (unit.stars - 1));
}

function recipe(first, second) {
  return RECIPES[[first, second].sort().join('+')];
}

function combinationSlot(unit, item) {
  return ITEM_BY_ID[item]?.kind === 'component'
    ? unit.items.findIndex(existing => recipe(existing, item))
    : -1;
}

function canAttach(unit, id) {
  const item = ITEM_BY_ID[id];
  if (!item || item.kind === 'consumable') return false;
  if (item.unique && unit.items.includes(id)) return false;
  return unit.items.length < 3 || combinationSlot(unit, id) >= 0;
}

function attach(unit, id) {
  const index = combinationSlot(unit, id);
  if (index === -1) unit.items.push(id);
  else unit.items[index] = recipe(unit.items[index], id);
}

function canUse(state, player, unit, id) {
  const item = ITEM_BY_ID[id];
  if (item.kind !== 'consumable') return canAttach(unit, id);
  switch (item.consumable) {
    case 'remove': return unit.items.length > 0;
    case 'reforge': return unit.items.some(id => reforgeOptions(id).length);
    case 'clone': return state.pool[unit.unitId] > 0 && canReceive(player, unit.unitId);
    default: return false;
  }
}

function reforgeOptions(id) {
  const item = ITEM_BY_ID[id];
  return ITEMS.filter(other => other.kind === item.kind && other.id !== id);
}

function useItem(state, player, unit, index) {
  const [id] = player.inventory.splice(index, 1);
  switch (ITEM_BY_ID[id].consumable) {
    case 'remove':
      player.inventory.push(...unit.items);
      unit.items = [];
      break;
    case 'reforge':
      unit.items = unit.items.map(id => sample(state, reforgeOptions(id))?.id ?? id);
      break;
    case 'clone':
      take(state, unit.unitId);
      receive(state, player, unit.unitId);
      break;
    default:
      attach(unit, id);
  }
}

function unitPower(unit) {
  return (7 + 2.9 * UNIT_COST[unit.unitId]) * (1 + (unit.stars - 1) * 0.77) +
    unit.items.reduce((sum, id) => sum + (ITEM_BY_ID[id]?.kind === 'component' ? 1.2 : 3.6), 0);
}

function front(unit) {
  const { role, range } = UNIT_BY_ID[unit.unitId];
  return role === '전방' || role === '돌격' || range === 1;
}

function recommendedBoard(player) {
  const units = owned(player);
  const selected = [];
  const counts = {};
  while (selected.length < boardCapacity(player) && units.length) {
    let winner = 0;
    let bestScore = -Infinity;
    units.forEach((unit, index) => {
      const duplicate = selected.some(other => other.unitId === unit.unitId);
      const traitBonus = duplicate ? 0 : UNIT_BY_ID[unit.unitId].traits.reduce((sum, key) => {
        const next = (counts[key] ?? 0) + 1;
        const trait = TRAITS[key];
        const thresholds = trait?.thresholds ?? [];
        const spike = thresholds.some(threshold => (threshold.count ?? threshold) === next);
        return sum + (spike ? 5 : next >= 2 ? 1.7 : 0);
      }, 0);
      const frontlineBonus = front(unit) && !selected.some(front) ? 3 : 0;
      const score = unitPower(unit) + traitBonus + frontlineBonus - (duplicate ? 1.5 : 0);
      if (score > bestScore || (score === bestScore && unit.id < units[winner].id)) {
        bestScore = score;
        winner = index;
      }
    });
    const [unit] = units.splice(winner, 1);
    if (!selected.some(other => other.unitId === unit.unitId)) {
      for (const trait of UNIT_BY_ID[unit.unitId].traits) counts[trait] = (counts[trait] ?? 0) + 1;
    }
    selected.push(unit);
  }
  const cols = CONFIG.columns;
  const centered = [...Array(cols).keys()].sort((a, b) => Math.abs(a - (cols - 1) / 2) - Math.abs(b - (cols - 1) / 2));
  const frontSlots = [...centered, ...centered.map(index => index + cols)];
  const backSlots = [...centered.map(index => index + cols * (CONFIG.rows - 1)),
    ...centered.map(index => index + cols * (CONFIG.rows - 2))];
  const board = Array(BOARD_SIZE).fill(null);
  for (const unit of selected) {
    const order = front(unit) ? [...frontSlots, ...backSlots] : [...backSlots, ...frontSlots];
    board[order.find(index => !board[index])] = unit;
  }
  return { board, bench: [...units, ...Array(CONFIG.benchSize - units.length).fill(null)] };
}

function createPlayer(index) {
  return {
    id: index, name: index === 0 ? '나' : BOT_NAMES[index - 1] ?? `경쟁자 ${index}`,
    hp: CONFIG.startingHp, gold: CONFIG.startingGold, level: CONFIG.startingLevel, xp: 0,
    board: Array(BOARD_SIZE).fill(null), bench: Array(CONFIG.benchSize).fill(null),
    inventory: [], augments: [], streak: 0, placement: null, freeRerolls: 0,
    wins: 0, losses: 0, lastOutcome: null, lastOpponent: null,
  };
}

function augmentOptions(state, player, excluded = []) {
  const known = new Set([...player.augments, ...excluded]);
  const options = shuffle(state, AUGMENTS.filter(item => !known.has(item.id))).slice(0, 3);
  return (options.length ? options : AUGMENTS.filter(item => !player.augments.includes(item.id)).slice(0, 3))
    .map(item => ({ id: item.id, label: item.name, description: item.description }));
}

function supplyOptions(state, round) {
  const maxCost = Math.min(4, 1 + Math.floor((round + 1) / 8));
  const units = shuffle(state, UNITS.filter(unit => unit.cost <= maxCost && state.pool[unit.id] > 0)).slice(0, 5);
  const options = units.map((unit, index) => {
    const itemId = sample(state, COMPONENT_IDS);
    return { id: `cache-${index}`, unitId: unit.id, itemId, label: `${unit.name} + ${ITEM_BY_ID[itemId].name}`, description: '기물 1개와 재료 1개 확보' };
  });
  options.push({ id: 'cache-gold', label: '보급금', gold: 5 + maxCost, description: `골드 ${5 + maxCost} 획득` });
  return options;
}

function rewardOptions(state) {
  const ids = shuffle(state, COMPONENT_IDS).slice(0, 2);
  const rewards = ids.map(id => ({ id, itemId: id, label: ITEM_BY_ID[id].name, description: '재료 1개 획득' }));
  rewards.push({ id: 'reward-gold', label: '전리품 교환', gold: state.round < 10 ? 3 : 5, description: '골드 획득' });
  if (state.round > 5) {
    const tool = sample(state, ITEMS.filter(item => item.kind === 'consumable'));
    if (tool) rewards.push({ id: tool.id, itemId: tool.id, label: tool.name, description: tool.description });
  }
  return rewards;
}

function openingPhase(state) {
  const player = state.players[0];
  if (DRAFT_ROUNDS.has(state.round)) {
    state.phase = 'choice';
    state.pending = { kind: 'draft', options: supplyOptions(state, state.round) };
  } else if (AUGMENT_ROUNDS.has(state.round)) {
    state.phase = 'choice';
    state.pending = { kind: 'augment', options: augmentOptions(state, player), rerolls: 1 };
  } else if (state.rewardQueued) {
    state.phase = 'choice';
    state.pending = { kind: 'reward', options: rewardOptions(state) };
  } else {
    state.phase = 'plan';
    state.pending = null;
  }
}

export function createGame(seed = '해안-01') {
  const canonicalSeed = String(seed).trim().slice(0, 120) || '해안-01';
  const state = {
    seed: canonicalSeed, rng: seedNumber(canonicalSeed), round: 1, nextUnit: 1, phase: 'choice',
    players: Array.from({ length: CONFIG.playerCount }, (_, index) => createPlayer(index)),
    pool: Object.fromEntries(UNITS.map(unit => [unit.id, COPIES[unit.cost]])),
    shop: [], locked: false, pending: null, log: [], lastCombat: null, result: null, rewardQueued: false,
  };
  const human = state.players[0];
  human.inventory.push(sample(state, COMPONENT_IDS));
  for (const bot of state.players.slice(1)) {
    const start = drawUnit(state, bot.level);
    if (take(state, start)) receive(state, bot, start);
    Object.assign(bot, recommendedBoard(bot));
    bot.inventory.push(sample(state, COMPONENT_IDS));
  }
  state.shop = rollShop(state, human);
  openingPhase(state);
  note(state, '원정 시작 · 보급을 선택한 다음 보드를 준비하세요.');
  return state;
}

function makeAction(id, type, label, details = {}) {
  return { id, type, label, ...details };
}

function slotLabel(zone, index) {
  if (zone === 'bench') return `대기석 ${index + 1}`;
  return `${Math.floor(index / CONFIG.columns) + 1}행 ${index % CONFIG.columns + 1}열`;
}

function groupOrder(state, indices) {
  const player = state.players[0];
  const cost = indices.reduce((sum, index) => sum + purchaseCost(player, state.shop[index]), 0);
  if (player.gold < cost) return null;
  const freeSlots = player.bench.filter(unit => !unit).length + boardCapacity(player) - occupied(player);
  if (indices.length <= freeSlots) return indices;

  function search(current, shop, remaining) {
    if (!remaining.length) return [];
    for (const index of remaining) {
      if (!canBuy(current, shop, index)) continue;
      const next = structuredClone(current);
      const offers = [...shop];
      buy({ nextUnit: state.nextUnit + remaining.length }, next, offers, index);
      const order = search(next, offers, remaining.filter(candidate => candidate !== index));
      if (order) return [index, ...order];
    }
    return null;
  }

  return search(player, state.shop, indices);
}

function boardChanged(before, after) {
  return before.board.some((unit, index) => unit?.id !== after.board[index]?.id);
}

export function getActions(state, options = {}) {
  const advanceOptions = { type: 'advance', id: 'advance', label: '전투 시작' };
  if (state.phase === 'finished') return [];
  if (state.phase === 'combat') return [makeAction('continue', 'continue', '다음 라운드')];
  const player = state.players[0];
  if (state.phase === 'choice') {
    const actions = state.pending.options.filter(option => !option.unitId ||
      (state.pool[option.unitId] > 0 && canReceive(player, option.unitId)))
      .map(option => makeAction(`choose:${option.id}`, 'choose', option.label, { optionId: option.id }));
    if (state.pending.rerolls > 0) actions.push(makeAction('rerollChoice', 'rerollChoice', '선택지 교체'));
    return actions;
  }
  const actions = [advanceOptions];
  const purchases = [];
  const boardFull = occupied(player) >= boardCapacity(player);
  for (let shopIndex = 0; shopIndex < state.shop.length; shopIndex += 1) {
    const id = state.shop[shopIndex];
    if (id) purchases.push(shopIndex);
    if (!canBuy(player, state.shop, shopIndex)) continue;
    const name = UNIT_BY_ID[id].name;
    const cost = purchaseCost(player, id);
    actions.push(makeAction(`buy:${shopIndex}`, 'buy', `${name} 구매`, { index: shopIndex, cost }));
    if (options.basic) continue;
    const merges = willMerge(player, id);
    const zones = boardFull && !merges ? ['bench'] : ['board', 'bench'];
    for (const zone of zones) {
      player[zone].forEach((slot, index) => {
        if (slot !== null) return;
        const label = merges ? `${name} 구매 및 합성` : `${name} 구매 → ${slotLabel(zone, index)}`;
        actions.push(makeAction(`buyTo:${shopIndex}:${zone}:${index}`, 'buyTo', label,
          { shopIndex, zone, index, cost, merges }));
      });
    }
  }
  if (!options.basic) for (let mask = 1; mask < 2 ** purchases.length; mask += 1) {
    const indices = purchases.filter((_, bit) => mask & (1 << bit));
    if (indices.length < 2) continue;
    const order = groupOrder(state, indices);
    if (!order) continue;
    const names = indices.map(index => UNIT_BY_ID[state.shop[index]].name);
    const cost = indices.reduce((sum, index) => sum + purchaseCost(player, state.shop[index]), 0);
    actions.push(makeAction(`buyGroup:${indices.join(',')}`, 'buyGroup', `${names.join(' · ')} 묶음 구매`, {
      indices: order, cost,
    }));
  }
  if (player.gold >= CONFIG.rerollCost || player.freeRerolls > 0) {
    actions.push(makeAction('reroll', 'reroll', '상점 리롤', { cost: player.freeRerolls > 0 ? 0 : CONFIG.rerollCost }));
  }
  actions.push(makeAction('toggleLock', 'toggleLock', state.locked ? '상점 잠금 해제' : '상점 잠금'));
  if (player.level < CONFIG.maxLevel && player.gold >= CONFIG.xpCost) {
    actions.push(makeAction('buyXp', 'buyXp', '경험치 구매', { cost: CONFIG.xpCost }));
  }
  if (boardChanged(player, recommendedBoard(player))) {
    actions.push(makeAction('optimizeBoard', 'optimizeBoard', '보유 기물로 보드 재편'));
  }
  const allSlots = slots(player);
  for (const { zone, index, unit } of allSlots) {
    const name = UNIT_BY_ID[unit.unitId].name;
    actions.push(makeAction(`sell:${zone}:${index}`, 'sell', `${name} 판매`, { zone, index, gain: sellPrice(unit) }));
    if (options.basic) continue;
    for (const toZone of ['board', 'bench']) {
      player[toZone].forEach((target, toIndex) => {
        if (zone === toZone && index === toIndex) return;
        if (zone === 'bench' && toZone === 'board' && !target && boardFull) return;
        const toLabel = slotLabel(toZone, toIndex);
        const label = target ? `${name} ↔ ${UNIT_BY_ID[target.unitId].name} 교대 · ${toLabel}` : `${name} → ${toLabel}`;
        actions.push(makeAction(`move:${zone}:${index}:${toZone}:${toIndex}`, 'move', label, {
          fromZone: zone, fromIndex: index, toZone, toIndex,
        }));
      });
    }
  }
  player.inventory.forEach((id, first) => {
    if (!options.basic) for (let second = first + 1; second < player.inventory.length; second += 1) {
      const result = recipe(id, player.inventory[second]);
      if (result) actions.push(makeAction(`craft:${first}:${second}`, 'craft', `${ITEM_BY_ID[result].name} 제작`, { first, second, result }));
    }
    for (const { zone, index, unit } of allSlots) {
      if (options.basic && zone === 'bench') continue;
      if (!canUse(state, player, unit, id)) continue;
      const label = ITEM_BY_ID[id].kind === 'consumable' ? '사용' : '장착';
      actions.push(makeAction(`equip:${first}:${zone}:${index}`, 'equip',
        `${UNIT_BY_ID[unit.unitId].name}에 ${ITEM_BY_ID[id].name} ${label}`, { itemIndex: first, zone, index }));
    }
  });
  return actions;
}

function giveAugment(player, id) {
  const augment = AUGMENT_BY_ID[id];
  player.augments.push(id);
  player.gold += augment.gold ?? 0;
  grantXp(player, augment.xp ?? 0);
  player.freeRerolls += augment.rerolls ?? 0;
  if (augment.itemId) player.inventory.push(augment.itemId);
}

function choose(state, option) {
  const player = state.players[0];
  if (state.pending.kind === 'augment') giveAugment(player, option.id);
  if (option.unitId) {
    take(state, option.unitId);
    receive(state, player, option.unitId);
  }
  if (option.itemId) player.inventory.push(option.itemId);
  player.gold += option.gold ?? 0;
  note(state, `${option.label} 선택`);
  if (state.pending.kind === 'reward') state.rewardQueued = false;
  if (state.rewardQueued) {
    state.pending = { kind: 'reward', options: rewardOptions(state) };
  } else {
    state.phase = 'plan';
    state.pending = null;
  }
}

function botGear(state, player) {
  const board = player.board.filter(Boolean).sort((a, b) => unitPower(b) - unitPower(a));
  let first = player.inventory.findIndex((id, index) => player.inventory.slice(index + 1).some(other => recipe(id, other)));
  if (first >= 0) {
    const second = player.inventory.findIndex((other, index) => index > first && recipe(player.inventory[first], other));
    const result = recipe(player.inventory[first], player.inventory[second]);
    player.inventory.splice(second, 1);
    player.inventory.splice(first, 1, result);
  }
  first = 0;
  while (first < player.inventory.length) {
    const id = player.inventory[first];
    const target = board.find(unit => canUse(state, player, unit, id));
    if (target) useItem(state, player, target, first);
    else first += 1;
  }
}

function botTurn(state, player, human = false) {
  if (!human && AUGMENT_ROUNDS.has(state.round)) {
    const option = sample(state, augmentOptions(state, player));
    if (option) giveAugment(player, option.id);
  }
  if (!human && DRAFT_ROUNDS.has(state.round) && state.round > 1) {
    const option = sample(state, supplyOptions(state, state.round).filter(option => !option.unitId || canReceive(player, option.unitId)));
    if (option?.unitId && take(state, option.unitId)) receive(state, player, option.unitId);
    if (option?.itemId) player.inventory.push(option.itemId);
    player.gold += option?.gold ?? 0;
  }
  const saving = state.round < 4 ? 0 : player.hp < 26 ? 3 : 8;
  const targetLevel = Math.min(CONFIG.maxLevel, CONFIG.startingLevel + Math.floor(state.round / 4));
  while (player.level < targetLevel && player.gold >= saving + CONFIG.xpCost) {
    player.gold -= CONFIG.xpCost;
    grantXp(player, CONFIG.xpPerBuy);
  }
  const rolls = player.hp < 26 ? 3 : 2;
  for (let roll = 0; roll < rolls; roll += 1) {
    if (roll > 0) {
      if (player.freeRerolls) player.freeRerolls -= 1;
      else if (player.gold >= CONFIG.rerollCost + saving + 4) player.gold -= CONFIG.rerollCost;
      else break;
    }
    const shop = human && roll === 0 ? state.shop : rollShop(state, player, human ? state.shop : []);
    if (human && roll > 0) {
      state.shop = shop;
      state.locked = false;
    }
    const offerPower = id => 2.8 * UNIT_COST[id] +
      owned(player).filter(unit => unit.unitId === id && unit.stars < 3).length * 8 +
      player.board.filter(unit => unit && UNIT_BY_ID[unit.unitId].traits.some(trait => UNIT_BY_ID[id].traits.includes(trait))).length * 2.1;
    const ordered = shop.map((id, index) => ({ id, index })).filter(offer => offer.id)
      .sort((a, b) => offerPower(b.id) - offerPower(a.id));
    for (const { id, index } of ordered) {
      if (!canReceive(player, id) && player.gold >= purchaseCost(player, id)) {
        const replacement = player.bench.map((unit, index) => ({ unit, index })).filter(entry => entry.unit && entry.unit.unitId !== id)
          .sort((a, b) => unitPower(a.unit) - unitPower(b.unit))[0];
        if (replacement && (offerPower(id) >= 8 || unitPower(replacement.unit) + 1 < unitPower({ unitId: id, stars: 1, items: [] }))) {
          sell(state, player, 'bench', replacement.index);
        }
      }
      const holdings = owned(player);
      if (canBuy(player, shop, index) && (holdings.length < boardCapacity(player) || player.gold - purchaseCost(player, id) >= saving)) {
        buy(state, player, shop, index);
      }
    }
    if (!human) for (const id of shop) release(state, id);
  }
  Object.assign(player, recommendedBoard(player));
  botGear(state, player);
}

function sell(state, player, zone, index) {
  const unit = player[zone][index];
  player.gold += sellPrice(unit);
  player.inventory.push(...unit.items);
  release(state, unit.unitId, 3 ** (unit.stars - 1));
  player[zone][index] = null;
}

function neutralSide(state) {
  const stage = roundInfo(state).stage;
  const candidates = UNITS.filter(unit => unit.cost <= Math.min(5, Math.max(1, stage - 1)));
  const board = Array(BOARD_SIZE).fill(null);
  const initialCount = state.round === 1 ? 1 : 2;
  const count = stage === 1 ? initialCount : Math.min(stage + 1, CONFIG.maxLevel);
  for (let index = 0; index < count; index += 1) {
    const chosen = sample(state, candidates);
    board[index] = { id: `neutral-${index}`, unitId: chosen.id, stars: stage > 3 ? 2 : 1, items: [] };
  }
  return { id: 'neutral', name: '유적 수비대', board, augments: [] };
}

function combatHealth(state, player, result, side, pve) {
  const won = result.winner === side;
  const draw = result.winner === 'draw';
  const opposite = side === 'left' ? 'right' : 'left';
  const damage = won ? 0 : pve
    ? (state.round <= 3 ? 1 : 3)
    : draw ? 2 : 2 + 2 * roundInfo(state).stage + result.survivors[opposite];
  const before = player.hp;
  player.hp -= damage;
  player.lastOutcome = won ? 'win' : draw ? 'draw' : 'loss';
  if (!pve) {
    if (won) player.wins += 1;
    else if (!draw) player.losses += 1;
    player.streak = draw ? 0 : won ? Math.max(1, player.streak + 1) : Math.min(-1, player.streak - 1);
  }
  const principalInterest = Math.min(CONFIG.maxInterest, Math.floor(player.gold / CONFIG.interestStep));
  const interest = principalInterest > 0 ? principalInterest + augmentValue(player, 'interest') : 0;
  const streak = Math.min(3, Math.floor(Math.abs(player.streak) / 2));
  const income = 4 + Math.min(2, roundInfo(state).stage - 1) + interest + streak + (!pve && won ? 1 : 0);
  if (player.hp > 0) {
    player.gold += income;
    grantXp(player, 2);
  }
  return { damage, hpBefore: before, hpAfter: player.hp, income };
}

function finish(state, reason) {
  const human = state.players[0];
  const survivors = state.players.filter(player => player.hp > 0);
  state.phase = 'finished';
  state.result = {
    placement: human.placement, winner: state.players.find(player => player.placement === 1)?.name ?? null,
    round: state.round, reason, survivors: survivors.length,
    ranks: [...state.players].sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99) || b.hp - a.hp)
      .map(({ id, name, hp, placement, wins, losses }) => ({ id, name, hp, placement, wins, losses })),
  };
}

function clearEliminated(state, player) {
  for (const unit of owned(player)) release(state, unit.unitId, 3 ** (unit.stars - 1));
  player.board.fill(null);
  player.bench.fill(null);
}

function settleRound(state, fast) {
  const pve = roundInfo(state).kind === 'pve';
  const alive = state.players.filter(player => player.hp > 0);
  const startingHealth = new Map(alive.map(player => [player.id, player.hp]));
  for (const bot of alive.filter(player => player.id !== 0)) botTurn(state, bot);
  if (pve) {
    const neutral = neutralSide(state);
    for (const player of alive) {
      const record = player.id === 0 && !fast;
      const result = simulateCombat(player, neutral, state.rng, { record });
      const settlement = combatHealth(state, player, result, 'left', true);
      if (player.id === 0) {
        state.rewardQueued = result.winner === 'left' && player.hp > 0;
        state.lastCombat = {
          ...result, round: state.round, label: roundLabel(state), opponent: { id: neutral.id, name: neutral.name },
          playerOutcome: player.lastOutcome, reward: state.rewardQueued, ...settlement,
        };
      } else if (result.winner === 'left' && player.hp > 0) player.inventory.push(sample(state, COMPONENT_IDS));
    }
  } else {
    const order = shuffle(state, alive);
    const index = order.findIndex(player => player.id === 0);
    if (order.length >= 4 && index !== -1) {
      const opponent = index ^ 1;
      if (order[opponent]?.id === order[index].lastOpponent) {
        const next = order.findIndex((player, i) => i !== index && i !== opponent && player.id !== order[index].lastOpponent);
        [order[opponent], order[next]] = [order[next], order[opponent]];
      }
    }
    for (let i = 0; i < order.length; i += 2) {
      const left = order[i];
      const ghost = i + 1 === order.length;
      const right = order[i + 1] ?? order[0];
      const me = left.id === 0 ? 'left' : !ghost && right.id === 0 ? 'right' : null;
      const leftSide = me === 'right' ? right : left;
      const rightSide = me === 'right' ? left : right;
      const battleSeed = Math.floor(random(state) * 2 ** 32);
      const result = simulateCombat(leftSide, rightSide, battleSeed, { record: me !== null && !fast });
      const settlement = combatHealth(state, leftSide, result, 'left', false);
      leftSide.lastOpponent = rightSide.id;
      if (!ghost) {
        combatHealth(state, rightSide, result, 'right', false);
        rightSide.lastOpponent = leftSide.id;
      }
      if (me !== null) state.lastCombat = {
        ...result, round: state.round, label: roundLabel(state), opponent: { id: rightSide.id, name: rightSide.name, ghost },
        playerOutcome: leftSide.lastOutcome, reward: false, ...settlement,
      };
    }
  }
  const casualties = alive.filter(player => player.hp <= 0)
    .sort((a, b) => a.hp - b.hp || startingHealth.get(a.id) - startingHealth.get(b.id) || a.wins - b.wins || b.id - a.id);
  casualties.forEach((player, index) => {
    player.placement = alive.length - index;
    clearEliminated(state, player);
  });
  const survivors = alive.filter(player => player.hp > 0);
  if (survivors.length === 1) survivors[0].placement = 1;
  if (state.round >= CONFIG.maxRounds) survivors.sort((a, b) => b.hp - a.hp || b.wins - a.wins || a.id - b.id)
    .forEach((player, index) => { player.placement = index + 1; });
  const human = state.players[0];
  const titles = { win: '승리', draw: '무승부', loss: '패배' };
  note(state, `${roundLabel(state)} ${titles[human.lastOutcome]} · ${state.lastCombat.opponent.name} · 체력 ${Math.max(0, human.hp)}`);
  if (human.placement !== null) finish(state, human.hp <= 0 ? 'eliminated' : survivors.length <= 1 ? 'last-standing' : 'round-limit');
  else state.phase = 'combat';
}

function nextRound(state) {
  state.round += 1;
  if (!state.locked) state.shop = rollShop(state, state.players[0], state.shop);
  state.locked = false;
  openingPhase(state);
}

function resolveAction(state, action, options) {
  const player = state.players[0];
  switch (action.type) {
    case 'choose':
      choose(state, state.pending.options.find(option => option.id === action.optionId));
      break;
    case 'rerollChoice':
      state.pending.options = augmentOptions(state, player, state.pending.options.map(option => option.id));
      state.pending.rerolls -= 1;
      note(state, '강화 선택지 교체');
      break;
    case 'advance':
      settleRound(state, options.fast);
      break;
    case 'continue':
      nextRound(state);
      break;
    case 'buy':
    case 'buyTo':
    case 'buyGroup':
      for (const index of action.indices ?? [action.shopIndex ?? action.index]) {
        const id = state.shop[index];
        const target = action.type === 'buyTo' ? { zone: action.zone, index: action.index } : undefined;
        const stars = buy(state, player, state.shop, index, target);
        if (stars > 1) note(state, `${UNIT_BY_ID[id].name} ${stars}성 완성`);
        else if (!options.fast) note(state, target ? action.label : `${UNIT_BY_ID[id].name} 구매`);
      }
      break;
    case 'sell':
      sell(state, player, action.zone, action.index);
      if (!options.fast) note(state, action.label);
      break;
    case 'move': {
      const from = player[action.fromZone];
      const to = player[action.toZone];
      [from[action.fromIndex], to[action.toIndex]] = [to[action.toIndex], from[action.fromIndex]];
      break;
    }
    case 'reroll':
      if (player.freeRerolls) player.freeRerolls -= 1;
      else player.gold -= CONFIG.rerollCost;
      state.shop = rollShop(state, player, state.shop);
      state.locked = false;
      if (!options.fast) note(state, action.label);
      break;
    case 'toggleLock':
      state.locked = !state.locked;
      break;
    case 'buyXp':
      player.gold -= CONFIG.xpCost;
      grantXp(player, CONFIG.xpPerBuy);
      if (!options.fast) note(state, `경험치 +${CONFIG.xpPerBuy} · 레벨 ${player.level}`);
      break;
    case 'optimizeBoard':
      Object.assign(player, recommendedBoard(player));
      if (!options.fast) note(state, action.label);
      break;
    case 'craft':
      player.inventory.splice(action.second, 1);
      player.inventory.splice(action.first, 1, action.result);
      if (!options.fast) note(state, action.label);
      break;
    case 'equip':
      useItem(state, player, player[action.zone][action.index], action.itemIndex);
      if (!options.fast) note(state, action.label);
      break;
    default:
      throw new Error('알 수 없는 행동입니다.');
  }
}

function cloneState(state, fast) {
  if (!fast || !state.lastCombat) return structuredClone(state);
  const lastCombat = { ...state.lastCombat, events: [], frames: [] };
  return structuredClone({ ...state, lastCombat });
}

export function applyAction(state, action, options = {}) {
  const id = typeof action === 'string' ? action : action?.id;
  const basic = typeof id === 'string' && !/^(move|craft|buyGroup|buyTo|equip):/.test(id);
  const legal = getActions(state, { basic }).find(candidate => candidate.id === id);
  if (!legal) throw new Error('현재 상태에서 사용할 수 없는 행동입니다.');
  const next = cloneState(state, options.fast);
  resolveAction(next, legal, options);
  return next;
}

export function advanceAuto(state) {
  if (state.phase === 'finished') return state;
  const next = cloneState(state, true);
  if (state.phase === 'choice') {
    const player = next.players[0];
    const options = next.pending.options.filter(option => !option.unitId ||
      (next.pool[option.unitId] > 0 && canReceive(player, option.unitId)));
    choose(next, options[0]);
  } else if (state.phase === 'combat') {
    nextRound(next);
  } else {
    botTurn(next, next.players[0], true);
    settleRound(next, true);
  }
  return next;
}
