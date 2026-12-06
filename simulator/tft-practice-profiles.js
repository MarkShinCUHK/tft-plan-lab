import { ECONOMY_CATALOG } from './tft-economy-catalog.js';
import { PATCH_CHAMPION_PROFILES } from './tft-patch-profiles.js';

const catalog = new Map(ECONOMY_CATALOG.map(champion => [champion.id, champion]));
const STAR_SCALE = [
  { hp: 1, ad: 1, spellDamage: 1 },
  { hp: 1.6, ad: 1.45, spellDamage: 1.5 },
  { hp: 2.5, ad: 2.1, spellDamage: 2.25 },
];

export const PROFILE_FIELDS = Object.freeze([
  ['hp', '체력', 1, 100000, 1],
  ['ad', '공격력', 0, 10000, 1],
  ['as', '초당 공격', 0, 10, 0.01],
  ['armor', '방어력', 0, 1000, 1],
  ['mr', '마법 저항력', 0, 1000, 1],
  ['range', '사거리', 1, 10, 1],
  ['startMana', '시작 마나', 0, 500, 1],
  ['maxMana', '필요 마나', 0, 500, 1],
  ['manaPerAttack', '공격당 마나', 0, 100, 1],
  ['manaPerSecond', '초당 마나', 0, 100, 0.01],
  ['spellDamage', '스킬 1회 피해', 0, 100000, 1],
]);

export function practiceProfile(championId, savedProfiles = {}, patchProfiles = PATCH_CHAMPION_PROFILES) {
  const champion = catalog.get(championId);
  if (!champion) return null;
  if (Object.hasOwn(savedProfiles, championId)) {
    return { ...savedProfiles[championId], id: championId, saved: true, source: 'entered' };
  }
  const tier = champion.tier;
  const defaults = {
    role: 'other', spellType: 'magic',
    hp: 520 + 115 * tier, ad: 32 + 8 * tier, as: (68 + tier * 2) / 100,
    armor: 20 + 3 * tier, mr: 20 + 3 * tier, range: 2,
    startMana: 0, maxMana: 80, manaPerAttack: 10, manaPerSecond: 0, spellDamage: 100 + 30 * tier,
  };
  if (Object.hasOwn(patchProfiles, championId)) {
    const stats = normalizePracticeProfile({ ...defaults, ...patchProfiles[championId] });
    return { ...stats, id: championId, saved: false, source: 'patch' };
  }
  return { ...defaults, id: championId, saved: false, source: 'example' };
}

export function normalizePracticeProfile(profile) {
  const result = {};
  for (const [key, label, min, max] of PROFILE_FIELDS) {
    const value = profile[key];
    if (!Number.isFinite(value) || value < min || value > max || (key === 'range' && !Number.isInteger(value))) {
      throw new Error(`${label}에 ${min}~${max} 범위의 값을 입력하세요.`);
    }
    result[key] = value;
  }
  if (result.maxMana > 0 && result.startMana > result.maxMana) {
    throw new Error('시작 마나가 필요 마나를 초과합니다.');
  }
  if (!['tank', 'other', 'assassin'].includes(profile.role)) throw new Error('역할을 선택하세요.');
  if (!['physical', 'magic', 'true'].includes(profile.spellType)) throw new Error('스킬 피해 유형을 선택하세요.');
  return { ...result, role: profile.role, spellType: profile.spellType };
}

export function toPracticePowerBoard(practice, savedProfiles = {}) {
  return practice.board.flatMap((unit, slot) => {
    if (!unit) return [];
    const source = practiceProfile(unit.championId, savedProfiles);
    const champion = catalog.get(unit.championId);
    if (!source || !champion) return [];
    const { id, saved: _saved, source: profileSource, ...stats } = source;
    const scale = STAR_SCALE[(unit.stars ?? 1) - 1] ?? STAR_SCALE[0];
    return [{
      ...stats,
      hp: Math.round(stats.hp * scale.hp),
      ad: Math.round(stats.ad * scale.ad),
      spellDamage: Math.round(stats.spellDamage * scale.spellDamage),
      id: unit.id, championId: id, name: champion.name, col: slot % 7, row: Math.floor(slot / 7),
      items: (unit.items ?? []).filter(Boolean), profileSource,
    }];
  });
}
