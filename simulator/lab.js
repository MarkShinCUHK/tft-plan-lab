import { DEFAULT_ECON_INPUT, ECON_NUMBER_FIELDS, renderEconomy } from './tft-economy-ui.js';
import { ECONOMY_RULE_REFERENCE, economyExport, economyRun, findEconomyChampion } from './tft-economy-config.js';
import { BOARD_NUMBER_FIELDS, DEFAULT_BOARD_INPUT, defaultBoardUnit, renderBoard } from './tft-board-ui.js';
import { BOARD_REFERENCE, boardEquipmentComparison, boardRun } from './tft-board-config.js';
import { createPractice, practiceActions, applyPractice, restorePractice, PRACTICE_RULES } from './tft-practice.js';
import { renderPractice } from './tft-practice-ui.js';
import { PROFILE_FIELDS, normalizePracticeProfile, practiceProfile, toPracticePowerBoard } from './tft-practice-profiles.js';
import { CHAMPION_UNLOCKS, STANDARD_ROUNDS, TFT_PATCH_DATA } from './tft-economy-catalog.js';
import { SET19_UNLOCK_SUMMARIES, UNLOCK_SUMMARIES_VERSION } from './tft-set19-unlock-summaries.js';
import { createPracticeOpponent, practiceBoardTraits, toOpponentPowerBoard } from './tft-practice-opponent.js';

const app = document.getElementById('app');
const liveStatus = document.getElementById('status');
const { catalog } = ECONOMY_RULE_REFERENCE;
const champions = new Map(catalog.map(champion => [champion.id, champion]));
const DEFAULT_SEED = '329';
const tabs = [
  ['practice', '플랜 연습'],
  ['economy', '경제 실험'],
  ['board', '보드 전력'],
];
const keys = {
  practice: 'tft-planner.opening.v1',
  profiles: 'tft-planner.champion-profiles.v1',
  economy: 'tft-review.economy.v1',
  board: 'tft-review.board.v1',
};

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* The current browser tab keeps the state when storage is unavailable. */ }
}

function savePractice() {
  const snapshot = { ...practice };
  delete snapshot.lastAction;
  save(keys.practice, snapshot);
}

function loadPractice() {
  const saved = load(keys.practice, null);
  if (saved) {
    try { return restorePractice(saved); }
    catch { /* Use a fresh preset for an invalid prior state. */ }
  }
  return createPractice(DEFAULT_SEED);
}

function loadProfiles() {
  const saved = load(keys.profiles, {});
  return Object.fromEntries(Object.entries(saved).flatMap(([id, profile]) => {
    if (!champions.has(id)) return [];
    try { return [[id, normalizePracticeProfile(profile)]]; }
    catch { return []; }
  }));
}

let tab = 'practice';
let practice = loadPractice();
let seedInput = String(practice.seed);
let profiles = loadProfiles();
let selection = null;
let profileId = null;
let profileDraft = null;
let profileError = '';
let rosterSearch = '';
let rosterTier = '';
let practiceMessage = '';
let dragOrigin = null;

let economyInput = { ...DEFAULT_ECON_INPUT, ...load(keys.economy, {}) };
let economyResult = null;
let economyError = null;

const boardExample = structuredClone(DEFAULT_BOARD_INPUT);
boardExample.left[1].items = ['blueBuff'];
const storedBoard = load(keys.board, boardExample);
let boardInput = Array.isArray(storedBoard?.left) && Array.isArray(storedBoard?.right) ? storedBoard : boardExample;
let boardSelected = { side: 'left', id: (boardInput.left[1] ?? boardInput.left[0])?.id };
let boardResult = null;
let boardError = null;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function announce(text) {
  if (liveStatus) liveStatus.textContent = text;
}

function topBar() {
  return `<header class="topbar">
    <div class="brand"><span class="brand-icon" aria-hidden="true">⌑</span><div>
      <strong class="brand-title">TFT 플랜 연습실</strong><span class="brand-subtitle">패치 ${esc(TFT_PATCH_DATA.gamePatch)} 기물 · 오프라인 연습</span></div></div>
    <nav class="nav planner-nav" aria-label="연습실 메뉴">${tabs.map(([id, label]) =>
      `<button type="button" class="nav-button${tab === id ? ' active' : ''}" data-tab="${id}"${tab === id ? ' aria-current="page"' : ''}>${label}</button>`
    ).join('')}</nav>
  </header>`;
}

function toolHeading(kind) {
  const economy = kind === 'economy';
  return `<section class="hero"><div class="hero-content"><p class="eyebrow">${economy ? '상점 · 골드 · 경험치' : '배치 · 마나 · 장비'}</p>
    <h1 class="hero-title">${economy ? '경제 전략 실험' : '보드 전력 실험'}</h1>
    <div class="hero-meta"><span>${economy ? '즉시 리롤 · 레벨업 후 리롤 · 라운드 수입 후 리롤' : '첫 표적과 시간당 피해를 비교하는 근사 모델'}</span></div>
  </div></section>`;
}

function profileForm() {
  if (!profileDraft) return '';
  const champion = champions.get(profileDraft.id);
  const options = (field, options) => options.map(([value, label]) =>
    `<option value="${value}"${profileDraft[field] === value ? ' selected' : ''}>${label}</option>`).join('');
  const source = { entered: '브라우저에 직접 저장한 값', patch: '패치 설정 파일의 값과 연습 예시', example: '해당 등급의 연습용 예시' }[profileDraft.source];
  return `<dialog id="practice-profile-dialog" aria-labelledby="practice-profile-title">
    <header class="surface-head"><div><h2 id="practice-profile-title">${esc(champion.name)} 능력치</h2>
      <p>1성 입력값 · 전력 추정에 사용</p></div>
    <button class="button quiet" type="button" data-command="profile-close" aria-label="닫기">닫기</button></header>
    <p class="callout">아래 능력치는 ${source}입니다.</p>
    <form id="practice-profile-form">
      <div class="form-grid profile-fields">${PROFILE_FIELDS.map(([field, label, min, max, step]) =>
        `<label class="field"><span>${label}</span><input required data-practice-stat="${field}" type="number"
        min="${min}" max="${max}" step="${step}" value="${esc(profileDraft[field])}"></label>`).join('')}
        <label class="field"><span>역할</span><select data-practice-stat="role">${options('role', [
          ['other', '일반'], ['tank', '탱커'], ['assassin', '암살자'],
        ])}</select></label>
        <label class="field"><span>스킬 피해 유형</span><select data-practice-stat="spellType">${options('spellType', [
          ['physical', '물리'], ['magic', '마법'], ['true', '고정'],
        ])}</select></label>
      </div>
      ${profileError ? `<p class="notice error" role="alert">${esc(profileError)}</p>` : ''}
      <div class="field-actions"><button class="button primary" type="submit">능력치 저장</button></div>
    </form>
  </dialog>`;
}

function render() {
  const active = document.activeElement;
  const focusedId = active?.id;
  const focusedTab = active?.dataset?.tab;
  const caret = focusedId === 'practice-roster-search' ? [active.selectionStart, active.selectionEnd] : null;
  const rosterScroll = app.querySelector('.practice-roster-list')?.scrollTop;
  const rulesOpen = app.querySelector('#practice-standard-rules')?.open;
  let content;
  if (tab === 'practice') {
    content = renderPractice(practice, practiceActions(practice), {
      catalog, rules: PRACTICE_RULES, selection, filter: rosterSearch, tierFilter: rosterTier, message: practiceMessage,
      seedInput, profileId, profile: practiceProfile(profileId, profiles), items: BOARD_REFERENCE.items,
      opponent: currentOpponent(), playerTraits: practiceBoardTraits(practice.board), unlocks: CHAMPION_UNLOCKS,
      unlockSummaries: TFT_PATCH_DATA.dataDragonVersion === UNLOCK_SUMMARIES_VERSION ? SET19_UNLOCK_SUMMARIES : {},
      standardRounds: STANDARD_ROUNDS, patch: TFT_PATCH_DATA,
    });
  } else if (tab === 'economy') {
    content = toolHeading(tab) + renderEconomy(economyInput, economyResult, economyError, ECONOMY_RULE_REFERENCE);
  } else {
    content = toolHeading(tab) + renderBoard(boardInput, boardResult, boardError, {
      ...BOARD_REFERENCE, selected: boardSelected, itemComparison: boardEquipmentComparison(boardInput, boardSelected, boardResult),
    });
  }
  app.innerHTML = `${topBar()}<div class="planner-shell"><main class="main">${content}</main></div>${profileForm()}`;
  app.setAttribute('aria-busy', 'false');
  const roster = app.querySelector('.practice-roster-list');
  if (roster && rosterScroll != null) roster.scrollTop = rosterScroll;
  const rules = app.querySelector('#practice-standard-rules');
  if (rulesOpen && rules) rules.open = true;
  if (profileDraft) {
    app.querySelector('dialog')?.showModal();
    return;
  }
  const focused = focusedId ? document.getElementById(focusedId) :
    focusedTab ? app.querySelector(`[data-tab="${CSS.escape(focusedTab)}"]`) : null;
  focused?.focus({ preventScroll: true });
  if (caret && focused) focused.setSelectionRange(...caret);
}

function selectPracticeCell(zone, index) {
  const unit = practice[zone]?.[index];
  if (selection?.zone === zone && selection.index === index) {
    selection = null;
  } else if (selection && applyMove(zone, index)) {
    return;
  } else if (unit) {
    selection = { zone, index };
    profileId = unit.championId;
  } else {
    selection = null;
  }
  render();
}

function applyMove(zone, index) {
  if (!selection) return false;
  const id = `move:${selection.zone}:${selection.index}:${zone}:${index}`;
  return play(id, true);
}

function play(id, quietIfUnavailable = false) {
  try {
    practice = applyPractice(practice, id);
    if (id === 'nextRound') practice.opponentVariant = 0;
    practiceMessage = '';
    if (!id.startsWith('equipSlot:')) selection = null;
    savePractice();
    announce(practice.lastAction ?? '연습 상태를 갱신했습니다.');
    render();
    return true;
  } catch (error) {
    if (!quietIfUnavailable) {
      practiceMessage = error instanceof Error ? error.message : String(error);
      announce(practiceMessage);
      render();
    }
    return false;
  }
}

function resetPractice() {
  practice = createPractice(seedInput.trim() || DEFAULT_SEED);
  seedInput = String(practice.seed);
  selection = null;
  profileId = null;
  practiceMessage = '';
  savePractice();
  announce('빈 보드에서 새 연습을 시작했습니다.');
}

function opponentVariant() {
  return Number.isSafeInteger(practice.opponentVariant) && practice.opponentVariant > 0 ? practice.opponentVariant : 0;
}

function currentOpponent() {
  return createPracticeOpponent(practice, profiles, opponentVariant());
}

function changeOpponent() {
  const lineupKey = opponent => opponent.board.filter(Boolean).map(unit => unit.championId).sort().join('|');
  const prior = lineupKey(currentOpponent());
  const start = opponentVariant();
  for (let offset = 1; offset <= 12; offset++) {
    const variant = (start + offset) % 0x100000000;
    if (lineupKey(createPracticeOpponent(practice, profiles, variant)) === prior) continue;
    practice.opponentVariant = variant;
    savePractice();
    announce('AI 상대의 조합과 배치를 새로 골랐습니다.');
    return;
  }
  announce('현재 라운드의 후보에서 다른 상대 조합을 찾지 못했습니다.');
}

function sendPracticeBoard() {
  const left = toPracticePowerBoard(practice, profiles);
  if (!left.length) {
    practiceMessage = '아군 보드에 기물을 한 개 이상 배치하세요.';
    announce(practiceMessage);
    return;
  }
  const right = toOpponentPowerBoard(currentOpponent(), profiles);
  boardInput = { ...boardInput, left, right };
  boardSelected = { side: 'left', id: left[0].id };
  tab = 'board';
  compareBoard();
}

function downloadJson(file, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function compareEconomy() {
  try {
    economyResult = economyRun(economyInput);
    economyError = null;
    save(keys.economy, economyInput);
  } catch (error) {
    economyResult = null;
    economyError = error instanceof Error ? error.message : String(error);
  }
}

function fillEconomyField(field, value) {
  economyInput[field] = value;
  const element = app.querySelector(`[data-econ-field="${field}"]`);
  if (element) element.value = value ?? '';
}

function refreshEconomyReference(levelChanged) {
  const { level, tier } = economyInput;
  fillEconomyField('oddsCurrent', ECONOMY_RULE_REFERENCE.odds[level]?.[tier - 1] ?? null);
  fillEconomyField('oddsNext', ECONOMY_RULE_REFERENCE.odds[level + 1]?.[tier - 1] ?? null);
  if (levelChanged) fillEconomyField('xpToNext', ECONOMY_RULE_REFERENCE.xp[level] ?? null);
}

function updateEconomyField(element) {
  const field = element.dataset.econField;
  const previous = economyInput[field];
  const previousTier = economyInput.tier;
  economyInput[field] = element.type === 'checkbox' ? element.checked : ECON_NUMBER_FIELDS.includes(field)
    ? (element.value === '' ? null : Number(element.value)) : element.value;
  if (previous === economyInput[field]) return;
  if (field === 'target') {
    const champion = findEconomyChampion(economyInput.target);
    economyInput.assumeUnlocked = false;
    const guard = app.querySelector('[data-econ-unlock-guard]');
    if (guard) {
      guard.hidden = !champion?.unlockable;
      guard.querySelector('input').checked = false;
    }
    const info = app.querySelector('[data-econ-target-info]');
    if (info) {
      info.hidden = !champion;
      info.textContent = champion ? `Data Dragon ${TFT_PATCH_DATA.gamePatch} · ${champion.tier}등급 · ${champion.cost}G${champion.unlockable ? ' · 해금 기물' : ''}` : '';
    }
    if (champion) {
      fillEconomyField('tier', champion.tier);
      fillEconomyField('unitCost', champion.cost);
    }
  }
  if (field === 'level' || economyInput.tier !== previousTier) refreshEconomyReference(field === 'level');
  economyResult = null;
  economyError = null;
  app.querySelectorAll('[data-econ-results], [data-command="export-economy"], .econ-error').forEach(result => { result.hidden = true; });
  const feedback = app.querySelector('[data-econ-feedback]');
  if (feedback) feedback.textContent = '지금 입력한 조건으로 비교를 실행하세요.';
}

function compareBoard() {
  try {
    boardResult = boardRun(boardInput);
    boardError = null;
    save(keys.board, boardInput);
  } catch (error) {
    boardResult = null;
    boardError = error instanceof Error ? error.message : String(error);
  }
}

function updateBoardField(element) {
  const { boardSide, boardUnit, boardField, boardSlot } = element.dataset;
  const unit = boardInput[boardSide]?.find(entry => entry.id === boardUnit);
  if (!unit) return;
  if (boardField === 'items') {
    unit.items = Array.from({ length: 3 }, (_, index) => unit.items?.[index] ?? '');
    unit.items[Number(boardSlot)] = element.value;
  } else if (BOARD_NUMBER_FIELDS.includes(boardField)) {
    unit[boardField] = element.value === '' ? null : Number(element.value);
  } else {
    unit[boardField] = element.value;
    if (boardField === 'championId') {
      const champion = champions.get(element.value);
      if (champion) {
        unit.name = champion.name;
        const profile = practiceProfile(champion.id, profiles);
        if (profile.source !== 'example') Object.assign(unit, normalizePracticeProfile(profile));
      }
    }
  }
  boardResult = null;
  boardError = null;
  app.querySelectorAll('[data-board-results], .board-error').forEach(result => { result.hidden = true; });
  const feedback = app.querySelector('[data-board-feedback]');
  if (feedback) feedback.textContent = '입력에 맞춰 전력을 다시 비교하세요.';
}

function addBoardUnit(side) {
  const units = boardInput[side];
  if (!units) return;
  const used = new Set(units.map(unit => unit.row * 7 + unit.col));
  const position = Array.from({ length: 28 }, (_, index) => index).find(index => !used.has(index));
  if (position == null) {
    boardError = '이쪽 보드에 빈 칸이 없습니다.';
    return;
  }
  let index = units.length + 1;
  while (units.some(unit => unit.id === `${side}-${index}`)) index++;
  const unit = defaultBoardUnit(`${side}-${index}`, { row: Math.floor(position / 7), col: position % 7 });
  units.push(unit);
  boardSelected = { side, id: unit.id };
  compareBoard();
}

function handleBoardControl(control) {
  const { command, side, unitId } = control.dataset;
  const units = boardInput[side];
  if (command === 'run-board') compareBoard();
  else if (command === 'export-board') {
    if (boardResult) downloadJson({
      schema: 'tft-board-power/1', sides: boardInput, itemModifiers: BOARD_REFERENCE.items,
      result: boardResult, sources: BOARD_REFERENCE.sources,
    }, 'tft-board-power.json');
  } else if (command === 'board-add') addBoardUnit(side);
  else if (command === 'board-remove' && units) {
    boardInput[side] = units.filter(unit => unit.id !== unitId);
    if (boardSelected?.id === unitId) boardSelected = { side, id: boardInput[side][0]?.id };
    compareBoard();
  } else if ((command === 'board-cell' || command === 'board-select') && units) {
    if (unitId) boardSelected = { side, id: unitId };
    else if (boardSelected?.side === side) {
      const unit = units.find(entry => entry.id === boardSelected.id);
      if (!unit) return;
      unit.row = Number(control.dataset.row);
      unit.col = Number(control.dataset.col);
      compareBoard();
    }
  }
}

const commands = {
  'reset-practice': resetPractice,
  'practice-new-opponent': changeOpponent,
  'practice-deselect': () => { selection = null; },
  'practice-to-board': sendPracticeBoard,
  'practice-edit-profile': () => {
    profileDraft = practiceProfile(profileId, profiles);
    profileError = '';
  },
  'profile-close': () => { profileDraft = null; },
  'run-economy': compareEconomy,
  'export-economy': () => {
    if (economyResult) downloadJson(economyExport(economyResult), 'tft-economy-comparison.json');
  },
};

app.addEventListener('click', event => {
  const control = event.target.closest('button');
  if (!control || control.disabled) return;
  const { tab: view, command, practiceAction, practiceCell, practiceChampion } = control.dataset;
  if (practiceAction) {
    play(practiceAction);
    return;
  }
  if (practiceCell) {
    const [zone, index] = practiceCell.split(':');
    selectPracticeCell(zone, Number(index));
    return;
  }
  if (view) tab = view;
  else if (practiceChampion) {
    profileId = practiceChampion;
    practiceMessage = '';
  } else if (command?.startsWith('board-') || ['run-board', 'export-board'].includes(command)) {
    handleBoardControl(control);
  } else commands[command]?.();
  render();
  if (command === 'run-board' && boardResult) app.querySelector('.board-lab-results')?.scrollIntoView({ block: 'nearest' });
  if (command === 'run-economy' && economyResult) app.querySelector('.econ-output')?.scrollIntoView({ block: 'nearest' });
});

function updatePracticeSearch(input) {
  if (rosterSearch === input.value) return;
  rosterSearch = input.value;
  render();
}

app.addEventListener('input', event => {
  const input = event.target;
  if (input.id === 'practice-seed') seedInput = input.value;
  else if (input.dataset.practiceFilter != null) {
    if (!event.isComposing) updatePracticeSearch(input);
  } else if (input.dataset.econField) updateEconomyField(input);
  else if (input.dataset.boardField) updateBoardField(input);
  else if (input.dataset.practiceStat && profileDraft) {
    profileDraft[input.dataset.practiceStat] = input.type === 'number'
      ? (input.value === '' ? null : Number(input.value)) : input.value;
  }
});

app.addEventListener('compositionend', event => {
  if (event.target.dataset.practiceFilter != null) updatePracticeSearch(event.target);
});

app.addEventListener('change', event => {
  const input = event.target;
  if (input.dataset.practiceTier != null) {
    rosterTier = input.value;
    render();
  } else if (input.dataset.practiceItem != null && selection) {
    play(`equipSlot:${selection.zone}:${selection.index}:${input.dataset.practiceItem}:${input.value || 'none'}`);
  } else if (input.dataset.boardField === 'items' || input.dataset.boardField === 'championId') {
    updateBoardField(input);
    compareBoard();
    render();
  }
});

app.addEventListener('submit', event => {
  if (event.target.id !== 'practice-profile-form' || !profileDraft) return;
  event.preventDefault();
  try {
    const id = profileDraft.id;
    profiles = { ...profiles, [id]: normalizePracticeProfile(profileDraft) };
    save(keys.profiles, profiles);
    practiceMessage = `${champions.get(id).name}의 연습 수치를 저장했습니다.`;
    announce(practiceMessage);
    profileDraft = null;
    profileError = '';
  } catch (error) {
    profileError = error instanceof Error ? error.message : String(error);
  }
  render();
});

app.addEventListener('cancel', event => {
  if (event.target.id !== 'practice-profile-dialog') return;
  event.preventDefault();
  profileDraft = null;
  render();
}, true);

function dropId(target) {
  const cell = target.closest('[data-practice-cell]')?.dataset.practiceCell;
  if (!dragOrigin || !cell) return null;
  return dragOrigin.shop != null ? `buyTo:${dragOrigin.shop}:${cell}` : `move:${dragOrigin.cell}:${cell}`;
}

app.addEventListener('dragstart', event => {
  if (tab !== 'practice' || !event.dataTransfer) return;
  const origin = event.target.closest('[draggable="true"]');
  if (!origin) return;
  const { practiceShop: shop, practiceCell: cell } = origin.dataset;
  if (shop == null && !cell) return;
  dragOrigin = { shop, cell, legal: new Set(practiceActions(practice).map(action => action.id)) };
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', shop ?? cell);
});

app.addEventListener('dragover', event => {
  if (dragOrigin?.legal.has(dropId(event.target))) event.preventDefault();
});

app.addEventListener('drop', event => {
  const id = dropId(event.target);
  if (dragOrigin?.legal.has(id)) {
    event.preventDefault();
    play(id);
  }
  dragOrigin = null;
});

app.addEventListener('dragend', () => { dragOrigin = null; });

document.addEventListener('keydown', event => {
  if (tab !== 'practice' || profileDraft || event.defaultPrevented || event.isComposing || event.repeat ||
    event.ctrlKey || event.altKey || event.metaKey || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  let action = { KeyR: 'reroll', KeyX: 'buyXp', KeyL: 'toggleLock' }[event.code];
  if (/^Digit[1-5]$/.test(event.code)) action = `buy:${Number(event.code.at(-1)) - 1}`;
  if (event.code === 'Space' && !event.target.closest?.('button, summary, a')) action = 'nextRound';
  if (event.code === 'Delete' && selection) action = `sell:${selection.zone}:${selection.index}`;
  if (!action) return;
  event.preventDefault();
  play(action);
});

compareEconomy();
compareBoard();
render();
