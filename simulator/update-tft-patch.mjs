import { randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const CDN = 'https://ddragon.leagueoflegends.com/cdn';
const LOCALE = 'ko_KR';
const OUTPUT = fileURLToPath(new URL('./tft-economy-catalog.js', import.meta.url));
const FEEDS = {
  champions: 'tft-champion.json',
  unlocks: 'tft-unlockable.json',
  traits: 'tft-trait.json',
  augments: 'tft-augments.json',
  rounds: 'tft-stage-round-data.json',
};
const koreanNames = new Intl.Collator('ko-KR');
const roundKinds = new Map([
  ['DA_Round_Encounter', 'encounter'],
  ['DA_Round_Intro1', 'pve'],
  ['DA_Round_Intro2', 'pve'],
  ['DA_Round_Intro3', 'pve'],
  ['DA_Round_Augment', 'augment'],
  ['DA_Round_Combat', 'pvp'],
  ['DA_Round_Carousel', 'carousel'],
  ['DA_Round_Krugs', 'pve'],
  ['DA_Round_Wolves', 'pve'],
  ['DA_Round_Raptors', 'pve'],
  ['DA_Round_Boss_Stage5', 'pve'],
  ['DA_Round_Boss_Stage6+', 'pve'],
]);

function requireData(condition, message) {
  if (!condition) throw new Error(message);
}

function entries(value, label) {
  requireData(value && typeof value === 'object' && !Array.isArray(value), label + ' is not an object.');
  const rows = Object.entries(value);
  requireData(rows.length, label + ' is empty.');
  return rows;
}

function validLabel(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function byId([idA], [idB]) {
  return idA < idB ? -1 : Number(idA > idB);
}

function feedData(payload, feed, sourceVersion, gamePatch) {
  const version = payload?.version;
  requireData(typeof version === 'string' &&
    (version === sourceVersion || version === gamePatch || version.startsWith(gamePatch + '.')),
  FEEDS[feed] + ' has unexpected version ' + JSON.stringify(version) + '.');
  return entries(payload.data, FEEDS[feed]);
}

function orderedNumberedRows(value, label) {
  return entries(value, label).map(([key, row]) => {
    requireData(/^[1-9][0-9]*$/.test(key) && Number.isSafeInteger(Number(key)), label + ' has invalid number ' + key + '.');
    return [Number(key), row];
  }).sort(([a], [b]) => a - b);
}

export function buildTftPatchCatalog(feeds, { sourceVersion, gamePatch, gameMode }) {
  requireData(/^\d+\.\d+\.\d+$/.test(sourceVersion), 'A Data Dragon source version such as 16.23.1 is required.');
  requireData(/^\d+\.\d+$/.test(gamePatch), 'A TFT patch such as 19.1 is required.');
  const data = Object.fromEntries(Object.keys(FEEDS).map((feed) =>
    [feed, feedData(feeds[feed], feed, sourceVersion, gamePatch)]));

  const knownChampions = new Set(data.champions.map(([id]) => id));
  const unlocks = Object.fromEntries(data.unlocks.sort(byId).map(([id, unlock]) => {
    requireData(knownChampions.has(id), 'Unlock refers to an unknown champion: ' + id);
    const { requiredPlayerLevel, requiresPostCombatUnlock, fieldInCombat, conditions } = unlock ?? {};
    requireData(Number.isInteger(requiredPlayerLevel) && requiredPlayerLevel >= 0 &&
      typeof requiresPostCombatUnlock === 'boolean' && typeof fieldInCombat === 'boolean' &&
      Array.isArray(conditions) && conditions.length > 0, 'Invalid unlock fields: ' + id);
    return [id, {
      requiredPlayerLevel,
      requiresPostCombatUnlock,
      fieldInCombat,
      conditions: conditions.map((condition) => {
        const { name, requiredValue } = condition ?? {};
        requireData(validLabel(name) && Number.isFinite(requiredValue), 'Invalid unlock condition: ' + id);
        return { name, requiredValue };
      }),
    }];
  }));
  const champions = data.champions.map(([id, unit]) => {
    requireData(id === unit?.id && validLabel(unit.name) &&
      Number.isInteger(unit.tier) && unit.tier >= 1 && unit.tier <= 5 &&
      Number.isInteger(unit.cost) && unit.cost > 0, 'Invalid champion: ' + id);
    return { id, name: unit.name, tier: unit.tier, cost: unit.cost, unlockable: Object.hasOwn(unlocks, id) };
  }).sort((a, b) => a.tier - b.tier || koreanNames.compare(a.name, b.name) || a.id.localeCompare(b.id, 'en'));

  const availableModes = new Map(data.rounds);
  const standardModes = [...availableModes.keys()].filter((key) => /^Standard/i.test(key));
  const mode = gameMode ?? (standardModes.length === 1 ? standardModes[0] : null);
  requireData(mode && availableModes.has(mode), 'Choose --game-mode from: ' + [...availableModes.keys()].join(', '));
  const rounds = orderedNumberedRows(availableModes.get(mode)?.stages, mode + ' stages').flatMap(([stage, block]) =>
    orderedNumberedRows(block?.rounds, 'Stage ' + stage).map(([round, entry]) => {
      requireData(validLabel(entry?.name), 'Missing round ID at ' + stage + '-' + round + '.');
      return { stage, round, id: entry.name, kind: roundKinds.get(entry.name) ?? 'unknown' };
    }));
  const labels = (feed) => data[feed].sort(byId).map(([id, row]) => {
    requireData(id === row?.id && validLabel(row.name), 'Invalid ' + feed + ' entry: ' + id);
    return { id, name: row.name };
  });
  return {
    metadata: { gamePatch, dataDragonVersion: sourceVersion, locale: LOCALE, gameMode: mode },
    champions,
    unlocks,
    rounds,
    augments: labels('augments'),
    traits: labels('traits'),
  };
}

function renderList(rows) {
  return '[\n' + rows.map((row) => '  ' + JSON.stringify(row) + ',').join('\n') + '\n]';
}

function renderRecord(record) {
  return '{\n' + Object.entries(record).map(([key, row]) =>
    '  ' + JSON.stringify(key) + ': ' + JSON.stringify(row) + ',').join('\n') + '\n}';
}

function renderCatalog(catalog) {
  return [
    '// Generated by update-tft-patch.mjs from Riot Data Dragon. Do not edit this file by hand.',
    '// https://developer.riotgames.com/docs/tft#data-dragon',
    'export const TFT_PATCH_DATA = ' + JSON.stringify(catalog.metadata) + ';',
    'export const ECONOMY_CATALOG = ' + renderList(catalog.champions) + ';',
    'export const CHAMPION_UNLOCKS = ' + renderRecord(catalog.unlocks) + ';',
    'export const STANDARD_ROUNDS = ' + renderList(catalog.rounds) + ';',
    'export const AUGMENT_CATALOG = ' + renderList(catalog.augments) + ';',
    'export const TFT_TRAIT_CATALOG = ' + renderList(catalog.traits) + ';',
    '',
  ].join('\n');
}

async function run() {
  const { values } = parseArgs({ options: {
    'source-version': { type: 'string' },
    'game-patch': { type: 'string' },
    'game-mode': { type: 'string' },
    check: { type: 'boolean' },
    help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('node simulator/update-tft-patch.mjs --source-version 16.23.1 --game-patch 19.1 [--game-mode Standard19] [--check]');
    return;
  }
  const sourceVersion = values['source-version'];
  const gamePatch = values['game-patch'];
  requireData(/^\d+\.\d+\.\d+$/.test(sourceVersion) && /^\d+\.\d+$/.test(gamePatch),
    'Specify --source-version and --game-patch. See --help.');
  const responses = await Promise.all(Object.entries(FEEDS).map(async ([feed, file]) => {
    const url = CDN + '/' + sourceVersion + '/data/' + LOCALE + '/' + file;
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    requireData(response.ok, file + ' returned HTTP ' + response.status + '.');
    return [feed, await response.json()];
  }));
  const catalog = buildTftPatchCatalog(Object.fromEntries(responses), { sourceVersion, gamePatch, gameMode: values['game-mode'] });
  const text = renderCatalog(catalog);
  if (values.check) {
    const current = await readFile(OUTPUT, 'utf8');
    requireData(current.replace(/\r\n/g, '\n') === text, 'The patch catalog differs. Rerun without --check to update it.');
  } else {
    const temporary = join(dirname(OUTPUT), '.tft-patch-' + randomUUID() + '.tmp');
    try {
      await writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' });
      await rename(temporary, OUTPUT);
    } finally {
      await unlink(temporary).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  }
  console.log((values.check ? 'Verified' : 'Updated') + ' TFT ' + gamePatch + ' / Data Dragon ' + sourceVersion +
    ' (' + catalog.champions.length + ' champions, ' + Object.keys(catalog.unlocks).length + ' unlocks, ' +
    catalog.rounds.length + ' round markers, ' + catalog.augments.length + ' augment labels, ' +
    catalog.traits.length + ' trait labels).');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((error) => {
    console.error('TFT patch data: ' + error.message);
    process.exitCode = 1;
  });
}
