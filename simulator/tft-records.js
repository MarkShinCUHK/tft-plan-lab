const CHAMPIONS = {
  DA_Annie19: '애니',
  DA_Aurora19: '오로라',
  DA_Bard19: '바드',
  DA_Braum19: '브라움',
  DA_Camille19: '카밀',
  DA_Draven19: '드레이븐',
  DA_Elise19: '엘리스',
  DA_Galio19: '갈리오',
  DA_Gnar19: '나르',
  DA_Gwen19: '그웬',
  DA_Jinx19: '징크스',
  DA_Kayle19: '케일',
  DA_Leona19: '레오나',
  DA_Mel19: '멜',
  DA_MissFortune19: '미스 포츈',
  DA_Nunu19: '누누',
  DA_Olaf19: '올라프',
  DA_Pyke19: '파이크',
  DA_Rakan19: '라칸',
  DA_Shyvana19: '쉬바나',
  DA_Swain19: '스웨인',
  DA_Tibbers19: '티버',
  DA_TwistedFate19: '트위스티드 페이트',
  DA_Vayne19: '베인',
  DA_Yorick19: '요릭',
  DA_Zac19: '자크',
};

// Localized names from the saved OP.GG item-combinations response, restricted to sample items.
const ITEMS = {
  DA_ArchangelsStaff: '대천사의 지팡이',
  DA_Artifact_GamblersBlade: '도박꾼의 칼날',
  DA_BlueBuff: '푸른 파수꾼',
  DA_BrambleVest: '덤불 조끼',
  DA_Crownguard: '크라운가드',
  DA_Deathblade: '죽음의 검',
  DA_DragonsClaw: '용의 발톱',
  DA_Evenshroud: '저녁갑주',
  DA_Frontman19_Emblem: '프론트맨 상징',
  DA_GargoyleStoneplate: '가고일 돌갑옷',
  DA_GiantSlayer: '거인 학살자',
  DA_GuinsoosRageblade: '구인수의 격노검',
  DA_HextechGunblade: '마법공학 총검',
  DA_InfinityEdge: '무한의 대검',
  DA_IonicSpark: '이온 충격기',
  DA_IonicSpark19_Emblem: 'Ionic Spark 상징',
  DA_JeweledGauntlet: '보석 건틀릿',
  DA_KrakensFury: '크라켄의 분노',
  DA_LastWhisper: '최후의 속삭임',
  DA_Oceansong19_Emblem: '비치 팝 상징',
  DA_ProtectorsVow: '수호자의 맹세',
  DA_RabadonsDeathcap: '라바돈의 죽음모자',
  DA_RedBuff: '붉은 덩굴정령',
  DA_SpearOfShojin: '쇼진의 창',
  DA_SpiritVisage: '정령의 형상',
  DA_SteadfastHeart: '굳건한 심장',
  DA_SteraksGage: '스테락의 도전',
  DA_SunfireCape: '태양불꽃 망토',
  DA_VoidStaff: '공허의 지팡이',
};

// Names observed on the saved OP.GG card or independently unambiguous identifiers.
const TRAITS = {
  DA_DemonVision19: '락',
  DA_Frontman19: '프론트맨',
  DA_Illbeats19: '일류 비트',
  DA_Jazz19: '재즈',
  DA_Juggernaut19: '전쟁기계',
  DA_KDA19: 'K/DA',
  DA_OceanSong19: '비치 팝',
  DA_Pentakill19: '펜타킬',
  DA_Trickshot19: '재주꾼',
  DA_TwistedFate19_UniqueTrait: '탱고',
};

function displayName(labels, id) {
  return Object.hasOwn(labels, id) ? labels[id] : id;
}

export function championName(id) {
  return displayName(CHAMPIONS, id);
}

export function itemName(id) {
  return displayName(ITEMS, id);
}

function text(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function number(value, minimum = 0) {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum ? value : null;
}

function integer(value, minimum = 0) {
  return Number.isInteger(value) && value >= minimum ? value : null;
}

function datetime(value) {
  if (number(value) === null && text(value) === null) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function versionLabel(...values) {
  return values.map(text).find(value => value && !value.includes('?')) ?? null;
}

function readList(list, parse, field) {
  if (list == null) return null;
  if (!Array.isArray(list)) throw new Error(`${field} 항목은 배열이어야 합니다.`);
  return list.map(parse);
}

function readItem(value) {
  const legacyId = integer(value, 1);
  const id = text(value) ?? text(value?.id) ?? text(value?.apiName) ?? (legacyId === null ? null : String(legacyId));
  if (!id) throw new Error('장착 아이템 ID가 없습니다.');
  return { id, name: text(value?.name) ?? itemName(id) };
}

function readUnit(unit) {
  const id = text(unit?.character_id ?? unit?.characterId ?? unit?.id);
  if (!id) throw new Error('기물 ID가 없습니다.');
  return {
    id,
    name: text(unit.name) ?? championName(id),
    stars: integer(unit.tier ?? unit.stars, 1),
    items: readList(unit.itemNames ?? unit.item_names ?? unit.items, readItem, '장착 아이템'),
  };
}

function readTrait(trait) {
  const id = text(trait?.id ?? trait?.name);
  if (!id) throw new Error('특성 ID가 없습니다.');
  const tier = integer(trait.tier_current ?? trait.tierCurrent);
  const style = integer(trait.style);
  return {
    id,
    name: text(trait.label) ?? (trait.id ? text(trait.name) : null) ?? displayName(TRAITS, id),
    count: integer(trait.num_units ?? trait.numUnits ?? trait.count),
    active: typeof trait.active === 'boolean' ? trait.active : tier !== null ? tier > 0 : style !== null ? style > 0 : null,
  };
}

function readAugment(augment) {
  const id = text(augment);
  if (!id) throw new Error('증강 ID가 없습니다.');
  return id;
}

function readParticipant(participant, index) {
  const placement = integer(participant?.placement, 1);
  const level = integer(participant?.level, 1);
  const units = readList(participant?.units, readUnit, '기물');
  if (placement === null && level === null && units === null) {
    throw new Error('참가자의 순위, 레벨, 기물 기록을 확인할 수 없습니다.');
  }
  return {
    id: `p${index + 1}`,
    placement,
    level,
    lastRound: integer(participant.last_round ?? participant.lastRound),
    goldLeft: integer(participant.gold_left ?? participant.goldLeft),
    units,
    traits: readList(participant.traits, readTrait, '특성'),
    augments: readList(participant.augments, readAugment, '증강'),
  };
}

function readMatch(record) {
  const { metadata, info } = record ?? {};
  const id = text(metadata?.match_id ?? metadata?.matchId ?? info?.matchId);
  if (!id || !info) throw new Error('경기 ID와 경기 정보가 필요합니다.');
  const fromOpgg = record.summary != null;
  const participants = fromOpgg ? [record.summary] : info.participants;
  if (!Array.isArray(participants) || !participants.length) throw new Error('참가자 경기 결과가 없습니다.');
  return {
    id,
    source: fromOpgg ? 'OP.GG MCP' : 'Riot TFT API',
    recordedAt: datetime(info.game_datetime ?? info.gameDatetime),
    set: integer(info.tft_set_number ?? info.tftSetNumber, 1),
    version: versionLabel(metadata?.version, info.game_version, info.gameVersion),
    duration: number(info.game_length ?? info.gameLength),
    queueId: integer(info.queue_id ?? info.queueId),
    participants: participants.map(readParticipant),
  };
}

export function restoreMatches(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(record => {
    const id = text(record?.id);
    const source = text(record?.source);
    if (!id || !source || !Array.isArray(record.participants) || !record.participants.length) return [];
    try {
      return [{
        id, source, recordedAt: datetime(record.recordedAt), set: integer(record.set, 1),
        version: versionLabel(record.version), duration: number(record.duration),
        queueId: integer(record.queueId), participants: record.participants.map(readParticipant),
      }];
    } catch {
      return [];
    }
  });
}

function unwrap(input) {
  if (typeof input === 'string') {
    try {
      return JSON.parse(input.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('JSON 형식이 올바르지 않습니다.');
    }
  }
  return input;
}

export function normalizeMatches(input) {
  const payload = unwrap(input);
  const content = payload?.result?.content;
  if (Array.isArray(content)) {
    const output = content.find(entry => entry?.type === 'text' && text(entry.text));
    if (!output) throw new Error('MCP 응답에 경기 데이터가 없습니다.');
    return normalizeMatches(output.text);
  }
  const rows = Array.isArray(payload) ? payload : payload?.items?.data ?? [payload];
  if (!Array.isArray(rows) || !rows.length) throw new Error('불러올 경기 데이터가 없습니다.');
  return rows.map(readMatch);
}
