// Character rules engine: takes the saved choices and works out everything the
// summary and the sheet need. All numbers come from the loaded 5eTools data.
import { norm, key, clone, expandVersions, spellFilter, findSpell } from './data.js';
import { LEVEL5_ITEMS } from './magicitems.js';
import { wildShapeRules, formProblem } from './wildshape.js';
import { choicesAt, landSpells, daemonSpells, featChoiceDefs, featExpertiseCount, subSpellOption, replacedFeatures } from './featurechoices.js';

export const ABIL = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABIL_FULL = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
export const ABIL_SHORT = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
export const SKILLS = [
  ['Acrobatics', 'dex'], ['Animal Handling', 'wis'], ['Arcana', 'int'], ['Athletics', 'str'], ['Deception', 'cha'],
  ['History', 'int'], ['Insight', 'wis'], ['Intimidation', 'cha'], ['Investigation', 'int'], ['Medicine', 'wis'],
  ['Nature', 'int'], ['Perception', 'wis'], ['Performance', 'cha'], ['Persuasion', 'cha'], ['Religion', 'int'],
  ['Sleight of Hand', 'dex'], ['Stealth', 'dex'], ['Survival', 'wis'],
].map(([name, ab]) => ({ name, ab }));
export const skillName = (s) => SKILLS.find((x) => norm(x.name) === norm(s))?.name || s;
export const POINT_BUY_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const mod = (n) => Math.floor((n - 10) / 2);
export const fmt = (n) => (n >= 0 ? `+${n}` : `${n}`);
export const pbFor = (lvl) => Math.floor((lvl + 7) / 4);

// 2024 features that ask for skill expertise (5eTools stores these only as text)
const EXPERTISE = {
  // Rogue 6, Bard 9, Ranger 9 added in the v3.1 beta check (the web only knew the first Expertise)
  Rogue: { 1: { count: 2 }, 6: { count: 2 } }, Bard: { 2: { count: 2 }, 9: { count: 2 } }, Ranger: { 2: { count: 1 }, 9: { count: 2 } },
  Wizard: { 2: { count: 1, from: ['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion'] } },
};
const ORDERS = {
  Cleric: { name: 'Divine Order', options: ['Protector', 'Thaumaturge'], cantripBonus: 'Thaumaturge', cell: 'C24' },
  Druid: { name: 'Primal Order', options: ['Magician', 'Warden'], cantripBonus: 'Magician', cell: 'C25' },
};
// Armor and weapon training that comes with the Divine Order / Primal Order choice (PHB'24)
const ORDER_PROFS = { Protector: ['Heavy Armor', 'Martial Weapons'], Warden: ['Medium Armor', 'Martial Weapons'] };
const orderProfs = (st) => (st.levels || []).flatMap((l) => ORDER_PROFS[l.order] || []);
const PROF_KEY = { 'light armor': 'light', 'medium armor': 'medium', 'heavy armor': 'heavy', shield: 'shield', shields: 'shield', 'simple weapons': 'simple', 'martial weapons': 'martial' };
/** adds 'Medium Armor', 'Martial Weapons', 'Longsword' ... to d.armorProf / d.weaponProf */
function addProfText(out, items) {
  for (const x of items) { const k = PROF_KEY[String(x).trim().toLowerCase()], to = ['light', 'medium', 'heavy', 'shield'].includes(k) ? out.armorProf : out.weaponProf; const v = k || String(x).trim(); if (!to.some((y) => norm(y) === norm(v))) to.push(v); }
}
// Artificer (EFA) plans known from Replicate Magic Item
const ARTIFICER_PLANS = { 2: 4, 6: 5, 10: 6, 14: 7, 18: 8 };

export function newCharacter() {
  return {
    v: 1, name: '', player: '', targetLevel: 1,
    abilityMethod: 'pointbuy', base: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
    species: { sheet: '', version: '', option: '', size: '', choices: {} },
    languages: ['', ''],
    background: { sheet: '', asiMode: '21', asi: {}, feat: null, choices: {}, equip: 'A' },
    levels: [], prepared: {},
    details: { alignment: '', traits: '', ideals: '', bonds: '', flaws: '', backstory: '', age: '', height: '', weight: '', size: '', gender: '', eyes: '', hair: '', skin: '', appearanceUrl: '', symbolUrl: '' },
    equipment: { classOpt: 'A', picks: {} },
    notes: {},
    optFeats: {},
    tools: {}, langs: {},
  };
}

// ---------- campaign lookups ----------
export const campSpecies = (db, sheet) => db.campaign.species.find((s) => s.sheet === sheet);
export const campBackground = (db, sheet) => db.campaign.backgrounds.find((b) => b.sheet === sheet);
export const campSubclasses = (db, cls) => db.campaign.subclasses.filter((s) => s.class === cls);
export function getClass(db, name) {
  const c = db.campaign.classes.find((x) => x.name === name);
  return c && db.classByKey.get(key(c.name, c.source));
}
export function getSubclass(db, cls, sheetShort) {
  const cs = db.campaign.subclasses.find((s) => s.class === cls && s.sheet === sheetShort);
  if (!cs) return null;
  const sc = db.subclasses.find((s) => s.name === cs.name && s.source === cs.source && s.className === cls && (s.classSource || '') === (cs.classSource || ''));
  return sc ? { ...sc, _camp: cs } : null;
}

export function speciesVersions(db, sp) {
  const base = db.raceByKey.get(key(sp.race, sp.source));
  if (!base) return [];
  let vers = expandVersions(base);
  if (sp.versionFilter) vers = vers.filter((v) => sp.versionFilter.some((f) => (v._versionName || '').includes(f)));
  return vers;
}
/** the book's version (lineage) an option of the campaign's species list stands for */
export function versionFor(db, sp, option) {
  const vers = speciesVersions(db, sp), k = norm(String(option || '').replace(/\s*\(.*$/, '')), first = norm(String(option || '').split(' ')[0]); if (!k) return '';
  const own = (v) => norm((/[;(]\s*(.+?)\)?$/.exec(v._versionName || '') || [])[1] || v._versionName);
  return (vers.find((v) => (v.entries || []).some((e) => norm(e?.name) === k)) || vers.find((v) => own(v).includes(k)) || vers.find((v) => own(v).includes(first)))?._versionName || '';
}
// species whose option is not a trait of its own in the book: the sheet shows the option after the trait's name
const OPTION_TRAIT = [[/^Chimeran/, 'Animal Enhancement'], [/^(Chromatic|Metallic) Dragonkin/, 'Breath Weapon'], [/^Gloamfey/, 'Inner Magic'], [/^Primeval Elf/, 'Fey Step'], [/^Reborn/, 'Strange Endurance']];
export const optionTrait = (sheet) => OPTION_TRAIT.find(([re]) => re.test(sheet || ''))?.[1] || '';
const optionText = (o) => String(o).replace(/\s*\((.+)\)$/, ', $1');
export function traitName(species, name) {
  if (optionTrait(species.sheet) !== name) return name;
  const picks = [species.option, species.choices?.option2].filter(Boolean).map(optionText).sort((a, b) => (a < b ? -1 : 1));
  return picks.length ? `${name} (${picks.join(', ')})` : name;
}
/** the options written after a trait's name: "Animal Enhancement (Nimble Climber, Carapace)" */
export function readTraitOptions(sp, lines) {
  const t = optionTrait(sp?.sheet); if (!t) return [];
  for (const l of lines) { const m = /^(.+?)\s*\((.+)\)$/.exec(String(l).trim()); if (m && norm(m[1]) === norm(t)) return (sp.options || []).map((o) => o.option).filter((o) => norm(m[2]).includes(norm(optionText(o)))); }
  return [];
}
/** second enhancement of the Simic Hybrid from character level 5; the first one comes from the first three only */
export function speciesPicks(sp, level, option) {
  const all = (sp?.options || []).map((o) => o.option); if (!/^Chimeran/.test(sp?.sheet || '')) return { first: all, second: null };
  return { first: all.slice(0, 3), second: level >= 5 ? all.filter((o) => o !== option) : null };
}
export function getRace(db, state) {
  const sp = campSpecies(db, state.species.sheet);
  if (!sp) return null;
  const base = db.raceByKey.get(key(sp.race, sp.source));
  if (!base) return null;
  let r = base;
  const vname = sp.version || (sp.chooseVersion ? state.species.version : '');
  if (vname) {
    const v = expandVersions(base).find((x) => x._versionName === vname);
    if (v) r = v;
  }
  if (sp.subrace) {
    const sub = db.subraces.find((s) => s.raceName === sp.race && s.raceSource === sp.source && s.name === sp.subrace);
    if (sub) {
      r = clone(r);
      for (const [k, v] of Object.entries(sub)) {
        if (['name', 'source', 'raceName', 'raceSource', 'page'].includes(k)) continue;
        if (k === 'entries') r.entries = [...(r.entries || []), ...v];
        else r[k] = clone(v);
      }
      r._subName = sub.name;
    }
  }
  return { ...r, _camp: sp };
}
export function getBackground(db, state) {
  const cb = campBackground(db, state.background.sheet);
  if (!cb) return null;
  const b = db.bgByKey.get(key(cb.name, cb.source));
  return b ? { ...b, _camp: cb } : null;
}
export function getFeat(db, ref) {
  if (!ref) return null;
  if (ref.source) return db.featByKey.get(key(ref.name, ref.source));
  return null;
}
export const featKey = (f) => `${f.name}|${f.source}`;
// The spell list a repeatable feat was taken with ("Cleric", or "Cleric Spells" in older saves)
export const featListKey = (f) => norm(f.variant || f.choices?.spellOption || '').replace(/spells$/, '');
// State path of a feat's sub-choices, for every slot type: bg, species, L<n>, FS<n>, opt:<sheet name>
export function featPath(f) {
  const s = typeof f === 'string' ? f : f?.slot || '';
  if (s === 'bg') return 'background.featChoices';
  if (s === 'species') return 'species.choices.featChoices';
  if (s.startsWith('opt:')) return `optFeats.${s.slice(4)}.featChoices`;
  const m = s.match(/^(L|FS)(\d+)$/);
  if (m) return `levels.${+m[2] - 1}.${m[1] === 'L' ? 'asi.featChoices' : 'fsChoices'}`;
  return null;
}
// Character level a feat slot belongs to (bg/species: taken at creation = 1)
export function slotLevel(slot, d) {
  const m = String(slot || '').match(/^(L|FS)(\d+)$/);
  if (m) return +m[2];
  if (String(slot).startsWith('opt:')) return d?.optFeatSlots?.find((o) => o.slot === slot)?.charLevel || d?.level || 1;
  return 1;
}
// Feat picker rows. Ids are the sheet names (unique: Magic Initiate has one row per spell list);
// a bracket in the sheet name ("Magic Initiate (Druid)") becomes the feat's variant so the spell list follows it.
export const FEAT_LIST_LABELS = { originFeats: 'Origin', generalFeats: 'General', darkGifts: 'Dark Gift', pactFeats: 'Pact', blessings: 'Blessing', feats2014: 'Feat ยุค 2014', feats2014Lineage: 'Feat ยุค 2014', fightingStyles: 'Fighting Style', epicBoons: 'Epic Boon' };
// C02 (7 ธ.ค. 2026): Custom Lineage เลือก Feat ยุค 2014 ได้เฉพาะตัวที่ไม่เพิ่ม Ability Score และไม่ต้องเป็น Level 4 ขึ้นไป
export function lineageFeatOk(db, f) {
  const fd = getFeat(db, f);
  if (!fd) return true;
  if ((fd.ability || []).length) return false;
  return ![].concat(fd.prerequisite || []).some((p) => p && (p.level?.level || p.level) > 1);
}
function featList(db, l) {
  if (l === 'feats2014Lineage') return (db.campaign.feats.feats2014 || []).filter((f) => lineageFeatOk(db, f));
  return db.campaign.feats[l] || [];
}
export function featPickerItems(db, lists, extra = []) {
  const seen = new Set(); const out = [];
  const add = (f, group) => {
    const id = f.sheet || `${f.name}|${f.source}`;
    if (seen.has(id)) return; seen.add(id);
    const m = f.sheet && f.sheet !== f.name ? f.sheet.match(/^(.*) \(([^)]+)\)$/) : null;
    const variant = f.variant || (m && norm(m[1]) === norm(f.name) ? m[2] : null);
    const label = f.sheet && !/^Fighting Style: /.test(f.sheet) ? f.sheet : f.name;
    out.push({ id, label, group, feat: { name: f.name, source: f.source, sheet: f.sheet || null, variant: variant || null } });
  };
  extra.forEach((f) => add(f, 'จาก Background'));
  for (const l of lists) featList(db, l).forEach((f) => add(f, FEAT_LIST_LABELS[l] || l));
  return out;
}
// Forget a feat slot's sub-choices and its spell picks (when the feat in that slot changes)
export function clearFeatSlot(st, slot) {
  const p = featPath(slot);
  if (p) { const ks = p.split('.'); let x = st; for (const k of ks.slice(0, -1)) { if (x[k] == null) return clearGrants(st, slot); x = x[k]; } x[ks[ks.length - 1]] = {}; }
  clearGrants(st, slot);
}
function clearGrants(st, slot) {
  for (const id of Object.keys(st.grants || {})) if (id.startsWith(`feat:${slot}|`)) delete st.grants[id];
  clearPicks(st, `feat:${slot}|`);
}

// Changing the class of one level shifts the class levels of the rows after it. What was picked belongs to "Fighter 4",
// not to the 4th row, so it moves along with its class level; what no longer has a place is dropped instead of
// staying hidden and still counting (an ASI on a level that has none, a subclass picked at the wrong level...)
export function changeLevelClass(db, st, i, cls) {
  const ids = (list) => { const n = {}; return list.map((c) => `${c}|${(n[c] = (n[c] || 0) + 1)}`); };
  const old = st.levels; const next = old.map((l, j) => (j === i ? cls : l.cls)); const k0 = ids(old.map((l) => l.cls)); const k1 = ids(next);
  st.levels = next.map((c, j) => { const from = c ? k0.indexOf(k1[j]) : -1; return from >= 0 ? { ...old[from], cls: c } : { cls: c }; });
  for (const k of ['grants', 'tools', 'langs']) {
    if (!st[k]) continue; const out = {};
    for (const [id, v] of Object.entries(st[k])) { const m = /^feat:(L|FS)(\d+)(\|.*)$/.exec(id); if (!m) { out[id] = v; continue; } const to = k1.indexOf(k0[m[2] - 1]); if (to >= 0) out[`feat:${m[1]}${to + 1}${m[3]}`] = v; }
    st[k] = out;
  }
  pruneLevels(db, st);
}
export function pruneLevels(db, st) {
  for (let pass = 0; pass < 3; pass++) {
    const d = derive(db, st); let cut = false;
    const drop = (o, k) => { if (o && k in o) { delete o[k]; cut = true; } };
    const trim = (o, k, n) => { if (!o?.[k]) return; if (!n) drop(o, k); else if (o[k].length > n) { o[k] = o[k].slice(0, n); cut = true; } };
    for (const row of d.levelRows) {
      const lv = st.levels[row.index]; const ch = levelChoices(db, st, d, row); const of = (t) => ch.find((c) => c.type === t);
      for (const k of ['skills', 'expertise', 'mastery', 'bonusSkills', 'subSkills', 'subDupSkills', 'subExpertise']) trim(lv, k, of(k)?.count);
      if (!of('order')) drop(lv, 'order');
      if (!of('subclass')) drop(lv, 'subclass');
      if (!of('asi') && lv.asi) { drop(lv, 'asi'); clearGrants(st, `L${row.charLevel}`); }
      if (!of('fightingStyle') && lv.fightingStyle) { drop(lv, 'fightingStyle'); drop(lv, 'fsChoices'); clearGrants(st, `FS${row.charLevel}`); }
      const defs = new Set(ch.filter((c) => c.type === 'featureChoice').map((c) => c.def.id));
      for (const id of Object.keys(lv.fc || {})) if (!defs.has(id)) drop(lv.fc, id);
      for (const n of Object.keys(lv.options || {})) trim(lv.options, n, ch.find((c) => c.type === 'optional' && c.name === n)?.count);
      const sp = of('spells'); for (const k of lv.spells ? ['cantrips', 'book'] : []) { const max = sp?.[k] || 0; if ((lv.spells[k] || []).length > max) { lv.spells[k] = lv.spells[k].slice(0, max); cut = true; } }
    }
    if (!cut) break;
  }
}

// Fighting styles only a Paladin (FS:P) or Ranger (FS:R) may take
export function fsAllowed(fd, clsName) {
  const cat = [].concat(fd?.category || []);
  if (cat.includes('FS:P') && clsName !== 'Paladin') return { ok: false, why: 'เฉพาะ Paladin (Fighting Style ของ Paladin Level 2)' };
  if (cat.includes('FS:R') && clsName !== 'Ranger') return { ok: false, why: 'เฉพาะ Ranger (Fighting Style ของ Ranger Level 2)' };
  return { ok: true };
}
// The optionalfeature entry behind a picked option ("Invocation: Agonizing Blast" or "Fighting Style: Dueling")
export function optionFeature(db, sheet, fts) {
  const opt = db.campaign.otherOptions.find((x) => x.sheet === sheet);
  if (opt) return db.optionalfeatures.find((x) => x.name === opt.name && x.source === opt.source) || null;
  const name = String(sheet).split(': ').slice(1).join(': ') || sheet;
  const all = db.optionalfeatures.filter((x) => x.name === name);
  return all.find((x) => !fts?.length || (x.featureType || []).some((f) => fts.includes(f))) || all[0] || null;
}
// Is this picked option really a fighting style? (College of Swords etc.: goes with the feats on the sheet)
export function isFightingStyleOption(db, sheet) {
  if (/^Fighting Style: /.test(sheet)) return true;
  return db.campaign.feats.fightingStyles.some((f) => f.sheet === sheet);
}

// ---------- class progression helpers ----------
const progAt = (prog, lvl) => {
  if (!prog) return 0;
  if (Array.isArray(prog)) return prog[Math.min(lvl, prog.length) - 1] || 0;
  // {level: total} (5etools: the number known from that level on, not an increase), e.g. Metamagic {2:2, 10:4, 17:6}
  let v = 0, at = 0; for (const [k, n] of Object.entries(prog)) if (+k <= lvl && +k >= at) { at = +k; v = n; } return v;
};
export function classFeaturesAt(db, cls, lvl) {
  const out = [];
  for (const ref of cls.classFeatures || []) {
    const s = typeof ref === 'string' ? ref : ref.classFeature;
    const l = +s.split('|')[3];
    if (l !== lvl) continue;
    const data = db.getClassFeature(s);
    // optional replacements from another book (World of Warcraft: Totems, Pet Specialization) are not taken by default
    if (data?.isClassFeatureVariant) continue;
    out.push({ ref: s, gainSubclass: !!ref.gainSubclassFeature, data });
  }
  return out;
}
export function subclassFeaturesAt(db, sc, lvl) {
  if (!sc) return [];
  return (sc.subclassFeatures || []).map((ref) => {
    const s = typeof ref === 'string' ? ref : ref.subclassFeature;
    return { ref: s, level: +s.split('|')[5], data: db.getSubclassFeature(s) };
  }).filter((f) => f.level === lvl);
}
export function subclassLevel(cls) {
  for (const ref of cls.classFeatures || []) if (ref.gainSubclassFeature) return +ref.classFeature.split('|')[3];
  return 3;
}
export function isAsiLevel(cls, lvl) {
  return (cls.classFeatures || []).some((r) => { const s = typeof r === 'string' ? r : r.classFeature; const [n, , , l] = s.split('|'); return (n === 'Ability Score Improvement' || n === 'Epic Boon') && +l === lvl; });
}
// Level 19 "Epic Boon" (2024 classes): an Epic Boon feat or another feat the character qualifies for (no plain +2)
export function isBoonLevel(cls, lvl) {
  return (cls.classFeatures || []).some((r) => { const s = typeof r === 'string' ? r : r.classFeature; const [n, , , l] = s.split('|'); return n === 'Epic Boon' && +l === lvl; });
}

// Spellcasting description for one class (or subclass that grants casting)
export function casterInfo(db, cls, sc) {
  const src = cls.casterProgression ? cls : sc?.casterProgression ? sc : null;
  if (!src) return null;
  let listClass = cls.name;
  if (src === sc) {
    const all = JSON.stringify(sc.additionalSpells || []).match(/class=([A-Za-z]+)/);
    if (all) listClass = all[1];
  }
  return {
    prog: src.casterProgression, ability: src.spellcastingAbility, listClass,
    cantrips: src.cantripProgression, prepared: src.preparedSpellsProgression || src.spellsKnownProgression,
    book: src.spellsKnownProgressionFixed, fromSubclass: src === sc,
  };
}
// Maverick prepares Proficiency Bonus more spells, from the Artificer, Cleric and Wizard lists
export const extraPrepared = (cls, sc, charLevel) => (cls === 'Artificer' && sc?._camp?.sheet === 'Maverick' ? 2 + Math.floor((Math.max(1, charLevel) - 1) / 4) : 0);
// of those, how many come from outside the Artificer list, as a warning ('' = within the rule)
export function maverickOver(db, sc, names, charLevel) {
  const max = extraPrepared('Artificer', sc, charLevel), off = max ? names.map((n) => findSpell(db, n)).filter((s) => s && !s._classes.has('Artificer')).length : 0;
  return off > max ? `Maverick เตรียม Spell ของ Cleric และ Wizard ได้ ${max} บท (เลือกไป ${off} บท)` : '';
}
export function maxSpellLevel(prog, lvl) {
  switch (prog) {
    case 'full': return Math.min(9, Math.ceil(lvl / 2));
    case '1/2': case 'artificer': return lvl < 1 ? 0 : Math.min(5, Math.ceil(lvl / 4));
    case '1/3': return lvl < 3 ? 0 : lvl < 7 ? 1 : lvl < 13 ? 2 : lvl < 19 ? 3 : 4;
    case 'pact': return Math.min(5, Math.ceil(lvl / 2));
    default: return 0;
  }
}
const SLOT_TABLE = [[], [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
const PACT = { 1: [1, 1], 2: [2, 1], 3: [2, 2], 4: [2, 2], 5: [2, 3], 6: [2, 3], 7: [2, 4], 8: [2, 4], 9: [2, 5], 10: [2, 5], 11: [3, 5], 12: [3, 5], 13: [3, 5], 14: [3, 5], 15: [3, 5], 16: [3, 5], 17: [4, 5], 18: [4, 5], 19: [4, 5], 20: [4, 5] };

// Spells a picked option's text gives while its book data lists none (subclasses and feats: textSpells in data.js)
const TEXT_OPTION_SPELLS = { 'Adventurer Talent: Ranger': "Hunter's Mark", 'Mask: Faceless': 'Disguise Self' };

// ---------- additionalSpells (species, feats, subclasses) ----------
// Returns the spell grants unlocked at `lvl`. Each grant: {id, fixed:[names], choose:[{filter,count}], prepared, label}
// lvl: character (or class) level for numeric keys. slotLvl: highest spell slot level the character has, for
// "sN" keys ("when you have spell slots of level N": the Adept feats, Ashbound / Winter Initiate...).
export function grantsFrom(additionalSpells, lvl, idPrefix, optionName, slotLvl = 0) {
  if (!additionalSpells?.length) return { options: [], grants: [] };
  const named = additionalSpells.filter((o) => o.name);
  const options = named.map((o) => o.name);
  let pick = additionalSpells;
  if (named.length > 1) {
    const sel = named.find((o) => optionName && (norm(optionName).includes(norm(o.name)) || norm(o.name).includes(norm(optionName))));
    pick = sel ? [sel] : [];
  }
  // lists without names that each hold one spell at the same place are an either-or (Giant Power: Druidcraft or Thaumaturgy)
  if (!named.length && pick.length > 1) {
    const one = (o) => { const ks = ['known', 'prepared', 'innate', 'expanded'].filter((k) => o[k]); const e = ks.length === 1 ? Object.entries(o[ks[0]]) : []; const v = e.length === 1 ? e[0][1] : null; return Array.isArray(v) && v.length === 1 && typeof v[0] === 'string' ? { k: ks[0], l: e[0][0], s: v[0].split('#')[0] } : null; };
    const a = pick.map(one);
    if (a.every((x) => x && x.k === a[0].k && x.l === a[0].l)) pick = [{ [a[0].k]: { [a[0].l]: [{ choose: { from: a.map((x) => x.s) } }] } }];
  }
  const grants = [];
  pick.forEach((opt, oi) => {
    for (const kind of ['known', 'prepared', 'innate', 'expanded']) {
      const block = opt[kind]; if (!block) continue;
      for (const [lk, val] of Object.entries(block)) {
        const sk = /^s(\d)$/.exec(lk);
        const l = lk === '_' ? 1 : sk ? +sk[1] : parseInt(lk, 10);
        if (sk ? !(l <= slotLvl) : !(l <= lvl)) continue;
        const items = [];
        const walk = (v) => {
          if (Array.isArray(v)) v.forEach(walk);
          else if (typeof v === 'string') items.push(v);
          else if (v && typeof v === 'object') {
            if (v.choose !== undefined || v.all !== undefined) items.push(v);
            else Object.values(v).forEach(walk);
          }
        };
        walk(val);
        items.forEach((it, ii) => {
          const id = `${idPrefix}|${oi}|${kind}|${lk}|${ii}`;
          if (typeof it === 'string') grants.push({ id, kind, level: l, fixed: [it.split('|')[0].split('#')[0]] });
          else if (it.all) grants.push({ id, kind: 'expanded', level: l, all: it.all });
          else grants.push({ id, kind, level: l, choose: typeof it.choose === 'string' ? it.choose : (it.choose.from ? null : String(it.choose)), from: it.choose?.from, count: it.count || 1 });
        });
      }
    }
  });
  return { options, grants };
}

// The additionalSpells option a feat uses (Magic Initiate has one per class list)
function featSpellOpt(f) {
  const opts = f.data?.additionalSpells || [];
  const named = opts.filter((o) => o.name);
  if (named.length <= 1) return opts[0];
  return named.find((o) => [f.choices?.spellOption, f.variant].some((n) => n && norm(n).includes(norm(o.name).replace(/spells$/, '')))) || null;
}
// Abilities the player may pick to cast the feat's spells ({choose:[int,wis,cha]}), or null when fixed
export function featSpellAbilityChoices(f) {
  const a = featSpellOpt(f)?.ability;
  return a && typeof a === 'object' && Array.isArray(a.choose) ? a.choose : null;
}
export function featSpellAbility(f) {
  const a = featSpellOpt(f)?.ability;
  if (typeof a === 'string' && a !== 'inherit') return a;
  return f.choices?.spellAbility || null;
}

// ---------- derive everything ----------
export function derive(db, st) {
  const out = { issues: [], warnings: [], level: st.levels.length, classOrder: [], classLevels: {}, levelRows: [], feats: [], spellcasting: [] };
  const race = getRace(db, st);
  const bg = getBackground(db, st);
  out.race = race; out.bg = bg;

  // levels
  const subByClass = {};
  st.levels.forEach((lv, i) => {
    const cls = getClass(db, lv.cls);
    if (!cls) return;
    if (!out.classOrder.includes(lv.cls)) out.classOrder.push(lv.cls);
    const cl = (out.classLevels[lv.cls] = (out.classLevels[lv.cls] || 0) + 1);
    if (lv.subclass) subByClass[lv.cls] = lv.subclass;
    out.levelRows.push({ index: i, charLevel: i + 1, cls, clsName: lv.cls, classLevel: cl, lv });
  });
  out.subclasses = {};
  for (const [c, s] of Object.entries(subByClass)) out.subclasses[c] = getSubclass(db, c, s);

  // feats from all places (atLevel: the character level the feat was taken at; 0 = at creation)
  const feats = [];
  if (bg) {
    const opts = bgFeatOptions(db, bg);
    const fixed = opts.length === 1 && opts[0].fixed ? opts[0].fixed : null;
    if (fixed) feats.push({ ...fixed, from: 'Background', choices: st.background.featChoices || {}, slot: 'bg', atLevel: 0 });
    else if (st.background.feat) feats.push({ ...st.background.feat, from: 'Background', choices: st.background.featChoices || {}, slot: 'bg', chosen: true, atLevel: 0 });
  }
  if (st.species.choices?.feat) feats.push({ ...st.species.choices.feat, from: 'Species', choices: st.species.choices.featChoices || {}, slot: 'species', atLevel: 0 });
  // feats read from a finished sheet, where the level they were taken at is not known (Halcyon Desk)
  (st.extraFeats || []).forEach((f, i) => feats.push({ ...f, from: 'Sheet', choices: f.choices || {}, slot: `known:${i}`, atLevel: 0 }));
  for (const row of out.levelRows) {
    if (row.lv.fightingStyle) feats.push({ ...row.lv.fightingStyle, from: `${row.clsName} ${row.classLevel}`, fs: true, choices: row.lv.fsChoices || {}, slot: `FS${row.charLevel}`, atLevel: row.charLevel, cls: row.clsName });
    const a = row.lv.asi;
    if (a?.mode === 'feat' && a.feat) feats.push({ ...a.feat, from: `${row.clsName} ${row.classLevel}`, choices: a.featChoices || {}, slot: `L${row.charLevel}`, atLevel: row.charLevel });
  }
  // feats that come from a picked option (Lessons of the First Ones: one Origin feat)
  out.optFeatSlots = [];
  for (const row of out.levelRows) for (const [name, picks] of Object.entries(row.lv.options || {})) for (const sheet of picks || []) {
    const of = optionFeature(db, sheet);
    for (const fp of of?.featProgression || []) {
      const cat = [].concat(fp.category || []);
      const lists = cat.includes('O') ? ['originFeats'] : cat.some((c) => /^FS/.test(c)) ? ['fightingStyles'] : ['generalFeats'];
      const slot = `opt:${sheet}`;
      out.optFeatSlots.push({ sheet, slot, name: of.name, optName: name, row: row.index, charLevel: row.charLevel, cls: row.clsName, lists, category: cat });
      const pick = st.optFeats?.[sheet];
      if (pick?.feat) feats.push({ ...pick.feat, from: of.name, choices: pick.featChoices || {}, slot, atLevel: row.charLevel, optSheet: sheet });
    }
  }
  for (const f of feats) f.data = getFeat(db, f);
  out.feats = feats;
  out.ab = sumAbilities(st, out.levelRows, feats, Infinity);
  const ab = out.ab;
  out.pb = pbFor(Math.max(1, out.level));

  // HP
  const sp = race?._camp;
  const conMod = ab.con.mod;
  const hpRows = [];
  let hp = 0;
  const speciesHp = sp && /^\d+$/.test(sp.bonusHp) ? +sp.bonusHp : 0;
  const tough = feats.some((f) => norm(f.name) === 'tough');
  const syndicate = feats.some((f) => norm(f.name) === 'resolutionofthesyndicate');
  out.levelRows.forEach((row, i) => {
    const faces = row.cls.hd?.faces || 8;
    const die = i === 0 ? faces : Math.floor(faces / 2) + 1;
    let bonus = speciesHp + (tough ? 2 : 0);
    const sc = out.subclasses[row.clsName];
    const bonusNotes = [];
    if (speciesHp) bonusNotes.push(`Species +${speciesHp}`);
    if (tough) bonusNotes.push('Tough +2');
    if (sc?._camp?.bonusHp && /^\d+$/.test(sc._camp.bonusHp) && row.classLevel >= subclassLevel(row.cls)) {
      const add = row.classLevel === subclassLevel(row.cls) ? subclassLevel(row.cls) : 1;
      bonus += add; bonusNotes.push(`${sc._camp.sheet} +${add}`);
    }
    // Wretched Bloodline, Hulking curse: +1 at Sorcerer 3 and +1 every Sorcerer level after
    if (row.clsName === 'Sorcerer' && row.classLevel >= 3 && st.levels.some((l) => l.cls === 'Sorcerer' && l.fc?.wretchedCurse?.[0] === 'Hulking')) { bonus += 1; bonusNotes.push('Hulking +1'); }
    // World of Warcraft Pet Specialization (Tenacity): +6 at Ranger 6, +1 every Ranger level after
    if (row.clsName === 'Ranger' && row.classLevel >= 6 && petSpec(st) === 'Tenacity') { const add = row.classLevel === 6 ? 6 : 1; bonus += add; bonusNotes.push(`Pet Specialization (Tenacity) +${add}`); }
    // Sanguine Vigor (Sangromancer 6): +6, then +1 every Wizard level after; Resolution of the Syndicate: +1 a character level
    if (row.clsName === 'Wizard' && row.classLevel >= 6 && sc?._camp?.sheet === 'Sangromancer') { const add = row.classLevel === 6 ? 6 : 1; bonus += add; bonusNotes.push(`Sanguine Vigor +${add}`); }
    if (syndicate) { bonus += 1; bonusNotes.push('Resolution of the Syndicate +1'); }
    const val = Math.max(1, die + conMod) + bonus;
    hp += val;
    hpRows.push({ charLevel: i + 1, cls: row.clsName, classLevel: row.classLevel, die: `${i === 0 ? 'd' + faces + ' (เต็ม)' : 'd' + faces + ' (เฉลี่ย)'}`, dieVal: die, con: conMod, bonus, bonusNotes, val });
  });
  // Boon of Fortitude: hit point maximum +40
  if (out.feats.some((f) => /^boon of fortitude$/i.test(String(f.name || '')))) { hp += 40; out.hpNote = 'Boon of Fortitude +40'; }
  out.hp = { total: hp, rows: hpRows, note: out.hpNote || '' };

  // proficiencies
  const first = out.levelRows[0]?.cls;
  out.saves = new Set((first?.proficiency || []));
  // feats that give a saving throw of the chosen ability (Resilient)
  for (const f of out.feats) if (f.data?.savingThrowProficiencies?.some((x) => x.choose) && f.choices?.ability) out.saves.add(f.choices.ability);
  // class and subclass features; one the character already has becomes another of the player's choice (saveDup → a feature choice)
  for (const row of out.levelRows) {
    if (row.clsName === 'Rogue' && row.classLevel === 15) ['wis', 'cha'].forEach((a) => out.saves.add(a));
    if (row.clsName === 'Monk' && row.classLevel === 14) ABIL.forEach((a) => out.saves.add(a));
    const g = subclassGrants(db, row.clsName, st.levels.find((l) => l.cls === row.clsName && l.subclass)?.subclass)?.saves?.[row.classLevel]; if (!g) continue;
    row.saveDup = out.saves.has(g); const v = row.saveDup && Object.entries(row.lv.fc || {}).find(([k]) => /Save$/.test(k))?.[1]?.[0];
    out.saves.add(v ? String(v).slice(0, 3).toLowerCase() : g);
  }
  const armor = new Set(); const weapons = new Set(); const tools = new Set();
  const addProf = (sp) => {
    (sp?.armor || []).forEach((a) => armor.add(typeof a === 'string' ? a.replace(/\{@item ([^|}]+).*\}/, '$1') : a.proficiency || ''));
    (sp?.weapons || []).forEach((w) => weapons.add(typeof w === 'string' ? w.replace(/\{@item ([^|}]+).*\}/, '$1') : w.proficiency || ''));
    (sp?.tools || []).forEach((t) => tools.add(typeof t === 'string' ? t : ''));
  };
  out.multiclassProfs = [];
  out.classOrder.forEach((c, i) => {
    const cls = getClass(db, c);
    const before = new Set([...armor, ...weapons]);
    addProf(i === 0 ? cls.startingProficiencies : cls.multiclassing?.proficienciesGained);
    if (i === 0) return;
    const PRETTY = { light: 'Light Armor', medium: 'Medium Armor', heavy: 'Heavy Armor', shield: 'Shields', simple: 'Simple Weapons', martial: 'Martial Weapons' };
    const gained = [...armor, ...weapons].filter((x) => x && !before.has(x)).map((x) => PRETTY[String(x).toLowerCase()] || x);
    if (gained.length) {
      out.multiclassProfs.push({ cls: c, items: gained });
    }
  });
  // feats that train you with armor or weapons (Heavily Armored, Martial Weapon Training)
  for (const f of out.feats) {
    for (const x of f.data?.armorProficiencies || []) for (const [k, v] of Object.entries(x)) if (v === true) armor.add(k);
    for (const x of f.data?.weaponProficiencies || []) for (const k of ['simple', 'martial']) if (x[k] === true) weapons.add(k);
  }
  out.armorProf = [...armor].filter(Boolean); out.weaponProf = [...weapons].filter(Boolean); out.toolProf = [...tools].filter(Boolean);
  addProfText(out, orderProfs(st));

  // skills
  const skills = {};
  // keys: the state path a pick came from, so a picker can hide skills that other features already give
  const addSkill = (s, from, k) => {
    const n = skillName(s); if (!SKILLS.some((x) => x.name === n)) return;
    skills[n] = skills[n] || { prof: false, exp: false, from: [], keys: [] };
    skills[n].prof = true; skills[n].from.push(from); skills[n].keys.push(k);
  };
  if (bg) for (const s of bgSkills(bg)) addSkill(s, 'Background', 'bg:fixed');
  for (const s of st.background.choices?.skills || []) addSkill(s, 'Background', 'background.choices.skills');
  for (const s of fixedRaceSkills(race)) addSkill(s, 'Species', 'species:fixed');
  for (const s of st.species.choices?.skills || []) addSkill(s, 'Species', 'species.choices.skills');
  for (const f of feats) for (const s of fixedFeatSkills(f.data)) addSkill(s, f.name, `feat:${f.slot}`);
  for (const f of feats) if (!f.fs) for (const s of f.choices?.skills || []) addSkill(s, f.name, `${featPath(f)}.skills`);
  for (const row of out.levelRows) for (const s of row.lv.skills || []) addSkill(s, row.clsName, `levels.${row.index}.skills`);
  // Barbarian 3 Primal Knowledge (levels[i].bonusSkills) and what a subclass gives (subclass_grants.json)
  for (const row of out.levelRows) if (!replacedByOption(st, row.clsName, 'Primal Knowledge')) for (const s of row.lv.bonusSkills || []) addSkill(s, `${row.clsName} (Primal Knowledge)`, `levels.${row.index}.bonusSkills`);
  const subExp = [];
  for (const row of out.levelRows) {
    const rg = rowGrants(db, st, row); if (!rg) continue;
    const { g, sub: nm } = rg;
    // a fixed skill you already have: Expertise in it (Dirge Singer) or another skill instead (Arcane Archer)
    let dups = 0;
    for (const s0 of g.skills?.fixed || []) {
      const s = skillName(s0);
      if (skills[s]?.prof && row.lv.old) continue; // a level read back from a sheet: what it gave is already in the sheet
      if (skills[s]?.prof && g.dup?.skills === 'expertise') { subExp.push(s); continue; }
      if (skills[s]?.prof && g.dup?.skills) { dups++; continue; }
      addSkill(s, nm, `sub:${row.clsName}:fixed`);
    }
    out.subDup = out.subDup || {}; if (dups) out.subDup[row.index] = dups;
    for (const s of (row.lv.subDupSkills || []).slice(0, dups)) addSkill(s, `${nm} (แทนที่มีอยู่แล้ว)`, `levels.${row.index}.subDupSkills`);
    for (const s of row.lv.subSkills || []) { addSkill(s, nm, `levels.${row.index}.subSkills`); if (g.skills?.expertise) subExp.push(s); }
    subExp.push(...(Array.isArray(g.expertise) ? g.expertise : g.expertise?.fixed || []), ...(row.lv.subExpertise || []));
  }
  for (const row of out.levelRows) for (const s of row.lv.expertise || []) { if (skills[s]) skills[s].exp = true; else out.issues.push(`Expertise ใน ${s} ต้องมี proficiency ก่อน`); }
  for (const s of subExp.map(skillName)) { if (skills[s]) skills[s].exp = true; else out.issues.push(`Expertise ใน ${s} (Subclass) ต้องมี proficiency ก่อน`); }
  // feats that give Expertise in a skill you are proficient in (Skill Expert, Prodigy, Boon of Skill...)
  for (const f of feats) {
    const n = featExpertiseCount(f.data); if (!n) continue;
    const picked = (f.choices?.expertise || []).filter(Boolean);
    for (const s of picked) { if (skills[s]?.prof) skills[s].exp = true; else out.issues.push(`${f.name}: Expertise ใน ${s} ต้องมี proficiency ก่อน`); }
    if (picked.length < n) out.issues.push(`${f.name}: ยังไม่ได้เลือก Expertise`);
  }
  for (const [n, x] of Object.entries(skills)) if (x.from.length > 1) {
    // every copy comes with the character (nothing the player picked): nothing to change, so the DM decides
    if (x.keys.every((k) => /:fixed$|^feat:/.test(k))) out.warnings.push(`Skill ${n} ได้ซ้ำจาก ${x.from.join(', ')} (ได้มาเองทั้งคู่) กฎ 2024 ไม่ให้เลือก Skill อื่นแทน ได้ proficiency ครั้งเดียว`);
    else out.issues.push(`Skill ${n} ซ้ำกัน (${x.from.join(', ')}) ได้ proficiency ซ้ำไม่มีประโยชน์ ให้เปลี่ยนตัวที่เลือกเองเป็น Skill อื่น`);
  }
  out.skills = skills;
  // tools, languages from other sources, Weapon Mastery, subclass armor/weapon proficiencies
  deriveProficiencies(db, st, out);
  // items a subclass gives (owner's table: grants.items), for subclasses picked in this session (level-up: new levels only)
  out.grantedItems = [];
  for (const row of out.levelRows) {
    const g = subclassGrants(db, row.clsName, row.lv.subclass);
    if (!g?.items || (st.mode === 'levelup' && row.index < (st.lockedLevels || 0))) continue;
    for (const n of g.items) out.grantedItems.push({ name: n, from: `${row.clsName} (${row.lv.subclass})` });
  }
  deriveMastery(db, st, out);

  // AC (unarmored options; armor from equipment)
  // acOptions = ways to work out AC without armor; acFlat = bonuses that go on top of any of them (armor too)
  const acOpts = [{ label: 'ไม่สวมเกราะ', ac: 10 + ab.dex.mod }]; const acFlat = [];
  const parseAc = (s, label, x = {}) => {
    if (!s || s === '-') return;
    if (/^\+?\d+$/.test(s.trim()) && +s.replace('+', '') <= 5) { acFlat.push({ label, n: +s.replace('+', ''), ...x }); return; }
    const m = s.match(/^(\d+)(?:\+(dex|con|wis|cha|int|str))?(?:\+(dex|con|wis|cha|int|str))?$/);
    if (m) acOpts.push({ label, ...x, ac: +m[1] + (m[2] ? ab[m[2]].mod : 0) + (m[3] ? ab[m[3]].mod : 0) });
  };
  // only the Taunka lineage of the Tauren has the +1
  const lineage = st.species.version || st.species.option || '';
  if (sp && !(/^Mokhari/.test(sp.sheet) && lineage && !/taunka/i.test(lineage))) parseAc(sp.natAC, `Natural Armor (${sp.display})`);
  if ([st.species.option, out.level >= 5 && st.species.choices?.option2].includes('Carapace')) parseAc('+1', 'Carapace', { noHeavy: true });
  if (st.levels.some((l) => Object.values(l.options || {}).flat().some((o) => /armor of shadows/i.test(o))) || out.feats.some((f) => Object.values(f.choices?.x || {}).flat().some((o) => /armor of shadows/i.test(o)))) parseAc('13+dex', 'Armor of Shadows (Mage Armor)', { noArmor: true });
  // feats and options with their own way to work out AC without armor
  for (const f of out.feats) {
    const k = norm(f.name), better = (a, b) => (ab[a].mod > ab[b].mod ? a : b);
    if (k === 'dragonhide') parseAc('13+dex', 'Dragon Hide');
    if (k === 'infernalbulwark') parseAc(`10+dex+${f.choices?.ability || better('con', 'cha')}`, 'Infernal Bulwark', { noShield: true });
    if (k === 'altered' && Object.values(f.choices?.x || {}).flat().includes('Natural Armor')) parseAc(`13+${better('con', 'dex')}`, 'Altered (Natural Armor)');
    if (k === 'changelingmetamorphosis') parseAc('+1', 'Changeling Metamorphosis');
  }
  if (st.levels.some((l) => l.cls === 'Bard' && Object.values(l.options || {}).flat().some((o) => /^(Adventurer Talent: )?Monk$/.test(o)))) parseAc('10+dex+cha', 'Adventurer Talent: Monk', { noShield: true });
  for (const c of out.classOrder) {
    const ci = db.campaign.classInfo.find((x) => x.class === c);
    if (ci) parseAc(ci.altAC, `Unarmored Defense (${c})`, { noShield: c === 'Monk' });
    const sc = out.subclasses[c];
    if (sc?._camp?.altAC) parseAc(sc._camp.altAC, `${sc._camp.sheet}`, { noShield: sc._camp.sheet === 'Dance' });
  }
  if (out.subclasses.Cleric?._camp?.sheet === 'Forge' && out.levelRows.filter((r) => r.clsName === 'Cleric').length >= 6) acFlat.push({ label: 'Soul of the Forge', n: 1, heavyOnly: true });
  out.acFlat = acFlat;
  out.acOptions = acOpts.map((o) => ({ ...o, base: o.ac, ac: o.ac + flatAc(acFlat).n, label: [o.label, ...flatAc(acFlat).names].join(' + ') }));
  out.ac = Math.max(...out.acOptions.map((o) => o.ac));

  // speed
  out.speed = sp?.speed || (race?.speed?.walk ?? race?.speed ?? 30);
  // walking speed bonuses from feats and class features (the sheet works these out itself; this is the summary on the web)
  {
    const FEAT_SPEED = { speedy: 10, mobile: 10, skirmisher: 10, 'squat nimbleness': 5, 'transmuted anatomy': 5, 'boon of speed': 30 };
    const sub = (c) => out.subclasses[c]?._camp?.sheet;
    const lv = (c) => out.levelRows.filter((r) => r.clsName === c).length;
    const parts = [];
    for (const f of out.feats) { const b = FEAT_SPEED[String(f.name || '').toLowerCase()]; if (b) parts.push([f.name, b]); }
    const monk = lv('Monk'); if (monk >= 2) parts.push(['Unarmored Movement', [0, 0, 10, 10, 10, 10, 15, 15, 15, 15, 20, 20, 20, 20, 25, 25, 25, 25, 30, 30, 30][monk]]);
    if (lv('Barbarian') >= 5) parts.push(['Fast Movement', 10]);
    if (lv('Ranger') >= 6) { const pet = petSpec(st); if (!pet) parts.push(['Roving', 10]); else if (pet === 'Cunning') parts.push(['Pet Specialization (Cunning)', 10]); }
    if (lv('Paladin') >= 7 && sub('Paladin') === 'Glory') parts.push(['Aura of Alacrity', 10]);
    if (lv('Rogue') >= 9 && sub('Rogue') === 'Scout') parts.push(['Superior Mobility', 10]);
    if (lv('Bard') >= 3 && sub('Bard') === 'Choreography') parts.push(['Fast Movement (Choreography)', lv('Bard') >= 14 ? 20 : lv('Bard') >= 6 ? 15 : 10]);
    if (st.species.option === 'Mobility') parts.push(['Inner Magic (Mobility)', 10]);
    const base = parseInt(out.speed, 10);
    if (parts.length && Number.isFinite(base)) {
      out.speedBonus = parts;
      out.speed = `${base + parts.reduce((t, [, b]) => t + b, 0)} ft.`;
      out.speedNote = parts.map(([n, b]) => `${n} +${b}`).join(', ') + (parts.some(([n]) => /Movement|Roving/.test(n)) ? ' (ไม่สวมเกราะหนัก/ไม่สวมเกราะ ตามเงื่อนไขของ Feature)' : '');
    }
  }

  // optional features (invocations etc.): first, their spells become grants
  deriveOptions(db, st, out);
  // spellcasting
  deriveSpells(db, st, out);
  // Druid Wild Shape known forms (Monster Manual 2025 Beasts)
  out.wildShape = wildShapeRules(db, out);
  if (out.wildShape) {
    const ws = out.wildShape;
    ws.chosen = (st.wildShape || []).filter(Boolean);
    ws.forms = ws.chosen.map((n) => (db.beasts || []).find((m) => m.name === n));
    if (ws.chosen.length < ws.count) out.issues.push(`Wild Shape: ยังเลือก Beast form ไม่ครบ (${ws.chosen.length}/${ws.count})`);
    if (ws.chosen.length > ws.count) out.issues.push(`Wild Shape: เลือก Beast form เกิน (${ws.chosen.length}/${ws.count})`);
    ws.chosen.forEach((n, i) => { const p = formProblem(ws.forms[i], ws); if (p) out.issues.push(`Wild Shape: ${n} ใช้ไม่ได้ (${p})`); });
  }
  validate(db, st, out);
  campaignChecks(db, st, out);
  return out;
}

// Ability scores counting only what the character had before character level `before`
// (base + background + ASI and feats from earlier levels + background/species feats)
function sumAbilities(st, rows, feats, before) {
  const ab = {};
  for (const a of ABIL) ab[a] = { base: +st.base[a] || 0, bg: 0, asi: 0, feat: 0, high: 0 };
  for (const [a, v] of Object.entries(st.background.asi || {})) if (ab[a]) ab[a].bg += +v || 0;
  for (const row of rows) {
    const a = row.lv.asi;
    if (row.charLevel < before && a?.mode === 'asi') for (const [k, v] of Object.entries(a.ab || {})) if (ab[k]) ab[k].asi += +v || 0;
  }
  for (const f of feats) {
    if (!((f.atLevel || 0) < before)) continue;
    for (const abl of f.data?.ability || []) {
      // increases that may go past 20 (Epic Boons: "max": 30) are kept apart and added after the cap of 20
      const k2 = abl.max > 20 ? 'high' : 'feat';
      for (const [k, v] of Object.entries(abl)) if (ab[k] && typeof v === 'number' && k !== 'max') ab[k][k2] += v;
      if (abl.choose) {
        const pick = f.choices?.ability;
        if (pick && ab[pick]) ab[pick][k2] += abl.choose.amount || 1;
      }
    }
  }
  for (const a of ABIL) {
    const t = ab[a];
    t.feat += t.high;
    // a score read back from a sheet already holds everything taken before (Epic Boon 22): it is its own cap
    const cap = st.abilityMethod === 'sheet' ? Math.max(20, t.base) : 20;
    t.total = Math.min(t.high ? 30 : cap, Math.min(cap, t.base + t.bg + t.asi + t.feat - t.high) + t.high);
    // Primal Champion (Barbarian 20), Body and Mind (Monk 20): +4, maximum 25
    const was = t.total; if (CAPSTONE[a] && rows.filter((r) => r.clsName === CAPSTONE[a] && r.charLevel < before).length >= 20) t.total = Math.max(was, Math.min(25, was + 4));
    t.top = t.total - was;
    t.mod = mod(t.total);
  }
  return ab;
}
const CAPSTONE = { str: 'Barbarian', con: 'Barbarian', dex: 'Monk', wis: 'Monk' };
// Scores just before the character reaches `charLevel` (multiclass and feat prerequisites)
export function abilitiesBefore(db, st, d, charLevel) {
  return sumAbilities(st, d.levelRows, d.feats, charLevel);
}

// Background feat options: [{fixed:{name,source,variant}} | {list:'originFeats'|'darkGifts'|'pactFeats'|'blessings'}]
// The background's fixed feat cannot be taken by this character (species prerequisite): the reason, else ''
export function bgFeatProblem(db, st, d, bg) {
  const opts = bgFeatOptions(db, bg);
  if (!(opts.length === 1 && opts[0].fixed)) return '';
  const fd = getFeat(db, opts[0].fixed);
  if (!fd?.prerequisite || !d.race) return '';
  const r = checkPrereq(db, st, d, fd.prerequisite, { charLevel: 0, slot: 'bg' });
  return r.ok ? '' : `Feat ${fd.name} ต้องเป็น ${r.why}`;
}
// Origin feats printed in more than one book: the latest print is used, whichever book the Background comes from (C05 rule 1, C06)
const LATEST_FEAT = { survivor: 'RHW' };
export function bgFeatOptions(db, bg) {
  const out = [];
  for (const f of bg.feats || []) {
    if (f.anyFromCategory) {
      const c = f.anyFromCategory.category || [];
      out.push({ list: c.includes('DG') ? 'darkGifts' : c.some((x) => /pact/i.test(x)) ? 'pactFeats' : c.some((x) => /bless/i.test(x)) ? 'blessings' : 'originFeats' });
      continue;
    }
    if (f.any) { out.push({ list: 'originFeats' }); continue; }
    const k = Object.keys(f).find((x) => f[x] === true);
    if (!k) continue;
    const [nameRaw, printed] = k.split('|');
    const name = nameRaw.replace(/;.*/, '').trim();
    const source = LATEST_FEAT[norm(name)] || printed;
    const fd = db.feats.find((x) => norm(x.name) === norm(name) && (!source || x.source.toLowerCase() === source.toLowerCase()))
      || db.feats.find((x) => norm(x.name) === norm(name));
    if (fd) out.push({ fixed: { name: fd.name, source: fd.source, variant: nameRaw.includes(';') ? nameRaw.split(';')[1].trim() : null } });
  }
  // Notion C05: Fated Hero takes a Blessing feat
  if (bg._camp?.feat && /blessing/i.test(bg._camp.feat) && !out.some((o) => o.list === 'blessings')) return [{ list: 'blessings' }];
  return out;
}
export function bgAbilities(bg) {
  return bg?.ability?.[0]?.choose?.weighted?.from || ['str', 'dex', 'con', 'int', 'wis', 'cha'];
}
export function bgSkillChoice(bg) {
  for (const s of bg?.skillProficiencies || []) {
    if (s.choose) return { count: s.choose.count || 1, from: s.choose.from.map(skillName) };
    if (s.any) return { count: s.any, from: null };
  }
  return null;
}
export function bgSkills(bg) {
  const out = [];
  for (const s of bg.skillProficiencies || []) for (const [k, v] of Object.entries(s)) if (v === true) out.push(skillName(k));
  return out;
}
function fixedRaceSkills(race) {
  const out = [];
  for (const s of race?.skillProficiencies || []) for (const [k, v] of Object.entries(s)) if (v === true) out.push(skillName(k));
  return out;
}
function fixedFeatSkills(fd) {
  const out = [];
  for (const s of fd?.skillProficiencies || []) for (const [k, v] of Object.entries(s)) if (v === true) out.push(skillName(k));
  return out;
}

function deriveSpells(db, st, out) {
  let casterLevel = 0; let pactLevel = 0; let halfLevels = 0; // PHB'24: half your levels (round up) in the Paladin and Ranger classes = one rounding, same as the sheet
  for (const c of out.classOrder) {
    const cls = getClass(db, c); const sc = out.subclasses[c];
    const lvl = out.classLevels[c];
    const ci = casterInfo(db, cls, sc);
    if (!ci) continue;
    if (ci.prog === 'pact') pactLevel += lvl;
    else if (ci.prog === 'full') casterLevel += lvl;
    else if (ci.prog === '1/2' || (ci.prog === 'artificer' && c !== 'Artificer')) halfLevels += lvl; // the 2024 Paladin and Ranger carry the 'artificer' table (spells from level 1)
    else if (ci.prog === 'artificer') casterLevel += Math.ceil(lvl / 2);
    else if (ci.prog === '1/3') casterLevel += Math.floor(lvl / 3);
    const orderBonus = ORDERS[c] && st.levels.find((l) => l.cls === c && l.order === ORDERS[c].cantripBonus) ? 1 : 0;
    const chosen = { cantrips: [], prepared: [], book: [] };
    for (const row of out.levelRows.filter((r) => r.clsName === c)) for (const k of ['cantrips', 'book']) chosen[k].push(...(row.lv.spells?.[k] || []));
    chosen.prepared = [...(st.prepared?.[c] || [])];
    const entry = {
      cls: c, ability: ci.ability, listClass: ci.listClass, prog: ci.prog, level: lvl,
      maxLevel: maxSpellLevel(ci.prog, lvl),
      cantripsMax: progAt(ci.cantrips, lvl) + orderBonus,
      preparedMax: progAt(ci.prepared, lvl) + extraPrepared(c, sc, out.level),
      bookMax: ci.book ? ci.book.slice(0, lvl).reduce((a, b) => a + b, 0) : 0,
      chosen,
    };
    out.spellcasting.push(entry);
  }
  casterLevel += Math.ceil(halfLevels / 2);
  // single class: use the class own slot table logic
  let slots = [];
  if (casterLevel > 0) {
    if (out.classOrder.length === 1 || out.spellcasting.filter((s) => s.prog !== 'pact').length === 1) {
      const s = out.spellcasting.find((x) => x.prog !== 'pact');
      let eff = s.level;
      if (s.prog === '1/2' || s.prog === 'artificer') eff = Math.ceil(s.level / 2);
      if (s.prog === '1/3') eff = Math.ceil(s.level / 3);
      if (s.prog === '1/3' && s.level < 3) eff = 0;
      slots = SLOT_TABLE[Math.min(20, eff)] || [];
    } else slots = SLOT_TABLE[Math.min(20, casterLevel)] || [];
  }
  out.slots = slots;
  out.pact = pactLevel ? { count: PACT[Math.min(pactLevel, 20)][0], level: PACT[Math.min(pactLevel, 20)][1] } : null;

  // grants from species, feats, subclasses
  const grants = [];
  const charLvl = out.level || 1;
  const slotLvl = Math.max(out.slots.reduce((m, n, i) => (n > 0 ? i + 1 : m), 0), out.pact?.level || 0);
  if (out.race?.additionalSpells) {
    const r = grantsFrom(out.race.additionalSpells, charLvl, 'species', out.race._versionName || st.species.version || st.species.option, slotLvl);
    r.grants.forEach((g) => grants.push({ ...g, owner: 'Species', label: out.race._camp?.display }));
    if (r.options.length > 1 && !r.grants.length) out.speciesSpellOptions = r.options;
  }
  for (const f of out.feats) {
    if (!f.data?.additionalSpells) continue;
    // Cold Caster: Ray of Frost, or another Wizard cantrip when the character already knows it
    const ray = (l) => (l || []).some((n) => norm(n) === 'rayoffrost'); const lists = f.data.name === 'Cold Caster' && f.data.additionalSpells?.length === 2 ? [f.data.additionalSpells[out.levelRows.some((r2) => ray(r2.lv.spells?.cantrips)) || Object.entries(st.grants || {}).some(([id, l]) => !id.startsWith(`feat:${f.slot}|`) && ray(l)) ? 1 : 0]] : f.data.additionalSpells;
    const r = grantsFrom(lists, charLvl, `feat:${f.slot}`, f.choices?.spellOption || f.variant, slotLvl);
    f.spellOptions = r.options.length > 1 ? r.options : null;
    f.spellAbilityChoices = featSpellAbilityChoices(f);
    r.grants.forEach((g) => grants.push({ ...g, owner: 'Feat', label: f.name, slot: f.slot, category: f.data.category }));
  }
  for (const c of out.classOrder) {
    const sc = out.subclasses[c];
    if (!sc?.additionalSpells) continue;
    const r = grantsFrom(sc.additionalSpells, out.classLevels[c], `sub:${c}`, subSpellOption(st, c), slotLvl);
    r.grants.forEach((g) => grants.push({ ...g, owner: c, label: sc._camp.name }));
  }
  // class features that always prepare a spell (2024: Ranger Favored Enemy → Hunter's Mark, Paladin's Smite → Divine Smite, Faithful Steed → Find Steed)
  for (const c of out.classOrder) {
    const cl = getClass(db, c);
    if (!cl?.additionalSpells) continue;
    const r = grantsFrom(cl.additionalSpells, out.classLevels[c], `cls:${c}`, null, slotLvl);
    r.grants.forEach((g) => grants.push({ ...g, owner: c, label: c }));
  }
  // picked options with their own spells (Pact of the Tome, Pact of the Chain, Armor of Shadows...):
  // owner = the class, shown in the level card where the option was picked (row)
  for (const row of out.levelRows) for (const picks of Object.values(row.lv.options || {})) for (const sheet of picks || []) {
    const of = optionFeature(db, sheet);
    if (TEXT_OPTION_SPELLS[sheet]) grants.push({ id: `opttext:${sheet}`, kind: 'prepared', level: 1, fixed: [TEXT_OPTION_SPELLS[sheet]], owner: row.clsName, label: sheet, row: row.index });
    if (!of?.additionalSpells) continue;
    const r = grantsFrom(of.additionalSpells, out.classLevels[row.clsName], `opt:${sheet}`, null);
    r.grants.forEach((g) => grants.push({ ...g, owner: row.clsName, label: of.name, row: row.index, optSheet: sheet }));
  }
  // Warlock Mystic Arcanum (11/13/15/17): one Warlock spell of level 6/7/8/9, cast once per Long Rest without a slot
  const wl = out.classLevels.Warlock || 0;
  [[11, 6], [13, 7], [15, 8], [17, 9]].forEach(([cl, sl]) => { if (wl >= cl) grants.push({ id: `arcanum:${sl}`, kind: 'innate', level: cl, owner: 'Warlock', label: `Mystic Arcanum (Level ${sl})`, choose: `level=${sl}|class=Warlock`, count: 1 }); });
  // Druid Circle of the Land: always-prepared spells of the land type picked (featureChoice landType)
  const dsc = out.subclasses.Druid;
  if (dsc && /land/i.test(dsc.shortName || '')) {
    const row3 = out.levelRows.find((r) => r.clsName === 'Druid' && r.classLevel === 3);
    const land = row3?.lv.fc?.landType?.[0];
    landSpells(db, dsc, land, out.classLevels.Druid).forEach((x, i) => grants.push({ id: `land:${i}`, kind: 'prepared', level: x.level, owner: 'Druid', label: `Circle of the Land Spells (${land})`, fixed: [x.name] }));
  }
  // Wizard Daemonologist (R08): both sides' leveled spells are written into the spellbook, the picked side's cantrip is always prepared
  if (/daemonologist/i.test(out.subclasses.Wizard?._camp?.sheet || '')) {
    const x = out.daemon = daemonSpells(db, out.subclasses.Wizard, out.levelRows.find((r) => r.clsName === 'Wizard' && r.classLevel === 3)?.lv.fc?.daemonSide?.[0], out.classLevels.Wizard);
    for (const { name: n, level } of x.book) grants.push({ id: `daemon:book:${norm(n)}`, kind: 'known', level, owner: 'Wizard', label: 'Fair and Foul', fixed: [n] });
    for (const n of x.cantrips) grants.push({ id: `daemon:cantrip:${norm(n)}`, kind: 'prepared', level: 3, owner: 'Wizard', label: `Fair and Foul (${x.side})`, fixed: [n] });
  }
  const chosenGrants = st.grants || {};
  for (const g of grants) {
    if (g.fixed) g.fixed = g.fixed.map((n) => findSpell(db, n)?.name || n);
    g.options = g.choose ? spellFilter(db, g.choose) : g.from ? g.from.map((x) => findSpell(db, x)).filter(Boolean) : [];
    // Spells added to a spellbook (Wizard subclass features) can't be cantrips: cantrips aren't kept in a spellbook
    const bookOwner = out.spellcasting.find((c) => c.cls === g.owner && c.bookMax);
    // (spells from a picked option, e.g. a Daemonologist's Pact of the Tome, are their own thing and do include cantrips)
    if (bookOwner && g.kind === 'known' && !g.optSheet) { g.options = g.options.filter((s) => s.level > 0); g.toBook = true; }
    // a pick that is no longer one of the options (feat or list changed) is dropped
    g.picked = g.fixed || (chosenGrants[g.id] || []).filter((n) => g.options.some((s) => s.name === n));
  }
  out.grants = grants;
}

// College of Swords asks for its Fighting Style once, as a feature choice (swordsStyle), not again as an option
const isSwordsStyle = (p) => p.name === 'Fighting Style' && (p.featureType || []).includes('FS:B');
// Spells a grant adds to the class's list: a filter ("class=Cleric|level=1") or, for 2014 patrons, plain names
export const expandedSpells = (db, g) => (g.all ? spellFilter(db, g.all) : (g.fixed || []).map((n) => findSpell(db, n)).filter(Boolean));

function deriveOptions(db, st, out) {
  out.optionals = [];
  for (const c of out.classOrder) {
    const cls = getClass(db, c); const sc = out.subclasses[c]; const lvl = out.classLevels[c];
    for (const src of [cls, sc]) {
      for (const p of src?.optionalfeatureProgression || []) {
        if (isSwordsStyle(p)) continue;
        const n = progAt(p.progression, lvl);
        if (n > 0) out.optionals.push({ cls: c, name: p.name, featureType: p.featureType, count: n });
      }
    }
    if (c === 'Artificer') { const n = progAt(ARTIFICER_PLANS, lvl); if (n) out.optionals.push({ cls: c, name: 'Plans (Replicate Magic Item)', type: 'Plan', count: n }); }
  }
  for (const o of out.optionals) {
    o.chosen = out.levelRows.filter((r) => r.clsName === o.cls).flatMap((r) => r.lv.options?.[o.name] || []);
  }
}

function validate(db, st, out) {
  const I = out.issues;
  if (!st.species.sheet) I.push('ยังไม่ได้เลือก Species');
  if (!st.background.sheet) I.push('ยังไม่ได้เลือก Background');
  if (!st.levels.length) I.push('ยังไม่ได้เพิ่ม Level 1');
  st.levels.forEach((l, i) => { if (!l.cls) I.push(`Level ${i + 1}: ยังไม่ได้เลือก Class`); });
  if (st.levels.length >= 5 && !st.rebuild) {
    const mi = LEVEL5_ITEMS.find((x) => x.name === st.magicItem?.name);
    if (!mi) I.push('Level 5: ยังไม่ได้เลือก Magic Item');
    else if (mi.weapon && !st.magicItem.weapon) I.push('Magic Item: ยังไม่ได้เลือกอาวุธที่เป็น +1');
  }
  const sp = out.race?._camp;
  if (sp?.chooseVersion && !st.species.version && !sp.options.length) I.push(`Species ${sp.display}: ยังไม่ได้เลือกสาย`);
  if (out.race) {
    const skc = (out.race.skillProficiencies || []).find((x) => x.choose || x.any);
    if (skc && !out.race.skillOrTool && (st.species.choices?.skills || []).length < (skc.choose?.count || skc.any || 1)) I.push('Species: ยังเลือก Skill ไม่ครบ');
    if (((out.race.feats || []).length || sp?.race === 'Custom Lineage') && !st.species.choices?.feat) I.push('Species: ยังไม่ได้เลือก Feat');
    if ((out.race.size || []).length > 1 && !st.species.size) I.push('Species: ยังไม่ได้เลือก Size');
  }
  if ((st.languages || []).filter(Boolean).length < 2) I.push('ภาษา: ยังเลือกไม่ครบ 2 ภาษา');
  if (out.bg) {
    const opts = bgFeatOptions(db, out.bg);
    if (!(opts.length === 1 && opts[0].fixed) && opts.length && !st.background.feat) I.push('Background: ยังไม่ได้เลือก Origin Feat');
    const skc = bgSkillChoice(out.bg);
    if (skc && (st.background.choices?.skills || []).length < skc.count) I.push('Background: ยังเลือก Skill ไม่ครบ');
  }
  for (const f of out.feats) {
    const fd = f.data; if (!fd) continue;
    if (fd.ability?.some((x) => x.choose) && !f.choices?.ability) I.push(`${f.name}: ยังไม่ได้เลือก Ability ที่จะเพิ่ม`);
    for (const c of featChoiceDefs(fd, db)) {
      const p = (f.choices?.x?.[c.id] || []).filter(Boolean);
      if (p.length < c.count) I.push(`${f.name}: ยังไม่ได้เลือก${c.label}`);
      else if (new Set(p).size < p.length) I.push(`${f.name}: ${c.label} เลือกซ้ำกัน ต้องเป็นคนละอย่าง`);
    }
    if (f.spellAbilityChoices && !f.choices?.spellAbility) I.push(`${f.name}: ยังไม่ได้เลือก Ability ที่ใช้ร่าย Spell`);
    const named = (fd.additionalSpells || []).filter((o) => o.name);
    if (named.length > 1 && !f.variant && !f.choices?.spellOption) I.push(`${f.name}: ยังไม่ได้เลือกรายชื่อ Spell`);
  }
  if (sp?.options?.length && !st.species.option) I.push(`Species ${sp.display}: ยังไม่ได้เลือกตัวเลือกของเผ่า`);
  const enh = speciesPicks(sp, out.level, st.species.option);
  if (st.species.option && sp?.options?.length && !enh.first.includes(st.species.option)) I.push(`Species ${sp.display}: ${st.species.option} เลือกได้ตั้งแต่ Level 5 ตัวเลือกแรกให้เลือก ${enh.first.join(', ')}`);
  if (enh.second && !enh.second.includes(st.species.choices?.option2)) I.push(`Species ${sp.display}: ยังไม่ได้เลือกตัวเลือกของเผ่าอย่างที่สอง (Level 5)`);
  // background ASI
  const vals = Object.values(st.background.asi || {}).filter((v) => +v > 0).map(Number).sort();
  if (st.background.sheet && !(JSON.stringify(vals) === '[1,2]' || JSON.stringify(vals) === '[1,1,1]')) I.push('Background: ยังเพิ่มค่า Ability Score ไม่ครบ (+2/+1 หรือ +1/+1/+1)');
  // point buy
  if (st.abilityMethod === 'pointbuy') {
    const cost = ABIL.reduce((a, k) => a + (POINT_BUY_COST[st.base[k]] ?? 99), 0);
    if (cost > 27) I.push(`Point Buy ใช้ ${cost} แต้ม เกิน 27`);
    if (cost < 27) I.push(`Point Buy ใช้ไป ${cost}/27 แต้ม`);
  }
  if (st.abilityMethod === 'array') {
    const v = ABIL.map((k) => +st.base[k]).sort((a, b) => b - a);
    if (JSON.stringify(v) !== JSON.stringify(STANDARD_ARRAY)) I.push('Standard Array ต้องใช้ 15, 14, 13, 12, 10, 8 อย่างละครั้ง');
  }
  for (const a of ABIL) if (out.ab[a].base + out.ab[a].bg + out.ab[a].asi + out.ab[a].feat > 20) I.push(`${ABIL_FULL[a]} เกิน 20`);
  // multiclass prerequisites: scores the character has just before that level
  out.levelRows.forEach((row, i) => {
    if (i === 0) return;
    const prevClasses = out.levelRows.slice(0, i).map((r) => r.clsName);
    if (!prevClasses.includes(row.clsName)) {
      const abBefore = abilitiesBefore(db, st, out, row.charLevel);
      for (const c of [...new Set([...prevClasses, row.clsName])]) {
        const ok = meetsPrimary(getClass(db, c), abBefore);
        if (!ok) I.push(`Level ${row.charLevel}: Multiclass ต้องมีค่า ${primaryText(getClass(db, c))} อย่างน้อย 13 (${c})`);
      }
    }
  });
  // spells count
  for (const s of out.spellcasting) {
    if (s.chosen.cantrips.length > s.cantripsMax) I.push(`${s.cls}: เลือก Cantrip เกิน (${s.chosen.cantrips.length}/${s.cantripsMax})`);
    if (s.chosen.cantrips.length < s.cantripsMax) I.push(`${s.cls}: Cantrip ยังเลือกไม่ครบ (${s.chosen.cantrips.length}/${s.cantripsMax})`);
    if (s.bookMax) {
      if (s.chosen.book.length < s.bookMax) I.push(`${s.cls}: Spell ในตำราเวทยังไม่ครบ (${s.chosen.book.length}/${s.bookMax})`);
    }
    if (s.preparedMax) {
      if (s.chosen.prepared.length < s.preparedMax) I.push(`${s.cls}: Spell ที่เตรียมยังไม่ครบ (${s.chosen.prepared.length}/${s.preparedMax})`);
      if (s.chosen.prepared.length > s.preparedMax) I.push(`${s.cls}: เตรียม Spell เกิน (${s.chosen.prepared.length}/${s.preparedMax})`);
      const over = maverickOver(db, out.subclasses[s.cls], s.chosen.prepared, out.level); if (over) I.push(over);
    }
  }
  if (out.daemon?.side) for (const n of out.spellcasting.find((s) => s.cls === 'Wizard')?.chosen.prepared || []) if (out.daemon.off.some((x) => norm(x) === norm(n))) I.push(`Fair and Foul: ${n} เป็น Spell ฝ่าย ${out.daemon.other} เตรียมไม่ได้ตอนเลือกฝ่าย ${out.daemon.side}`);
  for (const g of out.grants) if ((g.choose || g.from) && (g.picked?.length || 0) < g.count) I.push(`${g.label}: ยังเลือก Spell ไม่ครบ`);
  for (const o of out.optionals) if (o.chosen.length < o.count) I.push(`${o.cls}: ${o.name} ยังเลือกไม่ครบ (${o.chosen.length}/${o.count})`);
  // prerequisites of picked options (invocations...): judged at the final level of that class
  for (const row of out.levelRows) for (const [name, picks] of Object.entries(row.lv.options || {})) for (const sheet of picks || []) {
    const of = optionFeature(db, sheet);
    if (!of?.prerequisite) continue;
    const r = checkPrereq(db, st, out, of.prerequisite, { charLevel: out.level, cls: row.clsName, classLevel: out.classLevels[row.clsName] });
    if (!r.ok) I.push(`${sheet}: ไม่ผ่านเงื่อนไข (${r.why})`);
  }
  // feats: prerequisites, fighting style class limits, feats from options
  for (const f of out.feats) {
    if (f.fs) { const a = fsAllowed(f.data, f.cls); if (!a.ok) I.push(`Fighting Style ${f.name}: ${a.why}`); }
    if (!f.data?.prerequisite) continue;
    if (f.slot === 'bg' && !f.chosen && !out.race) continue; // species not picked yet: checked once it is
    const r = checkPrereq(db, st, out, f.data.prerequisite, { charLevel: slotLevel(f.slot, out), slot: f.slot });
    // a background that always gives this feat (Changeling Traveler -> Focused Personas) is only for that species
    if (!r.ok) I.push(f.slot === 'bg' && !f.chosen ? `Background ${out.bg?._camp?.display || out.bg?.name || ''} ให้ Feat ${f.name} ซึ่งต้องเป็น ${r.why} ให้เปลี่ยน Background หรือ Species` : `Feat ${f.name} (${f.from}): ไม่ผ่านเงื่อนไข (${r.why})`);
  }
  for (const o of out.optFeatSlots) if (!st.optFeats?.[o.sheet]?.feat) I.push(`${o.name}: ยังไม่ได้เลือก Feat`);
  duplicateChecks(db, st, out);
  out.levelRows.forEach((row) => {
    const lv = row.lv;
    for (const c of levelChoices(db, st, out, row)) {
      if (c.type === 'skills' && (lv.skills || []).length < c.count) I.push(`Level ${row.charLevel}: ยังเลือก Skill ของ ${row.clsName} ไม่ครบ`);
      if (c.type === 'expertise' && (lv.expertise || []).length < c.count) I.push(`Level ${row.charLevel}: ยังเลือก Expertise ไม่ครบ`);
      if (c.type === 'order' && !lv.order) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก ${c.name}`);
      if (c.type === 'fightingStyle' && !lv.fightingStyle) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก Fighting Style`);
      if (c.type === 'mastery' && (lv.mastery || []).length < c.count) I.push(`Level ${row.charLevel}: ยังเลือก Weapon Mastery ไม่ครบ (${(lv.mastery || []).length}/${c.count})`);
      if (c.type === 'bonusSkills' && (lv.bonusSkills || []).length < c.count) I.push(`Level ${row.charLevel}: ยังเลือก Skill จาก ${c.feature} ไม่ครบ`);
      // "skill or language" subclasses: the language choice reports the shared count
      if (c.type === 'subSkills' && !c.orLanguage && (lv.subSkills || []).length < c.count) I.push(`Level ${row.charLevel}: ยังเลือก Skill จาก Subclass ${c.sub} ไม่ครบ (${(lv.subSkills || []).length}/${c.count})`);
      if (c.type === 'subDupSkills' && (lv.subDupSkills || []).length < c.count) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก Skill แทนตัวที่มีอยู่แล้ว (Subclass ${c.sub})`);
      if (c.type === 'subExpertise' && (lv.subExpertise || []).length < c.count) I.push(`Level ${row.charLevel}: ยังเลือก Expertise จาก Subclass ${c.sub} ไม่ครบ`);
      if (c.type === 'featureChoice' && !c.def.optional && (lv.fc?.[c.def.id] || []).filter(Boolean).length < (c.def.count || 1)) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก ${c.def.feature}`);
      if (c.type === 'featureChoice') { const p = (lv.fc?.[c.def.id] || []).filter(Boolean); if (new Set(p).size < p.length) I.push(`Level ${row.charLevel}: ${c.def.feature} เลือกซ้ำกัน ต้องเป็นคนละตัว`); }
      // the same feature picked again at a later level (Kensei Weapons at 3/6/11/17)
      if (c.type === 'featureChoice' && c.def.line) {
        const before = out.levelRows.filter((r) => r.index < row.index && r.clsName === row.clsName).flatMap((r) => Object.entries(r.lv.fc || {}).filter(([k]) => k !== c.def.id && k.replace(/\d+$/, '') === c.def.id.replace(/\d+$/, '')).flatMap(([, v]) => v || []));
        for (const x of (lv.fc?.[c.def.id] || []).filter(Boolean)) if (before.includes(x)) I.push(`Level ${row.charLevel}: ${c.def.line} ${x} เลือกไปแล้วใน Level ก่อน ให้เลือกตัวอื่น`);
      }
    }
    if (row.classLevel === subclassLevel(row.cls) && !lv.subclass) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก Subclass ของ ${row.clsName}`);
    if (isBoonLevel(row.cls, row.classLevel)) { if (!(lv.asi?.mode === 'feat' && lv.asi.feat)) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก Epic Boon (หรือ Feat อื่น)`); }
    else if (isAsiLevel(row.cls, row.classLevel) && !(lv.asi?.mode === 'feat' ? lv.asi.feat : Object.values(lv.asi?.ab || {}).reduce((a, b) => a + (+b || 0), 0) === 2)) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก ASI หรือ Feat`);
  });
}
// Same feat twice, same cantrip twice, same spell twice in a spellbook, preparing an always-prepared spell
function duplicateChecks(db, st, out) {
  const I = out.issues;
  const byFeat = {};
  for (const f of out.feats) if (f.source) (byFeat[featKey(f)] = byFeat[featKey(f)] || []).push(f);
  for (const fs of Object.values(byFeat)) {
    if (fs.length < 2) continue;
    const fd = fs[0].data; const name = fs[0].name;
    if (!fd?.repeatable) { I.push(`Feat ${name} เลือกซ้ำ (${fs.map((f) => f.from).join(', ')}) Feat นี้รับได้ครั้งเดียว`); continue; }
    if ((fd.additionalSpells || []).filter((o) => o.name).length > 1) {
      const lists = fs.map(featListKey);
      if (new Set(lists).size < lists.length) I.push(`Feat ${name} เลือกซ้ำได้ แต่ต้องใช้รายชื่อ Spell คนละ Class กัน`);
    }
  }
  // cantrips: class picks + every grant
  const cantrips = {};
  const addC = (n, from, chosen) => { (cantrips[n] = cantrips[n] || []).push({ from, chosen }); };
  for (const c of out.spellcasting) for (const n of c.chosen.cantrips) addC(n, c.cls, true);
  for (const g of out.grants) for (const n of g.picked || []) if (db.spellByName.get(norm(n))?.level === 0) addC(n, g.label, !g.fixed);
  for (const [n, xs] of Object.entries(cantrips)) {
    if (xs.length < 2) continue;
    const txt = `Cantrip ${n} ซ้ำกัน (${xs.map((x) => x.from).join(', ')})`;
    if (xs.some((x) => x.chosen)) I.push(`${txt} ให้เปลี่ยนตัวที่เลือกเองเป็น Cantrip อื่น`);
    else out.warnings.push(`${txt} ทั้งสองที่ให้มาเอง DM ตรวจว่าให้เปลี่ยนเป็นตัวอื่นได้ไหม`);
  }
  // spellbook (Wizard): class picks + grants written into the book
  for (const c of out.spellcasting.filter((x) => x.bookMax)) {
    const names = [...c.chosen.book, ...out.grants.filter((g) => g.owner === c.cls && g.toBook).flatMap((g) => g.picked || [])];
    const dup = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
    for (const n of dup) I.push(`${c.cls}: Spell ${n} อยู่ในตำราเวทซ้ำ ให้เลือก Spell อื่นแทน`);
  }
  // the same leveled spell picked in two grant pickers (spellbook ones are checked above)
  const leveled = {};
  for (const g of out.grants) if (!g.fixed && !g.toBook) for (const n of g.picked || []) if (db.spellByName.get(norm(n))?.level > 0) (leveled[n] = leveled[n] || []).push(g.label);
  for (const [n, xs] of Object.entries(leveled)) if (xs.length > 1) I.push(`Spell ${n} เลือกซ้ำ (${xs.join(', ')}) ให้เลือก Spell อื่นแทน`);
  // prepared spells that are already always prepared for the same class
  for (const c of out.spellcasting) {
    const always = new Set(out.grants.filter((g) => g.owner === c.cls && g.kind === 'prepared').flatMap((g) => g.picked || []));
    for (const n of c.chosen.prepared) if (always.has(n)) I.push(`${c.cls}: ${n} เตรียมไว้เสมออยู่แล้ว ไม่ต้องนับในช่องเตรียม ให้เลือก Spell อื่นแทน`);
  }
}

export function meetsPrimary(cls, ab) {
  const pa = cls?.primaryAbility || [];
  if (!pa.length) return true;
  return pa.some((opt) => Object.keys(opt).every((k) => ab[k].total >= 13));
}
export function primaryText(cls) {
  return (cls?.primaryAbility || []).map((o) => Object.keys(o).map((k) => ABIL_SHORT[k]).join(' และ ')).join(' หรือ ');
}

// Choices a class level asks for (used by the UI)
export function levelChoices(db, st, d, row) {
  const ch = [];
  const cls = row.cls; const cl = row.classLevel; const first = row.charLevel === 1;
  if (cl === 1) {
    const sp = first ? cls.startingProficiencies : cls.multiclassing?.proficienciesGained;
    const sk = sp?.skills?.find((s) => s.choose || s.any);
    if (sk) ch.push({ type: 'skills', count: sk.choose?.count || sk.any || 1, from: sk.choose?.from || null });
    if (ORDERS[row.clsName]) ch.push({ type: 'order', ...ORDERS[row.clsName] });
  }
  if (EXPERTISE[row.clsName]?.[cl]) ch.push({ type: 'expertise', ...EXPERTISE[row.clsName][cl] });
  if (cl === subclassLevel(cls)) ch.push({ type: 'subclass' });
  if (isAsiLevel(cls, cl)) ch.push({ type: 'asi', boon: isBoonLevel(cls, cl) });
  for (const fp of cls.featProgression || []) {
    if (fp.category?.includes('FS') && progAt(fp.progression, cl) > progAt(fp.progression, cl - 1)) ch.push({ type: 'fightingStyle' });
  }
  // Paladin/Ranger 2024 Fighting Style is a class feature named "Fighting Style"
  if (!ch.some((c) => c.type === 'fightingStyle') && classFeaturesAt(db, cls, cl).some((f) => /^Fighting Style/.test(f.ref.split('|')[0]))) ch.push({ type: 'fightingStyle' });
  const sc = d.subclasses[row.clsName];
  const lvlSc = row.lv.subclass ? getSubclass(db, row.clsName, row.lv.subclass) : sc;
  // a subclass feature that gives a Fighting Style (Champion 7 "Additional Fighting Style")
  if (lvlSc && !ch.some((c) => c.type === 'fightingStyle') && !(lvlSc.optionalfeatureProgression || []).some((p) => /Fighting Style/.test(p.name)) && subclassFeaturesAt(db, lvlSc, cl).some((f) => /^(Additional )?Fighting Style$/.test(f.data?.name || '') && /Fighting Style feat[^"]* of your choice/i.test(JSON.stringify(f.data.entries || [])))) ch.push({ type: 'fightingStyle' });
  // one-off choices a feature asks for (Blessed Strikes, Circle of the Land, Hunter's Prey, Spell Mastery ...)
  for (const def of choicesAt(row, lvlSc)) ch.push({ type: 'featureChoice', def });
  for (const src of [cls, lvlSc]) for (const p of src?.optionalfeatureProgression || []) {
    if (isSwordsStyle(p)) continue;
    const n = progAt(p.progression, cl) - progAt(p.progression, cl - 1);
    if (n > 0) ch.push({ type: 'optional', name: p.name, featureType: p.featureType, count: n });
  }
  if (row.clsName === 'Artificer') { const n = progAt(ARTIFICER_PLANS, cl) - progAt(ARTIFICER_PLANS, cl - 1); if (n) ch.push({ type: 'optional', name: 'Plans (Replicate Magic Item)', planType: 'Plan', count: n }); }
  const ci = casterInfo(db, cls, lvlSc);
  if (ci) {
    const orderBonus = ORDERS[row.clsName] && row.lv.order === ORDERS[row.clsName].cantripBonus && cl === 1 ? 1 : 0;
    const dc = progAt(ci.cantrips, cl) - progAt(ci.cantrips, cl - 1) + orderBonus;
    const dp = 0; // prepared spells are picked in the final "เตรียม Spell" step
    const db_ = ci.book ? (ci.book[cl - 1] || 0) : 0;
    if (dc > 0 || dp > 0 || db_ > 0) ch.push({ type: 'spells', cantrips: dc, prepared: dp, book: db_, listClass: ci.listClass, maxLevel: maxSpellLevel(ci.prog, cl), prog: ci.prog });
  }
  // Weapon Mastery added at this level; text-only class skills (Primal Knowledge); what the subclass picked here gives
  if (d.mastery?.perRow?.[row.index]) ch.push({ type: 'mastery', count: d.mastery.perRow[row.index] });
  for (const tg of CLASS_TEXT_GRANTS) if (tg.cls === row.clsName && tg.level === cl && tg.skills && !replacedByOption(st, tg.cls, tg.feature)) ch.push({ type: 'bonusSkills', count: tg.skills.count, from: tg.skills.from === 'class' ? classSkillList(cls) : tg.skills.from, feature: tg.feature });
  const rg = rowGrants(db, st, row); const sg = rg?.g;
  if (sg?.skills?.choose) {
    const orLang = sg.skills.orLanguage ? d.langChoices?.find((c) => c.id === `${rg.pre}|or`)?.picked.length || 0 : 0;
    const from = sg.skills.from === 'any' || !sg.skills.from ? null : sg.skills.from === 'class' ? classSkillList(cls) : [].concat(sg.skills.from).map(skillName);
    ch.push({ type: 'subSkills', count: Math.max(0, sg.skills.choose - orLang), total: sg.skills.choose, from, expertise: !!sg.skills.expertise, orLanguage: !!sg.skills.orLanguage, sub: rg.sub });
  }
  if (d.subDup?.[row.index]) ch.push({ type: 'subDupSkills', count: d.subDup[row.index], from: classSkillList(cls), sub: rg?.sub });
  if (sg?.expertise?.choose) ch.push({ type: 'subExpertise', count: sg.expertise.choose, from: sg.expertise.from || null, sub: rg.sub });
  return ch;
}

// ---------- tools, languages, Weapon Mastery, subclass grants ----------
// Class features that give languages or skills but exist only as text in 5eTools (the GM can add rows here).
// langs: {fixed, choose} -> d.extraLanguages / d.langChoices (id `feature:<Class><level>`); skills -> levels[i].bonusSkills
export const CLASS_TEXT_GRANTS = [
  { cls: 'Rogue', level: 1, feature: "Thieves' Cant", langs: { fixed: ["Thieves' Cant"], choose: 1 } },
  { cls: 'Druid', level: 1, feature: 'Druidic', langs: { fixed: ['Druidic'] } },
  { cls: 'Ranger', level: 2, feature: 'Deft Explorer', langs: { choose: 2 } },
  { cls: 'Barbarian', level: 3, feature: 'Primal Knowledge', skills: { count: 1, from: 'class' } },
];
// What a subclass gives (site/data/subclass_grants.json, from the owner's table): {skills, tools, languages, expertise, proficiencies, notes}
export const subclassGrants = (db, cls, sheet) => (sheet && db.campaign.subclassGrants?.[`${cls}|${sheet}`]) || null;
// ... in this row: at the level the subclass was picked, or at a later one (`later`: College of Adventurers 6). pre = how the picks are stored
export function rowGrants(db, st, row) {
  if (row.lv.subclass) { const g = subclassGrants(db, row.clsName, row.lv.subclass); return g && { g, sub: row.lv.subclass, pre: `sub:${row.clsName}` }; }
  const sub = st.levels.find((l) => l.cls === row.clsName && l.subclass)?.subclass; const g = subclassGrants(db, row.clsName, sub)?.later?.[row.classLevel];
  return g ? { g, sub, pre: `sub:${row.clsName}|L${row.classLevel}` } : null;
}
export const classSkillList = (cls) => (cls?.startingProficiencies?.skills || []).find((s) => s.choose)?.choose.from.map(skillName) || SKILLS.map((s) => s.name);

export const TOOL_TYPES = { AT: "Artisan's Tools", INS: 'Musical Instrument', GS: 'Gaming Set', T: 'Tool อื่น' };
const GENERIC_TOOLS = { "artisan's tools": 'AT', artisan: 'AT', 'musical instrument': 'INS', 'gaming set': 'GS', gaming: 'GS' };
// PHB'24 tools: items of type AT / INS / GS / T
export function toolItems(db) {
  if (!db._tools) db._tools = db.items.filter((i) => i.source === 'XPHB' && TOOL_TYPES[String(i.type || '').split('|')[0]])
    .map((i) => ({ name: i.name, type: String(i.type).split('|')[0] })).sort((a, b) => a.name.localeCompare(b.name));
  return db._tools;
}
const toolsOfType = (db, ty) => toolItems(db).filter((t) => !ty || t.type === ty).map((t) => t.name);
const toolName = (db, k) => { const n = String(k).split('|')[0]; return toolItems(db).find((t) => norm(t.name) === norm(n))?.name || title(n); };
const langName = (db, k) => { const n = String(k).split('|')[0]; return db.campaign.languages.find((l) => norm(l) === norm(n)) || title(n); };
// One 5eTools toolProficiencies object -> fixed names, vehicles, choices
function toolBlock(db, b) {
  const r = { fixed: [], vehicles: [], choose: [], nonPhb: [] };
  const any = { any: [null, 'Tool ใดก็ได้'], anyArtisansTool: ['AT', "Artisan's Tools"], anyMusicalInstrument: ['INS', 'Musical Instrument'], anyGamingSet: ['GS', 'Gaming Set'] };
  for (const [k, v] of Object.entries(b || {})) {
    const kk = String(k).split('|')[0].toLowerCase();
    if (any[k]) r.choose.push({ count: +v || 1, options: toolsOfType(db, any[k][0]), what: any[k][1] });
    else if (k === 'choose') {
      const from = [].concat(v.from || []);
      r.choose.push({ count: v.count || 1, options: [...new Set(from.flatMap((x) => (GENERIC_TOOLS[String(x).toLowerCase()] ? toolsOfType(db, GENERIC_TOOLS[String(x).toLowerCase()]) : [toolName(db, x)])))], what: from.map((x) => title(String(x).split('|')[0])).join(' / ') });
    } else if (v !== true) continue;
    else if (/^vehicles?\b/.test(kk)) r.vehicles.push(title(kk));
    else if (GENERIC_TOOLS[kk]) r.choose.push({ count: 1, options: toolsOfType(db, GENERIC_TOOLS[kk]), what: TOOL_TYPES[GENERIC_TOOLS[kk]] });
    else { const n = toolName(db, k); r.fixed.push(n); if (!toolItems(db).some((t) => t.name === n)) r.nonPhb.push(n); }
  }
  return r;
}
// A toolProficiencies array: several objects = either/or (Monk, Courtier, Pioneer). When every branch gives one tool
// they become one choice of 1 from all branches; otherwise the first branch is used and the DM checks.
function toolBlocks(db, arr) {
  const bs = [].concat(arr || []).map((b) => toolBlock(db, b));
  if (bs.length <= 1) return { ...(bs[0] || toolBlock(db, {})), either: false };
  const units = (b) => b.fixed.length + b.vehicles.length + b.choose.reduce((a, c) => a + c.count, 0);
  if (bs.every((b) => units(b) === 1 && !b.vehicles.length)) {
    return { fixed: [], vehicles: [], nonPhb: [], either: true,
      choose: [{ count: 1, options: [...new Set(bs.flatMap((b) => [...b.fixed, ...b.choose.flatMap((c) => c.options)]))], what: bs.map((b) => b.fixed[0] || b.choose[0].what).join(' หรือ ') }] };
  }
  return { ...bs[0], either: 'first' };
}
// languageProficiencies: several objects = either/or (Cult of the Dragon Initiate: Draconic or any one) -> one choice, first branch preselected.
// "common" and "other" are skipped (Common is known by everyone; "other" is the species language the two base picks cover).
function langBlocks(db, arr) {
  const one = (b) => {
    const r = { fixed: [], choose: [] };
    for (const [k, v] of Object.entries(b || {})) {
      if (['any', 'anyStandard', 'anyExotic'].includes(k)) r.choose.push({ count: +v || 1, options: null, what: 'ภาษาใดก็ได้' });
      else if (k === 'choose') { const from = [].concat(v.from || []).filter((x) => x !== 'other'); r.choose.push({ count: v.count || 1, options: from.length ? from.map((x) => langName(db, x)) : null, what: from.map((x) => langName(db, x)).join(' / ') || 'ภาษาใดก็ได้' }); }
      else if (v === true && !['common', 'other'].includes(String(k).toLowerCase())) r.fixed.push(langName(db, k));
    }
    return r;
  };
  const bs = [].concat(arr || []).map(one);
  if (bs.length <= 1) return bs[0] || one({});
  const def = bs[0].fixed.slice(0, 1);
  const opts = bs.some((b) => b.choose.some((c) => !c.options)) ? null : [...new Set(bs.flatMap((b) => [...b.fixed, ...b.choose.flatMap((c) => c.options)]))];
  return { fixed: [], choose: [{ count: 1, options: opts, what: bs.map((b) => b.fixed[0] || b.choose[0]?.what).filter(Boolean).join(' หรือ '), def }] };
}

// Tools (st.tools[id]) and extra languages (st.langs[id]) from background, species (tools), classes, feats,
// class text grants and subclasses. Choices: {id, label, what, count, options, picked, owner, row?, slot?, shared?}.
// owner: 'bg' | 'species' | 'class' | 'feat' | 'feature' | 'sub'; row = level-card index; slot = feat slot.
function deriveProficiencies(db, st, out) {
  const T = (out.tools = []); const V = (out.vehicles = []); const TC = (out.toolChoices = []);
  const L = (out.extraLanguages = []); const LC = (out.langChoices = []);
  out.subclassProfs = [];
  const allLangs = db.campaign.languages;
  const addTools = (prefix, label, arr, place, swap) => {
    const b = toolBlocks(db, arr);
    if (b.either === 'first') out.warnings.push(`${label}: เลือก Tool ได้หลายแบบ ตัวสร้างใช้แบบแรก DM ตรวจ`);
    let n = 0;
    for (const name of b.fixed) {
      // campaign rule C05: a background tool from another book may be swapped for any PHB'24 tool
      if (swap && b.nonPhb.includes(name)) TC.push({ id: `${prefix}|${n++}`, label, what: `${name} หรือ Tool ใดก็ได้จาก PHB'24 (กฎ C05)`, count: 1, options: [name, ...toolsOfType(db)], def: [name], ...place });
      else T.push({ name, from: label, ...place });
    }
    for (const v of b.vehicles) V.push({ name: v, from: label, ...place });
    for (const c of b.choose) TC.push({ id: `${prefix}|${n++}`, label, what: c.what, count: c.count, options: c.options, ...place });
  };
  const addLangs = (prefix, label, blk, place) => {
    for (const name of blk.fixed) L.push({ name, from: label, ...place });
    blk.choose.forEach((c, n) => LC.push({ id: prefix.startsWith('feature:') ? prefix : `${prefix}|${n}`, label, what: c.what, count: c.count, options: c.options || allLangs, def: c.def, ...place }));
  };
  // background (tools may be swapped, C05) and species (tools only: species languages are the two base picks, C07)
  if (out.bg) {
    const label = `Background ${out.bg._camp?.display || out.bg.name}`;
    addTools('bg', label, out.bg.toolProficiencies, { owner: 'bg' }, true);
    addLangs('bg', label, langBlocks(db, out.bg.languageProficiencies), { owner: 'bg' });
  }
  if (out.race) addTools('species', `Species ${out.race._camp?.display || out.race.name}`, out.race.toolProficiencies, { owner: 'species' });
  if (out.race?.skillOrTool) {
    const ty = out.race.skillOrTool.type, used = (st.species.choices?.skills || []).length;
    TC.push({ id: 'species|stl', label: `Species ${out.race._camp?.display || out.race.name}`, what: `${ty ? TOOL_TYPES[ty] : 'Tool ใดก็ได้'} (แทน Skill)`, count: Math.max(0, 1 - used), options: toolsOfType(db, ty), shared: { total: 1, other: used, what: ' Skill หรือ Tool ' }, owner: 'species' });
  }
  // classes: the first class uses startingProficiencies, later ones multiclassing.proficienciesGained
  out.classOrder.forEach((c, i) => {
    const cls = getClass(db, c);
    const sp = i === 0 ? cls.startingProficiencies : cls.multiclassing?.proficienciesGained;
    const row = out.levelRows.find((r) => r.clsName === c && r.classLevel === 1);
    addTools(`cls:${c}`, c, sp?.toolProficiencies, { owner: 'class', row: row?.index });
  });
  // feats (Crafter, Musician, Prodigy...; Skilled: 3 picks shared between skills and tools)
  for (const f of out.feats) {
    const place = { owner: 'feat', slot: f.slot };
    addTools(`feat:${f.slot}`, `Feat ${f.name}`, f.data?.toolProficiencies, place);
    addLangs(`feat:${f.slot}`, `Feat ${f.name}`, langBlocks(db, f.data?.languageProficiencies), place);
    const stl = f.data?.skillToolLanguageProficiencies?.[0]?.choose?.[0];
    if (stl?.from?.includes('anyTool')) {
      const total = stl.count || 1; const used = (f.choices?.skills || []).length;
      TC.push({ id: `feat:${f.slot}|stl`, label: `Feat ${f.name}`, what: 'Tool ใดก็ได้ (แทน Skill)', count: Math.max(0, total - used), options: toolsOfType(db), shared: { total, other: used, what: ' Skill หรือ Tool ' }, ...place });
    }
  }
  // class features that exist only as text (Thieves' Cant, Druidic, Deft Explorer)
  for (const row of out.levelRows) for (const tg of CLASS_TEXT_GRANTS) {
    if (tg.cls !== row.clsName || tg.level !== row.classLevel || !tg.langs) continue;
    addLangs(`feature:${tg.cls}${tg.level}`, `${tg.cls} ${tg.level}: ${tg.feature}`, { fixed: tg.langs.fixed || [], choose: tg.langs.choose ? [{ count: tg.langs.choose, options: null, what: 'ภาษาใดก็ได้' }] : [] }, { owner: 'feature', row: row.index });
  }
  // subclasses (owner's table): tools, languages, "a skill or a language" (Cavalier, Samurai), armor/weapon proficiencies
  for (const row of out.levelRows) {
    const rg = rowGrants(db, st, row); if (!rg) continue; let { g } = rg; const { sub, pre } = rg;
    const label = `${row.clsName} (${sub})`; const place = { owner: 'sub', row: row.index };
    if (g.tools) {
      const from = [].concat(g.tools.from || []);
      const opts = !from.length ? toolsOfType(db) : from.flatMap((x) => (GENERIC_TOOLS[String(x).toLowerCase()] ? toolsOfType(db, GENERIC_TOOLS[String(x).toLowerCase()]) : [toolName(db, x)]));
      const had = [];
      for (const name of g.tools.fixed || []) {
        const tn = toolName(db, name);
        // already proficient (Maverick: Tinker's Tools) -> another Artisan's Tools
        if (g.dup?.tools && T.some((t) => t.name === tn)) { had.push(tn); continue; }
        T.push({ name: tn, from: label, ...place });
      }
      if (had.length) TC.push({ id: `${pre}|dup`, label, what: `Artisan's Tools อื่น (มี ${had.join(' และ ')} อยู่แล้ว)`, count: had.length, options: toolsOfType(db, 'AT').filter((x) => !had.includes(x) && !(g.tools.fixed || []).includes(x)), ...place });
      if (g.tools.choose) TC.push({ id: `${pre}|0`, label, what: !from.length ? 'Tool ใดก็ได้' : from.map((x) => TOOL_TYPES[GENERIC_TOOLS[String(x).toLowerCase()]] || x).join(' / '), count: g.tools.choose, options: [...new Set(opts)], ...place });
    }
    // a fixed language you already know (Giant) -> any other language
    if (g.languages && g.dup?.languages) {
      const known = new Set([...(st.languages || []), 'Common', ...L.map((x) => x.name)]);
      const fx = (g.languages.fixed || []).map((x) => langName(db, x));
      const have = fx.filter((n) => known.has(n));
      g = { ...g, languages: { ...g.languages, fixed: fx.filter((n) => !known.has(n)), choose: (g.languages.choose || 0) + have.length, what: have.length ? `ภาษาอื่น (รู้ ${have.join(', ')} อยู่แล้ว)` : undefined } };
    }
    // Fractured, Mask of Civility: an Artisan's Tools or a language (feature choice decides which)
    if (g.toolOrLanguage) {
      const v = row.lv.fc?.fracturedMask?.[0];
      if (v === "Artisan's Tools") TC.push({ id: `${pre}|mask`, label, what: "Artisan's Tools", count: 1, options: toolsOfType(db, 'AT'), ...place });
      if (v === 'Language') addLangs(`${pre}|mask`, label, { fixed: [], choose: [{ count: 1, options: null, what: 'ภาษาใดก็ได้' }] }, place);
    }
    if (g.languages) addLangs(pre, label, { fixed: (g.languages.fixed || []).map((x) => langName(db, x)), choose: g.languages.choose ? [{ count: g.languages.choose, def: g.languages.def, options: g.languages.from || null, what: g.languages.what || (g.languages.from ? g.languages.from.join(' หรือ ') : 'ภาษาใดก็ได้') }] : [] }, place);
    if (g.skills?.orLanguage) {
      const total = g.skills.choose || 1; const used = (row.lv.subSkills || []).length;
      LC.push({ id: `${pre}|or`, label, what: 'ภาษาใดก็ได้ (แทน Skill)', count: Math.max(0, total - used), options: allLangs, shared: { total, other: used, what: ' Skill หรือภาษา' }, ...place });
    }
    if (g.proficiencies?.length) {
      out.subclassProfs.push({ cls: row.clsName, sub, items: g.proficiencies, row: row.index }); addProfText(out, g.proficiencies);
    }
  }
  // picks: keep only ones still in the options (source changed), no more than the count; C05 swap starts on the book tool
  const resolve = (cs, picks, list, kind) => {
    for (const c of cs) {
      c.picked = [...new Set((picks?.[c.id] ?? c.def ?? []).filter((n) => c.options.includes(n)))].slice(0, Math.max(0, c.count));
      for (const n of c.picked) list.push({ name: n, from: c.label, id: c.id, owner: c.owner, row: c.row, slot: c.slot });
      if (c.picked.length < c.count) out.issues.push(c.shared ? `${c.label}: ยังเลือก${c.shared.what}ไม่ครบ (${c.shared.other + c.picked.length}/${c.shared.total})` : `${c.label}: ยังเลือก${kind}ไม่ครบ (${c.picked.length}/${c.count})`);
    }
  };
  resolve(TC, st.tools, T, ' Tool ');
  resolve(LC, st.langs, L, 'ภาษา');
  // duplicates: a picked one must change (issue); two fixed ones -> the DM decides (warning)
  const dupes = (list, kind) => {
    const by = {};
    for (const x of list) (by[norm(x.name)] = by[norm(x.name)] || []).push(x);
    for (const xs of Object.values(by)) {
      if (xs.length < 2) continue;
      const txt = `${kind} ${xs[0].name} ซ้ำกัน (${xs.map((x) => x.from).join(', ')})`;
      if (xs.some((x) => x.id)) out.issues.push(`${txt} ให้เปลี่ยนตัวที่เลือกเองเป็น${kind === 'ภาษา' ? "ภาษา" : ` ${kind} `}อื่น`);
      else out.warnings.push(`${txt} ทั้งสองที่ให้มาเอง กฎ 2024 ไม่ให้เลือก ${kind} อื่นแทน ได้ครั้งเดียว`);
    }
  };
  dupes(T, 'Tool');
  dupes([{ name: 'Common', from: 'ภาษาพื้นฐาน' }, ...(st.languages || []).filter(Boolean).map((n) => ({ name: n, from: 'ภาษาที่เลือกในหน้า Species', id: 'base' })), ...L], 'ภาษา');
}
// Things another source already gives (picker rows show them disabled)
export function toolTaken(d, id) {
  const m = new Map();
  for (const t of d.tools) if (t.id !== id && !m.has(t.name)) m.set(t.name, t.from);
  return m;
}
export function langTaken(st, d, id) {
  const m = new Map([['Common', 'ทุกคนรู้']]);
  for (const n of (st.languages || []).filter(Boolean)) if (!m.has(n)) m.set(n, 'ภาษาที่เลือกในหน้า Species');
  for (const t of d.extraLanguages) if (t.id !== id && !m.has(t.name)) m.set(t.name, t.from);
  return m;
}
// Forget tool / language picks whose id starts with `prefix` (when their source changes)
export function clearPicks(st, prefix) {
  for (const k of ['tools', 'langs']) for (const id of Object.keys(st[k] || {})) if (id.startsWith(prefix)) delete st[k][id];
}

// Weapons that have a mastery property (PHB'24 weapons; the Staff focus copies and Psychic Blade are left out)
export function masteryWeapons(db) {
  if (!db._mastery) db._mastery = db.items.filter((i) => (i.source === 'XPHB' || (i.source === 'XDMG' && ['Revolver', 'Hunting Rifle', 'Shotgun'].includes(i.name))) && i.weaponCategory && ['M', 'R'].includes(String(i.type || '').split('|')[0]) && i.mastery?.length && i.mastery.every((m) => typeof m === 'string'))
    .map((i) => ({ name: i.name, mastery: i.mastery.map((m) => m.split('|')[0]).join('/'), category: i.weaponCategory, ranged: String(i.type).startsWith('R'),
      props: (i.property || []).map((p) => String(typeof p === 'string' ? p : p.uid).split('|')[0]) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return db._mastery;
}
const WPROP = { finesse: 'F', light: 'L', heavy: 'H', reach: 'R', thrown: 'T', versatile: 'V', 'two-handed': '2H', ammunition: 'A', loading: 'LD' };
// Weapon proficiency test from every class (first: startingProficiencies, later: multiclassing), weapon feats and subclass lines
function weaponProfTest(db, out) {
  const rules = [];
  const add = (s) => {
    const t = String(s); const cat = /\bmartial\b/i.test(t) ? 'martial' : /\bsimple\b/i.test(t) ? 'simple' : null;
    const filt = t.match(/property=([a-z;-]+)/i);
    if (filt && cat) { const ps = filt[1].split(';').map((p) => WPROP[p.toLowerCase()]).filter(Boolean); rules.push((w) => w.category === cat && w.props.some((p) => ps.includes(p))); return; }
    if (cat && /^(simple|martial)( weapons?)?$/i.test(t.trim())) { rules.push((w) => w.category === cat); return; }
    const nm = norm(untag(t)); rules.push((w) => norm(w.name) === nm || norm(w.name) + 's' === nm);
  };
  out.classOrder.forEach((c, i) => {
    const cls = getClass(db, c);
    const sp = i === 0 ? cls.startingProficiencies : cls.multiclassing?.proficienciesGained;
    for (const w of sp?.weapons || []) add(typeof w === 'string' ? w : w.proficiency || '');
  });
  for (const f of out.feats) for (const o of f.data?.weaponProficiencies || []) for (const [k, v] of Object.entries(o)) if (v === true) add(k);
  for (const p of out.subclassProfs || []) for (const x of p.items) add(x);
  for (const r of out.levelRows) for (const x of ORDER_PROFS[r.lv.order] || []) add(x);
  return (w) => rules.some((r) => r(w));
}
// Weapon Mastery: count = the larger count of the mastery classes at their levels (PHB is silent on multiclass);
// levels[i].mastery holds the weapons picked at the level that adds masteries.
function deriveMastery(db, st, out) {
  const ms = out.classOrder.filter((c) => getClass(db, c)?.itemMasteriesProgression);
  // itemMasteriesProgression holds running totals ({1:2, 4:3, 10:4}): take the value of the highest level reached
  const at = (prog, lvl) => Object.entries(prog).filter(([k]) => +k <= lvl).sort((a, b) => b[0] - a[0])[0]?.[1] || 0;
  const total = (upto) => Math.max(0, ...ms.map((c) => at(getClass(db, c).itemMasteriesProgression, out.levelRows.filter((r) => r.clsName === c && r.charLevel <= upto).length)));
  const perRow = {};
  for (const row of out.levelRows) { const n = total(row.charLevel) - total(row.charLevel - 1); if (n > 0) perRow[row.index] = n; }
  const options = masteryWeapons(db).filter(weaponProfTest(db, out));
  const chosen = out.levelRows.flatMap((r) => (perRow[r.index] ? r.lv.mastery || [] : []));
  out.mastery = { count: total(Infinity), chosen, options, multi: ms.length > 1, perRow, classes: ms };
  if (ms.length > 1) out.warnings.push(`Weapon Mastery จาก ${ms.join(' และ ')}: ตัวสร้างใช้จำนวนที่มากกว่า (${out.mastery.count}) และอาวุธที่ถนัดจากทุก Class (PHB ไม่ได้ระบุกรณี Multiclass) DM ตรวจ`);
  const seen = new Set();
  for (const n of chosen) {
    if (!options.some((w) => w.name === n)) out.issues.push(`Weapon Mastery ${n}: ไม่ได้ถนัดอาวุธนี้ ให้เลือกอาวุธอื่น`);
    if (seen.has(n)) out.issues.push(`Weapon Mastery ${n} เลือกซ้ำ ให้เลือกอาวุธอื่น`);
    seen.add(n);
  }
}
// "Weapon Mastery: Longsword (Sap), Handaxe (Vex)" (sheet I53 and the summary)
export function masteryLine(db, d) {
  if (!d.mastery?.chosen.length) return '';
  return 'Weapon Mastery: ' + d.mastery.chosen.map((n) => `${n} (${masteryWeapons(db).find((w) => w.name === n)?.mastery || '?'})`).join(', ');
}

// ---------- spells the character already has (grant pickers disable these) ----------
// Cantrips from anywhere; leveled spells picked in other grants; for spellbook grants, the class spellbook too.
// Spells a feature always gives (always prepared), by name -> where from.
// same: the class's own always-prepared spells (preparing them again for that class only wastes a slot: the picker blocks them);
// other: always-prepared or innate leveled spells from feats, species, options or another class (allowed, the picker says so).
// Skill check bonuses from a class feature (not proficiency): 2024 Druid Primal Order: Magician (Arcana, Nature)
// and Cleric Divine Order: Thaumaturge (Arcana, Religion) add the Wisdom modifier, minimum +1.
export function skillExtra(d, name) {
  let b = 0;
  for (const row of d.levelRows) {
    if (row.classLevel !== 1) continue;
    const o = row.lv.order;
    if ((row.clsName === 'Druid' && o === 'Magician' && (name === 'Arcana' || name === 'Nature'))
      || (row.clsName === 'Cleric' && o === 'Thaumaturge' && (name === 'Arcana' || name === 'Religion'))) b += Math.max(1, d.ab.wis.mod);
  }
  // subclass features that add an ability modifier to a check all the time (not while a feature is active)
  const ab = SKILLS.find((s) => s.name === name)?.ab, mod = (k, min) => Math.max(min, d.ab[k].mod), is = (c, sheet, lvl) => (d.classLevels?.[c] || 0) >= lvl && d.subclasses?.[c]?._camp?.sheet === sheet;
  const picks = (c, pick) => d.levelRows.some((r) => r.clsName === c && pick(r.lv));
  if (ab === 'dex' && is('Barbarian', 'Lightning Vessel', 10)) b += mod('con', 1);
  if (ab === 'cha' && is('Ranger', 'Fey Wanderer', 3)) b += mod('wis', 1);
  if (name === 'Persuasion' && is('Fighter', 'Samurai', 7)) b += mod('wis', 0);
  if (['Athletics', 'Perception', 'Survival'].includes(name) && is('Paladin', 'Eldritch Hunt', 3)) b += mod('cha', 0);
  if (['Investigation', 'Insight'].includes(name) && is('Paladin', 'Castigation', 7)) b += mod('cha', 1);
  if (['Medicine', 'Survival'].includes(name) && is('Wizard', 'Osteomancer', 3)) b += mod('int', 1);
  if (is('Wizard', 'Enchanter', 3) && picks('Wizard', (l) => (l.subSkills || (l.saidSkill ? [l.saidSkill] : [])).map(skillName).includes(name))) b += mod('int', 1);
  if (is('Druid', 'City', 3) && picks('Druid', (l) => l.fc?.streetSavvy?.[0] === name)) b += mod('wis', 1);
  if (name === 'Athletics' && is('Druid', 'Symbiosis', 3) && picks('Druid', (l) => l.fc?.graftedPower?.[0] === 'Bear Back')) b += mod('wis', 0);
  return b;
}
/** AC bonuses that count with what is worn (heavy: wearing Heavy armor) */
function flatAc(list, heavy = false) { const on = (list || []).filter((x) => (heavy ? !x.noHeavy : !x.heavyOnly)); return { n: on.reduce((a, x) => a + x.n, 0), names: on.map((x) => x.label) }; }
/** best AC with the armor worn. armor = { ac (with DEX), heavy, name } or null; shield = bonus of the shield; armorBonus = Defense */
export function wornAC(d, { armor = null, shield = 0, armorBonus = 0 } = {}) {
  const opts = d.acOptions.filter((o) => !(shield && o.noShield) && !(armor && o.noArmor)).map((o) => ({ ac: o.ac, note: o.label }));
  if (armor) { const f = flatAc(d.acFlat, armor.heavy); opts.push({ ac: armor.ac + armorBonus + f.n, note: [armor.name, ...(armorBonus ? ['Defense'] : []), ...f.names].join(' + ') }); }
  const best = opts.reduce((a, b) => (b.ac >= a.ac ? b : a), { ac: 0, note: '' });
  return shield ? { ac: best.ac + shield, note: `${best.note} + Shield (+${shield})` } : best;
}
/** what a class or feat adds to Initiative besides DEX, and Advantage on it (the sheet works this out itself) */
export function initiative(d) {
  const lv = (c) => d.classLevels?.[c] || 0, sub = (c) => d.subclasses?.[c]?._camp?.sheet, parts = [], add = (n, v) => { if (v) parts.push([n, v]); };
  if (d.feats.some((f) => norm(f.name) === 'alert')) add('Alert', d.pb); else if (/^Lepori/.test(d.race?._camp?.sheet || '')) add('Hare-Trigger', d.pb);
  if (lv('Ranger') >= 3 && sub('Ranger') === 'Gloom Stalker') add('Gloom Stalker', d.ab.wis.mod);
  if (lv('Rogue') >= 3 && sub('Rogue') === 'Swashbuckler') add('Swashbuckler', d.ab.cha.mod);
  if (lv('Sorcerer') >= 3 && sub('Sorcerer') === 'Haunted') add('Haunted', d.ab.cha.mod);
  if (lv('Wizard') >= 3 && ['War Magic', 'Chronurgy'].includes(sub('Wizard'))) add(sub('Wizard'), d.ab.int.mod);
  if (lv('Paladin') >= 7 && sub('Paladin') === 'Watchers') add('Aura of the Sentinel', d.pb);
  if (lv('Barbarian') >= 10 && sub('Barbarian') === 'Lightning Vessel') add('Lightning Reflexes', Math.max(1, d.ab.con.mod));
  const adv = lv('Barbarian') >= 7 || (sub('Fighter') && ['Champion', 'Nightwatcher'].includes(sub('Fighter'))) || sub('Rogue') === 'Assassin' || (lv('Rogue') >= 13 && sub('Rogue') === 'Scout') || (lv('Warlock') >= 10 && sub('Warlock') === 'Future You') || (lv('Warlock') >= 6 && sub('Warlock') === 'Parasite');
  return { total: d.ab.dex.mod + parts.reduce((n, [, v]) => n + v, 0), parts, adv: !!adv };
}
// World of Warcraft optional features (featurechoices: replaces): is the PHB'24 feature replaced, which Pet Specialization
function replacedByOption(st, cls, feature) { return replacedFeatures(st).has(`${cls}|${feature}`); }
function petSpec(st) { for (const lv of st.levels || []) if (lv.cls === 'Ranger' && lv.fc?.wowPet?.[0]) return lv.fc.wowPet[0]; return null; }
export function alwaysPrepared(db, d, cls) {
  const same = new Map(); const other = new Map();
  for (const g of d.grants) {
    if (g.kind !== 'prepared' && g.kind !== 'innate') continue;
    for (const n of g.picked || []) {
      if (!(db.spellByName.get(norm(n))?.level > 0)) continue;
      if (g.kind === 'prepared' && g.owner === cls) { if (!same.has(n)) same.set(n, g.label); } else if (!other.has(n)) other.set(n, g.label);
    }
  }
  return { same, other };
}
export function grantTaken(db, d, g) {
  const taken = new Map();
  const add = (n, from) => { if (!taken.has(n)) taken.set(n, from); };
  const lvl = (n) => db.spellByName.get(norm(n))?.level;
  for (const c of d.spellcasting) {
    for (const n of c.chosen.cantrips) add(n, `Cantrip ของ ${c.cls}`);
    if (g.toBook && c.cls === g.owner) for (const n of c.chosen.book) add(n, `ตำราเวท ${c.cls}`);
  }
  for (const x of d.grants) {
    if (x.id === g.id) continue;
    for (const n of x.picked || []) if (lvl(n) === 0 || !x.fixed || g.toBook) add(n, x.label);
  }
  return taken;
}

// ---------- prerequisites ----------
const untag = (t) => String(t ?? '').replace(/\{@\w+ ([^|}]+)[^}]*\}/g, '$1');
const title = (t) => String(t).replace(/(^|[\s(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
// Readable judgement of a 5eTools `prerequisite` array (alternatives, any one is enough).
// ctx = {charLevel, cls, classLevel, slot}. Feats use their slot level; invocations the final level of the class.
// Returns {ok, text, unknown: [parts the program cannot judge = DM checks], why: failing parts}
export function checkPrereq(db, st, d, prerequisite, ctx = {}) {
  const alts = [].concat(prerequisite || []).filter((p) => p && typeof p === 'object');
  if (!alts.length) return { ok: true, text: '', unknown: [], why: '' };
  const charLevel = ctx.charLevel ?? d.level;
  const classLevelOf = (name) => (ctx.cls && norm(name) === norm(ctx.cls) && ctx.classLevel != null ? ctx.classLevel
    : d.levelRows.filter((r) => norm(r.clsName) === norm(name) && r.charLevel <= charLevel).length);
  const ab = ctx.cls ? d.ab : abilitiesBefore(db, st, d, charLevel);
  const otherFeats = d.feats.filter((f) => !ctx.slot || f.slot !== ctx.slot);
  const optNames = d.levelRows.flatMap((r) => Object.values(r.lv.options || {}).flat()).map((x) => norm(String(x).split(': ').slice(1).join(': ') || x));
  const knownSpells = () => new Set([...d.spellcasting.flatMap((c) => [...c.chosen.cantrips, ...c.chosen.book, ...c.chosen.prepared]), ...d.grants.flatMap((g) => g.picked || [])].map(norm));
  const features = () => {
    const n = new Set();
    for (const r of d.levelRows) {
      if (r.charLevel > charLevel) continue;
      for (const f of classFeaturesAt(db, r.cls, r.classLevel)) n.add(norm(f.ref.split('|')[0]));
      const sc = r.lv.subclass ? getSubclass(db, r.clsName, r.lv.subclass) : d.subclasses[r.clsName];
      for (const f of subclassFeaturesAt(db, sc, r.classLevel)) n.add(norm(f.ref.split('|')[0]));
    }
    for (const e of d.race?.entries || []) if (e?.name) n.add(norm(e.name));
    for (const f of otherFeats) n.add(norm(f.name));
    return n;
  };
  const raceNames = [d.race?.name, d.race?._camp?.race, d.race?._camp?.display, d.race?._subName, d.race?._versionName].filter(Boolean).map(norm);
  const raceSheet = d.race?._camp?.sheet || '';
  const part = (k, v) => {
    switch (k) {
      case 'level': {
        if (typeof v === 'number') return ctx.cls ? { text: `${ctx.cls} Level ${v}`, ok: classLevelOf(ctx.cls) >= v } : { text: `Level ${v}`, ok: charLevel >= v };
        if (!v.class) return { text: `Level ${v.level}`, ok: charLevel >= v.level };
        const out = { text: `${v.class.name} Level ${v.level}`, ok: classLevelOf(v.class.name) >= v.level };
        if (v.subclass) { out.text += ` (${v.subclass.name})`; out.ok = out.ok && norm(d.subclasses[v.class.name]?.name || '').includes(norm(v.subclass.name)); }
        return out;
      }
      case 'ability': {
        const alts2 = [].concat(v);
        return { text: alts2.map((o) => Object.entries(o).map(([a, n]) => `${ABIL_SHORT[a] || a} ${n}`).join(' และ ')).join(' หรือ '), ok: alts2.some((o) => Object.entries(o).every(([a, n]) => (ab[a]?.total || 0) >= n)) };
      }
      case 'feat': return { text: 'Feat ' + v.map((x) => title(String(x).split('|')[2] || String(x).split('|')[0])).join(' หรือ '), ok: v.some((x) => { const nm = norm(String(x).split('|')[0].split(';')[0].replace(/\(.*\)/, ''));
        const form = norm(/\(([^)]+)\)/.exec(String(x))?.[1] || ''), picked = (f) => [].concat(f.choices?.x?.version || []).filter(Boolean); // Strike of the Giants (Fire Strike): that form only, once one is chosen
        return otherFeats.some((f) => norm(f.name) === nm && (!form || !picked(f).length || picked(f).some((v) => norm(v) === form))); }) };
      case 'race': {
        // "a Small race" (Squat Nimbleness): the species' size, or the size picked when it may be Small or Medium
        const sizes = st.species?.size ? [st.species.size] : d.race?.size || [];
        const small = (r) => /^small race$/i.test(r.name) && sizes.length > 0 && sizes.every((z) => z === 'S');
        const special = v.filter((r) => r.displayEntry && !/@race/.test(r.displayEntry) && !/^small race$/i.test(r.name));
        const ok = v.some(small) || v.some((r) => (raceNames.includes(norm(r.name)) || new RegExp(`\\b${String(r.name).replace(/[^\w ]/g, '.')}\\b`, 'i').test(raceSheet))
          && (!r.subrace || raceNames.concat(norm(raceSheet)).some((x) => x.includes(norm(r.subrace)))));
        return { text: 'Species ' + v.map((r) => untag(r.displayEntry) || title(r.name + (r.subrace ? ` (${r.subrace})` : ''))).join(' หรือ '), ok: ok ? true : special.length ? null : false };
      }
      case 'background': return { text: 'Background ' + v.map((b) => b.name).join(' หรือ '), ok: v.some((b) => [d.bg?.name, d.bg?._camp?.display].map(norm).includes(norm(b.name))) };
      case 'feature': { const n = features(); return { text: v.join(' หรือ '), ok: v.some((x) => n.has(norm(x))) }; }
      case 'spellcasting': case 'spellcasting2020': case 'spellcastingFeature': case 'spellcastingPrepared':
        return { text: k === 'spellcasting' ? 'ร่าย Spell ได้อย่างน้อย 1 อย่าง' : 'มี Spellcasting หรือ Pact Magic', ok: d.spellcasting.length > 0 || (k === 'spellcasting' && d.grants.some((g) => g.picked?.length)) };
      case 'proficiency': {
        const armor = new Set([...d.armorProf.map(norm), ...d.feats.flatMap((f) => (f.data?.armorProficiencies || []).flatMap((x) => Object.keys(x))).map(norm)]);
        const weapons = d.weaponProf.map(norm);
        const one = (p) => Object.entries(p).map(([t, x]) => {
          const xs = [].concat(x);
          if (t === 'armor') return { text: `ใช้เกราะ ${xs.join('/')} เป็น`, ok: xs.some((a) => [...armor].some((h) => h.includes(norm(a)))) };
          if (t === 'weapon' || t === 'weaponGroup') return { text: `ใช้อาวุธ ${xs.join('/')} เป็น`, ok: xs.some((w) => weapons.some((h) => h.includes(norm(w)))) };
          if (t === 'skill') return { text: `Skill ${xs.map(title).join('/')}`, ok: xs.some((s2) => d.skills[skillName(s2)]?.prof) };
          if (t === 'tool' && d.tools) return { text: `Tool ${xs.map(title).join('/')}`, ok: xs.some((tl) => d.tools.some((y) => norm(y.name) === norm(tl))) };
          return { text: `${t} ${xs.map(title).join('/')}`, ok: null };
        });
        const rs = v.map((p) => one(p));
        const okAny = rs.some((r) => r.every((x) => x.ok === true)) ? true : rs.some((r) => r.every((x) => x.ok !== false)) ? null : false;
        return { text: rs.map((r) => r.map((x) => x.text).join(' และ ')).join(' หรือ '), ok: okAny };
      }
      case 'optionalfeature': return { text: v.map((x) => { const nm = String(x).split('|')[0]; return db.optionalfeatures.find((o) => norm(o.name) === norm(nm))?.name || title(nm); }).join(' หรือ '), ok: v.some((x) => optNames.includes(norm(String(x).split('|')[0]))) };
      case 'pact': return { text: `Pact of the ${v}`, ok: optNames.includes(norm(`Pact of the ${v}`)) };
      case 'patron': return { text: `Patron ${v}`, ok: Object.values(d.subclasses).some((sc) => sc && (norm(sc.name) === norm(v) || norm(sc.name).includes(norm(String(v).replace(/^the /i, ''))))) };
      case 'spell': {
        const ks = knownSpells();
        return { text: 'รู้ Spell ' + v.map((x) => (typeof x === 'string' ? title(x.split('#')[0].split('|')[0]) : untag(x.entrySummary || x.entry || x.choose))).join(' หรือ '),
          ok: v.some((x) => (typeof x === 'string' ? ks.has(norm(x.split('#')[0].split('|')[0])) : typeof x.choose === 'string' && spellFilter(db, x.choose).some((sp) => ks.has(norm(sp.name)) && (!/damage/i.test(x.entry || '') || sp.damageInflict?.length)))) };
      }
      case 'exclusiveFeatCategory': return { text: `ห้ามมี Feat หมวด ${v.join('/')} อื่นอยู่แล้ว`, ok: !otherFeats.some((f) => [].concat(f.data?.category || []).some((c) => v.includes(c))) };
      case 'featCategory': return { text: `มี Feat หมวด ${v.join('/')}`, ok: otherFeats.some((f) => [].concat(f.data?.category || []).some((c) => v.includes(c))) };
      case 'campaign': return { text: `แคมเปญ/โลก ${v.join(' หรือ ')}`, ok: null };
      case 'item': return { text: `ไอเท็ม: ${v.map(untag).join(' หรือ ')}`, ok: null };
      case 'other': return { text: untag(v), ok: null };
      case 'otherSummary': return { text: untag(v.entrySummary || v.entry), ok: null };
      case 'note': return null;
      default: return { text: `${k}: ${untag(typeof v === 'string' ? v : JSON.stringify(v).replace(/[{}"[\]]/g, ' '))}`, ok: null };
    }
  };
  const res = alts.map((p) => Object.entries(p).map(([k, v]) => part(k, v)).filter(Boolean));
  const passes = res.filter((r) => r.every((x) => x.ok !== false));
  const ok = passes.length > 0;
  const best = passes.find((r) => r.every((x) => x.ok === true)) || passes[0];
  const texts = [...new Set(res.map((r) => r.map((x) => x.text).join(', ')))];
  return {
    ok, text: texts.join(' หรือ '),
    unknown: best ? best.filter((x) => x.ok === null).map((x) => x.text) : [],
    why: ok ? '' : [...new Set(res.map((r) => r.filter((x) => x.ok === false).map((x) => x.text).join(', ')))].join(' หรือ '),
  };
}

// ---------- campaign-specific checks (the GM can add rows here) ----------
// level: 'issue' (must fix) or 'warning' (DM checks). test(d) returns true when the rule is broken.
const isDwarf = (d) => /dwarf|duergar/i.test([d.race?.name, d.race?._camp?.race, d.race?._camp?.sheet].join(' '));
const hasOpt = (d, name) => d.levelRows.some((r) => Object.values(r.lv.options || {}).flat().some((x) => norm(String(x).split(': ').slice(1).join(': ')) === norm(name)));
export const CAMPAIGN_RULES = [
  { id: 'Battlerager', level: 'issue', test: (d) => d.subclasses.Barbarian?._camp?.shortName === 'Battlerager' && !isDwarf(d),
    text: 'Path of the Battlerager ต้องเป็น Species เผ่า Dwarf' },
  { id: 'C03', level: 'warning', test: (d) => d.subclasses.Warlock?._camp?.shortName === 'Hexblade' && hasOpt(d, 'Pact of the Blade'),
    text: 'Hexblade คู่กับ Pact of the Blade: DM ตรวจตามกฎแคมเปญ C03' },
  // C02 (7 ธ.ค. 2026): Feat ของ Custom Lineage ต้องไม่เพิ่ม Ability Score
  { id: 'C02-lineage-asi', level: 'issue', test: (d, st, db) => d.race?._camp?.race === 'Custom Lineage' && !!st.species?.choices?.feat
      && !!(getFeat(db, st.species.choices.feat)?.ability || []).length,
    text: 'Custom Lineage: Feat ที่เพิ่ม Ability Score เลือกไม่ได้ (กฎแคมเปญ C02)' },
];
function campaignChecks(db, st, out) {
  for (const r of CAMPAIGN_RULES) if (r.test(out, st, db)) (r.level === 'issue' ? out.issues : out.warnings).push(r.text);
  // subclasses flagged in the campaign list (existing ⚠️ flag)
  for (const [c, sc] of Object.entries(out.subclasses)) if (sc?._camp?.warn) out.warnings.push(`${c}: ${sc._camp.name} เป็น Subclass ที่ DM ตรวจละเอียดเป็นพิเศษ`);
}

export { progAt, ORDERS, EXPERTISE };
