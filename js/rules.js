// Character rules engine: takes the saved choices and works out everything the
// summary and the sheet need. All numbers come from the loaded 5eTools data.
import { norm, key, clone, expandVersions, spellFilter, findSpell } from './data.js';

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
  Rogue: { 1: { count: 2 } }, Bard: { 2: { count: 2 } }, Ranger: { 2: { count: 1 } },
  Wizard: { 2: { count: 1, from: ['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion'] } },
};
const ORDERS = {
  Cleric: { name: 'Divine Order', options: ['Protector', 'Thaumaturge'], cantripBonus: 'Thaumaturge', cell: 'C24' },
  Druid: { name: 'Primal Order', options: ['Magician', 'Warden'], cantripBonus: 'Magician', cell: 'C25' },
};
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

// ---------- class progression helpers ----------
const progAt = (prog, lvl) => {
  if (!prog) return 0;
  if (Array.isArray(prog)) return prog[Math.min(lvl, prog.length) - 1] || 0;
  let v = 0; for (const [k, n] of Object.entries(prog)) if (+k <= lvl) v += n; return v;
};
export function classFeaturesAt(db, cls, lvl) {
  const out = [];
  for (const ref of cls.classFeatures || []) {
    const s = typeof ref === 'string' ? ref : ref.classFeature;
    const l = +s.split('|')[3];
    if (l === lvl) out.push({ ref: s, gainSubclass: !!ref.gainSubclassFeature, data: db.getClassFeature(s) });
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
  return (cls.classFeatures || []).some((r) => { const s = typeof r === 'string' ? r : r.classFeature; const [n, , , l] = s.split('|'); return n === 'Ability Score Improvement' && +l === lvl; });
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
const PACT = { 1: [1, 1], 2: [2, 1], 3: [2, 2], 4: [2, 2], 5: [2, 3], 6: [2, 3], 7: [2, 4], 8: [2, 4], 9: [2, 5], 10: [2, 5] };

// ---------- additionalSpells (species, feats, subclasses) ----------
// Returns the spell grants unlocked at `lvl`. Each grant: {id, fixed:[names], choose:[{filter,count}], prepared, label}
export function grantsFrom(additionalSpells, lvl, idPrefix, optionName) {
  if (!additionalSpells?.length) return { options: [], grants: [] };
  const named = additionalSpells.filter((o) => o.name);
  const options = named.map((o) => o.name);
  let pick = additionalSpells;
  if (named.length > 1) {
    const sel = named.find((o) => optionName && (norm(optionName).includes(norm(o.name)) || norm(o.name).includes(norm(optionName))));
    pick = sel ? [sel] : [];
  }
  const grants = [];
  pick.forEach((opt, oi) => {
    for (const kind of ['known', 'prepared', 'innate', 'expanded']) {
      const block = opt[kind]; if (!block) continue;
      for (const [lk, val] of Object.entries(block)) {
        const l = lk === '_' ? 1 : parseInt(lk, 10);
        if (!(l <= lvl)) continue;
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
  const out = { issues: [], level: st.levels.length, classOrder: [], classLevels: {}, levelRows: [], feats: [], spellcasting: [] };
  const race = getRace(db, st);
  const bg = getBackground(db, st);
  out.race = race; out.bg = bg;

  // ability scores
  const ab = {};
  for (const a of ABIL) ab[a] = { base: +st.base[a] || 0, bg: 0, asi: 0, feat: 0 };
  for (const [a, v] of Object.entries(st.background.asi || {})) if (ab[a]) ab[a].bg += +v || 0;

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

  // feats from all places
  const feats = [];
  if (bg) {
    const opts = bgFeatOptions(db, bg);
    const fixed = opts.length === 1 && opts[0].fixed ? opts[0].fixed : null;
    if (fixed) feats.push({ ...fixed, from: 'Background', choices: st.background.featChoices || {}, slot: 'bg' });
    else if (st.background.feat) feats.push({ ...st.background.feat, from: 'Background', choices: st.background.featChoices || {}, slot: 'bg', chosen: true });
  }
  if (st.species.choices?.feat) feats.push({ ...st.species.choices.feat, from: 'Species', choices: st.species.choices.featChoices || {}, slot: 'species' });
  for (const row of out.levelRows) {
    if (row.lv.fightingStyle) feats.push({ ...row.lv.fightingStyle, from: `${row.clsName} ${row.classLevel}`, fs: true, choices: {}, slot: `FS${row.charLevel}` });
    const a = row.lv.asi;
    if (!a) continue;
    if (a.mode === 'feat' && a.feat) feats.push({ ...a.feat, from: `${row.clsName} ${row.classLevel}`, choices: a.featChoices || {}, slot: `L${row.charLevel}` });
    if (a.mode === 'asi') for (const [k, v] of Object.entries(a.ab || {})) if (ab[k]) ab[k].asi += +v || 0;
  }
  for (const f of feats) {
    const fd = getFeat(db, f);
    f.data = fd;
    if (fd?.ability) {
      for (const abl of fd.ability) {
        for (const [k, v] of Object.entries(abl)) if (ab[k] && typeof v === 'number') ab[k].feat += v;
        if (abl.choose) {
          const pick = f.choices.ability;
          if (pick && ab[pick]) ab[pick].feat += abl.choose.amount || 1;
        }
      }
    }
  }
  out.feats = feats;
  for (const a of ABIL) {
    const t = ab[a];
    t.total = Math.min(20, t.base + t.bg + t.asi + t.feat);
    t.mod = mod(t.total);
  }
  out.ab = ab;
  out.pb = pbFor(Math.max(1, out.level));

  // HP
  const sp = race?._camp;
  const conMod = ab.con.mod;
  const hpRows = [];
  let hp = 0;
  const speciesHp = sp && /^\d+$/.test(sp.bonusHp) ? +sp.bonusHp : 0;
  const tough = feats.some((f) => norm(f.name) === 'tough');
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
    const val = Math.max(1, die + conMod) + bonus;
    hp += val;
    hpRows.push({ charLevel: i + 1, cls: row.clsName, classLevel: row.classLevel, die: `${i === 0 ? 'd' + faces + ' (เต็ม)' : 'd' + faces + ' (เฉลี่ย)'}`, dieVal: die, con: conMod, bonus, bonusNotes, val });
  });
  out.hp = { total: hp, rows: hpRows };

  // proficiencies
  const first = out.levelRows[0]?.cls;
  out.saves = new Set((first?.proficiency || []));
  // feats that give a saving throw of the chosen ability (Resilient)
  for (const f of out.feats) if (f.data?.savingThrowProficiencies?.some((x) => x.choose) && f.choices?.ability) out.saves.add(f.choices.ability);
  const armor = new Set(); const weapons = new Set(); const tools = new Set();
  const addProf = (sp) => {
    (sp?.armor || []).forEach((a) => armor.add(typeof a === 'string' ? a.replace(/\{@item ([^|}]+).*\}/, '$1') : a.proficiency || ''));
    (sp?.weapons || []).forEach((w) => weapons.add(typeof w === 'string' ? w.replace(/\{@item ([^|}]+).*\}/, '$1') : w.proficiency || ''));
    (sp?.tools || []).forEach((t) => tools.add(typeof t === 'string' ? t : ''));
  };
  out.classOrder.forEach((c, i) => {
    const cls = getClass(db, c);
    addProf(i === 0 ? cls.startingProficiencies : cls.multiclassing?.proficienciesGained);
  });
  out.armorProf = [...armor].filter(Boolean); out.weaponProf = [...weapons].filter(Boolean); out.toolProf = [...tools].filter(Boolean);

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
  const featPath = (f) => (f.slot === 'bg' ? 'background.featChoices' : f.slot === 'species' ? 'species.choices.featChoices' : `levels.${+f.slot.slice(1) - 1}.asi.featChoices`);
  for (const f of feats) for (const s of fixedFeatSkills(f.data)) addSkill(s, f.name, `feat:${f.slot}`);
  for (const f of feats) if (!f.fs) for (const s of f.choices?.skills || []) addSkill(s, f.name, `${featPath(f)}.skills`);
  for (const row of out.levelRows) for (const s of row.lv.skills || []) addSkill(s, row.clsName, `levels.${row.index}.skills`);
  for (const row of out.levelRows) for (const s of row.lv.expertise || []) { if (skills[s]) skills[s].exp = true; else out.issues.push(`Expertise ใน ${s} ต้องมี proficiency ก่อน`); }
  for (const [n, x] of Object.entries(skills)) if (x.from.length > 1) out.issues.push(`Skill ${n} ซ้ำกัน (${x.from.join(', ')}) ได้ proficiency ซ้ำไม่มีประโยชน์ ให้เปลี่ยนตัวที่เลือกเองเป็น Skill อื่น`);
  out.skills = skills;

  // AC (unarmored options; armor from equipment)
  const acOpts = [{ label: 'ไม่สวมเกราะ', ac: 10 + ab.dex.mod }];
  const parseAc = (s, label) => {
    if (!s || s === '-') return;
    if (/^\+?\d+$/.test(s.trim()) && +s.replace('+', '') <= 5) { acOpts.push({ label: `${label} (+${s.replace('+', '')} จากเกราะ)`, ac: 10 + ab.dex.mod + +s.replace('+', ''), note: 'บวกเพิ่มจาก AC ปกติ' }); return; }
    const m = s.match(/^(\d+)(?:\+(dex|con|wis|cha|int|str))?(?:\+(dex|con|wis|cha|int|str))?$/);
    if (m) acOpts.push({ label, ac: +m[1] + (m[2] ? ab[m[2]].mod : 0) + (m[3] ? ab[m[3]].mod : 0) });
  };
  if (sp) parseAc(sp.natAC, `Natural Armor (${sp.display})`);
  for (const c of out.classOrder) {
    const ci = db.campaign.classInfo.find((x) => x.class === c);
    if (ci) parseAc(ci.altAC, `Unarmored Defense (${c})`);
    const sc = out.subclasses[c];
    if (sc?._camp?.altAC) parseAc(sc._camp.altAC, `${sc._camp.sheet}`);
  }
  out.acOptions = acOpts;
  out.ac = Math.max(...acOpts.map((o) => o.ac));

  // speed
  out.speed = sp?.speed || (race?.speed?.walk ?? race?.speed ?? 30);

  // spellcasting
  deriveSpells(db, st, out);
  // optional features (invocations etc.)
  deriveOptions(db, st, out);
  validate(db, st, out);
  return out;
}

// Background feat options: [{fixed:{name,source,variant}} | {list:'originFeats'|'darkGifts'|'pactFeats'|'blessings'}]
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
    const [nameRaw, source] = k.split('|');
    const name = nameRaw.replace(/;.*/, '').trim();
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
  let casterLevel = 0; let pactLevel = 0;
  const multi = out.classOrder.filter((c) => { const ci = casterInfo(db, getClass(db, c), out.subclasses[c]); return ci && ci.prog !== 'pact'; }).length > 1;
  for (const c of out.classOrder) {
    const cls = getClass(db, c); const sc = out.subclasses[c];
    const lvl = out.classLevels[c];
    const ci = casterInfo(db, cls, sc);
    if (!ci) continue;
    if (ci.prog === 'pact') pactLevel += lvl;
    else if (ci.prog === 'full') casterLevel += lvl;
    else if (ci.prog === '1/2' || ci.prog === 'artificer') casterLevel += multi ? Math.ceil(lvl / 2) : Math.ceil(lvl / 2);
    else if (ci.prog === '1/3') casterLevel += multi ? Math.floor(lvl / 3) : Math.floor(lvl / 3);
    const orderBonus = ORDERS[c] && st.levels.find((l) => l.cls === c && l.order === ORDERS[c].cantripBonus) ? 1 : 0;
    const chosen = { cantrips: [], prepared: [], book: [] };
    for (const row of out.levelRows.filter((r) => r.clsName === c)) for (const k of ['cantrips', 'book']) chosen[k].push(...(row.lv.spells?.[k] || []));
    chosen.prepared = [...(st.prepared?.[c] || [])];
    const entry = {
      cls: c, ability: ci.ability, listClass: ci.listClass, prog: ci.prog, level: lvl,
      maxLevel: maxSpellLevel(ci.prog, lvl),
      cantripsMax: progAt(ci.cantrips, lvl) + orderBonus,
      preparedMax: progAt(ci.prepared, lvl),
      bookMax: ci.book ? ci.book.slice(0, lvl).reduce((a, b) => a + b, 0) : 0,
      chosen,
    };
    out.spellcasting.push(entry);
  }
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
  out.pact = pactLevel ? { count: PACT[Math.min(pactLevel, 10)][0], level: PACT[Math.min(pactLevel, 10)][1] } : null;

  // grants from species, feats, subclasses
  const grants = [];
  const charLvl = out.level || 1;
  if (out.race?.additionalSpells) {
    const r = grantsFrom(out.race.additionalSpells, charLvl, 'species', out.race._versionName || st.species.version || st.species.option);
    r.grants.forEach((g) => grants.push({ ...g, owner: 'Species', label: out.race._camp?.display }));
    if (r.options.length > 1 && !r.grants.length) out.speciesSpellOptions = r.options;
  }
  for (const f of out.feats) {
    if (!f.data?.additionalSpells) continue;
    const r = grantsFrom(f.data.additionalSpells, charLvl, `feat:${f.slot}`, f.choices?.spellOption || f.variant);
    f.spellOptions = r.options.length > 1 ? r.options : null;
    f.spellAbilityChoices = featSpellAbilityChoices(f);
    r.grants.forEach((g) => grants.push({ ...g, owner: 'Feat', label: f.name, slot: f.slot, category: f.data.category }));
  }
  for (const c of out.classOrder) {
    const sc = out.subclasses[c];
    if (!sc?.additionalSpells) continue;
    const r = grantsFrom(sc.additionalSpells, out.classLevels[c], `sub:${c}`, null);
    r.grants.forEach((g) => grants.push({ ...g, owner: c, label: sc._camp.name }));
  }
  const chosenGrants = st.grants || {};
  for (const g of grants) {
    if (g.fixed) g.fixed = g.fixed.map((n) => findSpell(db, n)?.name || n);
    g.picked = g.fixed || chosenGrants[g.id] || [];
    g.options = g.choose ? spellFilter(db, g.choose) : g.from ? g.from.map((x) => findSpell(db, x)).filter(Boolean) : [];
    // Spells added to a spellbook (Wizard subclass features) can't be cantrips: cantrips aren't kept in a spellbook
    const bookOwner = out.spellcasting.find((c) => c.cls === g.owner && c.bookMax);
    if (bookOwner && g.kind === 'known') { g.options = g.options.filter((s) => s.level > 0); g.toBook = true; }
  }
  out.grants = grants;
}

function deriveOptions(db, st, out) {
  out.optionals = [];
  for (const c of out.classOrder) {
    const cls = getClass(db, c); const sc = out.subclasses[c]; const lvl = out.classLevels[c];
    for (const src of [cls, sc]) {
      for (const p of src?.optionalfeatureProgression || []) {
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
  const sp = out.race?._camp;
  if (sp?.chooseVersion && !st.species.version && !sp.options.length) I.push(`Species ${sp.display}: ยังไม่ได้เลือกสาย`);
  if (out.race) {
    const skc = (out.race.skillProficiencies || []).find((x) => x.choose || x.any);
    if (skc && (st.species.choices?.skills || []).length < (skc.choose?.count || skc.any || 1)) I.push('Species: ยังเลือก Skill ไม่ครบ');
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
    if (f.spellAbilityChoices && !f.choices?.spellAbility) I.push(`${f.name}: ยังไม่ได้เลือก Ability ที่ใช้ร่าย Spell`);
    const named = (fd.additionalSpells || []).filter((o) => o.name);
    if (named.length > 1 && !f.variant && !f.choices?.spellOption) I.push(`${f.name}: ยังไม่ได้เลือกรายชื่อ Spell`);
  }
  if (sp?.options?.length && !st.species.option) I.push(`Species ${sp.display}: ยังไม่ได้เลือกตัวเลือกของเผ่า`);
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
  // multiclass prerequisites
  out.levelRows.forEach((row, i) => {
    if (i === 0) return;
    const prevClasses = out.levelRows.slice(0, i).map((r) => r.clsName);
    if (!prevClasses.includes(row.clsName)) {
      for (const c of [...new Set([...prevClasses, row.clsName])]) {
        const ok = meetsPrimary(getClass(db, c), out.ab);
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
      if (s.chosen.prepared.length < s.preparedMax) I.push(`${s.cls}: Spell ที่เตรียมยังไม่ครบ (${s.chosen.prepared.length}/${s.preparedMax}) ไปที่แท็บเตรียม Spell`);
      if (s.chosen.prepared.length > s.preparedMax) I.push(`${s.cls}: เตรียม Spell เกิน (${s.chosen.prepared.length}/${s.preparedMax})`);
    }
  }
  for (const g of out.grants) if (g.choose && (g.picked?.length || 0) < g.count) I.push(`${g.label}: ยังเลือก Spell ไม่ครบ`);
  for (const o of out.optionals) if (o.chosen.length < o.count) I.push(`${o.cls}: ${o.name} ยังเลือกไม่ครบ (${o.chosen.length}/${o.count})`);
  out.levelRows.forEach((row) => {
    const lv = row.lv;
    for (const c of levelChoices(db, st, out, row)) {
      if (c.type === 'skills' && (lv.skills || []).length < c.count) I.push(`Level ${row.charLevel}: ยังเลือก Skill ของ ${row.clsName} ไม่ครบ`);
      if (c.type === 'expertise' && (lv.expertise || []).length < c.count) I.push(`Level ${row.charLevel}: ยังเลือก Expertise ไม่ครบ`);
      if (c.type === 'order' && !lv.order) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก ${c.name}`);
      if (c.type === 'fightingStyle' && !lv.fightingStyle) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก Fighting Style`);
    }
    if (row.classLevel === subclassLevel(row.cls) && !lv.subclass) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก Subclass ของ ${row.clsName}`);
    if (isAsiLevel(row.cls, row.classLevel) && !(lv.asi?.mode === 'feat' ? lv.asi.feat : Object.values(lv.asi?.ab || {}).reduce((a, b) => a + (+b || 0), 0) === 2)) I.push(`Level ${row.charLevel}: ยังไม่ได้เลือก ASI หรือ Feat`);
  });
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
  if (isAsiLevel(cls, cl)) ch.push({ type: 'asi' });
  for (const fp of cls.featProgression || []) {
    if (fp.category?.includes('FS') && progAt(fp.progression, cl) > progAt(fp.progression, cl - 1)) ch.push({ type: 'fightingStyle' });
  }
  // Paladin/Ranger 2024 Fighting Style is a class feature named "Fighting Style"
  if (!ch.some((c) => c.type === 'fightingStyle') && classFeaturesAt(db, cls, cl).some((f) => /^Fighting Style/.test(f.ref.split('|')[0]))) ch.push({ type: 'fightingStyle' });
  const sc = d.subclasses[row.clsName];
  const lvlSc = row.lv.subclass ? getSubclass(db, row.clsName, row.lv.subclass) : sc;
  for (const src of [cls, lvlSc]) for (const p of src?.optionalfeatureProgression || []) {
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
  return ch;
}

export { progAt, ORDERS, EXPERTISE };
