// Loads 5eTools data at runtime, caches it in the browser, resolves _copy/_versions,
// and builds lookups limited to what the campaign allows.
import { CONFIG } from './config.js';

const DB_NAME = 'halcyon-builder-cache';
const STORE = 'files';

// one connection, shared by every read and write; closed when another tab clears the cache
// (Halcyon Desk is on the same origin and reads the same cache, so each file is downloaded once for both sites)
let conn = null;
function idb() {
  conn = conn || new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); conn = null; }; r.result.onclose = () => { conn = null; }; res(r.result); };
    r.onerror = () => { conn = null; rej(r.error); };
  });
  return conn;
}
async function cacheGet(key) {
  try {
    const db = await idb();
    return await new Promise((res) => {
      const t = db.transaction(STORE).objectStore(STORE).get(key);
      t.onsuccess = () => res(t.result);
      t.onerror = () => res(undefined);
    });
  } catch { return undefined; }
}
async function cachePut(key, val) {
  try {
    const db = await idb();
    db.transaction(STORE, 'readwrite').objectStore(STORE).put(val, key);
  } catch { /* storage full or private mode: ignore */ }
}
// Files of older commits, a month after they were stored (Halcyon Desk reads the same cache and may still be on an older one)
async function dropOld() {
  try {
    const now = [CONFIG.dataBase, CONFIG.homebrewBase], s = (await idb()).transaction(STORE, 'readwrite').objectStore(STORE);
    s.openKeyCursor().onsuccess = (ev) => {
      const c = ev.target.result; if (!c) return;
      const k = c.key; if (!now.some((b) => String(k).startsWith(b))) s.get(k).onsuccess = (g) => { if (!(Date.now() - g.target.result?.t < 30 * 864e5)) s.delete(k); };
      c.continue();
    };
  } catch { /* storage is off */ }
}
export async function clearCache() {
  try { const db = await conn; db?.close(); conn = null; await new Promise((res) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = r.onerror = r.onblocked = () => res(); }); } catch { }
}

// A file that drops on a weak connection is asked for again before giving up (a file that is not there is not)
async function download(url, left = RETRIES) {
  let gone = false;
  try {
    const r = await fetch(encodeURI(url).replace(/#/g, '%23'));
    if (!r.ok) { gone = r.status === 404 || r.status === 403; throw new Error(`โหลดไม่สำเร็จ (${r.status}): ${url}`); }
    return await r.json();
  } catch (e) {
    if (gone || !left) throw Object.assign(e, { gone });
    await new Promise((z) => setTimeout(z, (RETRIES + 1 - left) * 700));
    return download(url, left - 1);
  }
}
const RETRIES = 2;
async function fetchJson(url, onProgress) {
  const hit = CONFIG.noCache ? null : await cacheGet(url);
  // a file at a fixed commit never changes; "loose" = the newest version, kept in its place because the fixed one was gone
  const pinned = (CONFIG.unpin || []).find(([a]) => url.includes(a));
  if (hit && ((pinned && !hit.loose) || Date.now() - hit.t < CONFIG.cacheDays * 864e5)) { onProgress?.(url, true); return hit.d; }
  let d, loose = false;
  try {
    d = await download(url).catch((e) => { if (!e.gone || !pinned) throw e; loose = true; return download(url.replace(...pinned)); });
  } catch (e) {
    if (hit) { onProgress?.(url, true); return hit.d; } // the source is down or the file moved: the older copy in this browser still works
    throw e;
  }
  if (!CONFIG.noCache) cachePut(url, loose ? { t: Date.now(), d, loose } : { t: Date.now(), d });
  onProgress?.(url, false);
  return d;
}

// ---------- generic helpers ----------
export const clone = (o) => (o === undefined ? o : JSON.parse(JSON.stringify(o)));
export const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const key = (name, source) => `${String(name).toLowerCase()}|${String(source).toLowerCase()}`;

function applyMod(obj, mod) {
  if (!mod) return obj;
  for (const [prop, ops] of Object.entries(mod)) {
    if (prop === '_') { continue; }
    for (const op of [].concat(ops)) {
      if (typeof op === 'string') { if (op === 'remove') delete obj[prop]; continue; }
      const arr = obj[prop];
      const nameOf = (e) => (typeof e === 'object' && e ? e.name : e);
      const items = op.items === undefined ? [] : [].concat(op.items);
      switch (op.mode) {
        case 'replaceArr': {
          if (!Array.isArray(arr)) break;
          const i = arr.findIndex((e) => (typeof op.replace === 'object' ? nameOf(e) === op.replace.index : nameOf(e) === op.replace));
          if (i >= 0) arr.splice(i, 1, ...items);
          break;
        }
        case 'removeArr': {
          if (!Array.isArray(arr)) break;
          const names = [].concat(op.names ?? op.items ?? []);
          obj[prop] = arr.filter((e) => !names.includes(nameOf(e)));
          break;
        }
        case 'appendArr': obj[prop] = (arr || []).concat(items); break;
        case 'prependArr': obj[prop] = items.concat(arr || []); break;
        case 'appendIfNotExistsArr': obj[prop] = (arr || []).concat(items.filter((x) => !(arr || []).some((y) => JSON.stringify(y) === JSON.stringify(x)))); break;
        case 'insertArr': { const a = arr || []; a.splice(op.index ?? 0, 0, ...items); obj[prop] = a; break; }
        case 'replaceTxt': {
          if (!arr) break;
          const re = new RegExp(op.replace, op.flags || 'g');
          obj[prop] = JSON.parse(JSON.stringify(arr).replace(re, op.with));
          break;
        }
        case 'setProp': {
          const path = op.prop.split('.');
          let o = obj; for (const p of path.slice(0, -1)) o = o[p] = o[p] || {};
          o[path[path.length - 1]] = op.value;
          break;
        }
        default: break;
      }
    }
  }
  return obj;
}

function resolveCopy(ent, list, keyFn, depth = 0) {
  if (!ent._copy || depth > 5) return ent;
  const c = ent._copy;
  const base = list.find((x) => x !== ent && keyFn(x) === keyFn({ ...ent, ...c }));
  if (!base) { const o = { ...ent }; delete o._copy; return o; }
  const resolvedBase = resolveCopy(base, list, keyFn, depth + 1);
  const out = clone(resolvedBase);
  delete out.reprintedAs;
  for (const [k, v] of Object.entries(ent)) if (k !== '_copy') out[k] = clone(v);
  applyMod(out, c._mod);
  if (c._preserve) { /* keep */ }
  return out;
}

// Books the campaign takes items from (C01), in order
export const ITEM_BOOKS = ['XPHB', 'XDMG', 'TCE', 'FTD'];

// Item texts the data keeps elsewhere: "{#itemEntry Potion of Resistance|XDMG}" points at a shared template
// (raw.itemEntry) filled with the item's own fields, e.g. its damage type
export function fillItemText(db) {
  const tpl = new Map((db.raw.itemEntry || []).map((e) => [`${e.name}|${e.source}`.toLowerCase(), e.entriesTemplate]));
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const fill = (t, it) => t.replace(/\{\{(?:\w+ )?item\.(\w+)\}\}/g, (_, k) => [].concat(it[k] ?? []).filter((x) => typeof x === 'string').map((x) => (k === 'resist' ? cap(x) : x)).join(', '));
  const walk = (x, it) => (typeof x === 'string' ? fill(x, it) : Array.isArray(x) ? x.map((y) => walk(y, it)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v, it)])) : x);
  for (const it of db.items) {
    if (!it.entries?.some((e) => typeof e === 'string' && e.startsWith('{#itemEntry '))) continue;
    it.entries = it.entries.flatMap((e) => {
      const m = typeof e === 'string' && /^\{#itemEntry ([^|}]+)(?:\|([^}]+))?\}$/.exec(e);
      const t = m && tpl.get(`${m[1]}|${m[2] || it.source}`.toLowerCase());
      return t ? walk(t, it) : [e];
    });
  }
}
// Expand _versions into separate objects (lineages / legacies / ancestries)
export function expandVersions(base) {
  const out = [];
  for (const v of base._versions || []) {
    if (v._abstract && v._implementations) {
      for (const impl of v._implementations) {
        const vars = impl._variables || {};
        const absStr = JSON.stringify(v._abstract).replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
        const abs = JSON.parse(absStr);
        const o = clone(base); delete o._versions;
        applyMod(o, abs._mod);
        o.name = abs.name; o.source = abs.source || base.source;
        for (const [k, val] of Object.entries(impl)) if (!k.startsWith('_')) o[k] = clone(val);
        o._versionName = abs.name; o._versionVars = vars;
        out.push(o);
      }
    } else {
      const o = clone(base); delete o._versions;
      applyMod(o, v._mod);
      for (const [k, val] of Object.entries(v)) if (!['_mod', 'name', 'source'].includes(k)) o[k] = clone(val);
      o._versionName = v.name;
      out.push(o);
    }
  }
  return out;
}

// ---------- loader ----------
export async function loadAll(campaign, onProgress) {
  const B = CONFIG.dataBase;
  const officialSpellSources = new Set(campaign.order.spell.filter((s) => !isHomebrew(campaign, s)));
  const jobs = [];
  const add = (url) => { jobs.push(url); };
  ['races.json', 'backgrounds.json', 'feats.json', 'optionalfeatures.json', 'items-base.json', 'items.json',
    'generated/gendata-spell-source-lookup.json', 'spells/index.json', 'bestiary/bestiary-xmm.json'].forEach((f) => add(B + f));
  CONFIG.classFiles.forEach((c) => add(`${B}class/class-${c}.json`));
  CONFIG.homebrewFiles.forEach((f) => add(CONFIG.homebrewBase + f));
  const partial = new Map((CONFIG.homebrewPartial || []).map((p) => [CONFIG.homebrewBase + p.file, p.keep]));
  partial.forEach((_, u) => add(u));

  let done = 0;
  const total = jobs.length + 25;
  const tick = (u, cached) => { done++; onProgress?.(done, total, u, cached); };
  const results = await Promise.all(jobs.map((u) => fetchJson(u, tick)));
  const files = {};
  jobs.forEach((u, i) => { files[u] = results[i]; });

  const spellIndex = files[B + 'spells/index.json'];
  const spellUrls = Object.entries(spellIndex).filter(([src]) => officialSpellSources.has(src) || src === 'PHB').map(([, f]) => B + 'spells/' + f);
  const spellFiles = await Promise.all(spellUrls.map((u) => fetchJson(u, tick)));

  if (!CONFIG.noCache) dropOld();
  const raw = {};
  const push = (d) => { for (const [k, v] of Object.entries(d)) if (Array.isArray(v)) (raw[k] = raw[k] || []).push(...v); };
  for (const [u, d] of Object.entries(files)) {
    if (u.endsWith('index.json') || u.includes('gendata')) continue;
    const keep = partial.get(u);
    push(keep ? Object.fromEntries(keep.filter((k) => d[k]).map((k) => [k, d[k]])) : d);
  }
  spellFiles.forEach(push);
  const ignore = new Set(CONFIG.ignoreSources);
  for (const k of Object.keys(raw)) raw[k] = raw[k].filter((x) => !ignore.has(x.source));

  return buildDb(raw, files[B + 'generated/gendata-spell-source-lookup.json'], campaign);
}

function isHomebrew(campaign, src) {
  return !['XPHB', 'XDMG', 'PHB', 'FRHoF', 'EFA', 'RHW', 'AU', 'ABH', 'LFL', 'WoW', 'BGG', 'SCAG', 'IDRotF', 'MOT', 'FTD',
    'BMT', 'SatO', 'DSotDQ', 'OGA', 'GGR', 'XGE', 'EGW', 'MPMM', 'AI', 'SCC', 'TCE', 'AAG', 'LR', 'MTF'].includes(src);
}

// 2014 subclasses that the data has only for the 2014 class (Tal'Dorei Reborn): make a copy for the 2024 class.
// Features from levels 1-2 move to level 3, when the 2024 class gets its subclass (same rule as the sheet's Feature Info).
function liftLegacySubclasses(db, campaign, scfKey) {
  for (const cs of campaign.subclasses || []) {
    if (cs.classSource !== 'XPHB') continue;
    const same = (s) => s.name === cs.name && s.source === cs.source && s.className === cs.class;
    if (db.subclasses.some((s) => same(s) && s.classSource === 'XPHB')) continue;
    const old = db.subclasses.find((s) => same(s) && (s.classSource || 'PHB') === 'PHB');
    if (!old) continue;
    const copy = clone(old);
    copy.classSource = 'XPHB';
    copy.subclassFeatures = (old.subclassFeatures || []).map((ref) => {
      const str = typeof ref === 'string' ? ref : ref.subclassFeature;
      const parts = str.split('|');
      if (+parts[5] >= 3) return ref;
      const f = db.subclassFeature.get(scfKeyOfRef(str));
      parts[5] = '3';
      const moved = parts.join('|');
      if (f) { const nf = clone(f); nf.level = 3; db.subclassFeature.set(scfKey(nf), nf); }
      return typeof ref === 'string' ? moved : { ...ref, subclassFeature: moved };
    });
    db.subclasses.push(copy);
  }
}
function scfKeyOfRef(s) {
  const [name, className, classSource, scShort, scSource, level, source] = s.split('|');
  return `${norm(name)}|${norm(className)}|${norm(classSource || 'phb')}|${norm(scShort)}|${norm(scSource || 'phb')}|${level}|${norm(source || scSource || 'phb')}`;
}

function buildDb(raw, spellLookup, campaign) {
  const db = { raw, campaign };
  const byKey = (arr, kf) => { const m = new Map(); for (const x of arr || []) m.set(kf(x), x); return m; };

  // classes
  const clsKey = (x) => key(x.name, x.source);
  db.classes = (raw.class || []).map((c) => resolveCopy(c, raw.class, clsKey));
  db.classByKey = byKey(db.classes, clsKey);
  const subKey = (x) => `${key(x.name || x.shortName, x.source)}|${norm(x.className)}|${norm(x.classSource)}`;
  db.subclasses = (raw.subclass || []).map((s) => resolveCopy(s, raw.subclass, (x) => `${key(x.name, x.source)}|${norm(x.className)}|${norm(x.classSource)}`));
  // data fix: College of Adventurers says the first talent comes at Bard 3 (the file lists 6 and 14 only)
  for (const sc of db.subclasses) if (sc.shortName === 'Adventurers' && sc.source === 'GrimHollowPG24')
    for (const p of sc.optionalfeatureProgression || []) if (p.name === 'Adventurer Talent' && !p.progression['3']) p.progression = { 3: 1, 6: 2, 14: 3 };
  const cfKey = (x) => `${norm(x.name)}|${norm(x.className)}|${norm(x.classSource)}|${x.level}|${norm(x.source)}`;
  db.classFeature = byKey((raw.classFeature || []).map((x) => resolveCopy(x, raw.classFeature, cfKey)), cfKey);
  const scfKey = (x) => `${norm(x.name)}|${norm(x.className)}|${norm(x.classSource)}|${norm(x.subclassShortName)}|${norm(x.subclassSource)}|${x.level}|${norm(x.source)}`;
  // features moved to the 2024 class (Order of Scribes on the XPHB Wizard) copy the 2014 text (_copy)
  db.subclassFeature = byKey((raw.subclassFeature || []).map((x) => resolveCopy(x, raw.subclassFeature, scfKey)), scfKey);
  liftLegacySubclasses(db, campaign, scfKey);
  db.optionalfeatures = (raw.optionalfeature || []);
  db.feats = (raw.feat || []).map((f) => resolveCopy(f, raw.feat, (x) => key(x.name, x.source)));
  db.featByKey = byKey(db.feats, (x) => key(x.name, x.source));
  db.backgrounds = (raw.background || []).map((b) => resolveCopy(b, raw.background, (x) => key(x.name, x.source)));
  db.bgByKey = byKey(db.backgrounds, (x) => key(x.name, x.source));
  db.races = (raw.race || []).map((r) => resolveCopy(r, raw.race, (x) => key(x.name, x.source)));
  db.raceByKey = byKey(db.races, (x) => key(x.name, x.source));
  // "one skill or one tool" species traits that are text only: Khoravar (any), Relicborn (Performance or a Musical Instrument)
  for (const [n, src, skills, tools] of [['Khoravar', 'EFA', [{ any: 1 }], ''], ['Relicborn', 'CrookedMoon24', [{ choose: { from: ['performance'], count: 1 } }], 'INS']]) { const r = db.raceByKey.get(key(n, src)); if (r && !r.skillProficiencies) Object.assign(r, { skillProficiencies: skills, skillOrTool: { type: tools } }); }
  db.subraces = raw.subrace || [];
  db.items = [...(raw.baseitem || []), ...(raw.item || [])].map((i) => (i._copy ? resolveCopy(i, raw.item, (x) => key(x.name, x.source)) : i));
  db.itemByKey = byKey(db.items, (x) => key(x.name, x.source));
  // Monster Manual (2025) Beasts: Druid Wild Shape forms
  db.beasts = (raw.monster || []).filter((m) => m.source === 'XMM' && (m.type === 'beast' || m.type?.type === 'beast') && !m.type?.swarmSize).sort((a, b) => a.name.localeCompare(b.name));
  fillItemText(db);
  // R04: guns sold in Novia; the Dungeon Master's Guide (2024) prints no price for these three
  for (const [n, v] of [['Revolver', 30000], ['Hunting Rifle', 50000], ['Shotgun', 40000]]) { const it = db.itemByKey.get(key(n, 'XDMG')); if (it && it.value == null) it.value = v; }
  db.itemsByName = new Map();
  for (const it of db.items) { const k = norm(it.name); if (!db.itemsByName.has(k)) db.itemsByName.set(k, []); db.itemsByName.get(k).push(it); }
  // same name in several books: the first one is the one the campaign uses (C01: PHB'24, DMG'24, then the magic items of Tasha's and Fizban's)
  const rank = (it) => ITEM_BOOKS.indexOf(it.source) + 1 || 99;
  for (const l of db.itemsByName.values()) if (l.length > 1) l.sort((a, b) => rank(a) - rank(b));

  // feature lookup helpers
  db.getClassFeature = (ref) => {
    const s = typeof ref === 'string' ? ref : ref.classFeature;
    const [name, className, classSource, level, source] = s.split('|');
    return db.classFeature.get(`${norm(name)}|${norm(className)}|${norm(classSource || 'phb')}|${level}|${norm(source || classSource || 'phb')}`);
  };
  db.getSubclassFeature = (ref) => {
    const s = typeof ref === 'string' ? ref : ref.subclassFeature;
    const [name, className, classSource, scShort, scSource, level, source] = s.split('|');
    return db.subclassFeature.get(`${norm(name)}|${norm(className)}|${norm(classSource || 'phb')}|${norm(scShort)}|${norm(scSource || 'phb')}|${level}|${norm(source || scSource || 'phb')}`);
  };

  // Some features only point to other features ("refSubclassFeature"), e.g. College of Adventurers ->
  // Talented Adventurer / Party Planner. Put the pointed-to text in place so it shows on the web and in notes.
  const expandRefs = (entries, depth) => (entries || []).map((e) => {
    if (!e || typeof e !== 'object') return e;
    if ((e.type === 'refSubclassFeature' || e.type === 'refClassFeature') && depth < 4) {
      const f = e.type === 'refSubclassFeature' ? db.getSubclassFeature(e.subclassFeature) : db.getClassFeature(e.classFeature);
      return f ? { type: 'entries', name: f.name, entries: expandRefs(f.entries, depth + 1), _ref: true } : e;
    }
    if (Array.isArray(e.entries)) return { ...e, entries: expandRefs(e.entries, depth) };
    return e;
  });
  for (const m of [db.classFeature, db.subclassFeature]) for (const f of m.values()) if (f.entries) f.entries = expandRefs(f.entries, 0);

  textSpells(db);
  buildSpells(db, raw, spellLookup, campaign);
  return db;
}

// Spells a feature or feat gives in its text or table while the book data lists none (found by comparing every text with the grants).
// Added to additionalSpells, so that picks, notes, the sheet and Halcyon Desk treat them like the rest: 'Class|subclass on the sheet' → { kind: { level: [...] } }
const pickSpell = (choose, count = 1) => ({ choose, count });
const TEXT_SPELLS = {
  'Bard|Spirits': { prepared: { 3: ['Guidance'] } }, 'Bard|Dirge Singer': { prepared: { 3: ['Guidance'] } }, 'Bard|Skald': { prepared: { 3: ['Vicious Mockery'] } },
  'Bard|Wands': { known: { 3: [pickSpell('level=0|class=Sorcerer')] } }, 'Bard|Choreography': { prepared: { 6: ['Charm Person'] } },
  'Rogue|Blade of Radiance': { known: { 13: [pickSpell('level=0|class=Cleric', 2)] } }, 'Warlock|Stone Sovereign': { prepared: { 10: ['Meld into Stone'] } },
  'Wizard|Occultist': { prepared: { 3: [pickSpell('level=1|class=Warlock')], 6: [pickSpell('level=1;2;3|class=Warlock')], 14: ['Scrying'] } },
  'Artificer|Maverick': { known: { 3: [pickSpell('level=0|class=Artificer;Cleric;Wizard')] }, expanded: { 3: [{ all: 'level=1;2;3;4;5|class=Cleric;Wizard' }] } },
};
const RUNES = ['fog cloud', 'inflict wounds', 'chromatic orb', 'disguise self', 'burning hands', 'speak with animals', 'armor of agathys', 'goodberry', 'longstrider', 'command', 'entangle', 'sanctuary', 'thunderwave'];
const TEXT_FEAT_SPELLS = {
  'Fey Tormentor': (f) => addSpells(f, { prepared: { 5: ['Bestow Curse'] } }),
  'Quori Bond': (f) => { f.additionalSpells = Object.entries({ "Du'ulora": 'Crown of Madness', Hashataq: 'Suggestion', Kalaraq: 'Mind Spike', Tsucora: 'Shatter' }).map(([name, n]) => ({ name, ability: 'inherit', prepared: { _: [n] } })); },
  // half the Proficiency Bonus in runes, not every rune of the table
  'Rune Shaper': (f) => { const rune = () => [{ choose: { from: RUNES } }]; f.additionalSpells = [{ ability: { choose: ['int', 'wis', 'cha'] }, known: { _: ['comprehend languages'] }, innate: { 1: rune(), 9: rune(), 17: rune() } }]; },
};
function addSpells(x, more) {
  if (!x.additionalSpells?.length) x.additionalSpells = [{}];
  for (const [kind, levels] of Object.entries(more)) for (const [l, list] of Object.entries(levels)) {
    const block = x.additionalSpells[0][kind] = x.additionalSpells[0][kind] || {}, now = [].concat(block[l] || []);
    for (const it of list) if (!now.some((y) => JSON.stringify(y) === JSON.stringify(it))) now.push(it);
    block[l] = now;
  }
}
function textSpells(db) {
  for (const cs of db.campaign.subclasses) {
    const sc = db.subclasses.find((s) => s.name === cs.name && s.source === cs.source && s.className === cs.class && (s.classSource || '') === (cs.classSource || '')); if (!sc) continue;
    if (!sc.additionalSpells?.length) { // "Cleric Level | Spells" table of a subclass that always has those spells prepared
      const found = {}; let on = false;
      const walk = (e) => {
        if (Array.isArray(e)) return e.forEach(walk);
        if (typeof e === 'string') { if (/always have the listed spells prepared/i.test(e)) on = true; return; }
        if (!e || typeof e !== 'object') return;
        if (e.type === 'table') { if (on && norm(e.colLabels?.[0]) === norm(`${cs.class} Level`)) for (const r of e.rows || []) { const row = r.row || r, l = parseInt(row[0], 10), names = [...JSON.stringify(row.slice(1)).matchAll(/\{@spell ([^}|]+)/g)].map((m) => m[1]); if (l && names.length) found[l] = names; } } else walk(e.entries);
      };
      for (const ref of sc.subclassFeatures || []) walk(db.getSubclassFeature(ref)?.entries);
      if (Object.keys(found).length) addSpells(sc, { prepared: found });
    }
    const t = TEXT_SPELLS[`${cs.class}|${cs.sheet}`]; if (t) addSpells(sc, t);
    // the 2024 book prints Branding Smite as Shining Smite (The Hexblade's 2014 list)
    if (/branding smite/i.test(JSON.stringify(sc.additionalSpells || ''))) sc.additionalSpells = JSON.parse(JSON.stringify(sc.additionalSpells).replace(/branding smite(\|phb)?/gi, 'shining smite|xphb'));
  }
  for (const f of db.feats) TEXT_FEAT_SPELLS[f.name]?.(f);
}

function buildSpells(db, raw, lookup, campaign) {
  const order = campaign.order.spell;
  const excl = new Set(Object.entries(campaign.spellExclude).flatMap(([src, names]) => names.map((n) => key(n, src))));
  const all = (raw.spell || []).filter((s) => order.includes(s.source) && !excl.has(key(s.name, s.source)));
  // keep one version per name: the lowest order wins (C04)
  const best = new Map();
  for (const s of all) {
    const k = norm(s.name);
    const cur = best.get(k);
    if (!cur || order.indexOf(s.source) < order.indexOf(cur.source)) best.set(k, s);
  }
  db.spells = [...best.values()].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  db.spellByName = new Map(db.spells.map((s) => [norm(s.name), s]));
  for (const s of db.spells) {
    const cls = new Set();
    const lk = lookup?.[s.source.toLowerCase()]?.[s.name.toLowerCase()];
    if (lk) {
      for (const grp of ['class', 'classVariant']) for (const srcClasses of Object.values(lk[grp] || {})) for (const c of Object.keys(srcClasses)) cls.add(c);
    }
    for (const c of s.classes?.fromClassList || []) cls.add(c.name);
    for (const c of s.classes?.fromClassListVariant || []) cls.add(c.name);
    s._classes = cls;
  }
}

// Parse a 5eTools spell filter like "level=0;1;2|class=Wizard|school=N" (values may be ';' or ',' lists).
// Keys understood: level, class, school, subschool, damageType, components & miscellaneous (ritual), source
export const SPELL_FILTER_KEYS = ['level', 'class', 'school', 'subschool', 'damagetype', 'damage type', 'components & miscellaneous', 'source'];
export function spellFilter(db, filter) {
  const parts = Object.fromEntries(filter.split('|').map((p) => { const [k, v] = p.split('='); return [k.trim().toLowerCase(), (v || '').split(/[;,]/).map((x) => x.trim()).filter(Boolean)]; }));
  const dmg = parts.damagetype || parts['damage type'];
  return db.spells.filter((s) => {
    if (parts.level && !parts.level.map(Number).includes(s.level)) return false;
    if (parts.source && (parts.source.includes('!' + s.source) || (parts.source.some((x) => x[0] !== '!') && !parts.source.includes(s.source)))) return false; // "source=EGW;!XGE": Dunamancy
    if (parts.class && !parts.class.some((c) => s._classes.has(c) || [...s._classes].some((x) => norm(x) === norm(c)))) return false;
    if (parts.school && !parts.school.map((x) => x.toUpperCase()[0]).includes(s.school)) return false;
    if (parts['components & miscellaneous']?.map(norm).includes('ritual') && !s.meta?.ritual) return false;
    if (dmg && !dmg.some((t) => (s.damageInflict || []).map(norm).includes(norm(t)))) return false;
    if (parts.subschool && !parts.subschool.some((t) => (s.subschools || []).map(norm).includes(norm(t)))) return false;
    return true;
  });
}

export function findSpell(db, ref) {
  const [name] = String(ref).split('#')[0].split('|');
  return db.spellByName.get(norm(name));
}
