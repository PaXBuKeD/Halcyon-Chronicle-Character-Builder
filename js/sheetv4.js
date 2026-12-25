// Sheet v4 (the web's own sheet): every cell Avrae reads gets a plain value from the web.
// What changes during play stays a formula: AC (armor, shield, worn magic items), the attack rows (weapon picked
// from the menu) and the save / skill bonuses of worn items. They read the hidden Calc tab the web writes:
//   Calc A:C  every attack on the Attack Info menu: name, to-hit, damage ("1d8+3[slashing]|details")
//   Calc E:I  every item on the Gear Info menu: name, kind, AC, save bonus, check bonus
//   Calc L1 AC without armor or shield, L2 AC bonus, L3 AC without armor with a shield
//   Calc N12:N42 base values (initiative, saves, skills) the v2.1 formulas add the worn items to
// Cells Avrae reads: see claude/sheet_v4_spec.md (from Avrae's cogs5e/sheets/gsheet.py).
import { ABIL, ABIL_FULL, SKILLS, abilitiesBefore, classFeaturesAt, subclassFeaturesAt, getSubclass, skillExtra, traitName } from './rules.js';
import { norm } from './data.js';
import { buildSheetPayload, featureNotes, saveSuffix } from './sheet.js';
import { choicesAt, lineOf, replacedFeatures } from './featurechoices.js';

export const V4 = {
  score: { str: 'C15', dex: 'C20', con: 'C25', int: 'C30', wis: 'C35', cha: 'C40' },
  mod: { str: 'C13', dex: 'C18', con: 'C23', int: 'C28', wis: 'C33', cha: 'C38' },
  saveRow: { str: 17, dex: 18, con: 19, int: 20, wis: 21, cha: 22 },
  slots: ['AK101', 'E107', 'AK113', 'E119', 'AK124', 'E129', 'AK134', 'E138', 'AK142'],
  features: { rows: [59, 84], cols: ['C', 'P', 'AC'] },
};
const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);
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

// ---------- attacks (Calc A:C) ----------
const MARTIAL_ARTS = (lv) => (lv >= 17 ? 'd12' : lv >= 11 ? 'd10' : lv >= 5 ? 'd8' : 'd6');
const baseWeapon = (n) => String(n).replace(/^(Offhand|Two-Handed)\s+/i, '').replace(/\s*\(Opposite End\)$/i, '').replace(/\s*\+\d$/, '').replace(/^Silvered\s+/i, '').trim();
function proficientWith(d, a) {
  const cat = a.cat || '';
  if (/^(Unarmed|Natural|Spell)$/i.test(cat)) return true;
  const profs = (d.weaponProf || []).map((x) => norm(x));
  const feats = d.feats.map((f) => norm(f.name));
  if (/Improvised/i.test(cat)) return feats.includes('tavernbrawler');
  if (profs.includes(norm(cat))) return true;
  const w = norm(baseWeapon(a.name));
  return profs.some((p) => p === w || p === w + 's' || (p.length > 3 && w.includes(p.replace(/s$/, ''))));
}
const hasStyle = (d, name) => d.feats.some((f) => f.fs && norm(f.name) === norm(name)) || d.optionals.some((o) => o.chosen.some((x) => norm(String(x).replace(/^[^:]+:\s*/, '')) === norm(name)));
export function attackRow(db, d, a, ab, pb) {
  const props = a.props || '';
  const cat = a.cat || '';
  const range = a.range || '';
  const save = /save/i.test(cat);
  const monk = lvlOf(d, 'Monk');
  const ranged = /^Ranged$/i.test(range);
  const finesse = /finesse/i.test(props);
  let abil = a.ability && ab[a.ability] ? a.ability : ranged ? 'dex' : 'str';
  if ((finesse || (monk && a.monk)) && ab.dex.mod > ab[abil].mod && !a.ability) abil = 'dex';
  if (finesse && ab.str.mod > ab[abil].mod && !a.ability) abil = 'str';
  const mod = ab[abil].mod;
  const ench = +a.ench || 0;
  const twoHanded = /two-handed/i.test(props + ' ' + a.name);
  const melee = /melee/i.test(range);
  const weapon = !/^(Spell|Unarmed|Natural)$/i.test(cat) && !save;
  // to-hit
  let hit = (proficientWith(d, a) ? pb : 0) + mod + ench;
  if (ranged && weapon && hasStyle(d, 'Archery')) hit += 2;
  // damage
  let die = a.die || '';
  if (/^Unarmed$/i.test(cat)) {
    if (monk) die = '1' + MARTIAL_ARTS(monk);
    else if (hasStyle(d, 'Unarmed Fighting')) die = /two-handed/i.test(a.name) ? '1d8' : '1d6';
    else die = '1';
  } else if (monk && a.monk && /^1d(4|6)$/.test(die) && ['d8', 'd10', 'd12'].includes(MARTIAL_ARTS(monk))) die = '1' + MARTIAL_ARTS(monk);
  // the table marks "apply ability mod to damage" with ◉ (mod: true)
  let flat = (a.mod === true ? mod : 0) + ench;
  if (melee && !twoHanded && weapon && hasStyle(d, 'Dueling')) flat += 2;
  if (/thrown/i.test(props) && hasStyle(d, 'Thrown Weapon Fighting')) flat += 2;
  const type = (a.type || '').trim();
  let dmg = save ? '0' : `${die}${flat ? sign(flat) : ''}${type ? `[${type}]` : ''}`;
  if (a.bonusDie) dmg += `+${a.bonusDie}${a.bonusType ? `[${a.bonusType}]` : ''}`;
  if (lvlOf(d, 'Paladin') >= 11 && melee && /^(Simple|Martial|Unarmed)$/i.test(cat)) dmg += '+1d8[radiant]';
  // details shown under the attack in Avrae
  const words = [];
  if (cat && !/^Spell$/i.test(cat) && !save) words.push(cat);
  if (range && range !== '-') words.push(range);
  words.push(/^Spell$/i.test(cat) ? 'Spell' : weapon ? 'Weapon' : '');
  const dc = (x) => 8 + pb + ab[x].mod;
  const text = props.replace(/\{DC-(STR|DEX|CON|INT|WIS|CHA)\}/g, (_, x) => dc(x.toLowerCase())).replace(/\{DC\}/g, dc('dex'));
  const head = save ? `***${cat}***` : `***${words.filter(Boolean).join(' ')} Attack.***`;
  return { name: a.name, hit: save ? '' : hit, dmg: `${dmg}|${head}${text ? '\n' + text : ''}`.slice(0, 2000) };
}

// ---------- gear (Calc E:I) ----------
export function gearRow(a, ab, d) {
  const cat = a.cat || '';
  const ac = +a.ac || 0;
  const ench = +a.ench || 0;
  const saves = +a.saves || 0; const checks = +a.skills || 0;
  if (/Armor$/.test(cat)) {
    const cap = a.maxDex === undefined ? Infinity : +a.maxDex;
    const defense = hasStyle(d, 'Defense') ? 1 : 0;
    return { name: a.name, kind: 'armor', ac: 10 + ac + Math.min(ab.dex.mod, cap) + ench + defense, saves, checks };
  }
  if (cat === 'Shield') return { name: a.name, kind: 'shield', ac: ac + ench, saves, checks };
  if (/archmagi/i.test(a.name)) return { name: a.name, kind: 'base', ac: 15 + ab.dex.mod, saves, checks };
  if (/no armor and using no shield/i.test(a.props || '')) return { name: a.name, kind: 'bonus-unarmored', ac, saves, checks };
  return { name: a.name, kind: 'bonus', ac, saves, checks };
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

// ---------- the payload ----------
export function buildV4Payload(db, st, d, equip) {
  const p = buildSheetPayload(db, st, d, equip);
  const v = { ...p.cells['v2.1'] };
  const notes = { ...(p.notes['v2.1'] || {}) };
  const styles = { ...(p.styles['v2.1'] || {}) };
  const add = { ...p.cells.Additional };
  const calc = {};
  // v3 cells that v4 does not have: base-score inputs, the FEATS / OTHER OPTIONS menus
  for (const k of Object.keys(v)) if (/^C(16|21|26|31|36|41)$/.test(k) || /^AC(6\d|7\d|8[0-4])$/.test(k)) delete v[k];
  for (const k of Object.keys(notes)) if (/^AC(6\d|7\d|8[0-4])$/.test(k)) delete notes[k];

  const tot = abilitiesBefore(db, st, d, 99);
  const ab = Object.fromEntries(ABIL.map((a) => [a, { total: tot[a].total, mod: Math.floor((tot[a].total - 10) / 2) }]));
  const pb = d.pb;
  v.AQ4 = '2.1'; v.AL6 = d.level; v.H14 = pb;
  for (const a of ABIL) { v[V4.score[a]] = ab[a].total; v[V4.mod[a]] = ab[a].mod; }
  // Jack of All Trades (Bard 2): Avrae adds half PB to ability checks itself when AQ59 is set; skills get it here
  const joat = lvlOf(d, 'Bard') >= 2;
  v.AQ59 = joat ? 1 : '';
  v.AQ67 = '';
  // saves and skills: base values go to Calc N, the v2.1 cells add worn items (formula in the template)
  for (const a of ABIL) {
    const r = V4.saveRow[a]; const prof = d.saves.has(a);
    calc[`N${r}`] = ab[a].mod + (prof ? pb : 0);
    v[`H${r}`] = prof ? 1 : 0;
  }
  SKILLS.forEach((s, i) => {
    const x = d.skills[s.name];
    calc[`N${25 + i}`] = ab[s.ab].mod + (x?.exp ? 2 * pb : x?.prof ? pb : joat ? Math.floor(pb / 2) : 0) + skillExtra(d, s.name);
  });
  // initiative
  const alert = d.feats.some((f) => norm(f.name) === 'alert');
  calc.N12 = ab.dex.mod + (alert ? pb : 0) + (joat ? Math.floor(pb / 2) : 0);
  const champ = d.levelRows.some((r) => r.clsName === 'Fighter' && /champion/i.test(r.lv.subclass || '')) && lvlOf(d, 'Fighter') >= 3;
  if (lvlOf(d, 'Barbarian') >= 7 || champ) v.V11 = 'a';
  if (champ) v.F28 = 'a'; // Remarkable Athlete: advantage on Athletics
  // HP, speed, hit dice
  v.U16 = d.hp.total;
  v.Z12 = d.speed;
  v.R25 = d.classOrder.map((c) => `${lvlOf(d, c)}d${(d.levelRows.find((r) => r.clsName === c)?.cls?.hd?.faces) || 8}`).join(' + ');
  // proficiencies text
  v.I49 = (d.armorProf || []).map((x) => x[0].toUpperCase() + x.slice(1)).join(', ') || '-';
  v.I50 = (d.weaponProf || []).map((x) => x[0].toUpperCase() + x.slice(1)).join(', ') || '-';
  const senses = [];
  if (d.race?.darkvision) senses.push(`Darkvision ${d.race.darkvision} ft.`);
  for (const [k, n] of Object.entries(d.race?.senses || {})) senses.push(`${k[0].toUpperCase() + k.slice(1)} ${n} ft.`);
  v.I55 = senses.join(', ') || '-';
  // spellcasting header and slots
  const caster = d.spellcasting[0];
  if (caster) {
    const ci = caster.ability;
    v.U91 = ABIL_FULL[ci] || ci;
    v.AB91 = 8 + pb + (ab[ci]?.mod || 0);
    v.AI91 = pb + (ab[ci]?.mod || 0);
  }
  const slots = [...(d.slots || [])];
  if (d.pact) slots[d.pact.level - 1] = (slots[d.pact.level - 1] || 0) + d.pact.count;
  V4.slots.forEach((a1, i) => { v[a1] = slots[i] || 0; });
  // classes and levels on the Additional tab
  d.classOrder.slice(0, 10).forEach((c, i) => { add[`C${69 + i}`] = c; add[`N${69 + i}`] = lvlOf(d, c); });
  // resistances, immunities, vulnerabilities
  const def = defenses(db, st, d);
  def.resist.slice(0, 11).forEach((x, i) => { add[`T${69 + i}`] = x; });
  def.immune.slice(0, 11).forEach((x, i) => { add[`AB${69 + i}`] = x; });
  def.vuln.slice(0, 11).forEach((x, i) => { add[`AI${69 + i}`] = x; });
  // features
  const lay = layoutFeatures(featureGroups(db, st, d));
  const fnotes = featureNotes(db, st, d);
  for (const [a1, t] of Object.entries(lay.cells)) {
    v[a1] = t;
    if (lay.headers.includes(a1)) styles[a1] = 'header';
    else { const n = fnotes[String(t).toLowerCase().replace(/[^a-z0-9]/g, '')]; if (n) notes[a1] = n; }
  }
  // Calc: attacks and gear for this character, AC bases
  const T = db.campaign.sheetTables || { attacks: [], gear: [] };
  T.attacks.forEach((a, i) => { const r = attackRow(db, d, a, ab, pb); calc[`A${2 + i}`] = r.name; calc[`B${2 + i}`] = r.hit; calc[`C${2 + i}`] = r.dmg; });
  T.gear.forEach((a, i) => { const r = gearRow(a, ab, d); calc[`E${2 + i}`] = r.name; calc[`F${2 + i}`] = r.kind; calc[`G${2 + i}`] = r.ac; calc[`H${2 + i}`] = r.saves; calc[`I${2 + i}`] = r.checks; });
  calc.L1 = Math.max(...d.acOptions.map((o) => o.ac));
  calc.L2 = 0;
  calc.L3 = Math.max(...d.acOptions.filter((o) => !/Monk/.test(o.label)).map((o) => o.ac));
  const issues = lay.overflow.length ? [`Feature เกินช่องในชีท: ${lay.overflow.join(', ')}`] : [];
  return {
    ...p, sheet: 'v4', featureNotes: {},
    cells: { 'v2.1': v, Additional: add, Inventory: p.cells.Inventory, Calc: calc },
    notes: { 'v2.1': notes, Additional: p.notes.Additional, Inventory: p.notes.Inventory },
    styles: { 'v2.1': styles, Additional: p.styles.Additional },
    v4issues: issues,
  };
}
