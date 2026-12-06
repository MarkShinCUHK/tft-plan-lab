export const DEFAULT_ECON_INPUT = Object.freeze({
  target: '진',
  level: 7,
  xp: 52,
  gold: 40,
  tier: 4,
  unitCost: 4,
  targetLeft: 8,
  otherLeft: 120,
  needed: 1,
  reserveGold: 10,
  trials: 5000,
  seed: '329',
  waitRounds: 1,
  baseGold: 5,
  startingOffers: 0,
  oddsCurrent: 10,
  oddsNext: 30,
  xpToNext: 60,
  passiveXp: 2,
  interestStep: 10,
  interestCap: 5,
  xpPerBuy: 4,
  xpBuyCost: 4,
  rerollCost: 2,
  assumeUnlocked: false,
});

export const ECON_NUMBER_FIELDS = Object.freeze(
  Object.keys(DEFAULT_ECON_INPUT).filter((field) => typeof DEFAULT_ECON_INPUT[field] === 'number'),
);

const PLAN_NAMES = Object.freeze({
  'reroll-now': '지금 리롤',
  'level-then-reroll': '레벨업 후 리롤',
  'wait-then-reroll': '골드 모은 후 리롤',
});

const PATCH_NOTES = 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-19-1/';

const decimal = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function number(value) {
  return Number.isFinite(value) ? decimal.format(value) : '—';
}

function chance(value) {
  return Number.isFinite(value) ? `${number(value * 100)}%` : '—';
}

function referenceLink(value, label) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return '';
    return `<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
  } catch {
    return '';
  }
}

function numericField(input, key, label, { min = 0, max, step = 1 } = {}) {
  const value = input[key];
  return `<label class="field" for="econ-${key}"><span>${escapeHtml(label)}</span>
    <input id="econ-${key}" data-econ-field="${key}" type="number" inputmode="${step === 1 ? 'numeric' : 'decimal'}"
      min="${min}"${max == null ? '' : ` max="${max}"`} step="${step}" value="${escapeHtml(value)}"></label>`;
}

function textField(input, key, label, maxlength, list = '') {
  return `<label class="field" for="econ-${key}"><span>${escapeHtml(label)}</span>
    <input id="econ-${key}" data-econ-field="${key}" type="text" maxlength="${maxlength}"${list ? ` list="${list}" aria-describedby="econ-target-info"` : ''} value="${escapeHtml(input[key])}"></label>`;
}

function metric(label, value) {
  return `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function defaultPlanCards(input) {
  return Object.entries(PLAN_NAMES).map(([id, label]) => ({
    id,
    label,
    available: true,
    targetLevel: id === 'level-then-reroll' ? Number(input.level) + 1 : undefined,
  }));
}

function renderPlan(plan, input) {
  const label = PLAN_NAMES[plan.id] ?? plan.label;
  const disabled = plan.available === false;
  const measured = Number.isFinite(plan.successRate);
  const barValue = measured ? Math.min(100, Math.max(0, plan.successRate * 100)) : 0;
  const planMeta = plan.id === 'level-then-reroll' && Number.isFinite(plan.targetLevel)
    ? `레벨 ${number(plan.targetLevel)} 도달${Number.isFinite(plan.xpCost) ? ` · XP 구매 ${number(plan.xpCost)}G` : ''}`
    : plan.id === 'wait-then-reroll'
      ? `${number(input.waitRounds)}라운드 대기${Number.isFinite(plan.meanFreeShops) ? ` · 평균 무료 상점 ${number(plan.meanFreeShops)}회` : ''}`
      : `레벨 ${number(input.level)} 유지`;

  return `<article class="econ-plan${disabled ? ' econ-unavailable' : ''}">
    <div class="econ-plan-title"><h3>${escapeHtml(label)}</h3><strong class="econ-rate number">${chance(plan.successRate)}</strong></div>
    <div class="econ-bar" role="img" aria-label="${escapeHtml(measured ? `목표 확보 확률 ${chance(plan.successRate)}` : '확률 미계산')}">
      <span style="--econ-chance:${barValue}%"></span>
    </div>
    ${disabled ? `<p class="econ-plan-meta">${escapeHtml(plan.reason || '계산할 수 없는 선택입니다.')}</p>` : `
      <p class="econ-plan-meta">${escapeHtml(planMeta)}</p>
      <dl class="econ-metrics">
        ${metric('평균 잔여 골드', Number.isFinite(plan.meanRemainingGold) ? `${number(plan.meanRemainingGold)}G` : '—')}
        ${metric('평균 유료 리롤', Number.isFinite(plan.meanRerolls) ? `${number(plan.meanRerolls)}회` : '—')}
        ${metric('평균 확보 기물', Number.isFinite(plan.meanPurchased) ? `${number(plan.meanPurchased)}개` : '—')}
      </dl>`}
  </article>`;
}

function renderDetails(policies) {
  const available = policies.filter((plan) => plan.available && Number.isFinite(plan.successRate));
  if (!available.length) return '';

  return `<details class="econ-details econ-output-details"><summary>성공 횟수와 잔여 골드 분포</summary>
    <div class="table-scroll"><table><thead><tr><th>계획</th><th>목표 달성</th><th>잔여 골드 하위 10%</th><th>중앙값</th><th>상위 10%</th></tr></thead><tbody>
      ${available.map((plan) => `<tr><td>${escapeHtml(PLAN_NAMES[plan.id] ?? plan.label)}</td><td>${number(plan.successes)} / ${number(plan.trials)}</td>
        <td>${number(plan.goldPercentiles?.p10)}G</td><td>${number(plan.goldPercentiles?.p50)}G</td><td>${number(plan.goldPercentiles?.p90)}G</td></tr>`).join('')}
    </tbody></table></div>
  </details>`;
}

export function renderEconomy(input = DEFAULT_ECON_INPUT, result = null, error = null, rules = {}) {
  const draft = { ...DEFAULT_ECON_INPUT, ...input };
  const catalog = Array.isArray(rules.catalog) ? rules.catalog : [];
  const target = String(draft.target ?? '').trim();
  const matches = catalog.filter((unit) => unit.name === target);
  const named = catalog.find((unit) => unit.id === target) ?? (matches.length === 1 ? matches[0] : null);
  const policies = result?.policies ?? defaultPlanCards(draft);
  const sources = rules.sources ?? {};
  const references = [
    [sources.patch ?? PATCH_NOTES, '19.1 패치'],
    [sources.shopSeven, '레벨 7 확률 참고'],
    [sources.shopEight, '레벨 8·9 확률 참고'],
    [sources.xp, 'XP 참고'],
    [sources.catalog, '기물 데이터'],
  ].map(([url, label]) => referenceLink(url, label)).filter(Boolean);
  const modelRules = [
    ['상점 칸', rules.shopSlots ?? 5, '칸'],
    ['유료 리롤', rules.rerollCost ?? draft.rerollCost, 'G'],
    ['XP 구매', rules.xpPerBuy ?? draft.xpPerBuy, 'XP'],
    ['XP 구매 비용', rules.xpBuyCost ?? draft.xpBuyCost, 'G'],
  ];

  return `<div class="econ-workbench">
    <section class="surface econ-config" aria-labelledby="econ-config-title">
      <div class="surface-head"><div><h2 id="econ-config-title">리롤 조건</h2><p>비교할 경기 상태와 목표 기물 수를 입력하세요.</p></div>
        <button type="button" class="button primary" data-command="run-economy">비교 실행</button></div>
      <fieldset class="econ-group"><legend>현재 상태</legend><div class="econ-fields">
        ${numericField(draft, 'level', '레벨', { min: 1, max: 10 })}
        ${numericField(draft, 'xp', '보유 XP')}
        ${numericField(draft, 'gold', '보유 골드')}
      </div></fieldset>
      <fieldset class="econ-group"><legend>목표 기물과 공유 풀</legend><div class="econ-fields">
        <div class="econ-full">${textField(draft, 'target', '목표 기물 이름', 60, catalog.length ? 'econ-targets' : '')}
          ${catalog.length ? `<datalist id="econ-targets">${catalog.map((unit) => `<option value="${escapeHtml(unit.name)}" label="${number(unit.tier)}등급 · ${number(unit.cost)}G${unit.unlockable ? ' · 해금 필요' : ''}"></option>`).join('')}</datalist>` : ''}
          <p class="econ-help" id="econ-target-info" data-econ-target-info${named ? '' : ' hidden'}>${named ? `Data Dragon ${escapeHtml(rules.gamePatch ?? '—')} · ${number(named.tier)}등급 · ${number(named.cost)}G${named.unlockable ? ' · 해금 기물' : ''}` : ''}</p>
          <label class="econ-check" data-econ-unlock-guard${named?.unlockable ? '' : ' hidden'}><input type="checkbox" data-econ-field="assumeUnlocked"${draft.assumeUnlocked ? ' checked' : ''}> 해금 완료 · 일반 가중치 가정</label>
        </div>
        ${numericField(draft, 'tier', '상점 코스트 등급', { min: 1, max: 5 })}
        ${numericField(draft, 'unitCost', '한 개 구매 비용', { min: 1 })}
        ${numericField(draft, 'needed', '추가 확보 목표 수', { min: 1 })}
        ${numericField(draft, 'targetLeft', '남은 목표 복사본')}
        ${numericField(draft, 'otherLeft', '같은 등급 다른 복사본')}
        ${numericField(draft, 'startingOffers', '현재 상점의 목표 수', { max: rules.shopSlots ?? 5 })}
      </div><p class="econ-help">남은 목표 복사본에는 현재 내 상점에 보이는 목표 기물을 포함합니다.</p></fieldset>
      <fieldset class="econ-group"><legend>해당 등급의 슬롯 확률</legend><div class="econ-fields">
        ${numericField(draft, 'oddsCurrent', '현재 레벨 %', { max: 100, step: 0.01 })}
        ${numericField(draft, 'oddsNext', '다음 레벨 %', { max: 100, step: 0.01 })}
        ${numericField(draft, 'xpToNext', '레벨업에 필요한 총 XP', { min: 1 })}
      </div><p class="econ-help">초기 7·8레벨 4등급 확률은 이전 공식 패치 참고값입니다. 레벨이나 등급을 바꾸면 해당 확률도 확인하세요.</p></fieldset>
      <details class="econ-details"><summary>골드 유지·시행 설정</summary><div class="econ-fields">
        ${numericField(draft, 'reserveGold', '최소 잔여 골드')}
        ${numericField(draft, 'waitRounds', '기다릴 라운드 수')}
        ${numericField(draft, 'baseGold', '라운드 기본 골드')}
        ${numericField(draft, 'passiveXp', '라운드 자동 XP')}
        ${numericField(draft, 'interestStep', '이자 1G당 골드 기준', { min: 1 })}
        ${numericField(draft, 'interestCap', '최대 이자')}
        ${numericField(draft, 'xpPerBuy', '구매당 XP', { min: 1 })}
        ${numericField(draft, 'xpBuyCost', 'XP 구매 비용', { min: 1 })}
        ${numericField(draft, 'rerollCost', '유료 리롤 비용', { min: 1 })}
        ${numericField(draft, 'trials', '계획별 시행 횟수', { min: 1 })}
        ${textField(draft, 'seed', '재현용 시드', 60)}
      </div></details>
      ${error ? `<p class="notice error econ-error" role="alert">${escapeHtml(error?.message ?? error)}</p>` : ''}
    </section>
    <section class="surface econ-output" aria-labelledby="econ-output-title">
      <div class="surface-head"><div><h2 id="econ-output-title">${escapeHtml(draft.target || '목표 기물')} 확보 비교</h2>
        <p data-econ-feedback aria-live="polite">${result ? `목표 확보 모의 확률 · 계획마다 ${number(result.trials)}회 · 시드 ${escapeHtml(result.seed)}` : '비교를 실행하면 목표 확보 확률과 남은 골드가 표시됩니다.'}</p></div></div>
      <div data-econ-results>
        ${result && Number.isFinite(result.freshShopHitRate) ? `<p class="econ-help">현재 레벨 새 상점 한 번에서 최소 1개 등장 ${chance(result.freshShopHitRate)} · 입력 풀 기준</p>` : ''}
        <div class="econ-result-stack">${policies.map((plan) => renderPlan(plan, draft)).join('')}</div>
        ${renderDetails(policies)}
        ${result ? '<div class="field-actions"><button type="button" class="button quiet" data-command="export-economy">비교 JSON 내보내기</button></div>' : ''}
      </div>
      <div class="econ-method">
        <h3>계산에 적용한 규칙</h3>
        <div class="econ-rule-list">${modelRules.map(([label, value, suffix]) => `<span class="pill">${label} ${number(value)}${suffix}</span>`).join('')}</div>
        <p>상점은 입력한 공유 풀에서 추첨합니다. 구매한 복사본은 다음 리롤의 풀에서 빠집니다. 골드를 모으는 계획은 이자와 자동 XP에 더해 라운드 시작 무료 상점도 반영합니다.</p>
        <p>19.1 공식 설명에서 공유 풀과 7→8레벨 60 XP를 확인했습니다. 계산 범위는 일반 가중치와 입력한 상대 보유량에 한정됩니다.</p>
        <p>기물 해금 직후 고정 슬롯, 기물별 추가 가중치와 상대방의 후속 구매는 별도 가정이 필요합니다.</p>
        ${references.length ? `<div class="econ-reference-list" aria-label="규칙 출처">${references.join('')}</div>` : ''}
      </div>
    </section>
  </div>`;
}
