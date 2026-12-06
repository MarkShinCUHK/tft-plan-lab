import { createGame, getActions, applyAction, boardCapacity, roundLabel } from './engine.js';
import { UNIT_BY_ID, ITEM_BY_ID, AUGMENT_BY_ID, TRAITS, RECIPES, CONFIG } from './data.js';
import { getFormationSummary } from './combat.js';
import { compareActions, chooseAutoAction } from './analysis.js';

const app = document.getElementById('app');
const announcer = document.getElementById('announcer');
const SAVE_KEY = 'orbital-arena.save.v1';
const DEFAULT_SEED = '10619';
const phaseNames = { choice: '선택', plan: '편성', combat: '전투 결과', finished: '경기 종료' };
const choiceNames = { augment: '증강 선택', draft: '공급품 선택', reward: '전리품 선택', opening: '출격 준비' };
const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const shopHotkeys = { KeyR: 'reroll', KeyX: 'buyXp', KeyL: 'toggleLock' };

let state = restoreGame() ?? createGame(DEFAULT_SEED);
let seedInput = String(state.seed);
let selection = null;
let selectedItem = null;
let scoutId = null;
let past = [];
let message = '';
let objective = 'top4';
let actionListOpen = false;
let actionFilter = '';
let actionLimit = 80;
const comparisonIds = new Set();
let analysis = { status: 'idle', rows: [] };
let previewToken = 0;
let replayIndex = 0;
let replayTimer = null;
let replaySpeed = 3;
let expandedControls = false;
let autoplayTimer = null;
let dragSource = null;
let activeDropTarget = null;
let replayRound = null;

function restoreGame() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (saved?.players?.length !== 8 || !phaseNames[saved?.phase]) return null;
    getActions(saved);
    return saved;
  } catch {
    return null;
  }
}

function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); }
  catch { /* Gameplay remains available when local storage is unavailable. */ }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function fmt(value) {
  return Number.isFinite(value) ? number.format(value) : '—';
}

function pct(value) {
  return Number.isFinite(value) ? `${fmt(value * 100)}%` : '—';
}

function unitData(unit) {
  return UNIT_BY_ID[unit?.unitId] ?? {};
}

function itemData(id) {
  return ITEM_BY_ID[id] ?? {};
}

function colorFor(unit) {
  return /^#[\da-f]{3,8}$/i.test(unit?.color ?? '') ? unit.color : '#55899e';
}

function makeButton(label, attrs, variant = '') {
  return `<button type="button" class="button ${variant}" ${attrs}>${escapeHtml(label)}</button>`;
}

function actionButton(actions, id, label, variant = '', extra = '') {
  return makeButton(label ?? actions.get(id)?.label ?? '선택',
    `data-action="${escapeHtml(id)}" ${actions.has(id) ? '' : 'disabled'} ${extra}`, variant);
}

function panelHeading(title, right = '') {
  return `<header class="panel-heading"><h2>${escapeHtml(title)}</h2>${right}</header>`;
}

function unitGlyph(data, large = false) {
  return `<span class="unit-glyph${large ? ' large' : ''}" style="--unit-accent:${colorFor(data)}" aria-hidden="true">${escapeHtml(data.glyph || data.name?.[0] || '◇')}</span>`;
}

function missionStat(label, value, variant = '', aux = '') {
  return `<div><span class="mission-label">${escapeHtml(label)}</span><strong class="mission-value ${variant}">${escapeHtml(value)}</strong>${aux ? `<span class="sub-stat">${escapeHtml(aux)}</span>` : ''}</div>`;
}

function renderHeader(player) {
  const streak = player.streak || 0;
  const alive = state.players.filter(entry => entry.hp > 0).length;
  return `<header class="topbar">
    <div class="brand"><div class="brand-mark" aria-hidden="true"></div><div><h1>오비탈 아레나</h1><p>오토배틀러 시뮬레이터</p></div></div>
    <div class="toolbar">
      <form id="seed-form" class="seed-form">
        <label class="seed-field">시드 <input id="seed-input" aria-label="새 경기 시드" maxlength="32" value="${escapeHtml(seedInput)}" autocomplete="off"></label>
        <button class="button ghost" type="submit">새 경기</button>
      </form>
      ${makeButton('되돌리기', `data-command="undo" ${past.length ? '' : 'disabled'}`, 'ghost')}
      ${makeButton(autoplayTimer ? '자동 중지' : '자동 진행', `data-command="autoplay" aria-pressed="${Boolean(autoplayTimer)}" ${state.phase === 'finished' ? 'disabled' : ''}`, 'ghost')}
      ${document.fullscreenEnabled ? makeButton(document.fullscreenElement ? '창 모드' : '전체 화면',
        `id="fullscreen-toggle" data-command="fullscreen" aria-pressed="${Boolean(document.fullscreenElement)}"`, 'ghost') : ''}
    </div>
  </header>
  <div class="shell"><section class="mission" aria-label="경기 상태">
    ${missionStat('라운드', roundLabel(state))}
    ${missionStat('내구도', fmt(Math.max(0, player.hp)), 'health')}
    ${missionStat('보유 골드', fmt(player.gold), 'gold')}
    ${missionStat('레벨', fmt(player.level), 'level', `XP ${fmt(player.xp)}`)}
    ${missionStat('연속 전투', streak ? `${Math.abs(streak)}${streak > 0 ? '승' : '패'}` : '—', 'streak')}
    ${missionStat('현재 단계', phaseNames[state.phase] ?? state.phase, 'mission-phase', `${alive}팀 생존`)}
  </section>`;
}

function renderRankings() {
  const ranked = [...state.players].sort((left, right) => {
    if (left.placement != null && right.placement != null) return left.placement - right.placement;
    if (left.placement != null) return 1;
    if (right.placement != null) return -1;
    return right.hp - left.hp;
  });
  const maxHp = CONFIG.startHp ?? CONFIG.startingHp ?? 100;
  return `<section class="panel" aria-label="참가 부대">
    ${panelHeading('참가 부대', `<span class="chip">${ranked.length}</span>`)}
    <div class="panel-body"><ol class="panel-list">${ranked.map((unit, index) => {
      const isPlayer = unit.id === state.players[0].id;
      const healthWidth = Math.min(100, Math.max(0, (unit.hp / maxHp) * 100));
      const active = unit.id === (scoutId ?? state.players[0].id);
      return `<li><button type="button" class="rail-unit${isPlayer ? ' is-player' : ''}${unit.hp <= 0 ? ' is-out' : ''}"
        data-scout="${escapeHtml(unit.id)}" aria-pressed="${active}" title="${escapeHtml(`${unit.name} 보드 살펴보기`)}">
        <span class="rail-rank">${escapeHtml(unit.placement ?? index + 1)}</span>
        <span class="rail-info">
          <span class="rail-unit-name">${escapeHtml(unit.name)}${isPlayer && unit.name !== '나' ? ' · 나' : ''}</span>
          <span class="rail-metrics"><span>Lv.${fmt(unit.level)}</span><span>${unit.hp > 0 ? `${fmt(unit.hp)} HP` : '탈락'}</span></span>
          <span class="health-track" aria-hidden="true"><span style="width:${healthWidth}%"></span></span>
        </span></button></li>`;
    }).join('')}</ol></div>
  </section>`;
}

function renderTraits(player) {
  const formation = getFormationSummary(player);
  const traits = [...(formation.traits ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || b.count - a.count);
  return `<section class="panel">${panelHeading('전술 특성')}
    <div class="panel-body">${traits.length ? `<ul class="panel-list">${traits.map(trait => `<li class="trait-row${trait.active ? ' active' : ''}" title="${escapeHtml(TRAITS[trait.id]?.description ?? '')}">
      <strong>${escapeHtml(trait.name)}</strong><span class="trait-level">${fmt(trait.count)}</span>
      <span class="trait-next">${trait.active ? `활성 ${fmt(trait.threshold)}` : `${fmt(trait.nextThreshold)} 필요`}</span></li>`).join('')}</ul>` : '<p class="empty-panel">기물을 배치하면 특성이 표시됩니다.</p>'}
      ${player.augments.length ? `<ul class="panel-list trait-list secondary" aria-label="보유 증강">${player.augments.map(id => `<li class="augment-entry" title="${escapeHtml(AUGMENT_BY_ID[id]?.description ?? '')}">${escapeHtml(AUGMENT_BY_ID[id]?.name ?? id)}</li>`).join('')}</ul>` : ''}
    </div></section>`;
}

function slotName(zone, index) {
  return zone === 'board' ? `배치 ${Math.floor(index / 6) + 1}행 ${index % 6 + 1}열` : `대기석 ${index + 1}`;
}

function moveId(from, zone, index) {
  return `move:${from.zone}:${from.index}:${zone}:${index}`;
}

function equipId(itemIndex, zone, index) {
  return `equip:${itemIndex}:${zone}:${index}`;
}

function buyToId(shopIndex, zone, index) {
  return `buyTo:${shopIndex}:${zone}:${index}`;
}

function craftId(first, second) {
  return `craft:${Math.min(first, second)}:${Math.max(first, second)}`;
}

function renderCell(unit, zone, index, actions, readonly = false) {
  const data = unitData(unit);
  const chosen = !readonly && selection?.zone === zone && selection.index === index;
  const target = !readonly && ((selection && actions.has(moveId(selection, zone, index))) ||
    (selectedItem != null && actions.has(equipId(selectedItem, zone, index))));
  const gearNames = (unit?.items ?? []).map(id => itemData(id).name ?? id);
  const label = `${slotName(zone, index)} · ${unit ? `${data.name ?? unit.unitId} ${unit.stars ?? 1}성${gearNames.length ? ` · ${gearNames.join(', ')}` : ''}` : '빈칸'}`;
  const tag = readonly ? 'div' : 'button';
  return `<${tag} class="board-cell ${unit ? 'has-unit' : 'is-empty'}${chosen ? ' is-selected' : ''}${target ? ' is-target' : ''}"
    style="--unit-accent:${colorFor(data)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"
    ${readonly ? 'role="img"' : `type="button" data-cell="${zone}:${index}" aria-pressed="${Boolean(chosen)}" ${unit && state.phase === 'plan' ? 'draggable="true"' : ''}`}>
      ${unit ? `<span class="cell-stars" aria-hidden="true">${'★'.repeat(Math.min(unit.stars ?? 1, 3))}</span>${unitGlyph(data)}
      <span class="cell-name">${escapeHtml(data.name ?? unit.unitId)}</span>
      ${(unit.items ?? []).length ? `<span class="cell-gear" aria-hidden="true">${unit.items.map(() => '<i></i>').join('')}</span>` : ''}` : ''}
    </${tag}>`;
}

function renderField(player, actions) {
  const inspected = state.players.find(entry => entry.id === scoutId && entry.id !== player.id);
  const fieldPlayer = inspected ?? player;
  const centralReplay = !inspected && showCentralReplay();
  const units = fieldPlayer.board.filter(Boolean).length;
  const cap = boardCapacity(fieldPlayer);
  const canOptimize = actions.has('optimizeBoard');
  const sell = selection && actions.get(`sell:${selection.zone}:${selection.index}`);
  return `<section class="panel field${centralReplay ? ' in-combat' : ''}">
    ${panelHeading(inspected ? `${inspected.name} 보드` : centralReplay ? '교전 구역' : '전술 보드',
      centralReplay ? `<strong>${escapeHtml(state.lastCombat?.label ?? roundLabel(state))}</strong>` :
        `<strong aria-label="배치 ${units}/${cap}">배치 ${units} / ${fmt(cap)}</strong>`)}
    ${centralReplay ? renderBattlefield() : `<div class="board-wrap">
      <div class="board-frame"><div class="frontline">전방</div>
        <div class="board" aria-label="6열 4행 배치 보드">${fieldPlayer.board.map((unit, index) =>
          renderCell(unit, 'board', index, actions, Boolean(inspected))).join('')}</div>
      </div>
    </div>`}
    <div class="bench-zone">
      <div class="status-line"><h3>대기석 <span>${fieldPlayer.bench.filter(Boolean).length}/${fieldPlayer.bench.length}</span></h3>
        ${inspected ? makeButton('내 보드', 'data-command="my-board"', 'ghost') : `<div class="field-controls">
          ${canOptimize ? actionButton(actions, 'optimizeBoard', '자동 편성', 'ghost') : ''}
          ${state.phase === 'plan' ? makeButton(sell ? `판매 +${sell.gain} G` : '판매 구역',
            'data-command="sell-unit" data-drop-sell title="기물을 여기로 끌어 판매하거나 선택한 기물에 Delete" aria-keyshortcuts="Delete"',
            'ghost sell-target') : ''}
        </div>`}</div>
      <div class="bench" aria-label="대기석">${fieldPlayer.bench.map((unit, index) =>
        renderCell(unit, 'bench', index, actions, Boolean(inspected) || centralReplay)).join('')}</div>
      ${state.phase === 'plan' && !inspected ? `<details class="control-help"${expandedControls ? ' open' : ''}>
        <summary>조작 안내</summary>
        <p>상점 기물을 빈 칸에 끌어 구매합니다. 기물은 끌어 이동·교대·판매하고, 장비는 기물이나 다른 재료에 놓습니다. 두 곳을 차례로 선택해도 기물을 이동하거나 장비를 적용할 수 있습니다.</p>
        <p><kbd>1–5</kbd> 구매 · <kbd>R</kbd> 리롤 · <kbd>X</kbd> 경험치 · <kbd>L</kbd> 잠금 · <kbd>Del</kbd> 선택 기물 판매 · <kbd>Space</kbd> 전투/다음 라운드</p>
      </details>` : ''}
    </div>
  </section>`;
}

function renderShop(actions) {
  const lock = state.locked ? '잠금 해제' : '상점 잠금';
  return `<section class="panel shop-panel">
    ${panelHeading('기물 상점', `<div class="shop-commands">
      ${actionButton(actions, 'toggleLock', lock, 'ghost', `aria-pressed="${Boolean(state.locked)}" title="L · 상점 잠금" aria-keyshortcuts="L"`)}
      ${actionButton(actions, 'buyXp', actions.get('buyXp')?.label || 'XP 구매', 'ghost', 'title="X · 경험치 구매" aria-keyshortcuts="X"')}
      ${actionButton(actions, 'reroll', actions.get('reroll')?.label || '리롤', 'ghost', 'title="R · 상점 리롤" aria-keyshortcuts="R"')}
    </div>`)}
    <div class="shop">${state.shop.map((id, index) => {
      if (!id) return '<div class="shop-card is-empty" aria-label="빈 상점 슬롯">슬롯 비움</div>';
      const unit = UNIT_BY_ID[id] ?? {};
      const purchase = actions.get(`buy:${index}`);
      const cost = purchase?.cost ?? unit.cost;
      const label = `${unit.name ?? id} 구매 · ${cost ?? '?'} 골드`;
      return `<button type="button" class="shop-card" style="--unit-accent:${colorFor(unit)}" data-action="buy:${index}" data-offer="${index}"
       ${purchase ? 'draggable="true"' : 'disabled'} aria-label="${escapeHtml(label)}" aria-keyshortcuts="${index + 1}" title="${escapeHtml(label)}">
      <span class="shop-shortcut" aria-hidden="true">${index + 1}</span><span class="shop-cost">${fmt(cost)} G</span>${unitGlyph(unit, true)}
      <strong class="shop-name">${escapeHtml(unit.name ?? id)}</strong>
      <span class="shop-trait">${escapeHtml((unit.traits ?? []).map(trait => TRAITS[trait]?.name ?? trait).join(' · ') || unit.role || '')}</span></button>`;
    }).join('')}</div>
  </section>`;
}

function handleIngredientDisplay(value) {
  if (value && typeof value === 'object') return value.id;
  return value;
}

function renderInventory(player, actions) {
  const items = player.inventory;
  const currentId = selectedItem == null ? null : items[selectedItem];
  const current = itemData(currentId);
  const unit = selection ? player[selection.zone][selection.index] : null;
  const unitInfo = unitData(unit);
  const recipes = currentId ? Object.entries(RECIPES).filter(([key]) => key.split('+').includes(currentId)) : [];
  return `<section class="panel inventory-panel">
    ${panelHeading('장비 보관함', `<span class="chip">${items.length}</span>`)}
    <div class="panel-body">
      ${items.length ? `<div class="inventory-grid" aria-label="보관함 장비">${items.map((id, index) => {
        const item = itemData(id);
        const related = selectedItem != null && actions.has(craftId(selectedItem, index));
        return `<button type="button" class="item-button${selectedItem === index ? ' is-selected' : ''}${related ? ' is-recipe' : ''}"
           data-item="${index}" ${state.phase === 'plan' ? 'draggable="true"' : ''} aria-pressed="${selectedItem === index}" aria-label="${escapeHtml(item.name ?? id)}" title="${escapeHtml(item.name ?? id)}">
           <span class="item-symbol" aria-hidden="true">${escapeHtml(item.glyph || '◇')}</span><small class="item-mini">${escapeHtml(item.name ?? id)}</small></button>`;
      }).join('')}</div>` : '<p class="empty-panel">보유 장비가 없습니다.</p>'}
      ${currentId ? `<div class="item-detail"><strong>${escapeHtml(current.name ?? currentId)}</strong>
        <p>${escapeHtml(current.description ?? current.desc ?? '기물을 선택해 장비를 적용할 수 있습니다.')}</p>
        ${recipes.length ? `<ul class="recipe-list" aria-label="제작법">${recipes.map(([key, output]) => {
          const parts = key.split('+');
          const partner = parts[parts[0] === currentId ? 1 : 0];
          const product = itemData(handleIngredientDisplay(output));
          return `<li><span>${escapeHtml(itemData(partner).name ?? partner)}</span><span aria-hidden="true">›</span><strong>${escapeHtml(product.name ?? handleIngredientDisplay(output))}</strong></li>`;
        }).join('')}</ul>` : ''}
      </div>` : ''}
      ${unit ? `<div class="unit-detail">
        <div class="unit-summary">${unitGlyph(unitInfo, true)}<div><strong>${escapeHtml(unitInfo.name ?? unit.unitId)} · ${fmt(unit.stars)}성</strong><p>${escapeHtml(unitInfo.ability?.name ?? unitInfo.role ?? '')}</p></div></div>
        <div class="tag-list">${(unit.items ?? []).map(id => `<span class="chip">${escapeHtml(itemData(id).name ?? id)}</span>`).join('')}</div>
        <div class="inline-buttons">${actionButton(actions, `sell:${selection.zone}:${selection.index}`, '판매', 'danger')}
          ${selectedItem != null ? actionButton(actions, equipId(selectedItem, selection.zone, selection.index), '장비 적용') : ''}
          ${makeButton('선택 해제', 'data-command="deselect"', 'ghost')}
        </div>
      </div>` : ''}
    </div>
  </section>`;
}

function resultDescription(last) {
  if (!last) return '';
  const winner = last.winner === 'left' ? '승리' : last.winner === 'right' ? '패배' : '무승부';
  const detail = [];
  if (last.opponent?.name) detail.push(last.opponent.name);
  if (last.damage) detail.push(`피해 ${fmt(last.damage)}`);
  if (last.income) detail.push(`수입 ${fmt(last.income)} G`);
  return `<div class="result-badge">${winner}</div>${detail.length ? `<p class="round-result-stats">${escapeHtml(detail.join(' · '))}</p>` : ''}`;
}

function renderChoice(choice, actions) {
  const option = UNIT_BY_ID[choice.unitId] ?? ITEM_BY_ID[choice.itemId] ?? {};
  const id = `choose:${choice.id}`;
  return `<button type="button" class="choice-card" data-action="${escapeHtml(id)}" ${actions.has(id) ? '' : 'disabled'}>
    <span class="choice-glyph" aria-hidden="true">${escapeHtml(option.glyph || (choice.gold ? '◌' : '✦'))}</span>
    <span><strong>${escapeHtml(choice.label ?? option.name)}</strong>${choice.description ? `<small>${escapeHtml(choice.description)}</small>` : ''}</span><span class="action-word">선택</span></button>`;
}

function renderDecision(actions) {
  let title = '라운드 진행';
  let body = '';
  if (state.phase === 'choice' && state.pending) {
    title = choiceNames[state.pending.kind] ?? '전술 선택';
    body = `<div class="choice-list">${state.pending.options.map(choice => renderChoice(choice, actions)).join('')}</div>
      ${actions.has('rerollChoice') ? actionButton(actions, 'rerollChoice', '선택지 갱신', 'ghost block') : ''}`;
  } else if (state.phase === 'combat') {
    title = '교전 보고';
    body = `<p class="round-action-note battle-progress">교전 진행 중</p><div class="battle-settlement">${resultDescription(state.lastCombat)}</div>
      ${actionButton(actions, 'continue', '다음 라운드', 'primary block')}`;
  } else if (state.phase === 'finished') {
    title = '경기 종료';
    body = `<p class="round-action-note battle-progress">마지막 교전 진행 중</p><div class="battle-settlement">
      <div class="result-badge">${fmt(state.players[0].placement ?? state.result?.placement)}위</div>
      <p class="round-action-note">${fmt(state.round)}라운드 · 내구도 ${fmt(state.players[0].hp)}</p>
      ${makeButton('같은 시드로 다시 시작', 'data-command="restart"', 'primary block')}</div>`;
  } else {
    body = actionButton(actions, 'advance', '전투 시작', 'primary block', 'aria-keyshortcuts="Space"');
  }
  return `<section class="panel decision-panel">
    ${panelHeading(title, state.phase === 'plan' ? '<span class="chip live">편성</span>' : '')}
    <div class="panel-body">${body}${message ? `<p class="action-error" role="status">${escapeHtml(message)}</p>` : ''}</div>
  </section>`;
}

function actionBrowserRows(actions) {
  const query = actionFilter.trim().toLocaleLowerCase('ko-KR');
  const items = [...actions.values()].filter(action => !query || `${action.label} ${action.id}`.toLocaleLowerCase('ko-KR').includes(query));
  if (!items.length) return '<p class="empty-panel">표시할 행동이 없습니다.</p>';
  return `${items.slice(0, actionLimit).map(action => {
    const pinned = comparisonIds.has(action.id);
    return `<div class="action-row">${actionButton(actions, action.id, action.label, 'ghost')}
      ${makeButton(pinned ? '담김' : '비교', `data-compare-id="${escapeHtml(action.id)}" aria-pressed="${pinned}" aria-label="${escapeHtml(`${action.label} 비교에 ${pinned ? '선택됨' : '추가'}`)}"`)}</div>`;
  }).join('')}
    ${items.length > actionLimit ? makeButton(`더 보기 (${actionLimit}/${items.length})`, 'data-command="show-actions"', 'ghost') : ''}`;
}

function renderAnalysis(actions) {
  const isBusy = analysis.status === 'busy';
  const stats = analysis.rows.map(row => `<div class="analysis-action">
    <button type="button" data-action="${escapeHtml(row.id)}" ${actions.has(row.id) ? '' : 'disabled'}>
      <strong>${escapeHtml(row.label)}</strong><span class="analysis-apply">실행</span>
    </button><small class="analysis-stat">예측 순방 ${pct(row.top4Rate)} · 평균 ${fmt(row.avgPlacement)}위<br>1위 ${pct(row.firstRate)} · ${fmt(row.trials)}회 실행</small>
    <small class="analysis-stat">다음 전투 승리 ${pct(row.winRate)} · 내구도 ${fmt(row.nextHp)} · ${fmt(row.nextGold)} G</small>
  </div>`).join('');
  return `<section class="panel analysis-panel">${panelHeading('선택 비교')}
    <div class="panel-body"><div class="analysis-options">
      <label>비교 기준<select id="objective">
        <option value="top4" ${objective === 'top4' ? 'selected' : ''}>순방 가능성</option>
        <option value="first" ${objective === 'first' ? 'selected' : ''}>1위 가능성</option>
        <option value="avg" ${objective === 'avg' ? 'selected' : ''}>평균 순위</option>
      </select></label>
      ${isBusy ? makeButton('비교 중지', 'data-command="cancel-compare"') : makeButton(comparisonIds.size ? `${comparisonIds.size}개 비교` : '비교 실행', `data-command="compare" ${actions.size === 0 || state.phase === 'combat' ? 'disabled' : ''}`)}
    </div><p class="analysis-foot">선택한 행동 뒤에 자동 플레이어가 이어서 진행한 모의 경기 결과입니다.</p>
    ${isBusy ? '<p class="analysis-foot" id="analysis-progress" role="status">모의 경기 계산 중</p>' : ''}
    ${analysis.status === 'done' && !stats ? '<p class="empty-panel">비교할 행동이 없습니다.</p>' : ''}
    ${stats ? `<div class="analysis-results">${stats}</div>` : ''}
    ${analysis.status === 'failed' ? `<p class="action-error">${escapeHtml(analysis.error)}</p>` : ''}
    <details class="action-browser" ${actionListOpen ? 'open' : ''}>
      <summary>가능한 행동 ${actions.size}개</summary>
      <input id="action-filter" class="action-filter" type="search" value="${escapeHtml(actionFilter)}" placeholder="행동 검색" aria-label="가능한 행동 검색">
      <div id="all-actions" class="all-actions">${actionBrowserRows(actions)}</div>
    </details></div>
  </section>`;
}

function replayFrames() {
  return state.lastCombat?.frames ?? [];
}

function showCentralReplay() {
  return ['combat', 'finished'].includes(state.phase) && replayFrames().length > 0;
}

function replayTiles(frame) {
  const { columns, rows } = CONFIG;
  const height = rows * 2;
  const strikes = new Set((frame?.events ?? []).filter(event => ['attack', 'skill', 'burn'].includes(event.type))
    .map(event => event.targetId));
  const casts = new Set((frame?.events ?? []).filter(event => event.type === 'cast').map(event => event.actorId));
  const tiles = Array.from({ length: columns * height }, (_, index) => {
    const x = index % columns;
    const y = Math.floor(index / columns);
    return `<div class="replay-slot${y < rows ? ' enemy' : ''}" style="grid-column:${x + 1};grid-row:${y + 1}"></div>`;
  });
  for (const unit of frame?.units ?? []) {
    if (unit.alive === false || unit.hp <= 0) continue;
    const data = UNIT_BY_ID[unit.unitId] ?? {};
    const health = Math.min(100, Math.max(0, (unit.hp / (unit.maxHp || unit.hp || 1)) * 100));
    const key = `${unit.side}:${unit.id}`;
    tiles.push(`<div class="replay-unit${unit.side === 'right' ? ' enemy' : ''}${strikes.has(unit.id) ? ' taking-hit' : ''}${casts.has(unit.id) ? ' using-skill' : ''}"
      data-replay-unit="${escapeHtml(key)}"
      style="grid-column:${unit.x + 1};grid-row:${height - unit.y};--unit-accent:${colorFor(data)}"
      title="${escapeHtml(`${data.name ?? unit.unitId} · ${fmt(unit.hp)} HP`)}"><b>${escapeHtml(data.glyph || data.name?.[0] || '◇')}</b>
      <strong class="replay-unit-name">${escapeHtml(data.name ?? unit.unitId)}</strong><span><i style="width:${health}%"></i></span></div>`);
  }
  return tiles.join('');
}

function replayEvents(frame) {
  const exact = frame?.events?.length ? frame.events : (state.lastCombat?.events ?? []).filter(event => event.time <= (frame?.time ?? 0)).slice(-4);
  return exact.slice(-4).map(event => `<li>${escapeHtml(event.text || event.type)}</li>`).join('');
}

function replayContent(central) {
  const frames = replayFrames();
  const frame = frames[replayIndex];
  return `<div class="replay-grid${central ? ' battlefield-grid' : ''}" id="replay-grid" aria-label="전투 위치">${replayTiles(frame)}</div>
      <div class="replay-controls${central ? ' battlefield-controls' : ''}">${makeButton(replayTimer ? '일시정지' : '재생', 'data-command="replay" id="replay-toggle"', 'ghost')}
        <input id="replay-range" type="range" aria-label="리플레이 시간" min="0" max="${frames.length - 1}" value="${replayIndex}">
        <span id="replay-time">${fmt(frame?.time ?? 0)}초</span>
        <select id="replay-speed" aria-label="전투 재생 속도">
          ${[1, 3, 6].map(speed => `<option value="${speed}"${replaySpeed === speed ? ' selected' : ''}>${speed}×</option>`).join('')}
        </select>
        ${makeButton('끝으로', 'data-command="skip-replay"', 'ghost')}
      </div>
      <ul class="replay-events" id="replay-events">${replayEvents(frame)}</ul>`;
}

function renderBattlefield() {
  return `<div class="board-wrap battlefield-wrap">
      <div class="battlefield-toolbar"><strong>${escapeHtml(state.lastCombat?.opponent?.name ?? '상대 부대')}</strong><span>교전</span><strong>내 부대</strong></div>
      ${replayContent(true)}
    </div>`;
}

function renderReplay() {
  if (showCentralReplay() || !replayFrames().length) return '';
  return `<section class="panel replay">
    ${panelHeading('지난 전투', state.lastCombat?.label ? `<span class="chip">${escapeHtml(state.lastCombat.label)}</span>` : '')}
    <div class="panel-body">${replayContent(false)}</div>
  </section>`;
}

function renderLog() {
  const entries = [...(state.log ?? [])].slice(-50).reverse();
  return `<section class="panel history-panel">${panelHeading('경기 기록')}
    <div class="panel-body">${entries.length ? `<ol class="panel-list history">${entries.map(entry => `<li>${escapeHtml(entry)}</li>`).join('')}</ol>` : '<p class="empty-panel">진행 기록이 여기에 표시됩니다.</p>'}</div>
  </section>`;
}

function render() {
  const player = state.players[0];
  const actions = new Map(getActions(state).map(action => [action.id, action]));
  const focused = document.activeElement;
  const focusedTag = focused?.id;
  const focusedCell = focused?.dataset?.cell;
  const focusedItem = focused?.dataset?.item;
  const focusedAction = focused?.dataset?.action;
  const focusedCompare = focused?.dataset?.compareId;
  const focusedScout = focused?.dataset?.scout;
  const scrollAction = document.getElementById('all-actions')?.scrollTop ?? 0;

  if (replayRound !== state.lastCombat?.round) {
    replayRound = state.lastCombat?.round;
    stopReplay();
    replayIndex = showCentralReplay() ? 0 : Math.max(0, replayFrames().length - 1);
  }

  app.innerHTML = `${renderHeader(player)}<main class="workspace">
    <aside class="side-stack" aria-label="부대와 특성">${renderRankings()}${renderTraits(state.players.find(entry => entry.id === scoutId) ?? player)}</aside>
    <div class="field-stack">${renderField(player, actions)}${renderShop(actions)}${renderReplay()}</div>
    <aside class="right-stack" aria-label="선택과 장비">${renderDecision(actions)}${renderInventory(player, actions)}${renderAnalysis(actions)}${renderLog()}</aside>
  </main></div>`;
  app.setAttribute('aria-busy', 'false');
  updateBattleStatus();

  const list = document.getElementById('all-actions');
  if (list && scrollAction) list.scrollTop = scrollAction;
  const target = focusedTag ? document.getElementById(focusedTag)
    : focusedCell ? app.querySelector(`[data-cell="${CSS.escape(focusedCell)}"]`)
      : focusedItem ? app.querySelector(`[data-item="${CSS.escape(focusedItem)}"]`)
        : focusedAction ? app.querySelector(`[data-action="${CSS.escape(focusedAction)}"]`)
          : focusedCompare ? app.querySelector(`[data-compare-id="${CSS.escape(focusedCompare)}"]`)
            : focusedScout ? app.querySelector(`[data-scout="${CSS.escape(focusedScout)}"]`) : null;
  if (target && !target.disabled) target.focus({ preventScroll: true });
}

function findAction(id) {
  return getActions(state).find(action => action.id === id);
}

function invalidateAnalysis() {
  previewToken++;
  analysis = { status: 'idle', rows: [] };
}

function clearSelection() {
  selection = null;
  selectedItem = null;
}

function announce(value) {
  announcer.textContent = value ?? '';
}

function commit(action) {
  if (!action) return false;
  let next;
  try {
    next = applyAction(state, action);
    if (!next?.players?.length) throw new Error('게임 상태가 갱신되지 않았습니다.');
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
    announce(message);
    render();
    return false;
  }

  past.push(state);
  if (past.length > 40) past.shift();
  clearDrag();
  state = next;
  if (action.type === 'advance') scoutId = null;
  if (action.type === 'continue') {
    stopReplay();
    replayIndex = Math.max(0, replayFrames().length - 1);
  }
  message = '';
  clearSelection();
  comparisonIds.clear();
  invalidateAnalysis();
  if (state.phase === 'finished') stopAutoplay();
  announce((state.log ?? []).at(-1) ?? action.label);
  saveGame();
  render();
  if (action.type === 'advance' && !autoplayTimer && showCentralReplay()) startReplay();
  return true;
}

function clickCell(zone, index) {
  const unit = state.players[0][zone][index];
  if (selectedItem != null && commit(findAction(equipId(selectedItem, zone, index)))) return;

  if (selection?.zone === zone && selection.index === index) {
    selection = null;
  } else if (selection && commit(findAction(moveId(selection, zone, index)))) {
    return;
  } else {
    selection = unit ? { zone, index } : null;
  }

  if (selectedItem != null && !unit) selectedItem = null;
  render();
}

function clickItem(index) {
  if (selectedItem != null && selectedItem !== index && commit(findAction(craftId(selectedItem, index)))) return;
  selectedItem = selectedItem === index ? null : index;
  render();
}

async function beginComparison() {
  if (analysis.status === 'busy') return;
  const snapshot = state;
  const token = ++previewToken;
  const chosen = [...comparisonIds];
  analysis = { status: 'busy', rows: [] };
  render();
  try {
    const rows = [];
    const batches = chosen.length ? chosen.map(id => [id]) : [undefined];
    for (const [index, actionIds] of batches.entries()) {
      await new Promise(resolve => window.setTimeout(resolve, 20));
      if (token !== previewToken || snapshot !== state) return;
      const progress = document.getElementById('analysis-progress');
      if (progress && chosen.length) progress.textContent = `모의 경기 계산 중 · ${index + 1}/${batches.length}`;
      rows.push(...compareActions(snapshot, { trials: 4, limit: 6, actionIds, objective }));
    }
    rows.sort((a, b) => b.score - a.score || a.avgPlacement - b.avgPlacement || b.nextHp - a.nextHp || b.nextGold - a.nextGold);
    analysis = { status: 'done', rows };
    announce(rows.length ? `${rows.length}개 행동을 비교했습니다.` : '비교할 행동이 없습니다.');
  } catch (error) {
    analysis = { status: 'failed', rows: [], error: error instanceof Error ? error.message : String(error) };
  }
  render();
}

function updateReplay(animateMovement = false) {
  const frame = replayFrames()[replayIndex];
  if (!frame) return;
  const grid = document.getElementById('replay-grid');
  const time = document.getElementById('replay-time');
  const range = document.getElementById('replay-range');
  const events = document.getElementById('replay-events');
  const button = document.getElementById('replay-toggle');
  if (grid && animateMovement && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const previous = new Map([...grid.querySelectorAll('[data-replay-unit]')].map(element =>
      [element.dataset.replayUnit, element.getBoundingClientRect()]));
    grid.innerHTML = replayTiles(frame);
    for (const element of grid.querySelectorAll('[data-replay-unit]')) {
      const before = previous.get(element.dataset.replayUnit);
      if (!before) continue;
      const after = element.getBoundingClientRect();
      if (before.x !== after.x || before.y !== after.y) {
        element.animate([{ transform: `translate(${before.x - after.x}px, ${before.y - after.y}px)` },
          { transform: 'translate(0, 0)' }], { duration: replaySpeed > 3 ? 80 : 155, easing: 'ease-out' });
      }
    }
  } else if (grid) grid.innerHTML = replayTiles(frame);
  if (time) time.textContent = `${fmt(frame.time)}초`;
  if (range) range.value = String(replayIndex);
  if (events) events.innerHTML = replayEvents(frame);
  if (button) button.textContent = replayTimer ? '일시정지' : '재생';
  updateBattleStatus();
}

function updateBattleStatus() {
  const stillPlaying = !autoplayTimer && showCentralReplay() && replayIndex < replayFrames().length - 1;
  app.classList.toggle('battle-replaying', stillPlaying);
}

function stopReplay() {
  if (replayTimer != null) window.clearTimeout(replayTimer);
  replayTimer = null;
}

function startReplay() {
  stopReplay();
  const frames = replayFrames();
  const next = frames[replayIndex + 1];
  if (next) {
    const delay = Math.max(35, (next.time - frames[replayIndex].time) * 1000 / replaySpeed);
    replayTimer = window.setTimeout(() => {
      replayIndex += 1;
      if (replayIndex >= frames.length - 1) replayTimer = null;
      else startReplay();
      updateReplay(true);
    }, delay);
  }
  const button = document.getElementById('replay-toggle');
  if (button) button.textContent = replayTimer ? '일시정지' : '재생';
}

function toggleReplay() {
  if (replayTimer) {
    stopReplay();
    updateReplay();
    return;
  }
  if (replayIndex >= replayFrames().length - 1) {
    replayIndex = 0;
    updateReplay();
  }
  startReplay();
}

function skipReplay() {
  stopReplay();
  replayIndex = Math.max(0, replayFrames().length - 1);
  updateReplay();
}

function stopAutoplay() {
  if (autoplayTimer != null) window.clearInterval(autoplayTimer);
  autoplayTimer = null;
}

function toggleAutoplay() {
  if (autoplayTimer) {
    stopAutoplay();
  } else {
    autoplayTimer = window.setInterval(() => {
      const candidate = chooseAutoAction(state);
      if (!candidate || !commit(candidate)) {
        stopAutoplay();
        render();
      }
    }, 175);
  }
  render();
}

function newGame(seed) {
  stopAutoplay();
  stopReplay();
  clearDrag();
  clearSelection();
  comparisonIds.clear();
  invalidateAnalysis();
  state = createGame(seed || String(Date.now()));
  scoutId = null;
  seedInput = String(state.seed);
  past = [];
  message = '';
  saveGame();
  render();
  announce('새 경기를 시작했습니다.');
}

function undo() {
  if (!past.length) return;
  stopAutoplay();
  stopReplay();
  clearDrag();
  clearSelection();
  comparisonIds.clear();
  invalidateAnalysis();
  state = past.pop();
  message = '';
  saveGame();
  render();
  announce('이전 선택을 되돌렸습니다.');
}

function showMoreActions() {
  actionLimit += 80;
  const actions = new Map(getActions(state).map(action => [action.id, action]));
  const container = document.getElementById('all-actions');
  if (container) container.innerHTML = actionBrowserRows(actions);
}

const commandHandlers = {
  undo,
  restart: () => newGame(String(state.seed)),
  autoplay: toggleAutoplay,
  compare: beginComparison,
  'cancel-compare': () => { invalidateAnalysis(); render(); },
  'my-board': () => { scoutId = null; clearSelection(); render(); },
  replay: toggleReplay,
  'skip-replay': skipReplay,
  'sell-unit': sellSelected,
  fullscreen: toggleFullscreen,
  'show-actions': showMoreActions,
  deselect: () => { clearSelection(); render(); },
};

app.addEventListener('click', event => {
  const control = event.target.closest('button');
  if (!control || control.disabled) return;
  if (control.dataset.command) commandHandlers[control.dataset.command]?.();
  else if (control.dataset.action) commit(findAction(control.dataset.action));
  else if (control.dataset.scout != null) {
    const player = state.players.find(entry => String(entry.id) === control.dataset.scout);
    scoutId = player?.id ?? null;
    clearSelection();
    render();
  } else if (control.dataset.compareId) {
    const id = control.dataset.compareId;
    if (comparisonIds.has(id)) comparisonIds.delete(id);
    else comparisonIds.add(id);
    invalidateAnalysis();
    render();
  } else if (control.dataset.cell) {
    const [zone, index] = control.dataset.cell.split(':');
    clickCell(zone, Number(index));
  } else if (control.dataset.item != null) clickItem(Number(control.dataset.item));
});

app.addEventListener('submit', event => {
  if (event.target.id !== 'seed-form') return;
  event.preventDefault();
  newGame(seedInput.trim());
});

app.addEventListener('change', event => {
  if (event.target.id === 'objective') {
    objective = event.target.value;
    invalidateAnalysis();
    render();
  }
  if (event.target.id === 'replay-speed') {
    replaySpeed = Number(event.target.value);
    if (replayTimer) startReplay();
  }
});

app.addEventListener('input', event => {
  const input = event.target;
  if (input.id === 'seed-input') seedInput = input.value;
  if (input.id === 'action-filter') {
    actionFilter = input.value;
    actionLimit = 80;
    const actions = new Map(getActions(state).map(action => [action.id, action]));
    document.getElementById('all-actions').innerHTML = actionBrowserRows(actions);
  }
  if (input.id === 'replay-range') {
    stopReplay();
    replayIndex = Number(input.value);
    updateReplay();
  }
});

app.addEventListener('toggle', event => {
  if (event.target.isConnected && event.target.classList.contains('action-browser')) actionListOpen = event.target.open;
  if (event.target.isConnected && event.target.classList.contains('control-help')) expandedControls = event.target.open;
}, true);

const dropTargetSelector = '[data-cell], [data-item], [data-drop-sell]';

function dropActionId(source, target) {
  if (!source || !target) return null;
  if (target.dataset.dropSell != null) return source.kind === 'unit' ? `sell:${source.zone}:${source.index}` : null;
  if (target.dataset.item != null) {
    return source.kind === 'item' && source.index !== Number(target.dataset.item)
      ? craftId(source.index, Number(target.dataset.item)) : null;
  }
  const [zone, index] = target.dataset.cell.split(':');
  if (source.kind === 'unit') return moveId(source, zone, Number(index));
  if (source.kind === 'item') return equipId(source.index, zone, Number(index));
  return buyToId(source.index, zone, Number(index));
}

function clearDrag() {
  dragSource = null;
  activeDropTarget = null;
  for (const target of app.querySelectorAll('.drop-ready, .drop-active')) {
    target.classList.remove('drop-ready', 'drop-active');
  }
}

app.addEventListener('dragstart', event => {
  const source = event.target.closest('[draggable="true"]');
  if (!source || state.phase !== 'plan' || !event.dataTransfer) return;
  clearDrag();
  if (source.dataset.cell) {
    const [zone, index] = source.dataset.cell.split(':');
    dragSource = { kind: 'unit', zone, index: Number(index) };
  } else if (source.dataset.item != null) {
    dragSource = { kind: 'item', index: Number(source.dataset.item) };
  } else if (source.dataset.offer != null) {
    dragSource = { kind: 'offer', index: Number(source.dataset.offer) };
  } else return;
  dragSource.actions = new Map(getActions(state).map(action => [action.id, action]));
  event.dataTransfer.effectAllowed = dragSource.kind === 'offer' ? 'copy' : 'move';
  event.dataTransfer.setData('text/plain', dragSource.kind);
  for (const target of app.querySelectorAll(dropTargetSelector)) {
    if (dragSource.actions.has(dropActionId(dragSource, target))) target.classList.add('drop-ready');
  }
});

app.addEventListener('dragover', event => {
  if (!dragSource) return;
  const target = event.target.closest(dropTargetSelector);
  if (target !== activeDropTarget) {
    activeDropTarget?.classList.remove('drop-active');
    activeDropTarget = target?.classList.contains('drop-ready') ? target : null;
    activeDropTarget?.classList.add('drop-active');
  }
  if (!activeDropTarget) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = dragSource.kind === 'offer' ? 'copy' : 'move';
});

app.addEventListener('drop', event => {
  if (!dragSource) return;
  const target = event.target.closest(dropTargetSelector);
  const action = dragSource.actions.get(dropActionId(dragSource, target));
  event.preventDefault();
  clearDrag();
  if (action) commit(action);
});

app.addEventListener('dragend', clearDrag);

function sellSelected() {
  if (!selection) return;
  commit(findAction(`sell:${selection.zone}:${selection.index}`));
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    announce('이 환경에서는 전체 화면을 열 수 없습니다.');
  }
}

document.addEventListener('fullscreenchange', () => {
  const button = document.getElementById('fullscreen-toggle');
  if (!button) return;
  button.textContent = document.fullscreenElement ? '창 모드' : '전체 화면';
  button.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (selection || selectedItem != null)) {
    clearSelection();
    render();
    return;
  }
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
      event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (event.code === 'Delete' && selection) {
    event.preventDefault();
    sellSelected();
    return;
  }
  let id = shopHotkeys[event.code];
  if (/^(Digit|Numpad)[1-5]$/.test(event.code)) id = `buy:${Number(event.code.at(-1)) - 1}`;
  if (event.code === 'Space' && !event.target.closest?.('button, summary, a')) {
    id = state.phase === 'combat' ? 'continue' : 'advance';
  }
  if (!id || event.repeat) return;
  const action = findAction(id);
  if (action) {
    event.preventDefault();
    commit(action);
  }
});

render();
