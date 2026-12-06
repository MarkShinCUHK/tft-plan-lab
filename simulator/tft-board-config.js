import { ECONOMY_CATALOG } from './tft-economy-catalog.js';
import { evaluateBoardPower } from './tft-board-power.js';

export const BOARD_ITEMS = Object.freeze({
  blueBuff: {
    name: '푸른 파수꾼', startMana: 10, manaPerSecond: 6,
    description: '시작 마나 +10 · 초당 마나 +6.',
  },
  deathblade: {
    name: '죽음의 검', adPct: 0.60, adMultiplier: 1.15,
    description: '공격력 +60%, 전체 공격력 추가 15%. 평타에 적용하고 스킬 AD 계수는 별도 입력합니다.',
  },
  ionicSpark: {
    name: '이온 충격기', hp: 350,
    description: '체력 +350만 적용. 적의 마법 저항력 감소와 충격 피해는 미반영.',
  },
  crownguard: {
    name: '크라운가드', hp: 150,
    description: '체력 +150만 적용. 보호막·회복과 주문력 효과는 미반영.',
  },
  spearOfShojin: {
    name: '쇼진의 창', adPct: 0.18,
    description: '공격력 +18%만 적용. 공격 시 추가 마나와 주문력은 미반영.',
  },
  titansResolve: {
    name: '거인의 결의', hpPct: 0.15,
    description: '체력 +15%만 적용. 공격·피격에 따른 중첩 효과는 미반영.',
  },
});

export const BOARD_REFERENCE = Object.freeze({
  catalog: ECONOMY_CATALOG,
  items: BOARD_ITEMS,
  sources: {
    targeting: 'https://teamfighttactics.leagueoflegends.com/en-sg/news/game-updates/teamfight-tactics-patch-15-1-notes-2025/',
    movement: 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-17-1/',
    crowdControl: 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-18-1/',
    roles: 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/roles-revamped-and-item-changes/',
    patch: 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-19-1/',
    dataDragon: 'https://developer.riotgames.com/docs/tft#data-dragon',
  },
});

function cleanBoard(units) {
  return units.map(unit => ({ ...unit, items: (unit.items ?? []).filter(Boolean) }));
}

export function boardRun(input) {
  if (!input.left.length || !input.right.length) throw new Error('양쪽 보드에 기물을 한 개 이상 배치하세요.');
  return evaluateBoardPower(cleanBoard(input.left), cleanBoard(input.right), { items: BOARD_ITEMS });
}

export function boardEquipmentComparison(input, selected, equipped) {
  if (!equipped || !selected) return null;
  const unit = input[selected.side]?.find(entry => entry.id === selected.id);
  if (!unit?.items?.some(Boolean)) return null;
  const withoutItems = {
    ...input,
    [selected.side]: input[selected.side].map(entry => entry.id === unit.id ? { ...entry, items: [] } : entry),
  };
  const baseline = boardRun(withoutItems);
  const before = baseline[selected.side].units.find(entry => entry.id === unit.id);
  const after = equipped[selected.side].units.find(entry => entry.id === unit.id);
  if (!before || !after) return null;
  const total = value => value.physicalDps + value.magicDps + value.trueDps;
  return {
    baseline,
    equipped,
    unitName: before.name,
    itemName: unit.items.filter(Boolean).map(id => BOARD_ITEMS[id]?.name ?? id).join(' · '),
    delta: {
      attackDps: after.baseAttackDps - before.baseAttackDps,
      totalDps: total(after) - total(before),
      hp: after.hp - before.hp,
      firstCastSeconds: after.firstCastSeconds == null || before.firstCastSeconds == null
        ? null : after.firstCastSeconds - before.firstCastSeconds,
      damageDone: after.damageDone - before.damageDone,
      remainingHealth: equipped[selected.side].remainingHealth - baseline[selected.side].remainingHealth,
    },
  };
}
