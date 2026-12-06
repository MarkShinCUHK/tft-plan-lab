const TIER_OPTIONS = [
  ['', '전체 등급'],
  ...[1, 2, 3, 4, 5].map(tier => [String(tier), `${tier}등급`]),
];

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function number(value) {
  return Number.isFinite(value) ? value.toLocaleString('ko-KR') : '—';
}

function nameplate(champion, unit) {
  if (!champion) return '<span class="practice-empty-mark" aria-hidden="true"></span>';
  return `<span class="practice-cell-unit"><strong>${esc(champion.name)}</strong>${unit?.stars > 1
    ? `<span class="practice-stars" aria-label="${unit.stars}성">${'★'.repeat(unit.stars)}</span>`
    : ''}</span>`;
}

function tierClass(champion) {
  const tier = Number(champion?.tier);
  return Number.isInteger(tier) && tier >= 1 && tier <= 5 ? ` practice-tier-${tier}` : '';
}

function control(actions, id, label, variant = 'quiet') {
  const available = actions.has(id);
  return `<button class="button ${variant}" type="button" data-practice-action="${esc(id)}"${available ? '' : ' disabled'}>${esc(label)}</button>`;
}

function option(value, text, current) {
  return `<option value="${esc(value)}"${current === value ? ' selected' : ''}>${esc(text)}</option>`;
}

function slot(unit, zone, index, catalog, actions, selected) {
  const champion = catalog.get(unit?.championId);
  const active = selected?.zone === zone && selected.index === index;
  const move = selected && actions.has(`move:${selected.zone}:${selected.index}:${zone}:${index}`);
  const coordinate = zone === 'board' ? `${Math.floor(index / 7) + 1}행 ${index % 7 + 1}열` : `대기석 ${index + 1}`;
  const label = champion ? `${coordinate} ${champion.name} ${unit.stars || 1}성` : `${coordinate} 빈 칸`;
  return `<button type="button" class="practice-cell${tierClass(champion)}${champion ? ' occupied' : ''}${move ? ' move-target' : ''}"
    data-practice-cell="${zone}:${index}" aria-label="${esc(label)}" title="${esc(label)}" aria-pressed="${Boolean(active)}"
    ${champion ? 'draggable="true"' : ''}${!champion && !move ? ' tabindex="-1"' : ''}>${nameplate(champion, unit)}</button>`;
}

function renderShop(state, actions, catalog) {
  return `<section class="practice-shop" aria-labelledby="practice-shop-title">
    <div class="practice-shop-head">
      <h2 id="practice-shop-title">상점</h2>
      <div class="practice-toolbar">
        ${control(actions, 'toggleLock', state.locked ? '잠금 해제' : '상점 잠금')}
        ${control(actions, 'buyXp', '경험치 구매')}
        ${control(actions, 'reroll', '리롤')}
      </div>
    </div>
    <div class="practice-shop-grid">
      ${state.shop.map((id, index) => {
        const champion = catalog.get(id);
        if (!champion) return '<div class="practice-offer practice-offer-empty"><span>빈 상점 칸</span></div>';
        const available = actions.has(`buy:${index}`);
        const draggable = available || [...actions.keys()].some(id => id.startsWith(`buyTo:${index}:`));
        return `<button type="button" class="practice-offer${tierClass(champion)}"
          data-practice-shop="${index}" data-practice-action="buy:${index}"
          aria-label="${esc(`${champion.name} 구매 ${champion.cost}골드`)}"${available ? '' : ' disabled'}
          ${draggable ? 'draggable="true"' : ''}>
          <span class="practice-offer-tier">${number(champion.tier)}등급</span>
          <strong>${esc(champion.name)}</strong>
          <span class="practice-offer-price">${number(champion.cost)}G</span>
        </button>`;
      }).join('')}
    </div>
  </section>`;
}

function renderRoster(catalog, state, actions, settings) {
  const query = String(settings.filter ?? '').trim().toLocaleLowerCase('ko-KR');
  const tierFilter = String(settings.tierFilter ?? '');
  const visible = catalog.filter(champion =>
    (!tierFilter || String(champion.tier) === tierFilter) &&
    (!query || `${champion.name} ${champion.id}`.toLocaleLowerCase('ko-KR').includes(query)));
  const focusId = settings.profileId ?? (typeof settings.profile === 'string' ? settings.profile : settings.profile?.id);
  const inspected = catalog.find(champion => champion.id === focusId);
  const unlocked = new Set(state.unlocked ?? []);
  const isLocked = inspected?.unlockable && !unlocked.has(inspected.id);
  const waiting = state.pendingUnlocks?.includes(inspected?.id);
  const unlock = settings.unlocks?.[inspected?.id];
  const unlockSummary = settings.unlockSummaries?.[inspected?.id];
  const profile = settings.profile && typeof settings.profile === 'object' ? settings.profile : null;
  const profileSource = { entered: '직접 입력', patch: '패치 설정', example: '능력치 예시' }[profile?.source];
  const field = inspected ? `<section class="practice-roster-detail${tierClass(inspected)}" aria-label="선택한 기물">
    <div class="practice-roster-detail-head"><strong>${esc(inspected.name)}</strong><span>${number(inspected.tier)}등급 · ${number(inspected.cost)}G</span></div>
    ${unlock ? `<div class="practice-unlock-rule"><strong>공식 해금 조건</strong><ul>
      ${unlock.requiredPlayerLevel > 0 ? `<li>${number(unlock.requiredPlayerLevel)}레벨</li>` : ''}
      ${unlockSummary ? `<li>${esc(unlockSummary)}</li>` : ''}
      ${unlock.fieldInCombat ? '<li>전투 배치 조건 있음</li>' : ''}
      ${unlock.requiresPostCombatUnlock ? '<li>전투 후 판정</li>' : ''}
    </ul></div>` : ''}
    ${inspected.unlockable ? `<p>${isLocked ? '수동 해금 후 상점 갱신을 기다리세요.' : waiting ? '다음 갱신에서 맨 오른쪽 상점 칸에 등장합니다.' : '해금 연습 상태 · 상점 후보 포함'}</p>` : ''}
    ${profile ? `<p>${profileSource} · 체력 ${number(profile.hp)} · 공격력 ${number(profile.ad)}</p>` : ''}
    <div class="practice-toolbar">
      ${isLocked ? control(actions, `unlock:${inspected.id}`, '해금 연습') : ''}
      ${actions.has(`stage:${inspected.id}`) ? control(actions, `stage:${inspected.id}`, '직접 배치(연습)') : ''}
      <button type="button" class="button quiet" data-command="practice-edit-profile">능력치 설정</button>
    </div>
  </section>` : '';
  return `<aside class="practice-roster surface" aria-labelledby="practice-roster-title">
    <div class="practice-roster-head">
      <h2 id="practice-roster-title">기물 도감</h2>
      <span class="number practice-roster-count">${number(visible.length)} / ${number(catalog.length)}</span>
    </div>
    <div class="practice-roster-controls">
      <label class="field practice-roster-search-label"><span class="sr-only">기물 검색</span>
        <input id="practice-roster-search" type="search" data-practice-filter value="${esc(settings.filter)}" placeholder="이름 또는 ID 검색">
      </label>
      <label class="field"><span class="sr-only">상점 등급 필터</span><select id="practice-roster-tier" data-practice-tier>
        ${TIER_OPTIONS.map(([value, text]) => option(value, text, tierFilter)).join('')}
      </select></label>
    </div>
    ${field}
    <div class="practice-roster-list">
      ${visible.length ? visible.map(champion => {
        const locked = champion.unlockable && !unlocked.has(champion.id);
        return `<button class="practice-roster-entry${tierClass(champion)}" type="button" data-practice-champion="${esc(champion.id)}"
          aria-pressed="${focusId === champion.id}" title="${esc(champion.id)}">
          <span class="practice-roster-name"><strong>${esc(champion.name)}</strong>${locked ? '<small>해금</small>' : ''}</span>
          <small><span>${number(champion.tier)}등급</span> <b>${number(champion.cost)}G</b></small>
        </button>`;
      }).join('') : '<p class="practice-roster-empty">조건에 맞는 기물이 없습니다.</p>'}
    </div>
  </aside>`;
}

function renderEquipment(unit, items) {
  if (!unit || !items || !Object.keys(items).length) return '';
  const choices = Object.entries(items);
  return `<div class="practice-selected-items" aria-label="선택 기물의 장비">
    ${[0, 1, 2].map(index => {
      const selected = unit.items?.[index] ?? '';
      return `<label class="field" for="practice-item-${index}"><span>장비 ${index + 1}</span>
        <select id="practice-item-${index}" data-practice-item="${index}">
          ${option('', '없음', selected)}
          ${choices.map(([id, item]) => option(id, item.name ?? id, selected)).join('')}
        </select></label>`;
    }).join('')}
  </div>`;
}

function activeTraits(traits, label) {
  const active = traits.filter(trait => trait.threshold > 0);
  return `<div class="practice-opponent-traits" aria-label="${esc(label)}">
    ${active.length ? active.map(trait => `<span>${esc(trait.name)} <strong>${number(trait.count)}</strong></span>`).join('') : '<small>활성 특성 없음</small>'}
  </div>`;
}

function renderOpponent(opponent, catalog) {
  if (!opponent) return '';
  const occupied = opponent.board.filter(Boolean).length;
  const focus = opponent.traits.find(trait => trait.id === opponent.primaryTrait);
  return `<section class="practice-opponent surface" aria-labelledby="practice-opponent-title">
    <div class="practice-section-head">
      <h2 id="practice-opponent-title">AI 상대 <span class="number">레벨 ${number(opponent.level)} · ${number(occupied)}기물</span></h2>
      <button type="button" class="button quiet" data-command="practice-new-opponent">다른 상대</button>
    </div>
    <div class="practice-frontline">상대 앞줄</div>
    <div class="practice-board-grid practice-opponent-grid" aria-label="AI 상대 배치" role="group">
      ${opponent.board.map((unit, index) => {
        const champion = catalog.get(unit?.championId);
        const title = champion ? `${champion.name} ${unit.stars}성` : '빈 칸';
        return `<div class="practice-cell${tierClass(champion)}${champion ? ' occupied' : ''}" data-opponent-cell="${index}" title="${esc(title)}">${nameplate(champion, unit)}</div>`;
      }).join('')}
    </div>
    ${activeTraits(opponent.traits, 'AI 상대 활성 특성')}
    ${focus && !focus.threshold && focus.nextThreshold ? `<p>조합 목표 ${esc(focus.name)} <span class="number">${number(focus.count)} / ${number(focus.nextThreshold)}</span></p>` : ''}
    <p>전력 비교는 기물과 장비 수치를 사용합니다.</p>
  </section>`;
}

const roundKinds = { encounter: '시작 조우', pve: '몬스터', pvp: '플레이어 대전', augment: '증강 선택', carousel: '공동 선택', unknown: '라운드' };

function renderStandardRules(rounds, patch) {
  if (!rounds?.length || !patch) return '';
  const stageGroups = Map.groupBy(rounds, round => round.stage);
  return `<details class="practice-rules surface" id="practice-standard-rules">
    <summary>패치 ${esc(patch.gamePatch)} 일반전 라운드 및 연습 규칙</summary>
    <ul class="practice-rules-note">
      <li>시작 레벨 2·5골드는 상점을 바로 연습하는 설정입니다.</li>
      <li>일반전 증강 선택 시점은 2-1, 3-2, 4-2입니다. 연습은 상점 운영과 배치에 집중합니다.</li>
      <li>도감에서 수동 해금하면 다음 상점 갱신에서 맨 오른쪽 칸에 나타납니다.</li>
    </ul>
    <div class="practice-standard-rounds" aria-label="일반전 공식 라운드 순서">
      ${[...stageGroups].map(([stage, entries]) => `<div><strong>스테이지 ${number(stage)}</strong><ol>
        ${entries.map(entry => `<li><span class="number">${number(entry.stage)}-${number(entry.round)}</span> ${esc(roundKinds[entry.kind] ?? roundKinds.unknown)}</li>`).join('')}
      </ol></div>`).join('')}
    </div>
  </details>`;
}

export function renderPractice(state, allowed, settings = {}) {
  const catalog = settings.catalog ?? [];
  const byId = new Map(catalog.map(champion => [champion.id, champion]));
  const actions = new Map(allowed.map(action => [action.id, action]));
  const selected = settings.selection;
  const occupied = state.board.filter(Boolean).length;
  const canCompare = occupied && settings.opponent?.board.some(Boolean);
  const unit = selected ? state[selected.zone]?.[selected.index] : null;
  const selectedChampion = byId.get(unit?.championId);
  const help = selectedChampion
    ? `${selectedChampion.name} 선택됨 · 이동할 칸을 누르세요.`
    : occupied || state.bench.some(Boolean)
      ? '기물을 선택한 뒤 옮길 칸을 누르세요.'
      : '상점에서 기물을 구매하면 대기석에 놓입니다.';
  return `<div class="practice-view">
    <header class="practice-intro">
      <div>
        <h1>플랜 연습실</h1>
        <p>빈 보드에서 상점을 운영하고 다음 연습 라운드로 진행합니다.</p>
      </div>
      <div class="practice-new">
        <label class="field" for="practice-seed"><span>재현 시드</span>
          <input id="practice-seed" type="text" maxlength="60" value="${esc(settings.seedInput ?? state.seed)}">
        </label>
        <button type="button" class="button quiet" data-command="reset-practice">새로 시작</button>
      </div>
    </header>
    <section class="practice-hud" aria-label="연습 상태">
      <div class="practice-indicators">
        <div><span>라운드</span><strong class="number">${number(state.round)}</strong></div>
        <div><span>레벨</span><strong class="number">${number(state.level)}</strong></div>
        <div><span>경험치</span><strong class="number">${number(state.xp)}</strong></div>
        <div class="practice-gold"><span>보유 골드</span><strong class="number">${number(state.gold)}<small>G</small></strong></div>
      </div>
      ${control(actions, 'nextRound', '다음 연습 라운드', 'primary')}
    </section>
    ${settings.message ? `<p class="notice" role="status">${esc(settings.message)}</p>` : ''}
    <div class="practice-layout">
      <div class="practice-stage">
        <section class="practice-formation surface" aria-labelledby="practice-board-title">
          <div class="practice-section-head">
            <h2 id="practice-board-title">내 배치 보드 <span class="number">${occupied} / ${state.level}</span></h2>
            <button type="button" class="button quiet" data-command="practice-to-board"${canCompare ? '' : ' disabled'}>AI 상대와 전력 비교</button>
          </div>
          <div class="practice-frontline">앞줄</div>
          <div class="practice-board-grid" aria-label="배치 보드" role="group">
            ${state.board.map((unit, index) => slot(unit, 'board', index, byId, actions, selected)).join('')}
          </div>
          <div class="practice-section-head practice-bench-head">
            <h3>대기석 <span class="number">${state.bench.filter(Boolean).length} / ${state.bench.length}</span></h3>
            ${selectedChampion ? `<div class="practice-toolbar">
              ${control(actions, `sell:${selected.zone}:${selected.index}`, '판매')}
              <button type="button" class="button quiet" data-command="practice-deselect">선택 해제</button>
            </div>` : ''}
          </div>
          <div class="practice-bench-grid" aria-label="대기석" role="group">
            ${state.bench.map((unit, index) => slot(unit, 'bench', index, byId, actions, selected)).join('')}
          </div>
          <p class="practice-board-help">${esc(help)}</p>
          ${settings.playerTraits?.some(trait => trait.threshold > 0) ? activeTraits(settings.playerTraits, '내 활성 특성') : ''}
          ${renderEquipment(unit, settings.items)}
        </section>
        ${renderShop(state, actions, byId)}
      </div>
      <div class="practice-sidebar">
        ${renderOpponent(settings.opponent, byId)}
        ${renderRoster(catalog, state, actions, settings)}
      </div>
    </div>
    ${renderStandardRules(settings.standardRounds, settings.patch)}
  </div>`;
}
