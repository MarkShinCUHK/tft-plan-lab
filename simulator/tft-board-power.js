const EPSILON = 1e-9;
const COLUMNS = 7;
const ROWS = 4;
const ITEM_STATS = [
  'hp', 'hpPct', 'ad', 'adPct', 'as', 'asPct', 'armor', 'mr', 'range', 'startMana', 'maxMana',
  'manaPerAttack', 'manaPerSecond', 'spellDamage', 'spellDamagePct', 'damageAmp',
];
const DAMAGE_TYPES = ['physical', 'magic', 'true'];

function numeric(value, fallback, field, low = 0, high = 1e6) {
  if (value == null || value === '') return fallback;
  if (!Number.isFinite(value) || value < low || value > high) {
    throw new Error(`${field} 입력은 ${low}~${high} 사이의 숫자여야 합니다.`);
  }
  return value;
}

function cell(value, bound, field) {
  if (!Number.isInteger(value) || value < 0 || value >= bound) {
    throw new Error(`${field} 입력은 0~${bound - 1} 사이의 정수여야 합니다.`);
  }
  return value;
}

export function boardHex(side, col, row) {
  if (side !== 'left' && side !== 'right') throw new Error('보드 방향을 확인하세요.');
  cell(col, COLUMNS, '열');
  cell(row, ROWS, '행');
  const y = side === 'left' ? ROWS - 1 - row : ROWS + row;
  const x = side === 'left' ? col : COLUMNS - 1 - col;
  return { q: x - Math.floor(y / 2), r: y };
}

export function hexDistance(left, right) {
  const dq = left.q - right.q;
  const dr = left.r - right.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

function rolePriority(role) {
  if (role === 'tank') return 0;
  if (role === 'assassin') return 2;
  return 1;
}

function equipmentStats(equipment, catalog, name) {
  const total = Object.fromEntries(ITEM_STATS.map(key => [key, 0]));
  total.adMultiplier = 1;
  for (const id of equipment) {
    const item = typeof id === 'string' && Object.hasOwn(catalog, id) ? catalog[id] : null;
    if (!item || typeof item !== 'object') throw new Error(`${name}: 등록되지 않은 장비 ${id}`);
    for (const stat of ITEM_STATS) total[stat] += numeric(item[stat], 0, stat, -1e6);
    total.adMultiplier *= numeric(item.adMultiplier, 1, '공격력 배율', 0, 10);
  }
  return total;
}

function getProfile(unit, equipment) {
  const stat = (key, fallback = 0, minimum = 0) => numeric(unit[key], fallback, key, minimum);
  const scale = (key, fallback = 0) => Math.max(0, (stat(key, fallback) + equipment[key]) * (1 + equipment[`${key}Pct`]));
  const add = (key, fallback = 0) => Math.max(0, stat(key, fallback) + equipment[key]);
  const maxMana = add('maxMana');
  const spellType = unit.spellType ?? 'magic';
  if (!DAMAGE_TYPES.includes(spellType)) throw new Error('스킬 피해 유형을 확인하세요.');
  return {
    hp: Math.max(1, scale('hp', 1)),
    ad: scale('ad') * equipment.adMultiplier,
    as: scale('as'),
    armor: stat('armor', 0, -1e6) + equipment.armor,
    mr: stat('mr', 0, -1e6) + equipment.mr,
    range: add('range', 1),
    startMana: Math.min(maxMana, add('startMana')),
    maxMana,
    manaPerAttack: add('manaPerAttack'),
    manaPerSecond: add('manaPerSecond'),
    spellDamage: scale('spellDamage'),
    spellType,
    damageFactor: Math.max(0, 1 + equipment.damageAmp),
  };
}

function prepareSide(team, side, catalog) {
  if (!Array.isArray(team) || team.length > COLUMNS * ROWS) {
    throw new Error('보드는 최대 28개 기물의 배열이어야 합니다.');
  }
  const occupied = new Set();
  const ids = new Set();
  return team.map(unit => {
    if (!unit || typeof unit.id !== 'string' || !unit.id.trim() || ids.has(unit.id)) {
      throw new Error('보드 안에서 각 기물의 ID는 고유해야 합니다.');
    }
    const position = boardHex(side, unit.col, unit.row);
    const local = `${unit.col}:${unit.row}`;
    if (occupied.has(local)) throw new Error('같은 보드 칸에 여러 기물이 배치되어 있습니다.');
    ids.add(unit.id);
    occupied.add(local);
    const name = typeof unit.name === 'string' && unit.name.trim() ? unit.name.trim() : unit.id;
    const equipment = unit.items ?? [];
    if (!Array.isArray(equipment)) throw new Error(`${name}: 장비는 ID 배열이어야 합니다.`);
    const profile = getProfile(unit, equipmentStats(equipment, catalog, name));
    return {
      id: unit.id, name, col: unit.col, row: unit.row, position, role: unit.role,
      profile, hp: profile.hp, mana: profile.startMana, casts: 0, damage: 0,
      initialTarget: null, target: null, approach: 0, firstCastAt: null,
    };
  });
}

function chooseTarget(unit, opposing) {
  let best = null;
  let distance = Infinity;
  for (const opponent of opposing) {
    if (opponent.hp <= EPSILON) continue;
    const next = hexDistance(unit.position, opponent.position);
    const preferable = !best || next < distance || (next === distance && (
      rolePriority(opponent.role) < rolePriority(best.role) ||
      (rolePriority(opponent.role) === rolePriority(best.role) &&
        (opponent.row < best.row || (opponent.row === best.row && opponent.col < best.col)))
    ));
    if (preferable) {
      best = opponent;
      distance = next;
    }
  }
  return best ? { unit: best, distance } : null;
}

function engage(unit, opponents, travelPerHex) {
  const selected = chooseTarget(unit, opponents);
  unit.target = selected?.unit ?? null;
  unit.approach = selected ? travelPerHex * Math.max(0, selected.distance - unit.profile.range) : 0;
  return selected ? { id: selected.unit.id, name: selected.unit.name, distance: selected.distance } : null;
}

function manaWhileAttacking(profile) {
  return profile.manaPerSecond + profile.manaPerAttack * profile.as;
}

function resistanceFactor(resistance) {
  return resistance >= 0 ? 100 / (100 + resistance) : 2 - 100 / (100 - resistance);
}

function firstCastEstimate(fighter, travelPerHex) {
  const { profile, initialTarget } = fighter;
  if (!initialTarget || profile.maxMana <= 0 || profile.spellDamage <= 0) return null;
  const setup = travelPerHex * Math.max(0, initialTarget.distance - profile.range);
  const remaining = profile.maxMana - profile.startMana - profile.manaPerSecond * setup;
  const rate = manaWhileAttacking(profile);
  if (remaining <= EPSILON) return setup;
  return rate > 0 ? setup + remaining / rate : null;
}

function strike(unit, dt, elapsed) {
  const { profile, target } = unit;
  const attacking = target ? Math.max(0, dt - unit.approach) : 0;
  unit.approach = Math.max(0, unit.approach - dt);

  let physical = profile.ad * profile.as * attacking;
  let magic = 0;
  let trueDamage = 0;
  if (profile.maxMana > 0 && profile.spellDamage > 0) {
    unit.mana += profile.manaPerSecond * dt + profile.manaPerAttack * profile.as * attacking;
    if (attacking > 0 && unit.mana + EPSILON >= profile.maxMana) {
      const casts = Math.floor((unit.mana + EPSILON) / profile.maxMana);
      unit.mana = Math.max(0, unit.mana - casts * profile.maxMana);
      unit.casts += casts;
      if (unit.firstCastAt == null) unit.firstCastAt = elapsed + dt;
      const spell = casts * profile.spellDamage;
      if (profile.spellType === 'physical') physical += spell;
      else if (profile.spellType === 'true') trueDamage += spell;
      else magic += spell;
    } else if (attacking === 0) unit.mana = Math.min(profile.maxMana, unit.mana);
  }
  if (!target) return 0;
  return profile.damageFactor * (physical * resistanceFactor(target.profile.armor) +
    magic * resistanceFactor(target.profile.mr) + trueDamage);
}

function applyDamage(strikes) {
  for (const [target, { total, sources }] of strikes) {
    const landed = Math.min(target.hp, total);
    target.hp -= landed;
    for (const { source, amount } of sources) source.damage += landed * (amount / total);
  }
}

function summary(team, travelPerHex) {
  const units = team.map(fighter => {
    const { id, name, hp, casts, damage, initialTarget, firstCastAt, profile } = fighter;
    const baseAttackDps = profile.ad * profile.as * profile.damageFactor;
    const spellDps = profile.maxMana > 0
      ? profile.spellDamage * manaWhileAttacking(profile) * profile.damageFactor / profile.maxMana : 0;
    return {
      id, name, hp: profile.hp, remainingHp: hp, initialTarget, casts, damageDone: damage,
      baseAttackDps, physicalDps: baseAttackDps + (profile.spellType === 'physical' ? spellDps : 0),
      magicDps: profile.spellType === 'magic' ? spellDps : 0, trueDps: profile.spellType === 'true' ? spellDps : 0,
      totalDps: baseAttackDps + spellDps,
      firstCastSeconds: firstCastEstimate(fighter, travelPerHex), firstCastAt, profile,
    };
  });
  return {
    startingHealth: units.reduce((sum, unit) => sum + unit.hp, 0),
    remainingHealth: units.reduce((sum, unit) => sum + unit.remainingHp, 0),
    survivors: units.filter(unit => unit.remainingHp > EPSILON).length,
    units,
  };
}

export function evaluateBoardPower(left, right, options = {}) {
  const maxSeconds = numeric(options.maxSeconds, 30, '추정 시간', 0.1, 120);
  const travelPerHex = numeric(options.approachSecondsPerHex, 0.45, '칸당 접근 지연', 0, 5);
  const leftTeam = prepareSide(left, 'left', options.items ?? {});
  const rightTeam = prepareSide(right, 'right', options.items ?? {});
  const all = [...leftTeam, ...rightTeam];
  const leftSet = new Set(leftTeam);
  const opponentOf = unit => leftSet.has(unit) ? rightTeam : leftTeam;
  for (const unit of all) unit.initialTarget = engage(unit, opponentOf(unit), travelPerHex);

  let time = 0;
  while (maxSeconds - time > EPSILON && leftTeam.some(unit => unit.hp > EPSILON) && rightTeam.some(unit => unit.hp > EPSILON)) {
    const dt = Math.min(0.1, maxSeconds - time);
    const damage = new Map();
    for (const unit of all) {
      if (unit.hp <= EPSILON) continue;
      if (!unit.target || unit.target.hp <= EPSILON) engage(unit, opponentOf(unit), travelPerHex);
      const amount = strike(unit, dt, time);
      if (amount <= EPSILON) continue;
      const hits = damage.get(unit.target) ?? { total: 0, sources: [] };
      hits.total += amount;
      hits.sources.push({ source: unit, amount });
      damage.set(unit.target, hits);
    }
    applyDamage(damage);
    time += dt;
  }
  const a = summary(leftTeam, travelPerHex);
  const b = summary(rightTeam, travelPerHex);
  const winner = a.survivors ? (b.survivors ? 'uncertain' : 'left') : (b.survivors ? 'right' : 'tie');
  return {
    winner, time: Number(time.toFixed(6)), left: a, right: b,
    assumptions: { maxSeconds, approachSecondsPerHex: travelPerHex, stepSeconds: 0.1 },
  };
}

export function compareBoardItem(left, right, change, options = {}) {
  const { side = 'left', unitId, itemId, replaceIndex } = change ?? {};
  if (side !== 'left' && side !== 'right') throw new Error('장비를 바꿀 보드 방향을 확인하세요.');
  const baseline = evaluateBoardPower(left, right, options);
  let found = false;
  const updated = (side === 'left' ? left : right).map(unit => {
    if (unit.id !== unitId) return unit;
    found = true;
    const items = [...(unit.items ?? [])];
    if (replaceIndex == null) items.push(itemId);
    else {
      if (!Number.isInteger(replaceIndex) || replaceIndex < 0 || replaceIndex >= items.length) {
        throw new Error('교체할 장비 위치를 확인하세요.');
      }
      items[replaceIndex] = itemId;
    }
    return { ...unit, items };
  });
  if (!found) throw new Error('장비를 바꿀 기물을 찾을 수 없습니다.');
  const equipped = evaluateBoardPower(side === 'left' ? updated : left, side === 'right' ? updated : right, options);
  const before = baseline[side].units.find(unit => unit.id === unitId);
  const after = equipped[side].units.find(unit => unit.id === unitId);
  return {
    baseline, equipped,
    delta: {
      attackDps: after.baseAttackDps - before.baseAttackDps,
      totalDps: after.totalDps - before.totalDps,
      hp: after.hp - before.hp,
      firstCastSeconds: before.firstCastSeconds == null || after.firstCastSeconds == null
        ? null : after.firstCastSeconds - before.firstCastSeconds,
      damageDone: after.damageDone - before.damageDone,
      remainingHealth: equipped[side].remainingHealth - baseline[side].remainingHealth,
    },
  };
}
