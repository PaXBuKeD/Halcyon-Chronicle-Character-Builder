// The feature list and the resistances written to the sheet (used by sheet21.js and by Halcyon Desk).
import { classFeaturesAt, subclassFeaturesAt, getSubclass, traitName } from './rules.js';
import { norm } from './data.js';
import { saveSuffix } from './sheet.js';
import { choicesAt, lineOf, replacedFeatures } from './featurechoices.js';

export const V4 = {
  features: { rows: [59, 84], cols: ['C', 'P', 'AC'] },
};
const lvlOf = (d, c) => d.classLevels?.[c] || 0;

// names of the features a feature points to inside its text (refSubclassFeature / refClassFeature entries)
// When the feature asks for a choice ("choose one of the following options": Divine Order, Blessed Strikes...), only the
// picked option is listed (chosen: the character's picks, e.g. the order and the feature choices).
// intro: the subclass's opening feature holds features, not options, whatever its flavour text says ("When you choose this subclass...")
function refNames(fd, chosen = [], intro = false) {
  const out = [];
  const choice = !intro && /choose one|one of the following|of your choice|you choose/i.test(JSON.stringify((fd.entries || []).filter((e) => typeof e === 'string')));
  const walk = (e) => {
    if (Array.isArray(e)) return e.forEach(walk);
    if (!e || typeof e !== 'object') return;
    // data.js puts the pointed-to feature in place and marks it _ref
    if (e._ref && e.name) out.push(e.name);
    const ref = e.subclassFeature || e.classFeature;
    if (/^ref(Sub)?[Cc]lassFeature$/.test(e.type || '') && ref) out.push(String(ref).split('|')[0]);
    walk(e.entries); walk(e.items);
  };
  walk(fd.entries);
  if (!choice) return out;
  const pick = new Set(chosen.filter(Boolean).map(norm));
  return out.filter((n) => pick.has(norm(n)));
}

// ---------- the feature list (C59:AN84): plain English names Avrae can match, grouped under headers ----------
const SKIP_FEATURE = /^(Ability Score Improvement|Epic Boon|.* Subclass|Subclass Feature|Fighting Style|.* Options)$/i;
const SKIP_TRAIT = /^(Age|Alignment|Size|Speed|Creature Type|Languages?|Ability Score Increase)$/i;
// a line that says what was picked: the sheet's formulas read it (Enchanting Conversationalist adds INT to one skill, Storm Soul gives a resistance)
const withPick = (n, row, st) => { const skill = row.lv.subSkills?.[0] || row.lv.saidSkill; return n === 'Enchanting Conversationalist' && skill ? `${n} (${skill})` : st.levels.some((l) => l.cls === row.clsName && l.fc?.stormEnv?.[0] === n) ? `Storm Aura: ${n}` : n; };
export function featureGroups(db, st, d) {
  const groups = [];
  const replaced = replacedFeatures(st);
  const seen = new Set();
  const push = (g, name) => { const k = norm(name); if (!name || seen.has(k)) return; seen.add(k); g.items.push(name); };
  // origin: species traits, species option, background, origin feats
  const origin = { head: `ORIGIN · ${(d.race?._camp?.display || st.species.sheet || '').toUpperCase()} · ${String(st.background.sheet || '').toUpperCase()}`, items: [] };
  for (const e of d.race?.entries || []) if (e && typeof e === 'object' && e.name && !SKIP_TRAIT.test(e.name)) push(origin, traitName({ ...st.species, choices: { ...st.species.choices, option2: d.level >= 5 ? st.species.choices?.option2 : '' } }, e.name));
  for (const f of d.feats.filter((x) => x.slot === 'bg' || x.slot === 'species')) push(origin, f.name + saveSuffix(db, f));
  groups.push(origin);
  // classes, with their subclass
  for (const c of d.classOrder) {
    const rows = d.levelRows.filter((r) => r.clsName === c);
    const sub = rows.find((r) => r.lv.subclass)?.lv.subclass;
    const g = { head: `${c.toUpperCase()} ${lvlOf(d, c)}${sub ? ' · ' + sub.toUpperCase() : ''}`, items: [] };
    const env = st.levels.find((l) => l.cls === c && l.fc?.stormEnv?.[0])?.fc.stormEnv[0]; // Storm Herald: only the environment picked is listed
    const chosen = st.levels.filter((l) => l.cls === c).flatMap((l) => [l.order, ...Object.values(l.fc || {}).flat()]);
    for (const row of rows) {
      for (const f of classFeaturesAt(db, row.cls, row.classLevel)) if (f.data && !replaced.has(`${c}|${f.data.name}`)) { if (!SKIP_FEATURE.test(f.data.name)) push(g, f.data.name); refNames(f.data, chosen).forEach((n) => push(g, n)); }
      const sc = row.lv.subclass ? getSubclass(db, row.clsName, row.lv.subclass) : d.subclasses[row.clsName];
      // the subclass's own intro feature (named like the subclass) is left out: the header names the subclass
      const own = sc ? [sc.name, sc.shortName, sc._camp?.sheet, sc._camp?.name].filter(Boolean).map(norm) : [];
      // features a feature lists inside itself (the subclass's first feature holds Wizardly Quill, Awakened Spellbook...)
      if (sc) for (const f of subclassFeaturesAt(db, sc, row.classLevel)) if (f.data) {
        const inl = choicesAt(row, sc).find((x) => x.inline && x.feature === f.data.name && row.lv.fc?.[x.id]?.[0]);
        if (!SKIP_FEATURE.test(f.data.name) && !own.includes(norm(f.data.name))) push(g, inl ? lineOf(inl, row.lv.fc[inl.id][0]) : f.data.name);
        refNames(f.data, chosen, own.includes(norm(f.data.name))).filter((n) => !SKIP_FEATURE.test(n) && !own.includes(norm(n)) && !(env && n !== env && ['Desert', 'Sea', 'Tundra'].includes(n))).forEach((n) => push(g, withPick(n, row, st)));
      }
      // one-off choices of the feature (Land: Arid, Hunter's Prey: Colossus Slayer)
      // (an option already listed by its own name, e.g. Potent Spellcasting, is not repeated as "Elemental Fury: ...")
      for (const def of choicesAt(row, sc)) for (const x of (row.lv.fc?.[def.id] || []).filter(Boolean)) if (!seen.has(norm(x))) push(g, lineOf(def, x));
    }
    groups.push(g);
  }
  // feats, fighting styles and epic boons taken at a level
  const feats = { head: 'FEATS & FIGHTING STYLES', items: [] };
  for (const f of d.feats.filter((x) => x.slot !== 'bg' && x.slot !== 'species')) push(feats, f.name + saveSuffix(db, f)); // "Resilient (Constitution)": the sheet ticks the save from the bracket
  if (feats.items.length) groups.push(feats);
  // options: invocations, maneuvers, metamagic... grouped by kind; Wild Shape forms
  for (const o of d.optionals) {
    const names = o.chosen.map((s) => String(s).replace(/^[^:]+:\s*/, '')).filter(Boolean);
    if (!names.length) continue;
    const g = { head: String(o.name || 'OPTIONS').toUpperCase(), items: [] };
    names.forEach((n) => push(g, n)); groups.push(g);
  }
  if (d.wildShape?.chosen?.length) { const g = { head: 'WILD SHAPE', items: [] }; d.wildShape.chosen.forEach((n) => push(g, `Wild Shape: ${n}`)); groups.push(g); }
  return groups.filter((g) => g.items.length || g === origin);
}

// Lays the groups out column by column; a group that does not fit the rest of a column starts the next one
// (or is split with a "(cont.)" header). Returns {cells: {A1: text}, headers: [A1], overflow: [names]}.
export function layoutFeatures(groups) {
  const [r0, r1] = V4.features.rows; const height = r1 - r0 + 1;
  const cols = V4.features.cols;
  const cells = {}; const headers = []; const overflow = [];
  let c = 0; let r = 0;
  const put = (text, head) => { const a1 = `${cols[c]}${r0 + r}`; cells[a1] = text; if (head) headers.push(a1); r++; };
  for (const g of groups) {
    const need = 1 + g.items.length;
    if (r > 0 && r + 1 + need > height && need <= height && c < cols.length - 1) { c++; r = 0; } // start on a fresh column
    else if (r > 0) r++; // blank line between groups
    if (c >= cols.length || r >= height - 1) { if (c < cols.length - 1) { c++; r = 0; } else { overflow.push(...g.items); continue; } }
    put(g.head, true);
    for (const it of g.items) {
      if (r >= height) {
        if (c >= cols.length - 1) { overflow.push(...g.items.slice(g.items.indexOf(it))); break; }
        c++; r = 0; put(`${g.head} (cont.)`, true);
      }
      put(it, false);
    }
  }
  return { cells, headers, overflow };
}

// ---------- resistances (Additional T69, AB69, AI69) ----------
const DMG = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
const flat = (xs) => (xs || []).flatMap((x) => (typeof x === 'string' ? [x] : x?.resist || x?.immune || x?.vulnerable || []));
export function defenses(db, st, d) {
  const out = { resist: new Set(), immune: new Set(), vuln: new Set() };
  const add = (set, xs) => flat(xs).forEach((x) => { const t = String(x).toLowerCase(); if (DMG.includes(t)) set.add(t); });
  add(out.resist, d.race?.resist); add(out.immune, d.race?.immune); add(out.vuln, d.race?.vulnerable);
  // resistance to one type picked with the species option (Reborn)
  for (const x of d.race?.resist || []) if (x?.choose?.from && st.species.option) add(out.resist, x.choose.from.filter((t) => norm(t) === norm(st.species.option)));
  for (const f of d.feats) {
    add(out.resist, f.data?.resist); add(out.immune, f.data?.immune);
    for (const v of f.choices?.x?.resist || []) if (v) out.resist.add(String(v).toLowerCase());
  }
  const cap = (s) => [...s].sort().map((x) => x[0].toUpperCase() + x.slice(1));
  return { resist: cap(out.resist), immune: cap(out.immune), vuln: cap(out.vuln) };
}
