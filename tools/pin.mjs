// Rules data pins (js/config.js). node tools/pin.mjs = which files the site loads differ between the pins and the newest commits;
// add --write to move the pins there.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

globalThis.location = { search: '' };
const file = new URL('../js/config.js', import.meta.url);
const { CONFIG } = await import(file);
const enc = (u) => encodeURI(u).replace(/#/g, '%23');
const text = async (u) => { const r = await fetch(enc(u)); return r.ok ? r.text() : `HTTP ${r.status}`; };
const repos = [['5etools-mirror-3/5etools-src', 'dataBase', 'data'], ['TheGiddyLimit/homebrew', 'homebrewBase', 'homebrew']];
let src = readFileSync(file, 'utf8');
for (const [repo, base, name] of repos) {
  const now = CONFIG[base].match(/[0-9a-f]{40}/)[0];
  const next = execFileSync('git', ['ls-remote', `https://github.com/${repo}`, 'HEAD'], { encoding: 'utf8' }).slice(0, 40);
  if (now === next) { console.log(`${name}: already the newest (${now.slice(0, 7)})`); continue; }
  let files = [...CONFIG.homebrewFiles, ...CONFIG.homebrewPartial.map((p) => p.file)];
  if (name === 'data') {
    const spells = Object.values(JSON.parse(await text(`${CONFIG.dataBase}spells/index.json`))).map((f) => `spells/${f}`);
    files = ['races.json', 'backgrounds.json', 'feats.json', 'optionalfeatures.json', 'items-base.json', 'items.json', 'generated/gendata-spell-source-lookup.json',
      'spells/index.json', 'bestiary/bestiary-xmm.json', ...CONFIG.classFiles.map((c) => `class/class-${c}.json`), ...spells];
  }
  const changed = (await Promise.all(files.map(async (f) => { const [a, b] = await Promise.all([text(CONFIG[base] + f), text(CONFIG[base].replace(now, next) + f)]); return a === b ? '' : f + (b.startsWith('HTTP') ? ` (${b})` : ''); }))).filter(Boolean);
  console.log(`${name}: ${now.slice(0, 7)} -> ${next.slice(0, 7)}, ${changed.length} of ${files.length} files changed${changed.map((f) => `\n  ${f}`).join('')}`);
  src = src.replace(now, next);
}
if (process.argv.includes('--write')) { writeFileSync(file, src); console.log('js/config.js written. Test, then run tools/version.mjs.'); }
