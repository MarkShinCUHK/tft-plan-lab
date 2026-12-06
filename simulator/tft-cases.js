const STATE_LISTS = {
  shop: '상점', board: '보드', bench: '대기석', items: '아이템',
};
const STATE_NUMBERS = {
  level: '레벨', hp: '체력', gold: '골드',
};

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function plainText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(value) {
  return plainText(value) || null;
}

function integerOrNull(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value.trim()))) return NaN;
  const integer = Number(value);
  return Number.isSafeInteger(integer) && integer >= 0 ? integer : NaN;
}

function stateList(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value === 'string' && ['없음', '[]'].includes(value.trim())) return [];
  const entries = typeof value === 'string' ? value.split(/\r\n|[\r\n]/) : value;
  return entries.map(plainText).filter(Boolean);
}

function createId() {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `tft-case-${id}`;
}

export function createCase(matchId = null, participantId = null) {
  return {
    id: createId(),
    name: '',
    matchId: optionalText(matchId),
    participantId: optionalText(participantId),
    stage: null,
    level: null,
    hp: null,
    gold: null,
    shop: null,
    board: null,
    bench: null,
    items: null,
    choices: [
      { id: 'choice-1', kind: 'other', label: '' },
      { id: 'choice-2', kind: 'other', label: '' },
    ],
    observedChoiceId: null,
    notes: '',
  };
}

function unwrapCase(raw) {
  return isObject(raw) && Object.hasOwn(raw, 'testCase') ? raw.testCase : raw;
}

export function validateCase(raw) {
  const value = unwrapCase(raw);
  if (!isObject(value)) return ['선택 상황은 JSON 객체여야 합니다.'];
  const errors = [];

  for (const [field, label] of Object.entries(STATE_NUMBERS)) {
    if (Number.isNaN(integerOrNull(value[field]))) errors.push(`${label}에는 0 이상의 정수를 입력하세요.`);
  }
  for (const [field, label] of Object.entries(STATE_LISTS)) {
    const entries = value[field];
    if (entries != null && typeof entries !== 'string' &&
        !(Array.isArray(entries) && entries.every(entry => typeof entry === 'string'))) {
      errors.push(`${label}에는 줄바꿈으로 나뉜 텍스트 또는 문자열 배열을 입력하세요.`);
    }
  }
  for (const [field, label] of [
    ['id', '케이스 ID'], ['name', '케이스 이름'], ['matchId', '경기 ID'], ['participantId', '참가자 ID'],
    ['stage', '스테이지'], ['observedChoiceId', '실제 행동 ID'], ['notes', '메모'],
  ]) {
    if (value[field] != null && typeof value[field] !== 'string') errors.push(`${label}는 문자열로 입력하세요.`);
  }
  if (optionalText(value.participantId) && !optionalText(value.matchId)) {
    errors.push('참가자를 기록하려면 경기 ID가 필요합니다.');
  }

  if (!Array.isArray(value.choices)) return [...errors, '선택지를 배열로 입력하세요.'];
  const choiceIds = new Set();
  let labeledCount = 0;
  for (const [index, choice] of value.choices.entries()) {
    if (!isObject(choice) || (choice.label != null && typeof choice.label !== 'string')) {
      errors.push(`${index + 1}번째 선택지의 설명을 확인하세요.`);
      continue;
    }
    if (!plainText(choice.label)) continue;
    labeledCount += 1;
    const id = plainText(choice.id);
    if (!id) errors.push(`${index + 1}번째 선택지에 ID를 입력하세요.`);
    else if (choiceIds.has(id)) errors.push(`선택지 ID가 중복됩니다 (${id}).`);
    else choiceIds.add(id);
    if (choice.kind != null && typeof choice.kind !== 'string') {
      errors.push(`${index + 1}번째 선택지의 종류를 확인하세요.`);
    }
  }
  if (labeledCount < 2) errors.push('비교할 행동을 두 개 이상 입력하세요.');
  const observedId = optionalText(value.observedChoiceId);
  if (observedId !== null && !choiceIds.has(observedId)) {
    errors.push('실제 선택한 행동은 입력한 선택지 중 하나여야 합니다.');
  }
  return errors;
}

export function normalizeCase(raw) {
  const errors = validateCase(raw);
  if (errors.length) throw new Error(errors.join('\n'));
  const value = unwrapCase(raw);
  return {
    id: optionalText(value.id) ?? createId(),
    name: optionalText(value.name) ?? '선택 비교 케이스',
    matchId: optionalText(value.matchId),
    participantId: optionalText(value.participantId),
    stage: optionalText(value.stage),
    level: integerOrNull(value.level),
    hp: integerOrNull(value.hp),
    gold: integerOrNull(value.gold),
    shop: stateList(value.shop),
    board: stateList(value.board),
    bench: stateList(value.bench),
    items: stateList(value.items),
    choices: value.choices.filter(choice => plainText(choice.label)).map(choice => ({
      id: plainText(choice.id),
      kind: optionalText(choice.kind) ?? 'other',
      label: plainText(choice.label),
    })),
    observedChoiceId: optionalText(value.observedChoiceId),
    notes: plainText(value.notes),
  };
}

function recordedNumber(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function buildCaseExport(record, observedMatch = null) {
  const testCase = normalizeCase(record);
  let observedOutcome = null;
  if (testCase.matchId !== null && observedMatch?.id === testCase.matchId &&
      Array.isArray(observedMatch.participants)) {
    const participant = testCase.participantId === null
      ? (observedMatch.participants.length === 1 ? observedMatch.participants[0] : null)
      : observedMatch.participants.find(entry => entry.id === testCase.participantId);
    if (participant) {
      observedOutcome = {
        matchId: observedMatch.id,
        participantId: participant.id,
        placement: recordedNumber(participant.placement),
        level: recordedNumber(participant.level),
        lastRound: recordedNumber(participant.lastRound),
      };
    }
  }
  return { schemaVersion: 1, testCase, observedOutcome };
}

export function compareRecommendation(rawCase, recommendation) {
  const testCase = normalizeCase(rawCase);
  if (!isObject(recommendation) || !Array.isArray(recommendation.ranked)) {
    throw new Error('추천 결과에는 ranked 배열이 필요합니다.');
  }
  if (recommendation.caseId != null && recommendation.caseId !== testCase.id) {
    throw new Error('추천 결과의 케이스 ID가 현재 케이스와 다릅니다.');
  }

  const choiceIds = new Set(testCase.choices.map(choice => choice.id));
  const rankedIds = new Set();
  const ranked = recommendation.ranked.map((entry, index) => {
    if (!isObject(entry)) throw new Error(`${index + 1}번째 추천은 JSON 객체여야 합니다.`);
    const id = plainText(entry.id);
    if (!choiceIds.has(id)) throw new Error(`등록되지 않은 선택지 ID입니다 (${id || '빈 ID'}).`);
    if (rankedIds.has(id)) throw new Error(`추천 목록에서 선택지가 중복됩니다 (${id}).`);
    if (entry.score != null && !Number.isFinite(entry.score)) throw new Error(`추천 점수는 유한한 숫자로 입력하세요 (${id}).`);
    if (entry.reason != null && typeof entry.reason !== 'string') throw new Error(`추천 근거는 문자열로 입력하세요 (${id}).`);
    rankedIds.add(id);
    return { id, score: entry.score ?? null, reason: optionalText(entry.reason) };
  });

  const observedChoiceId = testCase.observedChoiceId;
  const observedIndex = ranked.findIndex(entry => entry.id === observedChoiceId);
  const observedRank = observedIndex >= 0 ? observedIndex + 1 : null;
  const topChoiceId = ranked[0]?.id ?? null;
  const topScore = ranked[0]?.score;
  const observedScore = ranked[observedIndex]?.score;
  const margin = topScore != null && observedScore != null ? topScore - observedScore : null;
  return {
    ranked,
    topChoiceId,
    observedChoiceId,
    observedRank,
    topAgreement: observedRank === null ? null : observedRank === 1,
    scoreMargin: Number.isFinite(margin) ? margin : null,
    unrankedChoiceIds: testCase.choices.map(choice => choice.id).filter(id => !rankedIds.has(id)),
  };
}
