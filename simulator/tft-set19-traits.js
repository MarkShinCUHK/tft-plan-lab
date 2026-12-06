// Champion membership and breakpoints in the Riot Set 19 overview.
// https://teamfighttactics.leagueoflegends.com/ko-kr/news/media/tft-set-19-prismatic-tour-overview/
// Trait IDs and localized names use the 16.23.1 Riot Data Dragon catalog.
// https://ddragon.leagueoflegends.com/cdn/16.23.1/data/ko_KR/tft-trait.json
const bands = [
  ['DA_OceanSong19', '비치 팝', [3, 5, 7], [
    'DA_Taric19', 'DA_Zoe19', 'DA_Ashe19', 'DA_Renekton19', 'DA_Syndra19', 'DA_Graves19', 'DA_Zac19', 'DA_Taliyah19',
  ]],
  ['DA_Virtuosos19', '클래식', [2, 4, 6], [
    'DA_Katarina19', 'DA_Nasus19', 'DA_RenataGlasc19', 'DA_Samira19', 'DA_Jhin19', 'DA_Thresh19', 'DA_Vladimir19',
  ]],
  ['DA_EDM19', 'EDM', [2], ['DA_Jax19', 'DA_Vi19']],
  ['DA_Heavenscale19', '고풍', [2, 3, 4], ['DA_Wukong19', 'DA_Xayah19', 'DA_Janna19', 'DA_LeeSin19']],
  ['DA_Heartsteel19', 'HEARTSTEEL', [1, 3, 5, 7], [
    'DA_Kayn19', 'DA_Sett19', 'DA_Ezreal19', 'DA_KSante19', 'DA_Alune19', 'DA_Yone19', 'DA_Aphelios19',
  ]],
  ['DA_GlitterBomb19', '하이퍼팝', [2, 3, 4, 5], ['DA_Kobuko19', 'DA_Ziggs19', 'DA_Lulu19', 'DA_Tristana19', 'DA_Teemo19']],
  ['DA_Illbeats19', '일류 비트', [2, 3, 4], ['DA_Illaoi19', 'DA_Braum19', 'DA_Draven19', 'DA_Yuumi19']],
  ['DA_IonicSpark19', 'Ionic Spark', [3, 5, 7], [
    'DA_Elise19', 'DA_Yunara19', 'DA_Annie19', 'DA_Lux19', 'DA_Briar19', 'DA_Tibbers19', 'DA_Aurora19',
    'DA_Jinx19', 'DA_Shyvana19', 'DA_Gwen19',
  ]],
  ['DA_Jazz19', '재즈', [2, 3, 4], ['DA_Lucian19', 'DA_Bard19', 'DA_Galio19', 'DA_Smeech19']],
  ['DA_KDA19', 'K/DA', [3, 5, 7, 10, 13, 15], [
    'DA_Lillia19', 'DA_Neeko19', 'DA_Gragas19', 'DA_Evelynn19', 'DA_Kaisa19', 'DA_19_Ahri', 'DA_Leona19', 'DA_AkaliKDA19',
  ]],
  ['DA_Pentakill19', '펜타킬', [3, 5, 7], [
    'DA_Gnar19', 'DA_Olaf19', 'DA_Karthus19', 'DA_Viego19', 'DA_Kayle19', 'DA_Yorick19', 'DA_Mordekaiser19',
  ]],
  ['DA_RnB19', 'R&B', [1, 2], ['DA_Mel19', 'DA_Rell19']],
  ['DA_DemonVision19', '락', [3, 4, 5, 7], ['DA_Olaf19', 'DA_Varus19', 'DA_Camille19', 'DA_Swain19', 'DA_Locke19', 'DA_Vayne19', 'DA_Pyke19']],
  ['DA_TrueDamage19', 'True Damage', [3, 5], ['DA_Kennen19', 'DA_Qiyana19', 'DA_Ekko19', 'DA_Senna19', 'DA_Yasuo19', 'DA_Akali_TrueDamage19']],
];

const soloArtists = [
  ['DA_MissFortune19_UniqueTrait', '8비트', 'DA_MissFortune19'],
  ['DA_Rakan19_UniqueTrait', '보이 밴드', 'DA_Rakan19'],
  ['DA_Malzahar19_UniqueTrait', '작곡가', 'DA_Malzahar19'],
  ['DA_BaronNashor19_UniqueTrait', '원 몬스터 밴드', 'DA_BaronNashor19'],
  ['DA_Garen19_UniqueTrait', '신스웨이브', 'DA_Garen19'],
  ['DA_Alistar19_UniqueTrait', '컨트리', 'DA_Alistar19'],
  ['DA_Nunu19_UniqueTrait', '디스코', 'DA_Nunu19'],
  ['DA_Amumu19_UniqueTrait', '이모코어', 'DA_Amumu19'],
  ['DA_Zeri19_UniqueTrait', '고스족', 'DA_Zeri19'],
  ['DA_DrMundo19_UniqueTrait', '음반계 거물', 'DA_DrMundo19'],
  ['DA_Seraphine19_IndieTrait', '인디', 'DA_Seraphine19_Indie'],
  ['DA_Nidalee19_UniqueTrait', '마리아치', 'DA_Nidalee19'],
  ['DA_Sona19_UniqueTrait', '프로듀서', 'DA_Sona19'],
  ['DA_TwistedFate19_UniqueTrait', '탱고', 'DA_TwistedFate19'],
];

const rows = [
  ...bands.map(([id, name, thresholds, champions]) => ({ id, name, thresholds, champions, unique: false })),
  ...soloArtists.map(([id, name, champion]) => ({ id, name, thresholds: [1], champions: [champion], unique: true })),
];

export const SET19_TRAITS = Object.fromEntries(rows.map(row => [row.id, row]));

const championTraits = {};
for (const { id, champions } of rows) {
  for (const champion of champions) (championTraits[champion] ??= []).push(id);
}
export const SET19_CHAMPION_TRAITS = championTraits;
