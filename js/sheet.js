// Builds the data the campaign GSheet import script writes into the player's copy.
import { ABIL, ABIL_FULL, SKILLS, fmt, skillExtra, abilitiesBefore, getRace, campSpecies, classFeaturesAt, subclassFeaturesAt, getSubclass, getFeat, featSpellAbility, isFightingStyleOption, masteryLine, masteryWeapons } from './rules.js';
import { norm } from './data.js';
import { entriesToText } from './render.js';
import { BOXES, wrapLines } from './wrap.js';
import { findItem } from './equip.js';
import { beastText } from './wildshape.js';
import { shopState, itemNote, priceText } from './shop.js';
import { choicesAt, lineOf, featChoiceDefs } from './featurechoices.js';
import { magicItemOf, START5 } from './magicitems.js';

const BASE_CELLS = { str: 'C16', dex: 'C21', con: 'C26', int: 'C31', wis: 'C36', cha: 'C41' };
// Spell blocks on v2.1: [rows, [bubbleCol, nameCol]...]
const SPELL_BLOCKS = {
  0: { rows: [96, 97, 98], cols: [['M', 'N'], ['W', 'X'], ['AG', 'AH']] },
  1: { rows: [100, 101, 102, 103, 104], cols: [['C', 'D'], ['M', 'N'], ['W', 'X']] },
  2: { rows: [106, 107, 108, 109, 110], cols: [['M', 'N'], ['W', 'X'], ['AG', 'AH']] },
  3: { rows: [112, 113, 114, 115, 116], cols: [['C', 'D'], ['M', 'N'], ['W', 'X']] },
  4: { rows: [118, 119, 120, 121], cols: [['M', 'N'], ['W', 'X'], ['AG', 'AH']] },
  5: { rows: [123, 124, 125, 126], cols: [['C', 'D'], ['M', 'N'], ['W', 'X']] },
  6: { rows: [128, 129, 130, 131], cols: [['M', 'N'], ['W', 'X'], ['AG', 'AH']] },
  7: { rows: [133, 134, 135], cols: [['C', 'D'], ['M', 'N'], ['W', 'X']] },
  8: { rows: [137, 138, 139], cols: [['M', 'N'], ['W', 'X'], ['AG', 'AH']] },
  9: { rows: [141, 142, 143], cols: [['C', 'D'], ['M', 'N'], ['W', 'X']] },
};

export function classString(db, st, d) {
  // "Necromancer Wizard 3 Fighter 2": subclass name goes before its class (sheet note on T5)
  return d.classOrder.map((c) => {
    const sub = st.levels.find((l) => l.cls === c && l.subclass)?.subclass;
    return `${sub ? sub + ' ' : ''}${c} ${d.classLevels[c]}`;
  }).join(' ');
}

// natural weapons the campaign sheet works out by itself ('Attack Info' row 9, from the species table)
const NATURAL_ATTACK = [[/^(Bloodwaked|Kotari|Sahrani)/, 'Claws'], [/^Centaur/, 'Hooves'], [/^Cursebitten/, 'Cursed Claws'], [/^Emberling/, 'Scorpion Sting'], [/^(Ghar|Mokhari)/, 'Horns'], [/^Kunturi/, 'Talons'], [/^(Miuri|Tecuani)/, "Cat's Claws"], [/^Satyr/, 'Ram'], [/^Saurari/, 'Bite'], [/^(Beastfolk Custom|Skartusk)/, 'Natural Weapon']];
export function buildSheetPayload(db, st, d, equip) {
  const v = {}; const cfg = {}; const inv = {}; const notes = {};
  const sp = campSpecies(db, st.species.sheet);
  v.C6 = st.name; v.AE5 = st.player;
  v.T5 = classString(db, st, d);
  v.T7 = st.species.sheet;
  v.AE7 = Math.max(0, d.level - 1);
  v.AJ11 = st.background.sheet;
  // Sheet v3: the score cell holds the final score (base + background + ASI + feats); the sheet adds
  // only the D column, items and Barbarian 20 on top. No Engine (old Config) cells for ability increases.
  const tot = abilitiesBefore(db, st, d, 99);
  for (const a of ABIL) v[BASE_CELLS[a]] = tot[a].total;

  // background feat, species option, species feat, Cleric/Druid order: still chosen on the hidden Engine tab
  const bgFeat = d.feats.find((f) => f.slot === 'bg');
  if (bgFeat?.chosen) cfg.C11 = sheetFeatName(db, bgFeat);
  if (st.species.option) cfg.C14 = st.species.option;
  const spFeat = d.feats.find((f) => f.slot === 'species');
  if (spFeat) cfg.C16 = sheetFeatName(db, spFeat);
  for (const l of st.levels) { if (l.order && l.cls === 'Cleric') cfg.C24 = l.order; if (l.order && l.cls === 'Druid') cfg.C25 = l.order; }
  // Wretched Bloodline, Hulking curse: the sheet has no row for it, so its Max HP goes in the Engine tab's extra Max HP (C21)
  const hulk = d.hp?.rows?.filter((r) => (r.bonusNotes || []).includes('Hulking +1')).length || 0;
  const cfgNotes = {};
  if (hulk) { cfg.C21 = hulk; cfgNotes.C21 = `Hulking (Wretched Curse) +${hulk} Max HP ใส่โดย Character Builder`; }

  // skills: Sheet v3 bubbles H25:H42 are plain inputs (Avrae style): 1 = proficient, 'e' = expertise, 0 = none.
  // Every skill is written, the background's fixed ones too (the sheet no longer ticks them itself).
  SKILLS.forEach((s, i) => {
    const x = d.skills[s.name];
    v[`H${25 + i}`] = !x ? 0 : x.exp ? 'e' : 1;
  });

  // feats, fighting styles, ASI lines (fighting styles picked as a subclass option, e.g. College of Swords, go here too;
  // feats that come from an option, e.g. Lessons of the First Ones, as "Feat: X")
  const lines = [];
  for (const row of d.levelRows) {
    if (row.lv.fightingStyle) lines.push(row.lv.fightingStyle.sheet || `Fighting Style: ${row.lv.fightingStyle.name}`);
    for (const picks of Object.values(row.lv.options || {})) for (const x of picks || []) if (isFightingStyleOption(db, x)) lines.push(x);
    const a = row.lv.asi;
    if (a?.mode === 'asi') lines.push('Ability Score Improvement');
    const lf = d.feats.find((f) => f.slot === `L${row.charLevel}`);
    if (a?.mode === 'feat' && a.feat) lines.push(`Feat: ${sheetFeatName(db, lf || { ...a.feat, choices: a.featChoices })}`);
    for (const f of d.feats.filter((x) => x.optSheet && x.atLevel === row.charLevel)) lines.push(`Feat: ${sheetFeatName(db, f)}`);
  }
  const others = d.optionals.flatMap((o) => o.chosen).filter((x) => !isFightingStyleOption(db, x));
  // one-off feature choices (Blessed Strikes, Land type, Hunter's Prey, Spell Mastery ...)
  for (const row of d.levelRows) {
    const sc = row.lv.subclass ? getSubclass(db, row.clsName, row.lv.subclass) : d.subclasses[row.clsName];
    for (const def of choicesAt(row, sc)) for (const x of (row.lv.fc?.[def.id] || []).filter(Boolean)) others.push(lineOf(def, x));
  }
  // what a feat asks for (Infernal Pact: Fire Resistance, Maneuver: Trip Attack, Elemental Adept: Cold...)
  for (const f of d.feats) for (const c of featChoiceDefs(f.data, db)) for (const x of (f.choices?.x?.[c.id] || []).filter(Boolean)) others.push(c.line(x));
  // a Fighting Style picked by a feature (College of Swords) belongs to the FEATS menu, not OTHER OPTIONS
  for (const l of others.filter((x) => /^Fighting Style: /.test(x))) if (!lines.includes(l)) lines.push(l);
  others.splice(0, others.length, ...others.filter((x) => !/^Fighting Style: /.test(x)));
  // Druid Wild Shape known forms: one line each in OTHER OPTIONS AND FEATURES ("Wild Shape: Wolf", note = stat block)
  if (d.wildShape) others.push(...d.wildShape.chosen.map((n) => `Wild Shape: ${n}`));
  lines.slice(0, 10).forEach((l, i) => { v[`AC${60 + i}`] = l; });
  others.slice(0, 14).forEach((l, i) => { v[`AC${71 + i}`] = l; });

  // languages: Sheet v3 R45 is a plain "Common"; the web writes every other language from R46 down to R56
  // (chosen ones first, then class features, background, feats and subclasses, Druidic and Thieves' Cant included)
  const langs = uniq([...(st.languages || []).filter(Boolean), ...(d.extraLanguages || []).map((x) => x.name)]).filter((n) => n !== 'Common');
  langs.slice(0, 11).forEach((l, i) => { v[`R${46 + i}`] = l; });
  // proficiencies: vehicles I51, tools I52, free text I53 (Weapon Mastery, subclass armor/weapon lines, languages past R56)
  if (d.vehicles?.length) v.I51 = uniq(d.vehicles.map((x) => x.name)).join(', ');
  if (d.tools?.length) v.I52 = uniq(d.tools.map((x) => x.name)).join(', ');
  // Weapon Mastery: one line per weapon under the attack table (R37:R42, menu Engine!AE); the attack rows show
  // "Mastery: ..." only for these weapons. More than 6 (multiclass) go on to I53.
  const mast = masteryLines(db, d);
  mast.slice(0, 6).forEach((t, i) => { v[`R${37 + i}`] = t; });
  const other = otherProfLines(db, d, { mastery: false });
  if (mast.length > 6) other.unshift(`Weapon Mastery: ${mast.slice(6).map((t) => t.replace(/^Weapon Mastery: /, '')).join(', ')}`);
  if (langs.length > 11) other.push(`ภาษาเพิ่ม: ${langs.slice(11).join(', ')}`);
  if (other.length) v.I53 = other.join('; ');

  // spells: v2.1 blocks first, the rest of each level continues on the Additional tab (same columns, 79 rows higher)
  const casters = d.spellcasting;
  if (casters.length) v.C91 = casters[0].cls;
  const add = {}; const addNotes = {}; const addStyles = {}; const styles = {};
  const lay = spellLayout(db, d);
  for (const p of lay.placed) {
    const [V, N, S] = p.tab === 'Additional' ? [add, addNotes, addStyles] : [v, notes, styles];
    V[p.nameCell] = p.name; V[p.bubbleCell] = p.bubble;
    const sp = db.spellByName.get(norm(p.name)); if (sp) N[p.nameCell] = spellNote(sp);
    if (p.style) { S[p.bubbleCell] = 'always'; S[p.nameCell] = 'always'; }
  }

  // equipment
  const invNotes = {};
  // level-up mode with the sheet's own gear: write back what the sheet had (equipped items, weapons), and the
  // inventory and money after the shop. Otherwise: starting equipment + shop.
  const sheetGear = st.mode === 'levelup' && st.sheetCells ? st.sheetCells : null;
  const shop = equip ? shopState(db, st, equip) : null;
  if (equip && sheetGear) {
    for (const [a1, x] of Object.entries(sheetGear['v2.1'] || {})) if (/^(AC(4[5-9]|5[0-6])|R3[2-6])$/.test(a1)) v[a1] = x;
    writeInventory(db, shop, inv, invNotes);
  } else if (equip) {
    const armor = []; const weapons = []; const items = []; const src = {};
    const mi = equip.magic;
    // Level 5 magic item: its own rows in Gear Info / Attack Info (added to the campaign sheet), listed first
    if (mi?.gear) armor.push(mi.gear);
    if (mi?.attack && (!mi.weapon || st.magicItem?.weapon)) weapons.push(mi.attack);
    for (const it of shop.items) {
      if (it.magic) { items.push(it); continue; }
      const gn = gearSheetName(db, it.name);
      if (gn && !(mi?.replaces === gn) && !armor.includes(gn)) { armor.push(gn); src[gn] = it.name; } // Shield +1 replaces the plain Shield (AC once)
      const wn = /^(wooden )?staff$/i.test(it.name) ? 'Quarterstaff' : it.name; // a staff used as a focus is also a Quarterstaff (Player's Handbook 2024)
      if (db.campaign.attacks.includes(wn) && it.qty > 0 && !weapons.includes(wn)) weapons.push(wn); // one row each, also when class and background both give one
      items.push(it);
    }
    if (mi) {
      const data = mi.data && (db.itemsByName.get(norm(mi.data)) || [])[0];
      const basic = mi.weapon ? '+1 bonus to attack and damage rolls made with this magic weapon.' : mi.replaces === 'Shield' ? '+1 bonus to AC on top of the normal Shield bonus (+3 total).' : '';
      const text = `Magic Item (Level 5)${mi.r08 ? ' · ปรับในแคมเปญ: ใช้กับ natural weapon ได้ (R08)' : ''}` + (data?.entries ? '\n\n' + entriesToText(data.entries) : basic ? '\n\n' + basic : '');
      if (mi.gear) notes.AC45 = text;
      if (mi.attack) notes.R32 = text;
    }
    armor.slice(0, 12).forEach((n, i) => { v[`AC${45 + i}`] = n; if (!notes[`AC${45 + i}`]) { const t = itemNote(db, src[n] || n); if (t) notes[`AC${45 + i}`] = t; } });
    // attacks the character has without a weapon: a natural weapon of the species, Unarmed Strike for those who fight with it
    const own = [];
    const nat = NATURAL_ATTACK.find(([re]) => re.test(st.species.sheet || '')); if (nat) own.push(nat[1]);
    const fist = d.levelRows.some((r) => r.clsName === 'Monk') || d.feats.some((f) => /^(tavern brawler|unarmed fighting)$/i.test(f.name || ''));
    if (fist && !weapons.some((n) => /^unarmed strike/i.test(n))) own.push('Unarmed Strike');
    if (own.length) weapons.splice(Math.max(0, Math.min(weapons.length, 5 - own.length)), 0, ...own);
    weapons.slice(0, 5).forEach((n, i) => { v[`R${32 + i}`] = n; if (!notes[`R${32 + i}`]) { const t = itemNote(db, n); if (t) notes[`R${32 + i}`] = t; } });
    weapons.slice(5, 16).forEach((n, i) => { add[`B${3 + i}`] = n; const t = itemNote(db, n); if (t) addNotes[`B${3 + i}`] = t; }); // the rest: the attack list of the Additional tab
    writeInventory(db, { ...shop, items }, inv, invNotes);
  }
  // Level 5 start: the sheet has no Downtime cell, so the 40 DT goes into a note on the GP cell
  if (d.level >= 5 && st.start5) invNotes.D12 = dtNote();

  // personality and appearance
  const D = st.details || {};
  for (const [k, box] of Object.entries(BOXES)) wrapLines(D[k], box).slice(0, box.lines).forEach((t, i) => { if (t) v[box.cells(i)] = t; });
  if (D.alignment) v.AJ28 = D.alignment;
  Object.entries({ age: 'C148', height: 'F148', weight: 'I148', size: 'L148', gender: 'C150', eyes: 'F150', hair: 'I150', skin: 'L150', appearanceUrl: 'C176', symbolUrl: 'I176' })
    .forEach(([k, c]) => { if (D[k] && !(/Url$/.test(k) && picProblem(D[k]))) v[c] = /Url$/.test(k) ? D[k].trim() : D[k]; });

  // the character itself rides along: the script keeps it in a hidden tab so the sheet can be opened in the web again
  const { sheet: _link, ...state } = st;
  return {
    app: 'halcyon-builder', v: 5, sheet: 'v3', state, featureNotes: featureNotes(db, st, d),
    cells: { 'v2.1': v, Additional: add, Engine: cfg, Inventory: inv },
    notes: { 'v2.1': notes, Additional: addNotes, Inventory: invNotes, Engine: cfgNotes },
    styles: { 'v2.1': styles, Additional: addStyles },
    overflow: lay.overflow,
  };
}

export const dtNote = () => `เริ่มที่ Level 5: ได้ ${START5.dt} DT (Downtime) ชีทไม่มีช่อง DT จึงจดไว้ในหมายเหตุนี้ (${START5.gp} GP ของการเริ่มที่ Level 5 รวมอยู่ในเงินแล้ว)`;

// Where each spell goes: the v2.1 block of its level, then the same block on the Additional tab (rows - 79).
// Spells a feature always gives (always prepared) go first in each block: feat/species ones, then class/subclass ones.
// On the sheet they are bold with a light grey fill, one style for every character (fits any colour theme).
// Returns {placed: [{tab, level, name, nameCell, bubbleCell, bubble, style}], overflow: [{level, names}]}.
export const ADDITIONAL_OFFSET = 79;
export function spellLayout(db, d) {
  const RANK = { darkgift: 0, feat: 1, species: 2, class: 3 };
  const byLevel = {};
  const addSpell = (name, prepared, style) => {
    const s = db.spellByName.get(norm(name)); if (!s) return;
    byLevel[s.level] = byLevel[s.level] || new Map();
    const cur = byLevel[s.level].get(s.name);
    const st2 = !cur ? style : !cur.style ? style : !style ? cur.style : (RANK[style] < RANK[cur.style] ? style : cur.style);
    byLevel[s.level].set(s.name, { prep: (cur?.prep || false) || prepared, style: st2 });
  };
  for (const g of d.grants) {
    if (g.kind === 'expanded') continue;
    const book = d.spellcasting.find((c) => c.cls === g.owner && c.bookMax);
    const style = g.owner === 'Feat' ? (g.category === 'DG' ? 'darkgift' : 'feat') : g.owner === 'Species' ? 'species' : 'class';
    for (const n of g.picked || []) {
      if (book && g.toBook) addSpell(n, book.chosen.prepared.includes(n), null); // only written into the spellbook
      else addSpell(n, true, style);
    }
  }
  for (const c of d.spellcasting) {
    c.chosen.cantrips.forEach((n) => addSpell(n, true, null));
    c.chosen.prepared.forEach((n) => addSpell(n, true, null));
    c.chosen.book.forEach((n) => addSpell(n, c.chosen.prepared.includes(n), null));
  }
  const placed = []; const overflow = [];
  for (const [lvl, m] of Object.entries(byLevel)) {
    const list = [...m.entries()].map(([name, x], i) => ({ name, ...x, i }))
      .sort((a, b) => (a.style ? RANK[a.style] : 9) - (b.style ? RANK[b.style] : 9) || a.i - b.i);
    const blk = SPELL_BLOCKS[lvl];
    const slots = !blk ? [] : [['v2.1', 0], ['Additional', ADDITIONAL_OFFSET]].flatMap(([tab, off]) =>
      blk.cols.flatMap(([b, n]) => blk.rows.map((r) => ({ tab, bubbleCell: b + (r - off), nameCell: n + (r - off) }))));
    list.slice(0, slots.length).forEach(({ name, prep, style }, i) => {
      placed.push({ ...slots[i], level: +lvl, name, bubble: +lvl === 0 ? 'c' : prep ? 1 : 0, style });
    });
    if (list.length > slots.length) overflow.push({ level: +lvl, names: list.slice(slots.length).map((x) => x.name) });
  }
  return { placed, overflow };
}
// Thai line for spells that fit in neither block (export tab and summary)
export const overflowText = (overflow) => (overflow || []).map((o) => `${o.level ? 'Spell Level ' + o.level : 'Cantrip'} เกินช่องในชีท (ทั้ง v2.1 และ Additional): ${o.names.join(', ')} ต้องจดเอง`);

const uniq = (xs) => [...new Set(xs)];
// Free-text proficiency lines (v2.1 I53 and the summary)
export function masteryLines(db, d) {
  return (d.mastery?.chosen || []).map((n) => `Weapon Mastery: ${n} (${masteryWeapons(db).find((w) => w.name === n)?.mastery || '?'})`);
}
export function otherProfLines(db, d, opts = {}) {
  const out = [];
  const m = opts.mastery === false ? '' : masteryLine(db, d); if (m) out.push(m);
  for (const p of d.subclassProfs || []) out.push(`${p.sub} (${p.cls}): ${p.items.join(', ')}`);
  for (const p of d.multiclassProfs || []) out.push(`Multiclass ${p.cls}: ${p.items.join(', ')}`);
  return out;
}

// Name the sheet dropdown uses. Feats listed once per spell list (Magic Initiate (Cleric|Druid|Wizard))
// pick the entry that matches the chosen list (variant from the background/picker, or the spell list picked later).
export function sheetFeatName(db, f) {
  const hits = Object.values(db.campaign.feats).flat().filter((x) => x.name === f.name && (!f.source || x.source === f.source));
  let hit = hits[0];
  if (hits.length > 1) {
    const want = norm(f.variant || f.choices?.spellOption || '');
    const bracket = (x) => (x.sheet.match(/\(([^)]+)\)$/) || [])[1];
    hit = (want && hits.find((x) => bracket(x) && want.includes(norm(bracket(x))))) || hits.find((x) => f.sheet && x.sheet === f.sheet) || hits[0];
  }
  return (hit ? hit.sheet : f.name) + saveSuffix(db, f);
}

// Resilient: the sheet gives the saving throw from the ability in brackets, e.g. "Feat: Resilient (Constitution)"
export function saveSuffix(db, f) {
  const fd = f.data || getFeat(db, f);
  const ab = f.choices?.ability;
  if (fd?.savingThrowProficiencies?.some((x) => x.choose) && ab) return ` (${ABIL_FULL[ab]})`;
  // what the feat asked for: "Altered (Natural Armor)", "Elemental Adept (Cold)", "Martial Adept (Riposte, Trip Attack)"
  const picks = featChoiceDefs(fd, db).flatMap((c) => { const got = (f.choices?.x?.[c.id] || []).filter(Boolean); return [...got].sort((a, b) => c.options.indexOf(a) - c.options.indexOf(b)); }).map((x) => String(x).replace(/^[^:]+:\s*/, ''));
  return picks.length ? ` (${picks.join(', ')})` : '';
}

// Short text summary for the Discord ticket
// e: the starting equipment (computeEquipment); with it the summary lists starting gear, money and the shop round
export function summaryText(db, st, d, e, ac = d.ac, speed = d.speed) {
  const sp = campSpecies(db, st.species.sheet);
  const L = [];
  L.push(`**${st.name || '(ยังไม่ตั้งชื่อ)'}** — ${classString(db, st, d)} (Level ${d.level})`);
  L.push(`Species: ${st.species.sheet}${st.species.option ? ' · ' + st.species.option : ''}${st.species.version ? ' · ' + st.species.version : ''}`);
  L.push(`Background: ${st.background.sheet}`);
  L.push(`HP ${d.hp.total} · AC ${ac} · Speed ${speed}`);
  const mi = d.level >= 5 ? magicItemOf(st) : null;
  if (mi) L.push(`Magic Item (Level 5): ${mi.display}`);
  if (d.level >= 5 && st.start5) L.push(`เริ่มที่ Level 5: +${START5.gp} GP, ${START5.dt} DT`);
  L.push(ABIL.map((a) => `${a.toUpperCase()} ${d.ab[a].total}`).join(' · '));
  if (d.feats.length) L.push(`Feats: ${d.feats.map((f) => sheetFeatName(db, f)).join(', ')}`);
  const sk = SKILLS.filter((s) => d.skills[s.name]).map((s) => { const x = d.skills[s.name]; return `${s.name} ${fmt(d.ab[s.ab].mod + (x.exp ? 2 : 1) * d.pb + skillExtra(d, s.name))}${x.exp ? ' (Expertise)' : ''}`; });
  if (sk.length) L.push(`Skills: ${sk.join(', ')}`);
  const langs = uniq(['Common', ...(st.languages || []).filter(Boolean), ...(d.extraLanguages || []).map((x) => x.name)]);
  L.push(`ภาษา: ${langs.join(', ')}`);
  if (d.tools?.length) L.push(`Tools: ${uniq(d.tools.map((x) => x.name)).join(', ')}`);
  if (d.vehicles?.length) L.push(`Vehicles: ${uniq(d.vehicles.map((x) => x.name)).join(', ')}`);
  const m = masteryLine(db, d); if (m) L.push(m);
  for (const p of d.subclassProfs || []) L.push(`${p.sub} (${p.cls}) ได้ proficiency: ${p.items.join(', ')}`);
  for (const p of d.multiclassProfs || []) L.push(`Multiclass ${p.cls} ได้ proficiency: ${p.items.join(', ')}`);
  const spells = spellLayout(db, d);
  for (const lv of uniq(spells.placed.map((x) => x.level))) {
    const at = spells.placed.filter((x) => x.level === lv), names = (f) => at.filter(f).map((x) => x.name).join(', '), book = lv ? names((x) => !x.bubble) : '', ready = names((x) => !lv || x.bubble);
    L.push(`${lv ? `Spell Level ${lv}` : 'Cantrip'}: ${[ready, book && `ในตำราแต่ยังไม่เตรียม: ${book}`].filter(Boolean).join(' · ')}`);
  }
  for (const t of overflowText(spells.overflow)) L.push(t);
  if (e) L.push(...gearSummary(st, e, shopState(db, st, e), d.level >= 5 && st.start5));
  if (d.issues.length) L.push(`ยังไม่ครบ: ${d.issues.join(' / ')}`);
  if (d.warnings?.length) L.push(`DM ตรวจ: ${d.warnings.join(' / ')}`);
  return L.join('\n');
}

// starting gear and money, then what was bought and sold, then the money and gear left (for the DM checking the Ticket)
function gearSummary(st, e, S, lv5) {
  const L = [];
  const list = (items) => items.map((i) => `${i.qty > 1 ? i.qty + ' × ' : ''}${i.name}`).join(', ');
  const picks = [st.equipment?.classOpt ? `Class ชุด ${st.equipment.classOpt}` : '', st.background?.equip ? `Background ชุด ${st.background.equip}` : ''].filter(Boolean).join(', ');
  L.push(`อุปกรณ์เริ่มต้น${picks ? ` (${picks})` : ''}: ${list(e.items) || '-'}`);
  L.push(`เงินเริ่มต้น: ${priceText(e.cp)}${lv5 ? ` (รวม ${START5.gp} GP จากการเริ่มที่ Level 5)` : ''}`);
  const log = st.shop?.log || [];
  if (log.length) {
    L.push('ซื้อขาย:');
    for (const x of log) L.push(`• ${x.service ? 'จ้าง' : x.act === 'buy' ? 'ซื้อ' : 'ขาย'} ${x.name}${x.qty > 1 ? ` ×${x.qty}` : ''} · ${x.act === 'buy' ? '−' : '+'}${priceText(x.cp * x.qty)}`);
    L.push(`ของหลังซื้อขาย: ${list(S.items) || '-'}`);
  }
  L.push(`เงินคงเหลือ: ${S.short ? 'ติดลบ ' + priceText(-S.cp) + ' (ซื้อเกินเงินที่มี)' : S.money.text}`);
  return L;
}

const SCHOOL = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };
const UNIT = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', minute: 'minute', hour: 'hour' };
// the sheet's Gear Info names armor without the word "Armor" (Leather, Half Plate, Plate); the books add it
export function gearSheetName(db, name) {
  if (db.campaign.gear.includes(name)) return name;
  const short = name.replace(/ Armor$/, '');
  return short !== name && db.campaign.gear.includes(short) ? short : null;
}
export function spellNote(s) {
  const school = SCHOOL[s.school] || s.school;
  const head = s.level ? `Level ${s.level} ${school}` : `${school} Cantrip`;
  const time = (s.time || []).map((t) => `${t.number} ${UNIT[t.unit] || t.unit}${t.number > 1 && !['action', 'bonus', 'reaction'].includes(t.unit) ? 's' : ''}${t.condition ? ', ' + entriesToText([t.condition]).trim() : ''}`).join(' or ') + (s.meta?.ritual ? ' or Ritual' : '');
  const r = s.range || {};
  const range = r.distance ? (['self', 'touch', 'sight', 'unlimited'].includes(r.distance.type) ? r.distance.type[0].toUpperCase() + r.distance.type.slice(1) : `${r.distance.amount} ${r.distance.type}`) + (r.type && !['point'].includes(r.type) ? ` (${r.type})` : '') : r.type || '';
  const c = s.components || {};
  const comp = [c.v && 'V', c.s && 'S', c.m && `M (${entriesToText([typeof c.m === 'object' ? c.m.text : c.m]).trim()})`].filter(Boolean).join(', ');
  const dur = (s.duration || []).map((x) => (x.type === 'timed' ? `${x.concentration ? 'Concentration, up to ' : ''}${x.duration.amount} ${x.duration.type}${x.duration.amount > 1 ? 's' : ''}` : x.type === 'instant' ? 'Instantaneous' : x.type === 'permanent' ? 'Until dispelled' : x.type)).join(' or ');
  const body = entriesToText(s.entries) + (s.entriesHigherLevel ? '\n\n' + entriesToText(s.entriesHigherLevel) : '');
  return `${head}\nCasting Time: ${time}\nRange: ${range}\nComponents: ${comp}\nDuration: ${dur}\n\n${body}`.slice(0, 20000);
}

// Notes for features the sheet lists by itself (class/subclass features, species traits, feats, options).
// Keyed by lower-case name; the import script matches them to the names shown on the sheet.
export function featureNotes(db, st, d) {
  const out = {};
  const add = (name, entries, head) => {
    if (!name || !entries) return;
    const body = entriesToText(entries).trim(); if (!body) return;
    const k = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!out[k]) out[k] = (head ? head + '\n\n' : '') + body;
  };
  for (const row of d.levelRows) {
    // a feature can hold features inside features (Spellfire Burst → Bolstering Flames, Channel Divinity → Turn Undead)
    const inner = (list, head) => { for (const e of list || []) if (e && typeof e === 'object' && e.entries) { if (e.name) add(e.name, e.entries, head); inner(e.entries, head); } };
    for (const f of classFeaturesAt(db, row.cls, row.classLevel)) if (f.data) { add(f.data.name, f.data.entries, `${row.clsName} ${row.classLevel}`); inner(f.data.entries, `${row.clsName} ${row.classLevel}`); }
    const sc = row.lv.subclass ? getSubclass(db, row.clsName, row.lv.subclass) : d.subclasses[row.clsName];
    if (sc) for (const f of subclassFeaturesAt(db, sc, row.classLevel)) if (f.data) {
      add(f.data.name, f.data.entries, `${sc._camp.name} (${row.clsName} ${row.classLevel})`);
      inner(f.data.entries, sc._camp.name);
    }
  }
  for (const e of d.race?.entries || []) if (e && typeof e === 'object' && e.name) add(e.name, e.entries, d.race._camp?.display);
  // the spell list picked for the feat (Magic Initiate (Wizard)); Magic Connoisseur uses Magic Initiate's list
  const CLS = /^(artificer|bard|cleric|druid|paladin|ranger|sorcerer|warlock|wizard)$/i;
  const mi = d.feats.find((x) => /^magic initiate$/i.test(x.name));
  const listOf = (f) => { const v = String(f.variant || f.choices?.spellOption || (/^magic connoisseur$/i.test(f.name) ? mi?.variant || mi?.choices?.spellOption : '') || ''); return CLS.test(v) ? v[0].toUpperCase() + v.slice(1).toLowerCase() : ''; };
  for (const f of d.feats) if (f.data) {
    const sa = featSpellAbility(f); const list = listOf(f);
    add(f.data.name, f.data.entries, ['Feat', list && `รายการ Spell: ${list}`, sa && `ร่าย Spell ด้วย ${ABIL_FULL[sa]}`].filter(Boolean).join(' · '));
  }
  for (const o of d.optionals) for (const sheetName of o.chosen) {
    const opt = db.campaign.otherOptions.find((x) => x.sheet === sheetName);
    let of = opt && db.optionalfeatures.find((x) => x.name === opt.name && x.source === opt.source);
    if (!opt && sheetName.startsWith(o.name + ': ')) of = db.optionalfeatures.find((x) => x.name === sheetName.slice(o.name.length + 2) && (x.featureType || []).some((f) => (o.featureType || []).includes(f)));
    if (of) add(of.name, of.entries, opt?.type || o.name);
  }
  const findNamed = (e, n) => { if (Array.isArray(e)) { for (const x of e) { const r = findNamed(x, n); if (r) return r; } return null; } if (e && typeof e === 'object') { if (e.name && e.name.toLowerCase() === n.toLowerCase() && (e.entries || e.entry)) return e.entries || [e.entry]; return findNamed(e.entries || e.items || [], n); } return null; };
  for (const row of d.levelRows) {
    const sc = row.lv.subclass ? getSubclass(db, row.clsName, row.lv.subclass) : d.subclasses[row.clsName];
    const feats = [...classFeaturesAt(db, row.cls, row.classLevel), ...(sc ? subclassFeaturesAt(db, sc, row.classLevel) : [])].filter((f) => f.data);
    for (const def of choicesAt(row, sc)) for (const x of (row.lv.fc?.[def.id] || []).filter(Boolean)) {
      const k = lineOf(def, x).toLowerCase().replace(/[^a-z0-9]/g, '');
      let text = null;
      for (const f of feats) { text = findNamed(f.data.entries, x); if (text) break; }
      const sp = !text && def.book ? db.spellByName.get(norm(x)) : null;
      out[k] = `${def.feature}${def.note ? ' · ' + def.note : ''}` + (text ? '\n\n' + entriesToText(text) : sp ? '\n\n' + entriesToText(sp.entries) : '');
    }
  }
  for (const m of d.wildShape?.forms || []) if (m) out[('Wild Shape: ' + m.name).toLowerCase().replace(/[^a-z0-9]/g, '')] = beastText(m);
  return out;
}


// ---------- inventory rows: unpack packs, add cost and weight ----------
// Cost as the sheet's [?] tab asks: plain number = gp, otherwise "5 sp" / "1 cp". Weight: plain number of lb.
export function costText(cp) {
  if (!cp) return undefined;
  if (cp % 100 === 0) return cp / 100;
  if (cp % 10 === 0) return `${cp / 10} sp`;
  return `${cp} cp`;
}
const itemData = (db, it) => (it.src ? findItem(db, `${it.name}|${it.src}`) : null) || findItem(db, it.name);
export function inventoryRows(db, items) {
  const rows = []; const byName = new Map();
  const push = (name, qty, data) => {
    const k = norm(name);
    if (byName.has(k)) { byName.get(k).qty += qty; return; }
    const r = { name, qty, cost: costText(data?.value), weight: data?.weight || undefined };
    byName.set(k, r); rows.push(r);
  };
  for (const it of items) {
    if (it.custom) { rows.push({ name: it.name, qty: it.qty, cost: it.cp >= 100 ? it.cp / 100 : costText(it.cp), weight: it.w || undefined }); continue; } // typed by the player: its own price, its own row
    const data = itemData(db, it);
    if (data?.packContents?.length) {
      for (const c of data.packContents) {
        if (typeof c === 'string') { const x = findItem(db, c); push(x?.name || c.split('|')[0], it.qty, x); }
        else if (c.item) { const x = findItem(db, c.item); push(c.displayName || x?.name || c.item.split('|')[0], (c.quantity || 1) * it.qty, x); }
        else if (c.special) push(c.special, (c.quantity || 1) * it.qty, null);
      }
    } else push(it.name, it.qty, data);
  }
  return rows;
}

// Inventory: qty I, name J, cost R (per item), weight U (per item, lb), a note with the item's details on J.
// Packs are unpacked into what they hold (as on the sheet's Unpack tab), so the sheet's weight and wealth totals come out right.
// Rows read from the sheet keep the cost and weight the sheet had.
function writeInventory(db, shop, inv, invNotes) {
  const put = (row, r) => {
    inv[`I${row}`] = r.qty; inv[`J${row}`] = r.name;
    if (r.cost !== undefined && r.cost !== '') inv[`R${row}`] = r.cost;
    if (r.weight !== undefined && r.weight !== '') inv[`U${row}`] = r.weight;
    const t = itemNote(db, r.name); if (t) invNotes[`J${row}`] = t;
  };
  // rows that came from the sheet stay on their row (sold out: emptied); new things go into the free rows
  const used = new Set();
  for (const x of shop.items.filter((i) => i.fromSheet)) { put(x.row, x); used.add(x.row); }
  for (const x of shop.soldOut || []) { for (const c of ['I', 'J', 'R', 'U']) inv[`${c}${x.row}`] = ''; used.add(x.row); }
  const free = []; for (let r = 3; r <= 76; r++) if (!used.has(r)) free.push(r);
  const fresh = inventoryRows(db, shop.items.filter((i) => !i.fromSheet));
  fresh.slice(0, free.length).forEach((r, i) => put(free[i], r));
  inv.D12 = shop.money.gp; inv.D6 = shop.money.sp; inv.D3 = shop.money.cp;
}

// Sheet ID from a Google Sheets link (or the ID itself)
export function sheetIdOf(text) {
  const t = String(text || '').trim();
  const m = t.match(/\/spreadsheets\/d\/([\w-]{20,})/) || t.match(/^([\w-]{30,})$/);
  return m ? m[1] : '';
}
// #import=<base64url of {state, sheet}> written by the script's "เปิดในเว็บ" page
export function decodeImport(hash) {
  const m = String(hash || '').match(/^#import=([\w-]+=*)$/);
  if (!m) return null;
  const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const o = JSON.parse(new TextDecoder().decode(bytes));
  return o && o.state ? o : null;
}

/** Why a pasted picture link cannot go on the sheet, '' = fine (Tally takes up to 500 characters in a cell) */
export function picProblem(url) {
  const u = String(url || '').trim();
  if (/^data:/i.test(u)) return 'นี่คือตัวไฟล์ภาพ ไม่ใช่ลิงก์ อัปโหลดภาพขึ้น Imgur/ImgBB แล้ววางลิงก์ของไฟล์ภาพ';
  if (!/^https?:\/\/\S+$/i.test(u)) return 'ลิงก์ภาพต้องขึ้นต้นด้วย https:// และไม่มีช่องว่าง';
  return u.length > 500 ? 'ลิงก์นี้ยาวเกิน 500 ตัวอักษร อัปโหลดภาพขึ้น Imgur/ImgBB แล้วใช้ลิงก์ใหม่ที่สั้นกว่า' : '';
}
