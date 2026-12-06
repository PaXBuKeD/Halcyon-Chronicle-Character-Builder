// Builds the data the campaign GSheet import script writes into the player's copy.
import { ABIL, ABIL_FULL, SKILLS, getRace, campSpecies, classFeaturesAt, subclassFeaturesAt, getSubclass, getFeat, featSpellAbility } from './rules.js';
import { norm } from './data.js';
import { entriesToText } from './render.js';
import { BOXES, wrapLines } from './wrap.js';

const BASE_CELLS = { str: 'C16', dex: 'C21', con: 'C26', int: 'C31', wis: 'C36', cha: 'C41' };
// Spell blocks on v2.1: [rows, [bubbleCol, nameCol]...]
const SPELL_BLOCKS = {
  0: { rows: [96, 97, 98], cols: [['M', 'N'], ['W', 'X'], ['AG', 'AH']] },
  1: { rows: [100, 101, 102, 103, 104], cols: [['C', 'D'], ['M', 'N'], ['W', 'X']] },
  2: { rows: [106, 107, 108, 109, 110], cols: [['M', 'N'], ['W', 'X'], ['AG', 'AH']] },
  3: { rows: [112, 113, 114, 115, 116], cols: [['C', 'D'], ['M', 'N'], ['W', 'X']] },
};

export function classString(db, st, d) {
  // "Necromancer Wizard 3 Fighter 2": subclass name goes before its class (sheet note on T5)
  return d.classOrder.map((c) => {
    const sub = st.levels.find((l) => l.cls === c && l.subclass)?.subclass;
    return `${sub ? sub + ' ' : ''}${c} ${d.classLevels[c]}`;
  }).join(' ');
}

export function buildSheetPayload(db, st, d, equip) {
  const v = {}; const cfg = {}; const inv = {}; const notes = {};
  const sp = campSpecies(db, st.species.sheet);
  v.C6 = st.name; v.AE5 = st.player;
  v.T5 = classString(db, st, d);
  v.T7 = st.species.sheet;
  v.AE7 = Math.max(0, d.level - 1);
  v.AJ11 = st.background.sheet;
  for (const a of ABIL) v[BASE_CELLS[a]] = +st.base[a];

  // background ability increases
  const bgPicks = Object.entries(st.background.asi || {}).filter(([, n]) => +n > 0).sort((a, b) => b[1] - a[1]);
  bgPicks.slice(0, 3).forEach(([a, n], i) => { cfg[`C${7 + i}`] = ABIL_FULL[a]; cfg[`D${7 + i}`] = +n; });
  const bgFeat = d.feats.find((f) => f.slot === 'bg');
  if (bgFeat?.chosen) cfg.C11 = sheetFeatName(db, bgFeat);
  if (st.species.option) cfg.C14 = st.species.option;
  const spFeat = d.feats.find((f) => f.slot === 'species');
  if (spFeat) cfg.C16 = sheetFeatName(db, spFeat);
  for (const l of st.levels) { if (l.order && l.cls === 'Cleric') cfg.C24 = l.order; if (l.order && l.cls === 'Druid') cfg.C25 = l.order; }

  // ability increases from ASI and feats with a chosen ability
  const inc = [];
  for (const row of d.levelRows) {
    const a = row.lv.asi;
    if (a?.mode === 'asi') for (const [k, n] of Object.entries(a.ab || {})) if (+n > 0) inc.push([k, +n]);
  }
  for (const f of d.feats) if (f.choices?.ability && f.data?.ability?.some((x) => x.choose)) inc.push([f.choices.ability, f.data.ability.find((x) => x.choose).choose.amount || 1]);
  inc.slice(0, 10).forEach(([k, n], i) => { cfg[`C${35 + i}`] = ABIL_FULL[k]; cfg[`D${35 + i}`] = n; });

  // skills (background skills tick themselves on the sheet)
  SKILLS.forEach((s, i) => {
    const x = d.skills[s.name];
    if (!x) return;
    const onlyBg = x.from.every((f) => f === 'Background');
    if (x.exp) cfg[`C${52 + i}`] = 'Expertise';
    else if (!onlyBg) cfg[`C${52 + i}`] = 'Proficient';
  });

  // feats, fighting styles, ASI lines
  const lines = [];
  for (const row of d.levelRows) {
    if (row.lv.fightingStyle) lines.push(row.lv.fightingStyle.sheet || `Fighting Style: ${row.lv.fightingStyle.name}`);
    const a = row.lv.asi;
    if (a?.mode === 'asi') lines.push('Ability Score Improvement');
    if (a?.mode === 'feat' && a.feat) lines.push(`Feat: ${sheetFeatName(db, { ...a.feat, choices: a.featChoices })}`);
  }
  lines.slice(0, 10).forEach((l, i) => { v[`AC${60 + i}`] = l; });
  const others = d.optionals.flatMap((o) => o.chosen);
  others.slice(0, 14).forEach((l, i) => { v[`AC${71 + i}`] = l; });

  // languages (Common comes from the species row)
  (st.languages || []).filter(Boolean).forEach((l, i) => { v[`R${46 + i}`] = l; });

  // spells
  const casters = d.spellcasting;
  if (casters.length) v.C91 = casters[0].listClass === casters[0].cls ? casters[0].cls : casters[0].cls;
  // Spells a feature always gives (always prepared) go first in each block: feat/species ones, then class/subclass ones.
  // On the sheet they are bold with a light grey fill, one style for every character (fits any colour theme).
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
      if (book && g.kind === 'known') addSpell(n, book.chosen.prepared.includes(n), null); // only written into the spellbook
      else addSpell(n, true, style);
    }
  }
  for (const c of casters) {
    c.chosen.cantrips.forEach((n) => addSpell(n, true, null));
    c.chosen.prepared.forEach((n) => addSpell(n, true, null));
    c.chosen.book.forEach((n) => addSpell(n, c.chosen.prepared.includes(n), null));
  }
  const styles = {};
  for (const [lvl, m] of Object.entries(byLevel)) {
    const blk = SPELL_BLOCKS[lvl]; if (!blk) continue;
    const cells = blk.cols.flatMap(([b, n]) => blk.rows.map((r) => [b + r, n + r]));
    const list = [...m.entries()].map(([name, x], i) => ({ name, ...x, i }))
      .sort((a, b) => (a.style ? RANK[a.style] : 9) - (b.style ? RANK[b.style] : 9) || a.i - b.i);
    list.slice(0, cells.length).forEach(({ name, prep, style }, i) => {
      const [bc, nc] = cells[i];
      v[nc] = name; v[bc] = +lvl === 0 ? 'c' : prep ? 1 : 0;
      const sp = db.spellByName.get(norm(name)); if (sp) notes[nc] = spellNote(sp);
      if (style) { styles[bc] = 'always'; styles[nc] = 'always'; }
    });
  }

  // equipment
  if (equip) {
    const armor = []; const weapons = []; const items = [];
    for (const it of equip.items) {
      if (db.campaign.gear.includes(it.name)) armor.push(it.name);
      if (db.campaign.attacks.includes(it.name)) for (let q = 0; q < Math.min(it.qty, 1); q++) weapons.push(it.name);
      items.push(it);
    }
    armor.slice(0, 12).forEach((n, i) => { v[`AC${45 + i}`] = n; });
    weapons.slice(0, 5).forEach((n, i) => { v[`R${32 + i}`] = n; });
    items.slice(0, 74).forEach((it, i) => { inv[`I${3 + i}`] = it.qty; inv[`J${3 + i}`] = it.name; });
    inv.D12 = equip.money.gp; inv.D6 = equip.money.sp; inv.D3 = equip.money.cp;
  }

  // personality and appearance
  const D = st.details || {};
  for (const [k, box] of Object.entries(BOXES)) wrapLines(D[k], box).slice(0, box.lines).forEach((t, i) => { if (t) v[box.cells(i)] = t; });
  if (D.alignment) v.AJ28 = D.alignment;
  Object.entries({ age: 'C148', height: 'F148', weight: 'I148', size: 'L148', gender: 'C150', eyes: 'F150', hair: 'I150', skin: 'L150', appearanceUrl: 'C176', symbolUrl: 'I176' })
    .forEach(([k, c]) => { if (D[k]) v[c] = D[k]; });

  return { app: 'halcyon-builder', v: 3, featureNotes: featureNotes(db, st, d), cells: { 'v2.1': v, Config: cfg, Inventory: inv }, notes: { 'v2.1': notes }, styles: { 'v2.1': styles } };
}

export function sheetFeatName(db, f) {
  const lists = db.campaign.feats;
  for (const k of Object.keys(lists)) {
    const hit = lists[k].find((x) => x.name === f.name && (!f.source || x.source === f.source));
    if (hit) return hit.sheet + saveSuffix(db, f);
  }
  return f.name + saveSuffix(db, f);
}

// Resilient: the sheet gives the saving throw from the ability in brackets, e.g. "Feat: Resilient (Constitution)"
function saveSuffix(db, f) {
  const fd = f.data || getFeat(db, f);
  const ab = f.choices?.ability;
  return fd?.savingThrowProficiencies?.some((x) => x.choose) && ab ? ` (${ABIL_FULL[ab]})` : '';
}

// Short text summary for the Discord ticket
export function summaryText(db, st, d) {
  const sp = campSpecies(db, st.species.sheet);
  const L = [];
  L.push(`**${st.name || '(ยังไม่ตั้งชื่อ)'}** — ${classString(db, st, d)} (Level ${d.level})`);
  L.push(`Species: ${st.species.sheet}${st.species.option ? ' · ' + st.species.option : ''}${st.species.version ? ' · ' + st.species.version : ''}`);
  L.push(`Background: ${st.background.sheet}`);
  L.push(`HP ${d.hp.total} · AC ${d.ac} · Speed ${d.speed}`);
  L.push(ABIL.map((a) => `${a.toUpperCase()} ${d.ab[a].total}`).join(' · '));
  if (d.feats.length) L.push(`Feats: ${d.feats.map((f) => f.name).join(', ')}`);
  if (d.issues.length) L.push(`ยังไม่ครบ: ${d.issues.join(' / ')}`);
  return L.join('\n');
}

const SCHOOL = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };
const UNIT = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', minute: 'minute', hour: 'hour' };
export function spellNote(s) {
  const school = SCHOOL[s.school] || s.school;
  const head = s.level ? `Level ${s.level} ${school}` : `${school} Cantrip`;
  const time = (s.time || []).map((t) => `${t.number} ${UNIT[t.unit] || t.unit}${t.number > 1 && !['action', 'bonus', 'reaction'].includes(t.unit) ? 's' : ''}${t.condition ? ', ' + t.condition : ''}`).join(' or ') + (s.meta?.ritual ? ' or Ritual' : '');
  const r = s.range || {};
  const range = r.distance ? (['self', 'touch', 'sight', 'unlimited'].includes(r.distance.type) ? r.distance.type[0].toUpperCase() + r.distance.type.slice(1) : `${r.distance.amount} ${r.distance.type}`) + (r.type && !['point'].includes(r.type) ? ` (${r.type})` : '') : r.type || '';
  const c = s.components || {};
  const comp = [c.v && 'V', c.s && 'S', c.m && `M (${typeof c.m === 'object' ? c.m.text : c.m})`].filter(Boolean).join(', ');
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
    for (const f of classFeaturesAt(db, row.cls, row.classLevel)) if (f.data) add(f.data.name, f.data.entries, `${row.clsName} ${row.classLevel}`);
    const sc = row.lv.subclass ? getSubclass(db, row.clsName, row.lv.subclass) : d.subclasses[row.clsName];
    if (sc) for (const f of subclassFeaturesAt(db, sc, row.classLevel)) if (f.data) {
      add(f.data.name, f.data.entries, `${sc._camp.name} (${row.clsName} ${row.classLevel})`);
      for (const e of f.data.entries || []) if (e && typeof e === 'object' && e.name && e.entries) add(e.name, e.entries, sc._camp.name);
    }
  }
  for (const e of d.race?.entries || []) if (e && typeof e === 'object' && e.name) add(e.name, e.entries, d.race._camp?.display);
  for (const f of d.feats) if (f.data) { const sa = featSpellAbility(f); add(f.data.name, f.data.entries, sa ? `Feat · ร่าย Spell ด้วย ${ABIL_FULL[sa]}` : 'Feat'); }
  for (const o of d.optionals) for (const sheetName of o.chosen) {
    const opt = db.campaign.otherOptions.find((x) => x.sheet === sheetName);
    let of = opt && db.optionalfeatures.find((x) => x.name === opt.name && x.source === opt.source);
    if (!opt && sheetName.startsWith(o.name + ': ')) of = db.optionalfeatures.find((x) => x.name === sheetName.slice(o.name.length + 2) && (x.featureType || []).some((f) => (o.featureType || []).includes(f)));
    if (of) add(of.name, of.entries, opt?.type || o.name);
  }
  return out;
}
