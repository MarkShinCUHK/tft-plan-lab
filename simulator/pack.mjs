import { readFile, writeFile } from 'node:fs/promises';
import { PATCH_CHAMPION_PROFILES } from './tft-patch-profiles.js';
import { practiceProfile } from './tft-practice-profiles.js';

for (const championId of Object.keys(PATCH_CHAMPION_PROFILES)) {
  if (!practiceProfile(championId)) throw new Error(`Unknown champion profile ID: ${championId}`);
}

const root = new URL('.', import.meta.url);
const modules = [
  'tft-economy-catalog.js',
  'tft-economy.js', 'tft-economy-config.js', 'tft-economy-ui.js',
  'tft-board-power.js', 'tft-board-config.js', 'tft-board-ui.js',
  'tft-practice.js', 'tft-practice-ui.js', 'tft-practice-profiles.js', 'tft-patch-profiles.js',
  'tft-set19-unlock-summaries.js', 'tft-set19-traits.js', 'tft-practice-opponent.js', 'lab.js',
];
const files = await Promise.all(modules.map(async (file) => {
  const source = await readFile(new URL(file, root), 'utf8');
  const bundled = source.replace(/(['"])\.\/([\w-]+\.js)\1/g, (match, quote, reference) =>
    modules.includes(reference) ? quote + '@tft-lab/' + reference + quote : match);
  return ['@tft-lab/' + file, 'data:text/javascript;base64,' + Buffer.from(bundled).toString('base64')];
}));

const html = await readFile(new URL('index.html', root), 'utf8');
const css = await readFile(new URL('lab.css', root), 'utf8');
const practiceCss = await readFile(new URL('practice.css', root), 'utf8');
const importMap = JSON.stringify({ imports: Object.fromEntries(files) });
const standalone = html.replace('<link rel="stylesheet" href="./lab.css">', '<style>' + css + '</style>')
  .replace('<link rel="stylesheet" href="./practice.css">', '<style>' + practiceCss + '</style>')
  .replace('<script type="module" src="./lab.js"></script>',
    '<script type="importmap">' + importMap + '</script>\n    ' +
    "<script type=\"module\">import '@tft-lab/lab.js';</script>");
await writeFile(new URL('orbital-arena.html', root), standalone);
