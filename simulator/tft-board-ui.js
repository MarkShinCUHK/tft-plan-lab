export const BOARD_NUMBER_FIELDS = Object.freeze([
  'row', 'col', 'hp', 'ad', 'as', 'armor', 'mr', 'range',
  'startMana', 'maxMana', 'manaPerAttack', 'manaPerSecond', 'spellDamage',
]);

const ROLES = Object.freeze({ tank: '탱커', other: '일반', assassin: '암살자' });
const TYPES = Object.freeze({ physical: '물리', magic: '마법', true: '고정' });
const SIDES = Object.freeze({ left: '아군', right: '상대' });
const stats = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

export function defaultBoardUnit(id, values = {}) {
  return {
    id, name: '새 기물', championId: '', role: 'other', col: 0, row: 0,
    hp: 650, ad: 55, as: 0.75, armor: 30, mr: 30, range: 1,
    startMana: 0, maxMana: 80, manaPerAttack: 10, manaPerSecond: 0,
    spellDamage: 180, spellType: 'magic', items: [], ...values,
  };
}

export const DEFAULT_BOARD_INPUT = {
  left: [
    defaultBoardUnit('left-1', { name: '앞줄 탱커', role: 'tank', col: 2, hp: 1020, ad: 51, as: 0.6, armor: 52, mr: 45, maxMana: 105, manaPerAttack: 5, spellDamage: 142 }),
    defaultBoardUnit('left-2', { name: '후열 딜러', col: 4, row: 2, hp: 625, ad: 72, as: 0.85, armor: 27, mr: 27, range: 4, startMana: 10, maxMana: 65, spellDamage: 229, spellType: 'physical' }),
  ],
  right: [
    defaultBoardUnit('right-1', { name: '상대 앞줄', role: 'tank', col: 3, hp: 960, ad: 56, as: 0.65, armor: 48, mr: 42, maxMana: 90, manaPerAttack: 5, spellDamage: 125 }),
    defaultBoardUnit('right-2', { name: '상대 주문딜러', col: 2, row: 2, hp: 640, ad: 46, as: 0.72, armor: 28, mr: 28, range: 4, startMana: 20, maxMana: 90, manaPerAttack: 7, manaPerSecond: 2, spellDamage: 275 }),
  ],
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function number(value, suffix = '') {
  return Number.isFinite(value) ? stats.format(value) + suffix : '—';
}

function signed(value, suffix = '') {
  return Number.isFinite(value) ? `${value > 0 ? '+' : ''}${number(Math.abs(value) < 0.05 ? 0 : value, suffix)}` : '—';
}

function link(url, name) {
  try {
    const secure = new URL(url);
    if (secure.protocol === 'https:') {
      return `<a href="${esc(secure.href)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`;
    }
  } catch {
    return '';
  }
  return '';
}

function boardAction(command, side, id = '') {
  return `data-command="${command}" data-side="${esc(side)}"${id ? ` data-unit-id="${esc(id)}"` : ''}`;
}

function fieldAttrs(side, id, key) {
  return `data-board-side="${esc(side)}" data-board-unit="${esc(id)}" data-board-field="${esc(key)}"`;
}

function selectOption(value, label, selected) {
  return `<option value="${esc(value)}"${selected === value ? ' selected' : ''}>${esc(label)}</option>`;
}

function selectionField(unit, side, field, label, choices, other = '') {
  const id = `board-${side}-${unit.id}-${field}${other ? '-' + other : ''}`;
  return `<label class="field" for="${esc(id)}"><span>${esc(label)}</span><select id="${esc(id)}" ${fieldAttrs(side, unit.id, field)}${other ? ` data-board-slot="${other}"` : ''}>${choices}</select></label>`;
}

function statField(unit, side, field, label, limit = '') {
  const id = `board-${side}-${unit.id}-${field}`;
  const fractional = ['as', 'manaPerSecond', 'manaPerAttack'].includes(field);
  return `<label class="field" for="${esc(id)}"><span>${esc(label)}</span>
    <input id="${esc(id)}" type="number" inputmode="${fractional ? 'decimal' : 'numeric'}"
      step="${fractional ? 'any' : '1'}" min="0" ${limit} ${fieldAttrs(side, unit.id, field)}
      value="${esc(unit[field])}"></label>`;
}

function renderCell(units, side, row, col, selected) {
  const unit = units.find((entry) => Number(entry.col) === col && Number(entry.row) === row);
  const active = unit && selected?.side === side && selected.id === unit.id;
  const details = `${SIDES[side]} ${row + 1}행 ${col + 1}열`;
  const name = unit?.name || '기물';
  const move = !unit && selected?.side === side;
  const label = unit ? `${details} ${name} 선택` : move ? `${details}로 배치 이동` : `${details} 빈 칸`;
  return `<button class="board-lab-cell${unit ? ' occupied' : ''}${active ? ' active' : ''}${move ? ' move-target' : ''}"
    type="button" ${boardAction('board-cell', side, unit?.id)}
    data-row="${row}" data-col="${col}" aria-label="${esc(label)}" title="${esc(label)}"
    ${unit ? `aria-pressed="${Boolean(active)}"` : move ? '' : 'disabled'}>
    ${unit ? `<strong>${esc(name)}</strong><small>${esc(ROLES[unit.role] ?? '일반')}</small>` : '<span aria-hidden="true">·</span>'}
  </button>`;
}

function renderSide(units, side, selected) {
  return `<div class="board-lab-half board-lab-${side}">
    <div class="board-lab-sidebar"><span class="board-side-label">${SIDES[side]}</span>
      <span class="pill">${units.length}기물</span>
      <button class="button quiet" type="button" ${boardAction('board-add', side)}${units.length >= 28 ? ' disabled' : ''}>${SIDES[side]} 기물 추가</button>
    </div>
    ${(side === 'left' ? [0, 1, 2, 3] : [3, 2, 1, 0]).map((row) =>
      `<div class="board-lab-row row-${(row + (side === 'left' ? 1 : 0)) % 2}">${Array.from({ length: 7 }, (_, index) =>
        renderCell(units, side, row, side === 'right' ? 6 - index : index, selected)).join('')}</div>`).join('')}
  </div>`;
}

function normalizeItems(data) {
  if (Array.isArray(data)) return data.filter((item) => item?.id);
  return Object.entries(data ?? {}).map(([id, item]) => ({ ...item, id }));
}

function renderEditor(unit, side, context) {
  if (!unit) return '<section class="surface board-lab-editor"><p class="empty">보드에서 기물을 선택해 수치나 장비를 입력하세요.</p></section>';
  const catalog = Array.isArray(context.catalog) ? context.catalog : [];
  const itemList = normalizeItems(context.items);
  const selectedItems = Array.isArray(unit.items) ? unit.items : [];
  const equipped = selectedItems.filter(Boolean).map(id => itemList.find(item => item.id === id)).filter(Boolean);
  return `<section class="surface board-lab-editor" aria-labelledby="board-editor-title">
    <div class="surface-head"><div><h2 id="board-editor-title">기물 편집</h2>
      <p>${SIDES[side]} · ${esc(unit.name)} · ${Number(unit.row) + 1}행 ${Number(unit.col) + 1}열</p></div>
      <button class="button quiet" type="button" ${boardAction('board-remove', side, unit.id)}>삭제</button></div>
    <div class="board-editor-fields">
      <label class="field board-wide"><span>표시 이름</span>
        <input id="board-unit-name" type="text" maxlength="40" ${fieldAttrs(side, unit.id, 'name')} value="${esc(unit.name)}"></label>
      ${catalog.length ? `<div class="board-wide">${selectionField(unit, side, 'championId', '챔피언 이름 참조',
        selectOption('', '직접 입력', unit.championId ?? '') + catalog.map((champion) =>
          selectOption(champion.id, `${champion.name} · ${champion.cost}G`, unit.championId ?? '')).join(''))}</div>` : ''}
      ${selectionField(unit, side, 'role', '역할', Object.entries(ROLES).map(([id, label]) => selectOption(id, label, unit.role)).join(''))}
      ${statField(unit, side, 'range', '공격 사거리', 'max="20"')}
    </div>
    <div class="board-editor-fields board-basic-inputs">
      ${statField(unit, side, 'hp', '체력')}
      ${statField(unit, side, 'ad', '공격력')}
      ${statField(unit, side, 'as', '초당 공격')}
      ${statField(unit, side, 'armor', '방어력')}
      ${statField(unit, side, 'mr', '마법 저항력')}
    </div>
    <details class="econ-details board-extra"><summary>마나·스킬 입력</summary><div class="board-editor-fields">
      ${statField(unit, side, 'startMana', '시작 마나')}
      ${statField(unit, side, 'maxMana', '스킬 필요 마나')}
      ${statField(unit, side, 'manaPerAttack', '공격당 마나')}
      ${statField(unit, side, 'manaPerSecond', '초당 마나')}
      ${statField(unit, side, 'spellDamage', '스킬 1회 피해')}
      ${selectionField(unit, side, 'spellType', '피해 유형', Object.entries(TYPES).map(([id, label]) => selectOption(id, label, unit.spellType)).join(''))}
    </div></details>
    <div class="board-editor-fields board-items">
      ${[0, 1, 2].map((slot) => selectionField(unit, side, 'items', `장비 ${slot + 1}`,
        selectOption('', '없음', selectedItems[slot] ?? '') + itemList.map((item) =>
          selectOption(item.id, item.name ?? item.id, selectedItems[slot] ?? '')).join(''), String(slot))).join('')}
    </div>
    ${equipped.length ? `<ul class="board-item-effects">${equipped.map(item =>
      `<li><strong>${esc(item.name)}</strong><span>${esc(item.description ?? '')}</span></li>`).join('')}</ul>` : ''}
    <p class="board-muted">챔피언 이름을 선택해도 기본 능력치는 자동으로 바뀌지 않습니다.</p>
  </section>`;
}

function winnerText(winner) {
  return { left: '아군 우세', right: '상대 우세', tie: '동률', uncertain: '판정 유보' }[winner] ?? '판정 유보';
}

function sideResult(result, side) {
  const summary = result[side];
  return `<div class="board-side-result board-side-result-${side}"><h3>${SIDES[side]}</h3>
    <strong>${number(summary?.remainingHealth)}</strong>
    <span>남은 체력 / ${number(summary?.startingHealth)} · 생존 ${number(summary?.survivors, '기물')}</span>
  </div>`;
}

function renderResult(result, comparison) {
  if (!result?.left || !result?.right) return '<p class="empty">각 보드에 기물을 배치한 뒤 전력 비교를 실행하세요.</p>';
  const units = ['left', 'right'].flatMap((side) => (result[side].units ?? []).map((unit) => ({ ...unit, side })));
  const delta = comparison?.delta;
  return `<p class="board-winner"><strong>${winnerText(result.winner)}</strong> <span>${result.winner === 'uncertain' ? '관측 종료' : '판정'} ${number(result.time, '초')}</span></p>
    <div class="board-side-summary">${sideResult(result, 'left')}${sideResult(result, 'right')}</div>
    ${delta ? `<div class="board-delta"><h3>선택 기물의 장비 전후</h3><p>${esc(comparison.unitName ?? '')} · ${esc(comparison.itemName ?? '')}</p>
      <p>보드 판정 ${esc(winnerText(comparison.baseline?.winner))} → ${esc(winnerText(comparison.equipped?.winner))}</p><dl>
      <div><dt>지속 DPS</dt><dd>${signed(delta.totalDps)}</dd></div>
      <div><dt>체력</dt><dd>${signed(delta.hp)}</dd></div>
      <div><dt>첫 시전 시간</dt><dd>${signed(delta.firstCastSeconds, '초')}</dd></div>
      <div><dt>가한 피해</dt><dd>${signed(delta.damageDone)}</dd></div>
      <div><dt>팀 잔여 체력</dt><dd>${signed(delta.remainingHealth)}</dd></div>
    </dl></div>` : ''}
    <div class="table-scroll board-result-table"><table><thead><tr>
      <th>기물</th><th>첫 표적</th><th>거리</th><th>지속 DPS</th><th>첫 시전</th><th>가한 피해</th>
    </tr></thead><tbody>${units.map((unit) => `<tr><td><small>${SIDES[unit.side]}</small> ${esc(unit.name)}</td>
      <td>${esc(unit.initialTarget?.name ?? '—')}</td><td>${number(unit.initialTarget?.distance, '칸')}</td>
      <td>${number(Number(unit.physicalDps ?? 0) + Number(unit.magicDps ?? 0) + Number(unit.trueDps ?? 0))}</td>
      <td>${number(unit.firstCastSeconds, '초')}</td><td>${number(unit.damageDone)}</td></tr>`).join('')}</tbody></table></div>`;
}

export function renderBoard(input = DEFAULT_BOARD_INPUT, result = null, error = null, context = {}) {
  const sides = { left: input.left ?? [], right: input.right ?? [] };
  const selected = context.selected ?? (sides.left.length ? { side: 'left', id: sides.left[0].id } : null);
  const selectedUnit = selected ? sides[selected.side]?.find((unit) => unit.id === selected.id) : null;
  const sources = context.sources ?? {};
  const itemDetails = new Map(normalizeItems(context.items).map(item => [item.id, item.name ?? item.id]));
  const comparison = context.itemComparison ? {
    ...context.itemComparison, unitName: selectedUnit?.name,
    itemName: selectedUnit?.items?.filter(Boolean).map(id => itemDetails.get(id) ?? id).join(', '),
  } : null;
  return `<div class="board-lab-workbench">
    <section class="surface board-lab-panel" aria-labelledby="board-lab-title">
      <div class="surface-head"><div><h2 id="board-lab-title">배치 비교</h2><p>기물을 선택한 뒤 같은 편의 빈 칸을 눌러 이동합니다.</p></div>
        <button class="button primary" type="button" data-command="run-board">전력 비교</button></div>
      ${renderSide(sides.right, 'right', selected)}
      <div class="board-midline"><span>앞줄</span></div>
      ${renderSide(sides.left, 'left', selected)}
      <p class="board-muted" data-board-feedback>수치는 예시 또는 직접 입력입니다.</p>
      ${error ? `<p class="notice error board-error" role="alert">${esc(error.message ?? error)}</p>` : ''}
    </section>
    ${renderEditor(selectedUnit, selected?.side, context)}
    <section class="surface board-lab-results" aria-labelledby="board-results-title">
      <div class="surface-head"><div><h2 id="board-results-title">전력·첫 표적 결과</h2><p>체력, 저항력, 마나와 평균 피해량 기반 근사</p></div>
        ${result ? '<button class="button quiet" type="button" data-command="export-board">비교 JSON 내보내기</button>' : ''}</div>
      <div data-board-results>${renderResult(result, comparison)}</div>
      <p class="board-muted">지속 DPS는 대상 저항력 적용 전입니다. 거리 우선과 과거 공식 자료의 동거리 역할 우선순위를 이 모델에 적용했습니다. 30초 동안 양 팀이 남으면 판정을 유보합니다. 장비 특수 효과, 충돌, 군중 제어와 순간 이동은 계산 범위에 포함되지 않습니다.</p>
      <div class="source-footer">${link(sources.targeting, 'Riot 동거리 우선순위')}${link(sources.movement, 'Riot 사거리·표적 변경')}${link(sources.crowdControl, 'Riot 군중 제어')}${link(sources.roles, 'Riot 역할별 마나')}${link(sources.patch, 'Riot 19.1')}${link(sources.dataDragon, '기물 메타데이터')}</div>
    </section>
  </div>`;
}
