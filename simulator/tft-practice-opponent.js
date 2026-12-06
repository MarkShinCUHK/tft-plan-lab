import { ECONOMY_CATALOG } from './tft-economy-catalog.js';
import { practiceProfile, toPracticePowerBoard } from './tft-practice-profiles.js';
import { SET19_CHAMPION_TRAITS, SET19_TRAITS } from './tft-set19-traits.js';

// Opponent development for the practice scenario. Independent of the player's XP and shop.
const progression = [
  { round: 1, level: 2, maxTier: 1 },
  { round: 3, level: 3, maxTier: 2 },
  { round: 5, level: 4, maxTier: 2 },
  { round: 8, level: 5, maxTier: 3 },
  { round: 12, level: 6, maxTier: 3 },
  { round: 16, level: 7, maxTier: 4 },
  { round: 21, level: 8, maxTier: 5 },
  { round: 27, level: 9, maxTier: 5 },
  { round: 35, level: 10, maxTier: 5 },
];
const bands = Object.values(SET19_TRAITS).filter(trait => !trait.unique);
const columns = 7;
const cells = columns * 4;

function randomStream(seed) {
  let value = 2166136261;
  for (const character of String(seed)) value = Math.imul(value ^ character.codePointAt(0), 16777619);
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let sample = Math.imul(value ^ (value >>> 15), value | 1);
    sample ^= sample + Math.imul(sample ^ (sample >>> 7), sample | 61);
    return ((sample ^ (sample >>> 14)) >>> 0) / 4294967296;
  };
}

function traitIds(championId) {
  return SET19_CHAMPION_TRAITS[championId] ?? [];
}

export function practiceBoardTraits(board) {
  const counts = new Map();
  const championIds = new Set(board.filter(Boolean).map(unit => unit.championId));
  for (const championId of championIds) {
    for (const id of traitIds(championId)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return Array.from(counts, ([id, count]) => {
    const { name, thresholds, unique } = SET19_TRAITS[id];
    return {
      id, name, count, unique, threshold: thresholds.findLast(value => value <= count) ?? null,
      nextThreshold: thresholds.find(value => value > count) ?? null,
    };
  }).sort((left, right) =>
    Number(Boolean(right.threshold)) - Number(Boolean(left.threshold)) ||
    Number(left.unique) - Number(right.unique) || right.count - left.count || left.id.localeCompare(right.id));
}

function reachesUnlock(champion, round, seed) {
  if (!champion.unlockable) return true;
  const earliestRound = 8 + (champion.tier - 1) * 2;
  if (round < earliestRound) return false;
  const sample = randomStream(`${seed}|unlock|${champion.id}`)();
  return sample < Math.min(0.95, 0.33 + (round - earliestRound) * 0.047);
}

function slotCost(champion) {
  return champion.id === 'DA_BaronNashor19' ? 2 : 1;
}

function pickBand(eligible, level, random) {
  const eligibleIds = new Set(eligible.map(champion => champion.id));
  const choices = bands.flatMap(trait => {
    const members = trait.champions.filter(champion => eligibleIds.has(champion)).length;
    if (members < 2) return [];
    const target = trait.thresholds.findLast(threshold => threshold <= Math.min(level, members));
    return [{ id: trait.id, target: Math.max(2, target ?? 2) }];
  });
  return choices.length > 0 ? choices[Math.floor(random() * choices.length)] : null;
}

function scoreChampion(champion, counts, primary, development, random) {
  let score = random() * 2.3 + champion.tier * 0.6 - (slotCost(champion) - 1) * 1.4;
  if (development.level <= 3 && champion.tier === development.maxTier) score -= champion.tier * 0.25;
  for (const id of traitIds(champion.id)) {
    const current = counts.get(id) ?? 0;
    const trait = SET19_TRAITS[id];
    if (trait.unique) {
      score += 0.35;
      continue;
    }
    if (id === primary?.id) score += current < primary.target ? 7 : 0.6;
    const next = trait.thresholds.find(threshold => threshold > current);
    if (next === current + 1) score += next === 1 ? 1 : 4;
    else if (next && next <= development.level) score += 1 / (next - current);
  }
  return score;
}

function draft(eligible, primary, development, random) {
  const available = [...eligible];
  const selected = [];
  const counts = new Map();
  let slots = development.level;
  while (slots > 0) {
    const next = available.flatMap(champion => slotCost(champion) <= slots ? [{
      champion, score: scoreChampion(champion, counts, primary, development, random),
    }] : []).sort((left, right) => right.score - left.score)[0];
    if (!next) break;
    const { champion } = next;
    available.splice(available.indexOf(champion), 1);
    selected.push(champion);
    slots -= slotCost(champion);
    for (const id of traitIds(champion.id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return selected;
}

function starsFor(champion, round, random) {
  const firstUpgrade = 4 + 2 * champion.tier;
  if (round < firstUpgrade) return 1;
  const sample = random();
  if (round >= 19 && champion.tier <= 2 && sample < 0.075) return 3;
  const twoStarChance = Math.min(0.83, 0.17 + (round - firstUpgrade) * 0.058);
  return sample < twoStarChance ? 2 : 1;
}

function lineup(champions, savedProfiles, random) {
  const rated = champions.map(champion => {
    const knownProfile = practiceProfile(champion.id, savedProfiles);
    return { champion, profile: knownProfile.source === 'example' ? null : knownProfile, order: champion.tier + random() };
  });
  const frontTarget = Math.max(1, Math.round(champions.length * 0.44));
  const unassigned = rated.filter(({ profile }) => !profile).sort((left, right) => left.order - right.order);
  const assignedFront = rated.filter(({ profile }) => profile?.role === 'tank' || profile?.range === 1).length;
  const reserveFront = new Set(unassigned.slice(0, Math.max(0, frontTarget - assignedFront)));
  return rated.map(entry => {
    const exampleProfile = reserveFront.has(entry) ? { role: 'tank', range: 1 } : { role: 'other', range: 4 };
    const profile = entry.profile ?? exampleProfile;
    const front = profile.role === 'tank' || profile.range === 1;
    return { ...entry, front, exampleProfile, flank: profile.role === 'assassin' };
  });
}

function placeBoard(line, round, random) {
  const board = Array(cells).fill(null);
  const mirror = random() < 0.5;
  const center = [3, 2, 4, 1, 5, 0, 6];
  const edge = [0, 6, 1, 5, 2, 4, 3];
  const preferred = ({ front, flank }) => {
    const rows = front ? [0, 1, 2, 3] : [3, 2, 1, 0];
    const priority = front && !flank ? center : edge;
    return rows.flatMap(row => priority.map(col => row * columns + (mirror ? columns - 1 - col : col)));
  };
  const frontLeader = line.filter(unit => unit.front).sort((left, right) => right.order - left.order)[0];
  const backLeader = line.filter(unit => !unit.front).sort((left, right) => right.order - left.order)[0];
  const tankItems = ['crownguard', 'ionicSpark'];
  const carryItems = ['deathblade', 'blueBuff', 'spearOfShojin'];
  for (const [index, unit] of line.entries()) {
    const { champion, exampleProfile } = unit;
    const slot = preferred(unit).find(index => !board[index]);
    const items = [];
    if (unit === frontLeader && round >= 9) items.push(tankItems[Math.floor(random() * tankItems.length)]);
    if (unit === backLeader && round >= 6) items.push(carryItems[Math.floor(random() * carryItems.length)]);
    if (unit === backLeader && round >= 15) items.push(carryItems.find(item => item !== items[0]));
    board[slot] = {
      id: `opponent-${index + 1}`, championId: champion.id, stars: starsFor(champion, round, random),
      paid: false, items, aiProfile: exampleProfile,
    };
  }
  return board;
}

export function createPracticeOpponent(practice, savedProfiles = {}, variation = 0) {
  const round = Math.max(1, Math.trunc(Number(practice.round) || 1));
  const seed = `${practice.seed}|opponent|${variation}`;
  const development = progression.findLast(entry => entry.round <= round);
  const eligible = ECONOMY_CATALOG.filter(champion => champion.tier <= development.maxTier && reachesUnlock(champion, round, seed));
  const primary = pickBand(eligible, development.level, randomStream(seed));
  const random = randomStream(`${seed}|round|${round}`);
  const chosen = draft(eligible, primary, development, random);
  const board = placeBoard(lineup(chosen, savedProfiles, random), round, random);
  return {
    board, traits: practiceBoardTraits(board), primaryTrait: primary?.id ?? null,
    level: development.level, seed,
  };
}

export function toOpponentPowerBoard(opponent, savedProfiles = {}) {
  const placementProfiles = new Map(opponent.board.filter(Boolean).map(unit => [unit.id, unit.aiProfile]));
  return toPracticePowerBoard(opponent, savedProfiles).map(unit => {
    if (unit.profileSource !== 'example') return unit;
    return { ...unit, ...placementProfiles.get(unit.id) };
  });
}
