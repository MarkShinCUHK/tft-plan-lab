import { AUGMENT_BY_ID, ITEM_BY_ID, TRAITS, UNIT_BY_ID } from './data.js';

const COLUMNS = 6;
const DEPTH = 4;
const ROWS = DEPTH * 2;
const TICKS_PER_SECOND = 5;
const FRAME_INTERVAL = 3;
const OVERTIME_TICK = 22 * TICKS_PER_SECOND;
const MAX_TICKS = 150;
const STAR_MULTIPLIER = [0, 1, 1.63, 2.42];
const NEIGHBORS = {
  left: [[0, 1], [-1, 0], [1, 0], [0, -1]],
  right: [[0, -1], [1, 0], [-1, 0], [0, 1]],
};

function seededRandom(seed) {
  let state = 2166136261;
  for (const char of String(seed ?? 1)) {
    state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  }
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distance(left, right) {
  return Math.abs(left.x - right.x) + Math.abs(left.y - right.y);
}

function ticks(seconds) {
  return Math.max(1, Math.round(seconds * TICKS_PER_SECOND));
}

function definitionId(reference) {
  return typeof reference === 'string' ? reference : reference?.id;
}

function addStats(destination, source, factor = 1) {
  for (const [name, value] of Object.entries(source ?? {})) {
    if (Number.isFinite(value)) destination[name] = (destination[name] ?? 0) + value * factor;
  }
}

export function getFormationSummary(side = {}) {
  const board = Array.isArray(side) ? side : (side.board ?? []);
  const definitions = [...new Set(board.filter(Boolean).map(unit => unit.unitId))];
  const counts = new Map();
  for (const id of definitions) {
    for (const trait of UNIT_BY_ID[id]?.traits ?? []) {
      counts.set(trait, (counts.get(trait) ?? 0) + 1);
    }
  }

  const traits = [...counts.entries()].map(([id, count]) => {
    const definition = TRAITS[id];
    const thresholds = definition?.thresholds ?? [2];
    const activeThresholds = thresholds.filter(threshold => threshold <= count);
    return {
      id,
      name: definition?.name ?? id,
      count,
      active: activeThresholds.length > 0,
      rank: activeThresholds.length,
      threshold: activeThresholds.at(-1) ?? thresholds[0],
      nextThreshold: thresholds.find(threshold => threshold > count) ?? null,
    };
  }).sort((left, right) => Number(right.active) - Number(left.active) || right.count - left.count);

  return { units: board.filter(Boolean).length, traits };
}

function getModifiers(unit, activeTraits, augments) {
  const stats = {};
  for (const trait of activeTraits) {
    const rule = TRAITS[trait.id];
    if (rule?.team || unit.traits.includes(trait.id)) {
      addStats(stats, rule?.stats, trait.rank);
    }
  }

  const effects = [];
  for (const reference of augments) {
    const augment = AUGMENT_BY_ID[definitionId(reference)];
    if (augment?.trait && !unit.traits.includes(augment.trait)) continue;
    addStats(stats, augment?.stats);
    if (augment?.combatEffect) effects.push(augment.combatEffect);
  }
  return { stats, effects };
}

function effectsOf(item, effects) {
  if (item?.effect) effects.push(item.effect);
  if (Array.isArray(item?.effects)) effects.push(...item.effects);
}

function normalizeEffect(effect) {
  if (typeof effect === 'string') return { kind: effect };
  return effect ?? {};
}

function shieldAmount(effect, fighter, defaultRatio) {
  const power = effect.power ?? defaultRatio;
  return power <= 1 ? power * fighter.maxHp : power;
}

function makeFighters(side, team, random) {
  const fighters = [];
  const activeTraits = getFormationSummary(side).traits.filter(trait => trait.active);
  for (const [index, unit] of (side.board ?? []).slice(0, COLUMNS * DEPTH).entries()) {
    const definition = UNIT_BY_ID[unit?.unitId];
    if (!definition) continue;

    const { stats, effects } = getModifiers(definition, activeTraits, side.augments ?? []);
    for (const reference of unit.items ?? []) {
      const item = ITEM_BY_ID[definitionId(reference)];
      addStats(stats, item?.stats);
      effectsOf(item, effects);
    }

    const stars = clamp(Math.trunc(unit.stars ?? 1), 1, 3);
    const multiplier = STAR_MULTIPLIER[stars];
    const maxHp = Math.max(1, (definition.hp * multiplier + (stats.hp ?? 0)) * (1 + (stats.healthPct ?? 0)));
    const maxMana = Math.max(15, definition.mana ?? 60);
    const localX = index % COLUMNS;
    const localY = Math.floor(index / COLUMNS);
    const fighter = {
      id: unit.id ?? `${team}-${index}`,
      unitId: unit.unitId,
      team,
      name: definition.name,
      role: definition.role,
      ability: definition.ability,
      stars,
      x: team === 'left' ? localX : COLUMNS - 1 - localX,
      y: team === 'left' ? DEPTH - 1 - localY : DEPTH + localY,
      hp: maxHp,
      maxHp,
      ad: Math.max(1, definition.ad * multiplier + (stats.ad ?? 0)),
      armor: definition.armor + (stats.armor ?? 0),
      speed: clamp((definition.speed + (stats.speed ?? 0)) * (1 + (stats.speedPct ?? 0)), 0.25, 3),
      range: clamp((definition.range ?? 1) + (stats.range ?? 0), 1, 8),
      maxMana,
      mana: clamp(stats.mana ?? 0, 0, maxMana),
      crit: clamp(0.1 + (stats.crit ?? 0), 0, 0.8),
      vamp: clamp(stats.vamp ?? 0, 0, 0.6),
      regen: Math.max(0, stats.regen ?? 0),
      armorPen: clamp(stats.armorPen ?? 0, 0, 0.8),
      damagePct: Math.max(-0.8, stats.damagePct ?? 0),
      shield: Math.max(0, stats.shield ?? 0),
      effects: effects.map(normalizeEffect),
      nextAttack: 1 + Math.floor(random() * 3),
      nextMove: Math.floor(random() * 3),
      initiative: random(),
      swingCount: 0,
      stunUntil: 0,
      hasteUntil: 0,
      hasteBonus: 0,
      shieldUntil: ticks(7),
      burn: null,
      usedRevive: false,
      usedWard: false,
    };
    for (const effect of fighter.effects) {
      if (effect.kind === 'guard') fighter.shield += shieldAmount(effect, fighter, 0.16);
    }
    fighters.push(fighter);
  }
  return fighters;
}

function captureUnit(fighter) {
  return {
    id: fighter.id,
    unitId: fighter.unitId,
    side: fighter.team,
    x: fighter.x,
    y: fighter.y,
    hp: Math.round(fighter.hp),
    maxHp: Math.round(fighter.maxHp),
    mana: Math.round(fighter.mana),
    maxMana: Math.round(fighter.maxMana),
    shield: Math.round(fighter.shield),
    alive: fighter.hp > 0,
    stars: fighter.stars,
  };
}

function getTarget(fighter, enemies) {
  let closest;
  let best = Infinity;
  for (const enemy of enemies) {
    if (enemy.hp <= 0) continue;
    const priority = distance(fighter, enemy) + enemy.hp / enemy.maxHp * 0.25 + enemy.initiative * 0.008;
    if (priority < best) {
      best = priority;
      closest = enemy;
    }
  }
  return closest;
}

function getStep(fighter, target, occupied) {
  // The arena is small and unweighted; breadth-first search also handles blocked corridors.
  const start = fighter.y * COLUMNS + fighter.x;
  const visited = new Set([start]);
  const queue = [{ x: fighter.x, y: fighter.y, first: null }];
  const neighbors = NEIGHBORS[fighter.team];

  for (let cursor = 0; cursor < queue.length; cursor++) {
    const current = queue[cursor];
    for (const [dx, dy] of neighbors) {
      const x = current.x + dx;
      const y = current.y + dy;
      const index = y * COLUMNS + x;
      if (x < 0 || x >= COLUMNS || y < 0 || y >= ROWS || visited.has(index) || occupied.get(index)?.hp > 0) continue;
      const next = { x, y };
      const first = current.first ?? next;
      if (distance(next, target) <= fighter.range) return first;
      visited.add(index);
      queue.push({ ...next, first });
    }
  }
  return null;
}

function sustainFactor(tick) {
  return tick >= OVERTIME_TICK ? 0.45 : 1;
}

function restore(fighter, source, amount, tick, emit) {
  if (fighter.hp <= 0) return;
  const healing = Math.min(fighter.maxHp - fighter.hp, amount * sustainFactor(tick));
  if (healing < 1) return;
  fighter.hp += healing;
  emit('heal', source, fighter, `${fighter.name} 회복`, healing);
}

function absorb(fighter, source, amount, tick, emit) {
  if (fighter.hp <= 0) return;
  const shieldAdded = Math.min(fighter.maxHp * 0.9 - fighter.shield, amount * sustainFactor(tick));
  if (shieldAdded <= 0) return;
  fighter.shield += shieldAdded;
  fighter.shieldUntil = Math.max(fighter.shieldUntil, tick + ticks(4));
  emit('shield', source, fighter, `${fighter.name} 보호막`, shieldAdded);
}

function dealDamage(source, target, raw, kind, tick, emit) {
  if (target.hp <= 0 || raw <= 0) return 0;
  const effectiveArmor = Math.max(0, target.armor * (1 - source.armorPen) * (kind === 'skill' ? 0.55 : 1));
  const pressure = 1 + Math.max(0, tick - OVERTIME_TICK) * 0.045;
  const damage = raw * (1 + source.damagePct) * pressure * 100 / (100 + effectiveArmor);
  const blocked = Math.min(target.shield, damage);
  const healthDamage = Math.min(target.hp, damage - blocked);
  target.shield -= blocked;
  target.hp -= healthDamage;
  target.mana = Math.min(target.maxMana, target.mana + (healthDamage > 0 ? 3 + healthDamage / target.maxHp * 20 : 0));
  emit(kind, source, target, `${source.name} → ${target.name}`, damage);

  if (target.hp <= 0) {
    const revival = target.effects.find(effect => effect.kind === 'revive');
    if (revival && !target.usedRevive) {
      target.usedRevive = true;
      target.hp = target.maxHp * clamp(revival.power ?? 0.23, 0.05, 0.8);
      target.stunUntil = tick + ticks(1.3);
      target.burn = null;
      emit('revive', target, target, `${target.name} 재정비`);
    } else {
      emit('defeat', source, target, `${target.name} 전투 이탈`);
    }
  } else if (!target.usedWard && target.hp / target.maxHp <= 0.5) {
    const ward = target.effects.find(effect => effect.kind === 'ward');
    if (ward) {
      target.usedWard = true;
      absorb(target, target, shieldAmount(ward, target, 0.24), tick, emit);
    }
  }

  if (source.vamp && source !== target) restore(source, source, healthDamage * source.vamp, tick, emit);
  return healthDamage;
}

function basicAttack(fighter, target, enemies, tick, random, emit) {
  fighter.swingCount++;
  const critical = random() < fighter.crit;
  const dealt = dealDamage(fighter, target, fighter.ad * (critical ? 1.55 : 1), 'attack', tick, emit);
  fighter.mana = Math.min(fighter.maxMana, fighter.mana + 14);
  for (const effect of fighter.effects) {
    if (effect.kind === 'siphon') restore(fighter, fighter, dealt * (effect.power ?? 0.19), tick, emit);
    if (effect.kind === 'burn' && target.hp > 0) {
      const value = effect.power ?? 0.28;
      const power = value <= 1 ? fighter.ad * value : value;
      if (!target.burn || target.burn.power <= power) {
        target.burn = { source: fighter, power, until: tick + ticks(effect.duration ?? 3), next: target.burn?.next ?? tick + ticks(1) };
      }
    }
    if (effect.kind === 'execute' && target.hp > 0 && target.hp / target.maxHp <= (effect.power ?? 0.12)) {
      dealDamage(fighter, target, target.maxHp * 3, 'skill', tick, emit);
    }
    if (effect.kind === 'cleave' && fighter.swingCount % 3 === 0) {
      for (const nearby of enemies.filter(enemy => enemy !== target && enemy.hp > 0 && distance(enemy, target) <= (effect.radius ?? 1))) {
        dealDamage(fighter, nearby, fighter.ad * (effect.power ?? 0.45), 'skill', tick, emit);
      }
    }
  }
}

function getSkillTargets(fighter, primary, enemies, range, limit) {
  return enemies.filter(enemy => enemy !== primary && enemy.hp > 0 && distance(enemy, primary) <= range)
    .sort((left, right) => distance(left, primary) - distance(right, primary) || distance(left, fighter) - distance(right, fighter))
    .slice(0, limit);
}

function castAbility(fighter, primary, allies, enemies, tick, emit) {
  const ability = fighter.ability;
  if (!ability || fighter.mana < fighter.maxMana) return false;
  const targetDistance = distance(fighter, primary);
  const support = ['heal', 'shield', 'haste'].includes(ability.kind);
  if (!support && targetDistance > fighter.range + (ability.kind === 'pierce' ? 2 : 1)) return false;
  const power = ability.power ?? 1.6;
  const hurtAllies = allies.filter(ally => ally.hp > 0 && distance(ally, fighter) <= (ability.radius ?? 3))
    .sort((left, right) => left.hp / left.maxHp - right.hp / right.maxHp);
  if (ability.kind === 'heal' && (hurtAllies[0]?.hp ?? 1) / (hurtAllies[0]?.maxHp ?? 1) >= 0.91) return false;

  fighter.mana = 0;
  emit('cast', fighter, support ? null : primary, `${fighter.name} · ${ability.name ?? '기술 발동'}`);
  switch (ability.kind) {
    case 'shield':
      for (const ally of hurtAllies.slice(0, ability.targets ?? 1)) absorb(ally, fighter, ally.maxHp * power, tick, emit);
      break;
    case 'heal':
      for (const ally of hurtAllies.slice(0, ability.targets ?? 1)) restore(ally, fighter, ally.maxHp * power, tick, emit);
      break;
    case 'haste':
      fighter.hasteUntil = tick + ticks(ability.duration ?? 4);
      fighter.hasteBonus = ability.haste ?? 0.55;
      if (targetDistance <= fighter.range) dealDamage(fighter, primary, fighter.ad * power, 'skill', tick, emit);
      break;
    case 'splash': {
      const others = getSkillTargets(fighter, primary, enemies, ability.radius ?? 2, (ability.targets ?? 4) - 1);
      for (const target of [primary, ...others]) dealDamage(fighter, target, fighter.ad * power * (target === primary ? 1 : 0.62), 'skill', tick, emit);
      break;
    }
    case 'stun':
      dealDamage(fighter, primary, fighter.ad * power, 'skill', tick, emit);
      primary.stunUntil = Math.max(primary.stunUntil, tick + ticks(ability.duration ?? 1.8));
      break;
    case 'pierce': {
      const others = getSkillTargets(fighter, primary, enemies, ability.radius ?? 2, (ability.targets ?? 3) - 1);
      for (const target of [primary, ...others]) dealDamage(fighter, target, fighter.ad * power * (target === primary ? 1 : 0.82), 'skill', tick, emit);
      break;
    }
    case 'burst':
      dealDamage(fighter, primary, fighter.ad * power * (primary.hp / primary.maxHp < 0.5 ? 1.24 : 1), 'skill', tick, emit);
      break;
    case 'strike':
    default:
      dealDamage(fighter, primary, fighter.ad * power, 'skill', tick, emit);
      break;
  }
  return true;
}

function processTimers(fighters, tick, emit) {
  for (const fighter of fighters) {
    if (fighter.hp <= 0) continue;
    if (tick >= fighter.shieldUntil) fighter.shield = 0;
    if (fighter.regen && tick % TICKS_PER_SECOND === 0) restore(fighter, fighter, fighter.regen, tick, emit);

    const burn = fighter.burn;
    if (!burn) continue;
    if (tick > burn.until) {
      fighter.burn = null;
    } else if (tick >= burn.next) {
      dealDamage(burn.source, fighter, burn.power, 'burn', tick, emit);
      burn.next += TICKS_PER_SECOND;
    }
  }
}

function resolveWinner(survivors, remainingHealth, timedOut) {
  if (survivors.left === 0 && survivors.right === 0) return 'draw';
  if (survivors.right === 0) return 'left';
  if (survivors.left === 0) return 'right';
  if (!timedOut) return 'draw';
  if (survivors.left !== survivors.right) return survivors.left > survivors.right ? 'left' : 'right';

  const margin = Math.max(25, Math.max(remainingHealth.left, remainingHealth.right) * 0.02);
  if (Math.abs(remainingHealth.left - remainingHealth.right) <= margin) return 'draw';
  return remainingHealth.left > remainingHealth.right ? 'left' : 'right';
}

export function simulateCombat(leftSide, rightSide, seed, options = {}) {
  const random = seededRandom(seed);
  const left = makeFighters(leftSide, 'left', random);
  const right = makeFighters(rightSide, 'right', random);
  const order = [...left, ...right].sort((first, second) => first.initiative - second.initiative);
  const events = [];
  const frames = [];
  const record = options.record !== false;
  let frameCursor = 0;
  let tick = 0;

  function emit(type, actor, target, text, amount) {
    if (!record) return;
    events.push({
      time: tick / TICKS_PER_SECOND,
      type,
      side: actor?.team ?? null,
      actorId: actor?.id ?? null,
      targetId: target?.id ?? null,
      text,
      amount: amount === undefined ? null : Math.round(amount),
    });
  }

  function capture() {
    if (!record) return;
    frames.push({ time: tick / TICKS_PER_SECOND, units: order.map(captureUnit), events: events.slice(frameCursor) });
    frameCursor = events.length;
  }

  function bothAlive() {
    return left.some(fighter => fighter.hp > 0) && right.some(fighter => fighter.hp > 0);
  }

  capture();
  while (tick < MAX_TICKS && bothAlive()) {
    tick++;
    if (tick === OVERTIME_TICK) emit('overtime', null, null, '연장전 · 피해량 증가, 회복과 보호막 감소');
    processTimers(order, tick, emit);
    const occupied = new Map(order.filter(unit => unit.hp > 0).map(unit => [unit.y * COLUMNS + unit.x, unit]));
    for (const fighter of order) {
      if (fighter.hp <= 0 || fighter.stunUntil > tick) continue;
      const allies = fighter.team === 'left' ? left : right;
      const enemies = fighter.team === 'left' ? right : left;
      const target = getTarget(fighter, enemies);
      if (!target) break;

      if (tick >= fighter.nextAttack && castAbility(fighter, target, allies, enemies, tick, emit)) {
        fighter.nextAttack = tick + ticks(0.6);
      } else if (distance(fighter, target) <= fighter.range) {
        if (tick >= fighter.nextAttack) {
          basicAttack(fighter, target, enemies, tick, random, emit);
          const haste = fighter.hasteUntil > tick ? fighter.hasteBonus : 0;
          fighter.nextAttack = tick + ticks(1 / (fighter.speed + haste));
        }
      } else if (tick >= fighter.nextMove) {
        const step = getStep(fighter, target, occupied);
        if (step) {
          occupied.delete(fighter.y * COLUMNS + fighter.x);
          fighter.x = step.x;
          fighter.y = step.y;
          occupied.set(fighter.y * COLUMNS + fighter.x, fighter);
        }
        fighter.nextMove = tick + ticks(step ? 0.58 : 0.36);
      }
    }
    if (tick < MAX_TICKS && tick % FRAME_INTERVAL === 0) capture();
  }

  const survivors = {
    left: left.filter(fighter => fighter.hp > 0).length,
    right: right.filter(fighter => fighter.hp > 0).length,
  };
  const remainingHealth = {
    left: Math.round(left.reduce((total, fighter) => total + fighter.hp, 0)),
    right: Math.round(right.reduce((total, fighter) => total + fighter.hp, 0)),
  };
  const timedOut = tick >= MAX_TICKS && survivors.left > 0 && survivors.right > 0;
  const winner = resolveWinner(survivors, remainingHealth, timedOut);
  if (timedOut) emit('time', null, null, '시간 종료 · 생존 기물 수와 남은 체력으로 승부 판정');
  if (frames.at(-1)?.time !== tick / TICKS_PER_SECOND) capture();
  return { winner, survivors, remainingHealth, duration: tick / TICKS_PER_SECOND, timedOut, events, frames };
}
