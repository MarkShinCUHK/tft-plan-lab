export const CONFIG = Object.freeze({
  columns: 6, rows: 4, benchSize: 8, shopSize: 5, playerCount: 8,
  startingHp: 92, startingGold: 9, startingLevel: 3, maxLevel: 9,
  maxRounds: 35, rerollCost: 2, xpCost: 4, xpPerBuy: 5, interestStep: 8, maxInterest: 4,
});

export const TRAITS = Object.freeze({
  colony: { name: '생태 군락', glyph: '◈', color: '#8fd783', thresholds: [2, 4], stats: { regen: 4, healthPct: .06 }, description: '군락 기물의 체력이 지속적으로 회복됩니다.' },
  forge: { name: '궤도 제련소', glyph: '⬢', color: '#f3ad6d', thresholds: [2, 4], stats: { armor: 11, hp: 55 }, description: '제련소 기물의 장갑과 최대 체력이 증가합니다.' },
  pulse: { name: '펄스', glyph: 'ϟ', color: '#63d6ef', thresholds: [2, 4], stats: { speed: .12, mana: 12 }, description: '펄스 기물의 공격 속도와 시작 에너지가 증가합니다.' },
  veil: { name: '잔영', glyph: '◐', color: '#b49afa', thresholds: [2, 4], stats: { crit: .11, armorPen: .12 }, description: '잔영 기물의 치명타 확률과 방어 관통이 증가합니다.' },
  guard: { name: '방진', glyph: '▣', color: '#7fa9cf', thresholds: [2, 3, 5], stats: { armor: 8, shield: 45 }, description: '방진 기물이 보호막으로 전투를 시작합니다.' },
  sniper: { name: '정밀 조준', glyph: '⊙', color: '#ee8588', thresholds: [2, 3, 5], stats: { ad: 9, crit: .05 }, description: '정밀 조준 기물의 화력과 치명타 확률이 증가합니다.' },
  medic: { name: '복구망', glyph: '✚', color: '#76c7af', thresholds: [2, 3], team: true, stats: { hp: 30, regen: 2 }, description: '팀 전체의 체력과 회복량이 증가합니다.' },
  striker: { name: '돌격대', glyph: '◆', color: '#ead083', thresholds: [2, 3, 5], stats: { ad: 7, vamp: .06 }, description: '돌격대 기물이 피해량 일부를 체력으로 돌려받습니다.' },
});

function unit(id, name, cost, role, traits, glyph, hp, ad, armor, speed, range, mana, kind, power, abilityName) {
  return {
    id, name, cost, role, traits, glyph, color: TRAITS[traits[0]].color,
    hp, ad, armor, speed, range, mana, ability: { kind, power, name: abilityName },
  };
}

export const UNITS = Object.freeze([
  unit('brass', '브라스', 1, '전방', ['forge', 'guard'], '▰', 700, 36, 36, .56, 1, 65, 'shield', .23, '동판 차폐'),
  unit('fern', '펀', 1, '지원', ['colony', 'medic'], '✿', 460, 32, 15, .71, 3, 62, 'heal', .22, '포자 응급처치'),
  unit('relay', '릴레이', 1, '원거리', ['pulse', 'sniper'], 'ϟ', 455, 46, 14, .78, 4, 51, 'strike', 2.4, '고속 전송'),
  unit('hush', '허시', 1, '돌격', ['veil', 'striker'], '◒', 540, 53, 18, .77, 1, 60, 'pierce', 2.5, '숨은 칼날'),
  unit('bastion', '메쉬', 1, '전방', ['pulse', 'guard'], '▦', 635, 36, 35, .66, 1, 72, 'stun', 1.5, '정전 펄스'),
  unit('spike', '니들', 1, '원거리', ['colony', 'sniper'], '✦', 495, 43, 16, .76, 3, 61, 'splash', 1.6, '씨앗 폭렬'),
  unit('slag', '슬래그', 2, '돌격', ['forge', 'striker'], '⬟', 690, 57, 29, .72, 1, 65, 'splash', 2.2, '용융 충격'),
  unit('omen', '오멘', 2, '전방', ['veil', 'guard'], '◢', 750, 45, 37, .62, 1, 65, 'shield', .28, '그림자 방패'),
  unit('moss', '모스', 2, '전방', ['colony', 'guard'], '♠', 760, 40, 39, .59, 1, 66, 'stun', 1.9, '뿌리 포획'),
  unit('wave', '웨이브', 2, '지원', ['pulse', 'medic'], '≋', 540, 39, 20, .73, 3, 57, 'haste', 2.7, '가속 패킷'),
  unit('lens', '렌즈', 2, '원거리', ['veil', 'sniper'], '◉', 500, 53, 19, .84, 4, 63, 'pierce', 3.4, '초점 보정'),
  unit('rivet', '리벳', 2, '원거리', ['forge', 'sniper'], '✛', 550, 58, 23, .66, 4, 55, 'burst', 2.7, '정밀 격발'),
  unit('lichen', '라이켄', 3, '지원', ['colony', 'medic'], '❈', 650, 45, 25, .76, 3, 64, 'heal', .34, '확산 치유'),
  unit('anvil', '앤빌', 3, '전방', ['forge', 'guard'], '▣', 965, 52, 43, .55, 1, 72, 'shield', .31, '합금 장벽'),
  unit('volt', '볼트', 3, '돌격', ['pulse', 'striker'], '⟐', 770, 66, 28, .86, 1, 74, 'haste', 3.9, '과전류'),
  unit('cipher', '사이퍼', 3, '지원', ['veil', 'medic'], '◍', 625, 52, 24, .78, 3, 56, 'stun', 2.3, '신호 차단'),
  unit('thorn', '쏜', 3, '돌격', ['colony', 'striker'], '◇', 830, 58, 30, .81, 2, 61, 'pierce', 3.5, '가시 돌진'),
  unit('beacon', '비컨', 3, '원거리', ['pulse', 'sniper'], '⌖', 660, 59, 21, .85, 4, 66, 'splash', 2.8, '유도 폭격'),
  unit('foundry', '크루서블', 4, '원거리', ['forge', 'sniper'], '⬡', 735, 75, 33, .72, 4, 65, 'burst', 4.3, '가마포'),
  unit('wraith', '리프트', 4, '돌격', ['veil', 'striker'], '◑', 850, 76, 34, .94, 2, 64, 'pierce', 4.4, '차원 절삭'),
  unit('grove', '그로브', 4, '전방', ['colony', 'guard'], '♣', 1100, 51, 49, .65, 1, 76, 'heal', .38, '생체 장막'),
  unit('echo', '에코넷', 4, '지원', ['pulse', 'medic'], '▱', 750, 52, 28, .90, 4, 61, 'splash', 3.2, '공진 폭발'),
  unit('furnace', '퍼니스', 4, '돌격', ['forge', 'striker'], '▲', 930, 69, 36, .79, 1, 67, 'splash', 3.4, '회전 화염'),
  unit('halcyon', '핼시온', 5, '지원', ['pulse', 'medic', 'sniper'], '✹', 810, 70, 32, .93, 4, 61, 'heal', .43, '복구 위성'),
  unit('monolith', '모놀리스', 5, '전방', ['forge', 'guard', 'striker'], '⬣', 1280, 63, 52, .67, 1, 68, 'shield', .45, '궤도 성벽'),
  unit('eclipse', '엄브라', 5, '원거리', ['veil', 'sniper', 'striker'], '☾', 820, 81, 34, .90, 4, 69, 'splash', 4, '개기식'),
  unit('seed', '프라임 시드', 5, '전방', ['colony', 'guard', 'medic'], '✾', 1165, 60, 44, .76, 2, 71, 'stun', 2.8, '군락 지배'),
]);

function item(id, name, glyph, kind, description, stats = {}, options = {}) {
  return { id, name, glyph, kind, description, stats, ...options };
}

const COMPONENTS = [
  item('coil', '자기 코일', 'ϟ', 'component', '공격 속도 +0.07', { speed: .07 }),
  item('core', '코어 파편', '◈', 'component', '공격력 +8', { ad: 8 }),
  item('fiber', '복합 섬유', '⌗', 'component', '최대 체력 +65', { hp: 65 }),
  item('lens', '집광 렌즈', '⊙', 'component', '치명타 확률 +8%p', { crit: .08 }),
  item('plate', '완충 판재', '▰', 'component', '방어력 +9', { armor: 9 }),
  item('spark', '시동 전극', '⟐', 'component', '시작 에너지 +12', { mana: 12 }),
];

const RECIPES_AND_ITEMS = [
  ['coil', 'coil', 'accelerator', '가속 모터', '»', { speed: .19 }, '연속 공격에 특화된 구동부.'],
  ['coil', 'core', 'arcblade', '아크 커터', 'ϟ', { ad: 16, speed: .11 }, '공격력과 공격 속도를 높입니다.'],
  ['coil', 'fiber', 'leech', '회생 회로', '↯', { hp: 105, speed: .10, vamp: .16 }, '공격으로 체력을 회복합니다.'],
  ['coil', 'lens', 'seeker', '추적 스코프', '◎', { speed: .09, crit: .18, range: 1 }, '사거리를 한 칸 확장합니다.'],
  ['coil', 'plate', 'meshguard', '기동 방벽', '◇', { armor: 18, speed: .11, shield: 75 }, '가벼운 보호막을 더합니다.'],
  ['coil', 'spark', 'surge', '과급 모듈', '≋', { speed: .14, mana: 26 }, '빠르게 첫 기술을 준비합니다.'],
  ['core', 'core', 'driver', '질량 가속기', '◆', { ad: 31, armorPen: .12 }, '강한 단발 화력과 방어 관통.'],
  ['core', 'fiber', 'drill', '공성 드릴', '▽', { ad: 16, hp: 110 }, '인접 적에게 일부 공격 피해를 줍니다.', { kind: 'cleave', power: .34 }],
  ['core', 'lens', 'prism', '분열 프리즘', '✦', { ad: 22, crit: .19 }, '치명타를 노리는 고출력 광학부.'],
  ['core', 'plate', 'breaker', '장갑 절단기', '◭', { ad: 18, armor: 14, armorPen: .25 }, '상대 방어력이 높을 때 강합니다.'],
  ['core', 'spark', 'plasma', '플라스마 송신기', '✺', { ad: 19, mana: 24 }, '공격에 짧은 연소를 추가합니다.', { kind: 'burn', power: 12, duration: 2.4 }],
  ['fiber', 'fiber', 'shell', '생체 외피', '❖', { hp: 280, regen: 6 }, '최대 체력과 전투 중 회복력을 높입니다.'],
  ['fiber', 'lens', 'harvester', '수확 촉매', '✧', { hp: 95, crit: .13, vamp: .18 }, '지속 교전에 적합한 회복 장치.'],
  ['fiber', 'plate', 'bulwark', '복층 장갑', '▧', { hp: 175, armor: 27, shield: 145 }, '두꺼운 보호막으로 시작합니다.'],
  ['fiber', 'spark', 'reboot', '재기동 장치', '⟳', { hp: 130, mana: 22 }, '전투 중 한 번 체력 일부를 회복하며 재기동합니다.', { kind: 'revive', power: .24 }],
  ['lens', 'lens', 'crosshair', '교차 조준경', '⌖', { crit: .36, ad: 6 }, '치명타 확률을 크게 높입니다.'],
  ['lens', 'plate', 'diffuser', '굴절 차폐기', '▣', { crit: .13, armor: 22 }, '첫 강타를 막는 보호 장치.', { kind: 'ward' }],
  ['lens', 'spark', 'pulseoptic', '펄스 광학기', '☀', { mana: 30, crit: .17 }, '기술과 치명타를 함께 강화합니다.'],
  ['plate', 'plate', 'ironwall', '중력판', '⬢', { armor: 43, hp: 45 }, '높은 방어력과 추가 체력.'],
  ['plate', 'spark', 'capacitor', '벡터 축전지', '◊', { armor: 22, mana: 28, shield: 65 }, '전방 에너지 축전 장치.'],
  ['spark', 'spark', 'battery', '시냅스 배터리', '⚑', { mana: 49, ad: 7 }, '대량의 시작 에너지.'],
];

export const COMPONENT_IDS = Object.freeze(COMPONENTS.map(({ id }) => id));
export const RECIPES = Object.freeze(Object.fromEntries(
  RECIPES_AND_ITEMS.map(([left, right, id]) => [[left, right].sort().join('+'), id]),
));
export const ITEMS = Object.freeze([
  ...COMPONENTS,
  ...RECIPES_AND_ITEMS.map(([left, right, id, name, glyph, stats, description, effect]) =>
    item(id, name, glyph, 'equipment', description, stats, { components: [left, right], ...(effect ? { effect } : {}) })),
  item('extractor', '분리 공구', '↑', 'consumable', '선택 기물의 장착 아이템을 모두 회수합니다.', {}, { consumable: 'remove' }),
  item('recycler', '재구성 셀', '↻', 'consumable', '선택 기물의 장비를 같은 등급의 새 장비로 바꿉니다.', {}, { consumable: 'reforge' }),
  item('replicator', '복제 캡슐', '▥', 'consumable', '선택 기물과 같은 1성 기물을 한 개 더 확보합니다.', {}, { consumable: 'clone' }),
]);

function augment(id, name, description, extras) {
  return { id, name, description, ...extras };
}

export const AUGMENTS = Object.freeze([
  augment('reserves', '비상 자금', '즉시 11골드를 받습니다.', { gold: 11 }),
  augment('flightdeck', '확장 격납고', '보드 수용량이 1 증가합니다.', { boardSlots: 1 }),
  augment('steelweb', '경량 합금망', '팀 전체 방어력 +13, 시작 보호막 +42.', { stats: { armor: 13, shield: 42 } }),
  augment('afterburn', '애프터버너', '팀 전체 공격 속도 +0.13.', { stats: { speed: .13 } }),
  augment('recalibrate', '정밀 보정', '팀 전체 공격력 +11, 치명타 확률 +7%p.', { stats: { ad: 11, crit: .07 } }),
  augment('artery', '회복 배관', '팀 전체 최대 체력 +80, 초당 체력 회복 +4.', { stats: { hp: 80, regen: 4 } }),
  augment('firstspark', '선제 점화', '팀 전체 시작 에너지 +21.', { stats: { mana: 21 } }),
  augment('accelerated', '훈련 가속', '즉시 경험치 10을 받습니다.', { xp: 10 }),
  augment('investment', '투자 약정', '이자 지급 시 추가 골드를 받습니다.', { interest: 1 }),
  augment('freshstock', '재고 교환권', '무료 새로고침을 4회 받습니다.', { rerolls: 4 }),
  augment('smuggler', '회수 지원', '분리 공구 1개와 4골드를 받습니다.', { itemId: 'extractor', gold: 4 }),
  augment('blueprint', '복제 설계도', '복제 캡슐 1개와 3골드를 받습니다.', { itemId: 'replicator', gold: 3 }),
  augment('overheat', '열 회수', '팀 전체 흡혈 +13%p, 공격력 +6.', { stats: { vamp: .13, ad: 6 } }),
  augment('supply', '보급 팔레트', '복층 장갑 1개를 받습니다.', { itemId: 'bulwark' }),
  augment('sharper', '약점 데이터', '팀 전체 방어 관통 +16%p, 시작 에너지 +5.', { stats: { armorPen: .16, mana: 5 } }),
]);

const byId = (rows) => Object.freeze(Object.fromEntries(rows.map((row) => [row.id, row])));
export const UNIT_BY_ID = byId(UNITS);
export const ITEM_BY_ID = byId(ITEMS);
export const AUGMENT_BY_ID = byId(AUGMENTS);
