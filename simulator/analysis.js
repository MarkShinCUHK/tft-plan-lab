import { CONFIG, ITEM_BY_ID, UNIT_BY_ID } from './data.js';
import { advanceAuto, applyAction, boardCapacity, getActions } from './engine.js';

const evaluationFamilies = [
  'advance', 'choose', 'rerollChoice', 'buy', 'buyGroup', 'optimizeBoard',
  'craft', 'equip', 'buyXp', 'reroll', 'toggleLock', 'sell', 'move', 'buyTo',
];

function choiceValue(state, action) {
  const option = state.pending.options.find((candidate) => candidate.id === action.optionId);
  const unit = UNIT_BY_ID[option?.unitId];
  return (option?.gold || 0) + (unit?.cost || 0) * 2 + (option?.itemId ? 4 : 0);
}

function shopValue(state, action) {
  const player = state.players[0];
  const unit = UNIT_BY_ID[state.shop[action.index]];
  const fielded = player.board.filter(Boolean);
  const held = [...fielded, ...player.bench.filter(Boolean)];
  const copies = held.filter((other) => other.unitId === unit.id && other.stars === 1).length;
  const sharedTraits = fielded.reduce((count, other) => count +
    UNIT_BY_ID[other.unitId].traits.filter((trait) => unit.traits.includes(trait)).length, 0);
  return copies * 7 + sharedTraits * 2 + unit.cost;
}

export function chooseAutoAction(state) {
  const actions = getActions(state, { basic: true });
  if (state.phase === 'finished' || !actions.length) return null;
  if (state.phase === 'combat') return actions[0];
  if (state.phase === 'choice') {
    return actions.filter(({ type }) => type === 'choose')
      .sort((left, right) => choiceValue(state, right) - choiceValue(state, left))[0] ?? actions[0];
  }

  const player = state.players[0];
  const fielded = player.board.filter(Boolean);
  const deploy = actions.find(({ type }) => type === 'optimizeBoard');
  if (deploy) return deploy;
  const purchase = actions.filter(({ type }) => type === 'buy')
    .sort((left, right) => shopValue(state, right) - shopValue(state, left))
    .find((action) => fielded.length < boardCapacity(player) ||
      (shopValue(state, action) >= 12 && player.gold - action.cost >= CONFIG.interestStep));
  if (purchase) return purchase;
  const xp = actions.find(({ type }) => type === 'buyXp');
  if (xp && player.gold >= 2 * CONFIG.interestStep + xp.cost && fielded.length >= boardCapacity(player)) {
    return xp;
  }

  const equip = actions.filter(({ type, itemIndex }) => {
    const item = ITEM_BY_ID[player.inventory[itemIndex]];
    return type === 'equip' && (item.kind === 'equipment' || item.consumable === 'clone');
  }).sort((left, right) => {
    const leftUnit = player[left.zone][left.index];
    const rightUnit = player[right.zone][right.index];
    return rightUnit.stars - leftUnit.stars || UNIT_BY_ID[rightUnit.unitId].cost - UNIT_BY_ID[leftUnit.unitId].cost;
  })[0];
  if (equip) return equip;
  const freeRefresh = actions.find(({ type, cost }) => type === 'reroll' && cost === 0);
  return freeRefresh ?? actions.find(({ type }) => type === 'advance');
}

function representativeActions(actions, limit) {
  const groups = new Map(evaluationFamilies.map((family) => [family, []]));
  for (const action of actions) groups.get(action.type)?.push(action);
  const sample = [];
  while (sample.length < limit && [...groups.values()].some((group) => group.length)) {
    for (const group of groups.values()) {
      if (sample.length >= limit) break;
      if (group.length) sample.push(group.shift());
    }
  }
  return sample.length ? sample : actions.slice(0, limit);
}

function trialSeed(rng, trial) {
  if (trial === 0) return rng;
  let value = rng ^ Math.imul(trial, 0x9e3779b1);
  value ^= value >>> 16;
  return Math.imul(value, 0x85ebca6b) >>> 0;
}

function playBranch(state, action, trial) {
  // Preserve the visible shop, boards and options. Only future random draws change.
  const before = { ...state, rng: trialSeed(state.rng, trial) };
  let after = applyAction(before, action, { fast: true });
  for (let choices = 0; after.phase === 'choice' && choices < 5; choices += 1) {
    const followUp = chooseAutoAction(after);
    if (!followUp) break;
    after = applyAction(after, followUp, { fast: true });
  }
  if (after.phase === 'plan') after = applyAction(after, 'advance', { fast: true });
  const immediate = after.players[0];
  const wonRound = immediate.lastOutcome === 'win';
  let final = after;
  for (let steps = 0; final.phase !== 'finished' && steps < CONFIG.maxRounds * 5; steps += 1) {
    final = advanceAuto(final);
  }
  const placement = final.result?.placement;
  if (!placement) throw new Error('모의 경기를 완료할 수 없습니다.');
  return { wonRound, placement, gold: immediate.gold, hp: Math.max(0, immediate.hp) };
}

function summarize(action, runs, objective) {
  const average = (read) => runs.reduce((sum, run) => sum + read(run), 0) / runs.length;
  const avgPlacement = average(({ placement }) => placement);
  const top4Rate = average(({ placement }) => Number(placement <= 4));
  const firstRate = average(({ placement }) => Number(placement === 1));
  const winRate = average(({ wonRound }) => Number(wonRound));
  const nextHp = average(({ hp }) => hp);
  const nextGold = average(({ gold }) => gold);
  const score = objective === 'first' ? firstRate : objective === 'top4' ? top4Rate : 9 - avgPlacement;
  return { id: action.id, action, label: action.label, trials: runs.length, winRate, top4Rate,
    firstRate, avgPlacement, nextGold, nextHp, score };
}

export function compareActions(state, { trials = 4, limit = 6, actionIds, objective = 'avg' } = {}) {
  if (!['choice', 'plan'].includes(state.phase)) return [];
  const actions = getActions(state);
  const sample = actionIds
    ? actions.filter(({ id }) => actionIds.includes(id))
    : representativeActions(actions, Math.max(1, Math.min(12, Math.floor(limit) || 6)));
  const count = Math.max(1, Math.min(20, Math.floor(trials) || 4));
  return sample.map((action) => {
    const runs = Array.from({ length: count }, (_, trial) => playBranch(state, action, trial));
    return summarize(action, runs, objective);
  }).sort((left, right) => right.score - left.score || left.avgPlacement - right.avgPlacement ||
    right.nextHp - left.nextHp || right.nextGold - left.nextGold);
}
